import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';

// Static Vite glob matches ../../firebase-applet-config.json if provisioned,
// and cleanly resolves to {} without crashing dev/build when absent.
const configModules = import.meta.glob<{ default?: FirebaseOptions }>(
  '../../firebase-applet-config.json',
  { eager: true }
);

const rawConfig = Object.values(configModules)[0]?.default;
const hasValidFirebaseConfig = Boolean(
  rawConfig &&
    typeof rawConfig.apiKey === 'string' &&
    rawConfig.apiKey.length > 0 &&
    typeof rawConfig.projectId === 'string' &&
    rawConfig.projectId.length > 0 &&
    rawConfig.projectId !== 'remixed-project-id'
);

let authInstance: Auth | null = null;
if (hasValidFirebaseConfig && rawConfig) {
  const app = getApps().length ? getApp() : initializeApp(rawConfig);
  authInstance = getAuth(app);
}

export const isFirebaseAuthConfigured = Boolean(authInstance);
export const auth = authInstance;
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const signInWithGoogle = () => {
  if (!authInstance) {
    return Promise.reject(
      new Error('Google Sign-In is not configured yet. Approve OAuth setup to enable Google accounts.')
    );
  }
  return signInWithPopup(authInstance, googleAuthProvider);
};

export const logOut = () => {
  if (!authInstance) return Promise.resolve();
  return signOut(authInstance);
};

export const subscribeAuth = (cb: (user: User | null) => void) => {
  if (!authInstance) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(authInstance, cb);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  if (!authInstance) {
    throw new Error('Firebase Auth is not configured.');
  }
  await authInstance.authStateReady();
  const user = authInstance.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function optionalAuthFetch(
  input: string,
  init: RequestInit = {},
  fallbackBearer?: string | null
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (authInstance) {
    await authInstance.authStateReady();
    const user = authInstance.currentUser;
    if (user) {
      try {
        const token = await user.getIdToken();
        headers.set('Authorization', `Bearer ${token}`);
      } catch {
        if (fallbackBearer) {
          headers.set('Authorization', `Bearer ${fallbackBearer}`);
        }
      }
    } else if (fallbackBearer) {
      headers.set('Authorization', `Bearer ${fallbackBearer}`);
    }
  } else if (fallbackBearer) {
    headers.set('Authorization', `Bearer ${fallbackBearer}`);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
