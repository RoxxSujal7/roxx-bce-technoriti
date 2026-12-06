const MAX_RAW_BYTES = 15 * 1024 * 1024; // 15 MB raw input ceiling
const MAX_TARGET_BYTES = 1.5 * 1024 * 1024; // Keep safely below 2 MB bucket limit
const MAX_DIMENSION = 1280;

const ALLOWED_INPUT_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/bmp',
]);

export function formatByteSize(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob || null), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode this image. Please select a valid PNG, JPG, or WebP screenshot.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Compresses a user-selected payment screenshot on the client using HTML5 Canvas
 * into WebP (with JPEG fallback) under 1.5 MB before signing an upload URL.
 */
export async function compressPaymentScreenshot(file) {
  if (!file) {
    throw new Error('No screenshot file selected.');
  }

  const rawType = String(file.type || '').toLowerCase();
  const hasImageExt = /\.(png|jpe?g|webp|heic|heif|bmp)$/i.test(String(file.name || ''));
  if ((!rawType.startsWith('image/') && !hasImageExt) || (rawType && !ALLOWED_INPUT_MIME.has(rawType) && !rawType.startsWith('image/'))) {
    throw new Error('Please choose a valid image screenshot (PNG, JPG, or WebP).');
  }

  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Screenshot file is too large (max 15 MB before compression).');
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width || 1080;
  const srcHeight = img.naturalHeight || img.height || 1920;

  let scale = Math.min(1, MAX_DIMENSION / Math.max(srcWidth, srcHeight));
  let targetWidth = Math.max(1, Math.round(srcWidth * scale));
  let targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const renderCanvas = (w, h) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas is unavailable to compress screenshot.');
    }
    // Paint solid white backdrop in case screenshot has alpha channel
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  };

  const candidates = [
    { mime: 'image/webp', ext: 'webp', quality: 0.82, scaleFactor: 1 },
    { mime: 'image/webp', ext: 'webp', quality: 0.68, scaleFactor: 1 },
    { mime: 'image/webp', ext: 'webp', quality: 0.58, scaleFactor: 0.78 },
    { mime: 'image/jpeg', ext: 'jpg', quality: 0.8, scaleFactor: 1 },
    { mime: 'image/jpeg', ext: 'jpg', quality: 0.65, scaleFactor: 0.75 },
  ];

  let chosenBlob = null;
  let chosenWidth = targetWidth;
  let chosenHeight = targetHeight;

  for (const step of candidates) {
    const w = Math.max(1, Math.round(targetWidth * step.scaleFactor));
    const h = Math.max(1, Math.round(targetHeight * step.scaleFactor));
    const canvas = renderCanvas(w, h);
    const blob = await canvasToBlob(canvas, step.mime, step.quality);
    if (!blob) continue;
    // Some older browsers ignore image/webp and emit image/png; prefer actual requested/supported format
    const actualMime = String(blob.type || step.mime).toLowerCase();
    if (step.mime === 'image/webp' && actualMime !== 'image/webp') {
      continue;
    }
    if (blob.size <= MAX_TARGET_BYTES) {
      chosenBlob = blob;
      chosenWidth = w;
      chosenHeight = h;
      break;
    }
  }

  if (!chosenBlob) {
    throw new Error('Could not compress screenshot below 1.5 MB. Please crop the screenshot slightly and retry.');
  }

  const finalMime = String(chosenBlob.type || 'image/webp').toLowerCase() === 'image/jpeg'
    ? 'image/jpeg'
    : String(chosenBlob.type || 'image/webp').toLowerCase() === 'image/png'
      ? 'image/png'
      : 'image/webp';
  const ext = finalMime === 'image/jpeg' ? 'jpg' : finalMime === 'image/png' ? 'png' : 'webp';

  const outputFile =
    typeof File === 'function'
      ? new File([chosenBlob], `payment-proof.${ext}`, { type: finalMime })
      : chosenBlob;

  return {
    blob: chosenBlob,
    file: outputFile,
    mimeType: finalMime,
    ext,
    originalBytes: file.size,
    compressedBytes: chosenBlob.size,
    width: chosenWidth,
    height: chosenHeight,
    previewUrl: URL.createObjectURL(chosenBlob),
  };
}
