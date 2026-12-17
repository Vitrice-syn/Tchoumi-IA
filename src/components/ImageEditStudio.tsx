import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Sparkles,
  Plus,
  Trash2,
  Upload,
  RefreshCw,
  Undo2,
  Move,
  MousePointer2,
  Pipette,
  Paintbrush,
  SlidersHorizontal,
  Wand2,
  Maximize2,
  X,
  AlertCircle,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Minus,
  Check,
  Eraser,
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

interface BrushStroke {
  id: string;
  points: Array<{ x: number; y: number }>; // normalized 0..100
  color: string;
  sizePct: number; // % of image width (0.5..10)
}

type CanvasTool = 'select' | 'add-text' | 'eyedropper' | 'brush';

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
    x: Number.isFinite(Number(p.x)) ? Math.max(0, Math.min(96, Number(p.x))) : 10,
    y: Number.isFinite(Number(p.y)) ? Math.max(0, Math.min(96, Number(p.y))) : 10 + idx * 10,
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

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export const ImageEditStudio: React.FC<{
  payload: ImageEditPayload;
  sourceImageUrl?: string;
}> = ({ payload, sourceImageUrl }) => {
  const [localUploadedUrl, setLocalUploadedUrl] = useState<string | null>(null);
  const activeSourceUrl = localUploadedUrl || sourceImageUrl || '';

  const [patches, setPatches] = useState<NormalizedPatch[]>(() => normalizePatches(payload.patches));
  const [strokes, setStrokes] = useState<BrushStroke[]>([]);
  const [filters, setFilters] = useState<Required<ImageEditFilters>>(() => ({
    ...DEFAULT_FILTERS,
    ...(payload.filters || {}),
  }));
  const [selectedId, setSelectedId] = useState<string | null>(
    () => normalizePatches(payload.patches)[0]?.id || null
  );
  const [editingPatchId, setEditingPatchId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<CanvasTool>('select');
  const [brushColor, setBrushColor] = useState<string>('#0f172a');
  const [brushSizePct, setBrushSizePct] = useState<number>(3);
  const [sampledFeedback, setSampledFeedback] = useState<string | null>(null);
  const [showFiltersBar, setShowFiltersBar] = useState(false);
  const [showAiBar, setShowAiBar] = useState(false);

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
  const inlineInputRef = useRef<HTMLTextAreaElement>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const currentStrokeIdRef = useRef<string | null>(null);
  const justDraggedRef = useRef<boolean>(false);

  const dragStateRef = useRef<
    | {
        mode: 'move';
        id: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        moved: boolean;
      }
    | {
        mode: 'resize';
        id: string;
        startX: number;
        startY: number;
        origW: number;
        origH: number;
      }
    | null
  >(null);

  useEffect(() => {
    const nextPatches = normalizePatches(payload.patches);
    setPatches(nextPatches);
    setSelectedId(nextPatches[0]?.id || null);
    setEditingPatchId(null);
    setFilters({ ...DEFAULT_FILTERS, ...(payload.filters || {}) });
    setAiPrompt(payload.aiEditPrompt || '');
  }, [payload]);

  useEffect(() => {
    if (editingPatchId && inlineInputRef.current) {
      inlineInputRef.current.focus();
      inlineInputRef.current.select();
    }
  }, [editingPatchId]);

  const displayedBaseImage = viewMode === 'ai' && aiResultUrl ? aiResultUrl : activeSourceUrl;

  // Prepare offscreen canvas for pixel eyedropper directly on the image
  useEffect(() => {
    if (!displayedBaseImage) {
      sampleCanvasRef.current = null;
      return;
    }
    let cancelled = false;
    const img = new Image();
    if (!displayedBaseImage.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (cancelled) return;
      try {
        const w = img.naturalWidth || 1024;
        const h = img.naturalHeight || 1024;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          sampleCanvasRef.current = c;
        }
      } catch {
        sampleCanvasRef.current = null;
      }
    };
    img.onerror = () => {
      sampleCanvasRef.current = null;
    };
    img.src = displayedBaseImage;
    return () => {
      cancelled = true;
    };
  }, [displayedBaseImage]);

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

  const updatePatch = (id: string, partial: Partial<NormalizedPatch>) => {
    setPatches((prev) => prev.map((p) => (p.id === id ? { ...p, ...partial } : p)));
  };

  const createPatchAt = (xPct: number, yPct: number, defaultText = 'Nouveau texte') => {
    const width = 34;
    const height = 9;
    const clampedX = Math.max(2, Math.min(98 - width, Number((xPct - width / 2).toFixed(1))));
    const clampedY = Math.max(2, Math.min(98 - height, Number((yPct - height / 2).toFixed(1))));
    const newId = `patch_${Date.now()}`;
    const newPatch: NormalizedPatch = {
      id: newId,
      x: clampedX,
      y: clampedY,
      width,
      height,
      patchBg: brushColor || '#0f172a',
      blurBackdrop: false,
      text: defaultText,
      color: '#ffffff',
      fontSizePct: 3.4,
      fontWeight: 'bold',
      align: 'center',
      borderRadius: 6,
    };
    setPatches((prev) => [...prev, newPatch]);
    setSelectedId(newId);
    setEditingPatchId(newId);
    setActiveTool('select');
    setViewMode('edited');
  };

  const handleDeletePatch = (id: string) => {
    setPatches((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || null);
      }
      if (editingPatchId === id) {
        setEditingPatchId(null);
      }
      return next;
    });
  };

  const handleReset = () => {
    const nextPatches = normalizePatches(payload.patches);
    setPatches(nextPatches);
    setStrokes([]);
    setSelectedId(nextPatches[0]?.id || null);
    setEditingPatchId(null);
    setFilters({ ...DEFAULT_FILTERS, ...(payload.filters || {}) });
    setViewMode('edited');
    setActiveTool('select');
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

  const sampleColorAtPercent = (xPct: number, yPct: number): string | null => {
    const c = sampleCanvasRef.current;
    if (!c) return null;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    try {
      const px = Math.max(0, Math.min(c.width - 1, Math.round((xPct / 100) * c.width)));
      const py = Math.max(0, Math.min(c.height - 1, Math.round((yPct / 100) * c.height)));
      const data = ctx.getImageData(px, py, 1, 1).data;
      return rgbToHex(data[0], data[1], data[2]);
    } catch {
      return null;
    }
  };

  const getRelativePercent = (clientX: number, clientY: number): { x: number; y: number } | null => {
    if (!containerRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handlePointerDownStage = (e: React.PointerEvent) => {
    if (viewMode !== 'edited') return;
    const coords = getRelativePercent(e.clientX, e.clientY);
    if (!coords) return;

    if (activeTool === 'add-text') {
      e.preventDefault();
      createPatchAt(coords.x, coords.y, 'Texte ici');
      return;
    }

    if (activeTool === 'eyedropper') {
      e.preventDefault();
      const sampled = sampleColorAtPercent(coords.x, coords.y);
      if (sampled) {
        setBrushColor(sampled);
        if (selectedId) {
          updatePatch(selectedId, { patchBg: sampled });
        }
        setSampledFeedback(`Couleur capturée : ${sampled}`);
        setTimeout(() => setSampledFeedback(null), 2200);
      } else {
        setSampledFeedback('Pipette indisponible sur cette source externe.');
        setTimeout(() => setSampledFeedback(null), 2400);
      }
      setActiveTool('select');
      return;
    }

    if (activeTool === 'brush') {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const strokeId = `stroke_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      currentStrokeIdRef.current = strokeId;
      setStrokes((prev) => [
        ...prev,
        {
          id: strokeId,
          points: [coords],
          color: brushColor,
          sizePct: brushSizePct,
        },
      ]);
      return;
    }

    // Default select tool clicking empty image area commits inline editing
    setEditingPatchId(null);
  };

  const handlePointerDownPatch = (e: React.PointerEvent, patch: NormalizedPatch) => {
    if (viewMode !== 'edited') return;
    if (activeTool === 'eyedropper' || activeTool === 'brush') {
      // Allow sampling or painting straight over the stage coordinates
      return;
    }
    if (editingPatchId === patch.id) {
      e.stopPropagation();
      return;
    }
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(patch.id);
    dragStateRef.current = {
      mode: 'move',
      id: patch.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: patch.x,
      origY: patch.y,
      moved: false,
    };
  };

  const handlePointerDownResize = (e: React.PointerEvent, patch: NormalizedPatch) => {
    if (viewMode !== 'edited') return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSelectedId(patch.id);
    setEditingPatchId(null);
    dragStateRef.current = {
      mode: 'resize',
      id: patch.id,
      startX: e.clientX,
      startY: e.clientY,
      origW: patch.width,
      origH: patch.height,
    };
  };

  const handlePointerMoveContainer = (e: React.PointerEvent) => {
    if (activeTool === 'brush' && currentStrokeIdRef.current) {
      const coords = getRelativePercent(e.clientX, e.clientY);
      if (!coords) return;
      const targetId = currentStrokeIdRef.current;
      setStrokes((prev) =>
        prev.map((s) => (s.id === targetId ? { ...s, points: [...s.points, coords] } : s))
      );
      return;
    }

    const drag = dragStateRef.current;
    if (!drag || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dxPct = ((e.clientX - drag.startX) / rect.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / rect.height) * 100;

    if (drag.mode === 'move') {
      if (Math.abs(e.clientX - drag.startX) > 3 || Math.abs(e.clientY - drag.startY) > 3) {
        drag.moved = true;
      }
      setPatches((prev) =>
        prev.map((p) => {
          if (p.id !== drag.id) return p;
          const clampedX = Math.max(0, Math.min(100 - p.width, Number((drag.origX + dxPct).toFixed(1))));
          const clampedY = Math.max(0, Math.min(100 - p.height, Number((drag.origY + dyPct).toFixed(1))));
          return { ...p, x: clampedX, y: clampedY };
        })
      );
    } else if (drag.mode === 'resize') {
      setPatches((prev) =>
        prev.map((p) => {
          if (p.id !== drag.id) return p;
          const nextW = Math.max(6, Math.min(100 - p.x, Number((drag.origW + dxPct).toFixed(1))));
          const nextH = Math.max(4, Math.min(100 - p.y, Number((drag.origH + dyPct).toFixed(1))));
          return { ...p, width: nextW, height: nextH };
        })
      );
    }
  };

  const handlePointerUpContainer = () => {
    const drag = dragStateRef.current;
    justDraggedRef.current = drag?.mode === 'move' ? drag.moved : drag?.mode === 'resize';
    currentStrokeIdRef.current = null;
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
        if (!displayedBaseImage.startsWith('data:')) {
          el.crossOrigin = 'anonymous';
        }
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
        // Draw direct brush / mask strokes
        for (const stroke of strokes) {
          if (!stroke.points.length) continue;
          ctx.save();
          ctx.strokeStyle = stroke.color;
          ctx.fillStyle = stroke.color;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const pxWidth = Math.max(2, (stroke.sizePct / 100) * w);
          ctx.lineWidth = pxWidth;
          if (stroke.points.length === 1) {
            ctx.beginPath();
            ctx.arc((stroke.points[0].x / 100) * w, (stroke.points[0].y / 100) * h, pxWidth / 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.moveTo((stroke.points[0].x / 100) * w, (stroke.points[0].y / 100) * h);
            for (let i = 1; i < stroke.points.length; i++) {
              ctx.lineTo((stroke.points[i].x / 100) * w, (stroke.points[i].y / 100) * h);
            }
            ctx.stroke();
          }
          ctx.restore();
        }

        // Draw text & cover patches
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
        <div className="p-8 text-center flex flex-col items-center justify-center gap-3 bg-[#090b12] rounded-xl border border-dashed border-white/15 w-full">
          <Upload size={24} className="text-indigo-400" />
          <p className="text-xs sm:text-sm text-gray-300 max-w-sm">
            Importez une image pour cliquer, effacer ou modifier du texte directement sur l’image.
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

    const stageCursor =
      fullscreenMode || viewMode !== 'edited'
        ? 'cursor-default'
        : activeTool === 'add-text'
          ? 'cursor-text'
          : activeTool === 'eyedropper' || activeTool === 'brush'
            ? 'cursor-crosshair'
            : 'cursor-default';

    return (
      <div
        ref={fullscreenMode ? undefined : containerRef}
        onPointerDown={fullscreenMode ? undefined : handlePointerDownStage}
        onPointerMove={fullscreenMode ? undefined : handlePointerMoveContainer}
        onPointerUp={fullscreenMode ? undefined : handlePointerUpContainer}
        onPointerCancel={fullscreenMode ? undefined : handlePointerUpContainer}
        className={cn(
          'relative inline-block w-full select-none overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl touch-none',
          stageCursor,
          fullscreenMode ? 'max-h-[75vh] w-auto' : 'max-w-2xl'
        )}
      >
        <img
          src={displayedBaseImage}
          alt="Image éditée"
          draggable={false}
          onLoad={(e) => {
            const target = e.currentTarget;
            if (target.naturalWidth && target.naturalHeight) {
              setImgDims({ w: target.naturalWidth, h: target.naturalHeight });
            }
          }}
          className="w-full h-auto block object-contain pointer-events-none"
          style={viewMode === 'edited' ? { filter: filterCss } : undefined}
        />

        {/* Freehand Mask / Brush Layer directly on the image */}
        {viewMode === 'edited' && strokes.length > 0 && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            {strokes.map((s) =>
              s.points.length === 1 ? (
                <circle
                  key={s.id}
                  cx={s.points[0].x}
                  cy={s.points[0].y}
                  r={s.sizePct / 2}
                  fill={s.color}
                />
              ) : (
                <polyline
                  key={s.id}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={s.sizePct}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={s.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                />
              )
            )}
          </svg>
        )}

        {/* Direct-on-image Editable Text & Mask Patches */}
        {viewMode === 'edited' &&
          patches.map((patch) => {
            const isSelected = selectedId === patch.id;
            const isEditingHere = !fullscreenMode && editingPatchId === patch.id;
            const justifyClass =
              patch.align === 'left'
                ? 'justify-start text-left'
                : patch.align === 'right'
                  ? 'justify-end text-right'
                  : 'justify-center text-center';
            const computedFontClamp = `clamp(10px, ${patch.fontSizePct * 0.45}vw, ${Math.max(
              14,
              Math.round((patch.fontSizePct / 100) * Math.min(imgDims.h, 580))
            )}px)`;

            return (
              <div
                key={patch.id}
                onPointerDown={fullscreenMode ? undefined : (e) => handlePointerDownPatch(e, patch)}
                onDoubleClick={
                  fullscreenMode
                    ? undefined
                    : (e) => {
                        e.stopPropagation();
                        setSelectedId(patch.id);
                        setEditingPatchId(patch.id);
                      }
                }
                onClick={
                  fullscreenMode
                    ? undefined
                    : (e) => {
                        if (activeTool === 'eyedropper' || activeTool === 'brush') return;
                        e.stopPropagation();
                        if (justDraggedRef.current) {
                          justDraggedRef.current = false;
                          return;
                        }
                        if (isSelected) {
                          setEditingPatchId(patch.id);
                        } else {
                          setSelectedId(patch.id);
                        }
                      }
                }
                className={cn(
                  'absolute flex items-center px-2 transition-shadow',
                  !fullscreenMode && activeTool === 'select' && !isEditingHere && 'cursor-grab active:cursor-grabbing',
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
                {isEditingHere ? (
                  <textarea
                    ref={inlineInputRef}
                    value={patch.text}
                    onChange={(e) => updatePatch(patch.id, { text: e.target.value })}
                    onPointerDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditingPatchId(null);
                      }
                    }}
                    className={cn(
                      'w-full h-full bg-transparent outline-none resize-none overflow-hidden leading-tight flex items-center',
                      patch.align === 'left'
                        ? 'text-left'
                        : patch.align === 'right'
                          ? 'text-right'
                          : 'text-center'
                    )}
                    style={{
                      color: patch.color,
                      fontSize: 'inherit',
                      fontWeight: 'inherit',
                      lineHeight: 'inherit',
                    }}
                  />
                ) : (
                  <span className="w-full whitespace-pre-wrap break-words leading-tight pointer-events-none">
                    {patch.text || (isSelected && !fullscreenMode ? 'Double-cliquez pour écrire' : '')}
                  </span>
                )}

                {/* Direct Bottom-Right Resize Handle on the Image */}
                {isSelected && !fullscreenMode && !isEditingHere && (
                  <div
                    onPointerDown={(e) => handlePointerDownResize(e, patch)}
                    title="Redimensionner directement sur l’image"
                    className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-cyan-400 border-2 border-[#0b0d14] cursor-nwse-resize shadow-md"
                  />
                )}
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

      {/* Top Header */}
      <div className="px-4 py-3 bg-white/[0.03] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 shrink-0">
            <Wand2 size={16} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-semibold text-white truncate">
              Tchoumi Studio · Édition Directe sur Image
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

      {/* Direct On-Image Canvas Tools Bar */}
      {displayedBaseImage && viewMode === 'edited' && (
        <div className="px-4 py-2 bg-[#0f131f] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTool('select')}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors',
                activeTool === 'select'
                  ? 'bg-indigo-600 border-indigo-400 text-white'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              )}
            >
              <MousePointer2 size={12} />
              <span>Déplacer / Écrire</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((t) => (t === 'add-text' ? 'select' : 'add-text'))}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors',
                activeTool === 'add-text'
                  ? 'bg-cyan-600 border-cyan-400 text-white'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              )}
            >
              <Plus size={12} />
              <span>+ Texte au clic</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((t) => (t === 'eyedropper' ? 'select' : 'eyedropper'))}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors',
                activeTool === 'eyedropper'
                  ? 'bg-amber-500 border-amber-300 text-black font-semibold'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              )}
              title="Cliquer sur l’image pour capturer la couleur du fond"
            >
              <Pipette size={12} />
              <span>Pipette fond</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((t) => (t === 'brush' ? 'select' : 'brush'))}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors',
                activeTool === 'brush'
                  ? 'bg-emerald-600 border-emerald-400 text-white'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              )}
              title="Peindre / masquer directement sur l’image"
            >
              <Paintbrush size={12} />
              <span>Masquer au pinceau</span>
            </button>

            {strokes.length > 0 && (
              <button
                type="button"
                onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 text-[11px] cursor-pointer"
                title="Annuler le dernier coup de pinceau"
              >
                <Eraser size={12} />
                <span>Annuler trait</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setShowFiltersBar((s) => !s);
                setShowAiBar(false);
              }}
              className={cn(
                'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors',
                showFiltersBar
                  ? 'bg-indigo-600/25 border-indigo-400/50 text-indigo-200'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              )}
            >
              <SlidersHorizontal size={12} />
              <span>Filtres</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAiBar((s) => !s);
                setShowFiltersBar(false);
              }}
              className={cn(
                'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors',
                showAiBar
                  ? 'bg-cyan-600/25 border-cyan-400/50 text-cyan-200'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              )}
            >
              <Sparkles size={12} />
              <span>Retouche IA</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 text-[11px] cursor-pointer"
              title="Tout réinitialiser"
            >
              <Undo2 size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Optional Brush Settings Strip */}
      {displayedBaseImage && viewMode === 'edited' && activeTool === 'brush' && (
        <div className="px-4 py-2 bg-emerald-950/25 border-b border-emerald-500/20 flex flex-wrap items-center gap-4 text-[11px] text-emerald-100">
          <div className="flex items-center gap-2">
            <span>Couleur du masque :</span>
            <input
              type="color"
              value={brushColor}
              onChange={(e) => setBrushColor(e.target.value)}
              className="w-6 h-6 rounded border border-white/20 bg-transparent cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setActiveTool('eyedropper')}
              className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] flex items-center gap-1 cursor-pointer"
            >
              <Pipette size={10} />
              <span>Prendre sur l’image</span>
            </button>
          </div>
          <div className="flex items-center gap-2 flex-1 max-w-xs">
            <span>Épaisseur :</span>
            <input
              type="range"
              min={0.6}
              max={10}
              step={0.4}
              value={brushSizePct}
              onChange={(e) => setBrushSizePct(Number(e.target.value))}
              className="flex-1 accent-emerald-400"
            />
          </div>
        </div>
      )}

      {/* Optional Collapsible Filters Strip */}
      {showFiltersBar && viewMode === 'edited' && (
        <div className="px-4 py-2.5 bg-white/[0.02] border-b border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
          {[
            { key: 'brightness' as const, label: 'Luminosité', min: 40, max: 180, unit: '%' },
            { key: 'contrast' as const, label: 'Contraste', min: 40, max: 180, unit: '%' },
            { key: 'saturate' as const, label: 'Saturation', min: 0, max: 200, unit: '%' },
            { key: 'blur' as const, label: 'Flou', min: 0, max: 12, unit: 'px' },
          ].map((item) => (
            <div key={item.key}>
              <div className="flex justify-between text-gray-300 mb-0.5">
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
        </div>
      )}

      {/* Optional Collapsible AI Transform Strip */}
      {showAiBar && (
        <div className="px-4 py-2.5 bg-cyan-950/20 border-b border-cyan-500/20 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Ex: Remplace le prix par '15 000 FCFA' et mets un fond bleu nuit..."
              className="flex-1 px-3 py-1.5 rounded-lg bg-black/50 border border-white/15 text-xs text-white outline-none focus:border-cyan-500"
            />
            <button
              type="button"
              onClick={handleRunAiTransform}
              disabled={isAiLoading || !activeSourceUrl || !aiPrompt.trim()}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isAiLoading ? <RefreshCw size={12} className="animate-spin" /> : <Sparkles size={12} />}
              <span>{isAiLoading ? 'Retouche...' : 'Appliquer via IA'}</span>
            </button>
          </div>
          {aiError && (
            <div className="text-[11px] text-red-300 flex items-center gap-1.5">
              <AlertCircle size={13} />
              <span>{aiError}</span>
            </div>
          )}
        </div>
      )}

      {/* Primary Center Stage: Direct On-Image Workspace */}
      <div className="p-4 flex flex-col items-center gap-3">
        {sampledFeedback && (
          <div className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[11px] font-medium">
            {sampledFeedback}
          </div>
        )}

        {activeTool === 'add-text' && (
          <div className="px-3 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 text-[11px]">
            Cliquez n’importe où directement sur l’image pour placer et écrire votre texte.
          </div>
        )}

        {activeTool === 'eyedropper' && (
          <div className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 text-[11px]">
            Cliquez sur une zone de fond de l’image pour copier sa couleur exacte.
          </div>
        )}

        {renderStage(false)}

        {/* Compact Floating Micro-Bar for Selected On-Image Zone */}
        {displayedBaseImage && viewMode === 'edited' && selectedPatch && (
          <div className="w-full max-w-2xl rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1" title="Couleur du texte">
                <span className="text-gray-400">Texte</span>
                <input
                  type="color"
                  value={selectedPatch.color.startsWith('#') ? selectedPatch.color : '#ffffff'}
                  onChange={(e) => updatePatch(selectedPatch.id, { color: e.target.value })}
                  className="w-6 h-6 rounded border border-white/15 bg-transparent cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-1" title="Couleur du masque de fond">
                <span className="text-gray-400">Fond</span>
                <input
                  type="color"
                  value={selectedPatch.patchBg.startsWith('#') ? selectedPatch.patchBg : '#0f172a'}
                  onChange={(e) => updatePatch(selectedPatch.id, { patchBg: e.target.value })}
                  className="w-6 h-6 rounded border border-white/15 bg-transparent cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => updatePatch(selectedPatch.id, { patchBg: 'transparent' })}
                  className={cn(
                    'px-1.5 py-0.5 rounded border text-[10px] cursor-pointer',
                    selectedPatch.patchBg === 'transparent'
                      ? 'bg-indigo-600 border-indigo-400 text-white'
                      : 'bg-white/5 border-white/10 text-gray-300'
                  )}
                >
                  Transp.
                </button>
              </div>

              <div className="flex items-center gap-0.5 bg-black/40 border border-white/10 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() =>
                    updatePatch(selectedPatch.id, {
                      fontSizePct: Math.max(1.2, Number((selectedPatch.fontSizePct - 0.3).toFixed(1))),
                    })
                  }
                  className="p-1 text-gray-300 hover:text-white cursor-pointer"
                  title="Réduire police"
                >
                  <Minus size={11} />
                </button>
                <span className="px-1 text-[10px] text-gray-400 tabular-nums">
                  {selectedPatch.fontSizePct.toFixed(1)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updatePatch(selectedPatch.id, {
                      fontSizePct: Math.min(14, Number((selectedPatch.fontSizePct + 0.3).toFixed(1))),
                    })
                  }
                  className="p-1 text-gray-300 hover:text-white cursor-pointer"
                  title="Agrandir police"
                >
                  <Plus size={11} />
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  updatePatch(selectedPatch.id, {
                    fontWeight: selectedPatch.fontWeight === 'bold' || selectedPatch.fontWeight === 'black' ? 'normal' : 'bold',
                  })
                }
                className={cn(
                  'p-1.5 rounded-lg border cursor-pointer',
                  selectedPatch.fontWeight === 'bold' || selectedPatch.fontWeight === 'black'
                    ? 'bg-indigo-600 border-indigo-400 text-white'
                    : 'bg-white/5 border-white/10 text-gray-300'
                )}
                title="Gras"
              >
                <Bold size={11} />
              </button>

              <div className="flex items-center bg-black/40 border border-white/10 rounded-lg p-0.5">
                {(
                  [
                    { key: 'left', Icon: AlignLeft },
                    { key: 'center', Icon: AlignCenter },
                    { key: 'right', Icon: AlignRight },
                  ] as const
                ).map(({ key, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => updatePatch(selectedPatch.id, { align: key })}
                    className={cn(
                      'p-1 rounded cursor-pointer',
                      selectedPatch.align === key ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                    )}
                  >
                    <Icon size={11} />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {editingPatchId === selectedPatch.id ? (
                <button
                  type="button"
                  onClick={() => setEditingPatchId(null)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer"
                >
                  <Check size={12} />
                  <span>Valider texte</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingPatchId(selectedPatch.id)}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white cursor-pointer"
                >
                  Modifier texte
                </button>
              )}

              <button
                type="button"
                onClick={() => handleDeletePatch(selectedPatch.id)}
                className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 cursor-pointer"
                title="Supprimer cette zone"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        )}

        {displayedBaseImage && viewMode === 'edited' && (
          <p className="text-[11px] text-gray-400 flex items-center gap-1.5 text-center">
            <Move size={12} className="text-cyan-400 shrink-0" />
            <span>
              Double-cliquez sur un texte pour taper directement sur l’image, glissez pour déplacer, ou utilisez la poignée cyan pour redimensionner.
            </span>
          </p>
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
