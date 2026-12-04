import type { BgRemovalMode } from '../types/models';

interface ColorCluster {
  r: number;
  g: number;
  b: number;
  lum: number;
  count: number;
}

/**
 * Perceptual color distance in weighted RGB + luminance space (0..255 scale).
 */
function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const wR = 2 + rMean / 256;
  const wG = 4.0;
  const wB = 2 + (255 - rMean) / 256;
  return Math.sqrt(wR * dr * dr + wG * dg * dg + wB * db * db) / 3.0;
}

/**
 * Samples the outer border perimeter of the image (top edge, left edge, right edge,
 * and bottom corners while excluding the bottom-center torso region) and clusters
 * the dominant background colors.
 */
function extractBorderClusters(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): ColorCluster[] {
  const clusters: ColorCluster[] = [];
  const mergeDist = 24;

  const addSample = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 32) return;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      if (colorDist(r, g, b, c.r, c.g, c.b) < mergeDist) {
        const nextCount = c.count + 1;
        c.r = (c.r * c.count + r) / nextCount;
        c.g = (c.g * c.count + g) / nextCount;
        c.b = (c.b * c.count + b) / nextCount;
        c.lum = (c.lum * c.count + lum) / nextCount;
        c.count = nextCount;
        return;
      }
    }
    if (clusters.length < 10) {
      clusters.push({ r, g, b, lum, count: 1 });
    }
  };

  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));

  // Top edge (full width)
  for (let x = 0; x < width; x += stepX) {
    addSample(x, 0);
    if (height > 2) addSample(x, 1);
  }

  // Left and Right edges (top 88% height)
  const maxSideY = Math.floor(height * 0.88);
  for (let y = 0; y < maxSideY; y += stepY) {
    addSample(0, y);
    addSample(width - 1, y);
    if (width > 3) {
      addSample(1, y);
      addSample(width - 2, y);
    }
  }

  // Bottom-left and bottom-right corners (outer 18% width each)
  const cornerW = Math.max(1, Math.floor(width * 0.18));
  for (let x = 0; x < cornerW; x += stepX) {
    addSample(x, height - 1);
    addSample(width - 1 - x, height - 1);
  }

  clusters.sort((a, b) => b.count - a.count);
  return clusters.slice(0, 5);
}

/**
 * Computes a foreground alpha mask (0.0 = removed background, 1.0 = foreground subject)
 * for an RGBA buffer of dimensions `width x height`.
 * Runs in < 0.8ms on ASCII grid dimensions (e.g. 132x150) inside the Web Worker.
 */
export function computeBackgroundAlphaMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  mode: BgRemovalMode = 'auto-portrait',
  threshold = 52,
  feather = 35
): Float32Array {
  const total = width * height;
  const mask = new Float32Array(total);
  mask.fill(1.0);

  if (total === 0) return mask;

  const normThresh = Math.max(5, Math.min(95, threshold)) / 100;
  const featherSpan = Math.max(0.04, (Math.max(0, Math.min(100, feather)) / 100) * 0.45);

  if (mode === 'luminance-dark' || mode === 'luminance-light') {
    const cutoff = normThresh * 215;
    const fRange = Math.max(8, featherSpan * 180);
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const a = rgba[idx + 3] / 255;
      if (a < 0.05) {
        mask[i] = 0;
        continue;
      }
      const lum = 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
      const delta = mode === 'luminance-dark' ? lum - cutoff : 255 - cutoff - lum;
      if (delta <= 0) {
        mask[i] = 0;
      } else if (delta < fRange) {
        const t = delta / fRange;
        mask[i] = t * t * (3 - 2 * t) * a;
      } else {
        mask[i] = a;
      }
    }
    return mask;
  }

  const clusters = extractBorderClusters(rgba, width, height);
  if (clusters.length === 0) return mask;

  const primaryClusters = mode === 'color-key' ? clusters.slice(0, 2) : clusters;

  // Tolerance in weighted color space (18 .. 115)
  const baseTol = 18 + normThresh * 92;
  const softRange = Math.max(6, featherSpan * 75);

  if (mode === 'color-key') {
    for (let i = 0; i < total; i++) {
      const idx = i * 4;
      const a = rgba[idx + 3] / 255;
      if (a < 0.05) {
        mask[i] = 0;
        continue;
      }
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      let minDist = 999;
      for (let c = 0; c < primaryClusters.length; c++) {
        const cl = primaryClusters[c];
        const d = colorDist(r, g, b, cl.r, cl.g, cl.b);
        if (d < minDist) minDist = d;
      }
      const diff = minDist - baseTol;
      if (diff <= 0) {
        mask[i] = 0;
      } else if (diff < softRange) {
        const t = diff / softRange;
        mask[i] = t * t * (3 - 2 * t) * a;
      } else {
        mask[i] = a;
      }
    }
    return mask;
  }

  // ============================================================================
  // AUTO-PORTRAIT MODE: Border Flood-Connected Matting + Subject Core Protection
  // ============================================================================
  // 1. Compute per-cell minimum distance to border background clusters
  //    plus a portrait subject core prior (protects central face & lower torso)
  const bgScore = new Float32Array(total); // > 0 means likely background
  for (let y = 0; y < height; y++) {
    const ny = height > 1 ? y / (height - 1) : 0.5;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const idx = i * 4;
      if (rgba[idx + 3] < 16) {
        bgScore[i] = 100;
        continue;
      }
      const nx = width > 1 ? x / (width - 1) : 0.5;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];

      let minDist = 999;
      for (let c = 0; c < primaryClusters.length; c++) {
        const cl = primaryClusters[c];
        const d = colorDist(r, g, b, cl.r, cl.g, cl.b);
        if (d < minDist) minDist = d;
      }

      // Subject Core Protection Prior:
      // Head/Face ellipse centered at (0.5, 0.42) and Shoulders/Torso centered at (0.5, 0.85)
      const headEll =
        Math.pow((nx - 0.5) / 0.24, 2) + Math.pow((ny - 0.42) / 0.29, 2);
      const torsoEll =
        Math.pow((nx - 0.5) / 0.36, 2) + Math.pow((ny - 0.88) / 0.28, 2);
      const subjectPrior = Math.max(
        0,
        1 - Math.min(headEll, torsoEll)
      );

      // Inside the core face/torso, require a much closer match to background to remove
      const localTol = baseTol * (1 - subjectPrior * 0.58);
      bgScore[i] = localTol + softRange - minDist;
    }
  }

  // 2. Flood-fill from outer border seeds so interior facial features (eyes, teeth, shirt)
  //    that happen to share a color with the wall are NEVER punched out!
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const i = y * width + x;
    if (visited[i] === 0 && bgScore[i] > 0) {
      visited[i] = 1;
      queue[qTail++] = i;
    }
  };

  // Seed top edge
  for (let x = 0; x < width; x++) {
    tryEnqueue(x, 0);
  }
  // Seed left and right edges
  for (let y = 0; y < height; y++) {
    tryEnqueue(0, y);
    tryEnqueue(width - 1, y);
  }
  // Seed outer bottom corners (outer 22% each side)
  const botCornerW = Math.floor(width * 0.22);
  for (let x = 0; x < botCornerW; x++) {
    tryEnqueue(x, height - 1);
    tryEnqueue(width - 1 - x, height - 1);
  }

  // 4-connected + diagonal BFS flood propagation
  while (qHead < qTail) {
    const curr = queue[qHead++];
    const cy = (curr / width) | 0;
    const cx = curr - cy * width;
    const currScore = bgScore[curr];

    // Check neighbors
    for (let dy = -1; dy <= 1; dy++) {
      const ny = cy + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        if (nx < 0 || nx >= width) continue;
        const ni = ny * width + nx;
        if (visited[ni] === 1) continue;

        // Also check local gradient continuity with current background pixel
        const cIdx = curr * 4;
        const nIdx = ni * 4;
        const stepDist = colorDist(
          rgba[cIdx],
          rgba[cIdx + 1],
          rgba[cIdx + 2],
          rgba[nIdx],
          rgba[nIdx + 1],
          rgba[nIdx + 2]
        );

        if (bgScore[ni] > 0 || (currScore > softRange * 0.4 && stepDist < 14 + normThresh * 18)) {
          visited[ni] = 1;
          if (bgScore[ni] <= 0) {
            bgScore[ni] = softRange * 0.5;
          }
          queue[qTail++] = ni;
        }
      }
    }
  }

  // 3. Convert flood-visited background scores into smooth feathered foreground alpha (0..1)
  const rawMask = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const a = rgba[i * 4 + 3] / 255;
    if (a < 0.05) {
      rawMask[i] = 0;
      continue;
    }
    if (visited[i] === 1) {
      const score = bgScore[i];
      if (score >= softRange) {
        rawMask[i] = 0;
      } else {
        const fg = 1 - Math.max(0, score) / softRange;
        rawMask[i] = fg * fg * (3 - 2 * fg) * a;
      }
    } else {
      rawMask[i] = a;
    }
  }

  // 4. 3x3 Edge Feathering pass along the subject boundary for silky hair & shoulder edges
  if (feather > 5 && width > 4 && height > 4) {
    const blend = Math.min(0.65, (feather / 100) * 0.65);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const center = rawMask[i];
        // Only smooth boundary cells where neighbors differ
        const n = rawMask[i - width];
        const s = rawMask[i + width];
        const w = rawMask[i - 1];
        const e = rawMask[i + 1];
        if (n !== center || s !== center || w !== center || e !== center) {
          const avg = (center * 2 + n + s + w + e) / 6;
          mask[i] = center * (1 - blend) + avg * blend;
        } else {
          mask[i] = center;
        }
      }
    }
  } else {
    mask.set(rawMask);
  }

  return mask;
}
