import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Sliders,
  Play,
  Pause,
  RotateCcw,
  Download,
  FolderOpen,
  Settings,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  Sparkles,
  Check,
  Bookmark,
  Eye,
  Code2,
  Copy,
  Crosshair,
  Upload,
  Video,
  Repeat,
  Shuffle,
  Columns,
  Eraser,
  X,
} from 'lucide-react';
import type {
  AsciiGrid,
  AsciiMode,
  BgRemovalMode,
  ExportOptions,
  LivingPortraitConfig,
  PortraitRegions,
  Project,
  RevealAnimationMode,
  RevealCategory,
} from '../types/models';
import {
  MODE_RAMPS,
  MODE_META,
  BUILT_IN_PRESETS,
  ANIMATION_EFFECT_META,
  DEFAULT_LIVING_PORTRAIT_CONFIG,
  REVEAL_MODE_META,
  REVEAL_CATEGORIES,
  ALL_REVEAL_MODES,
  SAMPLE_ARTWORKS,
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
import {
  detectPortraitRegions,
  DEFAULT_PORTRAIT_REGIONS,
} from '../engine/portraitRegionDetector';
import {
  exportArtwork,
  triggerBlobDownload,
  generateLivingAsciiJsCode,
} from '../engine/exportEngine';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfessionalEditorProps {
  onBackToLanding: () => void;
  onOpenUpload: () => void;
  onOpenProjects: () => void;
  onOpenPresets: () => void;
  onOpenAccount: () => void;
}

type DragTarget = 'leftEye' | 'rightEye' | 'hair' | 'faceCenter' | null;

export const ProfessionalEditor: React.FC<ProfessionalEditorProps> = ({
  onBackToLanding,
  onOpenUpload,
  onOpenProjects,
  onOpenAccount,
}) => {
  const {
    activeProject,
    updateActiveProjectSettings,
    saveCurrentProject,
    loadSampleArtwork,
    setErrorModal,
    showToast,
  } = useAuth();

  const [grid, setGrid] = useState<AsciiGrid | null>(null);
  const [sourceCanvas, setSourceCanvas] = useState<HTMLCanvasElement | null>(null);
  const [loadingConversion, setLoadingConversion] = useState<boolean>(true);
  const [isPlayingAnimation, setIsPlayingAnimation] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'animation' | 'conversion' | 'presets' | 'export'>('animation');

  // Living Portrait Interactive Modes & 20-Reveal Browser State
  const [selectedCategory, setSelectedCategory] = useState<RevealCategory>('all');
  const [showRegionOverlay, setShowRegionOverlay] = useState<boolean>(false);
  const [draggingRegion, setDraggingRegion] = useState<DragTarget>(null);
  const [isFullscreenShowcase, setIsFullscreenShowcase] = useState<boolean>(false);
  const [showCodeModal, setShowCodeModal] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [activeCyclingMode, setActiveCyclingMode] = useState<RevealAnimationMode>('organic-burst');

  const revealBtnSpanRef = useRef<HTMLSpanElement | null>(null);
  const bottomBarPctSpanRef = useRef<HTMLSpanElement | null>(null);

  // Before / After Original Photo Comparison Overlay
  const [compareOriginalMode, setCompareOriginalMode] = useState<'off' | 'split' | 'full'>('off');
  const [compareSplitPos, setCompareSplitPos] = useState<number>(50); // 0..100%

  // Zoom state
  const [zoom, setZoom] = useState<number>(1.0);

  // Use a mutable ref for 60fps pointer interaction so mousemove never triggers React re-renders
  const pointerRef = useRef<{
    active: boolean;
    x: number;
    y: number;
    ripples: { x: number; y: number; bornAt: number }[];
  }>({ active: false, x: 0.5, y: 0.5, ripples: [] });

  // Export state
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<{ phase: string; percent: number } | null>(null);
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    format: 'html',
    scale: 2,
    useCustomDimensions: false,
    quality: 0.94,
    transparentBackground: false,
    durationSec: 6,
    fps: 24,
    filename: activeProject?.name || 'living-ascii-portrait',
  });

  const engineRef = useRef<AsciiEngineService | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(performance.now());
  const currentTimeRef = useRef<number>(0);
  const lastAutoDetectedProjectIdRef = useRef<string | null>(null);
  const lastReportedPctRef = useRef<number>(-1);
  const lastReportedModeRef = useRef<RevealAnimationMode>('organic-burst');

  // Initialize ASCII Engine Service
  useEffect(() => {
    engineRef.current = new AsciiEngineService();
    return () => {
      engineRef.current?.dispose();
    };
  }, []);

  // Sync filename when activeProject changes
  useEffect(() => {
    if (activeProject) {
      setExportOptions((prev) => ({
        ...prev,
        filename: activeProject.name || 'living-ascii-portrait',
      }));
    }
  }, [activeProject?.id]);

  // Load and transform source image when activeProject changes
  useEffect(() => {
    if (!activeProject || !activeProject.sourceImageDataUrl) return;
    let isCancelled = false;

    loadImageElement(activeProject.sourceImageDataUrl)
      .then((img) => {
        if (isCancelled) return;
        const canvas = buildTransformedSourceCanvas(img, activeProject.imageMetadata.crop, 680);
        setSourceCanvas(canvas);
      })
      .catch((err) => {
        console.error('Failed to load active project image:', err);
      });

    return () => {
      isCancelled = true;
    };
  }, [activeProject?.sourceImageDataUrl, activeProject?.imageMetadata]);

  const activeProjectRef = useRef<Project | null>(activeProject);
  activeProjectRef.current = activeProject;
  const isPlayingRef = useRef<boolean>(isPlayingAnimation);
  isPlayingRef.current = isPlayingAnimation;
  const zoomRef = useRef<number>(zoom);
  zoomRef.current = zoom;

  const es = activeProject?.editorSettings;
  const conversionSignature = es
    ? [
        es.mode,
        es.characterRamp,
        es.density,
        es.resolution,
        es.brightness,
        es.contrast,
        es.gamma,
        es.sharpness,
        es.saturation,
        es.faceClarityBoost ?? 76,
        Boolean(es.removeBackground),
        es.bgRemovalMode ?? 'auto-portrait',
        es.bgRemovalThreshold ?? 52,
        es.bgRemovalFeather ?? 35,
        es.invert,
        es.foregroundColor,
        es.gradientStartColor,
        es.gradientEndColor,
        es.gradientAngle,
      ].join('|')
    : '';

  // Convert source canvas ONLY when pixel-sampling settings actually change
  useEffect(() => {
    const proj = activeProjectRef.current;
    if (!sourceCanvas || !proj || !engineRef.current) return;
    let isStale = false;
    const isNewProject = lastAutoDetectedProjectIdRef.current !== proj.id;
    setLoadingConversion(true);

    const runConversion = () => {
      const currentProj = activeProjectRef.current;
      if (!currentProj || !engineRef.current || isStale) return;

      engineRef.current
        .convertCanvas(sourceCanvas, currentProj.editorSettings, 'high')
        .then((res) => {
          if (!isStale) {
            setGrid(res);
            setLoadingConversion(false);

            if (isNewProject) {
              lastAutoDetectedProjectIdRef.current = currentProj.id;
              const detected = detectPortraitRegions(res);
              const currentLiving = {
                ...DEFAULT_LIVING_PORTRAIT_CONFIG,
                ...(currentProj.animationSettings.livingPortrait ?? {}),
              };
              updateActiveProjectSettings(
                {},
                {
                  ...currentProj.animationSettings,
                  livingPortrait: {
                    ...currentLiving,
                    regions: detected,
                  },
                }
              );
              startTimeRef.current = performance.now();
            }
          }
        })
        .catch((err) => {
          console.error('Conversion error:', err);
          if (!isStale) setLoadingConversion(false);
        });
    };

    const delayMs = isNewProject || !grid ? 0 : 40;
    const timerId = window.setTimeout(runConversion, delayMs);

    return () => {
      isStale = true;
      window.clearTimeout(timerId);
    };
  }, [sourceCanvas, activeProject?.id, conversionSignature]);

  // Resize canvas to crisp dimensions when grid or layout settings update
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !grid || !activeProject) return;
    const dims = computeAsciiDimensions(grid, activeProject.editorSettings, zoom);
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }
  }, [
    grid,
    activeProject?.editorSettings.charSize,
    activeProject?.editorSettings.letterSpacing,
    activeProject?.editorSettings.lineHeight,
    zoom,
  ]);

  // Continuous 60FPS animation render loop — reads latest project & zoom from mutable refs
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !grid) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let lastPctUpdate = 0;

    const renderLoop = (now: number) => {
      const proj = activeProjectRef.current;
      if (proj) {
        const elapsedSec = (now - startTimeRef.current) / 1000;
        currentTimeRef.current = elapsedSec;

        const animSettings = proj.animationSettings;
        const effectiveAnim = isPlayingRef.current
          ? animSettings
          : { ...animSettings, enabled: false };

        renderAsciiFrame(ctx, grid, proj.editorSettings, effectiveAnim, elapsedSec, {
          pointer: pointerRef.current,
          scale: zoomRef.current,
        });

        if (now - lastPctUpdate > 140) {
          lastPctUpdate = now;
          const lv = {
            ...DEFAULT_LIVING_PORTRAIT_CONFIG,
            ...(animSettings.livingPortrait ?? {}),
          };
          const rev = getRevealProgress(elapsedSec, lv);
          const nextPct = Math.round(rev.progress * 100);
          if (lastReportedPctRef.current !== nextPct) {
            lastReportedPctRef.current = nextPct;
            if (revealBtnSpanRef.current) {
              revealBtnSpanRef.current.textContent =
                nextPct < 100 ? `Revealing ${nextPct}%` : 'Replay Reveal';
            }
            if (bottomBarPctSpanRef.current) {
              bottomBarPctSpanRef.current.textContent = `${nextPct}%`;
            }
          }
          if (lastReportedModeRef.current !== rev.activeMode) {
            lastReportedModeRef.current = rev.activeMode;
            setActiveCyclingMode(rev.activeMode);
          }
        }
      }

      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [grid]);

  // Keyboard Escape handler for Fullscreen Showcase
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreenShowcase) {
        setIsFullscreenShowcase(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreenShowcase]);

  if (!activeProject) {
    return (
      <div className="min-h-screen bg-[#040406] text-white flex flex-col items-center justify-center p-6 text-center">
        <h2 className="text-2xl font-bold mb-3">No Active Portrait Selected</h2>
        <p className="text-slate-400 mb-8 max-w-md text-sm">
          Upload a portrait photo from your device or launch one of the curated Living ASCII Portraits below.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            onClick={onOpenUpload}
            className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition whitespace-nowrap"
          >
            Upload Custom Photo
          </button>
          <button
            onClick={() => loadSampleArtwork('sample-living-smile')}
            className="rounded-xl glass-surface px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition whitespace-nowrap"
          >
            Load Living Studio Portrait
          </button>
        </div>
      </div>
    );
  }

  const livingConfig: LivingPortraitConfig = {
    ...DEFAULT_LIVING_PORTRAIT_CONFIG,
    ...(activeProject.animationSettings.livingPortrait ?? {}),
  };
  const currentRevealMode: RevealAnimationMode = livingConfig.autoCycleReveals
    ? activeCyclingMode
    : livingConfig.revealMode || 'organic-burst';
  const regions: PortraitRegions = livingConfig.regions ?? DEFAULT_PORTRAIT_REGIONS;

  const filteredRevealModes: RevealAnimationMode[] =
    selectedCategory === 'all'
      ? ALL_REVEAL_MODES
      : ALL_REVEAL_MODES.filter((m) => REVEAL_MODE_META[m].category === selectedCategory);

  const handleEditorChange = (editorUpdate: Partial<Project['editorSettings']>) => {
    updateActiveProjectSettings(editorUpdate);
  };

  const handleAnimationChange = (animUpdate: Partial<Project['animationSettings']>) => {
    updateActiveProjectSettings(
      {},
      {
        ...activeProject.animationSettings,
        ...animUpdate,
      }
    );
  };

  const handleLivingChange = (livingUpdate: Partial<LivingPortraitConfig>) => {
    handleAnimationChange({
      enabled: true,
      livingPortrait: {
        ...livingConfig,
        ...livingUpdate,
      },
    });
  };

  const resetRevealLabels = () => {
    lastReportedPctRef.current = 0;
    if (revealBtnSpanRef.current) {
      revealBtnSpanRef.current.textContent = 'Revealing 0%';
    }
    if (bottomBarPctSpanRef.current) {
      bottomBarPctSpanRef.current.textContent = '0%';
    }
  };

  const handleSelectRevealMode = (mode: RevealAnimationMode) => {
    handleLivingChange({ enabled: true, revealMode: mode, autoCycleReveals: false });
    setActiveCyclingMode(mode);
    lastReportedModeRef.current = mode;
    startTimeRef.current = performance.now();
    setIsPlayingAnimation(true);
    resetRevealLabels();
  };

  const handleShuffleReveal = () => {
    const pool = ALL_REVEAL_MODES.filter((m) => m !== currentRevealMode);
    const next = pool[Math.floor(Math.random() * pool.length)] || 'organic-burst';
    handleSelectRevealMode(next);
    showToast(`Reveal: ${REVEAL_MODE_META[next].label}`);
  };

  const handleOptimizeFacialRecognition = () => {
    handleEditorChange({
      mode: 'color',
      characterRamp: MODE_RAMPS.color,
      resolution: 136,
      charSize: 9,
      letterSpacing: -0.15,
      lineHeight: 0.88,
      density: 1.24,
      brightness: 9,
      contrast: 22,
      sharpness: 56,
      saturation: 128,
      faceClarityBoost: 78,
      colorBacking: 0.44,
    });
    showToast('Applied 60FPS Ultra-Smooth Facial Recognition tuning.');
  };

  const handleRegionUpdate = (regionUpdate: Partial<PortraitRegions>) => {
    handleLivingChange({
      regions: {
        ...regions,
        ...regionUpdate,
        autoDetected: false,
      },
    });
  };

  const handleAutoDetectLandmarks = () => {
    if (!grid) return;
    const detected = detectPortraitRegions(grid);
    handleLivingChange({ regions: detected });
    showToast('Auto-detected eye and hair landmark regions.');
  };

  const handleReplayIntro = () => {
    startTimeRef.current = performance.now();
    setIsPlayingAnimation(true);
    resetRevealLabels();
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = BUILT_IN_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    updateActiveProjectSettings(preset.editorSettings, preset.animationSettings);
    startTimeRef.current = performance.now();
    resetRevealLabels();
  };

  const handleExportSubmit = async (overrideFormat?: ExportOptions['format']) => {
    if (!grid) return;
    const opts = overrideFormat ? { ...exportOptions, format: overrideFormat } : exportOptions;
    setExporting(true);
    setExportProgress({ phase: 'Initializing export...', percent: 10 });
    try {
      const result = await exportArtwork(
        grid,
        activeProject.editorSettings,
        activeProject.animationSettings,
        opts,
        currentTimeRef.current,
        (prog) => setExportProgress(prog)
      );
      triggerBlobDownload(result.blob, result.filename);
      setExporting(false);
      setExportProgress(null);
      showToast(`Exported ${result.filename} (${Math.round(result.sizeBytes / 1024)} KB)`);
    } catch (err: any) {
      setErrorModal('Export failed: ' + (err?.message || 'Unknown error'));
      setExporting(false);
      setExportProgress(null);
    }
  };

  const getCanvasNormalizedCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { nx: 0.5, ny: 0.5 };
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0.02, Math.min(0.98, (clientY - rect.top) / Math.max(1, rect.height)));
    return { nx: Number(nx.toFixed(3)), ny: Number(ny.toFixed(3)) };
  };

  const handleCanvasPointerMove = (clientX: number, clientY: number) => {
    const { nx, ny } = getCanvasNormalizedCoords(clientX, clientY);

    if (showRegionOverlay && draggingRegion) {
      if (draggingRegion === 'leftEye') {
        handleRegionUpdate({ leftEye: { ...regions.leftEye, x: nx, y: ny } });
      } else if (draggingRegion === 'rightEye') {
        handleRegionUpdate({ rightEye: { ...regions.rightEye, x: nx, y: ny } });
      } else if (draggingRegion === 'hair') {
        handleRegionUpdate({ hair: { ...regions.hair, x: nx, y: ny } });
      } else if (draggingRegion === 'faceCenter') {
        handleRegionUpdate({ faceCenter: { x: nx, y: ny } });
      }
      return;
    }

    pointerRef.current.active = true;
    pointerRef.current.x = nx;
    pointerRef.current.y = ny;
  };

  const generatedJsCode =
    showCodeModal && grid
      ? generateLivingAsciiJsCode(grid, activeProject.editorSettings, activeProject.animationSettings)
      : '';

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-50 dark:bg-[#040406] text-slate-900 dark:text-slate-100 selection:bg-blue-500/30">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      {!isFullscreenShowcase && (
        <header className="h-16 shrink-0 glass-surface border-b border-slate-200/80 dark:border-slate-800/80 px-6 flex items-center justify-between gap-8 z-30">
          {/* Zone 1: Brand wordmark */}
          <button
            onClick={onBackToLanding}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 hover:opacity-80 transition"
          >
            ASCII STUDIO
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300">
            <button
              onClick={onOpenUpload}
              className="hover:text-slate-900 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              Upload Photo
            </button>
            <button
              onClick={onOpenProjects}
              className="hover:text-slate-900 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              Projects
            </button>
            <button
              onClick={() => setShowCodeModal(true)}
              className="hover:text-slate-900 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              Animated JS Code
            </button>
            <button
              onClick={onOpenAccount}
              className="hover:text-slate-900 dark:hover:text-white transition whitespace-nowrap shrink-0"
            >
              Account
            </button>
          </nav>

          {/* Zone 3: 1 Primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setActiveTab('export')}
              className="flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-500/25 hover:bg-blue-700 transition whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" /> Export Portrait
            </button>
          </div>
        </header>
      )}

      {/* Main Studio Workspace Grid */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Rail Navigation (hidden in Fullscreen Showcase) */}
        {!isFullscreenShowcase && (
          <aside className="w-16 md:w-20 shrink-0 glass-surface border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col items-center py-6 gap-5 z-20">
            <button
              onClick={() => setActiveTab('animation')}
              className={`p-3 rounded-2xl transition flex flex-col items-center gap-1 ${
                activeTab === 'animation'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
              }`}
              title="Reveal & Living Motion"
            >
              <Sparkles className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">Living</span>
            </button>

            <button
              onClick={() => setActiveTab('conversion')}
              className={`p-3 rounded-2xl transition flex flex-col items-center gap-1 ${
                activeTab === 'conversion'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
              }`}
              title="ASCII Grid & Colors"
            >
              <Sliders className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">Engine</span>
            </button>

            <button
              onClick={() => setActiveTab('presets')}
              className={`p-3 rounded-2xl transition flex flex-col items-center gap-1 ${
                activeTab === 'presets'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
              }`}
              title="Presets & Samples"
            >
              <Eye className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">Portraits</span>
            </button>

            <button
              onClick={() => setActiveTab('export')}
              className={`p-3 rounded-2xl transition flex flex-col items-center gap-1 ${
                activeTab === 'export'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
              }`}
              title="Export Code & Video"
            >
              <Download className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">Export</span>
            </button>

            <div className="mt-auto flex flex-col items-center gap-3">
              <PWAInstallButton />
              <button
                onClick={saveCurrentProject}
                className="p-3 rounded-2xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition"
                title="Save Project"
              >
                <Bookmark className="w-5 h-5" />
              </button>
              <button
                onClick={onOpenProjects}
                className="p-3 rounded-2xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition"
                title="My Projects"
              >
                <FolderOpen className="w-5 h-5" />
              </button>
              <button
                onClick={onOpenAccount}
                className="p-3 rounded-2xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition"
                title="Account Settings"
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </aside>
        )}

        {/* Central Pitch-Black Living ASCII Portrait Viewport */}
        <main className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#040406]">
          {/* Top Floating Viewport Toolbar with Categorized 20-Reveal Switcher, Shuffle & Original Compare */}
          <div className="absolute top-3 z-20 flex flex-col items-center gap-2 max-w-[96%]">
            <div className="flex flex-wrap items-center justify-center gap-2 px-3.5 py-2 rounded-2xl bg-slate-900/95 backdrop-blur-md shadow-2xl border border-slate-800">
              <button
                onClick={handleReplayIntro}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition whitespace-nowrap shrink-0 shadow-md shadow-blue-500/20"
                title="Trigger Reveal Animation from Dark Canvas"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span ref={revealBtnSpanRef}>Replay Reveal</span>
              </button>

              <button
                onClick={handleShuffleReveal}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold transition whitespace-nowrap shrink-0 shadow-md shadow-violet-500/20"
                title="Shuffle across all 20 Cinematic, Dreamy, Physics & Digital Reveal Animations"
              >
                <Shuffle className="w-3.5 h-3.5" />
                Shuffle (20)
              </button>

              <button
                onClick={() => {
                  const nextAuto = !livingConfig.autoCycleReveals;
                  handleLivingChange({
                    autoCycleReveals: nextAuto,
                    loopReveal: nextAuto ? true : livingConfig.loopReveal,
                  });
                  if (nextAuto) {
                    startTimeRef.current = performance.now();
                    showToast('Auto-Cycling all 20 reveal animations');
                  }
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  livingConfig.autoCycleReveals
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
                title="Automatically cycle through all 20 reveal animations in sequence"
              >
                <Repeat className="w-3.5 h-3.5" />
                {livingConfig.autoCycleReveals ? 'Auto-Cycle 20 ON' : 'Auto-Cycle 20'}
              </button>

              <div className="h-4 w-[1px] bg-slate-800" />

              {/* One-Click Smart Background Remover Toggle */}
              <button
                onClick={() => {
                  const nextBg = !activeProject.editorSettings.removeBackground;
                  handleEditorChange({ removeBackground: nextBg });
                  showToast(
                    nextBg
                      ? 'Background Remover enabled — isolated portrait subject'
                      : 'Restored original image background'
                  );
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  activeProject.editorSettings.removeBackground
                    ? 'bg-emerald-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
                title="Remove Image Background (Isolate Portrait Subject)"
              >
                <Eraser className="w-3.5 h-3.5" />
                {activeProject.editorSettings.removeBackground ? 'BG Removed' : 'Remove BG'}
              </button>

              {/* Before / After Original Photo Comparison Toggle */}
              <button
                onClick={() =>
                  setCompareOriginalMode((prev) =>
                    prev === 'off' ? 'split' : prev === 'split' ? 'full' : 'off'
                  )
                }
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  compareOriginalMode !== 'off'
                    ? 'bg-cyan-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
                title="Compare ASCII Portrait with Original Photo (Split / Original / Off)"
              >
                <Columns className="w-3.5 h-3.5" />
                {compareOriginalMode === 'split'
                  ? 'Split Compare'
                  : compareOriginalMode === 'full'
                  ? 'Original Photo'
                  : 'Compare Original'}
              </button>

              <button
                onClick={() => setIsPlayingAnimation(!isPlayingAnimation)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold hover:bg-slate-700 transition whitespace-nowrap shrink-0"
              >
                {isPlayingAnimation ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                {isPlayingAnimation ? 'Pause' : 'Play'}
              </button>

              <button
                onClick={() => setShowRegionOverlay(!showRegionOverlay)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                  showRegionOverlay
                    ? 'bg-amber-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
                title="Toggle Interactive Eye & Hair Landmark Overlays"
              >
                <Crosshair className="w-3.5 h-3.5" />
                {showRegionOverlay ? 'Done Regions' : 'Regions'}
              </button>

              <button
                onClick={() => setShowCodeModal(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold hover:bg-slate-700 transition whitespace-nowrap shrink-0"
                title="View Standalone animated-ascii.js Source Code"
              >
                <Code2 className="w-3.5 h-3.5 text-cyan-400" />
                JS Code
              </button>

              <button
                onClick={() => setZoom(Math.max(0.5, Number((zoom - 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 transition"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono tabular-nums text-slate-300 w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom(Math.min(2.5, Number((zoom + 0.15).toFixed(2))))}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 transition"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>

              <button
                onClick={() => setIsFullscreenShowcase(!isFullscreenShowcase)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold hover:bg-slate-700 transition whitespace-nowrap shrink-0"
                title="Toggle Fullscreen Showcase Mode"
              >
                {isFullscreenShowcase ? (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" /> Exit
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" /> Showcase
                  </>
                )}
              </button>
            </div>

            {/* Second Row: Category Filter Bar + Scrollable 20-Reveal Quick Selector */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 px-3 py-1.5 rounded-2xl bg-slate-950/90 backdrop-blur-md border border-slate-800/90 max-w-full">
              {REVEAL_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0 ${
                    selectedCategory === cat.id
                      ? 'bg-slate-800 text-cyan-400 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
              <div className="h-3.5 w-[1px] bg-slate-800 mx-0.5" />
              <div className="flex items-center gap-1 overflow-x-auto max-w-[68vw] py-0.5 studio-scroll">
                {filteredRevealModes.map((rm) => (
                  <button
                    key={rm}
                    onClick={() => handleSelectRevealMode(rm)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                      currentRevealMode === rm
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white hover:bg-slate-900'
                    }`}
                    title={REVEAL_MODE_META[rm].description}
                  >
                    {REVEAL_MODE_META[rm].shortLabel}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Canvas Viewport with Hover Ripples, Original Photo Split Compare & Draggable Landmark Overlays */}
          <div
            ref={canvasWrapRef}
            className="w-full h-full flex items-center justify-center overflow-auto p-8 pt-28 select-none"
            onMouseMove={(e) => handleCanvasPointerMove(e.clientX, e.clientY)}
            onMouseUp={() => setDraggingRegion(null)}
            onMouseLeave={() => {
              setDraggingRegion(null);
              pointerRef.current.active = false;
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) {
                handleCanvasPointerMove(e.touches[0].clientX, e.touches[0].clientY);
              }
            }}
            onTouchEnd={() => setDraggingRegion(null)}
            onClick={(e) => {
              if (showRegionOverlay) return;
              const { nx, ny } = getCanvasNormalizedCoords(e.clientX, e.clientY);
              pointerRef.current.ripples = [
                ...pointerRef.current.ripples.slice(-6),
                { x: nx, y: ny, bornAt: currentTimeRef.current },
              ];
            }}
          >
            {!grid && loadingConversion ? (
              <div className="flex flex-col items-center gap-3">
                <span className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs font-medium text-slate-400">
                  Rendering High-Density Portrait ({activeProject.editorSettings.resolution} cols)...
                </span>
              </div>
            ) : (
              <div className="relative inline-block">
                <canvas
                  ref={canvasRef}
                  className="block rounded-xl shadow-2xl cursor-crosshair"
                />
                {loadingConversion && (
                  <div className="pointer-events-none absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-slate-800 text-[10px] font-semibold text-cyan-300 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 border border-cyan-400 border-t-transparent rounded-full animate-spin" />
                    Refining Grid...
                  </div>
                )}

                {/* Before / After Original Photo Comparison Overlay */}
                {compareOriginalMode !== 'off' && activeProject.sourceImageDataUrl && (
                  <div className="absolute inset-0 rounded-xl overflow-hidden pointer-events-none">
                    <div
                      style={{
                        width: compareOriginalMode === 'full' ? '100%' : `${compareSplitPos}%`,
                      }}
                      className="h-full overflow-hidden relative border-r-2 border-cyan-400 shadow-2xl"
                    >
                      <img
                        src={activeProject.sourceImageDataUrl}
                        alt="Original Reference Portrait"
                        referrerPolicy="no-referrer"
                        style={{
                          width: canvasRef.current ? `${canvasRef.current.clientWidth}px` : '100%',
                          height: canvasRef.current ? `${canvasRef.current.clientHeight}px` : '100%',
                        }}
                        className="max-w-none object-fill"
                      />
                      <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-slate-700 text-[10px] font-bold text-cyan-300">
                        Original Photo
                      </span>
                    </div>
                    {compareOriginalMode === 'split' && (
                      <>
                        <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-slate-950/85 border border-slate-700 text-[10px] font-bold text-white">
                          Living ASCII ({grid?.cols} cols)
                        </span>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={compareSplitPos}
                          onChange={(e) => setCompareSplitPos(Number(e.target.value))}
                          onClick={(e) => e.stopPropagation()}
                          className="pointer-events-auto absolute inset-x-4 bottom-10 z-20 studio-slider opacity-85 hover:opacity-100"
                          title="Drag to compare Original Photo vs Living ASCII Portrait"
                        />
                      </>
                    )}
                  </div>
                )}

                {/* Interactive Landmark Overlay Layer */}
                {showRegionOverlay && (
                  <div className="absolute inset-0 pointer-events-none">
                    {/* Hair Wind Zone Circle */}
                    <div
                      style={{
                        left: `${regions.hair.x * 100}%`,
                        top: `${regions.hair.y * 100}%`,
                        width: `${regions.hair.radius * 200}%`,
                        height: `${regions.hair.radius * 200}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-violet-400/70 bg-violet-500/5"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('hair');
                      }}
                      onTouchStart={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('hair');
                      }}
                      style={{
                        left: `${regions.hair.x * 100}%`,
                        top: `${Math.max(6, (regions.hair.y - regions.hair.radius * 0.65) * 100)}%`,
                      }}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-violet-600 text-white text-[10px] font-bold shadow-lg cursor-move whitespace-nowrap"
                    >
                      Hair Wind Crown (Drag)
                    </button>

                    {/* Left Eye Blink Region */}
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('leftEye');
                      }}
                      onTouchStart={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('leftEye');
                      }}
                      style={{
                        left: `${regions.leftEye.x * 100}%`,
                        top: `${regions.leftEye.y * 100}%`,
                        width: `${regions.leftEye.rx * 200}%`,
                        height: `${regions.leftEye.ry * 200}%`,
                      }}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cyan-400 bg-cyan-400/15 cursor-move flex items-center justify-center"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-slate-950/90 text-cyan-300 text-[9px] font-mono whitespace-nowrap -mt-7">
                        Left Eye
                      </span>
                    </div>

                    {/* Right Eye Blink Region */}
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('rightEye');
                      }}
                      onTouchStart={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('rightEye');
                      }}
                      style={{
                        left: `${regions.rightEye.x * 100}%`,
                        top: `${regions.rightEye.y * 100}%`,
                        width: `${regions.rightEye.rx * 200}%`,
                        height: `${regions.rightEye.ry * 200}%`,
                      }}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-cyan-400 bg-cyan-400/15 cursor-move flex items-center justify-center"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-slate-950/90 text-cyan-300 text-[9px] font-mono whitespace-nowrap -mt-7">
                        Right Eye
                      </span>
                    </div>

                    {/* Radial Burst Reveal Center */}
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('faceCenter');
                      }}
                      onTouchStart={(e) => {
                        e.stopPropagation();
                        setDraggingRegion('faceCenter');
                      }}
                      style={{
                        left: `${regions.faceCenter.x * 100}%`,
                        top: `${regions.faceCenter.y * 100}%`,
                      }}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-bold shadow cursor-move whitespace-nowrap"
                    >
                      + Reveal Center
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Floating Info Bar */}
          {grid && !isFullscreenShowcase && (
            <div className="absolute bottom-4 z-10 px-4 py-2 rounded-2xl bg-slate-900/85 backdrop-blur-md border border-slate-800 text-xs font-mono tabular-nums text-slate-300 flex items-center gap-3">
              <span>{grid.cols} × {grid.rows} High-Clarity Grid</span>
              <span>·</span>
              <span>
                {REVEAL_MODE_META[currentRevealMode].label} (<span ref={bottomBarPctSpanRef}>100%</span>)
              </span>
              <span>·</span>
              <span>
                {activeProject.editorSettings.removeBackground ? 'BG Removed' : 'Full Frame'}
              </span>
              <span>·</span>
              <span>Clarity {activeProject.editorSettings.faceClarityBoost ?? 76}%</span>
            </div>
          )}
        </main>

        {/* Right Studio Customization Panel (hidden in Fullscreen Showcase) */}
        {!isFullscreenShowcase && (
          <aside className="w-80 lg:w-96 shrink-0 glass-surface border-l border-slate-200/80 dark:border-slate-800/80 flex flex-col z-20 overflow-hidden">
            {/* Panel Header Tabs */}
            <div className="flex border-b border-slate-200/80 dark:border-slate-800/80 p-2 gap-1 bg-slate-100/50 dark:bg-slate-900/50">
              <button
                onClick={() => setActiveTab('animation')}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl transition whitespace-nowrap ${
                  activeTab === 'animation'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                20 Reveals
              </button>
              <button
                onClick={() => setActiveTab('conversion')}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl transition whitespace-nowrap ${
                  activeTab === 'conversion'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Face Clarity
              </button>
              <button
                onClick={() => setActiveTab('presets')}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl transition whitespace-nowrap ${
                  activeTab === 'presets'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Portraits
              </button>
              <button
                onClick={() => setActiveTab('export')}
                className={`flex-1 py-2 text-xs font-semibold rounded-xl transition whitespace-nowrap ${
                  activeTab === 'export'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Export
              </button>
            </div>

            {/* Scrollable Panel Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 studio-scroll">
              {activeTab === 'animation' && (
                <div className="space-y-6 animate-fadeIn">
                  {/* 0. SMART IMAGE BACKGROUND REMOVER CARD */}
                  <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Eraser className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                            Smart Image Background Remover
                          </h3>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Isolates portrait subject on pitch-black canvas
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() =>
                          handleEditorChange({
                            removeBackground: !activeProject.editorSettings.removeBackground,
                          })
                        }
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition whitespace-nowrap shrink-0 ${
                          activeProject.editorSettings.removeBackground
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        {activeProject.editorSettings.removeBackground ? 'BG Removed ON' : 'Remove BG'}
                      </button>
                    </div>

                    {activeProject.editorSettings.removeBackground && (
                      <div className="space-y-3 pt-2 border-t border-emerald-500/20">
                        <div className="grid grid-cols-4 gap-1">
                          {(
                            [
                              { id: 'auto-portrait', label: 'Auto' },
                              { id: 'color-key', label: 'Color Key' },
                              { id: 'luminance-dark', label: 'Dark BG' },
                              { id: 'luminance-light', label: 'Light BG' },
                            ] as { id: BgRemovalMode; label: string }[]
                          ).map((bm) => (
                            <button
                              key={bm.id}
                              onClick={() => handleEditorChange({ bgRemovalMode: bm.id })}
                              className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition whitespace-nowrap ${
                                (activeProject.editorSettings.bgRemovalMode ?? 'auto-portrait') ===
                                bm.id
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900/80 text-slate-400 hover:text-white'
                              }`}
                            >
                              {bm.label}
                            </button>
                          ))}
                        </div>

                        <div>
                          <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            <span>Background Cutoff Sensitivity</span>
                            <span className="font-mono tabular-nums">
                              {activeProject.editorSettings.bgRemovalThreshold ?? 52}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={90}
                            step={2}
                            value={activeProject.editorSettings.bgRemovalThreshold ?? 52}
                            onChange={(e) =>
                              handleEditorChange({ bgRemovalThreshold: Number(e.target.value) })
                            }
                            className="w-full studio-slider"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            <span>Hair & Edge Feather</span>
                            <span className="font-mono tabular-nums">
                              {activeProject.editorSettings.bgRemovalFeather ?? 35}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={90}
                            step={5}
                            value={activeProject.editorSettings.bgRemovalFeather ?? 35}
                            onChange={(e) =>
                              handleEditorChange({ bgRemovalFeather: Number(e.target.value) })
                            }
                            className="w-full studio-slider"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 0B. PHOTO-CLEAR FACIAL RECOGNITION TUNING CARD */}
                  <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                          Portrait Likeness & Smooth Clarity
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Makes facial features smooth & unmistakably recognizable
                        </p>
                      </div>
                      <button
                        onClick={handleOptimizeFacialRecognition}
                        className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold transition whitespace-nowrap shrink-0 shadow-sm"
                      >
                        Max Clarity
                      </button>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        <span>Face Clarity & Detail Sharpness</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.faceClarityBoost ?? 76}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={activeProject.editorSettings.faceClarityBoost ?? 76}
                        onChange={(e) =>
                          handleEditorChange({ faceClarityBoost: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        <span>Smooth Color Backing</span>
                        <span className="font-mono tabular-nums">
                          {Math.round((activeProject.editorSettings.colorBacking ?? 0.44) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.85}
                        step={0.02}
                        value={activeProject.editorSettings.colorBacking ?? 0.44}
                        onChange={(e) =>
                          handleEditorChange({ colorBacking: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>
                  </div>

                  {/* 1. 20 CATEGORIZED REVEAL ANIMATIONS BROWSER */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          20 Portrait Reveal Animations
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Cinematic, Dreamy, Physics & Digital transitions
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={handleShuffleReveal}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 transition whitespace-nowrap shadow-sm"
                          title="Pick a random reveal animation"
                        >
                          <Shuffle className="w-3.5 h-3.5" /> Shuffle
                        </button>
                        <button
                          onClick={handleReplayIntro}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition whitespace-nowrap shadow-sm"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Replay
                        </button>
                      </div>
                    </div>

                    {/* Category Filter Bar */}
                    <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900/90 border border-slate-300/60 dark:border-slate-800">
                      {REVEAL_CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          onClick={() => setSelectedCategory(cat.id)}
                          className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                            selectedCategory === cat.id
                              ? 'bg-blue-600 text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    {/* Categorized Reveal Animation Cards */}
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1 studio-scroll">
                      {filteredRevealModes.map((rm) => {
                        const meta = REVEAL_MODE_META[rm];
                        const isSelected = currentRevealMode === rm;
                        return (
                          <button
                            key={rm}
                            onClick={() => handleSelectRevealMode(rm)}
                            className={`w-full p-3 rounded-2xl border text-left transition flex items-start justify-between gap-2 ${
                              isSelected
                                ? 'border-blue-500 bg-blue-500/10'
                                : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                            }`}
                          >
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-white">
                                  {meta.label}
                                </span>
                                <span className="text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                  {meta.category}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {meta.description}
                              </div>
                            </div>
                            {isSelected && (
                              <span className="text-[10px] font-semibold text-blue-500 shrink-0 mt-0.5">
                                Active
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Reveal Duration, Auto-Loop & Auto-Cycle All 20 Controls */}
                    <div className="space-y-3 pt-2">
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          <span>Reveal Duration</span>
                          <span className="font-mono tabular-nums">
                            {livingConfig.revealDuration.toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.5}
                          max={8.0}
                          step={0.5}
                          value={livingConfig.revealDuration}
                          onChange={(e) => {
                            handleLivingChange({ revealDuration: Number(e.target.value) });
                            startTimeRef.current = performance.now();
                          }}
                          className="w-full studio-slider"
                        />
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Auto-Loop Current Reveal
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Continuously replays reveal every cycle
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            handleLivingChange({ loopReveal: !livingConfig.loopReveal });
                            if (!livingConfig.loopReveal) {
                              startTimeRef.current = performance.now();
                            }
                          }}
                          className={`w-10 h-6 rounded-full transition relative p-1 ${
                            livingConfig.loopReveal ? 'bg-emerald-600' : 'bg-slate-700'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full bg-white transition transform ${
                              livingConfig.loopReveal ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Auto-Cycle All 20 Reveals
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Rotates through every Cinematic, Dreamy, Physics & Digital mode
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            const nextAuto = !livingConfig.autoCycleReveals;
                            handleLivingChange({
                              autoCycleReveals: nextAuto,
                              loopReveal: nextAuto ? true : livingConfig.loopReveal,
                            });
                            if (nextAuto) {
                              startTimeRef.current = performance.now();
                            }
                          }}
                          className={`w-10 h-6 rounded-full transition relative p-1 ${
                            livingConfig.autoCycleReveals ? 'bg-violet-600' : 'bg-slate-700'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full bg-white transition transform ${
                              livingConfig.autoCycleReveals ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* 2. LIVING PORTRAIT MICRO-ANIMATIONS */}
                  <div className="space-y-4 pt-5 border-t border-slate-200/80 dark:border-slate-800/80">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          Settled Living Micro-Motion
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Face locks razor-sharp; eyes blink & hair sways
                        </p>
                      </div>
                      <button
                        onClick={() => setShowRegionOverlay(!showRegionOverlay)}
                        className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
                          showRegionOverlay
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                        }`}
                      >
                        {showRegionOverlay ? 'Hide Regions' : 'Edit Eye/Hair'}
                      </button>
                    </div>

                    {showRegionOverlay && (
                      <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Drag markers on portrait canvas
                          </span>
                          <button
                            onClick={handleAutoDetectLandmarks}
                            className="text-xs font-semibold text-blue-500 hover:underline whitespace-nowrap"
                          >
                            Auto-Detect
                          </button>
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                            <span>Eye Region Size</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(regions.leftEye.rx * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.035}
                            max={0.12}
                            step={0.005}
                            value={regions.leftEye.rx}
                            onChange={(e) => {
                              const rx = Number(e.target.value);
                              const ry = Number((rx * 0.48).toFixed(3));
                              handleRegionUpdate({
                                leftEye: { ...regions.leftEye, rx, ry },
                                rightEye: { ...regions.rightEye, rx, ry },
                              });
                            }}
                            className="w-full studio-slider"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                            <span>Hair Wind Zone Radius</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(regions.hair.radius * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.22}
                            max={0.68}
                            step={0.02}
                            value={regions.hair.radius}
                            onChange={(e) =>
                              handleRegionUpdate({
                                hair: { ...regions.hair, radius: Number(e.target.value) },
                              })
                            }
                            className="w-full studio-slider"
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-4">
                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          <span>Eye Blink Interval</span>
                          <span className="font-mono tabular-nums">
                            {livingConfig.blinkInterval.toFixed(1)}s
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.5}
                          max={7.5}
                          step={0.2}
                          value={livingConfig.blinkInterval}
                          onChange={(e) =>
                            handleLivingChange({ blinkInterval: Number(e.target.value) })
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          <span>Hair Wind & Strand Shimmer</span>
                          <span className="font-mono tabular-nums">
                            {livingConfig.windSpeed.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.0}
                          max={3.0}
                          step={0.1}
                          value={livingConfig.windSpeed}
                          onChange={(e) =>
                            handleLivingChange({ windSpeed: Number(e.target.value) })
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          <span>Shoulder Breathing Cadence</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(livingConfig.breathingIntensity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.0}
                          max={1.0}
                          step={0.05}
                          value={livingConfig.breathingIntensity}
                          onChange={(e) =>
                            handleLivingChange({ breathingIntensity: Number(e.target.value) })
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          <span>Ambient Static & Edge Particles</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(livingConfig.staticIntensity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.0}
                          max={1.0}
                          step={0.05}
                          value={livingConfig.staticIntensity}
                          onChange={(e) =>
                            handleLivingChange({ staticIntensity: Number(e.target.value) })
                          }
                          className="w-full studio-slider"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Cursor / Touch Hover Ripples
                        </span>
                        <button
                          onClick={() =>
                            handleLivingChange({ hoverRipples: !livingConfig.hoverRipples })
                          }
                          className={`w-10 h-6 rounded-full transition relative p-1 ${
                            livingConfig.hoverRipples ? 'bg-blue-600' : 'bg-slate-700'
                          }`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full bg-white transition transform ${
                              livingConfig.hoverRipples ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Direct Quick-Sliders for Grid Resolution (Up to 250 cols), Font Size, and Color Contrast */}
                  <div className="space-y-4 pt-5 border-t border-slate-200/80 dark:border-slate-800/80">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      High-Density Grid & Color Contrast
                    </h4>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Grid Resolution (Columns)</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.resolution} cols
                        </span>
                      </div>
                      <input
                        type="range"
                        min={60}
                        max={250}
                        step={4}
                        value={activeProject.editorSettings.resolution}
                        onChange={(e) =>
                          handleEditorChange({ resolution: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Font Size</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.charSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={16}
                        step={1}
                        value={activeProject.editorSettings.charSize}
                        onChange={(e) =>
                          handleEditorChange({ charSize: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Character Density</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.density.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={1.5}
                        step={0.05}
                        value={activeProject.editorSettings.density}
                        onChange={(e) =>
                          handleEditorChange({ density: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Color Contrast</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.contrast}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-40}
                        max={80}
                        step={2}
                        value={activeProject.editorSettings.contrast}
                        onChange={(e) =>
                          handleEditorChange({ contrast: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>
                  </div>

                  {/* Additional Layerable Studio Motion Effects */}
                  <div className="space-y-3 pt-5 border-t border-slate-200/80 dark:border-slate-800/80">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      Additional Studio Motion Layers
                    </h4>
                    {(
                      Object.keys(ANIMATION_EFFECT_META) as (keyof typeof ANIMATION_EFFECT_META)[]
                    ).map((effectId) => {
                      const fx = activeProject.animationSettings.effects[effectId];
                      const meta = ANIMATION_EFFECT_META[effectId];
                      return (
                        <div
                          key={effectId}
                          className="p-3.5 rounded-2xl border border-slate-200/60 dark:border-slate-800/60 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <div className="text-xs font-bold text-slate-900 dark:text-white">
                                {meta.label}
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                {meta.description}
                              </div>
                            </div>
                            <button
                              onClick={() =>
                                handleAnimationChange({
                                  effects: {
                                    ...activeProject.animationSettings.effects,
                                    [effectId]: { ...fx, enabled: !fx.enabled },
                                  },
                                })
                              }
                              className={`w-10 h-6 rounded-full transition relative p-1 shrink-0 ${
                                fx.enabled ? 'bg-blue-600' : 'bg-slate-700'
                              }`}
                            >
                              <div
                                className={`w-4 h-4 rounded-full bg-white transition transform ${
                                  fx.enabled ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>

                          {fx.enabled && (
                            <div className="pt-2 border-t border-slate-800/50">
                              <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                                <span>Intensity</span>
                                <span className="font-mono tabular-nums">
                                  {Math.round(fx.intensity * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.1}
                                max={1.0}
                                step={0.05}
                                value={fx.intensity}
                                onChange={(e) =>
                                  handleAnimationChange({
                                    effects: {
                                      ...activeProject.animationSettings.effects,
                                      [effectId]: { ...fx, intensity: Number(e.target.value) },
                                    },
                                  })
                                }
                                className="w-full studio-slider"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === 'conversion' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                      ASCII Rendering Mode
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(MODE_RAMPS) as AsciiMode[]).map((mode) => (
                        <button
                          key={mode}
                          onClick={() =>
                            handleEditorChange({
                              mode,
                              characterRamp: MODE_RAMPS[mode],
                            })
                          }
                          className={`p-3 rounded-xl border text-left transition ${
                            activeProject.editorSettings.mode === mode
                              ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'border-slate-200 dark:border-slate-800 glass-surface text-slate-700 dark:text-slate-300 hover:border-slate-400'
                          }`}
                        >
                          <div className="text-xs capitalize font-bold">
                            {MODE_META[mode]?.label || mode}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {MODE_META[mode]?.summary}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                      Character Ramp (Dark to Bright)
                    </label>
                    <input
                      type="text"
                      value={activeProject.editorSettings.characterRamp}
                      onChange={(e) => handleEditorChange({ characterRamp: e.target.value })}
                      className="w-full rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="space-y-4">
                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Face Clarity & Edge Boost</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.faceClarityBoost ?? 68}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={2}
                        value={activeProject.editorSettings.faceClarityBoost ?? 68}
                        onChange={(e) =>
                          handleEditorChange({ faceClarityBoost: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Smooth Color Backing</span>
                        <span className="font-mono tabular-nums">
                          {Math.round((activeProject.editorSettings.colorBacking ?? 0.38) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.85}
                        step={0.02}
                        value={activeProject.editorSettings.colorBacking ?? 0.38}
                        onChange={(e) =>
                          handleEditorChange({ colorBacking: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Resolution (Columns)</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.resolution}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={40}
                        max={250}
                        step={4}
                        value={activeProject.editorSettings.resolution}
                        onChange={(e) =>
                          handleEditorChange({ resolution: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Character Size</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.charSize}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={22}
                        step={1}
                        value={activeProject.editorSettings.charSize}
                        onChange={(e) =>
                          handleEditorChange({ charSize: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Brightness</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.brightness}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={2}
                        value={activeProject.editorSettings.brightness}
                        onChange={(e) =>
                          handleEditorChange({ brightness: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Contrast</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.contrast}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={2}
                        value={activeProject.editorSettings.contrast}
                        onChange={(e) =>
                          handleEditorChange({ contrast: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Sharpness</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.sharpness}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={activeProject.editorSettings.sharpness}
                        onChange={(e) =>
                          handleEditorChange({ sharpness: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        <span>Color Saturation</span>
                        <span className="font-mono tabular-nums">
                          {activeProject.editorSettings.saturation}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={5}
                        value={activeProject.editorSettings.saturation}
                        onChange={(e) =>
                          handleEditorChange({ saturation: Number(e.target.value) })
                        }
                        className="w-full studio-slider"
                      />
                    </div>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-slate-200/80 dark:border-slate-800/80">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                        Canvas Background
                      </span>
                      <input
                        type="color"
                        value={activeProject.editorSettings.backgroundColor}
                        onChange={(e) => handleEditorChange({ backgroundColor: e.target.value })}
                        className="w-8 h-8 rounded-lg cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'presets' && (
                <div className="space-y-6 animate-fadeIn">
                  {/* Curated Sample Portraits */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Curated Sample Portraits
                      </h3>
                      <button
                        onClick={onOpenUpload}
                        className="flex items-center gap-1 text-xs font-semibold text-blue-500 hover:underline whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" /> Upload Custom
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {SAMPLE_ARTWORKS.map((sample) => (
                        <button
                          key={sample.id}
                          onClick={() => loadSampleArtwork(sample.id)}
                          className="group rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 text-left hover:border-blue-500 transition bg-slate-900/60"
                        >
                          <div className="aspect-[3/4] w-full overflow-hidden bg-slate-950">
                            <img
                              src={sample.imageUrl}
                              alt={sample.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                          </div>
                          <div className="p-2">
                            <div className="text-[11px] font-bold text-white truncate">
                              {sample.title}
                            </div>
                            <div className="text-[9px] text-slate-400 truncate">
                              {sample.category}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Style Presets */}
                  <div className="space-y-3 pt-4 border-t border-slate-200/80 dark:border-slate-800/80">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Aesthetic Presets
                    </h3>
                    <div className="space-y-2.5">
                      {BUILT_IN_PRESETS.map((preset) => (
                        <div
                          key={preset.id}
                          onClick={() => handleApplyPreset(preset.id)}
                          className={`p-3.5 rounded-2xl cursor-pointer transition border ${
                            activeProject.presetId === preset.id
                              ? 'border-blue-500 bg-blue-500/10'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              {preset.name}
                            </span>
                            {activeProject.presetId === preset.id && (
                              <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                                <Check className="w-3 h-3" /> Active
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {preset.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'export' && (
                <div className="space-y-6 animate-fadeIn">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Export Living Portrait
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Download standalone animated HTML/JS code or record a WebM video loop.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      onClick={() => handleExportSubmit('html')}
                      disabled={exporting}
                      className="w-full p-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-left transition shadow-lg shadow-blue-500/20 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-bold flex items-center gap-2">
                          <Code2 className="w-4 h-4" /> Standalone Animated HTML + JS
                        </div>
                        <div className="text-[11px] text-blue-100 mt-0.5">
                          Self-contained file with reveal burst, blinkCurve & hairWind
                        </div>
                      </div>
                      <Download className="w-4 h-4 shrink-0" />
                    </button>

                    <button
                      onClick={() => handleExportSubmit('webm')}
                      disabled={exporting}
                      className="w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 text-left transition flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Video className="w-4 h-4 text-cyan-400" /> Record WebM Video Loop
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Captures full reveal animation + living portrait loop
                        </div>
                      </div>
                      <Download className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      onClick={() => setShowCodeModal(true)}
                      className="w-full py-2.5 px-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 transition flex items-center justify-center gap-2"
                    >
                      <Copy className="w-3.5 h-3.5" /> Inspect / Copy animated-ascii.js Code
                    </button>
                  </div>

                  <div className="space-y-4 pt-4 border-t border-slate-200/80 dark:border-slate-800/80">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                        All Formats
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['html', 'webm', 'gif', 'png', 'jpeg', 'svg', 'txt'] as ExportOptions['format'][]).map(
                          (fmt) => (
                            <button
                              key={fmt}
                              onClick={() => setExportOptions({ ...exportOptions, format: fmt })}
                              className={`py-2 px-2 rounded-xl border text-xs uppercase font-bold tracking-wider transition ${
                                exportOptions.format === fmt
                                  ? 'border-blue-500 bg-blue-600 text-white'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                              }`}
                            >
                              {fmt}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {['gif', 'webm'].includes(exportOptions.format) && (
                      <div className="space-y-4">
                        <div>
                          <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            <span>Recording Duration</span>
                            <span className="font-mono tabular-nums">
                              {exportOptions.durationSec}s
                            </span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={10}
                            step={1}
                            value={exportOptions.durationSec}
                            onChange={(e) =>
                              setExportOptions({
                                ...exportOptions,
                                durationSec: Number(e.target.value),
                              })
                            }
                            className="w-full studio-slider"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            <span>Framerate (FPS)</span>
                            <span className="font-mono tabular-nums">{exportOptions.fps} fps</span>
                          </div>
                          <input
                            type="range"
                            min={12}
                            max={30}
                            step={2}
                            value={exportOptions.fps}
                            onChange={(e) =>
                              setExportOptions({ ...exportOptions, fps: Number(e.target.value) })
                            }
                            className="w-full studio-slider"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                        Filename
                      </label>
                      <input
                        type="text"
                        value={exportOptions.filename}
                        onChange={(e) =>
                          setExportOptions({ ...exportOptions, filename: e.target.value })
                        }
                        className="w-full rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <button
                      onClick={() => handleExportSubmit()}
                      disabled={exporting}
                      className="w-full rounded-2xl bg-blue-600 py-3.5 text-xs font-semibold text-white shadow-xl shadow-blue-500/25 hover:bg-blue-700 transition flex items-center justify-center gap-2"
                    >
                      {exporting ? (
                        <div className="flex items-center gap-2">
                          <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>
                            {exportProgress?.phase || 'Exporting...'} ({exportProgress?.percent || 0}
                            %)
                          </span>
                        </div>
                      ) : (
                        <>
                          <Download className="w-4 h-4" /> Download{' '}
                          {exportOptions.format.toUpperCase()}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Standalone Animated JS Code Preview Modal (animated-ascii.js) */}
      {showCodeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fadeIn">
          <div className="w-full max-w-3xl rounded-3xl bg-slate-950 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Code2 className="w-5 h-5 text-blue-400" />
                <span className="text-sm font-bold text-white font-mono">
                  animated-ascii.js — Procedural Living Portrait Engine
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(generatedJsCode);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy JS
                    </>
                  )}
                </button>
                <button
                  onClick={() => {
                    setShowCodeModal(false);
                    handleExportSubmit('html');
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition"
                >
                  <Download className="w-3.5 h-3.5" /> Download Full HTML+JS
                </button>
                <button
                  onClick={() => setShowCodeModal(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-6 overflow-y-auto font-mono text-xs leading-relaxed text-slate-300 bg-[#07090E] select-all">
              <pre className="whitespace-pre-wrap">{generatedJsCode}</pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
