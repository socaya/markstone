// IndexedDB Offline Binary Storage for Markstone
// Stores document files (PDF, images, CAD up to 20 MB), beacon corner photos,
// and offline map tile pack manifests without exhausting localStorage's ~5 MB cap.

const DB_NAME = 'markstone_offline_blobs_v1';
const DB_VERSION = 1;
const STORE_BLOBS = 'blobs';
const STORE_TILE_PACKS = 'tile_packs';

export interface StoredBlobRecord {
  key: string;
  workspaceId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256?: string;
  dataUrl?: string;
  blob?: Blob;
  savedAtUtc: string;
}

export interface OfflineTilePackManifest {
  packId: string;
  workspaceId: string;
  name: string;
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number };
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  estimatedMb: number;
  cachedAtUtc: string;
  sampleTiles: string[];
  /** Actual verified cached tile count proven by local storage reads (0 = definition saved only, A05). */
  verifiedCachedTiles?: number;
  availabilityState?: 'definition_only' | 'partial' | 'verified' | 'unavailable';
}

export interface OfflinePackStatusSummary {
  state: 'definition_only' | 'partial' | 'verified' | 'unavailable';
  badgeLabel: string;
  detailLabel: string;
  verifiedTiles: number;
}

/**
 * Resolves honest offline pack availability from stored tile evidence (A05).
 * Never reports an estimated tile count as cached imagery.
 */
export function resolveOfflinePackAvailability(
  pack: OfflineTilePackManifest,
  storageAvailable: boolean
): OfflinePackStatusSummary {
  if (!storageAvailable || pack.availabilityState === 'unavailable') {
    return {
      state: 'unavailable',
      badgeLabel: 'Storage unavailable',
      detailLabel: 'Offline storage unavailable — parcel editing still works in CAD Vector fallback.',
      verifiedTiles: 0,
    };
  }
  const verified = Math.max(0, Math.floor(pack.verifiedCachedTiles ?? 0));
  const total = Math.max(0, Math.floor(pack.tileCount ?? 0));
  if (total > 0 && verified >= total) {
    return {
      state: 'verified',
      badgeLabel: 'Tiles verified',
      detailLabel: `${verified}/${total} tiles verified locally (~${pack.estimatedMb} MB)`,
      verifiedTiles: verified,
    };
  }
  if (verified > 0) {
    return {
      state: 'partial',
      badgeLabel: `Partial (${verified}/${total})`,
      detailLabel: `${verified} of ${total} estimated tiles cached locally (~${pack.estimatedMb} MB est.)`,
      verifiedTiles: verified,
    };
  }
  return {
    state: 'definition_only',
    badgeLabel: 'Pack definition saved',
    detailLabel: `Est. ${total} tiles (~${pack.estimatedMb} MB) · 0 tiles cached locally`,
    verifiedTiles: 0,
  };
}

const memoryFallbackBlobs = new Map<string, StoredBlobRecord>();
const memoryFallbackPacks = new Map<string, OfflineTilePackManifest>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_TILE_PACKS)) {
        db.createObjectStore(STORE_TILE_PACKS, { keyPath: 'packId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

export async function putOfflineBlob(record: StoredBlobRecord): Promise<void> {
  memoryFallbackBlobs.set(record.key, record);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback already stored in memory
  }
}

export async function getOfflineBlob(key: string): Promise<StoredBlobRecord | null> {
  const mem = memoryFallbackBlobs.get(key);
  if (mem) return mem;
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDb();
    const result = await new Promise<StoredBlobRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(key);
      req.onsuccess = () => resolve((req.result as StoredBlobRecord | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (result) memoryFallbackBlobs.set(key, result);
    return result;
  } catch {
    return null;
  }
}

export async function deleteOfflineBlob(key: string): Promise<void> {
  memoryFallbackBlobs.delete(key);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function getOfflineBlobStats(workspaceId?: string): Promise<{
  count: number;
  totalBytes: number;
}> {
  if (!hasIndexedDb()) {
    const list = Array.from(memoryFallbackBlobs.values()).filter(
      (b) => !workspaceId || b.workspaceId === workspaceId
    );
    return {
      count: list.length,
      totalBytes: list.reduce((acc, b) => acc + b.sizeBytes, 0),
    };
  }
  try {
    const db = await openDb();
    const all = await new Promise<StoredBlobRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).getAll();
      req.onsuccess = () => resolve((req.result as StoredBlobRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const filtered = workspaceId ? all.filter((b) => b.workspaceId === workspaceId) : all;
    return {
      count: filtered.length,
      totalBytes: filtered.reduce((acc, b) => acc + (b.sizeBytes || 0), 0),
    };
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export async function saveOfflineTilePack(pack: OfflineTilePackManifest): Promise<void> {
  memoryFallbackPacks.set(pack.packId, pack);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TILE_PACKS, 'readwrite');
      tx.objectStore(STORE_TILE_PACKS).put(pack);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function listOfflineTilePacks(workspaceId: string): Promise<OfflineTilePackManifest[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryFallbackPacks.values()).filter((p) => p.workspaceId === workspaceId);
  }
  try {
    const db = await openDb();
    const all = await new Promise<OfflineTilePackManifest[]>((resolve, reject) => {
      const tx = db.transaction(STORE_TILE_PACKS, 'readonly');
      const req = tx.objectStore(STORE_TILE_PACKS).getAll();
      req.onsuccess = () => resolve((req.result as OfflineTilePackManifest[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return all.filter((p) => p.workspaceId === workspaceId);
  } catch {
    return [];
  }
}

export async function deleteOfflineTilePack(packId: string): Promise<void> {
  memoryFallbackPacks.delete(packId);
  if (!hasIndexedDb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TILE_PACKS, 'readwrite');
      tx.objectStore(STORE_TILE_PACKS).delete(packId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
