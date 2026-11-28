import test from 'node:test';
import assert from 'node:assert/strict';
import { applyColorGradeToRgb, computeVideoScopeMetrics } from './videoScopes';
import { DEFAULT_COLOR_GRADE } from './colorGrading';

test('applyColorGradeToRgb preserves RGB values when grade is neutral', () => {
  const [r, g, b] = applyColorGradeToRgb(120, 140, 160, DEFAULT_COLOR_GRADE);
  assert.deepEqual([r, g, b], [120, 140, 160]);
});

test('applyColorGradeToRgb warms red and cools blue on positive temperature', () => {
  const [r, , b] = applyColorGradeToRgb(128, 128, 128, {
    ...DEFAULT_COLOR_GRADE,
    temperature: 60,
  });
  assert.ok(r > 128, `expected warmer red > 128, got ${r}`);
  assert.ok(b < 128, `expected cooler blue < 128, got ${b}`);
});

test('applyColorGradeToRgb lifts dark shadows while preserving bright highlights', () => {
  const [darkR] = applyColorGradeToRgb(40, 40, 40, {
    ...DEFAULT_COLOR_GRADE,
    shadows: 70,
  });
  const [brightR] = applyColorGradeToRgb(235, 235, 235, {
    ...DEFAULT_COLOR_GRADE,
    highlights: -70,
  });
  assert.ok(darkR > 48, `expected lifted shadows > 48, got ${darkR}`);
  assert.ok(brightR < 225, `expected recovered highlights < 225, got ${brightR}`);
});

test('computeVideoScopeMetrics calculates accurate average luma and highlight clipping', () => {
  // 4x2 solid neutral mid-gray image (128, 128, 128)
  const midGray = new Uint8ClampedArray(4 * 2 * 4);
  for (let i = 0; i < midGray.length; i += 4) {
    midGray[i] = 128;
    midGray[i + 1] = 128;
    midGray[i + 2] = 128;
    midGray[i + 3] = 255;
  }

  const neutralMetrics = computeVideoScopeMetrics(midGray, 4, 2, DEFAULT_COLOR_GRADE);
  assert.equal(neutralMetrics.avgLumaPct, 50);
  assert.equal(neutralMetrics.clippedHighlightsPct, 0);
  assert.equal(neutralMetrics.crushedShadowsPct, 0);

  const warmMetrics = computeVideoScopeMetrics(midGray, 4, 2, {
    ...DEFAULT_COLOR_GRADE,
    temperature: 50,
    brightness: 25,
  });
  assert.ok(warmMetrics.rAvg > warmMetrics.bAvg, 'warm grade shifts red average above blue');
  assert.ok(warmMetrics.avgLumaPct > neutralMetrics.avgLumaPct, 'positive brightness raises average luma');
});
