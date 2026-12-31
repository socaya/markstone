import React, { useMemo, useState } from 'react';
import {
  CloudUpload,
  Code2,
  Compass,
  CreditCard,
  Database,
  Globe2,
  Layers,
  RefreshCw,
  RotateCcw,
  Ruler,
  Settings,
  Shield,
  Users,
  Webhook,
} from 'lucide-react';
import {
  ALL_SETTINGS_SECTIONS,
  canAccessSettingsSection,
  isNavV2Enabled,
  setNavV2Enabled,
  type AccessContext,
  type CanonicalLocation,
  type SettingsSection,
} from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import type { UserPreferences } from '../engine/localStore';
import type { PlatformState } from '../engine/platformStore';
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
  Badge,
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
  onResolveConflict: (id: string, res: 'keep_local' | 'keep_server' | 'fork') => void;
  onRestoreDeletedParcel: (id: string) => void;
  onImportRevisions: (revisions: ParcelRevision[], sourceLabel: string) => void;
  onShapefileExported: () => void;
  onApiActivity: () => void;
  onAudit: (action: string, targetType: string, targetId: string, summary: string) => void;
  onOperationsChange: () => void;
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
  onResolveConflict,
  onRestoreDeletedParcel,
  onImportRevisions,
  onShapefileExported,
  onApiActivity,
  onAudit,
  onOperationsChange,
  navV2Enabled,
  onToggleNavV2,
}) => {
  const [localNavV2Flag, setLocalNavV2Flag] = useState<boolean>(() => isNavV2Enabled());
  const navV2Flag = typeof navV2Enabled === 'boolean' ? navV2Enabled : localNavV2Flag;
  const [notice, setNotice] = useState<string | null>(null);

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

  return (
    <div className="space-y-3">
      <PageHeader
        title="Settings"
        description={`${workspace.name} · ${workspace.experience === 'personal' ? 'Personal Workspace' : 'Professional Workspace'}`}
      />

      {notice && (
        <NoticeBanner tone="info" onDismiss={() => setNotice(null)}>
          {notice}
        </NoticeBanner>
      )}

      {/* Narrow-screen single-column section picker (v3.0 Beyond the mock-ups) */}
      <div className="lg:hidden bg-ms-surface border border-ms-border rounded-[6px] p-2.5">
        <label className="block space-y-1">
          <span className="text-[11.5px] font-semibold text-ms-secondary">Settings section</span>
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
            className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
          >
            {visibleSections.map((sec) => (
              <option key={sec} value={sec}>
                {SECTION_META[sec].label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[210px_minmax(0,1fr)] gap-3 items-start">
        <nav
          aria-label="Settings sections"
          className="hidden lg:flex bg-ms-surface border border-ms-border rounded-[6px] p-1.5 flex-col gap-0.5"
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
                className={`flex items-center gap-2 px-2.5 py-2 text-[12.5px] whitespace-nowrap text-left border-l-[3px] cursor-pointer ${
                  active
                    ? 'bg-ms-brand-subtle text-ms-ink border-l-[var(--msb-action)] font-bold'
                    : 'text-ms-secondary border-l-transparent font-medium hover:bg-ms-surface-hover hover:text-ms-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {meta.label}
              </button>
            );
          })}
        </nav>

        <div className="min-w-0 space-y-3">
          {currentSection === 'general' && (
            <div className="space-y-3">
              <TeamSettingsWorkspace
                mode="settings"
                platform={platform}
                onUpdatePlatform={onUpdatePlatform}
                onSyncPush={async () => {
                  await onSyncPush();
                }}
                onSyncPull={async () => {
                  await onSyncPull();
                }}
                syncBusy={syncBusy}
                userEmail={userEmail}
              />

              <section className="bg-ms-surface border border-ms-border p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-[13.5px] font-semibold text-ms-ink">
                    Navigation Shell Feature Flag (Rollback Control)
                  </h3>
                  <p className="text-[12px] text-ms-secondary">
                    Workspace experience: <strong>{workspace.experience}</strong>. Toggle the
                    contextual Navigation V2 shell reversibly without modifying any saved records.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const next = !navV2Flag;
                    setNavV2Enabled(next);
                    setLocalNavV2Flag(next);
                    onToggleNavV2?.(next);
                    setNotice(
                      next
                        ? 'Navigation V2 restored live without modifying any saved records.'
                        : 'Switched live to Classic Legacy Navigation. All saved parcels, surveys, projects, and settings remain intact.'
                    );
                  }}
                >
                  {navV2Flag ? 'Switch to Classic Navigation' : 'Restore Navigation V2'}
                </Button>
              </section>
            </div>
          )}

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

          {currentSection === 'survey-defaults' && (
            <section className="bg-ms-surface border border-ms-border p-4 space-y-3 text-[12.5px]">
              <h2 className="text-[14px] font-semibold text-ms-ink">Survey Capture Defaults</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] font-medium text-ms-secondary">
                    Default GNSS Accuracy Gate
                  </span>
                  <select
                    value={preferences.gnssGateM}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        gnssGateM: Number(e.target.value) as 3 | 5 | 10,
                      })
                    }
                    className="w-full h-8 px-2.5 text-ms-ink"
                  >
                    <option value={3}>3.0 m (High-precision RTK / DGPS)</option>
                    <option value={5}>5.0 m (Standard GNSS field capture)</option>
                    <option value={10}>10.0 m (Reconnaissance / canopy)</option>
                  </select>
                </label>
              </div>
              <p className="text-[12px] text-ms-secondary">
                All observations are stored locally on this device first without requiring cloud sign-in.
                Immutable observation records are always preserved separately from edited boundaries.
              </p>
            </section>
          )}

          {currentSection === 'units-crs' && (
            <section className="bg-ms-surface border border-ms-border p-4 space-y-3 text-[12.5px]">
              <h2 className="text-[14px] font-semibold text-ms-ink">
                Measurement Units &amp; Coordinate Display
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="text-[11.5px] font-medium text-ms-secondary">Area Unit</span>
                  <select
                    value={areaUnit}
                    onChange={(e) => onChangeAreaUnit(e.target.value as AreaUnit)}
                    className="w-full h-8 px-2.5 text-ms-ink"
                  >
                    <option value="ha">Hectares (ha)</option>
                    <option value="acres">Acres (ac)</option>
                    <option value="m2">Square Metres (m²)</option>
                    <option value="decimals">Decimals (dec)</option>
                    <option value="ft2">Square Feet (ft²)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] font-medium text-ms-secondary">Length Unit</span>
                  <select
                    value={lengthUnit}
                    onChange={(e) => onChangeLengthUnit(e.target.value as LengthUnit)}
                    className="w-full h-8 px-2.5 text-ms-ink"
                  >
                    <option value="m">Metres (m)</option>
                    <option value="ft">Feet (ft)</option>
                    <option value="yd">Yards (yd)</option>
                    <option value="km">Kilometres (km)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-[11.5px] font-medium text-ms-secondary">Coordinate Format</span>
                  <select
                    value={preferences.coordFormat}
                    onChange={(e) =>
                      onUpdatePreferences({
                        ...preferences,
                        coordFormat: e.target.value as UserPreferences['coordFormat'],
                      })
                    }
                    className="w-full h-8 px-2.5 text-ms-ink"
                  >
                    <option value="dd">WGS84 Decimal Degrees</option>
                    <option value="dms">Degrees Minutes Seconds (DMS)</option>
                    <option value="utm">UTM Easting / Northing</option>
                  </select>
                </label>
              </div>
              <p className="text-[12px] text-ms-secondary">
                Internal spatial storage and calculations remain WGS84 ellipsoidal regardless of display unit.
              </p>
            </section>
          )}

          {currentSection === 'maps' && (
            <MapLayersWorkspace
              platform={platform}
              parcels={parcels}
              selectedParcelId={selectedParcelId}
              onUpdatePlatform={onUpdatePlatform}
            />
          )}

          {/* OFFLINE & SYNC — accessible WITHOUT audit.read (N18) */}
          {currentSection === 'offline-sync' && (
            <div className="space-y-3">
              <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14px] font-semibold text-ms-ink">
                      Offline Storage &amp; Sync Queue
                    </h2>
                    <p className="text-[12px] text-ms-secondary">
                      Last cloud sync: {platform.lastCloudSyncUtc ? platform.lastCloudSyncUtc : 'Local device only'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" disabled={syncBusy} onClick={() => void onSyncPull()}>
                      Pull Latest
                    </Button>
                    <Button variant="primary" size="sm" disabled={syncBusy} onClick={() => void onSyncPush()}>
                      <CloudUpload className="w-3.5 h-3.5" />
                      {syncBusy ? 'Syncing…' : 'Sync Now'}
                    </Button>
                  </div>
                </div>

                {syncQueue.length === 0 ? (
                  <p className="text-[12px] text-ms-secondary">
                    No pending device sync operations. Local edits are safely saved on this device.
                  </p>
                ) : (
                  <div className="divide-y divide-ms-border text-[12.5px]">
                    {syncQueue.map((item) => (
                      <div key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-medium text-ms-ink">{item.label}</div>
                          <div className="text-[11px] font-mono text-ms-muted">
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
                              variant="outline"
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
                <section className="bg-ms-surface border border-ms-border p-4 space-y-2.5">
                  <h3 className="text-[13.5px] font-semibold text-ms-ink">
                    Open Sync Conflicts ({syncConflicts.filter((c) => c.status === 'open').length})
                  </h3>
                  {syncConflicts
                    .filter((c) => c.status === 'open')
                    .map((c) => (
                      <div key={c.id} className="bg-ms-surface-secondary p-3 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <div>
                          <div className="font-medium text-ms-ink">{c.parcelAlias}</div>
                          <div className="text-ms-muted font-mono text-[11px]">
                            Local {c.localRevisionId} vs Server {c.serverRevisionId}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => onResolveConflict(c.id, 'keep_local')}>
                            Keep Local
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => onResolveConflict(c.id, 'keep_server')}>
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
                <section className="bg-ms-surface border border-ms-border p-4 space-y-2">
                  <h3 className="text-[13.5px] font-semibold text-ms-ink">
                    Recoverable Deleted Parcels ({deletedParcels.length})
                  </h3>
                  {deletedParcels.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-[12px] py-1">
                      <span className="text-ms-ink">{p.revision.alias}</span>
                      <Button variant="outline" size="sm" onClick={() => onRestoreDeletedParcel(p.id)}>
                        <RotateCcw className="w-3 h-3" />
                        Restore
                      </Button>
                    </div>
                  ))}
                </section>
              )}
            </div>
          )}

          {currentSection === 'security' && (
            <section className="bg-ms-surface border border-ms-border p-4 space-y-2 text-[12.5px]">
              <h2 className="text-[14px] font-semibold text-ms-ink">Account &amp; Local Privacy</h2>
              <p className="text-ms-secondary">
                Signed-in account: <strong className="text-ms-ink">{userEmail || 'Local Offline Mode (No Cloud Account)'}</strong>
              </p>
              <p className="text-ms-secondary">
                Markstone preserves full offline capture and local storage without requiring a login.
                Cloud sync and role-based team collaboration are strictly opt-in.
              </p>
            </section>
          )}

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

          {currentSection === 'team' && (
            <TeamSettingsWorkspace
              mode="team"
              platform={platform}
              onUpdatePlatform={onUpdatePlatform}
              userEmail={userEmail}
            />
          )}

          {currentSection === 'integrations' && (
            <section className="bg-ms-surface border border-ms-border p-4 space-y-3 text-[12.5px]">
              <h2 className="text-[14px] font-semibold text-ms-ink">GIS &amp; Receiver Integrations</h2>
              <p className="text-ms-secondary">
                Manage WMS/XYZ basemaps under Maps &amp; Offline, or configure REST API keys and outbound
                webhooks under Developer.
              </p>
              <div className="flex flex-wrap gap-2">
                <Badge tone="neutral">WGS84 GeoJSON</Badge>
                <Badge tone="neutral">ESRI Shapefile</Badge>
                <Badge tone="neutral">AutoCAD DXF</Badge>
                <Badge tone="neutral">External GNSS / RTK NMEA</Badge>
              </div>
            </section>
          )}

          {currentSection === 'developer' && (
            <div className="space-y-3">
              <section className="bg-ms-surface border border-ms-border p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h2 className="text-[14px] font-semibold text-ms-ink">
                    Dedicated Developer Workspace
                  </h2>
                  <p className="text-[12px] text-ms-secondary">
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
                  destination: 'reports',
                  tab: 'print',
                })
              }
            />
          )}
        </div>
      </div>
    </div>
  );
};
