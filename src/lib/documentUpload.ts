import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { loadImage, readFileAsDataUrl, type ProcessedImageResult } from './imageUtils';
import type { CardContactData } from '../types/tapfolio';

// Point PDF.js worker to the Vite-bundled local ESM worker (zero external CDN dependency)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfRenderedPage {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
  mimeType: string;
}

export interface PdfDocumentLoadResult {
  fileName: string;
  totalPages: number;
  pages: PdfRenderedPage[];
}

export interface TwoCardSplitResult {
  foundTwoCards: boolean;
  axis?: 'vertical' | 'horizontal'; // 'vertical' = top/bottom stack, 'horizontal' = left/right side-by-side
  first: ProcessedImageResult;
  second: ProcessedImageResult;
}

export function isPdfFile(file: File): boolean {
  return (
    file.type === 'application/pdf' ||
    file.type === 'application/x-pdf' ||
    /\.pdf$/i.test(file.name)
  );
}

export function isSvgFile(file: File): boolean {
  return file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
}

export function isVcfFile(file: File): boolean {
  return (
    file.type === 'text/vcard' ||
    file.type === 'text/x-vcard' ||
    /\.(vcf|vcard)$/i.test(file.name)
  );
}

export function isSupportedVisualFile(file: File): boolean {
  return (
    isPdfFile(file) ||
    isSvgFile(file) ||
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|avif|tiff?|ico|heic|heif)$/i.test(file.name)
  );
}

/**
 * Renders PDF pages in the browser at crisp print DPI (~2000px longest edge)
 * while keeping exact vector typography, logos, and colors intact.
 */
export async function renderPdfToHighResPages(
  file: File,
  options: { maxPages?: number; targetLongEdge?: number } = {}
): Promise<PdfDocumentLoadResult> {
  const maxPages = options.maxPages ?? 12;
  const targetLongEdge = options.targetLongEdge ?? 2000;

  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
  });
  const pdf = await loadingTask.promise;

  const pagesToRender = Math.min(pdf.numPages, maxPages);
  const pages: PdfRenderedPage[] = [];

  for (let pageNumber = 1; pageNumber <= pagesToRender; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const baseLong = Math.max(baseViewport.width, baseViewport.height, 1);
    const scale = Math.max(1.5, Math.min(8.0, targetLongEdge / baseLong));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(100, Math.round(viewport.width));
    canvas.height = Math.max(100, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize canvas for PDF rendering.');

    // Render onto crisp white paper background so transparent PDFs stay legible
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas,
      viewport,
      background: '#ffffff',
    }).promise;

    const dataUrl = canvas.toDataURL('image/png');
    pages.push({
      pageNumber,
      width: canvas.width,
      height: canvas.height,
      dataUrl,
      mimeType: 'image/png',
    });

    page.cleanup();
  }

  await loadingTask.destroy();

  return {
    fileName: file.name,
    totalPages: pdf.numPages,
    pages,
  };
}

/**
 * Converts an SVG file into a crisp high-resolution PNG canvas image.
 */
export async function rasterizeSvgFile(
  file: File,
  targetLongEdge = 2000
): Promise<ProcessedImageResult> {
  const svgText = await file.text();
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);

  try {
    const img = await loadImage(blobUrl);
    const natW = img.naturalWidth || 1050;
    const natH = img.naturalHeight || 600;
    const scale = targetLongEdge / Math.max(natW, natH, 1);
    const outW = Math.max(200, Math.round(natW * scale));
    const outH = Math.max(200, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable for SVG conversion.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      mimeType: 'image/png',
      width: outW,
      height: outH,
    };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * Decodes any raster image file (PNG, JPG, WebP, GIF, BMP, AVIF, etc.) cleanly to a ProcessedImageResult.
 */
export async function readGenericImageFile(file: File): Promise<ProcessedImageResult> {
  try {
    const dataUrl = await readFileAsDataUrl(file);
    const img = await loadImage(dataUrl);
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
    return {
      dataUrl,
      mimeType: mimeMatch?.[1] || file.type || 'image/png',
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  } catch {
    // Fallback via createImageBitmap for formats handled natively by browser decoder
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        throw new Error('Could not decode image file.');
      }
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return {
        dataUrl: canvas.toDataURL('image/png'),
        mimeType: 'image/png',
        width: canvas.width,
        height: canvas.height,
      };
    }
    throw new Error('Unsupported image format. Please use PDF, PNG, JPG, WebP, or SVG.');
  }
}

/**
 * Crops a normalized rectangle [x, y, w, h] out of an existing high-res ProcessedImageResult
 * without lossy re-compression so each half can go straight into auto-crop + Studio HD.
 */
export async function sliceImageHalf(
  page: ProcessedImageResult,
  rect: { x: number; y: number; width: number; height: number }
): Promise<ProcessedImageResult> {
  const img = await loadImage(page.dataUrl);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const sx = Math.max(0, Math.round(rect.x * sw));
  const sy = Math.max(0, Math.round(rect.y * sh));
  const cw = Math.max(40, Math.min(sw - sx, Math.round(rect.width * sw)));
  const ch = Math.max(40, Math.min(sh - sy, Math.round(rect.height * sh)));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    mimeType: 'image/png',
    width: cw,
    height: ch,
  };
}

/**
 * Inspects a single PDF page or multi-card sheet image to see if it contains
 * TWO distinct business cards separated by a clean whitespace/background gutter
 * (either top-and-bottom or left-and-right).
 */
export async function detectAndSplitTwoCardsOnPage(
  page: ProcessedImageResult
): Promise<TwoCardSplitResult | null> {
  const img = await loadImage(page.dataUrl);
  const maxDim = 280;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const w = Math.max(48, Math.round(img.naturalWidth * scale));
  const h = Math.max(48, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Sample outer 2% border to identify sheet/page background color
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgCount = 0;
  const pad = Math.max(2, Math.round(Math.min(w, h) * 0.02));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < pad || x >= w - pad || y < pad || y >= h - pad) {
        const p = (y * w + x) * 4;
        bgR += data[p];
        bgG += data[p + 1];
        bgB += data[p + 2];
        bgCount++;
      }
    }
  }
  if (bgCount === 0) return null;
  bgR /= bgCount;
  bgG /= bgCount;
  bgB /= bgCount;

  const rowCounts = new Float32Array(h);
  const colCounts = new Float32Array(w);
  let totalFg = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const diff = Math.hypot(data[p] - bgR, data[p + 1] - bgG, data[p + 2] - bgB);
      if (diff > 22) {
        rowCounts[y]++;
        colCounts[x]++;
        totalFg++;
      }
    }
  }

  if (totalFg < w * h * 0.05) return null;

  const findCleanGutter = (counts: Float32Array, len: number, crossLen: number) => {
    const start = Math.floor(len * 0.24);
    const end = Math.ceil(len * 0.76);
    const emptyThresh = crossLen * 0.015;

    let bestRunStart = -1;
    let bestRunLen = 0;
    let curStart = -1;

    for (let i = start; i <= end; i++) {
      if (counts[i] <= emptyThresh) {
        if (curStart === -1) curStart = i;
      } else if (curStart !== -1) {
        const runLen = i - curStart;
        if (runLen > bestRunLen) {
          bestRunLen = runLen;
          bestRunStart = curStart;
        }
        curStart = -1;
      }
    }
    if (curStart !== -1) {
      const runLen = end + 1 - curStart;
      if (runLen > bestRunLen) {
        bestRunLen = runLen;
        bestRunStart = curStart;
      }
    }

    if (bestRunLen < Math.max(4, len * 0.025)) return null;

    const splitIdx = bestRunStart + Math.floor(bestRunLen / 2);
    let fgA = 0;
    let fgB = 0;
    for (let i = 0; i < splitIdx; i++) fgA += counts[i];
    for (let i = splitIdx; i < len; i++) fgB += counts[i];

    // Both halves must contain meaningful card artwork (>= 16% of total foreground each)
    if (fgA < totalFg * 0.16 || fgB < totalFg * 0.16) return null;

    return {
      splitNorm: splitIdx / len,
      score: bestRunLen * Math.min(fgA, fgB),
    };
  };

  const yGutter = findCleanGutter(rowCounts, h, w);
  const xGutter = findCleanGutter(colCounts, w, h);

  if (!yGutter && !xGutter) return null;

  if (yGutter && (!xGutter || yGutter.score >= xGutter.score)) {
    const s = yGutter.splitNorm;
    const [first, second] = await Promise.all([
      sliceImageHalf(page, { x: 0, y: 0, width: 1, height: s }),
      sliceImageHalf(page, { x: 0, y: s, width: 1, height: 1 - s }),
    ]);
    return { foundTwoCards: true, axis: 'vertical', first, second };
  }

  if (xGutter) {
    const s = xGutter.splitNorm;
    const [first, second] = await Promise.all([
      sliceImageHalf(page, { x: 0, y: 0, width: s, height: 1 }),
      sliceImageHalf(page, { x: s, y: 0, width: 1 - s, height: 1 }),
    ]);
    return { foundTwoCards: true, axis: 'horizontal', first, second };
  }

  return null;
}

/**
 * Parses a .vcf (vCard) file into Tapfolio contact fields when someone drops a vCard file.
 */
export function parseVcfContact(vcfText: string): Partial<CardContactData> {
  const lines = vcfText.replace(/\r\n[ \t]/g, '').split(/\r?\n/);
  const out: Partial<CardContactData> = {};

  for (const rawLine of lines) {
    const colonIdx = rawLine.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = rawLine.slice(0, colonIdx).toUpperCase();
    const val = rawLine.slice(colonIdx + 1).trim();
    if (!val) continue;

    const baseKey = keyPart.split(';')[0];
    if (baseKey === 'FN' && !out.fullName) out.fullName = val;
    else if (baseKey === 'ORG' && !out.companyName) out.companyName = val.split(';')[0];
    else if (baseKey === 'TITLE' && !out.designation) out.designation = val;
    else if (baseKey === 'TEL' && !out.phone) out.phone = val;
    else if (baseKey === 'EMAIL' && !out.email) out.email = val;
    else if (baseKey === 'URL' && !out.website) out.website = val;
    else if (baseKey === 'ADR' && !out.officeAddress) {
      out.officeAddress = val
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(', ');
    }
  }
  return out;
}
