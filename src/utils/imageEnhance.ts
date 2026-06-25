export type EnhanceMode =
  | 'original'
  | 'grayscale-contrast'
  | 'sharpen'
  | 'high-contrast'
  | 'inverted'
  | 'upscale-2x';

export function cloneImageData(source: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(255, value));
}

export function toGrayscaleContrast(imageData: ImageData, contrast = 1.6): ImageData {
  const out = cloneImageData(imageData);
  const { data } = out;

  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const adjusted = clamp((gray - 128) * contrast + 128);
    data[i] = adjusted;
    data[i + 1] = adjusted;
    data[i + 2] = adjusted;
  }

  return out;
}

export function sharpen(imageData: ImageData, amount = 0.8): ImageData {
  const src = imageData.data;
  const out = cloneImageData(imageData);
  const dst = out.data;
  const w = imageData.width;
  const h = imageData.height;

  const kernel = [0, -1, 0, -1, 5, -1, 0, -1, 0];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        let ki = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const idx = ((y + ky) * w + (x + kx)) * 4 + c;
            sum += src[idx] * kernel[ki++];
          }
        }
        const idx = (y * w + x) * 4 + c;
        dst[idx] = clamp(src[idx] * (1 - amount) + sum * amount);
      }
    }
  }

  return out;
}

export function highContrast(imageData: ImageData, threshold = 140): ImageData {
  const out = toGrayscaleContrast(imageData, 2.2);
  const { data } = out;

  for (let i = 0; i < data.length; i += 4) {
    const v = data[i] >= threshold ? 255 : 0;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
  }

  return out;
}

export function invert(imageData: ImageData): ImageData {
  const out = cloneImageData(imageData);
  const { data } = out;

  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
  }

  return out;
}

export function upscale(imageData: ImageData, scale: number): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(imageData.width * scale);
  canvas.height = Math.round(imageData.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return imageData;

  const temp = document.createElement('canvas');
  temp.width = imageData.width;
  temp.height = imageData.height;
  temp.getContext('2d')!.putImageData(imageData, 0, 0);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(temp, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

export function applyEnhance(imageData: ImageData, mode: EnhanceMode): ImageData {
  switch (mode) {
    case 'original':
      return cloneImageData(imageData);
    case 'grayscale-contrast':
      return toGrayscaleContrast(imageData);
    case 'sharpen':
      return sharpen(toGrayscaleContrast(imageData));
    case 'high-contrast':
      return highContrast(imageData);
    case 'inverted':
      return invert(toGrayscaleContrast(imageData));
    case 'upscale-2x':
      return upscale(toGrayscaleContrast(imageData), 2);
    default:
      return cloneImageData(imageData);
  }
}

export function cropCenter(imageData: ImageData, ratio = 0.72): ImageData {
  const cropW = Math.round(imageData.width * ratio);
  const cropH = Math.round(imageData.height * ratio);
  const x = Math.round((imageData.width - cropW) / 2);
  const y = Math.round((imageData.height - cropH) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = cropW;
  canvas.height = cropH;
  const ctx = canvas.getContext('2d')!;
  const temp = document.createElement('canvas');
  temp.width = imageData.width;
  temp.height = imageData.height;
  temp.getContext('2d')!.putImageData(imageData, 0, 0);
  ctx.drawImage(temp, x, y, cropW, cropH, 0, 0, cropW, cropH);
  return ctx.getImageData(0, 0, cropW, cropH);
}
