import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_COLOR_GRADE,
  buildCssColorFilter,
  computeColorMatrixValues,
  computeToneTableValues,
  isColorGradeNeutral,
  needsAdvancedSvgFilter,
} from './colorGrading';

test('isColorGradeNeutral detects neutral and modified color grades', () => {
  assert.equal(isColorGradeNeutral(DEFAULT_COLOR_GRADE), true);
  assert.equal(isColorGradeNeutral({ ...DEFAULT_COLOR_GRADE, temperature: 20 }), false);
  assert.equal(isColorGradeNeutral({ ...DEFAULT_COLOR_GRADE, shadows: -15 }), false);
  assert.equal(isColorGradeNeutral({ ...DEFAULT_COLOR_GRADE, highlights: 10 }), false);
  assert.equal(isColorGradeNeutral({ ...DEFAULT_COLOR_GRADE, tint: -5 }), false);
});

test('computeColorMatrixValues warms red/cools blue on positive temperature and shifts green/magenta on tint', () => {
  const neutral = computeColorMatrixValues(0, 0).split(' ').map(Number);
  assert.equal(neutral.length, 20);
  assert.equal(neutral[0], 1); // R scale
  assert.equal(neutral[6], 1); // G scale
  assert.equal(neutral[12], 1); // B scale

  const warm = computeColorMatrixValues(50, 0).split(' ').map(Number);
  assert.ok(warm[0] > 1, 'warm temperature boosts red channel');
  assert.ok(warm[12] < 1, 'warm temperature lowers blue channel');

  const magenta = computeColorMatrixValues(0, 60).split(' ').map(Number);
  assert.ok(magenta[6] < 1, 'positive tint reduces green toward magenta');
  assert.ok(magenta[0] > 1 && magenta[12] > 1, 'positive tint boosts red and blue');
});

test('computeToneTableValues lifts shadows and recovers highlights independently', () => {
  const neutral = computeToneTableValues(0, 0).split(' ').map(Number);
  assert.deepEqual(neutral, [0, 0.25, 0.5, 0.75, 1]);

  const liftedShadows = computeToneTableValues(50, 0).split(' ').map(Number);
  assert.ok(liftedShadows[0] > 0 && liftedShadows[1] > 0.25);
  assert.equal(liftedShadows[4], 1);

  const recoveredHighlights = computeToneTableValues(0, -60).split(' ').map(Number);
  assert.equal(recoveredHighlights[0], 0);
  assert.ok(recoveredHighlights[3] < 0.75 && recoveredHighlights[4] < 1);
});

test('buildCssColorFilter returns none when neutral and references SVG filter ID for advanced controls', () => {
  assert.equal(buildCssColorFilter(DEFAULT_COLOR_GRADE, 'fc-grade'), 'none');

  const basicOnly = buildCssColorFilter(
    { ...DEFAULT_COLOR_GRADE, brightness: 10, contrast: -5 },
    'fc-grade'
  );
  assert.equal(basicOnly, 'brightness(110%) contrast(95%)');
  assert.equal(needsAdvancedSvgFilter({ ...DEFAULT_COLOR_GRADE, brightness: 10 }), false);

  const advanced = buildCssColorFilter(
    { ...DEFAULT_COLOR_GRADE, temperature: 30, shadows: 20, saturation: 15 },
    'fc-grade'
  );
  assert.equal(advanced, 'url(#fc-grade) saturate(115%)');
});
