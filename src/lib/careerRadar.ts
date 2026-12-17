export type OpportunityMode = 'jobs' | 'leads' | 'opportunities';

export interface EmployerProfile {
  name: string;
  sector?: string;
  location?: string;
  sizeOrType?: string;
  description?: string;
  websiteUrl?: string;
  linkedinUrl?: string;
}

export interface OpportunityItem {
  id: string;
  mode: OpportunityMode;
  title: string;
  companyOrLead: string;
  location?: string;
  zoneMatch?: string;
  contractOrChannel?: string;
  compensationOrBudget?: string;
  summary: string;
  matchReasons?: string[];
  employerProfile?: EmployerProfile;
  actionUrl?: string;
  employerUrl?: string;
  applyUrl?: string;
  isVerifiedCitation?: boolean;
  sourceName?: string;
  recommendedApproach?: string;
  nextStepPrompt?: string;
}

export interface VerifiedSourceLink {
  url: string;
  title?: string;
}

export interface OpportunitiesBlockPayload {
  mode: OpportunityMode;
  query?: string;
  zone?: string;
  summary?: string;
  items: OpportunityItem[];
  sources?: VerifiedSourceLink[];
}

export interface ProductOfferItem {
  id: string;
  name: string;
  priceFcfa?: string;
  category?: string;
  zone: string;
  targetAudience: string;
  whatsappNumber?: string;
  pitchNote?: string;
}

export interface CareerOpportunityProfile {
  fullName: string;
  headline: string;
  skills: string[];
  experienceLevel: string;
  city: string;
  country: string;
  workPreference: 'all' | 'onsite' | 'hybrid' | 'remote';
  bio: string;
  products: ProductOfferItem[];
  updatedAt?: number;
}

export const CAMEROON_ZONES = [
  'Douala (Akwa, Bonapriso, Bonamoussadi)',
  'Yaoundé (Bastos, Centre, Mvan)',
  'Bafoussam & Ouest',
  'Buea & Limbe (Silicon Mountain)',
  'Kribi & Sud',
  'Bamenda & Nord-Ouest',
  'Garoua & Nord',
  'Maroua & Extrême-Nord',
  'Ngaoundéré & Adamaoua',
  'Bertoua & Est',
  'Tout le Cameroun',
  'Remote International / Afrique',
] as const;

const PROFILE_STORAGE_PREFIX = 'tchoumi_career_profile_v1_';
const SAVED_OPPS_PREFIX = 'tchoumi_saved_opportunities_v1_';

export const DEFAULT_CAREER_PROFILE: CareerOpportunityProfile = {
  fullName: '',
  headline: '',
  skills: [],
  experienceLevel: 'Intermédiaire / Senior',
  city: 'Douala',
  country: 'Cameroun',
  workPreference: 'all',
  bio: '',
  products: [],
};

function getProfileStorageKey(uid?: string | null): string {
  return `${PROFILE_STORAGE_PREFIX}${uid || 'guest'}`;
}

function getSavedOppsStorageKey(uid?: string | null): string {
  return `${SAVED_OPPS_PREFIX}${uid || 'guest'}`;
}

export function isValidHttpUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function loadCareerProfile(
  uid?: string | null,
  userEmail?: string | null,
  displayName?: string | null
): CareerOpportunityProfile {
  try {
    const raw = localStorage.getItem(getProfileStorageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          ...DEFAULT_CAREER_PROFILE,
          ...parsed,
          skills: Array.isArray(parsed.skills) ? parsed.skills.filter(Boolean) : [],
          products: Array.isArray(parsed.products) ? parsed.products : [],
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }

  // Helpful default pre-fill for the creator if nothing saved yet
  if (userEmail?.toLowerCase().trim() === 'ronysite4@gmail.com') {
    return {
      fullName: 'Tchoumi Chilic Vitrice',
      headline: 'Ingénieur Logiciel, Chercheur & Développeur en Intelligence Artificielle',
      skills: [
        'Intelligence Artificielle',
        'Machine Learning',
        'TypeScript / React / Node.js',
        'Python',
        'Architecture Cloud & Firebase',
        'Cybersécurité',
      ],
      experienceLevel: 'Fondateur & Ingénieur Senior',
      city: 'Douala',
      country: 'Cameroun',
      workPreference: 'all',
      bio: 'Fondateur & DG de TCV Technologies et IA Labs, créateur de Tchoumi IA, formé à l’AIMT, ex-chef de cellule informatique à Access HIPS et collaborateur chez Orion X Technologies.',
      products: [
        {
          id: 'tchoumi-pro',
          name: 'Tchoumi IA Pro & Solutions IA sur mesure',
          priceFcfa: '12 559 FCFA / mois',
          category: 'SaaS & Intelligence Artificielle',
          zone: 'Douala & Yaoundé, Cameroun',
          targetAudience: 'Entreprises, PME, cabinets, universités, développeurs et créateurs de contenu',
          whatsappNumber: '+237677201028',
          pitchNote: 'Automatisation IA, création de documents PDF/Word, graphiques KPI et studio marketing Canva.',
        },
      ],
    };
  }

  return {
    ...DEFAULT_CAREER_PROFILE,
    fullName: displayName?.trim() || '',
  };
}

export function saveCareerProfile(
  profile: CareerOpportunityProfile,
  uid?: string | null
): CareerOpportunityProfile {
  const sanitized: CareerOpportunityProfile = {
    fullName: String(profile.fullName || '').trim().slice(0, 140),
    headline: String(profile.headline || '').trim().slice(0, 200),
    skills: Array.isArray(profile.skills)
      ? Array.from(new Set(profile.skills.map((s) => String(s).trim()).filter(Boolean))).slice(0, 25)
      : [],
    experienceLevel: String(profile.experienceLevel || 'Intermédiaire').trim().slice(0, 80),
    city: String(profile.city || 'Douala').trim().slice(0, 100),
    country: String(profile.country || 'Cameroun').trim().slice(0, 80),
    workPreference:
      profile.workPreference === 'onsite' ||
      profile.workPreference === 'hybrid' ||
      profile.workPreference === 'remote'
        ? profile.workPreference
        : 'all',
    bio: String(profile.bio || '').trim().slice(0, 1200),
    products: Array.isArray(profile.products) ? profile.products.slice(0, 20) : [],
    updatedAt: Date.now(),
  };

  try {
    localStorage.setItem(getProfileStorageKey(uid), JSON.stringify(sanitized));
    window.dispatchEvent(new CustomEvent('tchoumi-career-profile-updated', { detail: sanitized }));
  } catch {
    // ignore quota error
  }
  return sanitized;
}

export function loadSavedOpportunities(uid?: string | null): OpportunityItem[] {
  try {
    const raw = localStorage.getItem(getSavedOppsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toggleSaveOpportunity(
  item: OpportunityItem,
  uid?: string | null
): { saved: boolean; items: OpportunityItem[] } {
  const existing = loadSavedOpportunities(uid);
  const exists = existing.some((o) => o.id === item.id || (o.title === item.title && o.companyOrLead === item.companyOrLead));
  const next = exists
    ? existing.filter((o) => !(o.id === item.id || (o.title === item.title && o.companyOrLead === item.companyOrLead)))
    : [item, ...existing].slice(0, 80);
  try {
    localStorage.setItem(getSavedOppsStorageKey(uid), JSON.stringify(next));
  } catch {
    // ignore
  }
  return { saved: !exists, items: next };
}

export function buildCareerProfileContext(profile: CareerOpportunityProfile): string {
  const hasCore =
    Boolean(profile.fullName) ||
    Boolean(profile.headline) ||
    profile.skills.length > 0 ||
    profile.products.length > 0;
  if (!hasCore) return '';

  const lines: string[] = [
    '[PROFIL CARRIÈRE & BUSINESS DE L’UTILISATEUR (MÉMOIRE ACTIVE)]',
  ];
  if (profile.fullName) lines.push(`- Nom : ${profile.fullName}`);
  if (profile.headline) lines.push(`- Profil / Titre : ${profile.headline}`);
  if (profile.skills.length > 0) lines.push(`- Compétences : ${profile.skills.join(', ')}`);
  lines.push(`- Localisation : ${profile.city || 'Douala'}, ${profile.country || 'Cameroun'}`);
  if (profile.workPreference && profile.workPreference !== 'all') {
    lines.push(`- Préférence de travail : ${profile.workPreference}`);
  }
  if (profile.bio) lines.push(`- Parcours : ${profile.bio}`);
  if (profile.products.length > 0) {
    lines.push('- Produits / Services commercialisés :');
    for (const p of profile.products) {
      lines.push(
        `  * ${p.name}${p.priceFcfa ? ` (${p.priceFcfa})` : ''} · Zone: ${p.zone} · Cible: ${p.targetAudience}${p.whatsappNumber ? ` · WhatsApp: ${p.whatsappNumber}` : ''}`
      );
    }
  }
  return lines.join('\n');
}

export function extractAndMergeProfileFromPrompt(
  prompt: string,
  uid?: string | null,
  userEmail?: string | null,
  displayName?: string | null
): CareerOpportunityProfile | null {
  const text = prompt.trim();
  if (!text || text.length < 15) return null;

  const isIdentityStatement =
    /(je\s+suis|moi\s+c'?est|mon\s+profil|mon\s+m[eé]tier|je\s+travaille\s+comme|je\s+suis\s+dipl[oô]m|mes\s+comp[eé]tences|je\s+vends|mon\s+produit|ma\s+boutique|mon\s+entreprise)/i.test(
      text
    );
  if (!isIdentityStatement) return null;

  const current = loadCareerProfile(uid, userEmail, displayName);
  let changed = false;

  // Name extraction: "moi c'est X" or "je m'appelle X"
  const nameMatch = text.match(
    /(?:moi\s+c['’]est|je\s+m['’]appelle)\s+([A-ZÀ-Ÿa-zà-ÿ][A-ZÀ-Ÿa-zà-ÿ\s'-]{2,48}?)(?:\s+(?:un|une|et|je|à|,|\.|$))/i
  );
  if (nameMatch?.[1]) {
    const candidateName = nameMatch[1].trim();
    if (candidateName.length >= 3 && candidateName.length <= 60) {
      current.fullName = candidateName;
      changed = true;
    }
  }

  // City in Cameroon detection
  const cameroonCities = [
    'Douala',
    'Yaoundé',
    'Yaounde',
    'Bafoussam',
    'Buea',
    'Limbe',
    'Kribi',
    'Bamenda',
    'Garoua',
    'Maroua',
    'Ngaoundéré',
    'Ngaoundere',
    'Bertoua',
    'Ebolowa',
    'Dschang',
    'Nkongsamba',
    'Edéa',
    'Edea',
  ];
  for (const city of cameroonCities) {
    if (new RegExp(`\\b${city}\\b`, 'i').test(text)) {
      current.city = city.replace(/Yaounde/i, 'Yaoundé').replace(/Ngaoundere/i, 'Ngaoundéré').replace(/Edea/i, 'Edéa');
      current.country = 'Cameroun';
      changed = true;
      break;
    }
  }

  // Role / headline extraction
  const roleMatch = text.match(
    /(?:je\s+suis|comme|en\s+tant\s+qu[e'])\s+((?:un|une)\s+)?([a-zà-ÿ0-9\s,&/+.'-]{6,110}?)(?:\s+(?:et\s+je|qui\s+cherche|à\s+(?:Douala|Yaound)|\.|$))/i
  );
  if (roleMatch?.[2] && !/(client|utilisateur|fondateur\s+qui|en\s+train\s+de)/i.test(roleMatch[2])) {
    const cleanRole = roleMatch[2]
      .replace(/^(un|une)\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanRole.length >= 6 && cleanRole.length <= 140) {
      current.headline = cleanRole.charAt(0).toUpperCase() + cleanRole.slice(1);
      changed = true;
    }
  }

  // Skill keyword detection
  const knownSkills = [
    'Intelligence Artificielle',
    'Machine Learning',
    'Deep Learning',
    'Ingénierie Logicielle',
    'Développement Web',
    'Développement Mobile',
    'Python',
    'JavaScript',
    'TypeScript',
    'React',
    'Node.js',
    'Flutter',
    'PHP',
    'Laravel',
    'Java',
    'Data Science',
    'Cybersécurité',
    'Cloud',
    'DevOps',
    'UI/UX Design',
    'Marketing Digital',
    'Comptabilité',
    'Génie Civil',
    'Infographie',
    'E-commerce',
  ];
  for (const sk of knownSkills) {
    const pattern = sk
      .replace('Ingénierie Logicielle', 'ing[eé]nieur\\s+logiciel')
      .replace('Développement Web', 'd[eé]veloppeur\\s+web')
      .replace('Développement Mobile', 'd[eé]veloppeur\\s+mobile');
    if (new RegExp(pattern, 'i').test(text) && !current.skills.includes(sk)) {
      current.skills.push(sk);
      changed = true;
    }
  }

  if (changed) {
    return saveCareerProfile(current, uid);
  }
  return null;
}

export function buildFallbackSearchUrl(item: OpportunityItem): string {
  const qParts = [item.title, item.companyOrLead, item.location || 'Cameroun'].filter(Boolean);
  const q = encodeURIComponent(qParts.join(' '));
  if (item.mode === 'leads') {
    const channel = (item.contractOrChannel || '').toLowerCase();
    if (channel.includes('linkedin')) {
      return `https://www.linkedin.com/search/results/all/?keywords=${q}`;
    }
    if (channel.includes('facebook')) {
      return `https://www.facebook.com/search/top/?q=${q}`;
    }
    return `https://www.google.com/search?q=${q}`;
  }
  const src = (item.sourceName || '').toLowerCase();
  if (src.includes('linkedin')) {
    return `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(item.title)}&location=${encodeURIComponent(item.location || 'Cameroon')}`;
  }
  return `https://www.google.com/search?q=${q}+emploi+postuler`;
}

export function tryParseOpportunitiesJson(raw: string): OpportunitiesBlockPayload | null {
  let candidate = raw.trim();
  if (!candidate) return null;

  candidate = candidate
    .replace(/^```(?:opportunities|opportunity|jobs|leads)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  candidate = candidate.slice(firstBrace, lastBrace + 1);

  try {
    const parsed = JSON.parse(candidate);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      return null;
    }
    const mode: OpportunityMode =
      parsed.mode === 'leads' || parsed.mode === 'opportunities' ? parsed.mode : 'jobs';

    const items: OpportunityItem[] = parsed.items
      .filter((it: any) => it && typeof it === 'object' && (it.title || it.companyOrLead))
      .map((it: any, idx: number) => ({
        id: String(it.id || `${mode}_${idx}_${Date.now()}`),
        mode:
          it.mode === 'leads' || it.mode === 'opportunities' || it.mode === 'jobs'
            ? it.mode
            : mode,
        title: String(it.title || 'Opportunité').trim(),
        companyOrLead: String(it.companyOrLead || it.employerProfile?.name || 'Organisation').trim(),
        location: it.location ? String(it.location).trim() : undefined,
        zoneMatch: it.zoneMatch ? String(it.zoneMatch).trim() : undefined,
        contractOrChannel: it.contractOrChannel ? String(it.contractOrChannel).trim() : undefined,
        compensationOrBudget: it.compensationOrBudget ? String(it.compensationOrBudget).trim() : undefined,
        summary: String(it.summary || '').trim(),
        matchReasons: Array.isArray(it.matchReasons)
          ? it.matchReasons.map((r: any) => String(r).trim()).filter(Boolean)
          : undefined,
        employerProfile:
          it.employerProfile && typeof it.employerProfile === 'object'
            ? {
                name: String(it.employerProfile.name || it.companyOrLead || 'Employeur').trim(),
                sector: it.employerProfile.sector ? String(it.employerProfile.sector).trim() : undefined,
                location: it.employerProfile.location ? String(it.employerProfile.location).trim() : undefined,
                sizeOrType: it.employerProfile.sizeOrType ? String(it.employerProfile.sizeOrType).trim() : undefined,
                description: it.employerProfile.description ? String(it.employerProfile.description).trim() : undefined,
                websiteUrl: isValidHttpUrl(it.employerProfile.websiteUrl) ? it.employerProfile.websiteUrl : undefined,
                linkedinUrl: isValidHttpUrl(it.employerProfile.linkedinUrl) ? it.employerProfile.linkedinUrl : undefined,
              }
            : undefined,
        actionUrl: isValidHttpUrl(it.actionUrl) ? it.actionUrl : undefined,
        employerUrl: isValidHttpUrl(it.employerUrl) ? it.employerUrl : undefined,
        applyUrl: isValidHttpUrl(it.applyUrl) ? it.applyUrl : undefined,
        isVerifiedCitation: Boolean(it.isVerifiedCitation && (isValidHttpUrl(it.actionUrl) || isValidHttpUrl(it.applyUrl))),
        sourceName: it.sourceName ? String(it.sourceName).trim() : undefined,
        recommendedApproach: it.recommendedApproach ? String(it.recommendedApproach).trim() : undefined,
        nextStepPrompt: it.nextStepPrompt ? String(it.nextStepPrompt).trim() : undefined,
      }));

    if (items.length === 0) return null;

    const sources: VerifiedSourceLink[] = Array.isArray(parsed.sources)
      ? parsed.sources
          .filter((s: any) => s && isValidHttpUrl(s.url))
          .map((s: any) => ({ url: String(s.url), title: s.title ? String(s.title) : undefined }))
      : [];

    return {
      mode,
      query: parsed.query ? String(parsed.query) : undefined,
      zone: parsed.zone ? String(parsed.zone) : undefined,
      summary: parsed.summary ? String(parsed.summary) : undefined,
      items,
      sources,
    };
  } catch {
    return null;
  }
}
