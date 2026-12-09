import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";
import { WebSocketServer, WebSocket } from "ws";
import dotenv from "dotenv";
import { TCHOUMI_SYSTEM_PROMPT } from "./src/lib/systemPrompt";
import { getModelById, TCHOUMI_MODELS, TCHOUMI_PLANS } from "./src/lib/models";

dotenv.config({ path: ".env.local" });
dotenv.config();

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.join(process.cwd(), "firebase-applet-config.json");
    const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
    return String(parsed?.projectId || "tchoumi-ia-a5331");
  } catch {
    return "tchoumi-ia-a5331";
  }
}

const firebaseAdminApp = getAdminApps().length
  ? getAdminApp()
  : initializeAdminApp({ projectId: getFirebaseProjectId() });

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Body parsing with rawBody preservation for webhook HMAC verification and file attachment support
app.use(
  express.json({
    limit: "50mb",
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

const ALLOWED_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  ...TCHOUMI_MODELS.map((m) => m.id),
]);

function getServerGeminiApiKey(): string {
  const raw =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    "";
  return raw.trim().replace(/^["']|["']$/g, "");
}

function createGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getServerGeminiApiKey(),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function createGeminiLiveClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getServerGeminiApiKey(),
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// API Health Check
app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: Date.now(),
    hasServerKey: !!getServerGeminiApiKey(),
  });
});

// API Config Check (Allows client to know if server key is available)
app.get("/api/config", (_req, res) => {
  res.json({
    hasServerApiKey: !!getServerGeminiApiKey(),
    defaultModel: "gemini-4-hydrogen",
  });
});

// ==========================================
// SASPAY PAYMENT GATEWAY INTEGRATION (api.saspay.me)
// ==========================================
const EPHEMERAL_PAYMENT_SECRET = crypto.randomBytes(32).toString("hex");
const verifiedSasPaySessions = new Map<
  string,
  { status: string; amount?: string; currency?: string; email?: string; receivedAt: number }
>();

function getSasPayConfig() {
  const secretKey = (process.env.SASPAY_SECRET_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const webhookSecret = (process.env.SASPAY_WEBHOOK_SECRET || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const isSandbox = secretKey.startsWith("sk_test_");
  const envBase = (process.env.SASPAY_API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const baseUrl = envBase
    ? envBase
    : isSandbox
      ? "https://sandbox-api.saspay.me/api/v1"
      : "https://api.saspay.me/api/v1";
  return {
    secretKey,
    webhookSecret,
    isSandbox,
    baseUrl,
    enabled: Boolean(secretKey),
  };
}

function getPaymentSigningSecret(): string {
  const { webhookSecret, secretKey } = getSasPayConfig();
  return webhookSecret || secretKey || EPHEMERAL_PAYMENT_SECRET;
}

function signHmacToken(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getPaymentSigningSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

function verifyHmacToken<T extends Record<string, unknown>>(token: string): T | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, providedSig] = parts;
  if (!body || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getPaymentSigningSecret())
    .update(body)
    .digest("base64url");

  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf-8")) as T;
  } catch {
    return null;
  }
}

async function verifyFirebaseBearer(
  req: express.Request
): Promise<{ uid: string; email: string } | null> {
  const authHeader = String(req.headers.authorization || "");
  if (!authHeader.startsWith("Bearer ")) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  try {
    const decoded = await getAdminAuth(firebaseAdminApp).verifyIdToken(idToken);
    const email = (decoded.email || "").toLowerCase().trim();
    if (!decoded.uid || !email || decoded.email_verified === false) {
      return null;
    }
    return { uid: decoded.uid, email };
  } catch (err) {
    console.warn("[Auth] Failed Firebase ID token check:", err);
    return null;
  }
}

function normalizeReturnOrigin(rawOrigin: unknown): string {
  const fallback = (process.env.APP_URL || "https://tchoumi-ia.com").trim().replace(/\/+$/, "");
  if (typeof rawOrigin !== "string" || !rawOrigin.trim()) return fallback;
  try {
    const parsed = new URL(rawOrigin.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return fallback;
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return fallback;
  }
}

function isSasPayPaidStatus(status: unknown): boolean {
  const s = String(status || "").toUpperCase().trim();
  return s === "PAID" || s === "SUCCESS" || s === "SUCCEEDED" || s === "COMPLETED";
}

app.get("/api/payments/saspay/config", (_req, res) => {
  const cfg = getSasPayConfig();
  res.json({
    enabled: cfg.enabled,
    mode: cfg.isSandbox ? "sandbox" : "live",
    currency: "XAF",
  });
});

app.post("/api/payments/saspay/create-checkout", async (req, res) => {
  const authUser = await verifyFirebaseBearer(req);
  if (!authUser) {
    return res.status(401).json({
      error: "Connexion Google requise avec un e-mail vérifié pour souscrire à un abonnement.",
    });
  }

  const cfg = getSasPayConfig();
  if (!cfg.enabled) {
    return res.status(503).json({
      error:
        "La passerelle SasPay n'est pas encore configurée sur le serveur (variable SASPAY_SECRET_KEY manquante).",
    });
  }

  const { plan, fullName, phone, returnOrigin } = req.body ?? {};
  if (plan !== "plus" && plan !== "pro" && plan !== "ultra") {
    return res.status(400).json({ error: "Formule d'abonnement invalide." });
  }

  const planDef = TCHOUMI_PLANS.find((p) => p.id === plan);
  if (!planDef || planDef.priceFcfa <= 0) {
    return res.status(400).json({ error: "Tarif introuvable pour cette formule." });
  }

  const cleanName = typeof fullName === "string" ? fullName.trim().slice(0, 120) : "";
  const cleanPhone = typeof phone === "string" ? phone.trim().slice(0, 40) : "";
  if (cleanName.length < 2) {
    return res.status(400).json({ error: "Veuillez saisir votre nom complet." });
  }
  if (cleanPhone.length < 6) {
    return res.status(400).json({ error: "Veuillez saisir un numéro de téléphone valide." });
  }

  const requestId = `req_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const origin = normalizeReturnOrigin(returnOrigin);
  const returnUrl = `${origin}/?saspay_return=1&ref=${encodeURIComponent(requestId)}`;

  try {
    const saspayResp = await fetch(`${cfg.baseUrl}/checkout-sessions/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.secretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        amount: planDef.priceFcfa.toFixed(2),
        currency: "XAF",
        description: `Tchoumi IA - ${planDef.name} (1 mois) · ${authUser.email}`,
        return_url: returnUrl,
        customer_email: authUser.email,
        customer_name: cleanName,
        metadata: {
          request_id: requestId,
          uid: authUser.uid,
          email: authUser.email,
          plan,
          phone: cleanPhone,
        },
      }),
    });

    const jsonBody = (await saspayResp.json().catch(() => ({}))) as Record<string, any>;
    const data = (jsonBody?.data && typeof jsonBody.data === "object" ? jsonBody.data : jsonBody) as Record<
      string,
      any
    >;

    if (!saspayResp.ok || !data?.checkout_url) {
      const apiMsg =
        jsonBody?.message ||
        jsonBody?.error ||
        jsonBody?.detail ||
        `SasPay HTTP ${saspayResp.status}`;
      console.warn("[SasPay] create-checkout failed:", saspayResp.status, jsonBody);
      return res.status(502).json({
        error: `Impossible d'initialiser le paiement SasPay (${String(apiMsg)}).`,
      });
    }

    const checkoutUrl = String(data.checkout_url);
    let parsedCheckout: URL;
    try {
      parsedCheckout = new URL(checkoutUrl);
    } catch {
      return res.status(502).json({ error: "URL de paiement SasPay invalide." });
    }
    if (parsedCheckout.protocol !== "https:") {
      return res.status(502).json({ error: "URL de paiement SasPay non sécurisée." });
    }

    const sessionId = String(data.id || data.session_id || data.slug || requestId);
    const checkoutToken = signHmacToken({
      requestId,
      sessionId,
      uid: authUser.uid,
      email: authUser.email,
      plan,
      amountFcfa: planDef.priceFcfa,
      issuedAt: Date.now(),
    });

    return res.json({
      checkoutUrl,
      sessionId,
      requestId,
      checkoutToken,
      amountFcfa: planDef.priceFcfa,
      currency: "XAF",
      mode: cfg.isSandbox ? "sandbox" : "live",
    });
  } catch (err) {
    console.error("[SasPay] create-checkout exception:", err);
    return res.status(502).json({
      error: "Erreur de connexion avec la passerelle SasPay. Veuillez réessayer.",
    });
  }
});

app.post("/api/payments/saspay/verify", async (req, res) => {
  const authUser = await verifyFirebaseBearer(req);
  if (!authUser) {
    return res.status(401).json({ error: "Authentification Google requise." });
  }

  const { checkoutToken } = req.body ?? {};
  const tokenData = verifyHmacToken<{
    requestId: string;
    sessionId: string;
    uid: string;
    email: string;
    plan: "plus" | "pro" | "ultra";
    amountFcfa: number;
    issuedAt: number;
  }>(String(checkoutToken || ""));

  if (!tokenData) {
    return res.status(400).json({ error: "Jeton de session de paiement invalide ou expiré." });
  }
  if (tokenData.uid !== authUser.uid || tokenData.email !== authUser.email) {
    return res.status(403).json({
      error: "Ce paiement appartient à un autre compte Google.",
    });
  }
  if (Date.now() - tokenData.issuedAt > 7 * 24 * 60 * 60 * 1000) {
    return res.status(400).json({ error: "Session de paiement expirée." });
  }

  const cfg = getSasPayConfig();
  if (!cfg.enabled) {
    return res.status(503).json({ error: "Passerelle SasPay non configurée." });
  }

  let confirmedPaid = false;
  let remoteStatus = "PENDING";

  const webhookMatch = verifiedSasPaySessions.get(tokenData.sessionId);
  if (webhookMatch && isSasPayPaidStatus(webhookMatch.status)) {
    confirmedPaid = true;
    remoteStatus = webhookMatch.status;
  }

  if (!confirmedPaid) {
    try {
      const checkResp = await fetch(
        `${cfg.baseUrl}/checkout-sessions/${encodeURIComponent(tokenData.sessionId)}/`,
        {
          headers: {
            Authorization: `Bearer ${cfg.secretKey}`,
            Accept: "application/json",
          },
        }
      );

      if (checkResp.ok) {
        const jsonBody = (await checkResp.json().catch(() => ({}))) as Record<string, any>;
        const data = (jsonBody?.data && typeof jsonBody.data === "object" ? jsonBody.data : jsonBody) as Record<
          string,
          any
        >;
        remoteStatus = String(
          data?.status || data?.payment_status || data?.transaction?.status || "PENDING"
        );
        const txStatus = data?.transaction?.status;
        const paidAmountRaw = data?.amount ?? data?.transaction?.amount;
        const paidCurrency = String(data?.currency || data?.transaction?.currency || "XAF").toUpperCase();
        const paidAmountNum = paidAmountRaw !== undefined ? Number(paidAmountRaw) : tokenData.amountFcfa;

        if (
          (isSasPayPaidStatus(remoteStatus) || isSasPayPaidStatus(txStatus)) &&
          paidCurrency === "XAF" &&
          Number.isFinite(paidAmountNum) &&
          paidAmountNum >= tokenData.amountFcfa
        ) {
          confirmedPaid = true;
        }
      }
    } catch (err) {
      console.warn("[SasPay] checkout session lookup failed:", err);
    }
  }

  if (!confirmedPaid) {
    return res.json({
      verified: false,
      status: remoteStatus,
      requestId: tokenData.requestId,
      sessionId: tokenData.sessionId,
    });
  }

  const now = Date.now();
  const expiresAt = now + 31 * 24 * 60 * 60 * 1000; // 31 days monthly cycle
  const proofPayload = {
    uid: authUser.uid,
    email: authUser.email,
    plan: tokenData.plan,
    sessionId: tokenData.sessionId,
    amountFcfa: tokenData.amountFcfa,
    currency: "XAF",
    activatedAt: now,
    expiresAt,
  };
  const proofToken = signHmacToken(proofPayload);

  return res.json({
    verified: true,
    requestId: tokenData.requestId,
    subscriptionProof: {
      token: proofToken,
      ...proofPayload,
    },
  });
});

app.post("/api/payments/saspay/validate-proof", async (req, res) => {
  const authUser = await verifyFirebaseBearer(req);
  if (!authUser) {
    return res.status(401).json({ valid: false });
  }

  const { token } = req.body ?? {};
  const decoded = verifyHmacToken<{
    uid: string;
    email: string;
    plan: "plus" | "pro" | "ultra";
    sessionId: string;
    amountFcfa: number;
    currency: string;
    activatedAt: number;
    expiresAt: number;
  }>(String(token || ""));

  if (
    !decoded ||
    decoded.uid !== authUser.uid ||
    decoded.email !== authUser.email ||
    decoded.expiresAt <= Date.now() ||
    (decoded.plan !== "plus" && decoded.plan !== "pro" && decoded.plan !== "ultra")
  ) {
    return res.json({ valid: false });
  }

  return res.json({
    valid: true,
    plan: decoded.plan,
    expiresAt: decoded.expiresAt,
  });
});

app.post("/api/payments/saspay/webhook", (req, res) => {
  const cfg = getSasPayConfig();
  if (!cfg.webhookSecret) {
    return res.status(503).json({ error: "SASPAY_WEBHOOK_SECRET not configured" });
  }

  const signature = String(
    req.headers["x-webhook-signature"] || req.headers["x-saspay-signature"] || ""
  ).trim();
  const timestamp = String(
    req.headers["x-webhook-timestamp"] || req.headers["x-saspay-timestamp"] || ""
  ).trim();
  const rawBodyBuf = (req as express.Request & { rawBody?: Buffer }).rawBody;
  const rawBodyStr = rawBodyBuf ? rawBodyBuf.toString("utf-8") : JSON.stringify(req.body || {});

  if (!signature || !timestamp) {
    return res.status(401).json({ error: "Missing webhook signature headers" });
  }

  const tsNum = Number(timestamp);
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > 300) {
    return res.status(401).json({ error: "Stale or invalid webhook timestamp" });
  }

  const expectedHex = crypto
    .createHmac("sha256", cfg.webhookSecret)
    .update(`${timestamp}.${rawBodyStr}`)
    .digest("hex");

  const sigClean = signature.replace(/^sha256=/i, "").toLowerCase();
  const a = Buffer.from(sigClean);
  const b = Buffer.from(expectedHex.toLowerCase());
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Invalid webhook signature" });
  }

  const eventName = String(req.body?.event || "").toLowerCase();
  const data = req.body?.data || {};
  const sessionKey = String(
    data?.checkout_session_id || data?.session_id || data?.id || data?.reference || ""
  );

  if (sessionKey && (eventName === "transaction.success" || isSasPayPaidStatus(data?.status))) {
    verifiedSasPaySessions.set(sessionKey, {
      status: "PAID",
      amount: data?.amount ? String(data.amount) : undefined,
      currency: data?.currency ? String(data.currency) : undefined,
      email: data?.customer?.email ? String(data.customer.email).toLowerCase() : undefined,
      receivedAt: Date.now(),
    });
  }

  return res.status(200).json({ received: true });
});

// Image Generation Proxy (supports authenticated watermark-free gen.pollinations.ai and filters busy cards)
app.get("/api/image/render", async (req, res) => {
  const prompt = String(req.query.prompt || "").trim().slice(0, 1000);
  if (!prompt) {
    return res.status(400).json({ error: "Le prompt d'image est requis." });
  }

  const rawSeed = Number(req.query.seed);
  const seed = Number.isFinite(rawSeed) && rawSeed > 0 ? Math.floor(rawSeed) : Math.floor(Math.random() * 1000000);
  const encodedPrompt = encodeURIComponent(prompt);
  const pollinationsKey = (process.env.POLLINATIONS_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");

  const candidates: Array<{ url: string; headers?: Record<string, string> }> = pollinationsKey
    ? [
        {
          url: `https://gen.pollinations.ai/image/${encodedPrompt}?model=flux&width=1024&height=1024&nologo=true&enhance=true&seed=${seed}`,
          headers: { Authorization: `Bearer ${pollinationsKey}` },
        },
        {
          url: `https://gen.pollinations.ai/image/${encodedPrompt}?model=turbo&width=1024&height=1024&nologo=true&seed=${seed}`,
          headers: { Authorization: `Bearer ${pollinationsKey}` },
        },
      ]
    : [
        {
          url: `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&nologo=true&private=true&enhance=true&seed=${seed}`,
        },
        {
          url: `https://image.pollinations.ai/prompt/${encodedPrompt}?model=turbo&width=1024&height=1024&nologo=true&private=true&seed=${seed + 1}`,
        },
      ];

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);

    try {
      const upstream = await fetch(candidate.url, {
        headers: {
          ...(candidate.headers || {}),
          Accept: "image/*,*/*;q=0.8",
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      const contentType = (upstream.headers.get("content-type") || "").toLowerCase();
      const cacheControl = (upstream.headers.get("cache-control") || "").toLowerCase();
      const retryAfter = upstream.headers.get("retry-after");

      // Reject HTTP errors or Pollinations anonymous "Busy right now" placeholder responses
      if (
        !upstream.ok ||
        !contentType.startsWith("image/") ||
        (!pollinationsKey && (cacheControl.includes("no-store") || Boolean(retryAfter)))
      ) {
        if (i < candidates.length - 1) {
          await new Promise((r) => setTimeout(r, 1100));
        }
        continue;
      }

      const arrayBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.byteLength < 2048) {
        continue;
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      return res.status(200).send(buffer);
    } catch {
      clearTimeout(timer);
      if (i < candidates.length - 1) {
        await new Promise((r) => setTimeout(r, 900));
      }
    }
  }

  return res.status(503).json({
    error:
      "Le générateur d'images gratuit est momentanément saturé. Veuillez réessayer dans quelques secondes (ou ajoutez une clé gratuite POLLINATIONS_API_KEY sur enter.pollinations.ai pour supprimer toute attente et tout filigrane).",
  });
});

function extractInnerErrorDetail(errMsg: string): string {
  let msg = errMsg;
  for (let i = 0; i < 3; i++) {
    const match = msg.match(/\{[\s\S]*\}/);
    if (!match) break;
    try {
      const parsed = JSON.parse(match[0]);
      if (parsed?.error?.message) {
        msg = String(parsed.error.message);
      } else if (parsed?.message) {
        msg = String(parsed.message);
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return msg.replace(/key=[^&\s"']+/gi, "key=REDACTED").replace(/AIza[0-9A-Za-z_-]{20,}/g, "AIza...REDACTED").trim();
}

// Helper for cleaning error messages
function getFriendlyErrorMessage(err: unknown): string {
  const errMsg =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err || "");

  const innerDetail = extractInnerErrorDetail(errMsg);
  const shortDetail = innerDetail && innerDetail.length <= 220 ? ` (${innerDetail})` : "";

  if (
    errMsg.includes("503") ||
    errMsg.includes("overloaded") ||
    errMsg.includes("high demand") ||
    errMsg.includes("Service Unavailable")
  ) {
    return "Les serveurs Gemini de Google connaissent actuellement un pic de trafic temporaire (erreur 503). Cliquez sur 'Réessayer' pour relancer la réponse.";
  }
  if (
    errMsg.includes("429") ||
    errMsg.includes("RESOURCE_EXHAUSTED") ||
    errMsg.includes("quota") ||
    errMsg.includes("Quota exceeded")
  ) {
    return `Limite de requêtes temporairement atteinte (quota Gemini)${shortDetail}. Veuillez patienter quelques secondes avant de réessayer.`;
  }
  const lowerMsg = `${errMsg} ${innerDetail}`.toLowerCase();
  if (lowerMsg.includes("leaked") || lowerMsg.includes("reported as leaked")) {
    return "Cette clé API Gemini a été bloquée par Google car elle a été détectée comme exposée publiquement. Créez une nouvelle clé sur aistudio.google.com/apikey et utilisez uniquement GEMINI_API_KEY=... dans votre .env.";
  }
  if (lowerMsg.includes("referer") || lowerMsg.includes("referrer")) {
    return "Votre clé API Gemini est restreinte par site web (HTTP Referrer), ce qui bloque les appels serveur. Supprimez la restriction HTTP Referrer dans Google Cloud Console ou utilisez une clé dédiée serveur dans GEMINI_API_KEY.";
  }
  if (errMsg.includes("API_KEY_INVALID") || lowerMsg.includes("api key not valid")) {
    return `La clé API Gemini (GEMINI_API_KEY) est invalide${shortDetail}. Vérifiez sa valeur dans votre fichier .env ou dans Settings > Secrets.`;
  }
  if (
    errMsg.includes("PERMISSION_DENIED") ||
    lowerMsg.includes("permission denied") ||
    errMsg.includes("403")
  ) {
    return `Accès refusé par l'API Gemini${shortDetail}. Vérifiez que 'Generative Language API' est activée sur le projet Google Cloud associé à cette clé ou créez une nouvelle clé dans un nouveau projet sur aistudio.google.com/apikey.`;
  }
  if (errMsg.includes("NOT_FOUND") || errMsg.includes("404")) {
    return `Le modèle Gemini demandé est introuvable ou indisponible${shortDetail}. Veuillez réessayer.`;
  }
  return innerDetail || errMsg || "Une erreur inattendue est survenue lors de la génération.";
}

// API Chat Endpoint with Server-Sent Events (SSE) Streaming & Fallback handling
app.post("/api/chat", async (req, res) => {
  const apiKey = getServerGeminiApiKey();
  if (!apiKey) {
    return res.status(500).json({
      error:
        "Clé API Gemini non configurée sur le serveur. Ajoutez GEMINI_API_KEY=... dans votre fichier .env (en local) ou dans Settings > Secrets.",
    });
  }

  const { messages, model, customInstructions } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({
      error: "Requête invalide : la liste des messages est requise.",
    });
  }

  const requestedModelId =
    typeof model === "string" && ALLOWED_MODELS.has(model)
      ? model
      : "tchoumi-pulse";

  const isLegacyBackendId =
    requestedModelId === "gemini-4-hydrogen" ||
    requestedModelId === "gemini-3.1-flash-lite";
  const tchoumiModelDef = isLegacyBackendId ? null : getModelById(requestedModelId);
  const primaryBackendModel = isLegacyBackendId
    ? requestedModelId
    : tchoumiModelDef!.backendModel;
  const enableThoughts = tchoumiModelDef
    ? tchoumiModelDef.thinking
    : primaryBackendModel === "gemini-4-hydrogen";

  const fallbackModels = [
    primaryBackendModel,
    "gemini-4-hydrogen",
    "gemini-3.1-flash-lite",
  ].filter((m, i, arr) => arr.indexOf(m) === i);

  // Keep last 16 messages to match app behavior and stay within payload/token budgets
  const recentMessages = messages.slice(-16);

  const contents = recentMessages.map((m: any) => {
    const parts: any[] = [];

    if (m?.attachments && Array.isArray(m.attachments)) {
      for (const att of m.attachments) {
        if (!att || typeof att !== "object") continue;
        const rawBase64 =
          typeof att.base64 === "string"
            ? att.base64
            : typeof att.dataUrl === "string" && att.dataUrl.includes(",")
              ? att.dataUrl.split(",")[1]
              : undefined;
        const mime = String(att.mimeType || att.type || "image/jpeg");

        if (rawBase64) {
          if (
            mime.startsWith("image/") ||
            mime === "application/pdf" ||
            mime.startsWith("audio/") ||
            mime.startsWith("video/")
          ) {
            parts.push({
              inlineData: {
                data: rawBase64,
                mimeType: mime,
              },
            });
          } else if (mime.startsWith("text/")) {
            try {
              const decodedText = Buffer.from(rawBase64, "base64").toString(
                "utf-8"
              );
              if (decodedText.trim()) {
                parts.push({
                  text: `[Fichier joint : ${String(att.name || "document.txt")}]\n${decodedText}`,
                });
              }
            } catch {
              // ignore malformed text base64
            }
          }
        }
      }
    }

    if (typeof m?.content === "string" && m.content.trim()) {
      parts.push({ text: m.content });
    } else if (parts.length === 0) {
      parts.push({ text: " " });
    }

    return {
      role: m?.role === "user" ? "user" : "model",
      parts,
    };
  });

  const sanitizedCustomInstructions =
    typeof customInstructions === "string"
      ? customInstructions.trim().slice(0, 4000)
      : "";

  const modelFocusBlock = tchoumiModelDef?.systemFocus
    ? `\n\n${tchoumiModelDef.systemFocus}`
    : "";

  const fullInstruction = sanitizedCustomInstructions
    ? `${TCHOUMI_SYSTEM_PROMPT}${modelFocusBlock}\n\nInstructions supplémentaires de l'utilisateur :\n${sanitizedCustomInstructions}`
    : `${TCHOUMI_SYSTEM_PROMPT}${modelFocusBlock}`;

  // Set SSE Headers
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let isClientClosed = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      isClientClosed = true;
    }
  });

  let streamedSuccessfully = false;
  let lastError: unknown = null;
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const ai = createGeminiClient();

  for (const currentModel of fallbackModels) {
    if (isClientClosed) break;

    for (let attempt = 0; attempt < 2; attempt++) {
      if (isClientClosed) break;

      try {
        if (attempt > 0) {
          await sleep(600 * Math.pow(2, attempt));
        }

        const responseStream = await ai.models.generateContentStream({
          model: currentModel,
          contents,
          config: {
            systemInstruction: fullInstruction,
            ...(currentModel === "gemini-4-hydrogen" && enableThoughts
              ? { thinkingConfig: { includeThoughts: true } }
              : {}),
          },
        });

        let receivedAnyText = false;
        for await (const chunk of responseStream) {
          if (isClientClosed) break;

          const parts = chunk.candidates?.[0]?.content?.parts;
          if (Array.isArray(parts) && parts.length > 0) {
            for (const part of parts) {
              const partText = part?.text ?? "";
              if (!partText) continue;
              if (part.thought) {
                res.write(`data: ${JSON.stringify({ thought: partText })}\n\n`);
              } else {
                receivedAnyText = true;
                res.write(`data: ${JSON.stringify({ text: partText })}\n\n`);
              }
            }
          } else {
            const chunkText = chunk.text ?? "";
            if (chunkText) {
              receivedAnyText = true;
              res.write(`data: ${JSON.stringify({ text: chunkText })}\n\n`);
            }
          }
        }

        if (isClientClosed) {
          if (!res.writableEnded) res.end();
          return;
        }

        if (!receivedAnyText) {
          throw new Error("Empty response from model");
        }

        streamedSuccessfully = true;
        res.write(`data: [DONE]\n\n`);
        res.end();
        break;
      } catch (err: unknown) {
        lastError = err;
        const errStr = String(err instanceof Error ? err.message : err);
        console.warn(
          `[Gemini] Attempt ${attempt + 1} with model '${currentModel}' failed:`,
          errStr
        );

        if (
          errStr.includes("503") ||
          errStr.includes("overloaded") ||
          errStr.includes("high demand") ||
          errStr.includes("Service Unavailable")
        ) {
          await sleep(800);
          continue;
        }

        if (
          errStr.includes("API_KEY_INVALID") ||
          errStr.includes("API key not valid") ||
          errStr.includes("PERMISSION_DENIED") ||
          errStr.includes("403")
        ) {
          break;
        }

        break;
      }
    }

    if (streamedSuccessfully) break;
    const lastErrStr = String(lastError instanceof Error ? lastError.message : lastError);
    if (
      lastErrStr.includes("API_KEY_INVALID") ||
      lastErrStr.includes("API key not valid") ||
      lastErrStr.includes("PERMISSION_DENIED") ||
      lastErrStr.includes("403")
    ) {
      break;
    }
  }

  if (!streamedSuccessfully && !isClientClosed && !res.writableEnded) {
    const userFriendlyError = getFriendlyErrorMessage(lastError);
    res.write(`data: ${JSON.stringify({ error: userFriendlyError })}\n\n`);
    res.write(`data: [DONE]\n\n`);
    res.end();
  }
});

const LIVE_ALLOWED_VOICES = new Set(["Zephyr", "Puck", "Charon", "Kore", "Fenrir"]);

function setupLiveVoiceWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ server, path: "/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let session: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null = null;
    let isClosing = false;
    let started = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      if (session) {
        try {
          session.close();
        } catch {
          // ignore close errors
        }
        session = null;
      }
    };

    const startLiveSession = async (opts: {
      voice?: string;
      language?: string;
      customInstructions?: string;
    }) => {
      if (started || isClosing) return;
      started = true;

      const apiKey = getServerGeminiApiKey();
      if (!apiKey) {
        safeSend({
          type: "error",
          message:
            "Clé API Gemini non configurée sur le serveur. Ajoutez GEMINI_API_KEY=... dans votre fichier .env (en local) ou dans Settings > Secrets.",
        });
        clientWs.close();
        return;
      }

      const voiceName =
        typeof opts.voice === "string" && LIVE_ALLOWED_VOICES.has(opts.voice)
          ? opts.voice
          : "Zephyr";

      const langHint =
        opts.language === "en"
          ? "Respond naturally, warmly, and concisely in spoken English unless the user speaks another language."
          : "Réponds naturellement, chaleureusement et de façon fluide à l'oral en français (sauf si l'utilisateur parle dans une autre langue). Fais des phrases naturelles adaptées à une conversation vocale en direct, sans balises Markdown complexes.";

      const customInst =
        typeof opts.customInstructions === "string" && opts.customInstructions.trim()
          ? `\n\nInstructions supplémentaires de l'utilisateur :\n${opts.customInstructions.trim().slice(0, 2000)}`
          : "";

      const systemInstruction = `${TCHOUMI_SYSTEM_PROMPT}\n\n[MODE CONVERSATION VOCALE EN DIRECT]\n${langHint}${customInst}`;

      let sentError = false;
      const sendErrorOnce = (raw: string) => {
        if (sentError || isClosing) return;
        sentError = true;
        safeSend({
          type: "error",
          message: getFriendlyErrorMessage(raw),
        });
      };

      try {
        const ai = createGeminiLiveClient();
        const liveSession = await ai.live.connect({
          model: "gemini-3.8-live",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              // Ready event is emitted once session assignment completes below
            },
            onmessage: (message: LiveServerMessage) => {
              if (isClosing) return;
              const content = message.serverContent;

              if (content?.inputTranscription?.text) {
                safeSend({
                  type: "inputTranscript",
                  text: content.inputTranscription.text,
                });
              }

              if (content?.outputTranscription?.text) {
                safeSend({
                  type: "outputTranscript",
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({
                    type: "audio",
                    data: part.inlineData.data,
                  });
                }
              }

              if (content?.interrupted) {
                safeSend({ type: "interrupted" });
              }

              if (content?.turnComplete) {
                safeSend({ type: "turnComplete" });
              }
            },
            onerror: (err: unknown) => {
              const errObj = err as { message?: string; error?: unknown };
              const rawMsg =
                errObj?.message ||
                (errObj?.error instanceof Error ? errObj.error.message : undefined) ||
                (typeof errObj?.error === "string" ? errObj.error : undefined);
              console.warn("[Gemini Live] Session error:", rawMsg || err);
              if (rawMsg) {
                sendErrorOnce(rawMsg);
              }
            },
            onclose: (event?: { code?: number; reason?: string }) => {
              const reason = event?.reason || "";
              const code = event?.code;
              console.warn(`[Gemini Live] Session closed (code=${code}):`, reason);
              if (!isClosing) {
                if (reason) {
                  sendErrorOnce(reason);
                } else if (!sentError) {
                  safeSend({ type: "closed", code });
                }
                cleanup();
              }
            },
          },
        });

        if (isClosing) {
          try {
            liveSession.close();
          } catch {
            // ignore
          }
          return;
        }

        session = liveSession;
        safeSend({ type: "ready", voice: voiceName });
      } catch (err: unknown) {
        const rawErr =
          err instanceof Error
            ? err.message
            : typeof (err as { message?: string })?.message === "string"
              ? (err as { message: string }).message
              : JSON.stringify(err || "");
        console.warn("[Gemini Live] Failed to connect:", rawErr);
        sendErrorOnce(rawErr);
        cleanup();
      }
    };

    clientWs.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type === "start") {
          void startLiveSession(msg);
        } else if (msg?.type === "audio" && typeof msg.data === "string" && session) {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg?.type === "text" && typeof msg.text === "string" && session) {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // ignore malformed client packets
      }
    });

    clientWs.on("close", () => {
      cleanup();
    });

    clientWs.on("error", () => {
      cleanup();
    });
  });
}

// Vite middleware in development vs Static serving in production
async function setupViteOrStatic() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = http.createServer(app);
  setupLiveVoiceWebSocket(server);

  server.listen(PORT, "0.0.0.0", () => {
    const key = getServerGeminiApiKey();
    const keyHint = key ? `configured (ends with ...${key.slice(-4)})` : "missing";
    console.log(`Tchoumi IA Server listening on http://0.0.0.0:${PORT} | GEMINI_API_KEY: ${keyHint}`);
  });
}

setupViteOrStatic().catch((err) => {
  console.error("Failed to start server:", err);
});
