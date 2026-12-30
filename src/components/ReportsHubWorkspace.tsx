import React, { useMemo, useState } from 'react';
import {
  Download,
  FileArchive,
  FileOutput,
  FileText,
  Printer,
  Share2,
} from 'lucide-react';
import { resolveAndDownloadDeliverable } from '../engine/deliverableGenerator';
import type { CanonicalLocation } from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import { validateAndAnalyzeRevision } from '../engine/surveyEngine';
import type { UserPreferences } from '../engine/localStore';
import type { PlatformState } from '../engine/platformStore';
import type {
  AreaUnit,
  ClientDirectoryRecord,
  DeliverableRecord,
  LengthUnit,
  LocalParcelRecord,
  ParcelRevision,
  ShareGrantRecord,
  SurveyProjectRecord,
  SurveyRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { ApiGisHubWorkspace } from './ApiGisHubWorkspace';
import { DocumentsLibraryWorkspace } from './DocumentsLibraryWorkspace';
import { ReviewWorkspace } from './ReviewWorkspace';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';
import { Table } from './ui/Table';

type ReportsTab = 'outputs' | 'print' | 'export' | 'documents' | 'shares';

interface ReportsHubWorkspaceProps {
  workspace: WorkspaceTenant;
  platform: PlatformState;
  role: WorkspaceRole;
  deliverables: DeliverableRecord[];
  surveys: SurveyRecord[];
  projects: SurveyProjectRecord[];
  clients: ClientDirectoryRecord[];
  parcels: LocalParcelRecord[];
  shareGrants: ShareGrantRecord[];
  selectedParcelId: string;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  preferences: UserPreferences;
  activeTab?: string;
  onNavigate: (loc: CanonicalLocation) => void;
  onSelectParcel: (parcelId: string) => void;
  onUpdatePlatform: (next: PlatformState) => void;
  onImportRevisions: (revisions: ParcelRevision[], sourceLabel: string) => void;
  onUpdatePreferences: (next: UserPreferences) => void;
  onRestoreBackup: (restored: LocalParcelRecord[], summary: string) => void;
  onRevokeShare: (grantId: string) => void;
  onShapefileExported: () => void;
  onApiActivity: () => void;
  onAudit: (action: string, targetType: string, targetId: string, summary: string) => void;
}

export const ReportsHubWorkspace: React.FC<ReportsHubWorkspaceProps> = ({
  workspace,
  platform,
  role,
  deliverables,
  surveys,
  projects,
  clients,
  parcels,
  shareGrants,
  selectedParcelId,
  areaUnit,
  lengthUnit,
  preferences,
  activeTab,
  onNavigate,
  onSelectParcel,
  onUpdatePlatform,
  onImportRevisions,
  onUpdatePreferences,
  onRestoreBackup,
  onRevokeShare,
  onShapefileExported,
  onApiActivity,
  onAudit,
}) => {
  const isPersonal = workspace.experience === 'personal';
  const canReadClients = hasPermission(role, 'clients.read');
  const canReadProjects = hasPermission(role, 'projects.read');
  const canManageSharing = hasPermission(role, 'sharing.manage');
  const [downloadNotice, setDownloadNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const handleDownloadDeliverable = async (d: DeliverableRecord) => {
    const surv = surveys.find((s) => s.id === d.surveyId) ?? null;
    const fallbackParcel = surv?.parcelId ? parcels.find((p) => p.id === surv.parcelId) ?? null : null;
    const res = await resolveAndDownloadDeliverable({
      deliverable: d,
      survey: surv,
      workspace,
      fallbackParcel,
      areaUnit,
    });
    if (!res.ok) {
      setDownloadNotice({ tone: 'error', text: res.error });
      return;
    }
    setDownloadNotice({
      tone: 'success',
      text: `Downloaded ${res.fileName} (${res.byteLength.toLocaleString()} bytes · SHA-256 ${res.sha256.slice(0, 12)}…).`,
    });
    onAudit('deliverable.downloaded', 'deliverable', d.id, `Downloaded ${res.fileName} (${res.byteLength} bytes).`);
  };

  const currentTab: ReportsTab = useMemo(() => {
    if (activeTab === 'print') return 'print';
    if (activeTab === 'export') return 'export';
    if (activeTab === 'documents') return 'documents';
    if (activeTab === 'shares' && !isPersonal && canManageSharing) return 'shares';
    return 'outputs';
  }, [activeTab, isPersonal, canManageSharing]);

  const [query, setQuery] = useState('');
  const [filterProjectId, setFilterProjectId] = useState('all');
  const [filterFormat, setFilterFormat] = useState('all');

  const activeParcel = useMemo(
    () => parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null,
    [parcels, selectedParcelId]
  );
  const activeAnalysis = useMemo(
    () => (activeParcel ? validateAndAnalyzeRevision(activeParcel.revision) : null),
    [activeParcel]
  );

  const filteredDeliverables = useMemo(() => {
    const q = query.trim().toLowerCase();
    return deliverables.filter((d) => {
      if (filterProjectId !== 'all' && d.projectId !== filterProjectId) return false;
      if (filterFormat !== 'all' && d.format !== filterFormat) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.format.toLowerCase().includes(q)
      );
    });
  }, [deliverables, query, filterProjectId, filterFormat]);

  const setTab = (tab: ReportsTab) => {
    onNavigate({
      surface: 'workspace',
      workspaceId: workspace.id,
      destination: 'reports',
      tab,
    });
  };

  const tabs: { id: ReportsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'outputs', label: isPersonal ? 'My Outputs' : 'Deliverables', icon: FileOutput },
    { id: 'print', label: 'Print Plans', icon: Printer },
    { id: 'export', label: 'Export Centre', icon: FileArchive },
    { id: 'documents', label: 'Document Library', icon: FileText },
    ...(!isPersonal && canManageSharing
      ? [{ id: 'shares' as ReportsTab, label: 'Active Shares', icon: Share2 }]
      : []),
  ];

  return (
    <div className="space-y-3">
      <PageHeader
        title="Reports & Outputs"
        description={
          isPersonal
            ? 'Review your generated outputs, print scaled survey plans, export GIS/CAD files, and manage local documents.'
            : 'Canonical survey deliverables, scaled print plans, GIS/CAD exports, document library, and revision-pinned shares.'
        }
      />

      <div className="bg-ms-surface border border-ms-border px-2 flex items-center gap-1 overflow-x-auto" role="tablist">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = currentTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-[12.5px] font-medium border-b-2 whitespace-nowrap ${
                active
                  ? 'border-ms-brand text-ms-brand'
                  : 'border-transparent text-ms-secondary hover:text-ms-ink'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {currentTab === 'outputs' && (
        <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search outputs by title or ID…"
                className="h-7 w-56 px-2.5 text-[12px]"
              />
              {!isPersonal && canReadProjects && (
                <select
                  aria-label="Filter by project"
                  value={filterProjectId}
                  onChange={(e) => setFilterProjectId(e.target.value)}
                  className="h-7 px-2 text-[12px]"
                >
                  <option value="all">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.title}
                    </option>
                  ))}
                </select>
              )}
              <select
                aria-label="Filter by format"
                value={filterFormat}
                onChange={(e) => setFilterFormat(e.target.value)}
                className="h-7 px-2 text-[12px]"
              >
                <option value="all">All Formats</option>
                <option value="deed_plan_pdf">PDF Plan</option>
                <option value="geojson">GeoJSON</option>
                <option value="dxf">AutoCAD DXF</option>
                <option value="shapefile_zip">ESRI Shapefile</option>
                <option value="coordinate_schedule_csv">CSV Coordinates</option>
              </select>
            </div>
            <span className="text-[11.5px] text-ms-muted">
              {filteredDeliverables.length} canonical output(s)
            </span>
          </div>

          {downloadNotice && (
            <div className="px-3 pt-2">
              <NoticeBanner tone={downloadNotice.tone} onDismiss={() => setDownloadNotice(null)}>
                {downloadNotice.text}
              </NoticeBanner>
            </div>
          )}

          <Table<DeliverableRecord>
            paginate
            defaultPageSize={25}
            tableId="reports.deliverables"
            columnVisibilityToggle
            rows={filteredDeliverables}
            rowKey={(d) => d.id}
            empty={
              <>Generate outputs inside any Survey&rsquo;s Outputs tab or print a deed plan in Print Plans.</>
            }
            columns={[
              {
                id: 'deliverable',
                header: 'Deliverable',
                sortable: true,
                sortKey: (d) => d.title,
                cell: (d) => (
                  <>
                    <div className="font-medium text-ms-ink">
                      {d.title}{' '}
                      {d.watermarked && (
                        <span className="text-[11px] font-normal text-ms-warning">
                          (DRAFT — UNAPPROVED)
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-ms-muted">
                      {d.id} · v{d.fileVersion} · {d.generatedAtUtc.slice(0, 10)}
                    </div>
                  </>
                ),
              },
              {
                id: 'source',
                header: 'Source Survey & Revision',
                sortable: true,
                sortKey: (d) => {
                  const surv = surveys.find((s) => s.id === d.surveyId);
                  return surv?.title ?? d.surveyId;
                },
                cell: (d) => {
                  const surv = surveys.find((s) => s.id === d.surveyId);
                  return surv ? (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({
                          surface: 'workspace',
                          workspaceId: workspace.id,
                          destination: 'surveys',
                          surveyId: surv.id,
                          tab: 'outputs',
                          revisionId: d.surveyRevisionId,
                        })
                      }
                      className="text-ms-brand hover:underline text-left"
                    >
                      {surv.title} ({d.surveyRevisionId})
                    </button>
                  ) : (
                    <span className="font-mono text-[11.5px] text-ms-secondary">
                      {d.surveyId} ({d.surveyRevisionId})
                    </span>
                  );
                },
              },
              ...(!isPersonal && canReadProjects
                ? [
                    {
                      id: 'project',
                      header: 'Project',
                      sortable: true,
                      sortKey: (d: DeliverableRecord) => {
                        const proj = d.projectId
                          ? projects.find((p) => p.id === d.projectId)
                          : null;
                        return proj?.code ?? '';
                      },
                      cell: (d: DeliverableRecord) => {
                        const proj = d.projectId
                          ? projects.find((p) => p.id === d.projectId)
                          : null;
                        return <span className="text-ms-secondary">{proj ? proj.code : '—'}</span>;
                      },
                    },
                  ]
                : []),
              ...(!isPersonal && canReadClients
                ? [
                    {
                      id: 'client',
                      header: 'Client',
                      sortable: true,
                      sortKey: (d: DeliverableRecord) => {
                        const proj = d.projectId
                          ? projects.find((p) => p.id === d.projectId)
                          : null;
                        const cli = proj ? clients.find((c) => c.id === proj.clientId) : null;
                        return cli?.name ?? '';
                      },
                      cell: (d: DeliverableRecord) => {
                        const proj = d.projectId
                          ? projects.find((p) => p.id === d.projectId)
                          : null;
                        const cli = proj ? clients.find((c) => c.id === proj.clientId) : null;
                        return <span className="text-ms-secondary">{cli?.name ?? '—'}</span>;
                      },
                    },
                  ]
                : []),
              {
                id: 'format',
                header: 'Format & Integrity',
                sortable: true,
                sortKey: (d) => d.format,
                cell: (d) => (
                  <>
                    <div className="uppercase font-mono text-[11px] text-ms-ink">{d.format}</div>
                    <div className="text-[10.5px] font-mono text-ms-muted">
                      {d.byteLength ? `${d.byteLength.toLocaleString()} B` : 'On-demand'}
                      {d.checksumSha256 ? ` · ${d.checksumSha256.slice(0, 10)}…` : ''}
                    </div>
                  </>
                ),
              },
              {
                id: 'status',
                header: 'Status',
                sortable: true,
                sortKey: (d) => d.status,
                cell: (d) => (
                  <Badge tone={d.status === 'shared' ? 'brand' : 'neutral'}>{d.status}</Badge>
                ),
              },
              {
                id: 'download',
                header: '',
                align: 'right',
                cell: (d) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void handleDownloadDeliverable(d)}
                  >
                    <Download className="w-3 h-3" />
                    Download
                  </Button>
                ),
              },
            ]}
          />
        </section>
      )}

      {currentTab === 'print' && (
        <div className="space-y-2.5">
          {parcels.length > 0 && (
            <div className="bg-ms-surface border border-ms-border px-3 py-2 flex items-center justify-between gap-2 text-[12px]">
              <span className="text-ms-secondary font-medium">Parcel for Deed / Survey Print Plan</span>
              <select
                aria-label="Select parcel for print plan"
                value={activeParcel?.id ?? ''}
                onChange={(e) => onSelectParcel(e.target.value)}
                className="h-7 px-2 text-[12px]"
              >
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.revision.alias}
                  </option>
                ))}
              </select>
            </div>
          )}
          {activeParcel && activeAnalysis ? (
            <ReviewWorkspace
              parcel={activeParcel}
              allParcels={parcels}
              analysis={activeAnalysis}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              preferences={preferences}
              workspaceSettings={workspace.settings}
              onUpdatePreferences={onUpdatePreferences}
              onRestoreBackup={onRestoreBackup}
              initialTab="print"
            />
          ) : (
            <EmptyState
              icon={<Printer className="w-5 h-5" />}
              title="No parcels available for printing"
              description="Capture or import a parcel first to generate a scaled survey print plan."
            />
          )}
        </div>
      )}

      {currentTab === 'export' && (
        <ApiGisHubWorkspace
          workspaceId={workspace.id}
          parcels={parcels}
          selectedParcelId={activeParcel?.id ?? ''}
          areaUnit={areaUnit}
          initialTab="shapefiles"
          canManageApiKeys={false}
          onImportRevisions={onImportRevisions}
          onApiActivity={onApiActivity}
          onShapefileExported={onShapefileExported}
          onAuditRecord={onAudit}
          onOpenReviewWorkspace={() => setTab('print')}
        />
      )}

      {currentTab === 'documents' && (
        <DocumentsLibraryWorkspace platform={platform} onUpdatePlatform={onUpdatePlatform} />
      )}

      {currentTab === 'shares' && !isPersonal && canManageSharing && (
        <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
          <h2 className="text-[14px] font-semibold text-ms-ink">
            Active &amp; Historical Revision-Pinned Shares ({shareGrants.length})
          </h2>
          {shareGrants.length === 0 ? (
            <EmptyState
              icon={<Share2 className="w-5 h-5" />}
              title="No external shares issued"
              description="Issue a revision-pinned client share from a Project's Deliverables tab."
            />
          ) : (
            <div className="divide-y divide-ms-border text-[12.5px]">
              {shareGrants.map((g) => (
                <div key={g.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-ms-ink">
                      {g.parcelAlias} → {g.clientName}
                    </div>
                    <div className="text-[11px] text-ms-muted font-mono">
                      Pinned rev: {g.revisionId} · Expires {g.expiresAtUtc.slice(0, 10)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusIndicator
                      status={g.status === 'active' ? 'approved' : 'rejected'}
                      label={g.status}
                    />
                    {g.status === 'active' && (
                      <Button variant="outline" size="sm" onClick={() => onRevokeShare(g.id)}>
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
