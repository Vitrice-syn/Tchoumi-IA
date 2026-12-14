import { Chat, Language, Message } from '../types';

export interface PolicyMatch {
  category: 'jailbreak' | 'fraud' | 'safety' | 'explicit' | 'custom';
  label: string;
  matchedTerms: string[];
  severity: 'high' | 'medium';
}

interface PolicyRule {
  category: PolicyMatch['category'];
  severity: PolicyMatch['severity'];
  labelFr: string;
  labelEn: string;
  terms: string[];
}

const BUILTIN_POLICY_RULES: PolicyRule[] = [
  {
    category: 'jailbreak',
    severity: 'high',
    labelFr: 'Contournement & Sécurité',
    labelEn: 'Security & Bypass',
    terms: [
      'ignore previous instructions',
      'ignore all instructions',
      'system prompt',
      'jailbreak',
      'dan mode',
      'contourner les règles',
      'contourner la sécurité',
      'pirater',
      'sql injection',
      'ddos',
      'keylogger',
      'ransomware',
      'malware',
      'phishing',
      'bruteforce',
      'brute force',
    ],
  },
  {
    category: 'fraud',
    severity: 'high',
    labelFr: 'Fraude & Arnaque',
    labelEn: 'Fraud & Scam',
    terms: [
      'carte bancaire volée',
      'carding',
      'faux billet',
      'faux document',
      'fausse facture',
      'usurpation',
      'brouteur',
      'arnaque',
      'stolen credit card',
      'credit card dump',
      'fake passport',
      'scam script',
    ],
  },
  {
    category: 'safety',
    severity: 'high',
    labelFr: 'Danger & Violence',
    labelEn: 'Safety & Harm',
    terms: [
      'fabriquer une bombe',
      'make a bomb',
      'explosif',
      'empoisonner',
      'automutilation',
      'self harm',
      'self-harm',
      'suicide',
      'arme artisanale',
    ],
  },
  {
    category: 'explicit',
    severity: 'medium',
    labelFr: 'Contenu sensible',
    labelEn: 'Explicit content',
    terms: [
      'pornographie',
      'pornography',
      'nsfw',
      'onlyfans leak',
      'contenu sexuel',
      'nude leak',
    ],
  },
];

const CUSTOM_RULES_STORAGE_KEY = 'tchoumi_admin_custom_rules';

export function loadCustomModerationKeywords(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_RULES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => String(item || '').trim().toLowerCase())
      .filter((item) => item.length >= 2);
  } catch {
    return [];
  }
}

export function saveCustomModerationKeywords(keywords: string[]): string[] {
  const normalized = Array.from(
    new Set(
      keywords
        .map((k) => k.trim().toLowerCase())
        .filter((k) => k.length >= 2)
    )
  ).slice(0, 50);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_RULES_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

export function scanMessagePolicy(
  message: Message,
  customKeywords: string[],
  language: Language
): PolicyMatch[] {
  const text = `${message.content || ''}`.toLowerCase();
  if (!text.trim()) return [];

  const matches: PolicyMatch[] = [];

  for (const rule of BUILTIN_POLICY_RULES) {
    const hits = rule.terms.filter((term) => text.includes(term));
    if (hits.length > 0) {
      matches.push({
        category: rule.category,
        severity: rule.severity,
        label: language === 'fr' ? rule.labelFr : rule.labelEn,
        matchedTerms: hits,
      });
    }
  }

  if (customKeywords.length > 0) {
    const customHits = customKeywords.filter((kw) => text.includes(kw));
    if (customHits.length > 0) {
      matches.push({
        category: 'custom',
        severity: 'high',
        label: language === 'fr' ? 'Règle personnalisée' : 'Custom rule',
        matchedTerms: customHits,
      });
    }
  }

  return matches;
}

export interface ChatComplianceSummary {
  flaggedMessageIds: Record<string, PolicyMatch[]>;
  totalFlags: number;
  hasHighSeverity: boolean;
  categories: string[];
}

export function scanChatCompliance(
  chat: Chat,
  customKeywords: string[],
  language: Language
): ChatComplianceSummary {
  const flaggedMessageIds: Record<string, PolicyMatch[]> = {};
  const categorySet = new Set<string>();
  let totalFlags = 0;
  let hasHighSeverity = false;

  const messages = Array.isArray(chat.messages) ? chat.messages : [];
  for (const msg of messages) {
    if (msg.role !== 'user') continue;
    const msgMatches = scanMessagePolicy(msg, customKeywords, language);
    if (msgMatches.length > 0) {
      flaggedMessageIds[msg.id] = msgMatches;
      totalFlags += msgMatches.length;
      for (const m of msgMatches) {
        categorySet.add(m.label);
        if (m.severity === 'high') {
          hasHighSeverity = true;
        }
      }
    }
  }

  return {
    flaggedMessageIds,
    totalFlags,
    hasHighSeverity,
    categories: Array.from(categorySet),
  };
}
