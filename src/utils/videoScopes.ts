import type { ClipColorGrade } from '../types/editor';
import { clamp } from './timelineEngine';
import {
  computeColorMatrixValues,
  computeToneTableValues,
  isColorGradeNeutral,
} from './colorGrading';

export type ScopeMode = 'parade' | 'waveform' | 'histogram';

export interface VideoScopeMetrics {
  columns: number;
  bins: number;
  /** Per-column vertical distribution for RGB Parade (0..1 normalized density, columns * 32) */
  paradeR: Float32Array;
  paradeG: Float32Array;
  paradeB: Float32Array;
  /** Per-column vertical distribution for Luma Waveform (columns * 32) */
  waveformLuma: Float32Array;
  /** 64-bin RGB histograms (normalized 0..1) */
  histR: Float32Array;
  histG: Float32Array;
  histB: Float32Array;
  /** Real measured pixel signal metrics */
  avgLumaPct: number;
  clippedHighlightsPct: number;
  crushedShadowsPct: number;
  rAvg: number;
  gAvg: number;
  bAvg: number;
}

const ROWS = 32;
const COLUMNS = 48;
const HIST_BINS = 48;

function samplePiecewiseTable(val01: number, stops: number[]): number {
  const n = stops.length - 1;
  if (n <= 0) return val01;
  const scaled = clamp(val01, 0, 1) * n;
  const idx = Math.min(n - 1, Math.floor(scaled));
  const frac = scaled - idx;
  return stops[idx] + (stops[idx + 1] - stops[idx]) * frac;
}

/**
 * Applies the exact same White Balance (matrix), Shadows/Highlights (5-stop tone curve),
 * Exposure, Contrast, and Saturation math used by our SVG/CSS pipeline to an RGB pixel (0..255).
 */
export function applyColorGradeToRgb(
  r255: number,
  g255: number,
  b255: number,
  grade: ClipColorGrade,
  precomputed?: { matrix: number[]; toneStops: number[] }
): [number, number, number] {
  if (isColorGradeNeutral(grade)) {
    return [r255, g255, b255];
  }

  const matrix =
    precomputed?.matrix ??
    computeColorMatrixValues(grade.temperature, grade.tint).split(' ').map(Number);
  const toneStops =
    precomputed?.toneStops ??
    computeToneTableValues(grade.shadows, grade.highlights).split(' ').map(Number);

  // 1. Normalize 0..1 & apply feColorMatrix (Temperature + Tint)
  let r = clamp((r255 / 255) * matrix[0] + matrix[4], 0, 1);
  let g = clamp((g255 / 255) * matrix[6] + matrix[9], 0, 1);
  let b = clamp((b255 / 255) * matrix[12] + matrix[14], 0, 1);

  // 2. Apply feComponentTransfer 5-stop tone curve (Shadows + Highlights)
  if (grade.shadows !== 0 || grade.highlights !== 0) {
    r = samplePiecewiseTable(r, toneStops);
    g = samplePiecewiseTable(g, toneStops);
    b = samplePiecewiseTable(b, toneStops);
  }

  // 3. CSS brightness()
  if (grade.brightness !== 0) {
    const bFactor = Math.max(0, (100 + grade.brightness) / 100);
    r = clamp(r * bFactor, 0, 1);
    g = clamp(g * bFactor, 0, 1);
    b = clamp(b * bFactor, 0, 1);
  }

  // 4. CSS contrast()
  if (grade.contrast !== 0) {
    const cFactor = Math.max(0, (100 + grade.contrast) / 100);
    r = clamp((r - 0.5) * cFactor + 0.5, 0, 1);
    g = clamp((g - 0.5) * cFactor + 0.5, 0, 1);
    b = clamp((b - 0.5) * cFactor + 0.5, 0, 1);
  }

  // 5. CSS saturate()
  if (grade.saturation !== 0) {
    const sFactor = Math.max(0, (100 + grade.saturation) / 100);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = clamp(luma + (r - luma) * sFactor, 0, 1);
    g = clamp(luma + (g - luma) * sFactor, 0, 1);
    b = clamp(luma + (b - luma) * sFactor, 0, 1);
  }

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

/**
 * Computes real-time RGB Parade, Luma Waveform, and Histogram telemetry from RGBA image pixels.
 */
export function computeVideoScopeMetrics(
  rgba: Uint8ClampedArray | number[],
  width: number,
  height: number,
  grade: ClipColorGrade
): VideoScopeMetrics {
  const paradeR = new Float32Array(COLUMNS * ROWS);
  const paradeG = new Float32Array(COLUMNS * ROWS);
  const paradeB = new Float32Array(COLUMNS * ROWS);
  const waveformLuma = new Float32Array(COLUMNS * ROWS);
  const histR = new Float32Array(HIST_BINS);
  const histG = new Float32Array(HIST_BINS);
  const histB = new Float32Array(HIST_BINS);

  const precomputed = isColorGradeNeutral(grade)
    ? undefined
    : {
        matrix: computeColorMatrixValues(grade.temperature, grade.tint).split(' ').map(Number),
        toneStops: computeToneTableValues(grade.shadows, grade.highlights).split(' ').map(Number),
      };

  const totalPixels = Math.max(1, width * height);
  let lumaSum = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let clippedCount = 0;
  let crushedCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const [r, g, b] = applyColorGradeToRgb(
        rgba[idx] ?? 0,
        rgba[idx + 1] ?? 0,
        rgba[idx + 2] ?? 0,
        grade,
        precomputed
      );

      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lumaSum += luma;
      rSum += r;
      gSum += g;
      bSum += b;

      if (luma >= 249 || r >= 253 || g >= 253 || b >= 253) clippedCount++;
      if (luma <= 6) crushedCount++;

      const col = Math.min(COLUMNS - 1, Math.floor((x / Math.max(1, width)) * COLUMNS));
      const rowR = Math.min(ROWS - 1, Math.floor((r / 255) * (ROWS - 1)));
      const rowG = Math.min(ROWS - 1, Math.floor((g / 255) * (ROWS - 1)));
      const rowB = Math.min(ROWS - 1, Math.floor((b / 255) * (ROWS - 1)));
      const rowL = Math.min(ROWS - 1, Math.floor((luma / 255) * (ROWS - 1)));

      paradeR[col * ROWS + rowR] += 1;
      paradeG[col * ROWS + rowG] += 1;
      paradeB[col * ROWS + rowB] += 1;
      waveformLuma[col * ROWS + rowL] += 1;

      histR[Math.min(HIST_BINS - 1, Math.floor((r / 255) * (HIST_BINS - 1)))] += 1;
      histG[Math.min(HIST_BINS - 1, Math.floor((g / 255) * (HIST_BINS - 1)))] += 1;
      histB[Math.min(HIST_BINS - 1, Math.floor((b / 255) * (HIST_BINS - 1)))] += 1;
    }
  }

  // Normalize densities so traces glow crisply regardless of sample resolution
  const normScale = Math.max(1, (height / ROWS) * 1.8);
  for (let i = 0; i < COLUMNS * ROWS; i++) {
    paradeR[i] = Math.min(1, paradeR[i] / normScale);
    paradeG[i] = Math.min(1, paradeG[i] / normScale);
    paradeB[i] = Math.min(1, paradeB[i] / normScale);
    waveformLuma[i] = Math.min(1, waveformLuma[i] / normScale);
  }

  let maxHist = 1;
  for (let i = 0; i < HIST_BINS; i++) {
    if (histR[i] > maxHist) maxHist = histR[i];
    if (histG[i] > maxHist) maxHist = histG[i];
    if (histB[i] > maxHist) maxHist = histB[i];
  }
  for (let i = 0; i < HIST_BINS; i++) {
    histR[i] /= maxHist;
    histG[i] /= maxHist;
    histB[i] /= maxHist;
  }

  return {
    columns: COLUMNS,
    bins: HIST_BINS,
    paradeR,
    paradeG,
    paradeB,
    waveformLuma,
    histR,
    histG,
    histB,
    avgLumaPct: Math.round((lumaSum / totalPixels / 255) * 100),
    clippedHighlightsPct: Number(((clippedCount / totalPixels) * 100).toFixed(1)),
    crushedShadowsPct: Number(((crushedCount / totalPixels) * 100).toFixed(1)),
    rAvg: Math.round(rSum / totalPixels),
    gAvg: Math.round(gSum / totalPixels),
    bAvg: Math.round(bSum / totalPixels),
  };
}

/**
 * Draws a broadcast-grade RGB Parade, Luma Waveform, or RGB Histogram onto a 2D canvas.
 */
export function drawVideoScopes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  metrics: VideoScopeMetrics,
  mode: ScopeMode
): void {
  ctx.save();
  ctx.fillStyle = '#080A0E';
  ctx.fillRect(0, 0, width, height);

  const padLeft = 24;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 14;
  const plotW = Math.max(20, width - padLeft - padRight);
  const plotH = Math.max(20, height - padTop - padBottom);

  // Draw IRE broadcast graticules (0, 25, 50, 75, 100)
  ctx.font = '9px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  const levels = [0, 25, 50, 75, 100];
  for (const ire of levels) {
    const y = padTop + plotH - (ire / 100) * plotH;
    ctx.strokeStyle = ire === 0 || ire === 100 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, Math.round(y) + 0.5);
    ctx.lineTo(padLeft + plotW, Math.round(y) + 0.5);
    ctx.stroke();

    ctx.fillStyle = '#647087';
    ctx.fillText(String(ire), padLeft - 4, y);
  }

  if (mode === 'parade') {
    const thirdW = (plotW - 8) / 3;
    const channels: { data: Float32Array; color: [number, number, number]; x0: number; label: string }[] = [
      { data: metrics.paradeR, color: [248, 113, 113], x0: padLeft, label: 'R' },
      { data: metrics.paradeG, color: [52, 211, 153], x0: padLeft + thirdW + 4, label: 'G' },
      { data: metrics.paradeB, color: [96, 165, 250], x0: padLeft + (thirdW + 4) * 2, label: 'B' },
    ];

    const colW = thirdW / COLUMNS;
    const rowH = plotH / ROWS;

    for (const ch of channels) {
      // Subtle channel separator
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.strokeRect(ch.x0, padTop, thirdW, plotH);

      for (let c = 0; c < COLUMNS; c++) {
        for (let r = 0; r < ROWS; r++) {
          const density = ch.data[c * ROWS + r];
          if (density <= 0.02) continue;
          const alpha = clamp(0.18 + density * 0.82, 0.18, 0.98);
          ctx.fillStyle = `rgba(${ch.color[0]}, ${ch.color[1]}, ${ch.color[2]}, ${alpha.toFixed(2)})`;
          const px = ch.x0 + c * colW;
          const py = padTop + plotH - (r + 1) * rowH;
          ctx.fillRect(px, py, Math.max(1.2, colW + 0.3), Math.max(1.2, rowH + 0.2));
        }
      }

      ctx.fillStyle = `rgba(${ch.color[0]}, ${ch.color[1]}, ${ch.color[2]}, 0.85)`;
      ctx.textAlign = 'center';
      ctx.fillText(ch.label, ch.x0 + thirdW / 2, height - 6);
    }
  } else if (mode === 'waveform') {
    const colW = plotW / COLUMNS;
    const rowH = plotH / ROWS;
    for (let c = 0; c < COLUMNS; c++) {
      for (let r = 0; r < ROWS; r++) {
        const density = metrics.waveformLuma[c * ROWS + r];
        if (density <= 0.02) continue;
        const alpha = clamp(0.18 + density * 0.82, 0.18, 0.98);
        const isHigh = r >= ROWS - 2;
        ctx.fillStyle = isHigh
          ? `rgba(251, 191, 36, ${alpha.toFixed(2)})`
          : `rgba(147, 197, 253, ${alpha.toFixed(2)})`;
        const px = padLeft + c * colW;
        const py = padTop + plotH - (r + 1) * rowH;
        ctx.fillRect(px, py, Math.max(1.5, colW + 0.3), Math.max(1.3, rowH + 0.2));
      }
    }
    ctx.fillStyle = '#93C5FD';
    ctx.textAlign = 'center';
    ctx.fillText('LUMA IRE', padLeft + plotW / 2, height - 6);
  } else {
    // RGB Overlay Histogram
    const drawCurve = (bins: Float32Array, stroke: string, fill: string) => {
      ctx.beginPath();
      ctx.moveTo(padLeft, padTop + plotH);
      for (let i = 0; i < HIST_BINS; i++) {
        const x = padLeft + (i / (HIST_BINS - 1)) * plotW;
        const y = padTop + plotH - bins[i] * plotH * 0.94;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(padLeft + plotW, padTop + plotH);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };

    ctx.globalCompositeOperation = 'lighter';
    drawCurve(metrics.histR, 'rgba(248, 113, 113, 0.85)', 'rgba(248, 113, 113, 0.24)');
    drawCurve(metrics.histG, 'rgba(52, 211, 153, 0.85)', 'rgba(52, 211, 153, 0.24)');
    drawCurve(metrics.histB, 'rgba(96, 165, 250, 0.85)', 'rgba(96, 165, 250, 0.24)');
    ctx.globalCompositeOperation = 'source-over';
  }

  ctx.restore();
}
