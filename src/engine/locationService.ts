// Markstone Device Geolocation State Machine, Camera Intent Resolver,
// Permission Diagnostics, and Deduplicated Foreground Watcher (V3.0 Priority 1 — L01–L08).

export type LocationPermissionState =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported'
  | 'unknown';

export type LocationMode = 'idle' | 'locating' | 'following';

export type LocationStartupPreference = 'my-location' | 'last-view';

export type LocationFailureKind =
  | 'none'
  | 'unsupported'
  | 'insecure_context'
  | 'embedded_blocked'
  | 'permission_denied'
  | 'position_unavailable'
  | 'timeout';

export type CameraIntent =
  | 'explicit_target'
  | 'device_init'
  | 'user_locating'
  | 'following'
  | 'user_panned'
  | 'fit_plot'
  | 'fit_all';

export interface LiveLocationFix {
  lat: number;
  lng: number;
  accuracyM: number;
  altitudeM: number | null;
  headingDeg: number | null;
  speedMps: number | null;
  timestampMs: number;
  source: 'browser-gps' | 'browser-network' | 'external-rtk';
}

export interface LocationFailureInfo {
  kind: LocationFailureKind;
  title: string;
  detail: string;
  canRetry: boolean;
}

export interface LocationStateSnapshot {
  permission: LocationPermissionState;
  mode: LocationMode;
  fix: LiveLocationFix | null;
  failure: LocationFailureInfo | null;
  followPausedByPan: boolean;
  startupPreference: LocationStartupPreference;
}

export const STALE_FIX_THRESHOLD_MS = 60_000;
export const COARSE_ACCURACY_THRESHOLD_M = 150;
const STARTUP_PREF_KEY = 'markstone_map_startup_pref_v3';
const LAST_VIEW_KEY = 'markstone_map_last_view_v3';

export interface SavedMapView {
  lat: number;
  lng: number;
  zoom: number;
}

export function loadLocationStartupPreference(): LocationStartupPreference {
  try {
    const raw = window.localStorage.getItem(STARTUP_PREF_KEY);
    if (raw === 'last-view' || raw === 'my-location') return raw;
  } catch {
    // ignore storage errors
  }
  return 'my-location';
}

export function saveLocationStartupPreference(pref: LocationStartupPreference): void {
  try {
    window.localStorage.setItem(STARTUP_PREF_KEY, pref);
  } catch {
    // ignore storage errors
  }
}

export function loadSavedMapView(): SavedMapView | null {
  try {
    const raw = window.localStorage.getItem(LAST_VIEW_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedMapView>;
    if (
      typeof parsed.lat === 'number' &&
      Number.isFinite(parsed.lat) &&
      typeof parsed.lng === 'number' &&
      Number.isFinite(parsed.lng) &&
      typeof parsed.zoom === 'number' &&
      Number.isFinite(parsed.zoom)
    ) {
      return { lat: parsed.lat, lng: parsed.lng, zoom: parsed.zoom };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveMapView(view: SavedMapView): void {
  try {
    window.localStorage.setItem(LAST_VIEW_KEY, JSON.stringify(view));
  } catch {
    // ignore storage errors
  }
}

export function isLocationFixStale(fix: LiveLocationFix | null, nowMs = Date.now()): boolean {
  if (!fix) return false;
  return nowMs - fix.timestampMs > STALE_FIX_THRESHOLD_MS;
}

export function isLocationFixApproximate(fix: LiveLocationFix | null): boolean {
  if (!fix) return false;
  return fix.accuracyM > COARSE_ACCURACY_THRESHOLD_M;
}

export function formatFixAge(fix: LiveLocationFix, nowMs = Date.now()): string {
  const sec = Math.max(0, Math.round((nowMs - fix.timestampMs) / 1000));
  if (sec < 5) return 'Just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
}

export function formatAccuracyLabel(fix: LiveLocationFix): string {
  const m = fix.accuracyM;
  const formatted = m >= 1000 ? `±${(m / 1000).toFixed(1)} km` : `±${m < 10 ? m.toFixed(1) : Math.round(m)} m`;
  return isLocationFixApproximate(fix) ? `${formatted} (Approximate)` : formatted;
}

export function inferLocationSource(accuracyM: number): 'browser-gps' | 'browser-network' {
  return accuracyM <= 40 ? 'browser-gps' : 'browser-network';
}

export function isGeolocationAllowedByEnvironment(): {
  supported: boolean;
  secure: boolean;
  embeddedBlocked: boolean;
  failure: LocationFailureInfo | null;
} {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return {
      supported: false,
      secure: true,
      embeddedBlocked: false,
      failure: {
        kind: 'unsupported',
        title: 'Location unavailable',
        detail: 'This browser does not expose geolocation. Search a place or enter coordinates manually.',
        canRetry: false,
      },
    };
  }

  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return {
      supported: true,
      secure: false,
      embeddedBlocked: false,
      failure: {
        kind: 'insecure_context',
        title: 'HTTPS required for location',
        detail: 'Current location requires a secure HTTPS origin. Search a place or enter coordinates manually.',
        canRetry: false,
      },
    };
  }

  // Check Permissions Policy if embedded in an iframe
  try {
    const docAny = document as unknown as {
      permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
      featurePolicy?: { allowsFeature?: (feature: string) => boolean };
    };
    const policy = docAny.permissionsPolicy ?? docAny.featurePolicy;
    if (policy?.allowsFeature && !policy.allowsFeature('geolocation')) {
      return {
        supported: true,
        secure: true,
        embeddedBlocked: true,
        failure: {
          kind: 'embedded_blocked',
          title: 'Location blocked by embedded preview',
          detail: 'This embedded frame does not permit geolocation. Open in a standalone tab, search a place, or enter coordinates.',
          canRetry: true,
        },
      };
    }
  } catch {
    // ignore policy inspection errors
  }

  return { supported: true, secure: true, embeddedBlocked: false, failure: null };
}

export function classifyGeolocationError(err: {
  code?: number;
  message?: string;
}): LocationFailureInfo {
  const msg = (err.message ?? '').toLowerCase();
  if (msg.includes('permissions policy') || msg.includes('feature policy') || msg.includes('disabled in this document')) {
    return {
      kind: 'embedded_blocked',
      title: 'Location blocked by frame policy',
      detail: 'Geolocation is blocked in this embedded frame. Open in a new tab, search a place, or enter coordinates.',
      canRetry: true,
    };
  }
  if (msg.includes('secure origin') || msg.includes('only secure')) {
    return {
      kind: 'insecure_context',
      title: 'HTTPS required for location',
      detail: 'Browser geolocation requires HTTPS. Search a place or enter coordinates manually.',
      canRetry: false,
    };
  }
  switch (err.code) {
    case 1: // PERMISSION_DENIED
      return {
        kind: 'permission_denied',
        title: 'Location permission denied',
        detail: 'Allow location access in browser site settings, or search a place / enter coordinates.',
        canRetry: true,
      };
    case 2: // POSITION_UNAVAILABLE
      return {
        kind: 'position_unavailable',
        title: 'Position unavailable',
        detail: 'Device could not determine a fix (weak GNSS/network signal). Retry or plot manually.',
        canRetry: true,
      };
    case 3: // TIMEOUT
      return {
        kind: 'timeout',
        title: 'Location timed out',
        detail: 'No position received within timeout. Retry outdoors or search a place manually.',
        canRetry: true,
      };
    default:
      return {
        kind: 'position_unavailable',
        title: 'Could not read current location',
        detail: err.message || 'Location lookup failed. Retry or enter coordinates manually.',
        canRetry: true,
      };
  }
}

export async function queryBrowserLocationPermission(): Promise<LocationPermissionState> {
  const env = isGeolocationAllowedByEnvironment();
  if (!env.supported) return 'unsupported';
  if (env.embeddedBlocked || !env.secure) return 'denied';
  try {
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({
        name: 'geolocation' as PermissionName,
      });
      if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
        return status.state;
      }
    }
  } catch {
    // Safari / older browsers do not implement permissions.query('geolocation')
  }
  return 'unknown';
}

/**
 * Deterministic initial camera intent resolver (L01, L04, L07):
 * - Explicit parcel / plot / survey target ALWAYS wins.
 * - On a general map or empty plot, if permission is granted and startup preference is 'my-location',
 *   auto-locate once without defaulting to first parcel or Kampala.
 * - Never hijack the camera after user pan, search, selection, or boundary editing.
 */
export function resolveInitialCameraIntent(params: {
  hasExplicitTarget: boolean;
  permission: LocationPermissionState;
  startupPreference: LocationStartupPreference;
}): {
  intent: CameraIntent;
  shouldAutoRequestLocation: boolean;
} {
  if (params.hasExplicitTarget) {
    return { intent: 'explicit_target', shouldAutoRequestLocation: false };
  }
  if (params.startupPreference === 'my-location' && params.permission === 'granted') {
    return { intent: 'device_init', shouldAutoRequestLocation: true };
  }
  return { intent: 'user_panned', shouldAutoRequestLocation: false };
}

/**
 * Determines whether an incoming GPS fix should move the map camera (L06, L07).
 */
export function shouldMoveCameraForFix(params: {
  intent: CameraIntent;
  mode: LocationMode;
  followPausedByPan: boolean;
  isManualLocateResponse: boolean;
}): boolean {
  if (params.isManualLocateResponse) return true;
  if (params.intent === 'device_init' || params.intent === 'user_locating') return true;
  if (params.mode === 'following' && !params.followPausedByPan) return true;
  return false;
}

/**
 * Computes sensible zoom level for a live fix based on reported accuracy (L02, L03).
 */
export function zoomForFixAccuracy(accuracyM: number): number {
  if (accuracyM <= 15) return 19;
  if (accuracyM <= 50) return 18;
  if (accuracyM <= 150) return 17;
  if (accuracyM <= 500) return 15;
  if (accuracyM <= 2000) return 14;
  return 12;
}

// ============================================================================
// Deduplicated Foreground Geolocation Controller (L08)
// Guarantees at most one active watchPosition across the web app, with
// monotonic session tokens that invalidate late callbacks after stop/unmount.
// ============================================================================
type WatchSubscriber = {
  id: string;
  onFix: (fix: LiveLocationFix) => void;
  onError: (failure: LocationFailureInfo, rawCode?: number) => void;
};

class SharedGeolocationController {
  private watchId: number | null = null;
  private watchSessionToken = 0;
  private subscribers = new Map<string, WatchSubscriber>();
  private lastFix: LiveLocationFix | null = null;

  get activeWatchCount(): number {
    return this.watchId === null ? 0 : 1;
  }

  get subscriberCount(): number {
    return this.subscribers.size;
  }

  get latestFix(): LiveLocationFix | null {
    return this.lastFix;
  }

  requestSingleFix(options?: {
    timeoutMs?: number;
    enableHighAccuracy?: boolean;
  }): Promise<{ ok: true; fix: LiveLocationFix } | { ok: false; failure: LocationFailureInfo }> {
    const env = isGeolocationAllowedByEnvironment();
    if (env.failure) {
      return Promise.resolve({ ok: false, failure: env.failure });
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const fix: LiveLocationFix = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.max(0.5, pos.coords.accuracy || 50),
            altitudeM: typeof pos.coords.altitude === 'number' ? pos.coords.altitude : null,
            headingDeg: typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading) ? pos.coords.heading : null,
            speedMps: typeof pos.coords.speed === 'number' && !Number.isNaN(pos.coords.speed) ? pos.coords.speed : null,
            timestampMs: pos.timestamp || Date.now(),
            source: inferLocationSource(pos.coords.accuracy || 50),
          };
          this.lastFix = fix;
          resolve({ ok: true, fix });
        },
        (err) => {
          resolve({ ok: false, failure: classifyGeolocationError(err) });
        },
        {
          enableHighAccuracy: options?.enableHighAccuracy ?? true,
          maximumAge: 0, // Always request fresh fix on explicit locate (L01/L02)
          timeout: options?.timeoutMs ?? 12_000,
        }
      );
    });
  }

  subscribeWatch(sub: WatchSubscriber): () => void {
    const env = isGeolocationAllowedByEnvironment();
    if (env.failure) {
      sub.onError(env.failure);
      return () => {};
    }

    this.subscribers.set(sub.id, sub);

    if (this.watchId === null) {
      const token = ++this.watchSessionToken;
      this.watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (token !== this.watchSessionToken || this.subscribers.size === 0) return;
          const fix: LiveLocationFix = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.max(0.5, pos.coords.accuracy || 50),
            altitudeM: typeof pos.coords.altitude === 'number' ? pos.coords.altitude : null,
            headingDeg:
              typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
                ? pos.coords.heading
                : null,
            speedMps:
              typeof pos.coords.speed === 'number' && !Number.isNaN(pos.coords.speed)
                ? pos.coords.speed
                : null,
            timestampMs: pos.timestamp || Date.now(),
            source: inferLocationSource(pos.coords.accuracy || 50),
          };
          this.lastFix = fix;
          for (const listener of this.subscribers.values()) {
            listener.onFix(fix);
          }
        },
        (err) => {
          if (token !== this.watchSessionToken) return;
          const failure = classifyGeolocationError(err);
          const listeners = Array.from(this.subscribers.values());
          // Stop watch on permission loss or embedded block so we never loop errors (L08)
          if (failure.kind === 'permission_denied' || failure.kind === 'embedded_blocked') {
            this.stopAllWatches();
          }
          for (const listener of listeners) {
            listener.onError(failure, err.code);
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 1000,
          timeout: 15_000,
        }
      );
    }

    return () => {
      this.subscribers.delete(sub.id);
      if (this.subscribers.size === 0) {
        this.stopAllWatches();
      }
    };
  }

  stopAllWatches(): void {
    this.watchSessionToken += 1;
    if (this.watchId !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      try {
        navigator.geolocation.clearWatch(this.watchId);
      } catch {
        // ignore clearWatch errors
      }
    }
    this.watchId = null;
    this.subscribers.clear();
  }
}

export const sharedGeolocationController = new SharedGeolocationController();
