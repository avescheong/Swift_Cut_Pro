import type { ProjectSettings, TimelineClip, Track } from '../types/editor';
import { DEFAULT_COLOR_GRADE } from './colorGrading';

const STORAGE_KEY = 'framecut_studio_workspace_v1';

export interface PersistedWorkspace {
  version: 1;
  savedAt: number;
  project: ProjectSettings;
  tracks: Track[];
  clips: TimelineClip[];
}

/**
 * Normalizes a persisted clip so older schemas always contain all 7 color correction fields.
 */
export function normalizePersistedClip(clip: TimelineClip): TimelineClip {
  const savedColor: Partial<TimelineClip['color']> = clip.color ?? {};
  const savedTransform: Partial<TimelineClip['transform']> = clip.transform ?? {};
  return {
    ...clip,
    color: {
      ...DEFAULT_COLOR_GRADE,
      ...savedColor,
    },
    transform: {
      scale: savedTransform.scale ?? 100,
      posX: savedTransform.posX ?? 0,
      posY: savedTransform.posY ?? 0,
      rotation: savedTransform.rotation ?? 0,
      opacity: savedTransform.opacity ?? 100,
    },
  };
}

export function serializeWorkspace(
  project: ProjectSettings,
  tracks: Track[],
  clips: TimelineClip[],
  builtinAssetIds: Set<string>
): string {
  // Only persist clips backed by built-in procedural assets or titles (ephemeral blob URLs don't survive reload)
  const persistableClips = clips.filter(
    (c) => c.kind === 'title' || builtinAssetIds.has(c.assetId)
  );
  const payload: PersistedWorkspace = {
    version: 1,
    savedAt: Date.now(),
    project,
    tracks,
    clips: persistableClips,
  };
  return JSON.stringify(payload);
}

export function parseWorkspace(raw: string | null): PersistedWorkspace | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    if (
      parsed.version !== 1 ||
      !parsed.project ||
      !Array.isArray(parsed.tracks) ||
      !Array.isArray(parsed.clips) ||
      parsed.tracks.length === 0
    ) {
      return null;
    }
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
      project: parsed.project,
      tracks: parsed.tracks,
      clips: parsed.clips.map(normalizePersistedClip),
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceToStorage(
  project: ProjectSettings,
  tracks: Track[],
  clips: TimelineClip[],
  builtinAssetIds: Set<string>
): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(
      STORAGE_KEY,
      serializeWorkspace(project, tracks, clips, builtinAssetIds)
    );
    return true;
  } catch {
    return false;
  }
}

export function loadWorkspaceFromStorage(): PersistedWorkspace | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return parseWorkspace(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearWorkspaceStorage(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}
