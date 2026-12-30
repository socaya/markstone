import React, { useMemo, useState } from 'react';
import {
  FileArchive,
  FileOutput,
  FileText,
  Printer,
  Share2,
} from 'lucide-react';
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
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';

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

          {filteredDeliverables.length === 0 ? (
            <EmptyState
              icon={<FileOutput className="w-5 h-5" />}
              title="No outputs recorded yet"
              description="Generate outputs inside any Survey's Outputs tab or print a deed plan in Print Plans."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-ms-surface-secondary text-[11px] text-ms-secondary border-b border-ms-border">
                    <th className="py-2 px-3 font-medium">Deliverable</th>
                    <th className="py-2 px-3 font-medium">Source Survey &amp; Revision</th>
                    {!isPersonal && canReadProjects && <th className="py-2 px-3 font-medium">Project</th>}
                    {!isPersonal && canReadClients && <th className="py-2 px-3 font-medium">Client</th>}
                    <th className="py-2 px-3 font-medium">Format</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ms-border">
                  {filteredDeliverables.map((d) => {
                    const surv = surveys.find((s) => s.id === d.surveyId);
                    const proj = d.projectId ? projects.find((p) => p.id === d.projectId) : null;
                    const cli = proj ? clients.find((c) => c.id === proj.clientId) : null;
                    return (
                      <tr key={d.id} className="hover:bg-ms-surface-hover">
                        <td className="py-2 px-3">
                          <div className="font-medium text-ms-ink">{d.title}</div>
                          <div className="text-[11px] font-mono text-ms-muted">
                            {d.id} · {d.generatedAtUtc.slice(0, 10)}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          {surv ? (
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
                          )}
                        </td>
                        {!isPersonal && canReadProjects && (
                          <td className="py-2 px-3 text-[12px] text-ms-secondary">
                            {proj ? proj.code : '—'}
                          </td>
                        )}
                        {!isPersonal && canReadClients && (
                          <td className="py-2 px-3 text-[12px] text-ms-secondary">
                            {cli?.name ?? '—'}
                          </td>
                        )}
                        <td className="py-2 px-3 uppercase font-mono text-[11px]">{d.format}</td>
                        <td className="py-2 px-3">
                          <Badge tone={d.status === 'shared' ? 'brand' : 'neutral'}>{d.status}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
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
