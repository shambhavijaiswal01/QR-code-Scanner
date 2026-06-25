import type { ScanResult } from '../types/aadhaar.ts';
import type { WorkerDecodeRequest, WorkerDecodeResponse } from '../workers/qrWorker.ts';
import { cropCenter } from '../utils/imageEnhance.ts';

export type ScanStatus = 'idle' | 'starting' | 'scanning' | 'found' | 'error';

export interface CameraScannerOptions {
  onStatus?: (status: ScanStatus, message?: string) => void;
  onScan?: (result: ScanResult) => void;
  onFrame?: () => void;
}

export class CameraScanner {
  private video: HTMLVideoElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stream: MediaStream | null = null;
  private worker: Worker;
  private animationId = 0;
  private lastDecodeTime = 0;
  private decodeIntervalMs = 120;
  private pendingDecode = false;
  private requestId = 0;
  private activeRequestId = 0;
  private lastCandidate: string | null = null;
  private stableCount = 0;
  private readonly stableThreshold = 2;
  private options: CameraScannerOptions;
  private scanning = false;

  constructor(options: CameraScannerOptions = {}) {
    this.options = options;
    this.video = document.createElement('video');
    this.video.playsInline = true;
    this.video.muted = true;

    this.canvas = document.createElement('canvas');
    const context = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas 2D context unavailable');
    this.ctx = context;

    this.worker = new Worker(new URL('../workers/qrWorker.ts', import.meta.url), {
      type: 'module',
    });

    this.worker.onmessage = (event: MessageEvent<WorkerDecodeResponse>) => {
      if (event.data.id !== this.activeRequestId) return;
      this.pendingDecode = false;

      const payload = event.data.result;
      if (!payload) return;

      if (payload.text === this.lastCandidate) {
        this.stableCount += 1;
      } else {
        this.lastCandidate = payload.text;
        this.stableCount = 1;
      }

      if (this.stableCount >= this.stableThreshold) {
        this.options.onScan?.({
          text: payload.text,
          format: 'QRCode',
          passesUsed: payload.passesUsed,
        });
        this.stopScanLoop();
        this.options.onStatus?.('found', 'QR code detected');
      }
    };
  }

  getVideoElement(): HTMLVideoElement {
    return this.video;
  }

  async start(): Promise<void> {
    this.options.onStatus?.('starting', 'Requesting camera access…');

    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920, min: 1280 },
        height: { ideal: 1080, min: 720 },
        frameRate: { ideal: 30, min: 15 },
      },
    };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: true,
      });
    }

    this.video.srcObject = this.stream;
    await this.video.play();

    this.scanning = true;
    this.lastCandidate = null;
    this.stableCount = 0;
    this.options.onStatus?.('scanning', 'Align the Aadhaar QR inside the frame');
    this.startScanLoop();
  }

  stop(): void {
    this.stopScanLoop();
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.scanning = false;
    this.options.onStatus?.('idle');
  }

  reset(): void {
    this.lastCandidate = null;
    this.stableCount = 0;
    if (this.scanning) {
      this.options.onStatus?.('scanning', 'Align the Aadhaar QR inside the frame');
      this.startScanLoop();
    }
  }

  async scanFile(file: File): Promise<ScanResult | null> {
    const bitmap = await createImageBitmap(file);
    this.canvas.width = bitmap.width;
    this.canvas.height = bitmap.height;
    this.ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    const imageData = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    return this.decodeOnce(imageData);
  }

  private startScanLoop(): void {
    this.stopScanLoop();
    const tick = (time: number) => {
      if (!this.scanning) return;
      this.options.onFrame?.();

      if (
        this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        !this.pendingDecode &&
        time - this.lastDecodeTime >= this.decodeIntervalMs
      ) {
        this.lastDecodeTime = time;
        this.captureAndDecode();
      }

      this.animationId = requestAnimationFrame(tick);
    };
    this.animationId = requestAnimationFrame(tick);
  }

  private stopScanLoop(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = 0;
    }
  }

  private captureAndDecode(): void {
    const width = this.video.videoWidth;
    const height = this.video.videoHeight;
    if (!width || !height) return;

    this.canvas.width = width;
    this.canvas.height = height;
    this.ctx.drawImage(this.video, 0, 0, width, height);

    const fullFrame = this.ctx.getImageData(0, 0, width, height);
    const cropped = cropCenter(fullFrame, 0.75);

    this.pendingDecode = true;
    this.requestId += 1;
    this.activeRequestId = this.requestId;

    const request: WorkerDecodeRequest = {
      id: this.activeRequestId,
      imageData: cropped,
    };

    this.worker.postMessage(request, [cropped.data.buffer]);
  }

  private decodeOnce(imageData: ImageData): Promise<ScanResult | null> {
    return new Promise((resolve) => {
      const id = ++this.requestId;
      const handler = (event: MessageEvent<WorkerDecodeResponse>) => {
        if (event.data.id !== id) return;
        this.worker.removeEventListener('message', handler);
        const payload = event.data.result;
        resolve(
          payload
            ? {
                text: payload.text,
                format: 'QRCode',
                passesUsed: payload.passesUsed,
              }
            : null,
        );
      };

      this.worker.addEventListener('message', handler);
      const cropped = cropCenter(imageData, 0.85);
      const request: WorkerDecodeRequest = { id, imageData: cropped };
      this.worker.postMessage(request, [cropped.data.buffer]);
    });
  }

  destroy(): void {
    this.stop();
    this.worker.terminate();
  }
}
