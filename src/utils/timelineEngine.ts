import type {
  HardwareEncoder,
  ResolutionPreset,
  ResolutionPresetId,
  TimelineClip,
  TransitionEasing,
} from '../types/editor';

export const RESOLUTION_PRESETS: Record<ResolutionPresetId, ResolutionPreset> = {
  '4k': {
    id: '4k',
    label: '4K UHD (3840 × 2160)',
    shortLabel: '4K UHD',
    width: 3840,
    height: 2160,
    recommendedBitrateMbps: 65,
  },
  '1440p': {
    id: '1440p',
    label: '2K QHD (2560 × 1440)',
    shortLabel: '2K QHD',
    width: 2560,
    height: 1440,
    recommendedBitrateMbps: 32,
  },
  '1080p': {
    id: '1080p',
    label: 'Full HD (1920 × 1080)',
    shortLabel: '1080p FHD',
    width: 1920,
    height: 1080,
    recommendedBitrateMbps: 18,
  },
  '720p': {
    id: '720p',
    label: 'HD (1280 × 720)',
    shortLabel: '720p HD',
    width: 1280,
    height: 720,
    recommendedBitrateMbps: 10,
  },
};

export const MIN_CLIP_DURATION = 0.25;

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function roundTime(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

export function formatTimecode(seconds: number, fps = 30): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalFrames = Math.round(safe * fps);
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}:${pad(frames)}`;
}

export function formatCompactDuration(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return tenths > 0 ? `${pad(mins)}:${pad(secs)}.${tenths}` : `${pad(mins)}:${pad(secs)}`;
}

export function snapTime(
  targetTime: number,
  snapPoints: number[],
  thresholdSeconds: number,
  enabled: boolean
): { time: number; snapped: boolean; snapTarget: number | null } {
  const clampedTarget = Math.max(0, targetTime);
  if (!enabled || snapPoints.length === 0) {
    return { time: roundTime(clampedTarget), snapped: false, snapTarget: null };
  }

  let bestPoint: number | null = null;
  let bestDistance = thresholdSeconds;

  for (const pt of snapPoints) {
    const dist = Math.abs(clampedTarget - pt);
    if (dist <= bestDistance) {
      bestDistance = dist;
      bestPoint = pt;
    }
  }

  if (bestPoint !== null) {
    return { time: roundTime(bestPoint), snapped: true, snapTarget: bestPoint };
  }

  return { time: roundTime(clampedTarget), snapped: false, snapTarget: null };
}

export function collectSnapPoints(
  clips: TimelineClip[],
  excludeClipId: string | null,
  playhead: number
): number[] {
  const points = new Set<number>([0, roundTime(playhead)]);
  for (const clip of clips) {
    if (clip.id === excludeClipId) continue;
    points.add(roundTime(clip.start));
    points.add(roundTime(clip.start + clip.duration));
  }
  return Array.from(points);
}

export function trimClipIn(
  clip: TimelineClip,
  deltaSeconds: number,
  minDuration = MIN_CLIP_DURATION
): TimelineClip {
  const speed = clip.speed || 1;
  const maxExtendLeft = Math.min(clip.start, clip.trimIn / speed);
  const maxTrimRight = Math.max(0, clip.duration - minDuration);
  const clampedDelta = clamp(deltaSeconds, -maxExtendLeft, maxTrimRight);

  const nextStart = roundTime(clip.start + clampedDelta);
  const nextDuration = roundTime(clip.duration - clampedDelta);
  const nextTrimIn = roundTime(clip.trimIn + clampedDelta * speed);

  const nextTransitionIn = clip.transitionIn
    ? {
        ...clip.transitionIn,
        duration: roundTime(Math.min(clip.transitionIn.duration, nextDuration * 0.5)),
      }
    : undefined;

  return {
    ...clip,
    start: Math.max(0, nextStart),
    duration: Math.max(minDuration, nextDuration),
    trimIn: Math.max(0, nextTrimIn),
    transitionIn: nextTransitionIn,
  };
}

export function trimClipOut(
  clip: TimelineClip,
  deltaSeconds: number,
  minDuration = MIN_CLIP_DURATION
): TimelineClip {
  const speed = clip.speed || 1;
  const maxSource =
    clip.kind === 'image' || clip.kind === 'title'
      ? Math.max(120, clip.sourceDuration)
      : clip.sourceDuration;
  const maxExtendRight = Math.max(0, (maxSource - clip.trimOut) / speed);
  const maxTrimLeft = Math.max(0, clip.duration - minDuration);
  const clampedDelta = clamp(deltaSeconds, -maxTrimLeft, maxExtendRight);

  const nextDuration = roundTime(clip.duration + clampedDelta);
  const nextTrimOut = roundTime(clip.trimOut + clampedDelta * speed);

  const nextTransitionOut = clip.transitionOut
    ? {
        ...clip.transitionOut,
        duration: roundTime(Math.min(clip.transitionOut.duration, nextDuration * 0.5)),
      }
    : undefined;

  return {
    ...clip,
    duration: Math.max(minDuration, nextDuration),
    trimOut: Math.min(maxSource, Math.max(clip.trimIn + 0.05, nextTrimOut)),
    transitionOut: nextTransitionOut,
  };
}

export function splitClipAtTime(
  clips: TimelineClip[],
  clipId: string,
  splitTime: number,
  newClipId: string,
  minDuration = MIN_CLIP_DURATION
): { clips: TimelineClip[]; createdClipId: string | null } {
  const idx = clips.findIndex((c) => c.id === clipId);
  if (idx === -1) return { clips, createdClipId: null };

  const target = clips[idx];
  const offset = roundTime(splitTime - target.start);
  if (offset < minDuration || target.duration - offset < minDuration) {
    return { clips, createdClipId: null };
  }

  const speed = target.speed || 1;
  const splitSourcePoint = roundTime(target.trimIn + offset * speed);

  const leftClip: TimelineClip = {
    ...target,
    duration: offset,
    trimOut: splitSourcePoint,
    transitionOut: undefined,
    transitionIn: target.transitionIn
      ? {
          ...target.transitionIn,
          duration: roundTime(Math.min(target.transitionIn.duration, offset * 0.5)),
        }
      : undefined,
  };

  const rightDuration = roundTime(target.duration - offset);
  const rightClip: TimelineClip = {
    ...target,
    id: newClipId,
    name: `${target.name} (Cut)`,
    start: roundTime(target.start + offset),
    duration: rightDuration,
    trimIn: splitSourcePoint,
    transitionIn: undefined,
    transitionOut: target.transitionOut
      ? {
          ...target.transitionOut,
          duration: roundTime(Math.min(target.transitionOut.duration, rightDuration * 0.5)),
        }
      : undefined,
  };

  const nextClips = [...clips];
  nextClips.splice(idx, 1, leftClip, rightClip);
  return { clips: nextClips, createdClipId: newClipId };
}

export function rippleDeleteClip(clips: TimelineClip[], clipId: string): TimelineClip[] {
  const target = clips.find((c) => c.id === clipId);
  if (!target) return clips;

  const targetEnd = target.start + target.duration;
  return clips
    .filter((c) => c.id !== clipId)
    .map((clip) => {
      if (clip.trackId === target.trackId && clip.start >= targetEnd - 0.001) {
        return {
          ...clip,
          start: roundTime(Math.max(0, clip.start - target.duration)),
        };
      }
      return clip;
    });
}

export function moveClip(
  clips: TimelineClip[],
  clipId: string,
  newStart: number,
  newTrackId?: string
): TimelineClip[] {
  const safeStart = roundTime(Math.max(0, newStart));
  return clips.map((clip) => {
    if (clip.id !== clipId) return clip;
    return {
      ...clip,
      start: safeStart,
      trackId: newTrackId ?? clip.trackId,
    };
  });
}

export function getTimelineDuration(clips: TimelineClip[], minFloor = 10): number {
  if (clips.length === 0) return minFloor;
  const maxEnd = clips.reduce((acc, clip) => Math.max(acc, clip.start + clip.duration), 0);
  return roundTime(Math.max(minFloor, maxEnd));
}

export function evaluateTransitionProgress(rawT: number, easing: TransitionEasing): number {
  const t = clamp(rawT, 0, 1);
  switch (easing) {
    case 'linear':
      return t;
    case 'ease-in-out':
      return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    case 'cubic-snap':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'smooth-step':
      return t * t * (3 - 2 * t);
    default:
      return t;
  }
}

export function estimateExportStats(params: {
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
  bitrateMbps: number;
  hardwareEncoder: HardwareEncoder;
  format: 'mp4' | 'mov' | 'webm';
}): {
  estimatedSizeMB: number;
  speedMultiplier: number;
  estimatedRenderSeconds: number;
  encoderDisplayName: string;
} {
  const { durationSeconds, width, height, fps, bitrateMbps, hardwareEncoder, format } = params;
  const safeDuration = Math.max(1, durationSeconds);

  const containerFactor = format === 'mov' ? 1.45 : format === 'webm' ? 0.85 : 1.0;
  const estimatedSizeMB = Math.max(
    0.5,
    Math.round((((bitrateMbps * containerFactor + 0.32) / 8) * safeDuration) * 10) / 10
  );

  const pixelFactor = (1920 * 1080) / Math.max(1, width * height);
  const fpsFactor = 30 / Math.max(1, fps);

  const hwProfile: Record<HardwareEncoder, { baseSpeed: number; name: string }> = {
    'auto-gpu': { baseSpeed: 4.8, name: 'DirectX 12 GPU Auto' },
    nvenc: { baseSpeed: 6.2, name: 'NVIDIA NVENC (CUDA)' },
    qsv: { baseSpeed: 5.1, name: 'Intel Quick Sync Video' },
    amf: { baseSpeed: 4.6, name: 'AMD AMF Hardware Engine' },
    'cpu-x264': { baseSpeed: 1.1, name: 'Software CPU (x264)' },
  };

  const profile = hwProfile[hardwareEncoder] ?? hwProfile['auto-gpu'];
  const rawSpeed = profile.baseSpeed * Math.sqrt(pixelFactor) * Math.sqrt(fpsFactor);
  const speedMultiplier = Math.max(0.4, Math.round(rawSpeed * 10) / 10);
  const estimatedRenderSeconds = Math.max(1, Math.round(safeDuration / speedMultiplier));

  return {
    estimatedSizeMB,
    speedMultiplier,
    estimatedRenderSeconds,
    encoderDisplayName: profile.name,
  };
}
