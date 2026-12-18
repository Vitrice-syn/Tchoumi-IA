import React, { useState } from 'react';
import {
  Building2,
  ExternalLink,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Send,
  Globe,
  MessageSquare,
  Sparkles,
  FileText,
} from 'lucide-react';
import {
  buildFallbackSearchUrl,
  isValidHttpUrl,
  loadSavedOpportunities,
  OpportunitiesBlockPayload,
  OpportunityItem,
  toggleSaveOpportunity,
} from '../lib/careerRadar';
import { auth } from '../firebase';

interface OpportunityRadarCardProps {
  payload: OpportunitiesBlockPayload;
  onDispatchPrompt?: (prompt: string) => void;
}

function getOrgMonogram(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'CM';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

const ORG_TILE_PALETTES = [
  'from-sky-900/70 to-indigo-950/90 text-sky-200',
  'from-emerald-900/70 to-teal-950/90 text-emerald-200',
  'from-amber-900/60 to-stone-900/90 text-amber-200',
  'from-blue-900/70 to-slate-900/90 text-blue-200',
];

export const OpportunityRadarCard: React.FC<OpportunityRadarCardProps> = ({
  payload,
  onDispatchPrompt,
}) => {
  const uid = auth.currentUser?.uid || null;
  const [filterMode, setFilterMode] = useState<'all' | 'verified'>('all');
  const [expandedEmployerIds, setExpandedEmployerIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Set<string>>(() => {
    const existing = loadSavedOpportunities(uid);
    return new Set(existing.map((o) => o.id));
  });

  const triggerChatPrompt = (prompt: string) => {
    if (onDispatchPrompt) {
      onDispatchPrompt(prompt);
      return;
    }
    window.dispatchEvent(new CustomEvent('tchoumi-inject-prompt', { detail: { prompt } }));
  };

  const toggleEmployer = (id: string) => {
    setExpandedEmployerIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleToggleSave = (item: OpportunityItem) => {
    const result = toggleSaveOpportunity(item, uid);
    setSavedIds(new Set(result.items.map((o) => o.id)));
  };

  const verifiedCount = payload.items.filter(
    (it) => it.isVerifiedCitation && (isValidHttpUrl(it.applyUrl) || isValidHttpUrl(it.actionUrl))
  ).length;

  const visibleItems =
    filterMode === 'verified'
      ? payload.items.filter(
          (it) => it.isVerifiedCitation && (isValidHttpUrl(it.applyUrl) || isValidHttpUrl(it.actionUrl))
        )
      : payload.items;

  const sectionOneTitle =
    payload.mode === 'leads'
      ? '1. Prospects & pistes clients repérés'
      : payload.mode === 'opportunities'
        ? '1. Appels d’offres & opportunités repérées'
        : '1. Offres intéressantes repérées';

  const sectionTwoTitle =
    payload.mode === 'leads'
      ? '2. Entreprises, pages & communautés associées'
      : '2. Employeurs & organisations correspondants';

  // Unique organization profiles for Section 2 (matching the clean company row format)
  const organizations = visibleItems
    .reduce<
      Array<{
        key: string;
        name: string;
        location?: string;
        sector?: string;
        description?: string;
        url: string;
        sourceName?: string;
      }>
    >((acc, item) => {
      const orgName = (item.employerProfile?.name || item.companyOrLead || '').trim();
      if (!orgName) return acc;
      const key = orgName.toLowerCase();
      if (acc.some((o) => o.key === key)) return acc;

      const directOrgUrl = isValidHttpUrl(item.employerProfile?.websiteUrl)
        ? item.employerProfile?.websiteUrl
        : isValidHttpUrl(item.employerProfile?.linkedinUrl)
          ? item.employerProfile?.linkedinUrl
          : isValidHttpUrl(item.actionUrl)
            ? item.actionUrl
            : undefined;

      acc.push({
        key,
        name: orgName,
        location: item.employerProfile?.location || item.location,
        sector: item.employerProfile?.sector || item.contractOrChannel,
        description: item.employerProfile?.description || item.summary,
        url: directOrgUrl || buildFallbackSearchUrl(item),
        sourceName: item.sourceName,
      });
      return acc;
    }, [])
    .slice(0, 6);

  return (
    <section aria-label={sectionOneTitle} className="my-2 not-prose space-y-6 text-slate-100">
      {/* Intro Summary Paragraph */}
      {payload.summary && (
        <p className="text-[14px] sm:text-[15px] text-slate-200 leading-relaxed">
          {payload.summary}
        </p>
      )}

      {/* Section 1 Heading + Subtle Filter */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-white/[0.08]">
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-[15px] sm:text-[17px] font-semibold text-white tracking-tight">
              {sectionOneTitle}
            </h3>
            <p className="text-xs text-slate-400 tabular-nums">
              {payload.zone || 'Cameroun & International'} · {visibleItems.length}{' '}
              {visibleItems.length > 1 ? 'résultats' : 'résultat'}
            </p>
          </div>

          {verifiedCount > 0 && verifiedCount < payload.items.length && (
            <div className="flex items-center gap-3 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === 'all'
                    ? 'text-white font-semibold underline underline-offset-4'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Tous ({payload.items.length})
              </button>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => setFilterMode('verified')}
                className={`transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === 'verified'
                    ? 'text-white font-semibold underline underline-offset-4'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Liens directs ({verifiedCount})
              </button>
            </div>
          )}
        </div>

        {/* Borderless Editorial Results List */}
        <div className="divide-y divide-white/[0.08]">
          {visibleItems.map((item, idx) => {
            const primaryDirectUrl = isValidHttpUrl(item.applyUrl)
              ? item.applyUrl
              : isValidHttpUrl(item.actionUrl)
                ? item.actionUrl
                : undefined;
            const targetUrl = primaryDirectUrl || buildFallbackSearchUrl(item);
            const hasDirectLink = Boolean(primaryDirectUrl);
            const employerOpen = Boolean(expandedEmployerIds[item.id]);
            const isSaved = savedIds.has(item.id);

            const defaultActionPrompt =
              item.nextStepPrompt ||
              (item.mode === 'leads'
                ? `Rédige un message de prospection WhatsApp et LinkedIn personnalisé, chaleureux et convaincant pour approcher "${item.companyOrLead}" (${item.location || payload.zone || 'Cameroun'}) au sujet de mon offre.`
                : `Rédige ma lettre de motivation sur mesure et adapte les points clés de mon CV pour postuler au poste "${item.title}" chez "${item.companyOrLead}" (${item.location || 'Cameroun'}).`);

            const employerWebsite =
              item.employerProfile?.websiteUrl ||
              item.employerProfile?.linkedinUrl ||
              item.employerUrl;

            const bulletPoints = [
              ...(item.summary ? [item.summary] : []),
              ...(item.matchReasons || []),
            ].slice(0, 4);

            return (
              <article key={item.id} className="py-5 first:pt-4 space-y-2.5">
                {/* Title Row + Quiet Status Label */}
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 sm:gap-2">
                  <h4 className="text-[15px] sm:text-base font-semibold text-white leading-snug break-words">
                    <span className="tabular-nums mr-1.5">{idx + 1}.</span>
                    <span>{item.title}</span>
                    {item.companyOrLead &&
                      !item.title.toLowerCase().includes(item.companyOrLead.toLowerCase()) && (
                        <span className="font-medium text-slate-300"> – {item.companyOrLead}</span>
                      )}
                  </h4>

                  <span className="text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
                    {hasDirectLink
                      ? item.mode === 'leads'
                        ? 'Profil vérifié actif'
                        : 'Candidatures ouvertes'
                      : 'Piste ciblée'}
                  </span>
                </div>

                {/* Location & Contract/Channel Subtitle */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-slate-400">
                  {item.location && <span>{item.location}</span>}
                  {item.contractOrChannel && (
                    <>
                      {item.location && <span aria-hidden="true">–</span>}
                      <span>{item.contractOrChannel}</span>
                    </>
                  )}
                  {item.compensationOrBudget && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums text-slate-300">
                        {item.compensationOrBudget}
                      </span>
                    </>
                  )}
                </div>

                {/* Highlight Line */}
                <div className="text-[13px] font-medium text-emerald-400">
                  {item.mode === 'leads'
                    ? 'Forte pertinence commerciale'
                    : 'Bon profil de correspondance'}
                </div>

                {/* Crisp Editorial Bullets */}
                {bulletPoints.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 text-[13.5px] sm:text-[14px] text-slate-200 leading-relaxed">
                    {bulletPoints.map((pt, pIdx) => (
                      <li key={pIdx}>{pt}</li>
                    ))}
                  </ul>
                )}

                {/* Guidance / Approach */}
                {item.recommendedApproach && (
                  <p className="text-[13.5px] text-slate-300 leading-relaxed pt-0.5">
                    {item.recommendedApproach}
                  </p>
                )}

                {/* Dotted Underlined Primary Consultation Link + Inline Subtle Tools */}
                <div className="pt-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-white hover:text-blue-300 underline decoration-dotted decoration-slate-400/80 underline-offset-4 transition-colors"
                    >
                      <span>
                        {item.mode === 'leads'
                          ? hasDirectLink
                            ? 'Consulter le profil et contacter'
                            : 'Rechercher le prospect sur le réseau'
                          : hasDirectLink
                            ? "Consulter l'offre et les modalités"
                            : "Rechercher l'offre en ligne"}
                      </span>
                      <ExternalLink size={12} className="text-slate-400" />
                    </a>

                    {item.sourceName && (
                      <span className="text-xs text-slate-400">{item.sourceName}</span>
                    )}
                  </div>

                  {/* Clean Text Action Bar (no bulky bordered cards) */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
                    {item.employerProfile && (
                      <button
                        type="button"
                        onClick={() => toggleEmployer(item.id)}
                        className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Building2 size={12} />
                        <span>Profil employeur</span>
                        {employerOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => triggerChatPrompt(defaultActionPrompt)}
                      className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {item.mode === 'leads' ? <MessageSquare size={12} /> : <Send size={12} />}
                      <span>
                        {item.mode === 'leads' ? 'Message WhatsApp / DM' : 'Lettre & CV adapté'}
                      </span>
                    </button>

                    {item.mode === 'leads' ? (
                      <button
                        type="button"
                        onClick={() =>
                          triggerChatPrompt(
                            `Crée un flyer publicitaire Canva professionnel adapté à "${item.companyOrLead}" (${item.location || payload.zone || 'Cameroun'}) pour vendre mon produit avec prix en FCFA et bouton d'appel WhatsApp.`
                          )
                        }
                        className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles size={12} />
                        <span>Flyer Promo</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          triggerChatPrompt(
                            `Génère mon CV professionnel complet en Word (.docx) optimisé spécialement pour le poste "${item.title}" chez "${item.companyOrLead}".`
                          )
                        }
                        className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FileText size={12} />
                        <span>CV Word ciblé</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleToggleSave(item)}
                      className={`inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                        isSaved ? 'text-emerald-400 font-medium' : 'hover:text-white'
                      }`}
                    >
                      {isSaved ? <BookmarkCheck size={12} /> : <Bookmark size={12} />}
                      <span>{isSaved ? 'Sauvegardé' : 'Sauvegarder'}</span>
                    </button>
                  </div>
                </div>

                {/* Expandable Borderless Employer Profile Details */}
                {employerOpen && item.employerProfile && (
                  <div className="pt-3 mt-1 border-t border-white/[0.06] space-y-1.5 text-xs text-slate-300">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {item.employerProfile.name}
                      </span>
                      {isValidHttpUrl(employerWebsite) && (
                        <a
                          href={employerWebsite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 underline decoration-dotted underline-offset-4"
                        >
                          <Globe size={11} />
                          <span>Site / Page officielle</span>
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 text-slate-400">
                      {item.employerProfile.sector && <span>{item.employerProfile.sector}</span>}
                      {item.employerProfile.location && (
                        <>
                          {item.employerProfile.sector && <span aria-hidden="true">·</span>}
                          <span>{item.employerProfile.location}</span>
                        </>
                      )}
                      {item.employerProfile.sizeOrType && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.employerProfile.sizeOrType}</span>
                        </>
                      )}
                    </div>
                    {item.employerProfile.description && (
                      <p className="text-slate-300 leading-relaxed">
                        {item.employerProfile.description}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </div>

      {/* Section 2: Organizations & Employer Directory (Borderless Visual List matching Screenshot 5) */}
      {organizations.length > 0 && (
        <div className="pt-2 space-y-3">
          <div className="space-y-1">
            <h3 className="text-[15px] sm:text-[17px] font-semibold text-white tracking-tight">
              {sectionTwoTitle}
            </h3>
            <p className="text-[13px] text-slate-400">
              {payload.mode === 'leads'
                ? 'Ces entreprises et communautés correspondent à votre secteur et peuvent être contactées directement.'
                : 'Ces organisations exercent dans des domaines proches de votre profil et peuvent être consultées directement.'}
            </p>
          </div>

          <div className="divide-y divide-white/[0.08]">
            {organizations.map((org, idx) => (
              <div key={org.key} className="py-3.5 flex items-start sm:items-center gap-3 sm:gap-4">
                <div
                  className={`w-11 h-11 sm:w-14 sm:h-14 rounded-none bg-gradient-to-br ${
                    ORG_TILE_PALETTES[idx % ORG_TILE_PALETTES.length]
                  } flex items-center justify-center font-semibold text-sm sm:text-base tracking-wide shrink-0 select-none`}
                  aria-hidden="true"
                >
                  {getOrgMonogram(org.name)}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <a
                    href={org.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 max-w-full text-sm sm:text-[15px] font-semibold text-white hover:text-blue-300 underline decoration-dotted decoration-slate-400/80 underline-offset-4 transition-colors"
                  >
                    <span className="truncate">{org.name}</span>
                    <ExternalLink size={12} className="text-slate-400 shrink-0" />
                  </a>
                  <p className="text-[13px] text-slate-400 line-clamp-2 leading-relaxed break-words">
                    {[org.location, org.sector].filter(Boolean).join(' – ')}
                    {org.description ? ` · ${org.description}` : ''}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean Sources Footer */}
      {payload.sources && payload.sources.length > 0 && (
        <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
          <div className="text-xs font-medium text-slate-400">
            Sources web vérifiées ({payload.sources.length})
          </div>
          <div className="flex flex-wrap gap-x-4 sm:gap-x-5 gap-y-2">
            {payload.sources.slice(0, 8).map((src, idx) => (
              <a
                key={`${src.url}_${idx}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-slate-300 hover:text-white underline decoration-dotted decoration-slate-500 underline-offset-4 max-w-full sm:max-w-[260px] truncate"
              >
                <Globe size={11} className="shrink-0 text-slate-400" />
                <span className="truncate">
                  {src.title || new URL(src.url).hostname.replace(/^www\./, '')}
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
