import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  ArrowRight,
  Upload,
  Play,
  RotateCcw,
  Layers,
  Code2,
  Shuffle,
} from 'lucide-react';
import {
  SAMPLE_ARTWORKS,
  DEFAULT_EDITOR_SETTINGS,
  DEFAULT_ANIMATION_SETTINGS,
  DEFAULT_CROP,
  REVEAL_MODE_META,
  REVEAL_CATEGORIES,
  ALL_REVEAL_MODES,
} from '../constants/presets';
import {
  AsciiEngineService,
  loadImageElement,
  buildTransformedSourceCanvas,
} from '../engine/asciiProcessor';
import {
  renderAsciiFrame,
  computeAsciiDimensions,
  getRevealProgress,
} from '../engine/animationEngine';
import { detectPortraitRegions } from '../engine/portraitRegionDetector';
import type {
  AsciiGrid,
  AnimationSettings,
  RevealAnimationMode,
  RevealCategory,
} from '../types/models';

interface LandingPageProps {
  onStart: () => void;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
}

const HERO_EDITOR_SETTINGS = {
  ...DEFAULT_EDITOR_SETTINGS,
  resolution: 112,
  charSize: 9,
  letterSpacing: -0.15,
  lineHeight: 0.88,
  faceClarityBoost: 76,
  colorBacking: 0.44,
};

export const LandingPage: React.FC<LandingPageProps> = ({ onStart, onOpenAuth }) => {
  const { continueAsGuest, loadSampleArtwork, user } = useAuth();
  const [loadingSample, setLoadingSample] = useState<string | null>(null);
  const [heroGrid, setHeroGrid] = useState<AsciiGrid | null>(null);
  const [heroAnim, setHeroAnim] = useState<AnimationSettings>(DEFAULT_ANIMATION_SETTINGS);
  const [heroRevealMode, setHeroRevealMode] = useState<RevealAnimationMode>('organic-burst');
  const [heroCategory, setHeroCategory] = useState<RevealCategory>('all');

  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroPctSpanRef = useRef<HTMLSpanElement | null>(null);
  const heroStartTimeRef = useRef<number>(performance.now());
  const lastHeroPctRef = useRef<number>(-1);
  const lastHeroModeRef = useRef<RevealAnimationMode>('organic-burst');
  const heroPointerRef = useRef<{
    active: boolean;
    x: number;
    y: number;
    ripples: { x: number; y: number; bornAt: number }[];
  }>({ active: false, x: 0.5, y: 0.5, ripples: [] });

  // Load live interactive Living ASCII Portrait on the Hero canvas asynchronously via Web Worker
  useEffect(() => {
    let cancelled = false;
    const heroSample = SAMPLE_ARTWORKS[0];
    if (!heroSample) return;

    const workerEngine = new AsciiEngineService();
    const timer = window.setTimeout(() => {
      loadImageElement(heroSample.imageUrl)
        .then((img) => {
          if (cancelled) return;
          const srcCanvas = buildTransformedSourceCanvas(img, DEFAULT_CROP, 480);
          return workerEngine.convertCanvas(srcCanvas, HERO_EDITOR_SETTINGS, 'medium');
        })
        .then((converted) => {
          if (cancelled || !converted) return;
          const detectedRegions = detectPortraitRegions(converted);
          setHeroGrid(converted);
          setHeroAnim({
            ...DEFAULT_ANIMATION_SETTINGS,
            livingPortrait: {
              ...DEFAULT_ANIMATION_SETTINGS.livingPortrait!,
              enabled: true,
              revealMode: 'organic-burst',
              revealDuration: 2.4,
              windSpeed: 1.45,
              loopReveal: true,
              autoCycleReveals: true,
              regions: detectedRegions,
            },
          });
          heroStartTimeRef.current = performance.now();
        })
        .catch(() => {
          // silent fallback
        });
    }, 30);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      workerEngine.dispose();
    };
  }, []);

  const heroAnimRef = useRef<AnimationSettings>(heroAnim);
  heroAnimRef.current = heroAnim;

  // Run live 60fps Living ASCII Portrait animation in the hero showcase without React re-renders
  useEffect(() => {
    const canvas = heroCanvasRef.current;
    if (!canvas || !heroGrid) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dims = computeAsciiDimensions(heroGrid, HERO_EDITOR_SETTINGS, 1);
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }

    let frameId = 0;
    let lastPctTick = 0;
    const step = (now: number) => {
      const elapsedSec = (now - heroStartTimeRef.current) / 1000;
      const currentAnim = heroAnimRef.current;
      renderAsciiFrame(ctx, heroGrid, HERO_EDITOR_SETTINGS, currentAnim, elapsedSec, {
        pointer: heroPointerRef.current,
        scale: 1,
      });
      if (now - lastPctTick > 150 && currentAnim.livingPortrait) {
        lastPctTick = now;
        const rev = getRevealProgress(elapsedSec, currentAnim.livingPortrait);
        const nextPct = Math.round(rev.progress * 100);
        if (lastHeroPctRef.current !== nextPct) {
          lastHeroPctRef.current = nextPct;
          if (heroPctSpanRef.current) {
            heroPctSpanRef.current.textContent = nextPct < 100 ? `${nextPct}%` : 'Replay';
          }
        }
        if (lastHeroModeRef.current !== rev.activeMode) {
          lastHeroModeRef.current = rev.activeMode;
          setHeroRevealMode(rev.activeMode);
        }
      }
      frameId = requestAnimationFrame(step);
    };
    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [heroGrid]);

  const handleSelectHeroReveal = (mode: RevealAnimationMode) => {
    setHeroRevealMode(mode);
    lastHeroModeRef.current = mode;
    setHeroAnim((prev) => ({
      ...prev,
      livingPortrait: {
        ...prev.livingPortrait!,
        revealMode: mode,
        autoCycleReveals: false,
      },
    }));
    heroStartTimeRef.current = performance.now();
    lastHeroPctRef.current = 0;
    if (heroPctSpanRef.current) {
      heroPctSpanRef.current.textContent = '0%';
    }
  };

  const handleShuffleHeroReveal = () => {
    const pool = ALL_REVEAL_MODES.filter((m) => m !== heroRevealMode);
    const next = pool[Math.floor(Math.random() * pool.length)] || 'organic-burst';
    handleSelectHeroReveal(next);
  };

  const filteredHeroModes =
    heroCategory === 'all'
      ? ALL_REVEAL_MODES
      : ALL_REVEAL_MODES.filter((m) => REVEAL_MODE_META[m].category === heroCategory);

  const handleSampleClick = async (sampleId: string) => {
    if (!user) {
      continueAsGuest();
    }
    setLoadingSample(sampleId);
    try {
      await loadSampleArtwork(sampleId);
      onStart();
    } finally {
      setLoadingSample(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#040406] dark:text-slate-100 selection:bg-blue-500/30 selection:text-blue-200">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 glass-surface border-b border-slate-200/80 dark:border-slate-800/80 px-6 py-4 flex items-center justify-between gap-8">
        <a
          href="#top"
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          ASCII STUDIO
        </a>

        <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300">
          <a
            href="#living-showcase"
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Living Portrait
          </a>
          <a
            href="#gallery"
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Portraits
          </a>
          <a
            href="#features"
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Capabilities
          </a>
          <button
            onClick={() => onOpenAuth('signin')}
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Account
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => handleSampleClick('sample-living-smile')}
            className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-700 transition whitespace-nowrap shrink-0"
          >
            Open Living Studio <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Split-Screen Hero with Live Interactive Living ASCII Portrait Canvas */}
      <section
        id="living-showcase"
        className="relative overflow-hidden py-14 md:py-20 px-6 studio-ambient"
      >
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left Column: Editorial Hierarchy & CTAs */}
          <div className="lg:col-span-6 text-left space-y-6">
            <div className="text-xs font-semibold tracking-wide text-blue-600 dark:text-blue-400">
              Ultra-Clear Facial Recognition · 20 Cinematic & Dreamy Reveal Animations
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
              Living ASCII Portraits That{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-500 via-cyan-400 to-violet-500">
                Look Unmistakably Real
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              Upload any portrait photo and watch 200-column full-color ASCII characters with smooth color cell backing assemble through 20 Cinematic, Dreamy, Physics, and Digital reveal animations—settling into a crystal-clear face that blinks and sways in the wind.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <button
                onClick={() => handleSampleClick('sample-living-smile')}
                className="flex items-center gap-2.5 rounded-2xl bg-blue-600 px-7 py-4 text-sm font-semibold text-white shadow-xl shadow-blue-500/30 hover:bg-blue-700 transition whitespace-nowrap"
              >
                <Play className="w-4 h-4" /> Launch Living Portrait
              </button>
              <button
                onClick={() => {
                  if (!user) continueAsGuest();
                  onStart();
                }}
                className="flex items-center gap-2.5 rounded-2xl glass-surface px-7 py-4 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition whitespace-nowrap"
              >
                <Upload className="w-4 h-4 text-blue-500" /> Upload Custom Photo
              </button>
            </div>

            <div className="pt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>20 Reveal Animations</span>
              <span aria-hidden="true">·</span>
              <span>200-Col Photo-Clear Likeness</span>
              <span aria-hidden="true">·</span>
              <span>Natural Eye Blinking & Hair Wind</span>
              <span aria-hidden="true">·</span>
              <span>HTML/JS & WebM Export</span>
            </div>
          </div>

          {/* Right Column: Live Interactive Living ASCII Portrait Canvas with 20-Reveal Switcher */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl bg-[#040406] p-4 sm:p-5 shadow-2xl border border-slate-800 relative space-y-2.5">
              {/* Top Row: Category Filter + Shuffle + Replay */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800">
                  {REVEAL_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setHeroCategory(cat.id)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold transition whitespace-nowrap shrink-0 ${
                        heroCategory === cat.id
                          ? 'bg-slate-800 text-cyan-400 border border-cyan-500/30'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleShuffleHeroReveal}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-xs font-semibold text-white transition whitespace-nowrap shrink-0"
                    title="Shuffle across all 20 reveal animations"
                  >
                    <Shuffle className="w-3 h-3" /> Shuffle
                  </button>
                  <button
                    onClick={() => {
                      heroStartTimeRef.current = performance.now();
                      lastHeroPctRef.current = 0;
                      if (heroPctSpanRef.current) {
                        heroPctSpanRef.current.textContent = '0%';
                      }
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span ref={heroPctSpanRef}>Replay</span>
                  </button>
                </div>
              </div>

              {/* Second Row: 20 Reveal Mode Pills */}
              <div className="flex items-center gap-1 bg-slate-950/90 p-1 rounded-xl border border-slate-800/80 overflow-x-auto studio-scroll">
                {filteredHeroModes.map((rm) => (
                  <button
                    key={rm}
                    onClick={() => handleSelectHeroReveal(rm)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                      heroRevealMode === rm
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {REVEAL_MODE_META[rm].shortLabel}
                  </button>
                ))}
              </div>

              <div
                className="w-full aspect-[4/5] rounded-2xl bg-[#040406] overflow-hidden flex items-center justify-center cursor-crosshair"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  heroPointerRef.current.active = true;
                  heroPointerRef.current.x = (e.clientX - rect.left) / rect.width;
                  heroPointerRef.current.y = (e.clientY - rect.top) / rect.height;
                }}
                onMouseLeave={() => {
                  heroPointerRef.current.active = false;
                }}
              >
                <canvas
                  ref={heroCanvasRef}
                  className="max-w-full max-h-full w-auto h-auto object-contain"
                />
              </div>

              <div className="px-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  Reveal: {REVEAL_MODE_META[heroRevealMode].label} ({REVEAL_MODE_META[heroRevealMode].category})
                </span>
                <button
                  onClick={() => handleSampleClick('sample-living-smile')}
                  className="text-blue-400 font-semibold hover:underline"
                >
                  Open in Full Studio →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Curated Living Portraits Gallery Section */}
      <section
        id="gallery"
        className="py-20 px-6 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-12 gap-4">
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Curated Living Portraits
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Select any portrait to trigger its reveal burst and customize eye blink and hair wind regions.
              </p>
            </div>
            <button
              onClick={() => {
                if (!user) continueAsGuest();
                onStart();
              }}
              className="flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition whitespace-nowrap self-start sm:self-auto"
            >
              <Upload className="w-4 h-4" /> Upload Your Own Portrait
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {SAMPLE_ARTWORKS.map((sample) => (
              <div
                key={sample.id}
                onClick={() => handleSampleClick(sample.id)}
                className="group rounded-2xl glass-panel p-4 cursor-pointer hover:border-blue-500/50 transition-all duration-200 hover:-translate-y-1 shadow-lg"
              >
                <div
                  className={`relative overflow-hidden rounded-xl bg-slate-900 mb-4 ${sample.aspectClass}`}
                >
                  <img
                    src={sample.imageUrl}
                    alt={sample.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300 opacity-90 group-hover:opacity-100"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition flex items-end p-4">
                    <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                      {loadingSample === sample.id ? 'Loading Portrait...' : 'Animate in Studio'}
                      <ArrowRight className="w-3.5 h-3.5 text-blue-400" />
                    </span>
                  </div>
                </div>
                <h3 className="font-semibold text-slate-900 dark:text-white text-base">
                  {sample.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{sample.subtitle}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capabilities Section */}
      <section
        id="features"
        className="py-20 px-6 bg-slate-100/50 dark:bg-[#07090E] border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="max-w-6xl mx-auto">
          <div className="max-w-2xl mb-12">
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Procedural Portrait Architecture
            </h2>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
              Engineered for lifelike ASCII character motion, auto landmark detection, and zero-dependency code export.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="rounded-3xl glass-panel p-8">
              <div className="w-11 h-11 rounded-2xl bg-blue-500/10 text-blue-500 flex items-center justify-center mb-5">
                <Play className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                01. 5 Reveal Animations & Micro-Motion
              </h3>
              <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Choose from Organic Seed Burst (video style), Radial Shockwave, Matrix Cascade, Vortex Swarm, or Laser Scan—followed by natural eye blinking and hair wind.
              </p>
            </div>

            <div className="rounded-3xl glass-panel p-8">
              <div className="w-11 h-11 rounded-2xl bg-violet-500/10 text-violet-400 flex items-center justify-center mb-5">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                02. Auto Landmark & Region Overlays
              </h3>
              <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Automatically detects left eye, right eye, hair crown, and face center on uploaded portraits, with draggable on-canvas region markers for custom poses.
              </p>
            </div>

            <div className="rounded-3xl glass-panel p-8">
              <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 text-cyan-400 flex items-center justify-center mb-5">
                <Code2 className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                03. Standalone HTML/JS & Video Export
              </h3>
              <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Export a self-contained HTML+JS file with the procedural reveal, blinkCurve, and hairWind functions, or record a 30fps WebM video loop directly from the canvas.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 py-10 px-6 text-xs text-slate-500 dark:text-slate-400">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
            <span>ASCII STUDIO</span>
            <span aria-hidden="true">·</span>
            <span className="font-normal text-slate-500">Living ASCII Portrait Platform</span>
          </div>
          <div className="flex items-center gap-6">
            <button onClick={() => handleSampleClick('sample-living-smile')} className="hover:underline">
              Living Portrait Demo
            </button>
            <button onClick={onStart} className="hover:underline">
              Upload Photo
            </button>
            <button onClick={() => onOpenAuth('signin')} className="hover:underline">
              Account
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
