import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  fetchUserChatsForFounder,
  handleFirestoreError,
  OperationType,
  sanitizeForFirestore,
  updateUserModerationAsFounder,
} from '../firebase';
import type { ModerationStatus, UserPlan } from '../types';

export const FOUNDER_EMAIL = 'ronysite4@gmail.com';

export function isFounderIdentity(email?: string | null): boolean {
  return String(email || '').toLowerCase().trim() === FOUNDER_EMAIL;
}

export interface FounderActionItem {
  type:
    | 'activate_plan'
    | 'deactivate_plan'
    | 'approve_request'
    | 'reject_request'
    | 'delete_request'
    | 'moderate_user'
    | 'delete_user_profile'
    | 'open_admin_dashboard';
  email?: string;
  uid?: string;
  plan?: 'plus' | 'pro' | 'ultra' | 'free';
  requestId?: string;
  fullName?: string;
  phone?: string;
  status?: ModerationStatus;
  reason?: string;
  label?: string;
}

export interface FounderActionPayload {
  summary?: string;
  actions?: FounderActionItem[];
  // Also allow single top-level action shape
  type?: FounderActionItem['type'];
  email?: string;
  uid?: string;
  plan?: FounderActionItem['plan'];
  requestId?: string;
  fullName?: string;
  phone?: string;
  status?: ModerationStatus;
  reason?: string;
}

const PLAN_PRIORITY: Record<UserPlan, number> = {
  free: 0,
  plus: 1,
  pro: 2,
  ultra: 3,
};

function formatDateShort(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return 'Inconnue';
  try {
    return new Date(ms).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(ms);
  }
}

export async function gatherFounderDatabaseContext(
  prompt: string,
  userEmail?: string | null
): Promise<string | undefined> {
  if (!isFounderIdentity(userEmail) || !isFounderIdentity(auth.currentUser?.email)) {
    return undefined;
  }

  try {
    const [usersSnap, proSnap, reqSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'pro_users'), limit(200))),
      getDocs(query(collection(db, 'subscription_requests'), limit(150))),
    ]);

    const proByEmail = new Map<
      string,
      { plan: 'plus' | 'pro' | 'ultra'; status: string; activatedAt?: number; fullName?: string; phone?: string }
    >();

    proSnap.forEach((d) => {
      const data = d.data() as any;
      const emailKey = String(data?.email || d.id || '').toLowerCase().trim();
      if (!emailKey) return;
      const plan =
        data?.plan === 'plus' || data?.plan === 'ultra' ? data.plan : 'pro';
      proByEmail.set(emailKey, {
        plan,
        status: String(data?.status || 'inactive'),
        activatedAt: typeof data?.activatedAt === 'number' ? data.activatedAt : undefined,
        fullName: data?.fullName ? String(data.fullName) : undefined,
        phone: data?.phone ? String(data.phone) : undefined,
      });
    });

    interface UserRow {
      uid: string;
      email: string;
      displayName: string;
      plan: UserPlan;
      moderationStatus: ModerationStatus;
      moderationReason?: string;
      workspaceLinked: boolean;
      lastLoginMs?: number;
    }

    const users: UserRow[] = [];
    usersSnap.forEach((d) => {
      const data = d.data() as any;
      const email = String(data?.email || '').toLowerCase().trim();
      if (!email) return;

      const rawLastLogin = data?.lastLogin;
      const lastLoginMs =
        typeof rawLastLogin?.toMillis === 'function'
          ? rawLastLogin.toMillis()
          : typeof rawLastLogin === 'number'
            ? rawLastLogin
            : undefined;

      const proEntry = proByEmail.get(email);
      const isActivePro = proEntry?.status === 'active';
      let effectivePlan: UserPlan = isFounderIdentity(email)
        ? 'ultra'
        : isActivePro
          ? proEntry!.plan
          : 'free';

      // Respect user doc plan only if higher than free when synced
      const docPlan = data?.plan;
      if (
        (docPlan === 'plus' || docPlan === 'pro' || docPlan === 'ultra') &&
        PLAN_PRIORITY[docPlan] > PLAN_PRIORITY[effectivePlan] &&
        isActivePro
      ) {
        effectivePlan = docPlan;
      }

      const rawMod = data?.moderationStatus;
      const moderationStatus: ModerationStatus =
        rawMod === 'warned' || rawMod === 'suspended' ? rawMod : 'active';

      users.push({
        uid: d.id,
        email,
        displayName: String(data?.displayName || 'Sans nom'),
        plan: effectivePlan,
        moderationStatus,
        moderationReason: data?.moderationReason ? String(data.moderationReason) : undefined,
        workspaceLinked: data?.workspaceLinked === true,
        lastLoginMs,
      });
    });

    users.sort((a, b) => (b.lastLoginMs || 0) - (a.lastLoginMs || 0));

    const requests: Array<{
      id: string;
      fullName: string;
      email: string;
      phone: string;
      plan: string;
      amountFcfa?: number;
      paymentMethod?: string;
      status: string;
      createdAt?: number;
    }> = [];

    reqSnap.forEach((d) => {
      const data = d.data() as any;
      requests.push({
        id: d.id,
        fullName: String(data?.fullName || ''),
        email: String(data?.email || ''),
        phone: String(data?.phone || ''),
        plan: String(data?.plan || 'pro'),
        amountFcfa: typeof data?.amountFcfa === 'number' ? data.amountFcfa : undefined,
        paymentMethod: data?.paymentMethod ? String(data.paymentMethod) : undefined,
        status: String(data?.status || 'pending'),
        createdAt: typeof data?.createdAt === 'number' ? data.createdAt : undefined,
      });
    });

    requests.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const counts = {
      total: users.length,
      free: users.filter((u) => u.plan === 'free').length,
      plus: users.filter((u) => u.plan === 'plus').length,
      pro: users.filter((u) => u.plan === 'pro').length,
      ultra: users.filter((u) => u.plan === 'ultra').length,
      warned: users.filter((u) => u.moderationStatus === 'warned').length,
      suspended: users.filter((u) => u.moderationStatus === 'suspended').length,
      workspaceLinked: users.filter((u) => u.workspaceLinked).length,
      pendingRequests: requests.filter((r) => r.status === 'pending').length,
      approvedRequests: requests.filter((r) => r.status === 'approved').length,
      approvedRevenueFcfa: requests
        .filter((r) => r.status === 'approved')
        .reduce((acc, r) => acc + (r.amountFcfa || 0), 0),
    };

    const userLines = users
      .map(
        (u, idx) =>
          `${idx + 1}. uid=${u.uid} | email=${u.email} | nom="${u.displayName}" | plan=${u.plan.toUpperCase()} | statut=${u.moderationStatus}${u.moderationReason ? ` (${u.moderationReason})` : ''} | workspace=${u.workspaceLinked ? 'oui' : 'non'} | derniere_connexion=${formatDateShort(u.lastLoginMs)}`
      )
      .join('\n');

    const reqLines = requests
      .slice(0, 60)
      .map(
        (r, idx) =>
          `${idx + 1}. requestId=${r.id} | email=${r.email} | nom="${r.fullName}" | tel=${r.phone} | plan=${r.plan.toUpperCase()} | montant=${r.amountFcfa ?? '?'} FCFA | methode=${r.paymentMethod || 'n/a'} | statut=${r.status} | date=${formatDateShort(r.createdAt)}`
      )
      .join('\n');

    // Optional on-demand chat inspection when founder asks about conversations of a specific user
    let chatInspectionText = '';
    const wantsChatInspection =
      /(chat|conversation|discussion|historique|message|ecrit|écrit|demandé|demande)/i.test(prompt);
    if (wantsChatInspection) {
      const loweredPrompt = prompt.toLowerCase();
      const matchedUser = users.find(
        (u) =>
          !isFounderIdentity(u.email) &&
          (loweredPrompt.includes(u.email) ||
            (u.displayName !== 'Sans nom' &&
              u.displayName.length >= 3 &&
              loweredPrompt.includes(u.displayName.toLowerCase())))
      );
      if (matchedUser) {
        try {
          const userChats = await fetchUserChatsForFounder(matchedUser.uid);
          const chatSummaries = userChats.slice(0, 10).map((c, idx) => {
            const lastMsg = c.messages?.[c.messages.length - 1];
            const preview = String(lastMsg?.content || '').slice(0, 140).replace(/\s+/g, ' ');
            return `  - [${idx + 1}] "${c.title || 'Sans titre'}" (${c.messages?.length || 0} messages, maj: ${formatDateShort(c.updatedAt || c.createdAt)})${preview ? ` -> Dernier: "${preview}"` : ''}`;
          });
          chatInspectionText = `\n[INSPECTION DISCUSSIONS DE ${matchedUser.email} (${userChats.length} discussions)]\n${chatSummaries.join('\n') || 'Aucune discussion enregistrée.'}`;
        } catch {
          // Non-fatal
        }
      }
    }

    return `[BASE DE DONNÉES FIRESTORE EN TEMPS RÉEL — ACCÈS FONDATEUR AUTORISÉ]
Horodatage snapshot : ${formatDateShort(Date.now())}
Statistiques globales :
- Utilisateurs inscrits : ${counts.total}
- Répartition des plans : FREE=${counts.free} | PLUS=${counts.plus} | PRO=${counts.pro} | ULTRA=${counts.ultra}
- Modération : Avertis=${counts.warned} | Suspendus=${counts.suspended}
- Google Workspace lié : ${counts.workspaceLinked}
- Demandes d'abonnement : En attente=${counts.pendingRequests} | Approuvées=${counts.approvedRequests} | Revenu approuvé=${counts.approvedRevenueFcfa.toLocaleString('fr-FR')} FCFA

Liste complète des utilisateurs (${users.length}) :
${userLines || 'Aucun utilisateur enregistré.'}

Demandes d'abonnement récentes (${requests.length}) :
${reqLines || 'Aucune demande enregistrée.'}${chatInspectionText}`;
  } catch (err) {
    console.warn('[FounderDB] Failed to gather Firestore context:', err);
    return undefined;
  }
}

async function resolveUidByEmail(email: string): Promise<string | null> {
  const normalized = email.toLowerCase().trim();
  if (!normalized) return null;
  try {
    const q = query(collection(db, 'users'), where('email', '==', normalized), limit(1));
    const snap = await getDocs(q);
    if (!snap.empty) return snap.docs[0].id;

    // Fallback case-insensitive bounded scan if stored email had mixed case
    const allSnap = await getDocs(query(collection(db, 'users'), limit(200)));
    for (const d of allSnap.docs) {
      const e = String(d.data()?.email || '').toLowerCase().trim();
      if (e === normalized) return d.id;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
    return null;
  }
}

export async function executeFounderActionItem(
  action: FounderActionItem,
  founderEmail?: string | null
): Promise<{ ok: boolean; message: string }> {
  if (!isFounderIdentity(founderEmail) || !isFounderIdentity(auth.currentUser?.email)) {
    throw new Error('Action réservée exclusivement au Créateur Tchoumi Vitrice (ronysite4@gmail.com).');
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  switch (action.type) {
    case 'open_admin_dashboard': {
      window.dispatchEvent(new CustomEvent('tchoumi-open-founder-dashboard'));
      return {
        ok: true,
        message: 'Panneau Administration Fondateur ouvert.',
      };
    }

    case 'activate_plan': {
      const targetEmail = String(action.email || '').toLowerCase().trim();
      if (!emailRegex.test(targetEmail)) {
        throw new Error(`Adresse e-mail invalide : "${action.email || ''}".`);
      }
      if (action.plan === 'free') {
        return executeFounderActionItem({ type: 'deactivate_plan', email: targetEmail }, founderEmail);
      }
      const plan: 'plus' | 'pro' | 'ultra' =
        action.plan === 'plus' || action.plan === 'ultra' ? action.plan : 'pro';
      try {
        await setDoc(
          doc(db, 'pro_users', targetEmail),
          sanitizeForFirestore({
            email: targetEmail,
            status: 'active',
            plan,
            activatedAt: Date.now(),
            activatedBy: FOUNDER_EMAIL,
            ...(action.fullName ? { fullName: String(action.fullName).slice(0, 120) } : {}),
            ...(action.phone ? { phone: String(action.phone).slice(0, 40) } : {}),
          }),
          { merge: true }
        );
        if (action.requestId) {
          await setDoc(
            doc(db, 'subscription_requests', String(action.requestId)),
            sanitizeForFirestore({
              status: 'approved',
              plan,
              processedAt: Date.now(),
            }),
            { merge: true }
          );
        }
        return {
          ok: true,
          message: `Plan ${plan.toUpperCase()} activé pour ${targetEmail}.`,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `pro_users/${targetEmail}`);
        return { ok: false, message: 'Échec de mise à jour Firestore.' };
      }
    }

    case 'deactivate_plan': {
      const targetEmail = String(action.email || '').toLowerCase().trim();
      if (!emailRegex.test(targetEmail)) {
        throw new Error(`Adresse e-mail invalide : "${action.email || ''}".`);
      }
      if (isFounderIdentity(targetEmail)) {
        return { ok: false, message: 'Le compte Fondateur reste toujours en plan ULTRA.' };
      }
      try {
        await setDoc(
          doc(db, 'pro_users', targetEmail),
          sanitizeForFirestore({
            email: targetEmail,
            status: 'inactive',
            deactivatedAt: Date.now(),
          }),
          { merge: true }
        );
        return {
          ok: true,
          message: `Abonnement payant désactivé (retour au plan FREE) pour ${targetEmail}.`,
        };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `pro_users/${targetEmail}`);
        return { ok: false, message: 'Échec de désactivation Firestore.' };
      }
    }

    case 'approve_request': {
      const reqId = String(action.requestId || '').trim();
      if (!reqId) {
        throw new Error('Identifiant de demande manquant.');
      }
      const plan: 'plus' | 'pro' | 'ultra' =
        action.plan === 'plus' || action.plan === 'ultra' ? action.plan : 'pro';
      try {
        await setDoc(
          doc(db, 'subscription_requests', reqId),
          sanitizeForFirestore({
            status: 'approved',
            plan,
            processedAt: Date.now(),
          }),
          { merge: true }
        );
        if (action.email && emailRegex.test(action.email.trim())) {
          const email = action.email.toLowerCase().trim();
          await setDoc(
            doc(db, 'pro_users', email),
            sanitizeForFirestore({
              email,
              status: 'active',
              plan,
              activatedAt: Date.now(),
              activatedBy: FOUNDER_EMAIL,
            }),
            { merge: true }
          );
          return {
            ok: true,
            message: `Demande ${reqId} approuvée et plan ${plan.toUpperCase()} activé pour ${email}.`,
          };
        }
        return { ok: true, message: `Demande ${reqId} marquée comme approuvée.` };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `subscription_requests/${reqId}`);
        return { ok: false, message: 'Échec d’approbation.' };
      }
    }

    case 'reject_request': {
      const reqId = String(action.requestId || '').trim();
      if (!reqId) throw new Error('Identifiant de demande manquant.');
      try {
        await setDoc(
          doc(db, 'subscription_requests', reqId),
          sanitizeForFirestore({
            status: 'rejected',
            processedAt: Date.now(),
          }),
          { merge: true }
        );
        return { ok: true, message: `Demande ${reqId} refusée.` };
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `subscription_requests/${reqId}`);
        return { ok: false, message: 'Échec du refus.' };
      }
    }

    case 'delete_request': {
      const reqId = String(action.requestId || '').trim();
      if (!reqId) throw new Error('Identifiant de demande manquant.');
      try {
        await deleteDoc(doc(db, 'subscription_requests', reqId));
        return { ok: true, message: `Demande ${reqId} supprimée.` };
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `subscription_requests/${reqId}`);
        return { ok: false, message: 'Échec de suppression.' };
      }
    }

    case 'moderate_user': {
      const targetEmail = String(action.email || '').toLowerCase().trim();
      if (targetEmail && isFounderIdentity(targetEmail)) {
        return { ok: false, message: 'Impossible de suspendre ou restreindre le compte du Créateur.' };
      }
      const targetUid = action.uid || (targetEmail ? await resolveUidByEmail(targetEmail) : null);
      if (!targetUid) {
        throw new Error(`Utilisateur introuvable dans Firestore (${targetEmail || action.uid || 'inconnu'}).`);
      }
      const nextStatus: ModerationStatus =
        action.status === 'warned' || action.status === 'suspended' ? action.status : 'active';
      const reason = String(action.reason || 'Action décidée par le Fondateur via Tchoumi IA').slice(0, 500);
      await updateUserModerationAsFounder(targetUid, nextStatus, reason, FOUNDER_EMAIL);
      const label =
        nextStatus === 'suspended'
          ? 'suspendu'
          : nextStatus === 'warned'
            ? 'averti'
            : 'réactivé';
      return {
        ok: true,
        message: `Compte ${targetEmail || targetUid} ${label}.`,
      };
    }

    case 'delete_user_profile': {
      const targetEmail = String(action.email || '').toLowerCase().trim();
      if (targetEmail && isFounderIdentity(targetEmail)) {
        return { ok: false, message: 'Impossible de supprimer le profil du Créateur.' };
      }
      const targetUid = action.uid || (targetEmail ? await resolveUidByEmail(targetEmail) : null);
      if (!targetUid) {
        throw new Error(`Profil introuvable (${targetEmail || action.uid || 'inconnu'}).`);
      }
      try {
        await deleteDoc(doc(db, 'users', targetUid));
        return { ok: true, message: `Profil utilisateur ${targetEmail || targetUid} supprimé.` };
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `users/${targetUid}`);
        return { ok: false, message: 'Échec de suppression du profil.' };
      }
    }

    default:
      throw new Error(`Action non reconnue : ${String((action as any).type)}`);
  }
}

export function normalizeFounderActions(raw: any): {
  summary: string;
  actions: FounderActionItem[];
} | null {
  if (!raw || typeof raw !== 'object') return null;
  const actions: FounderActionItem[] = Array.isArray(raw.actions)
    ? raw.actions.filter((a: any) => a && typeof a === 'object' && typeof a.type === 'string')
    : typeof raw.type === 'string'
      ? [raw as FounderActionItem]
      : [];

  if (actions.length === 0) return null;
  return {
    summary: typeof raw.summary === 'string' ? raw.summary : 'Exécution des commandes Fondateur',
    actions,
  };
}
