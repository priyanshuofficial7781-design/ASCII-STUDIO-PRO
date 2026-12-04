import type { AsciiGrid, CropTransform, EditorSettings, RenderQuality } from '../types/models';
import { processPixelsToAscii, type WorkerProcessResponse } from './asciiWorker';

const QUALITY_MAX_COLS: Record<RenderQuality, number> = {
  low: 120,
  medium: 185,
  high: 260,
};

/**
 * Loads an image source (data URL, object URL, or asset URL) into an HTMLImageElement.
 */
export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode the selected image.'));
    img.src = src;
  });
}

/**
 * Produces a cropped, rotated, and flipped source canvas from an image element.
 */
export function buildTransformedSourceCanvas(
  img: HTMLImageElement,
  crop: CropTransform,
  maxDimension = 1280
): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const sx = Math.max(0, Math.min(natW - 1, Math.round(crop.x * natW)));
  const sy = Math.max(0, Math.min(natH - 1, Math.round(crop.y * natH)));
  const sw = Math.max(1, Math.min(natW - sx, Math.round(crop.width * natW)));
  const sh = Math.max(1, Math.min(natH - sy, Math.round(crop.height * natH)));

  const swapped = crop.rotation === 90 || crop.rotation === 270;
  let outW = swapped ? sh : sw;
  let outH = swapped ? sw : sh;

  // Limit memory usage for very large high-res camera uploads
  if (Math.max(outW, outH) > maxDimension) {
    const ratio = maxDimension / Math.max(outW, outH);
    outW = Math.max(1, Math.round(outW * ratio));
    outH = Math.max(1, Math.round(outH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((crop.rotation * Math.PI) / 180);
  ctx.scale(crop.flipX ? -1 : 1, crop.flipY ? -1 : 1);

  const drawW = swapped ? outH : outW;
  const drawH = swapped ? outW : outH;
  ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  return canvas;
}

/**
 * Samples pixel data from a source canvas at the target ASCII grid resolution,
 * compensating for monospace character aspect ratio (~0.56 width-to-height).
 */
export function sampleImageGridPixels(
  sourceCanvas: HTMLCanvasElement,
  settings: EditorSettings,
  quality: RenderQuality = 'high'
): { width: number; height: number; rgba: Uint8ClampedArray } {
  const maxCols = QUALITY_MAX_COLS[quality] ?? 220;
  const cols = Math.max(24, Math.min(maxCols, Math.round(settings.resolution)));

  const charAspect = (0.6 + settings.letterSpacing / Math.max(6, settings.charSize)) /
    Math.max(0.65, settings.lineHeight);
  const srcRatio = sourceCanvas.height / Math.max(1, sourceCanvas.width);
  const rows = Math.max(16, Math.min(260, Math.round(cols * srcRatio * charAspect)));

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = cols;
  sampleCanvas.height = rows;
  const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { width: cols, height: rows, rgba: new Uint8ClampedArray(cols * rows * 4) };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = quality === 'low' ? 'low' : 'high';
  ctx.drawImage(sourceCanvas, 0, 0, cols, rows);
  const imgData = ctx.getImageData(0, 0, cols, rows);

  return { width: cols, height: rows, rgba: imgData.data };
}

/**
 * Managed Web Worker ASCII engine with automatic stale-job cancellation and clean disposal.
 */
export class AsciiEngineService {
  private worker: Worker | null = null;
  private latestJobId = 0;
  private pending = new Map<
    number,
    { resolve: (grid: AsciiGrid) => void; reject: (err: Error) => void }
  >();

  constructor() {
    this.initWorker();
  }

  private initWorker() {
    if (typeof Worker === 'undefined') return;
    try {
      this.worker = new Worker(new URL('./asciiWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<WorkerProcessResponse>) => {
        const { jobId, ...grid } = event.data;
        const entry = this.pending.get(jobId);
        if (!entry) return;
        this.pending.delete(jobId);
        if (jobId < this.latestJobId) {
          // Superseded by a newer update
          return;
        }
        entry.resolve(grid);
      };
      this.worker.onerror = () => {
        // Fallback gracefully to synchronous local processing
        this.worker?.terminate();
        this.worker = null;
      };
    } catch {
      this.worker = null;
    }
  }

  public async convertCanvas(
    sourceCanvas: HTMLCanvasElement,
    settings: EditorSettings,
    quality: RenderQuality = 'high'
  ): Promise<AsciiGrid> {
    const jobId = ++this.latestJobId;
    const { width, height, rgba } = sampleImageGridPixels(sourceCanvas, settings, quality);

    if (!this.worker) {
      return processPixelsToAscii(rgba, width, height, settings);
    }

    return new Promise<AsciiGrid>((resolve, reject) => {
      // Clear superseded pending resolvers silently
      this.pending.clear();
      this.pending.set(jobId, { resolve, reject });
      const copy = new Uint8ClampedArray(rgba);
      this.worker!.postMessage(
        {
          jobId,
          width,
          height,
          rgba: copy,
          settings,
        },
        [copy.buffer]
      );
    });
  }

  public dispose() {
    this.pending.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

/**
 * Synchronous helper for one-off gallery thumbnails or exports.
 */
export function convertCanvasSync(
  sourceCanvas: HTMLCanvasElement,
  settings: EditorSettings,
  quality: RenderQuality = 'medium'
): AsciiGrid {
  const { width, height, rgba } = sampleImageGridPixels(sourceCanvas, settings, quality);
  return processPixelsToAscii(rgba, width, height, settings);
}
