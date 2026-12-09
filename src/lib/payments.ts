import { auth } from "../firebase";
import { ActiveSubscriptionProof, UserPlan } from "../types";
import { PLAN_LIMITS } from "./models";

export interface SasPayConfig {
  enabled: boolean;
  mode: "sandbox" | "live";
  currency: string;
}

export interface PendingSasPayCheckout {
  checkoutToken: string;
  sessionId: string;
  requestId: string;
  plan: "plus" | "pro" | "ultra";
  email: string;
  fullName: string;
  phone: string;
  amountFcfa: number;
  createdAt: number;
}

const PENDING_SASPAY_KEY = "tchoumi_pending_saspay";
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

export async function fetchSasPayConfig(): Promise<SasPayConfig> {
  try {
    const resp = await fetch("/api/payments/saspay/config");
    if (!resp.ok) {
      return { enabled: false, mode: "live", currency: "XAF" };
    }
    return (await resp.json()) as SasPayConfig;
  } catch {
    return { enabled: false, mode: "live", currency: "XAF" };
  }
}

export async function createSasPayCheckout(params: {
  plan: "plus" | "pro" | "ultra";
  fullName: string;
  phone: string;
}): Promise<{
  checkoutUrl: string;
  sessionId: string;
  requestId: string;
  checkoutToken: string;
  amountFcfa: number;
  currency: string;
  mode: "sandbox" | "live";
}> {
  const headers = await getAuthHeaders();
  const returnOrigin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://tchoumi-ia.com";

  const resp = await fetch("/api/payments/saspay/create-checkout", {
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
      String(data?.error || "Impossible d'initialiser la session de paiement SasPay.")
    );
  }
  return data;
}

export async function verifySasPayCheckout(checkoutToken: string): Promise<{
  verified: boolean;
  status?: string;
  requestId?: string;
  sessionId?: string;
  subscriptionProof?: ActiveSubscriptionProof;
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch("/api/payments/saspay/verify", {
    method: "POST",
    headers,
    body: JSON.stringify({ checkoutToken }),
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(String(data?.error || "Impossible de vérifier le paiement SasPay."));
  }
  return data;
}

export async function validateStoredSubscriptionProof(
  token: string
): Promise<{ valid: boolean; plan?: "plus" | "pro" | "ultra"; expiresAt?: number }> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch("/api/payments/saspay/validate-proof", {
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

export function savePendingSasPayCheckout(pending: PendingSasPayCheckout) {
  try {
    localStorage.setItem(PENDING_SASPAY_KEY, JSON.stringify(pending));
  } catch {
    // ignore storage errors
  }
}

export function getPendingSasPayCheckout(): PendingSasPayCheckout | null {
  try {
    const raw = localStorage.getItem(PENDING_SASPAY_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PendingSasPayCheckout;
  } catch {
    return null;
  }
}

export function clearPendingSasPayCheckout() {
  try {
    localStorage.removeItem(PENDING_SASPAY_KEY);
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
        };
      }
    }
  } catch {
    // ignore
  }
  return { date: today, messagesCount: 0, imagesCount: 0, voiceCount: 0 };
}

export function incrementDailyUsage(
  kind: "message" | "image" | "voice",
  uid?: string | null
): DailyUsage {
  const current = getDailyUsage(uid);
  const next: DailyUsage = {
    ...current,
    messagesCount: current.messagesCount + (kind === "message" ? 1 : 0),
    imagesCount: current.imagesCount + (kind === "image" ? 1 : 0),
    voiceCount: current.voiceCount + (kind === "voice" ? 1 : 0),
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
  kind: "message" | "image" | "voice",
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
  const limit = limits.dailyVoiceSessions;
  return {
    allowed: limit === null || usage.voiceCount < limit,
    used: usage.voiceCount,
    limit,
  };
}
