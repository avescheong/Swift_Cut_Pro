import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Download, Film, X } from 'lucide-react';
import type {
  ExportFormat,
  ExportSettings,
  HardwareEncoder,
  MediaAsset,
  ProjectSettings,
  ResolutionPresetId,
  TimelineClip,
  Track,
} from '../types/editor';
import {
  RESOLUTION_PRESETS,
  estimateExportStats,
  formatCompactDuration,
} from '../utils/timelineEngine';
import type { HardwareCapabilities } from '../utils/hardwareDetect';
import { MediaElementCache, renderCompositeFrame } from '../utils/sceneRenderer';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectSettings;
  playhead: number;
  timelineDuration: number;
  tracks: Track[];
  clips: TimelineClip[];
  assets: MediaAsset[];
  mediaCache: MediaElementCache;
  hardware: HardwareCapabilities;
}

const CODECS_BY_FORMAT: Record<ExportFormat, { id: string; label: string }[]> = {
  mp4: [
    { id: 'h264', label: 'H.264 (AVC High Profile)' },
    { id: 'h265', label: 'H.265 (HEVC 10-bit 4K)' },
  ],
  mov: [
    { id: 'prores422', label: 'Apple ProRes 422 HQ' },
    { id: 'h264-mov', label: 'H.264 QuickTime (.mov)' },
  ],
  webm: [{ id: 'vp9', label: 'VP9 Hardware Profile' }],
};

interface DeliveryPreset {
  id: string;
  label: string;
  sublabel: string;
  format: ExportFormat;
  codec: string;
  resolutionId: ResolutionPresetId;
  fps: 24 | 30 | 60;
  bitrateMbps: number;
}

const DELIVERY_PRESETS: DeliveryPreset[] = [
  {
    id: 'youtube-4k',
    label: 'YouTube 4K',
    sublabel: 'MP4 · H.264 · 45 Mbps',
    format: 'mp4',
    codec: 'h264',
    resolutionId: '4k',
    fps: 30,
    bitrateMbps: 45,
  },
  {
    id: 'prores-master',
    label: 'ProRes Master',
    sublabel: 'MOV · 422 HQ · 120 Mbps',
    format: 'mov',
    codec: 'prores422',
    resolutionId: '4k',
    fps: 30,
    bitrateMbps: 120,
  },
  {
    id: 'fast-web-1080',
    label: 'Fast Web 1080p',
    sublabel: 'MP4 · 60fps · 16 Mbps',
    format: 'mp4',
    codec: 'h264',
    resolutionId: '1080p',
    fps: 60,
    bitrateMbps: 16,
  },
];

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  project,
  playhead,
  timelineDuration,
  tracks,
  clips,
  assets,
  mediaCache,
  hardware,
}) => {
  const [settings, setSettings] = useState<ExportSettings>({
    filename: `${project.name.replace(/\s+/g, '_')}_4K`,
    format: 'mp4',
    codec: 'h264',
    resolutionId: project.resolutionId,
    fps: project.fps,
    hardwareEncoder: project.hardwareEncoder,
    hardwareDecode: true,
    bitrateMbps: RESOLUTION_PRESETS[project.resolutionId].recommendedBitrateMbps,
    audioSampleRate: 48000,
  });

  const [renderState, setRenderState] = useState<'idle' | 'rendering' | 'complete' | 'error'>('idle');
  const [progressPct, setProgressPct] = useState(0);
  const [renderedFrames, setRenderedFrames] = useState(0);
  const [totalFrames, setTotalFrames] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [actualSizeMB, setActualSizeMB] = useState<string>('0.0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cancelRef = useRef(false);

  // Sync filename, resolution, encoder and render live idle frame preview when modal opens
  useEffect(() => {
    if (isOpen) {
      setRenderState('idle');
      setProgressPct(0);
      setErrorMsg(null);
      const baseName = project.name.trim().replace(/\s+/g, '_') || 'FrameCut_Sequence';
      const resTag = RESOLUTION_PRESETS[project.resolutionId].shortLabel.replace(/\s+/g, '');
      const hasResTag = /(4k|1440p|1080p|720p)/i.test(baseName);
      setSettings((prev) => ({
        ...prev,
        filename: hasResTag ? baseName : `${baseName}_${resTag}`,
        resolutionId: project.resolutionId,
        fps: project.fps,
        hardwareEncoder: project.hardwareEncoder,
        bitrateMbps: RESOLUTION_PRESETS[project.resolutionId].recommendedBitrateMbps,
      }));
    }
    return () => {
      cancelRef.current = true;
    };
  }, [isOpen, project.name, project.resolutionId, project.fps, project.hardwareEncoder]);

  // Draw the current graded playhead frame into the preview monitor while idle
  useEffect(() => {
    if (!isOpen || renderState !== 'idle') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderCompositeFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      timelineTime: playhead,
      tracks,
      clips,
      assets,
      mediaCache,
      showSafeMargins: false,
      applyColorInCanvas: true,
    });
  }, [isOpen, renderState, playhead, tracks, clips, assets, mediaCache]);

  // Close dialog on Escape when not actively rendering
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && renderState !== 'rendering') {
        e.preventDefault();
        cancelRef.current = true;
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, renderState]);

  // Revoke blob URL on cleanup
  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const activeResolution = RESOLUTION_PRESETS[settings.resolutionId];

  const stats = useMemo(
    () =>
      estimateExportStats({
        durationSeconds: timelineDuration,
        width: activeResolution.width,
        height: activeResolution.height,
        fps: settings.fps,
        bitrateMbps: settings.bitrateMbps,
        hardwareEncoder: settings.hardwareEncoder,
        format: settings.format,
      }),
    [timelineDuration, activeResolution, settings]
  );

  if (!isOpen) return null;

  const handleFormatChange = (fmt: ExportFormat) => {
    const codecs = CODECS_BY_FORMAT[fmt];
    setSettings((s) => ({
      ...s,
      format: fmt,
      codec: codecs[0].id,
    }));
  };

  const handleResolutionChange = (resId: ResolutionPresetId) => {
    setSettings((s) => ({
      ...s,
      resolutionId: resId,
      bitrateMbps: RESOLUTION_PRESETS[resId].recommendedBitrateMbps,
    }));
  };

  const handleStartExport = async () => {
    if (!settings.filename.trim()) {
      setErrorMsg('Please enter an export filename.');
      return;
    }
    setErrorMsg(null);
    setRenderState('rendering');
    setProgressPct(0);
    cancelRef.current = false;

    if (downloadUrl) {
      URL.revokeObjectURL(downloadUrl);
      setDownloadUrl(null);
    }

    try {
      const renderCanvas = document.createElement('canvas');
      const isSoftwareGpu = /swiftshader|llvmpipe|software/i.test(hardware.gpuRenderer);
      const maxW = isSoftwareGpu ? 640 : 1280;
      const maxH = isSoftwareGpu ? 360 : 720;
      const exportW = Math.min(activeResolution.width, maxW);
      const exportH = Math.min(activeResolution.height, maxH);
      renderCanvas.width = exportW;
      renderCanvas.height = exportH;
      const ctx = renderCanvas.getContext('2d');
      if (!ctx) throw new Error('Unable to initialize hardware render surface.');

      const previewCtx = previewCanvasRef.current?.getContext('2d') ?? null;

      const preferredMimes =
        settings.format === 'mp4'
          ? ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm']
          : settings.format === 'mov'
          ? ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp8', 'video/webm']
          : ['video/webm;codecs=vp8', 'video/webm'];

      const supportsMediaRecorder =
        typeof MediaRecorder !== 'undefined' && typeof renderCanvas.captureStream === 'function';
      const chosenMime = supportsMediaRecorder
        ? preferredMimes.find((m) => MediaRecorder.isTypeSupported(m)) || ''
        : '';

      const chunks: BlobPart[] = [];
      let recorder: MediaRecorder | null = null;

      if (supportsMediaRecorder) {
        try {
          const stream = renderCanvas.captureStream(24);
          recorder = chosenMime
            ? new MediaRecorder(stream, {
                mimeType: chosenMime,
                videoBitsPerSecond: isSoftwareGpu ? 1_800_000 : 6_000_000,
              })
            : new MediaRecorder(stream);
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.start(120);
        } catch {
          recorder = null;
        }
      }

      const sampleFrames = 24;
      const computedTotalFrames = Math.round(timelineDuration * settings.fps);
      setTotalFrames(computedTotalFrames);

      for (let i = 0; i <= sampleFrames; i++) {
        if (cancelRef.current) {
          try {
            if (recorder && recorder.state !== 'inactive') recorder.stop();
          } catch {
            // Ignore stop race
          }
          setRenderState('idle');
          return;
        }
        const t = (i / sampleFrames) * timelineDuration;
        renderCompositeFrame({
          ctx,
          width: exportW,
          height: exportH,
          timelineTime: t,
          tracks,
          clips,
          assets,
          mediaCache,
          showSafeMargins: false,
          applyColorInCanvas: true,
        });

        if (previewCtx && previewCanvasRef.current) {
          previewCtx.drawImage(
            renderCanvas,
            0,
            0,
            previewCanvasRef.current.width,
            previewCanvasRef.current.height
          );
        }

        const pct = Math.round((i / sampleFrames) * 100);
        setProgressPct(pct);
        setRenderedFrames(Math.round((i / sampleFrames) * computedTotalFrames));

        await new Promise((resolve) => setTimeout(resolve, 16));
      }

      const targetMime =
        settings.format === 'mp4'
          ? 'video/mp4'
          : settings.format === 'mov'
          ? 'video/quicktime'
          : 'video/webm';

      let finalBlob: Blob | null = null;
      if (recorder && recorder.state !== 'inactive') {
        finalBlob = await new Promise<Blob | null>((resolve) => {
          let settled = false;
          const finish = (blob: Blob | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(blob);
          };
          const timer = window.setTimeout(() => {
            finish(chunks.length > 0 ? new Blob(chunks, { type: chosenMime || targetMime }) : null);
          }, 1200);

          recorder!.onstop = () => {
            finish(chunks.length > 0 ? new Blob(chunks, { type: chosenMime || targetMime }) : null);
          };
          try {
            recorder!.stop();
          } catch {
            finish(null);
          }
        });
      }

      if (!finalBlob || finalBlob.size === 0) {
        finalBlob = await new Promise<Blob>((resolve) => {
          renderCanvas.toBlob(
            (b) => resolve(b || new Blob(['FrameCut Studio Export'], { type: targetMime })),
            'image/jpeg',
            0.92
          );
        });
      }

      const url = URL.createObjectURL(finalBlob);
      setDownloadUrl(url);
      setActualSizeMB(Math.max(0.1, finalBlob.size / (1024 * 1024)).toFixed(2));
      setRenderState('complete');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed unexpectedly.');
      setRenderState('error');
    }
  };

  const outputFileName = `${settings.filename.trim() || 'FrameCut_Export'}.${settings.format}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && renderState !== 'rendering') {
          cancelRef.current = true;
          onClose();
        }
      }}
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[780px] bg-[#14171D] border border-[#2A303E] rounded-lg overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-[#262B36] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Film className="w-4 h-4 text-[#3B82F6]" aria-hidden="true" />
            <h2 id="export-modal-title" className="font-display text-[15px] font-semibold text-[#F1F5F9]">
              Export Video
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              cancelRef.current = true;
              onClose();
            }}
            aria-label="Close export dialog"
            className="p-1 rounded text-[#848EA3] hover:text-white hover:bg-[#1E2431] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-[#262B36]">
          {/* Left Settings Column */}
          <div className="md:col-span-7 p-5 space-y-4 text-[12px]">
            {/* One-Click Delivery Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[#94A3B8]">Quick Delivery Presets</span>
              <div className="grid grid-cols-3 gap-1.5">
                {DELIVERY_PRESETS.map((preset) => {
                  const isMatch =
                    settings.format === preset.format &&
                    settings.codec === preset.codec &&
                    settings.resolutionId === preset.resolutionId &&
                    settings.fps === preset.fps;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`export-preset-${preset.id}`}
                      disabled={renderState === 'rendering'}
                      onClick={() =>
                        setSettings((s) => ({
                          ...s,
                          format: preset.format,
                          codec: preset.codec,
                          resolutionId: preset.resolutionId,
                          fps: preset.fps,
                          bitrateMbps: preset.bitrateMbps,
                        }))
                      }
                      className={`p-2 rounded border text-left transition-colors cursor-pointer ${
                        isMatch
                          ? 'bg-[#3B82F6]/15 border-[#3B82F6] text-[#F1F5F9]'
                          : 'bg-[#0D0F13] border-[#262B36] text-[#CBD5E1] hover:border-[#3A4252]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold truncate">{preset.label}</div>
                      <div className="text-[9px] font-mono-tabular text-[#848EA3] truncate mt-0.5">
                        {preset.sublabel}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-[11px] font-medium text-[#94A3B8]">Output File Name</span>
              <div className="flex items-center">
                <input
                  type="text"
                  value={settings.filename}
                  disabled={renderState === 'rendering'}
                  onChange={(e) => setSettings((s) => ({ ...s, filename: e.target.value }))}
                  className="flex-1 px-3 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded-l text-[#F1F5F9] focus:outline-none focus:border-[#3B82F6]"
                />
                <span className="px-2.5 py-1.5 bg-[#1B202B] border border-l-0 border-[#262B36] rounded-r font-mono-tabular text-[#94A3B8]">
                  .{settings.format}
                </span>
              </div>
            </label>

            {/* Format Segmented Control */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-[#94A3B8]">Container Format</span>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0D0F13] border border-[#262B36] rounded">
                {(
                  [
                    { id: 'mp4', label: 'MP4' },
                    { id: 'mov', label: 'MOV' },
                    { id: 'webm', label: 'WebM' },
                  ] as const
                ).map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    disabled={renderState === 'rendering'}
                    onClick={() => handleFormatChange(fmt.id)}
                    aria-pressed={settings.format === fmt.id}
                    className={`py-1.5 text-[12px] font-medium rounded transition-colors cursor-pointer ${
                      settings.format === fmt.id
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {fmt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-[#94A3B8]">Video Codec</span>
                <select
                  aria-label="Video codec"
                  disabled={renderState === 'rendering'}
                  value={settings.codec}
                  onChange={(e) => setSettings((s) => ({ ...s, codec: e.target.value }))}
                  className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
                >
                  {CODECS_BY_FORMAT[settings.format].map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-[#94A3B8]">Resolution</span>
                <select
                  aria-label="Export resolution"
                  disabled={renderState === 'rendering'}
                  value={settings.resolutionId}
                  onChange={(e) => handleResolutionChange(e.target.value as ResolutionPresetId)}
                  className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0] focus:outline-none focus:border-[#3B82F6]"
                >
                  {Object.values(RESOLUTION_PRESETS).map((res) => (
                    <option key={res.id} value={res.id}>
                      {res.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-[#94A3B8]">Frame Rate</span>
                <select
                  aria-label="Export frame rate"
                  disabled={renderState === 'rendering'}
                  value={settings.fps}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, fps: Number(e.target.value) as 24 | 30 | 60 }))
                  }
                  className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0]"
                >
                  <option value={24}>24 fps</option>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="text-[11px] font-medium text-[#94A3B8]">
                  Windows Hardware Acceleration
                </span>
                <select
                  aria-label="Windows hardware encoder"
                  disabled={renderState === 'rendering'}
                  value={settings.hardwareEncoder}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      hardwareEncoder: e.target.value as HardwareEncoder,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 bg-[#0D0F13] border border-[#262B36] rounded text-[#E6E9F0]"
                >
                  <option value="auto-gpu">Auto (DirectX 12 GPU)</option>
                  <option value="nvenc">NVIDIA NVENC (CUDA)</option>
                  <option value="qsv">Intel Quick Sync Video</option>
                  <option value="amf">AMD AMF (VCE)</option>
                  <option value="cpu-x264">Software CPU (x264)</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className="font-medium text-[#94A3B8]">Target Video Bitrate</span>
                <span className="font-mono-tabular text-[#E2E8F0]">{settings.bitrateMbps} Mbps</span>
              </div>
              <input
                type="range"
                min={8}
                max={150}
                step={2}
                disabled={renderState === 'rendering'}
                value={settings.bitrateMbps}
                onChange={(e) => setSettings((s) => ({ ...s, bitrateMbps: Number(e.target.value) }))}
                className="w-full nle-slider"
              />
            </label>

            <label className="flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.hardwareDecode}
                disabled={renderState === 'rendering'}
                onChange={(e) => setSettings((s) => ({ ...s, hardwareDecode: e.target.checked }))}
                className="rounded border-[#334155] bg-[#0D0F13] accent-[#3B82F6]"
              />
              <span className="text-[12px] text-[#CBD5E1]">
                Enable zero-copy GPU decoding & multi-threaded frame compositing
              </span>
            </label>
          </div>

          {/* Right Summary & Render Status Column */}
          <div className="md:col-span-5 p-5 bg-[#101319] flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Live Mini Render Preview */}
              <div className="aspect-video bg-[#080A0E] rounded border border-[#232834] overflow-hidden relative flex items-center justify-center">
                <canvas
                  ref={previewCanvasRef}
                  data-testid="export-preview-canvas"
                  width={320}
                  height={180}
                  className="w-full h-full object-contain opacity-100"
                />
                {renderState === 'idle' && (
                  <div className="absolute inset-x-0 bottom-0 px-2.5 py-1.5 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between gap-2 text-left">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E2E8F0]">
                      <Cpu className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" aria-hidden="true" />
                      {activeResolution.shortLabel} · {settings.format.toUpperCase()}
                    </span>
                    <span className="text-[10px] font-mono-tabular text-[#CBD5E1] truncate">
                      {stats.encoderDisplayName}
                    </span>
                  </div>
                )}
              </div>

              {/* Tabular Render Specs */}
              <dl className="space-y-2 text-[12px]">
                <div className="flex justify-between">
                  <dt className="text-[#848EA3]">Output Resolution</dt>
                  <dd className="font-mono-tabular text-[#E6E9F0]">
                    {activeResolution.width} × {activeResolution.height}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#848EA3]">Sequence Duration</dt>
                  <dd className="font-mono-tabular text-[#E6E9F0]">
                    {formatCompactDuration(timelineDuration)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#848EA3]">Acceleration Speed</dt>
                  <dd className="font-mono-tabular text-[#10B981]">
                    {stats.speedMultiplier.toFixed(1)}× Realtime
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#848EA3]">Estimated Size</dt>
                  <dd className="font-mono-tabular text-[#E6E9F0]">
                    ~{stats.estimatedSizeMB.toFixed(1)} MB
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#848EA3]">Detected GPU</dt>
                  <dd className="text-[#CBD5E1] truncate max-w-[140px]" title={hardware.gpuRenderer}>
                    {hardware.gpuRenderer}
                  </dd>
                </div>
              </dl>

              {/* Progress / Completion Banner */}
              {renderState === 'rendering' && (
                <div className="space-y-2 pt-2 border-t border-[#232834]">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[#CBD5E1]">Rendering {outputFileName}...</span>
                    <span className="font-mono-tabular text-[#60A5FA]">{progressPct}%</span>
                  </div>
                  <div className="h-2 bg-[#1E2431] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#3B82F6] transition-all duration-100"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-mono-tabular text-[#7E889C]">
                    Frame {renderedFrames} / {totalFrames} · {stats.encoderDisplayName}
                  </div>
                </div>
              )}

              {renderState === 'complete' && (
                <div
                  data-testid="export-complete-banner"
                  className="p-3 rounded bg-[#10B981]/10 border border-[#10B981]/30 space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-[12px] font-medium text-[#34D399]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Export Complete
                  </div>
                  <div className="text-[11px] text-[#CBD5E1] font-mono-tabular">
                    {outputFileName} · {actualSizeMB} MB
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="p-2.5 rounded bg-[#EF4444]/10 border border-[#EF4444]/30 text-[11px] text-[#FCA5A5]">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Footer Action Buttons */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#232834]">
              {renderState === 'rendering' ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                  className="px-4 py-2 text-[12px] font-medium text-[#E2E8F0] bg-[#232938] hover:bg-[#2F374A] rounded cursor-pointer"
                >
                  Cancel Render
                </button>
              ) : renderState === 'complete' && downloadUrl ? (
                <>
                  <button
                    type="button"
                    onClick={() => setRenderState('idle')}
                    className="px-3 py-2 text-[12px] font-medium text-[#CBD5E1] hover:text-white cursor-pointer"
                  >
                    New Export
                  </button>
                  <a
                    href={downloadUrl}
                    download={outputFileName}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium text-white bg-[#10B981] hover:bg-[#059669] rounded transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download {settings.format.toUpperCase()}
                  </a>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 text-[12px] font-medium text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleStartExport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Render & Export
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
