import { auth, isFirebaseAuthConfigured } from '../lib/firebase';

let cachedSessionToken: string | null = null;
let sessionPromise: Promise<string> | null = null;

export async function getSessionApiToken(): Promise<string> {
  if (cachedSessionToken) return cachedSessionToken;
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    try {
      const res = await fetch('/api/v1/session/bootstrap');
      if (!res.ok) return '';
      const data = (await res.json()) as { sessionToken?: string; token?: string };
      const resolved = data.sessionToken || data.token;
      if (typeof resolved === 'string' && resolved.length > 0) {
        cachedSessionToken = resolved;
        return resolved;
      }
      return '';
    } catch {
      return '';
    } finally {
      sessionPromise = null;
    }
  })();

  return sessionPromise;
}

export async function getAuthHeaders(workspaceId?: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (workspaceId) {
    headers['X-Workspace-Id'] = workspaceId;
  }

  if (isFirebaseAuthConfigured && auth) {
    try {
      await auth.authStateReady();
      const user = auth.currentUser;
      if (user) {
        const idToken = await user.getIdToken();
        headers.Authorization = `Bearer ${idToken}`;
        return headers;
      }
    } catch {
      // Fall back to workspace session token
    }
  }

  const sessionToken = await getSessionApiToken();
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  return headers;
}

export async function fetchWithSession(
  input: string,
  init: RequestInit = {},
  workspaceId?: string
): Promise<Response> {
  const authHeaders = await getAuthHeaders(workspaceId);
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(authHeaders)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
