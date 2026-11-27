import React, { useState } from 'react';
import { Copy, RotateCcw, Trash2 } from 'lucide-react';
import type {
  ClipTransition,
  HardwareEncoder,
  ProjectSettings,
  ResolutionPresetId,
  TimelineClip,
  TransitionEasing,
  TransitionType,
} from '../types/editor';
import { TRANSITION_PRESETS } from '../data/presets';
import { RESOLUTION_PRESETS, formatCompactDuration, roundTime } from '../utils/timelineEngine';
import type { HardwareCapabilities } from '../utils/hardwareDetect';

interface InspectorPanelProps {
  selectedClip: TimelineClip | null;
  project: ProjectSettings;
  hardware: HardwareCapabilities;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => void;
  onDeleteClip: (clipId: string) => void;
  onDuplicateClip: (clipId: string) => void;
  onUpdateProject: (patch: Partial<ProjectSettings>) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  selectedClip,
  project,
  hardware,
  onUpdateClip,
  onDeleteClip,
  onDuplicateClip,
  onUpdateProject,
}) => {
  const [activeTransitionEdge, setActiveTransitionEdge] = useState<'in' | 'out'>('in');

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

          <p className="pt-3 border-t border-[#232834] text-[11px] text-[#7A8499] leading-relaxed">
            Select any clip on the multitrack timeline to edit trim points, transform, color grade, or custom transition curves.
          </p>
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
              onChange={(e) => {
                const spd = Number(e.target.value);
                onUpdateClip(selectedClip.id, (c) => ({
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

            {/* Transform & Color Grading */}
            <section className="pt-4 border-t border-[#232834] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold text-[#94A3B8]">Transform & Color</h3>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100 },
                      color: { brightness: 0, contrast: 0, saturation: 0 },
                    }))
                  }
                  aria-label="Reset transform and color"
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
                  value={selectedClip.transform.scale}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, scale: Number(e.target.value) },
                    }))
                  }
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
                  value={selectedClip.transform.opacity}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      transform: { ...c.transform, opacity: Number(e.target.value) },
                    }))
                  }
                  className="w-full nle-slider"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Exposure / Brightness</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {selectedClip.color.brightness > 0
                      ? `+${selectedClip.color.brightness}`
                      : selectedClip.color.brightness}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={selectedClip.color.brightness}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, brightness: Number(e.target.value) },
                    }))
                  }
                  className="w-full nle-slider"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Contrast</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {selectedClip.color.contrast > 0
                      ? `+${selectedClip.color.contrast}`
                      : selectedClip.color.contrast}
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={40}
                  value={selectedClip.color.contrast}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, contrast: Number(e.target.value) },
                    }))
                  }
                  className="w-full nle-slider"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[#848EA3]">Saturation</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">
                    {selectedClip.color.saturation > 0
                      ? `+${selectedClip.color.saturation}`
                      : selectedClip.color.saturation}
                  </span>
                </div>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={selectedClip.color.saturation}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, saturation: Number(e.target.value) },
                    }))
                  }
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
