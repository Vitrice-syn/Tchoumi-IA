import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, getDocs, collection, query, orderBy, limit, onSnapshot, addDoc, deleteDoc, writeBatch, serverTimestamp, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { Chat, ModerationStatus } from './types';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const googleProvider = new GoogleAuthProvider();

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

// In-memory cache ONLY for Google Workspace OAuth access token (never localStorage/sessionStorage)
let workspaceAccessToken: string | null = null;
let workspaceIsSigningIn = false;

export const getWorkspaceAccessToken = (): string | null => workspaceAccessToken;

export const hasWorkspaceAccessToken = (): boolean => Boolean(workspaceAccessToken);

export const clearWorkspaceAccessToken = (): void => {
  workspaceAccessToken = null;
};

onAuthStateChanged(auth, (firebaseUser) => {
  if (!firebaseUser && !workspaceIsSigningIn) {
    workspaceAccessToken = null;
  }
});

function formatGoogleAuthError(error: any): Error {
  const code = String(error?.code || '');
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      `Ce domaine (${host}) n'est pas encore autorisé dans Firebase Console > Authentication > Paramètres > Domaines autorisés.`
    );
  }
  if (code === 'auth/popup-blocked') {
    return new Error(
      "La fenêtre de connexion Google a été bloquée par votre navigateur. Autorisez les pop-ups pour ce site puis réessayez."
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error("Connexion Google annulée.");
  }
  return new Error(error?.message || "Erreur lors de la connexion avec Google.");
}

// Authentication helpers
export const loginWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;

    // Create/update user profile in Firestore
    await setDoc(doc(db, 'users', user.uid), sanitizeForFirestore({
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || '',
      photoURL: user.photoURL || '',
      lastLogin: serverTimestamp(),
    }), { merge: true });

    return user;
  } catch (error: any) {
    throw formatGoogleAuthError(error);
  }
};

export const connectGoogleWorkspace = async (options?: {
  silent?: boolean;
  loginHint?: string | null;
}): Promise<{ user: FirebaseUser; accessToken: string }> => {
  try {
    workspaceIsSigningIn = true;
    const workspaceProvider = new GoogleAuthProvider();
    for (const scope of WORKSPACE_SCOPES) {
      workspaceProvider.addScope(scope);
    }
    const customParams: Record<string, string> = {
      include_granted_scopes: 'true',
    };
    if (!options?.silent) {
      customParams.prompt = 'consent';
    }
    if (options?.loginHint) {
      customParams.login_hint = options.loginHint;
    }
    workspaceProvider.setCustomParameters(customParams);

    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;

    if (!accessToken) {
      throw new Error(
        "Impossible d'obtenir le jeton d'accès Google Workspace. Vérifiez les autorisations accordées et réessayez."
      );
    }

    workspaceAccessToken = accessToken;

    await setDoc(doc(db, 'users', result.user.uid), sanitizeForFirestore({
      uid: result.user.uid,
      email: result.user.email || '',
      displayName: result.user.displayName || '',
      photoURL: result.user.photoURL || '',
      lastLogin: serverTimestamp(),
    }), { merge: true });

    return { user: result.user, accessToken };
  } catch (error: any) {
    throw formatGoogleAuthError(error);
  } finally {
    workspaceIsSigningIn = false;
  }
};

export const logout = async () => {
  workspaceAccessToken = null;
  await signOut(auth);
};

// Deep sanitize helper to prevent Firestore "Unsupported field value: undefined" errors
export function sanitizeForFirestore<T>(data: T): T {
  if (data === undefined) {
    return undefined as unknown as T;
  }
  if (data === null || typeof data !== 'object') {
    return data;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      cleaned[key] = sanitizeForFirestore(value);
    }
  }
  return cleaned as T;
}

// Firestore Error Handler
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup Firestore connectivity check
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function fetchUserChatsForFounder(targetUid: string): Promise<Chat[]> {
  if (!targetUid) return [];
  const path = `users/${targetUid}/chats`;
  try {
    const q = query(collection(db, 'users', targetUid, 'chats'), limit(60));
    const snapshot = await getDocs(q);
    const chats: Chat[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as any;
      chats.push({
        id: docSnap.id,
        title: typeof data?.title === 'string' ? data.title : '',
        messages: Array.isArray(data?.messages) ? data.messages : [],
        createdAt: typeof data?.createdAt === 'number' ? data.createdAt : 0,
        updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : undefined,
        userId: typeof data?.userId === 'string' ? data.userId : targetUid,
      });
    });
    chats.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    return chats;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export async function deleteUserChatAsFounder(targetUid: string, chatId: string): Promise<void> {
  if (!targetUid || !chatId) return;
  const path = `users/${targetUid}/chats/${chatId}`;
  try {
    await deleteDoc(doc(db, 'users', targetUid, 'chats', chatId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateUserModerationAsFounder(
  targetUid: string,
  moderationStatus: ModerationStatus,
  moderationReason: string,
  founderEmail: string
): Promise<void> {
  if (!targetUid) return;
  const path = `users/${targetUid}`;
  try {
    await setDoc(
      doc(db, 'users', targetUid),
      sanitizeForFirestore({
        moderationStatus,
        moderationReason: moderationReason.trim().slice(0, 500),
        moderatedAt: Date.now(),
        moderatedBy: founderEmail,
      }),
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

