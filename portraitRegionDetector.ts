import type { AsciiGrid, PortraitRegions } from '../types/models';

export const DEFAULT_PORTRAIT_REGIONS: PortraitRegions = {
  leftEye: { x: 0.40, y: 0.36, rx: 0.068, ry: 0.032 },
  rightEye: { x: 0.59, y: 0.36, rx: 0.068, ry: 0.032 },
  hair: { x: 0.50, y: 0.38, radius: 0.44 },
  faceCenter: { x: 0.50, y: 0.44 },
  autoDetected: true,
};

/**
 * Automatically detects facial landmark regions (Face Center, Left Eye, Right Eye, Hair Zone)
 * from an AsciiGrid using skin-tone chrominance heuristics and horizontal eye-line luminance troughs.
 */
export function detectPortraitRegions(grid: AsciiGrid): PortraitRegions {
  const { cols, rows, r: rArr, g: gArr, b: bArr, luminances } = grid;
  if (cols < 20 || rows < 20) {
    return { ...DEFAULT_PORTRAIT_REGIONS };
  }

  let skinWeightSum = 0;
  let skinXSum = 0;
  let skinYSum = 0;
  let minSkinX = 1;
  let maxSkinX = 0;
  let minSkinY = 1;
  let maxSkinY = 0;

  // 1. Identify warm skin-tone or bright central subject cluster
  for (let row = Math.floor(rows * 0.12); row < Math.floor(rows * 0.85); row++) {
    const ny = row / (rows - 1);
    for (let col = Math.floor(cols * 0.15); col < Math.floor(cols * 0.85); col++) {
      const nx = col / (cols - 1);
      const idx = row * cols + col;
      const r = rArr[idx];
      const g = gArr[idx];
      const b = bArr[idx];
      const lum = luminances[idx];

      // Warm skin heuristic OR strong central portrait mid-highlights
      const isWarmSkin =
        r > 75 &&
        g > 40 &&
        r > g * 1.06 &&
        g >= b * 0.88 &&
        r - b > 18 &&
        lum > 0.22 &&
        lum < 0.92;

      const centerBias = 1 - Math.hypot(nx - 0.5, ny - 0.44) * 1.1;
      if (isWarmSkin && centerBias > 0.2) {
        const w = lum * centerBias;
        skinWeightSum += w;
        skinXSum += nx * w;
        skinYSum += ny * w;
        if (nx < minSkinX) minSkinX = nx;
        if (nx > maxSkinX) maxSkinX = nx;
        if (ny < minSkinY) minSkinY = ny;
        if (ny > maxSkinY) maxSkinY = ny;
      }
    }
  }

  // Fallback to general luminance centroid if monochrome or non-standard lighting
  if (skinWeightSum < 3) {
    for (let row = Math.floor(rows * 0.15); row < Math.floor(rows * 0.85); row++) {
      const ny = row / (rows - 1);
      for (let col = Math.floor(cols * 0.18); col < Math.floor(cols * 0.82); col++) {
        const nx = col / (cols - 1);
        const lum = luminances[row * cols + col];
        if (lum > 0.28) {
          skinWeightSum += lum;
          skinXSum += nx * lum;
          skinYSum += ny * lum;
          if (nx < minSkinX) minSkinX = nx;
          if (nx > maxSkinX) maxSkinX = nx;
          if (ny < minSkinY) minSkinY = ny;
          if (ny > maxSkinY) maxSkinY = ny;
        }
      }
    }
  }

  if (skinWeightSum < 1) {
    return { ...DEFAULT_PORTRAIT_REGIONS };
  }

  const faceCenterX = Math.max(0.32, Math.min(0.68, skinXSum / skinWeightSum));
  const faceCenterY = Math.max(0.32, Math.min(0.62, skinYSum / skinWeightSum));
  const faceWidth = Math.max(0.26, Math.min(0.62, maxSkinX - minSkinX));
  const faceHeight = Math.max(0.28, Math.min(0.68, maxSkinY - minSkinY));

  // 2. Scan upper-middle face band for the eye-line (dark iris/lash trough flanked by skin contrast)
  const searchTopRow = Math.max(2, Math.floor((faceCenterY - faceHeight * 0.34) * rows));
  const searchBottomRow = Math.min(rows - 3, Math.floor((faceCenterY - faceHeight * 0.02) * rows));
  const leftSearchColStart = Math.max(2, Math.floor((faceCenterX - faceWidth * 0.38) * cols));
  const leftSearchColEnd = Math.max(leftSearchColStart + 2, Math.floor((faceCenterX - faceWidth * 0.07) * cols));
  const rightSearchColStart = Math.min(cols - 4, Math.floor((faceCenterX + faceWidth * 0.07) * cols));
  const rightSearchColEnd = Math.min(cols - 2, Math.floor((faceCenterX + faceWidth * 0.38) * cols));

  let bestEyeRow = Math.floor((faceCenterY - faceHeight * 0.16) * rows);
  let bestContrastScore = -1;

  for (let r = searchTopRow; r <= searchBottomRow; r++) {
    let rowContrast = 0;
    for (let c = leftSearchColStart; c <= rightSearchColEnd; c++) {
      const idx = r * cols + c;
      const lum = luminances[idx];
      const aboveLum = luminances[Math.max(0, r - 2) * cols + c];
      const belowLum = luminances[Math.min(rows - 1, r + 2) * cols + c];
      const verticalEdge = Math.abs(aboveLum - lum) + Math.abs(belowLum - lum);
      // Eyes have high local vertical contrast + dark pupil/lash cores
      if (lum < 0.48 && (aboveLum > 0.25 || belowLum > 0.3)) {
        rowContrast += verticalEdge * (0.65 - lum);
      }
    }
    if (rowContrast > bestContrastScore) {
      bestContrastScore = rowContrast;
      bestEyeRow = r;
    }
  }

  const eyeY = Math.max(0.22, Math.min(0.52, bestEyeRow / Math.max(1, rows - 1)));

  // Find horizontal centers for Left Eye and Right Eye along bestEyeRow
  let leftEyeCol = Math.round((leftSearchColStart + leftSearchColEnd) * 0.5);
  let leftMinLum = 999;
  for (let c = leftSearchColStart; c <= leftSearchColEnd; c++) {
    const score =
      luminances[bestEyeRow * cols + c] * 0.6 +
      luminances[Math.max(0, bestEyeRow - 1) * cols + c] * 0.2 +
      luminances[Math.min(rows - 1, bestEyeRow + 1) * cols + c] * 0.2;
    if (score < leftMinLum && score > 0.03) {
      leftMinLum = score;
      leftEyeCol = c;
    }
  }

  let rightEyeCol = Math.round((rightSearchColStart + rightSearchColEnd) * 0.5);
  let rightMinLum = 999;
  for (let c = rightSearchColStart; c <= rightSearchColEnd; c++) {
    const score =
      luminances[bestEyeRow * cols + c] * 0.6 +
      luminances[Math.max(0, bestEyeRow - 1) * cols + c] * 0.2 +
      luminances[Math.min(rows - 1, bestEyeRow + 1) * cols + c] * 0.2;
    if (score < rightMinLum && score > 0.03) {
      rightMinLum = score;
      rightEyeCol = c;
    }
  }

  let leftEyeX = leftEyeCol / Math.max(1, cols - 1);
  let rightEyeX = rightEyeCol / Math.max(1, cols - 1);

  // Enforce natural inter-pupillary symmetry bounds
  if (rightEyeX - leftEyeX < 0.12 || rightEyeX - leftEyeX > 0.36) {
    leftEyeX = Math.max(0.25, faceCenterX - faceWidth * 0.21);
    rightEyeX = Math.min(0.75, faceCenterX + faceWidth * 0.21);
  }

  const eyeDist = rightEyeX - leftEyeX;
  const rx = Math.max(0.052, Math.min(0.088, eyeDist * 0.34));
  const ry = Math.max(0.025, Math.min(0.045, rx * 0.48));

  return {
    leftEye: {
      x: Number(leftEyeX.toFixed(3)),
      y: Number(eyeY.toFixed(3)),
      rx: Number(rx.toFixed(3)),
      ry: Number(ry.toFixed(3)),
    },
    rightEye: {
      x: Number(rightEyeX.toFixed(3)),
      y: Number(eyeY.toFixed(3)),
      rx: Number(rx.toFixed(3)),
      ry: Number(ry.toFixed(3)),
    },
    hair: {
      x: Number(faceCenterX.toFixed(3)),
      y: Number(Math.max(0.24, eyeY - 0.02).toFixed(3)),
      radius: Number(Math.max(0.36, Math.min(0.55, faceWidth * 0.95)).toFixed(3)),
    },
    faceCenter: {
      x: Number(faceCenterX.toFixed(3)),
      y: Number(faceCenterY.toFixed(3)),
    },
    autoDetected: true,
  };
}
