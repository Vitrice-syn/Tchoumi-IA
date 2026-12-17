import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Language, Message } from '../types';
import {
  Copy, Check, Edit2, Table as TableIcon,
  Download, Volume2, VolumeX,
  Maximize2, X, Sparkles, FileText, Video,
  RefreshCw, RotateCcw, AlertCircle, CornerDownLeft, ChevronDown
} from 'lucide-react';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import {
  DataChartRenderer,
  ChartDataPayload,
  ChartGridRenderer,
  ChartGridPayload,
} from './DataChartRenderer';
import { CanvaDesignStudio, DesignStudioPayload } from './CanvaDesignStudio';
import { ImageEditStudio, ImageEditPayload } from './ImageEditStudio';
import { DocumentStudioCard, DocumentEditorModal } from './DocumentStudio';
import {
  DocumentPayload,
  dataUrlToArrayBuffer,
  parseDocxArrayBuffer,
  tryParseDocumentJson,
} from '../lib/documentUtils';
import { MediaGenerationLoader } from './MediaGenerationLoader';
import { TchoumiLogo } from './TchoumiLogo';
import { FounderActionCard } from './FounderActionCard';
import type { FounderActionPayload } from '../lib/founderDbAssistant';
import { OpportunityRadarCard } from './OpportunityRadarCard';
import { tryParseOpportunitiesJson } from '../lib/careerRadar';

interface MessageItemProps {
  message: Message;
  userPhotoURL?: string | null;
  contextImageUrl?: string;
  onEdit?: (id: string, newContent: string) => void;
  onRetry?: (messageId?: string) => void;
  isStreaming?: boolean;
  language?: Language;
}

const TableRenderer: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const tableRef = React.useRef<HTMLTableElement>(null);
  const [copied, setCopied] = React.useState(false);

  const handleCopyTable = () => {
    if (!tableRef.current) return;
    const text = tableRef.current.innerText;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExportCSV = () => {
    if (!tableRef.current) return;
    const rows = Array.from(tableRef.current.querySelectorAll('tr'));
    const csvContent = rows
      .map(row => {
        const cells = Array.from(row.querySelectorAll('th, td'));
        return cells.map(cell => `"${(cell.textContent || '').replace(/"/g, '""').trim()}"`).join(',');
      })
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `tableau_tchoumi_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="my-3 sm:my-5 rounded-xl sm:rounded-2xl border border-white/10 overflow-hidden bg-[#07070a] shadow-xl w-full max-w-full">
      <div className="flex items-center justify-between px-3 sm:px-4 py-2 sm:py-2.5 bg-white/[0.03] border-b border-white/10 text-xs">
        <div className="flex items-center gap-1.5 sm:gap-2 font-medium text-gray-300 min-w-0">
          <TableIcon size={14} className="text-indigo-400 shrink-0" />
          <span className="font-semibold text-xs text-indigo-200 truncate">Tableau</span>
        </div>
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            onClick={handleCopyTable}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white transition-all text-[10px] sm:text-[11px] font-medium cursor-pointer"
            title="Copier le tableau"
          >
            {copied ? <Check size={12} className="text-green-400" /> : <Copy size={12} />}
            <span className="hidden xs:inline sm:inline">{copied ? "Copié" : "Copier"}</span>
          </button>
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-white transition-all text-[10px] sm:text-[11px] font-medium border border-indigo-500/20 cursor-pointer"
            title="Exporter au format CSV"
          >
            <Download size={12} />
            <span className="hidden xs:inline sm:inline">CSV</span>
          </button>
        </div>
      </div>
      <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-white/10 w-full max-w-full -webkit-overflow-scrolling-touch">
        <table ref={tableRef} className="w-full text-left border-collapse text-xs sm:text-sm min-w-full">
          {children}
        </table>
      </div>
    </div>
  );
};

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  contextImageUrl,
  onEdit,
  onRetry,
  isStreaming = false,
  language = 'fr',
}) => {
  const isAssistant = message.role === 'assistant';
  const [copied, setCopied] = React.useState<string | null>(null);
  const [isEditing, setIsEditing] = React.useState(false);
  const [editValue, setEditValue] = React.useState(message.content);
  const [isSpeaking, setIsSpeaking] = React.useState(false);
  const [previewImage, setPreviewImage] = React.useState<string | null>(null);
  const [showMobileActions, setShowMobileActions] = React.useState(false);
  const [showThoughts, setShowThoughts] = React.useState(false);
  const [mediaLoaded, setMediaLoaded] = React.useState(false);
  const [mediaError, setMediaError] = React.useState(false);
  const [editingGeneratedImage, setEditingGeneratedImage] = React.useState(false);
  const [editingDocument, setEditingDocument] = React.useState<{
    payload: DocumentPayload;
    rawPdfUrl?: string;
  } | null>(null);
  const imageRef = React.useRef<HTMLImageElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const longPressTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  React.useEffect(() => {
    setEditValue(message.content);
  }, [message.content]);

  React.useEffect(() => {
    setMediaLoaded(false);
    setMediaError(false);
    const img = imageRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setMediaLoaded(true);
    }
    const vid = videoRef.current;
    if (vid && vid.readyState >= 1) {
      setMediaLoaded(true);
    }
  }, [message.content]);

  // Safety unlock for mobile browsers (especially iOS Safari) that defer loadeddata until user tap
  React.useEffect(() => {
    if (!message.content.trim()) return;
    const trimmed = message.content.trim();
    const looksLikeVideo =
      trimmed.startsWith('data:video') ||
      trimmed.startsWith('/api/video/') ||
      (trimmed.startsWith('http') && Boolean(trimmed.match(/\.(mp4|webm|mov)($|\?)/i)));
    if (!looksLikeVideo) return;

    if (trimmed.startsWith('/api/video/file/')) {
      setMediaLoaded(true);
      return;
    }

    const timer = window.setTimeout(() => {
      setMediaLoaded(true);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [message.content]);

  // Stop speech when unmounted
  React.useEffect(() => {
    return () => {
      if (isSpeaking && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [isSpeaking]);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(text);
    setTimeout(() => {
      setCopied(null);
      setShowMobileActions(false);
    }, 1800);
  };

  const handleSaveEdit = () => {
    if (onEdit && editValue.trim() !== message.content) {
      onEdit(message.id, editValue);
    }
    setIsEditing(false);
    setShowMobileActions(false);
  };

  // Mobile long-press / hold detection for user message actions
  const handleTouchStart = () => {
    if (isAssistant) return;
    longPressTimerRef.current = setTimeout(() => {
      setShowMobileActions(true);
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(40); } catch {}
      }
    }, 380);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleToggleSpeech = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    // Clean text for natural speech
    const cleanText = message.content
      .replace(/```[\s\S]*?```/g, " Bloc de code omis pour l'écoute. ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\|.*?\|/g, " ")
      .replace(/[#*_~>]/g, "")
      .replace(/\$+(.*?)\$+/g, "$1")
      .replace(/\[(.*?)\]\(.*?\)/g, "$1")
      .trim();

    if (!cleanText) return;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = language === 'en' ? 'en-US' : 'fr-FR';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = language === 'en' ? 'en' : 'fr';
    const preferredVoice =
      voices.find(
        v =>
          v.lang.startsWith(targetPrefix) &&
          (v.name.includes('Google') ||
            v.name.includes('Natural') ||
            v.name.includes('Premium') ||
            v.name.includes('Thomas') ||
            v.name.includes('Audrey') ||
            v.name.includes('Amelie'))
      ) || voices.find(v => v.lang.startsWith(targetPrefix));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  };

  const trimmedContent = message.content.trim();

  const isImageContent = trimmedContent.startsWith('data:image') ||
    trimmedContent.startsWith('/api/image/') ||
    (trimmedContent.startsWith('http') && (trimmedContent.includes('pollinations.ai') || Boolean(trimmedContent.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i))));

  const isVideoContent = trimmedContent.startsWith('data:video') ||
    trimmedContent.startsWith('/api/video/') ||
    (trimmedContent.startsWith('http') && Boolean(trimmedContent.match(/\.(mp4|webm|mov)($|\?)/i)));

  const isErrorMessage = isAssistant && (
    message.content.toLowerCase().startsWith('erreur') ||
    message.content.toLowerCase().startsWith('error') ||
    message.content.toLowerCase().includes('quota') ||
    message.content.toLowerCase().includes('limite') ||
    message.content.includes('surchargé')
  );

  const isMediaGenerating = isAssistant && Boolean(message.mediaGenerating) && !message.content.trim();
  const isThinkingPhase = isAssistant && isStreaming && !message.content.trim() && !isMediaGenerating;
  const hasThoughts = Boolean(message.thoughts && message.thoughts.trim().length > 0);

  const thinkingLabels = language === 'en'
    ? {
        thinking: 'Tchoumi IA réfléchit...',
        showThinking: 'Show thinking',
        hideThinking: 'Hide thinking',
        listen: 'Listen',
        stopAudio: 'Stop audio',
        copy: 'Copy',
        copied: 'Copied',
        regenerate: 'Regenerate',
      }
    : {
        thinking: 'Tchoumi IA réfléchit...',
        showThinking: 'Afficher le raisonnement',
        hideThinking: 'Masquer le raisonnement',
        listen: 'Écouter',
        stopAudio: "Arrêter l'audio",
        copy: 'Copier',
        copied: 'Copié',
        regenerate: 'Régénérer',
      };

  return (
    <div
      className={cn(
        "group relative w-full transition-colors",
        isAssistant ? "flex justify-start" : "flex justify-end"
      )}
    >
      {/* Interactive Word / PDF Document Editor Modal */}
      {editingDocument && (
        <DocumentEditorModal
          initialDoc={editingDocument.payload}
          rawPdfPreviewUrl={editingDocument.rawPdfUrl}
          onClose={() => setEditingDocument(null)}
        />
      )}

      {/* Lightbox Modal for enlarged image */}
      <AnimatePresence>
        {previewImage && (
          <div
            className="fixed inset-0 z-[110] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setPreviewImage(null)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative max-w-4xl max-h-[90vh] flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={previewImage}
                alt="Agrandissement"
                className="rounded-2xl max-h-[80vh] w-auto object-contain shadow-2xl border border-white/10"
              />
              <div className="mt-4 flex items-center gap-3">
                <a
                  href={previewImage}
                  download={`tchoumi_image_${Date.now()}.png`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold shadow-lg transition-all cursor-pointer"
                >
                  <Download size={14} />
                  Télécharger en HD
                </a>
                <button
                  onClick={() => setPreviewImage(null)}
                  className="p-2 bg-white/10 hover:bg-white/20 text-white rounded-xl transition-all cursor-pointer"
                  title="Fermer"
                >
                  <X size={18} />
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Content Container */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchMove={handleTouchEnd}
        onClick={() => {
          if (!isAssistant && !isEditing) {
            setShowMobileActions(prev => !prev);
          }
        }}
        className={cn(
          "min-w-0 relative break-words transition-all",
          !isAssistant
            ? isEditing
              ? "w-full max-w-full sm:max-w-[85%]"
              : "max-w-[85%] sm:max-w-[75%] bg-[#173663] hover:bg-[#1a3d70] text-white/95 rounded-3xl px-4 sm:px-5 py-2.5 sm:py-3 shadow-sm select-text cursor-pointer sm:cursor-default"
            : "w-full max-w-full prose prose-invert prose-p:leading-relaxed prose-pre:bg-[#07070b] prose-pre:border prose-pre:border-white/10 prose-code:text-indigo-300"
        )}
      >
        {/* User Attachments Preview */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 mb-2.5 not-prose">
            {message.attachments.map((att, idx) => {
              const lowerAttName = (att.name || '').toLowerCase();
              const isDocx = lowerAttName.endsWith('.docx') || att.type?.includes('wordprocessingml');
              const isPdf = lowerAttName.endsWith('.pdf') || att.type === 'application/pdf';
              const isEditableText = lowerAttName.endsWith('.txt') || lowerAttName.endsWith('.md');
              const canOpenInStudio = isDocx || isPdf || isEditableText || Boolean(att.parsedDoc);

              const handleOpenAttachmentInStudio = async (e: React.MouseEvent) => {
                e.stopPropagation();
                if (att.parsedDoc) {
                  setEditingDocument({ payload: att.parsedDoc as DocumentPayload });
                  return;
                }
                if (isDocx && att.dataUrl) {
                  try {
                    const buf = dataUrlToArrayBuffer(att.dataUrl);
                    if (buf) {
                      const parsed = await parseDocxArrayBuffer(buf, att.name);
                      setEditingDocument({ payload: parsed.payload });
                      return;
                    }
                  } catch {
                    // fallback below
                  }
                }
                if (isPdf) {
                  setEditingDocument({
                    rawPdfUrl: att.dataUrl,
                    payload: {
                      format: 'pdf',
                      title: att.name.replace(/\.pdf$/i, ''),
                      author: 'Document importé',
                      sections: [
                        {
                          id: 'sec_1',
                          heading: 'Notes et contenu éditable',
                          paragraphs: [
                            att.extractedText ||
                              "Ajoutez ou modifiez ici le contenu de votre document pour le réexporter en PDF ou en fichier Word (.docx).",
                          ],
                          bullets: [],
                        },
                      ],
                    },
                  });
                  return;
                }
                if (att.extractedText || att.dataUrl) {
                  let text = att.extractedText || '';
                  if (!text && att.dataUrl.includes(',')) {
                    try {
                      text = decodeURIComponent(escape(atob(att.dataUrl.split(',')[1])));
                    } catch {
                      text = '';
                    }
                  }
                  setEditingDocument({
                    payload: {
                      format: 'word',
                      title: att.name.replace(/\.\w+$/, ''),
                      sections: [
                        {
                          id: 'sec_1',
                          heading: 'Contenu du document',
                          paragraphs: text ? text.split(/\n{2,}/) : [''],
                          bullets: [],
                        },
                      ],
                    },
                  });
                }
              };

              return (
                <div
                  key={idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (att.dataUrl && att.type.startsWith('image/')) {
                      setPreviewImage(att.dataUrl);
                    } else if (canOpenInStudio) {
                      void handleOpenAttachmentInStudio(e);
                    }
                  }}
                  className="flex items-center gap-2 p-2 bg-black/25 border border-white/15 rounded-2xl max-w-xs cursor-pointer hover:bg-black/35 transition-all group/att"
                >
                  {att.type.startsWith('image/') ? (
                    <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 border border-white/10 relative">
                      <img src={att.dataUrl} alt={att.name} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/att:opacity-100 flex items-center justify-center transition-opacity">
                        <Maximize2 size={12} className="text-white" />
                      </div>
                    </div>
                  ) : att.type.startsWith('video/') ? (
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/15 flex items-center justify-center text-indigo-300 shrink-0">
                      <Video size={18} />
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-indigo-200 shrink-0">
                      <FileText size={18} />
                    </div>
                  )}
                  <div className="flex flex-col min-w-0 pr-1">
                    <span className="text-xs text-white truncate font-medium">{att.name}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-white/60 tabular-nums">{(att.size / 1024).toFixed(0)} KB</span>
                      {canOpenInStudio && (
                        <button
                          type="button"
                          onClick={(e) => void handleOpenAttachmentInStudio(e)}
                          className="text-[10px] font-semibold text-cyan-300 hover:text-white underline cursor-pointer"
                        >
                          Ouvrir & Modifier
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* User Action buttons (Desktop hover + Mobile on tap/hold) */}
        {!isAssistant && !isEditing && (
          <>
            <div className="hidden sm:flex absolute -left-24 top-1/2 -translate-y-1/2 items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity z-10 not-prose">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopy(message.content);
                }}
                className="p-1.5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors cursor-pointer"
                title={thinkingLabels.copy}
                aria-label={thinkingLabels.copy}
              >
                {copied === message.content ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEditing(true);
                }}
                className="p-1.5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors cursor-pointer"
                title="Modifier le message"
                aria-label="Modifier le message"
              >
                <Edit2 size={14} />
              </button>
              {onRetry && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onRetry(message.id);
                  }}
                  className="p-1.5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors cursor-pointer"
                  title="Relancer cette question"
                  aria-label="Relancer cette question"
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </div>

            <AnimatePresence>
              {showMobileActions && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92, y: 6 }}
                  className="sm:hidden absolute -top-11 right-0 flex items-center gap-1 bg-[#141620] border border-white/15 rounded-xl px-2 py-1 shadow-2xl z-30 not-prose backdrop-blur-lg"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => handleCopy(message.content)}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 active:bg-white/15 text-gray-200 text-xs font-medium"
                  >
                    {copied === message.content ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                    <span>{copied === message.content ? thinkingLabels.copied : thinkingLabels.copy}</span>
                  </button>
                  <button
                    onClick={() => {
                      setIsEditing(true);
                      setShowMobileActions(false);
                    }}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600/30 active:bg-indigo-600/50 text-indigo-200 text-xs font-medium"
                  >
                    <Edit2 size={13} />
                    <span>Modifier</span>
                  </button>
                  <button
                    onClick={() => setShowMobileActions(false)}
                    className="p-1 text-gray-400 hover:text-white rounded-md"
                  >
                    <X size={13} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}

        {isEditing ? (
          <div className="space-y-3 not-prose bg-[#11131b] border border-white/15 rounded-2xl p-3">
            <textarea
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              className="w-full p-2.5 bg-[#0a0b10] border border-white/10 rounded-xl text-white text-sm sm:text-[15px] outline-none focus:border-indigo-500 transition-colors resize-none min-h-[96px]"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setIsEditing(false)}
                className="px-3 py-1.5 text-xs font-medium text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleSaveEdit}
                className="px-3.5 py-1.5 text-xs font-medium bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <CornerDownLeft size={12} />
                <span>Enregistrer & Relancer</span>
              </button>
            </div>
          </div>
        ) : isMediaGenerating ? (
          /* Halftone Dot-Matrix Media Generation Loader */
          <div className="not-prose my-2">
            <MediaGenerationLoader
              type={message.mediaGenerating}
              progress={message.mediaProgress}
            />
          </div>
        ) : isVideoContent ? (
          /* Generated or Downloaded Video Display */
          (() => {
            const isSocialDownload = trimmedContent.startsWith('/api/video/file/');
            let videoPlatform = '';
            let videoTitle = '';
            let videoAuthor = '';
            let videoSizeLabel = '';
            let downloadHref = trimmedContent;
            let downloadFilename = `tchoumi_video_${Date.now()}.mp4`;

            if (isSocialDownload) {
              try {
                const parsed = new URL(trimmedContent, 'https://tchoumi-ia.com');
                videoPlatform = parsed.searchParams.get('platform') || '';
                videoTitle = parsed.searchParams.get('title') || '';
                videoAuthor = parsed.searchParams.get('author') || '';
                const bytesNum = Number(parsed.searchParams.get('bytes') || 0);
                if (bytesNum > 0) {
                  videoSizeLabel =
                    bytesNum >= 1024 * 1024
                      ? `${(bytesNum / (1024 * 1024)).toFixed(1)} Mo`
                      : `${Math.max(1, Math.round(bytesNum / 1024))} Ko`;
                }
                parsed.searchParams.set('download', '1');
                downloadHref = `${parsed.pathname}${parsed.search}`;
                const slug = (videoPlatform || 'video').toLowerCase().replace(/[^a-z0-9]+/g, '');
                downloadFilename = `tchoumi-${slug}.mp4`;
              } catch {}
            }

            return (
              <div className="not-prose my-2">
                <div className="relative w-full group/img rounded-2xl overflow-hidden border border-white/10 shadow-2xl max-w-xl bg-[#03050a]">
                  {isSocialDownload && (videoPlatform || videoTitle) && (
                    <div className="px-3.5 py-2.5 bg-[#0c0e17] border-b border-white/10 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-2">
                        {videoPlatform && (
                          <span className="shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
                            {videoPlatform}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {videoTitle || `Vidéo ${videoPlatform}`}
                          </p>
                          {(videoAuthor || videoSizeLabel) && (
                            <p className="text-[10px] text-gray-400 truncate">
                              {[videoAuthor, videoSizeLabel].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {!isSocialDownload && !mediaLoaded && !mediaError && (
                    <MediaGenerationLoader type="video" className="border-0 rounded-none shadow-none" />
                  )}
                  {mediaError ? (
                    <div className="p-6 flex flex-col items-center justify-center text-center gap-3 aspect-video bg-[#070912]">
                      <AlertCircle size={24} className="text-red-400" />
                      <p className="text-xs text-gray-300">
                        {language === 'en'
                          ? 'Could not load the video. Please try again.'
                          : 'Impossible de charger la vidéo. Veuillez réessayer.'}
                      </p>
                      {onRetry && (
                        <button
                          type="button"
                          onClick={() => onRetry(message.id)}
                          className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                        >
                          <RefreshCw size={13} />
                          <span>{thinkingLabels.regenerate}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <video
                      ref={videoRef}
                      src={trimmedContent}
                      controls
                      autoPlay={!isSocialDownload}
                      loop={!isSocialDownload}
                      playsInline
                      preload={isSocialDownload ? "auto" : "metadata"}
                      onLoadedMetadata={() => setMediaLoaded(true)}
                      onLoadedData={() => setMediaLoaded(true)}
                      onCanPlay={() => setMediaLoaded(true)}
                      onError={() => setMediaError(true)}
                      className={cn(
                        "w-full h-auto max-h-[500px] bg-black transition-opacity duration-300",
                        isSocialDownload || mediaLoaded
                          ? "opacity-100"
                          : "opacity-0 absolute inset-0 pointer-events-none"
                      )}
                    />
                  )}
                  {(isSocialDownload || (mediaLoaded && !mediaError)) && (
                    <div className="p-3 bg-[#0c0d14] border-t border-white/10 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white flex items-center gap-1.5 truncate">
                        <Video size={14} className="text-indigo-400 shrink-0" />
                        <span className="truncate">
                          {isSocialDownload
                            ? `Prête au téléchargement${videoSizeLabel ? ` (${videoSizeLabel})` : ''}`
                            : 'Vidéo générée par Tchoumi IA'}
                        </span>
                      </span>
                      <a
                        href={downloadHref}
                        download={downloadFilename}
                        className="shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold transition-all shadow-lg cursor-pointer"
                      >
                        <Download size={13} />
                        <span>{language === 'en' ? 'Download MP4' : 'Télécharger MP4'}</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : isImageContent ? (
          /* Generated Image Display with Tchoumi Studio header & Screenshot-2 style clean controls */
          <div className="not-prose my-3 w-full max-w-xl space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <Sparkles size={15} className="text-indigo-400 shrink-0" />
                <span className="text-sm font-bold text-white tracking-tight">
                  Tchoumi Studio · Image IA
                </span>
              </div>
              {mediaLoaded && !mediaError && editingGeneratedImage && (
                <button
                  type="button"
                  onClick={() => setEditingGeneratedImage(false)}
                  className="text-xs font-medium text-gray-300 hover:text-white px-2.5 py-1 rounded-lg bg-white/10 transition-colors cursor-pointer"
                >
                  Fermer l’éditeur
                </button>
              )}
            </div>

            {editingGeneratedImage ? (
              <ImageEditStudio
                payload={{
                  summary: "Édition directe sur l'image générée",
                  patches: [],
                }}
                sourceImageUrl={trimmedContent}
              />
            ) : (
              <div className="relative w-full group/img rounded-2xl overflow-hidden shadow-2xl">
                {!mediaLoaded && !mediaError && (
                  <MediaGenerationLoader type="image" className="border-0 rounded-none shadow-none" />
                )}
                {mediaError ? (
                  <div className="p-6 flex flex-col items-center justify-center text-center gap-3 aspect-[4/3] bg-[#070912] rounded-2xl border border-white/10">
                    <AlertCircle size={24} className="text-red-400" />
                    <p className="text-xs text-gray-300">
                      {language === 'en'
                        ? 'Could not load the generated image. Please try again.'
                        : "Impossible de charger l'image générée. Veuillez réessayer."}
                    </p>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={() => onRetry(message.id)}
                        className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                      >
                        <RefreshCw size={13} />
                        <span>{thinkingLabels.regenerate}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <img
                    ref={imageRef}
                    src={trimmedContent}
                    alt="Image générée par Tchoumi IA"
                    onLoad={() => setMediaLoaded(true)}
                    onError={() => setMediaError(true)}
                    className={cn(
                      "w-full h-auto object-cover max-h-[560px] rounded-2xl transition-opacity duration-500 cursor-pointer",
                      mediaLoaded ? "opacity-100" : "opacity-0 absolute inset-0 pointer-events-none"
                    )}
                    onClick={() => setPreviewImage(trimmedContent)}
                    referrerPolicy="no-referrer"
                  />
                )}
                {mediaLoaded && !mediaError && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingGeneratedImage(true);
                      }}
                      className="absolute bottom-3 left-3 px-3.5 py-1.5 rounded-full bg-black/65 hover:bg-black/85 text-white text-xs font-semibold backdrop-blur-md border border-white/15 shadow-lg transition-all cursor-pointer"
                    >
                      Modifier
                    </button>

                    <div className="absolute bottom-3 right-3 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewImage(trimmedContent);
                        }}
                        className="p-2 bg-black/65 hover:bg-black/85 text-white rounded-full backdrop-blur-md border border-white/15 transition-all shadow-lg cursor-pointer"
                        title="Agrandir"
                      >
                        <Maximize2 size={14} />
                      </button>
                      <a
                        href={trimmedContent}
                        download={`tchoumi_gen_${Date.now()}.png`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="p-2 bg-black/65 hover:bg-indigo-600 text-white rounded-full backdrop-blur-md border border-white/15 transition-all shadow-lg cursor-pointer"
                        title="Télécharger l'image"
                      >
                        <Download size={14} />
                      </a>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ) : !isAssistant ? (
          /* User text display inside sleek right-aligned bubble */
          <div className="text-[15px] leading-relaxed text-white/95 whitespace-pre-wrap font-normal">
            {message.content}
          </div>
        ) : (
          <div className="w-full min-w-0 max-w-full overflow-hidden">
            {/* Gemini-style Thinking / Reflection Header & Collapsible Thoughts */}
            {(isThinkingPhase || hasThoughts || isStreaming) && (
              <div className="not-prose mb-2.5">
                <div className="flex items-center gap-2.5">
                  <TchoumiLogo size="sm" active={isThinkingPhase || isStreaming} />
                  {hasThoughts ? (
                    <button
                      type="button"
                      onClick={() => setShowThoughts(prev => !prev)}
                      className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-gray-400 hover:text-gray-200 transition-colors cursor-pointer py-1"
                    >
                      <span>
                        {isThinkingPhase
                          ? thinkingLabels.thinking
                          : showThoughts
                            ? thinkingLabels.hideThinking
                            : thinkingLabels.showThinking}
                      </span>
                      <ChevronDown
                        size={14}
                        className={cn(
                          "transition-transform duration-200",
                          showThoughts && "rotate-180"
                        )}
                      />
                    </button>
                  ) : isThinkingPhase ? (
                    <span className="text-xs sm:text-[13px] font-medium text-gray-300 tracking-wide">
                      {thinkingLabels.thinking}
                    </span>
                  ) : null}
                </div>

                {/* Shimmer bars while waiting for the answer during reflection */}
                {isThinkingPhase && !(showThoughts && hasThoughts) && (
                  <div className="mt-3 pl-7 space-y-2.5 max-w-xl" aria-hidden="true">
                    <div className="h-2.5 w-[88%] rounded-full gemini-shimmer-bar" />
                    <div className="h-2.5 w-[70%] rounded-full gemini-shimmer-bar" />
                    <div className="h-2.5 w-[46%] rounded-full gemini-shimmer-bar" />
                  </div>
                )}

                {/* Collapsible Gemini Reasoning Panel */}
                <AnimatePresence initial={false}>
                  {showThoughts && hasThoughts && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="mt-2.5 ml-7 p-3.5 rounded-2xl bg-white/[0.025] border border-white/[0.08] text-xs sm:text-[13px] text-gray-400 leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto scrollbar-thin scrollbar-thumb-white/10"
                    >
                      {message.thoughts}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Main Markdown Response */}
            {message.content.trim().length > 0 && (
              <div className="text-[15px] sm:text-[15.5px] leading-[1.7] text-[#eceef2]">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                  components={{
                    p({ children }) {
                      return <div className="leading-[1.7] break-words my-2 first:mt-0 last:mb-0">{children}</div>;
                    },
                    pre({ children }) {
                      return <div className="w-full min-w-0 max-w-full not-prose my-3 sm:my-4">{children}</div>;
                    },
                    blockquote({ children }) {
                      return (
                        <blockquote className="my-4 rounded-2xl border border-white/12 bg-[#11131a] p-4 sm:p-5 text-[#e6e9f0] shadow-lg not-italic [&>div:first-child]:font-semibold [&>div:first-child]:text-white [&>p:first-child]:font-semibold [&>p:first-child]:text-white [&_ul]:my-2 [&_ul]:space-y-1 [&_li]:text-[14px] sm:[&_li]:text-[14.5px] [&_li]:text-gray-200">
                          {children}
                        </blockquote>
                      );
                    },
                    table({ children }) {
                      return <TableRenderer>{children}</TableRenderer>;
                    },
                    thead({ children }) {
                      return <thead className="bg-white/[0.06] text-xs uppercase tracking-wider text-indigo-300 font-semibold border-b border-white/10">{children}</thead>;
                    },
                    tbody({ children }) {
                      return <tbody className="divide-y divide-white/5">{children}</tbody>;
                    },
                    tr({ children }) {
                      return <tr className="hover:bg-white/[0.03] transition-colors odd:bg-transparent even:bg-white/[0.015]">{children}</tr>;
                    },
                    th({ children, style }) {
                      return (
                        <th style={style} className="py-2.5 sm:py-3 px-3 sm:px-4 text-[11px] sm:text-xs font-bold text-indigo-300 border-r last:border-r-0 border-white/5 whitespace-nowrap">
                          {children}
                        </th>
                      );
                    },
                    td({ children, style }) {
                      return (
                        <td style={style} className="py-2.5 sm:py-3 px-3 sm:px-4 text-xs sm:text-sm text-gray-200 border-r last:border-r-0 border-white/5 align-top leading-relaxed">
                          {children}
                        </td>
                      );
                    },
                    img({ src, alt }) {
                      if (!src) return null;
                      const isFounderImage = src.includes('/images/tchoumi') || src.includes('tchoumiia.jpg');
                      return (
                        <div className="not-prose my-3 max-w-lg">
                          <div className="group/img relative rounded-2xl overflow-hidden border border-white/15 bg-black/60 shadow-xl">
                            <img
                              src={src}
                              alt={alt || "Image"}
                              onError={(e) => {
                                if (src !== '/images/tchoumiia.jpg') {
                                  (e.currentTarget as HTMLImageElement).src = '/images/tchoumiia.jpg';
                                }
                              }}
                              className="w-full max-h-[380px] object-cover sm:object-contain bg-black/40 hover:scale-[1.02] transition-transform duration-300 cursor-pointer"
                              onClick={() => setPreviewImage(src)}
                            />
                            <div className="p-3 bg-[#0c0d14] border-t border-white/10 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {isFounderImage && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-400/10 text-amber-300 border border-amber-400/20 text-[10px] font-bold">
                                    Fondateur
                                  </span>
                                )}
                                <span className="text-xs font-semibold text-gray-200 truncate">
                                  {alt || "Tchoumi Chilic Vitrice"}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setPreviewImage(src)}
                                  className="p-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs transition-colors cursor-pointer"
                                  title="Agrandir l'image"
                                >
                                  <Maximize2 size={13} />
                                </button>
                                <a
                                  href={src}
                                  download={`tchoumi_photo_${Date.now()}.jpg`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs transition-colors cursor-pointer"
                                  title="Télécharger l'image"
                                >
                                  <Download size={13} />
                                </a>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    },
                    code({ inline, className, children, ...props }: any) {
                      const match = /language-([a-zA-Z0-9_-]+)/.exec(className || '');
                      const codeString = String(children).replace(/\n$/, '');
                      const lang = match ? match[1].toLowerCase() : '';

                      const isBlock = !inline && (Boolean(match) || codeString.includes('\n'));

                      const renderStreamingCard = (label: string) => (
                        <div className="my-4 rounded-2xl border border-white/10 bg-[#0b0d14] p-4 flex items-center gap-3 not-prose shadow-lg">
                          <div className="w-4 h-4 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin shrink-0" />
                          <span className="text-xs sm:text-sm text-gray-300 font-medium">{label}</span>
                        </div>
                      );

                      if (isBlock && (lang === 'chart-grid' || lang === 'dashboard')) {
                        try {
                          const parsed: ChartGridPayload = JSON.parse(codeString.trim());
                          if (parsed && Array.isArray(parsed.charts) && parsed.charts.length > 0) {
                            return <ChartGridRenderer payload={parsed} />;
                          }
                        } catch {
                          if (isStreaming) {
                            return renderStreamingCard('Génération du tableau de bord statistique...');
                          }
                        }
                      }

                      if (
                        isBlock &&
                        (lang === 'design' || lang === 'canva' || lang === 'flyer' || lang === 'logo')
                      ) {
                        try {
                          const parsed: DesignStudioPayload = JSON.parse(codeString.trim());
                          if (parsed && (parsed.title || parsed.brandName)) {
                            return <CanvaDesignStudio payload={parsed} />;
                          }
                        } catch {
                          if (isStreaming) {
                            return <MediaGenerationLoader type="image" className="my-4" />;
                          }
                        }
                      }

                      if (isBlock && (lang === 'image-edit' || lang === 'edit-image')) {
                        try {
                          const parsed: ImageEditPayload = JSON.parse(codeString.trim());
                          if (parsed && (Array.isArray(parsed.patches) || parsed.filters || parsed.aiEditPrompt)) {
                            return <ImageEditStudio payload={parsed} sourceImageUrl={contextImageUrl} />;
                          }
                        } catch {
                          if (isStreaming) {
                            return <MediaGenerationLoader type="image" className="my-4" />;
                          }
                        }
                      }

                      if (
                        isBlock &&
                        (lang === 'document' || lang === 'pdf' || lang === 'word' || lang === 'docx')
                      ) {
                        const fallbackFmt = lang === 'word' || lang === 'docx' ? 'word' : undefined;
                        if (isStreaming) {
                          return renderStreamingCard('Rédaction et mise en page de votre document PDF / Word...');
                        }
                        const parsed = tryParseDocumentJson(codeString, fallbackFmt);
                        if (parsed && parsed.title) {
                          return <DocumentStudioCard payload={parsed} />;
                        }
                        return renderStreamingCard('Document en cours de finalisation — cliquez sur Réessayer si incomplet.');
                      }

                      if (
                        isBlock &&
                        (lang === 'founder-action' || lang === 'founder_action')
                      ) {
                        if (isStreaming) {
                          return renderStreamingCard('Préparation de la commande Fondateur sur Firestore...');
                        }
                        try {
                          const parsed: FounderActionPayload = JSON.parse(codeString.trim());
                          if (parsed && (Array.isArray(parsed.actions) || typeof parsed.type === 'string')) {
                            return (
                              <FounderActionCard
                                payload={parsed}
                                messageId={message.id}
                                messageTimestamp={message.timestamp}
                              />
                            );
                          }
                        } catch {
                          // Fall through to code block if malformed
                        }
                      }

                      if (
                        isBlock &&
                        (lang === 'opportunities' ||
                          lang === 'opportunity' ||
                          lang === 'jobs' ||
                          lang === 'leads')
                      ) {
                        if (isStreaming) {
                          return renderStreamingCard(
                            'Recherche en direct des offres, employeurs et opportunités au Cameroun...'
                          );
                        }
                        const parsedOpps = tryParseOpportunitiesJson(codeString);
                        if (parsedOpps && parsedOpps.items.length > 0) {
                          return <OpportunityRadarCard payload={parsedOpps} />;
                        }
                      }

                      if (isBlock && (lang === 'chart' || lang === 'recharts' || lang === 'json' || className?.includes('chart'))) {
                        try {
                          const trimmed = codeString.trim();
                          if (trimmed.startsWith('{')) {
                            const parsedDoc = tryParseDocumentJson(trimmed);
                            if (parsedDoc && Array.isArray(parsedDoc.sections) && parsedDoc.title) {
                              return <DocumentStudioCard payload={parsedDoc} />;
                            }
                            const parsedAny = JSON.parse(trimmed);
                            if (parsedAny && Array.isArray(parsedAny.charts) && parsedAny.charts.length > 0) {
                              return <ChartGridRenderer payload={parsedAny as ChartGridPayload} />;
                            }
                            if (
                              parsedAny &&
                              ((Array.isArray(parsedAny.data) && parsedAny.data.length > 0) ||
                                (Array.isArray(parsedAny.kpis) && parsedAny.kpis.length > 0))
                            ) {
                              return <DataChartRenderer payload={parsedAny as ChartDataPayload} />;
                            }
                          }
                        } catch {
                          if (isStreaming && lang === 'chart') {
                            return renderStreamingCard('Génération du graphique interactif...');
                          }
                        }
                      }

                      if (isBlock) {
                        const displayLang = match ? match[1] : 'code';
                        return (
                          <div className="relative group/code w-full min-w-0 max-w-full rounded-xl overflow-hidden border border-white/10 shadow-lg my-3">
                            <div className="flex items-center justify-between px-3 py-1.5 bg-[#0e0f17] border-b border-white/10 text-[11px]">
                              <span className="font-mono uppercase font-semibold text-indigo-300 text-[11px]">
                                {displayLang}
                              </span>
                              <button
                                onClick={() => handleCopy(codeString)}
                                className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-gray-300 hover:text-white transition-all border border-white/10 text-[10px] sm:text-xs cursor-pointer"
                                title="Copier le code"
                              >
                                {copied === codeString ? (
                                  <>
                                    <Check size={12} className="text-green-400" />
                                    <span className="text-green-400 font-medium">Copié</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} />
                                    <span>Copier</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <div className="overflow-x-auto w-full min-w-0 max-w-full scrollbar-thin scrollbar-thumb-white/10 bg-[#07070a] -webkit-overflow-scrolling-touch">
                              <SyntaxHighlighter
                                style={vscDarkPlus as any}
                                language={match ? match[1] : 'text'}
                                PreTag="div"
                                customStyle={{
                                  margin: 0,
                                  padding: '0.875rem 1rem',
                                  fontSize: '0.78rem',
                                  lineHeight: '1.55',
                                  background: '#07070a',
                                  minWidth: '100%',
                                  width: 'max-content',
                                }}
                                codeTagProps={{
                                  style: {
                                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                                  }
                                }}
                                {...props}
                              >
                                {codeString}
                              </SyntaxHighlighter>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <code className={cn("bg-white/10 px-1.5 py-0.5 rounded text-indigo-300 font-mono text-xs break-all inline-block align-middle", className)} {...props}>
                          {children}
                        </code>
                      );
                    },
                  }}
                >
                  {message.content}
                </ReactMarkdown>
              </div>
            )}

            {/* Error Message Card with Retry */}
            {isErrorMessage && onRetry && (
              <div className="mt-3 p-3.5 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center justify-between gap-3 text-red-300 text-xs not-prose shadow-lg">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle size={16} className="text-red-400 shrink-0" />
                  <span className="truncate">La génération a rencontré un obstacle. Vous pouvez relancer la réponse.</span>
                </div>
                <button
                  onClick={() => onRetry(message.id)}
                  className="px-3.5 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/40 rounded-xl font-bold flex items-center gap-1.5 shrink-0 transition-all active:scale-95 cursor-pointer shadow-md"
                >
                  <RefreshCw size={13} />
                  <span>Réessayer</span>
                </button>
              </div>
            )}

            {/* Minimal Gemini/ChatGPT-style Icon Action Bar */}
            {!isImageContent && !isVideoContent && !isMediaGenerating && !isStreaming && message.content.trim().length > 0 && (
              <div className="mt-2.5 flex items-center gap-1 not-prose select-none">
                <button
                  type="button"
                  onClick={() => handleCopy(message.content)}
                  className={cn(
                    "p-2 rounded-full transition-colors cursor-pointer",
                    copied === message.content
                      ? "text-emerald-400 bg-emerald-500/10"
                      : "text-gray-400 hover:text-white hover:bg-white/[0.08]"
                  )}
                  title={copied === message.content ? thinkingLabels.copied : thinkingLabels.copy}
                  aria-label={thinkingLabels.copy}
                >
                  {copied === message.content ? <Check size={15} /> : <Copy size={15} />}
                </button>

                <button
                  type="button"
                  onClick={handleToggleSpeech}
                  className={cn(
                    "p-2 rounded-full transition-colors cursor-pointer",
                    isSpeaking
                      ? "text-indigo-300 bg-indigo-500/20"
                      : "text-gray-400 hover:text-white hover:bg-white/[0.08]"
                  )}
                  title={isSpeaking ? thinkingLabels.stopAudio : thinkingLabels.listen}
                  aria-label={isSpeaking ? thinkingLabels.stopAudio : thinkingLabels.listen}
                >
                  {isSpeaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>

                {onRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(message.id)}
                    className="p-2 rounded-full text-gray-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer group/regen"
                    title={thinkingLabels.regenerate}
                    aria-label={thinkingLabels.regenerate}
                  >
                    <RefreshCw size={15} className="group-hover/regen:rotate-180 transition-transform duration-300" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
