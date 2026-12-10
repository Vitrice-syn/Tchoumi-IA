import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Loader2,
  AlertCircle,
  MessageSquare,
  ExternalLink,
  Lock,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { doc, setDoc } from 'firebase/firestore';
import { db, sanitizeForFirestore } from '../firebase';
import { ActiveSubscriptionProof, Language, UserPlan } from '../types';
import { TCHOUMI_PLANS, getPlanById } from '../lib/models';
import {
  getCountryByIso,
  getSortedCountries,
  validatePhoneForCountry,
} from '../lib/countries';
import {
  PendingChariowCheckout,
  clearPendingChariowCheckout,
  createChariowCheckout,
  getPendingChariowCheckout,
  savePendingChariowCheckout,
  verifyChariowCheckout,
} from '../lib/payments';
import { cn } from '../lib/utils';

interface SubscriptionRequestModalProps {
  isOpen: boolean;
  initialPlan: UserPlan;
  language: Language;
  isLoggedIn: boolean;
  userEmail?: string | null;
  userDisplayName?: string | null;
  userUid?: string | null;
  onLogin?: () => void;
  onActivated?: (plan: 'plus' | 'pro' | 'ultra', proof: ActiveSubscriptionProof) => void;
  onClose: () => void;
}

const PAID_PLANS = TCHOUMI_PLANS.filter((p) => p.id !== 'free') as Array<
  (typeof TCHOUMI_PLANS)[number] & { id: 'plus' | 'pro' | 'ultra' }
>;

export const SubscriptionRequestModal: React.FC<SubscriptionRequestModalProps> = ({
  isOpen,
  initialPlan,
  language,
  isLoggedIn,
  userEmail,
  userDisplayName,
  userUid,
  onLogin,
  onActivated,
  onClose,
}) => {
  const isFr = language === 'fr';

  const normalizedInitial: 'plus' | 'pro' | 'ultra' =
    initialPlan === 'plus' || initialPlan === 'pro' || initialPlan === 'ultra'
      ? initialPlan
      : 'pro';

  const [selectedPlan, setSelectedPlan] = useState<'plus' | 'pro' | 'ultra'>(normalizedInitial);
  const [fullName, setFullName] = useState(userDisplayName || '');
  const [selectedCountryIso, setSelectedCountryIso] = useState('CM');
  const [phone, setPhone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [pendingCheckout, setPendingCheckout] = useState<PendingChariowCheckout | null>(null);
  const [verifiedSuccessPlan, setVerifiedSuccessPlan] = useState<'plus' | 'pro' | 'ultra' | null>(
    null
  );

  const verifiedEmail = (userEmail || '').toLowerCase().trim();
  const sortedCountries = getSortedCountries(language);
  const selectedCountry = getCountryByIso(selectedCountryIso);

  useEffect(() => {
    if (isOpen) {
      setSelectedPlan(normalizedInitial);
      setFullName((prev) => prev || userDisplayName || '');
      setFormError(null);
      setCheckoutUrl(null);
      setVerifiedSuccessPlan(null);
      setPendingCheckout(getPendingChariowCheckout());
    }
  }, [isOpen, normalizedInitial, userDisplayName, userEmail]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const activePlanDef = getPlanById(selectedPlan);
  const priceLabel = activePlanDef.priceLabel[language];

  const handleVerifyPendingPayment = async (targetCheckout?: PendingChariowCheckout | null) => {
    const pending = targetCheckout || pendingCheckout || getPendingChariowCheckout();
    if (!pending?.checkoutToken) return;
    setFormError(null);
    setIsVerifyingPayment(true);
    try {
      const result = await verifyChariowCheckout(pending.checkoutToken, pending.saleId);
      if (result.verified && result.subscriptionProof) {
        try {
          await setDoc(
            doc(db, 'subscription_requests', pending.requestId),
            { chariowStatus: 'paid', processedAt: Date.now() },
            { merge: true }
          );
        } catch {
          // ignore if request wasn't stored
        }
        clearPendingChariowCheckout();
        setPendingCheckout(null);
        setCheckoutUrl(null);
        setVerifiedSuccessPlan(result.subscriptionProof.plan);
        onActivated?.(result.subscriptionProof.plan, result.subscriptionProof);
      } else {
        setFormError(
          isFr
            ? `Paiement en attente (statut actuel : ${result.status || 'pending'}). Finalisez le règlement sur la page de paiement puis cliquez de nouveau sur Vérifier.`
            : `Payment still pending (status: ${result.status || 'pending'}). Complete payment on the checkout page and click Verify again.`
        );
      }
    } catch (err: any) {
      setFormError(
        err?.message ||
          (isFr
            ? 'Impossible de vérifier le paiement pour le moment.'
            : 'Unable to verify payment right now.')
      );
    } finally {
      setIsVerifyingPayment(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!isLoggedIn || !verifiedEmail || !userUid) {
      setFormError(
        isFr
          ? 'Vous devez être connecté avec votre compte Google Gmail avant de souscrire.'
          : 'You must sign in with your Google Gmail account before subscribing.'
      );
      return;
    }

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setFormError(
        isFr ? 'Veuillez saisir votre nom complet.' : 'Please enter your full name.'
      );
      return;
    }

    const phoneValidation = validatePhoneForCountry(phone, selectedCountry, language);
    if (!phoneValidation.valid) {
      setFormError(
        phoneValidation.error ||
          (isFr
            ? 'Veuillez saisir un numéro valide correspondant au pays sélectionné.'
            : 'Please enter a valid phone number matching the selected country.')
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const session = await createChariowCheckout({
        plan: selectedPlan,
        fullName: trimmedName,
        phone: phoneValidation.e164,
        countryCode: selectedCountry.iso,
      });

      if (session.immediateCompleted && session.subscriptionProof) {
        clearPendingChariowCheckout();
        setPendingCheckout(null);
        setCheckoutUrl(null);
        setVerifiedSuccessPlan(session.subscriptionProof.plan);
        onActivated?.(session.subscriptionProof.plan, session.subscriptionProof);
        return;
      }

      if (!session.checkoutUrl || !session.checkoutToken) {
        throw new Error(
          isFr
            ? 'Lien de paiement introuvable.'
            : 'Payment checkout URL missing.'
        );
      }

      const pendingObj: PendingChariowCheckout = {
        checkoutToken: session.checkoutToken,
        saleId: session.saleId,
        requestId: session.requestId,
        plan: selectedPlan,
        email: verifiedEmail,
        fullName: trimmedName,
        phone: phoneValidation.e164,
        amountFcfa: session.amountFcfa,
        createdAt: Date.now(),
      };
      savePendingChariowCheckout(pendingObj);
      setPendingCheckout(pendingObj);
      setCheckoutUrl(session.checkoutUrl);

      try {
        const payload = sanitizeForFirestore({
          id: session.requestId,
          fullName: trimmedName.slice(0, 120),
          email: verifiedEmail.slice(0, 160),
          phone: phoneValidation.e164.slice(0, 40),
          paymentMethod: 'chariow' as const,
          plan: selectedPlan,
          priceLabel,
          amountFcfa: session.amountFcfa,
          chariowSaleId: session.saleId.slice(0, 120),
          chariowStatus: 'pending' as const,
          status: 'pending' as const,
          uid: userUid,
          createdAt: Date.now(),
        });
        await setDoc(doc(db, 'subscription_requests', session.requestId), payload);
      } catch (fsErr) {
        console.warn('Could not log checkout request to Firestore:', fsErr);
      }

      try {
        if (window.top && window.top !== window.self) {
          window.top.location.assign(session.checkoutUrl);
        } else {
          window.location.assign(session.checkoutUrl);
        }
      } catch {
        // If sandbox blocks top-level navigation, user gets the direct link button below
      }
    } catch (err: any) {
      console.error('Failed to process subscription:', err);
      const msg = String(err?.message || err || '');
      setFormError(
        msg ||
          (isFr
            ? "Une erreur est survenue lors de l'initialisation du paiement. Veuillez réessayer."
            : 'An error occurred while starting payment. Please try again.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const whatsappSummary = isFr
    ? `Bonjour M. Tchoumi Chilic Vitrice,\n\nJe souhaite souscrire à un abonnement sur Tchoumi IA :\n- Nom : ${fullName.trim() || 'Client'}\n- Compte Google à activer : ${verifiedEmail || 'Non connecté'}\n- Pays : ${selectedCountry.nameFr} (${selectedCountry.dial})\n- Téléphone : ${phone.trim() || 'Non précisé'}\n- Formule : ${activePlanDef.name} (${priceLabel})\n\nMerci.`
    : `Hello Mr. Tchoumi Chilic Vitrice,\n\nI would like to subscribe to Tchoumi AI:\n- Name: ${fullName.trim() || 'Client'}\n- Google account email to activate: ${verifiedEmail || 'Not signed in'}\n- Country: ${selectedCountry.nameEn} (${selectedCountry.dial})\n- Phone: ${phone.trim() || 'Not specified'}\n- Plan: ${activePlanDef.name} (${priceLabel})\n\nThank you.`;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 bg-[#090a0e] text-neutral-100 overflow-y-auto rounded-none"
        >
          {/* Top Navigation Bar */}
          <header className="sticky top-0 z-20 bg-[#090a0e]/95 backdrop-blur-sm border-b border-white/10 rounded-none">
            <div className="max-w-5xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-sm min-w-0">
                <span className="font-semibold text-white whitespace-nowrap shrink-0">
                  Tchoumi IA
                </span>
                <span className="text-neutral-600" aria-hidden="true">
                  /
                </span>
                <span className="text-neutral-400 truncate">
                  {isFr ? 'Paiement & Abonnement' : 'Payment & Subscription'}
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-2 px-4 py-2 border border-white/15 bg-transparent hover:bg-white/[0.06] text-xs font-medium text-neutral-200 transition-colors cursor-pointer rounded-none whitespace-nowrap shrink-0"
              >
                <ArrowLeft size={14} />
                <span>{isFr ? 'Retour' : 'Back'}</span>
              </button>
            </div>
          </header>

          {/* Main Full-Page Container */}
          <main className="max-w-5xl mx-auto px-5 sm:px-8 py-8 sm:py-12">
            {/* Page Heading */}
            <div className="border-b border-white/10 pb-6 mb-8">
              <p className="text-xs text-neutral-400 mb-2">
                {isFr
                  ? 'Facturation mensuelle · Activation liée à votre compte Google Gmail'
                  : 'Monthly billing · Activated directly on your Google Gmail account'}
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                {isFr ? 'Souscrire au' : 'Subscribe to'} {activePlanDef.name}
              </h1>
              <p className="text-sm text-neutral-400 mt-2 max-w-2xl leading-relaxed">
                {isFr
                  ? 'Payez en ligne en toute sécurité (Mobile Money & Carte bancaire) pour activer votre formule instantanément sur votre adresse Gmail.'
                  : 'Pay securely online (Mobile Money & Bank Card) to activate your plan automatically on your Gmail account.'}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
              {/* Left Column: Auth Gate, Payment Checkout, or Confirmation */}
              <div className="lg:col-span-7">
                {!isLoggedIn || !verifiedEmail ? (
                  <div className="border border-white/15 bg-[#0f1117] p-6 sm:p-8 space-y-6 rounded-none">
                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 border border-white/15 bg-white/[0.04] flex items-center justify-center shrink-0 rounded-none">
                        <Lock size={18} className="text-white" />
                      </div>
                      <div className="space-y-1.5">
                        <h2 className="text-lg font-semibold text-white">
                          {isFr
                            ? 'Connexion Google requise pour souscrire'
                            : 'Google Sign-In required to subscribe'}
                        </h2>
                        <p className="text-sm text-neutral-400 leading-relaxed">
                          {isFr
                            ? "Pour garantir que votre abonnement soit automatiquement activé sur le bon compte après paiement, vous devez d'abord vous connecter avec votre adresse Gmail."
                            : 'To ensure your subscription activates automatically on the right account after payment, please sign in with your Gmail address first.'}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-white/10 pt-5 flex flex-col sm:flex-row gap-3">
                      <button
                        type="button"
                        onClick={() => onLogin?.()}
                        className="flex-1 py-3 px-5 bg-white hover:bg-neutral-200 text-black font-semibold text-sm flex items-center justify-center gap-3 transition-colors cursor-pointer rounded-none"
                      >
                        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          />
                        </svg>
                        <span>
                          {isFr ? 'Se connecter avec Google (Gmail)' : 'Sign in with Google (Gmail)'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="py-3 px-5 border border-white/15 bg-transparent hover:bg-white/[0.06] text-neutral-300 text-sm font-medium transition-colors cursor-pointer rounded-none"
                      >
                        {isFr ? 'Annuler' : 'Cancel'}
                      </button>
                    </div>
                  </div>
                ) : verifiedSuccessPlan ? (
                  <div className="space-y-6">
                    <div className="p-6 border border-emerald-500/40 bg-emerald-500/[0.08] space-y-3 rounded-none">
                      <div className="flex items-center gap-3">
                        <CheckCircle2 size={22} className="text-emerald-400 shrink-0" />
                        <h2 className="text-lg font-semibold text-white">
                          {isFr
                            ? `Paiement confirmé · ${getPlanById(verifiedSuccessPlan).name} activé`
                            : `Payment confirmed · ${getPlanById(verifiedSuccessPlan).name} active`}
                        </h2>
                      </div>
                      <p className="text-sm text-neutral-300 leading-relaxed">
                        {isFr
                          ? `Votre paiement a été vérifié et votre forfait activé pour 31 jours sur le compte :`
                          : `Your payment has been verified and activated for 31 days on account:`}
                      </p>
                      <p className="font-mono text-sm text-emerald-300 font-medium">
                        {verifiedEmail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      className="py-3 px-6 bg-white hover:bg-neutral-200 text-black text-sm font-semibold transition-colors cursor-pointer rounded-none"
                    >
                      {isFr ? 'Commencer à utiliser mon forfait' : 'Start using my plan'}
                    </button>
                  </div>
                ) : checkoutUrl ? (
                  <div className="border border-white/15 bg-[#0f1117] p-6 sm:p-8 space-y-6 rounded-none">
                    <div className="space-y-2">
                      <p className="text-xs font-mono text-emerald-400">
                        {isFr ? 'PAIEMENT SÉCURISÉ' : 'SECURE CHECKOUT'} ·{' '}
                        {activePlanDef.priceFcfa.toLocaleString('fr-FR')} FCFA
                      </p>
                      <h2 className="text-lg font-semibold text-white">
                        {isFr
                          ? 'Finaliser votre paiement en ligne'
                          : 'Complete your online payment'}
                      </h2>
                      <p className="text-sm text-neutral-400 leading-relaxed">
                        {isFr
                          ? `Votre session de paiement sécurisée est prête pour le compte ${verifiedEmail}. Cliquez ci-dessous pour régler par Mobile Money ou Carte bancaire, puis revenez vérifier l'activation.`
                          : `Your secure checkout session is ready for ${verifiedEmail}. Click below to pay via Mobile Money or Bank Card, then return to verify activation.`}
                      </p>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3">
                      <a
                        href={checkoutUrl}
                        target="_top"
                        rel="noopener noreferrer"
                        className="flex-1 py-3 px-5 bg-white hover:bg-neutral-200 text-black font-semibold text-sm flex items-center justify-center gap-2 transition-colors rounded-none"
                      >
                        <span>
                          {isFr ? 'Ouvrir la page de paiement' : 'Open payment page'}
                        </span>
                        <ExternalLink size={15} />
                      </a>
                      <button
                        type="button"
                        disabled={isVerifyingPayment}
                        onClick={() => handleVerifyPendingPayment()}
                        className="py-3 px-5 border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer rounded-none"
                      >
                        {isVerifyingPayment ? (
                          <Loader2 size={15} className="animate-spin" />
                        ) : (
                          <RefreshCw size={15} />
                        )}
                        <span>{isFr ? "J'ai payé, vérifier" : "I've paid, verify"}</span>
                      </button>
                    </div>

                    {formError && (
                      <div className="p-4 border border-red-500/40 bg-red-500/10 text-xs text-red-200 flex items-start gap-2.5 rounded-none">
                        <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-400" />
                        <p className="leading-relaxed">{formError}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-6">
                    {pendingCheckout && pendingCheckout.email === verifiedEmail && (
                      <div className="p-4 border border-amber-500/40 bg-amber-500/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-none">
                        <div className="space-y-0.5 text-xs">
                          <p className="font-semibold text-amber-200">
                            {isFr
                              ? `Paiement en attente (${getPlanById(pendingCheckout.plan).name})`
                              : `Pending payment (${getPlanById(pendingCheckout.plan).name})`}
                          </p>
                          <p className="text-neutral-300">
                            {isFr
                              ? 'Vous avez déjà lancé un paiement ? Vérifiez-le ici.'
                              : 'Already completed payment? Verify it here.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isVerifyingPayment}
                          onClick={() => handleVerifyPendingPayment(pendingCheckout)}
                          className="px-4 py-2 bg-white hover:bg-neutral-200 text-black font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 rounded-none"
                        >
                          {isVerifyingPayment ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <RefreshCw size={13} />
                          )}
                          <span>{isFr ? 'Vérifier mon paiement' : 'Verify payment'}</span>
                        </button>
                      </div>
                    )}

                    {/* Plan Selector */}
                    <div className="space-y-2">
                      <label className="block text-xs font-medium text-neutral-300">
                        {isFr ? 'Formule choisie' : 'Selected plan'}
                      </label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {PAID_PLANS.map((planItem) => {
                          const isSel = selectedPlan === planItem.id;
                          return (
                            <button
                              key={planItem.id}
                              type="button"
                              onClick={() => setSelectedPlan(planItem.id)}
                              className={cn(
                                'p-3.5 border text-left transition-colors cursor-pointer rounded-none',
                                isSel
                                  ? 'bg-white/[0.08] border-white text-white'
                                  : 'bg-[#0f1117] border-white/12 text-neutral-400 hover:border-white/30 hover:text-neutral-200'
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold">
                                  {planItem.name.replace('Plan ', '')}
                                </span>
                                {isSel && <Check size={14} className="text-white shrink-0" />}
                              </div>
                              <div className="text-xs text-neutral-300 mt-1 tabular-nums">
                                {planItem.priceLabel[language]}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Locked Google Account Email */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="sub-email"
                        className="block text-xs font-medium text-neutral-300"
                      >
                        {isFr
                          ? 'Compte Google Gmail à activer (verrouillé)'
                          : 'Google Gmail account to activate (verified)'}
                      </label>
                      <div className="flex items-center gap-2 px-3.5 py-2.5 bg-[#0f1117] border border-emerald-500/35 rounded-none">
                        <ShieldCheck size={15} className="text-emerald-400 shrink-0" />
                        <input
                          id="sub-email"
                          type="email"
                          readOnly
                          value={verifiedEmail}
                          className="w-full bg-transparent text-sm text-white font-mono outline-none cursor-default"
                        />
                      </div>
                      <p className="text-xs text-neutral-500">
                        {isFr
                          ? "L'abonnement sera activé automatiquement sur cette adresse Gmail après confirmation du paiement."
                          : 'Your subscription will be activated automatically on this Gmail address after payment confirmation.'}
                      </p>
                    </div>

                    {/* Full Name */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="sub-full-name"
                        className="block text-xs font-medium text-neutral-300"
                      >
                        {isFr ? 'Nom complet' : 'Full name'}{' '}
                        <span className="text-red-400">*</span>
                      </label>
                      <input
                        id="sub-full-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={isFr ? 'Ex : Jean Dupont' : 'Ex: John Doe'}
                        className="w-full px-3.5 py-2.5 bg-[#0f1117] border border-white/15 focus:border-white text-sm text-white placeholder-neutral-500 outline-none transition-colors rounded-none"
                      />
                    </div>

                    {/* Country Selector */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="sub-country"
                        className="block text-xs font-medium text-neutral-300"
                      >
                        {isFr ? 'Pays' : 'Country'} <span className="text-red-400">*</span>
                      </label>
                      <select
                        id="sub-country"
                        value={selectedCountryIso}
                        onChange={(e) => {
                          setSelectedCountryIso(e.target.value);
                          setFormError(null);
                        }}
                        className="w-full px-3.5 py-2.5 bg-[#0f1117] border border-white/15 focus:border-white text-sm text-white outline-none transition-colors rounded-none cursor-pointer"
                      >
                        {sortedCountries.map((country) => (
                          <option
                            key={country.iso}
                            value={country.iso}
                            className="bg-[#0f1117] text-white"
                          >
                            {country.flag} {isFr ? country.nameFr : country.nameEn} ({country.dial})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Phone / WhatsApp validated against selected country */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="sub-phone"
                        className="block text-xs font-medium text-neutral-300"
                      >
                        {isFr ? 'Numéro WhatsApp / Téléphone' : 'WhatsApp / Phone number'}{' '}
                        <span className="text-red-400">*</span>
                      </label>
                      <div className="flex items-stretch border border-white/15 focus-within:border-white bg-[#0f1117] transition-colors rounded-none">
                        <span className="inline-flex items-center gap-1.5 px-3 bg-white/[0.04] border-r border-white/15 text-xs font-mono text-neutral-200 whitespace-nowrap shrink-0 select-none">
                          <span>{selectedCountry.flag}</span>
                          <span>{selectedCountry.dial}</span>
                        </span>
                        <input
                          id="sub-phone"
                          type="tel"
                          inputMode="tel"
                          required
                          value={phone}
                          onChange={(e) => {
                            setPhone(e.target.value);
                            if (formError) setFormError(null);
                          }}
                          placeholder={selectedCountry.example}
                          className="w-full px-3.5 py-2.5 bg-transparent text-sm text-white font-mono placeholder-neutral-500 outline-none rounded-none"
                        />
                      </div>
                      <p className="text-[11px] text-neutral-500">
                        {isFr
                          ? `Format attendu pour ${selectedCountry.nameFr} : ${selectedCountry.dial} ${selectedCountry.example}`
                          : `Expected format for ${selectedCountry.nameEn}: ${selectedCountry.dial} ${selectedCountry.example}`}
                      </p>
                    </div>

                    {/* Accepted Payment Methods (Icons only, no selection required) */}
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-neutral-300">
                        {isFr ? 'Moyens de paiement acceptés' : 'Accepted payment methods'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5 p-3 border border-white/12 bg-[#0f1117] rounded-none">
                        {/* Orange Money */}
                        <div
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-white/10 bg-black/30 rounded-none"
                          title="Orange Money"
                        >
                          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <rect width="24" height="24" rx="4" fill="#FF7900" />
                            <path
                              d="M6 12h7l-2.5-2.5M18 12h-7l2.5 2.5"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              fill="none"
                            />
                          </svg>
                          <span className="text-[11px] font-medium text-neutral-200">
                            Orange Money
                          </span>
                        </div>

                        {/* MTN MoMo */}
                        <div
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-white/10 bg-black/30 rounded-none"
                          title="MTN MoMo"
                        >
                          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <rect width="24" height="24" rx="4" fill="#FFCC00" />
                            <text
                              x="12"
                              y="15"
                              textAnchor="middle"
                              fontSize="7.5"
                              fontWeight="800"
                              fill="#003E7E"
                              fontFamily="sans-serif"
                            >
                              MTN
                            </text>
                          </svg>
                          <span className="text-[11px] font-medium text-neutral-200">MTN MoMo</span>
                        </div>

                        {/* Wave */}
                        <div
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-white/10 bg-black/30 rounded-none"
                          title="Wave"
                        >
                          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                            <rect width="24" height="24" rx="4" fill="#1DC8FF" />
                            <path
                              d="M7 14c1.5-4 3.5-5 5-5s3.5 1 5 5"
                              stroke="#0F172A"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              fill="none"
                            />
                            <circle cx="12" cy="14" r="1.5" fill="#0F172A" />
                          </svg>
                          <span className="text-[11px] font-medium text-neutral-200">Wave</span>
                        </div>

                        {/* Visa */}
                        <div
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-white/10 bg-black/30 rounded-none"
                          title="Visa"
                        >
                          <svg className="w-7 h-4 shrink-0" viewBox="0 0 36 20" aria-hidden="true">
                            <rect width="36" height="20" rx="3" fill="#1A1F71" />
                            <text
                              x="18"
                              y="13.5"
                              textAnchor="middle"
                              fontSize="9"
                              fontWeight="800"
                              fontStyle="italic"
                              fill="#FFFFFF"
                              fontFamily="sans-serif"
                            >
                              VISA
                            </text>
                          </svg>
                          <span className="text-[11px] font-medium text-neutral-200">Visa</span>
                        </div>

                        {/* Mastercard */}
                        <div
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-white/10 bg-black/30 rounded-none"
                          title="Mastercard"
                        >
                          <svg className="w-6 h-4 shrink-0" viewBox="0 0 28 18" aria-hidden="true">
                            <circle cx="10" cy="9" r="7" fill="#EB001B" />
                            <circle cx="18" cy="9" r="7" fill="#F79E1B" fillOpacity="0.9" />
                          </svg>
                          <span className="text-[11px] font-medium text-neutral-200">
                            Mastercard
                          </span>
                        </div>
                      </div>
                    </div>

                    {formError && (
                      <div className="p-4 border border-red-500/40 bg-red-500/10 text-xs text-red-200 flex items-start gap-2.5 rounded-none">
                        <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-400" />
                        <div className="space-y-2.5 flex-1">
                          <p className="leading-relaxed">{formError}</p>
                          <a
                            href={`https://wa.me/237677201028?text=${encodeURIComponent(whatsappSummary)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#16a34a] hover:bg-[#15803d] text-white font-medium text-xs transition-colors rounded-none"
                          >
                            <MessageSquare size={13} />
                            <span>{isFr ? 'Envoyer via WhatsApp' : 'Send via WhatsApp'}</span>
                          </a>
                        </div>
                      </div>
                    )}

                    {/* Form Actions */}
                    <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={onClose}
                        className="sm:w-1/3 py-3 px-5 border border-white/15 bg-transparent hover:bg-white/[0.06] text-neutral-300 text-sm font-medium transition-colors cursor-pointer rounded-none"
                      >
                        {isFr ? 'Annuler' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="sm:w-2/3 py-3 px-6 bg-white hover:bg-neutral-200 disabled:opacity-60 text-black font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer rounded-none"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 size={16} className="animate-spin" />
                            <span>
                              {isFr
                                ? 'Ouverture du paiement...'
                                : 'Opening checkout...'}
                            </span>
                          </>
                        ) : (
                          <span>
                            {isFr
                              ? `Payer ${activePlanDef.priceFcfa.toLocaleString('fr-FR')} FCFA maintenant`
                              : `Pay ${activePlanDef.priceFcfa.toLocaleString('en-US')} FCFA now`}
                          </span>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Right Column: Clean Order & Plan Summary */}
              <aside className="lg:col-span-5 border border-white/12 bg-[#0f1117] p-6 space-y-6 rounded-none">
                <div>
                  <p className="text-xs text-neutral-400">
                    {isFr ? 'Récapitulatif de la formule' : 'Plan summary'}
                  </p>
                  <div className="flex items-baseline justify-between gap-4 mt-2">
                    <h2 className="text-lg font-semibold text-white">{activePlanDef.name}</h2>
                    <span className="text-lg font-semibold text-white tabular-nums">
                      {priceLabel}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-400 mt-1">
                    {activePlanDef.monthlyHint[language]}
                  </p>
                </div>

                <div className="border-t border-white/10 pt-5 space-y-2.5">
                  <p className="text-xs font-medium text-neutral-300">
                    {isFr ? 'Avantages exclusifs débloqués' : 'Exclusive perks unlocked'}
                  </p>
                  <ul className="space-y-2">
                    {activePlanDef.features[language].map((feat, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-xs text-neutral-300 leading-relaxed"
                      >
                        <Check size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-white/10 pt-5 space-y-1.5">
                  <p className="text-xs font-medium text-neutral-300">
                    {isFr ? 'Modèles accessibles' : 'Included AI models'}
                  </p>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    {activePlanDef.modelsIncluded.join(' · ')}
                  </p>
                </div>

                <div className="border-t border-white/10 pt-5 space-y-2">
                  <p className="text-xs font-medium text-neutral-300">
                    {isFr ? 'Activation automatique immédiate' : 'Instant automatic activation'}
                  </p>
                  <ol className="space-y-1.5 text-xs text-neutral-400 leading-relaxed">
                    <li>
                      <span className="font-mono text-neutral-300 mr-1.5">01.</span>
                      {isFr
                        ? 'Connectez votre compte Google Gmail.'
                        : 'Sign in with your Google Gmail account.'}
                    </li>
                    <li>
                      <span className="font-mono text-neutral-300 mr-1.5">02.</span>
                      {isFr
                        ? 'Réglez par Mobile Money (OM, MTN, Wave) ou Carte bancaire (Visa / Mastercard).'
                        : 'Pay via Mobile Money or Bank Card (Visa / Mastercard).'}
                    </li>
                    <li>
                      <span className="font-mono text-neutral-300 mr-1.5">03.</span>
                      {isFr
                        ? 'Votre forfait est activé immédiatement sur votre Gmail.'
                        : 'Your plan is activated immediately on your Gmail.'}
                    </li>
                  </ol>
                </div>
              </aside>
            </div>
          </main>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
