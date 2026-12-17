import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, RefreshCw, ShieldCheck, Play } from 'lucide-react';
import {
  executeFounderActionItem,
  FounderActionPayload,
  isFounderIdentity,
  normalizeFounderActions,
} from '../lib/founderDbAssistant';
import { auth } from '../firebase';

// Deduplication guard across React StrictMode double mounts / re-renders
const autoExecutedActionSignatures = new Set<string>();

export const FounderActionCard: React.FC<{
  payload: FounderActionPayload;
  messageId?: string;
  messageTimestamp?: number;
}> = ({ payload, messageId, messageTimestamp }) => {
  const normalized = normalizeFounderActions(payload);
  const currentUserEmail = auth.currentUser?.email || '';
  const isFounder = isFounderIdentity(currentUserEmail);

  const [status, setStatus] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [results, setResults] = useState<Array<{ ok: boolean; message: string }>>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const signature = `${messageId || 'msg'}_${JSON.stringify(normalized?.actions || [])}`;

  const runActions = async () => {
    if (!normalized || !isFounder) return;
    setStatus('running');
    setErrorMsg(null);
    const out: Array<{ ok: boolean; message: string }> = [];
    try {
      for (const item of normalized.actions) {
        const res = await executeFounderActionItem(item, currentUserEmail);
        out.push(res);
      }
      setResults(out);
      setStatus('done');
    } catch (err: any) {
      setResults(out);
      setErrorMsg(String(err?.message || "Erreur lors de l'exécution sur la base de données."));
      setStatus('error');
    }
  };

  useEffect(() => {
    if (!normalized || !isFounder) return;
    // Auto-execute ONLY newly generated assistant responses (within 90s of timestamp) and at most once per signature
    const isFreshResponse =
      typeof messageTimestamp === 'number' && Date.now() - messageTimestamp < 90_000;
    if (!isFreshResponse) return;
    if (autoExecutedActionSignatures.has(signature)) return;
    autoExecutedActionSignatures.add(signature);
    void runActions();
  }, [signature, isFounder]);

  if (!normalized) return null;

  if (!isFounder) {
    return (
      <div className="my-3 rounded-xl border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200 flex items-center gap-2 not-prose">
        <AlertCircle size={15} className="shrink-0 text-amber-400" />
        <span>Action d'administration réservée au Créateur Tchoumi Chilic Vitrice.</span>
      </div>
    );
  }

  return (
    <div className="my-3 rounded-2xl border border-emerald-500/25 bg-[#0b1018] p-4 space-y-3 shadow-lg not-prose max-w-2xl">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 shrink-0">
            <ShieldCheck size={15} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {normalized.summary}
            </div>
            <div className="text-[11px] text-emerald-300/80">
              Base de données Firestore · Mode Créateur
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            autoExecutedActionSignatures.add(signature);
            void runActions();
          }}
          disabled={status === 'running'}
          className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white text-[11px] font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
        >
          {status === 'running' ? (
            <>
              <RefreshCw size={12} className="animate-spin" />
              <span>Exécution...</span>
            </>
          ) : (
            <>
              <Play size={11} />
              <span>{status === 'done' ? 'Ré-exécuter' : 'Exécuter'}</span>
            </>
          )}
        </button>
      </div>

      {status === 'running' && (
        <div className="text-xs text-gray-300 flex items-center gap-2">
          <RefreshCw size={13} className="animate-spin text-emerald-400" />
          <span>Application en cours sur Firebase Firestore...</span>
        </div>
      )}

      {results.length > 0 && (
        <ul className="space-y-1.5 text-xs">
          {results.map((r, idx) => (
            <li
              key={idx}
              className="flex items-center gap-2 text-emerald-200 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5"
            >
              <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
              <span>{r.message}</span>
            </li>
          ))}
        </ul>
      )}

      {status === 'idle' && results.length === 0 && (
        <div className="text-[11px] text-gray-400">
          {normalized.actions.length} opération{normalized.actions.length > 1 ? 's' : ''} prête{normalized.actions.length > 1 ? 's' : ''} (cliquez sur « Exécuter » pour appliquer à nouveau).
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2 flex items-start gap-2">
          <AlertCircle size={14} className="text-red-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
