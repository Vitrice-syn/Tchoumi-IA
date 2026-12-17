import React, { useMemo, useState } from 'react';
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
  Columns2,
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

export const DocumentEditorModal: React.FC<{
  initialDoc: DocumentPayload;
  rawPdfPreviewUrl?: string;
  onClose: () => void;
  onChange?: (updated: DocumentPayload) => void;
}> = ({ initialDoc, rawPdfPreviewUrl, onClose, onChange }) => {
  const [docState, setDocState] = useState<DocumentPayload>(() =>
    normalizeDocumentPayload(initialDoc)
  );
  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview' | 'original-pdf'>(
    rawPdfPreviewUrl && initialDoc.sections.length === 0 ? 'original-pdf' : 'split'
  );
  const [exportingType, setExportingType] = useState<'pdf' | 'docx' | null>(null);
  const [exportedDone, setExportedDone] = useState<'pdf' | 'docx' | null>(null);

  const updateDoc = (updater: (prev: DocumentPayload) => DocumentPayload) => {
    setDocState((prev) => {
      const next = updater(prev);
      onChange?.(next);
      return next;
    });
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
      paragraphs: ['Saisissez votre texte ici...'],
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

  return (
    <div className="fixed inset-0 z-[170] bg-[#07090f] text-white flex flex-col">
      {/* Top Studio Bar */}
      <div className="shrink-0 px-4 py-3 bg-[#0e111a] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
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
          <div className="min-w-0 flex-1 max-w-md">
            <input
              type="text"
              value={docState.title}
              onChange={(e) => updateDoc((d) => ({ ...d, title: e.target.value }))}
              className="w-full bg-transparent text-sm sm:text-base font-bold text-white outline-none border-b border-transparent focus:border-indigo-500 truncate"
              placeholder="Titre du document..."
            />
            <div className="text-[11px] text-gray-400 tabular-nums">
              Éditeur Tchoumi IA · {docState.sections.length} section{docState.sections.length > 1 ? 's' : ''} · {wordCount} mots · ~{approxPages} page{approxPages > 1 ? 's' : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-1 p-1 rounded-lg bg-black/40 border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={cn(
                'px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors',
                viewMode === 'split' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
              )}
            >
              <Columns2 size={13} />
              <span>Édition + A4</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className={cn(
                'px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors',
                viewMode === 'edit' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
              )}
            >
              <Edit3 size={13} />
              <span>Éditeur</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={cn(
                'px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors',
                viewMode === 'preview' ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-white'
              )}
            >
              <Eye size={13} />
              <span>Aperçu A4</span>
            </button>
            {rawPdfPreviewUrl && (
              <button
                type="button"
                onClick={() => setViewMode('original-pdf')}
                className={cn(
                  'px-2.5 py-1 rounded-md flex items-center gap-1.5 cursor-pointer transition-colors',
                  viewMode === 'original-pdf' ? 'bg-rose-600 text-white' : 'text-gray-400 hover:text-white'
                )}
              >
                <FileText size={13} />
                <span>PDF Original</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleExport('docx')}
            disabled={exportingType !== null}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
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
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-gray-100 text-slate-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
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
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Fermer l’éditeur"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Formatting Sub-bar */}
      <div className="shrink-0 px-4 py-2 bg-[#0b0d14] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addSection}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-200 border border-indigo-500/30 font-medium cursor-pointer transition-colors"
          >
            <Plus size={13} />
            <span>Ajouter section</span>
          </button>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
            <span className="text-gray-400 text-[11px]">Style :</span>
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

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
            <span className="text-gray-400 text-[11px]">Accent :</span>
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

      {/* Main Split Workspace */}
      {viewMode === 'original-pdf' && rawPdfPreviewUrl ? (
        <div className="flex-1 bg-[#11131a] p-4 flex flex-col">
          <iframe
            src={rawPdfPreviewUrl}
            title={docState.title}
            className="w-full flex-1 rounded-xl border border-white/10 bg-white"
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Left Editable Form Pane */}
          {(viewMode === 'split' || viewMode === 'edit') && (
            <div
              className={cn(
                'overflow-y-auto p-4 sm:p-6 space-y-4 border-r border-white/10 bg-[#090b11]',
                viewMode === 'split' ? 'lg:col-span-6' : 'lg:col-span-12 max-w-4xl mx-auto w-full'
              )}
            >
              {/* Document Header Metadata */}
              <div className="rounded-xl border border-white/10 bg-[#0f121b] p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">Titre du document</label>
                    <input
                      type="text"
                      value={docState.title}
                      onChange={(e) => updateDoc((d) => ({ ...d, title: e.target.value }))}
                      className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-gray-400 mb-1">Auteur / Organisation</label>
                    <input
                      type="text"
                      value={docState.author || ''}
                      onChange={(e) => updateDoc((d) => ({ ...d, author: e.target.value }))}
                      className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] text-gray-400 mb-1">Sous-titre / Description</label>
                  <input
                    type="text"
                    value={docState.subtitle || ''}
                    onChange={(e) => updateDoc((d) => ({ ...d, subtitle: e.target.value }))}
                    className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Editable Sections */}
              {docState.sections.map((sec, sIdx) => (
                <div
                  key={sec.id}
                  className="rounded-xl border border-white/10 bg-[#0f121b] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span
                        className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-white/5"
                        style={{ color: accent }}
                      >
                        {sIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={sec.heading}
                        onChange={(e) =>
                          updateSection(sec.id, (s) => ({ ...s, heading: e.target.value }))
                        }
                        className="flex-1 bg-transparent text-sm font-bold text-white outline-none border-b border-white/10 focus:border-indigo-500 py-0.5"
                      />
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveSection(sIdx, -1)}
                        disabled={sIdx === 0}
                        className="p-1 rounded hover:bg-white/10 text-gray-400 disabled:opacity-30 cursor-pointer"
                        title="Monter"
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSection(sIdx, 1)}
                        disabled={sIdx === docState.sections.length - 1}
                        className="p-1 rounded hover:bg-white/10 text-gray-400 disabled:opacity-30 cursor-pointer"
                        title="Descendre"
                      >
                        <ChevronDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSection(sec.id)}
                        className="p-1 rounded hover:bg-red-500/20 text-red-400 cursor-pointer"
                        title="Supprimer la section"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Paragraphs */}
                  <div className="space-y-2">
                    {sec.paragraphs.map((para, pIdx) => (
                      <div key={pIdx} className="flex items-start gap-2">
                        <textarea
                          rows={3}
                          value={para}
                          onChange={(e) =>
                            updateSection(sec.id, (s) => ({
                              ...s,
                              paragraphs: s.paragraphs.map((item, i) =>
                                i === pIdx ? e.target.value : item
                              ),
                            }))
                          }
                          className="flex-1 bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs sm:text-sm text-gray-100 outline-none focus:border-indigo-500 resize-y"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateSection(sec.id, (s) => ({
                              ...s,
                              paragraphs: s.paragraphs.filter((_, i) => i !== pIdx),
                            }))
                          }
                          className="p-1.5 rounded-lg hover:bg-red-500/20 text-gray-400 hover:text-red-300 cursor-pointer"
                          title="Supprimer le paragraphe"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Bullets */}
                  {sec.bullets && sec.bullets.length > 0 && (
                    <div className="space-y-1.5 pl-2 border-l border-white/10">
                      <span className="block text-[11px] text-gray-400">Points clés :</span>
                      {sec.bullets.map((b, bIdx) => (
                        <div key={bIdx} className="flex items-center gap-2">
                          <span className="text-indigo-400 text-xs">•</span>
                          <input
                            type="text"
                            value={b}
                            onChange={(e) =>
                              updateSection(sec.id, (s) => ({
                                ...s,
                                bullets: (s.bullets || []).map((item, i) =>
                                  i === bIdx ? e.target.value : item
                                ),
                              }))
                            }
                            className="flex-1 bg-black/40 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-gray-100 outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSection(sec.id, (s) => ({
                                ...s,
                                bullets: (s.bullets || []).filter((_, i) => i !== bIdx),
                              }))
                            }
                            className="p-1 text-gray-500 hover:text-red-400 cursor-pointer"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Editable Table */}
                  {sec.table && (
                    <div className="overflow-x-auto border border-white/10 rounded-lg p-2 bg-black/30 space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-gray-400">
                        <span>Tableau modifiable</span>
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
                          className="text-indigo-300 hover:text-white cursor-pointer"
                        >
                          + Ligne
                        </button>
                      </div>
                      <table className="w-full text-xs">
                        <thead>
                          <tr>
                            {sec.table.headers.map((h, ci) => (
                              <th key={ci} className="p-1">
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
                                  className="w-full bg-indigo-950/60 border border-indigo-500/30 rounded px-2 py-1 text-white font-semibold"
                                />
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sec.table.rows.map((row, ri) => (
                            <tr key={ri}>
                              {sec.table!.headers.map((_, ci) => (
                                <td key={ci} className="p-1">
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
                                    className="w-full bg-black/50 border border-white/10 rounded px-2 py-1 text-gray-200"
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Quick Section Add Controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateSection(sec.id, (s) => ({
                          ...s,
                          paragraphs: [...s.paragraphs, ''],
                        }))
                      }
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] text-gray-300 cursor-pointer"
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
                      className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] text-gray-300 cursor-pointer"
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
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] text-gray-300 cursor-pointer"
                      >
                        <TableIcon size={11} /> + Tableau
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Right Live A4 Page Preview */}
          {(viewMode === 'split' || viewMode === 'preview') && (
            <div
              className={cn(
                'overflow-y-auto p-4 sm:p-8 bg-[#12151f]',
                viewMode === 'split' ? 'lg:col-span-6' : 'lg:col-span-12'
              )}
            >
              <div
                className={cn(
                  'max-w-[740px] mx-auto bg-white text-slate-900 rounded-md shadow-2xl overflow-hidden',
                  docState.fontTheme === 'serif' ? 'font-serif' : 'font-sans'
                )}
              >
                <div className="h-2 w-full" style={{ backgroundColor: accent }} />
                <div className="p-8 sm:p-12 space-y-6">
                  <div>
                    {docState.author && (
                      <div
                        className="text-[11px] font-bold uppercase tracking-[0.16em] mb-2"
                        style={{ color: accent }}
                      >
                        {docState.author}
                      </div>
                    )}
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-950 leading-tight">
                      {docState.title}
                    </h1>
                    {docState.subtitle && (
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                        {docState.subtitle}
                      </p>
                    )}
                  </div>

                  <div className="border-t border-slate-200 pt-5 space-y-6">
                    {docState.sections.map((sec, idx) => (
                      <section key={sec.id} className="space-y-2.5">
                        <h2
                          className="text-base sm:text-lg font-bold"
                          style={{ color: accent }}
                        >
                          {idx + 1}. {sec.heading}
                        </h2>
                        {sec.paragraphs.map((p, pi) => (
                          <p
                            key={pi}
                            className="text-[13.5px] sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap"
                          >
                            {p}
                          </p>
                        ))}
                        {sec.bullets && sec.bullets.length > 0 && (
                          <ul className="list-disc pl-5 space-y-1 text-[13.5px] text-slate-700">
                            {sec.bullets.map((b, bi) => (
                              <li key={bi}>{b}</li>
                            ))}
                          </ul>
                        )}
                        {sec.table && sec.table.headers.length > 0 && (
                          <div className="overflow-x-auto pt-1">
                            <table className="w-full text-xs border border-slate-300 border-collapse">
                              <thead>
                                <tr style={{ backgroundColor: accent }} className="text-white">
                                  {sec.table.headers.map((h, ci) => (
                                    <th key={ci} className="px-3 py-2 text-left font-semibold border border-slate-300">
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {sec.table.rows.map((row, ri) => (
                                  <tr key={ri} className={ri % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                                    {sec.table!.headers.map((_, ci) => (
                                      <td key={ci} className="px-3 py-2 border border-slate-300 text-slate-700">
                                        {row[ci] || ''}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </section>
                    ))}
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
