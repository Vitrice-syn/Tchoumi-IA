import fs from "fs";
import path from "path";
import crypto from "crypto";
import dns from "dns/promises";
import net from "net";
import { execFile } from "child_process";
import { promisify } from "util";
import { SocialPlatform, validateSocialVideoUrl } from "../lib/socialVideo";

const execFileAsync = promisify(execFile);

const BIN_DIR = "/tmp/tchoumi-bin";
const MEDIA_DIR = "/tmp/tchoumi-media";
const YTDLP_PATH = path.join(BIN_DIR, "yt-dlp");
const MAX_MEDIA_FILES = 10;
const MAX_TOTAL_BYTES = 320 * 1024 * 1024; // 320 MB disk budget (0 MB kept in Node heap)
const MAX_SINGLE_VIDEO_BYTES = 160 * 1024 * 1024; // 160 MB max per download

export interface DownloadedSocialVideo {
  videoId: string;
  filePath: string;
  mimeType: string;
  bytes: number;
  platform: SocialPlatform;
  title: string;
  author: string;
  durationSec?: number;
  sourceUrl: string;
  createdAt: number;
}

const mediaRegistry = new Map<string, DownloadedSocialVideo>();
const inFlightDownloads = new Map<string, Promise<DownloadedSocialVideo>>();
let ytDlpBootstrapPromise: Promise<string> | null = null;

function ensureDirs() {
  if (!fs.existsSync(BIN_DIR)) {
    fs.mkdirSync(BIN_DIR, { recursive: true, mode: 0o755 });
  }
  if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true, mode: 0o755 });
  }
}

export function resolveSafeMediaFilePath(videoId: string): string | null {
  if (!/^dl_[a-zA-Z0-9_-]{6,64}$/.test(videoId)) {
    return null;
  }
  ensureDirs();
  const resolved = path.resolve(MEDIA_DIR, `${videoId}.mp4`);
  if (!resolved.startsWith(MEDIA_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function getRegisteredSocialVideo(videoId: string): DownloadedSocialVideo | null {
  const existing = mediaRegistry.get(videoId);
  if (existing && fs.existsSync(existing.filePath)) {
    return existing;
  }
  const candidatePath = resolveSafeMediaFilePath(videoId);
  if (candidatePath && fs.existsSync(candidatePath)) {
    const stat = fs.statSync(candidatePath);
    if (stat.isFile() && stat.size > 4096) {
      return {
        videoId,
        filePath: candidatePath,
        mimeType: "video/mp4",
        bytes: stat.size,
        platform: "YouTube",
        title: "Vidéo Tchoumi IA",
        author: "",
        sourceUrl: "",
        createdAt: stat.mtimeMs,
      };
    }
  }
  return null;
}

function findCachedVideoBySourceUrl(sourceUrl: string): DownloadedSocialVideo | null {
  for (const entry of mediaRegistry.values()) {
    if (entry.sourceUrl === sourceUrl && fs.existsSync(entry.filePath)) {
      try {
        const stat = fs.statSync(entry.filePath);
        if (stat.isFile() && stat.size > 4096) {
          return entry;
        }
      } catch {}
    }
  }
  return null;
}

function pruneMediaCache() {
  try {
    ensureDirs();
    const files = fs
      .readdirSync(MEDIA_DIR)
      .filter((f) => /^dl_[a-zA-Z0-9_-]+\.mp4$/i.test(f))
      .map((f) => {
        const full = path.join(MEDIA_DIR, f);
        const stat = fs.statSync(full);
        return { name: f, full, mtime: stat.mtimeMs, size: stat.size };
      })
      .sort((a, b) => b.mtime - a.mtime);

    let totalBytes = files.reduce((acc, f) => acc + f.size, 0);
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (i >= MAX_MEDIA_FILES || totalBytes > MAX_TOTAL_BYTES) {
        totalBytes -= f.size;
        try {
          fs.unlinkSync(f.full);
        } catch {}
        const id = f.name.replace(/\.mp4$/i, "");
        mediaRegistry.delete(id);
      }
    }
  } catch (err) {
    console.warn("[SocialVideo] Cache prune warning:", err);
  }
}

function registerDownloadedFile(entry: DownloadedSocialVideo) {
  mediaRegistry.set(entry.videoId, entry);
  pruneMediaCache();
}

function isPrivateIpAddress(ip: string): boolean {
  const clean = ip.toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (clean === "::1" || clean === "::" || /^(fc|fd|fe80):/i.test(clean)) {
    return true;
  }
  if (clean.startsWith("::ffff:")) {
    return isPrivateIpAddress(clean.slice(7));
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(clean);
  if (!ipv4Match) return false;
  const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isPrivateIpAddress(host);
  }
  return false;
}

async function assertSafeExternalHttpUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Protocole non autorisé.");
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    throw new Error("Adresse réseau interne bloquée.");
  }
  try {
    const records = await dns.lookup(parsed.hostname, { all: true });
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        throw new Error("Adresse IP privée bloquée.");
      }
    }
  } catch (err: any) {
    if (String(err?.message || "").includes("bloquée")) {
      throw err;
    }
  }
  return parsed;
}

async function safeExternalFetch(
  rawUrl: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  let currentUrl = rawUrl;
  const { timeoutMs = 30000, ...restInit } = init;
  const combinedSignal = init.signal
    ? AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)])
    : AbortSignal.timeout(timeoutMs);

  for (let hop = 0; hop < 6; hop++) {
    await assertSafeExternalHttpUrl(currentUrl);
    const resp = await fetch(currentUrl, {
      ...restInit,
      redirect: "manual",
      signal: combinedSignal,
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get("location");
      if (!location) return resp;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    return resp;
  }
  throw new Error("Trop de redirections.");
}

async function ensureYtDlpBinary(): Promise<string> {
  ensureDirs();

  if (fs.existsSync(YTDLP_PATH)) {
    const stat = fs.statSync(YTDLP_PATH);
    const ageMs = Date.now() - stat.mtimeMs;
    if (stat.size > 1_000_000 && ageMs < 7 * 24 * 60 * 60 * 1000) {
      return YTDLP_PATH;
    }
  }

  // Check if system yt-dlp already exists
  try {
    await execFileAsync("yt-dlp", ["--version"], { timeout: 4000 });
    return "yt-dlp";
  } catch {}

  if (!ytDlpBootstrapPromise) {
    ytDlpBootstrapPromise = (async () => {
      const arch = process.arch === "arm64" ? "yt-dlp_linux_aarch64" : "yt-dlp_linux";
      const downloadUrl = `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${arch}`;
      const tmpTarget = `${YTDLP_PATH}.tmp_${crypto.randomBytes(4).toString("hex")}`;

      const resp = await fetch(downloadUrl, {
        redirect: "follow",
        signal: AbortSignal.timeout(45000),
      });
      if (!resp.ok) {
        throw new Error(`Impossible d'initialiser le moteur vidéo (HTTP ${resp.status}).`);
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.byteLength < 1_000_000) {
        throw new Error("Binaire yt-dlp incomplet.");
      }
      fs.writeFileSync(tmpTarget, buf, { mode: 0o755 });
      fs.chmodSync(tmpTarget, 0o755);
      fs.renameSync(tmpTarget, YTDLP_PATH);
      return YTDLP_PATH;
    })().finally(() => {
      ytDlpBootstrapPromise = null;
    });
  }

  return ytDlpBootstrapPromise;
}

function getOptionalCookiesFilePath(): string | null {
  const raw = String(
    process.env.YTDLP_COOKIES || process.env.YOUTUBE_COOKIES || ""
  ).trim();
  if (!raw) return null;

  // If user configured a direct filesystem path to a cookies.txt file
  if (!raw.includes("\n") && fs.existsSync(raw)) {
    return raw;
  }

  ensureDirs();
  const cookiesPath = path.join(BIN_DIR, "cookies.txt");
  const normalized = raw.replace(/\\n/g, "\n");
  fs.writeFileSync(cookiesPath, normalized, { mode: 0o600 });
  return cookiesPath;
}

async function streamUrlToMp4File(
  mediaUrl: string,
  destPath: string,
  headers?: Record<string, string>,
  signal?: AbortSignal
): Promise<number> {
  const resp = await safeExternalFetch(mediaUrl, {
    timeoutMs: 120000,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "video/mp4,video/*,*/*;q=0.8",
      ...headers,
    },
    signal,
  });

  if (!resp.ok || !resp.body) {
    throw new Error(`Flux vidéo inaccessible (HTTP ${resp.status}).`);
  }

  const contentType = (resp.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("text/html") || contentType.includes("application/json")) {
    throw new Error("Le lien distant n'a pas renvoyé un fichier vidéo valide.");
  }

  const contentLength = Number(resp.headers.get("content-length") || 0);
  if (contentLength > MAX_SINGLE_VIDEO_BYTES) {
    throw new Error("Cette vidéo dépasse la taille maximale autorisée (160 Mo).");
  }

  const tmpPath = `${destPath}.part_${crypto.randomBytes(4).toString("hex")}`;
  const writer = fs.createWriteStream(tmpPath, { mode: 0o644 });
  const reader = resp.body.getReader();
  let written = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        written += value.byteLength;
        if (written > MAX_SINGLE_VIDEO_BYTES) {
          throw new Error("Cette vidéo dépasse la taille maximale autorisée (160 Mo).");
        }
        const canContinue = writer.write(Buffer.from(value));
        if (!canContinue) {
          await new Promise<void>((resolve) => writer.once("drain", resolve));
        }
      }
    }
    await new Promise<void>((resolve, reject) => {
      writer.on("finish", resolve);
      writer.on("error", reject);
      writer.end();
    });

    if (written < 8192) {
      throw new Error("Fichier vidéo reçu vide ou corrompu.");
    }
    fs.renameSync(tmpPath, destPath);
    return written;
  } catch (err) {
    try {
      writer.destroy();
    } catch {}
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {}
    throw err;
  }
}

async function tryTikWmDownloader(
  url: string,
  videoId: string,
  destPath: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}&hd=1`;
  const resp = await safeExternalFetch(apiUrl, {
    timeoutMs: 18000,
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
    signal,
  });

  if (!resp.ok) {
    throw new Error(`TikWM HTTP ${resp.status}`);
  }
  const json = (await resp.json().catch(() => null)) as any;
  const data = json?.data;
  // Prefer standard H.264 watermark-free `play` first (fast download & 100% iOS Safari compatible)
  const playUrl = String(data?.play || data?.hdplay || data?.wmplay || "").trim();
  if (!playUrl || !/^https?:\/\//i.test(playUrl)) {
    throw new Error(String(json?.msg || "Lien MP4 TikTok introuvable."));
  }

  const bytes = await streamUrlToMp4File(
    playUrl,
    destPath,
    { Referer: "https://www.tikwm.com/" },
    signal
  );

  return {
    videoId,
    filePath: destPath,
    mimeType: "video/mp4",
    bytes,
    platform: "TikTok",
    title: String(data?.title || "Vidéo TikTok").trim().slice(0, 140),
    author: String(data?.author?.nickname || data?.author?.unique_id || "").trim().slice(0, 80),
    durationSec: typeof data?.duration === "number" ? data.duration : undefined,
    sourceUrl: url,
    createdAt: Date.now(),
  };
}

function unescapeSocialHtmlUrl(raw: string): string {
  return raw
    .replace(/\\u0025/gi, "%")
    .replace(/\\u0026/gi, "&")
    .replace(/\\u003d/gi, "=")
    .replace(/\\u002f/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
    .trim();
}

async function tryFacebookHtmlExtractor(
  url: string,
  videoId: string,
  destPath: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  const resp = await safeExternalFetch(url, {
    timeoutMs: 20000,
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
      "Sec-Fetch-Mode": "navigate",
    },
    signal,
  });

  if (!resp.ok) {
    throw new Error(`Facebook HTTP ${resp.status}`);
  }

  const html = await resp.text();
  const patterns = [
    /"browser_native_hd_url":"([^"]+)"/,
    /"playable_url_quality_hd":"([^"]+)"/,
    /"hd_src_no_ratelimit":"([^"]+)"/,
    /"hd_src":"([^"]+)"/,
    /"browser_native_sd_url":"([^"]+)"/,
    /"playable_url":"([^"]+)"/,
    /"sd_src":"([^"]+)"/,
    /<meta\s+property="og:video(?::secure_url)?"\s+content="([^"]+)"/i,
  ];

  let candidateUrl = "";
  for (const pat of patterns) {
    const m = html.match(pat);
    if (m && m[1]) {
      const cleaned = unescapeSocialHtmlUrl(m[1]);
      if (/^https?:\/\//i.test(cleaned)) {
        candidateUrl = cleaned;
        break;
      }
    }
  }

  if (!candidateUrl) {
    throw new Error("Flux vidéo Facebook public non trouvé.");
  }

  const titleMatch =
    html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
    html.match(/<title>([^<]+)<\/title>/i);
  const title = titleMatch?.[1]
    ? unescapeSocialHtmlUrl(titleMatch[1]).slice(0, 140)
    : "Vidéo Facebook";

  const bytes = await streamUrlToMp4File(
    candidateUrl,
    destPath,
    { Referer: "https://www.facebook.com/" },
    signal
  );

  return {
    videoId,
    filePath: destPath,
    mimeType: "video/mp4",
    bytes,
    platform: "Facebook",
    title,
    author: "",
    sourceUrl: url,
    createdAt: Date.now(),
  };
}

async function tryInstagramHtmlExtractor(
  url: string,
  videoId: string,
  destPath: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  const codeMatch = url.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i);
  const candidatePages = [url];
  if (codeMatch?.[1]) {
    candidatePages.unshift(
      `https://www.instagram.com/reel/${codeMatch[1]}/embed/captioned/`,
      `https://www.instagram.com/p/${codeMatch[1]}/embed/`
    );
  }

  for (const pageUrl of candidatePages) {
    try {
      const resp = await safeExternalFetch(pageUrl, {
        timeoutMs: 15000,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7",
        },
        signal,
      });
      if (!resp.ok) continue;

      const html = await resp.text();
      const patterns = [
        /"video_url":"([^"]+)"/,
        /"contentUrl":"([^"]+\.mp4[^"]*)"/,
        /<meta\s+property="og:video(?::secure_url)?"\s+content="([^"]+)"/i,
      ];

      let mediaUrl = "";
      for (const pat of patterns) {
        const m = html.match(pat);
        if (m?.[1]) {
          const cleaned = unescapeSocialHtmlUrl(m[1]);
          if (/^https?:\/\//i.test(cleaned)) {
            mediaUrl = cleaned;
            break;
          }
        }
      }

      if (mediaUrl) {
        const bytes = await streamUrlToMp4File(
          mediaUrl,
          destPath,
          { Referer: "https://www.instagram.com/" },
          signal
        );
        return {
          videoId,
          filePath: destPath,
          mimeType: "video/mp4",
          bytes,
          platform: "Instagram",
          title: "Vidéo Instagram",
          author: "",
          sourceUrl: url,
          createdAt: Date.now(),
        };
      }
    } catch {}
  }

  throw new Error("Flux vidéo Instagram public introuvable sans session.");
}

async function tryCobaltOptionalFallback(
  url: string,
  platform: SocialPlatform,
  videoId: string,
  destPath: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  const cobaltUrl = String(process.env.COBALT_API_URL || "").trim().replace(/\/+$/, "");
  if (!cobaltUrl) {
    throw new Error("COBALT_API_URL non configuré");
  }
  await assertSafeExternalHttpUrl(cobaltUrl);

  const cobaltKey = String(process.env.COBALT_API_KEY || "").trim();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (cobaltKey) {
    headers.Authorization = `Api-Key ${cobaltKey}`;
  }

  const resp = await safeExternalFetch(`${cobaltUrl}/`, {
    method: "POST",
    timeoutMs: 25000,
    headers,
    body: JSON.stringify({
      url,
      videoQuality: "720",
      filenameStyle: "basic",
    }),
    signal,
  });

  const data = (await resp.json().catch(() => ({}))) as any;
  const directUrl = String(data?.url || "").trim();
  if (!resp.ok || !directUrl || !/^https?:\/\//i.test(directUrl)) {
    throw new Error(String(data?.error?.code || `Cobalt HTTP ${resp.status}`));
  }

  const bytes = await streamUrlToMp4File(directUrl, destPath, undefined, signal);
  return {
    videoId,
    filePath: destPath,
    mimeType: "video/mp4",
    bytes,
    platform,
    title: String(data?.filename || `Vidéo ${platform}`).replace(/\.mp4$/i, "").slice(0, 140),
    author: "",
    sourceUrl: url,
    createdAt: Date.now(),
  };
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes("youtu.be")) {
      const seg = parsed.pathname.split("/").filter(Boolean)[0];
      return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    const v = parsed.searchParams.get("v");
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
    const pathMatch = parsed.pathname.match(/\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{11})/);
    return pathMatch?.[1] || null;
  } catch {
    return null;
  }
}

async function tryInvidiousYouTubeFallback(
  url: string,
  videoId: string,
  destPath: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  const ytId = extractYouTubeVideoId(url);
  if (!ytId) throw new Error("ID vidéo YouTube invalide.");

  const instResp = await fetch("https://api.invidious.io/instances.json?sort_by=health", {
    signal: AbortSignal.timeout(6000),
  });
  if (!instResp.ok) throw new Error("Instances Invidious indisponibles");
  const list = (await instResp.json()) as Array<[string, any]>;

  const apiCandidates = list
    .filter(([, meta]) => meta?.api === true && meta?.type === "https" && !meta?.monitor?.down && meta?.uri)
    .slice(0, 5)
    .map(([, meta]) => String(meta.uri).replace(/\/+$/, ""));

  for (const baseUri of apiCandidates) {
    try {
      await assertSafeExternalHttpUrl(baseUri);
      const vidResp = await safeExternalFetch(`${baseUri}/api/v1/videos/${ytId}`, {
        timeoutMs: 8000,
        signal,
      });
      if (!vidResp.ok) continue;
      const vidData = (await vidResp.json()) as any;
      const formatStreams = Array.isArray(vidData?.formatStreams) ? vidData.formatStreams : [];
      const bestMp4 =
        formatStreams.find((s: any) => String(s?.container || "").toLowerCase() === "mp4" && String(s?.qualityLabel || "").includes("720")) ||
        formatStreams.find((s: any) => String(s?.container || "").toLowerCase() === "mp4") ||
        formatStreams[0];

      if (bestMp4?.url) {
        const bytes = await streamUrlToMp4File(String(bestMp4.url), destPath, undefined, signal);
        return {
          videoId,
          filePath: destPath,
          mimeType: "video/mp4",
          bytes,
          platform: "YouTube",
          title: String(vidData?.title || "Vidéo YouTube").slice(0, 140),
          author: String(vidData?.author || "").slice(0, 80),
          durationSec: typeof vidData?.lengthSeconds === "number" ? vidData.lengthSeconds : undefined,
          sourceUrl: url,
          createdAt: Date.now(),
        };
      }
    } catch {}
  }

  throw new Error("Aucune instance YouTube relais disponible pour le moment.");
}

async function runYtDlpDownload(
  url: string,
  platform: SocialPlatform,
  videoId: string,
  destPath: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  const ytDlpBin = await ensureYtDlpBinary();
  ensureDirs();

  const outTemplate = path.join(MEDIA_DIR, `${videoId}_raw.%(ext)s`);
  const cookiesFile = getOptionalCookiesFilePath();
  const proxyUrl = String(process.env.YTDLP_PROXY || "").trim();

  const formatSelector =
    platform === "Facebook"
      ? "hd/sd/b[ext=mp4][vcodec^=avc1]/b[ext=mp4][vcodec!*=av01]/bv*[ext=mp4][vcodec^=avc1]+ba[ext=m4a]/bv*[ext=mp4][vcodec!*=av01]+ba[ext=m4a]/b[ext=mp4]/b"
      : "b[ext=mp4][vcodec^=avc1][height<=720]/bv*[ext=mp4][vcodec^=avc1][height<=1080]+ba[ext=m4a]/b[ext=mp4][vcodec!*=av01][height<=1080]/bv*[ext=mp4][vcodec!*=av01][height<=1080]+ba[ext=m4a]/b[ext=mp4]/b";

  const baseArgs = [
    "--no-playlist",
    "--no-warnings",
    "--no-call-home",
    "--max-filesize",
    "150M",
    "-f",
    formatSelector,
    "--merge-output-format",
    "mp4",
    "--print-json",
    "-o",
    outTemplate,
  ];

  if (cookiesFile) {
    baseArgs.push("--cookies", cookiesFile);
  }
  if (proxyUrl) {
    baseArgs.push("--proxy", proxyUrl);
  }
  if (platform === "YouTube" && !cookiesFile) {
    baseArgs.push("--extractor-args", "youtube:player_client=tv_simply,android_vr,ios,mweb");
  }

  baseArgs.push("--", url);

  let stdout = "";
  try {
    const execResult = await execFileAsync(ytDlpBin, baseArgs, {
      timeout: 95000,
      maxBuffer: 8 * 1024 * 1024,
      signal,
    });
    stdout = execResult.stdout || "";
  } catch (err: any) {
    // Cleanup any partial raw files left by yt-dlp
    try {
      for (const f of fs.readdirSync(MEDIA_DIR)) {
        if (f.startsWith(`${videoId}_raw`)) {
          fs.unlinkSync(path.join(MEDIA_DIR, f));
        }
      }
    } catch {}
    const rawStderr = String(err?.stderr || err?.message || "");
    const errorLine =
      rawStderr
        .split("\n")
        .map((l) => l.trim())
        .find((l) => /^ERROR:/i.test(l)) || rawStderr;
    throw new Error(errorLine.slice(0, 320) || "Échec yt-dlp");
  }

  // Locate output file produced by yt-dlp
  const producedFiles = fs
    .readdirSync(MEDIA_DIR)
    .filter((f) => f.startsWith(`${videoId}_raw`) && !f.endsWith(".part"))
    .map((f) => path.join(MEDIA_DIR, f));

  const targetFile =
    producedFiles.find((p) => p.endsWith(".mp4")) || producedFiles[0];
  if (!targetFile || !fs.existsSync(targetFile)) {
    throw new Error("Le fichier vidéo téléchargé est introuvable.");
  }

  const stat = fs.statSync(targetFile);
  if (stat.size < 4096) {
    try {
      fs.unlinkSync(targetFile);
    } catch {}
    throw new Error("La vidéo récupérée est vide.");
  }

  fs.renameSync(targetFile, destPath);

  let title = `Vidéo ${platform}`;
  let author = "";
  let durationSec: number | undefined;
  try {
    const lastJsonLine = stdout
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("{"))
      .pop();
    if (lastJsonLine) {
      const meta = JSON.parse(lastJsonLine);
      if (meta?.title) title = String(meta.title).slice(0, 140);
      if (meta?.uploader || meta?.channel) author = String(meta.uploader || meta.channel).slice(0, 80);
      if (typeof meta?.duration === "number") durationSec = Math.round(meta.duration);
    }
  } catch {}

  return {
    videoId,
    filePath: destPath,
    mimeType: "video/mp4",
    bytes: stat.size,
    platform,
    title,
    author,
    durationSec,
    sourceUrl: url,
    createdAt: Date.now(),
  };
}

async function performSocialVideoDownload(
  validatedUrl: string,
  platform: SocialPlatform,
  preferredVideoId?: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  ensureDirs();
  const videoId =
    preferredVideoId && /^dl_[a-zA-Z0-9_-]{6,64}$/.test(preferredVideoId)
      ? preferredVideoId
      : `dl_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const destPath = resolveSafeMediaFilePath(videoId);
  if (!destPath) {
    throw new Error("Chemin de destination invalide.");
  }

  const errors: string[] = [];

  if (platform === "TikTok") {
    try {
      const res = await tryTikWmDownloader(validatedUrl, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`TikWM: ${String(err?.message || err).slice(0, 140)}`);
    }
    try {
      const res = await runYtDlpDownload(validatedUrl, platform, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`yt-dlp: ${String(err?.message || err).slice(0, 140)}`);
    }
  } else if (platform === "Facebook") {
    try {
      const res = await runYtDlpDownload(validatedUrl, platform, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`yt-dlp: ${String(err?.message || err).slice(0, 320)}`);
    }
    try {
      const res = await tryFacebookHtmlExtractor(validatedUrl, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`FB-HTML: ${String(err?.message || err).slice(0, 220)}`);
    }
  } else if (platform === "Instagram") {
    try {
      const res = await runYtDlpDownload(validatedUrl, platform, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`yt-dlp: ${String(err?.message || err).slice(0, 320)}`);
    }
    try {
      const res = await tryInstagramHtmlExtractor(validatedUrl, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`IG-HTML: ${String(err?.message || err).slice(0, 220)}`);
    }
  } else if (platform === "YouTube") {
    try {
      const res = await runYtDlpDownload(validatedUrl, platform, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`yt-dlp: ${String(err?.message || err).slice(0, 320)}`);
    }
    try {
      const res = await tryInvidiousYouTubeFallback(validatedUrl, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`Invidious: ${String(err?.message || err).slice(0, 220)}`);
    }
  }

  // Optional self-hosted Cobalt fallback for any platform if COBALT_API_URL is set
  if (process.env.COBALT_API_URL) {
    try {
      const res = await tryCobaltOptionalFallback(validatedUrl, platform, videoId, destPath, signal);
      registerDownloadedFile(res);
      return res;
    } catch (err: any) {
      errors.push(`Cobalt: ${String(err?.message || err).slice(0, 220)}`);
    }
  }

  const combined = errors.join(" | ").replace(/[\u2018\u2019]/g, "'").toLowerCase();
  if (combined.includes("sign in to confirm") || combined.includes("not a bot")) {
    throw new Error(
      `YouTube bloque temporairement le serveur cloud (vérification anti-robot). Pour débloquer 100% des liens YouTube en production, ajoutez YTDLP_COOKIES ou YTDLP_PROXY dans vos variables d'environnement ; les liens TikTok fonctionnent déjà sans configuration.`
    );
  }
  if (combined.includes("login") || combined.includes("empty media response") || combined.includes("private")) {
    throw new Error(
      `Cette vidéo ${platform} nécessite une connexion (vidéo privée ou protégée sans session). Vérifiez que la vidéo est publique ou ajoutez YTDLP_COOKIES dans vos variables d'environnement.`
    );
  }

  throw new Error(
    `Impossible de récupérer cette vidéo ${platform} pour le moment. Vérifiez que le lien pointe vers une vidéo publique et réessayez.`
  );
}

export async function downloadSocialVideoFromUrl(
  rawUrl: string,
  preferredVideoId?: string,
  signal?: AbortSignal
): Promise<DownloadedSocialVideo> {
  const validated = validateSocialVideoUrl(rawUrl);
  if (!validated) {
    throw new Error(
      "Lien non reconnu. Envoyez un lien valide provenant de YouTube, TikTok, Facebook ou Instagram."
    );
  }

  if (!preferredVideoId) {
    const cached = findCachedVideoBySourceUrl(validated.url);
    if (cached) {
      return cached;
    }
  }

  const dedupKey = `${preferredVideoId || "new"}:${validated.url}`;
  const existingJob = inFlightDownloads.get(dedupKey);
  if (existingJob) {
    return existingJob;
  }

  const job = performSocialVideoDownload(
    validated.url,
    validated.platform,
    preferredVideoId,
    signal
  );
  inFlightDownloads.set(dedupKey, job);
  try {
    return await job;
  } finally {
    if (inFlightDownloads.get(dedupKey) === job) {
      inFlightDownloads.delete(dedupKey);
    }
  }
}
