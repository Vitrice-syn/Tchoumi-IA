import React from 'react';
import { cn } from '../lib/utils';

interface TchoumiLogoProps {
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TchoumiLogoProps['size']>, string> = {
  sm: 'w-5 h-5',
  md: 'w-7 h-7',
  lg: 'w-12 h-12',
};

export const TchoumiLogo: React.FC<TchoumiLogoProps> = ({
  size = 'md',
  active = false,
  className,
}) => {
  const uid = React.useId().replace(/:/g, '');
  const coreGradId = `tchoumi-core-${uid}`;
  const accentGradId = `tchoumi-accent-${uid}`;
  const bgGradId = `tchoumi-bg-${uid}`;

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0 select-none', SIZE_CLASSES[size], className)}
    >
      <defs>
        <linearGradient id={bgGradId} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.85" />
        </linearGradient>
        <linearGradient id={coreGradId} x1="6" y1="6" x2="26" y2="27" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="52%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#818cf8" />
        </linearGradient>
        <linearGradient id={accentGradId} x1="13" y1="4" x2="19" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#38bdf8" />
        </linearGradient>
      </defs>

      {/* Outer faceted hexagonal shield */}
      <path
        d="M16 2.5L27.5 9.15V22.85L16 29.5L4.5 22.85V9.15L16 2.5Z"
        fill={`url(#${bgGradId})`}
        stroke={`url(#${coreGradId})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Active thinking orbital ring */}
      {active && (
        <circle
          cx="16"
          cy="16"
          r="11.5"
          stroke={`url(#${accentGradId})`}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray="18 54"
          className="tchoumi-orbit-spin"
        />
      )}

      {/* Apex neural prism */}
      <path
        d="M16 5.4L17.8 7.2L16 9L14.2 7.2L16 5.4Z"
        fill={`url(#${accentGradId})`}
      />

      {/* Sculpted geometric "T" wing crossbar */}
      <path
        d="M8.4 11.1L16 9.3L23.6 11.1L21.9 14.1L16 12.6L10.1 14.1L8.4 11.1Z"
        fill={`url(#${coreGradId})`}
      />

      {/* Central precision pillar */}
      <path
        d="M14.1 13.7L16 13.1L17.9 13.7L17.2 24.4L16 25.9L14.8 24.4L14.1 13.7Z"
        fill={`url(#${coreGradId})`}
      />

      {/* Flanking neural circuit nodes */}
      <path
        d="M10.8 18.8L14.2 16.9M21.2 18.8L17.8 16.9"
        stroke="#60a5fa"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeOpacity="0.7"
      />
      <circle cx="10.2" cy="19.2" r="1.25" fill="#38bdf8" />
      <circle cx="21.8" cy="19.2" r="1.25" fill="#34d399" />
    </svg>
  );
};
