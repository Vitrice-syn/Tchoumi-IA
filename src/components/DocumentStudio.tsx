import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  FileText,
  Plus,
  Trash2,
  X,
  Check,
  ChevronUp,
  ChevronDown,
  Table as TableIcon,
  List,
  Type,
  Eye,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  DocumentPayload,
  DocumentSection,
  exportDocumentToDOCX,
  exportDocumentToPDF,
  normalizeDocumentPayload,
} from '../lib/documentUtils';

const ACCENT_SWATCHES = ['#2563eb', '#059669', '#dc2626', '#7c3aed', '#d97706'];

const AutoGrowTextarea: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  readOnly?: boolean;
}> = ({ value, onChange, placeholder, className, style, readOnly }) => {
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useEffect(() => {
    resize();
  }, [value]);

  useEffect(() => {
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      readOnly={readOnly}
      placeholder={placeholder}
      onChange={(e) => {
        onChange(e.target.value);
        resize();
      }}
      className={cn(
        'w-full bg-transparent outline-none resize-none overflow-hidden',
        className
      )}
      style={style}
    />
  );
};

export const DocumentEditorModal: React.FC<{
  initialDoc: DocumentPayload;
  rawPdfPreviewUrl?: string;
  onClose: () => void;
  onChange?: (updated: DocumentPayload) => void;
}> = ({ initialDoc, rawPdfPreviewUrl, onClose, onChange }) => {
  const [docState, setDocState] = useState<DocumentPayload>(() =>
    normalizeDocumentPayload(initialDoc)
  );
  const [mode, setMode] = useState<'edit' | 'preview' | 'original-pdf'>(
    rawPdfPreviewUrl && initialDoc.sections.length === 0 ? 'original-pdf' : 'edit'
  );
  const [exportingType, setExportingType] = useState<'pdf' | 'docx' | null>(null);
  const [exportedDone, setExportedDone] = useState<'pdf' | 'docx' | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const isFirstRenderRef = useRef(true);

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    onChangeRef.current?.(docState);
  }, [docState]);

  const updateDoc = (updater: (prev: DocumentPayload) => DocumentPayload) => {
    setDocState(updater);
  };

  const wordCount = useMemo(() => {
    const parts: string[] = [docState.title, docState.subtitle || ''];
    docState.sections.forEach((s) => {
      parts.push(s.heading, ...s.paragraphs, ...(s.bullets || []));
    });
    return parts
      .join(' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
  }, [docState]);

  const approxPages = Math.max(1, Math.ceil(wordCount / 320));

  const updateSection = (secId: string, updater: (sec: DocumentSection) => DocumentSection) => {
    updateDoc((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === secId ? updater(s) : s)),
    }));
  };

  const addSection = () => {
    const newSec: DocumentSection = {
      id: `sec_${Date.now()}`,
      heading: `Nouvelle section ${docState.sections.length + 1}`,
      paragraphs: ['Tapez votre contenu directement ici...'],
      bullets: [],
    };
    updateDoc((prev) => ({
      ...prev,
      sections: [...prev.sections, newSec],
    }));
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= docState.sections.length) return;
    updateDoc((prev) => {
      const copy = [...prev.sections];
      const [removed] = copy.splice(idx, 1);
      copy.splice(target, 0, removed);
      return { ...prev, sections: copy };
    });
  };

  const deleteSection = (secId: string) => {
    updateDoc((prev) => ({
      ...prev,
      sections: prev.sections.filter((s) => s.id !== secId),
    }));
  };

  const handleExport = async (kind: 'pdf' | 'docx') => {
    setExportingType(kind);
    try {
      if (kind === 'pdf') {
        exportDocumentToPDF(docState);
      } else {
        await exportDocumentToDOCX(docState);
      }
      setExportedDone(kind);
      setTimeout(() => setExportedDone(null), 2000);
    } finally {
      setExportingType(null);
    }
  };

  const accent = docState.accentColor || '#2563eb';
  const isEditing = mode === 'edit';

  return (
    <div className="fixed inset-0 z-[170] bg-[#07090f] text-white flex flex-col">
      {/* Responsive Top Header */}
      <div className="shrink-0 px-3 sm:px-5 py-2.5 sm:py-3 bg-[#0e111a] border-b border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        {/* Row 1 (always full width on mobile so title never squishes) */}
        <div className="flex items-center justify-between gap-2.5 min-w-0 flex-1">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div
              className={cn(
                'w-9 h-9 rounded-xl flex items-center justify-center font-black text-xs shrink-0',
                docState.format === 'word' || docState.format === 'docx'
                  ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                  : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
              )}
            >
              {docState.format === 'word' || docState.format === 'docx' ? 'W' : 'PDF'}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm sm:text-base font-bold text-white truncate">
                {docState.title || 'Document sans titre'}
              </div>
              <div className="text-[11px] text-gray-400 truncate tabular-nums">
                Édition directe · {docState.sections.length} section{docState.sections.length > 1 ? 's' : ''} · {wordCount} mots · ~{approxPages} p.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="sm:hidden p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
            title="Fermer l’éditeur"
          >
            <X size={16} />
          </button>
        </div>

        {/* Row 2 on mobile / Right cluster on desktop */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleExport('docx')}
            disabled={exportingType !== null}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {exportingType === 'docx' ? (
              <RefreshCw size={13} className="animate-spin" />
            ) : exportedDone === 'docx' ? (
              <Check size={13} />
            ) : (
              <Download size={13} />
            )}
            <span>{exportedDone === 'docx' ? 'Word prêt !' : 'Word (.docx)'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('pdf')}
            disabled={exportingType !== null}
            className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-gray-100 text-slate-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {exportingType === 'pdf' ? (
              <RefreshCw size={13} className="animate-spin" />
            ) : exportedDone === 'pdf' ? (
              <Check size={13} />
            ) : (
              <Download size={13} />
            )}
            <span>{exportedDone === 'pdf' ? 'PDF prêt !' : 'Télécharger PDF'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Fermer l’éditeur"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Compact Responsive Formatting Toolbar */}
      <div className="shrink-0 px-3 sm:px-5 py-2 bg-[#0b0d14] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/40 border border-white/10">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={cn(
                'px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors text-[11px] font-medium',
                mode === 'edit' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
              )}
            >
              <Edit3 size={12} />
              <span>Éditer sur la page</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={cn(
                'px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors text-[11px] font-medium',
                mode === 'preview' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
              )}
            >
              <Eye size={12} />
              <span>Lecture</span>
            </button>
            {rawPdfPreviewUrl && (
              <button
                type="button"
                onClick={() => setMode('original-pdf')}
                className={cn(
                  'px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors text-[11px] font-medium',
                  mode === 'original-pdf' ? 'bg-rose-600 text-white' : 'text-gray-400 hover:text-white'
                )}
              >
                <FileText size={12} />
                <span>PDF Original</span>
              </button>
            )}
          </div>

          {isEditing && (
            <button
              type="button"
              onClick={addSection}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/30 text-[11px] font-medium cursor-pointer transition-colors"
            >
              <Plus size={12} />
              <span>Ajouter section</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 border border-white/10">
            <button
              type="button"
              onClick={() => updateDoc((d) => ({ ...d, fontTheme: 'sans' }))}
              className={cn(
                'px-2 py-0.5 rounded text-[11px] cursor-pointer',
                docState.fontTheme !== 'serif' ? 'bg-indigo-600 text-white' : 'text-gray-300'
              )}
            >
              Moderne
            </button>
            <button
              type="button"
              onClick={() => updateDoc((d) => ({ ...d, fontTheme: 'serif' }))}
              className={cn(
                'px-2 py-0.5 rounded text-[11px] font-serif cursor-pointer',
                docState.fontTheme === 'serif' ? 'bg-indigo-600 text-white' : 'text-gray-300'
              )}
            >
              Classique
            </button>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10">
            {ACCENT_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => updateDoc((d) => ({ ...d, accentColor: hex }))}
                className={cn(
                  'w-4 h-4 rounded-full cursor-pointer transition-transform',
                  accent === hex ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                )}
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Main Direct-on-Document Workspace */}
      {mode === 'original-pdf' && rawPdfPreviewUrl ? (
        <div className="flex-1 bg-[#11131a] p-3 sm:p-5 flex flex-col">
          <iframe
            src={rawPdfPreviewUrl}
            title={docState.title}
            className="w-full flex-1 rounded-xl border border-white/10 bg-white"
          />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto bg-[#12151f] p-2.5 sm:p-6 md:p-8">
          <div
            className={cn(
              'w-full max-w-[780px] mx-auto bg-white text-slate-900 rounded-lg shadow-2xl overflow-hidden',
              docState.fontTheme === 'serif' ? 'font-serif' : 'font-sans'
            )}
          >
            <div className="h-2 w-full" style={{ backgroundColor: accent }} />

            <div className="p-5 sm:p-10 md:p-12 space-y-6">
              {/* Direct On-Document Header (Author, Title, Subtitle) */}
              <div className="space-y-1.5">
                {isEditing ? (
                  <input
                    type="text"
                    value={docState.author || ''}
                    onChange={(e) => updateDoc((d) => ({ ...d, author: e.target.value }))}
                    placeholder="AUTEUR / ORGANISATION"
                    className="w-full bg-transparent text-[11px] font-bold uppercase tracking-[0.16em] outline-none rounded px-1 -mx-1 py-0.5 hover:bg-slate-100 focus:bg-indigo-50/70 transition-colors"
                    style={{ color: accent }}
                  />
                ) : (
                  docState.author && (
                    <div
                      className="text-[11px] font-bold uppercase tracking-[0.16em]"
                      style={{ color: accent }}
                    >
                      {docState.author}
                    </div>
                  )
                )}

                {isEditing ? (
                  <AutoGrowTextarea
                    value={docState.title}
                    onChange={(val) => updateDoc((d) => ({ ...d, title: val }))}
                    placeholder="Titre du document..."
                    className="text-xl sm:text-3xl font-extrabold text-slate-950 leading-tight rounded px-1 -mx-1 py-0.5 hover:bg-slate-100 focus:bg-indigo-50/70 transition-colors"
                  />
                ) : (
                  <h1 className="text-xl sm:text-3xl font-extrabold text-slate-950 leading-tight">
                    {docState.title}
                  </h1>
                )}

                {isEditing ? (
                  <AutoGrowTextarea
                    value={docState.subtitle || ''}
                    onChange={(val) => updateDoc((d) => ({ ...d, subtitle: val }))}
                    placeholder="Ajouter un sous-titre ou une description (optionnel)..."
                    className="text-xs sm:text-sm text-slate-600 leading-relaxed rounded px-1 -mx-1 py-0.5 hover:bg-slate-100 focus:bg-indigo-50/70 transition-colors placeholder:text-slate-300"
                  />
                ) : (
                  docState.subtitle && (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {docState.subtitle}
                    </p>
                  )
                )}
              </div>

              {/* Direct On-Document Sections */}
              <div className="border-t border-slate-200 pt-5 space-y-7">
                {docState.sections.map((sec, idx) => (
                  <section
                    key={sec.id}
                    className={cn(
                      'group/sec relative space-y-2.5 rounded-lg transition-colors',
                      isEditing && 'hover:bg-slate-50/60 p-2 -mx-2 sm:p-3 sm:-mx-3'
                    )}
                  >
                    {/* Section Heading Row */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-baseline gap-1.5 flex-1 min-w-0">
                        <span
                          className="text-base sm:text-lg font-bold shrink-0"
                          style={{ color: accent }}
                        >
                          {idx + 1}.
                        </span>
                        {isEditing ? (
                          <AutoGrowTextarea
                            value={sec.heading}
                            onChange={(val) =>
                              updateSection(sec.id, (s) => ({ ...s, heading: val }))
                            }
                            placeholder="Titre de la section..."
                            className="text-base sm:text-lg font-bold leading-snug rounded px-1 -mx-1 hover:bg-slate-100 focus:bg-indigo-50/70 transition-colors"
                            style={{ color: accent }}
                          />
                        ) : (
                          <h2
                            className="text-base sm:text-lg font-bold leading-snug"
                            style={{ color: accent }}
                          >
                            {sec.heading}
                          </h2>
                        )}
                      </div>

                      {isEditing && (
                        <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-40 group-hover/sec:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => moveSection(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-slate-200 text-slate-500 disabled:opacity-30 cursor-pointer"
                            title="Monter"
                          >
                            <ChevronUp size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSection(idx, 1)}
                            disabled={idx === docState.sections.length - 1}
                            className="p-1 rounded hover:bg-slate-200 text-slate-500 disabled:opacity-30 cursor-pointer"
                            title="Descendre"
                          >
                            <ChevronDown size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSection(sec.id)}
                            className="p-1 rounded hover:bg-red-100 text-red-500 cursor-pointer"
                            title="Supprimer cette section"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Direct On-Document Paragraphs */}
                    {sec.paragraphs.map((para, pIdx) => (
                      <div key={pIdx} className="group/para relative flex items-start gap-1.5">
                        {isEditing ? (
                          <>
                            <AutoGrowTextarea
                              value={para}
                              onChange={(val) =>
                                updateSection(sec.id, (s) => ({
                                  ...s,
                                  paragraphs: s.paragraphs.map((item, i) =>
                                    i === pIdx ? val : item
                                  ),
                                }))
                              }
                              placeholder="Tapez un paragraphe..."
                              className="text-[13.5px] sm:text-sm text-slate-700 leading-relaxed rounded px-1.5 -mx-1.5 py-0.5 hover:bg-slate-100/80 focus:bg-indigo-50/70 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                updateSection(sec.id, (s) => ({
                                  ...s,
                                  paragraphs: s.paragraphs.filter((_, i) => i !== pIdx),
                                }))
                              }
                              className="p-1 rounded hover:bg-red-100 text-slate-400 hover:text-red-600 opacity-70 sm:opacity-0 group-hover/para:opacity-100 transition-opacity cursor-pointer shrink-0"
                              title="Supprimer le paragraphe"
                            >
                              <X size={13} />
                            </button>
                          </>
                        ) : (
                          <p className="text-[13.5px] sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                            {para}
                          </p>
                        )}
                      </div>
                    ))}

                    {/* Direct On-Document Bullets */}
                    {sec.bullets && sec.bullets.length > 0 && (
                      <ul className="list-disc pl-5 space-y-1 text-[13.5px] text-slate-700">
                        {sec.bullets.map((b, bIdx) => (
                          <li key={bIdx} className="group/bullet">
                            {isEditing ? (
                              <div className="flex items-start gap-1.5">
                                <AutoGrowTextarea
                                  value={b}
                                  onChange={(val) =>
                                    updateSection(sec.id, (s) => ({
                                      ...s,
                                      bullets: (s.bullets || []).map((item, i) =>
                                        i === bIdx ? val : item
                                      ),
                                    }))
                                  }
                                  placeholder="Élément de liste..."
                                  className="text-[13.5px] text-slate-700 leading-snug rounded px-1 -mx-1 hover:bg-slate-100/80 focus:bg-indigo-50/70 transition-colors"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSection(sec.id, (s) => ({
                                      ...s,
                                      bullets: (s.bullets || []).filter((_, i) => i !== bIdx),
                                    }))
                                  }
                                  className="p-0.5 rounded hover:bg-red-100 text-slate-400 hover:text-red-600 opacity-70 sm:opacity-0 group-hover/bullet:opacity-100 transition-opacity cursor-pointer shrink-0"
                                  title="Supprimer la puce"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                            ) : (
                              <span>{b}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* Direct On-Document Editable Table */}
                    {sec.table && sec.table.headers.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs border border-slate-300 border-collapse">
                            <thead>
                              <tr style={{ backgroundColor: accent }} className="text-white">
                                {sec.table.headers.map((h, ci) => (
                                  <th key={ci} className="px-2.5 py-2 text-left font-semibold border border-slate-300">
                                    {isEditing ? (
                                      <input
                                        type="text"
                                        value={h}
                                        onChange={(e) =>
                                          updateSection(sec.id, (s) => ({
                                            ...s,
                                            table: s.table
                                              ? {
                                                  ...s.table,
                                                  headers: s.table.headers.map((hh, i) =>
                                                    i === ci ? e.target.value : hh
                                                  ),
                                                }
                                              : undefined,
                                          }))
                                        }
                                        className="w-full bg-transparent text-white font-semibold outline-none border-b border-transparent focus:border-white/70"
                                      />
                                    ) : (
                                      h
                                    )}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {sec.table.rows.map((row, ri) => (
                                <tr key={ri} className={ri % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                                  {sec.table!.headers.map((_, ci) => (
                                    <td key={ci} className="px-2.5 py-1.5 border border-slate-300 text-slate-700">
                                      {isEditing ? (
                                        <input
                                          type="text"
                                          value={row[ci] || ''}
                                          onChange={(e) =>
                                            updateSection(sec.id, (s) => ({
                                              ...s,
                                              table: s.table
                                                ? {
                                                    ...s.table,
                                                    rows: s.table.rows.map((rr, rIdx) =>
                                                      rIdx === ri
                                                        ? s.table!.headers.map((__, cIdx) =>
                                                            cIdx === ci ? e.target.value : rr[cIdx] || ''
                                                          )
                                                        : rr
                                                    ),
                                                  }
                                                : undefined,
                                            }))
                                          }
                                          className="w-full bg-transparent text-slate-700 outline-none focus:bg-indigo-50/70 rounded px-1 -mx-1"
                                        />
                                      ) : (
                                        row[ci] || ''
                                      )}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {isEditing && (
                          <div className="flex items-center gap-3 text-[11px]">
                            <button
                              type="button"
                              onClick={() =>
                                updateSection(sec.id, (s) => ({
                                  ...s,
                                  table: s.table
                                    ? {
                                        ...s.table,
                                        rows: [
                                          ...s.table.rows,
                                          s.table.headers.map(() => ''),
                                        ],
                                      }
                                    : undefined,
                                }))
                              }
                              className="text-indigo-600 hover:text-indigo-800 font-medium cursor-pointer"
                            >
                              + Ajouter une ligne
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateSection(sec.id, (s) => ({ ...s, table: undefined }))
                              }
                              className="text-red-500 hover:text-red-700 cursor-pointer"
                            >
                              Supprimer tableau
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Discreet Inline Section Insert Bar */}
                    {isEditing && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateSection(sec.id, (s) => ({
                              ...s,
                              paragraphs: [...s.paragraphs, 'Nouveau paragraphe...'],
                            }))
                          }
                          className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600 font-medium cursor-pointer transition-colors"
                        >
                          <Type size={11} /> + Paragraphe
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateSection(sec.id, (s) => ({
                              ...s,
                              bullets: [...(s.bullets || []), 'Nouveau point clé'],
                            }))
                          }
                          className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600 font-medium cursor-pointer transition-colors"
                        >
                          <List size={11} /> + Puce
                        </button>
                        {!sec.table && (
                          <button
                            type="button"
                            onClick={() =>
                              updateSection(sec.id, (s) => ({
                                ...s,
                                table: {
                                  headers: ['Élément', 'Détail', 'Valeur'],
                                  rows: [
                                    ['Ligne 1', 'Description', '100'],
                                    ['Ligne 2', 'Description', '200'],
                                  ],
                                },
                              }))
                            }
                            className="flex items-center gap-1 px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-600 font-medium cursor-pointer transition-colors"
                          >
                            <TableIcon size={11} /> + Tableau
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                ))}

                {isEditing && (
                  <button
                    type="button"
                    onClick={addSection}
                    className="w-full py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/50 text-slate-500 hover:text-indigo-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Ajouter un nouveau chapitre / section</span>
                  </button>
                )}
              </div>

              <div className="pt-6 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-400">
                <span>Tchoumi IA Studio</span>
                <span>~{approxPages} page{approxPages > 1 ? 's' : ''}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const DocumentStudioCard: React.FC<{ payload: Partial<DocumentPayload> }> = ({
  payload,
}) => {
  const [docData, setDocData] = useState<DocumentPayload>(() =>
    normalizeDocumentPayload(payload)
  );
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [downloading, setDownloading] = useState<'pdf' | 'docx' | null>(null);

  const isWord = docData.format === 'word' || docData.format === 'docx';

  const outlineItems =
    docData.outline && docData.outline.length > 0
      ? docData.outline
      : docData.sections.map((s) => s.heading);

  const handlePrimaryDownload = async () => {
    setDownloading(isWord ? 'docx' : 'pdf');
    try {
      if (isWord) {
        await exportDocumentToDOCX(docData);
      } else {
        exportDocumentToPDF(docData);
      }
    } finally {
      setDownloading(null);
    }
  };

  const handleSecondaryDownload = async () => {
    setDownloading(isWord ? 'pdf' : 'docx');
    try {
      if (isWord) {
        exportDocumentToPDF(docData);
      } else {
        await exportDocumentToDOCX(docData);
      }
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="my-4 not-prose space-y-2.5 max-w-2xl">
      {/* Top Status Chip (ChatGPT style "PDF prêt" / "Word prêt") */}
      <div>
        <span
          className={cn(
            'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold',
            isWord
              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
          )}
        >
          {docData.statusBadge || (isWord ? 'Word prêt' : 'PDF prêt')}
        </span>
      </div>

      {docData.intro && (
        <p className="text-[15px] leading-relaxed text-[#eceef2]">{docData.intro}</p>
      )}

      {/* Sleek ChatGPT Document Card */}
      <div className="rounded-2xl border border-white/15 bg-[#0c0d12] p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex items-center gap-3.5">
          {/* File Badge Icon */}
          <div
            className={cn(
              'w-12 h-12 rounded-xl flex flex-col items-center justify-center shrink-0 shadow-sm',
              isWord ? 'bg-[#e0edff] text-[#1d4ed8]' : 'bg-[#fde8e8] text-[#dc2626]'
            )}
          >
            <FileText size={20} strokeWidth={2.2} />
            <span className="text-[9px] font-black uppercase tracking-wider leading-none mt-0.5">
              {isWord ? 'DOCX' : 'PDF'}
            </span>
          </div>

          <div className="min-w-0">
            <h4 className="text-sm sm:text-base font-bold text-white leading-snug">
              {docData.title}
            </h4>
            <p className="text-xs text-gray-400 mt-0.5">
              {docData.meta ||
                `${isWord ? 'Word (.docx)' : 'PDF'} · ${docData.sections.length} section${docData.sections.length > 1 ? 's' : ''}`}
            </p>
          </div>
        </div>

        {/* Program / Outline List */}
        {outlineItems.length > 0 && (
          <div className="space-y-1.5 text-[13.5px] text-gray-200">
            <div className="font-medium text-gray-300">
              {docData.outlineTitle || 'Au programme :'}
            </div>
            <ul className="list-disc pl-5 space-y-1 text-gray-200">
              {outlineItems.slice(0, 8).map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Full-Width White Pill Primary Download CTA + Open/Edit in Tchoumi IA */}
        <div className="space-y-2 pt-1">
          <button
            type="button"
            onClick={handlePrimaryDownload}
            disabled={downloading !== null}
            className="w-full py-2.5 px-4 rounded-full bg-white hover:bg-gray-100 text-slate-950 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow cursor-pointer disabled:opacity-60"
          >
            {downloading === (isWord ? 'docx' : 'pdf') ? (
              <RefreshCw size={15} className="animate-spin" />
            ) : (
              <Download size={15} />
            )}
            <span>
              {isWord ? 'Télécharger le fichier Word (.docx)' : 'Télécharger le document PDF'}
            </span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIsEditorOpen(true)}
              className="py-2 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/12 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Edit3 size={13} className="text-indigo-400" />
              <span>Ouvrir & Modifier dans Tchoumi IA</span>
            </button>

            <button
              type="button"
              onClick={handleSecondaryDownload}
              disabled={downloading !== null}
              className="py-2 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-gray-200 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Download size={13} />
              <span>
                {isWord ? 'Exporter aussi en PDF' : 'Exporter aussi en Word (.docx)'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {isEditorOpen && (
        <DocumentEditorModal
          initialDoc={docData}
          onClose={() => setIsEditorOpen(false)}
          onChange={(updated) => setDocData(updated)}
        />
      )}
    </div>
  );
};
