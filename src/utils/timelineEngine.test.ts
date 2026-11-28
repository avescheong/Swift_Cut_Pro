import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectSnapPoints,
  estimateExportStats,
  evaluateTransitionProgress,
  formatCompactDuration,
  formatTimecode,
  getTimelineDuration,
  moveClip,
  rippleDeleteClip,
  snapTime,
  splitClipAtTime,
  trimClipIn,
  trimClipOut,
} from './timelineEngine';
import type { TimelineClip } from '../types/editor';

function makeClip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'clip-1',
    assetId: 'asset-1',
    trackId: 'v1',
    name: 'Alpine Aerial',
    kind: 'video',
    start: 2,
    duration: 6,
    trimIn: 1,
    trimOut: 7,
    sourceDuration: 12,
    speed: 1,
    volume: 100,
    fadeIn: 0,
    fadeOut: 0,
    transform: { scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100 },
    color: {
      brightness: 0,
      contrast: 0,
      saturation: 0,
      temperature: 0,
      tint: 0,
      shadows: 0,
      highlights: 0,
    },
    ...overrides,
  };
}

test('formatTimecode renders SMPTE HH:MM:SS:FF accurately', () => {
  assert.equal(formatTimecode(0, 30), '00:00:00:00');
  assert.equal(formatTimecode(4.5, 30), '00:00:04:15');
  assert.equal(formatTimecode(65.25, 24), '00:01:05:06');
  assert.equal(formatTimecode(-3, 30), '00:00:00:00');
});

test('formatCompactDuration formats mm:ss and tenths', () => {
  assert.equal(formatCompactDuration(8), '00:08');
  assert.equal(formatCompactDuration(12.5), '00:12.5');
});

test('snapTime snaps within threshold when enabled and ignores when disabled', () => {
  const pts = [0, 5.0, 12.25];
  const hit = snapTime(5.12, pts, 0.2, true);
  assert.equal(hit.snapped, true);
  assert.equal(hit.time, 5.0);

  const miss = snapTime(5.35, pts, 0.2, true);
  assert.equal(miss.snapped, false);
  assert.equal(miss.time, 5.35);

  const disabled = snapTime(5.05, pts, 0.2, false);
  assert.equal(disabled.snapped, false);
  assert.equal(disabled.time, 5.05);
});

test('trimClipIn adjusts start, duration, and trimIn with bounds clamping', () => {
  const clip = makeClip({ start: 2, duration: 6, trimIn: 1, trimOut: 7 });
  const trimmedInward = trimClipIn(clip, 1.5);
  assert.equal(trimmedInward.start, 3.5);
  assert.equal(trimmedInward.duration, 4.5);
  assert.equal(trimmedInward.trimIn, 2.5);

  // Extending outward cannot go below trimIn = 0
  const extendedOutward = trimClipIn(clip, -5);
  assert.equal(extendedOutward.trimIn, 0);
  assert.equal(extendedOutward.start, 1);
  assert.equal(extendedOutward.duration, 7);
});

test('trimClipOut clamps to sourceDuration and minDuration', () => {
  const clip = makeClip({ duration: 6, trimIn: 1, trimOut: 7, sourceDuration: 10 });
  const extended = trimClipOut(clip, 10);
  assert.equal(extended.trimOut, 10);
  assert.equal(extended.duration, 9);

  const shortened = trimClipOut(clip, -20);
  assert.equal(shortened.duration, 0.25);
});

test('splitClipAtTime splits clip cleanly and preserves transitions on outer edges', () => {
  const clip = makeClip({
    start: 2,
    duration: 6,
    trimIn: 1,
    trimOut: 7,
    transitionIn: {
      type: 'cross-dissolve',
      duration: 1,
      easing: 'ease-in-out',
      angle: 0,
      softness: 0.4,
      intensity: 0.8,
    },
    transitionOut: {
      type: 'dip-to-black',
      duration: 1,
      easing: 'linear',
      angle: 0,
      softness: 0.2,
      intensity: 1,
    },
  });

  const { clips, createdClipId } = splitClipAtTime([clip], 'clip-1', 5, 'clip-2');
  assert.equal(createdClipId, 'clip-2');
  assert.equal(clips.length, 2);

  assert.equal(clips[0].start, 2);
  assert.equal(clips[0].duration, 3);
  assert.equal(clips[0].trimIn, 1);
  assert.equal(clips[0].trimOut, 4);
  assert.equal(clips[0].transitionIn?.type, 'cross-dissolve');
  assert.equal(clips[0].transitionOut, undefined);

  assert.equal(clips[1].id, 'clip-2');
  assert.equal(clips[1].start, 5);
  assert.equal(clips[1].duration, 3);
  assert.equal(clips[1].trimIn, 4);
  assert.equal(clips[1].trimOut, 7);
  assert.equal(clips[1].transitionIn, undefined);
  assert.equal(clips[1].transitionOut?.type, 'dip-to-black');
});

test('splitClipAtTime rejects split outside clip bounds', () => {
  const clip = makeClip({ start: 2, duration: 6 });
  const res = splitClipAtTime([clip], 'clip-1', 2.05, 'clip-2');
  assert.equal(res.createdClipId, null);
  assert.equal(res.clips.length, 1);
});

test('rippleDeleteClip removes clip and shifts later clips on same track left', () => {
  const c1 = makeClip({ id: 'c1', trackId: 'v1', start: 0, duration: 4 });
  const c2 = makeClip({ id: 'c2', trackId: 'v1', start: 4, duration: 5 });
  const c3 = makeClip({ id: 'c3', trackId: 'v1', start: 9, duration: 3 });
  const otherTrack = makeClip({ id: 'a1', trackId: 'a1', start: 5, duration: 4, kind: 'audio' });

  const after = rippleDeleteClip([c1, c2, c3, otherTrack], 'c1');
  assert.equal(after.length, 3);
  assert.equal(after.find((c) => c.id === 'c2')?.start, 0);
  assert.equal(after.find((c) => c.id === 'c3')?.start, 5);
  assert.equal(after.find((c) => c.id === 'a1')?.start, 5);
});

test('moveClip clamps negative positions and updates trackId', () => {
  const c1 = makeClip({ id: 'c1', trackId: 'v1', start: 4 });
  const moved = moveClip([c1], 'c1', -2, 'v2');
  assert.equal(moved[0].start, 0);
  assert.equal(moved[0].trackId, 'v2');
});

test('collectSnapPoints and getTimelineDuration compute accurate timeline metrics', () => {
  const c1 = makeClip({ id: 'c1', start: 0, duration: 5 });
  const c2 = makeClip({ id: 'c2', start: 5, duration: 8 });
  const snaps = collectSnapPoints([c1, c2], 'c1', 3.5);
  assert.ok(snaps.includes(0));
  assert.ok(snaps.includes(3.5));
  assert.ok(snaps.includes(5));
  assert.ok(snaps.includes(13));
  assert.equal(getTimelineDuration([c1, c2], 10), 13);
});

test('evaluateTransitionProgress respects endpoints and monotonicity', () => {
  for (const easing of ['linear', 'ease-in-out', 'cubic-snap', 'smooth-step'] as const) {
    assert.equal(evaluateTransitionProgress(0, easing), 0);
    assert.equal(evaluateTransitionProgress(1, easing), 1);
    const mid = evaluateTransitionProgress(0.5, easing);
    assert.ok(mid > 0.45 && mid < 0.55);
  }
});

test('estimateExportStats reflects 4K resolution, MOV overhead, and NVENC acceleration', () => {
  const mp4Gpu = estimateExportStats({
    durationSeconds: 30,
    width: 3840,
    height: 2160,
    fps: 30,
    bitrateMbps: 65,
    hardwareEncoder: 'nvenc',
    format: 'mp4',
  });
  const movCpu = estimateExportStats({
    durationSeconds: 30,
    width: 3840,
    height: 2160,
    fps: 30,
    bitrateMbps: 65,
    hardwareEncoder: 'cpu-x264',
    format: 'mov',
  });

  assert.ok(movCpu.estimatedSizeMB > mp4Gpu.estimatedSizeMB);
  assert.ok(mp4Gpu.speedMultiplier > movCpu.speedMultiplier);
  assert.ok(mp4Gpu.estimatedRenderSeconds < movCpu.estimatedRenderSeconds);
});
