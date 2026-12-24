import imageCompression from 'browser-image-compression';

export const MAX_BYTES = 80 * 1024;
const DIMENSIONS = [800, 640, 480];
const QUALITIES = [0.82, 0.72, 0.62, 0.52, 0.42];

async function encodeWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const native = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', quality));
  if (native?.type === 'image/webp') return native;
  // Safari cannot encode WebP and silently returns PNG: use libwebp compiled to WASM.
  const { default: encode } = await import('@jsquash/webp/encode');
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  return new Blob([await encode(pixels, { quality: Math.round(quality * 100) })], { type: 'image/webp' });
}

async function toCanvas(file: File, maxSide: number): Promise<HTMLCanvasElement> {
  // useWebWorker must stay false: the library's worker loads a script from a CDN, which the CSP blocks.
  const resized = await imageCompression(file, {
    maxWidthOrHeight: maxSide, maxSizeMB: 2, fileType: 'image/jpeg', initialQuality: 0.92, useWebWorker: false,
  });
  const bitmap = await createImageBitmap(resized);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** Returns a WebP of at most 80 KB and 800 px, or throws. Nothing is uploaded on failure. */
export async function compressToWebp(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file');
  for (const side of DIMENSIONS) {
    const canvas = await toCanvas(file, side);
    for (const quality of QUALITIES) {
      const blob = await encodeWebp(canvas, quality);
      if (blob.size <= MAX_BYTES) return blob;
    }
  }
  throw new Error('This photo cannot be reduced below 80 KB. Try a simpler background.');
}
