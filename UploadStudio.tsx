import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  Upload,
  Image as ImageIcon,
  RotateCw,
  FlipHorizontal,
  FlipVertical,
  ArrowRight,
  X,
  Eraser,
} from 'lucide-react';
import type { BgRemovalMode, CropTransform } from '../types/models';
import { DEFAULT_CROP, BUILT_IN_PRESETS } from '../constants/presets';
import { loadImageElement } from '../engine/asciiProcessor';
import { computeBackgroundAlphaMask } from '../engine/backgroundRemover';

interface UploadStudioProps {
  onProceed: () => void;
  onCancel: () => void;
}

const BG_MODE_LABELS: { id: BgRemovalMode; label: string }[] = [
  { id: 'auto-portrait', label: 'Auto Portrait' },
  { id: 'color-key', label: 'Color Key' },
  { id: 'luminance-dark', label: 'Dark BG' },
  { id: 'luminance-light', label: 'Light BG' },
];

export const UploadStudio: React.FC<UploadStudioProps> = ({ onProceed, onCancel }) => {
  const { createProject, setErrorModal } = useAuth();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [imageMeta, setImageMeta] = useState<{ width: number; height: number; sizeBytes: number } | null>(null);
  const [crop, setCrop] = useState<CropTransform>(DEFAULT_CROP);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(BUILT_IN_PRESETS[0].id);
  const [projectName, setProjectName] = useState<string>('Untitled Masterpiece');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [processing, setProcessing] = useState<boolean>(false);

  // Smart Background Remover State
  const [removeBackground, setRemoveBackground] = useState<boolean>(false);
  const [bgRemovalMode, setBgRemovalMode] = useState<BgRemovalMode>('auto-portrait');
  const [bgRemovalThreshold, setBgRemovalThreshold] = useState<number>(52);
  const [bgRemovalFeather, setBgRemovalFeather] = useState<number>(35);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const handleFileLoad = async (file: File) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setErrorModal('Please upload a valid JPG, PNG, or WEBP image file.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setErrorModal('File size exceeds the 15MB upload limit.');
      return;
    }

    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setProjectName(file.name.replace(/\.[^/.]+$/, ''));

    try {
      const img = await loadImageElement(url);
      setLoadedImg(img);
      setImageMeta({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        sizeBytes: file.size,
      });
      setCrop(DEFAULT_CROP);
    } catch (err: any) {
      setErrorModal('Failed to decode image: ' + err.message);
    }
  };

  // Render live Background Remover preview onto previewCanvasRef when enabled
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !loadedImg || !removeBackground) return;
    const natW = loadedImg.naturalWidth || loadedImg.width;
    const natH = loadedImg.naturalHeight || loadedImg.height;
    const scale = Math.min(1, 320 / Math.max(1, natW, natH));
    const w = Math.max(32, Math.round(natW * scale));
    const h = Math.max(32, Math.round(natH * scale));

    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(loadedImg, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const mask = computeBackgroundAlphaMask(
      imgData.data,
      w,
      h,
      bgRemovalMode,
      bgRemovalThreshold,
      bgRemovalFeather
    );
    const data = imgData.data;
    for (let i = 0; i < mask.length; i++) {
      data[i * 4 + 3] = Math.round(data[i * 4 + 3] * mask[i]);
    }
    ctx.putImageData(imgData, 0, 0);
  }, [loadedImg, removeBackground, bgRemovalMode, bgRemovalThreshold, bgRemovalFeather]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileLoad(e.dataTransfer.files[0]);
    }
  };

  const handleRotate = () => {
    const nextRot = ((crop.rotation + 90) % 360) as 0 | 90 | 180 | 270;
    setCrop({ ...crop, rotation: nextRot });
  };

  const handleFlipX = () => {
    setCrop({ ...crop, flipX: !crop.flipX });
  };

  const handleFlipY = () => {
    setCrop({ ...crop, flipY: !crop.flipY });
  };

  const handleGenerate = async () => {
    if (!previewUrl || !imageMeta) return;
    setProcessing(true);
    try {
      const meta = {
        name: projectName || 'ASCII Artwork',
        mimeType: selectedFile?.type || 'image/jpeg',
        sizeBytes: imageMeta.sizeBytes,
        width: imageMeta.width,
        height: imageMeta.height,
        crop,
      };
      await createProject(projectName || 'ASCII Artwork', previewUrl, meta, selectedPresetId, {
        removeBackground,
        bgRemovalMode,
        bgRemovalThreshold,
        bgRemovalFeather,
      });
      onProceed();
    } catch (err: any) {
      setErrorModal('Failed to generate ASCII project: ' + err.message);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090D] py-12 px-6">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Upload Studio
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Upload any portrait photo, optionally remove the background, and transform into Living ASCII art.
            </p>
          </div>
          <button
            onClick={onCancel}
            className="rounded-xl glass-surface px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition"
          >
            Cancel
          </button>
        </div>

        {!previewUrl ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-3xl p-12 text-center transition-all ${
              isDragging
                ? 'border-blue-500 bg-blue-500/10'
                : 'border-slate-300 dark:border-slate-800 glass-panel hover:border-blue-500/50'
            }`}
          >
            <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-6 shadow-lg shadow-blue-500/20">
              <Upload className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white">
              Drag and drop your image here
            </h3>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Supports high-resolution JPG, PNG, and WEBP files up to 15MB with built-in portrait background removal.
            </p>

            <label className="mt-8 inline-flex items-center gap-2 rounded-2xl bg-blue-600 px-8 py-4 text-base font-semibold text-white shadow-xl shadow-blue-500/25 hover:bg-blue-700 cursor-pointer transition">
              <ImageIcon className="w-5 h-5" /> Browse Device Gallery
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileLoad(e.target.files[0]);
                  }
                }}
              />
            </label>
          </div>
        ) : (
          <div className="space-y-8 animate-fadeIn">
            <div className="rounded-3xl glass-panel p-6 shadow-xl border border-slate-200/80 dark:border-slate-800">
              <div className="flex flex-col md:flex-row items-start gap-8">
                {/* Left: Live Image / BG-Removed Preview */}
                <div className="relative w-full md:w-1/2 aspect-square rounded-2xl bg-[#040406] overflow-hidden flex items-center justify-center border border-slate-800 shadow-inner">
                  {removeBackground ? (
                    <canvas
                      ref={previewCanvasRef}
                      className="max-h-full max-w-full object-contain transition-transform duration-200"
                      style={{
                        transform: `rotate(${crop.rotation}deg) scaleX(${crop.flipX ? -1 : 1}) scaleY(${crop.flipY ? -1 : 1})`,
                      }}
                    />
                  ) : (
                    <img
                      src={previewUrl}
                      alt="Upload preview"
                      className="max-h-full max-w-full object-contain transition-transform duration-200"
                      style={{
                        transform: `rotate(${crop.rotation}deg) scaleX(${crop.flipX ? -1 : 1}) scaleY(${crop.flipY ? -1 : 1})`,
                      }}
                    />
                  )}
                  {removeBackground && (
                    <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-emerald-600/90 text-white text-[11px] font-bold shadow">
                      Background Removed
                    </span>
                  )}
                  <button
                    onClick={() => {
                      setPreviewUrl(null);
                      setSelectedFile(null);
                      setLoadedImg(null);
                    }}
                    className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 text-white hover:bg-black transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Right: Transform, BG Remover & Preset Controls */}
                <div className="w-full md:w-1/2 space-y-5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                      Project Name
                    </label>
                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      className="w-full rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {/* Smart Image Background Remover Card */}
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Eraser className="w-4 h-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            Smart Portrait Background Remover
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Isolates face, hair & shoulders onto pitch-black canvas
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRemoveBackground(!removeBackground)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                          removeBackground
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {removeBackground ? 'BG Removed ON' : 'Remove BG'}
                      </button>
                    </div>

                    {removeBackground && (
                      <div className="space-y-3 pt-2 border-t border-emerald-500/20">
                        <div className="grid grid-cols-4 gap-1">
                          {BG_MODE_LABELS.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setBgRemovalMode(m.id)}
                              className={`py-1.5 px-1.5 rounded-lg text-[10px] font-bold transition whitespace-nowrap ${
                                bgRemovalMode === m.id
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900/80 text-slate-400 hover:text-white'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            <span>Background Cutoff Sensitivity</span>
                            <span className="font-mono tabular-nums">{bgRemovalThreshold}%</span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={90}
                            step={2}
                            value={bgRemovalThreshold}
                            onChange={(e) => setBgRemovalThreshold(Number(e.target.value))}
                            className="w-full studio-slider"
                          />
                        </div>

                        <div>
                          <div className="flex justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                            <span>Hair & Edge Feathering</span>
                            <span className="font-mono tabular-nums">{bgRemovalFeather}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={90}
                            step={5}
                            value={bgRemovalFeather}
                            onChange={(e) => setBgRemovalFeather(Number(e.target.value))}
                            className="w-full studio-slider"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                      Image Transformations
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={handleRotate}
                        className="flex items-center gap-2 rounded-xl glass-surface px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition"
                      >
                        <RotateCw className="w-4 h-4" /> Rotate 90°
                      </button>
                      <button
                        onClick={handleFlipX}
                        className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                          crop.flipX ? 'bg-blue-600 text-white' : 'glass-surface text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <FlipHorizontal className="w-4 h-4" /> Flip X
                      </button>
                      <button
                        onClick={handleFlipY}
                        className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                          crop.flipY ? 'bg-blue-600 text-white' : 'glass-surface text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <FlipVertical className="w-4 h-4" /> Flip Y
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                      Initial Style Preset
                    </label>
                    <select
                      value={selectedPresetId}
                      onChange={(e) => setSelectedPresetId(e.target.value)}
                      className="w-full rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-blue-500"
                    >
                      {BUILT_IN_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name} — {preset.description}
                        </option>
                      ))}
                    </select>
                  </div>

                  {imageMeta && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-4 pt-1">
                      <span>Dimensions: {imageMeta.width} × {imageMeta.height} px</span>
                      <span>·</span>
                      <span>Size: {(imageMeta.sizeBytes / (1024 * 1024)).toFixed(2)} MB</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-end gap-4">
                <button
                  onClick={handleGenerate}
                  disabled={processing}
                  className="flex items-center gap-3 rounded-2xl bg-blue-600 px-8 py-4 text-base font-semibold text-white shadow-xl shadow-blue-500/30 hover:bg-blue-700 transition"
                >
                  {processing ? (
                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      Transform into ASCII Artwork <ArrowRight className="w-5 h-5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
