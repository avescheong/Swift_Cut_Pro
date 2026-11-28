import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Eye, EyeOff, RotateCcw, Trash2 } from 'lucide-react';
import type {
  ClipColorGrade,
  ClipTransition,
  HardwareEncoder,
  MediaAsset,
  ProjectSettings,
  ResolutionPresetId,
  TimelineClip,
  TransitionEasing,
  TransitionType,
} from '../types/editor';
import { TRANSITION_PRESETS } from '../data/presets';
import {
  COLOR_GRADE_PRESETS,
  DEFAULT_COLOR_GRADE,
  buildCssColorFilter,
  computeColorMatrixValues,
  computeToneTableValues,
  isColorGradeNeutral,
} from '../utils/colorGrading';
import { drawProceduralScene } from '../utils/sceneRenderer';
import { RESOLUTION_PRESETS, formatCompactDuration, roundTime } from '../utils/timelineEngine';
import type { HardwareCapabilities } from '../utils/hardwareDetect';

interface InspectorPanelProps {
  selectedClip: TimelineClip | null;
  assets: MediaAsset[];
  project: ProjectSettings;
  hardware: HardwareCapabilities;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onUpdateClipTransient: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onBeginSliderEdit: () => void;
  onCommitSliderEdit: () => void;
  onApplyColorToAllClips: (grade: ClipColorGrade) => void;
  onDeleteClip: (clipId: string) => void;
  onDuplicateClip: (clipId: string) => void;
  onUpdateProject: (patch: Partial<ProjectSettings>) => void;
  onResetWorkspace: () => void;
}

const INSPECTOR_SVG_FILTER_ID = 'inspector-color-grade';

function formatSigned(val: number): string {
  return val > 0 ? `+${val}` : `${val}`;
}

function matchesGrade(a: ClipColorGrade, b: ClipColorGrade): boolean {
  return (
    a.brightness === b.brightness &&
    a.contrast === b.contrast &&
    a.saturation === b.saturation &&
    a.temperature === b.temperature &&
    a.tint === b.tint &&
    a.shadows === b.shadows &&
    a.highlights === b.highlights
  );
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selectedClip,
  assets,
  project,
  hardware,
  onUpdateClip,
  onUpdateClipTransient,
  onBeginSliderEdit,
  onCommitSliderEdit,
  onApplyColorToAllClips,
  onDeleteClip,
  onDuplicateClip,
  onUpdateProject,
  onResetWorkspace,
}) => {
  const [activeTransitionEdge, setActiveTransitionEdge] = useState<'in' | 'out'>('in');
  const [bypassColorPreview, setBypassColorPreview] = useState(false);
  const [appliedAllFeedback, setAppliedAllFeedback] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDraggingSliderRef = useRef(false);

  const sliderHandlers = {
    onPointerDown: () => {
      isDraggingSliderRef.current = true;
      onBeginSliderEdit();
    },
    onPointerUp: () => {
      if (isDraggingSliderRef.current) {
        isDraggingSliderRef.current = false;
        onCommitSliderEdit();
      }
    },
    onBlur: () => {
      if (isDraggingSliderRef.current) {
        isDraggingSliderRef.current = false;
        onCommitSliderEdit();
      }
    },
  };

  const applySliderUpdate = (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => {
    if (isDraggingSliderRef.current) {
      onUpdateClipTransient(clipId, updater);
    } else {
      onUpdateClip(clipId, updater);
    }
  };

  const selectedAsset = useMemo(
    () => (selectedClip?.assetId ? assets.find((a) => a.id === selectedClip.assetId) ?? null : null),
    [assets, selectedClip?.assetId]
  );

  useEffect(() => {
    setBypassColorPreview(false);
  }, [selectedClip?.id]);

  // Draw the source frame onto the Inspector's compact CSS-filtered preview canvas
  useEffect(() => {
    if (!selectedClip || (selectedClip.kind !== 'video' && selectedClip.kind !== 'image')) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090B0E';
    ctx.fillRect(0, 0, w, h);

    if (selectedAsset?.proceduralScene) {
      const sampleTime = selectedClip.trimIn + Math.min(1.5, selectedClip.duration * 0.35);
      drawProceduralScene(ctx, selectedAsset.proceduralScene, w, h, sampleTime);
      return;
    }

    const imageSrc =
      selectedAsset?.thumbnailDataUrl ||
      (selectedAsset?.kind === 'image' ? selectedAsset.objectUrl : undefined);

    if (imageSrc) {
      let cancelled = false;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      };
      img.src = imageSrc;
      return () => {
        cancelled = true;
      };
    }

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#1B2538');
    grad.addColorStop(1, '#0F172A');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }, [selectedClip?.id, selectedClip?.kind, selectedClip?.trimIn, selectedAsset]);

  const activeColor = selectedClip?.color ?? DEFAULT_COLOR_GRADE;
  const inspectorMatrixValues = useMemo(
    () => computeColorMatrixValues(activeColor.temperature, activeColor.tint),
    [activeColor.temperature, activeColor.tint]
  );
  const inspectorToneValues = useMemo(
    () => computeToneTableValues(activeColor.shadows, activeColor.highlights),
    [activeColor.shadows, activeColor.highlights]
  );
  const inspectorCssFilter = useMemo(
    () =>
      bypassColorPreview
        ? 'none'
        : buildCssColorFilter(activeColor, INSPECTOR_SVG_FILTER_ID),
    [activeColor, bypassColorPreview]
  );

  if (!selectedClip) {
    return (
      <aside
        aria-label="Sequence Inspector"
        className="w-[300px] shrink-0 bg-[#14171D] border-l border-[#262B36] flex flex-col min-h-0"
      >
        <div className="h-9 px-4 border-b border-[#262B36] flex items-center justify-between shrink-0">
          <h2 className="font-display text-[12px] font-semibold text-[#E2E8F0]">
            Sequence & Engine
          </h2>
          <span className="text-[11px] text-[#7E889C]">Windows NLE</span>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-[12px]">
          <div className="space-y-3">
            <div className="text-[11px] font-medium text-[#94A3B8]">Project Sequence</div>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#848EA3]">Sequence Name</span>
              <input
                type="text"
                value={project.name}
                onChange={(e) => onUpdateProject({ name: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-[#848EA3]">Timeline Resolution</span>
              <select
                value={project.resolutionId}
                onChange={(e) =>
                  onUpdateProject({ resolutionId: e.target.value as ResolutionPresetId })
                }
                className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              >
                {Object.values(RESOLUTION_PRESETS).map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] text-[#848EA3]">Frame Rate</span>
              <select
                value={project.fps}
                onChange={(e) =>
                  onUpdateProject({ fps: Number(e.target.value) as 24 | 30 | 60 })
                }
                className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              >
                <option value={24}>24 fps (Cinema)</option>
                <option value={30}>30 fps (Standard)</option>
                <option value={60}>60 fps (High Motion)</option>
              </select>
            </label>
          </div>

          <div className="pt-4 border-t border-[#232834] space-y-3">
            <div className="text-[11px] font-medium text-[#94A3B8]">
              Windows Hardware Acceleration
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-[#848EA3]">Preferred Render Encoder</span>
              <select
                value={project.hardwareEncoder}
                onChange={(e) =>
                  onUpdateProject({ hardwareEncoder: e.target.value as HardwareEncoder })
                }
                className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              >
                <option value="auto-gpu">Auto (DirectX 12 GPU)</option>
                <option value="nvenc">NVIDIA NVENC (CUDA)</option>
                <option value="qsv">Intel Quick Sync Video</option>
                <option value="amf">AMD AMF (VCE)</option>
                <option value="cpu-x264">Software CPU (x264)</option>
              </select>
            </label>

            <dl className="space-y-2 pt-1 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#7E889C]">Detected GPU</dt>
                <dd className="text-[#CBD5E1] truncate max-w-[160px]" title={hardware.gpuRenderer}>
                  {hardware.gpuRenderer}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#7E889C]">CPU Worker Threads</dt>
                <dd className="font-mono-tabular text-[#CBD5E1]">{hardware.cpuThreads} threads</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#7E889C]">WebCodecs Engine</dt>
                <dd className="text-[#10B981]">
                  {hardware.webCodecsAvailable ? 'Hardware Ready' : 'Canvas Fallback'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="pt-3 border-t border-[#232834] space-y-2.5">
            <p className="text-[11px] text-[#7A8499] leading-relaxed">
              Changes auto-save locally in your browser. Select any clip on the timeline to edit trim points, color grade, transform, or transitions.
            </p>
            <button
              type="button"
              data-testid="reset-project-btn"
              onClick={onResetWorkspace}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[#CBD5E1] bg-[#1A1E28] hover:bg-[#232938] border border-[#2A303E] rounded transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Restore Default 4K Sequence
            </button>
          </div>
        </div>
      </aside>
    );
  }

  const currentTransition: ClipTransition | undefined =
    activeTransitionEdge === 'in' ? selectedClip.transitionIn : selectedClip.transitionOut;

  const setTransitionField = (patch: Partial<ClipTransition>) => {
    onUpdateClip(selectedClip.id, (clip) => {
      const existing =
        (activeTransitionEdge === 'in' ? clip.transitionIn : clip.transitionOut) ?? {
          type: 'cross-dissolve' as TransitionType,
          duration: 0.8,
          easing: 'ease-in-out' as TransitionEasing,
          angle: 0,
          softness: 0.35,
          intensity: 0.85,
        };
      const next: ClipTransition = { ...existing, ...patch };
      const finalVal = next.type === 'none' ? undefined : next;
      return activeTransitionEdge === 'in'
        ? { ...clip, transitionIn: finalVal }
        : { ...clip, transitionOut: finalVal };
    });
  };

  return (
    <aside
      aria-label="Clip Inspector"
      className="w-[300px] shrink-0 bg-[#14171D] border-l border-[#262B36] flex flex-col min-h-0"
    >
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-[#262B36] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="font-display text-[12px] font-semibold text-[#F1F5F9] truncate" title={selectedClip.name}>
            {selectedClip.name}
          </h2>
          <div className="text-[11px] text-[#7E889C] font-mono-tabular">
            Track {selectedClip.trackId.toUpperCase()} · {formatCompactDuration(selectedClip.duration)}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onDuplicateClip(selectedClip.id)}
            aria-label="Duplicate selected clip"
            title="Duplicate clip"
            className="p-1.5 rounded text-[#94A3B8] hover:text-white hover:bg-[#1E2431] transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteClip(selectedClip.id)}
            aria-label="Delete selected clip"
            title="Delete clip (Del)"
            className="p-1.5 rounded text-[#94A3B8] hover:text-[#EF4444] hover:bg-[#1E2431] transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Controls */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-[12px]">
        {/* Trim & Timing Section */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold text-[#94A3B8]">Trim & Timing</h3>
            <span className="text-[11px] font-mono-tabular text-[#647087]">
              Src {formatCompactDuration(selectedClip.sourceDuration)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-[#848EA3]">Start (s)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                aria-label="Clip start time in seconds"
                value={Number(selectedClip.start.toFixed(2))}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  onUpdateClip(selectedClip.id, (c) => ({ ...c, start: roundTime(val) }));
                }}
                className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#848EA3]">Duration (s)</span>
              <input
                type="number"
                step="0.1"
                min="0.25"
                max={selectedClip.kind === 'title' || selectedClip.kind === 'image' ? 120 : selectedClip.sourceDuration}
                aria-label="Clip duration in seconds"
                value={Number(selectedClip.duration.toFixed(2))}
                onChange={(e) => {
                  const raw = Math.max(0.25, Number(e.target.value) || 0.25);
                  onUpdateClip(selectedClip.id, (c) => {
                    const maxDur =
                      c.kind === 'title' || c.kind === 'image'
                        ? 120
                        : Math.max(0.25, (c.sourceDuration - c.trimIn) / (c.speed || 1));
                    const clamped = roundTime(Math.min(raw, maxDur));
                    return {
                      ...c,
                      duration: clamped,
                      trimOut: roundTime(c.trimIn + clamped * (c.speed || 1)),
                    };
                  });
                }}
                className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[11px] text-[#848EA3]">Trim In (s)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                max={Math.max(0, selectedClip.trimOut - 0.25)}
                aria-label="Trim in point in seconds"
                value={Number(selectedClip.trimIn.toFixed(2))}
                onChange={(e) => {
                  const nextIn = Math.max(0, Number(e.target.value) || 0);
                  onUpdateClip(selectedClip.id, (c) => {
                    const clampedIn = Math.min(nextIn, c.trimOut - 0.25);
                    const nextDur = Math.max(0.25, (c.trimOut - clampedIn) / (c.speed || 1));
                    return {
                      ...c,
                      trimIn: roundTime(clampedIn),
                      duration: roundTime(nextDur),
                    };
                  });
                }}
                className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-[#848EA3]">Trim Out (s)</span>
              <input
                type="number"
                step="0.1"
                min={selectedClip.trimIn + 0.25}
                max={selectedClip.kind === 'title' || selectedClip.kind === 'image' ? 120 : selectedClip.sourceDuration}
                aria-label="Trim out point in seconds"
                value={Number(selectedClip.trimOut.toFixed(2))}
                onChange={(e) => {
                  const nextOut = Number(e.target.value) || selectedClip.trimIn + 0.25;
                  onUpdateClip(selectedClip.id, (c) => {
                    const maxOut = c.kind === 'title' || c.kind === 'image' ? 120 : c.sourceDuration;
                    const clampedOut = Math.min(maxOut, Math.max(c.trimIn + 0.25, nextOut));
                    const nextDur = Math.max(0.25, (clampedOut - c.trimIn) / (c.speed || 1));
                    return {
                      ...c,
                      trimOut: roundTime(clampedOut),
                      duration: roundTime(nextDur),
                    };
                  });
                }}
                className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-[#848EA3]">Playback Speed</span>
              <span className="font-mono-tabular text-[#CBD5E1]">{selectedClip.speed.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={3}
              step={0.05}
              value={selectedClip.speed}
              {...sliderHandlers}
              onChange={(e) => {
                const spd = Number(e.target.value);
                applySliderUpdate(selectedClip.id, (c) => ({
                  ...c,
                  speed: spd,
                  duration: roundTime(Math.max(0.25, (c.trimOut - c.trimIn) / spd)),
                }));
              }}
              className="w-full nle-slider"
            />
          </label>
        </section>

        {/* Title Editor */}
        {selectedClip.kind === 'title' && selectedClip.titleConfig && (
          <section className="pt-4 border-t border-[#232834] space-y-2.5">
            <h3 className="text-[11px] font-semibold text-[#94A3B8]">Title Typography</h3>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#848EA3]">Heading</span>
              <input
                type="text"
                value={selectedClip.titleConfig.heading}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    titleConfig: c.titleConfig ? { ...c.titleConfig, heading: e.target.value } : undefined,
                  }))
                }
                className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#848EA3]">Subtitle</span>
              <input
                type="text"
                value={selectedClip.titleConfig.subtitle}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({
                    ...c,
                    titleConfig: c.titleConfig ? { ...c.titleConfig, subtitle: e.target.value } : undefined,
                  }))
                }
                className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#848EA3]">Layout</span>
                <select
                  value={selectedClip.titleConfig.style}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      titleConfig: c.titleConfig
                        ? {
                            ...c.titleConfig,
                            style: e.target.value as NonNullable<TimelineClip['titleConfig']>['style'],
                          }
                        : undefined,
                    }))
                  }
                  className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0]"
                >
                  <option value="lower-third">Lower Third</option>
                  <option value="center-cinema">Center Cinema</option>
                  <option value="chapter-marker">Chapter Marker</option>
                  <option value="timecode-slate">Timecode Slate</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#848EA3]">Text Color</span>
                <input
                  type="color"
                  value={selectedClip.titleConfig.color}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      titleConfig: c.titleConfig ? { ...c.titleConfig, color: e.target.value } : undefined,
                    }))
                  }
                  className="w-full h-7 bg-[#0D0F13] border border-[#262B36] rounded cursor-pointer"
                />
              </label>
            </div>
          </section>
        )}

        {/* Audio Controls */}
        {selectedClip.kind === 'audio' && (
          <section className="pt-4 border-t border-[#232834] space-y-3">
            <h3 className="text-[11px] font-semibold text-[#94A3B8]">Audio Mix & Fades</h3>
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#848EA3]">Clip Volume</span>
                <span className="font-mono-tabular text-[#CBD5E1]">{selectedClip.volume}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={200}
                value={selectedClip.volume}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, (c) => ({ ...c, volume: Number(e.target.value) }))
                }
                className="w-full nle-slider"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-[#848EA3]">Fade In (s)</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.1}
                  value={selectedClip.fadeIn}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      fadeIn: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-[#848EA3]">Fade Out (s)</span>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.1}
                  value={selectedClip.fadeOut}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      fadeOut: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0]"
                />
              </label>
            </div>
          </section>
        )}

        {/* Advanced Color Correction (Video & Image Clips) */}
        {(selectedClip.kind === 'video' || selectedClip.kind === 'image') && (
          <section
            aria-label="Color Correction"
            data-testid="color-correction-section"
            className="pt-3.5 border-t border-[#232834] space-y-2.5"
          >
            {/* Inline SVG Filter Pipeline for Inspector Live Canvas Preview */}
            <svg aria-hidden="true" className="absolute w-0 h-0 overflow-hidden pointer-events-none">
              <defs>
                <filter id={INSPECTOR_SVG_FILTER_ID} colorInterpolationFilters="sRGB">
                  <feColorMatrix type="matrix" values={inspectorMatrixValues} />
                  <feComponentTransfer>
                    <feFuncR type="table" tableValues={inspectorToneValues} />
                    <feFuncG type="table" tableValues={inspectorToneValues} />
                    <feFuncB type="table" tableValues={inspectorToneValues} />
                  </feComponentTransfer>
                </filter>
              </defs>
            </svg>

            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold text-[#E2E8F0]">Color Correction</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="color-bypass-btn"
                  aria-pressed={bypassColorPreview}
                  aria-label="Compare original ungraded preview"
                  onClick={() => setBypassColorPreview((v) => !v)}
                  className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer ${
                    bypassColorPreview
                      ? 'text-[#60A5FA] font-medium'
                      : 'text-[#848EA3] hover:text-white'
                  }`}
                >
                  {bypassColorPreview ? (
                    <EyeOff className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3 h-3" aria-hidden="true" />
                  )}
                  Original
                </button>
                <button
                  type="button"
                  data-testid="color-reset-btn"
                  disabled={isColorGradeNeutral(selectedClip.color)}
                  onClick={() => {
                    setBypassColorPreview(false);
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...DEFAULT_COLOR_GRADE },
                    }));
                  }}
                  aria-label="Reset color correction"
                  className="inline-flex items-center gap-1 text-[11px] text-[#848EA3] hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset
                </button>
              </div>
            </div>

            {/* Real-time CSS-Filtered Canvas Preview */}
            <div className="relative rounded overflow-hidden border border-[#262B36] bg-[#090B0E]">
              <canvas
                ref={previewCanvasRef}
                width={256}
                height={144}
                data-testid="inspector-color-preview"
                data-color-filter={inspectorCssFilter}
                style={{ filter: inspectorCssFilter }}
                className="block w-full h-[116px] object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between text-[10px] pointer-events-none">
                <span className="text-[#CBD5E1] font-medium">
                  {bypassColorPreview
                    ? 'Original (Bypassed)'
                    : isColorGradeNeutral(selectedClip.color)
                      ? 'Neutral Grade'
                      : 'Live CSS Preview'}
                </span>
                <span className="font-mono-tabular text-[#94A3B8]">
                  T {formatSigned(selectedClip.color.temperature)} · S {formatSigned(selectedClip.color.shadows)}
                </span>
              </div>
            </div>

            {/* Quick Look Presets + Apply to All */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-4 gap-1">
                {COLOR_GRADE_PRESETS.map((preset) => {
                  const isActive = matchesGrade(selectedClip.color, preset.grade);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`color-preset-${preset.id}`}
                      onClick={() => {
                        setBypassColorPreview(false);
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          color: { ...preset.grade },
                        }));
                      }}
                      className={`px-1 py-1 text-[10px] font-medium rounded border transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-[#3B82F6]/20 border-[#3B82F6] text-[#F1F5F9]'
                          : 'bg-[#0D0F13] border-[#262B36] text-[#94A3B8] hover:text-white hover:border-[#3A4252]'
                      }`}
                      title={`Apply ${preset.name} color preset`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                data-testid="color-apply-all-btn"
                onClick={() => {
                  onApplyColorToAllClips(selectedClip.color);
                  setAppliedAllFeedback(true);
                  window.setTimeout(() => setAppliedAllFeedback(false), 1600);
                }}
                className="w-full py-1 px-2 text-[10px] font-medium rounded bg-[#1A1F2B] hover:bg-[#242B3B] border border-[#283040] text-[#CBD5E1] hover:text-white transition-colors cursor-pointer"
              >
                {appliedAllFeedback ? 'Matched Grade Across All Video Clips' : 'Match Grade to All Video Clips'}
              </button>
            </div>

            {/* White Balance: Temperature & Tint */}
            <div className="space-y-2 pt-0.5">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#647087]">
                White Balance
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span
                    className="text-[#94A3B8]"
                    title="Double-click to reset Temperature"
                    onDoubleClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        color: { ...c.color, temperature: 0 },
                      }))
                    }
                  >
                    Temperature
                  </span>
                  <span
                    data-testid="color-val-temperature"
                    className="font-mono-tabular text-[#CBD5E1]"
                  >
                    {formatSigned(selectedClip.color.temperature)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  aria-label="Color temperature"
                  data-testid="slider-temperature"
                  value={selectedClip.color.temperature}
                  {...sliderHandlers}
                  onChange={(e) => {
                    setBypassColorPreview(false);
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, temperature: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
                <div
                  aria-hidden="true"
                  className="h-[2px] w-full rounded-full bg-gradient-to-r from-[#38BDF8]/70 via-[#334155]/50 to-[#F59E0B]/70"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span
                    className="text-[#94A3B8]"
                    title="Double-click to reset Tint"
                    onDoubleClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        color: { ...c.color, tint: 0 },
                      }))
                    }
                  >
                    Tint
                  </span>
                  <span data-testid="color-val-tint" className="font-mono-tabular text-[#CBD5E1]">
                    {formatSigned(selectedClip.color.tint)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  aria-label="Color tint"
                  data-testid="slider-tint"
                  value={selectedClip.color.tint}
                  {...sliderHandlers}
                  onChange={(e) => {
                    setBypassColorPreview(false);
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, tint: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
                <div
                  aria-hidden="true"
                  className="h-[2px] w-full rounded-full bg-gradient-to-r from-[#34D399]/70 via-[#334155]/50 to-[#E879F9]/70"
                />
              </label>
            </div>

            {/* Tone: Highlights & Shadows */}
            <div className="space-y-2 pt-2 border-t border-[#1E232E]">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#647087]">
                Tone
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span
                    className="text-[#94A3B8]"
                    title="Double-click to reset Highlights"
                    onDoubleClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        color: { ...c.color, highlights: 0 },
                      }))
                    }
                  >
                    Highlights
                  </span>
                  <span
                    data-testid="color-val-highlights"
                    className="font-mono-tabular text-[#CBD5E1]"
                  >
                    {formatSigned(selectedClip.color.highlights)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  aria-label="Color highlights"
                  data-testid="slider-highlights"
                  value={selectedClip.color.highlights}
                  {...sliderHandlers}
                  onChange={(e) => {
                    setBypassColorPreview(false);
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, highlights: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span
                    className="text-[#94A3B8]"
                    title="Double-click to reset Shadows"
                    onDoubleClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        color: { ...c.color, shadows: 0 },
                      }))
                    }
                  >
                    Shadows
                  </span>
                  <span
                    data-testid="color-val-shadows"
                    className="font-mono-tabular text-[#CBD5E1]"
                  >
                    {formatSigned(selectedClip.color.shadows)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  step={1}
                  aria-label="Color shadows"
                  data-testid="slider-shadows"
                  value={selectedClip.color.shadows}
                  {...sliderHandlers}
                  onChange={(e) => {
                    setBypassColorPreview(false);
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, shadows: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>
            </div>

            {/* Basic Light & Saturation */}
            <div className="space-y-2 pt-2 border-t border-[#1E232E]">
              <div className="text-[10px] font-medium uppercase tracking-wider text-[#647087]">
                Exposure & Saturation
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Exposure / Brightness</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {formatSigned(selectedClip.color.brightness)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  aria-label="Exposure brightness"
                  value={selectedClip.color.brightness}
                  {...sliderHandlers}
                  onChange={(e) => {
                    setBypassColorPreview(false);
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, brightness: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Contrast</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {formatSigned(selectedClip.color.contrast)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  aria-label="Color contrast"
                  value={selectedClip.color.contrast}
                  {...sliderHandlers}
                  onChange={(e) => {
                    setBypassColorPreview(false);
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, contrast: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Saturation</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {formatSigned(selectedClip.color.saturation)}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  aria-label="Color saturation"
                  value={selectedClip.color.saturation}
                  {...sliderHandlers}
                  onChange={(e) => {
                    setBypassColorPreview(false);
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, saturation: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>
            </div>
          </section>
        )}

        {/* Video / Image / Title Custom Transitions & Transform */}
        {selectedClip.kind !== 'audio' && (
          <>
            {/* Custom Transition Designer */}
            <section className="pt-4 border-t border-[#232834] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold text-[#94A3B8]">Custom Transition</h3>
                <div className="flex items-center bg-[#0D0F13] rounded p-0.5 border border-[#232834]">
                  <button
                    type="button"
                    onClick={() => setActiveTransitionEdge('in')}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded cursor-pointer ${
                      activeTransitionEdge === 'in'
                        ? 'bg-[#222835] text-white'
                        : 'text-[#848EA3] hover:text-white'
                    }`}
                  >
                    In Edge
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTransitionEdge('out')}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded cursor-pointer ${
                      activeTransitionEdge === 'out'
                        ? 'bg-[#222835] text-white'
                        : 'text-[#848EA3] hover:text-white'
                    }`}
                  >
                    Out Edge
                  </button>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#848EA3]">Effect Type</span>
                <select
                  aria-label={`Transition ${activeTransitionEdge} type`}
                  value={currentTransition?.type ?? 'none'}
                  onChange={(e) => {
                    const nextType = e.target.value as TransitionType;
                    const preset = TRANSITION_PRESETS.find((p) => p.type === nextType);
                    setTransitionField({
                      type: nextType,
                      duration: preset?.defaultDuration ?? 0.8,
                      easing: preset?.defaultEasing ?? 'ease-in-out',
                      angle: preset?.defaultAngle ?? 0,
                      softness: preset?.defaultSoftness ?? 0.35,
                      intensity: preset?.defaultIntensity ?? 0.85,
                    });
                  }}
                  className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
                >
                  <option value="none">None (Hard Cut)</option>
                  {TRANSITION_PRESETS.map((p) => (
                    <option key={p.type} value={p.type}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>

              {currentTransition && currentTransition.type !== 'none' && (
                <div className="space-y-2.5 pt-1">
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#848EA3]">Duration</span>
                      <span className="font-mono-tabular text-[#CBD5E1]">
                        {currentTransition.duration.toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={Math.min(3, Math.max(0.3, selectedClip.duration * 0.5))}
                      step={0.05}
                      value={currentTransition.duration}
                      onChange={(e) => setTransitionField({ duration: Number(e.target.value) })}
                      className="w-full nle-slider"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#848EA3]">Easing Curve</span>
                    <select
                      value={currentTransition.easing}
                      onChange={(e) =>
                        setTransitionField({ easing: e.target.value as TransitionEasing })
                      }
                      className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0]"
                    >
                      <option value="ease-in-out">Ease In-Out (Smooth)</option>
                      <option value="cubic-snap">Cubic Snap (Dynamic)</option>
                      <option value="smooth-step">Smooth Step (Film)</option>
                      <option value="linear">Linear</option>
                    </select>
                  </label>

                  {(currentTransition.type === 'directional-wipe' ||
                    currentTransition.type === 'slide-over') && (
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[#848EA3]">Angle</span>
                        <span className="font-mono-tabular text-[#CBD5E1]">
                          {currentTransition.angle}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={5}
                        value={currentTransition.angle}
                        onChange={(e) => setTransitionField({ angle: Number(e.target.value) })}
                        className="w-full nle-slider"
                      />
                    </label>
                  )}

                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#848EA3]">Intensity / Feather</span>
                      <span className="font-mono-tabular text-[#CBD5E1]">
                        {Math.round(currentTransition.intensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={currentTransition.intensity}
                      onChange={(e) =>
                        setTransitionField({
                          intensity: Number(e.target.value),
                          softness: Number(e.target.value) * 0.6,
                        })
                      }
                      className="w-full nle-slider"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* Transform */}
            <section className="pt-4 border-t border-[#232834] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold text-[#94A3B8]">Transform</h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100 },
                    }))
                  }
                  aria-label="Reset transform"
                  className="inline-flex items-center gap-1 text-[11px] text-[#848EA3] hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset
                </button>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Scale</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {selectedClip.transform.scale}%
                  </span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={200}
                  aria-label="Transform scale"
                  value={selectedClip.transform.scale}
                  {...sliderHandlers}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, scale: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#848EA3]">Position X</span>
                  <input
                    type="number"
                    step={10}
                    min={-600}
                    max={600}
                    aria-label="Transform position X"
                    data-testid="input-pos-x"
                    value={selectedClip.transform.posX}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, posX: val },
                      }));
                    }}
                    className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#848EA3]">Position Y</span>
                  <input
                    type="number"
                    step={10}
                    min={-400}
                    max={400}
                    aria-label="Transform position Y"
                    data-testid="input-pos-y"
                    value={selectedClip.transform.posY}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 0;
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transform: { ...c.transform, posY: val },
                      }));
                    }}
                    className="w-full px-2 py-1 bg-[#0D0F13] border border-[#262B36] rounded font-mono-tabular text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Rotation</span>
                  <span
                    data-testid="transform-val-rotation"
                    className="font-mono-tabular text-[#CBD5E1]"
                  >
                    {selectedClip.transform.rotation}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  step={1}
                  aria-label="Transform rotation"
                  data-testid="slider-rotation"
                  value={selectedClip.transform.rotation}
                  {...sliderHandlers}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, rotation: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Opacity</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {selectedClip.transform.opacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  aria-label="Transform opacity"
                  value={selectedClip.transform.opacity}
                  {...sliderHandlers}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    applySliderUpdate(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, opacity: val },
                    }));
                  }}
                  className="w-full nle-slider"
                />
              </label>
            </section>
          </>
        )}
      </div>
    </aside>
  );
};
