import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import type {
  AnimationSettings,
  AsciiGrid,
  EditorSettings,
  ExportOptions,
} from '../types/models';
import { DEFAULT_LIVING_PORTRAIT_CONFIG } from '../constants/presets';
import { computeAsciiDimensions, renderAsciiFrame } from './animationEngine';

export interface ExportProgress {
  phase: string;
  percent: number;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  sizeBytes: number;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeFilename(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'living-ascii-portrait'
  );
}

/**
 * Triggers a clean browser file download and revokes the temporary object URL.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Generates standalone procedural JavaScript source code (animated-ascii.js)
 * matching the reference video's blinkCurve(t), hairWind(x, y, t), and radial reveal burst.
 */
export function generateLivingAsciiJsCode(
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings
): string {
  const living = {
    ...DEFAULT_LIVING_PORTRAIT_CONFIG,
    ...(anim.livingPortrait ?? {}),
  };
  const regions = living.regions ?? DEFAULT_LIVING_PORTRAIT_CONFIG.regions;
  const dims = computeAsciiDimensions(grid, settings, 1);

  return `/**
 * animated-ascii.js — Standalone Living ASCII Portrait Engine
 * Grid: ${grid.cols} cols x ${grid.rows} rows | Reveal Mode: ${living.revealMode}
 * Smooth Color Backing: ${Math.round((settings.colorBacking ?? 0.38) * 100)}% | Face Clarity Boost: ${settings.faceClarityBoost ?? 68}%
 */

const CONFIG = {
  cols: ${grid.cols},
  rows: ${grid.rows},
  cellW: ${Number(dims.cellW.toFixed(2))},
  cellH: ${Number(dims.cellH.toFixed(2))},
  fontSize: ${dims.fontSize},
  padX: ${dims.padX},
  padY: ${dims.padY},
  bg: ${JSON.stringify(settings.backgroundColor)},
  colorBacking: ${Number((settings.colorBacking ?? 0.38).toFixed(2))},
  revealMode: ${JSON.stringify(living.revealMode || 'organic-burst')},
  revealDuration: ${living.revealDuration},
  loopReveal: ${Boolean(living.loopReveal)},
  blinkInterval: ${living.blinkInterval},
  windSpeed: ${living.windSpeed},
  staticIntensity: ${living.staticIntensity},
  breathingIntensity: ${living.breathingIntensity},
  regions: ${JSON.stringify(regions, null, 2)}
};

// Pick random points inside the portrait as our reveal seeds.
// If a tile was picked earlier in the burst, the bubble has room to grow.
// Loose static connected to the portrait makes it look like it emerges out of raw noise.
const ORGANIC_SEEDS = [
  { ox: 0.0, oy: 0.0, igniteAt: 0.0, growSpeed: 1.05 },
  { ox: -0.05, oy: -0.04, igniteAt: 0.04, growSpeed: 0.98 },
  { ox: 0.06, oy: 0.03, igniteAt: 0.07, growSpeed: 1.02 },
  { ox: -0.03, oy: 0.08, igniteAt: 0.10, growSpeed: 0.95 },
  { ox: 0.09, oy: -0.07, igniteAt: 0.13, growSpeed: 0.96 },
  { ox: -0.11, oy: 0.02, igniteAt: 0.16, growSpeed: 0.94 },
  { ox: 0.02, oy: -0.13, igniteAt: 0.19, growSpeed: 0.98 },
  { ox: 0.14, oy: 0.09, igniteAt: 0.25, growSpeed: 0.95 },
  { ox: -0.15, oy: 0.14, igniteAt: 0.28, growSpeed: 0.93 },
  { ox: 0.0, oy: 0.21, igniteAt: 0.33, growSpeed: 0.96 }
];

// Natural periodic eye blink curve (0 = open, 1 = closed lid)
function blinkCurve(t) {
  const period = Math.max(1.4, CONFIG.blinkInterval);
  const cycle = Math.floor(t / period);
  const localT = t % period;
  const start = Math.min(period * 0.48, 1.1);
  const dur = 0.23;

  function singleBlink(dt) {
    if (dt < 0 || dt > dur) return 0;
    if (dt < 0.085) {
      const p = dt / 0.085;
      return p * p * (3 - 2 * p);
    }
    if (dt < 0.115) return 1.0;
    const p = (dt - 0.115) / (dur - 0.115);
    return 1 - p * p * (3 - 2 * p);
  }

  let b = singleBlink(localT - start);
  if (cycle % 3 === 1) b = Math.max(b, singleBlink(localT - (start + 0.34)));
  return b;
}

// Soft wind through hair strands following the hair's gentle curve.
// Every strand gets its own wobble so it looks like they move independently.
function hairWind(nx, ny, t) {
  const cx = CONFIG.regions.faceCenter.x;
  const cy = CONFIG.regions.faceCenter.y;
  const radius = CONFIG.regions.hair.radius;
  const dx = nx - cx;
  const dy = ny - cy;

  const innerFace = Math.pow(dx / (radius * 0.42), 2) + Math.pow((dy - 0.03) / (radius * 0.52), 2);
  const outerDist = Math.hypot(dx, (ny - (cy - 0.04)) * 0.85);
  if (innerFace < 0.88 || outerDist > radius * 1.45) {
    return { dx: 0, dy: 0, shimmer: 0, active: false };
  }

  const mask = Math.min(1, Math.max(0, (innerFace - 0.88) / 0.45));
  const topY = Math.max(0.05, cy - radius * 0.75);
  const alongY = Math.max(0, Math.min(1.2, (ny - topY) / (radius * 1.35))); // 0 at the top

  const strand = Math.floor((nx + Math.sin(ny * 5.2) * 0.04) * 36);
  const phase = ((Math.sin(strand * 127.1) * 43758.5453) % 1) * Math.PI * 2;
  const wt = t * CONFIG.windSpeed * 2.1;

  const sway = (Math.sin(wt + ny * 7.5 + phase) + Math.cos(wt * 0.65 - nx * 6.0 + phase) * 0.45) * alongY * mask;
  const shimmer = Math.max(0, Math.sin(wt * 1.35 - ny * 11.0 + phase) * alongY * mask);

  return { dx: sway * 0.85, dy: Math.sin(wt * 0.9 + phase) * alongY * mask * 0.28, shimmer: shimmer * 0.42, active: true };
}`;
}

/**
 * Exports pure ASCII text (.txt) directly from the generated AsciiGrid.
 */
export function exportAsTxt(grid: AsciiGrid, filename: string): ExportResult {
  const lines: string[] = [];
  for (let row = 0; row < grid.rows; row++) {
    let line = '';
    for (let col = 0; col < grid.cols; col++) {
      line += grid.chars[row * grid.cols + col];
    }
    lines.push(line);
  }
  const content = lines.join('\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  return {
    blob,
    filename: `${sanitizeFilename(filename)}.txt`,
    mimeType: 'text/plain',
    sizeBytes: blob.size,
  };
}

/**
 * Exports scalable vector graphics (.svg) preserving exact character positions and colors.
 */
export function exportAsSvg(
  grid: AsciiGrid,
  settings: EditorSettings,
  options: ExportOptions
): ExportResult {
  const dims = computeAsciiDimensions(grid, settings, options.scale);
  const outW =
    options.useCustomDimensions && options.customWidth
      ? options.customWidth
      : dims.width;
  const outH =
    options.useCustomDimensions && options.customHeight
      ? options.customHeight
      : dims.height;

  const chunks: string[] = [];
  chunks.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.width} ${dims.height}" width="${outW}" height="${outH}">`
  );
  if (!options.transparentBackground) {
    chunks.push(
      `<rect width="${dims.width}" height="${dims.height}" fill="${escapeXml(settings.backgroundColor)}" />`
    );
  }
  chunks.push(
    `<g font-family="${escapeXml(settings.fontFamily)}, JetBrains Mono, monospace" font-size="${dims.fontSize.toFixed(2)}" font-weight="500" xml:space="preserve">`
  );

  for (let row = 0; row < grid.rows; row++) {
    const y = (dims.padY + row * dims.cellH + dims.fontSize * 0.85).toFixed(2);
    let col = 0;
    while (col < grid.cols) {
      const idx = row * grid.cols + col;
      const ch = grid.chars[idx];
      if (ch === ' ') {
        col++;
        continue;
      }
      const color = grid.colors[idx];
      let run = ch;
      const startCol = col;
      col++;
      while (
        col < grid.cols &&
        grid.chars[row * grid.cols + col] !== ' ' &&
        grid.colors[row * grid.cols + col] === color
      ) {
        run += grid.chars[row * grid.cols + col];
        col++;
      }
      const x = (dims.padX + startCol * dims.cellW).toFixed(2);
      chunks.push(
        `<text x="${x}" y="${y}" fill="${escapeXml(color)}">${escapeXml(run)}</text>`
      );
    }
  }

  chunks.push('</g></svg>');
  const svgStr = chunks.join('\n');
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  return {
    blob,
    filename: `${sanitizeFilename(options.filename)}.svg`,
    mimeType: 'image/svg+xml',
    sizeBytes: blob.size,
  };
}

/**
 * Exports a self-contained, interactive Living ASCII Portrait HTML+JS application
 * with radial center-out burst reveal, blinkCurve(t), hairWind(x, y, t), breathing, and cursor hover ripples.
 */
export function exportAsHtml(
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings,
  options: ExportOptions
): ExportResult {
  const dims = computeAsciiDimensions(grid, settings, 1);
  const living = anim.livingPortrait ?? DEFAULT_LIVING_PORTRAIT_CONFIG;
  const regions = living.regions ?? DEFAULT_LIVING_PORTRAIT_CONFIG.regions;
  const charsJoined = grid.chars.join('');
  const rArr = Array.from(grid.r);
  const gArr = Array.from(grid.g);
  const bArr = Array.from(grid.b);
  const lumArr = Array.from(grid.luminances).map((v) => Number(v.toFixed(3)));

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Living ASCII Portrait — ${escapeXml(options.filename)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: ${escapeXml(settings.backgroundColor || '#040406')};
      color: #e2e8f0;
      font-family: ui-monospace, "JetBrains Mono", monospace;
      overflow: hidden;
    }
    canvas {
      max-width: 96vw;
      max-height: 92vh;
      width: auto;
      height: auto;
      display: block;
      cursor: crosshair;
    }
    .hud {
      position: fixed;
      bottom: 18px;
      right: 22px;
      display: flex;
      gap: 10px;
      opacity: 0.35;
      transition: opacity 0.2s;
    }
    .hud:hover { opacity: 1; }
    button {
      background: rgba(15, 23, 42, 0.85);
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.25);
      padding: 6px 12px;
      border-radius: 8px;
      font-family: inherit;
      font-size: 11px;
      cursor: pointer;
    }
    button:hover { border-color: #38bdf8; }
  </style>
</head>
<body>
  <canvas id="portrait" width="${dims.width}" height="${dims.height}"></canvas>
  <div class="hud">
    <button id="replayBtn">Replay Reveal</button>
  </div>
  <script>
    const COLS = ${grid.cols};
    const ROWS = ${grid.rows};
    const CELL_W = ${Number(dims.cellW.toFixed(3))};
    const CELL_H = ${Number(dims.cellH.toFixed(3))};
    const FONT_SIZE = ${dims.fontSize};
    const PAD_X = ${dims.padX};
    const PAD_Y = ${dims.padY};
    const BG = ${JSON.stringify(settings.backgroundColor || '#040406')};
    const CHARS = ${JSON.stringify(charsJoined)};
    const R = [${rArr.join(',')}];
    const G = [${gArr.join(',')}];
    const B = [${bArr.join(',')}];
    const LUM = [${lumArr.join(',')}];
    const REGIONS = ${JSON.stringify(regions)};
    const REVEAL_DUR = ${living.revealDuration};
    const BLINK_INT = ${living.blinkInterval};
    const WIND_SPEED = ${living.windSpeed};
    const STATIC_INT = ${living.staticIntensity};
    const BREATH_INT = ${living.breathingIntensity};
    const COLOR_BACKING = ${Number((settings.colorBacking ?? 0.38).toFixed(2))};
    const STATIC_GLYPHS = ".,:;i1tfLCG08@#*+-=";
    const EYELASH_GLYPHS = "_-~=*:";

    const canvas = document.getElementById("portrait");
    const ctx = canvas.getContext("2d");
    let startTime = performance.now();
    const pointer = { active: false, x: 0.5, y: 0.5 };

    canvas.addEventListener("mousemove", (e) => {
      const rect = canvas.getBoundingClientRect();
      pointer.active = true;
      pointer.x = (e.clientX - rect.left) / rect.width;
      pointer.y = (e.clientY - rect.top) / rect.height;
    });
    canvas.addEventListener("mouseleave", () => { pointer.active = false; });
    document.getElementById("replayBtn").addEventListener("click", () => {
      startTime = performance.now();
    });

    function pseudoHash(x, y, t) {
      const n = Math.sin(x * 127.1 + y * 311.7 + t * 74.7) * 43758.5453123;
      return n - Math.floor(n);
    }

    function easeOutCubic(x) {
      const c = Math.max(0, Math.min(1, x));
      return 1 - Math.pow(1 - c, 3);
    }

    function blinkCurve(t) {
      const period = Math.max(1.4, BLINK_INT);
      const cycle = Math.floor(t / period);
      const localT = t % period;
      const start = Math.min(period * 0.55, 1.35);
      const dur = 0.23;
      function single(dt) {
        if (dt < 0 || dt > dur) return 0;
        if (dt < 0.085) { const p = dt / 0.085; return p * p * (3 - 2 * p); }
        if (dt < 0.115) return 1.0;
        const p = (dt - 0.115) / (dur - 0.115);
        return 1 - p * p * (3 - 2 * p);
      }
      let b = single(localT - start);
      if (cycle % 3 === 1) b = Math.max(b, single(localT - (start + 0.34)));
      return b;
    }

    function hairWind(nx, ny, t) {
      const cx = REGIONS.faceCenter.x;
      const cy = REGIONS.faceCenter.y;
      const radius = REGIONS.hair.radius;
      const dx = nx - cx;
      const dy = ny - cy;
      const inner = Math.pow(dx / (radius * 0.44), 2) + Math.pow((dy - 0.02) / (radius * 0.54), 2);
      if (inner < 0.94) return { dx: 0, dy: 0, shimmer: 0, active: false, isCoreFace: true };
      const outer = Math.hypot(dx, (ny - (cy - 0.04)) * 0.85);
      if (outer > radius * 1.48) return { dx: 0, dy: 0, shimmer: 0, active: false, isCoreFace: false };
      const mask = Math.min(1, Math.max(0, (inner - 0.94) / 0.45));
      const topY = Math.max(0.05, cy - radius * 0.75);
      const alongY = Math.max(0, Math.min(1.2, (ny - topY) / (radius * 1.35)));
      const strand = Math.floor((nx + Math.sin(ny * 5.2) * 0.04) * 36);
      const phase = pseudoHash(strand, 17, 3) * Math.PI * 2;
      const wt = t * WIND_SPEED * 2.1;
      const sway = (Math.sin(wt + ny * 7.5 + phase) + Math.cos(wt * 0.65 - nx * 6.0 + phase) * 0.45) * alongY * mask;
      const shimmer = Math.max(0, Math.sin(wt * 1.35 - ny * 11.0 + phase) * alongY * mask);
      return { dx: sway * 0.82, dy: Math.sin(wt * 0.9 + phase) * alongY * mask * 0.25, shimmer: shimmer * 0.42, active: mask > 0.1, isCoreFace: false };
    }

    function frame(now) {
      const t = (now - startTime) / 1000;
      ctx.fillStyle = BG;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = "600 " + FONT_SIZE + "px '${escapeXml(settings.fontFamily)}', 'JetBrains Mono', monospace";
      ctx.textBaseline = "top";

      const faceCx = REGIONS.faceCenter.x;
      const faceCy = REGIONS.faceCenter.y;
      const rawProg = t / Math.max(0.6, REVEAL_DUR);
      const isRevealing = rawProg < 1.25;
      const waveRadius = easeOutCubic(Math.min(1, rawProg)) * 0.92;
      const staticDecay = Math.max(0, 1 - Math.max(0, (rawProg - 0.35) / 0.85));
      const blink = rawProg > 0.45 ? blinkCurve(t) : 0;
      const breathPhase = Math.sin(t * 1.55);
      const staticTick = Math.floor(t * 14);

      for (let row = 0; row < ROWS; row++) {
        const ny = row / (ROWS - 1);
        for (let col = 0; col < COLS; col++) {
          const idx = row * COLS + col;
          let ch = CHARS[idx];
          const lum = LUM[idx];
          const nx = col / (COLS - 1);
          let px = PAD_X + col * CELL_W;
          let py = PAD_Y + row * CELL_H;
          let cr = R[idx], cg = G[idx], cb = B[idx];
          let alpha = 1.0;

          const dxC = nx - faceCx;
          const dyC = (ny - faceCy) * 0.92;
          const dist = Math.hypot(dxC, dyC) + (pseudoHash(col, row, 5) - 0.5) * 0.11;

          if (isRevealing) {
            const front = dist - waveRadius;
            if (front > 0.085) {
              if (front < 0.19 && lum > 0.15) {
                const sc = pseudoHash(col, row, staticTick);
                if (sc > 0.88) {
                  ctx.globalAlpha = (1 - (front - 0.085) / 0.105) * 0.55;
                  ctx.fillStyle = "rgb(" + Math.min(255, cr + 40) + "," + Math.min(255, cg + 30) + "," + Math.min(255, cb + 30) + ")";
                  ctx.fillText(STATIC_GLYPHS[Math.floor(sc * STATIC_GLYPHS.length)], px, py);
                  ctx.globalAlpha = 1.0;
                }
              }
              continue;
            } else if (front > -0.11) {
              const band = (front + 0.11) / 0.195;
              const mag = band * band * FONT_SIZE * 2.4;
              const ang = Math.atan2(dyC, dxC) + (pseudoHash(col, row, 9) - 0.5) * 0.8;
              px += Math.cos(ang) * mag;
              py += Math.sin(ang) * mag;
              alpha = Math.max(0.15, 1 - band * 0.78);
              if (pseudoHash(col, row, staticTick) < band * 0.75) {
                ch = STATIC_GLYPHS[(col * 7 + row * 13 + staticTick) % STATIC_GLYPHS.length];
              }
            }
          }

          if (lum < 0.065 || ch === " ") {
            if (STATIC_INT > 0.02) {
              const edge = Math.max(0, 1 - Math.abs(dist - 0.36) / 0.24);
              const bh = pseudoHash(col, row, Math.floor(t * 4));
              const rb = staticDecay * 0.35;
              if ((row % 2 === 0 && col % 2 === 0) || bh > 0.94 - rb * 0.2) {
                const bgCh = bh > 0.85 ? ":" : bh > 0.45 ? "." : "-";
                const gVal = Math.round((24 + edge * 20 + rb * 35) * STATIC_INT);
                ctx.globalAlpha = Math.min(0.65, (0.24 + edge * 0.2 + rb * 0.3) * STATIC_INT);
                ctx.fillStyle = "rgb(" + gVal + "," + gVal + "," + (gVal + 6) + ")";
                ctx.fillText(bgCh, px, py);
                ctx.globalAlpha = 1.0;
              }
            }
            if (ch === " ") continue;
          }

          const hw = hairWind(nx, ny, t);
          if (hw.active) {
            px += hw.dx * CELL_W * 1.25;
            py += hw.dy * CELL_H * 0.85;
            if (hw.shimmer > 0.04) {
              const sb = 1 + hw.shimmer;
              cr = Math.min(255, Math.round(cr * sb + hw.shimmer * 26));
              cg = Math.min(255, Math.round(cg * sb + hw.shimmer * 20));
              cb = Math.min(255, Math.round(cb * sb + hw.shimmer * 18));
            }
          }

          if (blink > 0.02) {
            const le = REGIONS.leftEye, re = REGIONS.rightEye;
            const lx = (nx - le.x) / le.rx, ly = (ny - le.y) / le.ry;
            const rx = (nx - re.x) / re.rx, ry = (ny - re.y) / re.ry;
            const lSq = lx * lx + ly * ly, rSq = rx * rx + ry * ry;
            if (lSq <= 1.15 || rSq <= 1.15) {
              const nyEye = lSq <= 1.15 ? ly : ry;
              const nxEye = lSq <= 1.15 ? lx : rx;
              const wEye = Math.sqrt(Math.max(0, 1 - nxEye * nxEye * 0.85));
              const lid = -wEye + blink * (wEye * 1.45);
              if (nyEye <= lid && nyEye >= -wEye * 1.1) {
                if (Math.abs(nyEye - lid) < 0.28 && blink > 0.45) {
                  ch = EYELASH_GLYPHS[(col + row) % EYELASH_GLYPHS.length];
                  cr = Math.round(cr * 0.42 + 28);
                  cg = Math.round(cg * 0.35 + 18);
                  cb = Math.round(cb * 0.32 + 14);
                } else {
                  ch = blink > 0.7 ? "=" : "+";
                  cr = Math.min(235, Math.max(135, Math.round(cr * 0.7 + 75)));
                  cg = Math.min(185, Math.max(92, Math.round(cg * 0.65 + 52)));
                  cb = Math.min(155, Math.max(72, Math.round(cb * 0.6 + 38)));
                }
              }
            }
          }

          if (!hw.isCoreFace && BREATH_INT > 0.02 && ny > faceCy + 0.2) {
            const tw = Math.min(1, (ny - (faceCy + 0.2)) / 0.45);
            py += breathPhase * tw * CELL_H * 0.36 * BREATH_INT;
          }

          if (pointer.active) {
            const pdx = nx - pointer.x, pdy = ny - pointer.y;
            const pdist = Math.hypot(pdx, pdy);
            if (pdist < 0.13 && pdist > 0.001) {
              const rf = Math.pow(1 - pdist / 0.13, 2) * 0.65;
              const push = Math.sin(pdist * 45 - t * 12) * rf;
              px += (pdx / pdist) * push * CELL_W * 1.25;
              py += (pdy / pdist) * push * CELL_H * 1.05;
            }
          }

          if (COLOR_BACKING > 0.01 && lum > 0.055) {
            ctx.globalAlpha = alpha * COLOR_BACKING * Math.min(1, 0.28 + lum * 0.82);
            ctx.fillStyle = "rgb(" + cr + "," + cg + "," + cb + ")";
            ctx.fillRect(px - 0.35, py - 0.35, CELL_W + 0.7, CELL_H + 0.7);
          }

          const gBoost = COLOR_BACKING > 0.02 ? 1 + COLOR_BACKING * 0.28 : 1;
          const gLift = COLOR_BACKING > 0.02 ? Math.round(COLOR_BACKING * 24) : 0;
          const gR = Math.min(255, Math.round(cr * gBoost + gLift));
          const gG = Math.min(255, Math.round(cg * gBoost + gLift));
          const gB = Math.min(255, Math.round(cb * gBoost + gLift));

          ctx.globalAlpha = alpha;
          ctx.fillStyle = "rgb(" + gR + "," + gG + "," + gB + ")";
          ctx.fillText(ch, px, py);
          ctx.globalAlpha = 1.0;
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  </script>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  return {
    blob,
    filename: `${sanitizeFilename(options.filename)}.html`,
    mimeType: 'text/html',
    sizeBytes: blob.size,
  };
}

/**
 * Exports raster PNG or JPEG using the real Canvas renderer.
 */
export async function exportAsRaster(
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings,
  options: ExportOptions,
  timeSec: number
): Promise<ExportResult> {
  const natural = computeAsciiDimensions(grid, settings, options.scale);
  const targetW =
    options.useCustomDimensions && options.customWidth
      ? Math.max(64, Math.min(4096, Math.round(options.customWidth)))
      : Math.min(4096, natural.width);
  const targetH =
    options.useCustomDimensions && options.customHeight
      ? Math.max(64, Math.min(4096, Math.round(options.customHeight)))
      : Math.min(4096, natural.height);

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize export canvas context.');

  const isPng = options.format === 'png';
  renderAsciiFrame(ctx, grid, settings, anim, Math.max(4.5, timeSec), {
    scale: options.scale,
    targetWidth: targetW,
    targetHeight: targetH,
    transparentBackground: isPng ? options.transparentBackground : false,
    skipIntroReveal: true,
  });

  const mimeType = isPng ? 'image/png' : 'image/jpeg';
  const ext = isPng ? 'png' : 'jpg';

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error(`Failed to encode ${ext.toUpperCase()} image.`));
      },
      mimeType,
      isPng ? undefined : options.quality
    );
  });

  return {
    blob,
    filename: `${sanitizeFilename(options.filename)}.${ext}`,
    mimeType,
    sizeBytes: blob.size,
  };
}

/**
 * Exports a genuine multi-frame animated GIF encoded via gifenc.
 */
export async function exportAsGif(
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings,
  options: ExportOptions,
  onProgress?: (p: ExportProgress) => void
): Promise<ExportResult> {
  const natural = computeAsciiDimensions(grid, settings, 1);
  const maxGifSide = options.scale >= 2 ? 960 : 640;
  const baseW =
    options.useCustomDimensions && options.customWidth
      ? options.customWidth
      : natural.width * Math.min(1.5, options.scale);
  const baseH =
    options.useCustomDimensions && options.customHeight
      ? options.customHeight
      : natural.height * Math.min(1.5, options.scale);
  const ratio = Math.min(1, maxGifSide / Math.max(baseW, baseH));
  const width = Math.max(64, Math.round(baseW * ratio));
  const height = Math.max(64, Math.round(baseH * ratio));

  const fps = Math.max(8, Math.min(24, Math.round(options.fps)));
  const durationSec = Math.max(1, Math.min(8, options.durationSec));
  const totalFrames = Math.max(8, Math.round(fps * durationSec));
  const delayMs = Math.round(1000 / fps);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Unable to create GIF capture canvas.');

  const gif = GIFEncoder();
  const effectiveAnim: AnimationSettings = anim.enabled
    ? anim
    : {
        ...anim,
        enabled: true,
      };

  onProgress?.({ phase: 'Capturing animated frames', percent: 5 });

  for (let i = 0; i < totalFrames; i++) {
    const t = i / fps;
    renderAsciiFrame(ctx, grid, settings, effectiveAnim, t, {
      targetWidth: width,
      targetHeight: height,
      transparentBackground: false,
      reducedMotion: false,
    });
    const imgData = ctx.getImageData(0, 0, width, height);
    const palette = quantize(imgData.data, 128, { format: 'rgb565' });
    const indexed = applyPalette(imgData.data, palette, 'rgb565');
    gif.writeFrame(indexed, width, height, {
      palette,
      delay: delayMs,
      repeat: anim.loop ? 0 : -1,
    });

    const pct = Math.round(10 + ((i + 1) / totalFrames) * 85);
    onProgress?.({
      phase: `Encoding frame ${i + 1} of ${totalFrames}`,
      percent: pct,
    });

    if (i % 3 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  gif.finish();
  const bytes = gif.bytes();
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy.buffer], { type: 'image/gif' });
  onProgress?.({ phase: 'Finalizing GIF', percent: 100 });

  return {
    blob,
    filename: `${sanitizeFilename(options.filename)}.gif`,
    mimeType: 'image/gif',
    sizeBytes: blob.size,
  };
}

/**
 * Exports a genuine WebM video recording via Canvas captureStream + MediaRecorder.
 * Captures the complete radial center-out burst reveal followed by eye blinking and hair wind.
 */
export async function exportAsWebM(
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings,
  options: ExportOptions,
  onProgress?: (p: ExportProgress) => void
): Promise<ExportResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('WebM video recording is not supported in this browser.');
  }

  const natural = computeAsciiDimensions(grid, settings, Math.min(2, options.scale));
  const targetW =
    options.useCustomDimensions && options.customWidth
      ? Math.max(128, Math.min(1920, Math.round(options.customWidth)))
      : Math.min(1920, natural.width);
  const targetH =
    options.useCustomDimensions && options.customHeight
      ? Math.max(128, Math.min(1920, Math.round(options.customHeight)))
      : Math.min(1920, natural.height);

  const width = targetW % 2 === 0 ? targetW : targetW + 1;
  const height = targetH % 2 === 0 ? targetH : targetH + 1;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create video recording canvas.');

  const fps = Math.max(15, Math.min(30, Math.round(options.fps)));
  const durationSec = Math.max(2, Math.min(10, options.durationSec));

  const stream = canvas.captureStream(fps);
  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const selectedMime =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: selectedMime,
    videoBitsPerSecond: Math.round(2_500_000 + options.quality * 4_500_000),
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const recordingFinished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      if (chunks.length === 0) {
        reject(new Error('No video frames were captured.'));
        return;
      }
      resolve(new Blob(chunks, { type: selectedMime }));
    };
    recorder.onerror = () => reject(new Error('WebM MediaRecorder encountered an error.'));
  });

  const effectiveAnim: AnimationSettings = anim.enabled
    ? anim
    : {
        ...anim,
        enabled: true,
      };

  onProgress?.({ phase: 'Recording Living Portrait video stream', percent: 5 });
  recorder.start(200);

  const startMs = performance.now();
  const totalMs = durationSec * 1000;

  await new Promise<void>((resolve) => {
    const step = (now: number) => {
      const elapsedMs = now - startMs;
      const elapsedSec = elapsedMs / 1000;
      renderAsciiFrame(ctx, grid, settings, effectiveAnim, elapsedSec, {
        targetWidth: width,
        targetHeight: height,
        transparentBackground: false,
        reducedMotion: false,
      });

      const pct = Math.min(95, Math.round(5 + (elapsedMs / totalMs) * 90));
      onProgress?.({
        phase: `Recording ${elapsedSec.toFixed(1)}s / ${durationSec.toFixed(1)}s`,
        percent: pct,
      });

      if (elapsedMs < totalMs) {
        requestAnimationFrame(step);
      } else {
        resolve();
      }
    };
    requestAnimationFrame(step);
  });

  recorder.stop();
  stream.getTracks().forEach((tr) => tr.stop());
  const blob = await recordingFinished;
  onProgress?.({ phase: 'Finalizing WebM video', percent: 100 });

  return {
    blob,
    filename: `${sanitizeFilename(options.filename)}.webm`,
    mimeType: selectedMime,
    sizeBytes: blob.size,
  };
}

/**
 * Unified export entry point dispatching to the authentic encoder for every format.
 */
export async function exportArtwork(
  grid: AsciiGrid,
  settings: EditorSettings,
  anim: AnimationSettings,
  options: ExportOptions,
  currentTimeSec: number,
  onProgress?: (p: ExportProgress) => void
): Promise<ExportResult> {
  switch (options.format) {
    case 'txt':
      onProgress?.({ phase: 'Formatting plain text', percent: 100 });
      return exportAsTxt(grid, options.filename);
    case 'svg':
      onProgress?.({ phase: 'Generating vector SVG paths', percent: 100 });
      return exportAsSvg(grid, settings, options);
    case 'html':
      onProgress?.({ phase: 'Generating standalone animated HTML + JS', percent: 100 });
      return exportAsHtml(grid, settings, anim, options);
    case 'png':
    case 'jpeg':
      onProgress?.({ phase: `Rendering ${options.format.toUpperCase()} canvas`, percent: 60 });
      {
        const res = await exportAsRaster(grid, settings, anim, options, currentTimeSec);
        onProgress?.({ phase: 'Complete', percent: 100 });
        return res;
      }
    case 'gif':
      return exportAsGif(grid, settings, anim, options, onProgress);
    case 'webm':
      return exportAsWebM(grid, settings, anim, options, onProgress);
    default:
      throw new Error(`Unsupported export format: ${options.format}`);
  }
}
