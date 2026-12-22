import {
  ExamFloatingImage,
  ExamImageAlign,
  ExamImagePlacement,
  ExamQuestionImage,
} from '../types';

export interface CompressedImageResult {
  dataUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('IMAGE_LOAD_FAILED'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('FILE_READ_FAILED'));
      }
    };
    reader.onerror = () => reject(new Error('FILE_READ_ERROR'));
    reader.readAsDataURL(file);
  });
}

function encodeCanvasImage(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): CompressedImageResult {
  const origW = img.naturalWidth || img.width || 600;
  const origH = img.naturalHeight || img.height || 400;

  let targetW = origW;
  let targetH = origH;

  if (origW > maxDimension || origH > maxDimension) {
    if (origW >= origH) {
      targetW = maxDimension;
      targetH = Math.max(1, Math.round((origH * maxDimension) / origW));
    } else {
      targetH = maxDimension;
      targetW = Math.max(1, Math.round((origW * maxDimension) / origH));
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('CANVAS_CONTEXT_FAILED');
  }

  // Fill crisp white background so transparent PNGs / diagrams never render black
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Prefer WebP for sharpest diagram compression, fall back cleanly to JPEG
  let dataUrl = canvas.toDataURL('image/webp', quality);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  return {
    dataUrl,
    naturalWidth: targetW,
    naturalHeight: targetH,
  };
}

/**
 * Compresses any device image (chart, anatomy diagram, geometric shape, camera photo)
 * for crisp A4 print and lightweight storage / cloud sync.
 */
export async function compressExamImageFile(
  file: File
): Promise<CompressedImageResult> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(rawDataUrl);

  // First pass: high print sharpness (up to 1050px longest edge)
  let result = encodeCanvasImage(img, 1050, 0.84);

  // Second pass if payload is still > ~120 KB
  if (result.dataUrl.length > 165000) {
    result = encodeCanvasImage(img, 820, 0.74);
  }

  // Third pass if unusually dense photo
  if (result.dataUrl.length > 165000) {
    result = encodeCanvasImage(img, 640, 0.65);
  }

  return result;
}

export function createFloatingExamImage(
  compressed: CompressedImageResult,
  options?: {
    pageIndex?: number;
    x?: number;
    y?: number;
    width?: number;
  }
): ExamFloatingImage {
  const aspect =
    compressed.naturalWidth > 0
      ? compressed.naturalHeight / compressed.naturalWidth
      : 0.75;

  // Sensible starter width centered horizontally on the A4 page (793px wide)
  const defaultWidth = aspect > 1.15 ? 210 : aspect > 0.75 ? 260 : 320;
  const width = options?.width ?? defaultWidth;
  const x = options?.x ?? Math.round((793 - width) / 2);
  const y = options?.y ?? 200;

  return {
    id: `fimg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    dataUrl: compressed.dataUrl,
    naturalWidth: compressed.naturalWidth,
    naturalHeight: compressed.naturalHeight,
    pageIndex: Math.max(0, options?.pageIndex ?? 0),
    x,
    y,
    width,
    caption: '',
    hasBorder: false,
  };
}

export function createExamQuestionImage(
  compressed: CompressedImageResult,
  options?: {
    placement?: ExamImagePlacement;
    afterItemIndex?: number;
    align?: ExamImageAlign;
    widthPercent?: number;
  }
): ExamQuestionImage {
  const aspect =
    compressed.naturalWidth > 0
      ? compressed.naturalHeight / compressed.naturalWidth
      : 0.75;

  const defaultWidth = aspect > 1.15 ? 36 : aspect > 0.75 ? 48 : 62;

  return {
    id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    dataUrl: compressed.dataUrl,
    naturalWidth: compressed.naturalWidth,
    naturalHeight: compressed.naturalHeight,
    widthPercent: options?.widthPercent ?? defaultWidth,
    placement: options?.placement ?? 'after_title',
    afterItemIndex: options?.afterItemIndex,
    align: options?.align ?? 'center',
    layout: 'stack',
    caption: '',
    hasBorder: false,
  };
}
