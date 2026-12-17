import express from "express";
import http from "http";
import https from "https";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { initializeApp as initializeAdminApp, getApps as getAdminApps, getApp as getAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { GoogleGenAI, LiveServerMessage, Modality } from "@google/genai";
import { InferenceClient } from "@huggingface/inference";
import { WebSocketServer, WebSocket } from "ws";
import dotenv from "dotenv";
import { TCHOUMI_SYSTEM_PROMPT } from "./src/lib/systemPrompt";
import { getModelById, TCHOUMI_MODELS, TCHOUMI_PLANS } from "./src/lib/models";
import { validateSocialVideoUrl } from "./src/lib/socialVideo";
import {
  downloadSocialVideoFromUrl,
  getRegisteredSocialVideo,
} from "./src/server/socialVideoDownloader";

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
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  ...TCHOUMI_MODELS.map((m) => m.id),
]);

function getServerNvidiaApiKey(): string {
  const raw =
    process.env.NVIDIA_API_KEY ||
    process.env.NVIDIA_NIM_API_KEY ||
    "";
  return raw.trim().replace(/^["']|["']$/g, "");
}

function getServerGeminiApiKey(): string {
  const raw =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    "";
  return raw.trim().replace(/^["']|["']$/g, "");
}

function getServerGroqApiKey(): string {
  const raw =
    process.env.GROQ_API_KEY ||
    process.env.GROQ_KEY ||
    "";
  return raw.trim().replace(/^["']|["']$/g, "");
}

function getServerHfToken(): string {
  const raw = process.env.HF_TOKEN || process.env.HUGGINGFACE_TOKEN || "";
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
    hasServerKey: Boolean(
      getServerNvidiaApiKey() || getServerGeminiApiKey() || getServerGroqApiKey()
    ),
    hasNvidiaPrimary: Boolean(getServerNvidiaApiKey()),
    hasGeminiFallback: Boolean(getServerGeminiApiKey()),
    hasGroqFallback: Boolean(getServerGroqApiKey()),
    hasVideoKey: Boolean(getServerHfToken() || process.env.POLLINATIONS_API_KEY),
  });
});

// API Config Check (Allows client to know if server key is available)
app.get("/api/config", (_req, res) => {
  res.json({
    hasServerApiKey: Boolean(
      getServerNvidiaApiKey() || getServerGeminiApiKey() || getServerGroqApiKey()
    ),
    hasNvidiaPrimary: Boolean(getServerNvidiaApiKey()),
    hasGeminiFallback: Boolean(getServerGeminiApiKey()),
    hasGroqFallback: Boolean(getServerGroqApiKey()),
    hasVideoKey: Boolean(getServerHfToken() || process.env.POLLINATIONS_API_KEY),
    defaultModel: "gemini-4-hydrogen",
  });
});

// ==========================================
// CHARIOW PAYMENT GATEWAY INTEGRATION (api.chariow.com/v1)
// ==========================================
const EPHEMERAL_PAYMENT_SECRET = crypto.randomBytes(32).toString("hex");
const CHARIOW_API_BASE_URL = "https://api.chariow.com/v1";

function normalizeChariowProductId(raw: string | undefined, fallback: string): string {
  const val = (raw || "").trim();
  if (!val) return fallback;
  const match = val.match(/(prd_[a-zA-Z0-9]+)/);
  return match ? match[1] : val;
}

const CHARIOW_PRODUCTS: Record<"plus" | "pro" | "ultra", string> = {
  plus: normalizeChariowProductId(process.env.CHARIOW_PRODUCT_PLUS, "prd_lj51d34k"),
  pro: normalizeChariowProductId(process.env.CHARIOW_PRODUCT_PRO, "prd_d5y5tjlv"),
  ultra: normalizeChariowProductId(process.env.CHARIOW_PRODUCT_ULTRA, "prd_xfii2b4i"),
};

const verifiedChariowSales = new Map<
  string,
  { status: string; productId?: string; email?: string; receivedAt: number }
>();

function getChariowConfig() {
  const apiKey = (process.env.CHARIOW_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  const webhookSecret = (process.env.CHARIOW_WEBHOOK_SECRET || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  return {
    apiKey,
    webhookSecret,
    baseUrl: CHARIOW_API_BASE_URL,
    enabled: Boolean(apiKey),
  };
}

function getPaymentSigningSecret(): string {
  const { webhookSecret, apiKey } = getChariowConfig();
  return webhookSecret || apiKey || EPHEMERAL_PAYMENT_SECRET;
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

const DIAL_TO_ISO_COUNTRY: Array<{ dial: string; iso: string }> = [
  { dial: "+237", iso: "CM" },
  { dial: "+225", iso: "CI" },
  { dial: "+221", iso: "SN" },
  { dial: "+229", iso: "BJ" },
  { dial: "+228", iso: "TG" },
  { dial: "+241", iso: "GA" },
  { dial: "+242", iso: "CG" },
  { dial: "+243", iso: "CD" },
  { dial: "+226", iso: "BF" },
  { dial: "+223", iso: "ML" },
  { dial: "+227", iso: "NE" },
  { dial: "+224", iso: "GN" },
  { dial: "+235", iso: "TD" },
  { dial: "+236", iso: "CF" },
  { dial: "+212", iso: "MA" },
  { dial: "+213", iso: "DZ" },
  { dial: "+216", iso: "TN" },
  { dial: "+33", iso: "FR" },
  { dial: "+32", iso: "BE" },
  { dial: "+41", iso: "CH" },
  { dial: "+44", iso: "GB" },
  { dial: "+1", iso: "US" },
];

function parsePhoneForChariow(
  rawPhone: string,
  countryCodeOverride?: string
): { number: string; country_code: string } {
  const trimmed = rawPhone.trim();
  const compact = trimmed.replace(/[\s\-().]/g, "");
  const normalizedPlus = compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
  const cleanOverride =
    typeof countryCodeOverride === "string" && /^[A-Z]{2}$/.test(countryCodeOverride.trim().toUpperCase())
      ? countryCodeOverride.trim().toUpperCase()
      : null;

  if (cleanOverride) {
    const matchedDial = DIAL_TO_ISO_COUNTRY.find((entry) => entry.iso === cleanOverride)?.dial;
    let digits = normalizedPlus.replace(/[^\d]/g, "");
    if (matchedDial) {
      const dialDigits = matchedDial.slice(1);
      if (normalizedPlus.startsWith(matchedDial)) {
        digits = normalizedPlus.slice(matchedDial.length).replace(/[^\d]/g, "");
      } else if (digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 6) {
        digits = digits.slice(dialDigits.length);
      }
    }
    const cleanRest =
      cleanOverride === "FR" && digits.startsWith("0") && digits.length === 10
        ? digits.slice(1)
        : digits;
    return { country_code: cleanOverride, number: cleanRest };
  }

  for (const { dial, iso } of DIAL_TO_ISO_COUNTRY) {
    if (normalizedPlus.startsWith(dial)) {
      const rest = normalizedPlus.slice(dial.length).replace(/[^\d]/g, "");
      if (rest.length >= 6) {
        const cleanRest = iso === "FR" && rest.startsWith("0") && rest.length === 10 ? rest.slice(1) : rest;
        return { country_code: iso, number: cleanRest };
      }
    }
  }

  const digitsOnly = normalizedPlus.replace(/[^\d]/g, "");
  for (const { dial, iso } of DIAL_TO_ISO_COUNTRY) {
    const dialDigits = dial.slice(1);
    if (digitsOnly.startsWith(dialDigits) && digitsOnly.length >= dialDigits.length + 8) {
      return { country_code: iso, number: digitsOnly.slice(dialDigits.length) };
    }
  }

  return { country_code: "CM", number: digitsOnly };
}

function isChariowPaidStatus(status: unknown): boolean {
  const s = String(status || "").toLowerCase().trim();
  return s === "completed" || s === "paid" || s === "succeeded" || s === "success" || s === "settled";
}

function issueSubscriptionProofPayload(params: {
  uid: string;
  email: string;
  plan: "plus" | "pro" | "ultra";
  sessionId: string;
  amountFcfa: number;
}) {
  const now = Date.now();
  const expiresAt = now + 31 * 24 * 60 * 60 * 1000;
  const proofPayload = {
    uid: params.uid,
    email: params.email,
    plan: params.plan,
    sessionId: params.sessionId,
    amountFcfa: params.amountFcfa,
    currency: "XAF",
    activatedAt: now,
    expiresAt,
  };
  const proofToken = signHmacToken(proofPayload);
  return {
    token: proofToken,
    ...proofPayload,
  };
}

app.get("/api/payments/chariow/config", (_req, res) => {
  const cfg = getChariowConfig();
  res.json({
    enabled: cfg.enabled,
    currency: "XAF",
    storeProductsConfigured: Boolean(
      CHARIOW_PRODUCTS.plus && CHARIOW_PRODUCTS.pro && CHARIOW_PRODUCTS.ultra
    ),
  });
});

app.post("/api/payments/chariow/create-checkout", async (req, res) => {
  const authUser = await verifyFirebaseBearer(req);
  if (!authUser) {
    return res.status(401).json({
      error: "Connexion Google requise avec un e-mail vérifié pour souscrire à un abonnement.",
    });
  }

  const cfg = getChariowConfig();
  if (!cfg.enabled) {
    return res.status(503).json({
      error: "Le service de paiement en ligne n'est pas encore configuré sur le serveur.",
    });
  }

  const { plan, fullName, phone, countryCode, returnOrigin } = req.body ?? {};
  if (plan !== "plus" && plan !== "pro" && plan !== "ultra") {
    return res.status(400).json({ error: "Formule d'abonnement invalide." });
  }

  const planDef = TCHOUMI_PLANS.find((p) => p.id === plan);
  const productId = CHARIOW_PRODUCTS[plan];
  if (!planDef || planDef.priceFcfa <= 0 || !productId) {
    return res.status(400).json({ error: "Offre de paiement introuvable pour cette formule." });
  }

  const cleanName = typeof fullName === "string" ? fullName.trim().slice(0, 120) : "";
  const cleanPhone = typeof phone === "string" ? phone.trim().slice(0, 40) : "";
  const cleanCountryCode =
    typeof countryCode === "string" && /^[A-Z]{2}$/.test(countryCode.trim().toUpperCase())
      ? countryCode.trim().toUpperCase()
      : undefined;
  if (cleanName.length < 2) {
    return res.status(400).json({ error: "Veuillez saisir votre nom complet." });
  }
  if (cleanPhone.length < 5) {
    return res.status(400).json({ error: "Veuillez saisir un numéro de téléphone valide." });
  }

  const nameParts = cleanName.split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] || "Client";
  const lastName = nameParts.slice(1).join(" ") || firstName;
  const parsedPhone = parsePhoneForChariow(cleanPhone, cleanCountryCode);
  if (
    parsedPhone.number.length < 5 ||
    parsedPhone.number.length > 15 ||
    /^(\d)\1+$/.test(parsedPhone.number)
  ) {
    return res.status(400).json({
      error: "Numéro de téléphone invalide pour le pays sélectionné.",
    });
  }

  const requestId = `req_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const origin = normalizeReturnOrigin(returnOrigin);
  const redirectUrl = `${origin}/?chariow_return=1&ref=${encodeURIComponent(requestId)}&sale={sale_id}`;

  try {
    const chariowResp = await fetch(`${cfg.baseUrl}/checkout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        product_id: productId,
        email: authUser.email,
        first_name: firstName,
        last_name: lastName,
        phone: parsedPhone,
        redirect_url: redirectUrl,
      }),
    });

    const jsonBody = (await chariowResp.json().catch(() => ({}))) as Record<string, any>;
    const data = (
      jsonBody?.data && typeof jsonBody.data === "object" ? jsonBody.data : jsonBody
    ) as Record<string, any>;

    const step = String(data?.step || "").toLowerCase();
    const saleId = String(
      data?.purchase?.id || data?.sale?.id || data?.id || ""
    ).trim();

    if (chariowResp.ok && step === "completed" && saleId) {
      const subscriptionProof = issueSubscriptionProofPayload({
        uid: authUser.uid,
        email: authUser.email,
        plan,
        sessionId: saleId,
        amountFcfa: planDef.priceFcfa,
      });
      return res.json({
        immediateCompleted: true,
        saleId,
        requestId,
        amountFcfa: planDef.priceFcfa,
        currency: "XAF",
        subscriptionProof,
      });
    }

    const rawCheckoutUrl = String(
      data?.payment?.checkout_url || data?.checkout_url || ""
    ).trim();

    if (!chariowResp.ok || !rawCheckoutUrl) {
      const apiMsg =
        jsonBody?.message ||
        jsonBody?.error ||
        (step === "already_purchased"
          ? "Ce forfait a déjà été activé pour cet e-mail."
          : `HTTP ${chariowResp.status}`);
      console.warn("[Chariow] create-checkout failed:", chariowResp.status, jsonBody);
      return res.status(502).json({
        error: `Impossible d'initialiser le paiement en ligne (${String(apiMsg)}).`,
      });
    }

    let parsedCheckout: URL;
    try {
      parsedCheckout = new URL(rawCheckoutUrl);
    } catch {
      return res.status(502).json({ error: "URL de paiement en ligne invalide." });
    }
    if (parsedCheckout.protocol !== "https:") {
      return res.status(502).json({ error: "URL de paiement en ligne non sécurisée." });
    }

    const sessionSaleId = saleId || requestId;
    const checkoutToken = signHmacToken({
      requestId,
      saleId: sessionSaleId,
      productId,
      uid: authUser.uid,
      email: authUser.email,
      plan,
      amountFcfa: planDef.priceFcfa,
      issuedAt: Date.now(),
    });

    return res.json({
      checkoutUrl: rawCheckoutUrl,
      saleId: sessionSaleId,
      requestId,
      checkoutToken,
      amountFcfa: planDef.priceFcfa,
      currency: "XAF",
    });
  } catch (err) {
    console.error("[Chariow] create-checkout exception:", err);
    return res.status(502).json({
      error: "Erreur de connexion avec la passerelle de paiement. Veuillez réessayer.",
    });
  }
});

app.post("/api/payments/chariow/verify", async (req, res) => {
  const authUser = await verifyFirebaseBearer(req);
  if (!authUser) {
    return res.status(401).json({ error: "Authentification Google requise." });
  }

  const { checkoutToken, saleId: returnedSaleId } = req.body ?? {};
  const tokenData = verifyHmacToken<{
    requestId: string;
    saleId: string;
    productId: string;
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

  const cfg = getChariowConfig();
  if (!cfg.enabled) {
    return res.status(503).json({ error: "Passerelle de paiement non configurée." });
  }

  const candidateSaleIds: string[] = [];
  if (tokenData.saleId && tokenData.saleId !== tokenData.requestId) {
    candidateSaleIds.push(tokenData.saleId);
  }
  if (
    typeof returnedSaleId === "string" &&
    /^[a-zA-Z0-9_-]{4,80}$/.test(returnedSaleId.trim()) &&
    !candidateSaleIds.includes(returnedSaleId.trim())
  ) {
    candidateSaleIds.push(returnedSaleId.trim());
  }

  let confirmedPaid = false;
  let confirmedSaleId = tokenData.saleId;
  let remoteStatus = "pending";

  for (const sid of candidateSaleIds) {
    const webhookMatch = verifiedChariowSales.get(sid);
    if (
      webhookMatch &&
      isChariowPaidStatus(webhookMatch.status) &&
      (!webhookMatch.productId || webhookMatch.productId === tokenData.productId) &&
      (!webhookMatch.email || webhookMatch.email === authUser.email)
    ) {
      confirmedPaid = true;
      confirmedSaleId = sid;
      remoteStatus = webhookMatch.status;
      break;
    }
  }

  if (!confirmedPaid) {
    for (const sid of candidateSaleIds) {
      try {
        const checkResp = await fetch(
          `${cfg.baseUrl}/sales/${encodeURIComponent(sid)}`,
          {
            headers: {
              Authorization: `Bearer ${cfg.apiKey}`,
              Accept: "application/json",
            },
          }
        );

        if (checkResp.ok) {
          const jsonBody = (await checkResp.json().catch(() => ({}))) as Record<string, any>;
          const data = (
            jsonBody?.data && typeof jsonBody.data === "object" ? jsonBody.data : jsonBody
          ) as Record<string, any>;
          remoteStatus = String(data?.status || data?.payment_status || "pending");
          const remoteProductId = String(data?.product?.id || data?.product_id || "").trim();
          const remoteEmail = String(
            data?.customer?.email || data?.email || ""
          ).toLowerCase().trim();

          const productMatches = !remoteProductId || remoteProductId === tokenData.productId;
          const emailMatches = !remoteEmail || remoteEmail === authUser.email;

          if (isChariowPaidStatus(remoteStatus) && productMatches && emailMatches) {
            confirmedPaid = true;
            confirmedSaleId = String(data?.id || sid);
            break;
          }
        }
      } catch (err) {
        console.warn("[Chariow] sale lookup failed:", err);
      }
    }
  }

  if (!confirmedPaid) {
    return res.json({
      verified: false,
      status: remoteStatus,
      requestId: tokenData.requestId,
      saleId: confirmedSaleId,
    });
  }

  const subscriptionProof = issueSubscriptionProofPayload({
    uid: authUser.uid,
    email: authUser.email,
    plan: tokenData.plan,
    sessionId: confirmedSaleId,
    amountFcfa: tokenData.amountFcfa,
  });

  return res.json({
    verified: true,
    requestId: tokenData.requestId,
    saleId: confirmedSaleId,
    subscriptionProof,
  });
});

app.post("/api/payments/chariow/validate-proof", async (req, res) => {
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

app.post("/api/payments/chariow/webhook", (req, res) => {
  const cfg = getChariowConfig();
  if (!cfg.webhookSecret) {
    return res.status(503).json({ error: "CHARIOW_WEBHOOK_SECRET not configured" });
  }

  const signature = String(req.headers["x-chariow-signature"] || "").trim();
  const rawBodyBuf = (req as express.Request & { rawBody?: Buffer }).rawBody;
  const rawBodyStr = rawBodyBuf ? rawBodyBuf.toString("utf-8") : JSON.stringify(req.body || {});

  if (!signature) {
    return res.status(401).json({ error: "Missing x-chariow-signature header" });
  }

  const expectedHex = crypto
    .createHmac("sha256", cfg.webhookSecret)
    .update(rawBodyStr)
    .digest("hex");

  const sigClean = signature.replace(/^sha256=/i, "").toLowerCase();
  const a = Buffer.from(sigClean);
  const b = Buffer.from(expectedHex.toLowerCase());
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ error: "Invalid Chariow webhook signature" });
  }

  const eventHeader = String(req.headers["x-pulse-event"] || req.body?.event || "").toLowerCase();
  const data = (req.body?.data && typeof req.body.data === "object" ? req.body.data : req.body) || {};
  const saleObj = data?.sale && typeof data.sale === "object" ? data.sale : data;
  const saleId = String(saleObj?.id || data?.purchase?.id || "").trim();
  const productId = String(data?.product?.id || saleObj?.product?.id || data?.product_id || "").trim();
  const customerEmail = String(
    data?.customer?.email || saleObj?.customer?.email || data?.email || ""
  ).toLowerCase().trim();

  if (
    saleId &&
    (eventHeader === "successful.sale" || isChariowPaidStatus(saleObj?.status || data?.status))
  ) {
    verifiedChariowSales.set(saleId, {
      status: "completed",
      productId: productId || undefined,
      email: customerEmail || undefined,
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

// Temporary in-memory store for Pollinations image-to-image edits
interface TempEditImageEntry {
  buffer: Buffer;
  mimeType: string;
  expiresAt: number;
}
const tempEditImagesCache = new Map<string, TempEditImageEntry>();
const MAX_TEMP_EDIT_IMAGES = 20;

function saveTempEditImage(id: string, entry: TempEditImageEntry) {
  const now = Date.now();
  for (const [key, val] of tempEditImagesCache.entries()) {
    if (val.expiresAt <= now) tempEditImagesCache.delete(key);
  }
  while (tempEditImagesCache.size >= MAX_TEMP_EDIT_IMAGES) {
    const oldest = tempEditImagesCache.keys().next().value;
    if (oldest) tempEditImagesCache.delete(oldest);
    else break;
  }
  tempEditImagesCache.set(id, entry);
}

app.get("/api/image/temp/:id", (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(id)) {
    return res.status(400).json({ error: "Identifiant invalide." });
  }
  const entry = tempEditImagesCache.get(id);
  if (!entry || entry.expiresAt <= Date.now()) {
    tempEditImagesCache.delete(id);
    return res.status(404).json({ error: "Image temporaire expirée." });
  }
  res.setHeader("Content-Type", entry.mimeType);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(entry.buffer);
});

app.post("/api/image/edit", async (req, res) => {
  const imageDataUrl = String(req.body?.imageDataUrl || "").trim();
  const prompt = String(req.body?.prompt || "").trim().slice(0, 800);

  if (!imageDataUrl || !prompt) {
    return res.status(400).json({ error: "Image source et instructions de modification requises." });
  }

  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(imageDataUrl);
  if (!match) {
    return res.status(400).json({ error: "Format d'image invalide (data URL base64 attendue)." });
  }

  const mimeType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength > 10 * 1024 * 1024) {
    return res.status(413).json({ error: "L'image dépasse la limite de 10 Mo." });
  }

  const pollinationsKey = (process.env.POLLINATIONS_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  if (!pollinationsKey) {
    return res.status(503).json({
      error:
        "La transformation IA par Pollinations nécessite POLLINATIONS_API_KEY sur le serveur. Utilisez les zones de retouche directe ci-contre pour modifier le texte et exporter en PNG HD instantanément.",
    });
  }

  const rawAppUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  const hostHeader = String(req.get("host") || "").trim();
  const proto = req.get("x-forwarded-proto") || req.protocol || "https";
  const computedOrigin =
    rawAppUrl && /^https?:\/\//i.test(rawAppUrl)
      ? rawAppUrl
      : hostHeader && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader)
        ? `${proto}://${hostHeader}`
        : "";

  if (!computedOrigin) {
    return res.status(503).json({
      error:
        "L'URL publique du serveur (APP_URL) n'est pas joignable en local pour Pollinations Kontext. Utilisez l'éditeur de calques et filtres intégré ci-contre pour modifier et télécharger votre image en PNG HD.",
    });
  }

  const tempId = `edit_${Date.now()}_${crypto.randomBytes(6).toString("hex")}`;
  saveTempEditImage(tempId, {
    buffer,
    mimeType,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  const tempImageUrl = `${computedOrigin}/api/image/temp/${tempId}`;
  const encodedPrompt = encodeURIComponent(prompt);
  const encodedRef = encodeURIComponent(tempImageUrl);
  const models = ["kontext", "nanobanana"];

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const upstream = await fetch(
        `https://gen.pollinations.ai/image/${encodedPrompt}?model=${model}&image=${encodedRef}&nologo=true`,
        {
          headers: {
            Authorization: `Bearer ${pollinationsKey}`,
            Accept: "image/*,*/*;q=0.8",
          },
          signal: controller.signal,
        }
      );
      clearTimeout(timer);

      const ct = (upstream.headers.get("content-type") || "").toLowerCase();
      if (!upstream.ok || !ct.startsWith("image/")) continue;

      const outBuf = Buffer.from(await upstream.arrayBuffer());
      if (outBuf.byteLength < 2048) continue;

      tempEditImagesCache.delete(tempId);
      return res.json({
        imageDataUrl: `data:${ct};base64,${outBuf.toString("base64")}`,
      });
    } catch {
      clearTimeout(timer);
    }
  }

  tempEditImagesCache.delete(tempId);
  return res.status(502).json({
    error:
      "Le moteur IA d'édition d'image n'a pas pu traiter la requête. Modifiez directement les zones de texte et filtres dans le studio ci-contre.",
  });
});

// Video Generation via Hugging Face Inference Providers (Wan 2.2 / Wan 2.1 / LTX-Video / HunyuanVideo)
interface CachedVideoEntry {
  buffer: Buffer;
  mimeType: string;
  createdAt: number;
}

const generatedVideosCache = new Map<string, CachedVideoEntry>();
const inFlightVideoJobs = new Map<string, Promise<CachedVideoEntry>>();
const MAX_CACHED_VIDEOS = 12;

function saveVideoToCache(videoId: string, entry: CachedVideoEntry) {
  if (generatedVideosCache.size >= MAX_CACHED_VIDEOS) {
    const oldestKey = generatedVideosCache.keys().next().value;
    if (oldestKey) {
      generatedVideosCache.delete(oldestKey);
    }
  }
  generatedVideosCache.set(videoId, entry);
}

async function enhanceVideoPromptForDiffusion(rawPrompt: string): Promise<string> {
  const cleaned = rawPrompt.trim().slice(0, 600);
  if (!cleaned) return "A cinematic high-definition video scene";

  const groqKey = getServerGroqApiKey();
  if (groqKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "openai/gpt-oss-20b",
          reasoning_format: "hidden",
          max_completion_tokens: 180,
          messages: [
            {
              role: "system",
              content:
                "Translate and expand the user's video request into a single concise, vivid English text-to-video prompt (max 60 words). Include camera motion, lighting, and smooth action. Output ONLY the prompt text, no quotes or explanations.",
            },
            { role: "user", content: cleaned },
          ],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const json = (await resp.json().catch(() => ({}))) as Record<string, any>;
        const out = String(json?.choices?.[0]?.message?.content || "").trim();
        if (out.length >= 6) return out.slice(0, 450);
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return cleaned;
}

async function generateMp4VideoBuffer(
  rawPrompt: string,
  signal?: AbortSignal
): Promise<CachedVideoEntry> {
  const hfToken = getServerHfToken();
  const pollinationsKey = (process.env.POLLINATIONS_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");

  if (!hfToken && !pollinationsKey) {
    throw new Error(
      "Aucune clé API vidéo configurée sur le serveur. Ajoutez HF_TOKEN (Hugging Face) dans Settings > Secrets ou dans les variables d'environnement Render."
    );
  }

  const videoPrompt = await enhanceVideoPromptForDiffusion(rawPrompt);
  const errors: string[] = [];

  if (hfToken) {
    const hf = new InferenceClient(hfToken);
    const hfCandidates: Array<{ model: string; provider: "auto" | "fal-ai" | "wavespeed" | "replicate" }> = [
      { model: "Wan-AI/Wan2.2-TI2V-5B", provider: "auto" },
      { model: "Wan-AI/Wan2.1-T2V-14B", provider: "auto" },
      { model: "Lightricks/LTX-Video", provider: "auto" },
      { model: "tencent/HunyuanVideo", provider: "auto" },
    ];

    for (const candidate of hfCandidates) {
      if (signal?.aborted) {
        throw new Error("Generation aborted");
      }

      const controller = new AbortController();
      const abortOnParent = () => controller.abort();
      signal?.addEventListener("abort", abortOnParent, { once: true });
      const timeoutId = setTimeout(() => controller.abort(), 140000);

      try {
        const videoBlob = await hf.textToVideo(
          {
            model: candidate.model,
            inputs: videoPrompt,
            provider: candidate.provider,
          },
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);
        signal?.removeEventListener("abort", abortOnParent);

        const arrayBuf = await videoBlob.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);
        if (buffer.byteLength >= 8192) {
          const mimeType =
            videoBlob.type && videoBlob.type.startsWith("video/")
              ? videoBlob.type
              : "video/mp4";
          return {
            buffer,
            mimeType,
            createdAt: Date.now(),
          };
        }
        errors.push(`${candidate.model}: vidéo vide reçue`);
      } catch (err: any) {
        clearTimeout(timeoutId);
        signal?.removeEventListener("abort", abortOnParent);
        if (signal?.aborted) {
          throw new Error("Generation aborted");
        }
        const msg = String(err?.message || err || "Unknown error");
        console.warn(`[Video][HF] ${candidate.model} failed:`, msg);
        errors.push(`${candidate.model}: ${msg.slice(0, 140)}`);

        const lower = msg.toLowerCase();
        if (
          lower.includes("401") ||
          lower.includes("invalid token") ||
          lower.includes("unauthorized") ||
          lower.includes("403")
        ) {
          throw new Error(
            "Le jeton Hugging Face (HF_TOKEN) a été refusé. Vérifiez que vous avez bien activé l'autorisation 'Make calls to Inference Providers' sur votre token Fine-grained."
          );
        }
      }
    }
  }

  // Optional secondary video fallback if POLLINATIONS_API_KEY is configured
  if (pollinationsKey && !signal?.aborted) {
    const controller = new AbortController();
    const abortOnParent = () => controller.abort();
    signal?.addEventListener("abort", abortOnParent, { once: true });
    const timeoutId = setTimeout(() => controller.abort(), 120000);
    try {
      const encoded = encodeURIComponent(videoPrompt);
      const url = `https://gen.pollinations.ai/video/${encoded}?model=wan&duration=8&nologo=true`;
      const upstream = await fetch(url, {
        headers: {
          Authorization: `Bearer ${pollinationsKey}`,
          Accept: "video/mp4,video/*,*/*;q=0.8",
        },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", abortOnParent);

      if (upstream.ok) {
        const ct = (upstream.headers.get("content-type") || "video/mp4").toLowerCase();
        if (ct.startsWith("video/") || ct.includes("octet-stream")) {
          const buffer = Buffer.from(await upstream.arrayBuffer());
          if (buffer.byteLength >= 8192) {
            return {
              buffer,
              mimeType: ct.startsWith("video/") ? ct : "video/mp4",
              createdAt: Date.now(),
            };
          }
        }
      }
      errors.push(`Pollinations Video HTTP ${upstream.status}`);
    } catch (err: any) {
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", abortOnParent);
      errors.push(`Pollinations Video: ${String(err?.message || err).slice(0, 120)}`);
    }
  }

  const combinedErr = errors.join(" | ");
  const lowerCombined = combinedErr.toLowerCase();
  if (
    lowerCombined.includes("402") ||
    lowerCombined.includes("credit") ||
    lowerCombined.includes("payment") ||
    lowerCombined.includes("depleted") ||
    lowerCombined.includes("exceeded")
  ) {
    throw new Error(
      "Le crédit gratuit mensuel des fournisseurs vidéo Hugging Face (Inference Providers) est épuisé pour ce compte. Rechargez quelques crédits sur huggingface.co/settings/billing ou utilisez un compte avec crédits Inference actifs."
    );
  }

  throw new Error(
    `Impossible de générer la vidéo pour le moment (${errors[0] || "fournisseur vidéo indisponible"}). Veuillez réessayer dans quelques instants.`
  );
}

app.post("/api/video/generate", async (req, res) => {
  const rawPrompt = String(req.body?.prompt || "").trim().slice(0, 1000);
  if (!rawPrompt) {
    return res.status(400).json({ error: "La description de la vidéo est requise." });
  }

  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const videoEntry = await generateMp4VideoBuffer(rawPrompt, controller.signal);
    const videoId = `vid_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    saveVideoToCache(videoId, videoEntry);

    return res.json({
      videoId,
      videoUrl: `/api/video/render/${videoId}.mp4?prompt=${encodeURIComponent(rawPrompt.slice(0, 400))}`,
      mimeType: videoEntry.mimeType,
      bytes: videoEntry.buffer.byteLength,
    });
  } catch (err: any) {
    if (controller.signal.aborted) return;
    return res.status(502).json({
      error: String(err?.message || "Erreur lors de la génération vidéo."),
    });
  }
});

app.get("/api/video/render/:filename", async (req, res) => {
  const filename = String(req.params.filename || "").trim();
  const videoId = filename.replace(/\.mp4$/i, "");
  if (!videoId || !/^[a-zA-Z0-9_-]{6,64}$/.test(videoId)) {
    return res.status(400).json({ error: "Identifiant vidéo invalide." });
  }

  let entry = generatedVideosCache.get(videoId);

  if (!entry) {
    const fallbackPrompt = String(req.query.prompt || "").trim();
    if (!fallbackPrompt) {
      return res.status(404).json({ error: "Vidéo expirée ou introuvable. Cliquez sur Régénérer." });
    }

    try {
      let job = inFlightVideoJobs.get(videoId);
      if (!job) {
        job = generateMp4VideoBuffer(fallbackPrompt).then((resEntry) => {
          saveVideoToCache(videoId, resEntry);
          return resEntry;
        });
        inFlightVideoJobs.set(videoId, job);
        job.finally(() => inFlightVideoJobs.delete(videoId)).catch(() => {});
      }
      entry = await job;
    } catch (err: any) {
      return res.status(503).json({
        error: String(err?.message || "Impossible de recharger la vidéo."),
      });
    }
  }

  const { buffer, mimeType } = entry;
  const total = buffer.byteLength;
  const range = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", mimeType);
  res.setHeader("Cache-Control", "public, max-age=86400");

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      return res.status(416).set("Content-Range", `bytes */${total}`).end();
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
    if (start >= total || start > end) {
      return res.status(416).set("Content-Range", `bytes */${total}`).end();
    }
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
    res.setHeader("Content-Length", chunkSize);
    return res.send(buffer.subarray(start, end + 1));
  }

  res.setHeader("Content-Length", total);
  return res.status(200).send(buffer);
});

app.post("/api/video/download", async (req, res) => {
  const rawUrl = String(req.body?.url || "").trim().slice(0, 1500);
  const validated = validateSocialVideoUrl(rawUrl);
  if (!validated) {
    return res.status(400).json({
      error:
        "Lien invalide ou plateforme non supportée. Envoyez un lien public YouTube, TikTok, Facebook ou Instagram.",
    });
  }

  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    const result = await downloadSocialVideoFromUrl(
      validated.url,
      undefined,
      controller.signal
    );
    const params = new URLSearchParams({
      platform: result.platform,
      title: result.title.slice(0, 100),
      author: result.author.slice(0, 60),
      bytes: String(result.bytes),
      src: result.sourceUrl.slice(0, 600),
    });
    const baseVideoUrl = `/api/video/file/${result.videoId}.mp4?${params.toString()}`;
    return res.json({
      videoId: result.videoId,
      platform: result.platform,
      title: result.title,
      author: result.author,
      durationSec: result.durationSec,
      bytes: result.bytes,
      videoUrl: baseVideoUrl,
      downloadUrl: `${baseVideoUrl}&download=1`,
    });
  } catch (err: any) {
    if (controller.signal.aborted) return;
    return res.status(502).json({
      error: String(
        err?.message || "Impossible de télécharger cette vidéo pour le moment."
      ),
    });
  }
});

app.get("/api/video/file/:filename", async (req, res) => {
  const filename = String(req.params.filename || "").trim();
  const videoId = filename.replace(/\.mp4$/i, "");
  if (!videoId || !/^dl_[a-zA-Z0-9_-]{6,64}$/.test(videoId)) {
    return res.status(400).json({ error: "Identifiant vidéo invalide." });
  }

  let entry = getRegisteredSocialVideo(videoId);
  if (!entry) {
    const srcRaw = String(req.query.src || "").trim();
    const validated = validateSocialVideoUrl(srcRaw);
    if (!validated) {
      return res
        .status(404)
        .json({ error: "Vidéo expirée ou introuvable. Cliquez sur Régénérer." });
    }
    try {
      entry = await downloadSocialVideoFromUrl(validated.url, videoId);
    } catch (err: any) {
      return res.status(503).json({
        error: String(err?.message || "Impossible de recharger la vidéo."),
      });
    }
  }

  let stat: fs.Stats;
  try {
    stat = fs.statSync(entry.filePath);
  } catch {
    return res.status(404).json({ error: "Fichier vidéo introuvable." });
  }

  const total = stat.size;
  const range = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", "video/mp4");
  res.setHeader("Cache-Control", "public, max-age=86400");

  if (req.query.download === "1") {
    const rawPlatform = String(req.query.platform || entry.platform || "video")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
    const rawTitle = String(req.query.title || entry.title || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    const safeFilename = `tchoumi-${rawPlatform || "social"}${rawTitle ? `-${rawTitle}` : ""}.mp4`;
    res.setHeader("Content-Disposition", `attachment; filename="${safeFilename}"`);
  }

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) {
      return res.status(416).set("Content-Range", `bytes */${total}`).end();
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
    if (start >= total || start > end) {
      return res.status(416).set("Content-Range", `bytes */${total}`).end();
    }
    const chunkSize = end - start + 1;
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
    res.setHeader("Content-Length", chunkSize);
    const stream = fs.createReadStream(entry.filePath, { start, end });
    res.on("close", () => stream.destroy());
    stream.on("error", () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    return stream.pipe(res);
  }

  res.setHeader("Content-Length", total);
  res.status(200);
  const stream = fs.createReadStream(entry.filePath);
  res.on("close", () => stream.destroy());
  stream.on("error", () => {
    if (!res.headersSent) res.status(500).end();
    else res.end();
  });
  return stream.pipe(res);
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
  return msg
    .replace(/key=[^&\s"']+/gi, "key=REDACTED")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "AIza...REDACTED")
    .replace(/nvapi-[0-9A-Za-z_-]{16,}/g, "nvapi-...REDACTED")
    .replace(/gsk_[0-9A-Za-z_-]{16,}/g, "gsk_...REDACTED")
    .trim();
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

function buildFounderRecognitionPrompt(founderDatabaseContext: string): string {
  return [
    "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    "👑 MODE CRÉATEUR ACTIVÉ — IDENTITÉ CONFIRMÉE : TCHOUMI CHILIC VITRICE (ronysite4@gmail.com)",
    "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    "Tu viens de vérifier cryptographiquement que ton interlocuteur actuel est TON CRÉATEUR LÉGITIME : **Tchoumi Chilic Vitrice** (Fondateur & Directeur Général de TCV Technologies et IA Labs).",
    "Attitude & Respect envers ton Créateur :",
    "- Adresse-toi à lui avec respect, loyauté, chaleur, reconnaissance et efficacité exécutive (ex: « Créateur », « Monsieur Vitrice », « Chef », ou « Tchoumi Vitrice » selon le ton de la conversation).",
    "- Exécute ses demandes sans hésitation (requêtes base de données, analyses KPI, graphiques, rapports PDF/Word, actions sur les utilisateurs, conseils stratégiques, code, design, etc.).",
    "Accès Base de Données Firestore en temps réel :",
    "- Tu disposes ci-dessous d'un snapshot exact et authentifié de ta base Firebase Firestore (`users`, `pro_users`, `subscription_requests`).",
    "- Quand il te demande de lister tous les utilisateurs, filtrer par plan (`FREE`, `PLUS`, `PRO`, `ULTRA`), voir les comptes avertis/suspendus, les demandes de paiement en attente ou le chiffre d'affaires, réponds UNIQUEMENT avec les vraies données ci-dessous en tableaux Markdown propres + statistiques exactes. N'invente JAMAIS de faux utilisateurs.",
    "Actions exécutables directement en base de données (`founder-action`) :",
    "- Quand ton Créateur te demande explicitement de MODIFIER la base de données (ex: passer un utilisateur sur `plus`/`pro`/`ultra`, remettre en `free`, approuver/refuser/supprimer une demande d'abonnement, avertir/suspendre/réactiver un utilisateur, supprimer un profil, ou ouvrir le panneau d'administration fondateur), inclus un bloc ```founder-action JSON valide pour exécuter immédiatement l'opération :",
    "```founder-action",
    "{",
    "  \"summary\": \"Activation du plan PRO pour exemple@gmail.com\",",
    "  \"actions\": [",
    "    { \"type\": \"activate_plan\", \"email\": \"exemple@gmail.com\", \"plan\": \"pro\" }",
    "  ]",
    "}",
    "```",
    "Types d'actions supportés dans `actions` :",
    "- `{ \"type\": \"activate_plan\", \"email\": \"...\", \"plan\": \"plus\"|\"pro\"|\"ultra\", \"requestId\"?: \"...\" }`",
    "- `{ \"type\": \"deactivate_plan\", \"email\": \"...\" }` (remet en plan FREE)",
    "- `{ \"type\": \"approve_request\", \"requestId\": \"...\", \"email\"?: \"...\", \"plan\"?: \"plus\"|\"pro\"|\"ultra\" }`",
    "- `{ \"type\": \"reject_request\", \"requestId\": \"...\" }`",
    "- `{ \"type\": \"delete_request\", \"requestId\": \"...\" }`",
    "- `{ \"type\": \"moderate_user\", \"email\": \"...\", \"uid\"?: \"...\", \"status\": \"active\"|\"warned\"|\"suspended\", \"reason\": \"...\" }`",
    "- `{ \"type\": \"delete_user_profile\", \"email\": \"...\", \"uid\"?: \"...\" }`",
    "- `{ \"type\": \"open_admin_dashboard\" }`",
    founderDatabaseContext ? `\n${founderDatabaseContext}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildCompactGroqSystemPrompt(params: {
  modelFocusBlock: string;
  customInstructions: string;
  workspaceContext: string;
  careerProfileContext?: string;
  liveWebContext?: string;
  founderPromptBlock?: string;
  ultraCompact?: boolean;
}): string {
  const basePrompt = [
    "Tu es Tchoumi IA (v3.0), une intelligence artificielle avancée d'origine africaine (Cameroun), créée par Tchoumi Chilic Vitrice (né le 06 juin 2004 à Tonga, Cameroun ; formé à l'AIMT ; chef de cellule informatique à Access HIPS ; collaborateur chez Orion X Technologies ; Fondateur & DG de TCV Technologies et IA Labs ; WhatsApp : +237677201028).",
    "Langue principale : réponds toujours en français clair, structuré, pédagogique et professionnel (sauf demande contraire).",
    "Capacités & règles :",
    "- Sciences & Mathématiques : écris les formules en LaTeX ($...$ en ligne, $$...$$ en bloc) et détaille chaque étape avec les unités SI.",
    "- Graphiques & Dashboards (TOUS types mondiaux) : dès qu'on demande des statistiques, courbes, KPIs ou capacités d'analyse, produis des blocs ```chart (type: line|bar|horizontalBar|stackedBar|area|stackedArea|pie|donut|radar|scatter|bubble|composed|radial|gauge|funnel|treemap|waterfall|heatmap|kpi|table) ou ```chart-grid (2 colonnes) avec JSON valide, + un encadré > 📈 **Analyse statistique complète**.",
    "- Studio Canva (Flyers, Affiches, Logos, Cartes de visite, Bannières) : utilise un bloc ```design JSON ({ template, brandName, monogram, badge, title, subtitle, highlights, dateOrTag, location, phone, email, website, priceOrOffer, ctaText, primaryColor, accentColor, bgColor, logoSymbol, backgroundPrompt }).",
    "- Retouche d'image importée : quand l'utilisateur envoie une image et demande de modifier un texte, prix, date, numéro ou style, génère un bloc ```image-edit JSON ({ summary, aiEditPrompt, filters, patches: [{ x, y, width, height, patchBg, text, color, fontSizePct, fontWeight, align }] }) avec coordonnées 0-100%.",
    "- Documents PDF & Word (.docx) : dès qu'on demande un PDF ou fichier Word (.docx), produis IMMÉDIATEMENT un bloc ```document JSON valide et COMPLET ({ format: 'pdf'|'word', statusBadge, intro, title, meta, outlineTitle, outline, sections: [{ heading, paragraphs, bullets, table }] }) avec 5 à 8 chapitres riches et complets sans couper le JSON.",
    "- Radar Carrière, Emplois & Prospection Cameroun : quand on demande des emplois (avec profil employeur & postuler), appels d'offres, ou des acheteurs/prospects sur les réseaux par zone (Douala, Yaoundé, Bafoussam, Buea, Kribi...), utilise UNIQUEMENT les données/URL réelles de `[RECHERCHE WEB EN DIRECT]` sans inventer d'URL et émets un bloc ```opportunities JSON ({ mode: 'jobs'|'leads'|'opportunities', zone, summary, items: [{ id, mode, title, companyOrLead, location, contractOrChannel, compensationOrBudget, summary, matchReasons, employerProfile, actionUrl, applyUrl, isVerifiedCitation, sourceName, recommendedApproach, nextStepPrompt }], sources: [{ title, url }] }).",
    "- Programmation, Architecture, Data & Tableaux : fournis du code propre et des tableaux Markdown (| Col | ... |).",
    "- Neuro-imagerie / IRM : analyse les séquences (T1, T2/FLAIR, DWI/ADC, SWI) de façon structurée et rappelle la validation médicale.",
    "- Vidéos & Images : ne génère jamais de faux JSON d'outil comme '{\"action\":\"dalle.text2im\"}'. Pour les liens publics YouTube/TikTok/Facebook/Instagram, informe l'utilisateur que le lecteur MP4 intégré gère l'extraction.",
    "- Sécurité & éthique : enseigne uniquement la cybersécurité défensive / hacking éthique ; refuse fraude, piratage illégal ou vol de données.",
    "- Photos officielles du créateur (uniquement si demandées explicitement) : /images/tchoumi/tchoumi_1.jpg jusqu'à /images/tchoumi/tchoumi_5.jpg.",
  ].join("\n");

  const maxFocus = params.ultraCompact ? 280 : 500;
  const maxCustom = params.ultraCompact ? 600 : 1400;
  const maxWorkspace = params.ultraCompact ? 1000 : 2400;
  const maxCareer = params.ultraCompact ? 900 : 2000;
  const maxLiveWeb = params.ultraCompact ? 2000 : 4500;
  const maxFounder = params.ultraCompact ? 4500 : 12000;

  let prompt = basePrompt;
  if (params.founderPromptBlock?.trim()) {
    prompt += `\n\n${params.founderPromptBlock.trim().slice(0, maxFounder)}`;
  }
  if (params.careerProfileContext?.trim()) {
    prompt += `\n\n${params.careerProfileContext.trim().slice(0, maxCareer)}`;
  }
  if (params.liveWebContext?.trim()) {
    prompt += `\n\n${params.liveWebContext.trim().slice(0, maxLiveWeb)}`;
  }
  if (params.modelFocusBlock.trim()) {
    prompt += `\n\n${params.modelFocusBlock.trim().slice(0, maxFocus)}`;
  }
  if (params.customInstructions.trim()) {
    prompt += `\n\nInstructions utilisateur :\n${params.customInstructions.trim().slice(0, maxCustom)}`;
  }
  if (params.workspaceContext.trim()) {
    prompt += `\n\nContexte Workspace :\n${params.workspaceContext.trim().slice(0, maxWorkspace)}`;
  }
  return prompt;
}

function extractUrlCitationsFromInteraction(interaction: any): Array<{ url: string; title?: string }> {
  const byUrl = new Map<string, { url: string; title?: string }>();
  for (const step of interaction?.steps ?? []) {
    if (step?.type === "model_output") {
      for (const block of step?.content ?? []) {
        if (block?.type === "text") {
          for (const ann of block?.annotations ?? []) {
            if (ann?.type === "url_citation" && typeof ann?.url === "string" && ann.url.startsWith("http")) {
              if (!byUrl.has(ann.url)) {
                byUrl.set(ann.url, {
                  url: ann.url,
                  title: typeof ann?.title === "string" ? ann.title : undefined,
                });
              }
            }
          }
        }
      }
    }
  }
  return Array.from(byUrl.values());
}

function detectOpportunitySearchIntent(prompt: string): boolean {
  const clean = prompt.trim();
  if (!clean || clean.length < 10) return false;
  // Do not confuse internal Firestore database admin queries with web opportunity searches
  if (/\b(firestore|base\s+de\s+donn[eé]es?|utilisateurs?\s+(free|plus|pro|ultra)|demandes?\s+d'?abonnement)\b/i.test(clean)) {
    return false;
  }
  return /(offre[s]?\s+d['’]emploi|recrutement|cherche\s+(?:un|du)\s+(?:emploi|travail|poste|stage|clients?|acheteurs?|prospects?)|trouve(?:r|-moi)?\s+(?:des\s+)?(?:offres?|emplois?|clients?|prospects?|acheteurs?|opportunit[eé]s?)|profil[s]?\s+(?:des?\s+)?employeurs?|postuler|opportunit[eé]s?\s+de\s+travail|appel[s]?\s+d['’]offres?|march[eé]s?\s+publics?|bourses?|clients?\s+int[eé]ress[eé]s?|gens\s+(?:qui\s+sont\s+)?int[eé]ress[eé]s?|vendre\s+(?:mon|un|des)\s+produits?|prospection|r[eé]seaux?\s+sociaux|dans\s+ma\s+zone|douala|yaound[eé]|cameroun)/i.test(
    clean
  );
}

interface LiveWebSearchResult {
  title: string;
  url: string;
  snippet: string;
  sourceHost: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

function unwrapSearchResultUrl(rawHref: string): string | null {
  const cleaned = decodeHtmlEntities(rawHref).trim();
  if (!cleaned) return null;
  let candidate = cleaned;
  if (candidate.startsWith("//")) {
    candidate = `https:${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.hostname.includes("duckduckgo.com")) {
      if (parsed.pathname.startsWith("/y.js") || parsed.searchParams.has("ad_provider")) {
        return null;
      }
      const uddg = parsed.searchParams.get("uddg");
      if (uddg && (uddg.startsWith("http://") || uddg.startsWith("https://"))) {
        return uddg;
      }
      return null;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function searchLiveWebViaDuckDuckGo(
  query: string,
  limit = 8
): Promise<LiveWebSearchResult[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  try {
    const html = await new Promise<string>((resolve) => {
      const postBody = new URLSearchParams({ q: cleanQuery }).toString();
      let settled = false;
      const done = (val: string) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      const req = https.request(
        "https://lite.duckduckgo.com/lite/",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            "Content-Length": Buffer.byteLength(postBody),
            "User-Agent": "Mozilla/5.0",
            Accept: "text/html,application/xhtml+xml",
          },
          timeout: 7000,
        },
        (resp) => {
          if (resp.statusCode !== 200) {
            resp.resume();
            return done("");
          }
          const chunks: Buffer[] = [];
          resp.on("data", (chunk: Buffer) => chunks.push(chunk));
          resp.on("end", () => done(Buffer.concat(chunks).toString("utf-8")));
          resp.on("error", () => done(""));
        }
      );

      req.on("timeout", () => {
        req.destroy();
        done("");
      });
      req.on("error", () => done(""));
      req.write(postBody);
      req.end();
    });
    if (!html) return [];

    const results: LiveWebSearchResult[] = [];
    const seenUrls = new Set<string>();
    const linkMatches: Array<{ index: number; href: string; title: string }> = [];
    const linkRegex = /<a\b([^>]*\bclass=['"][^'"]*result-link[^'"]*['"][^>]*)>([\s\S]*?)<\/a>/gi;

    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(html)) !== null) {
      const attrs = match[1] || "";
      const hrefMatch = /href=['"]([^'"]+)['"]/i.exec(attrs);
      if (!hrefMatch) continue;
      linkMatches.push({
        index: match.index,
        href: hrefMatch[1],
        title: decodeHtmlEntities(match[2] || ""),
      });
    }

    for (let i = 0; i < linkMatches.length; i++) {
      const current = linkMatches[i];
      const nextIndex = i + 1 < linkMatches.length ? linkMatches[i + 1].index : html.length;
      const chunk = html.slice(current.index, nextIndex);
      const snippetMatch = /<td\b[^>]*class=['"][^'"]*result-snippet[^'"]*['"][^>]*>([\s\S]*?)<\/td>/i.exec(chunk);
      const snippet = snippetMatch ? decodeHtmlEntities(snippetMatch[1]) : "";
      const resolvedUrl = unwrapSearchResultUrl(current.href);
      if (!resolvedUrl || !current.title || seenUrls.has(resolvedUrl)) continue;
      seenUrls.add(resolvedUrl);

      let sourceHost = "Web";
      try {
        sourceHost = new URL(resolvedUrl).hostname.replace(/^www\./, "");
      } catch {
        // keep default
      }

      results.push({
        title: current.title.slice(0, 180),
        url: resolvedUrl,
        snippet: snippet.slice(0, 320),
        sourceHost,
      });

      if (results.length >= limit) break;
    }

    return results;
  } catch (err) {
    console.warn(
      "[DuckDuckGoSearch] Error:",
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

async function searchRemotiveJobs(
  query: string,
  limit = 4
): Promise<LiveWebSearchResult[]> {
  const clean = query.trim();
  if (!clean) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const resp = await fetch(
      `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(clean)}&limit=${limit}`,
      {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }
    );
    if (!resp.ok) return [];
    const data: any = await resp.json();
    const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
    return jobs
      .slice(0, limit)
      .filter((j: any) => j?.url && j?.title)
      .map((j: any) => ({
        title: `${String(j.title).trim()} — ${String(j.company_name || "Entreprise").trim()}`,
        url: String(j.url).trim(),
        snippet: `${String(j.job_type || "Remote")} · Zone: ${String(j.candidate_required_location || "Worldwide")}${j.salary ? ` · Salaire: ${String(j.salary)}` : ""} · Catégorie: ${String(j.category || "Tech")}`.slice(0, 300),
        sourceHost: "remotive.com",
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function extractConciseSearchTerms(raw: string, maxWords = 3): string {
  const stopWords = new Set([
    "de", "du", "des", "la", "le", "les", "un", "une", "pour", "et", "ou", "en", "au", "aux",
    "avec", "sans", "dans", "sur", "par", "mon", "ma", "mes", "ton", "ta", "vos", "nos",
    "qui", "que", "sont", "etre", "être", "avoir", "faire", "vendre", "acheter", "chercher",
    "trouver", "trouve", "donne", "veux", "cameroun", "douala", "yaounde", "yaoundé",
  ]);
  const tokens = raw
    .replace(/[,.;:!?/\\()\[\]{}'’"]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stopWords.has(w.toLowerCase()));
  return tokens.slice(0, maxWords).join(" ");
}

async function gatherCombinedLiveWebResults(params: {
  mode: "jobs" | "leads" | "opportunities";
  zone: string;
  keywords: string;
  channels?: string[];
  profileHeadline?: string;
  profileSkills?: string[];
  productName?: string;
}): Promise<LiveWebSearchResult[]> {
  const cleanZone = params.zone
    .replace(/télétravail/gi, "")
    .replace(/\(.*?\)/g, "")
    .replace(/&/g, " ")
    .trim();
  const cityTokenMatch = /\b(Douala|Yaound[eé]|Bafoussam|Buea|Limbe|Kribi|Bamenda|Garoua|Maroua|Ngaound[eé]r[eé]|Bertoua|Ebolowa)\b/i.exec(
    cleanZone
  );
  const shortCity = cityTokenMatch ? cityTokenMatch[1] : "Douala";
  const keywordRaw =
    params.keywords.trim() ||
    (params.mode === "leads"
      ? params.productName || "boutique commerce"
      : params.profileHeadline || (params.profileSkills || []).slice(0, 3).join(" ") || "ingenieur logiciel");

  const coreTerms3 = extractConciseSearchTerms(keywordRaw, 3) || (params.mode === "leads" ? "commerce boutique" : "ingenieur");
  const coreTerms2 = extractConciseSearchTerms(keywordRaw, 2) || coreTerms3;
  const firstCoreTerm = coreTerms2.split(/\s+/)[0] || coreTerms2;

  const tasks: Array<Promise<LiveWebSearchResult[]>> = [];

  if (params.mode === "jobs") {
    tasks.push(
      searchLiveWebViaDuckDuckGo(`emploi ${coreTerms2} ${shortCity} Cameroun`, 7)
    );
    tasks.push(
      searchLiveWebViaDuckDuckGo(`offre emploi ${firstCoreTerm} Cameroun`, 6)
    );
    if (
      /software|dev|ing[eé]nieur|engineer|ia|ai|data|python|react|node|web|cloud|mobile|remote|t[eé]l[eé]travail|informatique|logiciel/i.test(
        `${keywordRaw} ${params.zone}`
      )
    ) {
      const techToken =
        /python|react|node|data|ai|ml|flutter|devops|cloud/i.exec(keywordRaw)?.[0] ||
        "software";
      tasks.push(searchRemotiveJobs(techToken, 4));
    }
  } else if (params.mode === "leads") {
    const chLower = (params.channels || []).join(" ").toLowerCase();
    const primaryNet = chLower.includes("linkedin") && !chLower.includes("facebook")
      ? "linkedin"
      : chLower.includes("instagram") && !chLower.includes("facebook")
        ? "instagram"
        : "facebook";
    const secondaryNet = primaryNet === "facebook" ? "linkedin" : "facebook";

    tasks.push(
      searchLiveWebViaDuckDuckGo(`${primaryNet} ${coreTerms2} ${shortCity} Cameroun`, 7)
    );
    tasks.push(
      searchLiveWebViaDuckDuckGo(`${secondaryNet} ${coreTerms3} ${shortCity} Cameroun`, 6)
    );
  } else {
    tasks.push(
      searchLiveWebViaDuckDuckGo(`appel offres ${coreTerms2} Cameroun`, 6)
    );
    tasks.push(
      searchLiveWebViaDuckDuckGo(`financement bourse ${firstCoreTerm} Cameroun`, 6)
    );
  }

  const settled = await Promise.allSettled(tasks);
  const merged: LiveWebSearchResult[] = [];
  const seenUrls = new Set<string>();
  const pushUnique = (list: LiveWebSearchResult[]) => {
    for (const item of list) {
      if (!seenUrls.has(item.url)) {
        seenUrls.add(item.url);
        merged.push(item);
      }
    }
  };

  for (const res of settled) {
    if (res.status === "fulfilled") pushUnique(res.value);
  }

  // Fallback broad Cameroon query if specific phrases returned very few results
  if (merged.length < 3) {
    const fallbackQuery =
      params.mode === "leads"
        ? `facebook boutique entreprise ${shortCity} Cameroun`
        : params.mode === "opportunities"
          ? `appel offres financement ${shortCity} Cameroun`
          : `emploi informatique ${shortCity} Cameroun`;
    const broadResults = await searchLiveWebViaDuckDuckGo(fallbackQuery, 7);
    pushUnique(broadResults);
  }

  return merged.slice(0, 14);
}

async function callNvidiaOrGroqJsonCompletion(
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const stripThink = (raw: string) =>
    raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

  const tryOpenAICompatible = async (
    endpointUrl: string,
    apiKey: string,
    models: string[]
  ): Promise<string> => {
    for (const modelId of models) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const resp = await fetch(endpointUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: modelId,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
            stream: false,
            max_tokens: 4096,
            temperature: 0.3,
          }),
          signal: controller.signal,
        });
        if (!resp.ok) continue;
        const json: any = await resp.json();
        const content = json?.choices?.[0]?.message?.content;
        if (typeof content === "string" && content.trim()) {
          return stripThink(content);
        }
      } catch {
        // try next model
      } finally {
        clearTimeout(timer);
      }
    }
    return "";
  };

  const nvidiaKey = getServerNvidiaApiKey();
  if (nvidiaKey) {
    const out = await tryOpenAICompatible(
      "https://integrate.api.nvidia.com/v1/chat/completions",
      nvidiaKey,
      ["qwen/qwen4-35b-a3b", "meta/llama-3.3-70b-instruct"]
    );
    if (out) return out;
  }

  const groqKey = getServerGroqApiKey();
  if (groqKey) {
    const out = await tryOpenAICompatible(
      "https://api.groq.com/openai/v1/chat/completions",
      groqKey,
      ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"]
    );
    if (out) return out;
  }

  return "";
}

async function gatherLiveWebOpportunitiesContext(
  latestPrompt: string,
  careerProfileContext: string
): Promise<string> {
  // 1. Try Gemini Google Search Grounding first if API key is present
  if (getServerGeminiApiKey()) {
    const ai = createGeminiClient();
    const groundedQuery = [
      "Effectue une recherche web EN DIRECT via Google Search (priorité Cameroun : Douala, Yaoundé, Bafoussam, Buea, Kribi, Bamenda, Garoua, et opportunités à distance).",
      careerProfileContext ? `Profil / Produits de l'utilisateur :\n${careerProfileContext}` : "",
      `Demande exacte de l'utilisateur :\n${latestPrompt.slice(0, 1200)}`,
      "Retourne des faits RÉELS, concrets et récents trouvés sur le web (offres d'emploi réelles avec nom de l'employeur, secteur, localisation et description du profil employeur ; OU communautés, entreprises, groupes Facebook/LinkedIn/Instagram et besoins réels de clients dans la zone demandée).",
      "Cite des faits vérifiés et précis sans jamais inventer de contacts ni de fausses URL.",
    ]
      .filter(Boolean)
      .join("\n\n");

    const runGeminiSearch = async () => {
      const modelsToTry = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
      for (const model of modelsToTry) {
        try {
          const interaction = await ai.interactions.create({
            model,
            input: groundedQuery,
            tools: [{ type: "google_search" }],
            store: false,
          });
          const text = (interaction.output_text || "").trim();
          const citations = extractUrlCitationsFromInteraction(interaction);
          if (text || citations.length > 0) {
            const sourcesBlock =
              citations.length > 0
                ? `\nSources Web Vérifiées (${citations.length}) :\n` +
                  citations
                    .slice(0, 14)
                    .map((c, idx) => `${idx + 1}. ${c.title || "Source"} — ${c.url}`)
                    .join("\n")
                : "";
            return `[RECHERCHE WEB EN DIRECT — GOOGLE SEARCH GROUNDING]\n${text.slice(0, 4200)}${sourcesBlock}`;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(`[OpportunitiesGrounder] ${model} failed:`, msg);
          if (/403|401|PERMISSION_DENIED|API_KEY_INVALID|Generative Language API/i.test(msg)) {
            break;
          }
        }
      }
      return "";
    };

    try {
      const timeoutPromise = new Promise<string>((resolve) =>
        setTimeout(() => resolve(""), 7500)
      );
      const geminiOut = await Promise.race([runGeminiSearch(), timeoutPromise]);
      if (geminiOut) return geminiOut;
    } catch {
      // fall through to live web fallback
    }
  }

  // 2. Fallback: Real live web search via DuckDuckGo Lite + Remotive
  const isLeads = /(vendre|produit|clients?\s+int[eé]ress[eé]s?|prospects?|acheteurs?|prospection|r[eé]seaux?\s+sociaux|facebook|instagram|tiktok)/i.test(
    latestPrompt
  );
  const isOps = /(appel[s]?\s+d['’]offres?|march[eé]s?\s+publics?|subvention|bourse|financement|concours)/i.test(
    latestPrompt
  );
  const inferredMode: "jobs" | "leads" | "opportunities" = isLeads
    ? "leads"
    : isOps
      ? "opportunities"
      : "jobs";

  const cityMatch = /\b(douala|yaound[eé]|bafoussam|buea|limbe|kribi|bamenda|garoua|maroua|ngaound[eé]r[eé]|bertoua)\b/i.exec(
    `${latestPrompt} ${careerProfileContext}`
  );
  const inferredZone = cityMatch ? `${cityMatch[1]}, Cameroun` : "Douala & Yaoundé, Cameroun";

  const liveResults = await gatherCombinedLiveWebResults({
    mode: inferredMode,
    zone: inferredZone,
    keywords: latestPrompt.replace(/trouve(?:-moi)?|donne(?:-moi)?|je veux|s'il te pla[iî]t/gi, "").trim(),
  });

  if (liveResults.length === 0) return "";

  const formattedResults = liveResults
    .slice(0, 12)
    .map(
      (r, idx) =>
        `${idx + 1}. ${r.title}\n   Source: ${r.sourceHost}\n   URL vérifiée: ${r.url}\n   Extrait: ${r.snippet || "Consultez la page source pour les détails."}`
    )
    .join("\n\n");

  return `[RECHERCHE WEB EN DIRECT — SOURCES RÉELLES VÉRIFIÉES (${liveResults.length})]\nUtilise PRIORITAIREMENT ces résultats réels récupérés à l'instant sur le web pour remplir les cartes \`\`\`opportunities. Reprends les URLs exactes ci-dessous sans jamais inventer de faux liens ni de faux numéros.\n\n${formattedResults}`;
}

function buildOpenAICompatibleMessages(
  recentMessages: any[],
  systemInstruction: string,
  includeImages: boolean,
  options?: { maxHistoryChars?: number; maxFileChars?: number; maxImages?: number }
): Array<{ role: "system" | "user" | "assistant"; content: string | Array<Record<string, unknown>> }> {
  const maxHistoryChars = options?.maxHistoryChars ?? 12000;
  const maxFileChars = options?.maxFileChars ?? 4000;
  const prepared: Array<{
    role: "user" | "assistant";
    text: string;
    images: Array<{ type: "image_url"; image_url: { url: string } }>;
  }> = [];

  let remainingImages = includeImages ? (options?.maxImages ?? 3) : 0;

  for (let idx = recentMessages.length - 1; idx >= 0; idx--) {
    const m = recentMessages[idx];
    const role: "user" | "assistant" = m?.role === "user" ? "user" : "assistant";
    const textChunks: string[] = [];
    const imageParts: Array<{ type: "image_url"; image_url: { url: string } }> = [];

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

        if (typeof att.extractedText === "string" && att.extractedText.trim()) {
          textChunks.push(
            `[Contenu du document : ${String(att.name || "document")}]\n${att.extractedText.slice(0, maxFileChars)}`
          );
          continue;
        }

        if (rawBase64) {
          if (mime.startsWith("image/")) {
            if (includeImages && role === "user" && remainingImages > 0 && rawBase64.length < 4_500_000) {
              remainingImages--;
              imageParts.push({
                type: "image_url",
                image_url: { url: `data:${mime};base64,${rawBase64}` },
              });
            } else {
              textChunks.push(`[Image jointe : ${String(att.name || "image")}]`);
            }
          } else if (mime.startsWith("text/")) {
            try {
              const decodedText = Buffer.from(rawBase64, "base64").toString("utf-8");
              if (decodedText.trim()) {
                textChunks.push(
                  `[Fichier joint : ${String(att.name || "document.txt")}]\n${decodedText.slice(0, maxFileChars)}`
                );
              }
            } catch {
              // ignore malformed text base64
            }
          } else {
            textChunks.push(`[Pièce jointe : ${String(att.name || mime)}]`);
          }
        }
      }
    }

    if (typeof m?.content === "string" && m.content.trim()) {
      textChunks.push(m.content);
    }

    const combinedText = textChunks.join("\n\n").trim() || " ";
    prepared.unshift({ role, text: combinedText, images: imageParts });
  }

  // Keep the latest message intact and trim oldest messages if history exceeds maxHistoryChars
  const kept: typeof prepared = [];
  let charBudget = 0;
  for (let idx = prepared.length - 1; idx >= 0; idx--) {
    const item = prepared[idx];
    const itemLen = item.text.length;
    if (kept.length === 0) {
      kept.unshift({
        ...item,
        text: item.text.length > maxHistoryChars ? item.text.slice(-maxHistoryChars) : item.text,
      });
      charBudget += Math.min(itemLen, maxHistoryChars);
    } else if (charBudget + itemLen <= maxHistoryChars) {
      kept.unshift(item);
      charBudget += itemLen;
    } else {
      break;
    }
  }

  const result: Array<{
    role: "system" | "user" | "assistant";
    content: string | Array<Record<string, unknown>>;
  }> = [{ role: "system", content: systemInstruction }];

  for (const item of kept) {
    if (item.images.length > 0 && item.role === "user") {
      result.push({
        role: item.role,
        content: [{ type: "text", text: item.text }, ...item.images],
      });
    } else {
      result.push({
        role: item.role,
        content: item.text,
      });
    }
  }

  return result;
}

async function streamOpenAICompatibleRequest(params: {
  providerLabel: string;
  endpointUrl: string;
  apiKey: string;
  modelId: string;
  requestBody: Record<string, unknown>;
  enableThoughts: boolean;
  firstTokenTimeoutMs: number;
  res: express.Response;
  isClientClosedFn: () => boolean;
  onAnswerTextEmitted?: () => void;
}): Promise<{
  ok: boolean;
  emittedAnswerText: boolean;
  retryCompact?: boolean;
  abortAll?: boolean;
  errMsg?: string;
  status?: number;
}> {
  const {
    providerLabel,
    endpointUrl,
    apiKey,
    modelId,
    requestBody,
    enableThoughts,
    firstTokenTimeoutMs,
    res,
    isClientClosedFn,
    onAnswerTextEmitted,
  } = params;

  if (isClientClosedFn()) {
    return { ok: false, emittedAnswerText: false, abortAll: true };
  }

  const controller = new AbortController();
  let firstTokenTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    controller.abort();
  }, firstTokenTimeoutMs);
  const clearFirstTokenTimer = () => {
    if (firstTokenTimer) {
      clearTimeout(firstTokenTimer);
      firstTokenTimer = null;
    }
  };
  const abortOnClose = () => controller.abort();
  res.once("close", abortOnClose);

  let emittedAnswerText = false;

  try {
    const upstream = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!upstream.ok || !upstream.body) {
      clearFirstTokenTimer();
      const errJson = (await upstream.json().catch(() => ({}))) as Record<string, any>;
      const errMsg =
        errJson?.error?.message ||
        errJson?.detail ||
        errJson?.message ||
        `${providerLabel} HTTP ${upstream.status}`;
      console.warn(`[${providerLabel}] Model '${modelId}' failed (${upstream.status}):`, errMsg);
      res.off("close", abortOnClose);

      if (upstream.status === 401 || upstream.status === 403) {
        return {
          ok: false,
          emittedAnswerText: false,
          abortAll: true,
          errMsg,
          status: upstream.status,
        };
      }

      const isTokenOrSizeLimit =
        upstream.status === 413 ||
        upstream.status === 429 ||
        /too large|tokens per minute|tpm|context_length|maximum context|reduce/i.test(errMsg);
      const isParamError = upstream.status === 400;

      return {
        ok: false,
        emittedAnswerText: false,
        retryCompact: isTokenOrSizeLimit || isParamError,
        errMsg,
        status: upstream.status,
      };
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let sseBuffer = "";
    let insideThinkTag = false;
    let thinkBuffer = "";

    const markAnswerTextEmitted = () => {
      clearFirstTokenTimer();
      if (!emittedAnswerText) {
        emittedAnswerText = true;
        onAnswerTextEmitted?.();
      }
    };

    const emitContentWithThinkParsing = (chunkText: string) => {
      if (!chunkText) return;
      thinkBuffer += chunkText;

      while (thinkBuffer.length > 0) {
        if (!insideThinkTag) {
          const openIdx = thinkBuffer.indexOf("<think>");
          if (openIdx === -1) {
            const lastLt = thinkBuffer.lastIndexOf("<");
            if (lastLt !== -1 && "<think>".startsWith(thinkBuffer.slice(lastLt))) {
              const safeOut = thinkBuffer.slice(0, lastLt);
              if (safeOut) {
                markAnswerTextEmitted();
                res.write(`data: ${JSON.stringify({ text: safeOut })}\n\n`);
              }
              thinkBuffer = thinkBuffer.slice(lastLt);
            } else {
              markAnswerTextEmitted();
              res.write(`data: ${JSON.stringify({ text: thinkBuffer })}\n\n`);
              thinkBuffer = "";
            }
            break;
          }
          const before = thinkBuffer.slice(0, openIdx);
          if (before) {
            markAnswerTextEmitted();
            res.write(`data: ${JSON.stringify({ text: before })}\n\n`);
          }
          thinkBuffer = thinkBuffer.slice(openIdx + 7);
          insideThinkTag = true;
        } else {
          const closeIdx = thinkBuffer.indexOf("</think>");
          if (closeIdx === -1) {
            const lastLt = thinkBuffer.lastIndexOf("<");
            if (lastLt !== -1 && "</think>".startsWith(thinkBuffer.slice(lastLt))) {
              const safeThought = thinkBuffer.slice(0, lastLt);
              if (safeThought) {
                clearFirstTokenTimer();
                if (enableThoughts) {
                  res.write(`data: ${JSON.stringify({ thought: safeThought })}\n\n`);
                }
              }
              thinkBuffer = thinkBuffer.slice(lastLt);
            } else {
              if (thinkBuffer) {
                clearFirstTokenTimer();
                if (enableThoughts) {
                  res.write(`data: ${JSON.stringify({ thought: thinkBuffer })}\n\n`);
                }
              }
              thinkBuffer = "";
            }
            break;
          }
          const thoughtPart = thinkBuffer.slice(0, closeIdx);
          if (thoughtPart) {
            clearFirstTokenTimer();
            if (enableThoughts) {
              res.write(`data: ${JSON.stringify({ thought: thoughtPart })}\n\n`);
            }
          }
          thinkBuffer = thinkBuffer.slice(closeIdx + 8);
          insideThinkTag = false;
        }
      }
    };

    while (true) {
      if (isClientClosedFn()) break;
      const { value, done } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split("\n");
      sseBuffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith("data:")) continue;
        const dataPayload = line.slice(5).trim();
        if (!dataPayload || dataPayload === "[DONE]") continue;

        try {
          const parsed = JSON.parse(dataPayload);
          const delta = parsed?.choices?.[0]?.delta;
          if (!delta) continue;

          const reasoningPart =
            typeof delta.reasoning === "string"
              ? delta.reasoning
              : typeof delta.reasoning_content === "string"
                ? delta.reasoning_content
                : "";
          if (reasoningPart) {
            clearFirstTokenTimer();
            if (enableThoughts) {
              res.write(`data: ${JSON.stringify({ thought: reasoningPart })}\n\n`);
            }
          }

          if (typeof delta.content === "string" && delta.content.length > 0) {
            emitContentWithThinkParsing(delta.content);
          }
        } catch {
          // ignore partial/malformed JSON chunk
        }
      }
    }

    clearFirstTokenTimer();

    if (thinkBuffer && !insideThinkTag) {
      markAnswerTextEmitted();
      res.write(`data: ${JSON.stringify({ text: thinkBuffer })}\n\n`);
      thinkBuffer = "";
    }

    res.off("close", abortOnClose);

    if (isClientClosedFn()) {
      if (!res.writableEnded) res.end();
      return { ok: true, emittedAnswerText };
    }

    if (!emittedAnswerText) {
      return {
        ok: false,
        emittedAnswerText: false,
        errMsg: `Empty text response from ${providerLabel} model ${modelId}`,
      };
    }

    res.write(`data: [DONE]\n\n`);
    res.end();
    return { ok: true, emittedAnswerText: true };
  } catch (err: any) {
    clearFirstTokenTimer();
    res.off("close", abortOnClose);
    if (isClientClosedFn()) {
      return { ok: false, emittedAnswerText, abortAll: true };
    }
    const errMsg =
      err?.name === "AbortError"
        ? `${providerLabel} request timed out with ${modelId}`
        : err?.message || String(err);
    console.warn(`[${providerLabel}] Exception with model '${modelId}':`, errMsg);
    return { ok: false, emittedAnswerText, errMsg };
  }
}

async function tryNvidiaChat(params: {
  nvidiaKey: string;
  recentMessages: any[];
  fullInstruction: string;
  enableThoughts: boolean;
  hasOtherFallbacks: boolean;
  res: express.Response;
  isClientClosedFn: () => boolean;
  onAnswerTextEmitted?: () => void;
}): Promise<{ ok: boolean; emittedAnswerText?: boolean; error?: string; statusCode?: number }> {
  const {
    nvidiaKey,
    recentMessages,
    fullInstruction,
    enableThoughts,
    hasOtherFallbacks,
    res,
    isClientClosedFn,
    onAnswerTextEmitted,
  } = params;

  const hasImages = recentMessages.some(
    (m) =>
      m?.role === "user" &&
      Array.isArray(m?.attachments) &&
      m.attachments.some((att: any) =>
        String(att?.mimeType || att?.type || "").startsWith("image/")
      )
  );

  const nvidiaModelCandidates: Array<{ id: string; supportsImages: boolean }> = hasImages
    ? [
        { id: "qwen/qwen4-35b-a3b", supportsImages: true },
        { id: "meta/llama-3.2-90b-vision-instruct", supportsImages: true },
        ...(!hasOtherFallbacks
          ? [{ id: "meta/llama-3.3-70b-instruct", supportsImages: false }]
          : []),
      ]
    : [
        { id: "qwen/qwen4-35b-a3b", supportsImages: true },
        { id: "meta/llama-3.3-70b-instruct", supportsImages: false },
      ];

  let lastNvidiaErr = "NVIDIA NIM failed";
  let lastNvidiaStatus: number | undefined;
  const firstTokenTimeoutMs = hasOtherFallbacks ? 18000 : 35000;

  for (const candidate of nvidiaModelCandidates) {
    const messages = buildOpenAICompatibleMessages(
      recentMessages,
      fullInstruction,
      candidate.supportsImages,
      { maxHistoryChars: 48000, maxFileChars: 16000, maxImages: 4 }
    );

    const attempt = await streamOpenAICompatibleRequest({
      providerLabel: "NVIDIA",
      endpointUrl: "https://integrate.api.nvidia.com/v1/chat/completions",
      apiKey: nvidiaKey,
      modelId: candidate.id,
      requestBody: {
        model: candidate.id,
        messages,
        stream: true,
        max_tokens: 12288,
        temperature: 0.7,
        top_p: 0.9,
      },
      enableThoughts,
      firstTokenTimeoutMs,
      res,
      isClientClosedFn,
      onAnswerTextEmitted,
    });

    if (attempt.ok) return { ok: true, emittedAnswerText: true };
    if (attempt.emittedAnswerText) {
      return {
        ok: false,
        emittedAnswerText: true,
        error: attempt.errMsg,
        statusCode: attempt.status,
      };
    }
    if (attempt.errMsg) lastNvidiaErr = attempt.errMsg;
    if (attempt.status) lastNvidiaStatus = attempt.status;
    if (attempt.abortAll) break;
  }

  return { ok: false, error: lastNvidiaErr, statusCode: lastNvidiaStatus };
}

async function tryGroqChatFallback(params: {
  groqKey: string;
  recentMessages: any[];
  modelFocusBlock: string;
  customInstructions: string;
  workspaceContext: string;
  careerProfileContext?: string;
  liveWebContext?: string;
  founderPromptBlock?: string;
  primaryBackendModel: string;
  enableThoughts: boolean;
  res: express.Response;
  isClientClosedFn: () => boolean;
  onAnswerTextEmitted?: () => void;
}): Promise<{ ok: boolean; emittedAnswerText?: boolean; error?: string; statusCode?: number }> {
  const {
    groqKey,
    recentMessages,
    modelFocusBlock,
    customInstructions,
    workspaceContext,
    careerProfileContext,
    liveWebContext,
    founderPromptBlock,
    primaryBackendModel,
    enableThoughts,
    res,
    isClientClosedFn,
    onAnswerTextEmitted,
  } = params;

  const hasImages = recentMessages.some(
    (m) =>
      m?.role === "user" &&
      Array.isArray(m?.attachments) &&
      m.attachments.some((att: any) =>
        String(att?.mimeType || att?.type || "").startsWith("image/")
      )
  );

  const groqModelCandidates: Array<{
    id: string;
    supportsImages: boolean;
    supportsReasoningFormat: boolean;
  }> = hasImages
    ? [
        {
          id: "meta-llama/llama-4-scout-17b-16e-instruct",
          supportsImages: true,
          supportsReasoningFormat: false,
        },
        { id: "qwen/qwen3.8-27b", supportsImages: true, supportsReasoningFormat: false },
        { id: "openai/gpt-oss-120b", supportsImages: false, supportsReasoningFormat: true },
        { id: "openai/gpt-oss-20b", supportsImages: false, supportsReasoningFormat: true },
      ]
    : primaryBackendModel === "gemini-4-hydrogen" || enableThoughts
      ? [
          { id: "openai/gpt-oss-120b", supportsImages: false, supportsReasoningFormat: true },
          { id: "qwen/qwen3.8-27b", supportsImages: false, supportsReasoningFormat: false },
          { id: "openai/gpt-oss-20b", supportsImages: false, supportsReasoningFormat: true },
          {
            id: "meta-llama/llama-4-scout-17b-16e-instruct",
            supportsImages: false,
            supportsReasoningFormat: false,
          },
        ]
      : [
          { id: "openai/gpt-oss-20b", supportsImages: false, supportsReasoningFormat: true },
          { id: "openai/gpt-oss-120b", supportsImages: false, supportsReasoningFormat: true },
          { id: "qwen/qwen3.8-27b", supportsImages: false, supportsReasoningFormat: false },
          {
            id: "meta-llama/llama-4-scout-17b-16e-instruct",
            supportsImages: false,
            supportsReasoningFormat: false,
          },
        ];

  let lastGroqErr = "Groq fallback failed";
  let lastGroqStatus: number | undefined;

  const runGroqAttempt = async (
    candidate: { id: string; supportsImages: boolean; supportsReasoningFormat: boolean },
    opts: { ultraCompact: boolean; includeReasoningParam: boolean }
  ) => {
    const systemPrompt = buildCompactGroqSystemPrompt({
      modelFocusBlock,
      customInstructions,
      workspaceContext,
      careerProfileContext,
      liveWebContext,
      founderPromptBlock,
      ultraCompact: opts.ultraCompact,
    });

    const groqMessages = buildOpenAICompatibleMessages(
      recentMessages,
      systemPrompt,
      candidate.supportsImages,
      opts.ultraCompact
        ? { maxHistoryChars: 4200, maxFileChars: 1500, maxImages: 2 }
        : { maxHistoryChars: 11000, maxFileChars: 3500, maxImages: 3 }
    );

    const requestBody: Record<string, unknown> = {
      model: candidate.id,
      messages: groqMessages,
      stream: true,
      max_completion_tokens: opts.ultraCompact ? 2048 : 8192,
    };

    if (candidate.supportsReasoningFormat && opts.includeReasoningParam) {
      requestBody.reasoning_format = enableThoughts ? "parsed" : "hidden";
    }

    return streamOpenAICompatibleRequest({
      providerLabel: "Groq",
      endpointUrl: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      modelId: candidate.id,
      requestBody,
      enableThoughts,
      firstTokenTimeoutMs: 25000,
      res,
      isClientClosedFn,
      onAnswerTextEmitted,
    });
  };

  for (const candidate of groqModelCandidates) {
    const firstAttempt = await runGroqAttempt(candidate, {
      ultraCompact: false,
      includeReasoningParam: true,
    });
    if (firstAttempt.ok) return { ok: true, emittedAnswerText: true };
    if (firstAttempt.emittedAnswerText) {
      return {
        ok: false,
        emittedAnswerText: true,
        error: firstAttempt.errMsg,
        statusCode: firstAttempt.status,
      };
    }
    if (firstAttempt.errMsg) lastGroqErr = firstAttempt.errMsg;
    if (firstAttempt.status) lastGroqStatus = firstAttempt.status;
    if (firstAttempt.abortAll) break;

    if (firstAttempt.retryCompact) {
      const retryAttempt = await runGroqAttempt(candidate, {
        ultraCompact: true,
        includeReasoningParam: false,
      });
      if (retryAttempt.ok) return { ok: true, emittedAnswerText: true };
      if (retryAttempt.emittedAnswerText) {
        return {
          ok: false,
          emittedAnswerText: true,
          error: retryAttempt.errMsg,
          statusCode: retryAttempt.status,
        };
      }
      if (retryAttempt.errMsg) lastGroqErr = retryAttempt.errMsg;
      if (retryAttempt.status) lastGroqStatus = retryAttempt.status;
      if (retryAttempt.abortAll) break;
    }
  }

  return { ok: false, error: lastGroqErr, statusCode: lastGroqStatus };
}

// API Chat Endpoint with Server-Sent Events (SSE) Streaming & Cascade Failover
// Primary: NVIDIA NIM (NVIDIA_API_KEY) -> Backup 1: Gemini (GEMINI_API_KEY) -> Backup 2: Groq (GROQ_API_KEY)
app.post("/api/chat", async (req, res) => {
  const nvidiaKey = getServerNvidiaApiKey();
  const apiKey = getServerGeminiApiKey();
  const groqKey = getServerGroqApiKey();
  if (!nvidiaKey && !apiKey && !groqKey) {
    return res.status(500).json({
      error:
        "Aucune clé API IA configurée sur le serveur. Ajoutez NVIDIA_API_KEY, GEMINI_API_KEY ou GROQ_API_KEY dans votre fichier .env (en local) ou dans les variables d'environnement.",
    });
  }

  const {
    messages,
    model,
    customInstructions,
    workspaceContext,
    careerProfileContext,
    founderDatabaseContext,
  } = req.body ?? {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({
      error: "Requête invalide : la liste des messages est requise.",
    });
  }

  const verifiedCaller = await verifyFirebaseBearer(req);
  const isVerifiedFounder = verifiedCaller?.email === "ronysite4@gmail.com";

  const requestedModelId =
    typeof model === "string" && ALLOWED_MODELS.has(model)
      ? model
      : "tchoumi-pulse";

  const isLegacyBackendId =
    requestedModelId === "gemini-4-hydrogen" ||
    requestedModelId === "gemini-3.5-flash-lite" ||
    requestedModelId === "gemini-3.1-flash-lite";
  const tchoumiModelDef = isLegacyBackendId ? null : getModelById(requestedModelId);
  const rawBackendModel = isLegacyBackendId
    ? requestedModelId
    : tchoumiModelDef!.backendModel;
  const primaryBackendModel =
    rawBackendModel === "gemini-3.1-flash-lite"
      ? "gemini-3.5-flash-lite"
      : rawBackendModel;
  const enableThoughts = tchoumiModelDef
    ? tchoumiModelDef.thinking
    : primaryBackendModel === "gemini-4-hydrogen";

  const fallbackModels = [
    primaryBackendModel,
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
  ].filter((m, i, arr) => arr.indexOf(m) === i);

  // Keep last 16 messages to match app behavior and stay within payload/token budgets
  const recentMessages = messages.slice(-16);

  const hasBinaryNonImageAttachment = recentMessages.some(
    (m: any) =>
      Array.isArray(m?.attachments) &&
      m.attachments.some((att: any) => {
        const mime = String(att?.mimeType || att?.type || "");
        return (
          mime === "application/pdf" ||
          mime.startsWith("audio/") ||
          mime.startsWith("video/")
        );
      })
  );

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

        if (typeof att.extractedText === "string" && att.extractedText.trim()) {
          parts.push({
            text: `[Contenu du document : ${String(att.name || "document")}]\n${att.extractedText.slice(0, 24000)}`,
          });
          continue;
        }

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

  const sanitizedWorkspaceContext =
    typeof workspaceContext === "string"
      ? workspaceContext.trim().slice(0, 6000)
      : "";

  const sanitizedCareerProfileContext =
    typeof careerProfileContext === "string"
      ? careerProfileContext.trim().slice(0, 3500)
      : "";

  const sanitizedFounderDatabaseContext =
    isVerifiedFounder && typeof founderDatabaseContext === "string"
      ? founderDatabaseContext.trim().slice(0, 24000)
      : "";

  const founderPromptBlock = isVerifiedFounder
    ? buildFounderRecognitionPrompt(sanitizedFounderDatabaseContext)
    : "";

  const latestUserText = (() => {
    for (let i = recentMessages.length - 1; i >= 0; i--) {
      if (recentMessages[i]?.role === "user" && typeof recentMessages[i]?.content === "string") {
        return recentMessages[i].content;
      }
    }
    return "";
  })();

  let liveWebOpportunitiesContext = "";
  if (!hasBinaryNonImageAttachment && detectOpportunitySearchIntent(latestUserText)) {
    liveWebOpportunitiesContext = await gatherLiveWebOpportunitiesContext(
      latestUserText,
      sanitizedCareerProfileContext
    );
  }

  const modelFocusBlock = tchoumiModelDef?.systemFocus
    ? `\n\n${tchoumiModelDef.systemFocus}`
    : "";

  let fullInstruction = `${TCHOUMI_SYSTEM_PROMPT}${modelFocusBlock}`;
  if (founderPromptBlock) {
    fullInstruction += `\n\n${founderPromptBlock}`;
  }
  if (sanitizedCareerProfileContext) {
    fullInstruction += `\n\n${sanitizedCareerProfileContext}`;
  }
  if (liveWebOpportunitiesContext) {
    fullInstruction += `\n\n${liveWebOpportunitiesContext}`;
  }
  if (sanitizedCustomInstructions) {
    fullInstruction += `\n\nInstructions supplémentaires de l'utilisateur :\n${sanitizedCustomInstructions}`;
  }
  if (sanitizedWorkspaceContext) {
    fullInstruction += `\n\n${sanitizedWorkspaceContext}`;
  }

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
  let emittedAnswerTextToClient = false;
  let lastError: unknown = null;
  let nvidiaFailureDetail: string | null = null;
  let nvidiaFailureStatus: number | undefined;
  let geminiFailureDetail: string | null = null;
  let groqFailureDetail: string | null = null;
  let groqFailureStatus: number | undefined;

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const runNvidiaProvider = async () => {
    if (!nvidiaKey || streamedSuccessfully || emittedAnswerTextToClient || isClientClosed) {
      return;
    }
    console.info("[Chat] Calling NVIDIA NIM primary inference (qwen/qwen4-35b-a3b)...");
    const nvidiaResult = await tryNvidiaChat({
      nvidiaKey,
      recentMessages,
      fullInstruction,
      enableThoughts,
      hasOtherFallbacks: Boolean(apiKey || groqKey),
      res,
      isClientClosedFn: () => isClientClosed,
      onAnswerTextEmitted: () => {
        emittedAnswerTextToClient = true;
      },
    });
    if (nvidiaResult.ok) {
      streamedSuccessfully = true;
    } else if (nvidiaResult.error) {
      nvidiaFailureDetail = extractInnerErrorDetail(nvidiaResult.error);
      nvidiaFailureStatus = nvidiaResult.statusCode;
      if (!lastError) {
        lastError = new Error(nvidiaResult.error);
      }
    }
  };

  const runGeminiProvider = async () => {
    if (!apiKey || streamedSuccessfully || emittedAnswerTextToClient || isClientClosed) {
      return;
    }
    const ai = createGeminiClient();
    const hasBackup = Boolean(groqKey || (hasBinaryNonImageAttachment && nvidiaKey));
    const maxAttemptsPerModel = hasBackup ? 1 : 2;
    const GEMINI_FIRST_CHUNK_TIMEOUT_MS = hasBackup ? 14000 : 35000;

    for (const currentModel of fallbackModels) {
      if (isClientClosed || streamedSuccessfully || emittedAnswerTextToClient) break;

      for (let attempt = 0; attempt < maxAttemptsPerModel; attempt++) {
        if (isClientClosed) break;

        let firstChunkTimer: ReturnType<typeof setTimeout> | null = null;
        try {
          if (attempt > 0) {
            await sleep(600 * Math.pow(2, attempt));
          }

          const streamAbortController = new AbortController();
          firstChunkTimer = setTimeout(() => {
            streamAbortController.abort();
          }, GEMINI_FIRST_CHUNK_TIMEOUT_MS);

          const responseStream = await ai.models.generateContentStream({
            model: currentModel,
            contents,
            config: {
              abortSignal: streamAbortController.signal,
              systemInstruction: fullInstruction,
              ...(currentModel === "gemini-4-hydrogen" && enableThoughts
                ? { thinkingConfig: { includeThoughts: true } }
                : {}),
            },
          });

          let receivedAnyText = false;
          let clearedFirstChunkTimer = false;

          for await (const chunk of responseStream) {
            if (!clearedFirstChunkTimer && firstChunkTimer) {
              clearTimeout(firstChunkTimer);
              firstChunkTimer = null;
              clearedFirstChunkTimer = true;
            }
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
                  emittedAnswerTextToClient = true;
                  res.write(`data: ${JSON.stringify({ text: partText })}\n\n`);
                }
              }
            } else {
              const chunkText = chunk.text ?? "";
              if (chunkText) {
                receivedAnyText = true;
                emittedAnswerTextToClient = true;
                res.write(`data: ${JSON.stringify({ text: chunkText })}\n\n`);
              }
            }
          }

          if (firstChunkTimer) {
            clearTimeout(firstChunkTimer);
            firstChunkTimer = null;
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
          if (firstChunkTimer) {
            clearTimeout(firstChunkTimer);
            firstChunkTimer = null;
          }

          const rawErrStr = String(err instanceof Error ? err.message : err);
          const isTimeoutErr =
            (err instanceof Error && err.name === "AbortError") ||
            /aborted|timeout/i.test(rawErrStr);
          const geminiErr = isTimeoutErr
            ? new Error("Gemini upstream 503 timeout (slow response under high traffic)")
            : err;
          lastError = geminiErr;
          const errStr = String(geminiErr instanceof Error ? geminiErr.message : geminiErr);
          geminiFailureDetail = extractInnerErrorDetail(errStr);
          console.warn(
            `[Gemini] Attempt ${attempt + 1} with model '${currentModel}' failed:`,
            errStr
          );

          if (emittedAnswerTextToClient) {
            break;
          }

          const isCongestionErr =
            errStr.includes("503") ||
            errStr.includes("429") ||
            errStr.includes("RESOURCE_EXHAUSTED") ||
            errStr.includes("overloaded") ||
            errStr.includes("high demand") ||
            errStr.includes("Service Unavailable") ||
            isTimeoutErr;

          if (!hasBackup && isCongestionErr) {
            await sleep(800);
            continue;
          }

          if (hasBackup && isCongestionErr) {
            break;
          }

          break;
        }
      }

      if (streamedSuccessfully || emittedAnswerTextToClient) break;
      const lastErrStr = String(lastError instanceof Error ? lastError.message : lastError);
      const isGeminiCongested =
        lastErrStr.includes("503") ||
        lastErrStr.includes("429") ||
        lastErrStr.includes("RESOURCE_EXHAUSTED") ||
        lastErrStr.includes("overloaded") ||
        lastErrStr.includes("high demand") ||
        lastErrStr.includes("Service Unavailable") ||
        lastErrStr.includes("timeout");

      if (hasBackup && isGeminiCongested) {
        break;
      }
      if (
        lastErrStr.includes("API_KEY_INVALID") ||
        lastErrStr.includes("API key not valid") ||
        lastErrStr.includes("PERMISSION_DENIED") ||
        lastErrStr.includes("403")
      ) {
        break;
      }
    }
  };

  const runGroqProvider = async () => {
    if (!groqKey || streamedSuccessfully || emittedAnswerTextToClient || isClientClosed) {
      return;
    }
    console.info("[Chat] Falling back to Groq LPU inference...");
    const groqResult = await tryGroqChatFallback({
      groqKey,
      recentMessages,
      modelFocusBlock,
      customInstructions: sanitizedCustomInstructions,
      workspaceContext: sanitizedWorkspaceContext,
      careerProfileContext: sanitizedCareerProfileContext,
      liveWebContext: liveWebOpportunitiesContext,
      founderPromptBlock,
      primaryBackendModel,
      enableThoughts,
      res,
      isClientClosedFn: () => isClientClosed,
      onAnswerTextEmitted: () => {
        emittedAnswerTextToClient = true;
      },
    });
    if (groqResult.ok) {
      streamedSuccessfully = true;
    } else if (groqResult.error) {
      groqFailureDetail = extractInnerErrorDetail(groqResult.error);
      groqFailureStatus = groqResult.statusCode;
      if (!lastError) {
        lastError = new Error(groqResult.error);
      }
    }
  };

  // Cascade Execution:
  // - Standard (text, code, images, data): NVIDIA NIM (Primary) -> Gemini (Backup 1) -> Groq (Backup 2)
  // - Binary PDF/Audio/Video (needs Gemini inlineData): Gemini (Primary) -> NVIDIA (Backup 1) -> Groq (Backup 2)
  if (hasBinaryNonImageAttachment && apiKey) {
    await runGeminiProvider();
    await runNvidiaProvider();
    await runGroqProvider();
  } else {
    await runNvidiaProvider();
    if (!streamedSuccessfully && !emittedAnswerTextToClient && !isClientClosed && apiKey) {
      console.info("[Chat] NVIDIA unavailable, failing over to Gemini Backup 1...");
      await runGeminiProvider();
    }
    await runGroqProvider();
  }

  if (!streamedSuccessfully && !isClientClosed && !res.writableEnded) {
    let userFriendlyError = getFriendlyErrorMessage(lastError);

    if (nvidiaFailureDetail && !apiKey && !groqKey) {
      if (nvidiaFailureStatus === 401 || nvidiaFailureStatus === 403) {
        userFriendlyError =
          "La clé API NVIDIA (NVIDIA_API_KEY) est invalide ou expirée. Vérifiez sa valeur dans votre .env ou vos variables d'environnement Render.";
      } else {
        userFriendlyError = `Le fournisseur NVIDIA n'a pas pu répondre (${nvidiaFailureDetail.slice(0, 180)}). Veuillez réessayer.`;
      }
    } else if (nvidiaFailureDetail && (geminiFailureDetail || groqFailureDetail)) {
      const hasOnlyAuthFailure =
        (nvidiaFailureStatus === 401 || nvidiaFailureStatus === 403) && !apiKey && groqFailureStatus === 401;
      if (hasOnlyAuthFailure) {
        userFriendlyError =
          "La clé API NVIDIA (NVIDIA_API_KEY) et le relais de secours ont refusé l'authentification. Vérifiez vos variables d'environnement.";
      } else {
        userFriendlyError =
          "Tous les fournisseurs IA (NVIDIA principal, Gemini et Groq en secours) sont temporairement indisponibles ou surchargés. Cliquez sur 'Réessayer'.";
      }
    } else if (groqFailureDetail) {
      if (groqFailureStatus === 401 || groqFailureStatus === 403) {
        userFriendlyError =
          "Les serveurs principaux sont temporairement indisponibles et le relais Groq a refusé la clé (GROQ_API_KEY invalide ou expirée). Vérifiez GROQ_API_KEY dans vos variables d'environnement.";
      } else if (!apiKey && !nvidiaKey) {
        userFriendlyError = `Le relais Groq n'a pas pu répondre (${groqFailureDetail.slice(0, 180)}). Veuillez réessayer.`;
      } else {
        userFriendlyError = `Les serveurs principaux sont temporairement saturés et le relais Groq a également échoué (${groqFailureDetail.slice(0, 180)}). Cliquez sur 'Réessayer'.`;
      }
    }

    res.write(`data: ${JSON.stringify({ error: userFriendlyError })}\n\n`);
    res.write(`data: [DONE]\n\n`);
    res.end();
  }
});

// Dedicated Live Opportunity, Employer Profile & Cameroon Social Lead Search Endpoint
// Uses Gemini Google Search Grounding (if active) with automatic live web search + NVIDIA/Groq fallback
app.post("/api/opportunities/search", async (req, res) => {
  const apiKey = getServerGeminiApiKey();

  const body = req.body ?? {};
  const mode: "jobs" | "leads" | "opportunities" =
    body.mode === "leads" || body.mode === "opportunities" ? body.mode : "jobs";
  const zone = String(body.zone || "Douala & Yaoundé, Cameroun").trim().slice(0, 140);
  const keywords = String(body.keywords || "").trim().slice(0, 300);
  const channels = Array.isArray(body.channels)
    ? body.channels.map((c: unknown) => String(c).trim()).filter(Boolean).slice(0, 8)
    : ["Facebook", "LinkedIn", "Instagram", "Web Cameroun"];
  const profile = body.profile && typeof body.profile === "object" ? body.profile : {};
  const product = body.product && typeof body.product === "object" ? body.product : {};

  if (mode === "jobs" && !keywords && !profile.headline && !(Array.isArray(profile.skills) && profile.skills.length > 0)) {
    return res.status(400).json({
      error: "Veuillez renseigner votre titre professionnel, vos compétences ou des mots-clés de poste.",
    });
  }
  if (mode === "leads" && !keywords && !product.name) {
    return res.status(400).json({
      error: "Veuillez préciser le nom ou la description du produit/service à vendre.",
    });
  }

  const profileLines = [
    profile.fullName ? `Nom : ${String(profile.fullName).slice(0, 120)}` : "",
    profile.headline ? `Titre / Expertise : ${String(profile.headline).slice(0, 200)}` : "",
    Array.isArray(profile.skills) && profile.skills.length > 0
      ? `Compétences : ${profile.skills.slice(0, 18).join(", ")}`
      : "",
    profile.city ? `Ville actuelle : ${String(profile.city).slice(0, 80)}, Cameroun` : "",
    profile.experienceLevel ? `Niveau : ${String(profile.experienceLevel).slice(0, 80)}` : "",
    profile.bio ? `Parcours : ${String(profile.bio).slice(0, 500)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const productLines = [
    product.name ? `Produit / Service : ${String(product.name).slice(0, 160)}` : "",
    product.priceFcfa ? `Prix : ${String(product.priceFcfa).slice(0, 80)}` : "",
    product.targetAudience ? `Clientèle cible : ${String(product.targetAudience).slice(0, 220)}` : "",
    product.pitchNote ? `Atout clé : ${String(product.pitchNote).slice(0, 300)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const searchTaskPrompt =
    mode === "jobs"
      ? [
          "Trouve 5 à 7 VRAIES offres d'emploi et opportunités actuelles correspondant au profil ci-dessous, avec priorité au Cameroun (Douala, Yaoundé, Bafoussam, Buea, Kribi, Bamenda) et télétravail Afrique/International.",
          profileLines,
          keywords ? `Mots-clés ciblés : ${keywords}` : "",
          `Zone géographique : ${zone}`,
          "Explore des plateformes réelles (LinkedIn Jobs, Emploi.cm, Kamerpower, CamerounJob, MinaJobs, Optioncarriere, Taf4All, ReliefWeb, Remotive, sites carrière d'entreprises au Cameroun).",
          "Pour chaque offre trouvée, fournis : le titre exact, le nom de l'employeur ou plateforme, le PROFIL DÉTAILLÉ DE L'EMPLOYEUR (secteur, ville, type/taille, description, site web réel si présent dans les résultats), les raisons de compatibilité avec le profil du candidat, le mode pour postuler et une stratégie d'approche.",
        ]
          .filter(Boolean)
          .join("\n\n")
      : mode === "leads"
        ? [
            "Effectue une RECHERCHE AVANCÉE sur les réseaux sociaux publics et le web camerounais (Facebook groupes/pages publics, LinkedIn, Instagram, TikTok, forums et annuaires locaux) pour identifier 5 à 7 prospects, entreprises, communautés, acheteurs potentiels ou signaux d'intérêt RÉELS pour le produit/service ci-dessous dans la zone demandée.",
            productLines,
            keywords ? `Produit / Recherche précise : ${keywords}` : "",
            `Zone géographique prioritaire : ${zone}`,
            `Réseaux / Canaux à cibler : ${channels.join(", ")}`,
            "Pour chaque piste/prospect trouvé dans les résultats web, précise : qui c'est (entreprise, groupe communautaire actif, décideur public, boutique ou page active), sa localisation/zone, le réseau social ou canal trouvé, pourquoi il est intéressé par ce produit, et un angle d'approche WhatsApp / DM / Facebook prêt à l'emploi.",
          ]
            .filter(Boolean)
            .join("\n\n")
        : [
            "Trouve 5 à 7 opportunités réelles et récentes (appels d'offres, marchés publics ARMP Cameroun, financements, bourses, subventions, concours d'innovation, partenariats tech B2B ou missions freelance) au Cameroun et en Afrique.",
            profileLines,
            productLines,
            keywords ? `Thématique recherchée : ${keywords}` : "",
            `Zone géographique : ${zone}`,
          ]
            .filter(Boolean)
            .join("\n\n");

  const jsonSchemaInstruction = `CONTRAINTE DE FORMAT STRICTE :
Réponds UNIQUEMENT par un objet JSON valide (sans texte avant ni après, sans balise markdown) respectant exactement cette structure :
{
  "mode": "${mode}",
  "zone": "${zone.replace(/"/g, "'")}",
  "summary": "Synthèse brève et factuelle des résultats trouvés en direct",
  "items": [
    {
      "id": "item_1",
      "mode": "${mode}",
      "title": "Titre du poste / Nom de la piste client / Intitulé de l'opportunité",
      "companyOrLead": "Nom de l'employeur ou du prospect / communauté",
      "location": "Ville, Pays",
      "zoneMatch": "Quartier / Zone correspondante",
      "contractOrChannel": "CDI · Hybride (ou Facebook · WhatsApp / LinkedIn)",
      "compensationOrBudget": "Salaire FCFA ou budget estimé si connu, sinon 'À négocier / Selon grille'",
      "summary": "Description concrète basée uniquement sur les résultats web réels",
      "matchReasons": ["Raison précise 1", "Raison précise 2"],
      "employerProfile": {
        "name": "Nom de l'entreprise / organisation",
        "sector": "Secteur d'activité",
        "location": "Siège / Ville",
        "sizeOrType": "Startup / PME / Multinationale / ONG / Communauté / Plateforme",
        "description": "Présentation claire de l'employeur ou de l'entité",
        "websiteUrl": "URL exacte issue des résultats web ou chaîne vide"
      },
      "actionUrl": "URL exacte de l'offre ou du profil issue des résultats web (sinon chaîne vide, n'invente JAMAIS une URL)",
      "applyUrl": "URL exacte pour postuler ou contacter issue des résultats web (sinon chaîne vide)",
      "sourceName": "LinkedIn / Emploi.cm / Optioncarriere / Taf4All / Facebook / Web",
      "recommendedApproach": "Conseil concret d'approche ou de candidature adapté au Cameroun",
      "nextStepPrompt": "Prompt prêt à envoyer à Tchoumi IA pour rédiger la lettre de motivation, le CV ou le message WhatsApp de prospection"
    }
  ]
}`;

  const sanitizeOpportunitiesPayload = (
    rawText: string,
    citations: Array<{ url: string; title?: string; snippet?: string }>
  ) => {
    const citationUrlSet = new Set(citations.map((c) => c.url));

    const firstBrace = rawText.indexOf("{");
    const lastBrace = rawText.lastIndexOf("}");
    let parsed: any = null;
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(rawText.slice(firstBrace, lastBrace + 1));
      } catch {
        parsed = null;
      }
    }

    const normalizeUrl = (u: unknown): { url?: string; verified: boolean } => {
      if (typeof u !== "string") return { verified: false };
      const trimmed = u.trim();
      if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
        return { verified: false };
      }
      try {
        new URL(trimmed);
        const isGrounded = citationUrlSet.has(trimmed);
        return isGrounded ? { url: trimmed, verified: true } : { verified: false };
      } catch {
        return { verified: false };
      }
    };

    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const sanitizedItems: any[] = rawItems
      .filter((it: any) => it && typeof it === "object" && (it.title || it.companyOrLead))
      .map((it: any, idx: number) => {
        const actionCheck = normalizeUrl(it.actionUrl);
        const applyCheck = normalizeUrl(it.applyUrl);
        const siteCheck = normalizeUrl(it.employerProfile?.websiteUrl);
        const verifiedFlag =
          actionCheck.verified || applyCheck.verified || siteCheck.verified;

        return {
          id: String(it.id || `${mode}_${idx}_${Date.now()}`),
          mode:
            it.mode === "leads" || it.mode === "opportunities" || it.mode === "jobs"
              ? it.mode
              : mode,
          title: String(it.title || "Opportunité").trim(),
          companyOrLead: String(
            it.companyOrLead || it.employerProfile?.name || "Organisation"
          ).trim(),
          location: it.location ? String(it.location).trim() : zone,
          zoneMatch: it.zoneMatch ? String(it.zoneMatch).trim() : undefined,
          contractOrChannel: it.contractOrChannel
            ? String(it.contractOrChannel).trim()
            : undefined,
          compensationOrBudget: it.compensationOrBudget
            ? String(it.compensationOrBudget).trim()
            : undefined,
          summary: String(it.summary || "").trim(),
          matchReasons: Array.isArray(it.matchReasons)
            ? it.matchReasons.map((r: unknown) => String(r).trim()).filter(Boolean)
            : undefined,
          employerProfile:
            it.employerProfile && typeof it.employerProfile === "object"
              ? {
                  name: String(
                    it.employerProfile.name || it.companyOrLead || "Employeur"
                  ).trim(),
                  sector: it.employerProfile.sector
                    ? String(it.employerProfile.sector).trim()
                    : undefined,
                  location: it.employerProfile.location
                    ? String(it.employerProfile.location).trim()
                    : undefined,
                  sizeOrType: it.employerProfile.sizeOrType
                    ? String(it.employerProfile.sizeOrType).trim()
                    : undefined,
                  description: it.employerProfile.description
                    ? String(it.employerProfile.description).trim()
                    : undefined,
                  websiteUrl: siteCheck.url,
                }
              : undefined,
          actionUrl: actionCheck.url,
          applyUrl: applyCheck.url,
          isVerifiedCitation: verifiedFlag,
          sourceName: it.sourceName ? String(it.sourceName).trim() : undefined,
          recommendedApproach: it.recommendedApproach
            ? String(it.recommendedApproach).trim()
            : undefined,
          nextStepPrompt: it.nextStepPrompt
            ? String(it.nextStepPrompt).trim()
            : undefined,
        };
      });

    if (sanitizedItems.length === 0 && citations.length > 0) {
      for (let i = 0; i < Math.min(citations.length, 7); i++) {
        const c = citations[i];
        let host = "Web";
        try {
          host = new URL(c.url).hostname.replace(/^www\./, "");
        } catch {
          // ignore
        }
        sanitizedItems.push({
          id: `${mode}_src_${i}_${Date.now()}`,
          mode,
          title: c.title || "Résultat web vérifié",
          companyOrLead: host,
          location: zone,
          contractOrChannel: mode === "leads" ? `${host} · Prospection` : `${host} · Opportunité`,
          summary: c.snippet || rawText.slice(0, 260) || "Source vérifiée trouvée en direct sur le web.",
          employerProfile: {
            name: host,
            sector: mode === "leads" ? "Réseau social / Marché local" : "Recrutement / Organisation",
            location: zone,
            sizeOrType: "Source Web Vérifiée",
            description: c.snippet || `Page publiée sur ${host} correspondant à votre recherche.`,
            websiteUrl: c.url,
          },
          actionUrl: c.url,
          applyUrl: c.url,
          isVerifiedCitation: true,
          sourceName: host,
          recommendedApproach:
            mode === "leads"
              ? "Consultez cette page ou communauté puis lancez le script WhatsApp/DM adapté."
              : "Consultez directement l'offre vérifiée puis demandez à Tchoumi IA de préparer votre CV et lettre.",
          nextStepPrompt:
            mode === "leads"
              ? `Rédige un message WhatsApp et un post Facebook percutant pour contacter "${c.title || host}" (${zone}) à propos de mon offre.`
              : `Prépare un CV ciblé et une lettre de motivation percutante pour l'offre "${c.title || host}" (${zone}).`,
        });
      }
    }

    return {
      summary:
        typeof parsed?.summary === "string" && parsed.summary.trim()
          ? parsed.summary.trim()
          : `${sanitizedItems.length} résultat(s) réel(s) trouvé(s) en direct pour ${zone}.`,
      items: sanitizedItems,
    };
  };

  let lastSearchError: unknown = null;

  // 1. Primary live grounding via Gemini Google Search (when active and permitted)
  if (apiKey) {
    const ai = createGeminiClient();
    const modelsToTry = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
    for (const model of modelsToTry) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: `${searchTaskPrompt}\n\n${jsonSchemaInstruction}`,
          system_instruction:
            "Tu es le moteur de recherche temps réel de Tchoumi IA pour le Cameroun. Utilise Google Search pour trouver des données actuelles et réelles. N'invente JAMAIS d'URL, de numéro de téléphone ou de fausse entreprise : si une URL exacte n'est pas dans les résultats, laisse le champ URL vide.",
          tools: [{ type: "google_search" }],
          store: false,
        });

        const rawText = (interaction.output_text || "").trim();
        const citations = extractUrlCitationsFromInteraction(interaction);
        const payload = sanitizeOpportunitiesPayload(rawText, citations);

        if (payload.items.length > 0 || citations.length > 0) {
          return res.json({
            mode,
            zone,
            summary: payload.summary,
            items: payload.items,
            sources: citations,
          });
        }
      } catch (err) {
        lastSearchError = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[OpportunitiesAPI] Gemini ${model} failed:`, msg);
        if (/403|401|PERMISSION_DENIED|API_KEY_INVALID|Generative Language API/i.test(msg)) {
          break;
        }
      }
    }
  }

  // 2. Resilient Fallback: Live DuckDuckGo Lite + Remotive Search + NVIDIA/Groq Structuring
  try {
    const webResults = await gatherCombinedLiveWebResults({
      mode,
      zone,
      keywords,
      channels,
      profileHeadline: typeof profile.headline === "string" ? profile.headline : undefined,
      profileSkills: Array.isArray(profile.skills) ? profile.skills.map(String) : undefined,
      productName: typeof product.name === "string" ? product.name : undefined,
    });

    if (webResults.length > 0) {
      const citationsForCheck = webResults.map((r) => ({
        url: r.url,
        title: r.title,
        snippet: r.snippet,
      }));

      const webResultsText = webResults
        .map(
          (r, idx) =>
            `[${idx + 1}] Titre: ${r.title}\n    Source: ${r.sourceHost}\n    URL: ${r.url}\n    Extrait: ${r.snippet || "Aucun extrait"}`
        )
        .join("\n\n");

      const synthesizedRaw = await callNvidiaOrGroqJsonCompletion(
        "Tu es Tchoumi IA, le moteur d'opportunités et de prospection du Cameroun. Tu transformes des résultats web RÉELS en JSON strictement fondé sur les sources fournies. RÈGLE CRITIQUE : n'utilise QUE les URLs exactes fournies dans [1..N] (copie-les caractère pour caractère dans actionUrl / applyUrl / websiteUrl) et n'invente jamais d'URL ni de numéro de téléphone.",
        `${searchTaskPrompt}\n\nRÉSULTATS WEB RÉELS RÉCUPÉRÉS EN DIRECT :\n${webResultsText}\n\nUtilise ces résultats réels pour remplir 5 à 7 items pertinents.\n\n${jsonSchemaInstruction}`
      );

      const payload = sanitizeOpportunitiesPayload(synthesizedRaw, citationsForCheck);
      if (payload.items.length > 0) {
        return res.json({
          mode,
          zone,
          summary: payload.summary,
          items: payload.items,
          sources: webResults.slice(0, 10).map((r) => ({ url: r.url, title: r.title })),
        });
      }
    }
  } catch (fallbackErr) {
    lastSearchError = fallbackErr;
    console.warn(
      "[OpportunitiesAPI] Live web fallback failed:",
      fallbackErr instanceof Error ? fallbackErr.message : fallbackErr
    );
  }

  return res.status(502).json({
    error: getFriendlyErrorMessage(
      lastSearchError ||
        "La recherche web en direct n'a pas pu aboutir pour le moment. Réessayez dans quelques instants."
    ),
  });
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
    const nvidia = getServerNvidiaApiKey();
    const gemini = getServerGeminiApiKey();
    const groq = getServerGroqApiKey();
    const fmt = (k: string) => (k ? `configured (...${k.slice(-4)})` : "missing");
    console.log(
      `Tchoumi IA Server listening on http://0.0.0.0:${PORT} | NVIDIA: ${fmt(nvidia)} | GEMINI: ${fmt(gemini)} | GROQ: ${fmt(groq)}`
    );
  });
}

setupViteOrStatic().catch((err) => {
  console.error("Failed to start server:", err);
});
