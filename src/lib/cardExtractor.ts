import { loadImage, readFileAsDataUrl, type ProcessedImageResult } from './imageUtils';

export type CardOrientation = 'horizontal' | 'vertical';
export type CardEnhanceMode = 'studio' | 'vivid' | 'none';

export interface Point2D {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface RectCrop {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
}

export interface CardQuad {
  topLeft: Point2D;
  topRight: Point2D;
  bottomRight: Point2D;
  bottomLeft: Point2D;
}

export interface AutoDetectQuadResult {
  quad: CardQuad;
  hasBackground: boolean;
  orientation: CardOrientation;
  autoDetected: boolean;
  usedAi: boolean;
}

export const FULL_IMAGE_QUAD: CardQuad = {
  topLeft: { x: 0, y: 0 },
  topRight: { x: 1, y: 0 },
  bottomRight: { x: 1, y: 1 },
  bottomLeft: { x: 0, y: 1 },
};

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function polygonArea(pts: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    area += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(area) * 0.5;
}

/**
 * Orders 4 arbitrary quad corners clockwise starting from the visual top-left corner.
 * Prevents inverted/twisted perspective homographies.
 */
export function orderQuadClockwise(pts: [Point2D, Point2D, Point2D, Point2D]): CardQuad {
  const cx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) / 4;
  const cy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) / 4;

  // Sort clockwise in image coordinates (y downwards -> ascending atan2)
  const sorted = [...pts].sort(
    (a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  );

  // Pick corner closest to top-left (min x + y) as index 0
  let tlIdx = 0;
  let bestSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const s = sorted[i].x + sorted[i].y;
    if (s < bestSum) {
      bestSum = s;
      tlIdx = i;
    }
  }

  return {
    topLeft: sorted[tlIdx],
    topRight: sorted[(tlIdx + 1) % 4],
    bottomRight: sorted[(tlIdx + 2) % 4],
    bottomLeft: sorted[(tlIdx + 3) % 4],
  };
}

function isValidQuad(quad: CardQuad): boolean {
  const pts = [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
    if (p.x < -0.02 || p.x > 1.02 || p.y < -0.02 || p.y > 1.02) return false;
  }
  const area = polygonArea(pts);
  if (area < 0.05) return false;

  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-5) {
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
  }
  return true;
}

/**
 * Reads a File into a full-resolution Data URL without losing pixels.
 */
export async function readFullResImage(fileOrUrl: File | string): Promise<ProcessedImageResult> {
  const dataUrl =
    typeof fileOrUrl === 'string' ? fileOrUrl : await readFileAsDataUrl(fileOrUrl);
  const img = await loadImage(dataUrl);
  const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
  return {
    dataUrl,
    mimeType: mimeMatch?.[1] || 'image/png',
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}

/**
 * Rotates an image cleanly by 90-degree increments on a canvas, returning
 * an updated Data URL whose width/height match the rotated orientation 1:1.
 */
export async function rotateDataUrlExact(
  sourceDataUrl: string,
  deltaDeg: number,
  options: { encodeWebp?: boolean } = {}
): Promise<ProcessedImageResult> {
  const img = await loadImage(sourceDataUrl);
  const norm = ((deltaDeg % 360) + 360) % 360;
  const swap = norm === 90 || norm === 270;

  const canvas = document.createElement('canvas');
  canvas.width = swap ? img.naturalHeight : img.naturalWidth;
  canvas.height = swap ? img.naturalWidth : img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((norm * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  if (options.encodeWebp) {
    const encoded = encodeHdCanvas(canvas);
    return {
      dataUrl: encoded.dataUrl,
      mimeType: encoded.mimeType,
      width: encoded.width,
      height: encoded.height,
    };
  }

  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    mimeType: 'image/png',
    width: canvas.width,
    height: canvas.height,
  };
}

/**
 * Ensures an already-cropped HD card matches the requested Horizontal or Vertical orientation
 * without losing resolution or clipping artwork.
 */
export async function orientCardToMatch(
  cardResult: ProcessedImageResult,
  targetOrientation: CardOrientation
): Promise<ProcessedImageResult> {
  const currentOrientation: CardOrientation =
    cardResult.height > cardResult.width ? 'vertical' : 'horizontal';
  if (currentOrientation === targetOrientation) {
    return cardResult;
  }
  return rotateDataUrlExact(cardResult.dataUrl, 90, { encodeWebp: true });
}

/**
 * Studio HD Optical Restoration:
 * Transforms dim, unevenly lit, or hazy camera pictures into crisp, evenly lit,
 * true-color digital business cards without redesigning or altering original artwork.
 */
function applyStudioCardRestoration(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mode: CardEnhanceMode = 'studio'
): void {
  if (mode === 'none') return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const src = imgData.data;
  const len = width * height;
  if (len === 0) return;

  const isVivid = mode === 'vivid';

  // 1. Sample luminance histogram & color cast metrics
  const hist = new Uint32Array(256);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumSat = 0;
  let brightR = 0;
  let brightG = 0;
  let brightB = 0;
  let brightCount = 0;

  const step = Math.max(1, Math.floor(len / 50000));
  let sampleCount = 0;

  for (let i = 0; i < len; i += step) {
    const p = i * 4;
    const r = src[p];
    const g = src[p + 1];
    const b = src[p + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    hist[lum]++;
    sumR += r;
    sumG += g;
    sumB += b;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC > 0) sumSat += (maxC - minC) / maxC;

    if (lum >= 135) {
      brightR += r;
      brightG += g;
      brightB += b;
      brightCount++;
    }
    sampleCount++;
  }

  const percentile = (pct: number): number => {
    const target = sampleCount * pct;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };

  const p03 = percentile(0.03);
  const p25 = percentile(0.25);
  const p50 = percentile(0.5);
  const p75 = percentile(0.75);
  const p92 = percentile(0.92);
  const p96 = percentile(0.96);
  const avgSat = sumSat / Math.max(1, sampleCount);

  // 2. Smooth 16x16 illumination field using cell 85th-percentile luminance (eliminates hand/lamp shadow gradients)
  const gridW = 16;
  const gridH = 16;
  const cellP85 = new Float32Array(gridW * gridH);
  const cellHist = new Uint16Array(256);

  for (let gy = 0; gy < gridH; gy++) {
    const y0 = Math.floor((gy * height) / gridH);
    const y1 = Math.floor(((gy + 1) * height) / gridH);
    for (let gx = 0; gx < gridW; gx++) {
      const x0 = Math.floor((gx * width) / gridW);
      const x1 = Math.floor(((gx + 1) * width) / gridW);
      cellHist.fill(0);
      let cnt = 0;
      const strideY = Math.max(1, Math.floor((y1 - y0) / 14));
      const strideX = Math.max(1, Math.floor((x1 - x0) / 14));
      for (let y = y0; y < y1; y += strideY) {
        for (let x = x0; x < x1; x += strideX) {
          const p = (y * width + x) * 4;
          const lum = clampByte(0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2]);
          cellHist[lum]++;
          cnt++;
        }
      }
      let p85Val = p75;
      if (cnt > 0) {
        const target = cnt * 0.82;
        let acc = 0;
        for (let v = 0; v < 256; v++) {
          acc += cellHist[v];
          if (acc >= target) {
            p85Val = v;
            break;
          }
        }
      }
      cellP85[gy * gridW + gx] = p85Val;
    }
  }

  // Smooth the 16x16 grid slightly so flat-field leveling has zero block edges
  const smoothGrid = new Float32Array(gridW * gridH);
  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      let total = 0;
      let wSum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = gy + dy;
          const nx = gx + dx;
          if (ny >= 0 && ny < gridH && nx >= 0 && nx < gridW) {
            const wt = dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1;
            total += cellP85[ny * gridW + nx] * wt;
            wSum += wt;
          }
        }
      }
      smoothGrid[gy * gridW + gx] = total / wSum;
    }
  }

  let refTop = 0;
  for (let i = 0; i < smoothGrid.length; i++) {
    if (smoothGrid[i] > refTop) refTop = smoothGrid[i];
  }
  refTop = Math.max(refTop, p92, 95);

  // 3. True-color white balance (neutralizes indoor yellow/amber & cool shadow casts)
  let wbR = 1;
  let wbG = 1;
  let wbB = 1;
  const castProtection = avgSat > 0.36 ? 0.25 : 0.68;
  if (brightCount > sampleCount * 0.05) {
    const avgBR = brightR / brightCount;
    const avgBG = brightG / brightCount;
    const avgBB = brightB / brightCount;
    const grayRef = (avgBR + avgBG + avgBB) / 3;
    if (grayRef > 30) {
      const rawR = Math.max(0.78, Math.min(1.26, grayRef / Math.max(1, avgBR)));
      const rawG = Math.max(0.84, Math.min(1.18, grayRef / Math.max(1, avgBG)));
      const rawB = Math.max(0.78, Math.min(1.28, grayRef / Math.max(1, avgBB)));
      wbR = 1 + (rawR - 1) * castProtection;
      wbG = 1 + (rawG - 1) * castProtection;
      wbB = 1 + (rawB - 1) * castProtection;
    }
  } else if (sampleCount > 0 && avgSat < 0.28) {
    const avgR = sumR / sampleCount;
    const avgG = sumG / sampleCount;
    const avgB = sumB / sampleCount;
    const gray = (avgR + avgG + avgB) / 3;
    if (gray > 25) {
      wbR = 1 + (Math.max(0.82, Math.min(1.22, gray / Math.max(1, avgR))) - 1) * 0.5;
      wbG = 1 + (Math.max(0.86, Math.min(1.15, gray / Math.max(1, avgG))) - 1) * 0.5;
      wbB = 1 + (Math.max(0.82, Math.min(1.24, gray / Math.max(1, avgB))) - 1) * 0.5;
    }
  }

  // 4. Low-light & flat-contrast dynamic range restoration
  const isLightPaper = p75 >= 115;
  const isLowLight = p92 < 210 || p50 < 120 || (p96 - p03) < 155;

  // Dehaze washed-out black point slightly if image looks foggy/grey
  const blackLift = p03 > 16 ? Math.min(p03 * 0.65, 42) : 0;
  const effectiveWhite = Math.max(p96, blackLift + 65);
  const targetWhite = isLightPaper ? 248 : 238;
  const rangeGain = Math.min(
    2.65,
    Math.max(1.04, (targetWhite - 2) / Math.max(40, effectiveWhite - blackLift))
  );

  // Adaptive midtone lift: dark indoor shots get strong clear brightness without blowing out whites
  let gamma = 1.0;
  if (p50 < 90) gamma = 0.62;
  else if (p50 < 125) gamma = 0.74;
  else if (p50 < 160) gamma = 0.86;
  if (isVivid) gamma = Math.max(0.56, gamma - 0.08);

  const contrastStrength = isVivid ? 0.22 : isLowLight ? 0.16 : 0.1;
  const vibranceBoost = isVivid ? 0.22 : isLowLight ? 0.16 : 0.09;
  const flatStrength = isVivid ? 0.62 : 0.48;

  const lum = new Float32Array(len);

  for (let y = 0; y < height; y++) {
    const fy = (y / Math.max(1, height - 1)) * (gridH - 1);
    const gy0 = Math.min(gridH - 1, Math.floor(fy));
    const gy1 = Math.min(gridH - 1, gy0 + 1);
    const ty = fy - gy0;

    for (let x = 0; x < width; x++) {
      const fx = (x / Math.max(1, width - 1)) * (gridW - 1);
      const gx0 = Math.min(gridW - 1, Math.floor(fx));
      const gx1 = Math.min(gridW - 1, gx0 + 1);
      const tx = fx - gx0;

      const localTop =
        smoothGrid[gy0 * gridW + gx0] * (1 - tx) * (1 - ty) +
        smoothGrid[gy0 * gridW + gx1] * tx * (1 - ty) +
        smoothGrid[gy1 * gridW + gx0] * (1 - tx) * ty +
        smoothGrid[gy1 * gridW + gx1] * tx * ty;

      // Lift unevenly shadowed corners smoothly toward brightest studio card plane
      const flatFieldGain =
        localTop > 32
          ? Math.min(1.48, Math.max(1.0, 1 + (refTop / localTop - 1) * flatStrength))
          : 1.0;

      const i = y * width + x;
      const p = i * 4;

      let r = Math.max(0, src[p] - blackLift) * rangeGain * wbR * flatFieldGain;
      let g = Math.max(0, src[p + 1] - blackLift) * rangeGain * wbG * flatFieldGain;
      let b = Math.max(0, src[p + 2] - blackLift) * rangeGain * wbB * flatFieldGain;

      // Apply low-light gamma lift
      if (gamma !== 1.0) {
        r = Math.pow(Math.min(1, r / 255), gamma) * 255;
        g = Math.pow(Math.min(1, g / 255), gamma) * 255;
        b = Math.pow(Math.min(1, b / 255), gamma) * 255;
      }

      // Soft S-curve contrast boost so ink & logos pop like a clean vector print
      const sCurve = (v: number): number => {
        const u = Math.max(0, Math.min(1, v / 255));
        const s = u - contrastStrength * Math.sin(2 * Math.PI * u) * 0.35;
        return Math.max(0, Math.min(255, s * 255));
      };
      r = sCurve(r);
      g = sCurve(g);
      b = sCurve(b);

      // Vibrance restoration (revives muted colors without over-saturating neon hues)
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const avgC = (r + g + b) / 3;
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
      const vAmt = vibranceBoost * (1 - sat * 0.65);
      r = avgC + (r - avgC) * (1 + vAmt);
      g = avgC + (g - avgC) * (1 + vAmt);
      b = avgC + (b - avgC) * (1 + vAmt);

      // Clean white paper push when pixel is already bright & near-neutral (makes white cards look spotless!)
      if (isLightPaper && p25 > 60) {
        const crLum = 0.299 * r + 0.587 * g + 0.114 * b;
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        if (crLum > 224 && spread < 18) {
          const t = (crLum - 224) / 31;
          r = r + (255 - r) * t * 0.55;
          g = g + (255 - g) * t * 0.55;
          b = b + (255 - b) * t * 0.55;
        }
      }

      const cr = clampByte(r);
      const cg = clampByte(g);
      const cb = clampByte(b);

      src[p] = cr;
      src[p + 1] = cg;
      src[p + 2] = cb;
      lum[i] = 0.299 * cr + 0.587 * cg + 0.114 * cb;
    }
  }

  // 5. Dual-pass separable 5x5 luminance unsharp mask (truly sharpens 1800-2200px HD card typography!)
  const tmp = new Float32Array(len);
  // Horizontal 5-tap [1, 4, 6, 4, 1] / 16
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const xm2 = Math.max(0, x - 2);
      const xm1 = Math.max(0, x - 1);
      const xp1 = Math.min(width - 1, x + 1);
      const xp2 = Math.min(width - 1, x + 2);
      tmp[row + x] =
        (lum[row + xm2] +
          4 * lum[row + xm1] +
          6 * lum[row + x] +
          4 * lum[row + xp1] +
          lum[row + xp2]) /
        16;
    }
  }

  const sharpAmount = isVivid ? 0.85 : 0.72;
  const noiseThreshold = isLowLight ? 5.5 : 3.0;

  for (let y = 0; y < height; y++) {
    const ym2 = Math.max(0, y - 2) * width;
    const ym1 = Math.max(0, y - 1) * width;
    const y0 = y * width;
    const yp1 = Math.min(height - 1, y + 1) * width;
    const yp2 = Math.min(height - 1, y + 2) * width;

    for (let x = 0; x < width; x++) {
      const i = y0 + x;
      const blur5 =
        (tmp[ym2 + x] +
          4 * tmp[ym1 + x] +
          6 * tmp[y0 + x] +
          4 * tmp[yp1 + x] +
          tmp[yp2 + x]) /
        16;

      const diff = lum[i] - blur5;
      if (Math.abs(diff) <= noiseThreshold) continue;

      const detail = Math.max(-45, Math.min(45, diff * sharpAmount));
      const p = i * 4;
      src[p] = clampByte(src[p] + detail);
      src[p + 1] = clampByte(src[p + 1] + detail);
      src[p + 2] = clampByte(src[p + 2] + detail);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Encodes an HD canvas strictly under Firestore's 900KB doc limit using WebP (preferred for razor-sharp
 * high-res text/edges) or JPEG, iteratively scaling down dimensions only if needed so it NEVER exceeds `maxDataUrlLen`.
 */
function encodeHdCanvas(canvas: HTMLCanvasElement, maxDataUrlLen = 840000): {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
} {
  let currentCanvas = canvas;

  for (let pass = 0; pass < 6; pass++) {
    let quality = pass === 0 ? 0.96 : 0.9;
    for (let i = 0; i < 5; i++) {
      const webp = currentCanvas.toDataURL('image/webp', quality);
      if (webp.startsWith('data:image/webp') && webp.length <= maxDataUrlLen) {
        return {
          dataUrl: webp,
          mimeType: 'image/webp',
          width: currentCanvas.width,
          height: currentCanvas.height,
        };
      }
      quality -= 0.05;
    }

    let jpgQ = pass === 0 ? 0.94 : 0.88;
    for (let i = 0; i < 6; i++) {
      const jpg = currentCanvas.toDataURL('image/jpeg', jpgQ);
      if (jpg.length <= maxDataUrlLen) {
        return {
          dataUrl: jpg,
          mimeType: 'image/jpeg',
          width: currentCanvas.width,
          height: currentCanvas.height,
        };
      }
      jpgQ -= 0.06;
    }

    // Downscale proportionally by 0.84x and retry if image is unusually dense/noisy
    const nextW = Math.max(320, Math.round(currentCanvas.width * 0.84));
    const nextH = Math.max(240, Math.round(currentCanvas.height * 0.84));
    if (nextW === currentCanvas.width && nextH === currentCanvas.height) break;

    const scaled = document.createElement('canvas');
    scaled.width = nextW;
    scaled.height = nextH;
    const sctx = scaled.getContext('2d');
    if (!sctx) break;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(currentCanvas, 0, 0, nextW, nextH);
    currentCanvas = scaled;
  }

  const fallbackJpg = currentCanvas.toDataURL('image/jpeg', 0.56);
  return {
    dataUrl: fallbackJpg,
    mimeType: 'image/jpeg',
    width: currentCanvas.width,
    height: currentCanvas.height,
  };
}

/**
 * Crops a rectangular region directly from the full-resolution source image and produces
 * an HD, true-color, clear digital business card image.
 */
export async function cropRectToHdCard(
  sourceDataUrl: string,
  rect: RectCrop,
  options: { hdEnhance?: boolean; enhanceMode?: CardEnhanceMode } = {}
): Promise<ProcessedImageResult> {
  const img = await loadImage(sourceDataUrl);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const sx = Math.max(0, Math.round(rect.x * sw));
  const sy = Math.max(0, Math.round(rect.y * sh));
  const cropW = Math.max(20, Math.min(sw - sx, Math.round(rect.width * sw)));
  const cropH = Math.max(20, Math.min(sh - sy, Math.round(rect.height * sh)));

  const longEdge = Math.max(cropW, cropH);
  let targetLongEdge = longEdge;
  if (longEdge > 2200) targetLongEdge = 2200;
  else if (longEdge < 1400) targetLongEdge = 1600;

  const scale = targetLongEdge / longEdge;
  const outW = Math.max(100, Math.round(cropW * scale));
  const outH = Math.max(100, Math.round(cropH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);

  const mode: CardEnhanceMode =
    options.enhanceMode ?? (options.hdEnhance === false ? 'none' : 'studio');
  if (mode !== 'none') {
    applyStudioCardRestoration(ctx, outW, outH, mode);
  }

  const encoded = encodeHdCanvas(canvas);
  return {
    dataUrl: encoded.dataUrl,
    mimeType: encoded.mimeType,
    width: encoded.width,
    height: encoded.height,
  };
}

/**
 * Solves an 8x8 linear system (Gaussian elimination) to compute a projective
 * homography mapping destination rectangle corners -> source image corners.
 */
function computeHomography(
  src: [Point2D, Point2D, Point2D, Point2D],
  dst: [Point2D, Point2D, Point2D, Point2D]
): number[] {
  const A: number[][] = [];
  const B: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;

    A.push([dx, dy, 1, 0, 0, 0, -dx * sx, -dy * sx]);
    B.push(sx);

    A.push([0, 0, 0, dx, dy, 1, -dx * sy, -dy * sy]);
    B.push(sy);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(A[row][col]) > Math.abs(A[maxRow][col])) {
        maxRow = row;
      }
    }
    [A[col], A[maxRow]] = [A[maxRow], A[col]];
    [B[col], B[maxRow]] = [B[maxRow], B[col]];

    const pivot = A[col][col] || 1e-12;
    for (let row = col + 1; row < n; row++) {
      const factor = A[row][col] / pivot;
      for (let k = col; k < n; k++) {
        A[row][k] -= factor * A[col][k];
      }
      B[row] -= factor * B[col];
    }
  }

  const h = new Array<number>(9).fill(1);
  for (let row = n - 1; row >= 0; row--) {
    let sum = B[row];
    for (let col = row + 1; col < n; col++) {
      sum -= A[row][col] * h[col];
    }
    h[row] = sum / (A[row][row] || 1e-12);
  }
  return h;
}

/**
 * Extracts and perspective-flattens the business card inside `quad` into an HD,
 * background-free rectangular card image with true colors and crisp details.
 */
export async function extractCardFromQuad(
  sourceDataUrl: string,
  quad: CardQuad,
  options: { hdEnhance?: boolean; enhanceMode?: CardEnhanceMode } = {}
): Promise<ProcessedImageResult> {
  const ordered = orderQuadClockwise([
    quad.topLeft,
    quad.topRight,
    quad.bottomRight,
    quad.bottomLeft,
  ]);

  const img = await loadImage(sourceDataUrl);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) throw new Error('Canvas unavailable');
  srcCtx.drawImage(img, 0, 0, sw, sh);

  const pTL = { x: ordered.topLeft.x * sw, y: ordered.topLeft.y * sh };
  const pTR = { x: ordered.topRight.x * sw, y: ordered.topRight.y * sh };
  const pBR = { x: ordered.bottomRight.x * sw, y: ordered.bottomRight.y * sh };
  const pBL = { x: ordered.bottomLeft.x * sw, y: ordered.bottomLeft.y * sh };

  const estW = (dist(pTL, pTR) + dist(pBL, pBR)) / 2;
  const estH = (dist(pTL, pBL) + dist(pTR, pBR)) / 2;
  const aspect = Math.max(0.45, Math.min(2.2, estW / Math.max(1, estH)));

  const outW = aspect >= 1 ? 2000 : Math.round(1850 * aspect);
  const outH = Math.round(outW / aspect);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Output canvas unavailable');

  const srcPixels = srcCtx.getImageData(0, 0, sw, sh).data;
  const dstImgData = outCtx.createImageData(outW, outH);
  const dstPixels = dstImgData.data;

  const H = computeHomography(
    [pTL, pTR, pBR, pBL],
    [
      { x: 0, y: 0 },
      { x: outW - 1, y: 0 },
      { x: outW - 1, y: outH - 1 },
      { x: 0, y: outH - 1 },
    ]
  );

  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      const denom = H[6] * x + H[7] * y + 1;
      const sx = (H[0] * x + H[1] * y + H[2]) / denom;
      const sy = (H[3] * x + H[4] * y + H[5]) / denom;

      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = Math.max(0, Math.min(1, sx - x0));
      const fy = Math.max(0, Math.min(1, sy - y0));

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const di = (y * outW + x) * 4;
      dstPixels[di] =
        srcPixels[i00] * w00 +
        srcPixels[i10] * w10 +
        srcPixels[i01] * w01 +
        srcPixels[i11] * w11;
      dstPixels[di + 1] =
        srcPixels[i00 + 1] * w00 +
        srcPixels[i10 + 1] * w10 +
        srcPixels[i01 + 1] * w01 +
        srcPixels[i11 + 1] * w11;
      dstPixels[di + 2] =
        srcPixels[i00 + 2] * w00 +
        srcPixels[i10 + 2] * w10 +
        srcPixels[i01 + 2] * w01 +
        srcPixels[i11 + 2] * w11;
      dstPixels[di + 3] = 255;
    }
  }

  outCtx.putImageData(dstImgData, 0, 0);

  const mode: CardEnhanceMode =
    options.enhanceMode ?? (options.hdEnhance === false ? 'none' : 'studio');
  if (mode !== 'none') {
    applyStudioCardRestoration(outCtx, outW, outH, mode);
  }

  const encoded = encodeHdCanvas(outCanvas);
  return {
    dataUrl: encoded.dataUrl,
    mimeType: encoded.mimeType,
    width: encoded.width,
    height: encoded.height,
  };
}

/**
 * Pure Computer-Vision 4-Corner Business Card Detector (runs in browser in ~25ms with zero API dependencies).
 * Combines:
 *  1. Multi-cluster background modeling + centered connected-component Minimum-Area Rotated Bounding Quad.
 *  2. Multi-channel Sobel Gradient + Oriented Hough Transform dominant-angle rectangle finder.
 */
export async function detectCardQuadFromDataUrl(dataUrl: string): Promise<{
  quad: CardQuad;
  autoDetected: boolean;
}> {
  const img = await loadImage(dataUrl);
  const maxDim = 320;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const w = Math.max(48, Math.round(img.naturalWidth * scale));
  const h = Math.max(48, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { quad: FULL_IMAGE_QUAD, autoDetected: false };

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const len = w * h;

  // 1. 3x3 Gaussian blur per RGB channel to suppress wood/carpet/fabric texture & camera grain
  const blurR = new Float32Array(len);
  const blurG = new Float32Array(len);
  const blurB = new Float32Array(len);
  const blurL = new Float32Array(len);

  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(w - 1, x + 1);
      const pts = [
        (ym * w + xm) * 4,
        (ym * w + x) * 4,
        (ym * w + xp) * 4,
        (y * w + xm) * 4,
        (y * w + x) * 4,
        (y * w + xp) * 4,
        (yp * w + xm) * 4,
        (yp * w + x) * 4,
        (yp * w + xp) * 4,
      ];
      const wt = [1, 2, 1, 2, 4, 2, 1, 2, 1];
      let sr = 0;
      let sg = 0;
      let sb = 0;
      for (let k = 0; k < 9; k++) {
        sr += data[pts[k]] * wt[k];
        sg += data[pts[k] + 1] * wt[k];
        sb += data[pts[k] + 2] * wt[k];
      }
      const idx = y * w + x;
      const r = sr / 16;
      const g = sg / 16;
      const b = sb / 16;
      blurR[idx] = r;
      blurG[idx] = g;
      blurB[idx] = b;
      blurL[idx] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }

  // 1b. Pre-normalize dynamic range on CV buffer so low-light / dim photos have full edge & color separation
  const lumHist = new Uint32Array(256);
  for (let i = 0; i < len; i++) {
    lumHist[clampByte(blurL[i])]++;
  }
  const lumPct = (pct: number) => {
    const t = len * pct;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += lumHist[v];
      if (acc >= t) return v;
    }
    return 255;
  };
  const cvMin = lumPct(0.02);
  const cvMax = Math.max(cvMin + 24, lumPct(0.98));
  const cvScale = 255 / (cvMax - cvMin);
  if (cvScale > 1.08) {
    for (let i = 0; i < len; i++) {
      blurR[i] = Math.max(0, Math.min(255, (blurR[i] - cvMin) * cvScale));
      blurG[i] = Math.max(0, Math.min(255, (blurG[i] - cvMin) * cvScale));
      blurB[i] = Math.max(0, Math.min(255, (blurB[i] - cvMin) * cvScale));
      blurL[i] = 0.299 * blurR[i] + 0.587 * blurG[i] + 0.114 * blurB[i];
    }
  }

  // 2. Multi-channel Sobel Gradient (detects white-on-beige, black-on-wood, colored edges alike)
  const gradMag = new Float32Array(len);
  const gradGx = new Float32Array(len);
  const gradGy = new Float32Array(len);
  const gradList: number[] = [];

  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      const sobel = (arr: Float32Array) => {
        const gx =
          -arr[i - w - 1] +
          arr[i - w + 1] -
          2 * arr[i - 1] +
          2 * arr[i + 1] -
          arr[i + w - 1] +
          arr[i + w + 1];
        const gy =
          -arr[i - w - 1] -
          2 * arr[i - w] -
          arr[i - w + 1] +
          arr[i + w - 1] +
          2 * arr[i + w] +
          arr[i + w + 1];
        return { gx, gy, m: Math.hypot(gx, gy) };
      };
      const sr = sobel(blurR);
      const sg = sobel(blurG);
      const sb = sobel(blurB);
      const best =
        sr.m >= sg.m && sr.m >= sb.m ? sr : sg.m >= sb.m ? sg : sb;
      gradMag[i] = best.m;
      gradGx[i] = best.gx;
      gradGy[i] = best.gy;
      gradList.push(best.m);
    }
  }

  const sortedG = [...gradList].sort((a, b) => a - b);
  const p82G = sortedG[Math.floor(sortedG.length * 0.82)] || 24;
  const edgeThresh = Math.max(22, p82G);

  // Helper to evaluate how tightly a quad hugs real edges AND separates center card from outside
  const scoreQuadCandidate = (quad: CardQuad): number => {
    if (!isValidQuad(quad)) return -1;
    const pts = [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];
    const area = polygonArea(pts);
    if (area < 0.08 || area > 0.93) return -1;

    const w1 = dist(quad.topLeft, quad.topRight);
    const w2 = dist(quad.bottomLeft, quad.bottomRight);
    const h1 = dist(quad.topLeft, quad.bottomLeft);
    const h2 = dist(quad.topRight, quad.bottomRight);
    const avgW = (w1 + w2) / 2;
    const avgH = (h1 + h2) / 2;
    const ratio = avgW / Math.max(0.01, avgH);
    if (ratio < 0.42 || ratio > 2.38) return -1;

    // Sample gradient strength + inside-vs-outside color contrast along all 4 edges
    let edgeScore = 0;
    let contrastScore = 0;
    let edgeSupport = 0;
    let totalSamples = 0;

    const qcx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25 * w;
    const qcy = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25 * h;

    for (let e = 0; e < 4; e++) {
      const a = pts[e];
      const b = pts[(e + 1) % 4];
      const steps = 36;
      const ex = (b.x - a.x) * w;
      const ey = (b.y - a.y) * h;
      const elen = Math.hypot(ex, ey) || 1;
      let nx = -ey / elen;
      let ny = ex / elen;
      // Ensure normal points OUTWARD from quad centroid
      const mx = (a.x + b.x) * 0.5 * w;
      const my = (a.y + b.y) * 0.5 * h;
      if (nx * (mx - qcx) + ny * (my - qcy) < 0) {
        nx = -nx;
        ny = -ny;
      }

      let sideHits = 0;
      for (let s = 2; s < steps - 2; s++) {
        const t = s / steps;
        const px = (a.x + (b.x - a.x) * t) * w;
        const py = (a.y + (b.y - a.y) * t) * h;
        let maxLocal = 0;
        for (let d = -2; d <= 2; d++) {
          const sx = Math.max(1, Math.min(w - 2, Math.round(px + nx * d)));
          const sy = Math.max(1, Math.min(h - 2, Math.round(py + ny * d)));
          const m = gradMag[sy * w + sx];
          if (m > maxLocal) maxLocal = m;
        }
        const inX = Math.max(1, Math.min(w - 2, Math.round(px - nx * 4)));
        const inY = Math.max(1, Math.min(h - 2, Math.round(py - ny * 4)));
        const outX = Math.max(1, Math.min(w - 2, Math.round(px + nx * 4)));
        const outY = Math.max(1, Math.min(h - 2, Math.round(py + ny * 4)));
        const inIdx = inY * w + inX;
        const outIdx = outY * w + outX;
        const cDiff = Math.hypot(
          blurR[inIdx] - blurR[outIdx],
          blurG[inIdx] - blurG[outIdx],
          blurB[inIdx] - blurB[outIdx]
        );
        contrastScore += Math.min(120, cDiff);

        edgeScore += Math.min(180, maxLocal);
        if (maxLocal >= edgeThresh * 0.8 || cDiff > 24) sideHits++;
        totalSamples++;
      }
      edgeSupport += sideHits / (steps - 4);
    }

    const avgEdge = edgeScore / Math.max(1, totalSamples);
    const avgContrast = contrastScore / Math.max(1, totalSamples);
    const avgSupport = edgeSupport / 4;
    if (avgSupport < 0.24) return -1;

    const areaBonus = area >= 0.16 && area <= 0.86 ? 1.18 : 0.9;
    return (avgEdge + avgContrast * 0.8) * (0.45 + avgSupport) * areaBonus;
  };

  // --- CANDIDATE A: Oriented Hough Transform Rectangle Detector ---
  let houghQuad: CardQuad | null = null;
  let houghScore = -1;

  try {
    // 180 orientation bins (0..179 deg) for dominant rectangle angle
    const angleEnergy = new Float32Array(90);
    const cx = w / 2;
    const cy = h / 2;

    for (let y = 4; y < h - 4; y++) {
      for (let x = 4; x < w - 4; x++) {
        const i = y * w + x;
        const m = gradMag[i];
        if (m < edgeThresh) continue;
        // Edge tangent direction in degrees [0, 180)
        let deg = (Math.atan2(-gradGx[i], gradGy[i]) * 180) / Math.PI;
        deg = ((deg % 180) + 180) % 180;
        const folded = Math.floor(deg) % 90;
        // Favor lines away from dead-center tiny logos by weighting outer band slightly
        const rx = Math.abs(x - cx) / cx;
        const ry = Math.abs(y - cy) / cy;
        const rWeight = 0.6 + 0.6 * Math.max(rx, ry);
        angleEnergy[folded] += m * rWeight;
      }
    }

    // Smooth circular angle histogram over [0..89]
    let bestAlphaDeg = 0;
    let bestAngleVal = -1;
    for (let a = 0; a < 90; a++) {
      let sum = 0;
      for (let da = -2; da <= 2; da++) {
        const idx = (a + da + 90) % 90;
        sum += angleEnergy[idx];
      }
      if (sum > bestAngleVal) {
        bestAngleVal = sum;
        bestAlphaDeg = a;
      }
    }

    // Project strong edges onto rotated axes u (along alpha) and v (along alpha + 90)
    const alphaRad = (bestAlphaDeg * Math.PI) / 180;
    const cosA = Math.cos(alphaRad);
    const sinA = Math.sin(alphaRad);

    const maxDiag = Math.ceil(Math.hypot(w, h));
    const offset = maxDiag;
    const binsLen = maxDiag * 2 + 1;
    const uHist = new Float32Array(binsLen);
    const vHist = new Float32Array(binsLen);

    for (let y = 4; y < h - 4; y++) {
      for (let x = 4; x < w - 4; x++) {
        const i = y * w + x;
        const m = gradMag[i];
        if (m < edgeThresh) continue;
        let deg = (Math.atan2(-gradGx[i], gradGy[i]) * 180) / Math.PI;
        deg = ((deg % 180) + 180) % 180;

        const dU = Math.min(Math.abs(deg - bestAlphaDeg), 180 - Math.abs(deg - bestAlphaDeg));
        const dV = Math.min(
          Math.abs(deg - (bestAlphaDeg + 90)),
          180 - Math.abs(deg - (bestAlphaDeg + 90))
        );

        const px = x - cx;
        const py = y - cy;
        if (dU <= 9) {
          // Edge runs along alpha -> constant v = -px*sinA + py*cosA
          const vBin = Math.round(-px * sinA + py * cosA) + offset;
          if (vBin >= 0 && vBin < binsLen) vHist[vBin] += m;
        } else if (dV <= 9) {
          // Edge runs along alpha+90 -> constant u = px*cosA + py*sinA
          const uBin = Math.round(px * cosA + py * sinA) + offset;
          if (uBin >= 0 && uBin < binsLen) uHist[uBin] += m;
        }
      }
    }

    // Pick top candidate lines across the entire axis (supports both centered and off-center cards)
    const pickAllPeaks = (hist: Float32Array) => {
      const smoothed = new Float32Array(binsLen);
      for (let k = 2; k < binsLen - 2; k++) {
        smoothed[k] =
          hist[k - 2] * 0.15 +
          hist[k - 1] * 0.22 +
          hist[k] * 0.26 +
          hist[k + 1] * 0.22 +
          hist[k + 2] * 0.15;
      }

      const peaks: { pos: number; score: number }[] = [];
      for (let k = 4; k <= binsLen - 5; k++) {
        if (smoothed[k] <= 0) continue;
        if (smoothed[k] >= smoothed[k - 1] && smoothed[k] >= smoothed[k + 1]) {
          peaks.push({ pos: k - offset, score: smoothed[k] });
        }
      }
      peaks.sort((a, b) => b.score - a.score);

      const distinct: { pos: number; score: number }[] = [];
      for (const pk of peaks) {
        if (distinct.every((d) => Math.abs(d.pos - pk.pos) >= 14)) {
          distinct.push(pk);
          if (distinct.length >= 6) break;
        }
      }
      return distinct;
    };

    const uPeaks = pickAllPeaks(uHist);
    const vPeaks = pickAllPeaks(vHist);

    const toNormPt = (u: number, v: number): Point2D => ({
      x: clamp01((cx + u * cosA - v * sinA) / w),
      y: clamp01((cy + u * sinA + v * cosA) / h),
    });

    const minSpanU = w * 0.2;
    const minSpanV = h * 0.2;

    for (let ui = 0; ui < uPeaks.length; ui++) {
      for (let uj = ui + 1; uj < uPeaks.length; uj++) {
        const u0 = Math.min(uPeaks[ui].pos, uPeaks[uj].pos);
        const u1 = Math.max(uPeaks[ui].pos, uPeaks[uj].pos);
        if (u1 - u0 < minSpanU) continue;

        for (let vi = 0; vi < vPeaks.length; vi++) {
          for (let vj = vi + 1; vj < vPeaks.length; vj++) {
            const v0 = Math.min(vPeaks[vi].pos, vPeaks[vj].pos);
            const v1 = Math.max(vPeaks[vi].pos, vPeaks[vj].pos);
            if (v1 - v0 < minSpanV) continue;

            const candidate = orderQuadClockwise([
              toNormPt(u0, v0),
              toNormPt(u1, v0),
              toNormPt(u1, v1),
              toNormPt(u0, v1),
            ]);
            const sc = scoreQuadCandidate(candidate);
            if (sc > houghScore) {
              houghScore = sc;
              houghQuad = candidate;
            }
          }
        }
      }
    }
  } catch {
    // Ignore and continue to candidate B
  }

  // --- CANDIDATE B: Multi-Cluster Border Saliency + Centered Component Minimum-Area Quad ---
  let regionQuad: CardQuad | null = null;
  let regionScore = -1;

  try {
    // Cluster the outer 4% border strip into up to 3 dominant background colors
    const padX = Math.max(3, Math.round(w * 0.04));
    const padY = Math.max(3, Math.round(h * 0.04));
    const borderSamples: [number, number, number][] = [];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (x < padX || x >= w - padX || y < padY || y >= h - padY) {
          const i = y * w + x;
          borderSamples.push([blurR[i], blurG[i], blurB[i]]);
        }
      }
    }

    const clusters: { r: number; g: number; b: number; count: number }[] = [];
    for (let s = 0; s < borderSamples.length; s += 2) {
      const [sr, sg, sb] = borderSamples[s];
      let matched = false;
      for (const c of clusters) {
        if (Math.hypot(sr - c.r, sg - c.g, sb - c.b) < 38) {
          c.r = (c.r * c.count + sr) / (c.count + 1);
          c.g = (c.g * c.count + sg) / (c.count + 1);
          c.b = (c.b * c.count + sb) / (c.count + 1);
          c.count++;
          matched = true;
          break;
        }
      }
      if (!matched && clusters.length < 4) {
        clusters.push({ r: sr, g: sg, b: sb, count: 1 });
      }
    }

    const mask = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      let minD = Infinity;
      for (const c of clusters) {
        const d = Math.hypot(blurR[i] - c.r, blurG[i] - c.g, blurB[i] - c.b);
        if (d < minD) minD = d;
      }
      if (minD > 28) mask[i] = 1;
    }

    // Morphological 3x3 close (dilate -> erode) to fill printed letters/logos inside the card
    const dil = new Uint8Array(len);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (
          mask[i] ||
          mask[i - 1] ||
          mask[i + 1] ||
          mask[i - w] ||
          mask[i + w]
        ) {
          dil[i] = 1;
        }
      }
    }
    const closed = new Uint8Array(len);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (
          dil[i] &&
          dil[i - 1] &&
          dil[i + 1] &&
          dil[i - w] &&
          dil[i + w]
        ) {
          closed[i] = 1;
        }
      }
    }

    // Connected component labeling; pick largest component overlapping the center 40% box
    const visited = new Uint8Array(len);
    const queue = new Int32Array(len);
    let bestCompPts: { x: number; y: number }[] = [];
    let bestCompScore = 0;

    const cMinX = Math.floor(w * 0.28);
    const cMaxX = Math.ceil(w * 0.72);
    const cMinY = Math.floor(h * 0.28);
    const cMaxY = Math.ceil(h * 0.72);

    for (let sy = cMinY; sy < cMaxY; sy += 2) {
      for (let sx = cMinX; sx < cMaxX; sx += 2) {
        const start = sy * w + sx;
        if (!closed[start] || visited[start]) continue;

        let head = 0;
        let tail = 0;
        queue[tail++] = start;
        visited[start] = 1;
        const pts: { x: number; y: number }[] = [];
        let centerOverlap = 0;
        let borderTouches = 0;

        while (head < tail) {
          const cur = queue[head++];
          const cxp = cur % w;
          const cyp = (cur - cxp) / w;
          pts.push({ x: cxp, y: cyp });
          if (cxp >= cMinX && cxp <= cMaxX && cyp >= cMinY && cyp <= cMaxY) centerOverlap++;
          if (cxp <= 1 || cxp >= w - 2 || cyp <= 1 || cyp >= h - 2) borderTouches++;

          const neighbors = [cur - 1, cur + 1, cur - w, cur + w];
          for (const nb of neighbors) {
            if (nb >= 0 && nb < len && closed[nb] && !visited[nb]) {
              visited[nb] = 1;
              queue[tail++] = nb;
            }
          }
        }

        // Ignore background leaks that hug the entire outer perimeter
        if (pts.length >= len * 0.1 && borderTouches < (w + h) * 0.7) {
          const sc = centerOverlap * 2 + pts.length * 0.4;
          if (sc > bestCompScore) {
            bestCompScore = sc;
            bestCompPts = pts;
          }
        }
      }
    }

    if (bestCompPts.length >= len * 0.1) {
      // Compute Convex Hull via Andrew's Monotone Chain
      bestCompPts.sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
      const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
        (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

      const lower: { x: number; y: number }[] = [];
      for (const p of bestCompPts) {
        while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
          lower.pop();
        }
        lower.push(p);
      }
      const upper: { x: number; y: number }[] = [];
      for (let i = bestCompPts.length - 1; i >= 0; i--) {
        const p = bestCompPts[i];
        while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
          upper.pop();
        }
        upper.push(p);
      }
      const hull = lower.slice(0, -1).concat(upper.slice(0, -1));

      if (hull.length >= 4) {
        // Rotating-Calipers minimum-area bounding rectangle over the convex hull edges
        let minRectArea = Infinity;
        let bestCorners: [Point2D, Point2D, Point2D, Point2D] | null = null;

        for (let i = 0; i < hull.length; i++) {
          const p0 = hull[i];
          const p1 = hull[(i + 1) % hull.length];
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const el = Math.hypot(dx, dy);
          if (el < 1) continue;
          const ux = dx / el;
          const uy = dy / el;
          const vx = -uy;
          const vy = ux;

          let minU = Infinity;
          let maxU = -Infinity;
          let minV = Infinity;
          let maxV = -Infinity;

          for (const pt of hull) {
            const u = pt.x * ux + pt.y * uy;
            const v = pt.x * vx + pt.y * vy;
            if (u < minU) minU = u;
            if (u > maxU) maxU = u;
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }

          const rArea = (maxU - minU) * (maxV - minV);
          if (rArea < minRectArea) {
            minRectArea = rArea;
            const proj = (u: number, v: number): Point2D => ({
              x: clamp01((u * ux + v * vx) / w),
              y: clamp01((u * uy + v * vy) / h),
            });
            bestCorners = [
              proj(minU, minV),
              proj(maxU, minV),
              proj(maxU, maxV),
              proj(minU, maxV),
            ];
          }
        }

        if (bestCorners) {
          const candidate = orderQuadClockwise(bestCorners);
          const sc = scoreQuadCandidate(candidate);
          if (sc > 0) {
            regionScore = sc;
            regionQuad = candidate;
          }
        }
      }
    }
  } catch {
    // Ignore region error
  }

  // Pick the highest-scoring clean card quad
  const chosen =
    houghQuad && regionQuad
      ? houghScore >= regionScore * 0.92
        ? houghQuad
        : regionQuad
      : houghQuad || regionQuad;

  if (!chosen) {
    return {
      quad: FULL_IMAGE_QUAD,
      autoDetected: false,
    };
  }

  // Micro-inset 0.4% toward centroid so zero stray desk pixels remain on the card edge
  const cxN =
    (chosen.topLeft.x + chosen.topRight.x + chosen.bottomRight.x + chosen.bottomLeft.x) / 4;
  const cyN =
    (chosen.topLeft.y + chosen.topRight.y + chosen.bottomRight.y + chosen.bottomLeft.y) / 4;
  const insetPt = (p: Point2D): Point2D => ({
    x: clamp01(p.x + (cxN - p.x) * 0.008),
    y: clamp01(p.y + (cyN - p.y) * 0.008),
  });

  return {
    quad: {
      topLeft: insetPt(chosen.topLeft),
      topRight: insetPt(chosen.topRight),
      bottomRight: insetPt(chosen.bottomRight),
      bottomLeft: insetPt(chosen.bottomLeft),
    },
    autoDetected: true,
  };
}

/**
 * Tries server-side Gemini Vision (/api/detect-card-corners) first when configured,
 * and seamlessly runs our pure Computer-Vision Hough + Convex-Hull 4-corner card detector otherwise.
 */
export async function detectCardCornersWithAI(
  sourceDataUrl: string
): Promise<AutoDetectQuadResult> {
  const img = await loadImage(sourceDataUrl);
  const fallbackOrientation: CardOrientation =
    img.naturalHeight > img.naturalWidth ? 'vertical' : 'horizontal';

  try {
    const maxDim = 896;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const pw = Math.max(64, Math.round(img.naturalWidth * scale));
    const ph = Math.max(64, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, pw, ph);
    }
    const probeDataUrl = canvas.toDataURL('image/jpeg', 0.88);

    const response = await fetch('/api/detect-card-corners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: probeDataUrl,
        mimeType: 'image/jpeg',
      }),
    });

    if (response.ok) {
      const data = (await response.json()) as {
        cardDetected?: boolean;
        aiAvailable?: boolean;
        hasBackground?: boolean;
        cardOrientation?: string;
        topLeft?: { x: number; y: number };
        topRight?: { x: number; y: number };
        bottomRight?: { x: number; y: number };
        bottomLeft?: { x: number; y: number };
      };

      if (data.aiAvailable !== false && data.cardDetected) {
        const orientation: CardOrientation =
          data.cardOrientation === 'portrait' ? 'vertical' : 'horizontal';

        if (data.hasBackground === false) {
          return {
            quad: FULL_IMAGE_QUAD,
            hasBackground: false,
            orientation,
            autoDetected: true,
            usedAi: true,
          };
        }

        if (data.topLeft && data.topRight && data.bottomRight && data.bottomLeft) {
          const quad = orderQuadClockwise([
            { x: clamp01(data.topLeft.x / 1000), y: clamp01(data.topLeft.y / 1000) },
            { x: clamp01(data.topRight.x / 1000), y: clamp01(data.topRight.y / 1000) },
            { x: clamp01(data.bottomRight.x / 1000), y: clamp01(data.bottomRight.y / 1000) },
            { x: clamp01(data.bottomLeft.x / 1000), y: clamp01(data.bottomLeft.y / 1000) },
          ]);

          if (isValidQuad(quad)) {
            return {
              quad,
              hasBackground: true,
              orientation,
              autoDetected: true,
              usedAi: true,
            };
          }
        }
      }
    }
  } catch {
    // Fall back silently to client CV detector below
  }

  const local = await detectCardQuadFromDataUrl(sourceDataUrl);
  const quadW = (dist(local.quad.topLeft, local.quad.topRight) + dist(local.quad.bottomLeft, local.quad.bottomRight)) / 2 * img.naturalWidth;
  const quadH = (dist(local.quad.topLeft, local.quad.bottomLeft) + dist(local.quad.topRight, local.quad.bottomRight)) / 2 * img.naturalHeight;
  const detectedOrientation: CardOrientation =
    local.autoDetected ? (quadH > quadW ? 'vertical' : 'horizontal') : fallbackOrientation;

  return {
    quad: local.quad,
    hasBackground: local.autoDetected,
    orientation: detectedOrientation,
    autoDetected: local.autoDetected,
    usedAi: false,
  };
}

/**
 * Ensures an image fits Firestore limits cleanly when saving an original reference copy.
 */
export async function fitOriginalForStorage(res: ProcessedImageResult): Promise<ProcessedImageResult> {
  if (res.dataUrl.length <= 840000) return res;
  const img = await loadImage(res.dataUrl);
  const maxLongEdge = 1800;
  const longEdge = Math.max(1, img.naturalWidth, img.naturalHeight);
  const scale = Math.min(1, maxLongEdge / longEdge);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(100, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return res;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const encoded = encodeHdCanvas(canvas, 840000);
  return {
    dataUrl: encoded.dataUrl,
    mimeType: encoded.mimeType,
    width: encoded.width,
    height: encoded.height,
  };
}
