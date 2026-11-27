import React, { useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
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
import { RESOLUTION_PRESETS, formatTimecode } from '../utils/timelineEngine';
import { MediaElementCache, renderCompositeFrame } from '../utils/sceneRenderer';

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
  mediaCache: MediaElementCache;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onStepFrame: (deltaFrames: number) => void;
  onToggleLoop: () => void;
  onMasterVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onUpdateProject: (patch: Partial<ProjectSettings>) => void;
}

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
  mediaCache,
  onTogglePlay,
  onSeek,
  onStepFrame,
  onToggleLoop,
  onMasterVolumeChange,
  onToggleMute,
  onUpdateProject,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeTransitionRef = useRef<string | null>(null);
  const res = RESOLUTION_PRESETS[project.resolutionId];

  // Keep canvas internal resolution crisp and responsive to previewScale
  const renderWidth = Math.max(480, Math.round(1280 * project.previewScale));
  const renderHeight = Math.max(270, Math.round(720 * project.previewScale));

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
  }, [playhead, tracks, clips, assets, mediaCache, project.showSafeMargins, renderWidth, renderHeight]);

  // Compute current active transition for quiet readout
  const activeTransitionText = React.useMemo(() => {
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

  return (
    <section
      aria-label="Program Video Monitor"
      className="flex-1 min-w-0 bg-[#0D0F13] flex flex-col min-h-0"
    >
      {/* Monitor Sub-header */}
      <div className="h-9 px-4 border-b border-[#20242E] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 text-[12px] text-[#94A3B8] min-w-0">
          <span className="font-medium text-[#E2E8F0] whitespace-nowrap">Program</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular whitespace-nowrap">
            {res.width} × {res.height}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular whitespace-nowrap">{project.fps} fps</span>
          {activeTransitionText && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#F59E0B] capitalize whitespace-nowrap truncate">
                Transition: {activeTransitionText}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="flex items-center gap-1.5 text-[11px] text-[#848EA3]">
            <span className="sr-only">Preview Proxy Quality</span>
            <select
              aria-label="Preview quality"
              value={project.previewScale}
              onChange={(e) =>
                onUpdateProject({ previewScale: Number(e.target.value) as 1 | 0.5 | 0.25 })
              }
              className="bg-[#14171D] border border-[#262B36] text-[#CBD5E1] text-[11px] rounded px-2 py-0.5 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
            >
              <option value={1}>Full Quality</option>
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

      {/* 16:9 Live Compositor Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-4 bg-[#090B0E]">
        <div className="relative w-full h-full max-w-full max-h-full flex items-center justify-center">
          <canvas
            ref={canvasRef}
            width={renderWidth}
            height={renderHeight}
            data-testid="program-canvas"
            data-playhead={playhead.toFixed(2)}
            data-playing={isPlaying ? 'true' : 'false'}
            onClick={onTogglePlay}
            className="max-w-full max-h-full aspect-video bg-black rounded-sm border border-[#232834] cursor-pointer"
          />
        </div>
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
