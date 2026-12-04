import type {
  AnimationSettings,
  AsciiGrid,
  EditorSettings,
  LivingPortraitConfig,
  PortraitRegions,
  RevealAnimationMode,
} from '../types/models';
import {
  ALL_REVEAL_MODES,
  DEFAULT_LIVING_PORTRAIT_CONFIG,
} from '../constants/presets';

export interface PointerRipple {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  bornAt: number; // elapsed seconds
}

export interface PointerState {
  active: boolean;
  x: number; // normalized 0..1 relative to rendered artwork rect
  y: number; // normalized 0..1
  ripples: PointerRipple[];
}

export interface RenderDimensions {
  width: number;
  height: number;
  cellW: number;
  cellH: number;
  fontSize: number;
  padX: number;
  padY: number;
}

const STATIC_GLYPHS = '.,:;i1tfLCG08@#*+-=';
const MATRIX_GLYPHS = '01#*+=-:.@%&8';
const CIPHER_GLYPHS = '0123456789ABCDEF#@$%&*+=';
const STAR_GLYPHS = '*+.:oO@#';
const EYELASH_GLYPHS = '_-~=*:';

/**
 * Ultra-fast integer bitwise hash (0..1) — replaces expensive Math.sin per-cell hashing.
 */
function fastHash(x: number, y: number, t: number): number {
  let h = (x * 374761393 + y * 668265263 + t * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function easeOutCubic(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

function easeInOutCubic(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

interface RevealSeed {
  ox: number;
  oy: number;
  igniteAt: number;
  growSpeed: number;
}

const ORGANIC_SEEDS: RevealSeed[] = [
  { ox: 0.0, oy: 0.0, igniteAt: 0.0, growSpeed: 1.08 },
  { ox: -0.05, oy: -0.04, igniteAt: 0.03, growSpeed: 1.02 },
  { ox: 0.06, oy: 0.03, igniteAt: 0.06, growSpeed: 1.04 },
  { ox: -0.03, oy: 0.08, igniteAt: 0.09, growSpeed: 0.98 },
  { ox: 0.09, oy: -0.07, igniteAt: 0.12, growSpeed: 0.99 },
  { ox: -0.11, oy: 0.02, igniteAt: 0.14, growSpeed: 0.97 },
  { ox: 0.02, oy: -0.13, igniteAt: 0.17, growSpeed: 1.0 },
  { ox: -0.08, oy: -0.15, igniteAt: 0.2, growSpeed: 0.95 },
  { ox: 0.14, oy: 0.09, igniteAt: 0.22, growSpeed: 0.98 },
  { ox: -0.15, oy: 0.14, igniteAt: 0.25, growSpeed: 0.96 },
  { ox: 0.12, oy: -0.18, igniteAt: 0.28, growSpeed: 0.95 },
  { ox: 0.0, oy: 0.21, igniteAt: 0.3, growSpeed: 0.99 },
  { ox: -0.21, oy: -0.06, igniteAt: 0.33, growSpeed: 0.96 },
  { ox: 0.22, oy: -0.03, igniteAt: 0.36, growSpeed: 0.96 },
  { ox: -0.16, oy: 0.27, igniteAt: 0.38, growSpeed: 1.01 },
  { ox: 0.18, oy: 0.26, igniteAt: 0.4, growSpeed: 1.01 },
];

/**
 * Natural periodic human eye blink curve:
 * Returns 0.0 when eyes are open, smoothly peaking to 1.0 during a blink.
 */
export function blinkCurve(timeSec: number, intervalSec = 3.1): number {
  if (intervalSec <= 0) return 0;
  const period = Math.max(1.3, intervalSec);
  const cycleIndex = Math.floor(timeSec / period);
  const localT = timeSec % period;

  const blinkStart = Math.min(period * 0.45, 0.95);
  const blinkDur = 0.22;

  const evalSingleBlink = (dt: number): number => {
    if (dt < 0 || dt > blinkDur) return 0;
    const closeEnd = 0.08;
    const holdEnd = 0.11;
    if (dt < closeEnd) {
      const p = dt / closeEnd;
      return p * p * (3 - 2 * p);
    }
    if (dt < holdEnd) {
      return 1.0;
    }
    const p = (dt - holdEnd) / (blinkDur - holdEnd);
    return 1 - p * p * (3 - 2 * p);
  };

  let b = evalSingleBlink(localT - blinkStart);
  if (cycleIndex % 3 === 1) {
    b = Math.max(b, evalSingleBlink(localT - (blinkStart + 0.32)));
  }
  return b;
}

/**
 * Procedural multi-strand hair wind displacement & specular shimmer.
 */
export function hairWind(
  nx: number,
  ny: number,
  timeSec: number,
  windSpeed: number,
  faceCenterX: number,
  faceCenterY: number,
  hairRadius: number
): { dx: number; dy: number; shimmer: number; isHairZone: boolean; isCoreFace: boolean } {
  const dxFromFace = nx - faceCenterX;
  const dyFromFace = ny - faceCenterY;

  const innerFaceNorm =
    Math.pow(dxFromFace / Math.max(0.13, hairRadius * 0.44), 2) +
    Math.pow((dyFromFace - 0.02) / Math.max(0.16, hairRadius * 0.54), 2);

  if (innerFaceNorm < 0.94) {
    return { dx: 0, dy: 0, shimmer: 0, isHairZone: false, isCoreFace: true };
  }

  const outerHairDist = Math.hypot(dxFromFace, (ny - (faceCenterY - 0.04)) * 0.85);
  if (outerHairDist > hairRadius * 1.48) {
    return { dx: 0, dy: 0, shimmer: 0, isHairZone: false, isCoreFace: false };
  }

  const mask = Math.min(1, Math.max(0, (innerFaceNorm - 0.94) / 0.45));
  const topY = Math.max(0.05, faceCenterY - hairRadius * 0.75);
  const alongY = Math.max(0, Math.min(1.2, (ny - topY) / Math.max(0.25, hairRadius * 1.35)));

  const curveX = nx + Math.sin(ny * 5.2) * 0.04;
  const strandId = Math.floor(curveX * 36);
  const strandPhase = fastHash(strandId, 17, 3) * Math.PI * 2;

  const wTime = timeSec * windSpeed * 2.55;
  const primaryWave = Math.sin(wTime + ny * 7.5 + strandPhase);
  const secondaryGust = Math.cos(wTime * 0.68 - nx * 6.0 + strandPhase * 0.7) * 0.48;

  const sway = (primaryWave + secondaryGust) * alongY * mask;
  const shimmerWave = Math.max(
    0,
    Math.sin(wTime * 1.4 - ny * 11.0 + strandPhase) * alongY * mask
  );

  return {
    dx: sway * 0.85,
    dy: Math.sin(wTime * 0.95 + strandPhase) * alongY * mask * 0.26,
    shimmer: shimmerWave * 0.44,
    isHairZone: mask > 0.1,
    isCoreFace: false,
  };
}

/**
 * Computes crisp natural pixel dimensions for an AsciiGrid given EditorSettings.
 */
export function computeAsciiDimensions(
  grid: AsciiGrid,
  settings: EditorSettings,
  scale = 1
): RenderDimensions {
  const fontSize = Math.max(5, settings.charSize) * scale;
  const cellW = Math.max(2.6, fontSize * 0.61 + settings.letterSpacing * scale);
  const cellH = Math.max(3.4, fontSize * Math.max(0.68, settings.lineHeight));
  const padX = Math.round(fontSize * 1.4);
  const padY = Math.round(fontSize * 1.4);
  const width = Math.max(64, Math.ceil(grid.cols * cellW + padX * 2));
  const height = Math.max(64, Math.ceil(grid.rows * cellH + padY * 2));
  return { width, height, cellW, cellH, fontSize, padX, padY };
}

/**
 * Evaluates the current reveal progress (0..1) and active reveal mode.
 */
export function getRevealProgress(
  timeSec: number,
  living: LivingPortraitConfig
): {
  progress: number;
  cycleTimeSec: number;
  isRevealing: boolean;
  activeMode: RevealAnimationMode;
  cycleIndex: number;
} {
  const revealDur = Math.max(0.8, living.revealDuration || 2.4);
  const holdDur = 3.8;
  const shouldLoop = Boolean(living.loopReveal || living.autoCycleReveals);
  const cyclePeriod = revealDur + holdDur;
  const cycleIndex = shouldLoop ? Math.floor(Math.max(0, timeSec) / cyclePeriod) : 0;
  const cycleTimeSec = shouldLoop ? Math.max(0, timeSec) % cyclePeriod : Math.max(0, timeSec);
  const rawProgress = Math.max(0, cycleTimeSec / revealDur);

  let activeMode: RevealAnimationMode = living.revealMode || 'organic-burst';
  if (living.autoCycleReveals && cycleIndex > 0) {
    const startIdx = Math.max(0, ALL_REVEAL_MODES.indexOf(activeMode));
    activeMode = ALL_REVEAL_MODES[(startIdx + cycleIndex) % ALL_REVEAL_MODES.length];
  }

  return {
    progress: Math.min(1, rawProgress),
    cycleTimeSec,
    isRevealing: rawProgress < 1.0,
    activeMode,
    cycleIndex,
  };
}

// ============================================================================
// PRECOMPUTED PORTRAIT CACHE & GEOMETRY LUT FOR LOCKED 60FPS RENDERING
// ============================================================================
interface PrecomputedPortraitCache {
  key: string;
  gridRef: AsciiGrid;
  /** Full settled portrait canvas (all characters + smooth color backing pre-rendered) */
  settledCanvas: HTMLCanvasElement;
  /** Static portrait canvas with ONLY non-hair cells pre-rendered (for 0.1ms blitting) */
  noHairCanvas: HTMLCanvasElement;
  // Per-cell geometry & animation lookup tables
  nx: Float32Array;
  ny: Float32Array;
  distFromCenter: Float32Array;
  angleFromCenter: Float32Array;
  cosAngle: Float32Array;
  sinAngle: Float32Array;
  cellRand: Float32Array;
  /** Spatially coherent organic wave (-0.07..+0.07) so settled row runs stay contiguous */
  smoothWave: Float32Array;
  /** Precomputed earliest reveal progress (0..1) at which each cell is reached in 'organic-burst' */
  organicUnlockProgress: Float32Array;
  /** Reusable per-frame mask tracking which cells have locked in behind the reveal wavefront */
  revealedMask: Uint8Array;
  /** 0 = normal, 1 = core face (locked), 2 = hair zone (sways in wind) */
  zoneType: Uint8Array;
  hairMaskAlongY: Float32Array;
  hairStrandPhase: Float32Array;
  /** Indices of cells in the hair zone so we only iterate hair cells */
  hairCellIndices: Int32Array;
  /** Indices of cells in the eye zones so we only iterate eye cells during a blink */
  eyeCellIndices: Int32Array;
  eyeNormY: Float32Array;
  eyeShapeWidth: Float32Array;
  /** Indices of dark background static candidate cells */
  bgStaticIndices: Int32Array;
  /** Pre-formatted CSS rgb() strings for backing and boosted glyph foreground */
  backingColorStr: string[];
  glyphColorStr: string[];
  gR: Uint8Array;
  gG: Uint8Array;
  gB: Uint8Array;
}

const CACHE_POOL_MAX = 4;
const portraitCachePool: PrecomputedPortraitCache[] = [];

function getOrBuildPortraitCache(
  grid: AsciiGrid,
  settings: EditorSettings,
  dims: RenderDimensions,
  regions: PortraitRegions,
  scale: number
): PrecomputedPortraitCache {
  const colorBacking = Math.max(0, Math.min(0.85, settings.colorBacking ?? 0.42));
  const faceCx = regions.faceCenter?.x ?? 0.5;
  const faceCy = regions.faceCenter?.y ?? 0.44;
  const hairRadius = regions.hair?.radius ?? 0.44;
  const le = regions.leftEye;
  const re = regions.rightEye;

  const key = [
    grid.cols,
    grid.rows,
    dims.width,
    dims.height,
    dims.fontSize,
    settings.mode,
    settings.backgroundColor,
    settings.foregroundColor,
    settings.fontFamily,
    colorBacking.toFixed(2),
    scale.toFixed(2),
    faceCx.toFixed(3),
    faceCy.toFixed(3),
    hairRadius.toFixed(3),
    le.x.toFixed(3),
    le.y.toFixed(3),
    le.rx.toFixed(3),
    re.x.toFixed(3),
    re.y.toFixed(3),
  ].join('|');

  for (let i = 0; i < portraitCachePool.length; i++) {
    const entry = portraitCachePool[i];
    if (entry.key === key && entry.gridRef === grid) {
      if (i > 0) {
        portraitCachePool.splice(i, 1);
        portraitCachePool.unshift(entry);
      }
      return entry;
    }
  }

  const { cols, rows, chars, luminances, r: rArr, g: gArr, b: bArr } = grid;
  const total = cols * rows;
  const { cellW, cellH, padX, padY } = dims;

  const nxArr = new Float32Array(total);
  const nyArr = new Float32Array(total);
  const distFromCenter = new Float32Array(total);
  const angleFromCenter = new Float32Array(total);
  const cosAngle = new Float32Array(total);
  const sinAngle = new Float32Array(total);
  const cellRand = new Float32Array(total);
  const smoothWave = new Float32Array(total);
  const organicUnlockProgress = new Float32Array(total);
  const revealedMask = new Uint8Array(total);
  const zoneType = new Uint8Array(total);
  const hairMaskAlongY = new Float32Array(total);
  const hairStrandPhase = new Float32Array(total);
  const eyeNormY = new Float32Array(total);
  const eyeShapeWidth = new Float32Array(total);

  const backingColorStr = new Array<string>(total);
  const glyphColorStr = new Array<string>(total);
  const gR = new Uint8Array(total);
  const gG = new Uint8Array(total);
  const gB = new Uint8Array(total);

  const hairList: number[] = [];
  const eyeList: number[] = [];
  const bgStaticList: number[] = [];

  const glyphBoost = colorBacking > 0.02 ? 1 + colorBacking * 0.28 : 1;
  const glyphLift = colorBacking > 0.02 ? Math.round(colorBacking * 24) : 0;
  const topY = Math.max(0.05, faceCy - hairRadius * 0.75);

  // Offscreen canvases for 0.1ms settled blitting
  const settledCanvas = document.createElement('canvas');
  settledCanvas.width = dims.width;
  settledCanvas.height = dims.height;
  const sCtx = settledCanvas.getContext('2d')!;

  const noHairCanvas = document.createElement('canvas');
  noHairCanvas.width = dims.width;
  noHairCanvas.height = dims.height;
  const nhCtx = noHairCanvas.getContext('2d')!;

  const fontSpec = `600 ${dims.fontSize}px "${settings.fontFamily}", "JetBrains Mono", monospace`;
  sCtx.font = fontSpec;
  sCtx.textBaseline = 'top';
  sCtx.textAlign = 'left';

  nhCtx.font = fontSpec;
  nhCtx.textBaseline = 'top';
  nhCtx.textAlign = 'left';

  for (let row = 0; row < rows; row++) {
    const ny = rows > 1 ? row / (rows - 1) : 0;
    const sinNy5 = Math.sin(ny * 5.2) * 0.04;

    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      const nx = cols > 1 ? col / (cols - 1) : 0;
      const ch = chars[idx];
      const lum = luminances[idx];
      const cr = rArr[idx];
      const cg = gArr[idx];
      const cb = bArr[idx];

      nxArr[idx] = nx;
      nyArr[idx] = ny;

      const dxC = nx - faceCx;
      const dyC = (ny - faceCy) * 0.92;
      const dist = Math.hypot(dxC, dyC);
      const ang = Math.atan2(dyC, dxC);
      const rand = fastHash(col, row, 5);
      // Coherent spatial wave keeps horizontal reveal spans contiguous for fast GPU blitting
      const sWave =
        Math.sin(col * 0.24 + row * 0.19) * 0.042 +
        Math.cos(col * 0.13 - row * 0.27) * 0.032;

      distFromCenter[idx] = dist;
      angleFromCenter[idx] = ang;
      cosAngle[idx] = Math.cos(ang);
      sinAngle[idx] = Math.sin(ang);
      cellRand[idx] = rand;
      smoothWave[idx] = sWave;

      // O(1) analytical multi-lobe organic seed burst unlock threshold (replaces 16-seed cbrt loop)
      const bubbleLobes =
        0.84 +
        0.14 * Math.sin(ang * 3 + dist * 9.5) +
        0.11 * Math.cos(ang * 5 - dist * 7.5);
      const dOrganic = Math.max(0, dist * bubbleLobes + sWave * 1.15);
      const normR = Math.min(1, dOrganic / 0.84);
      const invNorm = 1 - normR;
      organicUnlockProgress[idx] = Math.min(
        0.95,
        (1 - Math.sqrt(invNorm) * (0.65 + 0.35 * invNorm)) * 0.96
      );

      // Zone classification: Core Face vs Hair Zone
      const dyFace = ny - faceCy;
      const innerFaceNorm =
        Math.pow(dxC / Math.max(0.13, hairRadius * 0.44), 2) +
        Math.pow((dyFace - 0.02) / Math.max(0.16, hairRadius * 0.54), 2);
      const outerHairDist = Math.hypot(dxC, (ny - (faceCy - 0.04)) * 0.85);

      if (innerFaceNorm < 0.94) {
        zoneType[idx] = 1; // Core Face (locked razor-sharp)
      } else if (outerHairDist <= hairRadius * 1.48 && lum >= 0.055 && ch !== ' ') {
        const mask = Math.min(1, Math.max(0, (innerFaceNorm - 0.94) / 0.45));
        if (mask > 0.1) {
          zoneType[idx] = 2; // Hair Zone
          const alongY = Math.max(
            0,
            Math.min(1.2, (ny - topY) / Math.max(0.25, hairRadius * 1.35))
          );
          hairMaskAlongY[idx] = alongY * mask;
          const strandId = Math.floor((nx + sinNy5) * 36);
          hairStrandPhase[idx] = fastHash(strandId, 17, 3) * Math.PI * 2;
          hairList.push(idx);
        }
      }

      // Eye region check
      const lNormX = (nx - le.x) / Math.max(0.02, le.rx);
      const lNormY = (ny - le.y) / Math.max(0.015, le.ry);
      const lDistSq = lNormX * lNormX + lNormY * lNormY;

      const rNormX = (nx - re.x) / Math.max(0.02, re.rx);
      const rNormY = (ny - re.y) / Math.max(0.015, re.ry);
      const rDistSq = rNormX * rNormX + rNormY * rNormY;

      if (lDistSq <= 1.15 || rDistSq <= 1.15) {
        const normX = lDistSq <= 1.15 ? lNormX : rNormX;
        const normY = lDistSq <= 1.15 ? lNormY : rNormY;
        eyeNormY[idx] = normY;
        eyeShapeWidth[idx] = Math.sqrt(Math.max(0, 1 - normX * normX * 0.85));
        eyeList.push(idx);
      }

      // Background static candidate cells (suppressed when background remover is active)
      if (!settings.removeBackground && (lum < 0.065 || ch === ' ') && row % 3 === 0 && col % 3 === 0) {
        bgStaticList.push(idx);
      }

      // Precompute color strings
      const grVal = Math.min(255, Math.round(cr * glyphBoost + glyphLift));
      const ggVal = Math.min(255, Math.round(cg * glyphBoost + glyphLift));
      const gbVal = Math.min(255, Math.round(cb * glyphBoost + glyphLift));
      gR[idx] = grVal;
      gG[idx] = ggVal;
      gB[idx] = gbVal;
      backingColorStr[idx] = `rgb(${cr},${cg},${cb})`;
      glyphColorStr[idx] = `rgb(${grVal},${ggVal},${gbVal})`;
    }
  }

  // Batched Pass 1: Draw all non-hair color backing rectangles onto noHairCanvas
  if (colorBacking > 0.01) {
    for (let row = 0; row < rows; row++) {
      const py = padY + row * cellH;
      const rowOffset = row * cols;
      for (let col = 0; col < cols; col++) {
        const idx = rowOffset + col;
        if (zoneType[idx] === 2) continue;
        const lum = luminances[idx];
        if (lum > 0.055 && chars[idx] !== ' ') {
          nhCtx.globalAlpha = colorBacking * Math.min(1, 0.28 + lum * 0.82);
          nhCtx.fillStyle = backingColorStr[idx];
          nhCtx.fillRect(padX + col * cellW - 0.35, py - 0.35, cellW + 0.7, cellH + 0.7);
        }
      }
    }
  }

  // Batched Pass 2: Draw all non-hair glyphs onto noHairCanvas with constant globalAlpha = 1.0
  nhCtx.globalAlpha = 1.0;
  for (let row = 0; row < rows; row++) {
    const py = padY + row * cellH;
    const rowOffset = row * cols;
    for (let col = 0; col < cols; col++) {
      const idx = rowOffset + col;
      if (zoneType[idx] === 2) continue;
      const ch = chars[idx];
      if (ch !== ' ' && luminances[idx] >= 0.03) {
        nhCtx.fillStyle = glyphColorStr[idx];
        nhCtx.fillText(ch, padX + col * cellW, py);
      }
    }
  }

  // Batched Pass 3: Copy noHairCanvas to settledCanvas in 1 GPU call, then draw only hair cells!
  sCtx.globalAlpha = 1.0;
  sCtx.drawImage(noHairCanvas, 0, 0);
  if (colorBacking > 0.01) {
    for (let i = 0; i < hairList.length; i++) {
      const idx = hairList[i];
      const lum = luminances[idx];
      if (lum > 0.055) {
        const row = (idx / cols) | 0;
        const col = idx - row * cols;
        sCtx.globalAlpha = colorBacking * Math.min(1, 0.28 + lum * 0.82);
        sCtx.fillStyle = backingColorStr[idx];
        sCtx.fillRect(padX + col * cellW - 0.35, padY + row * cellH - 0.35, cellW + 0.7, cellH + 0.7);
      }
    }
  }
  sCtx.globalAlpha = 1.0;
  for (let i = 0; i < hairList.length; i++) {
    const idx = hairList[i];
    const row = (idx / cols) | 0;
    const col = idx - row * cols;
    sCtx.fillStyle = glyphColorStr[idx];
    sCtx.fillText(chars[idx], padX + col * cellW, padY + row * cellH);
  }

  const built: PrecomputedPortraitCache = {
    key,
    gridRef: grid,
    settledCanvas,
    noHairCanvas,
    nx: nxArr,
    ny: nyArr,
    distFromCenter,
    angleFromCenter,
    cosAngle,
    sinAngle,
    cellRand,
    smoothWave,
    organicUnlockProgress,
    revealedMask,
    zoneType,
    hairMaskAlongY,
    hairStrandPhase,
    hairCellIndices: new Int32Array(hairList),
    eyeCellIndices: new Int32Array(eyeList),
    eyeNormY,
    eyeShapeWidth,
    bgStaticIndices: new Int32Array(bgStaticList),
    backingColorStr,
    glyphColorStr,
    gR,
    gG,
    gB,
  };

  portraitCachePool.unshift(built);
  if (portraitCachePool.length > CACHE_POOL_MAX) {
    portraitCachePool.pop();
  }

  return built;
}

/**
 * Helper to draw a single cell with optional smooth color backing.
 */
function drawDynamicCell(
  ctx: CanvasRenderingContext2D,
  ch: string,
  px: number,
  py: number,
  cellW: number,
  cellH: number,
  cr: number,
  cg: number,
  cb: number,
  lum: number,
  cellAlpha: number,
  colorBacking: number
): void {
  if (ch === ' ') return;
  if (colorBacking > 0.01 && lum > 0.055) {
    ctx.globalAlpha = cellAlpha * colorBacking * Math.min(1, 0.28 + lum * 0.82);
    ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
    ctx.fillRect(px - 0.35, py - 0.35, cellW + 0.7, cellH + 0.7);
  }
  const glyphBoost = colorBacking > 0.02 ? 1 + colorBacking * 0.28 : 1;
  const glyphLift = colorBacking > 0.02 ? Math.round(colorBacking * 24) : 0;
  const gr = Math.min(255, Math.round(cr * glyphBoost + glyphLift));
  const gg = Math.min(255, Math.round(cg * glyphBoost + glyphLift));
  const gb = Math.min(255, Math.round(cb * glyphBoost + glyphLift));

  ctx.globalAlpha = cellAlpha;
  ctx.fillStyle = `rgb(${gr},${gg},${gb})`;
  ctx.fillText(ch, px, py);
}

/**
 * Renders the sparse living micro-motion layers (background static, flowing hair wind,
 * periodic eye blinking, and interactive cursor ripples) on top of the blitted base canvas.
 * Runs identically BOTH during the reveal animation (for already-revealed cells) and after reveal!
 */
function renderLivingMicroMotionPass(
  ctx: CanvasRenderingContext2D,
  grid: AsciiGrid,
  settings: EditorSettings,
  living: LivingPortraitConfig,
  cache: PrecomputedPortraitCache,
  dims: RenderDimensions,
  timeSec: number,
  t: number,
  globalInt: number,
  currentBlink: number,
  colorBacking: number,
  isTransparent: boolean,
  cursorOn: boolean,
  cursorIntensity: number,
  pointer: PointerState | undefined,
  activeRipples: PointerRipple[],
  allRevealed: boolean
): void {
  const { cols, rows, chars, luminances, r: rArr, g: gArr, b: bArr } = grid;
  const { cellW, cellH, padX, padY } = dims;
  const revealedMask = cache.revealedMask;

  // 1. Sparse Background Static Particles
  const staticAmt = living.staticIntensity ?? 0.42;
  if (staticAmt > 0.02) {
    const bgIndices = cache.bgStaticIndices;
    const bgTick = Math.floor(timeSec * 4.5);
    for (let i = 0; i < bgIndices.length; i++) {
      const idx = bgIndices[i];
      if (!allRevealed && revealedMask[idx] === 0) continue;
      const row = (idx / cols) | 0;
      const col = idx - row * cols;
      const bh = fastHash(col, row, bgTick);
      if (bh > 0.35) {
        const dist = cache.distFromCenter[idx];
        const edge = Math.max(0, 1 - Math.abs(dist - 0.36) / 0.24);
        const gVal = Math.round((24 + edge * 20) * staticAmt);
        ctx.globalAlpha = Math.min(0.6, (0.22 + edge * 0.2) * staticAmt);
        ctx.fillStyle = `rgb(${gVal},${gVal},${gVal + 6})`;
        ctx.fillText(bh > 0.82 ? ':' : '.', padX + col * cellW, padY + row * cellH);
      }
    }
  }

  // 2. Flowing Multi-Strand Hair Wind & Specular Shimmer
  const windSpeed = living.windSpeed ?? 1.45;
  const wTime = t * windSpeed * 2.55;
  const hairIndices = cache.hairCellIndices;
  for (let i = 0; i < hairIndices.length; i++) {
    const idx = hairIndices[i];
    if (!allRevealed && revealedMask[idx] === 0) continue;

    const row = (idx / cols) | 0;
    const col = idx - row * cols;
    const nx = cache.nx[idx];
    const ny = cache.ny[idx];
    const maskAlong = cache.hairMaskAlongY[idx];
    const phase = cache.hairStrandPhase[idx];

    let px = padX + col * cellW;
    let py = padY + row * cellH;

    if (windSpeed > 0.04) {
      const sway =
        (Math.sin(wTime + ny * 7.5 + phase) +
          Math.cos(wTime * 0.68 - nx * 6.0 + phase * 0.7) * 0.48) *
        maskAlong;
      const dy = Math.sin(wTime * 0.95 + phase) * maskAlong * 0.26;
      px += sway * 0.85 * cellW * 1.3 * globalInt;
      py += dy * cellH * 0.88 * globalInt;
    }

    const lum = luminances[idx];
    if (colorBacking > 0.01 && lum > 0.055) {
      ctx.globalAlpha = colorBacking * Math.min(1, 0.28 + lum * 0.82);
      ctx.fillStyle = cache.backingColorStr[idx];
      ctx.fillRect(px - 0.35, py - 0.35, cellW + 0.7, cellH + 0.7);
    }

    const shimmer =
      Math.max(0, Math.sin(wTime * 1.4 - ny * 11.0 + phase) * maskAlong) * 0.44;
    ctx.globalAlpha = 1.0;
    if (shimmer > 0.05) {
      const sBoost = 1 + shimmer * globalInt;
      const sr = Math.min(255, Math.round(cache.gR[idx] * sBoost + shimmer * 24));
      const sg = Math.min(255, Math.round(cache.gG[idx] * sBoost + shimmer * 20));
      const sb = Math.min(255, Math.round(cache.gB[idx] * sBoost + shimmer * 18));
      ctx.fillStyle = `rgb(${sr},${sg},${sb})`;
    } else {
      ctx.fillStyle = cache.glyphColorStr[idx];
    }
    ctx.fillText(chars[idx], px, py);
  }

  // 3. Natural Periodic Eye Blinking (ONLY runs during the 0.22s blink window!)
  if (currentBlink > 0.02) {
    const eyeIndices = cache.eyeCellIndices;
    const bgFill = isTransparent ? '#040406' : settings.backgroundColor;
    for (let i = 0; i < eyeIndices.length; i++) {
      const idx = eyeIndices[i];
      if (!allRevealed && revealedMask[idx] === 0) continue;

      const wEye = cache.eyeShapeWidth[idx];
      const normY = cache.eyeNormY[idx];
      const lidLine = -wEye + currentBlink * (wEye * 1.45);

      if (normY <= lidLine && normY >= -wEye * 1.1) {
        const row = (idx / cols) | 0;
        const col = idx - row * cols;
        const px = padX + col * cellW;
        const py = padY + row * cellH;

        ctx.globalAlpha = 1.0;
        ctx.fillStyle = bgFill;
        ctx.fillRect(px - 0.5, py - 0.5, cellW + 1, cellH + 1);

        const lidDist = Math.abs(normY - lidLine);
        let ch: string;
        let cr = rArr[idx];
        let cg = gArr[idx];
        let cb = bArr[idx];
        let drawY = py;

        if (lidDist < 0.28 && currentBlink > 0.45) {
          ch = EYELASH_GLYPHS[(col + row) % EYELASH_GLYPHS.length];
          cr = Math.round(cr * 0.42 + 28);
          cg = Math.round(cg * 0.35 + 18);
          cb = Math.round(cb * 0.32 + 14);
          drawY += currentBlink * cellH * 0.22;
        } else {
          ch = currentBlink > 0.7 ? '=' : '+';
          cr = Math.min(235, Math.max(135, Math.round(cr * 0.7 + 75)));
          cg = Math.min(185, Math.max(92, Math.round(cg * 0.65 + 52)));
          cb = Math.min(155, Math.max(72, Math.round(cb * 0.6 + 38)));
        }

        drawDynamicCell(
          ctx,
          ch,
          px,
          drawY,
          cellW,
          cellH,
          cr,
          cg,
          cb,
          luminances[idx],
          1.0,
          colorBacking
        );
      }
    }
  }

  // 4. Interactive Cursor Hover & Click Ripples (localized bounding box only!)
  if (cursorOn && pointer && (pointer.active || activeRipples.length > 0)) {
    const cursorAmp = (cursorIntensity || 0.65) * globalInt;
    const bgFill = isTransparent ? '#040406' : settings.backgroundColor;

    if (pointer.active) {
      const minCol = Math.max(0, Math.floor((pointer.x - 0.13) * cols));
      const maxCol = Math.min(cols - 1, Math.ceil((pointer.x + 0.13) * cols));
      const minRow = Math.max(0, Math.floor((pointer.y - 0.13) * rows));
      const maxRow = Math.min(rows - 1, Math.ceil((pointer.y + 0.13) * rows));

      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          const idx = r * cols + c;
          if (!allRevealed && revealedMask[idx] === 0) continue;
          if (chars[idx] === ' ') continue;
          const dx = cache.nx[idx] - pointer.x;
          const dy = cache.ny[idx] - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 0.125 && dist > 0.001) {
            const basePx = padX + c * cellW;
            const basePy = padY + r * cellH;
            ctx.globalAlpha = 1.0;
            ctx.fillStyle = bgFill;
            ctx.fillRect(basePx - 0.4, basePy - 0.4, cellW + 0.8, cellH + 0.8);

            const rf = (1 - dist / 0.125) * (1 - dist / 0.125) * cursorAmp;
            const push = Math.sin(dist * 45 - timeSec * 14) * rf;
            const px = basePx + (dx / dist) * push * cellW * 1.3;
            const py = basePy + (dy / dist) * push * cellH * 1.1;
            const mult = 1 + rf * 0.65;
            drawDynamicCell(
              ctx,
              chars[idx],
              px,
              py,
              cellW,
              cellH,
              Math.min(255, Math.round(rArr[idx] * mult)),
              Math.min(255, Math.round(gArr[idx] * mult)),
              Math.min(255, Math.round(bArr[idx] * mult)),
              luminances[idx],
              1.0,
              colorBacking
            );
          }
        }
      }
    }

    for (let ri = 0; ri < activeRipples.length; ri++) {
      const rp = activeRipples[ri];
      const age = timeSec - rp.bornAt;
      const radius = age * 0.55;
      const band = 0.065;
      const minCol = Math.max(0, Math.floor((rp.x - radius - band) * cols));
      const maxCol = Math.min(cols - 1, Math.ceil((rp.x + radius + band) * cols));
      const minRow = Math.max(0, Math.floor((rp.y - radius - band) * rows));
      const maxRow = Math.min(rows - 1, Math.ceil((rp.y + radius + band) * rows));
      const fade = Math.max(0, 1 - age / 1.3);

      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          const idx = r * cols + c;
          if (!allRevealed && revealedMask[idx] === 0) continue;
          if (chars[idx] === ' ') continue;
          const dx = cache.nx[idx] - rp.x;
          const dy = cache.ny[idx] - rp.y;
          const dist = Math.hypot(dx, dy);
          const ringDist = Math.abs(dist - radius);
          if (ringDist < band && dist > 0.001) {
            const basePx = padX + c * cellW;
            const basePy = padY + r * cellH;
            ctx.globalAlpha = 1.0;
            ctx.fillStyle = bgFill;
            ctx.fillRect(basePx - 0.4, basePy - 0.4, cellW + 0.8, cellH + 0.8);

            const ringFactor = (1 - ringDist / band) * fade * cursorAmp;
            const px = basePx + (dx / dist) * ringFactor * cellW * 1.6;
            const py = basePy + (dy / dist) * ringFactor * cellH * 1.4;
            const mult = 1 + ringFactor * 0.75;
            drawDynamicCell(
              ctx,
              chars[idx],
              px,
              py,
              cellW,
              cellH,
              Math.min(255, Math.round(rArr[idx] * mult)),
              Math.min(255, Math.round(gArr[idx] * mult)),
              Math.min(255, Math.round(bArr[idx] * mult)),
              luminances[idx],
              1.0,
              colorBacking
            );
          }
        }
      }
    }
  }
}

/**
 * Renders a single deterministic frame of the ASCII artwork onto a 2D canvas context.
 * Uses Offscreen Base Layer Caching (`noHairCanvas`), Coherent Row-Slice Blitting during
 * all 20 Reveal Animations, and Live Sparse Hair/Eye/Ripple Passes for locked 60 FPS performance.
 */
export function renderAsciiFrame(
  ctx: CanvasRenderingContext2D,
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings,
  timeSec: number,
  options?: {
    pointer?: PointerState;
    transparentBackground?: boolean;
    targetWidth?: number;
    targetHeight?: number;
    scale?: number;
    reducedMotion?: boolean;
    skipIntroReveal?: boolean;
  }
): RenderDimensions {
  const scale = options?.scale ?? 1;
  const dims = computeAsciiDimensions(grid, settings, scale);

  const canvasW = options?.targetWidth ?? dims.width;
  const canvasH = options?.targetHeight ?? dims.height;

  const fitScaleX = canvasW / dims.width;
  const fitScaleY = canvasH / dims.height;
  const useCustomFit =
    options?.targetWidth !== undefined && options?.targetHeight !== undefined;

  ctx.save();
  ctx.clearRect(0, 0, canvasW, canvasH);

  const isTransparent =
    options?.transparentBackground ?? settings.transparentBackground;
  if (!isTransparent) {
    ctx.fillStyle = settings.backgroundColor;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  if (useCustomFit) {
    ctx.scale(fitScaleX, fitScaleY);
  }

  const reduced =
    options?.reducedMotion ||
    (anim.respectReducedMotion &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  const activeAnim = anim.enabled && !reduced;
  const globalSpeed = anim.speed;
  const globalInt = anim.intensity;
  const t = activeAnim ? timeSec * globalSpeed : 0;

  const living: LivingPortraitConfig = {
    ...DEFAULT_LIVING_PORTRAIT_CONFIG,
    ...(anim.livingPortrait ?? {}),
  };
  const livingOn = activeAnim && living.enabled;
  const regions = living.regions ?? DEFAULT_LIVING_PORTRAIT_CONFIG.regions;

  const cache = getOrBuildPortraitCache(grid, settings, dims, regions, scale);

  // Instant Static Fast-Path (0.1ms) when animation is paused or reduced-motion is active
  if (!activeAnim) {
    ctx.drawImage(cache.settledCanvas, 0, 0);
    ctx.restore();
    return dims;
  }

  const fx = anim.effects;
  const waveOn = fx.wave.enabled;
  const glitchOn = fx.glitch.enabled;
  const particlesOn = fx.particles.enabled;
  const shimmerOn = fx.shimmer.enabled;
  const scanlineOn = fx.scanline.enabled;
  const breathingOn = fx.breathing.enabled;
  const noiseOn = fx.noise.enabled;
  const rgbOn = fx.rgbSplit.enabled;
  const mouseFollowOn = fx.mouseFollow.enabled;
  const cursorOn = fx.interactiveCursor.enabled || (livingOn && living.hoverRipples);
  const hasFullGridDistortion =
    waveOn || glitchOn || shimmerOn || noiseOn || rgbOn || mouseFollowOn;

  const pointer = options?.pointer;

  if (breathingOn || (livingOn && (living.breathingIntensity ?? 0.38) > 0.02)) {
    const breathAmp = breathingOn
      ? fx.breathing.intensity * globalInt * 0.018
      : (living.breathingIntensity ?? 0.38) * globalInt * 0.0045;
    const breathFreq = breathingOn ? fx.breathing.speed * 2.2 : 1.55;
    const breathScale = 1 + Math.sin(t * breathFreq) * breathAmp;
    ctx.translate(dims.width / 2, dims.height / 2);
    ctx.scale(breathScale, breathScale);
    ctx.translate(-dims.width / 2, -dims.height / 2);
  }

  ctx.font = `600 ${dims.fontSize}px "${settings.fontFamily}", "JetBrains Mono", monospace`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const { cols, rows, chars, luminances, r: rArr, g: gArr, b: bArr } = grid;
  const { cellW, cellH, padX, padY } = dims;
  const faceCx = regions.faceCenter?.x ?? 0.5;
  const faceCy = regions.faceCenter?.y ?? 0.44;
  const colorBacking = Math.max(0, Math.min(0.85, settings.colorBacking ?? 0.42));

  const revealState =
    !livingOn || options?.skipIntroReveal
      ? {
          progress: 1,
          cycleTimeSec: timeSec,
          isRevealing: false,
          activeMode: (living.revealMode || 'organic-burst') as RevealAnimationMode,
          cycleIndex: 0,
        }
      : getRevealProgress(timeSec, living);

  const revealProgress = revealState.progress;
  const isRevealing = revealState.isRevealing;
  const revealMode = revealState.activeMode;

  const currentBlink =
    livingOn && revealProgress > 0.25
      ? blinkCurve(revealState.cycleTimeSec, living.blinkInterval / Math.max(0.4, globalSpeed))
      : 0;

  const livingStaticTick = Math.floor(timeSec * 16);
  const activeRipples =
    cursorOn && pointer
      ? pointer.ripples.filter((rp) => timeSec - rp.bornAt < 1.3 && timeSec >= rp.bornAt)
      : [];

  // ==========================================================================
  // ULTRA-FAST PATH 1: SETTLED LIVING PORTRAIT (60 FPS, < 1.5ms per frame)
  // Blits noHairCanvas in 1 GPU call + renders live hair wind, blink & ripples
  // ==========================================================================
  if (livingOn && !isRevealing && !hasFullGridDistortion) {
    ctx.drawImage(cache.noHairCanvas, 0, 0);

    renderLivingMicroMotionPass(
      ctx,
      grid,
      settings,
      living,
      cache,
      dims,
      timeSec,
      t,
      globalInt,
      currentBlink,
      colorBacking,
      isTransparent,
      cursorOn,
      fx.interactiveCursor.intensity,
      pointer,
      activeRipples,
      true
    );

    ctx.globalAlpha = 1.0;
    ctx.restore();
    return dims;
  }

  // ==========================================================================
  // ULTRA-FAST PATH 2: 20 REVEAL ANIMATIONS WITH COHERENT ROW-SLICE BLITTING
  // & SIMULTANEOUS LIVE HAIR WIND / EYE BLINKING / HOVER RIPPLES
  // ==========================================================================
  const revealedMask = cache.revealedMask;
  revealedMask.fill(0);

  const spotSweepT = easeInOutCubic(revealProgress);
  const spotCenterX =
    faceCx + Math.sin(spotSweepT * Math.PI * 2.5) * (1 - spotSweepT) * 0.36;
  const spotCenterY =
    faceCy + Math.cos(spotSweepT * Math.PI * 2.0) * (1 - spotSweepT) * 0.28;
  const spotConeRadius = 0.14 + Math.pow(spotSweepT, 1.35) * 0.98;
  const easedOutReveal = easeOutCubic(revealProgress);
  const easedInOutReveal = spotSweepT;
  const eyeAxisY = (regions.leftEye.y + regions.rightEye.y) * 0.5;

  const waveAmp = waveOn ? fx.wave.intensity * globalInt * dims.fontSize * 0.7 : 0;
  const waveSpeed = waveOn ? t * fx.wave.speed * 3.2 : 0;
  const waveDir = fx.wave.direction;

  // Blit settled spans from noHairCanvas when livingOn is active so live hair wind draws cleanly on top
  const baseBlitCanvas = livingOn ? cache.noHairCanvas : cache.settledCanvas;

  for (let row = 0; row < rows; row++) {
    const ny = rows > 1 ? row / (rows - 1) : 0;
    const rowBasePy = padY + row * cellH;
    const sy = Math.max(0, Math.floor(rowBasePy));
    const sh = Math.min(dims.height - sy, Math.ceil(cellH + 1));
    let settledRunStart = -1;

    const flushSettledRun = (endColExclusive: number) => {
      if (settledRunStart < 0) return;
      const sx = Math.max(0, Math.floor(padX + settledRunStart * cellW));
      const endX = Math.min(dims.width, Math.ceil(padX + endColExclusive * cellW + 1));
      const sw = endX - sx;
      if (sw > 0 && sh > 0) {
        ctx.globalAlpha = 1.0;
        ctx.drawImage(baseBlitCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
      }
      settledRunStart = -1;
    };

    for (let col = 0; col < cols; col++) {
      const idx = row * cols + col;
      let ch = chars[idx];
      const lum = luminances[idx];

      // Include empty/dark cells inside an active settled run so we never fragment row blits!
      if (ch === ' ' || lum < 0.03) {
        if (settledRunStart >= 0) {
          revealedMask[idx] = 1;
        }
        continue;
      }

      const nx = cache.nx[idx];
      const distFromCenter = cache.distFromCenter[idx];
      const angleFromCenter = cache.angleFromCenter[idx];
      const cellRand = cache.cellRand[idx];
      const sWave = cache.smoothWave[idx];

      let px = padX + col * cellW;
      let py = rowBasePy;
      let cr = rArr[idx];
      let cg = gArr[idx];
      let cb = bArr[idx];
      let cellAlpha = 1.0;
      let isFullySettled = !isRevealing && !hasFullGridDistortion;

      if (livingOn && isRevealing) {
        switch (revealMode) {
          case 'cinematic-curtain': {
            const curtainOpen = easedInOutReveal * 0.74;
            const distFromPart = Math.abs(nx - faceCx) + Math.sin(ny * 6) * 0.015;
            const edgeDelta = distFromPart - curtainOpen;
            if (edgeDelta > 0.08) {
              flushSettledRun(col);
              continue;
            } else if (edgeDelta > -0.1) {
              const fold = (edgeDelta + 0.1) / 0.18;
              cellAlpha = Math.max(0.15, 1 - fold * 0.85);
              px += (nx >= faceCx ? 1 : -1) * fold * fold * cellW * 4.0;
              cr = Math.min(255, (cr + fold * 135) | 0);
              cg = Math.min(255, (cg + fold * 92) | 0);
              cb = Math.min(255, (cb + fold * 35) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'iris-aperture': {
            const bladeWave = Math.cos(angleFromCenter * 8 + revealProgress * 5) * 0.038;
            const front = distFromCenter + bladeWave - easedOutReveal * 0.95;
            if (front > 0.06) {
              flushSettledRun(col);
              continue;
            } else if (front > -0.12) {
              const rim = (front + 0.12) / 0.18;
              cellAlpha = Math.max(0.18, 1 - rim * 0.8);
              const rotAng = angleFromCenter + rim * 0.5;
              px = padX + (faceCx + Math.cos(rotAng) * distFromCenter) * (cols - 1) * cellW;
              py =
                padY +
                (faceCy + (Math.sin(rotAng) * distFromCenter) / 0.92) *
                  (rows - 1) *
                  cellH;
              cr = Math.min(255, (cr + rim * 120) | 0);
              cg = Math.min(255, (cg + rim * 95) | 0);
              cb = Math.min(255, (cb + rim * 45) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'spotlight-sweep': {
            const dSpot = Math.hypot(nx - spotCenterX, (ny - spotCenterY) * 0.92);
            const spotDelta = dSpot - spotConeRadius;
            if (spotDelta > 0.08) {
              flushSettledRun(col);
              continue;
            } else if (spotDelta > -0.12) {
              const beamEdge = (spotDelta + 0.12) / 0.2;
              cellAlpha = Math.max(0.15, 1 - beamEdge * 0.82);
              cr = Math.min(255, (cr + beamEdge * 125) | 0);
              cg = Math.min(255, (cg + beamEdge * 115) | 0);
              cb = Math.min(255, (cb + beamEdge * 75) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'film-burn': {
            const burnWave =
              distFromCenter * 0.72 + Math.sin(nx * 9 + ny * 7) * 0.07 + sWave;
            const burnFront = burnWave - easedOutReveal * 0.96;
            if (burnFront > 0.08) {
              flushSettledRun(col);
              continue;
            } else if (burnFront > -0.15) {
              const heat = (burnFront + 0.15) / 0.23;
              cellAlpha = Math.max(0.2, 1 - heat * 0.75);
              cr = Math.min(255, (cr + heat * 175) | 0);
              cg = Math.min(255, (cg + heat * heat * 95) | 0);
              cb = Math.max(0, (cb * (1 - heat * 0.55)) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'anamorphic-flare': {
            const vSpread = Math.pow(easedInOutReveal, 1.4) * 0.82;
            const hSpread = Math.min(1, revealProgress * 2.4) * 0.75;
            const dyFlare = Math.abs(ny - eyeAxisY);
            const dxFlare = Math.abs(nx - faceCx);
            if (dxFlare > hSpread + 0.05 || dyFlare > vSpread + 0.06) {
              flushSettledRun(col);
              continue;
            }
            const vEdge = dyFlare - (vSpread - 0.11);
            if (vEdge > 0) {
              const flareNorm = Math.min(1, vEdge / 0.17);
              cellAlpha = Math.max(0.2, 1 - flareNorm * 0.75);
              px += (nx - faceCx) * flareNorm * dims.fontSize * 3.2;
              cr = Math.min(255, (cr + flareNorm * 85) | 0);
              cg = Math.min(255, (cg + flareNorm * 165) | 0);
              cb = Math.min(255, (cb + flareNorm * 220) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'starlight-dust': {
            const starThreshold = ny * 0.48 + distFromCenter * 0.38 + (sWave + 0.08);
            const arrival = (revealProgress * 1.16 - starThreshold) / 0.3;
            if (arrival <= 0) {
              flushSettledRun(col);
              continue;
            } else if (arrival < 1) {
              const ease = easeOutCubic(arrival);
              const floatInv = 1 - ease;
              py -= floatInv * dims.fontSize * (3.4 + cellRand * 2.0);
              px += Math.sin(timeSec * 5 + col) * floatInv * cellW * 1.8;
              cellAlpha = 0.22 + ease * 0.78;
              cr = Math.min(255, (cr + floatInv * 130) | 0);
              cg = Math.min(255, (cg + floatInv * 140) | 0);
              cb = Math.min(255, (cb + floatInv * 185) | 0);
              if (ease < 0.45) {
                ch = STAR_GLYPHS[(col + row + livingStaticTick) % STAR_GLYPHS.length];
              }
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'golden-bokeh': {
            const bokehDelay = (1 - ny) * 0.35 + distFromCenter * 0.4 + (sWave + 0.08);
            const bokehProg = (revealProgress * 1.15 - bokehDelay) / 0.32;
            if (bokehProg <= 0) {
              flushSettledRun(col);
              continue;
            } else if (bokehProg < 1) {
              const ease = easeOutCubic(bokehProg);
              const inv = 1 - ease;
              py += inv * dims.fontSize * 3.0;
              px += Math.cos(row * 0.4 + timeSec * 3) * inv * cellW * 1.6;
              cellAlpha = 0.24 + ease * 0.76;
              cr = Math.min(255, (cr + inv * 150) | 0);
              cg = Math.min(255, (cg + inv * 115) | 0);
              cb = Math.min(255, (cb + inv * 45) | 0);
              if (ease < 0.4) ch = 'o';
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'sakura-drift': {
            const diagPos = nx * 0.58 + ny * 0.42 + Math.sin(ny * 6) * 0.04;
            const petalProg =
              (revealProgress * 1.2 - diagPos * 0.78 - (sWave + 0.05)) / 0.3;
            if (petalProg <= 0) {
              flushSettledRun(col);
              continue;
            } else if (petalProg < 1) {
              const ease = easeOutCubic(petalProg);
              const inv = 1 - ease;
              px -= inv * dims.fontSize * 3.8;
              py -=
                inv * dims.fontSize * 2.2 +
                Math.sin(timeSec * 6 + row) * inv * cellH * 1.2;
              cellAlpha = 0.24 + ease * 0.76;
              cr = Math.min(255, (cr + inv * 145) | 0);
              cg = Math.min(255, (cg + inv * 75) | 0);
              cb = Math.min(255, (cb + inv * 115) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'silk-mist': {
            const mistWave =
              distFromCenter * 0.65 +
              Math.sin(ny * 10 + nx * 4) * 0.07 +
              (sWave + 0.05);
            const mistProg = (revealProgress * 1.15 - mistWave * 0.78) / 0.34;
            if (mistProg <= 0) {
              flushSettledRun(col);
              continue;
            } else if (mistProg < 1) {
              const ease = easeInOutCubic(mistProg);
              const inv = 1 - ease;
              px += (row % 2 === 0 ? 1 : -1) * inv * dims.fontSize * 2.8;
              cellAlpha = ease * 0.95;
              cr = Math.min(255, (cr + inv * 110) | 0);
              cg = Math.min(255, (cg + inv * 120) | 0);
              cb = Math.min(255, (cb + inv * 140) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'aurora-veil': {
            const ribbonY =
              ny * 0.65 +
              Math.sin(nx * 7.5 + revealProgress * 4) * 0.08 +
              distFromCenter * 0.22;
            const auroraProg = (revealProgress * 1.18 - ribbonY * 0.82) / 0.32;
            if (auroraProg <= 0) {
              flushSettledRun(col);
              continue;
            } else if (auroraProg < 1) {
              const ease = easeOutCubic(auroraProg);
              const inv = 1 - ease;
              py -= Math.sin(nx * 10 + timeSec * 4) * inv * cellH * 2.0;
              cellAlpha = 0.25 + ease * 0.75;
              cr = Math.min(255, (cr + inv * 95) | 0);
              cg = Math.min(255, (cg + inv * 165) | 0);
              cb = Math.min(255, (cb + inv * 175) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'organic-burst': {
            const unlockAt = cache.organicUnlockProgress[idx];
            const delta = revealProgress - unlockAt;
            if (delta < -0.08) {
              flushSettledRun(col);
              continue;
            } else if (delta < 0) {
              flushSettledRun(col);
              if (lum > 0.1) {
                const haloNorm = 1 + delta / 0.08;
                const sparkRoll = fastHash(col, row, livingStaticTick);
                if (sparkRoll < haloNorm * haloNorm * 0.45) {
                  const sparkCh =
                    STATIC_GLYPHS[
                      (col * 11 + row * 7 + livingStaticTick) % STATIC_GLYPHS.length
                    ];
                  ctx.globalAlpha = haloNorm * 0.78;
                  ctx.fillStyle = cache.glyphColorStr[idx];
                  ctx.fillText(
                    sparkCh,
                    px + (sparkRoll - 0.5) * cellW,
                    py + (cellRand - 0.5) * cellH
                  );
                }
              }
              continue;
            } else if (delta < 0.12) {
              const settleProgress = delta / 0.12;
              cellAlpha = 0.3 + settleProgress * 0.7;
              const jitter = (1 - settleProgress) * dims.fontSize * 0.75;
              px += (fastHash(col, row, livingStaticTick) - 0.5) * jitter;
              py += (fastHash(row, col, livingStaticTick) - 0.5) * jitter;
              if (fastHash(col, row, livingStaticTick + 3) > settleProgress * 0.85) {
                ch =
                  STATIC_GLYPHS[
                    (col * 5 + row * 17 + livingStaticTick) % STATIC_GLYPHS.length
                  ];
                cr = Math.min(255, cr + 45);
                cg = Math.min(255, cg + 35);
                cb = Math.min(255, cb + 35);
              }
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'radial-shockwave': {
            const waveRadius = easedOutReveal * 0.96;
            const effectiveDist = Math.max(0, distFromCenter + sWave);
            const frontDelta = effectiveDist - waveRadius;
            if (frontDelta > 0.08) {
              flushSettledRun(col);
              continue;
            } else if (frontDelta > -0.13) {
              const band = (frontDelta + 0.13) / 0.21;
              const push = band * band * dims.fontSize * 3.2;
              px += cache.cosAngle[idx] * push;
              py += cache.sinAngle[idx] * push;
              cellAlpha = Math.max(0.18, 1 - band * 0.8);
              cr = Math.min(255, (cr + band * 110) | 0);
              cg = Math.min(255, (cg + band * 135) | 0);
              cb = Math.min(255, (cb + band * 175) | 0);
              if (fastHash(col, row, livingStaticTick) < band * 0.75) {
                ch =
                  STATIC_GLYPHS[
                    (col * 7 + row * 13 + livingStaticTick) % STATIC_GLYPHS.length
                  ];
              }
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'pixel-swarm': {
            const cellArrival =
              (revealProgress * 1.12 - distFromCenter * 0.28 - (sWave + 0.08)) / 0.5;
            if (cellArrival <= 0.01) {
              flushSettledRun(col);
              continue;
            } else if (cellArrival < 1) {
              const ease = easeInOutCubic(cellArrival);
              const inv = 1 - ease;
              const vortexAngle =
                angleFromCenter + inv * Math.PI * (2.0 + cellRand * 1.2);
              const orbitDist = inv * dims.width * (0.26 + cellRand * 0.18);
              px += Math.cos(vortexAngle) * orbitDist;
              py += Math.sin(vortexAngle) * orbitDist;
              cellAlpha = 0.22 + ease * 0.78;
              if (ease < 0.5) {
                ch =
                  STATIC_GLYPHS[
                    (col + row + livingStaticTick) % STATIC_GLYPHS.length
                  ];
              }
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'constellation-net': {
            const isAnchorStar = col % 6 === 0 && row % 6 === 0;
            const nodeStart = isAnchorStar
              ? distFromCenter * 0.24
              : 0.18 + distFromCenter * 0.45 + (sWave + 0.06);
            const nodeProg = (revealProgress * 1.15 - nodeStart) / 0.32;
            if (nodeProg <= 0) {
              flushSettledRun(col);
              continue;
            } else if (nodeProg < 1) {
              const ease = easeOutCubic(nodeProg);
              const inv = 1 - ease;
              cellAlpha = 0.25 + ease * 0.75;
              cr = Math.min(255, (cr + inv * 135) | 0);
              cg = Math.min(255, (cg + inv * 155) | 0);
              cb = Math.min(255, (cb + inv * 210) | 0);
              if (isAnchorStar && ease < 0.7) ch = '+';
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'liquid-ripple': {
            const rDelta = distFromCenter - easedOutReveal * 0.96;
            if (rDelta > 0.06) {
              flushSettledRun(col);
              continue;
            } else if (rDelta > -0.2) {
              const damp = (rDelta + 0.2) / 0.26;
              const wave = Math.sin(distFromCenter * 38 - timeSec * 16) * damp;
              px += cache.cosAngle[idx] * wave * cellW * 2.0;
              py += cache.sinAngle[idx] * wave * cellH * 2.0;
              cellAlpha = Math.max(0.24, 1 - damp * 0.7);
              const spec = Math.max(0, wave) * 140;
              cr = Math.min(255, (cr + spec) | 0);
              cg = Math.min(255, (cg + spec * 1.1) | 0);
              cb = Math.min(255, (cb + spec * 1.25) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'matrix-rain': {
            const bandCol = (col / 3) | 0;
            const colDelay = fastHash(bandCol, 13, 2) * 0.34;
            const colSpeed = 0.86 + fastHash(bandCol, 29, 7) * 0.42;
            const headY = (revealProgress - colDelay) * colSpeed * 1.48;
            if (ny > headY) {
              flushSettledRun(col);
              continue;
            } else if (headY - ny < 0.16) {
              const tailNorm = 1 - (headY - ny) / 0.16;
              py -= tailNorm * cellH * 1.3;
              if (tailNorm > 0.65) {
                ch =
                  MATRIX_GLYPHS[
                    (col + row + livingStaticTick) % MATRIX_GLYPHS.length
                  ];
                cr = Math.min(255, cr + 140);
                cg = Math.min(255, cg + 175);
                cb = Math.min(255, cb + 160);
              }
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'scanline-materialize': {
            const beamY = easedInOutReveal * 1.12;
            const distBelowBeam = ny - beamY;
            if (distBelowBeam > 0.06) {
              flushSettledRun(col);
              continue;
            } else if (distBelowBeam > -0.09) {
              const beamProximity = 1 - Math.abs(distBelowBeam) / 0.09;
              px +=
                (fastHash(row, livingStaticTick, 3) - 0.5) *
                cellW *
                3.6 *
                beamProximity;
              cr = Math.min(255, (cr + beamProximity * 120) | 0);
              cg = Math.min(255, (cg + beamProximity * 170) | 0);
              cb = Math.min(255, (cb + beamProximity * 220) | 0);
              if (fastHash(col, row, livingStaticTick) < beamProximity * 0.8) {
                ch =
                  STATIC_GLYPHS[
                    (col * 9 + row + livingStaticTick) % STATIC_GLYPHS.length
                  ];
              }
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'glitch-decode': {
            const blockX = (col / 8) | 0;
            const blockY = (row / 4) | 0;
            const blockDelay =
              fastHash(blockX, blockY, 11) * 0.5 + distFromCenter * 0.25;
            const decodeProg = (revealProgress * 1.16 - blockDelay) / 0.3;
            if (decodeProg <= 0) {
              flushSettledRun(col);
              continue;
            } else if (decodeProg < 1) {
              const inv = 1 - decodeProg;
              px += (fastHash(blockY, livingStaticTick, 5) - 0.5) * inv * cellW * 4.5;
              cellAlpha = 0.32 + decodeProg * 0.68;
              if (fastHash(col, row, livingStaticTick) < inv * 0.85) {
                ch =
                  CIPHER_GLYPHS[
                    (col * 7 + row * 3 + livingStaticTick) % CIPHER_GLYPHS.length
                  ];
                cr = Math.min(255, (cr + inv * 95) | 0);
                cg = Math.min(255, (cg + inv * 175) | 0);
                cb = Math.min(255, (cb + inv * 140) | 0);
              }
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'kaleidoscope-spin': {
            const sectorWave = Math.abs(Math.sin(angleFromCenter * 3)) * 0.16;
            const kProg =
              (revealProgress * 1.16 - distFromCenter * 0.52 - sectorWave) / 0.34;
            if (kProg <= 0) {
              flushSettledRun(col);
              continue;
            } else if (kProg < 1) {
              const ease = easeInOutCubic(kProg);
              const inv = 1 - ease;
              const spinAng = angleFromCenter + inv * Math.PI * 0.75;
              px =
                padX +
                (faceCx + Math.cos(spinAng) * distFromCenter) * (cols - 1) * cellW;
              py =
                padY +
                (faceCy + (Math.sin(spinAng) * distFromCenter) / 0.92) *
                  (rows - 1) *
                  cellH;
              cellAlpha = 0.24 + ease * 0.76;
              cr = Math.min(255, (cr + inv * 130) | 0);
              cg = Math.min(255, (cg + inv * 95) | 0);
              cb = Math.min(255, (cb + inv * 175) | 0);
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }

          case 'typewriter-print': {
            const bandHeight = Math.ceil(rows / 8);
            const localRow = row % bandHeight;
            const cellSerial =
              (localRow * cols + col) / Math.max(1, bandHeight * cols);
            const printDiff = easedInOutReveal * 1.08 - cellSerial;
            if (printDiff < 0) {
              flushSettledRun(col);
              continue;
            } else if (printDiff < 0.06) {
              const headGlow = 1 - printDiff / 0.06;
              cr = Math.min(255, (cr + headGlow * 155) | 0);
              cg = Math.min(255, (cg + headGlow * 185) | 0);
              cb = Math.min(255, (cb + headGlow * 165) | 0);
              if (headGlow > 0.7) ch = '█';
            } else {
              isFullySettled = !hasFullGridDistortion;
            }
            break;
          }
        }
      }

      // If this cell has locked into place behind the reveal front, mark it revealed & batch into row blit!
      if (isFullySettled) {
        revealedMask[idx] = 1;
        if (settledRunStart < 0) {
          settledRunStart = col;
        }
        continue;
      }

      // Otherwise flush any pending settled run and draw this active frontier cell
      flushSettledRun(col);

      if (waveOn) {
        if (waveDir === 'horizontal') {
          py += Math.sin(nx * 9 + waveSpeed + ny * 2.5) * waveAmp;
        } else if (waveDir === 'vertical') {
          px += Math.sin(ny * 9 + waveSpeed + nx * 2.5) * waveAmp;
        } else {
          const w = Math.sin((nx + ny) * 8 + waveSpeed) * waveAmp;
          px += w * 0.65;
          py += w * 0.65;
        }
      }

      drawDynamicCell(
        ctx,
        ch,
        px,
        py,
        cellW,
        cellH,
        cr,
        cg,
        cb,
        lum,
        cellAlpha,
        colorBacking
      );
    }

    flushSettledRun(cols);
  }

  // Render live hair wind, natural eye blinking, background static, and hover ripples
  // for all cells already revealed behind the wavefront so the portrait is immediately alive!
  if (livingOn) {
    renderLivingMicroMotionPass(
      ctx,
      grid,
      settings,
      living,
      cache,
      dims,
      timeSec,
      t,
      globalInt,
      currentBlink,
      colorBacking,
      isTransparent,
      cursorOn,
      fx.interactiveCursor.intensity,
      pointer,
      activeRipples,
      !isRevealing
    );
  }

  // Reveal transition overlays (Laser Scan / Anamorphic Flare / Dissolving Sparkles)
  if (livingOn && isRevealing) {
    const fadeOut = Math.sin(Math.min(1, revealProgress) * Math.PI);

    if (revealMode === 'scanline-materialize') {
      const beamY = padY + easedInOutReveal * (dims.height - padY * 2);
      ctx.save();
      const grad = ctx.createLinearGradient(0, beamY - 20 * scale, 0, beamY + 20 * scale);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.5, 'rgba(56, 189, 248, 0.35)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, beamY - 20 * scale, dims.width, 40 * scale);
      ctx.restore();
    } else if (revealMode === 'anamorphic-flare' && fadeOut > 0.05) {
      const flareY = padY + eyeAxisY * (dims.height - padY * 2);
      ctx.save();
      const grad = ctx.createLinearGradient(0, flareY - 16 * scale, 0, flareY + 16 * scale);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.5, `rgba(125, 211, 252, ${0.4 * fadeOut})`);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, flareY - 16 * scale, dims.width, 32 * scale);
      ctx.restore();
    }

    if (fadeOut > 0.08) {
      ctx.save();
      for (let i = 0; i < 20; i++) {
        const sCol = (fastHash(i, 13, 1) * cols) | 0;
        const sRow = (fastHash(i, 29, 2) * rows) | 0;
        const cIdx = sRow * cols + sCol;
        if (luminances[cIdx] < 0.18) continue;

        const orbit = revealProgress * Math.PI * 2 + fastHash(i, 7, 3) * Math.PI * 2;
        const spread = (1 - easedOutReveal) * dims.fontSize * 5.5;
        const tx = padX + sCol * cellW + Math.cos(orbit) * spread;
        const ty = padY + sRow * cellH + Math.sin(orbit) * spread;

        ctx.globalAlpha = fadeOut * 0.6;
        ctx.fillStyle = cache.glyphColorStr[cIdx];
        ctx.fillRect(tx, ty, 2.2 * scale, 2.2 * scale);
      }
      ctx.restore();
    }
  }

  // Optional Studio Scanline & Particles overlays
  if (scanlineOn) {
    const scanPos = (((t * fx.scanline.speed * 0.35) % 1) + 1) % 1;
    const scanInt = fx.scanline.intensity * globalInt;
    ctx.save();
    const sy = padY + scanPos * (dims.height - padY * 2);
    const grad = ctx.createLinearGradient(0, sy - 22 * scale, 0, sy + 22 * scale);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
    grad.addColorStop(0.5, `rgba(56, 189, 248, ${0.18 * scanInt})`);
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, sy - 22 * scale, dims.width, 44 * scale);
    ctx.restore();
  }

  if (particlesOn) {
    const pInt = fx.particles.intensity * globalInt;
    const pSpeed = fx.particles.speed;
    const pCount = Math.min(40, Math.max(10, Math.round(30 * pInt)));
    ctx.save();
    for (let i = 0; i < pCount; i++) {
      const seedCol = (fastHash(i, 3, 1) * cols) | 0;
      const seedRow = (fastHash(i, 7, 2) * rows) | 0;
      const cellIdx = seedRow * cols + seedCol;
      if (luminances[cellIdx] < 0.25) continue;

      const life = (((t * pSpeed * 0.45 + fastHash(i, 11, 5)) % 1) + 1) % 1;
      const alpha = Math.sin(life * Math.PI) * 0.7;
      const drift = life * dims.fontSize * 5 * pInt;
      const ox = padX + seedCol * cellW + Math.sin(life * 6 + i) * dims.fontSize * 0.7;
      const oy = padY + seedRow * cellH - drift;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = cache.glyphColorStr[cellIdx];
      ctx.fillRect(ox, oy, 2.2 * scale, 2.2 * scale);
    }
    ctx.restore();
  }

  ctx.globalAlpha = 1.0;
  ctx.restore();
  return dims;
}

/**
 * Generates a compact compressed data URL thumbnail of the rendered ASCII canvas.
 */
export function generateAsciiThumbnail(
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings,
  maxWidth = 360
): string {
  const natural = computeAsciiDimensions(grid, settings, 1);
  const ratio = Math.min(1, maxWidth / Math.max(1, natural.width));
  const w = Math.max(80, Math.round(natural.width * ratio));
  const h = Math.max(60, Math.round(natural.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  renderAsciiFrame(ctx, grid, settings, { ...anim, enabled: false }, 10, {
    targetWidth: w,
    targetHeight: h,
    transparentBackground: false,
    skipIntroReveal: true,
  });

  return canvas.toDataURL('image/jpeg', 0.82);
}
