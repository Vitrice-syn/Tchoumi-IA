import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar } from './components/Sidebar';
import { ChatArea } from './components/ChatArea';
import { LoadingScreen } from './components/LoadingScreen';
import { LiveVoiceModal, VoiceTranscriptTurn } from './components/LiveVoiceModal';
import { Chat, Message, AppSettings, User, Attachment, UserPlan, ActiveSubscriptionProof, ModerationStatus } from './types';
import { callGeminiStream, generateImage, generateVideo, downloadSocialVideo, formatFriendlyErrorMessage } from './lib/ai';
import { TCHOUMI_MODELS, PLAN_RANK, getModelById, getPlanById, hasPlanAccess } from './lib/models';
import { shouldTriggerVideoDownload } from './lib/socialVideo';
import {
  DailyUsage,
  checkQuotaExceeded,
  clearPendingChariowCheckout,
  getDailyUsage,
  getLocalSubscriptionProof,
  getPendingChariowCheckout,
  incrementDailyUsage,
  saveLocalSubscriptionProof,
  validateStoredSubscriptionProof,
  verifyChariowCheckout,
} from './lib/payments';
import { motion, AnimatePresence } from 'motion/react';
import { Menu, X, LogIn, Sparkles, ShieldCheck, Check, Lock, Cloud, Zap, ArrowRight, AlertCircle, Loader2 } from 'lucide-react';
import { auth, db, loginWithGoogle, logout, connectGoogleWorkspace, getWorkspaceAccessToken, clearWorkspaceAccessToken, hasWorkspaceAccessToken, OperationType, handleFirestoreError, sanitizeForFirestore } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, orderBy, onSnapshot, doc, getDoc, setDoc, deleteDoc, addDoc, serverTimestamp, getDocs, writeBatch } from 'firebase/firestore';
import { AI_NAME, AI_AVATAR_URL } from './constants';
import { translations } from './lib/translations';
import { WorkspacePromoCard } from './components/WorkspacePromoCard';
import { gatherWorkspaceContextForPrompt, promptNeedsWorkspace } from './lib/workspace';
import { gatherFounderDatabaseContext, isFounderIdentity } from './lib/founderDbAssistant';
import {
  buildCareerProfileContext,
  extractAndMergeProfileFromPrompt,
  loadCareerProfile,
} from './lib/careerRadar';

const DEFAULT_SETTINGS: AppSettings = {
  plan: 'free',
  apiKeys: {},
  selectedProvider: 'gemini',
  selectedModel: 'tchoumi-pulse',
  language: 'en',
  customInstructions: '',
  responseStyle: 'scientific',
  dataAnalytics: {
    autoGenerateCharts: true,
    detectOutliers: true,
    trendAnalysis: true,
    statPrecision: 2,
    defaultChartType: 'area',
  },
  medicalImaging: {
    mriBrainAnalysis: true,
    t1t2flairDetection: true,
    lesionSegmentation: true,
    volumetricCortex: true,
    dicomParsing: true,
    reportType: 'clinical',
  },
  connectedApps: {
    whatsapp: {
      id: 'whatsapp',
      name: 'WhatsApp',
      category: 'communication',
      description: 'Envoi direct des synthèses, alertes de données et interactions mobiles via WhatsApp.',
      connected: false,
      status: 'inactive',
      permissions: ['Notifications automatiques', 'Envoi de rapports PDF', 'Réception de requêtes rapides'],
    },
    googleSheets: {
      id: 'googleSheets',
      name: 'Google Sheets',
      category: 'productivity',
      description: 'Lecture, écriture et synchronisation dynamique des classeurs et calculs tabulaires.',
      connected: false,
      status: 'inactive',
      permissions: ['Lecture des tableaux', 'Mise à jour des cellules', 'Génération de graphiques liés'],
    },
    gmail: {
      id: 'gmail',
      name: 'Gmail',
      category: 'communication',
      description: 'Extraction intelligente de pièces jointes, vols, commandes et résumés d\'e-mails.',
      connected: false,
      status: 'inactive',
      permissions: ['Lecture des e-mails', 'Recherche vols & commandes', 'Extraction d\'informations'],
    },
    googleCalendar: {
      id: 'googleCalendar',
      name: 'Google Calendar',
      category: 'productivity',
      description: 'Lecture de votre agenda, événements à venir et rappels.',
      connected: false,
      status: 'inactive',
      permissions: ['Lecture des événements à venir', 'Synthèse de planning'],
    },
    googleDrive: {
      id: 'googleDrive',
      name: 'Google Drive',
      category: 'storage',
      description: 'Accès et recherche dans vos documents, photos et fichiers Google Drive.',
      connected: false,
      status: 'inactive',
      permissions: ['Lecture de documents & photos', 'Recherche rapide dans Drive'],
    },
    dicomViewer: {
      id: 'dicomViewer',
      name: 'PACS & IRM Viewer',
      category: 'medical',
      description: 'Passerelle DICOM/NIfTI pour l\'importation et l\'analyse automatisée des IRM cérébrales.',
      connected: false,
      status: 'inactive',
      permissions: ['Flux DICOM sécurisé', 'Segmentation IRM Cérébrale', 'Extraction métadonnées de séquence'],
    },
    slack: {
      id: 'slack',
      name: 'Slack',
      category: 'communication',
      description: 'Partage instantané de résultats d\'analyses statistiques et résumés d\'équipes.',
      connected: false,
      status: 'inactive',
      permissions: ['Envoi de messages dans les canaux #data-science & #general'],
    },
  },
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isAppLoading, setIsAppLoading] = useState(true);
  const [chats, setChats] = useState<Chat[]>([]);
  const [guestChats, setGuestChats] = useState<Chat[]>(() => {
    const saved = localStorage.getItem('tchoumi_guest_chats');
    return saved ? JSON.parse(saved) : [];
  });
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [workspaceConnected, setWorkspaceConnected] = useState(() => hasWorkspaceAccessToken());
  const [showWorkspacePromo, setShowWorkspacePromo] = useState(false);
  const [isConnectingWorkspace, setIsConnectingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [showLiveVoice, setShowLiveVoice] = useState(false);
  const [requestedUpgradePlan, setRequestedUpgradePlan] = useState<UserPlan | null>(null);
  const [founderPlan, setFounderPlan] = useState<UserPlan>('free');
  const [saspayPlan, setSaspayPlan] = useState<UserPlan>('free');
  const [moderationStatus, setModerationStatus] = useState<ModerationStatus>('active');
  const [moderationReason, setModerationReason] = useState<string | null>(null);
  const [paymentBanner, setPaymentBanner] = useState<string | null>(null);
  const [dailyUsage, setDailyUsage] = useState<DailyUsage>(() => getDailyUsage(null));
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem('tchoumi_settings');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const merged = { ...DEFAULT_SETTINGS, ...parsed, apiKeys: {} };
        const isKnownModel = TCHOUMI_MODELS.some((m) => m.id === merged.selectedModel);
        if (!isKnownModel) {
          merged.selectedModel = 'tchoumi-pulse';
        }
        return merged;
      } catch (e) {
        return DEFAULT_SETTINGS;
      }
    }
    return DEFAULT_SETTINGS;
  });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeView, setActiveView] = useState<'chat' | 'settings' | 'radar'>('chat');
  const [settingsCategory, setSettingsCategory] = useState<string>('general');
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 768;
    }
    return true;
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasInterrupted, setWasInterrupted] = useState(false);
  const abortControllerRef = React.useRef<AbortController | null>(null);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL,
        });
        const hasToken = hasWorkspaceAccessToken();
        setWorkspaceConnected(hasToken);
        setDailyUsage(getDailyUsage(firebaseUser.uid));

        let remoteLinked = false;
        try {
          const userSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
          remoteLinked = userSnap.data()?.workspaceLinked === true;
        } catch {
          // ignore
        }

        const localDismissed = localStorage.getItem('tchoumi_workspace_promo_dismissed') === '1';
        let localLinked = false;
        try {
          const rawSettings = localStorage.getItem('tchoumi_settings');
          if (rawSettings) {
            const parsed = JSON.parse(rawSettings);
            localLinked = Boolean(
              parsed?.connectedApps?.gmail?.connected ||
              parsed?.connectedApps?.googleCalendar?.connected ||
              parsed?.connectedApps?.googleDrive?.connected
            );
          }
        } catch {
          // ignore
        }

        const alreadyLinked = hasToken || remoteLinked || localLinked;
        if (alreadyLinked) {
          localStorage.setItem('tchoumi_workspace_promo_dismissed', '1');
          setShowWorkspacePromo(false);
          if (remoteLinked && !localLinked) {
            const accountEmail = firebaseUser.email || '';
            setSettings((prev) => {
              const apps = prev.connectedApps || {};
              return {
                ...prev,
                connectedApps: {
                  ...apps,
                  gmail: { ...(apps.gmail || DEFAULT_SETTINGS.connectedApps!.gmail), connected: true, status: 'active', account: accountEmail },
                  googleCalendar: { ...(apps.googleCalendar || DEFAULT_SETTINGS.connectedApps!.googleCalendar), connected: true, status: 'active', account: accountEmail },
                  googleDrive: { ...(apps.googleDrive || DEFAULT_SETTINGS.connectedApps!.googleDrive), connected: true, status: 'active', account: accountEmail },
                },
              };
            });
          }
        } else if (!localDismissed) {
          setShowWorkspacePromo(true);
        }

        setDoc(
          doc(db, 'users', firebaseUser.uid),
          sanitizeForFirestore({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            displayName: firebaseUser.displayName || '',
            photoURL: firebaseUser.photoURL || '',
            lastLogin: serverTimestamp(),
          }),
          { merge: true }
        ).catch((err) => {
          console.warn('Could not sync user profile:', err);
        });
      } else {
        clearWorkspaceAccessToken();
        setWorkspaceConnected(false);
        setShowWorkspacePromo(false);
        setUser(null);
        setFounderPlan('free');
        setSaspayPlan('free');
        setModerationStatus('active');
        setModerationReason(null);
        setDailyUsage(getDailyUsage(null));
        setSettings(prev => ({ ...prev, plan: 'free' }));
      }
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const isWorkspaceLinked = Boolean(
    user &&
      (workspaceConnected ||
        settings.connectedApps?.gmail?.connected ||
        settings.connectedApps?.googleCalendar?.connected ||
        settings.connectedApps?.googleDrive?.connected)
  );

  const handleConnectWorkspace = useCallback(async () => {
    setWorkspaceError(null);
    setIsConnectingWorkspace(true);
    try {
      const result = await connectGoogleWorkspace();
      setWorkspaceConnected(true);
      setShowWorkspacePromo(false);
      localStorage.setItem('tchoumi_workspace_promo_dismissed', '1');
      const accountEmail = result.user.email || user?.email || '';
      const syncLabel = settings.language === 'en' ? 'Connected with Google' : 'Connecté via Google';
      setSettings((prev) => {
        const apps = prev.connectedApps || {};
        return {
          ...prev,
          connectedApps: {
            ...apps,
            gmail: {
              ...(apps.gmail || DEFAULT_SETTINGS.connectedApps!.gmail),
              connected: true,
              status: 'active',
              account: accountEmail,
              lastSync: syncLabel,
            },
            googleCalendar: {
              ...(apps.googleCalendar || DEFAULT_SETTINGS.connectedApps!.googleCalendar),
              connected: true,
              status: 'active',
              account: accountEmail,
              lastSync: syncLabel,
            },
            googleDrive: {
              ...(apps.googleDrive || DEFAULT_SETTINGS.connectedApps!.googleDrive),
              connected: true,
              status: 'active',
              account: accountEmail,
              lastSync: syncLabel,
            },
          },
        };
      });
      setDoc(
        doc(db, 'users', result.user.uid),
        sanitizeForFirestore({ workspaceLinked: true }),
        { merge: true }
      ).catch(() => {});
      setPaymentBanner(
        settings.language === 'en'
          ? 'Gmail, Google Calendar & Google Drive connected! Ask Tchoumi AI about your flights, orders, events, or files.'
          : 'Gmail, Google Calendar et Google Drive connectés ! Demandez à Tchoumi IA vos vols, commandes, événements ou fichiers.'
      );
    } catch (err: any) {
      const msg =
        err?.message ||
        (settings.language === 'en'
          ? 'Unable to connect Google Workspace apps.'
          : 'Impossible de connecter vos applications Google.');
      setWorkspaceError(msg);
      throw err;
    } finally {
      setIsConnectingWorkspace(false);
    }
  }, [settings.language, user?.email]);

  const handleDisconnectWorkspace = useCallback(() => {
    clearWorkspaceAccessToken();
    setWorkspaceConnected(false);
    if (user?.uid) {
      setDoc(
        doc(db, 'users', user.uid),
        sanitizeForFirestore({ workspaceLinked: false }),
        { merge: true }
      ).catch(() => {});
    }
    setSettings((prev) => {
      const apps = prev.connectedApps || {};
      return {
        ...prev,
        connectedApps: {
          ...apps,
          gmail: {
            ...(apps.gmail || DEFAULT_SETTINGS.connectedApps!.gmail),
            connected: false,
            status: 'inactive',
          },
          googleCalendar: {
            ...(apps.googleCalendar || DEFAULT_SETTINGS.connectedApps!.googleCalendar),
            connected: false,
            status: 'inactive',
          },
          googleDrive: {
            ...(apps.googleDrive || DEFAULT_SETTINGS.connectedApps!.googleDrive),
            connected: false,
            status: 'inactive',
          },
        },
      };
    });
  }, [user?.uid]);

  const handleDismissWorkspacePromo = useCallback(() => {
    localStorage.setItem('tchoumi_workspace_promo_dismissed', '1');
    setWorkspaceError(null);
    setShowWorkspacePromo(false);
  }, []);

  // Resolve effective plan from Founder registry + validated SasPay proof
  useEffect(() => {
    const bestPlan: UserPlan =
      (PLAN_RANK[founderPlan] || 0) >= (PLAN_RANK[saspayPlan] || 0) ? founderPlan : saspayPlan;
    setSettings((prev) => (prev.plan === bestPlan ? prev : { ...prev, plan: bestPlan }));
  }, [founderPlan, saspayPlan]);

  // Sync user plan from Firestore (Plus / Pro / Ultra managed by founder)
  useEffect(() => {
    if (!user || !user.email) {
      setFounderPlan('free');
      return;
    }

    const emailKey = user.email.toLowerCase().trim();
    const isFounderAccount = emailKey === 'ronysite4@gmail.com';
    const proDocRef = doc(db, 'pro_users', emailKey);

    const unsubPro = onSnapshot(proDocRef, (snap) => {
      if (snap.exists() && snap.data()?.status === 'active') {
        const rawPlan = snap.data()?.plan;
        const resolvedPlan: UserPlan =
          rawPlan === 'plus' || rawPlan === 'pro' || rawPlan === 'ultra' ? rawPlan : 'pro';
        setFounderPlan(resolvedPlan);
      } else {
        setFounderPlan(isFounderAccount ? 'ultra' : 'free');
      }
    }, () => {
      setFounderPlan(isFounderAccount ? 'ultra' : 'free');
    });

    return () => unsubPro();
  }, [user]);

  // Listen to user's moderation status from /users/{uid}
  useEffect(() => {
    if (!user?.uid) {
      setModerationStatus('active');
      setModerationReason(null);
      return;
    }
    const isFounderAccount = user.email?.toLowerCase().trim() === 'ronysite4@gmail.com';
    const userRef = doc(db, 'users', user.uid);
    const unsubUser = onSnapshot(
      userRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as any;
        const rawStatus = data?.moderationStatus;
        if (!isFounderAccount && (rawStatus === 'warned' || rawStatus === 'suspended')) {
          setModerationStatus(rawStatus);
          setModerationReason(typeof data?.moderationReason === 'string' && data.moderationReason.trim() ? data.moderationReason.trim() : null);
        } else {
          setModerationStatus('active');
          setModerationReason(null);
        }
      },
      () => {
        // Do not crash app on transient listener errors
      }
    );
    return () => unsubUser();
  }, [user]);

  const applyVerifiedSasPayProof = useCallback(
    async (plan: 'plus' | 'pro' | 'ultra', proof: ActiveSubscriptionProof) => {
      if (!user) return;
      saveLocalSubscriptionProof(user.uid, proof);
      setSaspayPlan(plan);
      try {
        await setDoc(
          doc(db, 'users', user.uid),
          sanitizeForFirestore({
            activeSubscriptionProof: proof,
          }),
          { merge: true }
        );
      } catch (err) {
        console.warn('Could not persist subscription proof to user doc:', err);
      }
    },
    [user]
  );

  // Validate stored SasPay proof (cross-device Firestore or localStorage) and handle SasPay checkout return
  useEffect(() => {
    if (!user || !user.email) {
      setSaspayPlan('free');
      return;
    }

    let cancelled = false;
    const runValidation = async () => {
      // 1) Check if returning from Chariow checkout URL (?chariow_return=1&sale=...)
      const params = new URLSearchParams(window.location.search);
      const isChariowReturn = params.get('chariow_return') === '1';
      const returnedSaleId = params.get('sale');
      const pending = getPendingChariowCheckout();

      if (isChariowReturn && pending?.checkoutToken && pending.email === user.email?.toLowerCase().trim()) {
        try {
          const result = await verifyChariowCheckout(
            pending.checkoutToken,
            returnedSaleId || pending.saleId
          );
          if (!cancelled && result.verified && result.subscriptionProof) {
            await applyVerifiedSasPayProof(result.subscriptionProof.plan, result.subscriptionProof);
            try {
              await setDoc(
                doc(db, 'subscription_requests', pending.requestId),
                { chariowStatus: 'paid', processedAt: Date.now() },
                { merge: true }
              );
            } catch {
              // ignore
            }
            clearPendingChariowCheckout();
            const activatedName = getPlanById(result.subscriptionProof.plan).name;
            setPaymentBanner(
              settings.language === 'en'
                ? `Payment confirmed! ${activatedName} is now active on ${user.email}.`
                : `Paiement confirmé ! Votre ${activatedName} est maintenant actif sur ${user.email}.`
            );
          } else if (!cancelled && isChariowReturn) {
            setRequestedUpgradePlan(pending.plan);
          }
        } catch {
          if (!cancelled && isChariowReturn) {
            setRequestedUpgradePlan(pending.plan);
          }
        } finally {
          if (typeof window !== 'undefined' && window.history?.replaceState) {
            const cleanUrl = window.location.pathname;
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }
      }

      // 2) Validate persisted proof from Firestore user profile or localStorage
      let storedProof = getLocalSubscriptionProof(user.uid);
      if (!storedProof) {
        try {
          const userSnap = await getDoc(doc(db, 'users', user.uid));
          const remoteProof = userSnap.data()?.activeSubscriptionProof as ActiveSubscriptionProof | undefined;
          if (remoteProof?.token) {
            storedProof = remoteProof;
          }
        } catch {
          // ignore
        }
      }

      if (storedProof?.token) {
        const validation = await validateStoredSubscriptionProof(storedProof.token);
        if (!cancelled && validation.valid && validation.plan) {
          saveLocalSubscriptionProof(user.uid, storedProof);
          setSaspayPlan(validation.plan);
        } else if (!cancelled) {
          setSaspayPlan('free');
        }
      }
    };

    void runValidation();
    return () => {
      cancelled = true;
    };
  }, [user, applyVerifiedSasPayProof, settings.language]);

  // Firestore sync
  useEffect(() => {
    if (!user) {
      setChats([]);
      return;
    }

    const chatsRef = collection(db, 'users', user.uid, 'chats');
    const q = query(chatsRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedChats: Chat[] = [];
      snapshot.forEach((doc) => {
        fetchedChats.push({ id: doc.id, ...doc.data() } as Chat);
      });
      setChats(fetchedChats);
    }, (err) => {
      handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/chats`);
    });

    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (isAuthReady) {
      // Instant transition once auth state is resolved
      setIsAppLoading(false);
    }
  }, [isAuthReady]);

  useEffect(() => {
    localStorage.setItem('tchoumi_settings', JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    localStorage.setItem('tchoumi_guest_chats', JSON.stringify(guestChats));
  }, [guestChats]);

  const currentChats = user ? chats : guestChats;
  const activeChat = currentChats.find(c => c.id === activeChatId) || null;

  const generateId = () => {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
  };

  const handleNewChat = async () => {
    const chatId = generateId();
    const newChat = {
      id: chatId,
      title: '',
      messages: [],
      createdAt: Date.now(),
      userId: user?.uid || 'guest',
    };

    if (user) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'chats', chatId), sanitizeForFirestore(newChat));
        setActiveChatId(chatId);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/chats/${chatId}`);
      }
    } else {
      setGuestChats([newChat, ...guestChats]);
      setActiveChatId(chatId);
    }
  };

  const handleDeleteChat = async (id: string) => {
    if (user) {
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'chats', id));
        if (activeChatId === id) setActiveChatId(null);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/chats/${id}`);
      }
    } else {
      setGuestChats(guestChats.filter(c => c.id !== id));
      if (activeChatId === id) setActiveChatId(null);
    }
  };

  const handleClearHistory = async () => {
    if (user) {
      try {
        const batch = writeBatch(db);
        const chatsRef = collection(db, 'users', user.uid, 'chats');
        const snapshot = await getDocs(chatsRef);
        snapshot.forEach((doc) => {
          batch.delete(doc.ref);
        });
        await batch.commit();
        setActiveChatId(null);
        setActiveView('chat');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/chats`);
      }
    } else {
      setGuestChats([]);
      setActiveChatId(null);
      setActiveView('chat');
    }
  };

  const handleSendMessage = async (content: string, attachments?: Attachment[], overrideMessages?: Message[]) => {
    if (moderationStatus === 'suspended') {
      setError(
        settings.language === 'en'
          ? `Your account has been suspended by Tchoumi AI administration.${moderationReason ? ` Reason: ${moderationReason}` : ''}`
          : `Votre compte a été suspendu par l'administration Tchoumi IA.${moderationReason ? ` Motif : ${moderationReason}` : ''}`
      );
      return;
    }
    let currentChatId = activeChatId;
    let currentChatObj = activeChat;
    setWasInterrupted(false);

    // Create new chat if none active
    if (!currentChatId) {
      currentChatId = generateId();
      const displayTitle = content.trim() 
        ? (content.slice(0, 30) + (content.length > 30 ? '...' : '')) 
        : (attachments && attachments.length > 0 ? `Analyse ${attachments[0].name}` : 'Nouvelle discussion');
      
      const newChat = {
        id: currentChatId,
        title: displayTitle,
        messages: [],
        createdAt: Date.now(),
        userId: user?.uid || 'guest',
      };
      
      if (user) {
        setChats(prev => [newChat as Chat, ...prev]);
        setActiveChatId(currentChatId);
        currentChatObj = newChat as Chat;
        try {
          await setDoc(doc(db, 'users', user.uid, 'chats', currentChatId), sanitizeForFirestore(newChat));
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/chats/${currentChatId}`);
          return;
        }
      } else {
        setGuestChats(prev => [newChat as Chat, ...prev]);
        setActiveChatId(currentChatId);
        currentChatObj = newChat as Chat;
      }
    }

    const userMessage: Message = {
      id: generateId(),
      role: 'user',
      content,
      timestamp: Date.now(),
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    };

    const updatedMessages = overrideMessages || [...(currentChatObj?.messages || []), userMessage];
    const chatTitle = currentChatObj?.title && currentChatObj.title !== 'Nouveau Chat' 
      ? currentChatObj.title 
      : (content.slice(0, 30) + (content.length > 30 ? '...' : ''));

    const updateLocalMessages = (chatId: string, messagesList: Message[], titleStr?: string) => {
      if (user) {
        setChats(prev => prev.map(c =>
          c.id === chatId
            ? { ...c, messages: messagesList, ...(titleStr ? { title: titleStr } : {}) }
            : c
        ));
      } else {
        setGuestChats(prev => prev.map(c =>
          c.id === chatId
            ? { ...c, messages: messagesList, ...(titleStr ? { title: titleStr } : {}) }
            : c
        ));
      }
    };

    const saveChatState = async (chatId: string, messagesList: Message[], titleStr?: string) => {
      updateLocalMessages(chatId, messagesList, titleStr);
      if (user) {
        try {
          const payload: any = {
            messages: messagesList,
            updatedAt: Date.now(),
            userId: user.uid,
          };
          if (titleStr) payload.title = titleStr;
          const sanitizedPayload = sanitizeForFirestore(payload);
          await setDoc(doc(db, 'users', user.uid, 'chats', chatId), sanitizedPayload, { merge: true });
        } catch (err: any) {
          console.error("Failed to sync chat to Firestore:", err);
          // If size limit or transient error, keep local state intact
        }
      }
    };

    // Detect direct media generation or social video download intents BEFORE setting loading
    const trimmedPrompt = content.trim();
    const normalizedPrompt = trimmedPrompt.replace(/[\u2018\u2019]/g, "'");
    const hasImageAttachment = attachments && attachments.some(a => a.mimeType?.startsWith('image/') || a.type?.startsWith('image/'));
    const socialVideoMatch = !hasImageAttachment ? shouldTriggerVideoDownload(normalizedPrompt) : null;
    const isQuestionAboutMedia = /^(comment\s+(g[eéèê]n[eéèê]r|cr[eéèê]|fai)|pourquoi|explique|qu'est-ce|c'est quoi|tutoriel)/i.test(normalizedPrompt);
    const isDirectVideoRequest =
      !socialVideoMatch &&
      !isQuestionAboutMedia && (
        /(g[eéèê]n[eéèê]r|cr[eéèê]|fai[st]|faire|produi|r[eé]alis|generat|creat|make|anim).*(vid[eé]o|clip|film|reel|animation)/i.test(normalizedPrompt) ||
        /^(une?\s+)?(vid[eé]o|clip)\s+(de|d'|du|sur|pour|about|of)/i.test(normalizedPrompt) ||
        normalizedPrompt.toLowerCase().startsWith('/video')
      );

    const effectivePlan: UserPlan = settings.plan || 'free';
    const hasProVideoAccess = hasPlanAccess(effectivePlan, 'pro');

    const isCreatorPhotoQuery = /(tchoumi|vitrice|cr[eé]ateur|fondateur)/i.test(normalizedPrompt);

    const isFounderDbQuery =
      isFounderIdentity(user?.email) &&
      /\b(base\s+de\s+donn[eé]es?|firestore|bdd|utilisateurs?|users?|abonn[eé]s?|plan\s+(free|plus|pro|ultra)|demandes?\s+d'?abonnement|requ[eê]tes?|suspend|avert|r[eé]activ|dashboard|panneau\s+admin|statistiques?\s+utilisateurs?|comptes?)\b/i.test(normalizedPrompt);

    const isOpportunityOrLeadPrompt =
      /(offre[s]?\s+d['’]emploi|recrutement|profil[s]?\s+(?:des?\s+)?employeurs?|postuler|opportunit[eé]s?\s+de\s+travail|appel[s]?\s+d['’]offres?|clients?\s+int[eé]ress[eé]s?|gens\s+(?:qui\s+sont\s+)?int[eé]ress[eé]s?|vendre\s+(?:mon|un|des)\s+produits?|prospection|r[eé]seaux?\s+sociaux|dans\s+ma\s+zone)/i.test(normalizedPrompt);

    const isJobSearchChatPrompt =
      !isFounderDbQuery &&
      !isQuestionAboutMedia &&
      /(offre[s]?\s+d['’]emploi|recrutement|cherche\s+(?:un|du|des|un\s+nouve(?:au|l))\s+(?:emploi|emplois|travail|poste|stage)|trouve(?:r|-moi)?\s+(?:des\s+)?(?:offres?|emplois?|postes?)|profil[s]?\s+(?:des?\s+)?employeurs?|opportunit[eé]s?\s+de\s+travail|appel[s]?\s+d['’]offres?)/i.test(normalizedPrompt);

    const isCanvaDesignRequest =
      !normalizedPrompt.toLowerCase().startsWith('/image') &&
      !normalizedPrompt.toLowerCase().startsWith('/imagine') &&
      !isFounderDbQuery &&
      /(flyer|affiche|poster|logo|carte\s+de\s+visite|banni[eè]re|d[eé]pliant|canva|miniature|catalogue|menu\s+restaurant)/i.test(normalizedPrompt);

    const isImageEditRequest =
      Boolean(hasImageAttachment) &&
      /(modifi|chang|remplac|corrig|met[st]?\s*[àa]\s*jour|retouch|supprim|ajoute|efface|enl[eè]ve|edit|update|replace|fix)/i.test(normalizedPrompt);

    const showHalftoneDesignLoader = isCanvaDesignRequest || isImageEditRequest;

    const isDocumentRequest =
      /(pdf|word|\.docx?|cours\s+pdf|document\s+word|fichier\s+word|fichier\s+pdf|exporter\s+en\s+pdf|exporter\s+en\s+word)/i.test(normalizedPrompt);

    const isDirectImageRequest =
      !socialVideoMatch &&
      !isDirectVideoRequest &&
      !hasImageAttachment &&
      !isCreatorPhotoQuery &&
      !isFounderDbQuery &&
      !isOpportunityOrLeadPrompt &&
      !isQuestionAboutMedia &&
      !isCanvaDesignRequest &&
      !isDocumentRequest && (
        normalizedPrompt.toLowerCase().startsWith('/image') ||
        normalizedPrompt.toLowerCase().startsWith('/imagine') ||
        /(g[eéèê]n[eéèê]r|cr[eéèê]|dessin|pein|illustr|fai[st]|faire|produi|r[eé]alis|rend|montr|donn|imagin|veux|souhait|draw|paint|generat|creat|make|design|show).*(image|dessin|illustration|visuel|portrait|photo|tableau d'art|peinture|picture|artwork|avatar|wallpaper|fond d'[eé]cran)/i.test(normalizedPrompt) ||
        /^(dessine|peins|illustre)(-moi|-nous)?\s+/i.test(normalizedPrompt) ||
        /^(une?\s+)?(image|photo|dessin|illustration|portrait|wallpaper|fond d'[eé]cran)\s+(de|d'|du|des|d'un|d'une|pour|sur|avec|about|of)/i.test(normalizedPrompt)
      );

    // Enforce daily quota limits for Free / Plus tiers before triggering generation
    if (isJobSearchChatPrompt) {
      const jobQuota = checkQuotaExceeded(effectivePlan, 'jobSearch', user?.uid);
      if (!jobQuota.allowed) {
        setError(
          settings.language === 'en'
            ? `Daily free job search limit reached (${jobQuota.used}/${jobQuota.limit}). Unlimited job & employer search is reserved for Plan Pro subscribers.`
            : `Limite quotidienne atteinte (${jobQuota.used}/${jobQuota.limit} recherche d'emploi gratuite aujourd'hui). La recherche d'emploi illimitée est réservée aux abonnés Plan Pro.`
        );
        setRequestedUpgradePlan('pro');
        return;
      }
    }

    if (isDirectImageRequest) {
      const imgQuota = checkQuotaExceeded(effectivePlan, 'image', user?.uid);
      if (!imgQuota.allowed) {
        const upgradeTarget: UserPlan = effectivePlan === 'free' ? 'plus' : 'pro';
        setError(
          settings.language === 'en'
            ? `Daily image limit reached (${imgQuota.used}/${imgQuota.limit}). Upgrade to ${getPlanById(upgradeTarget).name} for more HD images.`
            : `Limite quotidienne d'images atteinte (${imgQuota.used}/${imgQuota.limit}). Passez au ${getPlanById(upgradeTarget).name} pour continuer sans blocage.`
        );
        setRequestedUpgradePlan(upgradeTarget);
        return;
      }
    } else if (!isDirectVideoRequest && !socialVideoMatch) {
      const msgQuota = checkQuotaExceeded(effectivePlan, 'message', user?.uid);
      if (!msgQuota.allowed) {
        setError(
          settings.language === 'en'
            ? `Daily free message limit reached (${msgQuota.used}/${msgQuota.limit}). Upgrade to Plan Plus for unlimited messages.`
            : `Limite quotidienne gratuite atteinte (${msgQuota.used}/${msgQuota.limit} messages). Passez au Plan Plus pour discuter en illimité.`
        );
        setRequestedUpgradePlan('plus');
        return;
      }
    }

    let updatedUsage = incrementDailyUsage(
      isDirectImageRequest ? 'image' : 'message',
      user?.uid
    );
    if (isJobSearchChatPrompt) {
      updatedUsage = incrementDailyUsage('jobSearch', user?.uid);
    }
    setDailyUsage(updatedUsage);

    const assistantMessageId = generateId();
    const assistantMessage: Message = {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      ...(isDirectImageRequest || showHalftoneDesignLoader
        ? { mediaGenerating: 'image' as const, mediaProgress: 4 }
        : (isDirectVideoRequest && hasProVideoAccess) || socialVideoMatch
          ? { mediaGenerating: 'video' as const, mediaProgress: 4 }
          : {}),
    };

    setIsLoading(true);
    setError(null);
    abortControllerRef.current = new AbortController();

    // Update UI immediately with the assistant placeholder (halftone loader if image/video) and sync to Firestore
    await saveChatState(currentChatId, [...updatedMessages, assistantMessage], chatTitle);

    let latestStreamedText = "";
    let latestStreamedThoughts = "";

    const updateMediaProgress = (pct: number) => {
      updateLocalMessages(currentChatId!, [
        ...updatedMessages,
        {
          ...assistantMessage,
          mediaGenerating: isDirectVideoRequest || socialVideoMatch ? 'video' : 'image',
          mediaProgress: pct,
        },
      ]);
    };

    try {
      let responseContent = "";
      let responseThoughts = "";

      if (socialVideoMatch) {
        responseContent = await downloadSocialVideo(socialVideoMatch.url, {
          signal: abortControllerRef.current?.signal,
          onProgress: updateMediaProgress,
        });
        assistantMessage.content = responseContent;
      } else if (isDirectVideoRequest && !hasProVideoAccess) {
        responseContent =
          settings.language === 'en'
            ? `🎬 **AI Video Generation is reserved for Pro & Ultra plans**\n\nYour current plan (**${effectivePlan.toUpperCase()}**) does not include AI Video Generation.\n\n- **Plan Pro (12,559 FCFA / month)** : Unlocks **Tchoumi Titan** & AI Video Studio\n- **Plan Ultra (29,900 FCFA / month)** : Unlocks **Tchoumi Sovereign** & Priority HD Video\n\nClick **Upgrade** in the modal that just opened (or go to **Settings > Account & Plan**) to activate your Pro access with the Founder.`
            : `🎬 **La génération de vidéo IA est réservée aux formules Pro et Ultra**\n\nVotre formule actuelle (**${effectivePlan.toUpperCase()}**) n'inclut pas encore la création de vidéo.\n\n- **Plan Pro (12 559 FCFA / mois)** : Débloque **Tchoumi Titan** & la Génération de Vidéo IA\n- **Plan Ultra (29 900 FCFA / mois)** : Débloque **Tchoumi Sovereign** & la Vidéo HD prioritaire\n\nValidez votre passage au **Plan Pro** dans la fenêtre qui vient de s'ouvrir (ou dans **Paramètres > Compte & Abonnement**) pour débloquer cette fonctionnalité.`;
        assistantMessage.content = responseContent;
        setRequestedUpgradePlan('pro');
      } else if (isDirectVideoRequest && hasProVideoAccess) {
        responseContent = await generateVideo(content, {
          signal: abortControllerRef.current?.signal,
          onProgress: updateMediaProgress,
        });
        assistantMessage.content = responseContent;
      } else if (isDirectImageRequest) {
        responseContent = await generateImage(content, {
          signal: abortControllerRef.current?.signal,
          onProgress: updateMediaProgress,
        });
        assistantMessage.content = responseContent;
      } else {
        const selectedDef = getModelById(settings.selectedModel);
        const safeModelId = hasPlanAccess(effectivePlan, selectedDef.requiredPlan)
          ? selectedDef.id
          : 'tchoumi-pulse';
        const effectiveModelId = safeModelId;
        const effectiveCustomInstructions = settings.customInstructions;

        // Gather real Google Workspace context if user linked Workspace
        let workspaceContextText: string | undefined;
        let wsToken = getWorkspaceAccessToken();
        if (!wsToken && isWorkspaceLinked && !isDirectVideoRequest && promptNeedsWorkspace(content)) {
          try {
            const refreshed = await connectGoogleWorkspace({
              silent: true,
              loginHint: user?.email,
            });
            wsToken = refreshed.accessToken;
            setWorkspaceConnected(true);
          } catch {
            // Keep going cleanly if popup blocked/dismissed
          }
        }
        if (wsToken && !isDirectVideoRequest) {
          const wsResult = await gatherWorkspaceContextForPrompt(content, wsToken, settings.language);
          if (wsResult.tokenExpired) {
            clearWorkspaceAccessToken();
            setWorkspaceConnected(false);
          } else if (wsResult.contextText) {
            workspaceContextText = wsResult.contextText;
          }
        }

        // Stream response via server-side /api/chat SSE endpoint
        let designProgressTimer: number | null = null;
        if (showHalftoneDesignLoader) {
          const startedAt = Date.now();
          designProgressTimer = window.setInterval(() => {
            const elapsed = Date.now() - startedAt;
            const pct = Math.min(94, Math.max(5, Math.round(95 * (1 - Math.exp(-elapsed / 3800)))));
            updateMediaProgress(pct);
          }, 220);
        }

        let founderDbContext: string | undefined;
        if (isFounderIdentity(user?.email)) {
          try {
            founderDbContext = await gatherFounderDatabaseContext(content, user?.email);
          } catch {
            founderDbContext = undefined;
          }
        }

        // Learn from prompt if user introduces career details or product/zone, and build active career memory
        extractAndMergeProfileFromPrompt(content, user?.uid, user?.email, user?.displayName);
        const careerProfile = loadCareerProfile(user?.uid, user?.email, user?.displayName);
        const careerProfileContext = buildCareerProfileContext(careerProfile) || undefined;

        let streamResult: { text: string; thoughts: string };
        try {
          streamResult = await callGeminiStream(
            updatedMessages,
            effectiveModelId,
            (chunkText, chunkThoughts) => {
              latestStreamedText = chunkText;
              latestStreamedThoughts = chunkThoughts || "";
              if (showHalftoneDesignLoader) {
                return;
              }
              const streamingAssistantMsg: Message = {
                ...assistantMessage,
                mediaGenerating: undefined,
                mediaProgress: undefined,
                content: chunkText,
                ...(chunkThoughts ? { thoughts: chunkThoughts } : {}),
              };
              updateLocalMessages(currentChatId!, [...updatedMessages, streamingAssistantMsg]);
            },
            abortControllerRef.current?.signal,
            effectiveCustomInstructions,
            workspaceContextText,
            founderDbContext,
            careerProfileContext
          );
        } finally {
          if (designProgressTimer !== null) {
            window.clearInterval(designProgressTimer);
          }
        }

        if (showHalftoneDesignLoader) {
          updateMediaProgress(100);
        }

        responseContent = streamResult.text;
        responseThoughts = streamResult.thoughts;

        // Check if Gemini suggested an image or returned an action
        if (responseContent.includes('"action"') && (responseContent.includes('dalle') || responseContent.includes('text2im') || responseContent.includes('image'))) {
          let promptToUse = content;
          try {
            const parsed = JSON.parse(responseContent);
            if (parsed.action_input) {
              if (typeof parsed.action_input === 'string') {
                try {
                  const inner = JSON.parse(parsed.action_input);
                  if (inner.prompt) promptToUse = inner.prompt;
                } catch {
                  promptToUse = parsed.action_input;
                }
              } else if (parsed.action_input.prompt) {
                promptToUse = parsed.action_input.prompt;
              }
            }
          } catch {
            promptToUse = content;
          }
          updateMediaProgress(4);
          responseContent = await generateImage(promptToUse, {
            signal: abortControllerRef.current?.signal,
            onProgress: updateMediaProgress,
          });
        }

        assistantMessage.content = responseContent;
        if (responseThoughts) {
          assistantMessage.thoughts = responseThoughts;
        }
      }

      delete assistantMessage.mediaGenerating;
      delete assistantMessage.mediaProgress;

      // Final update after stream or image generation
      await saveChatState(currentChatId, [...updatedMessages, assistantMessage]);

    } catch (err: any) {
      if (!latestStreamedText.trim()) {
        await saveChatState(currentChatId, updatedMessages);
      } else {
        await saveChatState(currentChatId, [
          ...updatedMessages,
          {
            ...assistantMessage,
            content: latestStreamedText,
            ...(latestStreamedThoughts ? { thoughts: latestStreamedThoughts } : {}),
          },
        ]);
      }

      if (err.message !== "Generation aborted") {
        const readableError = err.message?.includes('projects/')
          ? "Une erreur de synchronisation est survenue lors de l'enregistrement de la discussion."
          : formatFriendlyErrorMessage(err);
        setError(readableError);
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsLoading(false);
      setWasInterrupted(true);
    }
  };

  const handleContinueGeneration = async () => {
    if (!activeChat || activeChat.messages.length === 0) return;
    
    const lastMessage = activeChat.messages[activeChat.messages.length - 1];
    if (lastMessage.role !== 'assistant') return;

    setIsLoading(true);
    setError(null);
    setWasInterrupted(false);
    abortControllerRef.current = new AbortController();

    try {
      let founderDbContext: string | undefined;
      if (isFounderIdentity(user?.email)) {
        try {
          const lastUserPrompt = [...activeChat.messages].reverse().find((m) => m.role === 'user')?.content || '';
          founderDbContext = await gatherFounderDatabaseContext(lastUserPrompt, user?.email);
        } catch {
          founderDbContext = undefined;
        }
      }

      const careerProfileContext =
        buildCareerProfileContext(
          loadCareerProfile(user?.uid, user?.email, user?.displayName)
        ) || undefined;

      const streamResult = await callGeminiStream(
        activeChat.messages,
        settings.selectedModel || 'gemini-4-hydrogen',
        (chunkText, chunkThoughts) => {
          const updatedMessages = activeChat.messages.map((m, idx) => 
            idx === activeChat.messages.length - 1 
              ? {
                  ...m,
                  content: lastMessage.content + chunkText,
                  ...(chunkThoughts ? { thoughts: (lastMessage.thoughts || '') + chunkThoughts } : {}),
                }
              : m
          );

          if (user) {
            setChats(prev => prev.map(c => 
              c.id === activeChatId ? { ...c, messages: updatedMessages } : c
            ));
          } else {
            setGuestChats(prev => prev.map(c => 
              c.id === activeChatId ? { ...c, messages: updatedMessages } : c
            ));
          }
        },
        abortControllerRef.current?.signal,
        settings.customInstructions,
        undefined,
        founderDbContext,
        careerProfileContext
      );

      const finalMessages = activeChat.messages.map((m, idx) => 
        idx === activeChat.messages.length - 1 
          ? {
              ...m,
              content: lastMessage.content + streamResult.text,
              ...(streamResult.thoughts ? { thoughts: (lastMessage.thoughts || '') + streamResult.thoughts } : {}),
            }
          : m
      );

      if (user) {
        await setDoc(doc(db, 'users', user.uid, 'chats', activeChatId!), sanitizeForFirestore({
          messages: finalMessages,
          updatedAt: Date.now(),
          userId: user.uid,
        }), { merge: true });
      } else {
        setGuestChats(prev => prev.map(c => 
          c.id === activeChatId ? { ...c, messages: finalMessages } : c
        ));
      }
    } catch (err: any) {
      if (err.message !== "Generation aborted") {
        setError(formatFriendlyErrorMessage(err));
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleEditMessage = async (id: string, newContent: string) => {
    if (!activeChatId || !activeChat) return;

    const messageIndex = activeChat.messages.findIndex(m => m.id === id);
    if (messageIndex === -1) return;

    // Truncate history after the edited message
    const updatedMessages = activeChat.messages.slice(0, messageIndex + 1).map(m => 
      m.id === id ? { ...m, content: newContent } : m
    );

    const updatedTitle = messageIndex === 0 ? newContent.slice(0, 30) + (newContent.length > 30 ? '...' : '') : activeChat.title;

    if (user) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'chats', activeChatId), sanitizeForFirestore({
          messages: updatedMessages,
          title: updatedTitle,
          updatedAt: Date.now(),
          userId: user.uid,
        }), { merge: true });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/chats/${activeChatId}`);
      }
    } else {
      setGuestChats(prev => prev.map(c => 
        c.id === activeChatId 
          ? { ...c, messages: updatedMessages, title: updatedTitle } 
          : c
      ));
    }

    // Re-trigger generation using the truncated history
    handleSendMessage(newContent, undefined, updatedMessages);
  };

  const handleRetryMessage = async (messageId?: string) => {
    if (!activeChatId || !activeChat || activeChat.messages.length === 0) return;

    setError(null);
    setWasInterrupted(false);

    let targetIndex = activeChat.messages.length - 1;
    if (messageId) {
      const foundIdx = activeChat.messages.findIndex(m => m.id === messageId);
      if (foundIdx !== -1) {
        targetIndex = foundIdx;
      }
    }

    // If the targeted message is an assistant message, we locate the user prompt right before it
    let userMsgIndex = targetIndex;
    if (activeChat.messages[targetIndex].role === 'assistant') {
      userMsgIndex = targetIndex - 1;
    }

    if (userMsgIndex < 0) return;
    const userMsg = activeChat.messages[userMsgIndex];

    // Truncate history to the user message
    const truncatedHistory = activeChat.messages.slice(0, userMsgIndex + 1);

    // Re-trigger generation
    await handleSendMessage(userMsg.content, userMsg.attachments, truncatedHistory);
  };

  const handleSaveVoiceTranscript = async (turns: VoiceTranscriptTurn[]) => {
    if (!turns || turns.length === 0) return;

    const now = Date.now();
    const voiceMessages: Message[] = turns.map((t, index) => ({
      id: generateId(),
      role: t.role,
      content: t.text,
      timestamp: now + index,
    }));

    const firstUserLine = turns.find((t) => t.role === 'user')?.text || turns[0].text;
    const defaultTitle = firstUserLine.slice(0, 32) + (firstUserLine.length > 32 ? '...' : '');

    if (!activeChatId || !activeChat) {
      const newChatId = generateId();
      const newChat: Chat = {
        id: newChatId,
        title: defaultTitle || 'Tchoumi Voice',
        messages: voiceMessages,
        createdAt: now,
      };

      if (user) {
        try {
          await setDoc(
            doc(db, 'users', user.uid, 'chats', newChatId),
            sanitizeForFirestore({ ...newChat, userId: user.uid })
          );
          setActiveChatId(newChatId);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/chats/${newChatId}`);
        }
      } else {
        setGuestChats((prev) => [newChat, ...prev]);
        setActiveChatId(newChatId);
      }
      return;
    }

    const updatedMessages = [...activeChat.messages, ...voiceMessages];
    const updatedTitle =
      activeChat.title && activeChat.title !== 'Nouveau Chat'
        ? activeChat.title
        : defaultTitle || 'Tchoumi Voice';

    if (user) {
      try {
        await setDoc(
          doc(db, 'users', user.uid, 'chats', activeChatId),
          sanitizeForFirestore({
            messages: updatedMessages,
            title: updatedTitle,
            updatedAt: now,
            userId: user.uid,
          }),
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/chats/${activeChatId}`);
      }
    } else {
      setGuestChats((prev) =>
        prev.map((c) =>
          c.id === activeChatId ? { ...c, messages: updatedMessages, title: updatedTitle } : c
        )
      );
    }
  };

  if (!isAuthReady) return null;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#0e0f13]">
      <AnimatePresence>
        {isAppLoading && <LoadingScreen key="loading" language={settings.language} />}
      </AnimatePresence>

      {/* Login Prompt Modal */}
      <AnimatePresence>
        {showLoginPrompt && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-sm"
            onClick={() => {
              setLoginError(null);
              setShowLoginPrompt(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-[410px] w-full bg-[#242428] p-7 sm:p-8 rounded-[28px] border border-white/10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)] overflow-hidden"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={() => {
                  setLoginError(null);
                  setShowLoginPrompt(false);
                }}
                className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                title={settings.language === 'en' ? 'Close' : 'Fermer'}
                aria-label={settings.language === 'en' ? 'Close' : 'Fermer'}
              >
                <X size={18} />
              </button>

              {/* Header */}
              <div className="flex flex-col items-center text-center pt-1">
                <div className="w-12 h-12 rounded-2xl overflow-hidden bg-[#0a0b12] border border-white/15 shadow-lg mb-4">
                  <img
                    src={AI_AVATAR_URL}
                    alt="Tchoumi IA"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.fallbackTried) {
                        img.dataset.fallbackTried = '1';
                        img.src = '/tchoumiia.jpg';
                      }
                    }}
                  />
                </div>

                <h2 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-white">
                  {translations[settings.language].loginModal.welcome}
                </h2>
                <p className="mt-2.5 text-[13.5px] sm:text-sm text-gray-300/90 max-w-xs mx-auto leading-relaxed">
                  {translations[settings.language].loginModal.subtitle}
                </p>
              </div>

              {/* Inline Login Error */}
              {loginError && (
                <div className="mt-5 p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-start gap-2 text-left">
                  <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed break-words">{loginError}</span>
                </div>
              )}

              {/* Action Buttons (Google only) */}
              <div className="mt-6 flex flex-col gap-3">
                <button
                  type="button"
                  disabled={isLoggingIn}
                  onClick={async () => {
                    setLoginError(null);
                    setIsLoggingIn(true);
                    try {
                      await loginWithGoogle();
                      setShowLoginPrompt(false);
                    } catch (err: any) {
                      setLoginError(
                        err?.message ||
                          (settings.language === 'en'
                            ? 'Unable to sign in with Google.'
                            : 'Impossible de se connecter avec Google.')
                      );
                    } finally {
                      setIsLoggingIn(false);
                    }
                  }}
                  className="w-full py-3.5 px-5 rounded-full border border-white/20 bg-white/[0.03] hover:bg-white/[0.09] disabled:opacity-60 text-white font-medium text-[15px] flex items-center justify-center gap-3 transition-all active:scale-[0.98] cursor-pointer"
                >
                  {isLoggingIn ? (
                    <Loader2 size={17} className="animate-spin text-white shrink-0" />
                  ) : (
                    <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                      />
                    </svg>
                  )}
                  <span>{translations[settings.language].loginModal.googleSignIn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLoginError(null);
                    setShowLoginPrompt(false);
                  }}
                  className="w-full py-2.5 rounded-full text-gray-400 hover:text-white hover:bg-white/5 transition-colors text-xs font-medium cursor-pointer"
                >
                  {translations[settings.language].loginModal.guestMode}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Sidebar Backdrop */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px] md:hidden"
          onClick={() => setIsSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <div
        className={`fixed md:relative z-40 h-full transition-all duration-300 ease-in-out shrink-0 overflow-hidden ${
          isSidebarOpen
            ? 'translate-x-0 w-64 sm:w-[272px]'
            : '-translate-x-full md:translate-x-0 w-64 sm:w-[272px] md:w-0'
        }`}
      >
        <Sidebar
          chats={currentChats}
          activeChatId={activeChatId}
          activeView={activeView}
          language={settings.language}
          user={user}
          plan={settings.plan || 'free'}
          onNewChat={() => {
            setActiveView('chat');
            handleNewChat();
          }}
          onSelectChat={(id) => {
            // Auto-delete previous empty chat if switching
            if (activeChatId && activeChatId !== id) {
              const prevChat = currentChats.find(c => c.id === activeChatId);
              if (prevChat && prevChat.messages.length === 0) {
                handleDeleteChat(activeChatId);
              }
            }
            setActiveChatId(id);
            setActiveView('chat');
            if (window.innerWidth < 768) setIsSidebarOpen(false);
          }}
          onDeleteChat={handleDeleteChat}
          onOpenSettings={(cat) => {
            if (!user) {
              setShowLoginPrompt(true);
              return;
            }
            if (cat) setSettingsCategory(cat);
            setActiveView('settings');
          }}
          onQuickImageMode={() => {
            setActiveView('chat');
            handleNewChat();
          }}
          onOpenOpportunityStudio={() => {
            setActiveView('radar');
            if (window.innerWidth < 768) setIsSidebarOpen(false);
          }}
          onLogin={() => setShowLoginPrompt(true)}
          onClose={() => setIsSidebarOpen(false)}
        />
      </div>

      {/* Main Content */}
      <main className="flex-1 min-w-0 h-full relative overflow-hidden">
        <ChatArea
          messages={activeChat?.messages || []}
          settings={settings}
          userPhotoURL={user?.photoURL}
          userEmail={user?.email}
          userDisplayName={user?.displayName}
          userUid={user?.uid}
          isLoggedIn={!!user}
          dailyUsage={dailyUsage}
          onDailyUsageChange={setDailyUsage}
          paymentBanner={paymentBanner}
          onDismissPaymentBanner={() => setPaymentBanner(null)}
          onPlanActivated={applyVerifiedSasPayProof}
          settingsCategory={settingsCategory}
          onSettingsCategoryChange={setSettingsCategory}
          onSendMessage={handleSendMessage}
          onUpdateSettings={setSettings}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onLogin={() => setShowLoginPrompt(true)}
          isSidebarOpen={isSidebarOpen}
          isLoading={isLoading}
          error={error}
          activeView={activeView === 'settings' && !user ? 'chat' : activeView}
          onViewChange={(view) => {
            if (view === 'settings' && !user) {
              setShowLoginPrompt(true);
              return;
            }
            setActiveView(view);
          }}
          onClearHistory={handleClearHistory}
          onStopGeneration={handleStopGeneration}
          onContinueGeneration={handleContinueGeneration}
          onEditMessage={handleEditMessage}
          onRetry={handleRetryMessage}
          onOpenLiveVoice={() => {
            if (moderationStatus === 'suspended') {
              setError(
                settings.language === 'en'
                  ? `Your account has been suspended by Tchoumi AI administration.${moderationReason ? ` Reason: ${moderationReason}` : ''}`
                  : `Votre compte a été suspendu par l'administration Tchoumi IA.${moderationReason ? ` Motif : ${moderationReason}` : ''}`
              );
              return;
            }
            const currentPlan: UserPlan = settings.plan || 'free';
            const voiceQuota = checkQuotaExceeded(currentPlan, 'voice', user?.uid);
            if (!voiceQuota.allowed) {
              setError(
                settings.language === 'en'
                  ? 'Daily free voice limit reached (1 session/day). Upgrade to Plan Plus for unlimited Tchoumi Voice.'
                  : 'Limite quotidienne vocale gratuite atteinte (1 session/jour). Passez au Plan Plus pour Tchoumi Voice illimité.'
              );
              setRequestedUpgradePlan('plus');
              return;
            }
            setDailyUsage(incrementDailyUsage('voice', user?.uid));
            setShowLiveVoice(true);
          }}
          requestedUpgradePlan={requestedUpgradePlan}
          onClearRequestedUpgradePlan={() => setRequestedUpgradePlan(null)}
          wasInterrupted={wasInterrupted}
          workspaceConnected={isWorkspaceLinked}
          onOpenWorkspacePromo={() => {
            setWorkspaceError(null);
            setShowWorkspacePromo(true);
          }}
          onConnectWorkspace={handleConnectWorkspace}
          onDisconnectWorkspace={handleDisconnectWorkspace}
          moderationStatus={moderationStatus}
          moderationReason={moderationReason}
        />
      </main>

      <WorkspacePromoCard
        isOpen={showWorkspacePromo}
        language={settings.language}
        isConnecting={isConnectingWorkspace}
        error={workspaceError}
        onTryIt={() => {
          void handleConnectWorkspace().catch(() => {
            // error displayed inside promo card
          });
        }}
        onNotNow={handleDismissWorkspacePromo}
      />

      <LiveVoiceModal
        isOpen={showLiveVoice}
        language={settings.language}
        customInstructions={settings.customInstructions}
        onClose={() => setShowLiveVoice(false)}
        onSaveTranscript={handleSaveVoiceTranscript}
      />
    </div>
  );
}


