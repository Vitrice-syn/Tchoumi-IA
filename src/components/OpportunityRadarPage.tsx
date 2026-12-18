import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Users,
  UserCheck,
  Search,
  MapPin,
  X,
  Plus,
  Trash2,
  Bookmark,
  Globe,
  Loader2,
  AlertCircle,
  Check,
  Sparkles,
  ArrowLeft,
  Crown,
  ChevronDown,
} from 'lucide-react';
import {
  CAMEROON_ZONES,
  CareerOpportunityProfile,
  loadCareerProfile,
  loadSavedOpportunities,
  OpportunitiesBlockPayload,
  OpportunityItem,
  OpportunityMode,
  ProductOfferItem,
  saveCareerProfile,
} from '../lib/careerRadar';
import { UserPlan } from '../types';
import { hasPlanAccess } from '../lib/models';
import { checkQuotaExceeded, DailyUsage, incrementDailyUsage } from '../lib/payments';
import { OpportunityRadarCard } from './OpportunityRadarCard';

interface OpportunityRadarPageProps {
  onBackToChat: () => void;
  userUid?: string | null;
  userEmail?: string | null;
  userDisplayName?: string | null;
  plan?: UserPlan;
  onRequestUpgradePlan?: (plan: UserPlan) => void;
  onDailyUsageChange?: (usage: DailyUsage) => void;
  onSendPromptToChat: (prompt: string) => void;
}

const SOCIAL_CHANNELS = [
  'Facebook (Groupes & Pages CM)',
  'LinkedIn',
  'Instagram',
  'TikTok',
  'WhatsApp Business & Annuaires CM',
];

export const OpportunityRadarPage: React.FC<OpportunityRadarPageProps> = ({
  onBackToChat,
  userUid,
  userEmail,
  userDisplayName,
  plan = 'free',
  onRequestUpgradePlan,
  onDailyUsageChange,
  onSendPromptToChat,
}) => {
  const [activeTab, setActiveTab] = useState<'jobs' | 'leads' | 'profile'>('jobs');
  const [usageTick, setUsageTick] = useState(0);
  const hasProJobAccess = hasPlanAccess(plan, 'pro');
  const jobQuota = checkQuotaExceeded(plan, 'jobSearch', userUid);
  void usageTick;
  const [profile, setProfile] = useState<CareerOpportunityProfile>(() =>
    loadCareerProfile(userUid, userEmail, userDisplayName)
  );
  const [savedItems, setSavedItems] = useState<OpportunityItem[]>(() =>
    loadSavedOpportunities(userUid)
  );

  // Search form states
  const [jobKeywords, setJobKeywords] = useState('');
  const [jobZone, setJobZone] = useState<string>('Douala (Akwa, Bonapriso, Bonamoussadi)');
  const [jobSearchType, setJobSearchType] = useState<'jobs' | 'opportunities'>('jobs');

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [leadProductName, setLeadProductName] = useState('');
  const [leadProductPrice, setLeadProductPrice] = useState('');
  const [leadAudience, setLeadAudience] = useState('');
  const [leadZone, setLeadZone] = useState<string>('Douala (Akwa, Bonapriso, Bonamoussadi)');
  const [selectedChannels, setSelectedChannels] = useState<string[]>([
    'Facebook (Groupes & Pages CM)',
    'LinkedIn',
    'Instagram',
  ]);

  // Profile editor states
  const [skillInput, setSkillInput] = useState('');
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdZone, setNewProdZone] = useState('Douala, Cameroun');
  const [newProdAudience, setNewProdAudience] = useState('');
  const [profileSavedToast, setProfileSavedToast] = useState(false);

  // Search execution state
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isQuotaBlocked, setIsQuotaBlocked] = useState(false);
  const [searchResult, setSearchResult] = useState<OpportunitiesBlockPayload | null>(null);

  useEffect(() => {
    const loaded = loadCareerProfile(userUid, userEmail, userDisplayName);
    setProfile(loaded);
    setSavedItems(loadSavedOpportunities(userUid));
    if (loaded.products.length > 0 && !leadProductName) {
      const first = loaded.products[0];
      setSelectedProductId(first.id);
      setLeadProductName(first.name);
      setLeadProductPrice(first.priceFcfa || '');
      setLeadAudience(first.targetAudience || '');
      if (first.zone) setLeadZone(first.zone);
    }
  }, [userUid, userEmail, userDisplayName]);

  const handleSaveProfile = () => {
    const saved = saveCareerProfile(profile, userUid);
    setProfile(saved);
    setProfileSavedToast(true);
    setTimeout(() => setProfileSavedToast(false), 2400);
  };

  const handleAddSkill = () => {
    const clean = skillInput.trim();
    if (!clean) return;
    if (!profile.skills.includes(clean)) {
      const next = { ...profile, skills: [...profile.skills, clean] };
      setProfile(next);
      saveCareerProfile(next, userUid);
    }
    setSkillInput('');
  };

  const handleRemoveSkill = (skill: string) => {
    const next = { ...profile, skills: profile.skills.filter((s) => s !== skill) };
    setProfile(next);
    saveCareerProfile(next, userUid);
  };

  const handleAddProduct = () => {
    if (!newProdName.trim()) return;
    const item: ProductOfferItem = {
      id: `prod_${Date.now()}`,
      name: newProdName.trim(),
      priceFcfa: newProdPrice.trim() || undefined,
      zone: newProdZone.trim() || profile.city || 'Douala, Cameroun',
      targetAudience: newProdAudience.trim() || 'Particuliers et entreprises',
    };
    const next = { ...profile, products: [...profile.products, item] };
    setProfile(next);
    saveCareerProfile(next, userUid);
    setSelectedProductId(item.id);
    setLeadProductName(item.name);
    setLeadProductPrice(item.priceFcfa || '');
    setLeadAudience(item.targetAudience);
    setNewProdName('');
    setNewProdPrice('');
    setNewProdAudience('');
  };

  const handleRemoveProduct = (id: string) => {
    const next = { ...profile, products: profile.products.filter((p) => p.id !== id) };
    setProfile(next);
    saveCareerProfile(next, userUid);
  };

  const handleSelectPresetProduct = (id: string) => {
    setSelectedProductId(id);
    const found = profile.products.find((p) => p.id === id);
    if (found) {
      setLeadProductName(found.name);
      setLeadProductPrice(found.priceFcfa || '');
      setLeadAudience(found.targetAudience || '');
      if (found.zone) setLeadZone(found.zone);
    }
  };

  const toggleChannel = (ch: string) => {
    setSelectedChannels((prev) =>
      prev.includes(ch) ? (prev.length > 1 ? prev.filter((c) => c !== ch) : prev) : [...prev, ch]
    );
  };

  const runLiveSearch = async (mode: OpportunityMode) => {
    if (mode !== 'leads') {
      const currentQuota = checkQuotaExceeded(plan, 'jobSearch', userUid);
      if (!currentQuota.allowed) {
        setIsQuotaBlocked(true);
        setSearchError(
          `Limite quotidienne atteinte (${currentQuota.used}/${currentQuota.limit} recherche d’emploi gratuite aujourd’hui). La recherche d’emploi illimitée est réservée aux abonnés Plan Pro.`
        );
        onRequestUpgradePlan?.('pro');
        return;
      }
    }

    setIsSearching(true);
    setSearchError(null);
    setIsQuotaBlocked(false);
    setSearchResult(null);

    try {
      const payload =
        mode === 'leads'
          ? {
              mode: 'leads',
              zone: leadZone,
              keywords: leadProductName,
              channels: selectedChannels,
              product: {
                name: leadProductName,
                priceFcfa: leadProductPrice,
                targetAudience: leadAudience,
              },
              profile,
            }
          : {
              mode: jobSearchType,
              zone: jobZone,
              keywords: jobKeywords,
              profile,
            };

      const res = await fetch('/api/opportunities/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Erreur serveur (${res.status})`);
      }

      if (mode !== 'leads') {
        const updatedUsage = incrementDailyUsage('jobSearch', userUid);
        setUsageTick((prev) => prev + 1);
        onDailyUsageChange?.(updatedUsage);
      }

      setSearchResult(data as OpportunitiesBlockPayload);
    } catch (err: any) {
      setSearchError(
        String(err?.message || 'Impossible de lancer la recherche web en direct pour le moment.')
      );
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="radar-sharp flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-[#0b0c10] text-white scrollbar-thin scrollbar-thumb-white/10">
      <div className="max-w-4xl mx-auto px-3.5 sm:px-8 py-4 sm:py-8 space-y-5 sm:space-y-7">
        {/* Top Navigation Row (Full Page, Mobile-Responsive, Sharp Edges) */}
        <header className="pb-4 border-b border-white/[0.08] flex flex-col gap-3.5">
          <div className="flex items-start sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <Globe size={20} className="text-blue-400 shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0">
                <h1 className="text-base sm:text-xl font-semibold text-white tracking-tight truncate">
                  Tchoumi Radar Cameroun
                </h1>
                <p className="text-xs text-slate-400 line-clamp-2 sm:truncate">
                  Emplois réels, profils employeurs & prospection clients par zone
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onBackToChat}
              className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-none bg-white/[0.04] sm:bg-transparent text-xs font-medium text-slate-200 hover:text-white hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Discussion</span>
            </button>
          </div>

          <nav
            aria-label="Sections du Radar"
            className="w-full sm:w-fit grid grid-cols-3 sm:flex sm:items-center gap-1 p-1 bg-[#14161f] rounded-none"
          >
            <button
              type="button"
              onClick={() => setActiveTab('jobs')}
              className={`min-h-[44px] sm:min-h-0 px-2 sm:px-3 py-2 sm:py-1.5 rounded-none text-[11px] sm:text-xs font-medium leading-tight transition-colors cursor-pointer flex flex-col sm:flex-row items-center justify-center text-center gap-1 sm:gap-1.5 sm:whitespace-nowrap ${
                activeTab === 'jobs' ? 'bg-white/12 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Briefcase size={13} className="shrink-0" />
              <span>Emplois & Employeurs</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('leads')}
              className={`min-h-[44px] sm:min-h-0 px-2 sm:px-3 py-2 sm:py-1.5 rounded-none text-[11px] sm:text-xs font-medium leading-tight transition-colors cursor-pointer flex flex-col sm:flex-row items-center justify-center text-center gap-1 sm:gap-1.5 sm:whitespace-nowrap ${
                activeTab === 'leads' ? 'bg-white/12 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users size={13} className="shrink-0" />
              <span>Radar Clients & Réseaux</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`min-h-[44px] sm:min-h-0 px-2 sm:px-3 py-2 sm:py-1.5 rounded-none text-[11px] sm:text-xs font-medium leading-tight transition-colors cursor-pointer flex flex-col sm:flex-row items-center justify-center text-center gap-1 sm:gap-1.5 sm:whitespace-nowrap ${
                activeTab === 'profile' ? 'bg-white/12 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserCheck size={13} className="shrink-0" />
              <span>Mon Profil & Favoris</span>
            </button>
          </nav>
        </header>

        {/* Tab 1: Jobs & Employers Search Form */}
        {activeTab === 'jobs' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-[15px] sm:text-base font-semibold text-white">
                  Moteur de recherche d’emplois & profils employeurs
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 leading-relaxed">
                  {profile.headline
                    ? `Profil actif : ${profile.fullName || 'Candidat'} · ${profile.headline}`
                    : 'Renseignez un poste ci-dessous ou configurez votre profil dans l’onglet Mon Profil.'}
                </p>
                <p className="text-xs mt-1 text-slate-400 tabular-nums leading-relaxed">
                  {hasProJobAccess ? (
                    <span className="text-emerald-400 font-medium">
                      Plan Pro actif · Recherches d’emploi illimitées
                    </span>
                  ) : jobQuota.allowed ? (
                    <span>
                      Plan {plan === 'plus' ? 'Plus' : 'Free'} :{' '}
                      <strong className="text-slate-200">
                        {Math.max(0, (jobQuota.limit ?? 1) - jobQuota.used)}/{jobQuota.limit ?? 1}
                      </strong>{' '}
                      recherche d’emploi gratuite restante aujourd’hui ·{' '}
                      <button
                        type="button"
                        onClick={() => onRequestUpgradePlan?.('pro')}
                        className="text-amber-300 hover:text-amber-200 underline decoration-dotted underline-offset-4 cursor-pointer"
                      >
                        Illimité avec Plan Pro
                      </button>
                    </span>
                  ) : (
                    <span className="text-amber-300 font-medium">
                      Quota quotidien atteint (1/1 recherche gratuite utilisée) ·{' '}
                      <button
                        type="button"
                        onClick={() => onRequestUpgradePlan?.('pro')}
                        className="underline decoration-dotted underline-offset-4 hover:text-amber-200 cursor-pointer"
                      >
                        Passer au Plan Pro
                      </button>
                    </span>
                  )}
                </p>
              </div>

              <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-[#14161f] rounded-none shrink-0">
                <button
                  type="button"
                  onClick={() => setJobSearchType('jobs')}
                  className={`min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-none text-xs font-medium text-center whitespace-nowrap cursor-pointer ${
                    jobSearchType === 'jobs'
                      ? 'bg-[#2563eb] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Offres d’emploi
                </button>
                <button
                  type="button"
                  onClick={() => setJobSearchType('opportunities')}
                  className={`min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-none text-xs font-medium text-center whitespace-nowrap cursor-pointer ${
                    jobSearchType === 'opportunities'
                      ? 'bg-[#2563eb] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Appels d’offres & Bourses
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6">
                <label className="block text-xs text-slate-400 mb-1.5">
                  Poste, domaine ou mots-clés (optionnel si profil rempli)
                </label>
                <input
                  type="text"
                  value={jobKeywords}
                  onChange={(e) => setJobKeywords(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !isSearching) {
                      void runLiveSearch(jobSearchType);
                    }
                  }}
                  placeholder="Ex: Ingénieur logiciel, Développeur IA, Data Analyst..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs text-slate-400 mb-1.5">Zone au Cameroun</label>
                <div className="relative">
                  <select
                    value={jobZone}
                    onChange={(e) => setJobZone(e.target.value)}
                    className="w-full min-h-[44px] pl-3.5 pr-9 py-2.5 rounded-none appearance-none bg-[#151821] text-base sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    {CAMEROON_ZONES.map((z) => (
                      <option key={z} value={z} className="bg-[#151821] text-white">
                        {z}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                </div>
              </div>

              <div className="md:col-span-2 flex items-end">
                <button
                  type="button"
                  disabled={isSearching}
                  onClick={() => void runLiveSearch(jobSearchType)}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-none bg-[#2563eb] hover:bg-[#3b82f6] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isSearching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                  <span>Rechercher</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Leads & Social Media Radar */}
        {activeTab === 'leads' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Radar Clients & Prospection sur les Réseaux Sociaux
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Indiquez votre produit et votre zone au Cameroun pour repérer des prospects, entreprises et communautés intéressés.
              </p>
            </div>

            {profile.products.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="text-xs text-slate-400 w-full sm:w-auto">Vos produits enregistrés :</span>
                {profile.products.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => handleSelectPresetProduct(prod.id)}
                    className={`min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-none text-xs font-medium transition-colors cursor-pointer max-w-full truncate ${
                      selectedProductId === prod.id
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-[#151821] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {prod.name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label className="block text-xs text-slate-400 mb-1.5">
                  Produit ou service à vendre *
                </label>
                <input
                  type="text"
                  value={leadProductName}
                  onChange={(e) => setLeadProductName(e.target.value)}
                  placeholder="Ex: Kits solaires, Logiciel de gestion, Cosmétiques..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs text-slate-400 mb-1.5">Prix (FCFA)</label>
                <input
                  type="text"
                  value={leadProductPrice}
                  onChange={(e) => setLeadProductPrice(e.target.value)}
                  placeholder="Ex: 25 000 FCFA"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500 tabular-nums"
                />
              </div>

              <div className="md:col-span-4">
                <label className="block text-xs text-slate-400 mb-1.5">Zone ciblée</label>
                <div className="relative">
                  <select
                    value={leadZone}
                    onChange={(e) => setLeadZone(e.target.value)}
                    className="w-full min-h-[44px] pl-3.5 pr-9 py-2.5 rounded-none appearance-none bg-[#151821] text-base sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    {CAMEROON_ZONES.map((z) => (
                      <option key={z} value={z} className="bg-[#151821] text-white">
                        {z}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                </div>
              </div>

              <div className="md:col-span-9">
                <label className="block text-xs text-slate-400 mb-1.5">
                  Clientèle idéale / Besoin ciblé
                </label>
                <input
                  type="text"
                  value={leadAudience}
                  onChange={(e) => setLeadAudience(e.target.value)}
                  placeholder="Ex: Boutiques d'Akwa, PME, cliniques privées, étudiants, hôtels..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="md:col-span-3 flex items-end">
                <button
                  type="button"
                  disabled={isSearching}
                  onClick={() => void runLiveSearch('leads')}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-none bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isSearching ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                  <span>Trouver des clients</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="text-xs text-slate-400 mr-1 w-full sm:w-auto">Réseaux analysés :</span>
              {SOCIAL_CHANNELS.map((ch) => {
                const active = selectedChannels.includes(ch);
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => toggleChannel(ch)}
                    className={`min-h-[36px] sm:min-h-0 px-2.5 py-1.5 sm:py-1 rounded-none text-xs font-medium transition-colors cursor-pointer text-left whitespace-normal sm:whitespace-nowrap ${
                      active
                        ? 'bg-blue-500/20 text-blue-200'
                        : 'bg-[#151821] text-slate-400 hover:text-white'
                    }`}
                  >
                    {ch}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 3: Profile, Products & Saved Bookmarks */}
        {activeTab === 'profile' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Nom complet</label>
                <input
                  type="text"
                  value={profile.fullName}
                  onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                  placeholder="Ex: Tchoumi Chilic Vitrice"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Ville au Cameroun</label>
                <input
                  type="text"
                  value={profile.city}
                  onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                  placeholder="Douala, Yaoundé, Bafoussam..."
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1.5">
                  Titre professionnel / Rôle principal
                </label>
                <input
                  type="text"
                  value={profile.headline}
                  onChange={(e) => setProfile({ ...profile, headline: e.target.value })}
                  placeholder="Ex: Ingénieur Logiciel, Chercheur et Développeur en Intelligence Artificielle"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400 mb-1.5">
                  Parcours & réalisations clés (utilisé pour matcher les offres & rédiger vos candidatures)
                </label>
                <textarea
                  rows={3}
                  value={profile.bio}
                  onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                  placeholder="Décrivez votre expérience, diplômes, projets majeurs..."
                  className="w-full px-3.5 py-2.5 rounded-none bg-[#151821] text-base sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
                />
              </div>
            </div>

            {/* Skills editor */}
            <div className="space-y-2.5 pt-3 border-t border-white/[0.08]">
              <label className="block text-xs font-medium text-slate-300">
                Compétences & expertises ({profile.skills.length})
              </label>
              <div className="flex flex-wrap gap-2">
                {profile.skills.map((sk) => (
                  <span
                    key={sk}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-none bg-[#151821] text-xs text-slate-200 max-w-full"
                  >
                    <span className="truncate">{sk}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSkill(sk)}
                      className="text-slate-400 hover:text-red-400 cursor-pointer shrink-0 p-0.5"
                      aria-label={`Retirer ${sk}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2 w-full max-w-md">
                <input
                  type="text"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSkill();
                    }
                  }}
                  placeholder="Ajouter une compétence (ex: Flutter, PyTorch)..."
                  className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-none bg-[#151821] text-base sm:text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={handleAddSkill}
                  className="min-h-[42px] px-3.5 py-2 rounded-none bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Ajouter</span>
                </button>
              </div>
            </div>

            {/* Products to sell */}
            <div className="space-y-3 pt-4 border-t border-white/[0.08]">
              <div className="text-xs font-medium text-slate-300">
                Mes produits / services à promouvoir au Cameroun ({profile.products.length})
              </div>
              {profile.products.length > 0 && (
                <div className="divide-y divide-white/[0.08]">
                  {profile.products.map((prod) => (
                    <div key={prod.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">{prod.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {prod.priceFcfa || 'Prix à définir'} · {prod.zone} · {prod.targetAudience}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveProduct(prod.id)}
                        className="p-2 rounded-none text-slate-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer shrink-0"
                        aria-label="Supprimer le produit"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                  placeholder="Nom du produit *"
                  className="min-h-[42px] px-3 py-2 rounded-none bg-[#151821] text-base sm:text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={newProdPrice}
                  onChange={(e) => setNewProdPrice(e.target.value)}
                  placeholder="Prix (ex: 15 000 FCFA)"
                  className="min-h-[42px] px-3 py-2 rounded-none bg-[#151821] text-base sm:text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <input
                  type="text"
                  value={newProdZone}
                  onChange={(e) => setNewProdZone(e.target.value)}
                  placeholder="Zone (ex: Douala Akwa)"
                  className="min-h-[42px] px-3 py-2 rounded-none bg-[#151821] text-base sm:text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newProdAudience}
                    onChange={(e) => setNewProdAudience(e.target.value)}
                    placeholder="Cible (ex: PME, Étudiants)"
                    className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-none bg-[#151821] text-base sm:text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleAddProduct}
                    className="min-h-[42px] px-3.5 py-2 rounded-none bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium shrink-0 cursor-pointer flex items-center justify-center"
                    aria-label="Ajouter un produit"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-white/[0.08]">
              <button
                type="button"
                onClick={() =>
                  onSendPromptToChat(
                    `Analyse mon profil professionnel (${profile.fullName || 'moi'} — ${profile.headline || 'mon parcours'}, compétences : ${profile.skills.join(', ') || 'à préciser'}, ville : ${profile.city || 'Douala'}, Cameroun) et donne-moi un plan d'action carrière + mon CV Word optimisé.`
                  )
                }
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-none bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Sparkles size={14} className="text-blue-400 shrink-0" />
                <span>Générer mon CV Word depuis ce profil</span>
              </button>

              <button
                type="button"
                onClick={handleSaveProfile}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-none bg-[#2563eb] hover:bg-[#3b82f6] text-white text-sm font-semibold cursor-pointer"
              >
                {profileSavedToast ? <Check size={15} /> : null}
                <span>{profileSavedToast ? 'Profil mémorisé' : 'Enregistrer le profil'}</span>
              </button>
            </div>

            {/* Saved opportunities */}
            {savedItems.length > 0 && (
              <div className="pt-5 border-t border-white/[0.08] space-y-2">
                <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Bookmark size={14} className="text-emerald-400" />
                  <span>Opportunités & prospects sauvegardés ({savedItems.length})</span>
                </div>
                <OpportunityRadarCard
                  payload={{
                    mode: savedItems[0]?.mode || 'jobs',
                    zone: 'Mes favoris enregistrés',
                    items: savedItems,
                  }}
                  onDispatchPrompt={onSendPromptToChat}
                />
              </div>
            )}
          </div>
        )}

        {/* Live Search Loading / Error / Borderless Results Canvas */}
        {activeTab !== 'profile' && (
          <div className="pt-2">
            {isSearching && (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
                <Loader2 size={24} className="animate-spin text-blue-400" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-white">
                    {activeTab === 'leads'
                      ? 'Recherche en direct sur les réseaux sociaux & annuaires du Cameroun...'
                      : 'Analyse du marché camerounais et recherche des offres & profils employeurs...'}
                  </p>
                  <p className="text-xs text-slate-400">
                    Extraction des sources web vérifiées en cours (LinkedIn, Facebook, Emploi.cm, Optioncarriere...)
                  </p>
                </div>
              </div>
            )}

            {searchError && (
              <div className="py-4 px-4 rounded-none bg-red-500/10 text-xs sm:text-sm text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
                  <span>{searchError}</span>
                </div>
                {isQuotaBlocked && !hasProJobAccess && onRequestUpgradePlan && (
                  <button
                    type="button"
                    onClick={() => onRequestUpgradePlan('pro')}
                    className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-none bg-amber-400 hover:bg-amber-300 text-black text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Crown size={14} />
                    <span>Passer au Plan Pro</span>
                  </button>
                )}
              </div>
            )}

            {!isSearching && !searchResult && !searchError && (
              <div className="py-12 border-t border-white/[0.08] text-center space-y-2">
                <MapPin size={22} className="mx-auto text-slate-400" />
                <h3 className="text-sm font-semibold text-white">
                  Prêt pour une recherche en direct au Cameroun
                </h3>
                <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
                  {activeTab === 'leads'
                    ? 'Saisissez votre produit, prix en FCFA et votre ville/quartier pour découvrir des acheteurs, entreprises et communautés actives sur les réseaux.'
                    : 'Cliquez sur Rechercher pour explorer des offres réelles adaptées à votre profil, consulter les fiches employeurs et préparer votre candidature.'}
                </p>
              </div>
            )}

            {!isSearching && searchResult && (
              <OpportunityRadarCard
                payload={searchResult}
                onDispatchPrompt={onSendPromptToChat}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
