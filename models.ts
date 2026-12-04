export type AsciiMode =
  | 'classic'
  | 'detailed'
  | 'color'
  | 'gradient'
  | 'terminal'
  | 'inverted'
  | 'minimal'
  | 'custom';

export type RenderQuality = 'low' | 'medium' | 'high';

export type AspectRatioPreset = 'original' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16';

export interface CropTransform {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  width: number; // normalized 0..1
  height: number; // normalized 0..1
  rotation: 0 | 90 | 180 | 270;
  flipX: boolean;
  flipY: boolean;
  aspectRatio: AspectRatioPreset;
}

export interface ImageMetadata {
  name: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  crop: CropTransform;
}

export type BgRemovalMode =
  | 'auto-portrait'
  | 'color-key'
  | 'luminance-dark'
  | 'luminance-light';

export interface EditorSettings {
  mode: AsciiMode;
  characterRamp: string;
  density: number; // 0.25 .. 1.5
  resolution: number; // columns 40 .. 260
  charSize: number; // px 5 .. 22
  letterSpacing: number; // px -2 .. 8
  lineHeight: number; // multiplier 0.7 .. 1.6
  brightness: number; // -100 .. 100
  contrast: number; // -100 .. 100
  gamma: number; // 0.3 .. 3.0
  sharpness: number; // 0 .. 100
  saturation: number; // 0 .. 200 (100 = normal)
  faceClarityBoost?: number; // 0 .. 100 (default 74) adaptive facial edge + shadow clarity
  colorBacking?: number; // 0 .. 0.85 (default 0.42) soft true-color sub-cell backing for lifelike recognition
  removeBackground?: boolean; // Smart portrait & subject background removal
  bgRemovalMode?: BgRemovalMode;
  bgRemovalThreshold?: number; // 5 .. 95 (default 52)
  bgRemovalFeather?: number; // 0 .. 100 (default 35)
  invert: boolean;
  foregroundColor: string;
  backgroundColor: string;
  gradientStartColor: string;
  gradientEndColor: string;
  gradientAngle: number; // 0 .. 360
  fontFamily: string;
  transparentBackground: boolean;
}

export type AnimationEffectId =
  | 'wave'
  | 'glitch'
  | 'particles'
  | 'shimmer'
  | 'scanline'
  | 'breathing'
  | 'noise'
  | 'rgbSplit'
  | 'mouseFollow'
  | 'interactiveCursor';

export type EffectDirection = 'horizontal' | 'vertical' | 'diagonal' | 'radial';

export interface AnimationEffectConfig {
  enabled: boolean;
  speed: number; // 0.1 .. 3.0
  intensity: number; // 0.05 .. 1.0
  direction: EffectDirection;
}

export interface EyeRegion {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  rx: number; // normalized horizontal radius 0.02..0.25
  ry: number; // normalized vertical radius 0.015..0.15
}

export interface HairRegion {
  x: number; // normalized 0..1
  y: number; // normalized 0..1
  radius: number; // normalized radius 0.1..0.75
}

export interface PortraitRegions {
  leftEye: EyeRegion;
  rightEye: EyeRegion;
  hair: HairRegion;
  faceCenter: { x: number; y: number };
  autoDetected?: boolean;
}

export type RevealCategory = 'all' | 'cinematic' | 'dreamy' | 'physics' | 'digital';

export type RevealAnimationMode =
  // Cinematic (5)
  | 'cinematic-curtain'
  | 'iris-aperture'
  | 'spotlight-sweep'
  | 'film-burn'
  | 'anamorphic-flare'
  // Dreamy (5)
  | 'starlight-dust'
  | 'golden-bokeh'
  | 'sakura-drift'
  | 'silk-mist'
  | 'aurora-veil'
  // Physics (5)
  | 'organic-burst'
  | 'radial-shockwave'
  | 'pixel-swarm'
  | 'constellation-net'
  | 'liquid-ripple'
  // Digital (5)
  | 'matrix-rain'
  | 'scanline-materialize'
  | 'glitch-decode'
  | 'kaleidoscope-spin'
  | 'typewriter-print';

export interface LivingPortraitConfig {
  enabled: boolean;
  revealMode: RevealAnimationMode;
  revealDuration: number; // 1.5 .. 8.0 sec
  loopReveal: boolean; // if true, automatically re-triggers reveal every loop cycle
  autoCycleReveals?: boolean; // if true, rotates through all 20 reveal modes automatically
  blinkInterval: number; // 1.5 .. 8.0 sec
  windSpeed: number; // 0.1 .. 3.0
  staticIntensity: number; // 0.0 .. 1.0
  breathingIntensity: number; // 0.0 .. 1.0
  hoverRipples: boolean;
  regions: PortraitRegions;
}

export interface AnimationSettings {
  enabled: boolean;
  speed: number; // global speed multiplier 0.2 .. 3.0
  intensity: number; // global intensity multiplier 0.1 .. 2.0
  loop: boolean;
  respectReducedMotion: boolean;
  effects: Record<AnimationEffectId, AnimationEffectConfig>;
  livingPortrait?: LivingPortraitConfig;
}

export interface Preset {
  id: string;
  name: string;
  description: string;
  category: 'built-in' | 'custom';
  editorSettings: Partial<EditorSettings>;
  animationSettings?: Partial<AnimationSettings>;
  createdAt?: string;
}

export interface Project {
  id: string;
  ownerId: string; // 'guest' or firebase uid
  name: string;
  createdAt: string;
  updatedAt: string;
  favorite: boolean;
  syncedToCloud?: boolean;
  sourceImageDataUrl?: string; // Stored locally in IndexedDB; optional small preview in cloud
  thumbnailDataUrl?: string; // Compressed ASCII preview thumbnail
  imageMetadata: ImageMetadata;
  editorSettings: EditorSettings;
  animationSettings: AnimationSettings;
  presetId: string | null;
}

export interface UserPreferences {
  theme: 'dark' | 'light';
  renderQuality: RenderQuality;
  autosave: boolean;
  defaultExportFormat: ExportFormat;
  defaultExportScale: number;
  reduceMotion: boolean;
  showGridGuides: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  createdAt: string;
  preferences: UserPreferences;
}

export type ExportFormat = 'png' | 'jpeg' | 'svg' | 'txt' | 'html' | 'gif' | 'webm';

export interface ExportOptions {
  format: ExportFormat;
  scale: number; // 1, 2, 3
  customWidth?: number;
  customHeight?: number;
  useCustomDimensions: boolean;
  quality: number; // 0.5 .. 1.0
  transparentBackground: boolean;
  durationSec: number; // 1 .. 8 for GIF/WebM
  fps: number; // 10 .. 30
  filename: string;
}

export interface AsciiGrid {
  cols: number;
  rows: number;
  chars: string[]; // length = cols * rows
  colors: string[]; // hex/rgb color per cell, length = cols * rows
  luminances: Float32Array; // 0..1 normalized brightness per cell
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
  sourceWidth: number;
  sourceHeight: number;
}

export type AppView =
  | 'landing'
  | 'upload'
  | 'editor'
  | 'projects'
  | 'presets'
  | 'account';
