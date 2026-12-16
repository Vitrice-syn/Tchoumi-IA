import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  SlidersHorizontal,
  Sparkles,
  Plus,
  Trash2,
  Upload,
  RefreshCw,
  Undo2,
  Move,
  Type,
  Wand2,
  Maximize2,
  X,
  Eye,
  AlertCircle,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { AnimatePresence, motion } from 'motion/react';

export interface ImageEditPatch {
  id?: string;
  x: number; // 0..100 (% from left)
  y: number; // 0..100 (% from top)
  width: number; // 0..100 (% of image width)
  height: number; // 0..100 (% of image height)
  patchBg?: string; // hex/rgba or 'transparent'
  blurBackdrop?: boolean;
  text: string;
  color?: string;
  fontSizePct?: number; // % of image height (default ~3.2)
  fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold' | 'black';
  align?: 'left' | 'center' | 'right';
  borderRadius?: number;
  badgeBg?: string;
}

export interface ImageEditFilters {
  brightness?: number; // 100 default
  contrast?: number; // 100 default
  saturate?: number; // 100 default
  grayscale?: number; // 0..100
  sepia?: number; // 0..100
  hueRotate?: number; // -180..180 deg
  blur?: number; // 0..20 px
}

export interface ImageEditPayload {
  summary?: string;
  aiEditPrompt?: string;
  filters?: ImageEditFilters;
  patches?: ImageEditPatch[];
}

interface NormalizedPatch extends Required<Omit<ImageEditPatch, 'badgeBg'>> {
  badgeBg?: string;
}

const DEFAULT_FILTERS: Required<ImageEditFilters> = {
  brightness: 100,
  contrast: 100,
  saturate: 100,
  grayscale: 0,
  sepia: 0,
  hueRotate: 0,
  blur: 0,
};

function normalizePatches(patches?: ImageEditPatch[]): NormalizedPatch[] {
  if (!Array.isArray(patches)) return [];
  return patches.map((p, idx) => ({
    id: String(p.id || `patch_${idx + 1}`),
    x: Number.isFinite(Number(p.x)) ? Math.max(0, Math.min(98, Number(p.x))) : 10,
    y: Number.isFinite(Number(p.y)) ? Math.max(0, Math.min(98, Number(p.y))) : 10 + idx * 10,
    width: Number.isFinite(Number(p.width)) ? Math.max(4, Math.min(100, Number(p.width))) : 36,
    height: Number.isFinite(Number(p.height)) ? Math.max(3, Math.min(100, Number(p.height))) : 9,
    patchBg: p.patchBg || p.badgeBg || 'rgba(15, 23, 42, 0.92)',
    blurBackdrop: Boolean(p.blurBackdrop),
    text: String(p.text ?? ''),
    color: p.color || '#ffffff',
    fontSizePct: Number.isFinite(Number(p.fontSizePct)) ? Math.max(1.2, Math.min(18, Number(p.fontSizePct))) : 3.2,
    fontWeight: p.fontWeight || 'bold',
    align: p.align || 'center',
    borderRadius: Number.isFinite(Number(p.borderRadius)) ? Math.max(0, Math.min(40, Number(p.borderRadius))) : 6,
    badgeBg: p.badgeBg,
  }));
}

function fontWeightToCss(weight: NormalizedPatch['fontWeight']): number {
  switch (weight) {
    case 'normal':
      return 400;
    case 'medium':
      return 500;
    case 'semibold':
      return 600;
    case 'black':
      return 900;
    case 'bold':
    default:
      return 700;
  }
}

export const ImageEditStudio: React.FC<{
  payload: ImageEditPayload;
  sourceImageUrl?: string;
}> = ({ payload, sourceImageUrl }) => {
  const [localUploadedUrl, setLocalUploadedUrl] = useState<string | null>(null);
  const activeSourceUrl = localUploadedUrl || sourceImageUrl || '';

  const [patches, setPatches] = useState<NormalizedPatch[]>(() => normalizePatches(payload.patches));
  const [filters, setFilters] = useState<Required<ImageEditFilters>>(() => ({
    ...DEFAULT_FILTERS,
    ...(payload.filters || {}),
  }));
  const [selectedId, setSelectedId] = useState<string | null>(
    () => normalizePatches(payload.patches)[0]?.id || null
  );
  const [activeTab, setActiveTab] = useState<'patches' | 'filters' | 'ai'>('patches');
  const [showEditor, setShowEditor] = useState(true);
  const [aiPrompt, setAiPrompt] = useState(payload.aiEditPrompt || '');
  const [aiResultUrl, setAiResultUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'edited' | 'original' | 'ai'>('edited');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [imgDims, setImgDims] = useState<{ w: number; h: number }>({ w: 1024, h: 1024 });

  const containerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragStateRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const nextPatches = normalizePatches(payload.patches);
    setPatches(nextPatches);
    setSelectedId(nextPatches[0]?.id || null);
    setFilters({ ...DEFAULT_FILTERS, ...(payload.filters || {}) });
    setAiPrompt(payload.aiEditPrompt || '');
  }, [payload]);

  const selectedPatch = useMemo(
    () => patches.find((p) => p.id === selectedId) || null,
    [patches, selectedId]
  );

  const filterCss = useMemo(() => {
    return [
      `brightness(${filters.brightness}%)`,
      `contrast(${filters.contrast}%)`,
      `saturate(${filters.saturate}%)`,
      filters.grayscale ? `grayscale(${filters.grayscale}%)` : '',
      filters.sepia ? `sepia(${filters.sepia}%)` : '',
      filters.hueRotate ? `hue-rotate(${filters.hueRotate}deg)` : '',
      filters.blur ? `blur(${filters.blur}px)` : '',
    ]
      .filter(Boolean)
      .join(' ');
  }, [filters]);

  const displayedBaseImage = viewMode === 'ai' && aiResultUrl ? aiResultUrl : activeSourceUrl;

  const updatePatch = (id: string, partial: Partial<NormalizedPatch>) => {
    setPatches((prev) => prev.map((p) => (p.id === id ? { ...p, ...partial } : p)));
  };

  const handleAddPatch = () => {
    const newId = `patch_${Date.now()}`;
    const newPatch: NormalizedPatch = {
      id: newId,
      x: 20,
      y: 20,
      width: 40,
      height: 10,
      patchBg: '#0f172a',
      blurBackdrop: false,
      text: 'Nouveau texte',
      color: '#ffffff',
      fontSizePct: 3.4,
      fontWeight: 'bold',
      align: 'center',
      borderRadius: 6,
    };
    setPatches((prev) => [...prev, newPatch]);
    setSelectedId(newId);
    setViewMode('edited');
    setActiveTab('patches');
  };

  const handleDeletePatch = (id: string) => {
    setPatches((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleReset = () => {
    const nextPatches = normalizePatches(payload.patches);
    setPatches(nextPatches);
    setSelectedId(nextPatches[0]?.id || null);
    setFilters({ ...DEFAULT_FILTERS, ...(payload.filters || {}) });
    setViewMode('edited');
  };

  const handleLocalFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLocalUploadedUrl(reader.result);
        setAiResultUrl(null);
        setViewMode('edited');
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePointerDownPatch = (e: React.PointerEvent, patch: NormalizedPatch) => {
    if (viewMode !== 'edited') return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(patch.id);
    dragStateRef.current = {
      id: patch.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: patch.x,
      origY: patch.y,
    };
  };

  const handlePointerMoveContainer = (e: React.PointerEvent) => {
    const drag = dragStateRef.current;
    if (!drag || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;
    setPatches((prev) =>
      prev.map((p) => {
        if (p.id !== drag.id) return p;
        const clampedX = Math.max(0, Math.min(100 - p.width, Number((drag.origX + dxPct).toFixed(1))));
        const clampedY = Math.max(0, Math.min(100 - p.height, Number((drag.origY + dyPct).toFixed(1))));
        return { ...p, x: clampedX, y: clampedY };
      })
    );
  };

  const handlePointerUpContainer = () => {
    dragStateRef.current = null;
  };

  const handleRunAiTransform = async () => {
    if (!activeSourceUrl || !aiPrompt.trim()) return;
    setIsAiLoading(true);
    setAiError(null);
    try {
      const resp = await fetch('/api/image/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: activeSourceUrl,
          prompt: aiPrompt.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.imageDataUrl) {
        throw new Error(data?.error || 'Impossible de transformer cette image via l’IA.');
      }
      setAiResultUrl(data.imageDataUrl);
      setViewMode('ai');
    } catch (err: any) {
      setAiError(String(err?.message || 'Erreur lors de la transformation IA.'));
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleExportPNG = async () => {
    if (!displayedBaseImage) return;
    setIsExporting(true);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = displayedBaseImage;
      });

      const w = img.naturalWidth || 1024;
      const h = img.naturalHeight || 1024;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (viewMode === 'edited') {
        ctx.filter = filterCss;
      }
      ctx.drawImage(img, 0, 0, w, h);
      ctx.filter = 'none';

      if (viewMode === 'edited') {
        for (const p of patches) {
          const px = (p.x / 100) * w;
          const py = (p.y / 100) * h;
          const pw = (p.width / 100) * w;
          const ph = (p.height / 100) * h;
          const radius = Math.min(p.borderRadius * (w / 600), pw / 2, ph / 2);

          if (p.patchBg && p.patchBg !== 'transparent') {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(px, py, pw, ph, radius);
            ctx.fillStyle = p.patchBg;
            ctx.fill();
            ctx.restore();
          }

          if (p.text.trim()) {
            const fontPx = Math.max(12, (p.fontSizePct / 100) * h);
            ctx.save();
            ctx.font = `${fontWeightToCss(p.fontWeight)} ${fontPx}px Inter, system-ui, sans-serif`;
            ctx.fillStyle = p.color || '#ffffff';
            ctx.textBaseline = 'middle';
            ctx.textAlign = p.align;

            const padX = Math.max(8, pw * 0.06);
            const anchorX =
              p.align === 'left'
                ? px + padX
                : p.align === 'right'
                  ? px + pw - padX
                  : px + pw / 2;

            const lines = p.text.split('\n');
            const lineHeight = fontPx * 1.18;
            const totalTextH = lines.length * lineHeight;
            const startY = py + ph / 2 - totalTextH / 2 + lineHeight / 2;

            lines.forEach((line, i) => {
              ctx.fillText(line, anchorX, startY + i * lineHeight, Math.max(20, pw - padX * 2));
            });
            ctx.restore();
          }
        }
      }

      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `tchoumi_image_modifiee_${Date.now()}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error('Image export failed:', err);
    } finally {
      setIsExporting(false);
    }
  };

  const renderStage = (fullscreenMode = false) => {
    if (!displayedBaseImage) {
      return (
        <div className="p-8 text-center flex flex-col items-center justify-center gap-3 bg-[#090b12] rounded-xl border border-dashed border-white/15">
          <Upload size={24} className="text-indigo-400" />
          <p className="text-xs sm:text-sm text-gray-300 max-w-sm">
            Importez ou sélectionnez l’image à modifier pour appliquer automatiquement les retouches demandées.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            Importer une image
          </button>
        </div>
      );
    }

    return (
      <div
        ref={fullscreenMode ? undefined : containerRef}
        onPointerMove={fullscreenMode ? undefined : handlePointerMoveContainer}
        onPointerUp={fullscreenMode ? undefined : handlePointerUpContainer}
        onPointerCancel={fullscreenMode ? undefined : handlePointerUpContainer}
        className={cn(
          'relative inline-block w-full select-none overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl',
          fullscreenMode ? 'max-h-[75vh] w-auto' : 'max-w-xl'
        )}
      >
        <img
          src={displayedBaseImage}
          alt="Image éditée"
          onLoad={(e) => {
            const target = e.currentTarget;
            if (target.naturalWidth && target.naturalHeight) {
              setImgDims({ w: target.naturalWidth, h: target.naturalHeight });
            }
          }}
          className="w-full h-auto block object-contain"
          style={viewMode === 'edited' ? { filter: filterCss } : undefined}
        />

        {viewMode === 'edited' &&
          patches.map((patch) => {
            const isSelected = selectedId === patch.id;
            const justifyClass =
              patch.align === 'left'
                ? 'justify-start text-left'
                : patch.align === 'right'
                  ? 'justify-end text-right'
                  : 'justify-center text-center';
            // Responsive clamp font size proportional to container
            const computedFontClamp = `clamp(10px, ${patch.fontSizePct * 0.45}vw, ${Math.max(14, Math.round((patch.fontSizePct / 100) * Math.min(imgDims.h, 520)))}px)`;

            return (
              <div
                key={patch.id}
                onPointerDown={fullscreenMode ? undefined : (e) => handlePointerDownPatch(e, patch)}
                className={cn(
                  'absolute flex items-center px-2 transition-shadow',
                  !fullscreenMode && 'cursor-grab active:cursor-grabbing',
                  justifyClass,
                  isSelected && !fullscreenMode
                    ? 'ring-2 ring-cyan-400 ring-offset-1 ring-offset-black/40 shadow-lg'
                    : !fullscreenMode && 'hover:ring-1 hover:ring-white/60'
                )}
                style={{
                  left: `${patch.x}%`,
                  top: `${patch.y}%`,
                  width: `${patch.width}%`,
                  height: `${patch.height}%`,
                  backgroundColor: patch.patchBg === 'transparent' ? 'transparent' : patch.patchBg,
                  color: patch.color,
                  borderRadius: `${patch.borderRadius}px`,
                  backdropFilter: patch.blurBackdrop ? 'blur(8px)' : undefined,
                  fontSize: computedFontClamp,
                  fontWeight: fontWeightToCss(patch.fontWeight),
                  lineHeight: 1.15,
                }}
              >
                <span className="w-full whitespace-pre-wrap break-words leading-tight">
                  {patch.text}
                </span>
              </div>
            );
          })}
      </div>
    );
  };

  return (
    <div className="my-4 rounded-2xl border border-white/10 bg-[#0b0d14] overflow-hidden shadow-2xl w-full not-prose">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleLocalFileUpload}
        className="hidden"
      />

      {/* Top Toolbar */}
      <div className="px-4 py-3 bg-white/[0.03] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 shrink-0">
            <Wand2 size={16} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-semibold text-white truncate">
              Studio de Retouche Image
            </h4>
            {payload.summary && (
              <p className="text-[11px] text-gray-400 truncate">{payload.summary}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {displayedBaseImage && (
            <div className="flex items-center bg-black/40 border border-white/10 rounded-lg p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('edited')}
                className={cn(
                  'px-2 py-1 rounded-md transition-colors cursor-pointer',
                  viewMode === 'edited' ? 'bg-indigo-600 text-white font-semibold' : 'text-gray-400 hover:text-white'
                )}
              >
                Modifiée
              </button>
              <button
                type="button"
                onClick={() => setViewMode('original')}
                className={cn(
                  'px-2 py-1 rounded-md transition-colors cursor-pointer',
                  viewMode === 'original' ? 'bg-white/15 text-white font-semibold' : 'text-gray-400 hover:text-white'
                )}
              >
                Originale
              </button>
              {aiResultUrl && (
                <button
                  type="button"
                  onClick={() => setViewMode('ai')}
                  className={cn(
                    'px-2 py-1 rounded-md transition-colors cursor-pointer',
                    viewMode === 'ai' ? 'bg-cyan-600 text-white font-semibold' : 'text-gray-400 hover:text-white'
                  )}
                >
                  Version IA
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowEditor((prev) => !prev)}
            className={cn(
              'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer',
              showEditor
                ? 'bg-indigo-600/25 border-indigo-500/40 text-indigo-200'
                : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
            )}
          >
            <SlidersHorizontal size={13} />
            <span>Éditer</span>
          </button>

          {displayedBaseImage && (
            <>
              <button
                type="button"
                onClick={() => setIsFullscreen(true)}
                className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
                title="Agrandir"
              >
                <Maximize2 size={13} />
              </button>
              <button
                type="button"
                onClick={handleExportPNG}
                disabled={isExporting}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                {isExporting ? <RefreshCw size={12} className="animate-spin" /> : <Download size={13} />}
                <span>PNG HD</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className={cn('flex flex-col items-center', showEditor ? 'lg:col-span-7' : 'lg:col-span-12')}>
          {renderStage(false)}
          {displayedBaseImage && viewMode === 'edited' && (
            <p className="mt-2 text-[11px] text-gray-400 flex items-center gap-1.5">
              <Move size={12} className="text-cyan-400" />
              <span>Glissez les zones modifiées directement sur l’image pour ajuster leur position.</span>
            </p>
          )}
        </div>

        {showEditor && (
          <div className="lg:col-span-5 rounded-xl bg-white/[0.025] border border-white/10 p-3 space-y-3">
            {/* Editor Tabs */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-black/40 border border-white/10 text-[11px]">
              <button
                type="button"
                onClick={() => setActiveTab('patches')}
                className={cn(
                  'py-1.5 rounded-md font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors',
                  activeTab === 'patches' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                )}
              >
                <Type size={12} />
                <span>Zones ({patches.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('filters')}
                className={cn(
                  'py-1.5 rounded-md font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors',
                  activeTab === 'filters' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                )}
              >
                <Eye size={12} />
                <span>Filtres</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ai')}
                className={cn(
                  'py-1.5 rounded-md font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors',
                  activeTab === 'ai' ? 'bg-cyan-600 text-white' : 'text-gray-400 hover:text-white'
                )}
              >
                <Sparkles size={12} />
                <span>IA</span>
              </button>
            </div>

            {/* Tab 1: Text & Cover Patches */}
            {activeTab === 'patches' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleAddPatch}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/30 text-[11px] font-semibold cursor-pointer transition-colors"
                  >
                    <Plus size={12} />
                    <span>Ajouter texte / masque</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 text-[11px] cursor-pointer transition-colors"
                    title="Réinitialiser"
                  >
                    <Undo2 size={12} />
                    <span>Réinitialiser</span>
                  </button>
                </div>

                {patches.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {patches.map((p, idx) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedId(p.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[11px] font-medium border truncate max-w-[140px] cursor-pointer transition-colors',
                          selectedId === p.id
                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                            : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                        )}
                      >
                        #{idx + 1} {p.text || '(Masque)'}
                      </button>
                    ))}
                  </div>
                )}

                {selectedPatch ? (
                  <div className="space-y-2.5 pt-2 border-t border-white/10 text-xs">
                    <div>
                      <label className="block text-[11px] text-gray-400 mb-1">Nouveau texte</label>
                      <textarea
                        rows={2}
                        value={selectedPatch.text}
                        onChange={(e) => updatePatch(selectedPatch.id, { text: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-black/50 border border-white/15 text-white text-xs outline-none focus:border-indigo-500 resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-gray-400 mb-1">Couleur texte</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={selectedPatch.color.startsWith('#') ? selectedPatch.color : '#ffffff'}
                            onChange={(e) => updatePatch(selectedPatch.id, { color: e.target.value })}
                            className="w-7 h-7 rounded border border-white/15 bg-transparent cursor-pointer"
                          />
                          <input
                            type="text"
                            value={selectedPatch.color}
                            onChange={(e) => updatePatch(selectedPatch.id, { color: e.target.value })}
                            className="w-full px-2 py-1 rounded-md bg-black/50 border border-white/15 text-[11px] text-white font-mono"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] text-gray-400 mb-1">Fond du masque</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={selectedPatch.patchBg.startsWith('#') ? selectedPatch.patchBg : '#0f172a'}
                            onChange={(e) => updatePatch(selectedPatch.id, { patchBg: e.target.value })}
                            className="w-7 h-7 rounded border border-white/15 bg-transparent cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => updatePatch(selectedPatch.id, { patchBg: 'transparent' })}
                            className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] text-gray-300 cursor-pointer"
                          >
                            Transp.
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-gray-400">
                          Largeur ({selectedPatch.width}%)
                        </label>
                        <input
                          type="range"
                          min={5}
                          max={100}
                          value={selectedPatch.width}
                          onChange={(e) => updatePatch(selectedPatch.id, { width: Number(e.target.value) })}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-gray-400">
                          Hauteur ({selectedPatch.height}%)
                        </label>
                        <input
                          type="range"
                          min={3}
                          max={60}
                          value={selectedPatch.height}
                          onChange={(e) => updatePatch(selectedPatch.id, { height: Number(e.target.value) })}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-gray-400">
                          Taille police ({selectedPatch.fontSizePct.toFixed(1)})
                        </label>
                        <input
                          type="range"
                          min={1.4}
                          max={12}
                          step={0.2}
                          value={selectedPatch.fontSizePct}
                          onChange={(e) => updatePatch(selectedPatch.id, { fontSizePct: Number(e.target.value) })}
                          className="w-full accent-indigo-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-gray-400">Alignement</label>
                        <div className="flex gap-1 mt-0.5">
                          {(['left', 'center', 'right'] as const).map((align) => (
                            <button
                              key={align}
                              type="button"
                              onClick={() => updatePatch(selectedPatch.id, { align })}
                              className={cn(
                                'flex-1 py-1 rounded text-[10px] border cursor-pointer',
                                selectedPatch.align === align
                                  ? 'bg-indigo-600 border-indigo-400 text-white'
                                  : 'bg-white/5 border-white/10 text-gray-400'
                              )}
                            >
                              {align === 'left' ? 'G' : align === 'center' ? 'C' : 'D'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <label className="flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedPatch.blurBackdrop}
                          onChange={(e) => updatePatch(selectedPatch.id, { blurBackdrop: e.target.checked })}
                          className="rounded accent-indigo-500"
                        />
                        <span>Flouter l’arrière-plan</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => handleDeletePatch(selectedPatch.id)}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-[11px] cursor-pointer"
                      >
                        <Trash2 size={12} />
                        <span>Supprimer</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-400 py-2">
                    Aucune zone sélectionnée. Cliquez sur « Ajouter texte / masque » pour modifier une information sur l’image.
                  </p>
                )}
              </div>
            )}

            {/* Tab 2: Filters */}
            {activeTab === 'filters' && (
              <div className="space-y-2.5 text-xs">
                {[
                  { key: 'brightness' as const, label: 'Luminosité', min: 40, max: 180, unit: '%' },
                  { key: 'contrast' as const, label: 'Contraste', min: 40, max: 180, unit: '%' },
                  { key: 'saturate' as const, label: 'Saturation', min: 0, max: 200, unit: '%' },
                  { key: 'grayscale' as const, label: 'Noir & Blanc', min: 0, max: 100, unit: '%' },
                  { key: 'sepia' as const, label: 'Sépia', min: 0, max: 100, unit: '%' },
                  { key: 'blur' as const, label: 'Flou', min: 0, max: 12, unit: 'px' },
                ].map((item) => (
                  <div key={item.key}>
                    <div className="flex justify-between text-[11px] text-gray-300 mb-0.5">
                      <span>{item.label}</span>
                      <span className="text-gray-400 tabular-nums">
                        {filters[item.key]}
                        {item.unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={item.min}
                      max={item.max}
                      value={filters[item.key]}
                      onChange={(e) =>
                        setFilters((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                  className="w-full py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 text-[11px] font-medium cursor-pointer"
                >
                  Réinitialiser les filtres
                </button>
              </div>
            )}

            {/* Tab 3: Pollinations AI Image-to-Image Transform */}
            {activeTab === 'ai' && (
              <div className="space-y-2.5 text-xs">
                <p className="text-[11px] text-gray-400 leading-relaxed">
                  Optionnel : régénérez entièrement l’image via Pollinations IA (Kontext) en décrivant la transformation souhaitée.
                </p>
                <textarea
                  rows={3}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ex: Change le texte en 'OUVERT 24H/24' et rends l'arrière-plan bleu nuit..."
                  className="w-full px-2.5 py-2 rounded-lg bg-black/50 border border-white/15 text-white text-xs outline-none focus:border-cyan-500 resize-none"
                />
                {aiError && (
                  <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-[11px] flex items-start gap-1.5">
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <span>{aiError}</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleRunAiTransform}
                  disabled={isAiLoading || !activeSourceUrl || !aiPrompt.trim()}
                  className="w-full py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isAiLoading ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>Transformation IA en cours...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={13} />
                      <span>Appliquer avec l’IA</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Fullscreen Lightbox */}
      <AnimatePresence>
        {isFullscreen && (
          <div
            className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setIsFullscreen(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-5xl w-full flex flex-col items-center gap-4"
            >
              <button
                type="button"
                onClick={() => setIsFullscreen(false)}
                className="self-end p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X size={18} />
              </button>
              {renderStage(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
