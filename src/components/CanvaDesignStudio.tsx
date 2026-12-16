import React, { useMemo, useState } from 'react';
import {
  Download,
  SlidersHorizontal,
  Sparkles,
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
  { name: 'Royale Bleu & Or', primary: '#1d4ed8', accent: '#f59e0b', bg: '#090d1a' },
  { name: 'Luxe Or & Noir', primary: '#d97706', accent: '#fde047', bg: '#0b0a09' },
  { name: 'Émeraude Business', primary: '#059669', accent: '#34d399', bg: '#071411' },
  { name: 'Indigo Tech', primary: '#6366f1', accent: '#22d3ee', bg: '#0b0c18' },
  { name: 'Corail Énergie', primary: '#e11d48', accent: '#fb923c', bg: '#16090e' },
  { name: 'Ivoire Minimal', primary: '#2563eb', accent: '#0ea5e9', bg: '#f8fafc' },
];

const TEMPLATE_OPTIONS: Array<{ id: DesignTemplateType; label: string }> = [
  { id: 'flyer-business', label: 'Flyer Business' },
  { id: 'flyer-event', label: 'Flyer Événement' },
  { id: 'flyer-luxury', label: 'Affiche Luxe' },
  { id: 'logo-emblem', label: 'Logo Emblème' },
  { id: 'logo-minimal', label: 'Logo Minimal' },
  { id: 'banner-social', label: 'Bannière 16:9' },
  { id: 'business-card', label: 'Carte de Visite' },
];

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 170;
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
  size?: number;
}> = ({ symbol, monogram, primary, accent, size = 84 }) => {
  const letters = (monogram || 'T').slice(0, 3).toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className="shrink-0 drop-shadow-xl">
      <defs>
        <linearGradient id="tchoumi-logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={primary} />
          <stop offset="100%" stopColor={accent} />
        </linearGradient>
      </defs>
      {symbol === 'circle' && (
        <>
          <circle cx="60" cy="60" r="52" fill="url(#tchoumi-logo-grad)" fillOpacity="0.16" stroke="url(#tchoumi-logo-grad)" strokeWidth="5" />
          <circle cx="60" cy="60" r="40" fill="none" stroke={accent} strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="6 4" />
        </>
      )}
      {symbol === 'hexagon' && (
        <polygon
          points="60,8 106,34 106,86 60,112 14,86 14,34"
          fill="url(#tchoumi-logo-grad)"
          fillOpacity="0.18"
          stroke="url(#tchoumi-logo-grad)"
          strokeWidth="5"
          strokeLinejoin="round"
        />
      )}
      {symbol === 'shield' && (
        <path
          d="M60 10 L102 26 V58 C102 84 82 102 60 110 C38 102 18 84 18 58 V26 Z"
          fill="url(#tchoumi-logo-grad)"
          fillOpacity="0.18"
          stroke="url(#tchoumi-logo-grad)"
          strokeWidth="5"
          strokeLinejoin="round"
        />
      )}
      {symbol === 'diamond' && (
        <polygon
          points="60,8 112,60 60,112 8,60"
          fill="url(#tchoumi-logo-grad)"
          fillOpacity="0.18"
          stroke="url(#tchoumi-logo-grad)"
          strokeWidth="5"
          strokeLinejoin="round"
        />
      )}
      {symbol === 'spark' && (
        <>
          <rect x="14" y="14" width="92" height="92" rx="26" fill="url(#tchoumi-logo-grad)" fillOpacity="0.16" stroke="url(#tchoumi-logo-grad)" strokeWidth="4.5" />
          <path d="M60 18 L66 36 L84 42 L66 48 L60 66 L54 48 L36 42 L54 36 Z" fill={accent} fillOpacity="0.28" />
        </>
      )}
      {symbol === 'crown' && (
        <>
          <rect x="14" y="16" width="92" height="88" rx="22" fill="url(#tchoumi-logo-grad)" fillOpacity="0.16" stroke="url(#tchoumi-logo-grad)" strokeWidth="4.5" />
          <path d="M36 40 L48 26 L60 36 L72 26 L84 40 Z" fill={accent} />
        </>
      )}
      <text
        x="60"
        y={symbol === 'crown' ? '74' : '69'}
        textAnchor="middle"
        fill="#ffffff"
        fontSize={letters.length > 2 ? '28' : '34'}
        fontWeight="800"
        fontFamily="Inter, system-ui, sans-serif"
        letterSpacing="1"
      >
        {letters}
      </text>
    </svg>
  );
};

export const CanvaDesignStudio: React.FC<{ payload: DesignStudioPayload }> = ({ payload }) => {
  const [design, setDesign] = useState<DesignStudioPayload>(() => ({
    template: payload.template || 'flyer-business',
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
    primaryColor: payload.primaryColor || '#2563eb',
    accentColor: payload.accentColor || '#f59e0b',
    bgColor: payload.bgColor || '#090d1a',
    logoSymbol: payload.logoSymbol || 'hexagon',
    backgroundPrompt: payload.backgroundPrompt || '',
  }));

  const [isEditing, setIsEditing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [useAiBackground, setUseAiBackground] = useState(Boolean(payload.backgroundPrompt));
  const [bgSeed, setBgSeed] = useState(() => Math.floor(Math.random() * 900000) + 10000);
  const [bgLoaded, setBgLoaded] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState<string | null>(null);

  const isLogo = design.template === 'logo-emblem' || design.template === 'logo-minimal';
  const isBanner = design.template === 'banner-social';
  const isCard = design.template === 'business-card';
  const primary = design.primaryColor || '#2563eb';
  const accent = design.accentColor || '#f59e0b';
  const bg = design.bgColor || '#090d1a';
  const lightMode = isLightHex(bg);

  const aiBgUrl = useMemo(() => {
    if (!useAiBackground) return '';
    const promptText =
      design.backgroundPrompt?.trim() ||
      `modern abstract dark luxury graphic background for ${design.title}, clean minimalist lighting, no text, no letters`;
    return `/api/image/render?prompt=${encodeURIComponent(promptText)}&seed=${bgSeed}`;
  }, [useAiBackground, design.backgroundPrompt, design.title, bgSeed]);

  const showToast = (msg: string) => {
    setDownloadedNotice(msg);
    setTimeout(() => setDownloadedNotice(null), 2200);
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

    // 1. Base background
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, dims.w, dims.h);

    // 2. Optional AI Background image (same-origin proxy -> zero CORS taint!)
    if (aiBgUrl && bgLoaded) {
      try {
        const bgImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = aiBgUrl;
        });
        const scale = Math.max(dims.w / bgImg.width, dims.h / bgImg.height);
        const dw = bgImg.width * scale;
        const dh = bgImg.height * scale;
        ctx.globalAlpha = isLogo ? 0.25 : 0.42;
        ctx.drawImage(bgImg, (dims.w - dw) / 2, (dims.h - dh) / 2, dw, dh);
        ctx.globalAlpha = 1;
      } catch {
        // continue with gradient artwork
      }
    }

    // 3. Atmospheric brand gradients & Canva decorative geometry
    const grad = ctx.createRadialGradient(dims.w * 0.85, dims.h * 0.15, 20, dims.w * 0.85, dims.h * 0.15, dims.w * 0.8);
    grad.addColorStop(0, `${primary}66`);
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, dims.w, dims.h);

    const grad2 = ctx.createRadialGradient(dims.w * 0.15, dims.h * 0.88, 20, dims.w * 0.15, dims.h * 0.88, dims.w * 0.7);
    grad2.addColorStop(0, `${accent}44`);
    grad2.addColorStop(1, 'transparent');
    ctx.fillStyle = grad2;
    ctx.fillRect(0, 0, dims.w, dims.h);

    // Subtle frame for Luxury
    if (design.template === 'flyer-luxury') {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(36, 36, dims.w - 72, dims.h - 72);
    }

    const textColor = lightMode ? '#0f172a' : '#ffffff';
    const subTextColor = lightMode ? '#475569' : '#cbd5e1';

    if (isLogo) {
      // Centered Vector Logo Render
      const cx = dims.w / 2;
      const cy = dims.h * 0.41;
      ctx.save();
      ctx.strokeStyle = primary;
      ctx.fillStyle = `${primary}2a`;
      ctx.lineWidth = 14;
      if (design.logoSymbol === 'circle') {
        ctx.beginPath();
        ctx.arc(cx, cy, 175, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (design.logoSymbol === 'diamond') {
        ctx.beginPath();
        ctx.moveTo(cx, cy - 185);
        ctx.lineTo(cx + 185, cy);
        ctx.lineTo(cx, cy + 185);
        ctx.lineTo(cx - 185, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const angle = (Math.PI / 3) * i - Math.PI / 2;
          const px = cx + 185 * Math.cos(angle);
          const py = cy + 185 * Math.sin(angle);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = textColor;
      ctx.font = '800 130px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((design.monogram || 'T').slice(0, 3).toUpperCase(), cx, cy + 4);

      ctx.font = '800 66px Inter, system-ui, sans-serif';
      ctx.fillText(design.brandName || design.title, cx, dims.h * 0.72);
      if (design.subtitle) {
        ctx.fillStyle = accent;
        ctx.font = '600 30px Inter, system-ui, sans-serif';
        ctx.fillText(design.subtitle, cx, dims.h * 0.8);
      }
      ctx.restore();
    } else {
      // Flyer / Banner / Business Card Export
      const padX = isCard ? 70 : 84;
      let cursorY = isCard ? 88 : 108;

      // Brand header + badge
      ctx.fillStyle = accent;
      ctx.font = '700 28px Inter, system-ui, sans-serif';
      ctx.fillText((design.brandName || '').toUpperCase(), padX, cursorY);

      if (design.badge) {
        ctx.font = '700 24px Inter, system-ui, sans-serif';
        const bw = ctx.measureText(design.badge).width + 44;
        const bx = dims.w - padX - bw;
        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.roundRect(bx, cursorY - 34, bw, 46, 23);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(design.badge, bx + 22, cursorY - 4);
      }

      cursorY += isCard ? 72 : 100;

      // Main Title
      ctx.fillStyle = textColor;
      const titleFontSize = isBanner || isCard ? 54 : 74;
      ctx.font = `900 ${titleFontSize}px Inter, system-ui, sans-serif`;
      const titleLines = wrapCanvasText(ctx, design.title, dims.w - padX * 2);
      for (const line of titleLines.slice(0, 4)) {
        ctx.fillText(line, padX, cursorY);
        cursorY += titleFontSize * 1.15;
      }

      // Subtitle
      if (design.subtitle) {
        cursorY += 12;
        ctx.fillStyle = subTextColor;
        const subSize = isCard ? 26 : 34;
        ctx.font = `500 ${subSize}px Inter, system-ui, sans-serif`;
        const subLines = wrapCanvasText(ctx, design.subtitle, dims.w - padX * 2);
        for (const line of subLines.slice(0, 3)) {
          ctx.fillText(line, padX, cursorY);
          cursorY += subSize * 1.3;
        }
      }

      // Price / Offer Pill
      if (design.priceOrOffer) {
        cursorY += 24;
        ctx.font = '800 34px Inter, system-ui, sans-serif';
        const pw = Math.min(dims.w - padX * 2, ctx.measureText(design.priceOrOffer).width + 56);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(padX, cursorY, pw, 64, 18);
        ctx.fill();
        ctx.fillStyle = '#09090d';
        ctx.fillText(design.priceOrOffer, padX + 28, cursorY + 43);
        cursorY += 96;
      }

      // Highlights
      if (design.highlights && design.highlights.length > 0 && !isCard) {
        cursorY += 24;
        ctx.font = '600 30px Inter, system-ui, sans-serif';
        for (const item of design.highlights.slice(0, 5)) {
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(padX + 10, cursorY - 9, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = textColor;
          const hLines = wrapCanvasText(ctx, item, dims.w - padX * 2 - 36);
          for (const hl of hLines.slice(0, 2)) {
            ctx.fillText(hl, padX + 32, cursorY);
            cursorY += 42;
          }
          cursorY += 8;
        }
      }

      // Footer bar
      const footerY = dims.h - (isCard ? 120 : 175);
      ctx.fillStyle = lightMode ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.roundRect(padX, footerY, dims.w - padX * 2, isCard ? 78 : 112, 22);
      ctx.fill();

      const contactParts = [design.dateOrTag, design.location, design.phone, design.website].filter(Boolean);
      ctx.fillStyle = textColor;
      ctx.font = '600 24px Inter, system-ui, sans-serif';
      const contactLine = contactParts.join('  •  ').slice(0, 88);
      ctx.fillText(contactLine || design.email || '', padX + 28, footerY + (isCard ? 46 : 48));

      if (design.ctaText && !isCard) {
        ctx.fillStyle = accent;
        ctx.font = '800 26px Inter, system-ui, sans-serif';
        ctx.fillText(`→ ${design.ctaText}`, padX + 28, footerY + 86);
      }
    }

    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `tchoumi_canva_${design.template || 'design'}_${Date.now()}.png`;
    link.click();
    showToast('PNG HD téléchargé !');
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
  <rect width="1024" height="1024" fill="${bg}"/>
  <circle cx="512" cy="400" r="190" fill="${primary}" fill-opacity="0.2" stroke="${primary}" stroke-width="18"/>
  <text x="512" y="435" text-anchor="middle" fill="${lightMode ? '#0f172a' : '#ffffff'}" font-size="150" font-weight="800" font-family="Arial, sans-serif">${esc(letters)}</text>
  <text x="512" y="710" text-anchor="middle" fill="${lightMode ? '#0f172a' : '#ffffff'}" font-size="68" font-weight="800" font-family="Arial, sans-serif">${esc(design.brandName || design.title)}</text>
  <text x="512" y="785" text-anchor="middle" fill="${accent}" font-size="34" font-weight="600" font-family="Arial, sans-serif">${esc(design.subtitle)}</text>
</svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
  <rect width="1080" height="1350" fill="${bg}"/>
  <circle cx="920" cy="180" r="380" fill="${primary}" fill-opacity="0.24"/>
  <circle cx="140" cy="1180" r="340" fill="${accent}" fill-opacity="0.18"/>
  <text x="84" y="130" fill="${accent}" font-size="32" font-weight="700" font-family="Arial, sans-serif">${esc(design.brandName)}</text>
  <text x="84" y="290" fill="${lightMode ? '#0f172a' : '#ffffff'}" font-size="72" font-weight="900" font-family="Arial, sans-serif">${esc(design.title)}</text>
  <text x="84" y="380" fill="${lightMode ? '#475569' : '#cbd5e1'}" font-size="36" font-weight="500" font-family="Arial, sans-serif">${esc(design.subtitle)}</text>
  <text x="84" y="1220" fill="${lightMode ? '#0f172a' : '#ffffff'}" font-size="28" font-weight="600" font-family="Arial, sans-serif">${esc([design.dateOrTag, design.location, design.phone].filter(Boolean).join(' • '))}</text>
</svg>`;

    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tchoumi_vector_${Date.now()}.svg`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('SVG vectoriel téléchargé !');
  };

  const renderDesignCanvas = (large: boolean = false) => {
    const aspectClass = isLogo
      ? 'aspect-square max-w-[420px]'
      : isBanner
        ? 'aspect-video max-w-2xl'
        : isCard
          ? 'aspect-[1.75/1] max-w-lg'
          : 'aspect-[4/5] max-w-[440px]';

    return (
      <div
        className={cn(
          'relative w-full mx-auto rounded-2xl overflow-hidden shadow-2xl border border-white/15 select-none flex flex-col justify-between transition-all',
          large ? 'max-w-[540px]' : aspectClass,
          lightMode ? 'text-slate-900' : 'text-white'
        )}
        style={{ backgroundColor: bg }}
      >
        {/* Optional Pollinations AI Background Visual */}
        {useAiBackground && aiBgUrl && (
          <img
            src={aiBgUrl}
            alt={design.title}
            crossOrigin="anonymous"
            onLoad={() => setBgLoaded(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-40 pointer-events-none"
          />
        )}

        {/* Brand Ambient Glows */}
        <div
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl opacity-35 pointer-events-none"
          style={{ backgroundColor: primary }}
        />
        <div
          className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full blur-3xl opacity-25 pointer-events-none"
          style={{ backgroundColor: accent }}
        />

        {design.template === 'flyer-luxury' && (
          <div
            className="absolute inset-3 sm:inset-4 rounded-xl border pointer-events-none opacity-65"
            style={{ borderColor: accent }}
          />
        )}

        {isLogo ? (
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-8 text-center gap-5">
            <LogoVectorMark
              symbol={design.logoSymbol || 'hexagon'}
              monogram={design.monogram || 'T'}
              primary={primary}
              accent={accent}
              size={design.template === 'logo-minimal' ? 92 : 112}
            />
            <div className="space-y-1.5">
              <h3 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                {design.brandName || design.title}
              </h3>
              {design.subtitle && (
                <p className="text-xs sm:text-sm font-semibold tracking-widest uppercase" style={{ color: accent }}>
                  {design.subtitle}
                </p>
              )}
            </div>
            {design.badge && (
              <span
                className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider text-white"
                style={{ backgroundColor: primary }}
              >
                {design.badge}
              </span>
            )}
          </div>
        ) : (
          <div className="relative z-10 flex-1 flex flex-col justify-between p-5 sm:p-7 gap-3">
            {/* Top Brand & Promo Badge */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <LogoVectorMark
                  symbol={design.logoSymbol || 'hexagon'}
                  monogram={design.monogram || 'T'}
                  primary={primary}
                  accent={accent}
                  size={34}
                />
                <span className="text-xs font-extrabold uppercase tracking-wider truncate" style={{ color: accent }}>
                  {design.brandName}
                </span>
              </div>
              {design.badge && (
                <span
                  className="px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-bold uppercase tracking-wide text-white shrink-0 shadow"
                  style={{ backgroundColor: primary }}
                >
                  {design.badge}
                </span>
              )}
            </div>

            {/* Center Typography & Highlights */}
            <div className="my-auto space-y-2.5 sm:space-y-3">
              <h3 className="text-xl sm:text-3xl font-black tracking-tight leading-[1.12]">
                {design.title}
              </h3>
              {design.subtitle && (
                <p
                  className={cn(
                    'text-xs sm:text-sm font-medium leading-relaxed',
                    lightMode ? 'text-slate-600' : 'text-gray-200'
                  )}
                >
                  {design.subtitle}
                </p>
              )}

              {design.priceOrOffer && (
                <div className="pt-1">
                  <span
                    className="inline-flex items-center px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-extrabold text-slate-950 shadow-lg"
                    style={{ backgroundColor: accent }}
                  >
                    {design.priceOrOffer}
                  </span>
                </div>
              )}

              {design.highlights && design.highlights.length > 0 && !isCard && (
                <ul className="space-y-1.5 pt-1">
                  {design.highlights.slice(0, 5).map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs sm:text-[13px] font-medium">
                      <span
                        className="w-2 h-2 rounded-full mt-1.5 shrink-0"
                        style={{ backgroundColor: accent }}
                      />
                      <span className={lightMode ? 'text-slate-800' : 'text-gray-100'}>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Contact / Location / CTA Bar */}
            <div
              className={cn(
                'rounded-xl p-3 border backdrop-blur-sm space-y-1.5',
                lightMode ? 'bg-slate-900/5 border-slate-900/10' : 'bg-black/35 border-white/10'
              )}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium">
                {design.dateOrTag && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar size={11} style={{ color: accent }} />
                    {design.dateOrTag}
                  </span>
                )}
                {design.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin size={11} style={{ color: accent }} />
                    {design.location}
                  </span>
                )}
                {design.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone size={11} style={{ color: accent }} />
                    {design.phone}
                  </span>
                )}
                {design.website && (
                  <span className="inline-flex items-center gap-1">
                    <Globe size={11} style={{ color: accent }} />
                    {design.website}
                  </span>
                )}
              </div>
              {design.ctaText && !isCard && (
                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-xs font-extrabold uppercase tracking-wide" style={{ color: accent }}>
                    → {design.ctaText}
                  </span>
                  {design.email && <span className="text-[10px] opacity-75">{design.email}</span>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="my-5 rounded-2xl border border-white/10 overflow-hidden bg-[#0b0d14] shadow-2xl not-prose">
      {/* Studio Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-white/[0.03] border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500/25 to-cyan-500/25 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
            <Palette size={14} />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-white truncate">
              Tchoumi Studio · {isLogo ? 'Logo Vectoriel' : isBanner ? 'Bannière' : isCard ? 'Carte de Visite' : 'Flyer Pro'}
            </div>
            <div className="text-[10px] text-gray-400 truncate">
              Modifiable en direct · Export PNG HD & SVG
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsEditing((v) => !v)}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer border',
              isEditing
                ? 'bg-indigo-600 text-white border-indigo-500'
                : 'bg-white/5 hover:bg-white/10 text-gray-200 border-white/10'
            )}
          >
            <SlidersHorizontal size={13} />
            <span>{isEditing ? 'Fermer éditeur' : 'Éditer'}</span>
          </button>

          {!isLogo && (
            <button
              type="button"
              onClick={() => {
                if (!useAiBackground) {
                  setUseAiBackground(true);
                } else {
                  setBgLoaded(false);
                  setBgSeed((s) => s + 17);
                }
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 text-xs font-medium transition-all cursor-pointer"
              title="Générer / changer l'arrière-plan IA via Pollinations"
            >
              {useAiBackground ? <RefreshCw size={12} /> : <ImageIcon size={12} />}
              <span>{useAiBackground ? 'Fond IA' : '+ Fond IA'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadSVG}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-200 border border-white/10 text-xs font-medium transition-all cursor-pointer"
            title="Télécharger en SVG vectoriel"
          >
            <FileCode2 size={13} />
            <span>SVG</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPNG}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all shadow cursor-pointer"
          >
            {downloadedNotice ? <Check size={13} /> : <Download size={13} />}
            <span>{downloadedNotice || 'PNG HD'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen(true)}
            className="p-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white border border-white/10 transition-colors cursor-pointer"
            title="Agrandir"
          >
            <Maximize2 size={13} />
          </button>
        </div>
      </div>

      {/* Preview + Inline Canva Controls */}
      <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start bg-[#07080d]">
        <div className={cn(isEditing ? 'lg:col-span-6' : 'lg:col-span-12')}>
          {renderDesignCanvas(false)}
        </div>

        {isEditing && (
          <div className="lg:col-span-6 bg-[#11131d] border border-white/10 rounded-2xl p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Sparkles size={13} className="text-indigo-400" />
                Personnalisation rapide (Style Canva)
              </span>
              {useAiBackground && (
                <button
                  type="button"
                  onClick={() => setUseAiBackground(false)}
                  className="text-[11px] text-gray-400 hover:text-white underline cursor-pointer"
                >
                  Retirer fond IA
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-400 mb-1">Modèle / Format</label>
                <select
                  value={design.template}
                  onChange={(e) =>
                    setDesign((d) => ({ ...d, template: e.target.value as DesignTemplateType }))
                  }
                  className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                >
                  {TEMPLATE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-gray-400 mb-1">Symbole Logo</label>
                <select
                  value={design.logoSymbol}
                  onChange={(e) =>
                    setDesign((d) => ({ ...d, logoSymbol: e.target.value as LogoSymbolType }))
                  }
                  className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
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

            {/* Palettes */}
            <div>
              <label className="block text-[10px] text-gray-400 mb-1.5">Palettes professionnelles</label>
              <div className="flex flex-wrap gap-1.5">
                {DESIGN_PALETTES.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() =>
                      setDesign((d) => ({
                        ...d,
                        primaryColor: p.primary,
                        accentColor: p.accent,
                        bgColor: p.bg,
                      }))
                    }
                    className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] text-gray-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <svg width="10" height="10">
                      <circle cx="5" cy="5" r="5" fill={p.primary} />
                    </svg>
                    <span>{p.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-gray-400 mb-1">Marque / Entreprise</label>
                <input
                  type="text"
                  value={design.brandName || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, brandName: e.target.value }))}
                  className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label className="block text-[10px] text-gray-400 mb-1">Monogramme (2-3 let.)</label>
                <input
                  type="text"
                  maxLength={3}
                  value={design.monogram || ''}
                  onChange={(e) => setDesign((d) => ({ ...d, monogram: e.target.value }))}
                  className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white uppercase outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-gray-400 mb-1">Titre principal</label>
              <input
                type="text"
                value={design.title}
                onChange={(e) => setDesign((d) => ({ ...d, title: e.target.value }))}
                className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[10px] text-gray-400 mb-1">Sous-titre / Slogan</label>
              <input
                type="text"
                value={design.subtitle || ''}
                onChange={(e) => setDesign((d) => ({ ...d, subtitle: e.target.value }))}
                className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
              />
            </div>

            {!isLogo && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Badge (ex: PROMO / VIP)</label>
                    <input
                      type="text"
                      value={design.badge || ''}
                      onChange={(e) => setDesign((d) => ({ ...d, badge: e.target.value }))}
                      className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Prix / Offre forte</label>
                    <input
                      type="text"
                      value={design.priceOrOffer || ''}
                      onChange={(e) => setDesign((d) => ({ ...d, priceOrOffer: e.target.value }))}
                      className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-gray-400 mb-1">
                    Points clés (1 par ligne)
                  </label>
                  <textarea
                    rows={3}
                    value={(design.highlights || []).join('\n')}
                    onChange={(e) =>
                      setDesign((d) => ({
                        ...d,
                        highlights: e.target.value.split('\n').filter(Boolean),
                      }))
                    }
                    className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500 resize-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Date / Horaire</label>
                    <input
                      type="text"
                      value={design.dateOrTag || ''}
                      onChange={(e) => setDesign((d) => ({ ...d, dateOrTag: e.target.value }))}
                      className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Lieu / Ville</label>
                    <input
                      type="text"
                      value={design.location || ''}
                      onChange={(e) => setDesign((d) => ({ ...d, location: e.target.value }))}
                      className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Téléphone / WhatsApp</label>
                    <input
                      type="text"
                      value={design.phone || ''}
                      onChange={(e) => setDesign((d) => ({ ...d, phone: e.target.value }))}
                      className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-gray-400 mb-1">Appel à l’action (CTA)</label>
                    <input
                      type="text"
                      value={design.ctaText || ''}
                      onChange={(e) => setDesign((d) => ({ ...d, ctaText: e.target.value }))}
                      className="w-full bg-[#090b12] border border-white/10 rounded-lg px-2.5 py-1.5 text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Fullscreen Preview */}
      <AnimatePresence>
        {isFullscreen && (
          <div
            className="fixed inset-0 z-[150] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setIsFullscreen(false)}
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="relative w-full max-w-2xl flex flex-col items-center gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              {renderDesignCanvas(true)}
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
