import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { LeftDock } from './components/LeftDock';
import { ProgramMonitor } from './components/ProgramMonitor';
import { InspectorPanel } from './components/InspectorPanel';
import { TimelineWorkbench } from './components/TimelineWorkbench';
import { ExportModal } from './components/ExportModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import {
  INITIAL_CLIPS,
  INITIAL_MEDIA_ASSETS,
  INITIAL_TRACKS,
  buildDeterministicWaveform,
} from './data/presets';
import type {
  ClipColorGrade,
  EditorTool,
  LeftPanelTab,
  MediaAsset,
  ProjectSettings,
  TimelineClip,
  TitlePresetItem,
  Track,
  TransitionPreset,
} from './types/editor';
import {
  getTimelineDuration,
  rippleDeleteClip,
  roundTime,
  splitClipAtTime,
  trimClipIn,
  trimClipOut,
} from './utils/timelineEngine';
import { detectHardwareCapabilities } from './utils/hardwareDetect';
import { MediaElementCache } from './utils/sceneRenderer';
import { TimelineAudioEngine } from './utils/audioSynth';
import { DEFAULT_COLOR_GRADE } from './utils/colorGrading';
import {
  clearWorkspaceStorage,
  loadWorkspaceFromStorage,
  saveWorkspaceToStorage,
} from './utils/projectStorage';

const BUILTIN_ASSET_IDS = new Set(INITIAL_MEDIA_ASSETS.map((a) => a.id));

export default function App() {
  const hardware = useMemo(() => detectHardwareCapabilities(), []);
  const restored = useMemo(() => loadWorkspaceFromStorage(), []);

  const defaultProject: ProjectSettings = useMemo(
    () => ({
      name: 'Northern Horizons 4K',
      resolutionId: '4k',
      fps: 30,
      hardwareEncoder: hardware.recommendedWindowsEncoder,
      previewScale: 1,
      showSafeMargins: false,
    }),
    [hardware.recommendedWindowsEncoder]
  );

  const [project, setProject] = useState<ProjectSettings>(restored?.project ?? defaultProject);
  const [assets, setAssets] = useState<MediaAsset[]>(INITIAL_MEDIA_ASSETS);
  const [tracks, setTracks] = useState<Track[]>(restored?.tracks ?? INITIAL_TRACKS);
  const [clips, setClips] = useState<TimelineClip[]>(restored?.clips ?? INITIAL_CLIPS);
  const [undoStack, setUndoStack] = useState<TimelineClip[][]>([]);
  const [redoStack, setRedoStack] = useState<TimelineClip[][]>([]);

  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    restored?.clips[0]?.id ?? 'clip-alpine-1'
  );
  const [activeTab, setActiveTab] = useState<LeftPanelTab>('media');
  const [activeTool, setActiveTool] = useState<EditorTool>('select');
  const [snapEnabled, setSnapEnabled] = useState(true);

  const [playhead, setPlayhead] = useState(2.2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [masterVolume, setMasterVolume] = useState(85);
  const [isMuted, setIsMuted] = useState(false);
  const [meterLevels, setMeterLevels] = useState({ leftDb: 0, rightDb: 0 });
  const [splitWipeEnabled, setSplitWipeEnabled] = useState(false);
  const [showScopes, setShowScopes] = useState(false);

  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  const mediaCacheRef = useRef<MediaElementCache>({
    videos: new Map(),
    images: new Map(),
  });
  const audioEngineRef = useRef<TimelineAudioEngine | null>(null);
  const idCounterRef = useRef(100);
  const sliderStartClipsRef = useRef<TimelineClip[] | null>(null);
  const latestClipsRef = useRef<TimelineClip[]>(clips);
  latestClipsRef.current = clips;

  const nextId = useCallback((prefix: string) => {
    idCounterRef.current += 1;
    return `${prefix}-${idCounterRef.current}`;
  }, []);

  const timelineDuration = useMemo(() => getTimelineDuration(clips, 12), [clips]);

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  // Debounced auto-save to localStorage so edits survive browser reloads
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkspaceToStorage(project, tracks, clips, BUILTIN_ASSET_IDS);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [project, tracks, clips]);

  const handleResetWorkspace = useCallback(() => {
    clearWorkspaceStorage();
    setIsPlaying(false);
    setProject(defaultProject);
    setTracks(INITIAL_TRACKS);
    setClips(INITIAL_CLIPS);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedClipId('clip-alpine-1');
    setPlayhead(2.2);
  }, [defaultProject]);

  // History helper
  const commitClips = useCallback((nextClips: TimelineClip[]) => {
    setClips((prev) => {
      setUndoStack((stack) => [...stack.slice(-29), prev]);
      setRedoStack([]);
      return nextClips;
    });
  }, []);

  const commitClipsSnapshot = useCallback((prevClips: TimelineClip[], nextClips: TimelineClip[]) => {
    if (prevClips === nextClips) return;
    setUndoStack((stack) => [...stack.slice(-29), prevClips]);
    setRedoStack([]);
    setClips(nextClips);
  }, []);

  const handleBeginSliderEdit = useCallback(() => {
    if (!sliderStartClipsRef.current) {
      sliderStartClipsRef.current = latestClipsRef.current;
    }
  }, []);

  const handleUpdateClipTransient = useCallback(
    (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => {
      setClips((prev) => prev.map((c) => (c.id === clipId ? updater(c) : c)));
    },
    []
  );

  const handleCommitSliderEdit = useCallback(() => {
    const startSnap = sliderStartClipsRef.current;
    sliderStartClipsRef.current = null;
    if (startSnap && startSnap !== latestClipsRef.current) {
      setUndoStack((stack) => [...stack.slice(-29), startSnap]);
      setRedoStack([]);
    }
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setClips((current) => {
        setRedoStack((r) => [...r, current]);
        return previous;
      });
      return stack.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setClips((current) => {
        setUndoStack((u) => [...u, current]);
        return next;
      });
      return stack.slice(0, -1);
    });
  }, []);

  // Sync uploaded HTMLVideoElement playback positions on seek/play
  useEffect(() => {
    const videos = mediaCacheRef.current.videos;
    videos.forEach((video, assetId) => {
      const matchingClip = clips.find(
        (c) => c.assetId === assetId && playhead >= c.start && playhead <= c.start + c.duration
      );
      if (matchingClip) {
        const targetSrcTime = Math.max(
          0,
          matchingClip.trimIn + (playhead - matchingClip.start) * (matchingClip.speed || 1)
        );
        if (Math.abs(video.currentTime - targetSrcTime) > 0.15) {
          video.currentTime = targetSrcTime;
        }
      }
    });
  }, [playhead, clips]);

  // Playback loop (requestAnimationFrame) + Web Audio sync
  useEffect(() => {
    if (!isPlaying) {
      audioEngineRef.current?.stop();
      setMeterLevels({ leftDb: 0, rightDb: 0 });
      return;
    }

    if (!audioEngineRef.current) {
      audioEngineRef.current = new TimelineAudioEngine();
    }
    audioEngineRef.current.start(masterVolume);

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      setPlayhead((prev) => {
        const next = prev + dt;
        if (next >= timelineDuration) {
          if (isLooping) {
            return 0;
          }
          setIsPlaying(false);
          return timelineDuration;
        }
        return roundTime(next);
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngineRef.current?.stop();
    };
  }, [isPlaying, isLooping, timelineDuration, masterVolume]);

  // Update audio levels while playing
  useEffect(() => {
    if (!isPlaying || !audioEngineRef.current) return;
    const levels = audioEngineRef.current.update({
      time: playhead,
      masterVolume,
      muted: isMuted,
      tracks,
      clips,
      assets,
    });
    setMeterLevels(levels);
  }, [isPlaying, playhead, masterVolume, isMuted, tracks, clips, assets]);

  // Import real local video / image / audio files
  const handleImportFiles = useCallback(
    (fileList: FileList | File[], targetTrackId?: string, dropTime?: number) => {
      const files = Array.from(fileList);
      files.forEach((file) => {
        const objectUrl = URL.createObjectURL(file);
        const isAudio = file.type.startsWith('audio/') || /\.(wav|mp3|aac|flac|ogg)$/i.test(file.name);
        const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp)$/i.test(file.name);
        const kind: MediaAsset['kind'] = isAudio ? 'audio' : isImage ? 'image' : 'video';
        const assetId = nextId('asset-user');
        const sizeMB = (file.size / (1024 * 1024)).toFixed(1);

        const baseAsset: MediaAsset = {
          id: assetId,
          name: file.name,
          kind,
          duration: isImage ? 5 : 10,
          width: isAudio ? 0 : 1920,
          height: isAudio ? 0 : 1080,
          fps: isAudio ? 0 : 30,
          codecLabel: isAudio ? 'Local Audio' : isImage ? 'Image' : file.name.toLowerCase().endsWith('.mov') ? 'QuickTime MOV' : 'Local MP4',
          fileSizeLabel: `${sizeMB} MB`,
          objectUrl,
          thumbnailDataUrl: isImage ? objectUrl : undefined,
          waveform: isAudio ? buildDeterministicWaveform(file.size % 997, 56) : undefined,
          accentColor: isAudio ? '#10B981' : '#3B82F6',
        };

        if (isImage) {
          const img = new Image();
          img.src = objectUrl;
          img.onload = () => {
            setAssets((prev) =>
              prev.map((a) =>
                a.id === assetId
                  ? { ...a, width: img.naturalWidth || 1920, height: img.naturalHeight || 1080 }
                  : a
              )
            );
          };
          mediaCacheRef.current.images.set(assetId, img);
        } else if (kind === 'video') {
          const video = document.createElement('video');
          video.src = objectUrl;
          video.muted = true;
          video.preload = 'metadata';
          video.onloadedmetadata = () => {
            const dur = Number.isFinite(video.duration) && video.duration > 0 ? roundTime(video.duration) : 10;
            setAssets((prev) =>
              prev.map((a) =>
                a.id === assetId
                  ? {
                      ...a,
                      duration: dur,
                      width: video.videoWidth || 1920,
                      height: video.videoHeight || 1080,
                    }
                  : a
              )
            );
            video.currentTime = Math.min(0.5, dur / 2);
          };
          video.onseeked = () => {
            try {
              const c = document.createElement('canvas');
              c.width = 320;
              c.height = 180;
              const cx = c.getContext('2d');
              if (cx) {
                cx.drawImage(video, 0, 0, 320, 180);
                const thumbUrl = c.toDataURL('image/jpeg', 0.8);
                setAssets((prev) =>
                  prev.map((a) => (a.id === assetId ? { ...a, thumbnailDataUrl: thumbUrl } : a))
                );
              }
            } catch {
              // Ignore thumbnail frame extraction errors
            }
          };
          mediaCacheRef.current.videos.set(assetId, video);
        }

        setAssets((prev) => [baseAsset, ...prev]);

        if (targetTrackId !== undefined && dropTime !== undefined) {
          const clipId = nextId('clip');
          const track = tracks.find((t) => t.id === targetTrackId);
          const resolvedTrackId =
            track && ((kind === 'audio') === (track.kind === 'audio'))
              ? track.id
              : kind === 'audio'
              ? 'a1'
              : 'v1';

          const newClip: TimelineClip = {
            id: clipId,
            assetId,
            trackId: resolvedTrackId,
            name: file.name,
            kind,
            start: roundTime(dropTime),
            duration: baseAsset.duration,
            trimIn: 0,
            trimOut: baseAsset.duration,
            sourceDuration: baseAsset.duration,
            speed: 1,
            volume: 100,
            fadeIn: 0,
            fadeOut: 0,
            transform: { scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100 },
            color: { ...DEFAULT_COLOR_GRADE },
          };
          commitClips([...clips, newClip]);
          setSelectedClipId(clipId);
        }
      });
    },
    [clips, commitClips, nextId, tracks]
  );

  // Add asset to timeline via 1-click button
  const handleAddAssetToTimeline = useCallback(
    (asset: MediaAsset, preferredTrackId?: string, startTime?: number) => {
      const targetKind = asset.kind === 'audio' ? 'audio' : 'video';
      const defaultTrack =
        tracks.find((t) => t.id === preferredTrackId && t.kind === targetKind) ??
        tracks.find((t) => t.id === (targetKind === 'audio' ? 'a1' : 'v1')) ??
        tracks.find((t) => t.kind === targetKind);

      if (!defaultTrack) return;

      const trackClips = clips.filter((c) => c.trackId === defaultTrack.id);
      const autoStart =
        startTime !== undefined
          ? startTime
          : trackClips.reduce((acc, c) => Math.max(acc, c.start + c.duration), 0);

      const dur = Math.min(asset.duration, asset.kind === 'audio' ? asset.duration : 6);
      const clipId = nextId('clip');
      const newClip: TimelineClip = {
        id: clipId,
        assetId: asset.id,
        trackId: defaultTrack.id,
        name: asset.name,
        kind: asset.kind,
        start: roundTime(autoStart),
        duration: roundTime(dur),
        trimIn: 0,
        trimOut: roundTime(dur),
        sourceDuration: asset.duration,
        speed: 1,
        volume: 100,
        fadeIn: asset.kind === 'audio' ? 0.5 : 0,
        fadeOut: asset.kind === 'audio' ? 0.5 : 0,
        transform: { scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100 },
        color: { ...DEFAULT_COLOR_GRADE },
      };

      commitClips([...clips, newClip]);
      setSelectedClipId(clipId);
      setPlayhead(roundTime(autoStart + Math.min(1, dur * 0.25)));
    },
    [clips, commitClips, nextId, tracks]
  );

  const handleAddTitleToTimeline = useCallback(
    (preset: TitlePresetItem, preferredTrackId?: string, startTime?: number) => {
      const targetTrack =
        tracks.find((t) => t.id === preferredTrackId && t.kind === 'video') ??
        tracks.find((t) => t.id === 'v2') ??
        tracks.find((t) => t.kind === 'video');
      if (!targetTrack) return;

      const clipId = nextId('clip-title');
      const start = startTime !== undefined ? startTime : playhead;
      const newClip: TimelineClip = {
        id: clipId,
        assetId: preset.id,
        trackId: targetTrack.id,
        name: `Title: ${preset.name}`,
        kind: 'title',
        start: roundTime(start),
        duration: 4.0,
        trimIn: 0,
        trimOut: 4.0,
        sourceDuration: 15,
        speed: 1,
        volume: 100,
        fadeIn: 0,
        fadeOut: 0,
        transform: { scale: 100, posX: 0, posY: 0, rotation: 0, opacity: 100 },
        color: { ...DEFAULT_COLOR_GRADE },
        transitionIn: {
          type: 'cross-dissolve',
          duration: 0.4,
          easing: 'ease-in-out',
          angle: 0,
          softness: 0.2,
          intensity: 1,
        },
        transitionOut: {
          type: 'cross-dissolve',
          duration: 0.4,
          easing: 'ease-in-out',
          angle: 0,
          softness: 0.2,
          intensity: 1,
        },
        titleConfig: { ...preset.config },
      };
      commitClips([...clips, newClip]);
      setSelectedClipId(clipId);
    },
    [clips, commitClips, nextId, playhead, tracks]
  );

  const handleApplyTransition = useCallback(
    (clipId: string, preset: TransitionPreset, edge: 'in' | 'out') => {
      const next = clips.map((c) => {
        if (c.id !== clipId || c.kind === 'audio') return c;
        const transition = {
          type: preset.type,
          duration: Math.min(preset.defaultDuration, c.duration * 0.45),
          easing: preset.defaultEasing,
          angle: preset.defaultAngle,
          softness: preset.defaultSoftness,
          intensity: preset.defaultIntensity,
        };
        return edge === 'in' ? { ...c, transitionIn: transition } : { ...c, transitionOut: transition };
      });
      commitClips(next);
      setSelectedClipId(clipId);
    },
    [clips, commitClips]
  );

  const handleUpdateClip = useCallback(
    (clipId: string, updater: (clip: TimelineClip) => TimelineClip) => {
      const next = clips.map((c) => (c.id === clipId ? updater(c) : c));
      commitClips(next);
    },
    [clips, commitClips]
  );

  const handleApplyColorToAllClips = useCallback(
    (grade: ClipColorGrade) => {
      const next = clips.map((c) =>
        c.kind === 'video' || c.kind === 'image' ? { ...c, color: { ...grade } } : c
      );
      commitClips(next);
    },
    [clips, commitClips]
  );

  const handleDeleteClip = useCallback(
    (clipId: string, ripple = false) => {
      const next = ripple ? rippleDeleteClip(clips, clipId) : clips.filter((c) => c.id !== clipId);
      commitClips(next);
      if (selectedClipId === clipId) {
        setSelectedClipId(null);
      }
    },
    [clips, commitClips, selectedClipId]
  );

  const handleDuplicateClip = useCallback(
    (clipId: string) => {
      const target = clips.find((c) => c.id === clipId);
      if (!target) return;
      const newId = nextId('clip');
      const copy: TimelineClip = {
        ...target,
        id: newId,
        name: `${target.name} (Copy)`,
        start: roundTime(target.start + target.duration),
      };
      commitClips([...clips, copy]);
      setSelectedClipId(newId);
    },
    [clips, commitClips, nextId]
  );

  const handleSplitClipAtTime = useCallback(
    (clipId: string, time: number) => {
      const newId = nextId('clip-cut');
      const { clips: nextClips, createdClipId } = splitClipAtTime(clips, clipId, time, newId);
      if (createdClipId) {
        commitClips(nextClips);
        setSelectedClipId(createdClipId);
      }
    },
    [clips, commitClips, nextId]
  );

  const handleSplitAtPlayhead = useCallback(() => {
    const candidate =
      (selectedClip && playhead > selectedClip.start + 0.25 && playhead < selectedClip.start + selectedClip.duration - 0.25
        ? selectedClip
        : clips.find(
            (c) => playhead > c.start + 0.25 && playhead < c.start + c.duration - 0.25
          )) ?? null;
    if (!candidate) return;
    handleSplitClipAtTime(candidate.id, playhead);
  }, [clips, handleSplitClipAtTime, playhead, selectedClip]);

  const handleTrimSelectedToPlayhead = useCallback(
    (edge: 'in' | 'out') => {
      if (!selectedClip) return;
      const updated =
        edge === 'in'
          ? trimClipIn(selectedClip, playhead - selectedClip.start)
          : trimClipOut(selectedClip, playhead - (selectedClip.start + selectedClip.duration));
      commitClips(clips.map((c) => (c.id === selectedClip.id ? updated : c)));
    },
    [clips, commitClips, playhead, selectedClip]
  );

  const handleAddTrack = useCallback(
    (kind: 'video' | 'audio') => {
      const count = tracks.filter((t) => t.kind === kind).length + 1;
      const newTrack: Track = {
        id: nextId(kind === 'video' ? 'v' : 'a'),
        name: kind === 'video' ? `V${count} Video` : `A${count} Audio`,
        kind,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        height: 50,
      };
      setTracks((prev) => (kind === 'video' ? [newTrack, ...prev] : [...prev, newTrack]));
    },
    [nextId, tracks]
  );

  const handleRemoveTrack = useCallback((trackId: string) => {
    setTracks((prev) => prev.filter((t) => t.id !== trackId));
    setClips((prev) => prev.filter((c) => c.trackId !== trackId));
  }, []);

  const handleToggleTrackProp = useCallback(
    (trackId: string, prop: 'muted' | 'solo' | 'locked' | 'visible') => {
      setTracks((prev) =>
        prev.map((t) => (t.id === trackId ? { ...t, [prop]: !t[prop] } : t))
      );
    },
    []
  );

  const handleStepFrame = useCallback(
    (deltaFrames: number) => {
      setIsPlaying(false);
      setPlayhead((p) => roundTime(Math.max(0, p + deltaFrames / project.fps)));
    },
    [project.fps]
  );

  // Windows NLE Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (!isExportOpen && !isShortcutsOpen && selectedClipId) {
          setSelectedClipId(null);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === 'v' || e.key === 'V') {
        setActiveTool('select');
      } else if (e.key === 'c' || e.key === 'C') {
        if (!e.ctrlKey && !e.metaKey) setActiveTool('razor');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        if (selectedClipId) {
          e.preventDefault();
          handleDuplicateClip(selectedClipId);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setIsPlaying(false);
        setIsExportOpen(true);
      } else if ((e.key === 'b' || e.key === 'B') && !e.ctrlKey && !e.metaKey) {
        setSplitWipeEnabled((v) => !v);
      } else if (e.shiftKey && (e.key === 's' || e.key === 'S') && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setShowScopes((v) => !v);
      } else if (e.key === 'n' || e.key === 'N') {
        setSnapEnabled((s) => !s);
      } else if (e.key === 'q' || e.key === 'Q') {
        handleTrimSelectedToPlayhead('in');
      } else if (e.key === 'w' || e.key === 'W') {
        handleTrimSelectedToPlayhead('out');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedClipId) {
          e.preventDefault();
          handleDeleteClip(selectedClipId, e.shiftKey);
        }
      } else if (e.key === 'ArrowLeft' || e.key === ',') {
        e.preventDefault();
        handleStepFrame(-1);
      } else if (e.key === 'ArrowRight' || e.key === '.') {
        e.preventDefault();
        handleStepFrame(1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setPlayhead(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setPlayhead(timelineDuration);
      } else if (e.key === 'j' || e.key === 'J') {
        setIsPlaying(false);
        setPlayhead((p) => roundTime(Math.max(0, p - 1)));
      } else if (e.key === 'k' || e.key === 'K') {
        setIsPlaying(false);
      } else if (e.key === 'l' || e.key === 'L') {
        setIsPlaying(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleDeleteClip,
    handleDuplicateClip,
    handleRedo,
    handleSplitAtPlayhead,
    handleStepFrame,
    handleTrimSelectedToPlayhead,
    handleUndo,
    isExportOpen,
    isShortcutsOpen,
    selectedClipId,
    timelineDuration,
  ]);

  return (
    <div className="h-screen w-screen bg-[#0D0F13] text-[#E6E9F0] flex flex-col overflow-hidden">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenProjectSettings={() => setSelectedClipId(null)}
        onOpenShortcuts={() => setIsShortcutsOpen(true)}
        onOpenExport={() => {
          setIsPlaying(false);
          setIsExportOpen(true);
        }}
      />

      {/* Upper NLE Workspace: Left Library + Center Program Monitor + Right Inspector */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        <LeftDock
          activeTab={activeTab}
          onTabChange={setActiveTab}
          assets={assets}
          selectedClip={selectedClip}
          onImportFiles={(files) => handleImportFiles(files)}
          onAddAssetToTimeline={(asset) => handleAddAssetToTimeline(asset)}
          onAddTitleToTimeline={(preset) => handleAddTitleToTimeline(preset)}
          onApplyTransitionToSelected={(preset, edge) => {
            if (selectedClipId) {
              handleApplyTransition(selectedClipId, preset, edge);
            }
          }}
        />

        <ProgramMonitor
          playhead={playhead}
          timelineDuration={timelineDuration}
          isPlaying={isPlaying}
          isLooping={isLooping}
          masterVolume={masterVolume}
          isMuted={isMuted}
          meterLevels={meterLevels}
          project={project}
          tracks={tracks}
          clips={clips}
          assets={assets}
          selectedClipId={selectedClipId}
          mediaCache={mediaCacheRef.current}
          splitWipeEnabled={splitWipeEnabled}
          showScopes={showScopes}
          onToggleSplitWipe={() => setSplitWipeEnabled((v) => !v)}
          onToggleScopes={() => setShowScopes((v) => !v)}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSeek={(t) => {
            setIsPlaying(false);
            setPlayhead(roundTime(Math.max(0, t)));
          }}
          onStepFrame={handleStepFrame}
          onToggleLoop={() => setIsLooping((l) => !l)}
          onMasterVolumeChange={(v) => {
            setMasterVolume(v);
            if (v > 0 && isMuted) setIsMuted(false);
          }}
          onToggleMute={() => setIsMuted((m) => !m)}
          onUpdateProject={(patch) => setProject((prev) => ({ ...prev, ...patch }))}
        />

        <InspectorPanel
          selectedClip={selectedClip}
          assets={assets}
          project={project}
          hardware={hardware}
          onUpdateClip={handleUpdateClip}
          onUpdateClipTransient={handleUpdateClipTransient}
          onBeginSliderEdit={handleBeginSliderEdit}
          onCommitSliderEdit={handleCommitSliderEdit}
          onApplyColorToAllClips={handleApplyColorToAllClips}
          onDeleteClip={(id) => handleDeleteClip(id, false)}
          onDuplicateClip={handleDuplicateClip}
          onUpdateProject={(patch) => setProject((prev) => ({ ...prev, ...patch }))}
          onResetWorkspace={handleResetWorkspace}
        />
      </main>

      {/* Bottom Multitrack Timeline Workbench */}
      <TimelineWorkbench
        tracks={tracks}
        clips={clips}
        assets={assets}
        playhead={playhead}
        timelineDuration={timelineDuration}
        fps={project.fps}
        selectedClipId={selectedClipId}
        activeTool={activeTool}
        snapEnabled={snapEnabled}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onSelectClip={setSelectedClipId}
        onSeek={(t) => {
          setIsPlaying(false);
          setPlayhead(roundTime(Math.max(0, t)));
        }}
        onSetTool={setActiveTool}
        onToggleSnap={() => setSnapEnabled((s) => !s)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onSplitClipAtTime={handleSplitClipAtTime}
        onTrimSelectedToPlayhead={handleTrimSelectedToPlayhead}
        onDeleteSelected={(ripple) => {
          if (selectedClipId) handleDeleteClip(selectedClipId, ripple);
        }}
        onUpdateClipsTransient={setClips}
        onCommitClipsSnapshot={commitClipsSnapshot}
        onAddTrack={handleAddTrack}
        onRemoveTrack={handleRemoveTrack}
        onToggleTrackProp={handleToggleTrackProp}
        onDropAssetOnTrack={(assetId, trackId, time) => {
          const asset = assets.find((a) => a.id === assetId);
          if (asset) handleAddAssetToTimeline(asset, trackId, time);
        }}
        onDropTitleOnTrack={(preset, trackId, time) =>
          handleAddTitleToTimeline(preset, trackId, time)
        }
        onDropTransitionOnClip={handleApplyTransition}
        onImportFilesToTrack={(files, trackId, time) =>
          handleImportFiles(files, trackId, time)
        }
      />

      <ExportModal
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        project={project}
        playhead={playhead}
        timelineDuration={timelineDuration}
        tracks={tracks}
        clips={clips}
        assets={assets}
        mediaCache={mediaCacheRef.current}
        hardware={hardware}
      />

      <ShortcutsModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
    </div>
  );
}
