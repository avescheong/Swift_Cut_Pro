import type { ClipColorGrade } from '../types/editor';
import { clamp } from './timelineEngine';

export const DEFAULT_COLOR_GRADE: ClipColorGrade = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  shadows: 0,
  highlights: 0,
};

export interface ColorGradePreset {
  id: string;
  name: string;
  grade: ClipColorGrade;
}

export const COLOR_GRADE_PRESETS: ColorGradePreset[] = [
  {
    id: 'neutral',
    name: 'Neutral',
    grade: { ...DEFAULT_COLOR_GRADE },
  },
  {
    id: 'warm-cinema',
    name: 'Warm Gold',
    grade: {
      brightness: 4,
      contrast: 8,
      saturation: 12,
      temperature: 28,
      tint: 4,
      shadows: -10,
      highlights: 14,
    },
  },
  {
    id: 'cool-night',
    name: 'Cool Slate',
    grade: {
      brightness: -4,
      contrast: 12,
      saturation: -10,
      temperature: -32,
      tint: -6,
      shadows: -14,
      highlights: -8,
    },
  },
  {
    id: 'matte-lift',
    name: 'Film Lift',
    grade: {
      brightness: 2,
      contrast: -6,
      saturation: -8,
      temperature: 10,
      tint: 6,
      shadows: 26,
      highlights: -18,
    },
  },
];

export function isColorGradeNeutral(grade: ClipColorGrade): boolean {
  return (
    grade.brightness === 0 &&
    grade.contrast === 0 &&
    grade.saturation === 0 &&
    grade.temperature === 0 &&
    grade.tint === 0 &&
    grade.shadows === 0 &&
    grade.highlights === 0
  );
}

export function needsAdvancedSvgFilter(grade: ClipColorGrade): boolean {
  return (
    grade.temperature !== 0 ||
    grade.tint !== 0 ||
    grade.shadows !== 0 ||
    grade.highlights !== 0
  );
}

/**
 * Computes a 4x5 SVG feColorMatrix values string for real-time White Balance (Temperature & Tint).
 * - Positive temperature warms the frame (+R, slight +G, -B).
 * - Negative temperature cools the frame (-R, slight +B).
 * - Positive tint shifts toward magenta (+R, -G, +B).
 * - Negative tint shifts toward green (-R, +G, -B).
 */
export function computeColorMatrixValues(temperature: number, tint: number): string {
  const temp = clamp(temperature, -100, 100) / 100;
  const t = clamp(tint, -100, 100) / 100;

  const rScale = clamp(1 + temp * 0.24 + t * 0.14, 0.55, 1.45);
  const gScale = clamp(1 + temp * 0.04 - t * 0.18, 0.55, 1.45);
  const bScale = clamp(1 - temp * 0.24 + t * 0.14, 0.55, 1.45);

  const rOffset = clamp(temp * 0.035 + t * 0.02, -0.15, 0.15);
  const gOffset = clamp(-t * 0.025, -0.15, 0.15);
  const bOffset = clamp(-temp * 0.035 + t * 0.02, -0.15, 0.15);

  const f = (n: number) => Number(n.toFixed(4));
  return [
    f(rScale), 0, 0, 0, f(rOffset),
    0, f(gScale), 0, 0, f(gOffset),
    0, 0, f(bScale), 0, f(bOffset),
    0, 0, 0, 1, 0,
  ].join(' ');
}

/**
 * Computes a 5-point piecewise-linear luminance transfer table (stops at 0, 0.25, 0.5, 0.75, 1.0)
 * for SVG feComponentTransfer so Shadows selectively lift/crush low tones and Highlights recover/boost brights.
 */
export function computeToneTableValues(shadows: number, highlights: number): string {
  const sh = clamp(shadows, -100, 100) / 100;
  const hi = clamp(highlights, -100, 100) / 100;

  const s0 = clamp(0 + Math.max(0, sh) * 0.14, 0, 0.3);
  const s1 = clamp(0.25 + sh * 0.16, 0.04, 0.48);
  const s2 = clamp(0.5 + sh * 0.03 + hi * 0.03, 0.38, 0.62);
  const s3 = clamp(0.75 + hi * 0.16, 0.52, 0.96);
  const s4 = clamp(1.0 + Math.min(0, hi) * 0.14, 0.72, 1.0);

  const f = (n: number) => Number(n.toFixed(4));
  return `${f(s0)} ${f(s1)} ${f(s2)} ${f(s3)} ${f(s4)}`;
}

/**
 * Builds the real-time CSS filter string applied to the preview canvas and inspector thumbnail.
 */
export function buildCssColorFilter(grade: ClipColorGrade, svgFilterId?: string): string {
  if (isColorGradeNeutral(grade)) return 'none';

  const parts: string[] = [];

  if (svgFilterId && needsAdvancedSvgFilter(grade)) {
    parts.push(`url(#${svgFilterId})`);
  }

  if (grade.brightness !== 0) {
    parts.push(`brightness(${Math.round(100 + grade.brightness)}%)`);
  }
  if (grade.contrast !== 0) {
    parts.push(`contrast(${Math.round(100 + grade.contrast)}%)`);
  }
  if (grade.saturation !== 0) {
    parts.push(`saturate(${Math.round(100 + grade.saturation)}%)`);
  }

  // Fallback CSS approximation if no SVG filter ID is supplied
  if (!svgFilterId && needsAdvancedSvgFilter(grade)) {
    const temp = clamp(grade.temperature, -100, 100);
    if (temp > 0) {
      parts.push(`sepia(${Math.round((temp / 100) * 35)}%)`);
    } else if (temp < 0) {
      parts.push(`hue-rotate(${Math.round((temp / 100) * 20)}deg)`);
    }
    if (grade.tint !== 0) {
      parts.push(`hue-rotate(${Math.round((grade.tint / 100) * 18)}deg)`);
    }
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}
