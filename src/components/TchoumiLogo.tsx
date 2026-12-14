import React from 'react';
import { AI_AVATAR_URL, AI_NAME } from '../constants';
import { cn } from '../lib/utils';

interface TchoumiLogoProps {
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TchoumiLogoProps['size']>, string> = {
  sm: 'w-7 h-7 rounded-[9px]',
  md: 'w-8 h-8 rounded-xl',
  lg: 'w-16 h-16 sm:w-20 sm:h-20 rounded-2xl',
};

const OUTER_RADIUS_CLASSES: Record<NonNullable<TchoumiLogoProps['size']>, string> = {
  sm: 'rounded-[11px]',
  md: 'rounded-[14px]',
  lg: 'rounded-[18px]',
};

const INNER_RADIUS_CLASSES: Record<NonNullable<TchoumiLogoProps['size']>, string> = {
  sm: 'rounded-[9px]',
  md: 'rounded-xl',
  lg: 'rounded-2xl',
};

export const TchoumiLogo: React.FC<TchoumiLogoProps> = ({
  size = 'md',
  active = false,
  className,
}) => {
  return (
    <div
      className={cn(
        'relative shrink-0 select-none flex items-center justify-center',
        SIZE_CLASSES[size],
        className
      )}
    >
      {active && (
        <>
          {/* Soft breathing outer luminous aura */}
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute -inset-1.5 overflow-hidden blur-[7px] tchoumi-glow-aura-wrap flex items-center justify-center',
              OUTER_RADIUS_CLASSES[size]
            )}
          >
            <span className="w-[220%] h-[220%] shrink-0 tchoumi-glow-aura" />
          </span>

          {/* Crisp rotating neon light border around the logo */}
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute -inset-[2px] overflow-hidden flex items-center justify-center shadow-[0_0_14px_rgba(99,102,241,0.45)]',
              OUTER_RADIUS_CLASSES[size]
            )}
          >
            <span className="w-[220%] h-[220%] shrink-0 tchoumi-glow-beam" />
          </span>
        </>
      )}

      <div
        className={cn(
          'relative w-full h-full overflow-hidden bg-[#0a0b12] shadow-md',
          active
            ? 'border-0'
            : size === 'lg'
              ? 'border border-white/15 shadow-xl shadow-indigo-500/20'
              : 'border border-white/15',
          INNER_RADIUS_CLASSES[size]
        )}
      >
        <img
          src={AI_AVATAR_URL}
          alt={AI_NAME}
          draggable={false}
          className="w-full h-full object-cover"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallbackTried) {
              img.dataset.fallbackTried = '1';
              img.src = '/tchoumiia.jpg';
            }
          }}
        />
      </div>
    </div>
  );
};
