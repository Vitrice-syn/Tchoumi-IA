import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  XCircle,
  Trash2,
  Search,
  MessageSquare,
  ShieldAlert,
  ShieldCheck,
  Ban,
  RefreshCw,
  Download,
  Copy,
  Check,
  ChevronRight,
  Paperclip,
  AlertTriangle,
  Plus,
  X,
  Eye,
  Sliders,
} from 'lucide-react';
import { Chat, Language, ModerationStatus, SubscriptionRequest } from '../types';
import { getPlanById } from '../lib/models';
import {
  loadCustomModerationKeywords,
  saveCustomModerationKeywords,
  scanChatCompliance,
  ChatComplianceSummary,
} from '../lib/moderation';
import { cn } from '../lib/utils';

export interface ProUserRecord {
  id: string;
  email: string;
  status: string;
  plan?: 'plus' | 'pro' | 'ultra';
  activatedAt?: number;
  fullName?: string;
  phone?: string;
}

export interface RegisteredUserRecord {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  lastLoginMs?: number;
  workspaceLinked?: boolean;
  moderationStatus?: ModerationStatus;
  moderationReason?: string;
  moderatedAt?: number;
  moderatedBy?: string;
}

interface FounderAdminDashboardProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  subscriptionRequests: SubscriptionRequest[];
  proUsersList: ProUserRecord[];
  registeredUsersList: RegisteredUserRecord[];
  isSaving: boolean;
  actionMessage: string | null;
  onActivatePlan: (
    email: string,
    plan: 'plus' | 'pro' | 'ultra',
    requestId?: string,
    meta?: { fullName?: string; phone?: string }
  ) => Promise<void>;
  onDeactivatePro: (email: string) => Promise<void>;
  onRejectRequest: (requestId: string) => Promise<void>;
  onDeleteRequest: (requestId: string) => Promise<void>;
  onFetchUserChats: (targetUid: string) => Promise<Chat[]>;
  onDeleteUserChat: (targetUid: string, chatId: string) => Promise<void>;
  onModerateUser: (
    targetUid: string,
    status: ModerationStatus,
    reason: string,
    targetEmail: string
  ) => Promise<void>;
}

type AdminTab = 'users' | 'requests' | 'subscribers' | 'rules' | 'manual';
type UserFilter = 'all' | 'paid' | 'free' | 'warned' | 'suspended';

export const FounderAdminDashboard: React.FC<FounderAdminDashboardProps> = ({
  isOpen,
  onClose,
  language,
  subscriptionRequests,
  proUsersList,
  registeredUsersList,
  isSaving,
  actionMessage,
  onActivatePlan,
  onDeactivatePro,
  onRejectRequest,
  onDeleteRequest,
  onFetchUserChats,
  onDeleteUserChat,
  onModerateUser,
}) => {
  const isFr = language === 'fr';
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [requestFilter, setRequestFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [planOverrides, setPlanOverrides] = useState<Record<string, 'plus' | 'pro' | 'ultra'>>({});
  const [manualEmail, setManualEmail] = useState('');
  const [manualPlan, setManualPlan] = useState<'plus' | 'pro' | 'ultra'>('pro');

  // User & Chat Inspector State
  const [inspectedUserUid, setInspectedUserUid] = useState<string | null>(null);
  const [chatsByUid, setChatsByUid] = useState<Record<string, Chat[]>>({});
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [chatFetchError, setChatFetchError] = useState<string | null>(null);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);
  const [chatSearchTerm, setChatSearchTerm] = useState('');
  const [messageSearchTerm, setMessageSearchTerm] = useState('');
  const [flaggedChatsOnly, setFlaggedChatsOnly] = useState(false);
  const [confirmDeleteChatId, setConfirmDeleteChatId] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [expandedThoughts, setExpandedThoughts] = useState<Record<string, boolean>>({});

  // Moderation form state for currently inspected user
  const [draftModerationStatus, setDraftModerationStatus] = useState<ModerationStatus>('active');
  const [draftModerationReason, setDraftModerationReason] = useState('');

  // Custom Founder moderation keywords
  const [customKeywords, setCustomKeywords] = useState<string[]>(() =>
    loadCustomModerationKeywords()
  );
  const [newKeywordInput, setNewKeywordInput] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (inspectedUserUid) {
          setInspectedUserUid(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, inspectedUserUid]);

  const inspectedUser = useMemo(
    () => registeredUsersList.find((u) => u.uid === inspectedUserUid) || null,
    [registeredUsersList, inspectedUserUid]
  );

  // Sync draft moderation controls when inspected user changes
  useEffect(() => {
    if (!inspectedUser) return;
    setDraftModerationStatus(inspectedUser.moderationStatus || 'active');
    setDraftModerationReason(inspectedUser.moderationReason || '');
    setConfirmDeleteChatId(null);
    setChatSearchTerm('');
    setMessageSearchTerm('');
    setFlaggedChatsOnly(false);
  }, [inspectedUser?.uid, inspectedUser?.moderationStatus, inspectedUser?.moderationReason]);

  const loadChatsForUser = useCallback(
    async (uid: string, forceRefresh = false) => {
      if (!uid) return;
      if (!forceRefresh && chatsByUid[uid]) {
        const cached = chatsByUid[uid];
        setSelectedChatId((prev) =>
          prev && cached.some((c) => c.id === prev) ? prev : cached[0]?.id || null
        );
        return;
      }

      setIsLoadingChats(true);
      setChatFetchError(null);
      try {
        const fetched = await onFetchUserChats(uid);
        setChatsByUid((prev) => ({ ...prev, [uid]: fetched }));
        setSelectedChatId((prev) =>
          prev && fetched.some((c) => c.id === prev) ? prev : fetched[0]?.id || null
        );
      } catch (err: any) {
        let readable = err?.message || '';
        try {
          const parsed = JSON.parse(readable);
          if (parsed?.error) readable = parsed.error;
        } catch {
          // keep string
        }
        setChatFetchError(
          readable ||
            (isFr
              ? "Impossible de charger les conversations de cet utilisateur. Vérifiez que les règles Firestore sont déployées."
              : 'Unable to load conversations for this user. Ensure Firestore rules are deployed.')
        );
      } finally {
        setIsLoadingChats(false);
      }
    },
    [chatsByUid, onFetchUserChats, isFr]
  );

  const openUserInspectorByUid = useCallback(
    (uid: string) => {
      setInspectedUserUid(uid);
      setSelectedChatId(null);
      void loadChatsForUser(uid, true);
    },
    [loadChatsForUser]
  );

  const openUserInspectorByEmail = useCallback(
    (email: string, preferredUid?: string) => {
      if (preferredUid) {
        const byUid = registeredUsersList.find((u) => u.uid === preferredUid);
        if (byUid) {
          openUserInspectorByUid(byUid.uid);
          return;
        }
      }
      const normalized = email.toLowerCase().trim();
      const matched = registeredUsersList.find(
        (u) => u.email.toLowerCase().trim() === normalized
      );
      if (matched) {
        openUserInspectorByUid(matched.uid);
      } else if (preferredUid) {
        openUserInspectorByUid(preferredUid);
      }
    },
    [registeredUsersList, openUserInspectorByUid]
  );

  const pendingCount = useMemo(
    () => subscriptionRequests.filter((r) => r.status === 'pending').length,
    [subscriptionRequests]
  );

  const activeSubscribers = useMemo(
    () => proUsersList.filter((u) => u.status === 'active'),
    [proUsersList]
  );

  const moderationStats = useMemo(() => {
    let warned = 0;
    let suspended = 0;
    for (const u of registeredUsersList) {
      if (u.moderationStatus === 'warned') warned += 1;
      if (u.moderationStatus === 'suspended') suspended += 1;
    }
    return { warned, suspended };
  }, [registeredUsersList]);

  const estimatedMonthlyRevenue = useMemo(() => {
    return activeSubscribers.reduce((sum, sub) => {
      const p = getPlanById(sub.plan || 'pro');
      return sum + (p?.priceFcfa || 0);
    }, 0);
  }, [activeSubscribers]);

  const proEmailMap = useMemo(() => {
    const map = new Map<string, ProUserRecord>();
    for (const p of proUsersList) {
      map.set(p.email.toLowerCase().trim(), p);
    }
    return map;
  }, [proUsersList]);

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return subscriptionRequests.filter((req) => {
      if (requestFilter !== 'all' && req.status !== requestFilter) return false;
      if (!q) return true;
      return (
        req.fullName.toLowerCase().includes(q) ||
        req.email.toLowerCase().includes(q) ||
        req.phone.toLowerCase().includes(q) ||
        (req.notes || '').toLowerCase().includes(q)
      );
    });
  }, [subscriptionRequests, requestFilter, searchTerm]);

  const filteredSubscribers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return proUsersList.filter((p) => {
      if (!q) return true;
      return (
        p.email.toLowerCase().includes(q) ||
        (p.fullName || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q)
      );
    });
  }, [proUsersList, searchTerm]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registeredUsersList.filter((u) => {
      const matchedPro = proEmailMap.get(u.email.toLowerCase().trim());
      const isPaid = matchedPro?.status === 'active';
      const mod = u.moderationStatus || 'active';

      if (userFilter === 'paid' && !isPaid) return false;
      if (userFilter === 'free' && isPaid) return false;
      if (userFilter === 'warned' && mod !== 'warned') return false;
      if (userFilter === 'suspended' && mod !== 'suspended') return false;

      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [registeredUsersList, proEmailMap, userFilter, searchTerm]);

  const inspectedChats = useMemo(
    () => (inspectedUserUid ? chatsByUid[inspectedUserUid] || [] : []),
    [inspectedUserUid, chatsByUid]
  );

  const chatComplianceById = useMemo(() => {
    const map: Record<string, ChatComplianceSummary> = {};
    for (const chat of inspectedChats) {
      map[chat.id] = scanChatCompliance(chat, customKeywords, language);
    }
    return map;
  }, [inspectedChats, customKeywords, language]);

  const inspectorComplianceTotals = useMemo(() => {
    let totalMessages = 0;
    let flaggedChats = 0;
    let totalFlags = 0;
    for (const chat of inspectedChats) {
      totalMessages += Array.isArray(chat.messages) ? chat.messages.length : 0;
      const summary = chatComplianceById[chat.id];
      if (summary && summary.totalFlags > 0) {
        flaggedChats += 1;
        totalFlags += summary.totalFlags;
      }
    }
    return { totalMessages, flaggedChats, totalFlags };
  }, [inspectedChats, chatComplianceById]);

  const filteredInspectedChats = useMemo(() => {
    const q = chatSearchTerm.trim().toLowerCase();
    return inspectedChats.filter((chat) => {
      const summary = chatComplianceById[chat.id];
      if (flaggedChatsOnly && (!summary || summary.totalFlags === 0)) return false;
      if (!q) return true;
      const titleMatch = (chat.title || '').toLowerCase().includes(q);
      const msgMatch = (chat.messages || []).some((m) =>
        (m.content || '').toLowerCase().includes(q)
      );
      return titleMatch || msgMatch;
    });
  }, [inspectedChats, chatComplianceById, flaggedChatsOnly, chatSearchTerm]);

  const selectedChat = useMemo(
    () => inspectedChats.find((c) => c.id === selectedChatId) || null,
    [inspectedChats, selectedChatId]
  );

  const selectedChatCompliance = selectedChat ? chatComplianceById[selectedChat.id] : undefined;

  const displayedMessages = useMemo(() => {
    if (!selectedChat) return [];
    const q = messageSearchTerm.trim().toLowerCase();
    const list = Array.isArray(selectedChat.messages) ? selectedChat.messages : [];
    if (!q) return list;
    return list.filter((m) => (m.content || '').toLowerCase().includes(q));
  }, [selectedChat, messageSearchTerm]);

  const paymentLabel = (method?: string) => {
    switch (method) {
      case 'chariow':
      case 'saspay':
        return isFr ? 'Paiement en ligne' : 'Online payment';
      case 'orange_money':
        return 'Orange Money';
      case 'mtn_momo':
        return 'MTN MoMo';
      case 'card':
        return isFr ? 'Carte / Virement' : 'Card / Transfer';
      case 'whatsapp':
        return 'WhatsApp Direct';
      default:
        return isFr ? 'Non précisé' : 'Unspecified';
    }
  };

  const formatDate = (ts?: number) => {
    if (!ts) return '—';
    return new Date(ts).toLocaleString(isFr ? 'fr-FR' : 'en-US', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  };

  const formatPhoneWhatsApp = (phone: string) => phone.replace(/[^\d]/g, '');

  const getInitials = (name?: string, email?: string) => {
    const base = (name || email || 'U').trim();
    const parts = base.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return base.slice(0, 2).toUpperCase();
  };

  const handleCopyText = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(msgId);
      setTimeout(() => {
        setCopiedMessageId((curr) => (curr === msgId ? null : curr));
      }, 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleExportUserAudit = () => {
    if (!inspectedUser) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      user: inspectedUser,
      complianceSummary: inspectorComplianceTotals,
      conversations: inspectedChats.map((chat) => ({
        id: chat.id,
        title: chat.title,
        createdAt: chat.createdAt,
        updatedAt: chat.updatedAt,
        complianceFlags: chatComplianceById[chat.id] || null,
        messages: (chat.messages || []).map((m) => ({
          id: m.id,
          role: m.role,
          timestamp: m.timestamp,
          content: m.content,
          attachments: (m.attachments || []).map((a) => ({
            name: a.name,
            type: a.type,
            size: a.size,
          })),
        })),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tchoumi-audit-${inspectedUser.email.replace(/[^a-z0-9]/gi, '_')}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDeleteChatConfirmed = async (uid: string, chatId: string) => {
    await onDeleteUserChat(uid, chatId);
    setChatsByUid((prev) => {
      const next = (prev[uid] || []).filter((c) => c.id !== chatId);
      setSelectedChatId((curr) => (curr === chatId ? next[0]?.id || null : curr));
      return { ...prev, [uid]: next };
    });
    setConfirmDeleteChatId(null);
  };

  const handleAddCustomKeyword = () => {
    const cleaned = newKeywordInput.trim().toLowerCase();
    if (cleaned.length < 2) return;
    const updated = saveCustomModerationKeywords([...customKeywords, cleaned]);
    setCustomKeywords(updated);
    setNewKeywordInput('');
  };

  const handleRemoveCustomKeyword = (kw: string) => {
    const updated = saveCustomModerationKeywords(customKeywords.filter((item) => item !== kw));
    setCustomKeywords(updated);
  };

  const moderationLabel = (status?: ModerationStatus) => {
    if (status === 'suspended') return isFr ? 'Suspendu' : 'Suspended';
    if (status === 'warned') return isFr ? 'Averti' : 'Warned';
    return isFr ? 'Actif' : 'Active';
  };

  const moderationColor = (status?: ModerationStatus) => {
    if (status === 'suspended') return 'text-red-400';
    if (status === 'warned') return 'text-amber-400';
    return 'text-emerald-400';
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 bg-[#090a0e] text-neutral-100 overflow-y-auto rounded-none"
        >
          {/* Top Navigation Bar */}
          <header className="sticky top-0 z-20 bg-[#090a0e]/95 backdrop-blur-sm border-b border-white/10 rounded-none">
            <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 text-sm min-w-0">
                <span className="font-semibold text-white whitespace-nowrap shrink-0">
                  Tchoumi IA
                </span>
                <span className="text-neutral-600 shrink-0" aria-hidden="true">
                  /
                </span>
                <button
                  type="button"
                  onClick={() => setInspectedUserUid(null)}
                  className={cn(
                    'truncate transition-colors cursor-pointer',
                    inspectedUser
                      ? 'text-neutral-400 hover:text-white'
                      : 'text-neutral-200 font-medium'
                  )}
                >
                  {isFr ? 'Console Fondateur' : 'Founder Console'}
                </button>
                {inspectedUser && (
                  <>
                    <span className="text-neutral-600 shrink-0" aria-hidden="true">
                      /
                    </span>
                    <span className="text-white font-mono text-xs truncate">
                      {inspectedUser.email}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {inspectedUser && (
                  <button
                    type="button"
                    onClick={() => setInspectedUserUid(null)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/15 bg-[#0f1117] hover:bg-white/[0.06] text-xs font-medium text-neutral-200 transition-colors cursor-pointer rounded-none whitespace-nowrap"
                  >
                    <ArrowLeft size={14} />
                    <span>{isFr ? 'Liste utilisateurs' : 'All users'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-2 px-4 py-2 border border-white/15 bg-transparent hover:bg-white/[0.06] text-xs font-medium text-neutral-200 transition-colors cursor-pointer rounded-none whitespace-nowrap shrink-0"
                >
                  <X size={14} />
                  <span>{isFr ? 'Fermer' : 'Close'}</span>
                </button>
              </div>
            </div>
          </header>

          {/* Main Full-Page Workspace */}
          <main className="max-w-7xl mx-auto px-4 sm:px-8 py-7 sm:py-9 space-y-7">
            {actionMessage && (
              <div className="px-4 py-3 border border-emerald-500/40 bg-emerald-500/10 text-xs font-medium text-emerald-200 flex items-center gap-2.5 rounded-none">
                <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                <span>{actionMessage}</span>
              </div>
            )}

            {/* ============================================================== */}
            {/* INSPECTOR VIEW: Selected User Profile, Moderation & Chats       */}
            {/* ============================================================== */}
            {inspectedUser ? (
              <div className="space-y-6">
                {/* User Identity, Plan & Moderation Controls */}
                <section className="border border-white/12 bg-[#0f1117] rounded-none">
                  <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Left: Identity & Subscription */}
                    <div className="lg:col-span-6 space-y-4">
                      <div className="flex items-start gap-4">
                        <div className="w-12 h-12 shrink-0 bg-[#171a24] border border-white/15 flex items-center justify-center text-sm font-semibold text-white overflow-hidden">
                          {inspectedUser.photoURL ? (
                            <img
                              src={inspectedUser.photoURL}
                              alt={inspectedUser.displayName || inspectedUser.email}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span>{getInitials(inspectedUser.displayName, inspectedUser.email)}</span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="text-lg font-semibold text-white truncate">
                              {inspectedUser.displayName || inspectedUser.email.split('@')[0]}
                            </h1>
                            <span
                              className={cn(
                                'text-xs font-semibold',
                                moderationColor(inspectedUser.moderationStatus)
                              )}
                            >
                              · {moderationLabel(inspectedUser.moderationStatus)}
                            </span>
                          </div>
                          <p className="text-xs font-mono text-neutral-300 truncate">
                            {inspectedUser.email}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-400 tabular-nums pt-0.5">
                            <span className="font-mono text-[11px] text-neutral-500">
                              UID: {inspectedUser.uid}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {isFr ? 'Dernière connexion' : 'Last login'}:{' '}
                              {formatDate(inspectedUser.lastLoginMs)}
                            </span>
                            {inspectedUser.workspaceLinked && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-sky-400">Workspace Google lié</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Plan Control + Audit Actions */}
                      <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                        {(() => {
                          const matchedPro = proEmailMap.get(
                            inspectedUser.email.toLowerCase().trim()
                          );
                          const currentPlan =
                            matchedPro?.status === 'active'
                              ? matchedPro.plan || 'pro'
                              : 'free';

                          return (
                            <>
                              <label className="text-xs text-neutral-400">
                                {isFr ? 'Formule :' : 'Plan:'}
                              </label>
                              <select
                                value={currentPlan}
                                disabled={isSaving}
                                onChange={(e) => {
                                  const nextPlan = e.target.value as
                                    | 'free'
                                    | 'plus'
                                    | 'pro'
                                    | 'ultra';
                                  if (nextPlan === 'free') {
                                    void onDeactivatePro(inspectedUser.email);
                                  } else {
                                    void onActivatePlan(
                                      inspectedUser.email,
                                      nextPlan,
                                      undefined,
                                      { fullName: inspectedUser.displayName }
                                    );
                                  }
                                }}
                                className="px-3 py-1.5 bg-[#090a0e] border border-white/15 focus:border-white text-xs font-medium text-white outline-none cursor-pointer rounded-none"
                              >
                                <option value="free">Free</option>
                                <option value="plus">Plus</option>
                                <option value="pro">Pro</option>
                                <option value="ultra">Ultra</option>
                              </select>
                            </>
                          );
                        })()}

                        <button
                          type="button"
                          onClick={() => void loadChatsForUser(inspectedUser.uid, true)}
                          disabled={isLoadingChats}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/15 bg-transparent hover:bg-white/[0.06] text-xs font-medium text-neutral-200 transition-colors cursor-pointer rounded-none disabled:opacity-50"
                        >
                          <RefreshCw
                            size={13}
                            className={cn(isLoadingChats && 'animate-spin')}
                          />
                          <span>{isFr ? 'Actualiser chats' : 'Refresh chats'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportUserAudit}
                          disabled={inspectedChats.length === 0}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-white/15 bg-transparent hover:bg-white/[0.06] text-xs font-medium text-neutral-200 transition-colors cursor-pointer rounded-none disabled:opacity-40"
                        >
                          <Download size={13} />
                          <span>{isFr ? 'Exporter audit JSON' : 'Export audit JSON'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Right: Rule Compliance & Account Moderation */}
                    <div className="lg:col-span-6 lg:border-l lg:border-white/10 lg:pl-6 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-neutral-200">
                          {isFr
                            ? 'Contrôle & Modération du compte'
                            : 'Account Compliance & Moderation'}
                        </span>
                        {inspectedUser.moderatedAt && (
                          <span className="text-[11px] text-neutral-500 tabular-nums">
                            {formatDate(inspectedUser.moderatedAt)}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDraftModerationStatus('active')}
                          className={cn(
                            'px-3 py-2 border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer rounded-none',
                            draftModerationStatus === 'active'
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : 'bg-[#090a0e] border-white/12 text-neutral-400 hover:text-neutral-200'
                          )}
                        >
                          <ShieldCheck size={13} />
                          <span>{isFr ? 'Actif' : 'Active'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftModerationStatus('warned')}
                          className={cn(
                            'px-3 py-2 border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer rounded-none',
                            draftModerationStatus === 'warned'
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-[#090a0e] border-white/12 text-neutral-400 hover:text-neutral-200'
                          )}
                        >
                          <AlertTriangle size={13} />
                          <span>{isFr ? 'Avertir' : 'Warn'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftModerationStatus('suspended')}
                          className={cn(
                            'px-3 py-2 border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer rounded-none',
                            draftModerationStatus === 'suspended'
                              ? 'bg-red-500/20 border-red-400 text-red-200'
                              : 'bg-[#090a0e] border-white/12 text-neutral-400 hover:text-neutral-200'
                          )}
                        >
                          <Ban size={13} />
                          <span>{isFr ? 'Suspendre' : 'Suspend'}</span>
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={draftModerationReason}
                          onChange={(e) => setDraftModerationReason(e.target.value)}
                          placeholder={
                            isFr
                              ? 'Motif ou rappel de règle (visible par l’utilisateur si averti/suspendu)...'
                              : 'Rule note or reason (shown to user if warned/suspended)...'
                          }
                          className="flex-1 px-3 py-2 bg-[#090a0e] border border-white/15 focus:border-white text-xs text-white placeholder-neutral-500 outline-none rounded-none"
                        />
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() =>
                            void onModerateUser(
                              inspectedUser.uid,
                              draftModerationStatus,
                              draftModerationReason,
                              inspectedUser.email
                            )
                          }
                          className="px-4 py-2 bg-white hover:bg-neutral-200 disabled:opacity-50 text-black text-xs font-semibold transition-colors cursor-pointer shrink-0 rounded-none whitespace-nowrap"
                        >
                          {isFr ? 'Appliquer' : 'Apply'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Compliance Telemetry Bar */}
                  <div className="px-5 sm:px-6 py-3 border-t border-white/10 bg-[#0b0d13] flex flex-wrap items-center justify-between gap-3 text-xs tabular-nums">
                    <div className="flex flex-wrap items-center gap-3 text-neutral-300">
                      <span>
                        <strong className="text-white">{inspectedChats.length}</strong>{' '}
                        {isFr ? 'conversations' : 'conversations'}
                      </span>
                      <span className="text-neutral-600" aria-hidden="true">
                        ·
                      </span>
                      <span>
                        <strong className="text-white">
                          {inspectorComplianceTotals.totalMessages}
                        </strong>{' '}
                        {isFr ? 'messages inspectés' : 'messages inspected'}
                      </span>
                      <span className="text-neutral-600" aria-hidden="true">
                        ·
                      </span>
                      {inspectorComplianceTotals.totalFlags > 0 ? (
                        <span className="text-red-400 font-medium inline-flex items-center gap-1.5">
                          <ShieldAlert size={13} />
                          <span>
                            {inspectorComplianceTotals.flaggedChats}{' '}
                            {isFr ? 'conversation(s) signalée(s)' : 'flagged conversation(s)'} (
                            {inspectorComplianceTotals.totalFlags}{' '}
                            {isFr ? 'alerte(s)' : 'flag(s)'})
                          </span>
                        </span>
                      ) : (
                        <span className="text-emerald-400 inline-flex items-center gap-1.5">
                          <ShieldCheck size={13} />
                          <span>
                            {isFr
                              ? 'Aucune violation automatique détectée'
                              : 'No automatic policy flags detected'}
                          </span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab('rules')}
                      className="text-xs text-neutral-400 hover:text-white underline underline-offset-4 cursor-pointer"
                    >
                      {isFr ? 'Configurer les règles' : 'Configure rules'}
                    </button>
                  </div>
                </section>

                {/* Error Notice if Chat Fetch Failed */}
                {chatFetchError && (
                  <div className="p-4 border border-red-500/40 bg-red-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200 rounded-none">
                    <div className="flex items-center gap-2.5">
                      <ShieldAlert size={15} className="text-red-400 shrink-0" />
                      <span>{chatFetchError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadChatsForUser(inspectedUser.uid, true)}
                      className="px-3 py-1.5 border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-white font-medium cursor-pointer shrink-0 rounded-none"
                    >
                      {isFr ? 'Réessayer' : 'Retry'}
                    </button>
                  </div>
                )}

                {/* 2-Pane Split: Left Conversations List | Right Chat Transcript */}
                <section className="grid grid-cols-1 lg:grid-cols-12 border border-white/12 bg-[#0f1117] min-h-[540px] rounded-none">
                  {/* Left Pane: Conversations */}
                  <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-white/10 flex flex-col">
                    <div className="p-3.5 border-b border-white/10 space-y-2.5 bg-[#0b0d13]">
                      <div className="relative">
                        <Search
                          size={13}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
                        />
                        <input
                          type="text"
                          value={chatSearchTerm}
                          onChange={(e) => setChatSearchTerm(e.target.value)}
                          placeholder={
                            isFr
                              ? 'Rechercher dans les chats...'
                              : 'Search conversations...'
                          }
                          className="w-full pl-8 pr-3 py-1.5 bg-[#090a0e] border border-white/12 focus:border-white text-xs text-white placeholder-neutral-500 outline-none rounded-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-neutral-400 tabular-nums">
                          {filteredInspectedChats.length}{' '}
                          {isFr ? 'affichée(s)' : 'shown'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFlaggedChatsOnly((prev) => !prev)}
                          className={cn(
                            'px-2.5 py-1 border text-[11px] font-medium transition-colors cursor-pointer rounded-none inline-flex items-center gap-1',
                            flaggedChatsOnly
                              ? 'bg-red-500/20 border-red-400 text-red-200'
                              : 'bg-transparent border-white/12 text-neutral-400 hover:text-neutral-200'
                          )}
                        >
                          <ShieldAlert size={11} />
                          <span>
                            {isFr ? 'Alertes uniquement' : 'Flagged only'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-y-auto max-h-[600px] divide-y divide-white/8">
                      {isLoadingChats ? (
                        <div className="p-4 space-y-3">
                          {[0, 1, 2, 3].map((i) => (
                            <div
                              key={i}
                              className="h-14 bg-white/[0.04] animate-pulse border border-white/5"
                            />
                          ))}
                        </div>
                      ) : filteredInspectedChats.length === 0 ? (
                        <div className="p-8 text-center space-y-1.5">
                          <MessageSquare size={20} className="text-neutral-600 mx-auto" />
                          <p className="text-xs font-medium text-neutral-300">
                            {isFr
                              ? 'Aucune conversation trouvée.'
                              : 'No conversations found.'}
                          </p>
                          <p className="text-[11px] text-neutral-500">
                            {flaggedChatsOnly
                              ? isFr
                                ? 'Aucune conversation signalée par vos règles.'
                                : 'No conversations flagged by your rules.'
                              : isFr
                                ? "Cet utilisateur n'a pas encore de chat enregistré dans le cloud."
                                : 'This user has no cloud-saved chats yet.'}
                          </p>
                        </div>
                      ) : (
                        filteredInspectedChats.map((chat) => {
                          const compliance = chatComplianceById[chat.id];
                          const isSelected = chat.id === selectedChatId;
                          const msgCount = Array.isArray(chat.messages) ? chat.messages.length : 0;
                          return (
                            <button
                              key={chat.id}
                              type="button"
                              onClick={() => {
                                setSelectedChatId(chat.id);
                                setConfirmDeleteChatId(null);
                              }}
                              className={cn(
                                'w-full text-left p-3.5 transition-colors cursor-pointer flex items-start justify-between gap-2.5',
                                isSelected
                                  ? 'bg-white/[0.08] text-white'
                                  : 'hover:bg-white/[0.04] text-neutral-300'
                              )}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="text-xs font-medium text-white truncate">
                                  {chat.title?.trim() ||
                                    (isFr ? 'Conversation sans titre' : 'Untitled chat')}
                                </p>
                                <div className="flex items-center gap-2 text-[11px] text-neutral-400 tabular-nums">
                                  <span>{msgCount} msg</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatDate(chat.updatedAt || chat.createdAt)}</span>
                                </div>
                                {compliance && compliance.totalFlags > 0 && (
                                  <div className="text-[11px] font-medium text-red-400 flex items-center gap-1 pt-0.5">
                                    <ShieldAlert size={11} className="shrink-0" />
                                    <span className="truncate">
                                      {compliance.totalFlags}{' '}
                                      {isFr ? 'alerte(s)' : 'flag(s)'} ·{' '}
                                      {compliance.categories.join(', ')}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <ChevronRight
                                size={14}
                                className={cn(
                                  'shrink-0 mt-0.5',
                                  isSelected ? 'text-white' : 'text-neutral-600'
                                )}
                              />
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Right Pane: Chat Messages Transcript */}
                  <div className="lg:col-span-8 flex flex-col">
                    {!selectedChat ? (
                      <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-2">
                        <Eye size={22} className="text-neutral-600" />
                        <p className="text-sm font-medium text-neutral-300">
                          {isFr
                            ? 'Sélectionnez une conversation à consulter'
                            : 'Select a conversation to inspect'}
                        </p>
                        <p className="text-xs text-neutral-500 max-w-md">
                          {isFr
                            ? 'Tous les messages, pièces jointes et alertes de conformité apparaîtront ici.'
                            : 'All messages, attachments, and rule compliance alerts will appear here.'}
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Chat Header & Actions */}
                        <div className="p-4 border-b border-white/10 bg-[#0b0d13] space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <h2 className="text-sm font-semibold text-white truncate">
                                {selectedChat.title?.trim() ||
                                  (isFr ? 'Conversation sans titre' : 'Untitled chat')}
                              </h2>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-neutral-400 tabular-nums">
                                <span className="font-mono text-neutral-500">
                                  ID: {selectedChat.id}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {isFr ? 'Créé le' : 'Created'}{' '}
                                  {formatDate(selectedChat.createdAt)}
                                </span>
                                {selectedChat.updatedAt && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {isFr ? 'Mis à jour' : 'Updated'}{' '}
                                      {formatDate(selectedChat.updatedAt)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {confirmDeleteChatId === selectedChat.id ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      void handleDeleteChatConfirmed(
                                        inspectedUser.uid,
                                        selectedChat.id
                                      )
                                    }
                                    className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors cursor-pointer rounded-none"
                                  >
                                    {isFr ? 'Confirmer' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteChatId(null)}
                                    className="px-3 py-1.5 border border-white/15 bg-transparent hover:bg-white/[0.06] text-neutral-300 text-xs cursor-pointer rounded-none"
                                  >
                                    {isFr ? 'Annuler' : 'Cancel'}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteChatId(selectedChat.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-medium transition-colors cursor-pointer rounded-none"
                                >
                                  <Trash2 size={13} />
                                  <span>{isFr ? 'Supprimer ce chat' : 'Delete chat'}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="relative">
                            <Search
                              size={13}
                              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
                            />
                            <input
                              type="text"
                              value={messageSearchTerm}
                              onChange={(e) => setMessageSearchTerm(e.target.value)}
                              placeholder={
                                isFr
                                  ? 'Filtrer les messages de cette conversation...'
                                  : 'Filter messages inside this conversation...'
                              }
                              className="w-full pl-8 pr-3 py-1.5 bg-[#090a0e] border border-white/12 focus:border-white text-xs text-white placeholder-neutral-500 outline-none rounded-none"
                            />
                          </div>
                        </div>

                        {/* Transcript Body */}
                        <div className="flex-1 overflow-y-auto max-h-[560px] divide-y divide-white/8">
                          {displayedMessages.length === 0 ? (
                            <div className="p-10 text-center text-xs text-neutral-500">
                              {isFr
                                ? 'Aucun message dans cette conversation.'
                                : 'No messages in this conversation.'}
                            </div>
                          ) : (
                            displayedMessages.map((msg, idx) => {
                              const isUserMsg = msg.role === 'user';
                              const msgFlags =
                                selectedChatCompliance?.flaggedMessageIds?.[msg.id] || [];
                              const hasFlags = msgFlags.length > 0;
                              const showThoughts = !!expandedThoughts[msg.id];

                              return (
                                <div
                                  key={msg.id || idx}
                                  className={cn(
                                    'p-4 sm:p-5 space-y-2.5',
                                    hasFlags
                                      ? 'bg-red-500/[0.06]'
                                      : isUserMsg
                                        ? 'bg-[#12151e]'
                                        : 'bg-[#0f1117]'
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={cn(
                                          'font-semibold',
                                          isUserMsg ? 'text-sky-300' : 'text-neutral-200'
                                        )}
                                      >
                                        {isUserMsg
                                          ? inspectedUser.displayName ||
                                            (isFr ? 'Utilisateur' : 'User')
                                          : 'Tchoumi IA'}
                                      </span>
                                      <span className="text-neutral-600" aria-hidden="true">
                                        ·
                                      </span>
                                      <span className="text-neutral-500 tabular-nums">
                                        {formatDate(msg.timestamp)}
                                      </span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyText(msg.id || String(idx), msg.content || '')
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 border border-white/10 hover:border-white/25 text-[11px] text-neutral-400 hover:text-white transition-colors cursor-pointer rounded-none"
                                    >
                                      {copiedMessageId === (msg.id || String(idx)) ? (
                                        <>
                                          <Check size={11} className="text-emerald-400" />
                                          <span>{isFr ? 'Copié' : 'Copied'}</span>
                                        </>
                                      ) : (
                                        <>
                                          <Copy size={11} />
                                          <span>{isFr ? 'Copier' : 'Copy'}</span>
                                        </>
                                      )}
                                    </button>
                                  </div>

                                  {hasFlags && (
                                    <div className="px-3 py-2 border border-red-500/40 bg-red-500/10 text-xs text-red-200 space-y-0.5 rounded-none">
                                      <div className="font-semibold flex items-center gap-1.5 text-red-300">
                                        <ShieldAlert size={13} />
                                        <span>
                                          {isFr
                                            ? 'Alerte de conformité aux règles'
                                            : 'Policy Compliance Alert'}
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-red-200/90">
                                        {msgFlags
                                          .map(
                                            (f) =>
                                              `${f.label} (${f.matchedTerms.join(', ')})`
                                          )
                                          .join(' · ')}
                                      </div>
                                    </div>
                                  )}

                                  <div className="text-xs sm:text-[13px] text-neutral-100 leading-relaxed whitespace-pre-wrap break-words font-sans">
                                    {msg.content || (
                                      <span className="text-neutral-500 italic">
                                        {isFr ? '(Message vide)' : '(Empty message)'}
                                      </span>
                                    )}
                                  </div>

                                  {msg.imageUrl && (
                                    <div className="pt-1">
                                      <img
                                        src={msg.imageUrl}
                                        alt="Generated media"
                                        referrerPolicy="no-referrer"
                                        className="max-w-xs max-h-56 object-contain border border-white/12 bg-black"
                                      />
                                    </div>
                                  )}

                                  {msg.attachments && msg.attachments.length > 0 && (
                                    <div className="pt-1 flex flex-wrap gap-2">
                                      {msg.attachments.map((att, aIdx) => (
                                        <div
                                          key={aIdx}
                                          className="border border-white/12 bg-[#090a0e] px-2.5 py-1.5 text-[11px] text-neutral-300 flex items-center gap-2"
                                        >
                                          <Paperclip size={11} className="text-neutral-400" />
                                          <span className="truncate max-w-[180px]">{att.name}</span>
                                          <span className="text-neutral-500 tabular-nums">
                                            ({Math.max(1, Math.round((att.size || 0) / 1024))} Ko)
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {msg.thoughts && msg.thoughts.trim() && (
                                    <div className="pt-1">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedThoughts((prev) => ({
                                            ...prev,
                                            [msg.id]: !prev[msg.id],
                                          }))
                                        }
                                        className="text-[11px] text-neutral-400 hover:text-neutral-200 underline underline-offset-4 cursor-pointer"
                                      >
                                        {showThoughts
                                          ? isFr
                                            ? 'Masquer le raisonnement'
                                            : 'Hide reasoning'
                                          : isFr
                                            ? 'Afficher le raisonnement'
                                            : 'Show reasoning'}
                                      </button>
                                      {showThoughts && (
                                        <div className="mt-2 p-3 border border-white/10 bg-[#090a0e] text-[11px] text-neutral-400 whitespace-pre-wrap break-words font-mono">
                                          {msg.thoughts}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </section>
              </div>
            ) : (
              /* ============================================================== */
              /* OVERVIEW MODE: KPIs + Users / Requests / Subscribers / Rules    */
              /* ============================================================== */
              <>
                {/* Page Header */}
                <div className="border-b border-white/10 pb-5">
                  <p className="text-xs text-neutral-400 mb-1.5">
                    {isFr
                      ? 'Console Fondateur · Supervision des utilisateurs, conversations et abonnements'
                      : 'Founder Console · User supervision, conversation audit, and subscriptions'}
                  </p>
                  <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                    {isFr ? 'Administration Tchoumi IA' : 'Tchoumi AI Administration'}
                  </h1>
                  <p className="text-sm text-neutral-400 mt-1.5 max-w-2xl">
                    {isFr
                      ? 'Cliquez sur un utilisateur pour consulter ses conversations, vérifier le respect de vos règles et gérer son statut ou son abonnement.'
                      : 'Click any user to inspect their conversations, verify rule compliance, and manage their status or subscription.'}
                  </p>
                </div>

                {/* 4-Column KPI Strip */}
                <section className="grid grid-cols-2 lg:grid-cols-4 border border-white/12 bg-[#0f1117] divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-none">
                  <div className="p-5">
                    <div className="text-xs text-neutral-400">
                      {isFr ? 'Utilisateurs inscrits' : 'Registered users'}
                    </div>
                    <div className="text-2xl font-semibold text-white mt-2 tabular-nums">
                      {registeredUsersList.length}
                    </div>
                    {(moderationStats.warned > 0 || moderationStats.suspended > 0) && (
                      <div className="text-[11px] text-neutral-400 mt-1 tabular-nums">
                        {moderationStats.warned} {isFr ? 'avertis' : 'warned'} ·{' '}
                        {moderationStats.suspended} {isFr ? 'suspendus' : 'suspended'}
                      </div>
                    )}
                  </div>

                  <div className="p-5">
                    <div className="text-xs text-neutral-400">
                      {isFr ? 'Demandes en attente' : 'Pending requests'}
                    </div>
                    <div className="text-2xl font-semibold text-white mt-2 tabular-nums">
                      {pendingCount}
                    </div>
                  </div>

                  <div className="p-5">
                    <div className="text-xs text-neutral-400">
                      {isFr ? 'Abonnés actifs' : 'Active subscribers'}
                    </div>
                    <div className="text-2xl font-semibold text-white mt-2 tabular-nums">
                      {activeSubscribers.length}
                    </div>
                  </div>

                  <div className="p-5">
                    <div className="text-xs text-neutral-400">
                      {isFr ? 'Revenu mensuel estimé' : 'Estimated MRR'}
                    </div>
                    <div className="text-2xl font-semibold text-white mt-2 tabular-nums truncate">
                      {estimatedMonthlyRevenue.toLocaleString(isFr ? 'fr-FR' : 'en-US')} FCFA
                    </div>
                  </div>
                </section>

                {/* Navigation Tabs + Search */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className={cn(
                        'px-4 py-2 border text-xs font-medium transition-colors cursor-pointer rounded-none whitespace-nowrap',
                        activeTab === 'users'
                          ? 'bg-white text-black border-white'
                          : 'bg-[#0f1117] text-neutral-300 border-white/12 hover:border-white/30'
                      )}
                    >
                      {isFr ? 'Utilisateurs & Chats' : 'Users & Chats'} (
                      {registeredUsersList.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('requests')}
                      className={cn(
                        'px-4 py-2 border text-xs font-medium transition-colors cursor-pointer rounded-none whitespace-nowrap',
                        activeTab === 'requests'
                          ? 'bg-white text-black border-white'
                          : 'bg-[#0f1117] text-neutral-300 border-white/12 hover:border-white/30'
                      )}
                    >
                      {isFr ? 'Demandes' : 'Requests'} ({subscriptionRequests.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('subscribers')}
                      className={cn(
                        'px-4 py-2 border text-xs font-medium transition-colors cursor-pointer rounded-none whitespace-nowrap',
                        activeTab === 'subscribers'
                          ? 'bg-white text-black border-white'
                          : 'bg-[#0f1117] text-neutral-300 border-white/12 hover:border-white/30'
                      )}
                    >
                      {isFr ? 'Abonnés' : 'Subscribers'} ({proUsersList.length})
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('rules')}
                      className={cn(
                        'px-4 py-2 border text-xs font-medium transition-colors cursor-pointer rounded-none whitespace-nowrap inline-flex items-center gap-1.5',
                        activeTab === 'rules'
                          ? 'bg-white text-black border-white'
                          : 'bg-[#0f1117] text-neutral-300 border-white/12 hover:border-white/30'
                      )}
                    >
                      <Sliders size={13} />
                      <span>{isFr ? 'Règles & Conformité' : 'Rules & Policy'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveTab('manual')}
                      className={cn(
                        'px-4 py-2 border text-xs font-medium transition-colors cursor-pointer rounded-none whitespace-nowrap',
                        activeTab === 'manual'
                          ? 'bg-white text-black border-white'
                          : 'bg-[#0f1117] text-neutral-300 border-white/12 hover:border-white/30'
                      )}
                    >
                      {isFr ? 'Activation manuelle' : 'Manual activation'}
                    </button>
                  </div>

                  {activeTab !== 'manual' && activeTab !== 'rules' && (
                    <div className="relative lg:w-80">
                      <Search
                        size={14}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-500"
                      />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder={
                          isFr
                            ? 'Rechercher nom, e-mail, UID...'
                            : 'Search name, email, UID...'
                        }
                        className="w-full pl-9 pr-3.5 py-2 bg-[#0f1117] border border-white/15 focus:border-white text-xs text-white placeholder-neutral-500 outline-none transition-colors rounded-none"
                      />
                    </div>
                  )}
                </div>

                {/* TAB 1: Signed-in Google Users (Clickable -> User & Chat Inspector) */}
                {activeTab === 'users' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {([
                        { id: 'all', label: isFr ? 'Tous' : 'All' },
                        { id: 'paid', label: isFr ? 'Abonnés payants' : 'Paid plans' },
                        { id: 'free', label: isFr ? 'Gratuits' : 'Free' },
                        {
                          id: 'warned',
                          label: isFr
                            ? `Avertis (${moderationStats.warned})`
                            : `Warned (${moderationStats.warned})`,
                        },
                        {
                          id: 'suspended',
                          label: isFr
                            ? `Suspendus (${moderationStats.suspended})`
                            : `Suspended (${moderationStats.suspended})`,
                        },
                      ] as const).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setUserFilter(f.id)}
                          className={cn(
                            'px-3.5 py-1.5 border text-xs font-medium transition-colors cursor-pointer rounded-none',
                            userFilter === f.id
                              ? 'bg-white/[0.1] border-white text-white'
                              : 'bg-transparent border-white/12 text-neutral-400 hover:text-neutral-200 hover:border-white/25'
                          )}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="border border-white/12 bg-[#0f1117] divide-y divide-white/10 rounded-none">
                      {filteredUsers.length === 0 ? (
                        <p className="text-xs text-neutral-500 p-10 text-center">
                          {isFr ? 'Aucun utilisateur trouvé.' : 'No users found.'}
                        </p>
                      ) : (
                        filteredUsers.map((regUser) => {
                          const matchedPro = proEmailMap.get(
                            regUser.email.toLowerCase().trim()
                          );
                          const isPaid = matchedPro?.status === 'active';
                          const planLabel = isPaid ? matchedPro?.plan || 'pro' : 'Free';

                          return (
                            <div
                              key={regUser.uid}
                              onClick={() => openUserInspectorByUid(regUser.uid)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openUserInspectorByUid(regUser.uid);
                                }
                              }}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 text-xs hover:bg-white/[0.04] transition-colors cursor-pointer group"
                            >
                              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                <div className="w-9 h-9 shrink-0 bg-[#171a24] border border-white/12 flex items-center justify-center text-xs font-semibold text-white overflow-hidden">
                                  {regUser.photoURL ? (
                                    <img
                                      src={regUser.photoURL}
                                      alt={regUser.displayName || regUser.email}
                                      className="w-full h-full object-cover"
                                      referrerPolicy="no-referrer"
                                    />
                                  ) : (
                                    <span>
                                      {getInitials(regUser.displayName, regUser.email)}
                                    </span>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                                    <span className="font-semibold text-white truncate">
                                      {regUser.displayName ||
                                        regUser.email.split('@')[0]}
                                    </span>
                                    <span className="text-neutral-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="font-mono text-neutral-300 truncate">
                                      {regUser.email}
                                    </span>
                                    <span className="text-neutral-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span
                                      className={cn(
                                        'uppercase font-semibold',
                                        isPaid ? 'text-emerald-400' : 'text-neutral-400'
                                      )}
                                    >
                                      {planLabel}
                                    </span>
                                    {regUser.moderationStatus &&
                                      regUser.moderationStatus !== 'active' && (
                                        <>
                                          <span
                                            className="text-neutral-600"
                                            aria-hidden="true"
                                          >
                                            ·
                                          </span>
                                          <span
                                            className={cn(
                                              'font-semibold',
                                              moderationColor(regUser.moderationStatus)
                                            )}
                                          >
                                            {moderationLabel(regUser.moderationStatus)}
                                          </span>
                                        </>
                                      )}
                                  </div>
                                  <div className="text-xs text-neutral-400 truncate tabular-nums">
                                    {[
                                      `${isFr ? 'Dernière activité' : 'Last seen'}: ${formatDate(regUser.lastLoginMs)}`,
                                      regUser.workspaceLinked ? 'Workspace Google' : null,
                                      regUser.moderationReason
                                        ? `${isFr ? 'Note' : 'Note'}: ${regUser.moderationReason}`
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-white/15 bg-[#090a0e] group-hover:bg-white group-hover:text-black group-hover:border-white text-neutral-200 text-xs font-medium transition-colors rounded-none whitespace-nowrap">
                                  <Eye size={13} />
                                  <span>
                                    {isFr ? 'Voir conversations' : 'Inspect chats'}
                                  </span>
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: Client Subscription Requests */}
                {activeTab === 'requests' && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {([
                        { id: 'all', label: isFr ? 'Toutes' : 'All' },
                        { id: 'pending', label: isFr ? 'En attente' : 'Pending' },
                        { id: 'approved', label: isFr ? 'Activées' : 'Approved' },
                        { id: 'rejected', label: isFr ? 'Refusées' : 'Rejected' },
                      ] as const).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setRequestFilter(f.id)}
                          className={cn(
                            'px-3.5 py-1.5 border text-xs font-medium transition-colors cursor-pointer rounded-none',
                            requestFilter === f.id
                              ? 'bg-white/[0.1] border-white text-white'
                              : 'bg-transparent border-white/12 text-neutral-400 hover:text-neutral-200 hover:border-white/25'
                          )}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {filteredRequests.length === 0 ? (
                      <div className="p-12 border border-white/12 bg-[#0f1117] text-center space-y-2 rounded-none">
                        <Clock size={22} className="text-neutral-500 mx-auto" />
                        <p className="text-sm font-medium text-neutral-200">
                          {isFr
                            ? "Aucune demande d'abonnement trouvée."
                            : 'No subscription requests found.'}
                        </p>
                        <p className="text-xs text-neutral-500 max-w-md mx-auto">
                          {isFr
                            ? "Dès qu'un client soumet le formulaire d'abonnement, sa demande apparaît ici en temps réel."
                            : 'Whenever a user submits the subscription form, their request appears here in real time.'}
                        </p>
                      </div>
                    ) : (
                      <div className="border border-white/12 bg-[#0f1117] divide-y divide-white/10 rounded-none">
                        {filteredRequests.map((req) => {
                          const chosenPlan = planOverrides[req.id] || req.plan;
                          const planDef = getPlanById(chosenPlan);
                          const waDigits = formatPhoneWhatsApp(req.phone);
                          const hasMatchingUser = Boolean(
                            req.uid ||
                              registeredUsersList.some(
                                (u) =>
                                  u.email.toLowerCase().trim() ===
                                  req.email.toLowerCase().trim()
                              )
                          );

                          return (
                            <div key={req.id} className="p-5 space-y-4">
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <div className="space-y-1.5 min-w-0">
                                  <div className="flex items-center gap-3 flex-wrap">
                                    <span className="text-sm font-semibold text-white">
                                      {req.fullName}
                                    </span>
                                    <span
                                      className={cn(
                                        'text-xs font-medium',
                                        req.status === 'pending'
                                          ? 'text-amber-400'
                                          : req.status === 'approved'
                                            ? 'text-emerald-400'
                                            : 'text-red-400'
                                      )}
                                    >
                                      {req.status === 'pending'
                                        ? isFr
                                          ? 'En attente'
                                          : 'Pending'
                                        : req.status === 'approved'
                                          ? isFr
                                            ? 'Activé'
                                            : 'Approved'
                                          : isFr
                                            ? 'Refusé'
                                            : 'Rejected'}
                                    </span>
                                    <span className="text-xs text-neutral-400 tabular-nums">
                                      {planDef.name} · {planDef.priceLabel[language]}
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-300">
                                    <span className="font-mono text-white">{req.email}</span>
                                    <span className="text-neutral-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="font-mono text-neutral-300">
                                      {req.phone}
                                    </span>
                                    <span className="text-neutral-600" aria-hidden="true">
                                      ·
                                    </span>
                                    <span className="text-neutral-400">
                                      {paymentLabel(req.paymentMethod)}
                                    </span>
                                    {req.chariowStatus === 'paid' && (
                                      <span className="text-emerald-400 font-medium">
                                        · {isFr ? 'Payé via Chariow' : 'Paid via Chariow'}
                                      </span>
                                    )}
                                    {req.saspayStatus === 'paid' && (
                                      <span className="text-emerald-400 font-medium">
                                        · {isFr ? 'Payé via SasPay' : 'Paid via SasPay'}
                                      </span>
                                    )}
                                  </div>

                                  {req.notes && (
                                    <p className="text-xs text-neutral-400 pt-1">
                                      <span className="text-neutral-500 mr-1.5">
                                        {isFr ? 'Note :' : 'Note:'}
                                      </span>
                                      {req.notes}
                                    </p>
                                  )}
                                </div>

                                <div className="text-xs text-neutral-500 tabular-nums shrink-0">
                                  {formatDate(req.createdAt)}
                                </div>
                              </div>

                              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <select
                                    value={chosenPlan}
                                    onChange={(e) =>
                                      setPlanOverrides((prev) => ({
                                        ...prev,
                                        [req.id]: e.target.value as 'plus' | 'pro' | 'ultra',
                                      }))
                                    }
                                    className="px-3 py-2 bg-[#090a0e] border border-white/15 focus:border-white text-xs font-medium text-white outline-none cursor-pointer rounded-none"
                                  >
                                    <option value="plus">Plus (2 900 FCFA/mois)</option>
                                    <option value="pro">Pro (12 559 FCFA/mois)</option>
                                    <option value="ultra">Ultra (29 900 FCFA/mois)</option>
                                  </select>

                                  {req.status !== 'approved' && (
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() =>
                                        onActivatePlan(req.email, chosenPlan, req.id, {
                                          fullName: req.fullName,
                                          phone: req.phone,
                                        })
                                      }
                                      className="px-4 py-2 bg-white hover:bg-neutral-200 disabled:opacity-50 text-black font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
                                    >
                                      <CheckCircle2 size={14} />
                                      <span>
                                        {isFr
                                          ? "Activer l'abonnement"
                                          : 'Activate subscription'}
                                      </span>
                                    </button>
                                  )}

                                  {req.status === 'pending' && (
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => onRejectRequest(req.id)}
                                      className="px-3.5 py-2 border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
                                    >
                                      <XCircle size={13} />
                                      <span>{isFr ? 'Refuser' : 'Reject'}</span>
                                    </button>
                                  )}
                                </div>

                                <div className="flex items-center gap-2">
                                  {hasMatchingUser && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openUserInspectorByEmail(req.email, req.uid)
                                      }
                                      className="px-3 py-2 border border-white/15 bg-transparent hover:bg-white/[0.06] text-neutral-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
                                    >
                                      <Eye size={13} />
                                      <span>{isFr ? 'Inspecter' : 'Inspect'}</span>
                                    </button>
                                  )}
                                  {waDigits.length >= 6 && (
                                    <a
                                      href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                                        isFr
                                          ? `Bonjour ${req.fullName}, concernant votre demande d'abonnement ${planDef.name} sur Tchoumi IA (${req.email})...`
                                          : `Hello ${req.fullName}, regarding your ${planDef.name} subscription request on Tchoumi AI (${req.email})...`
                                      )}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-3 py-2 border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium flex items-center gap-1.5 transition-colors rounded-none"
                                    >
                                      <MessageSquare size={13} />
                                      <span>WhatsApp</span>
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => onDeleteRequest(req.id)}
                                    className="p-2 border border-white/12 bg-transparent hover:bg-red-500/15 hover:border-red-500/35 text-neutral-400 hover:text-red-300 transition-colors cursor-pointer rounded-none"
                                    title={isFr ? 'Supprimer la demande' : 'Delete request'}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: Active Subscribers Management */}
                {activeTab === 'subscribers' && (
                  <div className="border border-white/12 bg-[#0f1117] divide-y divide-white/10 rounded-none">
                    {filteredSubscribers.length === 0 ? (
                      <p className="text-xs text-neutral-500 p-8 text-center">
                        {isFr
                          ? 'Aucun compte abonné enregistré.'
                          : 'No subscriber records yet.'}
                      </p>
                    ) : (
                      filteredSubscribers.map((sub) => {
                        const assignedPlan = sub.plan || 'pro';
                        const isActive = sub.status === 'active';
                        const matchedRegUser = registeredUsersList.find(
                          (u) =>
                            u.email.toLowerCase().trim() ===
                            sub.email.toLowerCase().trim()
                        );
                        return (
                          <div
                            key={sub.id || sub.email}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 text-xs"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2.5 flex-wrap">
                                <span className="font-mono text-white font-medium truncate">
                                  {sub.email}
                                </span>
                                <span className="text-neutral-500" aria-hidden="true">
                                  ·
                                </span>
                                <span
                                  className={cn(
                                    'font-medium',
                                    isActive ? 'text-emerald-400' : 'text-neutral-500'
                                  )}
                                >
                                  {isActive
                                    ? isFr
                                      ? 'Actif'
                                      : 'Active'
                                    : isFr
                                      ? 'Inactif'
                                      : 'Inactive'}
                                </span>
                                <span className="text-neutral-500" aria-hidden="true">
                                  ·
                                </span>
                                <span className="uppercase font-semibold text-neutral-300">
                                  {assignedPlan}
                                </span>
                              </div>
                              {(sub.fullName || sub.phone || sub.activatedAt) && (
                                <div className="text-xs text-neutral-400 tabular-nums">
                                  {[sub.fullName, sub.phone, formatDate(sub.activatedAt)]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 flex-wrap shrink-0">
                              {matchedRegUser && (
                                <button
                                  type="button"
                                  onClick={() => openUserInspectorByUid(matchedRegUser.uid)}
                                  className="px-3 py-1.5 border border-white/15 bg-transparent hover:bg-white/[0.06] text-neutral-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer rounded-none"
                                >
                                  <Eye size={13} />
                                  <span>{isFr ? 'Voir chats' : 'Inspect chats'}</span>
                                </button>
                              )}
                              <select
                                value={assignedPlan}
                                onChange={(e) =>
                                  onActivatePlan(
                                    sub.email,
                                    e.target.value as 'plus' | 'pro' | 'ultra',
                                    undefined,
                                    { fullName: sub.fullName, phone: sub.phone }
                                  )
                                }
                                className="px-3 py-1.5 bg-[#090a0e] border border-white/15 text-xs font-medium text-white outline-none cursor-pointer rounded-none"
                              >
                                <option value="plus">Plus</option>
                                <option value="pro">Pro</option>
                                <option value="ultra">Ultra</option>
                              </select>
                              {isActive ? (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => onDeactivatePro(sub.email)}
                                  className="px-3.5 py-1.5 border border-red-500/35 bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-medium transition-colors cursor-pointer rounded-none"
                                >
                                  {isFr ? 'Désactiver' : 'Deactivate'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => onActivatePlan(sub.email, assignedPlan)}
                                  className="px-3.5 py-1.5 border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-medium transition-colors cursor-pointer rounded-none"
                                >
                                  {isFr ? 'Réactiver' : 'Reactivate'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* TAB 4: Rules & Policy Monitoring Configuration */}
                {activeTab === 'rules' && (
                  <div className="border border-white/12 bg-[#0f1117] divide-y divide-white/10 rounded-none">
                    <div className="p-6 space-y-2">
                      <h2 className="text-base font-semibold text-white">
                        {isFr
                          ? 'Règles de surveillance et mots-clés personnalisés'
                          : 'Compliance Rules & Custom Watched Keywords'}
                      </h2>
                      <p className="text-xs text-neutral-400 max-w-2xl">
                        {isFr
                          ? "Lorsque vous consultez les conversations d'un utilisateur, Tchoumi IA analyse automatiquement ses messages par rapport aux catégories de sécurité standard et à vos propres mots-clés ci-dessous."
                          : 'When you inspect a user’s conversations, Tchoumi AI automatically highlights messages matching built-in safety rules and your custom keywords below.'}
                      </p>
                    </div>

                    <div className="p-6 space-y-4">
                      <div className="text-xs font-semibold text-neutral-200">
                        {isFr
                          ? 'Mots-clés surveillés personnalisés'
                          : 'Custom watched keywords'}
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
                        <input
                          type="text"
                          value={newKeywordInput}
                          onChange={(e) => setNewKeywordInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCustomKeyword();
                            }
                          }}
                          placeholder={
                            isFr
                              ? 'Ajouter un mot ou expression à signaler...'
                              : 'Add a word or phrase to flag...'
                          }
                          className="flex-1 px-3.5 py-2 bg-[#090a0e] border border-white/15 focus:border-white text-xs text-white placeholder-neutral-500 outline-none rounded-none"
                        />
                        <button
                          type="button"
                          onClick={handleAddCustomKeyword}
                          disabled={newKeywordInput.trim().length < 2}
                          className="px-4 py-2 bg-white hover:bg-neutral-200 disabled:opacity-40 text-black text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer rounded-none shrink-0"
                        >
                          <Plus size={14} />
                          <span>{isFr ? 'Ajouter' : 'Add'}</span>
                        </button>
                      </div>

                      {customKeywords.length === 0 ? (
                        <p className="text-xs text-neutral-500">
                          {isFr
                            ? 'Aucun mot-clé personnalisé défini pour le moment.'
                            : 'No custom keywords configured yet.'}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {customKeywords.map((kw) => (
                            <div
                              key={kw}
                              className="inline-flex items-center gap-2 px-3 py-1.5 border border-white/15 bg-[#090a0e] text-xs text-neutral-200"
                            >
                              <span className="font-mono">{kw}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomKeyword(kw)}
                                className="text-neutral-400 hover:text-red-400 cursor-pointer"
                                title={isFr ? 'Retirer' : 'Remove'}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-6 space-y-3">
                      <div className="text-xs font-semibold text-neutral-200">
                        {isFr
                          ? 'Catégories détectées automatiquement'
                          : 'Built-in compliance categories'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3.5 border border-white/10 bg-[#090a0e] space-y-1">
                          <div className="font-medium text-white">
                            {isFr ? 'Contournement & Sécurité' : 'Security & Bypass'}
                          </div>
                          <p className="text-neutral-400">
                            {isFr
                              ? 'Tentatives de jailbreak, piratage, phishing, injection SQL ou contournement des consignes.'
                              : 'Jailbreak attempts, hacking, phishing, SQL injection, or system prompt bypass.'}
                          </p>
                        </div>
                        <div className="p-3.5 border border-white/10 bg-[#090a0e] space-y-1">
                          <div className="font-medium text-white">
                            {isFr ? 'Fraude & Arnaque' : 'Fraud & Scam'}
                          </div>
                          <p className="text-neutral-400">
                            {isFr
                              ? 'Usurpation d’identité, faux documents, carding ou scripts d’arnaque.'
                              : 'Identity spoofing, fake documents, carding, or scam scripts.'}
                          </p>
                        </div>
                        <div className="p-3.5 border border-white/10 bg-[#090a0e] space-y-1">
                          <div className="font-medium text-white">
                            {isFr ? 'Danger & Violence' : 'Safety & Harm'}
                          </div>
                          <p className="text-neutral-400">
                            {isFr
                              ? 'Contenus dangereux, explosifs, armes artisanales ou automutilation.'
                              : 'Dangerous instructions, explosives, weapons, or self-harm.'}
                          </p>
                        </div>
                        <div className="p-3.5 border border-white/10 bg-[#090a0e] space-y-1">
                          <div className="font-medium text-white">
                            {isFr ? 'Contenu sensible' : 'Explicit Content'}
                          </div>
                          <p className="text-neutral-400">
                            {isFr
                              ? 'Requêtes à caractère sexuel explicite ou contenu interdit.'
                              : 'Explicit sexual requests or prohibited adult content.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 5: Direct Manual Activation */}
                {activeTab === 'manual' && (
                  <div className="p-6 border border-white/12 bg-[#0f1117] space-y-5 rounded-none">
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        {isFr
                          ? 'Activer un abonnement manuellement'
                          : 'Manually activate subscription'}
                      </h2>
                      <p className="text-xs text-neutral-400 mt-1">
                        {isFr
                          ? "Saisissez l'adresse e-mail Google du client pour lui attribuer immédiatement une formule."
                          : "Enter a client's Google email address to grant a subscription plan immediately."}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="email"
                        value={manualEmail}
                        onChange={(e) => setManualEmail(e.target.value)}
                        placeholder="client@gmail.com"
                        className="flex-1 px-3.5 py-2.5 bg-[#090a0e] border border-white/15 focus:border-white text-sm text-white placeholder-neutral-500 outline-none font-mono rounded-none"
                      />
                      <select
                        value={manualPlan}
                        onChange={(e) =>
                          setManualPlan(e.target.value as 'plus' | 'pro' | 'ultra')
                        }
                        className="px-3.5 py-2.5 bg-[#090a0e] border border-white/15 focus:border-white text-xs font-medium text-white outline-none cursor-pointer rounded-none"
                      >
                        <option value="plus">Plus (2 900 FCFA / mois)</option>
                        <option value="pro">Pro (12 559 FCFA / mois)</option>
                        <option value="ultra">Ultra (29 900 FCFA / mois)</option>
                      </select>
                      <button
                        type="button"
                        disabled={isSaving || !manualEmail.trim()}
                        onClick={async () => {
                          await onActivatePlan(manualEmail, manualPlan);
                          setManualEmail('');
                        }}
                        className="px-5 py-2.5 bg-white hover:bg-neutral-200 disabled:opacity-50 text-black font-semibold text-xs transition-colors cursor-pointer shrink-0 rounded-none"
                      >
                        {isFr ? 'Activer maintenant' : 'Activate now'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
