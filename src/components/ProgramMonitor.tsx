import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Grid2x2,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  MediaAsset,
  ProjectSettings,
  TimelineClip,
  Track,
} from '../types/editor';
import {
  DEFAULT_COLOR_GRADE,
  buildCssColorFilter,
  computeColorMatrixValues,
  computeToneTableValues,
  isColorGradeNeutral,
} from '../utils/colorGrading';
import { RESOLUTION_PRESETS, clamp, formatTimecode } from '../utils/timelineEngine';
import { MediaElementCache, renderCompositeFrame } from '../utils/sceneRenderer';
import {
  type ScopeMode,
  type VideoScopeMetrics,
  computeVideoScopeMetrics,
  drawVideoScopes,
} from '../utils/videoScopes';

interface ProgramMonitorProps {
  playhead: number;
  timelineDuration: number;
  isPlaying: boolean;
  isLooping: boolean;
  masterVolume: number;
  isMuted: boolean;
  meterLevels: { leftDb: number; rightDb: number };
  project: ProjectSettings;
  tracks: Track[];
  clips: TimelineClip[];
  assets: MediaAsset[];
  selectedClipId: string | null;
  mediaCache: MediaElementCache;
  splitWipeEnabled: boolean;
  showScopes: boolean;
  onToggleSplitWipe: () => void;
  onToggleScopes: () => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onStepFrame: (deltaFrames: number) => void;
  onToggleLoop: () => void;
  onMasterVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onUpdateProject: (patch: Partial<ProjectSettings>) => void;
}

const PROGRAM_SVG_FILTER_ID = 'program-color-grade';
const SCOPE_SAMPLE_W = 96;
const SCOPE_SAMPLE_H = 54;

export const ProgramMonitor: React.FC<ProgramMonitorProps> = ({
  playhead,
  timelineDuration,
  isPlaying,
  isLooping,
  masterVolume,
  isMuted,
  meterLevels,
  project,
  tracks,
  clips,
  assets,
  selectedClipId,
  mediaCache,
  splitWipeEnabled,
  showScopes,
  onToggleSplitWipe,
  onToggleScopes,
  onTogglePlay,
  onSeek,
  onStepFrame,
  onToggleLoop,
  onMasterVolumeChange,
  onToggleMute,
  onUpdateProject,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gradedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeTransitionRef = useRef<string | null>(null);

  const [splitPercent, setSplitPercent] = useState(50);
  const [scopeMode, setScopeMode] = useState<ScopeMode>('parade');
  const [monitorZoom, setMonitorZoom] = useState<'fit' | '100' | '150'>('fit');
  const [frameTick, setFrameTick] = useState(0);
  const [scopeMetrics, setScopeMetrics] = useState<VideoScopeMetrics | null>(null);

  const res = RESOLUTION_PRESETS[project.resolutionId];

  // Keep canvas internal resolution crisp and responsive to previewScale
  const renderWidth = Math.max(480, Math.round(1280 * project.previewScale));
  const renderHeight = Math.max(270, Math.round(720 * project.previewScale));

  // Render composite frame once onto base canvas and mirror to graded overlay when Split Wipe is active
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { activeTransitionLabel } = renderCompositeFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      timelineTime: playhead,
      tracks,
      clips,
      assets,
      mediaCache,
      showSafeMargins: project.showSafeMargins,
    });
    activeTransitionRef.current = activeTransitionLabel;

    if (splitWipeEnabled && gradedCanvasRef.current) {
      const gCtx = gradedCanvasRef.current.getContext('2d');
      if (gCtx) {
        gCtx.clearRect(0, 0, gradedCanvasRef.current.width, gradedCanvasRef.current.height);
        gCtx.drawImage(canvas, 0, 0, gradedCanvasRef.current.width, gradedCanvasRef.current.height);
      }
    }

    setFrameTick((t) => (t + 1) % 100000);
  }, [
    playhead,
    tracks,
    clips,
    assets,
    mediaCache,
    project.showSafeMargins,
    renderWidth,
    renderHeight,
    splitWipeEnabled,
  ]);

  // Resolve active video/image clip at the playhead for zero-lag CSS canvas color grading preview
  const activeColorGrade = useMemo(() => {
    const videoTracks = tracks.filter((t) => t.kind === 'video');
    const anySolo = videoTracks.some((t) => t.solo);
    const visibleTrackOrder = new Map<string, number>();
    videoTracks.forEach((t, idx) => {
      if (t.visible && (!anySolo || t.solo)) {
        visibleTrackOrder.set(t.id, idx);
      }
    });

    const coveringClips = clips.filter(
      (c) =>
        (c.kind === 'video' || c.kind === 'image') &&
        visibleTrackOrder.has(c.trackId) &&
        playhead >= c.start &&
        playhead <= c.start + c.duration
    );

    if (coveringClips.length === 0) return DEFAULT_COLOR_GRADE;

    const selectedCovering = selectedClipId
      ? coveringClips.find((c) => c.id === selectedClipId)
      : undefined;
    if (selectedCovering) return selectedCovering.color;

    coveringClips.sort(
      (a, b) => (visibleTrackOrder.get(a.trackId) ?? 99) - (visibleTrackOrder.get(b.trackId) ?? 99)
    );
    return coveringClips[0].color;
  }, [clips, tracks, playhead, selectedClipId]);

  const colorMatrixValues = useMemo(
    () => computeColorMatrixValues(activeColorGrade.temperature, activeColorGrade.tint),
    [activeColorGrade.temperature, activeColorGrade.tint]
  );

  const toneTableValues = useMemo(
    () => computeToneTableValues(activeColorGrade.shadows, activeColorGrade.highlights),
    [activeColorGrade.shadows, activeColorGrade.highlights]
  );

  const cssColorFilter = useMemo(
    () => buildCssColorFilter(activeColorGrade, PROGRAM_SVG_FILTER_ID),
    [activeColorGrade]
  );

  const isColorGraded = !isColorGradeNeutral(activeColorGrade);

  // Live broadcast video scopes calculation & render whenever frame or color grade changes
  useEffect(() => {
    if (!showScopes) return;
    const baseCanvas = canvasRef.current;
    const scopeCanvas = scopeCanvasRef.current;
    if (!baseCanvas || !scopeCanvas) return;

    if (!sampleCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = SCOPE_SAMPLE_W;
      c.height = SCOPE_SAMPLE_H;
      sampleCanvasRef.current = c;
    }

    const sampleCanvas = sampleCanvasRef.current;
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    const outCtx = scopeCanvas.getContext('2d');
    if (!sCtx || !outCtx) return;

    sCtx.drawImage(baseCanvas, 0, 0, SCOPE_SAMPLE_W, SCOPE_SAMPLE_H);
    const imgData = sCtx.getImageData(0, 0, SCOPE_SAMPLE_W, SCOPE_SAMPLE_H);
    const metrics = computeVideoScopeMetrics(
      imgData.data,
      SCOPE_SAMPLE_W,
      SCOPE_SAMPLE_H,
      activeColorGrade
    );
    setScopeMetrics(metrics);
    drawVideoScopes(outCtx, scopeCanvas.width, scopeCanvas.height, metrics, scopeMode);
  }, [showScopes, frameTick, activeColorGrade, scopeMode]);

  // Drag handler for the interactive Before/After Split Wipe divider
  const handleWipePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;

    const updateFromClientX = (clientX: number) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = clamp(((clientX - rect.left) / rect.width) * 100, 4, 96);
      setSplitPercent(Math.round(pct));
    };

    updateFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Compute current active transition for quiet readout
  const activeTransitionText = useMemo(() => {
    const videoClips = clips.filter(
      (c) => c.kind !== 'audio' && playhead >= c.start && playhead <= c.start + c.duration
    );
    for (const clip of videoClips) {
      const elapsed = playhead - clip.start;
      const rem = clip.start + clip.duration - playhead;
      if (clip.transitionIn && clip.transitionIn.type !== 'none' && elapsed < clip.transitionIn.duration) {
        return clip.transitionIn.type.replace(/-/g, ' ');
      }
      if (clip.transitionOut && clip.transitionOut.type !== 'none' && rem < clip.transitionOut.duration) {
        return clip.transitionOut.type.replace(/-/g, ' ');
      }
    }
    return null;
  }, [clips, playhead]);

  const zoomScale = monitorZoom === '150' ? 1.5 : monitorZoom === '100' ? 1.18 : 1;

  return (
    <section
      aria-label="Program Video Monitor"
      className="flex-1 min-w-0 bg-[#0D0F13] flex flex-col min-h-0"
    >
      {/* Inline SVG color-grading pipeline for zero-lag CSS canvas preview */}
      <svg aria-hidden="true" className="absolute w-0 h-0 overflow-hidden pointer-events-none">
        <defs>
          <filter id={PROGRAM_SVG_FILTER_ID} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={colorMatrixValues} />
            <feComponentTransfer>
              <feFuncR type="table" tableValues={toneTableValues} />
              <feFuncG type="table" tableValues={toneTableValues} />
              <feFuncB type="table" tableValues={toneTableValues} />
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>

      {/* Monitor Sub-header */}
      <div className="h-9 px-3.5 border-b border-[#20242E] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 text-[12px] text-[#94A3B8] min-w-0">
          <span className="font-medium text-[#E2E8F0] whitespace-nowrap">Program</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular whitespace-nowrap">
            {res.width} × {res.height}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular whitespace-nowrap">{project.fps} fps</span>
          {isColorGraded && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#60A5FA] whitespace-nowrap">Color Graded</span>
            </>
          )}
          {activeTransitionText && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#F59E0B] capitalize whitespace-nowrap truncate">
                {activeTransitionText}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Interactive Before / After Split Wipe Toggle */}
          <button
            type="button"
            data-testid="toggle-split-wipe"
            onClick={onToggleSplitWipe}
            aria-pressed={splitWipeEnabled}
            aria-label="Toggle Before and After split-screen color wipe"
            title="Before / After Split Wipe (B)"
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
              splitWipeEnabled
                ? 'bg-[#3B82F6]/20 border-[#3B82F6]/60 text-[#93C5FD]'
                : 'bg-[#14171D] border-[#262B36] text-[#94A3B8] hover:text-white'
            }`}
          >
            <Columns2 className="w-3 h-3" aria-hidden="true" />
            Wipe
          </button>

          {/* Broadcast Video Scopes Toggle */}
          <button
            type="button"
            data-testid="toggle-scopes"
            onClick={onToggleScopes}
            aria-pressed={showScopes}
            aria-label="Toggle live RGB video scopes"
            title="Live Broadcast Scopes (Shift+S)"
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
              showScopes
                ? 'bg-[#3B82F6]/20 border-[#3B82F6]/60 text-[#93C5FD]'
                : 'bg-[#14171D] border-[#262B36] text-[#94A3B8] hover:text-white'
            }`}
          >
            <Activity className="w-3 h-3" aria-hidden="true" />
            Scopes
          </button>

          <label className="flex items-center text-[11px] text-[#848EA3]">
            <span className="sr-only">Monitor Zoom</span>
            <select
              aria-label="Monitor zoom"
              value={monitorZoom}
              onChange={(e) => setMonitorZoom(e.target.value as 'fit' | '100' | '150')}
              className="bg-[#14171D] border border-[#262B36] text-[#CBD5E1] text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
            >
              <option value="fit">Fit</option>
              <option value="100">100%</option>
              <option value="150">150%</option>
            </select>
          </label>

          <label className="flex items-center text-[11px] text-[#848EA3]">
            <span className="sr-only">Preview Proxy Quality</span>
            <select
              aria-label="Preview quality"
              value={project.previewScale}
              onChange={(e) =>
                onUpdateProject({ previewScale: Number(e.target.value) as 1 | 0.5 | 0.25 })
              }
              className="bg-[#14171D] border border-[#262B36] text-[#CBD5E1] text-[11px] rounded px-1.5 py-0.5 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
            >
              <option value={1}>Full</option>
              <option value={0.5}>1/2 Proxy</option>
              <option value={0.25}>1/4 Proxy</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => onUpdateProject({ showSafeMargins: !project.showSafeMargins })}
            aria-pressed={project.showSafeMargins}
            aria-label="Toggle safe margins overlay"
            title="Safe Margins Guide"
            className={`p-1 rounded transition-colors cursor-pointer ${
              project.showSafeMargins
                ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                : 'text-[#848EA3] hover:text-[#E2E8F0]'
            }`}
          >
            <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Center Stage: Live 16:9 Canvas + Optional Real-Time Video Scopes Drawer */}
      <div className="flex-1 min-h-0 flex bg-[#090B0E] overflow-hidden">
        <div className="flex-1 min-w-0 min-h-0 flex items-center justify-center p-4 overflow-hidden">
          <div
            ref={stageRef}
            style={{
              transform: zoomScale !== 1 ? `scale(${zoomScale})` : undefined,
            }}
            className="relative max-w-full max-h-full aspect-video flex items-center justify-center rounded-sm border border-[#232834] overflow-hidden bg-black transition-transform duration-150"
          >
            {/* Base Canvas (Applies CSS filter directly when Split Wipe is OFF; displays Ungraded Original when Split Wipe is ON) */}
            <canvas
              ref={canvasRef}
              width={renderWidth}
              height={renderHeight}
              data-testid="program-canvas"
              data-playhead={playhead.toFixed(2)}
              data-playing={isPlaying ? 'true' : 'false'}
              data-color-filter={cssColorFilter}
              data-split-wipe={splitWipeEnabled ? String(splitPercent) : 'off'}
              style={{ filter: splitWipeEnabled ? 'none' : cssColorFilter }}
              onClick={onTogglePlay}
              className="w-full h-full block cursor-pointer"
            />

            {/* Split-Screen Graded Overlay + Draggable Before/After Wipe Handle */}
            {splitWipeEnabled && (
              <>
                <canvas
                  ref={gradedCanvasRef}
                  width={renderWidth}
                  height={renderHeight}
                  data-testid="program-canvas-graded"
                  data-color-filter={cssColorFilter}
                  style={{
                    filter: cssColorFilter,
                    clipPath: `inset(0 0 0 ${splitPercent}%)`,
                  }}
                  onClick={onTogglePlay}
                  className="absolute inset-0 w-full h-full block cursor-pointer"
                />

                {/* Subtle Original / Graded Corner Captions */}
                <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-black/70 border border-white/10 rounded text-[10px] font-medium text-[#CBD5E1] pointer-events-none select-none">
                  Original
                </div>
                <div className="absolute top-2.5 right-2.5 px-2 py-0.5 bg-black/70 border border-[#3B82F6]/40 rounded text-[10px] font-medium text-[#93C5FD] pointer-events-none select-none">
                  Graded · {100 - splitPercent}%
                </div>

                {/* Draggable Vertical Wipe Divider & Handle */}
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Before and After split screen position"
                  aria-valuemin={4}
                  aria-valuemax={96}
                  aria-valuenow={splitPercent}
                  data-testid="split-wipe-handle"
                  style={{ left: `${splitPercent}%` }}
                  onPointerDown={handleWipePointerDown}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      setSplitPercent((p) => clamp(p - 5, 4, 96));
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      setSplitPercent((p) => clamp(p + 5, 4, 96));
                    }
                  }}
                  className="absolute top-0 bottom-0 -ml-3 w-6 cursor-ew-resize flex items-center justify-center z-20 focus:outline-none group"
                >
                  <div className="w-px h-full bg-white/85 shadow-[0_0_6px_rgba(0,0,0,0.85)]" />
                  <div className="absolute w-6 h-6 rounded-full bg-[#11141A]/95 border border-white/80 group-hover:border-[#60A5FA] group-focus-visible:ring-2 group-focus-visible:ring-[#3B82F6] flex items-center justify-center shadow-lg">
                    <Columns2 className="w-3 h-3 text-white" aria-hidden="true" />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Real-Time Broadcast Video Scopes Side Drawer */}
        {showScopes && (
          <aside
            aria-label="Live Video Scopes"
            data-testid="video-scopes-panel"
            className="w-[216px] shrink-0 bg-[#11141A] border-l border-[#232834] flex flex-col p-3 gap-2.5 select-none"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#E2E8F0]">Video Scopes</span>
              <span className="text-[10px] font-mono-tabular text-[#7E889C]">Rec.709</span>
            </div>

            {/* Scope Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#090B0E] border border-[#232834] rounded">
              {(
                [
                  { id: 'parade', label: 'Parade' },
                  { id: 'waveform', label: 'Luma' },
                  { id: 'histogram', label: 'Hist' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`scope-mode-${m.id}`}
                  onClick={() => setScopeMode(m.id)}
                  className={`py-1 text-[10px] font-medium rounded transition-colors cursor-pointer ${
                    scopeMode === m.id
                      ? 'bg-[#222835] text-white'
                      : 'text-[#848EA3] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Live Pixel-Analyzed Scope Canvas */}
            <div className="rounded border border-[#232834] bg-[#080A0E] overflow-hidden">
              <canvas
                ref={scopeCanvasRef}
                width={190}
                height={136}
                data-testid="video-scopes-canvas"
                data-scope-mode={scopeMode}
                data-luma-avg={scopeMetrics?.avgLumaPct ?? 0}
                data-r-avg={scopeMetrics?.rAvg ?? 0}
                data-b-avg={scopeMetrics?.bAvg ?? 0}
                className="block w-full h-[136px]"
              />
            </div>

            {/* Real Measured Pixel Telemetry */}
            {scopeMetrics && (
              <dl className="space-y-1.5 text-[11px] pt-1 border-t border-[#1E232E]">
                <div className="flex items-center justify-between">
                  <dt className="text-[#7E889C]">Mean Luma</dt>
                  <dd className="font-mono-tabular text-[#E2E8F0]">{scopeMetrics.avgLumaPct} IRE</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#7E889C]">RGB Balance</dt>
                  <dd className="font-mono-tabular text-[10px] flex items-center gap-1.5">
                    <span className="text-[#F87171]">{scopeMetrics.rAvg}</span>
                    <span className="text-[#34D399]">{scopeMetrics.gAvg}</span>
                    <span className="text-[#60A5FA]">{scopeMetrics.bAvg}</span>
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#7E889C]">Highlight Clip</dt>
                  <dd
                    className={`font-mono-tabular ${
                      scopeMetrics.clippedHighlightsPct > 2 ? 'text-[#F59E0B]' : 'text-[#CBD5E1]'
                    }`}
                  >
                    {scopeMetrics.clippedHighlightsPct}%
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#7E889C]">Shadow Crush</dt>
                  <dd
                    className={`font-mono-tabular ${
                      scopeMetrics.crushedShadowsPct > 15 ? 'text-[#F59E0B]' : 'text-[#CBD5E1]'
                    }`}
                  >
                    {scopeMetrics.crushedShadowsPct}%
                  </dd>
                </div>
              </dl>
            )}
          </aside>
        )}
      </div>

      {/* Transport & Audio Meter Bar */}
      <div className="h-11 px-4 bg-[#12151B] border-t border-[#262B36] flex items-center justify-between gap-4 shrink-0">
        {/* Timecode Display */}
        <div className="flex items-center gap-1.5 font-mono-tabular text-[12px] shrink-0">
          <span data-testid="playhead-timecode" className="text-[#F1F5F9] font-medium">
            {formatTimecode(playhead, project.fps)}
          </span>
          <span className="text-[#566075]">/</span>
          <span className="text-[#848EA3]">
            {formatTimecode(timelineDuration, project.fps)}
          </span>
        </div>

        {/* Center Transport Buttons */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="Jump to start"
            title="Jump to start (Home)"
            className="p-1.5 rounded text-[#9AA3B5] hover:text-white hover:bg-[#1E232E] transition-colors cursor-pointer"
          >
            <SkipBack className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onStepFrame(-1)}
            aria-label="Step back one frame"
            title="Previous frame (Left Arrow)"
            className="p-1.5 rounded text-[#9AA3B5] hover:text-white hover:bg-[#1E232E] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause playback' : 'Play timeline'}
            title="Play / Pause (Space)"
            className="w-8 h-8 mx-1 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onStepFrame(1)}
            aria-label="Step forward one frame"
            title="Next frame (Right Arrow)"
            className="p-1.5 rounded text-[#9AA3B5] hover:text-white hover:bg-[#1E232E] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onSeek(timelineDuration)}
            aria-label="Jump to end"
            title="Jump to end (End)"
            className="p-1.5 rounded text-[#9AA3B5] hover:text-white hover:bg-[#1E232E] transition-colors cursor-pointer"
          >
            <SkipForward className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            aria-pressed={isLooping}
            aria-label="Toggle loop playback"
            title="Loop Playback"
            className={`p-1.5 ml-1 rounded transition-colors cursor-pointer ${
              isLooping
                ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                : 'text-[#848EA3] hover:text-white hover:bg-[#1E232E]'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Stereo Audio Meter & Volume */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="flex flex-col gap-[3px] w-14" aria-hidden="true" title="Master Audio Level">
            <div className="h-1 bg-[#1D222D] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#10B981] transition-all duration-75"
                style={{ width: `${Math.round(meterLevels.leftDb * 100)}%` }}
              />
            </div>
            <div className="h-1 bg-[#1D222D] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#10B981] transition-all duration-75"
                style={{ width: `${Math.round(meterLevels.rightDb * 100)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute master audio' : 'Mute master audio'}
            className="text-[#9AA3B5] hover:text-white transition-colors cursor-pointer"
          >
            {isMuted || masterVolume === 0 ? (
              <VolumeX className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            value={isMuted ? 0 : masterVolume}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            aria-label="Master volume"
            className="w-16 nle-slider"
          />
        </div>
      </div>
    </section>
  );
};
