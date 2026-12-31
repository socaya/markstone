import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ChevronDown,
  ClipboardCheck,
  Download,
  FolderKanban,
  Link2,
  MapPin,
  Plus,
  Search,
  Share2,
  ShieldOff,
  Unlink,
} from 'lucide-react';
import { resolveAndDownloadDeliverable } from '../engine/deliverableGenerator';
import {
  PROJECT_OVERFLOW_TABS,
  PROJECT_PRIMARY_TABS,
  type CanonicalLocation,
  type ProjectDetailTab,
} from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import { loadInvoices, loadJobs, saveJobs } from '../engine/saasStore';
import {
  createSurveyRecord,
  getUnlinkedLegacyRecords,
  unlinkParcelFromProject,
} from '../engine/surveyWorkflow';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  ClientDirectoryRecord,
  DeliverableRecord,
  LengthUnit,
  LocalParcelRecord,
  MapLayerRecord,
  PropertyRecord,
  ShareGrantRecord,
  SurveyPointRecord,
  SurveyProjectRecord,
  SurveyRecord,
  SurveyType,
  WorkspaceDocumentRecord,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';
import { SaasOperationsWorkspace } from './SaasOperationsWorkspace';
import { Button, EmptyState, NoticeBanner, StatusIndicator } from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';
import { Table } from './ui/Table';

interface ProjectDetailWorkspaceProps {
  workspace: WorkspaceTenant;
  role: WorkspaceRole;
  actorName: string;
  projects: SurveyProjectRecord[];
  clients: ClientDirectoryRecord[];
  properties: PropertyRecord[];
  parcels: LocalParcelRecord[];
  surveys: SurveyRecord[];
  deliverables: DeliverableRecord[];
  documents: WorkspaceDocumentRecord[];
  shareGrants: ShareGrantRecord[];
  mapLayers: MapLayerRecord[];
  surveyPoints: SurveyPointRecord[];
  assignedSurveyIds: Set<string>;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  shapefileExportCount: number;
  apiCallCount: number;
  selectedProjectId?: string;
  activeTab?: string;
  activeView?: string;
  initialClientId?: string;
  members?: WorkspaceMemberRecord[];
  onNavigate: (loc: CanonicalLocation) => void;
  onAddProject: (project: SurveyProjectRecord) => void;
  onUpdateProject: (project: SurveyProjectRecord) => void;
  onAddClient: (client: ClientDirectoryRecord) => void;
  onAddSurvey: (survey: SurveyRecord) => void;
  onGrantShare: (grant: ShareGrantRecord) => void;
  onRevokeShare: (grantId: string) => void;
  onRevokeDeliverable: (deliverableId: string) => void;
  onOperationsChange: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const TAB_LABELS: Record<ProjectDetailTab, string> = {
  overview: 'Overview',
  planning: 'Planning',
  land: 'Land & Parcels',
  surveys: 'Surveys',
  map: 'Map',
  documents: 'Documents',
  deliverables: 'Deliverables',
  financials: 'Financials',
  settings: 'Settings',
};

export const ProjectDetailWorkspace: React.FC<ProjectDetailWorkspaceProps> = ({
  workspace,
  role,
  actorName,
  projects,
  clients,
  properties,
  parcels,
  surveys,
  deliverables,
  documents,
  shareGrants,
  mapLayers,
  surveyPoints,
  assignedSurveyIds,
  areaUnit,
  lengthUnit,
  shapefileExportCount,
  apiCallCount,
  selectedProjectId,
  activeTab = 'overview',
  activeView,
  initialClientId,
  members = [],
  onNavigate,
  onAddProject,
  onUpdateProject,
  onAddClient,
  onAddSurvey,
  onGrantShare,
  onRevokeShare: _onRevokeShare,
  onRevokeDeliverable,
  onOperationsChange,
  onDirtyChange,
}) => {
  const wsId = workspace.id;
  const canReadProjects = hasPermission(role, 'projects.read') || hasPermission(role, 'projects.manage');
  const canManageProjects = hasPermission(role, 'projects.manage');
  const canReadClients = hasPermission(role, 'clients.read') || canManageProjects;
  const canReadFinancials = hasPermission(role, 'financials.read');
  const canApprove = hasPermission(role, 'survey.approve');
  const canManageSharing = hasPermission(role, 'sharing.manage');
  const canCapture = hasPermission(role, 'survey.capture');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SurveyProjectRecord['status']>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [moreOpen, setMoreOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create Project form (with explicit client search or inline client creation — N05 & R03)
  const [showNewProject, setShowNewProject] = useState(Boolean(activeView === 'new' || initialClientId));
  const [projTitle, setProjTitle] = useState('');
  const [projClientId, setProjClientId] = useState(initialClientId ?? '');
  const [inlineClientMode, setInlineClientMode] = useState(false);
  const [inlineClientName, setInlineClientName] = useState('');
  const [inlineClientEmail, setInlineClientEmail] = useState('');
  const [projDue, setProjDue] = useState('2027-03-15');
  const [projLead, setProjLead] = useState(actorName);

  // Sync URL ?view=new&client=... query changes (R03)
  useEffect(() => {
    if (activeView === 'new' || initialClientId) {
      setShowNewProject(true);
    }
    if (initialClientId) {
      setProjClientId(initialClientId);
      setInlineClientMode(false);
    }
  }, [activeView, initialClientId]);

  // Create Survey inside Project (R01 stable member assignee)
  const [showNewSurvey, setShowNewSurvey] = useState(false);
  const [survTitle, setSurvTitle] = useState('');
  const [survType, setSurvType] = useState<SurveyType>('boundary');
  const [survParcelId, setSurvParcelId] = useState('');
  const [survAssignee, setSurvAssignee] = useState(actorName);
  const [survAssigneeMemberId, setSurvAssigneeMemberId] = useState<string>(members[0]?.id ?? '');

  // Link parcel form inside Land & Parcels
  const [linkParcelId, setLinkParcelId] = useState('');

  // Deliverable Share modal state
  const [sharingDeliverableId, setSharingDeliverableId] = useState<string | null>(null);
  const [shareScope, setShareScope] = useState<ShareGrantRecord['scope']>('view_and_download');
  const [shareExpiryDays, setShareExpiryDays] = useState(90);

  // Reconcile unlinked job state
  const [reconcileTargetProject, setReconcileTargetProject] = useState<Record<string, string>>({});

  const wsJobs = useMemo(() => loadJobs(wsId), [wsId]);
  const wsInvoices = useMemo(() => loadInvoices(wsId), [wsId]);

  const unlinked = useMemo(
    () =>
      getUnlinkedLegacyRecords({
        workspaceId: wsId,
        projects,
        jobs: wsJobs,
        invoices: wsInvoices,
        documents,
      }),
    [wsId, projects, wsJobs, wsInvoices, documents]
  );

  const assignedSurveys = useMemo(
    () => surveys.filter((s) => assignedSurveyIds.has(s.id)),
    [surveys, assignedSurveyIds]
  );

  const reviewQueueSurveys = useMemo(
    () =>
      canApprove
        ? surveys.filter((s) => s.status === 'submitted' || s.status === 'in_review')
        : [],
    [surveys, canApprove]
  );

  const selectedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null),
    [projects, selectedProjectId]
  );

  const currentTab: ProjectDetailTab = (
    [...PROJECT_PRIMARY_TABS, ...PROJECT_OVERFLOW_TABS].includes(activeTab as ProjectDetailTab)
      ? activeTab
      : 'overview'
  ) as ProjectDetailTab;

  // Determine active directory saved view
  const effectiveView =
    activeView ||
    (!canReadProjects ? 'assignments' : 'all');

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projTitle.trim()) return;

    let finalClientId = projClientId;
    if (inlineClientMode) {
      if (!inlineClientName.trim() || !inlineClientEmail.trim()) {
        setFeedback('Provide both client name and contact email before saving.');
        return;
      }
      const createdClient: ClientDirectoryRecord = {
        id: `cli-${Date.now().toString(36)}`,
        workspaceId: wsId,
        name: inlineClientName.trim(),
        contactEmail: inlineClientEmail.trim(),
        phone: '',
        organisationType: 'developer',
        portalAccessEnabled: false,
        createdAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      };
      onAddClient(createdClient);
      finalClientId = createdClient.id;
    }

    if (!finalClientId) {
      setFeedback('Select an existing client or create one inline before saving the project.');
      return;
    }

    const nextNum = String(projects.length + 1).padStart(3, '0');
    const proj: SurveyProjectRecord = {
      id: `proj-${Date.now().toString(36)}`,
      workspaceId: wsId,
      code: `MS-PRJ-2026-${nextNum}`,
      title: projTitle.trim(),
      clientId: finalClientId,
      propertyId: '', // Never auto-assign first property in list!
      linkedParcelIds: [],
      status: 'planning',
      leadSurveyor: projLead.trim() || actorName,
      dueDate: projDue,
      budgetUsd: 0,
      tasks: [],
    };
    onAddProject(proj);
    setProjTitle('');
    setProjClientId('');
    setInlineClientMode(false);
    setInlineClientName('');
    setInlineClientEmail('');
    setShowNewProject(false);
    setFeedback(null);
    onDirtyChange?.(false);
    onNavigate({
      surface: 'workspace',
      workspaceId: wsId,
      destination: 'projects',
      projectId: proj.id,
      tab: 'overview',
    });
  };

  // --------------------------------------------------------------------------
  // DIRECTORY & SAVED VIEWS (All, My assignments, Review queue, Needs linking)
  // --------------------------------------------------------------------------
  if (!selectedProject) {
    const filteredProjects = projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (clientFilter !== 'all' && p.clientId !== clientFilter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.leadSurveyor.toLowerCase().includes(q)
      );
    });

    const handleConfirmLinkJob = (jobId: string) => {
      const targetProjId = reconcileTargetProject[jobId];
      if (!targetProjId) return;
      const targetProj = projects.find((p) => p.id === targetProjId);
      if (!targetProj) return;
      const nextJobs = wsJobs.map((j) =>
        j.id === jobId ? { ...j, projectId: targetProj.id, clientId: targetProj.clientId } : j
      );
      saveJobs(nextJobs, wsId);
      onOperationsChange();
      setFeedback(`Linked job to project ${targetProj.code}.`);
    };

    return (
      <div className="space-y-3">
        <div className="bg-ms-surface px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[16px] font-semibold text-ms-ink">Projects</h1>
            <p className="text-[12px] text-ms-secondary">
              Engagements linking commissioning clients, land parcels, field surveys, QA review, and deliverables.
            </p>
          </div>
          {canManageProjects && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setShowNewProject((v) => !v);
                onDirtyChange?.(!showNewProject);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              New Project
            </Button>
          )}
        </div>

        {/* Saved Views Bar */}
        <div className="bg-ms-surface px-3 py-2 flex flex-wrap items-center gap-1.5">
          {canReadProjects && (
            <button
              type="button"
              onClick={() =>
                onNavigate({ surface: 'workspace', workspaceId: wsId, destination: 'projects' })
              }
              className={`px-3 py-1 text-[12px] ${
                effectiveView === 'all'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
              }`}
            >
              All Projects ({projects.length})
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onNavigate({
                surface: 'workspace',
                workspaceId: wsId,
                destination: 'projects',
                view: 'assignments',
              })
            }
            className={`px-3 py-1 text-[12px] ${
              effectiveView === 'assignments'
                ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
            }`}
          >
            My assignments ({assignedSurveys.length})
          </button>
          {canApprove && (
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: wsId,
                  destination: 'projects',
                  view: 'review',
                })
              }
              className={`px-3 py-1 text-[12px] ${
                effectiveView === 'review'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
              }`}
            >
              Review queue ({reviewQueueSurveys.length})
            </button>
          )}
          {canManageProjects && (
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: wsId,
                  destination: 'projects',
                  view: 'needs-linking',
                })
              }
              className={`px-3 py-1 text-[12px] ${
                effectiveView === 'needs-linking'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
              }`}
            >
              Needs linking ({unlinked.jobsWithoutProject.length})
            </button>
          )}
          {canReadFinancials && (
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: wsId,
                  destination: 'projects',
                  view: 'financials',
                })
              }
              className={`px-3 py-1 text-[12px] ${
                effectiveView === 'financials'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
              }`}
            >
              Cross-project Financials
            </button>
          )}
          {canManageProjects && (
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: wsId,
                  destination: 'projects',
                  view: 'planning',
                })
              }
              className={`px-3 py-1 text-[12px] ${
                effectiveView === 'planning'
                  ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                  : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
              }`}
            >
              Job Cards &amp; Dispatch
            </button>
          )}
        </div>

        {feedback && <NoticeBanner tone="info" title={feedback} />}

        {/* Create Project Modal */}
        <Dialog
          open={showNewProject && canManageProjects}
          onClose={() => {
            setShowNewProject(false);
            setInlineClientMode(false);
            setInlineClientName('');
            setInlineClientEmail('');
            setProjTitle('');
            onDirtyChange?.(false);
          }}
          size="lg"
          title="Create Project"
          description="Establish a commissioned survey engagement with client linkage and lead surveyor assignment."
          footer={
            <>
              <Button
                size="sm"
                variant="secondary"
                type="button"
                onClick={() => {
                  setShowNewProject(false);
                  setInlineClientMode(false);
                  setInlineClientName('');
                  setInlineClientEmail('');
                  setProjTitle('');
                  onDirtyChange?.(false);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" variant="primary" type="submit" form="create-project-form">
                Save Project
              </Button>
            </>
          }
        >
          <form id="create-project-form" onSubmit={handleCreateProject} className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <label className="space-y-1 text-[12px] md:col-span-2">
                <span className="text-ms-secondary font-medium">Project title *</span>
                <input
                  required
                  value={projTitle}
                  onChange={(e) => {
                    setProjTitle(e.target.value);
                    onDirtyChange?.(true);
                  }}
                  placeholder="Kira Estate Boundary & Subdivision"
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                />
              </label>
              <label className="space-y-1 text-[12px]">
                <span className="text-ms-secondary font-medium">Due date</span>
                <input
                  type="date"
                  value={projDue}
                  onChange={(e) => setProjDue(e.target.value)}
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                />
              </label>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-ms-secondary font-medium">Commissioning client *</span>
                <button
                  type="button"
                  onClick={() => setInlineClientMode((m) => !m)}
                  className="text-ms-link hover:underline text-[12px]"
                >
                  {inlineClientMode ? 'Choose existing client' : '+ Create client inline'}
                </button>
              </div>
              {inlineClientMode ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 bg-ms-surface-secondary p-3">
                  <input
                    value={inlineClientName}
                    onChange={(e) => setInlineClientName(e.target.value)}
                    placeholder="New client organisation name *"
                    className="h-9 px-2.5 text-[13px] text-ms-ink bg-ms-surface!"
                  />
                  <input
                    type="email"
                    value={inlineClientEmail}
                    onChange={(e) => setInlineClientEmail(e.target.value)}
                    placeholder="Primary contact email *"
                    className="h-9 px-2.5 text-[13px] text-ms-ink bg-ms-surface!"
                  />
                </div>
              ) : (
                <select
                  value={projClientId}
                  onChange={(e) => setProjClientId(e.target.value)}
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                >
                  <option value="">Select commissioning client…</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.contactEmail})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="space-y-1 text-[12px]">
                <span className="text-ms-secondary font-medium">Lead surveyor</span>
                <input
                  value={projLead}
                  onChange={(e) => setProjLead(e.target.value)}
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                />
              </label>
            </div>
          </form>
        </Dialog>

        {/* Saved View: My assignments (N07 — direct one-click without requiring client directory) */}
        {effectiveView === 'assignments' && (
          <div className="bg-ms-surface p-4 space-y-2.5">
            <div className="text-[13px] font-semibold text-ms-ink">
              My Assigned Surveys ({assignedSurveys.length})
            </div>
            {assignedSurveys.length === 0 ? (
              <EmptyState
                icon={<FolderKanban className="w-5 h-5" />}
                title="No surveys assigned"
                description="Assigned fieldwork will appear here for one-click access."
              />
            ) : (
              <div className="divide-y divide-ms-surface-secondary">
                {assignedSurveys.map((s) => {
                  const proj = projects.find((p) => p.id === s.projectId);
                  return (
                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-semibold text-ms-ink">{s.title}</div>
                        <div className="text-[12px] text-ms-secondary">
                          {proj ? `${proj.code} · ${proj.title}` : 'Project'} · Type: {s.type} · Rev:{' '}
                          <span className="font-mono">{s.currentRevisionId}</span>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: wsId,
                            destination: 'surveys',
                            surveyId: s.id,
                            tab: 'capture',
                          })
                        }
                      >
                        Resume survey
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Saved View: Review queue */}
        {effectiveView === 'review' && (
          <div className="bg-ms-surface p-4 space-y-2.5">
            <div className="text-[13px] font-semibold text-ms-ink">
              QA Review Queue ({reviewQueueSurveys.length})
            </div>
            {!canApprove ? (
              <NoticeBanner
                tone="warning"
                title="Reviewer permission required"
                description="Only authorised QA reviewers or licensed surveyors can inspect the approval queue."
              />
            ) : reviewQueueSurveys.length === 0 ? (
              <EmptyState
                icon={<ClipboardCheck className="w-5 h-5" />}
                title="Review queue is clear"
                description="No submitted survey revisions are awaiting review."
              />
            ) : (
              <div className="divide-y divide-ms-surface-secondary">
                {reviewQueueSurveys.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[13px] font-semibold text-ms-ink">{s.title}</div>
                      <div className="text-[12px] text-ms-secondary">
                        Submitted by {s.assigneeName} · Rev{' '}
                        <span className="font-mono">{s.currentRevisionId}</span>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        onNavigate({
                          surface: 'workspace',
                          workspaceId: wsId,
                          destination: 'surveys',
                          surveyId: s.id,
                          tab: 'review',
                          revisionId: s.currentRevisionId,
                        })
                      }
                    >
                      Review revision
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Saved View: Needs linking (Unlinked legacy jobs — N20) */}
        {effectiveView === 'needs-linking' && canManageProjects && (
          <div className="bg-ms-surface p-4 space-y-3">
            <div>
              <div className="text-[13px] font-semibold text-ms-ink">
                Needs Linking — Unlinked Legacy Jobs ({unlinked.jobsWithoutProject.length})
              </div>
              <p className="text-[12px] text-ms-secondary">
                Existing professional jobs without a validated project link remain accessible here until explicitly confirmed.
              </p>
            </div>
            {unlinked.jobsWithoutProject.length === 0 ? (
              <p className="text-[12px] text-ms-muted">All jobs are linked to validated projects.</p>
            ) : (
              <div className="divide-y divide-ms-surface-secondary">
                {unlinked.jobsWithoutProject.map((j) => (
                  <div
                    key={j.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                  >
                    <div>
                      <div className="font-semibold text-ms-ink">
                        {j.jobCode} · {j.title}
                      </div>
                      <div className="text-ms-secondary">
                        Client label: {j.clientName} · Status: {j.status}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={reconcileTargetProject[j.id] ?? ''}
                        onChange={(e) =>
                          setReconcileTargetProject((prev) => ({
                            ...prev,
                            [j.id]: e.target.value,
                          }))
                        }
                        className="h-7 px-2 text-[12px] text-ms-ink"
                      >
                        <option value="">Select target project…</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code} · {p.title}
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!reconcileTargetProject[j.id]}
                        onClick={() => handleConfirmLinkJob(j.id)}
                      >
                        <Link2 className="w-3 h-3" />
                        Confirm Link
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Saved Views: Cross-project Planning or Financials (reusing SaasOperationsWorkspace) */}
        {(effectiveView === 'planning' || effectiveView === 'financials') && (
          <div className="space-y-2">
            {effectiveView === 'financials' && !canReadFinancials ? (
              <NoticeBanner
                tone="warning"
                title="Financials restricted"
                description="Your role does not have permission to view cross-project invoices and quotes."
              />
            ) : (
              <SaasOperationsWorkspace
                workspaceId={wsId}
                workspaceSettings={workspace.settings}
                parcels={parcels}
                clients={clients}
                projects={projects}
                areaUnit={areaUnit}
                shapefileExportCount={shapefileExportCount}
                apiCallCount={apiCallCount}
                initialTab={effectiveView === 'financials' ? 'invoicing' : 'jobs'}
                onOperationsChange={onOperationsChange}
                onOpenParcel={(parcelId) =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: wsId,
                    destination: 'land',
                    parcelId,
                    tab: 'overview',
                  })
                }
                onOpenSubdivision={(parcelId) =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: wsId,
                    destination: 'surveys',
                    action: 'design',
                    parcelId,
                  })
                }
              />
            )}
          </div>
        )}

        {/* Default View: All Projects Table */}
        {effectiveView === 'all' && canReadProjects && (
          <div className="bg-ms-surface p-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by code, title, or lead…"
                  className="w-full h-8 pl-8 pr-2.5 text-[13px] text-ms-ink"
                />
              </div>
              {canReadClients && (
                <select
                  value={clientFilter}
                  onChange={(e) => setClientFilter(e.target.value)}
                  className="h-8 px-2 text-[12px] text-ms-ink"
                >
                  <option value="all">All Clients</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | SurveyProjectRecord['status'])
                }
                className="h-8 px-2 text-[12px] text-ms-ink"
              >
                <option value="all">All Statuses</option>
                <option value="planning">Planning</option>
                <option value="fieldwork">Fieldwork</option>
                <option value="qa_review">Review</option>
                <option value="delivered">Delivered</option>
              </select>
            </div>

            <Table<SurveyProjectRecord>
              paginate
              defaultPageSize={25}
              tableId="projectdetail.list"
              columnVisibilityToggle
              rows={filteredProjects}
              rowKey={(p) => p.id}
              empty={<>No projects match. Try clearing filters or create a new project.</>}
              columns={[
                {
                  id: 'project',
                  header: 'Project',
                  sortable: true,
                  sortKey: (p) => p.title,
                  cell: (p) => (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: wsId,
                            destination: 'projects',
                            projectId: p.id,
                            tab: 'overview',
                          })
                        }
                        className="font-semibold text-ms-ink hover:text-ms-link text-left"
                      >
                        {p.title}
                      </button>
                      <div className="text-[11px] font-mono text-ms-muted">{p.code}</div>
                    </>
                  ),
                },
                ...(canReadClients
                  ? [
                      {
                        id: 'client',
                        header: 'Client',
                        sortable: true,
                        sortKey: (p: SurveyProjectRecord) => {
                          const cli = clients.find((c) => c.id === p.clientId);
                          return cli?.name ?? '';
                        },
                        cell: (p: SurveyProjectRecord) => {
                          const cli = clients.find((c) => c.id === p.clientId);
                          return cli ? (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate({
                                  surface: 'workspace',
                                  workspaceId: wsId,
                                  destination: 'clients',
                                  clientId: cli.id,
                                  tab: 'overview',
                                })
                              }
                              className="text-ms-secondary hover:text-ms-link hover:underline text-left"
                            >
                              {cli.name}
                            </button>
                          ) : (
                            <span className="text-ms-muted">—</span>
                          );
                        },
                      },
                    ]
                  : []),
                {
                  id: 'surveys',
                  header: 'Surveys',
                  numeric: true,
                  sortable: true,
                  sortKey: (p) => surveys.filter((s) => s.projectId === p.id).length,
                  cell: (p) => (
                    <span className="text-ms-ink">
                      {surveys.filter((s) => s.projectId === p.id).length}
                    </span>
                  ),
                },
                {
                  id: 'leadDue',
                  header: 'Lead & Due',
                  sortable: true,
                  sortKey: (p) => p.dueDate,
                  cell: (p) => (
                    <>
                      <div className="text-ms-secondary">{p.leadSurveyor}</div>
                      <div className="text-[11px] text-ms-muted">{p.dueDate}</div>
                    </>
                  ),
                },
                {
                  id: 'status',
                  header: 'Status',
                  sortable: true,
                  sortKey: (p) => (p.archivedAtUtc ? 'archived' : p.status),
                  cell: (p) => (
                    <StatusIndicator
                      status={p.archivedAtUtc ? 'archived' : 'active'}
                      label={p.archivedAtUtc ? 'Archived' : p.status.replace('_', ' ')}
                    />
                  ),
                },
                {
                  id: 'action',
                  header: '',
                  align: 'right',
                  cell: (p) => (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        onNavigate({
                          surface: 'workspace',
                          workspaceId: wsId,
                          destination: 'projects',
                          projectId: p.id,
                          tab: 'surveys',
                        })
                      }
                    >
                      Open
                    </Button>
                  ),
                },
              ]}
            />
          </div>
        )}
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // PROJECT DETAIL VIEW (Single Local Tab Bar + More Overflow)
  // --------------------------------------------------------------------------
  const projectClient = clients.find((c) => c.id === selectedProject.clientId) ?? null;
  const projectSurveys = surveys.filter((s) => s.projectId === selectedProject.id);
  const projectDeliverables = deliverables.filter((d) => d.projectId === selectedProject.id);
  const projectDocs = documents.filter(
    (d) => d.entityType === 'project' && d.entityId === selectedProject.id
  );
  const linkedParcelIdSet = new Set<string>([
    ...(selectedProject.linkedParcelIds ?? []),
    ...(selectedProject.propertyId
      ? (properties.find((pr) => pr.id === selectedProject.propertyId)?.linkedParcelIds ?? [])
      : []),
  ]);
  const projectParcels = parcels.filter((p) => linkedParcelIdSet.has(p.id));
  const doneTasks = selectedProject.tasks.filter((t) => t.done).length;
  const progressPct =
    selectedProject.tasks.length > 0
      ? Math.round((doneTasks / selectedProject.tasks.length) * 100)
      : 0;

  const permittedOverflowTabs = PROJECT_OVERFLOW_TABS.filter((t) => {
    if (t === 'financials' && !canReadFinancials) return false;
    if (t === 'settings' && !canManageProjects) return false;
    return true;
  });
  const overflowSelected = PROJECT_OVERFLOW_TABS.includes(currentTab);

  const setTab = (tab: ProjectDetailTab) => {
    setMoreOpen(false);
    onNavigate({
      surface: 'workspace',
      workspaceId: wsId,
      destination: 'projects',
      projectId: selectedProject.id,
      tab,
    });
  };

  const handleCreateSurveyInProject = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenMember = members.find((m) => m.id === survAssigneeMemberId) ?? null;
    const res = createSurveyRecord({
      workspace,
      title: survTitle.trim() || `${selectedProject.code} Field Survey`,
      type: survType,
      projectId: selectedProject.id,
      projects,
      parcelId: survParcelId || null,
      parcels,
      assigneeName: chosenMember?.fullName || survAssignee.trim() || actorName,
      assigneeMemberId: chosenMember?.id ?? null,
      assigneeEmail: chosenMember?.email ?? undefined,
      assignmentId: chosenMember ? `asgn-${Date.now().toString(36)}` : null,
      actorName,
    });
    if (!res.ok) {
      setFeedback(res.error);
      return;
    }
    onAddSurvey(res.survey);
    setSurvTitle('');
    setSurvParcelId('');
    setShowNewSurvey(false);
    onNavigate({
      surface: 'workspace',
      workspaceId: wsId,
      destination: 'surveys',
      surveyId: res.survey.id,
      tab: 'overview',
    });
  };

  const handleConfirmShareDeliverable = (deliv: DeliverableRecord) => {
    if (!projectClient) {
      setFeedback('Cannot share: project has no validated commissioning client.');
      return;
    }
    const expiry = new Date(Date.now() + shareExpiryDays * 86400_000)
      .toISOString()
      .replace(/\.\d{3}Z$/, 'Z');
    const grant: ShareGrantRecord = {
      id: `grant-${Date.now().toString(36)}`,
      workspaceId: wsId,
      clientId: projectClient.id,
      clientName: projectClient.name,
      parcelId: deliv.parcelId ?? '',
      revisionId: deliv.surveyRevisionId,
      surveyId: deliv.surveyId,
      deliverableId: deliv.id,
      projectId: selectedProject.id,
      parcelAlias: deliv.title,
      scope: shareScope,
      status: 'active',
      grantedBy: actorName,
      grantedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      expiresAtUtc: expiry,
      clientComments: [],
    };
    onGrantShare(grant);
    setSharingDeliverableId(null);
    setFeedback(`Shared "${deliv.title}" with ${projectClient.name} (pinned to ${deliv.surveyRevisionId}).`);
  };

  return (
    <div className="space-y-3">
      {/* Persistent Project Header */}
      <div className="bg-ms-surface px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() =>
                onNavigate({ surface: 'workspace', workspaceId: wsId, destination: 'projects' })
              }
              className="inline-flex items-center gap-1 text-[12px] text-ms-secondary hover:text-ms-link"
            >
              <ArrowLeft className="w-3 h-3" />
              All Projects
            </button>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[12px] text-ms-muted">{selectedProject.code}</span>
              <h1 className="text-[17px] font-semibold text-ms-ink">{selectedProject.title}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-ms-secondary">
              {projectClient && canReadClients && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({
                      surface: 'workspace',
                      workspaceId: wsId,
                      destination: 'clients',
                      clientId: projectClient.id,
                      tab: 'overview',
                    })
                  }
                  className="hover:text-ms-link hover:underline"
                >
                  Client: {projectClient.name}
                </button>
              )}
              <span>Lead: {selectedProject.leadSurveyor}</span>
              <span>Due: {selectedProject.dueDate || 'TBD'}</span>
              <StatusIndicator
                status={selectedProject.archivedAtUtc ? 'archived' : 'active'}
                label={selectedProject.archivedAtUtc ? 'Archived' : selectedProject.status.replace('_', ' ')}
              />
            </div>
          </div>

          {canCapture && !selectedProject.archivedAtUtc && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setTab('surveys');
                setShowNewSurvey(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              New Survey
            </Button>
          )}
        </div>

        {/* Single Local Tab Row */}
        <div className="flex items-center gap-1 border-t border-black/8 pt-2 flex-wrap">
          {PROJECT_PRIMARY_TABS.map((t) => {
            const active = currentTab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-[13px] transition-colors ${
                  active
                    ? 'bg-ms-brand-subtle text-ms-link font-semibold border-b-2 border-ms-brand'
                    : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-secondary'
                }`}
              >
                {TAB_LABELS[t]}
              </button>
            );
          })}
          {permittedOverflowTabs.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                className={`px-3 py-1.5 text-[13px] inline-flex items-center gap-1 transition-colors ${
                  overflowSelected
                    ? 'bg-ms-brand-subtle text-ms-link font-semibold border-b-2 border-ms-brand'
                    : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-secondary'
                }`}
              >
                {overflowSelected ? `More: ${TAB_LABELS[currentTab]}` : 'More'}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {moreOpen && (
                <div className="absolute left-0 top-full mt-1 z-30 bg-ms-surface shadow-md border border-ms-border min-w-[170px] py-1">
                  {permittedOverflowTabs.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTab(t)}
                      className={`w-full text-left px-3 py-1.5 text-[12px] ${
                        currentTab === t
                          ? 'bg-ms-brand-subtle text-ms-link font-semibold'
                          : 'text-ms-ink hover:bg-ms-surface-secondary'
                      }`}
                    >
                      {TAB_LABELS[t]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {feedback && <NoticeBanner tone="info" title={feedback} />}

      {/* TAB: OVERVIEW */}
      {currentTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="bg-ms-surface p-4 space-y-3 lg:col-span-2">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold text-ms-ink">
                Project Progress ({progressPct}% · {doneTasks}/{selectedProject.tasks.length} tasks)
              </div>
              <span className="text-[12px] text-ms-secondary">
                {projectSurveys.length} survey(s) · {projectParcels.length} linked parcel(s)
              </span>
            </div>
            {selectedProject.tasks.length === 0 ? (
              <p className="text-[12px] text-ms-muted">No tasks added yet. Add tasks under Planning.</p>
            ) : (
              <ul className="space-y-1.5 text-[13px]">
                {selectedProject.tasks.map((t) => (
                  <li key={t.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={t.done}
                      disabled={!canManageProjects}
                      onChange={() =>
                        onUpdateProject({
                          ...selectedProject,
                          tasks: selectedProject.tasks.map((x) =>
                            x.id === t.id ? { ...x, done: !x.done } : x
                          ),
                        })
                      }
                    />
                    <span className={t.done ? 'line-through text-ms-muted' : 'text-ms-ink'}>
                      {t.label}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="bg-ms-surface p-4 space-y-2 text-[12px]">
            <div className="text-[13px] font-semibold text-ms-ink">Engagement Rules</div>
            <p className="text-ms-secondary leading-relaxed">
              A project can contain multiple surveys in different states. Approving one survey does
              not automatically close the project or replace parcel boundaries.
            </p>
            <div className="pt-2 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setTab('surveys')}>
                View Surveys
              </Button>
              <Button size="sm" variant="outline" onClick={() => setTab('land')}>
                Manage Land
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: PLANNING */}
      {currentTab === 'planning' && (
        <SaasOperationsWorkspace
          workspaceId={wsId}
          workspaceSettings={workspace.settings}
          parcels={projectParcels.length > 0 ? projectParcels : parcels}
          clients={projectClient ? [projectClient] : clients}
          projects={[selectedProject]}
          areaUnit={areaUnit}
          shapefileExportCount={shapefileExportCount}
          apiCallCount={apiCallCount}
          initialTab="jobs"
          onOperationsChange={onOperationsChange}
          onOpenParcel={(parcelId) =>
            onNavigate({
              surface: 'workspace',
              workspaceId: wsId,
              destination: 'land',
              parcelId,
              tab: 'overview',
            })
          }
          onOpenSubdivision={(parcelId) =>
            onNavigate({
              surface: 'workspace',
              workspaceId: wsId,
              destination: 'surveys',
              action: 'design',
              parcelId,
            })
          }
        />
      )}

      {/* TAB: LAND & PARCELS (Link / Unlink without deleting history — N10) */}
      {currentTab === 'land' && (
        <div className="bg-ms-surface p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-semibold text-ms-ink">
                Project Land &amp; Parcels ({projectParcels.length})
              </div>
              <p className="text-[12px] text-ms-secondary">
                Unlinking a parcel preserves the land record, its survey history, and historical outputs.
              </p>
            </div>
            {canManageProjects && (
              <div className="flex items-center gap-1.5">
                <select
                  value={linkParcelId}
                  onChange={(e) => setLinkParcelId(e.target.value)}
                  className="h-8 px-2 text-[12px] text-ms-ink"
                >
                  <option value="">Link existing parcel…</option>
                  {parcels
                    .filter((p) => !linkedParcelIdSet.has(p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                      </option>
                    ))}
                </select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!linkParcelId}
                  onClick={() => {
                    if (!linkParcelId) return;
                    onUpdateProject({
                      ...selectedProject,
                      linkedParcelIds: Array.from(
                        new Set([...(selectedProject.linkedParcelIds ?? []), linkParcelId])
                      ),
                    });
                    setLinkParcelId('');
                  }}
                >
                  <Link2 className="w-3.5 h-3.5" />
                  Link
                </Button>
              </div>
            )}
          </div>

          {projectParcels.length === 0 ? (
            <EmptyState
              icon={<MapPin className="w-5 h-5" />}
              title="No parcels linked to this project"
              description="Link an existing parcel above or start a reconnaissance survey before boundaries exist."
            />
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {projectParcels.map((p) => (
                <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-semibold text-ms-ink">
                      {p.revision.alias}
                    </div>
                    <div className="text-[12px] text-ms-secondary font-mono">
                      {formatArea(p.revision.metrics.netM2, areaUnit)} · Rev{' '}
                      {p.revision.revisionId.slice(0, 10)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        onNavigate({
                          surface: 'workspace',
                          workspaceId: wsId,
                          destination: 'land',
                          parcelId: p.id,
                          tab: 'history',
                        })
                      }
                    >
                      History
                    </Button>
                    {canManageProjects && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          onUpdateProject(unlinkParcelFromProject(selectedProject, p.id));
                          setFeedback(`Unlinked "${p.revision.alias}" from project. Land & survey history preserved.`);
                        }}
                      >
                        <Unlink className="w-3 h-3" />
                        Unlink
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: SURVEYS */}
      {currentTab === 'surveys' && (
        <div className="space-y-3">
          <Dialog
            open={showNewSurvey && canCapture}
            onClose={() => setShowNewSurvey(false)}
            size="lg"
            title={`New Survey in ${selectedProject.code}`}
            description={
              projectClient && canReadClients
                ? `Commissioned for ${projectClient.name}. Observations, QA sign-off, and deliverables stay linked to this project.`
                : 'Observations, QA sign-off, and deliverables stay linked to this project.'
            }
            footer={
              <>
                <Button size="sm" variant="secondary" type="button" onClick={() => setShowNewSurvey(false)}>
                  Cancel
                </Button>
                <Button size="sm" variant="primary" type="submit" form="project-new-survey-form">
                  Create Survey
                </Button>
              </>
            }
          >
            <form id="project-new-survey-form" onSubmit={handleCreateSurveyInProject} className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="space-y-1 text-[12px] md:col-span-2">
                  <span className="text-ms-secondary font-medium">Survey title *</span>
                  <input
                    required
                    value={survTitle}
                    onChange={(e) => setSurvTitle(e.target.value)}
                    placeholder="Boundary Opening Survey"
                    className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                  />
                </label>
                <label className="space-y-1 text-[12px]">
                  <span className="text-ms-secondary font-medium">Survey type</span>
                  <select
                    value={survType}
                    onChange={(e) => setSurvType(e.target.value as SurveyType)}
                    className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                  >
                    <option value="boundary">Boundary Survey</option>
                    <option value="subdivision">Subdivision Design</option>
                    <option value="traverse">Traverse</option>
                    <option value="topographic">Topographic</option>
                    <option value="reconnaissance">Reconnaissance</option>
                  </select>
                </label>
                <label className="space-y-1 text-[12px]">
                  <span className="text-ms-secondary font-medium">Initial parcel (optional)</span>
                  <select
                    value={survParcelId}
                    onChange={(e) => setSurvParcelId(e.target.value)}
                    className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                  >
                    <option value="">None (reconnaissance)</option>
                    {parcels.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.revision.alias}
                      </option>
                    ))}
                  </select>
                </label>
                {members.length > 0 ? (
                  <label className="space-y-1 text-[12px] md:col-span-2">
                    <span className="text-ms-secondary font-medium">Assigned Member</span>
                    <select
                      value={survAssigneeMemberId}
                      onChange={(e) => {
                        setSurvAssigneeMemberId(e.target.value);
                        const m = members.find((x) => x.id === e.target.value);
                        if (m) setSurvAssignee(m.fullName);
                      }}
                      className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                    >
                      <option value="">Unassigned / self ({actorName})</option>
                      {members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName} ({m.role.replace(/_/g, ' ')})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="space-y-1 text-[12px] md:col-span-2">
                    <span className="text-ms-secondary font-medium">Assignee</span>
                    <input
                      value={survAssignee}
                      onChange={(e) => setSurvAssignee(e.target.value)}
                      className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                    />
                  </label>
                )}
              </div>
            </form>
          </Dialog>

          <div className="bg-ms-surface p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[13px] font-semibold text-ms-ink">
                Project Surveys ({projectSurveys.length})
              </div>
              {canCapture && !selectedProject.archivedAtUtc && (
                <Button size="sm" variant="outline" onClick={() => setShowNewSurvey(true)}>
                  <Plus className="w-3.5 h-3.5" />
                  New Survey
                </Button>
              )}
            </div>
            {projectSurveys.length === 0 ? (
              <EmptyState
                icon={<FolderKanban className="w-5 h-5" />}
                title="No surveys in this project yet"
                description="Create a survey record to begin field capture, calculations, or design."
              />
            ) : (
              <div className="divide-y divide-ms-surface-secondary">
                {projectSurveys.map((s) => (
                  <div
                    key={s.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: wsId,
                            destination: 'surveys',
                            surveyId: s.id,
                            tab: 'overview',
                          })
                        }
                        className="text-[13px] font-semibold text-ms-ink hover:text-ms-link text-left"
                      >
                        {s.title}
                      </button>
                      <div className="text-[12px] text-ms-secondary">
                        Type: {s.type} · Assignee: {s.assigneeName} · Rev:{' '}
                        <span className="font-mono">{s.currentRevisionId}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusIndicator status="active" label={s.status.replace('_', ' ')} />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: wsId,
                            destination: 'surveys',
                            surveyId: s.id,
                            tab: 'overview',
                          })
                        }
                      >
                        Open Survey
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: MAP */}
      {currentTab === 'map' && (
        <div className="bg-ms-surface p-3 space-y-2">
          <div className="text-[12px] text-ms-secondary">
            Scoped project extent ({projectParcels.length} linked parcel(s))
          </div>
          <ParcelVectorCanvas
            parcels={projectParcels}
            selectedParcelId={projectParcels[0]?.id ?? ''}
            selectedAnalysis={null}
            mapLayers={mapLayers}
            surveyPoints={surveyPoints.filter((pt) =>
              projectParcels.some((p) => p.id === pt.parcelId)
            )}
            selectedEdgeId={null}
            focusPartIndex={null}
            areaUnit={areaUnit}
            lengthUnit={lengthUnit}
            onSelectParcel={(parcelId) =>
              onNavigate({
                surface: 'workspace',
                workspaceId: wsId,
                destination: 'land',
                parcelId,
                tab: 'overview',
              })
            }
            onSelectEdge={() => {}}
            onClearFocusPart={() => {}}
          />
        </div>
      )}

      {/* TAB: MORE -> DOCUMENTS */}
      {currentTab === 'documents' && (
        <div className="bg-ms-surface p-4 space-y-2">
          <div className="text-[13px] font-semibold text-ms-ink">
            Project Documents ({projectDocs.length})
          </div>
          {projectDocs.length === 0 ? (
            <p className="text-[12px] text-ms-muted">No project documents attached yet.</p>
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {projectDocs.map((d) => (
                <div key={d.id} className="py-2 text-[12px] flex justify-between">
                  <div>
                    <div className="font-semibold text-ms-ink">{d.title}</div>
                    <div className="text-[11px] text-ms-muted">{d.referenceNumber}</div>
                  </div>
                  <span className="text-ms-secondary">{d.uploadedAtUtc.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: MORE -> DELIVERABLES (Canonical Output ID + Explicit Share & Revoke — N11) */}
      {currentTab === 'deliverables' && (
        <div className="bg-ms-surface p-4 space-y-3">
          <div>
            <div className="text-[13px] font-semibold text-ms-ink">
              Project Deliverables ({projectDeliverables.length})
            </div>
            <p className="text-[12px] text-ms-secondary">
              Each deliverable is pinned to its source survey revision and file version. New revisions do not inherit earlier share grants automatically.
            </p>
          </div>
          {projectDeliverables.length === 0 ? (
            <p className="text-[12px] text-ms-muted">
              Generate outputs inside a project survey (Survey → More → Outputs) to prepare deliverables.
            </p>
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {projectDeliverables.map((d) => {
                const activeGrants = shareGrants.filter(
                  (g) => g.deliverableId === d.id && g.status === 'active'
                );
                return (
                  <div key={d.id} className="py-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-semibold text-ms-ink">
                          {d.title}{' '}
                          {d.watermarked && (
                            <span className="text-[11px] font-normal text-ms-warning">
                              (Draft · Watermarked)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-ms-muted font-mono">
                          ID: {d.id} · Rev: {d.surveyRevisionId} · v{d.fileVersion} · {d.format}
                          {d.byteLength ? ` · ${d.byteLength.toLocaleString()} B` : ''}
                          {d.checksumSha256 ? ` · SHA-256 ${d.checksumSha256.slice(0, 10)}…` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <StatusIndicator
                          status={d.status === 'withdrawn' ? 'archived' : 'active'}
                          label={d.status}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            const surv = surveys.find((s) => s.id === d.surveyId) ?? null;
                            const fallbackParcel = surv?.parcelId
                              ? parcels.find((p) => p.id === surv.parcelId) ?? null
                              : null;
                            const res = await resolveAndDownloadDeliverable({
                              deliverable: d,
                              survey: surv,
                              workspace,
                              fallbackParcel,
                              areaUnit,
                            });
                            setFeedback(
                              res.ok
                                ? `Downloaded ${res.fileName} (${res.byteLength.toLocaleString()} bytes).`
                                : res.error
                            );
                          }}
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </Button>
                        {canManageSharing && d.status !== 'withdrawn' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setSharingDeliverableId(sharingDeliverableId === d.id ? null : d.id)
                            }
                          >
                            <Share2 className="w-3 h-3" />
                            Share revision
                          </Button>
                        )}
                        {canManageSharing && activeGrants.length > 0 && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              onRevokeDeliverable(d.id);
                              setFeedback(`Revoked active share grant(s) for deliverable ${d.id}.`);
                            }}
                          >
                            <ShieldOff className="w-3 h-3" />
                            Revoke access
                          </Button>
                        )}
                      </div>
                    </div>

                    {sharingDeliverableId === d.id && projectClient && (
                      <div className="bg-ms-surface-secondary p-3 space-y-2 text-[12px]">
                        <div className="font-semibold text-ms-ink">
                          Preview &amp; Confirm Explicit Access Grant
                        </div>
                        <div className="text-ms-secondary">
                          Recipient: <strong>{projectClient.name}</strong> · Deliverable ID:{' '}
                          <span className="font-mono">{d.id}</span> · Revision:{' '}
                          <span className="font-mono">{d.surveyRevisionId}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={shareScope}
                            onChange={(e) =>
                              setShareScope(e.target.value as ShareGrantRecord['scope'])
                            }
                            className="h-7 px-2 text-[12px] bg-ms-surface!"
                          >
                            <option value="view_only">View only</option>
                            <option value="view_and_download">View &amp; download</option>
                          </select>
                          <select
                            value={shareExpiryDays}
                            onChange={(e) => setShareExpiryDays(Number(e.target.value))}
                            className="h-7 px-2 text-[12px] bg-ms-surface!"
                          >
                            <option value={30}>Expires in 30 days</option>
                            <option value={90}>Expires in 90 days</option>
                            <option value={180}>Expires in 180 days</option>
                          </select>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => handleConfirmShareDeliverable(d)}
                          >
                            Grant Explicit Access
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSharingDeliverableId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: MORE -> FINANCIALS */}
      {currentTab === 'financials' && (
        <SaasOperationsWorkspace
          workspaceId={wsId}
          workspaceSettings={workspace.settings}
          parcels={projectParcels.length > 0 ? projectParcels : parcels}
          clients={projectClient ? [projectClient] : clients}
          projects={[selectedProject]}
          areaUnit={areaUnit}
          shapefileExportCount={shapefileExportCount}
          apiCallCount={apiCallCount}
          initialTab="invoicing"
          onOperationsChange={onOperationsChange}
          onOpenParcel={(parcelId) =>
            onNavigate({
              surface: 'workspace',
              workspaceId: wsId,
              destination: 'land',
              parcelId,
              tab: 'overview',
            })
          }
          onOpenSubdivision={() => {}}
        />
      )}

      {/* TAB: MORE -> SETTINGS (Archive / Controlled Reopening) */}
      {currentTab === 'settings' && canManageProjects && (
        <div className="bg-ms-surface p-4 space-y-3 text-[13px]">
          <div className="text-[13px] font-semibold text-ms-ink">Project Settings &amp; Lifecycle</div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/8">
            <div>
              <div className="font-medium text-ms-ink">
                {selectedProject.archivedAtUtc ? 'Reopen archived project' : 'Archive project'}
              </div>
              <p className="text-[12px] text-ms-secondary">
                Archiving preserves all parcel history, restricted survey evidence, deliverables, and grant controls.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                onUpdateProject({
                  ...selectedProject,
                  archivedAtUtc: selectedProject.archivedAtUtc
                    ? null
                    : new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
                })
              }
            >
              <Archive className="w-3.5 h-3.5" />
              {selectedProject.archivedAtUtc ? 'Reopen Project' : 'Archive Project'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
