import { readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import { applyEnhance, type EnhanceMode } from '../utils/imageEnhance.ts';

export interface WorkerDecodeRequest {
  id: number;
  imageData: ImageData;
}

export interface WorkerDecodeResponse {
  id: number;
  result: {
    text: string;
    passesUsed: string;
  } | null;
}

const ENHANCE_MODES: EnhanceMode[] = [
  'original',
  'grayscale-contrast',
  'sharpen',
  'high-contrast',
  'inverted',
  'upscale-2x',
];

const BINARIZERS: ReaderOptions['binarizer'][] = [
  'LocalAverage',
  'GlobalHistogram',
  'FixedThreshold',
];

const BASE_OPTIONS: ReaderOptions = {
  formats: ['QRCode'],
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDownscale: true,
  tryDenoise: true,
  downscaleThreshold: 700,
  downscaleFactor: 2,
  maxNumberOfSymbols: 1,
  isPure: false,
};

async function decodeImageData(
  imageData: ImageData,
  mode: EnhanceMode,
  binarizer: ReaderOptions['binarizer'],
): Promise<string | null> {
  const enhanced = applyEnhance(imageData, mode);
  const results = await readBarcodes(enhanced, {
    ...BASE_OPTIONS,
    binarizer,
  });

  const valid = results.find((r) => r.isValid && r.text.length > 0);
  return valid?.text ?? null;
}

self.onmessage = async (event: MessageEvent<WorkerDecodeRequest>) => {
  const { id, imageData } = event.data;

  try {
    for (const mode of ENHANCE_MODES) {
      for (const binarizer of BINARIZERS) {
        const text = await decodeImageData(imageData, mode, binarizer);
        if (text) {
          const response: WorkerDecodeResponse = {
            id,
            result: { text, passesUsed: `${mode} + ${binarizer}` },
          };
          self.postMessage(response);
          return;
        }
      }
    }

    const response: WorkerDecodeResponse = { id, result: null };
    self.postMessage(response);
  } catch {
    const response: WorkerDecodeResponse = { id, result: null };
    self.postMessage(response);
  }
};
