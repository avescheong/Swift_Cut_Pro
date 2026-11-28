export type MediaKind = 'video' | 'image' | 'audio' | 'title';

export type ProceduralSceneId =
  | 'alpine_aerial'
  | 'tokyo_rain'
  | 'coastal_highway'
  | 'artisan_workshop'
  | 'ambient_pad'
  | 'cinematic_pulse'
  | 'rain_foley';

export type TransitionType =
  | 'none'
  | 'cross-dissolve'
  | 'directional-wipe'
  | 'dip-to-black'
  | 'zoom-push'
  | 'radial-iris'
  | 'slide-over'
  | 'film-burn'
  | 'glitch-rgb';

export type TransitionEasing = 'linear' | 'ease-in-out' | 'cubic-snap' | 'smooth-step';

export interface ClipTransition {
  type: TransitionType;
  duration: number;
  easing: TransitionEasing;
  angle: number;
  softness: number;
  intensity: number;
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: MediaKind;
  duration: number;
  width: number;
  height: number;
  fps: number;
  codecLabel: string;
  fileSizeLabel: string;
  proceduralScene?: ProceduralSceneId;
  objectUrl?: string;
  thumbnailDataUrl?: string;
  waveform?: number[];
  accentColor: string;
}

export type TrackKind = 'video' | 'audio';

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  muted: boolean;
  solo: boolean;
  locked: boolean;
  visible: boolean;
  height: number;
}

export interface ClipColorGrade {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number; // -100 (cool) to +100 (warm)
  tint: number; // -100 (green) to +100 (magenta)
  shadows: number; // -100 (crush) to +100 (lift)
  highlights: number; // -100 (recover) to +100 (boost)
}

export interface ClipTransform {
  scale: number;
  posX: number;
  posY: number;
  rotation: number;
  opacity: number;
}

export interface TitleConfig {
  heading: string;
  subtitle: string;
  style: 'lower-third' | 'center-cinema' | 'chapter-marker' | 'timecode-slate';
  color: string;
  fontSize: number;
}

export interface TimelineClip {
  id: string;
  assetId: string;
  trackId: string;
  name: string;
  kind: MediaKind;
  start: number;
  duration: number;
  trimIn: number;
  trimOut: number;
  sourceDuration: number;
  speed: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  transform: ClipTransform;
  color: ClipColorGrade;
  transitionIn?: ClipTransition;
  transitionOut?: ClipTransition;
  titleConfig?: TitleConfig;
}

export type ResolutionPresetId = '4k' | '1440p' | '1080p' | '720p';

export interface ResolutionPreset {
  id: ResolutionPresetId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  recommendedBitrateMbps: number;
}

export type ExportFormat = 'mp4' | 'mov' | 'webm';

export type HardwareEncoder =
  | 'auto-gpu'
  | 'nvenc'
  | 'qsv'
  | 'amf'
  | 'cpu-x264';

export interface ExportSettings {
  filename: string;
  format: ExportFormat;
  codec: string;
  resolutionId: ResolutionPresetId;
  fps: 24 | 30 | 60;
  hardwareEncoder: HardwareEncoder;
  hardwareDecode: boolean;
  bitrateMbps: number;
  audioSampleRate: 48000 | 44100;
}

export interface ProjectSettings {
  name: string;
  resolutionId: ResolutionPresetId;
  fps: 24 | 30 | 60;
  hardwareEncoder: HardwareEncoder;
  previewScale: 1 | 0.5 | 0.25;
  showSafeMargins: boolean;
}

export type EditorTool = 'select' | 'razor';
export type LeftPanelTab = 'media' | 'transitions' | 'titles' | 'audio';

export interface TransitionPreset {
  type: Exclude<TransitionType, 'none'>;
  name: string;
  category: 'Dissolve' | 'Wipe' | 'Motion' | 'Stylized';
  description: string;
  defaultDuration: number;
  defaultEasing: TransitionEasing;
  defaultAngle: number;
  defaultSoftness: number;
  defaultIntensity: number;
}

export interface TitlePresetItem {
  id: string;
  name: string;
  description: string;
  config: TitleConfig;
}

