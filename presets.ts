import type {
  AnimationEffectConfig,
  AnimationEffectId,
  AnimationSettings,
  AsciiMode,
  CropTransform,
  EditorSettings,
  LivingPortraitConfig,
  Preset,
  RevealAnimationMode,
  RevealCategory,
  UserPreferences,
} from '../types/models';
import { DEFAULT_PORTRAIT_REGIONS } from '../engine/portraitRegionDetector';

export interface RevealModeDefinition {
  label: string;
  shortLabel: string;
  category: Exclude<RevealCategory, 'all'>;
  description: string;
}

export const REVEAL_CATEGORIES: { id: RevealCategory; label: string; count: number }[] = [
  { id: 'all', label: 'All (20)', count: 20 },
  { id: 'cinematic', label: 'Cinematic', count: 5 },
  { id: 'dreamy', label: 'Dreamy', count: 5 },
  { id: 'physics', label: 'Physics', count: 5 },
  { id: 'digital', label: 'Digital', count: 5 },
];

export const REVEAL_MODE_META: Record<RevealAnimationMode, RevealModeDefinition> = {
  // Cinematic (5)
  'cinematic-curtain': {
    label: 'Velvet Stage Curtain',
    shortLabel: 'Stage Curtain',
    category: 'cinematic',
    description:
      'Dual theater curtains part from the center with warm amber footlight glow and soft particle trails.',
  },
  'iris-aperture': {
    label: 'Cinema Lens Aperture',
    shortLabel: 'Iris Aperture',
    category: 'cinematic',
    description:
      'A classic 8-blade cinema iris spirals open from the eyes outward with golden rim illumination.',
  },
  'spotlight-sweep': {
    label: 'Noir Stage Spotlight',
    shortLabel: 'Spotlight',
    category: 'cinematic',
    description:
      'A roaming theatrical spotlight sweeps across the dark stage, locking facial features in its luminous cone.',
  },
  'film-burn': {
    label: '35mm Analog Film Burn',
    shortLabel: 'Film Burn',
    category: 'cinematic',
    description:
      'Warm celluloid amber and crimson light-leak waves develop the portrait like vintage cinema stock.',
  },
  'anamorphic-flare': {
    label: 'Anamorphic Cinema Flare',
    shortLabel: 'Anamorphic',
    category: 'cinematic',
    description:
      'A horizontal cyan-gold anamorphic lens streak ignites across the eyes and expands vertically.',
  },

  // Dreamy (5)
  'starlight-dust': {
    label: 'Starlight Fairy Dust',
    shortLabel: 'Starlight',
    category: 'dreamy',
    description:
      'Twinkling celestial stardust drifts and swirls down, crystallizing gently into lifelike portrait details.',
  },
  'golden-bokeh': {
    label: 'Golden Hour Bokeh',
    shortLabel: 'Golden Bokeh',
    category: 'dreamy',
    description:
      'Soft out-of-focus warm light orbs float upward and condense into razor-sharp facial contours.',
  },
  'sakura-drift': {
    label: 'Sakura Petal Breeze',
    shortLabel: 'Sakura Drift',
    category: 'dreamy',
    description:
      'Delicate rose-gold petals sweep diagonally on a spring breeze, unveiling the portrait in their wake.',
  },
  'silk-mist': {
    label: 'Dreamy Silk Mist',
    shortLabel: 'Silk Mist',
    category: 'dreamy',
    description:
      'Layered gossamer clouds part softly from the face outward with dreamy pearlescent glow.',
  },
  'aurora-veil': {
    label: 'Ethereal Aurora Veil',
    shortLabel: 'Aurora Veil',
    category: 'dreamy',
    description:
      'Ribbons of emerald, violet, and cyan northern lights ripple across the canvas and settle into true color.',
  },

  // Physics (5)
  'organic-burst': {
    label: 'Organic Seed Burst (Video Style)',
    shortLabel: 'Seed Burst',
    category: 'physics',
    description:
      'Random center seed bubbles expand outward through raw flickering static until the portrait locks in.',
  },
  'radial-shockwave': {
    label: 'Radial Shockwave Ring',
    shortLabel: 'Shockwave',
    category: 'physics',
    description:
      'High-energy circular shockwave expands from the face center with luminous ring refraction.',
  },
  'pixel-swarm': {
    label: 'Magnetic Vortex Swarm',
    shortLabel: 'Vortex Swarm',
    category: 'physics',
    description:
      'Scattered ASCII particles swirl inward along spiral trajectories and snap into crystal-clear formation.',
  },
  'constellation-net': {
    label: 'Star Constellation Weave',
    shortLabel: 'Constellation',
    category: 'physics',
    description:
      'Luminous anchor stars ignite first and weave a geometric lattice that fills in the portrait.',
  },
  'liquid-ripple': {
    label: 'Liquid Mercury Drop',
    shortLabel: 'Liquid Ripple',
    category: 'physics',
    description:
      'Concentric harmonic water ripples undulate from the center and calm into a mirror-clear portrait.',
  },

  // Digital (5)
  'matrix-rain': {
    label: 'Matrix Cascade Reveal',
    shortLabel: 'Matrix Rain',
    category: 'digital',
    description:
      'Digital character streams rain from above, depositing true-color portrait glyphs in their wake.',
  },
  'scanline-materialize': {
    label: 'Laser Scan Materializer',
    shortLabel: 'Laser Scan',
    category: 'digital',
    description:
      'Sweeping horizontal optical beam decodes scrambled static into crisp full-color ASCII.',
  },
  'glitch-decode': {
    label: 'Quantum Cipher Decode',
    shortLabel: 'Cipher Decode',
    category: 'digital',
    description:
      'High-speed RGB cybernetic blocks decrypt row-by-row from encrypted hex noise into clear features.',
  },
  'kaleidoscope-spin': {
    label: 'Prismatic Kaleidoscope',
    shortLabel: 'Kaleidoscope',
    category: 'digital',
    description:
      'Mirrored geometric wedges rotate and unfold in symmetry before locking into the true portrait.',
  },
  'typewriter-print': {
    label: 'High-Speed Terminal Print',
    shortLabel: 'Typewriter',
    category: 'digital',
    description:
      'Rapid CRT cursor sweeps across rows with a glowing print head, typing the portrait at lightning speed.',
  },
};

export const ALL_REVEAL_MODES: RevealAnimationMode[] = Object.keys(
  REVEAL_MODE_META
) as RevealAnimationMode[];

export const MODE_RAMPS: Record<AsciiMode, string> = {
  classic: ' .:-=+*#%@',
  detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  color: ' .,:;i1tfLCG08@%',
  gradient: ' .:-=+*#%@',
  terminal: ' .:-=+*#%@01',
  inverted: '@%#*+=-:. ',
  minimal: ' .-+*#',
  custom: ' .:-=+*#%@',
};

export const MODE_META: Record<AsciiMode, { label: string; summary: string }> = {
  classic: { label: 'Classic', summary: 'Balanced 10-tone studio monochrome ramp' },
  detailed: { label: 'Detailed', summary: '70-glyph fine tonal micro-shading' },
  color: { label: 'Color', summary: 'Ultra-clear full-color RGB with smooth cell backing' },
  gradient: { label: 'Gradient', summary: 'Directional electric color sweep' },
  terminal: { label: 'Terminal', summary: 'Phosphor CRT monochrome matrix' },
  inverted: { label: 'Inverted', summary: 'Reversed luminance ink-on-paper' },
  minimal: { label: 'Minimal', summary: 'Sparse geometric high-contrast marks' },
  custom: { label: 'Custom', summary: 'Define your own character ramp' },
};

export const DEFAULT_CROP: CropTransform = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  rotation: 0,
  flipX: false,
  flipY: false,
  aspectRatio: 'original',
};

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  mode: 'color',
  characterRamp: MODE_RAMPS.color,
  density: 1.24,
  resolution: 132,
  charSize: 9,
  letterSpacing: -0.15,
  lineHeight: 0.88,
  brightness: 8,
  contrast: 22,
  gamma: 0.96,
  sharpness: 54,
  saturation: 128,
  faceClarityBoost: 76,
  colorBacking: 0.44,
  removeBackground: false,
  bgRemovalMode: 'auto-portrait',
  bgRemovalThreshold: 52,
  bgRemovalFeather: 35,
  invert: false,
  foregroundColor: '#F8FAFC',
  backgroundColor: '#040406',
  gradientStartColor: '#38BDF8',
  gradientEndColor: '#8B5CF6',
  gradientAngle: 135,
  fontFamily: 'JetBrains Mono',
  transparentBackground: false,
};

function makeEffect(
  enabled = false,
  speed = 1.0,
  intensity = 0.5,
  direction: AnimationEffectConfig['direction'] = 'horizontal'
): AnimationEffectConfig {
  return { enabled, speed, intensity, direction };
}

export const DEFAULT_LIVING_PORTRAIT_CONFIG: LivingPortraitConfig = {
  enabled: true,
  revealMode: 'organic-burst',
  revealDuration: 2.4,
  loopReveal: false,
  autoCycleReveals: false,
  blinkInterval: 3.1,
  windSpeed: 1.45,
  staticIntensity: 0.42,
  breathingIntensity: 0.38,
  hoverRipples: true,
  regions: { ...DEFAULT_PORTRAIT_REGIONS },
};

export const DEFAULT_ANIMATION_SETTINGS: AnimationSettings = {
  enabled: true,
  speed: 1.0,
  intensity: 1.0,
  loop: true,
  respectReducedMotion: false,
  livingPortrait: { ...DEFAULT_LIVING_PORTRAIT_CONFIG },
  effects: {
    wave: makeEffect(false, 1.0, 0.45, 'horizontal'),
    glitch: makeEffect(false, 1.1, 0.35, 'horizontal'),
    particles: makeEffect(false, 0.9, 0.4, 'vertical'),
    shimmer: makeEffect(false, 0.8, 0.45, 'diagonal'),
    scanline: makeEffect(false, 0.75, 0.55, 'vertical'),
    breathing: makeEffect(false, 0.7, 0.4, 'radial'),
    noise: makeEffect(false, 1.0, 0.3, 'horizontal'),
    rgbSplit: makeEffect(false, 1.0, 0.4, 'horizontal'),
    mouseFollow: makeEffect(false, 1.0, 0.55, 'radial'),
    interactiveCursor: makeEffect(true, 1.0, 0.65, 'radial'),
  },
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'dark',
  renderQuality: 'high',
  autosave: true,
  defaultExportFormat: 'html',
  defaultExportScale: 2,
  reduceMotion: false,
  showGridGuides: false,
};

export const ANIMATION_EFFECT_META: Record<
  AnimationEffectId,
  { label: string; description: string; supportsDirection: boolean }
> = {
  wave: {
    label: 'Wave Motion',
    description: 'Smooth harmonic character displacement across rows and columns',
    supportsDirection: true,
  },
  glitch: {
    label: 'Signal Glitch',
    description: 'Intermittent scanline row offsets and transient glyph shifts',
    supportsDirection: false,
  },
  particles: {
    label: 'Luminous Particles',
    description: 'Drifting micro-sparks emitted from bright character highlights',
    supportsDirection: true,
  },
  shimmer: {
    label: 'Specular Shimmer',
    description: 'Traveling metallic highlight sweep across dense glyphs',
    supportsDirection: true,
  },
  scanline: {
    label: 'Scanning Light',
    description: 'Focused illumination beam sweeping continuously across the frame',
    supportsDirection: true,
  },
  breathing: {
    label: 'Breathing Pulse',
    description: 'Organic radial scale and luminance cadence',
    supportsDirection: false,
  },
  noise: {
    label: 'Noise Distortion',
    description: 'Procedural spatial jitter and subtle character modulation',
    supportsDirection: false,
  },
  rgbSplit: {
    label: 'RGB Displacement',
    description: 'Chromatic separation of red, green, and cyan character channels',
    supportsDirection: true,
  },
  mouseFollow: {
    label: 'Mouse Magnetic Field',
    description: 'Glyphs subtly gravitate and bend toward your pointer or finger',
    supportsDirection: false,
  },
  interactiveCursor: {
    label: 'Cursor Hover Ripples',
    description: 'Luminous aura and radial character disturbance on pointer contact',
    supportsDirection: false,
  },
};

export const BUILT_IN_PRESETS: Preset[] = [
  {
    id: 'preset-living-ascii-portrait',
    name: 'Living ASCII Portrait (Ultra-Smooth 60FPS)',
    description:
      'High-clarity 132-column full-color ASCII with smooth cell backing for instant facial recognition, 20 cinematic & dreamy reveals, natural periodic eye blinking, and flowing hair wind.',
    category: 'built-in',
    editorSettings: {
      mode: 'color',
      characterRamp: MODE_RAMPS.color,
      density: 1.24,
      resolution: 132,
      charSize: 9,
      letterSpacing: -0.15,
      lineHeight: 0.88,
      brightness: 8,
      contrast: 22,
      gamma: 0.96,
      sharpness: 54,
      saturation: 128,
      faceClarityBoost: 76,
      colorBacking: 0.44,
      invert: false,
      foregroundColor: '#F8FAFC',
      backgroundColor: '#040406',
    },
    animationSettings: {
      enabled: true,
      speed: 1.0,
      intensity: 1.0,
      livingPortrait: {
        ...DEFAULT_LIVING_PORTRAIT_CONFIG,
        enabled: true,
      },
      effects: {
        ...DEFAULT_ANIMATION_SETTINGS.effects,
        interactiveCursor: makeEffect(true, 1.0, 0.65, 'radial'),
      },
    },
  },
  {
    id: 'preset-cinematic-portrait',
    name: 'Cinematic Portrait',
    description: 'True-color editorial lighting preserving natural skin tones, eye blinks, and subtle hair shimmer at 140 columns.',
    category: 'built-in',
    editorSettings: {
      mode: 'color',
      characterRamp: MODE_RAMPS.color,
      resolution: 140,
      charSize: 8,
      letterSpacing: -0.15,
      lineHeight: 0.89,
      brightness: 8,
      contrast: 20,
      gamma: 0.98,
      sharpness: 48,
      saturation: 124,
      faceClarityBoost: 68,
      colorBacking: 0.4,
      invert: false,
      foregroundColor: '#E2E8F0',
      backgroundColor: '#050608',
    },
    animationSettings: {
      enabled: true,
      livingPortrait: {
        ...DEFAULT_LIVING_PORTRAIT_CONFIG,
        enabled: true,
        revealMode: 'iris-aperture',
        revealDuration: 2.3,
        windSpeed: 1.35,
        staticIntensity: 0.42,
      },
      effects: {
        ...DEFAULT_ANIMATION_SETTINGS.effects,
        interactiveCursor: makeEffect(true, 1.0, 0.6, 'radial'),
      },
    },
  },
  {
    id: 'preset-high-detail-portrait',
    name: 'High-Detail Portrait',
    description: 'Dense 70-character micro-shading at 156 columns for archival monochrome portrait fidelity.',
    category: 'built-in',
    editorSettings: {
      mode: 'detailed',
      characterRamp: MODE_RAMPS.detailed,
      resolution: 156,
      charSize: 8,
      letterSpacing: 0.2,
      lineHeight: 0.96,
      brightness: 4,
      contrast: 24,
      gamma: 0.98,
      sharpness: 32,
      saturation: 100,
      invert: false,
      foregroundColor: '#F8FAFC',
      backgroundColor: '#050608',
    },
    animationSettings: {
      enabled: true,
      livingPortrait: {
        ...DEFAULT_LIVING_PORTRAIT_CONFIG,
        enabled: true,
      },
    },
  },
  {
    id: 'preset-classic-monochrome',
    name: 'Classic Monochrome',
    description: 'Pure editorial silver-on-obsidian contrast with crisp tonal separation.',
    category: 'built-in',
    editorSettings: {
      mode: 'classic',
      characterRamp: MODE_RAMPS.classic,
      resolution: 112,
      charSize: 10,
      brightness: 5,
      contrast: 22,
      gamma: 1.0,
      sharpness: 20,
      saturation: 0,
      invert: false,
      foregroundColor: '#F1F5F9',
      backgroundColor: '#050608',
    },
  },
  {
    id: 'preset-matrix-green',
    name: 'Matrix Green',
    description: 'Deep phosphor emerald glyphs with binary accenting and CRT scan sweep.',
    category: 'built-in',
    editorSettings: {
      mode: 'terminal',
      characterRamp: ' .:-=+*01#%@',
      resolution: 108,
      charSize: 10,
      brightness: 4,
      contrast: 26,
      gamma: 0.95,
      sharpness: 25,
      saturation: 100,
      invert: false,
      foregroundColor: '#22C55E',
      backgroundColor: '#030A06',
    },
    animationSettings: {
      enabled: true,
      livingPortrait: {
        ...DEFAULT_LIVING_PORTRAIT_CONFIG,
        enabled: false,
      },
      effects: {
        ...DEFAULT_ANIMATION_SETTINGS.effects,
        scanline: makeEffect(true, 0.9, 0.6, 'vertical'),
        shimmer: makeEffect(true, 0.9, 0.45, 'vertical'),
      },
    },
  },
  {
    id: 'preset-cyberpunk',
    name: 'Cyberpunk',
    description: 'High-contrast electric cyan and violet spectrum with subtle RGB split.',
    category: 'built-in',
    editorSettings: {
      mode: 'gradient',
      characterRamp: MODE_RAMPS.color,
      resolution: 116,
      charSize: 10,
      brightness: 6,
      contrast: 30,
      gamma: 0.92,
      sharpness: 30,
      saturation: 145,
      invert: false,
      foregroundColor: '#38BDF8',
      backgroundColor: '#060714',
      gradientStartColor: '#22D3EE',
      gradientEndColor: '#A855F7',
      gradientAngle: 135,
    },
    animationSettings: {
      enabled: true,
      livingPortrait: {
        ...DEFAULT_LIVING_PORTRAIT_CONFIG,
        enabled: false,
      },
      effects: {
        ...DEFAULT_ANIMATION_SETTINGS.effects,
        rgbSplit: makeEffect(true, 1.0, 0.45, 'horizontal'),
        glitch: makeEffect(true, 0.85, 0.25, 'horizontal'),
      },
    },
  },
  {
    id: 'preset-neon-gradient',
    name: 'Neon Gradient',
    description: 'Electric cobalt to violet directional gradient with luminous wave drift.',
    category: 'built-in',
    editorSettings: {
      mode: 'gradient',
      characterRamp: MODE_RAMPS.classic,
      resolution: 120,
      charSize: 10,
      brightness: 8,
      contrast: 20,
      gamma: 1.05,
      sharpness: 18,
      saturation: 135,
      invert: false,
      foregroundColor: '#60A5FA',
      backgroundColor: '#090B14',
      gradientStartColor: '#3B82F6',
      gradientEndColor: '#22D3EE',
      gradientAngle: 45,
    },
    animationSettings: {
      enabled: true,
      livingPortrait: {
        ...DEFAULT_LIVING_PORTRAIT_CONFIG,
        enabled: false,
      },
      effects: {
        ...DEFAULT_ANIMATION_SETTINGS.effects,
        shimmer: makeEffect(true, 1.0, 0.6, 'diagonal'),
        wave: makeEffect(true, 0.75, 0.35, 'horizontal'),
      },
    },
  },
  {
    id: 'preset-retro-terminal',
    name: 'Retro Terminal',
    description: 'Warm amber monochrome monitor aesthetic with classic CRT scan beam.',
    category: 'built-in',
    editorSettings: {
      mode: 'terminal',
      characterRamp: MODE_RAMPS.terminal,
      resolution: 100,
      charSize: 11,
      brightness: 2,
      contrast: 22,
      gamma: 1.0,
      sharpness: 20,
      saturation: 100,
      invert: false,
      foregroundColor: '#F59E0B',
      backgroundColor: '#120C04',
    },
    animationSettings: {
      enabled: true,
      livingPortrait: {
        ...DEFAULT_LIVING_PORTRAIT_CONFIG,
        enabled: false,
      },
      effects: {
        ...DEFAULT_ANIMATION_SETTINGS.effects,
        scanline: makeEffect(true, 0.65, 0.5, 'vertical'),
        noise: makeEffect(true, 0.6, 0.2, 'horizontal'),
      },
    },
  },
];

export interface SampleArtwork {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  imageUrl: string;
  presetId: string;
  aspectClass: string;
}

export const SAMPLE_ARTWORKS: SampleArtwork[] = [
  {
    id: 'sample-living-smile',
    title: 'Living Studio Portrait',
    subtitle: 'Full-Color Living ASCII · 144 cols · Eye Blink & Hair Wind',
    category: 'Living Portrait',
    imageUrl: '/src/assets/images/living_portrait_studio_smile_1796366954820.jpg',
    presetId: 'preset-living-ascii-portrait',
    aspectClass: 'aspect-[3/4]',
  },
  {
    id: 'sample-living-golden',
    title: 'Golden Rim Living Portrait',
    subtitle: 'Full-Color Living ASCII · 144 cols · Radial Reveal',
    category: 'Living Portrait',
    imageUrl: '/src/assets/images/living_portrait_golden_hour_1796366956351.jpg',
    presetId: 'preset-living-ascii-portrait',
    aspectClass: 'aspect-[3/4]',
  },
  {
    id: 'sample-portrait',
    title: 'Editorial Chiaroscuro Portrait',
    subtitle: 'High-Detail Portrait · 156 cols · Micro-Motion',
    category: 'Portrait',
    imageUrl: '/src/assets/images/sample_portrait_editorial_1796287128942.jpg',
    presetId: 'preset-living-ascii-portrait',
    aspectClass: 'aspect-[3/4]',
  },
  {
    id: 'sample-sculpture',
    title: 'Carrara Marble Bust',
    subtitle: 'Classic Monochrome · 112 cols',
    category: 'Fine Art',
    imageUrl: '/src/assets/images/sample_classical_sculpture_1796287131178.jpg',
    presetId: 'preset-classic-monochrome',
    aspectClass: 'aspect-[3/4]',
  },
];

