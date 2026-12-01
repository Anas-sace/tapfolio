import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import type { CardContactData } from '../types/tapfolio';

export interface ProcessedImageResult {
  dataUrl: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface CropArea {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  width: number; // 0..1 normalized
  height: number; // 0..1 normalized
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file'));
      }
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

/**
 * Preserves uploaded card artwork exactly without changing colors, text, or logos.
 * If the file is already within Firestore doc limits (~650KB), keeps the exact Data URL untouched.
 * Only downscales mega-pixel camera photos proportionally so they fit cleanly in Firestore.
 */
export async function processUploadedCardImage(
  fileOrDataUrl: File | string,
  options: { maxWidth?: number; maxDataUrlLength?: number } = {}
): Promise<ProcessedImageResult> {
  const maxWidth = options.maxWidth ?? 1800;
  const maxLen = options.maxDataUrlLength ?? 820000;

  const rawDataUrl =
    typeof fileOrDataUrl === 'string'
      ? fileOrDataUrl
      : await readFileAsDataUrl(fileOrDataUrl);

  const img = await loadImage(rawDataUrl);
  const mimeMatch = rawDataUrl.match(/^data:([^;]+);base64,/);
  const rawMime = mimeMatch?.[1] || 'image/jpeg';

  // Preserve exact bytes if already small enough
  if (rawDataUrl.length <= maxLen && img.naturalWidth <= maxWidth) {
    return {
      dataUrl: rawDataUrl,
      mimeType: rawMime,
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  }

  // Scale proportionally while keeping exact pixel colors/artwork intact
  const ratio = Math.min(1, maxWidth / Math.max(1, img.naturalWidth));
  let targetW = Math.round(img.naturalWidth * ratio);
  let targetH = Math.round(img.naturalHeight * ratio);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  let quality = 0.92;
  let outputUrl = rawDataUrl;
  const targetMime = rawMime === 'image/png' && rawDataUrl.length <= maxLen ? 'image/png' : 'image/jpeg';

  for (let attempt = 0; attempt < 5; attempt++) {
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    outputUrl = canvas.toDataURL(targetMime, quality);
    if (outputUrl.length <= maxLen) {
      break;
    }
    quality = Math.max(0.72, quality - 0.08);
    targetW = Math.round(targetW * 0.85);
    targetH = Math.round(targetH * 0.85);
  }

  return {
    dataUrl: outputUrl,
    mimeType: targetMime,
    width: targetW,
    height: targetH,
  };
}

/**
 * Crops and/or rotates an uploaded business card image purely geometrically
 * without altering colors, text, or artwork.
 */
export async function cropAndRotateImage(
  sourceDataUrl: string,
  crop: CropArea,
  rotationDeg: number
): Promise<ProcessedImageResult> {
  const img = await loadImage(sourceDataUrl);

  // First apply rotation onto an intermediate canvas
  const rotNorm = ((rotationDeg % 360) + 360) % 360;
  const swapDims = rotNorm === 90 || rotNorm === 270;
  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = swapDims ? img.naturalHeight : img.naturalWidth;
  rotCanvas.height = swapDims ? img.naturalWidth : img.naturalHeight;
  const rotCtx = rotCanvas.getContext('2d');
  if (!rotCtx) throw new Error('Canvas unavailable');

  rotCtx.translate(rotCanvas.width / 2, rotCanvas.height / 2);
  rotCtx.rotate((rotNorm * Math.PI) / 180);
  rotCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  // Now crop normalized region
  const sx = Math.max(0, Math.round(crop.x * rotCanvas.width));
  const sy = Math.max(0, Math.round(crop.y * rotCanvas.height));
  const sw = Math.max(10, Math.round(crop.width * rotCanvas.width));
  const sh = Math.max(10, Math.round(crop.height * rotCanvas.height));

  const maxW = 1800;
  const scale = Math.min(1, maxW / sw);
  const outW = Math.round(sw * scale);
  const outH = Math.round(sh * scale);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Canvas unavailable');
  outCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

  let dataUrl = outCanvas.toDataURL('image/png');
  let mimeType = 'image/png';
  if (dataUrl.length > 820000) {
    dataUrl = outCanvas.toDataURL('image/jpeg', 0.92);
    mimeType = 'image/jpeg';
  }

  return {
    dataUrl,
    mimeType,
    width: outW,
    height: outH,
  };
}

export async function processCompactAsset(
  file: File,
  maxWidth = 512,
  maxLength = 180000
): Promise<string> {
  const res = await processUploadedCardImage(file, {
    maxWidth,
    maxDataUrlLength: maxLength,
  });
  return res.dataUrl;
}

export async function generateQrCodeDataUrl(
  url: string,
  options?: { darkColor?: string; lightColor?: string }
): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 600,
    margin: 2,
    color: {
      dark: options?.darkColor || '#202234',
      light: options?.lightColor || '#FFFFFF',
    },
    errorCorrectionLevel: 'H',
  });
}

export function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function convertImageUrlToPngDataUrl(imageUrl: string): Promise<string> {
  if (imageUrl.startsWith('data:image/png')) return imageUrl;
  const img = await loadImage(imageUrl);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 1400;
  canvas.height = img.naturalHeight || 800;
  const ctx = canvas.getContext('2d');
  if (!ctx) return imageUrl;
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function captureElementToPngDataUrl(element: HTMLElement): Promise<string> {
  return toPng(element, {
    pixelRatio: 3,
    cacheBust: true,
    backgroundColor: '#ffffff',
  });
}

export async function downloadTwoSidedPdf(
  frontDataUrl: string,
  backDataUrl: string | null,
  filename: string
): Promise<void> {
  const frontImg = await loadImage(frontDataUrl);
  const frontPortrait = frontImg.naturalHeight > frontImg.naturalWidth;
  const frontW = frontPortrait ? 101.6 : 177.8;
  const frontH = frontPortrait ? 177.8 : 101.6;

  const pdf = new jsPDF({
    orientation: frontPortrait ? 'portrait' : 'landscape',
    unit: 'mm',
    format: [frontW, frontH],
  });

  const fitRect = (w: number, h: number, pageW: number, pageH: number) => {
    const imgRatio = w / Math.max(1, h);
    const pageRatio = pageW / pageH;
    if (imgRatio > pageRatio) {
      const rw = pageW;
      const rh = pageW / imgRatio;
      return { x: 0, y: (pageH - rh) / 2, w: rw, h: rh };
    }
    const rh = pageH;
    const rw = pageH * imgRatio;
    return { x: (pageW - rw) / 2, y: 0, w: rw, h: rh };
  };

  const frontType = frontDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
  const fRect = fitRect(frontImg.naturalWidth, frontImg.naturalHeight, frontW, frontH);
  pdf.addImage(frontDataUrl, frontType, fRect.x, fRect.y, fRect.w, fRect.h);

  if (backDataUrl) {
    const backImg = await loadImage(backDataUrl);
    const backPortrait = backImg.naturalHeight > backImg.naturalWidth;
    const backW = backPortrait ? 101.6 : 177.8;
    const backH = backPortrait ? 177.8 : 101.6;

    pdf.addPage([backW, backH], backPortrait ? 'portrait' : 'landscape');
    const backType = backDataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    const bRect = fitRect(backImg.naturalWidth, backImg.naturalHeight, backW, backH);
    pdf.addImage(backDataUrl, backType, bRect.x, bRect.y, bRect.w, bRect.h);
  }

  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function downloadVcfFile(contact: CardContactData, cardTitle: string): void {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${(contact.fullName || cardTitle || 'Contact').replace(/\n/g, ' ')}`,
  ];

  if (contact.companyName) lines.push(`ORG:${contact.companyName.replace(/\n/g, ' ')}`);
  if (contact.designation) lines.push(`TITLE:${contact.designation.replace(/\n/g, ' ')}`);
  if (contact.phone) lines.push(`TEL;TYPE=WORK,VOICE:${contact.phone}`);
  if (contact.email) lines.push(`EMAIL;TYPE=INTERNET,WORK:${contact.email}`);
  if (contact.website) lines.push(`URL:${contact.website}`);
  if (contact.officeAddress) lines.push(`ADR;TYPE=WORK:;;${contact.officeAddress.replace(/\n/g, ', ')};;;;`);
  if (contact.linkedinUrl) lines.push(`X-SOCIALPROFILE;TYPE=linkedin:${contact.linkedinUrl}`);
  if (contact.instagramUrl) lines.push(`X-SOCIALPROFILE;TYPE=instagram:${contact.instagramUrl}`);
  if (contact.facebookUrl) lines.push(`X-SOCIALPROFILE;TYPE=facebook:${contact.facebookUrl}`);
  lines.push('END:VCARD');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = (contact.fullName || cardTitle || 'contact')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  a.download = `${safeName}.vcf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
