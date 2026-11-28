import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePersistedClip,
  parseWorkspace,
  serializeWorkspace,
} from './projectStorage';
import { INITIAL_CLIPS, INITIAL_MEDIA_ASSETS, INITIAL_TRACKS } from '../data/presets';
import type { ProjectSettings, TimelineClip } from '../types/editor';

const SAMPLE_PROJECT: ProjectSettings = {
  name: 'Client Cut 4K',
  resolutionId: '4k',
  fps: 60,
  hardwareEncoder: 'nvenc',
  previewScale: 1,
  showSafeMargins: true,
};

test('serializeWorkspace & parseWorkspace round-trip built-in clips and titles while skipping ephemeral user uploads', () => {
  const builtinIds = new Set(INITIAL_MEDIA_ASSETS.map((a) => a.id));
  const ephemeralClip: TimelineClip = {
    ...INITIAL_CLIPS[0],
    id: 'clip-ephemeral',
    assetId: 'asset-user-999',
  };
  const gradedClip: TimelineClip = {
    ...INITIAL_CLIPS[0],
    color: {
      ...INITIAL_CLIPS[0].color,
      temperature: 34,
      shadows: 18,
    },
  };

  const json = serializeWorkspace(
    SAMPLE_PROJECT,
    INITIAL_TRACKS,
    [gradedClip, INITIAL_CLIPS[3], ephemeralClip],
    builtinIds
  );
  const parsed = parseWorkspace(json);

  assert.ok(parsed);
  assert.equal(parsed.project.name, 'Client Cut 4K');
  assert.equal(parsed.clips.length, 2);
  assert.equal(parsed.clips[0].color.temperature, 34);
  assert.equal(parsed.clips[0].color.shadows, 18);
  assert.equal(parsed.clips[1].kind, 'title');
});

test('normalizePersistedClip backfills missing advanced color fields safely', () => {
  const legacyClip = {
    ...INITIAL_CLIPS[0],
    color: { brightness: 10, contrast: 5, saturation: -4 },
  } as unknown as TimelineClip;

  const normalized = normalizePersistedClip(legacyClip);
  assert.equal(normalized.color.brightness, 10);
  assert.equal(normalized.color.temperature, 0);
  assert.equal(normalized.color.tint, 0);
  assert.equal(normalized.color.shadows, 0);
  assert.equal(normalized.color.highlights, 0);
});

test('parseWorkspace rejects corrupt or invalid JSON gracefully', () => {
  assert.equal(parseWorkspace(null), null);
  assert.equal(parseWorkspace('not-json'), null);
  assert.equal(parseWorkspace(JSON.stringify({ version: 99 })), null);
});
