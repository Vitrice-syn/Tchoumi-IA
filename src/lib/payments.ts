import { auth } from "../firebase";
import { ActiveSubscriptionProof, UserPlan } from "../types";
import { PLAN_LIMITS } from "./models";

export interface ChariowConfig {
  enabled: boolean;
  currency: string;
  storeProductsConfigured?: boolean;
}

export interface PendingChariowCheckout {
  checkoutToken: string;
  saleId: string;
  requestId: string;
  plan: "plus" | "pro" | "ultra";
  email: string;
  fullName: string;
  phone: string;
  amountFcfa: number;
  createdAt: number;
}

const PENDING_CHARIOW_KEY = "tchoumi_pending_chariow";
const PROOF_STORAGE_PREFIX = "tchoumi_sub_proof_";
const DAILY_USAGE_PREFIX = "tchoumi_daily_usage_";

async function getAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error("Connexion Google requise pour continuer.");
  }
  const idToken = await currentUser.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
    "Content-Type": "application/json",
  };
}

export async function fetchChariowConfig(): Promise<ChariowConfig> {
  try {
    const resp = await fetch("/api/payments/chariow/config");
    if (!resp.ok) {
      return { enabled: false, currency: "XAF" };
    }
    return (await resp.json()) as ChariowConfig;
  } catch {
    return { enabled: false, currency: "XAF" };
  }
}

export async function createChariowCheckout(params: {
  plan: "plus" | "pro" | "ultra";
  fullName: string;
  phone: string;
  countryCode?: string;
}): Promise<{
  immediateCompleted?: boolean;
  checkoutUrl?: string;
  saleId: string;
  requestId: string;
  checkoutToken?: string;
  amountFcfa: number;
  currency: string;
  subscriptionProof?: ActiveSubscriptionProof;
}> {
  const headers = await getAuthHeaders();
  const returnOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://tchoumi-ia.com";

  const resp = await fetch("/api/payments/chariow/create-checkout", {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...params,
      returnOrigin,
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(
      String(data?.error || "Impossible d'initialiser la session de paiement en ligne.")
    );
  }
  return data;
}

export async function verifyChariowCheckout(
  checkoutToken: string,
  saleId?: string | null
): Promise<{
  verified: boolean;
  status?: string;
  requestId?: string;
  saleId?: string;
  subscriptionProof?: ActiveSubscriptionProof;
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch("/api/payments/chariow/verify", {
    method: "POST",
    headers,
    body: JSON.stringify({
      checkoutToken,
      ...(saleId ? { saleId } : {}),
    }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(String(data?.error || "Impossible de vérifier le paiement en ligne."));
  }
  return data;
}

export async function validateStoredSubscriptionProof(
  token: string
): Promise<{ valid: boolean; plan?: "plus" | "pro" | "ultra"; expiresAt?: number }> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch("/api/payments/chariow/validate-proof", {
      method: "POST",
      headers,
      body: JSON.stringify({ token }),
    });
    if (!resp.ok) return { valid: false };
    return (await resp.json()) as {
      valid: boolean;
      plan?: "plus" | "pro" | "ultra";
      expiresAt?: number;
    };
  } catch {
    return { valid: false };
  }
}

export function savePendingChariowCheckout(pending: PendingChariowCheckout) {
  try {
    localStorage.setItem(PENDING_CHARIOW_KEY, JSON.stringify(pending));
  } catch {
    // ignore storage errors
  }
}

export function getPendingChariowCheckout(): PendingChariowCheckout | null {
  try {
    const raw = localStorage.getItem(PENDING_CHARIOW_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingChariowCheckout;
  } catch {
    return null;
  }
}

export function clearPendingChariowCheckout() {
  try {
    localStorage.removeItem(PENDING_CHARIOW_KEY);
  } catch {
    // ignore
  }
}

export function saveLocalSubscriptionProof(uid: string, proof: ActiveSubscriptionProof) {
  try {
    localStorage.setItem(`${PROOF_STORAGE_PREFIX}${uid}`, JSON.stringify(proof));
  } catch {
    // ignore
  }
}

export function getLocalSubscriptionProof(uid: string): ActiveSubscriptionProof | null {
  try {
    const raw = localStorage.getItem(`${PROOF_STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveSubscriptionProof;
    if (!parsed?.token || (parsed.expiresAt && parsed.expiresAt <= Date.now())) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// ==========================================
// DAILY QUOTA TRACKING (Free vs Paid Tiers)
// ==========================================
export interface DailyUsage {
  date: string;
  messagesCount: number;
  imagesCount: number;
  voiceCount: number;
  jobSearchCount: number;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDailyUsage(uid?: string | null): DailyUsage {
  const today = getTodayKey();
  const storageKey = `${DAILY_USAGE_PREFIX}${uid || "guest"}`;
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyUsage;
      if (parsed && parsed.date === today) {
        return {
          date: today,
          messagesCount: Number(parsed.messagesCount) || 0,
          imagesCount: Number(parsed.imagesCount) || 0,
          voiceCount: Number(parsed.voiceCount) || 0,
          jobSearchCount: Number(parsed.jobSearchCount) || 0,
        };
      }
    }
  } catch {
    // ignore
  }
  return { date: today, messagesCount: 0, imagesCount: 0, voiceCount: 0, jobSearchCount: 0 };
}

export function incrementDailyUsage(
  kind: "message" | "image" | "voice" | "jobSearch",
  uid?: string | null
): DailyUsage {
  const current = getDailyUsage(uid);
  const next: DailyUsage = {
    ...current,
    messagesCount: current.messagesCount + (kind === "message" ? 1 : 0),
    imagesCount: current.imagesCount + (kind === "image" ? 1 : 0),
    voiceCount: current.voiceCount + (kind === "voice" ? 1 : 0),
    jobSearchCount: current.jobSearchCount + (kind === "jobSearch" ? 1 : 0),
  };
  try {
    localStorage.setItem(`${DAILY_USAGE_PREFIX}${uid || "guest"}`, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function checkQuotaExceeded(
  plan: UserPlan,
  kind: "message" | "image" | "voice" | "jobSearch",
  uid?: string | null
): { allowed: boolean; used: number; limit: number | null } {
  const limits = PLAN_LIMITS[plan] || PLAN_LIMITS.free;
  const usage = getDailyUsage(uid);

  if (kind === "message") {
    const limit = limits.dailyMessages;
    return {
      allowed: limit === null || usage.messagesCount < limit,
      used: usage.messagesCount,
      limit,
    };
  }
  if (kind === "image") {
    const limit = limits.dailyImages;
    return {
      allowed: limit === null || usage.imagesCount < limit,
      used: usage.imagesCount,
      limit,
    };
  }
  if (kind === "jobSearch") {
    const limit = limits.dailyJobSearches;
    return {
      allowed: limit === null || usage.jobSearchCount < limit,
      used: usage.jobSearchCount,
      limit,
    };
  }
  const limit = limits.dailyVoiceSessions;
  return {
    allowed: limit === null || usage.voiceCount < limit,
    used: usage.voiceCount,
    limit,
  };
}
