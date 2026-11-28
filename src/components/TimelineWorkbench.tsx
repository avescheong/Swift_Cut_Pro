import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Maximize2,
  MousePointer2,
  Plus,
  Redo2,
  Scissors,
  Trash2,
  Undo2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  EditorTool,
  MediaAsset,
  TimelineClip,
  TitlePresetItem,
  Track,
  TransitionPreset,
} from '../types/editor';
import {
  clamp,
  collectSnapPoints,
  formatCompactDuration,
  roundTime,
  snapTime,
  trimClipIn,
  trimClipOut,
} from '../utils/timelineEngine';
import { getProceduralThumbnail } from '../utils/sceneRenderer';
import { isColorGradeNeutral } from '../utils/colorGrading';

const SHORT_TRANSITION_LABELS: Record<string, string> = {
  'cross-dissolve': 'Dissolve',
  'dip-to-black': 'Dip Black',
  'dip-to-white': 'Dip White',
  'directional-wipe': 'Wipe',
  'slide-over': 'Slide',
  'zoom-blur': 'Zoom',
  'zoom-push': 'Zoom',
  'film-burn': 'Burn',
  'radial-iris': 'Iris',
};

interface TimelineWorkbenchProps {
  tracks: Track[];
  clips: TimelineClip[];
  assets: MediaAsset[];
  playhead: number;
  timelineDuration: number;
  fps: number;
  selectedClipId: string | null;
  activeTool: EditorTool;
  snapEnabled: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelectClip: (clipId: string | null) => void;
  onSeek: (time: number) => void;
  onSetTool: (tool: EditorTool) => void;
  onToggleSnap: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSplitAtPlayhead: () => void;
  onSplitClipAtTime: (clipId: string, time: number) => void;
  onTrimSelectedToPlayhead: (edge: 'in' | 'out') => void;
  onDeleteSelected: (ripple: boolean) => void;
  onUpdateClipsTransient: (nextClips: TimelineClip[]) => void;
  onCommitClipsSnapshot: (prevClips: TimelineClip[], nextClips: TimelineClip[]) => void;
  onAddTrack: (kind: 'video' | 'audio') => void;
  onRemoveTrack: (trackId: string) => void;
  onToggleTrackProp: (trackId: string, prop: 'muted' | 'solo' | 'locked' | 'visible') => void;
  onDropAssetOnTrack: (assetId: string, trackId: string, time: number) => void;
  onDropTitleOnTrack: (preset: TitlePresetItem, trackId: string, time: number) => void;
  onDropTransitionOnClip: (clipId: string, preset: TransitionPreset, edge: 'in' | 'out') => void;
  onImportFilesToTrack: (files: FileList, trackId: string, time: number) => void;
}

type DragInteraction =
  | {
      mode: 'move';
      clipId: string;
      startClientX: number;
      startClientY: number;
      initialStart: number;
      initialTrackId: string;
      initialClips: TimelineClip[];
    }
  | {
      mode: 'trim-in' | 'trim-out';
      clipId: string;
      startClientX: number;
      initialClip: TimelineClip;
      initialClips: TimelineClip[];
    };

export const TimelineWorkbench: React.FC<TimelineWorkbenchProps> = ({
  tracks,
  clips,
  assets,
  playhead,
  timelineDuration,
  fps,
  selectedClipId,
  activeTool,
  snapEnabled,
  canUndo,
  canRedo,
  onSelectClip,
  onSeek,
  onSetTool,
  onToggleSnap,
  onUndo,
  onRedo,
  onSplitAtPlayhead,
  onSplitClipAtTime,
  onTrimSelectedToPlayhead,
  onDeleteSelected,
  onUpdateClipsTransient,
  onCommitClipsSnapshot,
  onAddTrack,
  onRemoveTrack,
  onToggleTrackProp,
  onDropAssetOnTrack,
  onDropTitleOnTrack,
  onDropTransitionOnClip,
  onImportFilesToTrack,
}) => {
  const [pixelsPerSecond, setPixelsPerSecond] = useState(56);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [hoverRulerTime, setHoverRulerTime] = useState<number | null>(null);
  const [dragHoverTrackId, setDragHoverTrackId] = useState<string | null>(null);
  const [dragHoverClipEdge, setDragHoverClipEdge] = useState<{
    clipId: string;
    edge: 'in' | 'out';
  } | null>(null);
  const trackHeaderScrollRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const interactionRef = useRef<DragInteraction | null>(null);
  const latestClipsRef = useRef<TimelineClip[]>(clips);
  latestClipsRef.current = clips;

  const syncVerticalScroll = (source: 'headers' | 'lanes') => {
    const headers = trackHeaderScrollRef.current;
    const lanes = scrollContainerRef.current;
    if (!headers || !lanes) return;
    if (source === 'lanes' && headers.scrollTop !== lanes.scrollTop) {
      headers.scrollTop = lanes.scrollTop;
    } else if (source === 'headers' && lanes.scrollTop !== headers.scrollTop) {
      lanes.scrollTop = headers.scrollTop;
    }
  };

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  const totalRulerSeconds = Math.max(26, Math.ceil(timelineDuration + 8));
  const totalWidthPx = Math.round(totalRulerSeconds * pixelsPerSecond);

  // Ruler tick interval adapts cleanly to zoom level
  const tickStep = pixelsPerSecond >= 85 ? 1 : pixelsPerSecond >= 40 ? 2 : 5;
  const ticks = useMemo(() => {
    const arr: number[] = [];
    for (let t = 0; t <= totalRulerSeconds; t += tickStep) {
      arr.push(t);
    }
    return arr;
  }, [totalRulerSeconds, tickStep]);

  const clientXToTime = (clientX: number): number => {
    const el = lanesRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    return roundTime(Math.max(0, x / pixelsPerSecond));
  };

  // Ruler scrubbing
  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onSeek(clientXToTime(e.clientX));

    const handleMove = (moveEvent: PointerEvent) => {
      onSeek(clientXToTime(moveEvent.clientX));
    };
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  // Start drag / trim on clip
  const startClipInteraction = (
    e: React.PointerEvent,
    clip: TimelineClip,
    mode: 'move' | 'trim-in' | 'trim-out'
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;

    const track = tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) return;

    if (activeTool === 'razor' && mode === 'move') {
      const clickTime = clientXToTime(e.clientX);
      onSplitClipAtTime(clip.id, clickTime);
      return;
    }

    onSelectClip(clip.id);

    const initialClips = latestClipsRef.current;
    interactionRef.current =
      mode === 'move'
        ? {
            mode: 'move',
            clipId: clip.id,
            startClientX: e.clientX,
            startClientY: e.clientY,
            initialStart: clip.start,
            initialTrackId: clip.trackId,
            initialClips,
          }
        : {
            mode,
            clipId: clip.id,
            startClientX: e.clientX,
            initialClip: clip,
            initialClips,
          };

    const snapPoints = collectSnapPoints(initialClips, clip.id, playhead);
    const snapThreshold = 10 / pixelsPerSecond;

    const handleMove = (ev: PointerEvent) => {
      const act = interactionRef.current;
      if (!act) return;

      const deltaSec = (ev.clientX - act.startClientX) / pixelsPerSecond;

      if (act.mode === 'move') {
        const rawStart = Math.max(0, act.initialStart + deltaSec);
        const snapStart = snapTime(rawStart, snapPoints, snapThreshold, snapEnabled);
        const movingClip = act.initialClips.find((c) => c.id === act.clipId);
        if (!movingClip) return;

        // Also check snapping the right edge of the moving clip
        let finalStart = snapStart.time;
        let guide: number | null = snapStart.snapped ? snapStart.snapTarget : null;
        if (!snapStart.snapped && snapEnabled) {
          const snapEnd = snapTime(rawStart + movingClip.duration, snapPoints, snapThreshold, true);
          if (snapEnd.snapped) {
            finalStart = roundTime(Math.max(0, snapEnd.time - movingClip.duration));
            guide = snapEnd.snapTarget;
          }
        }
        setSnapGuideTime(guide);

        // Determine target track if dragged vertically across tracks of the same kind
        let targetTrackId = act.initialTrackId;
        const laneEls = document.querySelectorAll<HTMLElement>('[data-track-lane-id]');
        const compatibleKind = movingClip.kind === 'audio' ? 'audio' : 'video';
        laneEls.forEach((el) => {
          const rect = el.getBoundingClientRect();
          if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
            const candidateId = el.dataset.trackLaneId;
            const candidateTrack = tracks.find((t) => t.id === candidateId);
            if (candidateTrack && candidateTrack.kind === compatibleKind && !candidateTrack.locked) {
              targetTrackId = candidateTrack.id;
            }
          }
        });

        const nextClips = act.initialClips.map((c) =>
          c.id === act.clipId ? { ...c, start: finalStart, trackId: targetTrackId } : c
        );
        onUpdateClipsTransient(nextClips);
      } else if (act.mode === 'trim-in') {
        const rawNewStart = act.initialClip.start + deltaSec;
        const snapped = snapTime(rawNewStart, snapPoints, snapThreshold, snapEnabled);
        const effectiveDelta = snapped.time - act.initialClip.start;
        setSnapGuideTime(snapped.snapped ? snapped.snapTarget : null);

        const updated = trimClipIn(act.initialClip, effectiveDelta);
        const nextClips = act.initialClips.map((c) => (c.id === act.clipId ? updated : c));
        onUpdateClipsTransient(nextClips);
      } else if (act.mode === 'trim-out') {
        const rawNewEnd = act.initialClip.start + act.initialClip.duration + deltaSec;
        const snapped = snapTime(rawNewEnd, snapPoints, snapThreshold, snapEnabled);
        const effectiveDelta = snapped.time - (act.initialClip.start + act.initialClip.duration);
        setSnapGuideTime(snapped.snapped ? snapped.snapTarget : null);

        const updated = trimClipOut(act.initialClip, effectiveDelta);
        const nextClips = act.initialClips.map((c) => (c.id === act.clipId ? updated : c));
        onUpdateClipsTransient(nextClips);
      }
    };

    const handleUp = () => {
      const act = interactionRef.current;
      interactionRef.current = null;
      setSnapGuideTime(null);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);

      if (act) {
        onCommitClipsSnapshot(act.initialClips, latestClipsRef.current);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  // Drag & Drop from LeftDock or OS Desktop onto a Track Lane
  const handleLaneDrop = (e: React.DragEvent<HTMLDivElement>, track: Track) => {
    e.preventDefault();
    setDragHoverTrackId(null);
    setDragHoverClipEdge(null);
    if (track.locked) return;

    const dropTime = clientXToTime(e.clientX);
    const snapPoints = collectSnapPoints(clips, null, playhead);
    const snapped = snapTime(dropTime, snapPoints, 10 / pixelsPerSecond, snapEnabled).time;

    const assetPayload = e.dataTransfer.getData('application/x-framecut-asset');
    if (assetPayload) {
      try {
        const parsed = JSON.parse(assetPayload) as { assetId: string };
        onDropAssetOnTrack(parsed.assetId, track.id, snapped);
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    const titlePayload = e.dataTransfer.getData('application/x-framecut-title');
    if (titlePayload) {
      try {
        const parsed = JSON.parse(titlePayload) as { preset: TitlePresetItem };
        onDropTitleOnTrack(parsed.preset, track.id, snapped);
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFilesToTrack(e.dataTransfer.files, track.id, snapped);
    }
  };

  // Drag & Drop Transition directly onto a clip
  const handleClipDrop = (e: React.DragEvent<HTMLDivElement>, clip: TimelineClip) => {
    const trPayload = e.dataTransfer.getData('application/x-framecut-transition');
    if (!trPayload) return;
    e.preventDefault();
    e.stopPropagation();
    setDragHoverClipEdge(null);
    if (clip.kind === 'audio') return;

    try {
      const parsed = JSON.parse(trPayload) as { preset: TransitionPreset };
      const rect = e.currentTarget.getBoundingClientRect();
      const edge: 'in' | 'out' = e.clientX - rect.left < rect.width / 2 ? 'in' : 'out';
      onDropTransitionOnClip(clip.id, parsed.preset, edge);
    } catch {
      // Ignore invalid payload
    }
  };

  const handleFitTimeline = () => {
    const containerW = scrollContainerRef.current?.clientWidth ?? 1100;
    const targetPps = clamp((containerW - 60) / Math.max(10, timelineDuration + 2), 20, 140);
    setPixelsPerSecond(Math.round(targetPps));
  };

  return (
    <section
      aria-label="Multitrack Timeline Workbench"
      className="h-[42vh] min-h-[260px] max-h-[420px] bg-[#11141A] border-t border-[#262B36] flex flex-col select-none shrink-0"
    >
      {/* Timeline Editing Toolbar */}
      <div className="h-10 px-3 bg-[#14171D] border-b border-[#262B36] flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Select / Razor Tool Switcher */}
          <div
            role="group"
            aria-label="Timeline editing tools"
            className="flex items-center p-0.5 bg-[#0D0F13] border border-[#262B36] rounded"
          >
            <button
              type="button"
              onClick={() => onSetTool('select')}
              aria-pressed={activeTool === 'select'}
              aria-label="Select and Trim tool"
              title="Select & Trim (V)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                activeTool === 'select'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <MousePointer2 className="w-3.5 h-3.5" aria-hidden="true" />
              Select
            </button>
            <button
              type="button"
              onClick={() => onSetTool('razor')}
              aria-pressed={activeTool === 'razor'}
              aria-label="Razor Split tool"
              title="Razor Split Tool (C)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                activeTool === 'razor'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
              Razor
            </button>
          </div>

          <div className="w-px h-5 bg-[#262B36] mx-1" aria-hidden="true" />

          {/* Precision Cut & Trim Actions */}
          <button
            type="button"
            onClick={onSplitAtPlayhead}
            title="Split clip at playhead (Ctrl+K)"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] bg-[#1A1E28] hover:bg-[#232938] border border-[#2A303E] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
            Split
          </button>

          <button
            type="button"
            disabled={!selectedClipId}
            onClick={() => onTrimSelectedToPlayhead('in')}
            title="Trim clip In point to playhead (Q)"
            aria-label="Trim In to playhead"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#CBD5E1] bg-[#1A1E28] hover:bg-[#232938] disabled:opacity-40 disabled:cursor-not-allowed border border-[#2A303E] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeftToLine className="w-3.5 h-3.5" aria-hidden="true" />
            Trim In
          </button>

          <button
            type="button"
            disabled={!selectedClipId}
            onClick={() => onTrimSelectedToPlayhead('out')}
            title="Trim clip Out point to playhead (W)"
            aria-label="Trim Out to playhead"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#CBD5E1] bg-[#1A1E28] hover:bg-[#232938] disabled:opacity-40 disabled:cursor-not-allowed border border-[#2A303E] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowRightToLine className="w-3.5 h-3.5" aria-hidden="true" />
            Trim Out
          </button>

          <button
            type="button"
            disabled={!selectedClipId}
            onClick={() => onDeleteSelected(true)}
            title="Ripple Delete selected clip (Shift+Del)"
            aria-label="Ripple delete selected clip"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#CBD5E1] bg-[#1A1E28] hover:bg-[#3A1E24] hover:text-[#FCA5A5] disabled:opacity-40 disabled:cursor-not-allowed border border-[#2A303E] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Ripple Del
          </button>

          <div className="w-px h-5 bg-[#262B36] mx-1" aria-hidden="true" />

          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo edit"
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#1E2431] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Redo edit"
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#1E2431] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Right Controls: Snap, Add Track, Zoom */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSnap}
            aria-pressed={snapEnabled}
            aria-label="Toggle magnetic snapping"
            title="Magnetic Snapping (N)"
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
              snapEnabled
                ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50 text-[#60A5FA]'
                : 'bg-[#1A1E28] border-[#2A303E] text-[#848EA3] hover:text-white'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
            Snap
          </button>

          <button
            type="button"
            onClick={() => onAddTrack('video')}
            aria-label="Add video track"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#CBD5E1] bg-[#1A1E28] hover:bg-[#232938] border border-[#2A303E] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            Video
          </button>

          <button
            type="button"
            onClick={() => onAddTrack('audio')}
            aria-label="Add audio track"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#CBD5E1] bg-[#1A1E28] hover:bg-[#232938] border border-[#2A303E] rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            Audio
          </button>

          <div className="w-px h-5 bg-[#262B36]" aria-hidden="true" />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPixelsPerSecond((p) => clamp(p - 12, 20, 140))}
              aria-label="Zoom out timeline"
              className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <input
              type="range"
              min={20}
              max={140}
              value={pixelsPerSecond}
              onChange={(e) => setPixelsPerSecond(Number(e.target.value))}
              aria-label="Timeline zoom level"
              className="w-20 nle-slider"
            />
            <button
              type="button"
              onClick={() => setPixelsPerSecond((p) => clamp(p + 12, 20, 140))}
              aria-label="Zoom in timeline"
              className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleFitTimeline}
              aria-label="Fit timeline to view"
              title="Fit Timeline"
              className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Multitrack Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Track Header Column (Vertically Synced with Lanes) */}
        <div
          ref={trackHeaderScrollRef}
          data-testid="timeline-track-headers"
          onScroll={() => syncVerticalScroll('headers')}
          className="w-[172px] shrink-0 bg-[#14171D] border-r border-[#262B36] flex flex-col overflow-y-auto"
        >
          {/* Corner Ruler Header */}
          <div className="h-7 px-3 border-b border-[#262B36] bg-[#11141A] flex items-center justify-between text-[10px] font-mono-tabular text-[#7A8499] shrink-0 sticky top-0 z-20">
            <span>TRACKS ({tracks.length})</span>
            <span>{fps} FPS</span>
          </div>

          {/* Individual Track Headers */}
          {tracks.map((track) => {
            const isRemovable = !['v1', 'v2', 'a1'].includes(track.id);
            return (
              <div
                key={track.id}
                style={{ height: track.height }}
                className="px-2.5 border-b border-[#1E232D] flex items-center justify-between gap-1.5 shrink-0 bg-[#14171D]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[11px] font-semibold font-mono-tabular ${
                        track.kind === 'video' ? 'text-[#60A5FA]' : 'text-[#34D399]'
                      }`}
                    >
                      {track.name.split(' ')[0]}
                    </span>
                    <span className="text-[11px] text-[#94A3B8] truncate">
                      {track.name.split(' ').slice(1).join(' ')}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {track.kind === 'video' ? (
                    <button
                      type="button"
                      onClick={() => onToggleTrackProp(track.id, 'visible')}
                      aria-label={`Toggle visibility for ${track.name}`}
                      title="Toggle track visibility"
                      className={`p-1 rounded cursor-pointer ${
                        track.visible
                          ? 'text-[#94A3B8] hover:text-white'
                          : 'text-[#EF4444] bg-[#EF4444]/10'
                      }`}
                    >
                      {track.visible ? (
                        <Eye className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <EyeOff className="w-3 h-3" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleTrackProp(track.id, 'muted')}
                      aria-label={`Toggle mute for ${track.name}`}
                      title="Mute track"
                      className={`p-1 rounded cursor-pointer ${
                        !track.muted
                          ? 'text-[#94A3B8] hover:text-white'
                          : 'text-[#EF4444] bg-[#EF4444]/10'
                      }`}
                    >
                      {track.muted ? (
                        <VolumeX className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-3 h-3" aria-hidden="true" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleTrackProp(track.id, 'solo')}
                    aria-label={`Toggle solo for ${track.name}`}
                    title="Solo track"
                    className={`w-5 h-5 text-[10px] font-semibold rounded cursor-pointer ${
                      track.solo
                        ? 'bg-[#F59E0B] text-black'
                        : 'text-[#7E889C] hover:text-white hover:bg-[#222835]'
                    }`}
                  >
                    S
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleTrackProp(track.id, 'locked')}
                    aria-label={`Toggle lock for ${track.name}`}
                    title="Lock track"
                    className={`p-1 rounded cursor-pointer ${
                      track.locked
                        ? 'text-[#F59E0B] bg-[#F59E0B]/10'
                        : 'text-[#7E889C] hover:text-white'
                    }`}
                  >
                    {track.locked ? (
                      <Lock className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Unlock className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>

                  {isRemovable && (
                    <button
                      type="button"
                      onClick={() => onRemoveTrack(track.id)}
                      aria-label={`Remove track ${track.name}`}
                      title="Remove track"
                      className="p-1 rounded text-[#647087] hover:text-[#EF4444] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Scrollable Ruler + Track Lanes */}
        <div
          ref={scrollContainerRef}
          data-testid="timeline-lanes-scroll"
          onScroll={() => syncVerticalScroll('lanes')}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const delta = e.deltaY > 0 ? -8 : 8;
              setPixelsPerSecond((p) => clamp(p + delta, 20, 140));
            }
          }}
          className="flex-1 overflow-auto bg-[#0D0F13] relative"
          onClick={() => onSelectClip(null)}
        >
          <div ref={lanesRef} style={{ width: totalWidthPx }} className="relative min-w-full">
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              onPointerMove={(e) => setHoverRulerTime(clientXToTime(e.clientX))}
              onPointerLeave={() => setHoverRulerTime(null)}
              onClick={(e) => e.stopPropagation()}
              data-testid="timeline-ruler"
              className="h-7 bg-[#11141A] border-b border-[#262B36] relative cursor-ew-resize sticky top-0 z-20"
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  style={{ left: t * pixelsPerSecond }}
                  className="absolute top-0 bottom-0 flex flex-col justify-end pointer-events-none"
                >
                  <span className="text-[10px] font-mono-tabular text-[#7A8499] pl-1 leading-none mb-1">
                    {formatCompactDuration(t)}
                  </span>
                  <div className="w-px h-2 bg-[#333B4C]" />
                </div>
              ))}
              {hoverRulerTime !== null && (
                <div
                  aria-hidden="true"
                  style={{ left: hoverRulerTime * pixelsPerSecond }}
                  className="absolute top-0.5 px-1 py-0.5 -translate-x-1/2 bg-[#1D2433] border border-[#3B82F6]/50 rounded text-[9px] font-mono-tabular text-[#93C5FD] pointer-events-none leading-none z-30"
                >
                  {formatCompactDuration(hoverRulerTime)}
                </div>
              )}
            </div>

            {/* Track Lanes */}
            {tracks.map((track) => {
              const trackClips = clips.filter((c) => c.trackId === track.id);
              const isDropHover = dragHoverTrackId === track.id;

              return (
                <div
                  key={track.id}
                  data-track-lane-id={track.id}
                  style={{ height: track.height }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragHoverTrackId(track.id);
                  }}
                  onDragLeave={() => {
                    if (dragHoverTrackId === track.id) setDragHoverTrackId(null);
                  }}
                  onDrop={(e) => handleLaneDrop(e, track)}
                  className={`relative border-b border-[#1D212B] transition-colors ${
                    isDropHover ? 'bg-[#3B82F6]/10' : track.kind === 'audio' ? 'bg-[#0C1013]' : 'bg-[#0F1218]'
                  } ${track.locked ? 'opacity-65' : ''}`}
                >
                  {/* Subtle vertical gridlines */}
                  {ticks.map((t) => (
                    <div
                      key={t}
                      style={{ left: t * pixelsPerSecond }}
                      className="absolute top-0 bottom-0 w-px bg-[#181C24] pointer-events-none"
                    />
                  ))}

                  {/* Clips on Track */}
                  {trackClips.map((clip) => {
                    const leftPx = clip.start * pixelsPerSecond;
                    const widthPx = Math.max(22, clip.duration * pixelsPerSecond);
                    const isSelected = clip.id === selectedClipId;
                    const hoveredEdge =
                      dragHoverClipEdge?.clipId === clip.id ? dragHoverClipEdge.edge : null;
                    const isGradedClip =
                      (clip.kind === 'video' || clip.kind === 'image') &&
                      !isColorGradeNeutral(clip.color);
                    const hasSpeedRamp = Math.abs((clip.speed || 1) - 1) > 0.01;
                    const asset = assetMap.get(clip.assetId);
                    const thumb =
                      asset?.thumbnailDataUrl ||
                      (asset?.proceduralScene && clip.kind === 'video'
                        ? getProceduralThumbnail(asset.proceduralScene)
                        : '');

                    const bgClass =
                      clip.kind === 'audio'
                        ? 'bg-[#133834] border-[#1D5C53]'
                        : clip.kind === 'title'
                        ? 'bg-[#35234C] border-[#6B46A3]'
                        : 'bg-[#193252] border-[#2B548A]';

                    const inRibbonWidth =
                      clip.transitionIn && clip.transitionIn.type !== 'none'
                        ? Math.min(
                            widthPx * 0.44,
                            Math.max(16, clip.transitionIn.duration * pixelsPerSecond)
                          )
                        : 0;
                    const outRibbonWidth =
                      clip.transitionOut && clip.transitionOut.type !== 'none'
                        ? Math.min(
                            widthPx * 0.44,
                            Math.max(16, clip.transitionOut.duration * pixelsPerSecond)
                          )
                        : 0;

                    return (
                      <div
                        key={clip.id}
                        data-testid={`timeline-clip-${clip.id}`}
                        data-graded={isGradedClip ? 'true' : 'false'}
                        role="button"
                        tabIndex={0}
                        aria-label={`Clip ${clip.name} on ${track.name}, starts at ${clip.start.toFixed(1)}s, duration ${clip.duration.toFixed(1)}s`}
                        style={{
                          left: leftPx,
                          width: widthPx,
                          top: 4,
                          bottom: 4,
                        }}
                        onPointerDown={(e) => startClipInteraction(e, clip, 'move')}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectClip(clip.id);
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                        }}
                        onDragOver={(e) => {
                          if (e.dataTransfer.types.includes('application/x-framecut-transition')) {
                            e.preventDefault();
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const edge: 'in' | 'out' =
                              e.clientX - rect.left < rect.width / 2 ? 'in' : 'out';
                            setDragHoverClipEdge({ clipId: clip.id, edge });
                          }
                        }}
                        onDragLeave={() => {
                          if (dragHoverClipEdge?.clipId === clip.id) setDragHoverClipEdge(null);
                        }}
                        onDrop={(e) => handleClipDrop(e, clip)}
                        className={`absolute rounded-[4px] border overflow-hidden group transition-shadow ${bgClass} ${
                          isSelected
                            ? 'ring-2 ring-[#60A5FA] border-[#60A5FA] z-10'
                            : hoveredEdge
                            ? 'ring-2 ring-[#F59E0B] z-10'
                            : 'hover:brightness-110'
                        } ${activeTool === 'razor' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
                      >
                        {/* Edge-Aware Transition Drop Target Highlight */}
                        {hoveredEdge && (
                          <div
                            aria-hidden="true"
                            className={`absolute top-0 bottom-0 w-1/2 bg-[#F59E0B]/25 border-[#FBBF24] pointer-events-none z-20 flex items-center justify-center text-[10px] font-semibold text-[#FEF3C7] ${
                              hoveredEdge === 'in' ? 'left-0 border-r' : 'right-0 border-l'
                            }`}
                          >
                            Drop {hoveredEdge === 'in' ? 'In' : 'Out'}
                          </div>
                        )}

                        {/* Filmstrip thumbnail tint on video clips */}
                        {thumb && (
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 opacity-30 bg-repeat-x bg-contain pointer-events-none"
                            style={{ backgroundImage: `url(${thumb})` }}
                          />
                        )}

                        {/* Waveform bars on audio clips */}
                        {clip.kind === 'audio' && asset?.waveform && (
                          <div
                            aria-hidden="true"
                            className="absolute inset-x-1 bottom-1 top-4 flex items-end gap-[2px] opacity-65 pointer-events-none"
                          >
                            {asset.waveform.slice(0, Math.min(64, Math.max(12, Math.floor(widthPx / 5)))).map((amp, i) => (
                              <div
                                key={i}
                                className="flex-1 bg-[#34D399]/75 rounded-t-[1px]"
                                style={{ height: `${Math.max(12, Math.round(amp * 100))}%` }}
                              />
                            ))}
                          </div>
                        )}

                        {/* Transition In Ribbon */}
                        {clip.transitionIn && clip.transitionIn.type !== 'none' && (
                          <div
                            title={`Transition In: ${clip.transitionIn.type} (${clip.transitionIn.duration.toFixed(1)}s)`}
                            style={{ width: inRibbonWidth }}
                            className="absolute left-0 bottom-0 h-3.5 bg-[#D97706]/85 border-t border-r border-[#FBBF24]/80 rounded-tr-[3px] pointer-events-none flex items-center px-1"
                          >
                            {inRibbonWidth >= 46 && (
                              <span className="text-[9px] font-medium text-[#FFFBEB] truncate leading-none">
                                {SHORT_TRANSITION_LABELS[clip.transitionIn.type] ??
                                  clip.transitionIn.type.replace(/-/g, ' ')}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Transition Out Ribbon */}
                        {clip.transitionOut && clip.transitionOut.type !== 'none' && (
                          <div
                            title={`Transition Out: ${clip.transitionOut.type} (${clip.transitionOut.duration.toFixed(1)}s)`}
                            style={{ width: outRibbonWidth }}
                            className="absolute right-0 bottom-0 h-3.5 bg-[#D97706]/85 border-t border-l border-[#FBBF24]/80 rounded-tl-[3px] pointer-events-none flex items-center justify-end px-1"
                          >
                            {outRibbonWidth >= 46 && (
                              <span className="text-[9px] font-medium text-[#FFFBEB] truncate leading-none">
                                {SHORT_TRANSITION_LABELS[clip.transitionOut.type] ??
                                  clip.transitionOut.type.replace(/-/g, ' ')}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Clip Label + Graded / Speed Indicators */}
                        <div className="relative px-2 pt-1 flex items-center justify-between gap-1.5 pointer-events-none">
                          <span className="text-[11px] font-medium text-[#F8FAFC] truncate drop-shadow-sm">
                            {clip.name}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono-tabular text-[9px]">
                            {isGradedClip && widthPx > 110 && (
                              <span className="text-[#93C5FD] font-semibold">FX</span>
                            )}
                            {hasSpeedRamp && widthPx > 125 && (
                              <span className="text-[#FBBF24]">{clip.speed.toFixed(1)}×</span>
                            )}
                            {widthPx > 95 && (
                              <span className="text-[10px] text-[#E2E8F0]/90">
                                {clip.duration.toFixed(1)}s
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Left Trim Handle */}
                        <div
                          data-testid={`trim-in-${clip.id}`}
                          title="Drag to trim clip In point"
                          onPointerDown={(e) => startClipInteraction(e, clip, 'trim-in')}
                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-transparent hover:bg-[#60A5FA]/80 transition-colors z-20"
                        />

                        {/* Right Trim Handle */}
                        <div
                          data-testid={`trim-out-${clip.id}`}
                          title="Drag to trim clip Out point"
                          onPointerDown={(e) => startClipInteraction(e, clip, 'trim-out')}
                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-transparent hover:bg-[#60A5FA]/80 transition-colors z-20"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Magnetic Snap Alignment Line */}
            {snapGuideTime !== null && (
              <div
                aria-hidden="true"
                style={{ left: snapGuideTime * pixelsPerSecond }}
                className="absolute top-0 bottom-0 w-px bg-[#F59E0B] pointer-events-none z-20"
              />
            )}

            {/* Playhead Needle */}
            <div
              aria-hidden="true"
              style={{ left: playhead * pixelsPerSecond }}
              className="absolute top-0 bottom-0 w-px bg-[#3B82F6] pointer-events-none z-30"
            >
              <div className="w-3 h-3 -ml-[5.5px] bg-[#3B82F6] rounded-b-sm shadow" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
