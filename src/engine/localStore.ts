import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  ParcelRevision,
  Position,
} from '../types/parcel';
import { validateAndAnalyzeRevision } from './surveyEngine';

export const PARCELS_STORAGE_KEY = 'markstone_local_parcels_v1';
export const DRAFT_STORAGE_KEY = 'markstone_field_draft_v1';
export const PREFS_STORAGE_KEY = 'markstone_user_prefs_v1';

export interface UserPreferences {
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  coordFormat: 'dd' | 'dms' | 'utm';
  gnssGateM: 3 | 5 | 10;
}

export const DEFAULT_PREFS: UserPreferences = {
  areaUnit: 'acres',
  lengthUnit: 'm',
  coordFormat: 'dd',
  gnssGateM: 5,
};

export interface PersistedDraft {
  savedAt: string;
  editingParcelId: string | null;
  alias: string;
  reference: string;
  location: string;
  tenure: string;
  parts: Position[][][];
  activePart: number;
  activeRing: number;
  methods: ParcelRevision['methods'];
}

export interface BackupArchiveV1 {
  format: 'markstone-local-backup-v1';
  exportedAt: string;
  parcelCount: number;
  revisionCount: number;
  sha256: string;
  parcels: LocalParcelRecord[];
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      areaUnit: parsed.areaUnit ?? DEFAULT_PREFS.areaUnit,
      lengthUnit: parsed.lengthUnit ?? DEFAULT_PREFS.lengthUnit,
      coordFormat: parsed.coordFormat ?? DEFAULT_PREFS.coordFormat,
      gnssGateM: parsed.gnssGateM === 3 || parsed.gnssGateM === 5 || parsed.gnssGateM === 10
        ? parsed.gnssGateM
        : DEFAULT_PREFS.gnssGateM,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: UserPreferences): { ok: true } | { ok: false; error: string } {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to save preferences to local storage.',
    };
  }
}

export function loadParcelsSafely(
  syntheticFixtures: LocalParcelRecord[]
): { parcels: LocalParcelRecord[]; recoveredFromCorruption: boolean } {
  try {
    const raw = localStorage.getItem(PARCELS_STORAGE_KEY);
    if (!raw) return { parcels: syntheticFixtures, recoveredFromCorruption: false };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { parcels: syntheticFixtures, recoveredFromCorruption: true };
    }

    const validRecords: LocalParcelRecord[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        item.revision &&
        typeof item.revision === 'object' &&
        Array.isArray(item.history) &&
        item.history.length > 0
      ) {
        validRecords.push(item as LocalParcelRecord);
      }
    }

    if (validRecords.length === 0) {
      return { parcels: syntheticFixtures, recoveredFromCorruption: parsed.length > 0 };
    }

    const seenIds = new Set(validRecords.map((p) => p.id));
    const missingFixtures = syntheticFixtures.filter((f) => !seenIds.has(f.id));
    return {
      parcels: [...validRecords, ...missingFixtures],
      recoveredFromCorruption: validRecords.length < parsed.length,
    };
  } catch {
    return { parcels: syntheticFixtures, recoveredFromCorruption: true };
  }
}

export function saveParcelsSafely(
  parcels: LocalParcelRecord[]
): { ok: true } | { ok: false; error: string } {
  try {
    const serialized = JSON.stringify(parcels);
    localStorage.setItem(PARCELS_STORAGE_KEY, serialized);
    return { ok: true };
  } catch (err) {
    const msg =
      err instanceof DOMException && err.name === 'QuotaExceededError'
        ? 'Browser local storage is full. Export a verified backup archive and remove old parcels before saving.'
        : 'Failed to persist parcel changes to local browser storage.';
    return { ok: false, error: msg };
  }
}

export function loadDraftCheckpoint(): PersistedDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedDraft;
    if (!parsed || !Array.isArray(parsed.parts)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDraftCheckpoint(draft: PersistedDraft): void {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Best-effort draft autosave
  }
}

export function clearDraftCheckpoint(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function estimateLocalStorageBytes(): number {
  let total = 0;
  try {
    for (const key of [PARCELS_STORAGE_KEY, DRAFT_STORAGE_KEY, PREFS_STORAGE_KEY]) {
      const val = localStorage.getItem(key);
      if (val) total += val.length * 2; // UTF-16 byte estimate
    }
  } catch {
    // Ignore
  }
  return total;
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function createVerifiedBackupArchive(
  parcels: LocalParcelRecord[]
): Promise<BackupArchiveV1> {
  const canonicalPayload = JSON.stringify(parcels);
  const sha256 = await sha256Hex(canonicalPayload);
  const revisionCount = parcels.reduce((acc, p) => acc + p.history.length, 0);
  return {
    format: 'markstone-local-backup-v1',
    exportedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    parcelCount: parcels.length,
    revisionCount,
    sha256,
    parcels,
  };
}

export async function verifyAndParseBackupArchive(
  rawText: string
): Promise<
  | {
      ok: true;
      archive: BackupArchiveV1;
      validParcels: LocalParcelRecord[];
      skippedCount: number;
    }
  | { ok: false; error: string }
> {
  if (rawText.length > 10 * 1024 * 1024) {
    return { ok: false, error: 'Backup archive exceeds the 10 MB safety limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Backup archive is not valid JSON.' };
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return { ok: false, error: 'Backup archive root must be a JSON object.' };
  }

  const obj = parsed as Partial<BackupArchiveV1>;
  if (obj.format !== 'markstone-local-backup-v1' || !Array.isArray(obj.parcels) || typeof obj.sha256 !== 'string') {
    return { ok: false, error: 'Unrecognized backup archive format (expected markstone-local-backup-v1).' };
  }

  const computedHash = await sha256Hex(JSON.stringify(obj.parcels));
  if (computedHash !== obj.sha256) {
    return {
      ok: false,
      error: 'SHA-256 integrity verification failed — archive may be corrupted or modified.',
    };
  }

  const validParcels: LocalParcelRecord[] = [];
  let skippedCount = 0;

  for (const item of obj.parcels) {
    if (
      item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      item.revision &&
      validateAndAnalyzeRevision(item.revision).valid
    ) {
      validParcels.push(item);
    } else {
      skippedCount++;
    }
  }

  return {
    ok: true,
    archive: obj as BackupArchiveV1,
    validParcels,
    skippedCount,
  };
}
