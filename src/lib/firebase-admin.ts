import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

interface FirebaseAppletConfig {
  projectId?: string;
}

async function loadFirebaseProjectId(): Promise<string | null> {
  try {
    const configSpecifier = '../../firebase-applet-config.json';
    const mod = (await import(configSpecifier, {
      with: { type: 'json' },
    })) as { default?: FirebaseAppletConfig };
    const projectId = mod.default?.projectId?.trim();
    if (projectId && projectId !== 'remixed-project-id') {
      return projectId;
    }
  } catch {
    // firebase-applet-config.json is optional until OAuth setup completes
  }
  const envProject = process.env['FIREBASE_PROJECT_ID']?.trim();
  return envProject || null;
}

const resolvedProjectId = await loadFirebaseProjectId();

let resolvedAdminAuth: Auth | null = null;
if (resolvedProjectId) {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({
        projectId: resolvedProjectId,
      });
  resolvedAdminAuth = getAuth(adminApp);
}

export const adminAuth = resolvedAdminAuth;
export const isFirebaseAdminConfigured = Boolean(resolvedAdminAuth);
