import React from 'react';
import { AI_AVATAR_URL, AI_NAME } from '../constants';
import { cn } from '../lib/utils';

interface TchoumiLogoProps {
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TchoumiLogoProps['size']>, string> = {
  sm: 'w-6 h-6 rounded-lg',
  md: 'w-8 h-8 rounded-xl',
  lg: 'w-16 h-16 sm:w-20 sm:h-20 rounded-2xl',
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
        <span
          aria-hidden="true"
          className={cn(
            'absolute -inset-[2px] bg-gradient-to-tr from-sky-400 via-indigo-500 to-emerald-400 opacity-90 animate-pulse',
            size === 'sm' ? 'rounded-[10px]' : size === 'md' ? 'rounded-[14px]' : 'rounded-[18px]'
          )}
        />
      )}
      <div
        className={cn(
          'relative w-full h-full overflow-hidden bg-[#0a0b12] border border-white/15 shadow-md',
          size === 'sm' ? 'rounded-lg' : size === 'md' ? 'rounded-xl' : 'rounded-2xl shadow-xl shadow-indigo-500/20'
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
