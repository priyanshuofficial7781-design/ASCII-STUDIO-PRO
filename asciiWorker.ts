import type { EditorSettings } from '../types/models';
import { computeBackgroundAlphaMask } from './backgroundRemover';

export interface WorkerProcessRequest {
  jobId: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  settings: EditorSettings;
}

export interface WorkerProcessResponse {
  jobId: number;
  cols: number;
  rows: number;
  chars: string[];
  colors: string[];
  luminances: Float32Array;
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  sourceWidth: number;
  sourceHeight: number;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [isNaN(r) ? 226 : r, isNaN(g) ? 232 : g, isNaN(b) ? 240 : b];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (isNaN(num)) return [226, 232, 240];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function processPixelsToAscii(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  settings: EditorSettings
): Omit<WorkerProcessResponse, 'jobId'> {
  const cols = width;
  const rows = height;
  const total = cols * rows;

  const working = new Float32Array(total * 3);

  // Copy initial RGB
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const o = i * 3;
    working[o] = rgba[idx];
    working[o + 1] = rgba[idx + 1];
    working[o + 2] = rgba[idx + 2];
  }

  // Combined 3x3 sharpening pass + Face Clarity & Detail Sharpness boost
  const clarityBoost = settings.faceClarityBoost ?? 68;
  const effectiveSharpness = settings.sharpness + clarityBoost * 0.65;
  if (effectiveSharpness > 0 && cols > 2 && rows > 2) {
    const amount = Math.min(2.35, (effectiveSharpness / 100) * 1.45);
    const sharpened = new Float32Array(working);
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < cols - 1; x++) {
        const c = (y * cols + x) * 3;
        const n = ((y - 1) * cols + x) * 3;
        const s = ((y + 1) * cols + x) * 3;
        const w = (y * cols + (x - 1)) * 3;
        const e = (y * cols + (x + 1)) * 3;
        for (let ch = 0; ch < 3; ch++) {
          const lap =
            working[c + ch] * 5 -
            working[n + ch] -
            working[s + ch] -
            working[w + ch] -
            working[e + ch];
          sharpened[c + ch] = working[c + ch] + (lap - working[c + ch]) * amount;
        }
      }
    }
    working.set(sharpened);
  }

  const ramp =
    settings.characterRamp && settings.characterRamp.length >= 2
      ? settings.characterRamp
      : ' .:-=+*#%@';
  const rampLen = ramp.length;

  const brightnessOffset = (settings.brightness / 100) * 128;
  const contrastFactor =
    settings.contrast >= 0
      ? 1 + (settings.contrast / 100) * 2.15
      : Math.max(0.15, 1 + settings.contrast / 115);
  const invGamma = 1 / Math.max(0.2, settings.gamma);
  const satFactor = settings.saturation / 100;
  const densityExp = Math.max(0.35, 1 / Math.max(0.25, settings.density));
  const clarityNorm = Math.max(0, Math.min(1, clarityBoost / 100));

  const [fgR, fgG, fgB] = hexToRgb(settings.foregroundColor);
  const [gradR1, gradG1, gradB1] = hexToRgb(settings.gradientStartColor);
  const [gradR2, gradG2, gradB2] = hexToRgb(settings.gradientEndColor);
  const rad = ((settings.gradientAngle % 360) * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  const fgMask = settings.removeBackground
    ? computeBackgroundAlphaMask(
        rgba,
        cols,
        rows,
        settings.bgRemovalMode ?? 'auto-portrait',
        settings.bgRemovalThreshold ?? 52,
        settings.bgRemovalFeather ?? 35
      )
    : null;

  const chars = new Array<string>(total);
  const colors = new Array<string>(total);
  const luminances = new Float32Array(total);
  const outR = new Uint8Array(total);
  const outG = new Uint8Array(total);
  const outB = new Uint8Array(total);

  for (let y = 0; y < rows; y++) {
    const ny = rows > 1 ? y / (rows - 1) - 0.5 : 0;
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const o = i * 3;
      const fgWeight = fgMask ? fgMask[i] : 1.0;

      // Completely strip removed background cells so subject stands out razor-sharp
      if (fgWeight < 0.08) {
        luminances[i] = 0;
        chars[i] = ' ';
        outR[i] = 0;
        outG[i] = 0;
        outB[i] = 0;
        colors[i] = 'rgb(0,0,0)';
        continue;
      }

      const alpha = (rgba[i * 4 + 3] / 255) * fgWeight;

      // Brightness + Contrast
      let r = (working[o] - 128) * contrastFactor + 128 + brightnessOffset;
      let g = (working[o + 1] - 128) * contrastFactor + 128 + brightnessOffset;
      let b = (working[o + 2] - 128) * contrastFactor + 128 + brightnessOffset;

      r = Math.max(0, Math.min(255, r));
      g = Math.max(0, Math.min(255, g));
      b = Math.max(0, Math.min(255, b));

      // Gamma correction
      if (Math.abs(settings.gamma - 1) > 0.01) {
        r = Math.pow(r / 255, invGamma) * 255;
        g = Math.pow(g / 255, invGamma) * 255;
        b = Math.pow(b / 255, invGamma) * 255;
      }

      // Perceptual luminance (Rec. 709)
      const lumRaw = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

      // Saturation adjustment
      if (Math.abs(satFactor - 1) > 0.01) {
        const gray = lumRaw * 255;
        r = gray + (r - gray) * satFactor;
        g = gray + (g - gray) * satFactor;
        b = gray + (b - gray) * satFactor;
      }

      let lum = Math.max(0, Math.min(1, lumRaw * alpha));

      // Adaptive facial shadow & midtone clarity lift so eyes, irises, and lips don't drop out on black canvas
      if (clarityNorm > 0.01 && lum > 0.03) {
        const lifted = Math.pow(lum, 1 - clarityNorm * 0.22);
        // Subtle S-curve micro-contrast for facial contours
        const sCurve = lifted * lifted * (3 - 2 * lifted);
        lum = lum * (1 - clarityNorm * 0.65) + (lifted * 0.65 + sCurve * 0.35) * (clarityNorm * 0.65);
        // Also gently lift dark RGB channels so eyes/hair retain rich color visibility
        const rgbBoost = 1 + clarityNorm * 0.18 * (1 - lumRaw * 0.5);
        r = Math.min(255, r * rgbBoost) * fgWeight;
        g = Math.min(255, g * rgbBoost) * fgWeight;
        b = Math.min(255, b * rgbBoost) * fgWeight;
      } else if (fgWeight < 0.99) {
        r *= fgWeight;
        g *= fgWeight;
        b *= fgWeight;
      }

      // Invert mode or toggle
      const shouldInvert =
        settings.mode === 'inverted' ? !settings.invert : settings.invert;
      if (shouldInvert) {
        lum = 1 - lum;
      }

      // Apply character density shaping curve
      const shapedLum = Math.max(0, Math.min(1, Math.pow(lum, densityExp)));
      luminances[i] = shapedLum;

      const rampIndex = Math.min(
        rampLen - 1,
        Math.max(0, Math.round(shapedLum * (rampLen - 1)))
      );
      chars[i] = ramp[rampIndex];

      // Determine final character RGB color based on active ASCII mode
      let cr = fgR;
      let cg = fgG;
      let cb = fgB;

      if (settings.mode === 'color') {
        cr = clampByte(r);
        cg = clampByte(g);
        cb = clampByte(b);
      } else if (settings.mode === 'gradient') {
        const nx = cols > 1 ? x / (cols - 1) - 0.5 : 0;
        const proj = Math.max(0, Math.min(1, nx * cosA + ny * sinA + 0.5));
        const lumBoost = 0.4 + shapedLum * 0.65;
        cr = clampByte((gradR1 + (gradR2 - gradR1) * proj) * lumBoost);
        cg = clampByte((gradG1 + (gradG2 - gradG1) * proj) * lumBoost);
        cb = clampByte((gradB1 + (gradB2 - gradB1) * proj) * lumBoost);
      } else if (settings.mode === 'terminal') {
        const boost = 0.25 + shapedLum * 0.85;
        cr = clampByte(fgR * boost);
        cg = clampByte(fgG * boost);
        cb = clampByte(fgB * boost);
      } else {
        // classic, detailed, minimal, inverted, custom: tone-modulated foreground
        const tone = settings.mode === 'minimal' ? 0.55 + shapedLum * 0.45 : 0.35 + shapedLum * 0.65;
        if (shouldInvert && settings.backgroundColor.toLowerCase() === '#f8fafc') {
          cr = fgR;
          cg = fgG;
          cb = fgB;
        } else {
          cr = clampByte(fgR * tone);
          cg = clampByte(fgG * tone);
          cb = clampByte(fgB * tone);
        }
      }

      outR[i] = cr;
      outG[i] = cg;
      outB[i] = cb;
      colors[i] = `rgb(${cr},${cg},${cb})`;
    }
  }

  return {
    cols,
    rows,
    chars,
    colors,
    luminances,
    r: outR,
    g: outG,
    b: outB,
    sourceWidth: width,
    sourceHeight: height,
  };
}

// Web Worker message listener when executed inside a Worker context
if (typeof self !== 'undefined' && typeof (self as unknown as Worker).postMessage === 'function' && typeof window === 'undefined') {
  self.onmessage = (event: MessageEvent<WorkerProcessRequest>) => {
    const { jobId, width, height, rgba, settings } = event.data;
    const result = processPixelsToAscii(rgba, width, height, settings);
    const response: WorkerProcessResponse = {
      jobId,
      ...result,
    };
    (self as unknown as Worker).postMessage(response, [
      result.luminances.buffer,
      result.r.buffer,
      result.g.buffer,
      result.b.buffer,
    ]);
  };
}
