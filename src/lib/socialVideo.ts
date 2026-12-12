export type SocialPlatform = 'YouTube' | 'TikTok' | 'Facebook' | 'Instagram';

export interface ExtractedSocialVideo {
  url: string;
  platform: SocialPlatform;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const FACEBOOK_HOSTS = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'mbasic.facebook.com',
  'web.facebook.com',
  'fb.watch',
  'www.fb.watch',
  'l.facebook.com',
  'lm.facebook.com',
]);

const INSTAGRAM_HOSTS = new Set([
  'instagram.com',
  'www.instagram.com',
  'm.instagram.com',
  'instagr.am',
  'www.instagr.am',
]);

const IP_LITERAL_REGEX =
  /^(?:\d{1,3}\.){3}\d{1,3}$|^\[?[0-9a-fA-F:]+\]?$/;

export function detectSocialPlatform(hostname: string): SocialPlatform | null {
  const host = hostname.toLowerCase().trim().replace(/\.$/, '');
  if (!host || host === 'localhost' || IP_LITERAL_REGEX.test(host)) {
    return null;
  }
  if (YOUTUBE_HOSTS.has(host)) return 'YouTube';
  if (TIKTOK_HOSTS.has(host)) return 'TikTok';
  if (FACEBOOK_HOSTS.has(host)) return 'Facebook';
  if (INSTAGRAM_HOSTS.has(host)) return 'Instagram';
  return null;
}

export function validateSocialVideoUrl(rawUrl: string): ExtractedSocialVideo | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 1500) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(www\.)?(youtube\.com|youtu\.be|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|facebook\.com|fb\.watch|instagram\.com|instagr\.am)\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const platform = detectSocialPlatform(parsed.hostname);
  if (!platform) return null;

  // Require a non-empty path or query (avoid matching bare homepage links like https://youtube.com)
  const hasPath = parsed.pathname && parsed.pathname !== '/';
  const hasSearch = Boolean(parsed.search && parsed.search.length > 1);
  if (!hasPath && !hasSearch) {
    return null;
  }

  // Upgrade http -> https for canonical requests
  parsed.protocol = 'https:';
  return {
    url: parsed.toString(),
    platform,
  };
}

export function extractSocialVideoUrl(text: string): ExtractedSocialVideo | null {
  const input = String(text || '').trim();
  if (!input) return null;

  // Match explicit URLs or bare known platform domains
  const urlMatches = input.match(
    /(?:https?:\/\/|www\.|(?:youtu\.be|youtube\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|fb\.watch|facebook\.com|instagram\.com|instagr\.am)\/)[^\s<>"'`)\]]+/gi
  );
  if (!urlMatches) return null;

  for (const rawCandidate of urlMatches) {
    // Strip trailing punctuation often attached in sentences
    const cleaned = rawCandidate.replace(/[.,;!?]+$/g, '');
    const validated = validateSocialVideoUrl(cleaned);
    if (validated) {
      return validated;
    }
  }
  return null;
}

export function shouldTriggerVideoDownload(text: string): ExtractedSocialVideo | null {
  const extracted = extractSocialVideoUrl(text);
  if (!extracted) return null;

  const normalized = text.replace(/[\u2018\u2019]/g, "'").trim();
  const textWithoutUrl = normalized
    .replace(
      /(?:https?:\/\/|www\.|(?:youtu\.be|youtube\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|fb\.watch|facebook\.com|instagram\.com|instagr\.am)\/)[^\s<>"'`)\]]+/gi,
      ''
    )
    .replace(/[.,;!?\s]+/g, ' ')
    .trim()
    .toLowerCase();

  // If user is explicitly asking to summarize, transcribe, or translate the video instead of downloading it
  const wantsTextAnalysis =
    /\b(r[eé]sume|r[eé]sumer|summarize|summary|transcri|tradui|translate|de quoi parle|explique ce que dit|analyse le contenu|script)\b/i.test(
      textWithoutUrl
    ) &&
    !/\b(t[eé]l[eé]charg|telecharg|download|r[eé]cup[eèe]r|recuper|enregistr|save|envoie|donne|mp4)\b/i.test(
      textWithoutUrl
    );

  if (wantsTextAnalysis) {
    return null;
  }

  // Pure URL, or short conversational wrapper, or explicit download intent -> download directly
  return extracted;
}
