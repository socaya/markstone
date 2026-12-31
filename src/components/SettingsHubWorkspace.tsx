import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Code2,
  Compass,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Globe2,
  HardDrive,
  Layers,
  Moon,
  Radio,
  RefreshCw,
  RotateCcw,
  Ruler,
  Settings,
  Shield,
  Sun,
  Trash2,
  Users,
  Webhook,
} from 'lucide-react';
import {
  GLOBAL_GEODETIC_CONTROL_POINTS,
  GLOBAL_GEODETIC_PORTAL_INFO,
} from '../data/globalGeodeticControl';
import { wgs84ToArc1960Utm } from '../engine/geodesyTools';
import {
  clearDraftCheckpoint,
  createVerifiedBackupArchive,
  DEFAULT_NTRIP_PROFILE,
  DEFAULT_PREFS,
  estimateLocalStorageBytes,
  type BearingDisplayFormat,
  type DefaultCaptureMode,
  type DefaultMonumentKind,
  type NtripCasterProfile,
  type OverlapGuardMode,
  type PreferredCrsId,
  type UserPreferences,
} from '../engine/localStore';
import {
  ALL_SETTINGS_SECTIONS,
  canAccessSettingsSection,
  isNavV2Enabled,
  setNavV2Enabled,
  type AccessContext,
  type CanonicalLocation,
  type SettingsSection,
} from '../engine/navigationRouter';
import { getOfflineBlobStats } from '../engine/offlineBlobDb';
import { hasPermission, ROLE_LABELS, type PlatformState } from '../engine/platformStore';
import { formatArea, formatLength } from '../engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  ClientDirectoryRecord,
  LengthUnit,
  LocalParcelRecord,
  ParcelRevision,
  QualityReviewRecord,
  SurveyProjectRecord,
  SyncConflictRecord,
  SyncQueueItem,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { ApiGisHubWorkspace } from './ApiGisHubWorkspace';
import { MapLayersWorkspace } from './MapLayersWorkspace';
import { QualitySyncWorkspace } from './QualitySyncWorkspace';
import { SaasOperationsWorkspace } from './SaasOperationsWorkspace';
import { SurveyingPlanningSettingsPanel } from './SurveyingPlanningSettingsPanel';
import { TeamSettingsWorkspace } from './TeamSettingsWorkspace';
import {
  Button,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';

interface SettingsHubWorkspaceProps {
  workspace: WorkspaceTenant;
  platform: PlatformState;
  role: WorkspaceRole;
  actorName: string;
  accessCtx: AccessContext;
  parcels: LocalParcelRecord[];
  deletedParcels: LocalParcelRecord[];
  clients: ClientDirectoryRecord[];
  projects: SurveyProjectRecord[];
  qualityReviews: QualityReviewRecord[];
  auditEvents: AuditEventRecord[];
  syncConflicts: SyncConflictRecord[];
  syncQueue: SyncQueueItem[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  preferences: UserPreferences;
  shapefileExportCount: number;
  apiCallCount: number;
  userEmail: string | null;
  syncBusy: boolean;
  activeSection?: SettingsSection;
  activeTab?: string;
  onNavigate: (loc: CanonicalLocation) => void;
  onUpdatePlatform: (next: PlatformState) => void;
  onChangeAreaUnit: (u: AreaUnit) => void;
  onChangeLengthUnit: (u: LengthUnit) => void;
  onUpdatePreferences: (next: UserPreferences) => void;
  onSyncPush: () => Promise<string>;
  onSyncPull: () => Promise<string>;
  onRetrySyncQueueItem: (itemId: string) => void;
  onRetryAllSyncQueue?: () => void;
  onResolveConflict: (id: string, res: 'keep_local' | 'keep_server' | 'fork') => void;
  onRestoreDeletedParcel: (id: string) => void;
  onImportRevisions: (revisions: ParcelRevision[], sourceLabel: string) => void;
  onShapefileExported: () => void;
  onApiActivity: () => void;
  onAudit: (action: string, targetType: string, targetId: string, summary: string) => void;
  onOperationsChange: () => void;
  darkTheme?: boolean;
  onToggleTheme?: () => void;
  onOpenAccountModal?: () => void;
  navV2Enabled?: boolean;
  onToggleNavV2?: (enabled: boolean) => void;
}

const SECTION_META: Record<
  SettingsSection,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  general: { label: 'General', icon: Settings },
  'surveying-planning': { label: 'Surveying & Land Planning', icon: Globe2 },
  'survey-defaults': { label: 'Survey Defaults', icon: Compass },
  'units-crs': { label: 'Units & CRS', icon: Ruler },
  maps: { label: 'Maps & Offline', icon: Layers },
  'offline-sync': { label: 'Offline & Sync', icon: CloudUpload },
  security: { label: 'Security', icon: Shield },
  subscription: { label: 'Subscription', icon: CreditCard },
  team: { label: 'Team & Access', icon: Users },
  integrations: { label: 'Integrations', icon: Webhook },
  developer: { label: 'Developer', icon: Code2 },
  audit: { label: 'Audit Log', icon: Database },
};

const UGANDA_NTRIP_MOUNTPOINTS = [
  { code: 'ENTB', label: 'ENTB — Entebbe (MLHUD CORS)' },
  { code: 'MBAR', label: 'MBAR — Mbarara (MLHUD / IGS CORS)' },
  { code: 'ARUA', label: 'ARUA — Arua (West Nile CORS)' },
  { code: 'FPRT', label: 'FPRT — Fort Portal (Tooro CORS)' },
  { code: 'SRTI', label: 'SRTI — Soroti (Teso CORS)' },
  { code: 'GULU', label: 'GULU — Gulu (Acholi CORS)' },
  { code: 'JING', label: 'JING — Jinja (Busoga CORS)' },
  { code: 'MBLE', label: 'MBLE — Mbale (Bugisu CORS)' },
  { code: 'KBLE', label: 'KBLE — Kabale (Kigezi CORS)' },
];

function formatDmsPair(lat: number, lon: number): string {
  const toDms = (val: number, pos: string, neg: string) => {
    const dir = val >= 0 ? pos : neg;
    const abs = Math.abs(val);
    const d = Math.floor(abs);
    const mFloat = (abs - d) * 60;
    const m = Math.floor(mFloat);
    const s = ((mFloat - m) * 60).toFixed(2);
    return `${d}° ${String(m).padStart(2, '0')}′ ${s}″ ${dir}`;
  };
  return `${toDms(lat, 'N', 'S')}, ${toDms(lon, 'E', 'W')}`;
}

function formatSampleBearing(deg: number, format: BearingDisplayFormat): string {
  const norm = ((deg % 360) + 360) % 360;
  if (format === 'azimuth_dms') {
    const d = Math.floor(norm);
    const mFloat = (norm - d) * 60;
    const m = Math.floor(mFloat);
    const s = Math.round((mFloat - m) * 60);
    return `${String(d).padStart(3, '0')}° ${String(m).padStart(2, '0')}′ ${String(s).padStart(2, '0')}″`;
  }
  if (format === 'quadrant') {
    if (norm <= 90) return `N ${norm.toFixed(1)}° E`;
    if (norm <= 180) return `S ${(180 - norm).toFixed(1)}° E`;
    if (norm <= 270) return `S ${(norm - 180).toFixed(1)}° W`;
    return `N ${(360 - norm).toFixed(1)}° W`;
  }
  return `${norm.toFixed(2)}° (Whole-Circle Azimuth)`;
}

function formatBytesHuman(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsHubWorkspace: React.FC<SettingsHubWorkspaceProps> = ({
  workspace,
  platform,
  role,
  actorName,
  accessCtx,
  parcels,
  deletedParcels,
  clients,
  projects,
  qualityReviews,
  auditEvents,
  syncConflicts,
  syncQueue,
  selectedParcelId,
  areaUnit,
  lengthUnit,
  preferences,
  shapefileExportCount,
  apiCallCount,
  userEmail,
  syncBusy,
  activeSection,
  activeTab,
  onNavigate,
  onUpdatePlatform,
  onChangeAreaUnit,
  onChangeLengthUnit,
  onUpdatePreferences,
  onSyncPush,
  onSyncPull,
  onRetrySyncQueueItem,
  onRetryAllSyncQueue,
  onResolveConflict,
  onRestoreDeletedParcel,
  onImportRevisions,
  onShapefileExported,
  onApiActivity,
  onAudit,
  onOperationsChange,
  darkTheme = false,
  onToggleTheme,
  onOpenAccountModal,
  navV2Enabled,
  onToggleNavV2,
}) => {
  const [localNavV2Flag, setLocalNavV2Flag] = useState<boolean>(() => isNavV2Enabled());
  const navV2Flag = typeof navV2Enabled === 'boolean' ? navV2Enabled : localNavV2Flag;
  const [notice, setNotice] = useState<string | null>(null);
  const [blobStats, setBlobStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });
  const [backupBusy, setBackupBusy] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [ntripDraft, setNtripDraft] = useState<NtripCasterProfile>(
    preferences.ntripProfile ?? DEFAULT_NTRIP_PROFILE
  );

  useEffect(() => {
    setNtripDraft(preferences.ntripProfile ?? DEFAULT_NTRIP_PROFILE);
  }, [preferences.ntripProfile]);

  useEffect(() => {
    let active = true;
    void getOfflineBlobStats(workspace.id)
      .then((stats) => {
        if (active) setBlobStats(stats);
      })
      .catch(() => {
        // Offline storage telemetry is best-effort
      });
    return () => {
      active = false;
    };
  }, [workspace.id, parcels.length]);

  const visibleSections = useMemo(
    () => ALL_SETTINGS_SECTIONS.filter((sec) => canAccessSettingsSection(sec, accessCtx).allowed),
    [accessCtx]
  );

  const currentSection: SettingsSection = useMemo(() => {
    if (activeSection && visibleSections.includes(activeSection)) {
      return activeSection;
    }
    return visibleSections[0] ?? 'general';
  }, [activeSection, visibleSections]);

  const canReadAudit = hasPermission(role, 'audit.read');
  const canApprove = hasPermission(role, 'survey.approve');
  const canManageApiKeys = hasPermission(role, 'api_keys.manage');
  const canEditSurvey = hasPermission(role, 'survey.edit');
  const canManageTeam = hasPermission(role, 'team.manage');
  const canShareDeliverables = hasPermission(role, 'sharing.manage');

  const localStorageBytes = useMemo(() => estimateLocalStorageBytes(), [parcels.length, preferences]);
  const totalRevisionsCount = useMemo(
    () => parcels.reduce((sum, p) => sum + (p.history?.length ?? 1), 0),
    [parcels]
  );
  const pendingOrFailedSyncCount = useMemo(
    () => syncQueue.filter((q) => q.status === 'pending' || q.status === 'failed' || q.status === 'local').length,
    [syncQueue]
  );
  const ugandaStationCount = useMemo(
    () => GLOBAL_GEODETIC_CONTROL_POINTS.filter((s) => s.country === 'Uganda').length,
    []
  );

  // Sample coordinate for live Units & CRS preview (selected parcel or Kampala/Entebbe reference)
  const previewCoord = useMemo(() => {
    const selected = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0];
    const firstPt =
      selected?.revision?.geometry?.type === 'Polygon'
        ? selected.revision.geometry.coordinates?.[0]?.[0]
        : selected?.revision?.geometry?.type === 'MultiPolygon'
          ? selected.revision.geometry.coordinates?.[0]?.[0]?.[0]
          : null;
    if (firstPt && Number.isFinite(firstPt[0]) && Number.isFinite(firstPt[1])) {
      return { lon: firstPt[0], lat: firstPt[1], label: selected.revision.alias };
    }
    return { lon: 32.5825, lat: 0.3476, label: 'Kampala Reference (Uganda)' };
  }, [parcels, selectedParcelId]);

  const formattedPreviewCoord = useMemo(() => {
    if (preferences.coordFormat === 'dms') {
      return formatDmsPair(previewCoord.lat, previewCoord.lon);
    }
    if (preferences.coordFormat === 'utm') {
      const utm = wgs84ToArc1960Utm(previewCoord.lon, previewCoord.lat);
      return `Zone ${utm.zone}${utm.hemisphere} · E ${utm.easting.toFixed(2)} meters · N ${utm.northing.toFixed(2)} meters`;
    }
    const p = preferences.coordPrecision;
    return `${previewCoord.lat.toFixed(p)}°, ${previewCoord.lon.toFixed(p)}°`;
  }, [previewCoord, preferences.coordFormat, preferences.coordPrecision]);

  const handleDownloadVerifiedBackup = async () => {
    setBackupBusy(true);
    try {
      const archive = await createVerifiedBackupArchive(parcels);
      const blob = new Blob([JSON.stringify(archive, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `markstone-backup-${workspace.id}-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      onAudit(
        'workspace.backup.exported',
        'workspace',
        workspace.id,
        `Exported verified local SHA-256 backup archive (${archive.parcelCount} parcels, ${archive.revisionCount} revisions).`
      );
      setNotice(
        `Verified local backup downloaded (${archive.parcelCount} parcels, SHA-256 ${archive.sha256.slice(0, 12)}…).`
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const handleClearTransientCache = () => {
    clearDraftCheckpoint();
    setConfirmClearCache(false);
    setNotice(
      'Cleared temporary field draft checkpoint cache. All saved parcels, immutable observations, and workspace records remain intact.'
    );
  };

  const handleSaveNtripProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: NtripCasterProfile = {
      ...ntripDraft,
      label: ntripDraft.label.trim() || DEFAULT_NTRIP_PROFILE.label,
      host: ntripDraft.host.trim() || DEFAULT_NTRIP_PROFILE.host,
      port: Math.max(1, Math.min(65535, Number(ntripDraft.port) || 2101)),
      mountpoint: ntripDraft.mountpoint.trim().toUpperCase() || 'ENTB',
    };
    onUpdatePreferences({ ...preferences, ntripProfile: cleaned });
    setNotice(
      `Saved device-local NTRIP caster profile (${cleaned.host}:${cleaned.port} / ${cleaned.mountpoint}).`
    );
  };

  return (
    <div className="space-y-3" data-testid="settings-hub-workspace">
      <PageHeader
        title="Settings"
        description={`${workspace.name} · ${workspace.experience === 'personal' ? 'Personal Workspace' : 'Professional Workspace'}`}
      />

      {notice && (
        <NoticeBanner tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </NoticeBanner>
      )}

      {/* Narrow-screen single-column section picker */}
      <div className="lg:hidden bg-[var(--msb-surface)] p-3">
        <label className="block space-y-1">
          <span className="text-[12px] font-semibold text-[var(--msb-secondary)]">Settings section</span>
          <select
            aria-label="Select settings section"
            value={currentSection}
            onChange={(e) =>
              onNavigate({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'settings',
                settingsSection: e.target.value as SettingsSection,
              })
            }
            className="w-full h-9 px-2.5 text-[13px] bg-[var(--msb-subtle)] text-[var(--msb-text)]"
          >
            {visibleSections.map((sec) => (
              <option key={sec} value={sec}>
                {SECTION_META[sec].label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[224px_minmax(0,1fr)] gap-3 items-start">
        <nav
          aria-label="Settings sections"
          className="hidden lg:flex bg-[var(--msb-surface)] p-2 flex-col gap-0.5"
        >
          {visibleSections.map((sec) => {
            const meta = SECTION_META[sec];
            const Icon = meta.icon;
            const active = currentSection === sec;
            return (
              <button
                key={sec}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: workspace.id,
                    destination: 'settings',
                    settingsSection: sec,
                  })
                }
                className={`flex items-center gap-2.5 px-3 py-2 text-[13px] whitespace-nowrap text-left border-l-[3px] cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--msb-subtle)] text-[var(--msb-text)] border-l-[#FF6500] font-bold'
                    : 'text-[var(--msb-secondary)] border-l-transparent font-medium hover:bg-[var(--msb-subtle)] hover:text-[var(--msb-text)]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#FF6500]' : ''}`} />
                {meta.label}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-3">
          {/* 1. GENERAL */}
          {currentSection === 'general' && (
            <div className="space-y-3">
              <TeamSettingsWorkspace
                mode="settings"
                platform={platform}
                onUpdatePlatform={onUpdatePlatform}
                onChangeAreaUnit={onChangeAreaUnit}
                onChangeLengthUnit={onChangeLengthUnit}
                onSyncPush={async () => {
                  await onSyncPush();
                }}
                onSyncPull={async () => {
                  await onSyncPull();
                }}
                syncBusy={syncBusy}
                userEmail={userEmail}
              />

              <section className="bg-[var(--msb-surface)] p-4 space-y-3">
                <div>
                  <h3 className="text-[14px] font-bold text-[var(--msb-text)]">
                    Interface &amp; Display Preferences
                  </h3>
                  <p className="text-[12px] text-[var(--msb-secondary)]">
                    Personalize surface contrast and navigation layout on this device without affecting saved records.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {onToggleTheme && (
                    <div className="bg-[var(--msb-subtle)] p-3.5 flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-[13px] font-semibold text-[var(--msb-text)]">
                          Appearance Theme
                        </div>
                        <div className="text-[12px] text-[var(--msb-secondary)]">
                          Active: {darkTheme ? 'Dark Surface Mode' : 'Light Surface Mode (Default)'}
                        </div>
                      </div>
                      <Button variant="secondary" size="sm" onClick={onToggleTheme}>
                        {darkTheme ? (
                          <>
                            <Sun className="w-3.5 h-3.5" />
                            Use Light
                          </>
                        ) : (
                          <>
                            <Moon className="w-3.5 h-3.5" />
                            Use Dark
                          </>
                        )}
                      </Button>
                    </div>
                  )}

                  <div className="bg-[var(--msb-subtle)] p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-[13px] font-semibold text-[var(--msb-text)]">
                        Workspace Navigation Shell
                      </div>
                      <div className="text-[12px] text-[var(--msb-secondary)]">
                        Experience: <strong>{workspace.experience}</strong> ·{' '}
                        {navV2Flag ? 'Contextual Navigation V2' : 'Classic Navigation'}
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        const next = !navV2Flag;
                        setNavV2Enabled(next);
                        setLocalNavV2Flag(next);
                        onToggleNavV2?.(next);
                        setNotice(
                          next
                            ? 'Contextual Navigation V2 restored live without modifying any saved records.'
                            : 'Switched live to Classic Navigation. All saved parcels, surveys, projects, and settings remain intact.'
                        );
                      }}
                    >
                      {navV2Flag ? 'Switch to Classic' : 'Restore Navigation V2'}
                    </Button>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* 2. SURVEYING & LAND PLANNING */}
          {currentSection === 'surveying-planning' && (
            <SurveyingPlanningSettingsPanel
              role={role}
              actorName={actorName}
              onOpenControlRegister={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'tools',
                  tab: 'control-points',
                })
              }
              onOpenSubdivision={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'tools',
                  tab: 'subdivision',
                })
              }
              onAudit={onAudit}
            />
          )}

          {/* 3. SURVEY DEFAULTS */}
          {currentSection === 'survey-defaults' && (
            <section className="bg-[var(--msb-surface)] p-4 sm:p-5 space-y-4 text-[13px]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[15px] font-bold text-[var(--msb-text)]">
                    Survey Capture &amp; Field Defaults
                  </h2>
                  <p className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                    Applied automatically when starting new field surveys, remote satellite plots, and boundary edits on this device.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onUpdatePreferences({
                      ...preferences,
                      gnssGateM: DEFAULT_PREFS.gnssGateM,
                      defaultCaptureMode: DEFAULT_PREFS.defaultCaptureMode,
                      gnssMinSamples: DEFAULT_PREFS.gnssMinSamples,
                      defaultMonumentType: DEFAULT_PREFS.defaultMonumentType,
                      overlapGuardMode: DEFAULT_PREFS.overlapGuardMode,
                      autoTieControl: DEFAULT_PREFS.autoTieControl,
                    });
                    setNotice('Survey capture defaults reset to recommended field settings.');
                  }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Default GNSS Accuracy Gate
                  </span>
                  <select
                    aria-label="Default GNSS Accuracy Gate"
                    value={preferences.gnssGateM}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        gnssGateM: Number(e.target.value) as 3 | 5 | 10,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value={3}>3.0 meters (High-precision RTK / DGPS)</option>
                    <option value={5}>5.0 meters (Standard GNSS field capture)</option>
                    <option value={10}>10.0 meters (Reconnaissance / tree canopy)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Default Capture Workflow
                  </span>
                  <select
                    aria-label="Default Capture Workflow"
                    value={preferences.defaultCaptureMode}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        defaultCaptureMode: e.target.value as DefaultCaptureMode,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="gnss_corners">Corner-by-Corner GNSS Capture</option>
                    <option value="satellite_plot">Remote Satellite Map Plotting</option>
                    <option value="walk_track">Continuous Walk Track Recording</option>
                    <option value="traverse">Bearing &amp; Distance Traverse (COGO)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Minimum GNSS Sample Window per Corner
                  </span>
                  <select
                    aria-label="Minimum GNSS Sample Window per Corner"
                    value={preferences.gnssMinSamples}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        gnssMinSamples: Number(e.target.value) as 5 | 15 | 30,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value={5}>5 epochs (~10 seconds · fast boundary check)</option>
                    <option value={15}>15 epochs (~30 seconds · standard plot survey)</option>
                    <option value={30}>30 epochs (~60 seconds · control / beacon tie)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Default Boundary Monument Type
                  </span>
                  <select
                    aria-label="Default Boundary Monument Type"
                    value={preferences.defaultMonumentType}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        defaultMonumentType: e.target.value as DefaultMonumentKind,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="concrete_markstone">Concrete Markstone / Cadastral Beacon</option>
                    <option value="iron_pin">Iron Pin / Rebar Marker</option>
                    <option value="brass_plaque">Brass Control Plaque</option>
                    <option value="stone_cairn">Stone Cairn</option>
                    <option value="wooden_peg">Temporary Wooden Peg</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Parcel Overlap Guard Policy
                  </span>
                  <select
                    aria-label="Parcel Overlap Guard Policy"
                    value={preferences.overlapGuardMode}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        overlapGuardMode: e.target.value as OverlapGuardMode,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="warn_trim">Warn on overlap and offer automatic trim</option>
                    <option value="block_commit">Block saving until overlapping corners are resolved</option>
                  </select>
                </label>

                <div className="bg-[var(--msb-subtle)] p-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[12px] font-semibold text-[var(--msb-text)]">
                      Auto-Tie Nearest Geodetic Control Station
                    </div>
                    <div className="text-[11px] text-[var(--msb-secondary)] mt-0.5">
                      Compute baseline tie vector to the nearest verified 2026 control station on new surveys.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.autoTieControl}
                    onClick={() =>
                      onUpdatePreferences({
                        ...preferences,
                        autoTieControl: !preferences.autoTieControl,
                      })
                    }
                    className={`h-7 px-3 text-[12px] font-semibold shrink-0 cursor-pointer transition-colors ${
                      preferences.autoTieControl
                        ? 'bg-[#191F24] text-white'
                        : 'bg-[var(--msb-surface)] text-[var(--msb-secondary)]'
                    }`}
                  >
                    {preferences.autoTieControl ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>

              <div className="bg-[var(--msb-subtle)] p-3 text-[12px] text-[var(--msb-secondary)]">
                All field observations are stored locally on this device first without requiring cloud sign-in.
                Immutable observation records are always preserved separately from edited boundary geometries, and neither GNSS clusters nor satellite imagery alone establish a legal boundary.
              </div>
            </section>
          )}

          {/* 4. UNITS & CRS */}
          {currentSection === 'units-crs' && (
            <section className="bg-[var(--msb-surface)] p-4 sm:p-5 space-y-4 text-[13px]">
              <div>
                <h2 className="text-[15px] font-bold text-[var(--msb-text)]">
                  Measurement Units, Coordinate Reference System &amp; Control Overlay
                </h2>
                <p className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                  Configure display units, projection defaults, bearing notation, and the default nearby geodetic control search radius used in Map Explorer.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">Area Unit</span>
                  <select
                    aria-label="Area Unit"
                    value={areaUnit}
                    onChange={(e) => onChangeAreaUnit(e.target.value as AreaUnit)}
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="acres">Acres</option>
                    <option value="ha">Hectares</option>
                    <option value="decimals">Decimals</option>
                    <option value="m2">Square meters</option>
                    <option value="ft2">Square feet</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">Length Unit</span>
                  <select
                    aria-label="Length Unit"
                    value={lengthUnit}
                    onChange={(e) => onChangeLengthUnit(e.target.value as LengthUnit)}
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="m">Meters</option>
                    <option value="ft">Feet</option>
                    <option value="yd">Yards</option>
                    <option value="km">Kilometers</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Coordinate Display Format
                  </span>
                  <select
                    aria-label="Coordinate Display Format"
                    value={preferences.coordFormat}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        coordFormat: e.target.value as UserPreferences['coordFormat'],
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="dd">WGS84 Decimal Degrees</option>
                    <option value="dms">Degrees Minutes Seconds (DMS)</option>
                    <option value="utm">Projected UTM Easting / Northing</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Preferred Coordinate Reference System
                  </span>
                  <select
                    aria-label="Preferred Coordinate Reference System"
                    value={preferences.preferredCrs}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        preferredCrs: e.target.value as PreferredCrsId,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="wgs84_utm_auto">WGS84 / UTM Auto-Zone (EPSG:4326)</option>
                    <option value="arc1960_utm36n">Arc 1960 / UTM Zone 36N — Uganda North &amp; Central (EPSG:21096)</option>
                    <option value="arc1960_utm36s">Arc 1960 / UTM Zone 36S — Uganda South (EPSG:21095)</option>
                    <option value="itrf2020_global">ITRF2020 / IGS20 Global Reference Frame (2026)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Bearing &amp; Azimuth Format
                  </span>
                  <select
                    aria-label="Bearing and Azimuth Format"
                    value={preferences.bearingFormat}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        bearingFormat: e.target.value as BearingDisplayFormat,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value="azimuth_deg">Whole-Circle Azimuth (0.00° – 360.00°)</option>
                    <option value="azimuth_dms">Degrees Minutes Seconds (DDD° MM′ SS″)</option>
                    <option value="quadrant">Quadrant Bearing (N/S ° E/W)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Coordinate Decimal Precision
                  </span>
                  <select
                    aria-label="Coordinate Decimal Precision"
                    value={preferences.coordPrecision}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        coordPrecision: Number(e.target.value) as 5 | 6 | 7,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value={5}>5 decimals (~1.1 meters)</option>
                    <option value={6}>6 decimals (~0.11 meters · recommended)</option>
                    <option value={7}>7 decimals (~0.011 meters · RTK grade)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <label className="space-y-1">
                  <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Default Nearby Geodetic Control Search Radius
                  </span>
                  <select
                    aria-label="Default Nearby Geodetic Control Search Radius"
                    value={preferences.defaultNearbyControlRadiusKm}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        defaultNearbyControlRadiusKm: Number(e.target.value) as 25 | 150 | 500 | 2000 | 0,
                      })
                    }
                    className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                  >
                    <option value={25}>25 kilometers (Local project tie)</option>
                    <option value={150}>150 kilometers (Regional network · default)</option>
                    <option value={500}>500 kilometers (National corridor)</option>
                    <option value={2000}>2,000 kilometers (Continental baselines)</option>
                    <option value={0}>Global ({GLOBAL_GEODETIC_PORTAL_INFO.catalogEdition} network)</option>
                  </select>
                </label>

                <div className="bg-[var(--msb-subtle)] p-3.5 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--msb-secondary)]">
                    Live Format Preview · {previewCoord.label}
                  </div>
                  <div className="font-mono text-[12px] text-[var(--msb-text)]">
                    Position: {formattedPreviewCoord}
                  </div>
                  <div className="font-mono text-[12px] text-[var(--msb-secondary)]">
                    Sample Area: {formatArea(4046.8564, areaUnit)} · Distance: {formatLength(100, lengthUnit)} · Bearing:{' '}
                    {formatSampleBearing(42.35, preferences.bearingFormat)}
                  </div>
                </div>
              </div>

              <p className="text-[12px] text-[var(--msb-secondary)]">
                Internal spatial storage and geodesic area/perimeter calculations remain WGS84 ellipsoidal regardless of active display unit or projection format.
              </p>
            </section>
          )}

          {/* 5. MAPS & OFFLINE */}
          {currentSection === 'maps' && (
            <MapLayersWorkspace
              platform={platform}
              parcels={parcels}
              selectedParcelId={selectedParcelId}
              onUpdatePlatform={onUpdatePlatform}
            />
          )}

          {/* 6. OFFLINE & SYNC — accessible WITHOUT audit.read (N18) */}
          {currentSection === 'offline-sync' && (
            <div className="space-y-3">
              {/* Local Storage Telemetry Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-[var(--msb-surface)] p-4">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--msb-secondary)]">
                    <HardDrive className="w-3.5 h-3.5 text-[#FF6500]" />
                    <span>Device Local Records</span>
                  </div>
                  <div className="mt-1.5 font-mono text-[20px] font-bold text-[var(--msb-text)]">
                    {parcels.length} parcel{parcels.length === 1 ? '' : 's'}
                  </div>
                  <div className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                    {totalRevisionsCount} revision{totalRevisionsCount === 1 ? '' : 's'} · {formatBytesHuman(localStorageBytes)} in localStorage
                  </div>
                </div>

                <div className="bg-[var(--msb-surface)] p-4">
                  <div className="text-[12px] font-semibold text-[var(--msb-secondary)]">
                    Offline Attachments (IndexedDB)
                  </div>
                  <div className="mt-1.5 font-mono text-[20px] font-bold text-[var(--msb-text)]">
                    {blobStats.count} file{blobStats.count === 1 ? '' : 's'}
                  </div>
                  <div className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                    {formatBytesHuman(blobStats.totalBytes)} cached on device
                  </div>
                </div>

                <div className="bg-[var(--msb-surface)] p-4">
                  <div className="text-[12px] font-semibold text-[var(--msb-secondary)]">
                    Sync Queue Status
                  </div>
                  <div className="mt-1.5 font-mono text-[20px] font-bold text-[var(--msb-text)]">
                    {pendingOrFailedSyncCount} pending
                  </div>
                  <div className="text-[12px] text-[var(--msb-secondary)] mt-0.5 truncate">
                    {platform.lastCloudSyncUtc
                      ? `Last synced ${platform.lastCloudSyncUtc.slice(0, 10)}`
                      : 'Local-first (cloud sync optional)'}
                  </div>
                </div>
              </div>

              <section className="bg-[var(--msb-surface)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-bold text-[var(--msb-text)]">
                      Offline Storage &amp; Sync Queue
                    </h2>
                    <p className="text-[12px] text-[var(--msb-secondary)]">
                      Last cloud sync: {platform.lastCloudSyncUtc ? platform.lastCloudSyncUtc : 'Local device only'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {pendingOrFailedSyncCount > 0 && onRetryAllSyncQueue && (
                      <Button variant="secondary" size="sm" disabled={syncBusy} onClick={onRetryAllSyncQueue}>
                        <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                        Retry All ({pendingOrFailedSyncCount})
                      </Button>
                    )}
                    <Button variant="secondary" size="sm" disabled={syncBusy} onClick={() => void onSyncPull()}>
                      Pull Cloud Snapshot
                    </Button>
                    <Button variant="primary" size="sm" disabled={syncBusy} onClick={() => void onSyncPush()}>
                      <CloudUpload className="w-3.5 h-3.5" />
                      {syncBusy ? 'Syncing…' : 'Sync Now'}
                    </Button>
                  </div>
                </div>

                {syncQueue.length === 0 ? (
                  <p className="text-[12px] text-[var(--msb-secondary)] bg-[var(--msb-subtle)] p-3">
                    No pending device sync operations. All local edits are safely saved on this device.
                  </p>
                ) : (
                  <div className="space-y-1.5 text-[13px]">
                    {syncQueue.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 bg-[var(--msb-subtle)] flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-semibold text-[var(--msb-text)]">{item.label}</div>
                          <div className="text-[11px] font-mono text-[var(--msb-secondary)]">
                            {item.entityType} · {item.entityId} · Key: {item.idempotencyKey}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusIndicator
                            status={
                              item.status === 'synced'
                                ? 'approved'
                                : item.status === 'failed' || item.status === 'conflict'
                                  ? 'rejected'
                                  : 'review'
                            }
                            label={item.status}
                          />
                          {(item.status === 'pending' || item.status === 'failed' || item.status === 'local') && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => onRetrySyncQueueItem(item.id)}
                            >
                              <RefreshCw className="w-3 h-3" />
                              Retry
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {syncConflicts.filter((c) => c.status === 'open').length > 0 && (
                <section className="bg-[var(--msb-surface)] p-4 space-y-2.5">
                  <h3 className="text-[14px] font-bold text-[var(--msb-text)]">
                    Open Sync Conflicts ({syncConflicts.filter((c) => c.status === 'open').length})
                  </h3>
                  {syncConflicts
                    .filter((c) => c.status === 'open')
                    .map((c) => (
                      <div
                        key={c.id}
                        className="bg-[var(--msb-subtle)] p-3 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                      >
                        <div>
                          <div className="font-semibold text-[var(--msb-text)]">{c.parcelAlias}</div>
                          <div className="text-[var(--msb-secondary)] font-mono text-[11px]">
                            Local {c.localRevisionId} vs Server {c.serverRevisionId}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => onResolveConflict(c.id, 'keep_local')}>
                            Keep Local
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => onResolveConflict(c.id, 'keep_server')}>
                            Keep Server
                          </Button>
                          <Button size="sm" variant="primary" onClick={() => onResolveConflict(c.id, 'fork')}>
                            Fork Both
                          </Button>
                        </div>
                      </div>
                    ))}
                </section>
              )}

              {deletedParcels.length > 0 && (
                <section className="bg-[var(--msb-surface)] p-4 space-y-2">
                  <h3 className="text-[14px] font-bold text-[var(--msb-text)]">
                    Recoverable Deleted Parcels ({deletedParcels.length})
                  </h3>
                  {deletedParcels.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between text-[12px] bg-[var(--msb-subtle)] px-3 py-2"
                    >
                      <span className="font-medium text-[var(--msb-text)]">{p.revision.alias}</span>
                      <Button variant="secondary" size="sm" onClick={() => onRestoreDeletedParcel(p.id)}>
                        <RotateCcw className="w-3 h-3" />
                        Restore
                      </Button>
                    </div>
                  ))}
                </section>
              )}
            </div>
          )}

          {/* 7. SECURITY */}
          {currentSection === 'security' && (
            <div className="space-y-3 text-[13px]">
              <section className="bg-[var(--msb-surface)] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-bold text-[var(--msb-text)]">
                      Account, Role Permissions &amp; Local Privacy
                    </h2>
                    <p className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                      Markstone preserves full offline capture and local storage without requiring a login. Cloud sync and team roles are strictly opt-in.
                    </p>
                  </div>
                  {onOpenAccountModal && (
                    <Button variant="primary" size="sm" onClick={onOpenAccountModal}>
                      {userEmail ? 'Manage Account' : 'Sign In (Optional)'}
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-[var(--msb-subtle)] p-3.5 space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--msb-secondary)]">
                      Session Identity
                    </div>
                    <div className="text-[13px] font-semibold text-[var(--msb-text)]">
                      {userEmail || 'Local Offline Mode (No Cloud Account)'}
                    </div>
                    <div className="text-[12px] text-[var(--msb-secondary)]">
                      Workspace: {workspace.name} ({workspace.tier})
                    </div>
                  </div>

                  <div className="bg-[var(--msb-subtle)] p-3.5 space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--msb-secondary)]">
                      Active Access Role
                    </div>
                    <div className="text-[13px] font-semibold text-[var(--msb-text)]">
                      {ROLE_LABELS[role]}
                    </div>
                    <div className="text-[12px] text-[var(--msb-secondary)]">
                      Actor attribution: {actorName}
                    </div>
                  </div>
                </div>

                <div className="bg-[var(--msb-subtle)] p-3.5 space-y-2">
                  <div className="text-[12px] font-semibold text-[var(--msb-text)]">
                    Effective Permissions for {ROLE_LABELS[role]}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[12px]">
                    {[
                      { label: 'Capture & Edit Parcels', allowed: canEditSurvey },
                      { label: 'Approve QA Revisions', allowed: canApprove },
                      { label: 'Share Deliverables & Exports', allowed: canShareDeliverables },
                      { label: 'Manage Team & Roles', allowed: canManageTeam },
                      { label: 'Manage API Keys & Webhooks', allowed: canManageApiKeys },
                      { label: 'Read Workspace Audit Log', allowed: canReadAudit },
                    ].map((perm) => (
                      <div
                        key={perm.label}
                        className="bg-[var(--msb-surface)] px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <span className="text-[var(--msb-text)]">{perm.label}</span>
                        <span
                          className={`font-semibold text-[11px] ${
                            perm.allowed ? 'text-[var(--msb-text)]' : 'text-[var(--msb-secondary)]'
                          }`}
                        >
                          {perm.allowed ? 'Allowed' : 'Restricted'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="bg-[var(--msb-surface)] p-4 sm:p-5 space-y-3">
                <h3 className="text-[14px] font-bold text-[var(--msb-text)]">
                  Verified Local Backup &amp; Cache Maintenance
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-[var(--msb-subtle)] p-3.5 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-[13px] font-semibold text-[var(--msb-text)]">
                        Download Verified Local Backup (SHA-256)
                      </div>
                      <p className="text-[12px] text-[var(--msb-secondary)]">
                        Export all {parcels.length} workspace parcels and {totalRevisionsCount} immutable revision histories into a portable JSON archive with a SHA-256 integrity digest.
                      </p>
                    </div>
                    <div>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={backupBusy}
                        onClick={() => void handleDownloadVerifiedBackup()}
                      >
                        <Download className="w-3.5 h-3.5" />
                        {backupBusy ? 'Generating Archive…' : 'Download Verified Backup (.json)'}
                      </Button>
                    </div>
                  </div>

                  <div className="bg-[var(--msb-subtle)] p-3.5 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-[13px] font-semibold text-[var(--msb-text)]">
                        Clear Temporary Draft Cache
                      </div>
                      <p className="text-[12px] text-[var(--msb-secondary)]">
                        Removes only unsaved temporary field draft checkpoints. Never deletes saved parcels, immutable observations, or workspace records.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!confirmClearCache ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setConfirmClearCache(true)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Clear Draft Cache
                        </Button>
                      ) : (
                        <>
                          <Button variant="primary" size="sm" onClick={handleClearTransientCache}>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Confirm Clear Cache
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmClearCache(false)}
                          >
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* 8. SUBSCRIPTION */}
          {currentSection === 'subscription' && (
            <SaasOperationsWorkspace
              workspaceId={workspace.id}
              workspaceSettings={workspace.settings}
              parcels={parcels}
              clients={clients}
              projects={projects}
              areaUnit={areaUnit}
              shapefileExportCount={shapefileExportCount}
              apiCallCount={apiCallCount}
              initialTab="billing"
              onOperationsChange={onOperationsChange}
              onOpenParcel={(parcelId) =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'land',
                  parcelId,
                  tab: 'overview',
                })
              }
              onOpenSubdivision={(parcelId) =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'surveys',
                  view: 'new',
                  parcelId,
                })
              }
            />
          )}

          {/* 9. TEAM & ACCESS */}
          {currentSection === 'team' && (
            <TeamSettingsWorkspace
              mode="team"
              platform={platform}
              onUpdatePlatform={onUpdatePlatform}
              userEmail={userEmail}
            />
          )}

          {/* 10. INTEGRATIONS */}
          {currentSection === 'integrations' && (
            <div className="space-y-3 text-[13px]">
              {/* NTRIP / RTK Caster Configuration */}
              <section className="bg-[var(--msb-surface)] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-bold text-[var(--msb-text)] flex items-center gap-2">
                      <Radio className="w-4 h-4 text-[#FF6500]" />
                      <span>External GNSS / RTK NTRIP Caster Profile (Device-Local)</span>
                    </h2>
                    <p className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                      Configure differential RTK correction endpoints for Bluetooth/USB GNSS receivers. Personal caster credentials stay strictly on your receiver/device and are never stored in the repository or exports.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setNtripDraft({ ...DEFAULT_NTRIP_PROFILE, enabled: true });
                      setNotice(
                        'Loaded Uganda MLHUD UGRF CORS preset (ugrf.mlhud.go.ug:2101). Select your nearest mountpoint and click Save Profile.'
                      );
                    }}
                  >
                    Load Uganda MLHUD Preset
                  </Button>
                </div>

                <form onSubmit={handleSaveNtripProfile} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <label className="space-y-1">
                      <span className="text-[12px] font-semibold text-[var(--msb-text)]">Profile Name</span>
                      <input
                        type="text"
                        value={ntripDraft.label}
                        onChange={(e) => setNtripDraft({ ...ntripDraft, label: e.target.value })}
                        className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[12px] font-semibold text-[var(--msb-text)]">Caster Host</span>
                      <input
                        type="text"
                        value={ntripDraft.host}
                        onChange={(e) => setNtripDraft({ ...ntripDraft, host: e.target.value })}
                        placeholder="ugrf.mlhud.go.ug"
                        className="w-full h-9 px-2.5 font-mono bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[12px] font-semibold text-[var(--msb-text)]">Port</span>
                      <input
                        type="number"
                        min={1}
                        max={65535}
                        value={ntripDraft.port}
                        onChange={(e) =>
                          setNtripDraft({ ...ntripDraft, port: Number(e.target.value) || 2101 })
                        }
                        className="w-full h-9 px-2.5 font-mono bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                        Mountpoint (Uganda CORS or Custom)
                      </span>
                      <select
                        aria-label="NTRIP Mountpoint"
                        value={
                          UGANDA_NTRIP_MOUNTPOINTS.some((m) => m.code === ntripDraft.mountpoint)
                            ? ntripDraft.mountpoint
                            : 'CUSTOM'
                        }
                        onChange={(e) => {
                          if (e.target.value !== 'CUSTOM') {
                            setNtripDraft({ ...ntripDraft, mountpoint: e.target.value });
                          }
                        }}
                        className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                      >
                        {UGANDA_NTRIP_MOUNTPOINTS.map((m) => (
                          <option key={m.code} value={m.code}>
                            {m.label}
                          </option>
                        ))}
                        <option value="CUSTOM">Custom Mountpoint…</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                        Mountpoint Code
                      </span>
                      <input
                        type="text"
                        value={ntripDraft.mountpoint}
                        onChange={(e) =>
                          setNtripDraft({ ...ntripDraft, mountpoint: e.target.value.toUpperCase() })
                        }
                        className="w-full h-9 px-2.5 font-mono bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[12px] font-semibold text-[var(--msb-text)]">
                        Correction Stream Format
                      </span>
                      <select
                        aria-label="Correction Stream Format"
                        value={ntripDraft.streamFormat}
                        onChange={(e) =>
                          setNtripDraft({
                            ...ntripDraft,
                            streamFormat: e.target.value as 'RTCM3.3' | 'RTCM3.2',
                          })
                        }
                        className="w-full h-9 px-2.5 bg-[var(--msb-subtle)] text-[var(--msb-text)]"
                      >
                        <option value="RTCM3.3">RTCM 3.3 MSM (GPS + GLONASS + Galileo + BeiDou)</option>
                        <option value="RTCM3.2">RTCM 3.2 (Legacy receivers)</option>
                      </select>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--msb-text)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={ntripDraft.enabled}
                        onChange={(e) => setNtripDraft({ ...ntripDraft, enabled: e.target.checked })}
                      />
                      <span>Enable this NTRIP caster profile for external RTK receivers</span>
                    </label>
                    <Button type="submit" variant="primary" size="sm">
                      Save Local NTRIP Profile
                    </Button>
                  </div>
                </form>
              </section>

              {/* Official Geodetic Control Portals & CSV Import */}
              <section className="bg-[var(--msb-surface)] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[14px] font-bold text-[var(--msb-text)]">
                      Official Geodetic Control Networks &amp; CSV Import (2026)
                    </h3>
                    <p className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                      Markstone includes {GLOBAL_GEODETIC_CONTROL_POINTS.length} preloaded {GLOBAL_GEODETIC_PORTAL_INFO.catalogEdition} reference stations across 6 continents ({ugandaStationCount} Uganda MLHUD UGRF hubs + published IGS20/ITRF2020 global stations). Register directly on official national geodetic portals to download verified CSV coordinates and import them locally.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'tools',
                        tab: 'control-points',
                      })
                    }
                  >
                    Open Control Register &amp; Import CSV
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12px]">
                  <div className="bg-[var(--msb-subtle)] p-3 space-y-1">
                    <div className="font-bold text-[var(--msb-text)]">Uganda MLHUD UGRF Portal</div>
                    <div className="text-[var(--msb-secondary)]">
                      Official CORS &amp; passive geodetic monument CSV downloads (direct user signup required).
                    </div>
                    <a
                      href="https://ugrf.mlhud.go.ug/sbc"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[var(--msb-link)] hover:underline pt-1"
                    >
                      <span>ugrf.mlhud.go.ug/sbc</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="bg-[var(--msb-subtle)] p-3 space-y-1">
                    <div className="font-bold text-[var(--msb-text)]">IGS20 Global GNSS Network</div>
                    <div className="text-[var(--msb-secondary)]">
                      Published SINEX / IGS20 tracking station coordinates and site logs worldwide.
                    </div>
                    <a
                      href="https://network.igs.org"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[var(--msb-link)] hover:underline pt-1"
                    >
                      <span>network.igs.org</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="bg-[var(--msb-subtle)] p-3 space-y-1">
                    <div className="font-bold text-[var(--msb-text)]">ITRF2020 Reference Frame</div>
                    <div className="text-[var(--msb-secondary)]">
                      International Terrestrial Reference Frame coordinates &amp; plate velocity models.
                    </div>
                    <a
                      href="https://itrf.ign.fr"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[var(--msb-link)] hover:underline pt-1"
                    >
                      <span>itrf.ign.fr</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </section>

              {/* GIS, CAD & API Exchange Shortcuts */}
              <section className="bg-[var(--msb-surface)] p-4 sm:p-5 space-y-3">
                <div>
                  <h3 className="text-[14px] font-bold text-[var(--msb-text)]">
                    GIS, CAD &amp; API Exchange Capabilities
                  </h3>
                  <p className="text-[12px] text-[var(--msb-secondary)] mt-0.5">
                    Jump directly to supported geospatial interchange formats, custom basemap tile layers, and API webhooks.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[12px]">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'reports',
                      })
                    }
                    className="text-left bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] p-3.5 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="font-bold text-[var(--msb-text)]">GIS &amp; CAD Exports</div>
                    <div className="text-[var(--msb-secondary)]">
                      Export WGS84 GeoJSON, ESRI Shapefile (.zip), AutoCAD DXF, CSV, and Deed Plans.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'settings',
                        settingsSection: 'maps',
                      })
                    }
                    className="text-left bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] p-3.5 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="font-bold text-[var(--msb-text)]">WMS / XYZ Basemaps</div>
                    <div className="text-[var(--msb-secondary)]">
                      Attach custom orthophoto, cadastral WMS, and offline XYZ map tile servers.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'settings',
                        settingsSection: visibleSections.includes('developer') ? 'developer' : 'offline-sync',
                      })
                    }
                    className="text-left bg-[var(--msb-subtle)] hover:bg-[var(--msb-selected)] p-3.5 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="font-bold text-[var(--msb-text)]">
                      {visibleSections.includes('developer') ? 'REST API & Webhooks' : 'Offline Sync & Export'}
                    </div>
                    <div className="text-[var(--msb-secondary)]">
                      {visibleSections.includes('developer')
                        ? 'Configure scoped API tokens, outbound parcel webhooks, and OpenAPI sandbox.'
                        : 'Manage local synchronization and portable workspace archives.'}
                    </div>
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* 11. DEVELOPER */}
          {currentSection === 'developer' && (
            <div className="space-y-3">
              <section className="bg-[var(--msb-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h2 className="text-[14px] font-bold text-[var(--msb-text)]">
                    Dedicated Developer Workspace
                  </h2>
                  <p className="text-[12px] text-[var(--msb-secondary)]">
                    Manage OAuth/API applications, scoped credentials, live OpenAPI sandbox, outbound webhooks, redacted delivery logs, and API quotas without cluttering field navigation.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    onNavigate({
                      surface: 'developer',
                      workspaceId: workspace.id,
                      destination: 'dashboard',
                      developerSection: 'overview',
                    })
                  }
                >
                  <Code2 className="w-3.5 h-3.5" />
                  Open Developer Workspace
                </Button>
              </section>

              <ApiGisHubWorkspace
                workspaceId={workspace.id}
                parcels={parcels}
                selectedParcelId={selectedParcelId}
                areaUnit={areaUnit}
                initialTab={activeTab === 'webhooks' ? 'webhooks' : 'api'}
                canManageApiKeys={canManageApiKeys}
                onImportRevisions={onImportRevisions}
                onApiActivity={onApiActivity}
                onShapefileExported={onShapefileExported}
                onAuditRecord={onAudit}
                onOpenReviewWorkspace={() =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: workspace.id,
                    destination: 'reports',
                    tab: 'print',
                  })
                }
              />
            </div>
          )}

          {/* 12. AUDIT LOG */}
          {currentSection === 'audit' && canReadAudit && (
            <QualitySyncWorkspace
              workspaceId={workspace.id}
              initialTab="sync-audit"
              parcels={parcels}
              deletedParcels={deletedParcels}
              areaUnit={areaUnit}
              reviews={qualityReviews}
              auditEvents={auditEvents}
              syncConflicts={syncConflicts}
              workspaceSettings={workspace.settings}
              currentRole={role}
              actorName={actorName}
              canApprove={canApprove}
              canReadAudit={canReadAudit}
              isSignedIn={Boolean(userEmail)}
              lastCloudSyncUtc={platform.lastCloudSyncUtc}
              syncBusy={syncBusy}
              onRecordReview={() => {}}
              onPushCloudSync={onSyncPush}
              onPullCloudSync={onSyncPull}
              onResolveConflict={onResolveConflict}
              onRestoreDeletedParcel={onRestoreDeletedParcel}
              onOpenBackupSettings={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'settings',
                  settingsSection: 'security',
                })
              }
            />
          )}
        </div>
      </div>
    </div>
  );
};
