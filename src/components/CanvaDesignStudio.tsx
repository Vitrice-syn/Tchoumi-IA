import React, { useMemo, useState } from 'react';
import {
  Download,
  SlidersHorizontal,
  Palette,
  RefreshCw,
  Image as ImageIcon,
  Check,
  Maximize2,
  X,
  Phone,
  MapPin,
  Globe,
  Calendar,
  FileCode2,
  ArrowRight,
  Layers,
  Type,
  Contact,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { AnimatePresence, motion } from 'motion/react';

export type DesignTemplateType =
  | 'flyer-event'
  | 'flyer-business'
  | 'flyer-luxury'
  | 'logo-emblem'
  | 'logo-minimal'
  | 'banner-social'
  | 'business-card';

export type LogoSymbolType = 'hexagon' | 'circle' | 'shield' | 'diamond' | 'spark' | 'crown';
export type FlyerVisualStyle = 'canva-pro' | 'editorial-dark' | 'minimal-clean';

export interface DesignStudioPayload {
  template?: DesignTemplateType;
  brandName?: string;
  monogram?: string;
  badge?: string;
  title: string;
  subtitle?: string;
  highlights?: string[];
  dateOrTag?: string;
  location?: string;
  phone?: string;
  email?: string;
  website?: string;
  priceOrOffer?: string;
  ctaText?: string;
  primaryColor?: string;
  accentColor?: string;
  bgColor?: string;
  logoSymbol?: LogoSymbolType;
  backgroundPrompt?: string;
}

const DESIGN_PALETTES = [
  { name: 'Bleu & Or Canva', primary: '#1d4ed8', accent: '#f59e0b', bg: '#f8fafc' },
  { name: 'Cobalt & Ambre Nuit', primary: '#2563eb', accent: '#fbbf24', bg: '#070b14' },
  { name: 'Or & Obsidienne', primary: '#b45309', accent: '#fbbf24', bg: '#0a0908' },
  { name: 'Émeraude Business', primary: '#047857', accent: '#10b981', bg: '#f0fdf4' },
  { name: 'Carmin & Soleil', primary: '#dc2626', accent: '#f59e0b', bg: '#ffffff' },
  { name: 'Indigo Studio', primary: '#4f46e5', accent: '#38bdf8', bg: '#090b16' },
];

const TEMPLATE_OPTIONS: Array<{ id: DesignTemplateType; label: string }> = [
  { id: 'flyer-business', label: 'Flyer Commercial' },
  { id: 'flyer-event', label: 'Flyer Événement' },
  { id: 'flyer-luxury', label: 'Affiche Prestige' },
  { id: 'logo-emblem', label: 'Logo Emblème' },
  { id: 'logo-minimal', label: 'Logo Minimaliste' },
  { id: 'banner-social', label: 'Bannière 16:9' },
  { id: 'business-card', label: 'Carte de Visite' },
];

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 165;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const LogoVectorMark: React.FC<{
  symbol: LogoSymbolType;
  monogram: string;
  primary: string;
  accent: string;
  lightMode?: boolean;
  size?: number;
}> = ({ symbol, monogram, primary, accent, lightMode = false, size = 84 }) => {
  const letters = (monogram || 'T').slice(0, 3).toUpperCase();
  const uid = React.useId().replace(/:/g, '');
  const gradId = `tchoumi-grad-${uid}`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className="shrink-0">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={primary} />
          <stop offset="100%" stopColor={accent} />
        </linearGradient>
      </defs>
      {symbol === 'circle' && (
        <>
          <circle
            cx="60"
            cy="60"
            r="52"
            fill={`url(#${gradId})`}
            fillOpacity="0.16"
            stroke={`url(#${gradId})`}
            strokeWidth="5"
          />
          <circle
            cx="60"
            cy="60"
            r="41"
            fill="none"
            stroke={accent}
            strokeOpacity="0.45"
            strokeWidth="1.5"
            strokeDasharray="5 4"
          />
        </>
      )}
      {symbol === 'hexagon' && (
        <polygon
          points="60,8 106,34 106,86 60,112 14,86 14,34"
          fill={`url(#${gradId})`}
          fillOpacity="0.18"
          stroke={`url(#${gradId})`}
          strokeWidth="5"
          strokeLinejoin="round"
        />
      )}
      {symbol === 'shield' && (
        <path
          d="M60 10 L102 26 V58 C102 84 82 102 60 110 C38 102 18 84 18 58 V26 Z"
          fill={`url(#${gradId})`}
          fillOpacity="0.18"
          stroke={`url(#${gradId})`}
          strokeWidth="5"
          strokeLinejoin="round"
        />
      )}
      {symbol === 'diamond' && (
        <polygon
          points="60,8 112,60 60,112 8,60"
          fill={`url(#${gradId})`}
          fillOpacity="0.18"
          stroke={`url(#${gradId})`}
          strokeWidth="5"
          strokeLinejoin="round"
        />
      )}
      {symbol === 'spark' && (
        <>
          <rect
            x="14"
            y="14"
            width="92"
            height="92"
            rx="24"
            fill={`url(#${gradId})`}
            fillOpacity="0.16"
            stroke={`url(#${gradId})`}
            strokeWidth="5"
          />
          <path
            d="M60 18 L66 36 L84 42 L66 48 L60 66 L54 48 L36 42 L54 36 Z"
            fill={accent}
            fillOpacity="0.32"
          />
        </>
      )}
      {symbol === 'crown' && (
        <>
          <rect
            x="14"
            y="16"
            width="92"
            height="88"
            rx="20"
            fill={`url(#${gradId})`}
            fillOpacity="0.16"
            stroke={`url(#${gradId})`}
            strokeWidth="5"
          />
          <path d="M36 40 L48 26 L60 36 L72 26 L84 40 Z" fill={accent} />
        </>
      )}
      <text
        x="60"
        y={symbol === 'crown' ? '74' : '69'}
        textAnchor="middle"
        fill={lightMode ? '#0f172a' : '#ffffff'}
        fontSize={letters.length > 2 ? '27' : '33'}
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
        letterSpacing="1"
      >
        {letters}
      </text>
    </svg>
  );
};

export const CanvaDesignStudio: React.FC<{ payload: DesignStudioPayload }> = ({ payload }) => {
  const initialTemplate = payload.template || 'flyer-business';
  const defaultStyle: FlyerVisualStyle =
    initialTemplate === 'flyer-luxury' ? 'editorial-dark' : 'canva-pro';

  const [design, setDesign] = useState<DesignStudioPayload>(() => ({
    template: initialTemplate,
    brandName: payload.brandName || 'Tchoumi Studio',
    monogram:
      payload.monogram ||
      (payload.brandName || payload.title || 'TS')
        .split(/\s+/)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
    badge: payload.badge || '',
    title: payload.title || 'Votre Titre Principal',
    subtitle: payload.subtitle || '',
    highlights: Array.isArray(payload.highlights) ? payload.highlights : [],
    dateOrTag: payload.dateOrTag || '',
    location: payload.location || '',
    phone: payload.phone || '',
    email: payload.email || '',
    website: payload.website || '',
    priceOrOffer: payload.priceOrOffer || '',
    ctaText: payload.ctaText || '',
    primaryColor: payload.primaryColor || '#1d4ed8',
    accentColor: payload.accentColor || '#f59e0b',
    bgColor:
      initialTemplate === 'flyer-luxury'
        ? payload.bgColor || '#070b14'
        : '#f8fafc',
    logoSymbol: payload.logoSymbol || 'hexagon',
    backgroundPrompt: payload.backgroundPrompt || '',
  }));

  const [visualStyle, setVisualStyle] = useState<FlyerVisualStyle>(defaultStyle);
  const [isEditing, setIsEditing] = useState(false);
  const [editorTab, setEditorTab] = useState<'content' | 'style' | 'contact'>('content');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [useAiBackground, setUseAiBackground] = useState(true);
  const [bgSeed, setBgSeed] = useState(() => Math.floor(Math.random() * 900000) + 10000);
  const [bgLoaded, setBgLoaded] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);

  const isLogo = design.template === 'logo-emblem' || design.template === 'logo-minimal';
  const isBanner = design.template === 'banner-social';
  const isCard = design.template === 'business-card';
  const primary = design.primaryColor || '#1d4ed8';
  const accent = design.accentColor || '#f59e0b';

  const effectiveBg =
    visualStyle === 'editorial-dark'
      ? isLightHex(design.bgColor || '#070b14')
        ? '#070b14'
        : design.bgColor || '#070b14'
      : visualStyle === 'minimal-clean'
        ? '#ffffff'
        : '#f4f7fb';

  const lightMode = isLightHex(effectiveBg);

  const aiPhotoUrl = useMemo(() => {
    if (!useAiBackground || isLogo) return '';
    const promptText =
      design.backgroundPrompt?.trim() ||
      `bright modern commercial photography related to ${design.brandName || ''} ${design.title}, smiling professional people or modern scene, crisp studio lighting, clean composition, no text, no letters, no watermark`;
    return `/api/image/render?prompt=${encodeURIComponent(promptText)}&seed=${bgSeed}`;
  }, [useAiBackground, isLogo, design.backgroundPrompt, design.brandName, design.title, bgSeed]);

  const showToast = (msg: string) => {
    setDownloadedNotice(msg);
    setTimeout(() => setDownloadedNotice(null), 2200);
  };

  const handleSwitchVisualStyle = (nextStyle: FlyerVisualStyle) => {
    setVisualStyle(nextStyle);
    if (nextStyle === 'editorial-dark') {
      setDesign((d) => ({ ...d, bgColor: '#070b14' }));
    } else if (nextStyle === 'minimal-clean') {
      setDesign((d) => ({ ...d, bgColor: '#ffffff' }));
    } else {
      setDesign((d) => ({ ...d, bgColor: '#f8fafc' }));
    }
  };

  const handleDownloadPNG = async () => {
    const dims = isLogo
      ? { w: 1024, h: 1024 }
      : isBanner
        ? { w: 1280, h: 720 }
        : isCard
          ? { w: 1050, h: 600 }
          : { w: 1080, h: 1350 };

    const canvas = document.createElement('canvas');
    canvas.width = dims.w;
    canvas.height = dims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = effectiveBg;
    ctx.fillRect(0, 0, dims.w, dims.h);

    let loadedHeroImg: HTMLImageElement | null = null;
    if (aiPhotoUrl && bgLoaded && !bgFailed) {
      try {
        loadedHeroImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = aiPhotoUrl;
        });
      } catch {
        loadedHeroImg = null;
      }
    }

    const textColor = lightMode ? '#0f172a' : '#ffffff';
    const subTextColor = lightMode ? '#475569' : '#cbd5e1';

    if (isLogo) {
      const cx = dims.w / 2;
      const cy = dims.h * 0.41;
      ctx.save();
      ctx.strokeStyle = primary;
      ctx.fillStyle = `${primary}22`;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, 175, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = textColor;
      ctx.font = '800 126px Plus Jakarta Sans, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((design.monogram || 'T').slice(0, 3).toUpperCase(), cx, cy + 4);

      ctx.font = '800 64px Plus Jakarta Sans, system-ui, sans-serif';
      ctx.fillText(design.brandName || design.title, cx, dims.h * 0.72);
      if (design.subtitle) {
        ctx.fillStyle = accent;
        ctx.font = '600 28px Plus Jakarta Sans, system-ui, sans-serif';
        ctx.fillText(design.subtitle.toUpperCase(), cx, dims.h * 0.79);
      }
      ctx.restore();
    } else if (visualStyle === 'canva-pro' && !isCard) {
      // Bright Canva Commercial Poster Export
      const padX = 64;
      // Top atmospheric gradient splash
      const topGrad = ctx.createLinearGradient(0, 0, dims.w, 320);
      topGrad.addColorStop(0, `${primary}18`);
      topGrad.addColorStop(1, `${accent}18`);
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, dims.w, 340);

      ctx.fillStyle = primary;
      ctx.fillRect(0, 0, dims.w, 14);

      // Brand header
      ctx.fillStyle = primary;
      ctx.font = '900 44px Plus Jakarta Sans, system-ui, sans-serif';
      ctx.fillText((design.brandName || '').toUpperCase(), padX, 88);

      if (design.badge) {
        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.roundRect(dims.w - padX - 420, 44, 420, 50, 10);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 22px Plus Jakarta Sans, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(design.badge.toUpperCase().slice(0, 34), dims.w - padX - 210, 77);
        ctx.textAlign = 'left';
      }

      // Main Title Banner
      ctx.fillStyle = textColor;
      ctx.font = '900 58px Plus Jakarta Sans, system-ui, sans-serif';
      const titleLines = wrapCanvasText(ctx, design.title, dims.w - padX * 2);
      let cursorY = 175;
      for (const line of titleLines.slice(0, 3)) {
        ctx.fillText(line, padX, cursorY);
        cursorY += 68;
      }

      if (design.subtitle) {
        ctx.fillStyle = subTextColor;
        ctx.font = '600 27px Plus Jakarta Sans, system-ui, sans-serif';
        const subLines = wrapCanvasText(ctx, design.subtitle, dims.w - padX * 2);
        for (const line of subLines.slice(0, 2)) {
          ctx.fillText(line, padX, cursorY + 4);
          cursorY += 38;
        }
      }

      // Split Middle: Photo Card Left + Services Right
      const splitY = Math.max(360, cursorY + 24);
      const photoW = 430;
      const photoH = dims.h - splitY - 190;

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX, splitY, photoW, photoH, 24);
      ctx.clip();
      if (loadedHeroImg) {
        const s = Math.max(photoW / loadedHeroImg.width, photoH / loadedHeroImg.height);
        const dw = loadedHeroImg.width * s;
        const dh = loadedHeroImg.height * s;
        ctx.drawImage(loadedHeroImg, padX + (photoW - dw) / 2, splitY + (photoH - dh) / 2, dw, dh);
      } else {
        const pGrad = ctx.createLinearGradient(padX, splitY, padX + photoW, splitY + photoH);
        pGrad.addColorStop(0, primary);
        pGrad.addColorStop(1, accent);
        ctx.fillStyle = pGrad;
        ctx.fillRect(padX, splitY, photoW, photoH);
      }
      ctx.restore();

      // Right Highlights
      const rx = padX + photoW + 38;
      const rw = dims.w - rx - padX;
      let ry = splitY + 12;

      if (design.priceOrOffer) {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(rx, ry, rw, 66, 14);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = '900 30px Plus Jakarta Sans, system-ui, sans-serif';
        ctx.fillText(design.priceOrOffer, rx + 22, ry + 43);
        ry += 98;
      }

      if (design.highlights && design.highlights.length > 0) {
        ctx.fillStyle = primary;
        ctx.font = '800 26px Plus Jakarta Sans, system-ui, sans-serif';
        ctx.fillText('NOS AVANTAGES & SERVICES', rx, ry);
        ry += 42;

        for (const item of design.highlights.slice(0, 5)) {
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(rx + 12, ry - 8, 9, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = textColor;
          ctx.font = '600 25px Plus Jakarta Sans, system-ui, sans-serif';
          const lines = wrapCanvasText(ctx, item, rw - 38);
          for (const l of lines.slice(0, 2)) {
            ctx.fillText(l, rx + 34, ry);
            ry += 34;
          }
          ry += 14;
        }
      }

      // Strong Brand Footer Bar
      const footH = 148;
      const footY = dims.h - footH;
      ctx.fillStyle = primary;
      ctx.fillRect(0, footY, dims.w, footH);
      ctx.fillStyle = accent;
      ctx.fillRect(0, footY, dims.w, 6);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 25px Plus Jakarta Sans, system-ui, sans-serif';
      const leftInfo = [design.location, design.dateOrTag].filter(Boolean).join('  ·  ');
      ctx.fillText(leftInfo || design.website || '', padX, footY + 60);

      if (design.phone) {
        ctx.fillStyle = accent;
        ctx.font = '900 36px Plus Jakarta Sans, system-ui, sans-serif';
        ctx.fillText(design.phone, padX, footY + 110);
      }

      if (design.ctaText) {
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 26px Plus Jakarta Sans, system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${design.ctaText} →`, dims.w - padX, footY + 86);
        ctx.textAlign = 'left';
      }
    } else {
      // Editorial Dark / Minimal Export
      if (loadedHeroImg) {
        const s = Math.max(dims.w / loadedHeroImg.width, dims.h / loadedHeroImg.height);
        ctx.globalAlpha = 0.28;
        ctx.drawImage(
          loadedHeroImg,
          (dims.w - loadedHeroImg.width * s) / 2,
          (dims.h - loadedHeroImg.height * s) / 2,
          loadedHeroImg.width * s,
          loadedHeroImg.height * s
        );
        ctx.globalAlpha = 1;
      }

      const padX = isCard ? 72 : 80;
      let cursorY = isCard ? 88 : 108;
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, dims.w, 10);

      ctx.fillStyle = textColor;
      ctx.font = '800 30px Plus Jakarta Sans, system-ui, sans-serif';
      ctx.fillText((design.brandName || '').toUpperCase(), padX, cursorY);

      cursorY += isCard ? 68 : 96;
      ctx.font = `900 ${isBanner || isCard ? 52 : 68}px Plus Jakarta Sans, system-ui, sans-serif`;
      const tLines = wrapCanvasText(ctx, design.title, dims.w - padX * 2);
      for (const l of tLines.slice(0, 4)) {
        ctx.fillText(l, padX, cursorY);
        cursorY += isBanner || isCard ? 60 : 76;
      }

      if (design.subtitle) {
        cursorY += 12;
        ctx.fillStyle = subTextColor;
        ctx.font = '500 30px Plus Jakarta Sans, system-ui, sans-serif';
        for (const l of wrapCanvasText(ctx, design.subtitle, dims.w - padX * 2).slice(0, 3)) {
          ctx.fillText(l, padX, cursorY);
          cursorY += 40;
        }
      }

      if (design.priceOrOffer) {
        cursorY += 24;
        ctx.fillStyle = accent;
        ctx.font = '900 36px Plus Jakarta Sans, system-ui, sans-serif';
        ctx.fillText(design.priceOrOffer, padX, cursorY);
        cursorY += 56;
      }

      if (design.highlights && design.highlights.length > 0 && !isCard) {
        cursorY += 14;
        for (let i = 0; i < Math.min(4, design.highlights.length); i++) {
          ctx.fillStyle = accent;
          ctx.font = '700 24px monospace';
          ctx.fillText(`0${i + 1}`, padX, cursorY);
          ctx.fillStyle = textColor;
          ctx.font = '600 27px Plus Jakarta Sans, system-ui, sans-serif';
          ctx.fillText(design.highlights[i], padX + 54, cursorY, dims.w - padX * 2 - 54);
          cursorY += 48;
        }
      }

      const fy = dims.h - 120;
      ctx.fillStyle = textColor;
      ctx.font = '700 25px Plus Jakarta Sans, system-ui, sans-serif';
      ctx.fillText(
        [design.location, design.phone, design.website].filter(Boolean).join('  ·  '),
        padX,
        fy
      );
    }

    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `tchoumi_studio_${design.template || 'design'}_${Date.now()}.png`;
    link.click();
    showToast('PNG HD téléchargé');
  };

  const handleDownloadSVG = () => {
    const letters = (design.monogram || 'T').slice(0, 3).toUpperCase();
    const esc = (s?: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    const svgContent = isLogo
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="${effectiveBg}"/>
  <circle cx="512" cy="400" r="190" fill="${primary}" fill-opacity="0.18" stroke="${primary}" stroke-width="18"/>
  <text x="512" y="435" text-anchor="middle" fill="${lightMode ? '#0f172a' : '#ffffff'}" font-size="150" font-weight="800" font-family="Arial, sans-serif">${esc(letters)}</text>
  <text x="512" y="710" text-anchor="middle" fill="${lightMode ? '#0f172a' : '#ffffff'}" font-size="66" font-weight="800" font-family="Arial, sans-serif">${esc(design.brandName || design.title)}</text>
  <text x="512" y="785" text-anchor="middle" fill="${accent}" font-size="30" font-weight="600" font-family="Arial, sans-serif">${esc((design.subtitle || '').toUpperCase())}</text>
</svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <rect width="1080" height="1350" fill="${effectiveBg}"/>
  <rect width="1080" height="14" fill="${primary}"/>
  <text x="72" y="110" fill="${primary}" font-size="42" font-weight="900" font-family="Arial, sans-serif">${esc((design.brandName || '').toUpperCase())}</text>
  <text x="72" y="230" fill="${lightMode ? '#0f172a' : '#ffffff'}" font-size="64" font-weight="900" font-family="Arial, sans-serif">${esc(design.title)}</text>
  <text x="72" y="315" fill="${lightMode ? '#475569' : '#cbd5e1'}" font-size="32" font-weight="500" font-family="Arial, sans-serif">${esc(design.subtitle)}</text>
  <rect x="0" y="1190" width="1080" height="160" fill="${primary}"/>
  <text x="72" y="1285" fill="#ffffff" font-size="28" font-weight="700" font-family="Arial, sans-serif">${esc([design.location, design.phone, design.website].filter(Boolean).join(' · '))}</text>
</svg>`;

    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tchoumi_vector_${Date.now()}.svg`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('SVG téléchargé');
  };

  const renderCanvaProFlyer = () => (
    <div
      className="relative w-full rounded-2xl overflow-hidden shadow-2xl border border-slate-200/80 select-none flex flex-col justify-between bg-[#f4f7fc] text-slate-900"
      style={{ backgroundColor: effectiveBg }}
    >
      {/* Top Color Accent Strip */}
      <div className="h-2 w-full shrink-0" style={{ backgroundColor: primary }} />

      {/* Header Zone: Brand + Tagline + Ribbon */}
      <div className="relative px-5 sm:px-7 pt-5 pb-4 bg-gradient-to-br from-white via-sky-50/70 to-blue-50/60 border-b border-slate-200/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <LogoVectorMark
              symbol={design.logoSymbol || 'hexagon'}
              monogram={design.monogram || 'T'}
              primary={primary}
              accent={accent}
              lightMode={true}
              size={44}
            />
            <div>
              <div
                className="text-base sm:text-lg font-black uppercase tracking-wide leading-tight"
                style={{ color: primary }}
              >
                {design.brandName}
              </div>
              {design.badge && (
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  {design.badge}
                </div>
              )}
            </div>
          </div>

          {design.dateOrTag && (
            <div
              className="px-3.5 py-1.5 rounded-lg text-xs font-extrabold text-white shadow-sm"
              style={{ backgroundColor: primary }}
            >
              {design.dateOrTag}
            </div>
          )}
        </div>

        {/* Display Headline + Subtitle */}
        <div className="mt-4 space-y-2">
          <h3 className="text-2xl sm:text-[32px] font-black tracking-tight leading-[1.1] text-slate-950 [text-wrap:balance]">
            {design.title}
          </h3>
          {design.subtitle && (
            <p className="text-xs sm:text-sm font-medium leading-relaxed text-slate-600 max-w-2xl">
              {design.subtitle}
            </p>
          )}
        </div>
      </div>

      {/* Main Split Body: AI Photo Card Left + Structured Services Right */}
      <div className="p-5 sm:p-7 grid grid-cols-1 sm:grid-cols-12 gap-5 items-stretch">
        {/* Left Photographic Visual Slot */}
        <div className="sm:col-span-5 relative min-h-[220px] sm:min-h-[280px] rounded-xl overflow-hidden shadow-md border border-slate-200 bg-gradient-to-br from-slate-800 to-slate-950">
          {/* Artistic Fallback Pattern (always clean even while loading) */}
          <div
            className="absolute inset-0 opacity-90"
            style={{
              background: `linear-gradient(145deg, ${primary} 0%, #0f172a 75%, ${accent} 140%)`,
            }}
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-white/90">
            <LogoVectorMark
              symbol={design.logoSymbol || 'hexagon'}
              monogram={design.monogram || 'T'}
              primary="#ffffff"
              accent={accent}
              lightMode={false}
              size={64}
            />
            <span className="mt-2 text-xs font-bold uppercase tracking-widest opacity-85">
              {design.brandName}
            </span>
          </div>

          {useAiBackground && aiPhotoUrl && !bgFailed && (
            <img
              src={aiPhotoUrl}
              alt=""
              aria-hidden="true"
              crossOrigin="anonymous"
              onLoad={() => {
                setBgLoaded(true);
                setBgFailed(false);
              }}
              onError={() => {
                setBgLoaded(false);
                setBgFailed(true);
              }}
              className={cn(
                'relative z-10 w-full h-full object-cover transition-opacity duration-700',
                bgLoaded ? 'opacity-100' : 'opacity-0'
              )}
            />
          )}

          {design.priceOrOffer && (
            <div
              className="absolute bottom-3 left-3 right-3 z-20 px-3 py-2 rounded-lg shadow-lg text-center font-black text-xs sm:text-sm text-slate-950"
              style={{ backgroundColor: accent }}
            >
              {design.priceOrOffer}
            </div>
          )}
        </div>

        {/* Right Structured Checklist + CTA */}
        <div className="sm:col-span-7 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div
              className="inline-block px-3 py-1 rounded-md text-xs font-extrabold uppercase tracking-wider text-white"
              style={{ backgroundColor: primary }}
            >
              Nos Services & Avantages
            </div>

            {design.highlights && design.highlights.length > 0 && (
              <ul className="space-y-2.5">
                {design.highlights.slice(0, 5).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm font-semibold text-slate-800">
                    <CheckCircle2
                      size={17}
                      className="shrink-0 mt-0.5"
                      style={{ color: primary }}
                    />
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {design.ctaText && (
            <div
              className="p-3.5 rounded-xl border-l-4 flex items-center justify-between gap-2 bg-white shadow-sm"
              style={{ borderLeftColor: accent }}
            >
              <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                {design.ctaText}
              </span>
              <ArrowRight size={16} style={{ color: primary }} className="shrink-0" />
            </div>
          )}
        </div>
      </div>

      {/* High-Contrast Footer Bar */}
      <div
        className="px-5 sm:px-7 py-4 text-white flex flex-wrap items-center justify-between gap-3 border-t-4"
        style={{ backgroundColor: primary, borderTopColor: accent }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold">
          {design.location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={14} style={{ color: accent }} />
              {design.location}
            </span>
          )}
          {design.website && (
            <span className="inline-flex items-center gap-1.5">
              <Globe size={14} style={{ color: accent }} />
              {design.website}
            </span>
          )}
          {design.email && <span className="opacity-90">{design.email}</span>}
        </div>

        {design.phone && (
          <div className="flex items-center gap-2 text-sm sm:text-base font-black tracking-tight tabular-nums" style={{ color: accent }}>
            <Phone size={15} />
            <span>{design.phone}</span>
          </div>
        )}
      </div>
    </div>
  );

  const renderEditorialOrLogoCanvas = (large: boolean = false) => {
    const aspectClass = isLogo
      ? 'aspect-square max-w-[460px]'
      : isBanner
        ? 'aspect-video w-full'
        : isCard
          ? 'aspect-[1.75/1] max-w-[560px]'
          : 'w-full';

    return (
      <div
        className={cn(
          'relative w-full rounded-2xl overflow-hidden shadow-2xl border select-none flex flex-col justify-between transition-all duration-300',
          lightMode ? 'border-slate-300 text-slate-900' : 'border-white/15 text-white',
          large ? 'max-w-[580px] mx-auto' : aspectClass
        )}
        style={{ backgroundColor: effectiveBg }}
      >
        <div className="h-1.5 w-full shrink-0 relative z-20" style={{ backgroundColor: accent }} />

        {useAiBackground && aiPhotoUrl && !bgFailed && !isLogo && (
          <img
            src={aiPhotoUrl}
            alt=""
            aria-hidden="true"
            crossOrigin="anonymous"
            onLoad={() => {
              setBgLoaded(true);
              setBgFailed(false);
            }}
            onError={() => {
              setBgLoaded(false);
              setBgFailed(true);
            }}
            className={cn(
              'absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-700',
              bgLoaded ? 'opacity-30' : 'opacity-0'
            )}
          />
        )}

        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background: lightMode
              ? 'linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(255,255,255,0.75) 50%, rgba(248,250,252,0.96) 100%)'
              : 'linear-gradient(180deg, rgba(7,11,20,0.72) 0%, rgba(7,11,20,0.65) 50%, rgba(7,11,20,0.95) 100%)',
          }}
        />

        {design.template === 'flyer-luxury' && (
          <div
            className="absolute inset-3.5 rounded-xl border pointer-events-none opacity-55 z-10"
            style={{ borderColor: accent }}
          />
        )}

        {isLogo ? (
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-8 text-center gap-6">
            <LogoVectorMark
              symbol={design.logoSymbol || 'hexagon'}
              monogram={design.monogram || 'T'}
              primary={primary}
              accent={accent}
              lightMode={lightMode}
              size={design.template === 'logo-minimal' ? 108 : 132}
            />
            <div className="space-y-2">
              <h3 className="text-3xl font-extrabold tracking-tight leading-tight">
                {design.brandName || design.title}
              </h3>
              {design.subtitle && (
                <p
                  className="text-xs sm:text-sm font-semibold tracking-[0.2em] uppercase"
                  style={{ color: accent }}
                >
                  {design.subtitle}
                </p>
              )}
            </div>
            {design.badge && (
              <div
                className={cn(
                  'pt-3 border-t text-xs font-medium tracking-wide uppercase',
                  lightMode ? 'border-slate-300 text-slate-600' : 'border-white/15 text-gray-300'
                )}
              >
                {design.badge}
              </div>
            )}
          </div>
        ) : (
          <div className="relative z-10 flex-1 flex flex-col justify-between p-6 sm:p-8 gap-5">
            <div
              className={cn(
                'flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b',
                lightMode ? 'border-slate-900/12' : 'border-white/12'
              )}
            >
              <div className="flex items-center gap-2.5">
                <LogoVectorMark
                  symbol={design.logoSymbol || 'hexagon'}
                  monogram={design.monogram || 'T'}
                  primary={primary}
                  accent={accent}
                  lightMode={lightMode}
                  size={34}
                />
                <span className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.14em]">
                  {design.brandName}
                </span>
              </div>
              {design.badge && (
                <span
                  className="text-[11px] font-bold uppercase tracking-[0.12em]"
                  style={{ color: accent }}
                >
                  {design.badge}
                </span>
              )}
            </div>

            <div className="my-auto space-y-3.5">
              <h3 className="text-2xl sm:text-[34px] font-black tracking-tight leading-[1.1] [text-wrap:balance]">
                {design.title}
              </h3>

              {design.subtitle && (
                <p
                  className={cn(
                    'text-xs sm:text-sm font-normal leading-relaxed',
                    lightMode ? 'text-slate-600' : 'text-gray-300'
                  )}
                >
                  {design.subtitle}
                </p>
              )}

              {design.priceOrOffer && (
                <div
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl border-l-4',
                    lightMode ? 'bg-slate-900/5' : 'bg-white/[0.06]'
                  )}
                  style={{ borderLeftColor: accent }}
                >
                  <span className="text-sm sm:text-base font-extrabold" style={{ color: accent }}>
                    {design.priceOrOffer}
                  </span>
                  {design.dateOrTag && (
                    <span className={cn('text-xs font-medium', lightMode ? 'text-slate-600' : 'text-gray-300')}>
                      {design.dateOrTag}
                    </span>
                  )}
                </div>
              )}

              {design.highlights && design.highlights.length > 0 && !isCard && (
                <div className="space-y-2 pt-1">
                  {design.highlights.slice(0, 5).map((item, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        'flex items-baseline gap-3 text-xs sm:text-sm py-1.5 border-b last:border-b-0',
                        lightMode ? 'border-slate-900/8' : 'border-white/[0.08]'
                      )}
                    >
                      <span className="font-mono text-xs font-bold tabular-nums shrink-0" style={{ color: accent }}>
                        0{idx + 1}
                      </span>
                      <span className={cn('font-medium', lightMode ? 'text-slate-800' : 'text-gray-100')}>
                        {item}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              className={cn(
                'pt-4 border-t flex flex-wrap items-center justify-between gap-3',
                lightMode ? 'border-slate-900/12' : 'border-white/12'
              )}
            >
              <div
                className={cn(
                  'flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium tabular-nums',
                  lightMode ? 'text-slate-700' : 'text-gray-300'
                )}
              >
                {design.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={12} style={{ color: accent }} />
                    {design.location}
                  </span>
                )}
                {design.phone && (
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <Phone size={12} style={{ color: accent }} />
                    {design.phone}
                  </span>
                )}
                {design.website && (
                  <span className="inline-flex items-center gap-1.5">
                    <Globe size={12} style={{ color: accent }} />
                    {design.website}
                  </span>
                )}
              </div>

              {design.ctaText && !isCard && (
                <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold" style={{ color: accent }}>
                  <span>{design.ctaText}</span>
                  <ArrowRight size={14} />
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const activeArtwork =
    !isLogo && !isCard && visualStyle === 'canva-pro'
      ? renderCanvaProFlyer()
      : renderEditorialOrLogoCanvas(false);

  return (
    <div className="my-4 w-full not-prose space-y-3">
      {/* Clean Transparent Top Header (NO black outer box!) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-0.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-400/25 flex items-center justify-center text-indigo-300 shrink-0">
            <Palette size={15} />
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-white tracking-tight">
              Tchoumi Studio · {isLogo ? 'Logo Vectoriel' : isBanner ? 'Bannière 16:9' : isCard ? 'Carte de Visite' : 'Flyer Pro'}
            </div>
            <div className="text-[11px] text-gray-400">
              {design.brandName || 'Studio Graphique'} · Export PNG HD & SVG
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!isLogo && (
            <button
              type="button"
              onClick={() => {
                setBgFailed(false);
                setBgLoaded(false);
                if (!useAiBackground) setUseAiBackground(true);
                else setBgSeed((s) => s + 17);
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-gray-200 border border-white/10 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              title="Nouveau visuel photo IA"
            >
              {useAiBackground && !bgLoaded && !bgFailed ? (
                <RefreshCw size={12} className="animate-spin text-indigo-400" />
              ) : (
                <ImageIcon size={12} />
              )}
              <span>Visuel IA</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadSVG}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-gray-200 border border-white/10 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileCode2 size={13} />
            <span>SVG</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPNG}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors shadow cursor-pointer whitespace-nowrap"
          >
            {downloadedNotice ? <Check size={13} /> : <Download size={13} />}
            <span>{downloadedNotice || 'PNG HD'}</span>
          </button>
        </div>
      </div>

      {/* Large Artwork + Vertical Variant Thumbnails (ChatGPT Screenshot 2 Style, NO dark wrapper) */}
      <div className="flex flex-col md:flex-row items-start gap-3">
        <div className="relative flex-1 w-full">
          {activeArtwork}

          {/* Clean Bottom Controls Row aligned neatly outside/underneath without overlapping text */}
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setIsEditing((v) => !v)}
              className={cn(
                'flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border',
                isEditing
                  ? 'bg-indigo-600 text-white border-indigo-500'
                  : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border-white/15'
              )}
            >
              <SlidersHorizontal size={13} />
              <span>{isEditing ? 'Fermer l’éditeur' : 'Modifier'}</span>
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsFullscreen(true)}
                className="p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-gray-200 hover:text-white border border-white/15 transition-colors cursor-pointer"
                title="Agrandir"
              >
                <Maximize2 size={14} />
              </button>
              <button
                type="button"
                onClick={handleDownloadPNG}
                className="p-2 rounded-full bg-white/[0.08] hover:bg-indigo-600 text-gray-200 hover:text-white border border-white/15 transition-colors cursor-pointer"
                title="Télécharger PNG HD"
              >
                <Download size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Right-side Style Switcher Thumbnails (exact Screenshot 2 pattern) */}
        {!isLogo && !isCard && (
          <div className="flex md:flex-col gap-2 shrink-0">
            {[
              { id: 'canva-pro' as const, label: 'Canva Pro', swatch: primary, bgHex: '#f4f7fc' },
              { id: 'editorial-dark' as const, label: 'Prestige', swatch: accent, bgHex: '#070b14' },
              { id: 'minimal-clean' as const, label: 'Épuré', swatch: primary, bgHex: '#ffffff' },
            ].map((variant) => {
              const active = visualStyle === variant.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  onClick={() => handleSwitchVisualStyle(variant.id)}
                  className={cn(
                    'w-16 h-20 rounded-xl overflow-hidden border transition-all cursor-pointer flex flex-col justify-between p-1.5 text-left',
                    active
                      ? 'ring-2 ring-blue-500 border-blue-400 shadow-lg scale-[1.03]'
                      : 'border-white/15 opacity-75 hover:opacity-100'
                  )}
                  style={{ backgroundColor: variant.bgHex }}
                  title={`Style ${variant.label}`}
                >
                  <div className="h-1.5 w-full rounded-sm" style={{ backgroundColor: variant.swatch }} />
                  <div className="space-y-1">
                    <div
                      className="h-1.5 w-10 rounded-full opacity-75"
                      style={{ backgroundColor: variant.id === 'editorial-dark' ? '#ffffff' : '#0f172a' }}
                    />
                    <div
                      className="h-1 w-7 rounded-full opacity-40"
                      style={{ backgroundColor: variant.id === 'editorial-dark' ? '#ffffff' : '#0f172a' }}
                    />
                  </div>
                  <span
                    className="text-[9px] font-bold leading-none truncate"
                    style={{ color: variant.id === 'editorial-dark' ? '#e2e8f0' : '#0f172a' }}
                  >
                    {variant.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible Full-Width Tabbed Editor (below artwork so flyer never shrinks) */}
      {isEditing && (
        <div className="bg-[#0e111a] border border-white/12 rounded-2xl p-4 space-y-4 text-xs shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-black/40 border border-white/10">
              <button
                type="button"
                onClick={() => setEditorTab('content')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer',
                  editorTab === 'content' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                )}
              >
                <Type size={12} />
                <span>Contenu</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorTab('style')}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer',
                  editorTab === 'style' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                )}
              >
                <Layers size={12} />
                <span>Style & Couleurs</span>
              </button>
              {!isLogo && (
                <button
                  type="button"
                  onClick={() => setEditorTab('contact')}
                  className={cn(
                    'px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer',
                    editorTab === 'contact' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
                  )}
                >
                  <Contact size={12} />
                  <span>Coordonnées</span>
                </button>
              )}
            </div>

            {!isLogo && useAiBackground && (
              <button
                type="button"
                onClick={() => setUseAiBackground(false)}
                className="text-[11px] text-gray-400 hover:text-white cursor-pointer"
              >
                Masquer photo IA
              </button>
            )}
          </div>

          {editorTab === 'content' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Marque / Entreprise</label>
                  <input
                    type="text"
                    value={design.brandName || ''}
                    onChange={(e) => setDesign((d) => ({ ...d, brandName: e.target.value }))}
                    className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Monogramme (2-3 lettres)</label>
                  <input
                    type="text"
                    maxLength={3}
                    value={design.monogram || ''}
                    onChange={(e) => setDesign((d) => ({ ...d, monogram: e.target.value }))}
                    className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white uppercase outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Titre principal</label>
                <input
                  type="text"
                  value={design.title}
                  onChange={(e) => setDesign((d) => ({ ...d, title: e.target.value }))}
                  className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Sous-titre / Slogan</label>
                <textarea
                  rows={2}
                  value={design.subtitle || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, subtitle: e.target.value }))}
                  className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500 resize-none"
                />
              </div>

              {!isLogo && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-gray-400 mb-1">Rubrique / Spécialité</label>
                      <input
                        type="text"
                        value={design.badge || ''}
                        onChange={(e) => setDesign((d) => ({ ...d, badge: e.target.value }))}
                        className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-gray-400 mb-1">Offre / Tarif clé</label>
                      <input
                        type="text"
                        value={design.priceOrOffer || ''}
                        onChange={(e) => setDesign((d) => ({ ...d, priceOrOffer: e.target.value }))}
                        className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">Services / Points clés (1 par ligne)</label>
                    <textarea
                      rows={3}
                      value={(design.highlights || []).join('\n')}
                      onChange={(e) =>
                        setDesign((d) => ({
                          ...d,
                          highlights: e.target.value.split('\n').filter(Boolean),
                        }))
                      }
                      className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500 resize-none"
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {editorTab === 'style' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Modèle / Format</label>
                  <select
                    value={design.template}
                    onChange={(e) =>
                      setDesign((d) => ({ ...d, template: e.target.value as DesignTemplateType }))
                    }
                    className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                  >
                    {TEMPLATE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Symbole Logo</label>
                  <select
                    value={design.logoSymbol}
                    onChange={(e) =>
                      setDesign((d) => ({ ...d, logoSymbol: e.target.value as LogoSymbolType }))
                    }
                    className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                  >
                    <option value="hexagon">Hexagone Tech</option>
                    <option value="circle">Cercle Moderne</option>
                    <option value="shield">Écusson / Bouclier</option>
                    <option value="diamond">Diamant Luxe</option>
                    <option value="spark">Étoile / Spark</option>
                    <option value="crown">Couronne VIP</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-gray-400 mb-2">Palettes professionnelles</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {DESIGN_PALETTES.map((p) => {
                    const active = design.primaryColor === p.primary && design.bgColor === p.bg;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => {
                          setDesign((d) => ({
                            ...d,
                            primaryColor: p.primary,
                            accentColor: p.accent,
                            bgColor: p.bg,
                          }));
                          setVisualStyle(isLightHex(p.bg) ? 'canva-pro' : 'editorial-dark');
                        }}
                        className={cn(
                          'px-3 py-2 rounded-lg border text-left text-[11px] flex items-center gap-2 transition-colors cursor-pointer',
                          active
                            ? 'bg-indigo-600/20 border-indigo-500 text-white'
                            : 'bg-[#07090f] hover:bg-white/[0.04] border-white/10 text-gray-300'
                        )}
                      >
                        <svg width="16" height="16" className="shrink-0">
                          <circle cx="6" cy="8" r="5" fill={p.primary} />
                          <circle cx="11" cy="8" r="4" fill={p.accent} />
                        </svg>
                        <span className="truncate font-medium">{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {editorTab === 'contact' && !isLogo && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Date / Promo</label>
                <input
                  type="text"
                  value={design.dateOrTag || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, dateOrTag: e.target.value }))}
                  className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Lieu / Adresse</label>
                <input
                  type="text"
                  value={design.location || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, location: e.target.value }))}
                  className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Téléphone / WhatsApp</label>
                <input
                  type="text"
                  value={design.phone || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, phone: e.target.value }))}
                  className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-gray-400 mb-1">Site Web</label>
                <input
                  type="text"
                  value={design.website || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, website: e.target.value }))}
                  className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-gray-400 mb-1">Appel à l’action (CTA)</label>
                <input
                  type="text"
                  value={design.ctaText || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, ctaText: e.target.value }))}
                  className="w-full bg-[#07090f] border border-white/10 rounded-lg px-3 py-2 text-white outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Fullscreen Preview */}
      <AnimatePresence>
        {isFullscreen && (
          <div
            className="fixed inset-0 z-[150] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setIsFullscreen(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="relative w-full max-w-2xl flex flex-col items-center gap-4 my-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {!isLogo && !isCard && visualStyle === 'canva-pro'
                ? renderCanvaProFlyer()
                : renderEditorialOrLogoCanvas(true)}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPNG}
                  className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold cursor-pointer"
                >
                  <Download size={14} /> Télécharger PNG HD
                </button>
                <button
                  type="button"
                  onClick={() => setIsFullscreen(false)}
                  className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-xl cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
