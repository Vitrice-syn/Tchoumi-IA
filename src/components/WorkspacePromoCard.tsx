import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AlertCircle, Loader2, X } from 'lucide-react';
import { Language } from '../types';

interface WorkspacePromoCardProps {
  isOpen: boolean;
  language: Language;
  isConnecting: boolean;
  error?: string | null;
  onTryIt: () => void;
  onNotNow: () => void;
}

export const WorkspacePromoCard: React.FC<WorkspacePromoCardProps> = ({
  isOpen,
  language,
  isConnecting,
  error,
  onTryIt,
  onNotNow,
}) => {
  const isEn = language === 'en';

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 sm:p-6 bg-black/65 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 14 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="relative max-w-[440px] w-full rounded-[28px] overflow-hidden bg-[#1e1f24] border border-white/10 shadow-[0_30px_80px_-15px_rgba(0,0,0,0.85)]"
          >
            {/* Subtle top-right close */}
            <button
              type="button"
              onClick={onNotNow}
              disabled={isConnecting}
              aria-label={isEn ? 'Close' : 'Fermer'}
              className="absolute top-3.5 right-3.5 z-10 p-1.5 rounded-full bg-black/20 hover:bg-black/35 text-white/80 hover:text-white transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>

            {/* Blue Showcase Header with Photos/Drive, Gmail, Calendar tiles */}
            <div className="relative px-6 pt-10 pb-9 bg-gradient-to-b from-[#66a3ff] via-[#5c9cff] to-[#98c1ff] flex items-center justify-center gap-3 sm:gap-4 overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_15%,rgba(255,255,255,0.28),transparent_70%)] pointer-events-none" />

              {/* Google Photos / Drive tile */}
              <div className="relative w-20 h-20 sm:w-[88px] sm:h-[88px] rounded-[22px] bg-white shadow-xl flex items-center justify-center shrink-0">
                <svg viewBox="0 0 48 48" className="w-11 h-11 sm:w-12 sm:h-12" aria-hidden="true">
                  <path
                    fill="#FBBC04"
                    d="M24 24H12a6 6 0 0 1 0-12h6v6a6 6 0 0 1 6 6Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M24 24V12a6 6 0 0 1 12 0v6h-6a6 6 0 0 1-6 6Z"
                  />
                  <path
                    fill="#4285F4"
                    d="M24 24h12a6 6 0 0 1 0 12h-6v-6a6 6 0 0 1-6-6Z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 24v12a6 6 0 0 1-12 0v-6h6a6 6 0 0 1 6-6Z"
                  />
                </svg>
              </div>

              {/* Gmail tile (center, slightly larger) */}
              <div className="relative w-24 h-24 sm:w-[104px] sm:h-[104px] rounded-[26px] bg-white shadow-2xl flex items-center justify-center shrink-0">
                <svg viewBox="0 0 48 48" className="w-13 h-13 sm:w-14 sm:h-14" aria-hidden="true">
                  <path fill="#4285F4" d="M7 14v21a3 3 0 0 0 3 3h5V22.5L7 14Z" />
                  <path fill="#34A853" d="M41 14v21a3 3 0 0 1-3 3h-5V22.5L41 14Z" />
                  <path fill="#FBBC04" d="M33 22.5V11l8 3.5V23l-8 5.5v-6Z" />
                  <path fill="#EA4335" d="M15 22.5V11l9 7 9-7v11.5l-9 6.5-9-6.5Z" />
                  <path fill="#C5221F" d="M7 14.5A3.5 3.5 0 0 1 12.6 11.7L15 13.5v9L7 16.5v-2Z" />
                </svg>
              </div>

              {/* Google Calendar tile */}
              <div className="relative w-20 h-20 sm:w-[88px] sm:h-[88px] rounded-[22px] bg-white shadow-xl flex items-center justify-center shrink-0">
                <svg viewBox="0 0 48 48" className="w-11 h-11 sm:w-12 sm:h-12" aria-hidden="true">
                  <rect x="8" y="9" width="32" height="30" rx="5" fill="#4285F4" />
                  <rect x="13" y="16" width="22" height="19" rx="2" fill="#FFFFFF" />
                  <path d="M8 14a5 5 0 0 1 5-5h22a5 5 0 0 1 5 5v3H8v-3Z" fill="#1967D2" />
                  <text
                    x="24"
                    y="31"
                    textAnchor="middle"
                    fill="#1A73E8"
                    fontSize="14"
                    fontWeight="800"
                    fontFamily="system-ui, -apple-system, sans-serif"
                  >
                    31
                  </text>
                </svg>
              </div>
            </div>

            {/* Dark Content Area */}
            <div className="px-6 pt-6 pb-6 sm:px-7 sm:pb-7 text-left">
              <h2 className="text-[21px] sm:text-[23px] font-semibold text-white leading-snug tracking-tight">
                {isEn
                  ? 'Get quick info from your email, calendar, and photos'
                  : 'Infos rapides depuis vos e-mails, votre agenda et vos photos'}
              </h2>
              <p className="mt-3 text-sm text-gray-300 leading-relaxed">
                {isEn
                  ? 'Skip the digging and let Tchoumi AI find events, flights, orders, and other info across your Google apps.'
                  : 'Évitez les recherches manuelles et laissez Tchoumi IA retrouver vos événements, vols, commandes et autres informations dans vos applications Google.'}
              </p>

              {error && (
                <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed break-words">{error}</span>
                </div>
              )}

              <div className="mt-7 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onNotNow}
                  disabled={isConnecting}
                  className="px-4 py-2 rounded-full text-sm font-medium text-blue-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isEn ? 'Not now' : 'Plus tard'}
                </button>
                <button
                  type="button"
                  onClick={onTryIt}
                  disabled={isConnecting}
                  className="px-6 py-2.5 rounded-full text-sm font-semibold text-white bg-[#2b5be0] hover:bg-[#3a6bf2] transition-all shadow-lg shadow-blue-600/25 flex items-center gap-2 cursor-pointer disabled:opacity-60 active:scale-[0.98]"
                >
                  {isConnecting && <Loader2 size={15} className="animate-spin" />}
                  <span>{isEn ? 'Try it' : 'Essayer'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
