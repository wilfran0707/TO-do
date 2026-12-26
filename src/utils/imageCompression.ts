export interface CompressedReceiptResult {
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
}

const MAX_DIMENSION = 1400;
const TARGET_QUALITY = 0.78;

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo comprimir la imagen.'));
      },
      type,
      quality
    );
  });
}

async function decodeImage(
  file: Blob
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      close: () => bitmap.close(),
    };
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        close: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Formato de imagen no compatible.'));
    };
    img.src = url;
  });
}

export async function compressReceiptImage(file: File | Blob): Promise<CompressedReceiptResult> {
  const originalSize = file.size;
  const decoded = await decodeImage(file);

  try {
    const longest = Math.max(decoded.width, decoded.height);
    const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1;
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo de compresión.');
    }

    // White background so transparent PNG receipts compress cleanly in JPEG/WebP
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    decoded.draw(ctx, width, height);

    let blob = await canvasToBlob(canvas, 'image/webp', TARGET_QUALITY);
    // Safari / older browsers sometimes ignore image/webp and emit image/png
    if (blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', TARGET_QUALITY);
    }

    // If an already tiny file grew after re-encoding, keep JPEG fallback or original if smaller
    if (blob.size > originalSize && file.type.startsWith('image/') && longest <= MAX_DIMENSION) {
      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.72);
      if (jpegBlob.size < blob.size) blob = jpegBlob;
    }

    return {
      blob,
      mimeType: blob.type || 'image/jpeg',
      width,
      height,
      originalSize,
      compressedSize: blob.size,
    };
  } finally {
    decoded.close();
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Error leyendo archivo.'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Error leyendo archivo.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, body] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(body || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
