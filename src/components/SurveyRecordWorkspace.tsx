import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Compass,
  Download,
  FileCheck2,
  FileText,
  Globe,
  History,
  Lock,
  MapPin,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Table2,
  Upload,
} from 'lucide-react';
import { fetchWithSession } from '../engine/apiSession';
import type { PersistedVertexLockMeta } from '../engine/boundaryEditor';
import {
  buildDeliverableArtifact,
  computeSha256Hex,
  DELIVERABLE_GENERATOR_VERSION,
  persistDeliverableArtifactLocal,
  resolveAndDownloadDeliverable,
  triggerBrowserDownload,
  uint8ToBase64,
} from '../engine/deliverableGenerator';
import { getOfflineBlob, putOfflineBlob } from '../engine/offlineBlobDb';
import {
  SURVEY_OVERFLOW_TABS,
  SURVEY_PRIMARY_TABS,
  type CanonicalLocation,
  type SurveyDetailTab,
} from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import {
  adoptSurveyBoundaryIntoParcel,
  createSurveyRecord,
  generateDeliverableFromSurvey,
  getSurveyScopedDocuments,
  getSurveyScopedPoints,
  linkPersonalSurveyToLand,
  previewBoundaryAdoption,
  recordSurveyReviewDecision,
  reopenSurveyAsNewRevision,
  submitSurveyForReview,
} from '../engine/surveyWorkflow';
import {
  buildRevisionFromParts,
  formatArea,
  formatLength,
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from '../engine/surveyEngine';
import type { UserPreferences } from '../engine/localStore';
import type { PlatformState } from '../engine/platformStore';
import type {
  AreaUnit,
  ClientDirectoryRecord,
  DeliverableFormat,
  DeliverableRecord,
  LengthUnit,
  LocalParcelRecord,
  MapLayerRecord,
  ParcelRevision,
  Position,
  PropertyRecord,
  QualityReviewRecord,
  SurveyPointRecord,
  SurveyProjectRecord,
  SurveyRecord,
  SurveyRevisionRecord,
  SurveyType,
  WorkspaceDocumentRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { CogoToolsWorkspace } from './CogoToolsWorkspace';
import { FieldCaptureWorkspace } from './FieldCaptureWorkspace';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';
import { ReviewWorkspace } from './ReviewWorkspace';
import { SatelliteGisMap, type RemotePlotMetadata } from './SatelliteGisMap';
import { SubdivisionWorkspace } from './SubdivisionWorkspace';
import { SurveyPointsWorkspace } from './SurveyPointsWorkspace';
import { ContextMenuButton, type ContextMenuItem } from './ui/ContextMenu';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
  type OperationalStatus,
} from './ui/DesignSystem';
import { Table } from './ui/Table';

interface SurveyRecordWorkspaceProps {
  workspace: WorkspaceTenant;
  platform: PlatformState;
  role: WorkspaceRole;
  actorName: string;
  surveys: SurveyRecord[];
  projects: SurveyProjectRecord[];
  clients: ClientDirectoryRecord[];
  parcels: LocalParcelRecord[];
  properties: PropertyRecord[];
  deliverables: DeliverableRecord[];
  documents: WorkspaceDocumentRecord[];
  surveyPoints: SurveyPointRecord[];
  mapLayers: MapLayerRecord[];
  qualityReviews: QualityReviewRecord[];
  assignedSurveyIds: Set<string>;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  preferences: UserPreferences;
  mapsQuotaExceeded?: boolean;
  selectedSurveyId?: string;
  requestedRevisionId?: string;
  activeTab?: string;
  activeView?: string;
  initialProjectId?: string;
  initialParcelId?: string;
  onNavigate: (loc: CanonicalLocation) => void;
  onUpdatePlatform: (next: PlatformState) => void;
  onCreateSurvey: (survey: SurveyRecord) => void;
  onUpdateSurvey: (survey: SurveyRecord) => void;
  onUpsertParcel: (parcel: LocalParcelRecord, isUpdate: boolean) => void;
  onCreateProject: (project: SurveyProjectRecord) => void;
  onCreateDeliverable: (deliverable: DeliverableRecord) => void;
  onAddDocument: (doc: WorkspaceDocumentRecord) => void;
  onRecordQualityReview: (review: QualityReviewRecord) => void;
  onCommitLots: (records: LocalParcelRecord[], summary: string, parentPropertyId?: string) => void;
  onUpdatePreferences: (next: UserPreferences) => void;
  onRestoreBackup: (restored: LocalParcelRecord[], summary: string) => void;
  onShapefileExported: () => void;
  onSaveRoadLayer?: (layer: MapLayerRecord) => void;
  onAudit: (action: string, targetType: string, targetId: string, summary: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const TAB_LABELS: Record<SurveyDetailTab, string> = {
  overview: 'Overview',
  map: 'Map',
  capture: 'Capture',
  points: 'Points',
  calculations: 'Calculations',
  design: 'Design',
  quality: 'Quality',
  evidence: 'Evidence',
  review: 'Review',
  outputs: 'Outputs',
  history: 'History',
};

const SURVEY_TYPE_LABELS: Record<SurveyType, string> = {
  boundary: 'Boundary Survey',
  area_measurement: 'Area Measurement',
  traverse: 'Traverse Survey',
  subdivision: 'Subdivision Survey',
  topographic: 'Topographic / Detail',
  reconnaissance: 'Reconnaissance',
};

function mapSurveyStatus(status: SurveyRecord['status']): { key: OperationalStatus; label: string } {
  switch (status) {
    case 'approved':
    case 'completed':
      return { key: 'approved', label: status === 'approved' ? 'Approved' : 'Completed' };
    case 'submitted':
    case 'in_review':
      return { key: 'review', label: 'In Review' };
    case 'changes_requested':
      return { key: 'rejected', label: 'Changes Requested' };
    case 'archived':
      return { key: 'archived', label: 'Archived' };
    case 'in_progress':
      return { key: 'in_progress', label: 'In Progress' };
    default:
      return { key: 'draft', label: 'Draft' };
  }
}

function revisionToParcelRevision(
  survey: SurveyRecord,
  rev: SurveyRevisionRecord
): ParcelRevision | null {
  if (!rev.geometry) return null;
  const parts = normalizeGeometryToParts(rev.geometry);
  if (!parts.length) return null;
  const { revision } = buildRevisionFromParts({
    parcelId: survey.parcelId || `surv-geom-${survey.id}`,
    alias: survey.title,
    parts,
    methods: rev.methods.length ? rev.methods : [survey.method],
  });
  return {
    ...revision,
    revisionId: rev.revisionId,
    savedAt: rev.savedAtUtc,
  };
}

export const SurveyRecordWorkspace: React.FC<SurveyRecordWorkspaceProps> = ({
  workspace,
  platform,
  role,
  actorName,
  surveys,
  projects,
  clients,
  parcels,
  properties,
  deliverables,
  documents,
  surveyPoints,
  mapLayers,
  qualityReviews,
  assignedSurveyIds,
  areaUnit,
  lengthUnit,
  preferences,
  mapsQuotaExceeded = false,
  selectedSurveyId,
  requestedRevisionId,
  activeTab,
  activeView,
  initialProjectId,
  initialParcelId,
  onNavigate,
  onUpdatePlatform,
  onCreateSurvey,
  onUpdateSurvey,
  onUpsertParcel,
  onCreateProject,
  onCreateDeliverable,
  onAddDocument,
  onRecordQualityReview,
  onCommitLots,
  onUpdatePreferences,
  onRestoreBackup,
  onShapefileExported,
  onSaveRoadLayer,
  onAudit,
  onDirtyChange,
}) => {
  const isPersonal = workspace.experience === 'personal';
  const canEdit = hasPermission(role, 'survey.edit');
  const canApprove = hasPermission(role, 'survey.approve');
  const canManageProjects = hasPermission(role, 'projects.manage');
  const canReadClients = hasPermission(role, 'clients.read');
  const canReadProjects = hasPermission(role, 'projects.read');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SurveyRecord['status']>('all');
  const [moreOpen, setMoreOpen] = useState(false);
  const [mapMode, setMapMode] = useState<'satellite' | 'vector' | 'coords'>(() =>
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY && !mapsQuotaExceeded ? 'satellite' : 'vector'
  );
  const [remotePlotNonce, setRemotePlotNonce] = useState(0);
  const [feedback, setFeedback] = useState<{
    tone: 'info' | 'warning' | 'error' | 'success';
    text: string;
  } | null>(null);

  // New Survey Quick-Start state (R03 URL query sync + R01 stable member assignee)
  const wsMembers = useMemo(
    () => (platform.members ?? []).filter((m) => m.workspaceId === workspace.id),
    [platform.members, workspace.id]
  );
  const [showNewSurveyForm, setShowNewSurveyForm] = useState(
    Boolean(activeView === 'new' || initialProjectId || initialParcelId)
  );
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<SurveyType>('boundary');
  const [newProjectId, setNewProjectId] = useState(initialProjectId ?? '');
  const [newProjectSearch, setNewProjectSearch] = useState('');
  const [newParcelId, setNewParcelId] = useState(initialParcelId ?? '');
  const [newAssigneeMemberId, setNewAssigneeMemberId] = useState<string>('');
  const [showInlineCreateProject, setShowInlineCreateProject] = useState(false);
  const [inlineProjTitle, setInlineProjTitle] = useState('');
  const [inlineProjClientId, setInlineProjClientId] = useState(clients[0]?.id ?? '');

  useEffect(() => {
    if (activeView === 'new' || initialProjectId || initialParcelId) {
      setShowNewSurveyForm(true);
    }
    if (initialProjectId) setNewProjectId(initialProjectId);
    if (initialParcelId) setNewParcelId(initialParcelId);
  }, [activeView, initialProjectId, initialParcelId]);

  // Review & Adoption state
  const [reviewNotes, setReviewNotes] = useState('');
  const [adoptTargetParcelId, setAdoptTargetParcelId] = useState<string>('');
  const [showAdoptConfirm, setShowAdoptConfirm] = useState(false);

  // Evidence upload state (R09: real file upload + explicit note mode)
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState<WorkspaceDocumentRecord['category']>('other');
  const [evSelectedFile, setEvSelectedFile] = useState<File | null>(null);
  const [evNoteText, setEvNoteText] = useState('');
  const [evBusy, setEvBusy] = useState(false);
  const evFileInputRef = useRef<HTMLInputElement | null>(null);

  // Deliverable creation state (R10: real artifact generation)
  const [delivFormat, setDelivFormat] = useState<DeliverableFormat>('deed_plan_pdf');
  const [delivTitle, setDelivTitle] = useState('');
  const [delivBusy, setDelivBusy] = useState(false);

  const visibleSurveys = useMemo(() => {
    if (!isPersonal && !canReadProjects) {
      return surveys.filter((s) => assignedSurveyIds.has(s.id));
    }
    return surveys;
  }, [surveys, isPersonal, canReadProjects, assignedSurveyIds]);

  const activeSurvey = useMemo(
    () => (selectedSurveyId ? visibleSurveys.find((s) => s.id === selectedSurveyId) ?? null : null),
    [visibleSurveys, selectedSurveyId]
  );

  // Strict explicit revision lookup (no silent fallback to latest revision — N15)
  const activeRevision = useMemo<SurveyRevisionRecord | null>(() => {
    if (!activeSurvey) return null;
    if (requestedRevisionId) {
      return activeSurvey.revisions.find((r) => r.revisionId === requestedRevisionId) ?? null;
    }
    return (
      activeSurvey.revisions.find((r) => r.revisionId === activeSurvey.currentRevisionId) ??
      activeSurvey.revisions[0] ??
      null
    );
  }, [activeSurvey, requestedRevisionId]);

  const currentTab: SurveyDetailTab = useMemo(() => {
    const allowed: SurveyDetailTab[] = [...SURVEY_PRIMARY_TABS, ...SURVEY_OVERFLOW_TABS];
    if (activeTab && allowed.includes(activeTab as SurveyDetailTab)) {
      return activeTab as SurveyDetailTab;
    }
    return 'overview';
  }, [activeTab]);

  // Build LocalParcelRecord wrapper around active survey revision for existing GIS/COGO/Capture tools
  const surveyWorkingParcel = useMemo<LocalParcelRecord | null>(() => {
    if (!activeSurvey || !activeRevision) return null;
    const revSnap = revisionToParcelRevision(activeSurvey, activeRevision);
    if (revSnap) {
      return {
        id: activeSurvey.parcelId || `surv-geom-${activeSurvey.id}`,
        workspaceId: workspace.id,
        origin: 'local-draft',
        sourceLabel: `${activeSurvey.title} (R${activeRevision.versionNumber})`,
        revision: revSnap,
        history: activeSurvey.revisions
          .map((r) => revisionToParcelRevision(activeSurvey, r))
          .filter((g): g is ParcelRevision => Boolean(g)),
        metadata: {
          reference: activeSurvey.id,
          location: workspace.country,
          notes: activeSurvey.notes,
        },
      };
    }
    if (activeSurvey.parcelId) {
      return parcels.find((p) => p.id === activeSurvey.parcelId) ?? null;
    }
    return null;
  }, [activeSurvey, activeRevision, parcels, workspace.id, workspace.country]);

  const surveyAnalysis = useMemo(
    () => (surveyWorkingParcel ? validateAndAnalyzeRevision(surveyWorkingParcel.revision) : null),
    [surveyWorkingParcel]
  );

  // Adoption preview
  const adoptionTargetParcel = useMemo(() => {
    const id = adoptTargetParcelId || activeSurvey?.parcelId || '';
    return parcels.find((p) => p.id === id) ?? null;
  }, [adoptTargetParcelId, activeSurvey?.parcelId, parcels]);

  const adoptionPreview = useMemo(() => {
    if (!activeSurvey || !activeRevision || !adoptionTargetParcel) return null;
    return previewBoundaryAdoption(activeSurvey, activeRevision.revisionId, adoptionTargetParcel);
  }, [activeSurvey, activeRevision, adoptionTargetParcel]);

  const clientNameForProject = (proj: SurveyProjectRecord): string =>
    clients.find((c) => c.id === proj.clientId)?.name ?? '';

  const handleCreateNewSurvey = () => {
    const chosenMember = wsMembers.find((m) => m.id === newAssigneeMemberId) ?? null;
    const res = createSurveyRecord({
      workspace,
      title: newTitle.trim() || (isPersonal ? 'My Land Survey' : 'Field Boundary Survey'),
      type: newType,
      projectId: isPersonal ? null : newProjectId || null,
      projects,
      parcelId: newParcelId || null,
      parcels,
      assigneeName: chosenMember?.fullName || actorName,
      assigneeMemberId: chosenMember?.id ?? null,
      assigneeEmail: chosenMember?.email ?? undefined,
      assignmentId: chosenMember ? `asgn-${Date.now().toString(36)}` : null,
      actorName,
    });
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error });
      return;
    }
    onCreateSurvey(res.survey);
    onAudit('survey.created', 'survey', res.survey.id, `Created survey "${res.survey.title}".`);
    setNewTitle('');
    setNewAssigneeMemberId('');
    setShowNewSurveyForm(false);
    setFeedback(null);
    onNavigate({
      surface: 'workspace',
      workspaceId: workspace.id,
      destination: 'surveys',
      surveyId: res.survey.id,
      tab: 'overview',
      revisionId: res.survey.currentRevisionId,
    });
  };

  const handleQuickCreateProject = () => {
    if (!inlineProjTitle.trim()) return;
    const cli = clients.find((c) => c.id === inlineProjClientId) ?? clients[0];
    const proj: SurveyProjectRecord = {
      id: `proj-${Date.now().toString(36)}`,
      workspaceId: workspace.id,
      code: `PRJ-${new Date().getFullYear()}-${String(projects.length + 1).padStart(3, '0')}`,
      title: inlineProjTitle.trim(),
      clientId: cli?.id ?? '',
      propertyId: properties[0]?.id ?? '',
      linkedParcelIds: newParcelId ? [newParcelId] : [],
      status: 'fieldwork',
      leadSurveyor: actorName,
      dueDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      budgetUsd: 0,
      tasks: [],
    };
    onCreateProject(proj);
    setNewProjectId(proj.id);
    setInlineProjTitle('');
    setShowInlineCreateProject(false);
    setFeedback({ tone: 'success', text: `Created project ${proj.code} — ready to start your survey.` });
  };

  // =========================================================================
  // DIRECTORY / CHOOSER VIEW (no selectedSurveyId)
  // =========================================================================
  if (!selectedSurveyId) {
    const filteredProjects = projects.filter((p) => {
      if (p.archivedAtUtc) return false;
      const q = newProjectSearch.trim().toLowerCase();
      if (!q) return true;
      const cName = clientNameForProject(p).toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (canReadClients && cName.includes(q))
      );
    });

    const filteredSurveys = visibleSurveys.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.type.toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-3">
        <PageHeader
          title={
            isPersonal
              ? 'My Surveys'
              : !canReadProjects
                ? 'My Assigned Surveys'
                : 'Surveys & Field Quick-Start'
          }
          description={
            isPersonal
              ? 'Capture, measure, and review your land locally on this device — no clients, projects, or cloud login required.'
              : !canReadProjects
                ? 'Surveys currently assigned to you. Open any survey to continue field capture or review measurements.'
                : 'Select a project to start a new survey, or open an active survey record.'
          }
          actions={
            canEdit && (isPersonal || canReadProjects) ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  if (isPersonal && !showNewSurveyForm) {
                    const res = createSurveyRecord({
                      workspace,
                      title: `Land Survey ${surveys.length + 1}`,
                      type: 'boundary',
                      parcelId: initialParcelId || null,
                      parcels,
                      assigneeName: actorName,
                      actorName,
                    });
                    if (res.ok) {
                      onCreateSurvey(res.survey);
                      onAudit('survey.created', 'survey', res.survey.id, `Created personal survey "${res.survey.title}".`);
                      onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'surveys',
                        surveyId: res.survey.id,
                        tab: 'capture',
                        revisionId: res.survey.currentRevisionId,
                      });
                    }
                  } else {
                    setShowNewSurveyForm((v) => !v);
                  }
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                New Survey
              </Button>
            ) : undefined
          }
        />

        {feedback && (
          <NoticeBanner tone={feedback.tone} onDismiss={() => setFeedback(null)}>
            {feedback.text}
          </NoticeBanner>
        )}

        {(showNewSurveyForm || (!isPersonal && canEdit && canReadProjects && activeView === 'new')) && (
          <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-ms-ink">
                  {isPersonal ? 'Create New Survey Draft' : 'Start New Project Survey'}
                </h2>
                <p className="text-[12px] text-ms-secondary">
                  {isPersonal
                    ? 'Saves immediately to local storage. You can link it to a land parcel later.'
                    : 'Every professional survey belongs to a project so observations, QA sign-off, and deliverables stay traceable.'}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowNewSurveyForm(false)}>
                Close
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px]">
              <label className="space-y-1">
                <span className="text-[11.5px] font-medium text-ms-secondary">Survey Title</span>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. North Block Boundary Resurvey"
                  className="w-full h-8 px-2.5 text-ms-ink"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11.5px] font-medium text-ms-secondary">Survey Type</span>
                <select
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as SurveyType)}
                  className="w-full h-8 px-2.5 text-ms-ink"
                >
                  {(Object.keys(SURVEY_TYPE_LABELS) as SurveyType[]).map((t) => (
                    <option key={t} value={t}>
                      {SURVEY_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </label>

              {!isPersonal && (
                <div className="space-y-1 md:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-ms-secondary">
                      Parent Project (Required)
                    </span>
                    {canManageProjects && (
                      <button
                        type="button"
                        onClick={() => setShowInlineCreateProject((v) => !v)}
                        className="text-[11.5px] font-medium text-ms-link hover:underline"
                      >
                        {showInlineCreateProject ? 'Cancel new project' : '+ Create project'}
                      </button>
                    )}
                  </div>

                  {showInlineCreateProject ? (
                    <div className="bg-ms-surface-secondary p-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={inlineProjTitle}
                        onChange={(e) => setInlineProjTitle(e.target.value)}
                        placeholder="New project title…"
                        className="h-8 px-2.5 text-[12px] bg-ms-surface!"
                      />
                      {canReadClients && (
                        <select
                          value={inlineProjClientId}
                          onChange={(e) => setInlineProjClientId(e.target.value)}
                          className="h-8 px-2 text-[12px] bg-ms-surface!"
                        >
                          {clients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <Button variant="primary" size="sm" onClick={handleQuickCreateProject}>
                        Create &amp; Select Project
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <input
                        type="search"
                        value={newProjectSearch}
                        onChange={(e) => setNewProjectSearch(e.target.value)}
                        placeholder="Search project code or title…"
                        className="w-full h-7 px-2.5 text-[12px]"
                      />
                      <select
                        aria-label="Parent Project"
                        value={newProjectId}
                        onChange={(e) => setNewProjectId(e.target.value)}
                        className="w-full h-8 px-2.5 text-ms-ink"
                      >
                        <option value="">Select a project…</option>
                        {filteredProjects.map((p) => {
                          const cName = clientNameForProject(p);
                          return (
                            <option key={p.id} value={p.id}>
                              {p.code} — {p.title}
                              {canReadClients && cName ? ` (${cName})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <label className="space-y-1 md:col-span-2">
                <span className="text-[11.5px] font-medium text-ms-secondary">
                  Linked Land Parcel (Optional)
                </span>
                <select
                  value={newParcelId}
                  onChange={(e) => setNewParcelId(e.target.value)}
                  className="w-full h-8 px-2.5 text-ms-ink"
                >
                  <option value="">Start unlinked (link later)</option>
                  {parcels
                    .filter((p) => !p.metadata?.archived)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.revision.alias} · {formatArea(p.revision.metrics.netM2, areaUnit)}
                      </option>
                    ))}
                </select>
              </label>

              {!isPersonal && wsMembers.length > 0 && (
                <label className="space-y-1 md:col-span-2">
                  <span className="text-[11.5px] font-medium text-ms-secondary">
                    Assigned Member (Stable Assignment Identity)
                  </span>
                  <select
                    value={newAssigneeMemberId}
                    onChange={(e) => setNewAssigneeMemberId(e.target.value)}
                    className="w-full h-8 px-2.5 text-ms-ink"
                  >
                    <option value="">Self / unassigned ({actorName})</option>
                    {wsMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({m.role.replace(/_/g, ' ')})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button variant="outline" size="sm" onClick={() => setShowNewSurveyForm(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleCreateNewSurvey}>
                Create Survey Draft
              </Button>
            </div>
          </section>
        )}

        {/* Filter Bar */}
        <div className="bg-ms-surface border border-ms-border p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'draft', 'submitted', 'changes_requested', 'approved', 'completed'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-[12px] font-medium ${
                    statusFilter === st
                      ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                      : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
                  }`}
                >
                  {st === 'all'
                    ? 'All'
                    : st === 'changes_requested'
                      ? 'Changes Req.'
                      : st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              )
            )}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter surveys…"
            className="h-7 w-56 px-2.5 text-[12px]"
          />
        </div>

        {/* Survey Directory Table */}
        <section className="bg-ms-surface border border-ms-border overflow-x-auto">
          {filteredSurveys.length === 0 ? (
            <EmptyState
              icon={<Compass className="w-5 h-5" />}
              title="No surveys found"
              description={
                isPersonal
                  ? 'Start a local survey to capture boundary observations, coordinates, or satellite plots.'
                  : 'No surveys match the current filter in your scope.'
              }
            />
          ) : (
            <Table<SurveyRecord>
              paginate
              defaultPageSize={25}
              tableId="surveys.list"
              columnVisibilityToggle
              rows={filteredSurveys}
              rowKey={(s) => s.id}
              onRowClick={(s) => {
                const curRev =
                  s.revisions.find((r) => r.revisionId === s.currentRevisionId) ?? s.revisions[0];
                onNavigate({
                  surface: 'workspace',
                  workspaceId: workspace.id,
                  destination: 'surveys',
                  surveyId: s.id,
                  tab: 'overview',
                  revisionId: curRev?.revisionId,
                });
              }}
              columns={[
                {
                  id: 'survey',
                  header: 'Survey',
                  sortable: true,
                  sortKey: (s) => s.title,
                  cell: (s) => (
                    <>
                      <div className="font-medium text-ms-ink">{s.title}</div>
                      <div className="text-[11px] text-ms-muted">
                        {SURVEY_TYPE_LABELS[s.type]} · Updated {s.updatedAtUtc.slice(0, 10)}
                      </div>
                    </>
                  ),
                },
                ...(!isPersonal && canReadProjects
                  ? [
                      {
                        id: 'project',
                        header: 'Project',
                        sortable: true,
                        sortKey: (s: SurveyRecord) => {
                          const proj = s.projectId
                            ? projects.find((p) => p.id === s.projectId)
                            : null;
                          return proj ? `${proj.code} ${proj.title}` : '';
                        },
                        cell: (s: SurveyRecord) => {
                          const proj = s.projectId
                            ? projects.find((p) => p.id === s.projectId)
                            : null;
                          return (
                            <span className="text-ms-secondary">
                              {proj ? `${proj.code} · ${proj.title}` : 'Unlinked'}
                            </span>
                          );
                        },
                      },
                    ]
                  : []),
                {
                  id: 'parcel',
                  header: 'Linked Parcel',
                  sortable: true,
                  sortKey: (s) => {
                    const parcel = s.parcelId ? parcels.find((p) => p.id === s.parcelId) : null;
                    return parcel ? parcel.revision.alias : '';
                  },
                  cell: (s) => {
                    const parcel = s.parcelId ? parcels.find((p) => p.id === s.parcelId) : null;
                    return (
                      <span className="text-ms-secondary">
                        {parcel ? parcel.revision.alias : 'Not linked'}
                      </span>
                    );
                  },
                },
                {
                  id: 'revision',
                  header: 'Revision',
                  sortable: true,
                  sortKey: (s) => {
                    const curRev =
                      s.revisions.find((r) => r.revisionId === s.currentRevisionId) ??
                      s.revisions[0];
                    return curRev?.versionNumber ?? 1;
                  },
                  cell: (s) => {
                    const curRev =
                      s.revisions.find((r) => r.revisionId === s.currentRevisionId) ??
                      s.revisions[0];
                    return (
                      <span className="font-mono text-[11.5px] text-ms-ink">
                        R{curRev?.versionNumber ?? 1}
                      </span>
                    );
                  },
                },
                {
                  id: 'status',
                  header: 'Status',
                  sortable: true,
                  sortKey: (s) => s.status,
                  cell: (s) => {
                    const st = mapSurveyStatus(s.status);
                    return <StatusIndicator status={st.key} label={st.label} />;
                  },
                },
                {
                  id: 'sync',
                  header: 'Sync',
                  sortable: true,
                  sortKey: (s) => s.syncState,
                  cell: (s) => (
                    <span className="text-[11.5px] text-ms-secondary">
                      {s.syncState === 'synced'
                        ? 'Synced'
                        : s.syncState === 'pending'
                          ? 'Pending sync'
                          : s.syncState === 'conflict'
                            ? 'Conflict'
                            : 'Saved on device'}
                    </span>
                  ),
                },
                {
                  id: 'action',
                  header: '',
                  align: 'right',
                  cell: (s) => {
                    const curRev =
                      s.revisions.find((r) => r.revisionId === s.currentRevisionId) ??
                      s.revisions[0];
                    return (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: workspace.id,
                            destination: 'surveys',
                            surveyId: s.id,
                            tab:
                              s.status === 'draft' || s.status === 'changes_requested'
                                ? 'capture'
                                : 'overview',
                            revisionId: curRev?.revisionId,
                          });
                        }}
                      >
                        {s.status === 'draft' || s.status === 'changes_requested' ? 'Resume' : 'Open'}
                      </Button>
                    );
                  },
                },
              ]}
            />
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // UNAVAILABLE SURVEY OR MISSING EXPLICIT REVISION (Zero silent fallback - N15)
  // =========================================================================
  if (!activeSurvey || !activeRevision) {
    return (
      <div className="bg-ms-surface border border-ms-border p-8 text-center space-y-3 max-w-lg mx-auto my-8">
        <Lock className="w-6 h-6 text-ms-muted mx-auto" />
        <h2 className="text-[15px] font-semibold text-ms-ink">
          {!activeSurvey ? 'Survey unavailable' : 'Survey revision unavailable'}
        </h2>
        <p className="text-[12.5px] text-ms-secondary">
          {!activeSurvey
            ? 'This survey could not be found in your current workspace or you do not have access to it.'
            : `Revision "${requestedRevisionId}" does not exist on this survey. Markstone does not silently substitute another revision.`}
        </p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <Button
            variant="primary"
            size="sm"
            onClick={() =>
              onNavigate({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: activeSurvey ? 'surveys' : 'dashboard',
                surveyId: activeSurvey?.id,
                tab: activeSurvey ? 'history' : undefined,
              })
            }
          >
            {activeSurvey ? 'View Survey History' : 'Return to Dashboard'}
          </Button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SURVEY RECORD CONTEXT VIEW
  // =========================================================================
  const revLabel = `R${activeRevision.versionNumber}`;
  const isRevisionFrozen = activeRevision.frozen || (activeRevision.status !== 'draft' && activeRevision.status !== 'in_progress');
  const parentProject = activeSurvey.projectId
    ? projects.find((p) => p.id === activeSurvey.projectId) ?? null
    : null;
  const surveyStatusView = mapSurveyStatus(activeSurvey.status);
  const scopedPoints = getSurveyScopedPoints(surveyPoints, activeSurvey.id);
  const scopedDocs = getSurveyScopedDocuments(
    documents,
    activeSurvey.id,
    activeSurvey.revisions.map((r) => r.revisionId)
  );
  const surveyDeliverables = deliverables.filter((d) => d.surveyId === activeSurvey.id);

  const navigateTab = (tab: SurveyDetailTab) => {
    setMoreOpen(false);
    onNavigate({
      surface: 'workspace',
      workspaceId: workspace.id,
      destination: 'surveys',
      surveyId: activeSurvey.id,
      tab,
      revisionId: activeRevision.revisionId,
    });
  };

  const handleSaveGeometryIntoActiveRevision = (record: LocalParcelRecord, isUpdate: boolean) => {
    if (isRevisionFrozen) {
      setFeedback({
        tone: 'warning',
        text: `${revLabel} is frozen. Reopen as a new revision to edit observations.`,
      });
      return;
    }
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const updatedRevs = activeSurvey.revisions.map((r) =>
      r.revisionId === activeRevision.revisionId
        ? {
            ...r,
            geometry: record.revision.geometry,
            metrics: record.revision.metrics,
            methods: record.revision.methods,
            savedAtUtc: now,
          }
        : r
    );
    const updatedSurvey: SurveyRecord = {
      ...activeSurvey,
      revisions: updatedRevs,
      updatedAtUtc: now,
      syncState: 'pending',
    };
    onUpdateSurvey(updatedSurvey);
    if (!activeSurvey.parcelId) {
      onUpsertParcel({ ...record, workspaceId: workspace.id }, isUpdate);
    }
    onAudit(
      'survey.geometry_saved',
      'survey',
      activeSurvey.id,
      `Saved boundary geometry in ${activeSurvey.title} (${revLabel}).`
    );
    setFeedback({
      tone: 'success',
      text: `Saved geometry into ${activeSurvey.title} (${revLabel}) locally on this device.`,
    });
    onDirtyChange?.(false);
  };

  const handleRemotePlotIntoSurvey = (ring: Position[], meta?: RemotePlotMetadata) => {
    if (ring.length < 3 || isRevisionFrozen) return;
    const { revision } = buildRevisionFromParts({
      parcelId: activeSurvey.parcelId || `surv-parcel-${activeSurvey.id}`,
      alias: meta?.alias?.trim() || activeSurvey.title,
      parts: [[ring]],
      methods: ['map'],
    });
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const updatedSurvey: SurveyRecord = {
      ...activeSurvey,
      revisions: activeSurvey.revisions.map((r) =>
        r.revisionId === activeRevision.revisionId
          ? { ...r, geometry: revision.geometry, metrics: revision.metrics, methods: ['map'], savedAtUtc: now }
          : r
      ),
      updatedAtUtc: now,
      syncState: 'pending',
    };
    onUpdateSurvey(updatedSurvey);
    onAudit(
      'survey.remote_plot',
      'survey',
      activeSurvey.id,
      `Captured remote satellite boundary (${ring.length - 1} vertices) into ${activeSurvey.title} (${revLabel}).`
    );
    setFeedback({
      tone: 'success',
      text: `Saved remote satellite plot into ${revLabel} (${formatArea(revision.metrics.netM2, areaUnit)}).`,
    });
  };

  const handleSaveEditedSurveyBoundary = (
    _parcelId: string,
    revision: ParcelRevision,
    vertexMeta: PersistedVertexLockMeta[]
  ) => {
    if (isRevisionFrozen) return;
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const updatedSurvey: SurveyRecord = {
      ...activeSurvey,
      revisions: activeSurvey.revisions.map((r) =>
        r.revisionId === activeRevision.revisionId
          ? {
              ...r,
              geometry: revision.geometry,
              metrics: revision.metrics,
              savedAtUtc: now,
            }
          : r
      ),
      updatedAtUtc: now,
      syncState: 'pending',
    };
    onUpdateSurvey(updatedSurvey);
    const lockedCount = vertexMeta.filter((m) => m.locked).length;
    onAudit(
      'survey.boundary_edited',
      'survey',
      activeSurvey.id,
      `Updated boundary geometry on ${activeSurvey.title} (${revLabel}, ${lockedCount} locked point${lockedCount === 1 ? '' : 's'}).`
    );
    setFeedback({
      tone: 'success',
      text: `Saved edited boundary into ${revLabel} (${formatArea(revision.metrics.netM2, areaUnit)}).`,
    });
  };

  const handleSubmitReview = () => {
    const res = submitSurveyForReview(activeSurvey, actorName);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error });
      return;
    }
    onUpdateSurvey(res.survey);
    onAudit('survey.submitted', 'survey', activeSurvey.id, `Submitted "${activeSurvey.title}" (${revLabel}) for QA review.`);
    setFeedback({ tone: 'success', text: `${revLabel} frozen and submitted.` });
  };

  const handleDecision = (decision: 'approved' | 'changes_requested') => {
    const reason =
      reviewNotes.trim() ||
      (decision === 'approved' ? 'Approved after QA verification.' : 'Field corrections requested.');
    const res = recordSurveyReviewDecision({
      survey: activeSurvey,
      revisionId: activeRevision.revisionId,
      decision,
      reviewerName: actorName,
      reviewerRole: role,
      reason,
    });
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error });
      return;
    }
    onUpdateSurvey(res.survey);
    if (surveyWorkingParcel) {
      onRecordQualityReview({
        id: `qa-${Date.now().toString(36)}`,
        workspaceId: workspace.id,
        parcelId: surveyWorkingParcel.id,
        parcelAlias: activeSurvey.title,
        revisionId: activeRevision.revisionId,
        surveyId: activeSurvey.id,
        projectId: activeSurvey.projectId,
        status: decision === 'approved' ? 'approved' : 'changes_requested',
        reviewerName: actorName,
        reviewerRole: role,
        automatedChecksPassed: surveyAnalysis?.valid ?? true,
        findings: surveyAnalysis?.issues.map((i) => i.message) ?? [],
        notes: reason,
        reviewedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      });
    }
    setReviewNotes('');
    onAudit(`survey.${decision}`, 'survey', activeSurvey.id, `Survey "${activeSurvey.title}" marked ${decision}.`);
    setFeedback({
      tone: decision === 'approved' ? 'success' : 'warning',
      text:
        decision === 'approved'
          ? `Approved ${revLabel}. You can now generate outputs or explicitly adopt the boundary into the Land Register.`
          : `Changes requested on ${revLabel}. New editable successor revision opened while preserving ${revLabel}.`,
    });
    if (res.successorRevisionId) {
      onNavigate({
        surface: 'workspace',
        workspaceId: workspace.id,
        destination: 'surveys',
        surveyId: activeSurvey.id,
        tab: 'overview',
        revisionId: res.successorRevisionId,
      });
    }
  };

  const handleReopenRevision = () => {
    const updated = reopenSurveyAsNewRevision(activeSurvey, actorName);
    const newRev = updated.revisions.find((r) => r.revisionId === updated.currentRevisionId);
    onUpdateSurvey(updated);
    onAudit('survey.reopened', 'survey', activeSurvey.id, `Reopened "${activeSurvey.title}" as R${newRev?.versionNumber ?? ''}.`);
    setFeedback({ tone: 'info', text: `Opened new editable revision R${newRev?.versionNumber ?? ''}. Prior revisions remain immutable.` });
    onNavigate({
      surface: 'workspace',
      workspaceId: workspace.id,
      destination: 'surveys',
      surveyId: activeSurvey.id,
      tab: 'capture',
      revisionId: updated.currentRevisionId,
    });
  };

  const handlePersonalSaveToMyLand = () => {
    const res = linkPersonalSurveyToLand({
      survey: activeSurvey,
      existingParcels: parcels,
      mode: adoptionTargetParcel ? 'link_existing' : 'create_new',
      targetParcelId: adoptionTargetParcel?.id,
      newParcelAlias: activeSurvey.title,
    });
    if (res.createdParcel) {
      onUpsertParcel(res.createdParcel, false);
    } else if (adoptionTargetParcel && activeRevision.geometry) {
      const adopted = adoptSurveyBoundaryIntoParcel({
        survey: activeSurvey,
        surveyRevisionId: activeRevision.revisionId,
        targetParcel: adoptionTargetParcel,
        actorName,
        actorRole: role,
      });
      if (adopted.ok) {
        onUpsertParcel(adopted.updatedParcel, true);
        onUpdateSurvey(adopted.updatedSurvey);
        setShowAdoptConfirm(false);
        setFeedback({ tone: 'success', text: `Updated "${adopted.updatedParcel.revision.alias}" in My Land.` });
        return;
      }
    }
    onUpdateSurvey(res.survey);
    setShowAdoptConfirm(false);
    const targetName = res.createdParcel?.revision.alias ?? adoptionTargetParcel?.revision.alias ?? activeSurvey.title;
    onAudit('survey.saved_to_land', 'parcel', res.survey.parcelId ?? activeSurvey.id, `Linked personal survey "${activeSurvey.title}" to My Land ("${targetName}").`);
    setFeedback({ tone: 'success', text: `Saved boundary from ${revLabel} into My Land ("${targetName}").` });
  };

  const handleConfirmAdoptBoundary = () => {
    if (!adoptionTargetParcel) {
      setFeedback({ tone: 'error', text: 'Select a target land parcel first.' });
      return;
    }
    const res = adoptSurveyBoundaryIntoParcel({
      survey: activeSurvey,
      surveyRevisionId: activeRevision.revisionId,
      targetParcel: adoptionTargetParcel,
      actorName,
      actorRole: role,
    });
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error });
      return;
    }
    onUpsertParcel(res.updatedParcel, true);
    onUpdateSurvey(res.updatedSurvey);
    setShowAdoptConfirm(false);
    onAudit(
      'survey.boundary_adopted',
      'parcel',
      res.updatedParcel.id,
      `Adopted boundary from "${activeSurvey.title}" (${revLabel}) into "${res.updatedParcel.revision.alias}".`
    );
    setFeedback({
      tone: 'success',
      text: `Adopted ${revLabel} boundary into "${res.updatedParcel.revision.alias}". Previous parcel geometry preserved in history.`,
    });
  };

  const handleGenerateDeliverable = async (
    overrideFormat?: DeliverableFormat,
    overrideTitle?: string
  ) => {
    const fmt = overrideFormat ?? delivFormat;
    setDelivBusy(true);
    try {
      const priorSame = deliverables.filter(
        (d) =>
          d.surveyId === activeSurvey.id &&
          d.surveyRevisionId === activeRevision.revisionId &&
          d.format === fmt
      );
      const nextFileVersion = priorSame.reduce((m, d) => Math.max(m, d.fileVersion), 0) + 1;
      const fallbackParcel = activeSurvey.parcelId
        ? parcels.find((p) => p.id === activeSurvey.parcelId) ?? null
        : surveyWorkingParcel;

      const artifact = await buildDeliverableArtifact({
        survey: activeSurvey,
        surveyRevisionId: activeRevision.revisionId,
        format: fmt,
        fileVersion: nextFileVersion,
        workspace,
        fallbackParcel,
        areaUnit,
      });

      const res = generateDeliverableFromSurvey({
        survey: activeSurvey,
        surveyRevisionId: activeRevision.revisionId,
        format: fmt,
        title: (overrideTitle ?? delivTitle).trim() || undefined,
        actorName,
        existingDeliverables: deliverables,
        checksumSha256: artifact.sha256,
        byteLength: artifact.byteLength,
        generatorVersion: DELIVERABLE_GENERATOR_VERSION,
        fileName: artifact.fileName,
        mimeType: artifact.mimeType,
      });
      if (!res.ok) {
        setFeedback({ tone: 'error', text: res.error });
        return;
      }

      const blobRef = await persistDeliverableArtifactLocal(res.deliverable.id, artifact);
      const enrichedDeliverable: DeliverableRecord = {
        ...res.deliverable,
        blobRef,
        checksumSha256: artifact.sha256,
        byteLength: artifact.byteLength,
        generatorVersion: artifact.generatorVersion,
        fileName: artifact.fileName,
        mimeType: artifact.mimeType,
      };

      // Best-effort server artifact persistence (never blocks offline local creation)
      void fetchWithSession('/api/v1/deliverables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: enrichedDeliverable.id,
          workspaceId: workspace.id,
          surveyId: enrichedDeliverable.surveyId,
          surveyRevisionId: enrichedDeliverable.surveyRevisionId,
          projectId: enrichedDeliverable.projectId,
          title: enrichedDeliverable.title,
          format: enrichedDeliverable.format,
          fileVersion: enrichedDeliverable.fileVersion,
          fileName: artifact.fileName,
          mimeType: artifact.mimeType,
          watermarked: enrichedDeliverable.watermarked,
          generatorVersion: artifact.generatorVersion,
          checksumSha256: artifact.sha256,
          contentBase64: uint8ToBase64(artifact.bytes),
          generatedBy: actorName,
        }),
      }).catch(() => {});

      onCreateDeliverable(enrichedDeliverable);
      setDelivTitle('');
      onAudit(
        'deliverable.created',
        'deliverable',
        enrichedDeliverable.id,
        `Generated ${artifact.fileName} (${artifact.byteLength} bytes, SHA-256 ${artifact.sha256.slice(0, 12)}…) pinned to ${revLabel}.`
      );
      setFeedback({
        tone: 'success',
        text: `Generated "${enrichedDeliverable.title}" (${artifact.byteLength.toLocaleString()} bytes · SHA-256 ${artifact.sha256.slice(0, 12)}…)${enrichedDeliverable.watermarked ? ' · Watermarked DRAFT — UNAPPROVED' : ''}.`,
      });
    } catch (err: unknown) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to generate deliverable artifact.',
      });
    } finally {
      setDelivBusy(false);
    }
  };

  const handleDownloadDeliverable = async (d: DeliverableRecord) => {
    const fallbackParcel = activeSurvey.parcelId
      ? parcels.find((p) => p.id === activeSurvey.parcelId) ?? null
      : surveyWorkingParcel;
    const res = await resolveAndDownloadDeliverable({
      deliverable: d,
      survey: activeSurvey,
      workspace,
      fallbackParcel,
      areaUnit,
    });
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error });
      return;
    }
    onAudit('deliverable.downloaded', 'deliverable', d.id, `Downloaded ${res.fileName} (${res.byteLength} bytes).`);
    setFeedback({
      tone: 'success',
      text: `Downloaded ${res.fileName} (${res.byteLength.toLocaleString()} bytes · SHA-256 ${res.sha256.slice(0, 12)}…).`,
    });
  };

  const ALLOWED_EVIDENCE_MIMES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/json',
  ]);
  const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

  const handleAddEvidence = async () => {
    if (!evTitle.trim()) {
      setFeedback({ tone: 'error', text: 'Enter a title for this evidence item.' });
      return;
    }
    if (!evSelectedFile && !evNoteText.trim()) {
      setFeedback({
        tone: 'error',
        text: 'Select a real file to upload (JPG, PNG, WebP, PDF, TXT, CSV, JSON up to 5 MB) or enter a field reference note.',
      });
      return;
    }

    setEvBusy(true);
    try {
      const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const docId = `doc-${Date.now().toString(36)}`;

      if (evSelectedFile) {
        const mime = evSelectedFile.type || 'application/octet-stream';
        if (!ALLOWED_EVIDENCE_MIMES.has(mime)) {
          setFeedback({
            tone: 'error',
            text: `Unsupported evidence file type "${mime}". Allowed: JPG, PNG, WebP, PDF, TXT, CSV, JSON.`,
          });
          return;
        }
        if (evSelectedFile.size <= 0 || evSelectedFile.size > MAX_EVIDENCE_BYTES) {
          setFeedback({
            tone: 'error',
            text: 'Evidence file must be between 1 byte and 5 MB.',
          });
          return;
        }

        const bytes = new Uint8Array(await evSelectedFile.arrayBuffer());
        const sha256 = await computeSha256Hex(bytes);
        const blobKey = `evidence:${docId}`;

        await putOfflineBlob({
          key: blobKey,
          workspaceId: workspace.id,
          blob: evSelectedFile,
          mimeType: mime,
          fileName: evSelectedFile.name,
          sizeBytes: bytes.byteLength,
          sha256,
          savedAtUtc: now,
        });

        // Best-effort server blob storage (works completely offline too)
        void fetchWithSession('/api/v1/evidence', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: docId,
            workspaceId: workspace.id,
            entityType: 'survey_revision',
            entityId: activeRevision.revisionId,
            fileName: evSelectedFile.name,
            mimeType: mime,
            sha256,
            contentBase64: uint8ToBase64(bytes),
            uploadedBy: actorName,
          }),
        }).catch(() => {});

        const doc: WorkspaceDocumentRecord = {
          id: docId,
          workspaceId: workspace.id,
          entityType: 'survey_revision',
          entityId: activeRevision.revisionId,
          entityLabel: `${activeSurvey.title} (${revLabel})`,
          title: evTitle.trim(),
          category: evCategory,
          referenceNumber: `EV-${activeSurvey.id.slice(-4).toUpperCase()}`,
          issuingAuthority: workspace.name,
          issueDate: now.slice(0, 10),
          verificationStatus: 'uploaded_unverified',
          fileName: evSelectedFile.name,
          mimeType: mime,
          fileSizeBytes: bytes.byteLength,
          sha256,
          blobKey,
          uploadedBy: actorName,
          uploadedAtUtc: now,
          notes: evNoteText.trim() || `Attached to ${activeSurvey.title} (${revLabel})`,
        };
        onAddDocument(doc);
        setEvTitle('');
        setEvSelectedFile(null);
        setEvNoteText('');
        if (evFileInputRef.current) evFileInputRef.current.value = '';
        onAudit(
          'document.added',
          'survey',
          activeSurvey.id,
          `Uploaded evidence file "${doc.fileName}" (${bytes.byteLength} bytes, SHA-256 ${sha256.slice(0, 12)}…) to ${activeSurvey.title}.`
        );
        setFeedback({
          tone: 'success',
          text: `Stored "${doc.fileName}" (${bytes.byteLength.toLocaleString()} bytes · SHA-256 ${sha256.slice(0, 12)}…) locally and queued for sync.`,
        });
      } else {
        // Explicit metadata-only field reference note (never fabricates a synthetic PDF byte count!)
        const doc: WorkspaceDocumentRecord = {
          id: docId,
          workspaceId: workspace.id,
          entityType: 'survey_revision',
          entityId: activeRevision.revisionId,
          entityLabel: `${activeSurvey.title} (${revLabel})`,
          title: evTitle.trim(),
          category: evCategory,
          referenceNumber: `NOTE-${activeSurvey.id.slice(-4).toUpperCase()}`,
          issuingAuthority: workspace.name,
          issueDate: now.slice(0, 10),
          verificationStatus: 'uploaded_unverified',
          uploadedBy: actorName,
          uploadedAtUtc: now,
          notes: evNoteText.trim(),
        };
        onAddDocument(doc);
        setEvTitle('');
        setEvNoteText('');
        onAudit('document.added', 'survey', activeSurvey.id, `Recorded field reference note "${doc.title}" on ${activeSurvey.title}.`);
        setFeedback({ tone: 'success', text: `Recorded field reference note "${doc.title}" (no binary file attached).` });
      }
    } catch (err: unknown) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to store evidence file.',
      });
    } finally {
      setEvBusy(false);
    }
  };

  const handleDownloadEvidence = async (doc: WorkspaceDocumentRecord) => {
    if (doc.blobKey) {
      try {
        const stored = await getOfflineBlob(doc.blobKey);
        if (stored?.blob && stored.blob.size > 0) {
          const buf = new Uint8Array(await stored.blob.arrayBuffer());
          triggerBrowserDownload(buf, doc.fileName || stored.fileName, doc.mimeType || stored.mimeType);
          setFeedback({
            tone: 'success',
            text: `Opened stored evidence "${doc.fileName || stored.fileName}" (${buf.byteLength.toLocaleString()} bytes).`,
          });
          return;
        }
      } catch {
        // Fall through to server lookup
      }
    }
    try {
      const res = await fetchWithSession(`/api/v1/evidence/${encodeURIComponent(doc.id)}`);
      if (res.ok) {
        const buf = new Uint8Array(await res.arrayBuffer());
        triggerBrowserDownload(buf, doc.fileName || `${doc.id}.bin`, doc.mimeType || 'application/octet-stream');
        setFeedback({ tone: 'success', text: `Downloaded "${doc.fileName || doc.id}" from server storage.` });
        return;
      }
    } catch {
      // Offline or unavailable
    }
    setFeedback({
      tone: 'warning',
      text: `File unavailable for "${doc.title}" (legacy metadata-only record or binary not present on this device).`,
    });
  };

  return (
    <div className="space-y-3">
      {/* Persistent Survey Record Header */}
      <div className="bg-ms-surface border border-ms-border p-3.5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ms-secondary">
              <button
                type="button"
                onClick={() =>
                  parentProject && canReadProjects
                    ? onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'projects',
                        projectId: parentProject.id,
                        tab: 'surveys',
                      })
                    : onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'surveys',
                      })
                }
                className="inline-flex items-center gap-1 hover:text-ms-ink"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {parentProject && canReadProjects
                  ? `${parentProject.code} · ${parentProject.title}`
                  : isPersonal
                    ? 'My Surveys'
                    : 'Surveys'}
              </button>
              <span>·</span>
              <span>{SURVEY_TYPE_LABELS[activeSurvey.type]}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[17px] font-bold text-ms-ink truncate">{activeSurvey.title}</h1>
              <StatusIndicator status={surveyStatusView.key} label={surveyStatusView.label} />
              <span className="text-[11.5px] text-ms-secondary">
                ·{' '}
                {activeSurvey.syncState === 'synced'
                  ? 'Synced'
                  : activeSurvey.syncState === 'pending'
                    ? 'Pending sync'
                    : activeSurvey.syncState === 'conflict'
                      ? 'Sync conflict'
                      : 'Saved on device'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[12px] text-ms-secondary">
              <span>Revision</span>
              <select
                aria-label="Survey revision"
                value={activeRevision.revisionId}
                onChange={(e) =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: workspace.id,
                    destination: 'surveys',
                    surveyId: activeSurvey.id,
                    tab: currentTab,
                    revisionId: e.target.value,
                  })
                }
                className="h-7 px-2 text-[12px] font-mono text-ms-ink"
              >
                {activeSurvey.revisions.map((rev) => (
                  <option key={rev.revisionId} value={rev.revisionId}>
                    R{rev.versionNumber} ({rev.status})
                  </option>
                ))}
              </select>
            </label>

            {isPersonal ? (
              <>
                {!isRevisionFrozen && canEdit && (
                  <Button variant="primary" size="sm" onClick={handleSubmitReview}>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Mark completed
                  </Button>
                )}
                {isRevisionFrozen && canEdit && (
                  <Button variant="outline" size="sm" onClick={handleReopenRevision}>
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reopen as new revision
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => navigateTab('review')}>
                  Save to My Land
                </Button>
              </>
            ) : (
              <>
                {!isRevisionFrozen && canEdit && (
                  <Button variant="primary" size="sm" onClick={handleSubmitReview}>
                    <FileCheck2 className="w-3.5 h-3.5" />
                    Submit for review
                  </Button>
                )}
                {(activeSurvey.status === 'submitted' || activeSurvey.status === 'in_review') && canApprove && (
                  <Button variant="primary" size="sm" onClick={() => navigateTab('review')}>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Review &amp; Decide
                  </Button>
                )}
                {isRevisionFrozen && canEdit && (
                  <Button variant="outline" size="sm" onClick={handleReopenRevision}>
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reopen as new revision
                  </Button>
                )}
              </>
            )}

            <ContextMenuButton
              ariaLabel={`Actions for survey ${activeSurvey.title}`}
              items={
                [
                  {
                    id: 'open-map',
                    label: 'Open Satellite Map & Boundary Editor',
                    icon: <Globe className="w-3.5 h-3.5" />,
                    onSelect: () => navigateTab('map'),
                  },
                  {
                    id: 'plot-satellite',
                    label: 'Plot from Satellite / Mark Road',
                    icon: <MapPin className="w-3.5 h-3.5" />,
                    disabled: isRevisionFrozen || !canEdit,
                    onSelect: () => {
                      navigateTab('map');
                      setMapMode('satellite');
                      setRemotePlotNonce((n) => n + 1);
                    },
                  },
                  {
                    id: 'points-primary',
                    label: 'Primary Markstones & Survey Points',
                    icon: <Compass className="w-3.5 h-3.5" />,
                    onSelect: () => navigateTab('points'),
                  },
                  {
                    id: 'review',
                    label: 'Open Quality & Review',
                    icon: <ShieldCheck className="w-3.5 h-3.5" />,
                    dividerBefore: true,
                    onSelect: () => navigateTab('review'),
                  },
                  {
                    id: 'outputs',
                    label: 'Deliverables & Deed Plan Outputs',
                    icon: <Printer className="w-3.5 h-3.5" />,
                    onSelect: () => navigateTab('outputs'),
                  },
                  {
                    id: 'copy-survey-link',
                    label: 'Copy Survey Link',
                    icon: <FileText className="w-3.5 h-3.5" />,
                    dividerBefore: true,
                    onSelect: () => {
                      const url = `${window.location.origin}${window.location.pathname}#/w/${encodeURIComponent(workspace.id)}/surveys/${encodeURIComponent(activeSurvey.id)}`;
                      if (navigator.clipboard?.writeText) {
                        navigator.clipboard.writeText(url).catch(() => {});
                      }
                      setFeedback({ tone: 'success', text: `Copied link to "${activeSurvey.title}".` });
                    },
                  },
                ] as ContextMenuItem[]
              }
            />
          </div>
        </div>

        {/* Single Local Tab Row + Overflow More */}
        <div className="flex items-center justify-between gap-2 border-t border-ms-border pt-2">
          <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Survey sections">
            {SURVEY_PRIMARY_TABS.map((tab) => {
              const isActive = currentTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => navigateTab(tab)}
                  className={`px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                    isActive
                      ? 'border-ms-brand text-ms-link'
                      : 'border-transparent text-ms-secondary hover:text-ms-ink'
                  }`}
                >
                  {TAB_LABELS[tab]}
                </button>
              );
            })}

            {SURVEY_OVERFLOW_TABS.includes(currentTab) && (
              <button
                type="button"
                role="tab"
                aria-selected
                onClick={() => navigateTab(currentTab)}
                className="px-3 py-1.5 text-[12.5px] font-medium whitespace-nowrap border-b-2 border-ms-brand text-ms-link"
              >
                {TAB_LABELS[currentTab]}
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12.5px] font-medium text-ms-secondary hover:text-ms-ink"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
                More
                <ChevronDown className="w-3 h-3" />
              </button>
              {moreOpen && (
                <div className="absolute left-0 top-full mt-1 z-30 w-44 bg-ms-surface border border-ms-border shadow-md py-1">
                  {SURVEY_OVERFLOW_TABS.map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => navigateTab(tab)}
                      className={`w-full text-left px-3 py-1.5 text-[12.5px] hover:bg-ms-surface-hover ${
                        currentTab === tab ? 'font-semibold text-ms-link bg-ms-brand-subtle' : 'text-ms-ink'
                      }`}
                    >
                      {TAB_LABELS[tab]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {isRevisionFrozen && (
            <span className="text-[11px] font-mono text-ms-muted hidden sm:inline">
              Read-only ({revLabel} frozen)
            </span>
          )}
        </div>
      </div>

      {feedback && (
        <NoticeBanner tone={feedback.tone} onDismiss={() => setFeedback(null)}>
          {feedback.text}
        </NoticeBanner>
      )}

      {/* TAB 1: OVERVIEW */}
      {currentTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <section className="lg:col-span-2 bg-ms-surface border border-ms-border p-4 space-y-3">
            <h2 className="text-[14px] font-semibold text-ms-ink">Survey Summary</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
              <div>
                <div className="text-ms-muted">Net Area</div>
                <div className="font-mono font-semibold text-ms-ink">
                  {surveyWorkingParcel
                    ? formatArea(surveyWorkingParcel.revision.metrics.netM2, areaUnit)
                    : 'Not captured'}
                </div>
              </div>
              <div>
                <div className="text-ms-muted">Perimeter</div>
                <div className="font-mono font-semibold text-ms-ink">
                  {surveyWorkingParcel
                    ? formatLength(surveyWorkingParcel.revision.metrics.outerM, lengthUnit)
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-ms-muted">Control &amp; Survey Points</div>
                <div className="font-mono font-semibold text-ms-ink">{scopedPoints.length}</div>
              </div>
              <div>
                <div className="text-ms-muted">Evidence &amp; Outputs</div>
                <div className="font-mono font-semibold text-ms-ink">
                  {scopedDocs.length} docs · {surveyDeliverables.length} outputs
                </div>
              </div>
            </div>

            <div className="border-t border-ms-border pt-3 text-[12px] text-ms-secondary space-y-1">
              <p>
                <strong>Evidence &amp; Legal Boundary Separation:</strong> Captured GNSS observations and
                edited boundary geometry are stored independently inside revision{' '}
                <span className="font-mono text-ms-ink">{revLabel}</span>. GPS clusters or satellite
                imagery alone do not establish a legal cadastral boundary.
              </p>
              {activeSurvey.notes && <p className="text-ms-ink pt-1">{activeSurvey.notes}</p>}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="primary" size="sm" onClick={() => navigateTab('capture')}>
                <Compass className="w-3.5 h-3.5" />
                Open Field Capture
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigateTab('map')}>
                <MapPin className="w-3.5 h-3.5" />
                Open Map &amp; Remote Plot
              </Button>
              <Button variant="outline" size="sm" onClick={() => navigateTab('outputs')}>
                <Printer className="w-3.5 h-3.5" />
                Outputs &amp; Print Plan
              </Button>
            </div>
          </section>

          <section className="bg-ms-surface border border-ms-border p-4 space-y-2.5 text-[12.5px]">
            <h2 className="text-[14px] font-semibold text-ms-ink">Record Links</h2>
            <dl className="space-y-2 text-[12px]">
              {!isPersonal && canReadProjects && (
                <div>
                  <dt className="text-ms-muted">Project</dt>
                  <dd className="text-ms-ink font-medium">
                    {parentProject ? (
                      <button
                        type="button"
                        className="text-ms-link hover:underline"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: workspace.id,
                            destination: 'projects',
                            projectId: parentProject.id,
                            tab: 'overview',
                          })
                        }
                      >
                        {parentProject.code} — {parentProject.title}
                      </button>
                    ) : (
                      'Unlinked'
                    )}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-ms-muted">Linked Land Parcel</dt>
                <dd className="text-ms-ink font-medium">
                  {activeSurvey.parcelId ? (
                    <button
                      type="button"
                      className="text-ms-link hover:underline"
                      onClick={() =>
                        onNavigate({
                          surface: 'workspace',
                          workspaceId: workspace.id,
                          destination: 'land',
                          parcelId: activeSurvey.parcelId!,
                          tab: 'overview',
                        })
                      }
                    >
                      {parcels.find((p) => p.id === activeSurvey.parcelId)?.revision.alias ??
                        activeSurvey.parcelId}
                    </button>
                  ) : (
                    'Not yet linked to Land Register'
                  )}
                </dd>
              </div>
              {!isPersonal && (
                <div>
                  <dt className="text-ms-muted">Assigned Surveyor</dt>
                  <dd className="text-ms-ink">{activeSurvey.assigneeName || 'Unassigned'}</dd>
                </div>
              )}
              <div>
                <dt className="text-ms-muted">Revisions</dt>
                <dd className="text-ms-ink">
                  {activeSurvey.revisions.length} revision(s) · Active: {revLabel}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}

      {/* TAB 2: MAP (Satellite + Vector + Accessible Coordinate Table) */}
      {currentTab === 'map' && (
        <div className="space-y-2.5">
          <div className="bg-ms-surface border border-ms-border px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-ms-surface-secondary p-0.5">
              {(['satellite', 'vector', 'coords'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMapMode(m)}
                  className={`px-2.5 py-1 text-[12px] font-medium ${
                    mapMode === m ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary hover:text-ms-ink'
                  }`}
                >
                  {m === 'satellite'
                    ? 'Satellite GIS'
                    : m === 'vector'
                      ? 'CAD Vector'
                      : 'Coordinate Table'}
                </button>
              ))}
            </div>
            {!isRevisionFrozen && canEdit && mapMode === 'satellite' && (
              <Button variant="primary" size="sm" onClick={() => setRemotePlotNonce((n) => n + 1)}>
                <Globe className="w-3.5 h-3.5" />
                Plot from Satellite into {revLabel}
              </Button>
            )}
          </div>

          {mapMode === 'coords' ? (
            <section className="bg-ms-surface border border-ms-border p-3 space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-ms-ink">
                <Table2 className="w-4 h-4 text-ms-link" />
                Accessible Vertex &amp; Edge Schedule ({revLabel})
              </div>
              <Table<NonNullable<typeof surveyAnalysis>['edges'][number]>
                dense
                paginate
                defaultPageSize={50}
                rows={surveyAnalysis?.edges ?? []}
                rowKey={(edge) => edge.id}
                empty={<>No boundary edges captured in {revLabel} yet.</>}
                columns={[
                  {
                    id: 'corner',
                    header: 'Corner',
                    sortable: true,
                    sortKey: (e) => e.partIndex * 1000 + e.sequence,
                    cell: (e) => (
                      <span className="font-mono">
                        P{e.partIndex} · V{e.sequence}
                      </span>
                    ),
                  },
                  {
                    id: 'from',
                    header: 'From (Lat, Lon)',
                    cell: (e) => (
                      <span className="font-mono">
                        {e.latitude.toFixed(6)}, {e.longitude.toFixed(6)}
                      </span>
                    ),
                  },
                  {
                    id: 'to',
                    header: 'To (Lat, Lon)',
                    cell: (e) => (
                      <span className="font-mono">
                        {e.nextLatitude.toFixed(6)}, {e.nextLongitude.toFixed(6)}
                      </span>
                    ),
                  },
                  {
                    id: 'distance',
                    header: 'Distance',
                    numeric: true,
                    sortable: true,
                    sortKey: (e) => e.outgoingLengthM,
                    cell: (e) => formatLength(e.outgoingLengthM, lengthUnit),
                  },
                  {
                    id: 'bearing',
                    header: 'Bearing',
                    numeric: true,
                    sortable: true,
                    sortKey: (e) => e.trueBearingDeg,
                    cell: (e) => <>{e.trueBearingDeg.toFixed(1)}°</>,
                  },
                ]}
              />
            </section>
          ) : mapMode === 'satellite' && !mapsQuotaExceeded ? (
            <SatelliteGisMap
              parcels={
                surveyWorkingParcel
                  ? [surveyWorkingParcel, ...parcels.filter((p) => p.id !== surveyWorkingParcel.id)]
                  : parcels
              }
              selectedParcelId={surveyWorkingParcel?.id ?? ''}
              selectedAnalysis={surveyAnalysis}
              compareRevision={null}
              mapLayers={mapLayers}
              surveyPoints={scopedPoints}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              startRemotePlotNonce={remotePlotNonce}
              hasExplicitTarget={true}
              workspaceId={workspace.id}
              onSelectParcel={() => {}}
              onCreateDrawnParcel={!isRevisionFrozen && canEdit ? handleRemotePlotIntoSurvey : undefined}
              onSaveRoadLayer={!isRevisionFrozen && canEdit ? onSaveRoadLayer : undefined}
              onSaveEditedParcel={
                !isRevisionFrozen && canEdit ? handleSaveEditedSurveyBoundary : undefined
              }
            />
          ) : (
            <ParcelVectorCanvas
              parcels={surveyWorkingParcel ? [surveyWorkingParcel] : parcels}
              selectedParcelId={surveyWorkingParcel?.id ?? ''}
              selectedAnalysis={surveyAnalysis}
              compareRevision={null}
              mapLayers={mapLayers}
              surveyPoints={scopedPoints}
              selectedEdgeId={null}
              focusPartIndex={null}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              onSelectParcel={() => {}}
              onSelectEdge={() => {}}
              onClearFocusPart={() => {}}
              onCreateDrawnParcel={!isRevisionFrozen && canEdit ? handleRemotePlotIntoSurvey : undefined}
            />
          )}
        </div>
      )}

      {/* TAB 3: CAPTURE */}
      {currentTab === 'capture' && (
        <div className="space-y-2.5">
          {isRevisionFrozen ? (
            <div className="bg-ms-surface border border-ms-border p-4 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[12.5px] text-ms-secondary">
                <strong className="text-ms-ink">{revLabel} is frozen ({activeRevision.status}).</strong>{' '}
                Capture is locked on frozen revisions to preserve observation lineage.
              </div>
              {canEdit && (
                <Button variant="primary" size="sm" onClick={handleReopenRevision}>
                  Reopen as new revision
                </Button>
              )}
            </div>
          ) : (
            <FieldCaptureWorkspace
              editingParcel={surveyWorkingParcel}
              existingParcels={parcels}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              defaultGnssGateM={preferences.gnssGateM}
              onSaveParcel={handleSaveGeometryIntoActiveRevision}
              onStartRemoteSatellitePlot={() => {
                setMapMode('satellite');
                navigateTab('map');
                setRemotePlotNonce((n) => n + 1);
              }}
              onCancelEdit={() => navigateTab('overview')}
              onDirtyChange={onDirtyChange}
            />
          )}
        </div>
      )}

      {/* TAB 4: POINTS */}
      {currentTab === 'points' && (
        <div className="space-y-2">
          <div className="text-[12px] text-ms-secondary px-1">
            Showing points linked to <strong>{activeSurvey.title}</strong> plus shared workspace control benchmarks ({scopedPoints.length} total).
          </div>
          <SurveyPointsWorkspace
            platform={{
              ...platform,
              surveyPoints: [
                ...platform.surveyPoints.filter((pt) => pt.workspaceId !== workspace.id),
                ...scopedPoints,
              ],
            }}
            parcels={
              surveyWorkingParcel
                ? [surveyWorkingParcel, ...parcels.filter((p) => p.id !== surveyWorkingParcel.id)]
                : parcels
            }
            selectedParcelId={surveyWorkingParcel?.id ?? ''}
            onUpdatePlatform={(next) => {
              const existingIds = new Set(platform.surveyPoints.map((p) => p.id));
              const mergedPoints = next.surveyPoints.map((pt) =>
                !existingIds.has(pt.id) && pt.workspaceId === workspace.id && !pt.surveyId
                  ? { ...pt, surveyId: activeSurvey.id, surveyRevisionId: activeRevision.revisionId }
                  : pt
              );
              const otherSurveyPts = platform.surveyPoints.filter(
                (pt) =>
                  pt.workspaceId === workspace.id &&
                  pt.surveyId &&
                  pt.surveyId !== activeSurvey.id &&
                  !pt.sharedReference
              );
              const mergedMap = new Map<string, SurveyPointRecord>();
              for (const p of [...otherSurveyPts, ...mergedPoints]) mergedMap.set(p.id, p);
              onUpdatePlatform({ ...next, surveyPoints: Array.from(mergedMap.values()) });
            }}
          />
        </div>
      )}

      {/* TAB 5: CALCULATIONS (COGO) */}
      {currentTab === 'calculations' && (
        <CogoToolsWorkspace
          parcels={
            surveyWorkingParcel
              ? [surveyWorkingParcel, ...parcels.filter((p) => p.id !== surveyWorkingParcel.id)]
              : parcels
          }
          selectedParcelId={surveyWorkingParcel?.id ?? ''}
          onCommitParcelRevision={(revision, sourceLabel) => {
            if (isRevisionFrozen) {
              setFeedback({
                tone: 'warning',
                text: `${revLabel} is frozen. Reopen as a new revision before committing COGO output.`,
              });
              return;
            }
            const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
            onUpdateSurvey({
              ...activeSurvey,
              updatedAtUtc: now,
              syncState: 'pending',
              revisions: activeSurvey.revisions.map((r) =>
                r.revisionId === activeRevision.revisionId
                  ? { ...r, geometry: revision.geometry, metrics: revision.metrics, savedAtUtc: now }
                  : r
              ),
            });
            onAudit('survey.cogo_committed', 'survey', activeSurvey.id, `Committed ${sourceLabel} geometry to ${activeSurvey.title} (${revLabel}).`);
            setFeedback({ tone: 'success', text: `Saved ${sourceLabel} geometry into ${revLabel}.` });
          }}
        />
      )}

      {/* TAB 6: DESIGN (Subdivision) */}
      {currentTab === 'design' && (
        <SubdivisionWorkspace
          parcels={
            surveyWorkingParcel
              ? [surveyWorkingParcel, ...parcels.filter((p) => p.id !== surveyWorkingParcel.id)]
              : parcels
          }
          selectedParcelId={surveyWorkingParcel?.id ?? ''}
          areaUnit={areaUnit}
          lengthUnit={lengthUnit}
          properties={properties}
          onSelectParcel={() => {}}
          onCommitLotsToPortfolio={onCommitLots}
          onShapefileExported={onShapefileExported}
        />
      )}

      {/* TAB 7: QUALITY */}
      {currentTab === 'quality' && (
        <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
          <h2 className="text-[14px] font-semibold text-ms-ink">
            Automated Quality &amp; Geometry Checks ({revLabel})
          </h2>
          {surveyAnalysis ? (
            <div className="space-y-2 text-[12.5px]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="bg-ms-surface-secondary p-2.5">
                  <div className="text-[11px] text-ms-muted">Geometry Status</div>
                  <div className="font-semibold text-ms-ink">
                    {surveyAnalysis.valid ? 'Valid WGS84 Polygon' : 'Requires Correction'}
                  </div>
                </div>
                <div className="bg-ms-surface-secondary p-2.5">
                  <div className="text-[11px] text-ms-muted">Findings</div>
                  <div className="font-mono font-semibold text-ms-ink">
                    {surveyAnalysis.issues.length} issue(s)
                  </div>
                </div>
                <div className="bg-ms-surface-secondary p-2.5">
                  <div className="text-[11px] text-ms-muted">Boundary Edges</div>
                  <div className="font-mono font-semibold text-ms-ink">
                    {surveyAnalysis.edges.length}
                  </div>
                </div>
              </div>
              {surveyAnalysis.issues.map((iss, i) => (
                <div
                  key={i}
                  className={`p-2 text-[12px] flex items-center gap-2 ${
                    iss.severity === 'error'
                      ? 'bg-ms-error/10 text-ms-error'
                      : 'bg-ms-warning/10 text-ms-warning'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {iss.message}
                </div>
              ))}
              {surveyAnalysis.issues.length === 0 && (
                <div className="text-[12px] text-ms-success">
                  No topology or geometry validation findings on {revLabel}.
                </div>
              )}
            </div>
          ) : (
            <p className="text-[12px] text-ms-secondary">
              Capture boundary geometry first to run WGS84 geometry and closure checks.
            </p>
          )}

          {qualityReviews.filter((r) => r.surveyId === activeSurvey.id || r.revisionId === activeRevision.revisionId).length > 0 && (
            <div className="border-t border-ms-border pt-3 space-y-1.5">
              <h3 className="text-[12.5px] font-semibold text-ms-ink">Recorded QA Decisions</h3>
              {qualityReviews
                .filter((r) => r.surveyId === activeSurvey.id || r.revisionId === activeRevision.revisionId)
                .map((qr) => (
                  <div key={qr.id} className="bg-ms-surface-secondary p-2.5 text-[12px] flex justify-between gap-2">
                    <div>
                      <span className="font-semibold text-ms-ink">{qr.status}</span> — {qr.notes}
                      <div className="text-[11px] text-ms-muted">{qr.reviewerName}</div>
                    </div>
                    <span className="font-mono text-[11px] text-ms-muted">{qr.reviewedAtUtc.slice(0, 10)}</span>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 8: EVIDENCE */}
      {currentTab === 'evidence' && (
        <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
          <div className="space-y-0.5">
            <h2 className="text-[14px] font-semibold text-ms-ink">
              Survey Evidence &amp; Field Attachments ({revLabel})
            </h2>
            <p className="text-[12px] text-ms-secondary">
              Attach real binary evidence files (JPG, PNG, WebP, PDF, TXT, CSV, JSON up to 5 MB — SHA-256 verified and stored offline in IndexedDB) or record a separate text field note.
            </p>
          </div>

          {canEdit && (
            <div className="bg-ms-surface-secondary p-3 space-y-2.5 text-[12px]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Evidence title (e.g. Beacon C1 photo, Signed witness sheet)…"
                  className="h-8 px-2.5 bg-ms-surface! sm:col-span-2"
                />
                <select
                  value={evCategory}
                  onChange={(e) => setEvCategory(e.target.value as WorkspaceDocumentRecord['category'])}
                  className="h-8 px-2 bg-ms-surface!"
                >
                  <option value="other">Field Photo / Evidence</option>
                  <option value="deed_plan">Deed Plan</option>
                  <option value="mutation_form">Mutation Form</option>
                  <option value="lc1_verification">Witness / LC1 Verification</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                <label className="flex items-center gap-2 bg-ms-surface border border-ms-border px-2.5 h-8 cursor-pointer sm:col-span-2 overflow-hidden">
                  <Upload className="w-3.5 h-3.5 text-ms-secondary shrink-0" />
                  <span className="truncate text-ms-ink">
                    {evSelectedFile
                      ? `${evSelectedFile.name} (${evSelectedFile.size.toLocaleString()} B)`
                      : 'Choose file (JPG, PNG, WebP, PDF, TXT, CSV, JSON ≤ 5 MB)…'}
                  </span>
                  <input
                    ref={evFileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.csv,.json,image/jpeg,image/png,image/webp,application/pdf,text/plain,text/csv,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setEvSelectedFile(f);
                      if (f && !evTitle.trim()) {
                        setEvTitle(f.name.replace(/\.[^.]+$/, ''));
                      }
                    }}
                  />
                </label>
                <Button variant="primary" size="sm" disabled={evBusy} onClick={() => void handleAddEvidence()}>
                  <Upload className="w-3.5 h-3.5" />
                  {evSelectedFile ? 'Upload Evidence File' : 'Save Field Note'}
                </Button>
              </div>
              <input
                type="text"
                value={evNoteText}
                onChange={(e) => setEvNoteText(e.target.value)}
                placeholder="Optional field note / monument reference (leave file empty to save a text-only reference note)…"
                className="w-full h-8 px-2.5 bg-ms-surface!"
              />
            </div>
          )}

          {scopedDocs.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title="No survey evidence attached yet"
              description="Upload monument photographs, PDFs, or record field witness notes pinned to this survey revision."
            />
          ) : (
            <div className="divide-y divide-ms-border text-[12.5px]">
              {scopedDocs.map((d) => {
                const hasRealFile = Boolean(d.blobKey && d.fileSizeBytes && d.fileSizeBytes > 0);
                const isNoteOnly = !d.fileName && !d.blobKey;
                return (
                  <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-ms-ink">{d.title}</div>
                      <div className="text-[11px] text-ms-muted font-mono">
                        {d.fileName ? `${d.fileName}` : d.referenceNumber}
                        {d.fileSizeBytes ? ` · ${d.fileSizeBytes.toLocaleString()} B` : ''}
                        {d.sha256 ? ` · SHA-256 ${d.sha256.slice(0, 12)}…` : ''}
                        {` · ${d.uploadedBy} · ${d.uploadedAtUtc.slice(0, 10)}`}
                      </div>
                      {d.notes && (
                        <div className="text-[11.5px] text-ms-secondary mt-0.5">{d.notes}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone="neutral">{d.category}</Badge>
                      {hasRealFile ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDownloadEvidence(d)}
                        >
                          <Download className="w-3 h-3" />
                          Download
                        </Button>
                      ) : isNoteOnly ? (
                        <Badge tone="neutral">Note only</Badge>
                      ) : (
                        <Badge tone="warning">File unavailable</Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 9: REVIEW & EXPLICIT BOUNDARY ADOPTION */}
      {currentTab === 'review' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
            <h2 className="text-[14px] font-semibold text-ms-ink">
              {isPersonal ? 'Completion & Local Verification' : 'Submission & Quality Sign-Off'}
            </h2>

            {isPersonal ? (
              <div className="space-y-2.5 text-[12.5px] text-ms-secondary">
                <p>
                  Revision <strong className="text-ms-ink">{revLabel}</strong> is currently{' '}
                  <strong className="text-ms-ink">{activeRevision.status}</strong>.
                </p>
                {!isRevisionFrozen ? (
                  <Button variant="primary" size="sm" onClick={handleSubmitReview}>
                    Mark {revLabel} Completed
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={handleReopenRevision}>
                    Reopen as New Revision
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 text-[12.5px]">
                {!isRevisionFrozen && canEdit && (
                  <Button variant="primary" size="sm" onClick={handleSubmitReview}>
                    Freeze {revLabel} &amp; Submit for Review
                  </Button>
                )}
                {(activeSurvey.status === 'submitted' || activeSurvey.status === 'in_review') && canApprove && (
                  <div className="space-y-2 pt-1">
                    <textarea
                      rows={3}
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Enter reviewer notes, closure remarks, or requested field corrections…"
                      className="w-full p-2 text-[12px]"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button variant="primary" size="sm" onClick={() => handleDecision('approved')}>
                        Approve {revLabel}
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDecision('changes_requested')}
                      >
                        Request Changes (Open Successor Revision)
                      </Button>
                    </div>
                  </div>
                )}
                {activeSurvey.status === 'submitted' && !canApprove && (
                  <p className="text-[12px] text-ms-secondary">
                    Awaiting review from a Licensed Surveyor or QA Reviewer.
                  </p>
                )}
                {activeSurvey.status === 'approved' && (
                  <p className="text-[12px] text-ms-success">
                    {revLabel} is approved and frozen. To make further changes, reopen as a new revision.
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
            <h2 className="text-[14px] font-semibold text-ms-ink">
              {isPersonal ? 'Save to My Land' : 'Adopt Boundary into Land Register'}
            </h2>
            <p className="text-[12px] text-ms-secondary">
              Adopting a survey boundary into a parcel is always explicit and preserves previous parcel
              revisions in history. Observations inside this survey remain untouched.
            </p>

            <label className="block space-y-1 text-[12px]">
              <span className="text-ms-secondary font-medium">Target Land Parcel</span>
              <select
                value={adoptTargetParcelId || activeSurvey.parcelId || ''}
                onChange={(e) => {
                  setAdoptTargetParcelId(e.target.value);
                  setShowAdoptConfirm(false);
                }}
                className="w-full h-8 px-2.5 text-ms-ink"
              >
                <option value="">
                  {isPersonal ? 'Create new parcel in My Land' : 'Select existing parcel…'}
                </option>
                {parcels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.revision.alias} ({formatArea(p.revision.metrics.netM2, areaUnit)})
                  </option>
                ))}
              </select>
            </label>

            {adoptionPreview && (
              <div className="bg-ms-surface-secondary p-3 space-y-1 text-[12px]">
                <div className="font-semibold text-ms-ink">Boundary Difference Preview</div>
                <div>
                  Previous Area: <span className="font-mono">{formatArea(adoptionPreview.previousNetM2, areaUnit)}</span> → Proposed:{' '}
                  <span className="font-mono">{formatArea(adoptionPreview.proposedNetM2, areaUnit)}</span>
                </div>
                <div>
                  Delta:{' '}
                  <span className="font-mono">
                    {adoptionPreview.areaDeltaM2 >= 0 ? '+' : ''}
                    {adoptionPreview.areaDeltaM2.toFixed(1)} m²
                  </span>{' '}
                  · Perimeter: {formatLength(adoptionPreview.previousOuterM, lengthUnit)} →{' '}
                  {formatLength(adoptionPreview.proposedOuterM, lengthUnit)}
                </div>
              </div>
            )}

            {!showAdoptConfirm ? (
              <Button
                variant="primary"
                size="sm"
                disabled={!activeRevision.geometry || (!isPersonal && !adoptionTargetParcel)}
                onClick={() => setShowAdoptConfirm(true)}
              >
                {isPersonal
                  ? adoptionTargetParcel
                    ? 'Preview & Update Parcel in My Land'
                    : 'Save as New Parcel in My Land'
                  : 'Review & Adopt Boundary'}
              </Button>
            ) : (
              <div className="p-3 border border-ms-brand bg-ms-brand-subtle space-y-2 text-[12px]">
                <p className="text-ms-ink font-medium">
                  Confirm adopting {revLabel} boundary into{' '}
                  {adoptionTargetParcel ? `"${adoptionTargetParcel.revision.alias}"` : 'a new My Land parcel'}?
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={isPersonal ? handlePersonalSaveToMyLand : handleConfirmAdoptBoundary}
                  >
                    Confirm Adoption
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setShowAdoptConfirm(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 10: OUTPUTS (Canonical Deliverables + Print Plan) */}
      {currentTab === 'outputs' && (
        <div className="space-y-3">
          <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
            <div className="space-y-0.5">
              <h2 className="text-[14px] font-semibold text-ms-ink">
                Generated Outputs &amp; Deliverables ({revLabel})
              </h2>
              <p className="text-[12px] text-ms-secondary">
                Produces real downloadable bytes with SHA-256 verification pinned to {revLabel}. Unapproved revisions carry a <strong>DRAFT — UNAPPROVED</strong> watermark.
              </p>
            </div>
            <div className="bg-ms-surface-secondary p-3 grid grid-cols-1 sm:grid-cols-4 gap-2 text-[12px]">
              <input
                type="text"
                value={delivTitle}
                onChange={(e) => setDelivTitle(e.target.value)}
                placeholder="Deliverable title (optional)…"
                className="h-8 px-2.5 bg-ms-surface! sm:col-span-2"
              />
              <select
                value={delivFormat}
                onChange={(e) => setDelivFormat(e.target.value as DeliverableFormat)}
                className="h-8 px-2 bg-ms-surface!"
              >
                <option value="deed_plan_pdf">Survey Print Plan (PDF)</option>
                <option value="geojson">WGS84 GeoJSON</option>
                <option value="dxf">AutoCAD DXF</option>
                <option value="shapefile_zip">ESRI Shapefile ZIP</option>
                <option value="coordinate_schedule_csv">Coordinate Schedule (CSV)</option>
                <option value="boundary_package_json">Signed Boundary Package (JSON)</option>
              </select>
              <Button
                variant="primary"
                size="sm"
                disabled={delivBusy}
                onClick={() => void handleGenerateDeliverable()}
              >
                <Plus className="w-3.5 h-3.5" />
                {delivBusy ? 'Generating…' : 'Generate Output'}
              </Button>
            </div>

            {surveyDeliverables.length > 0 && (
              <div className="divide-y divide-ms-border text-[12.5px]">
                {surveyDeliverables.map((d) => (
                  <div key={d.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-medium text-ms-ink">
                        {d.title}{' '}
                        {d.watermarked && (
                          <span className="text-[11px] font-normal text-ms-warning">
                            (DRAFT — UNAPPROVED)
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-ms-muted font-mono">
                        ID: {d.id} · Rev: {d.surveyRevisionId} · v{d.fileVersion} · {d.format}
                        {d.byteLength ? ` · ${d.byteLength.toLocaleString()} B` : ''}
                        {d.checksumSha256 ? ` · SHA-256 ${d.checksumSha256.slice(0, 12)}…` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge tone={d.status === 'shared' ? 'brand' : 'neutral'}>{d.status}</Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDownloadDeliverable(d)}
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={delivBusy}
                        onClick={() => void handleGenerateDeliverable(d.format, d.title)}
                      >
                        <RefreshCw className="w-3 h-3" />
                        Reissue
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {surveyWorkingParcel && surveyAnalysis && (
            <ReviewWorkspace
              parcel={surveyWorkingParcel}
              allParcels={parcels}
              analysis={surveyAnalysis}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              preferences={preferences}
              workspaceSettings={workspace.settings}
              onUpdatePreferences={onUpdatePreferences}
              onRestoreBackup={onRestoreBackup}
              initialTab="print"
            />
          )}
        </div>
      )}

      {/* TAB 11: HISTORY (Immutable Revision Lineage) */}
      {currentTab === 'history' && (
        <section className="bg-ms-surface border border-ms-border p-4 space-y-3">
          <h2 className="text-[14px] font-semibold text-ms-ink flex items-center gap-1.5">
            <History className="w-4 h-4 text-ms-link" />
            Revision Lineage ({activeSurvey.revisions.length})
          </h2>

          <div className="divide-y divide-ms-border text-[12.5px]">
            {activeSurvey.revisions.map((rev) => {
              const isCurrent = rev.revisionId === activeRevision.revisionId;
              return (
                <div key={rev.revisionId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-medium text-ms-ink flex items-center gap-2">
                      <span className="font-mono">R{rev.versionNumber}</span>
                      <Badge tone={rev.status === 'approved' ? 'success' : rev.status === 'changes_requested' ? 'error' : 'neutral'}>
                        {rev.status}
                      </Badge>
                      {rev.frozen && (
                        <span className="text-[11px] text-ms-muted">Frozen</span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-ms-secondary">
                      Saved by {rev.authorName} on {rev.savedAtUtc.slice(0, 10)}
                      {rev.metrics ? ` · ${formatArea(rev.metrics.netM2, areaUnit)}` : ' · No geometry'}
                      {rev.reviewDecision?.reason ? ` · "${rev.reviewDecision.reason}"` : ''}
                    </div>
                  </div>
                  <Button
                    variant={isCurrent ? 'secondary' : 'outline'}
                    size="sm"
                    disabled={isCurrent}
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId: workspace.id,
                        destination: 'surveys',
                        surveyId: activeSurvey.id,
                        tab: 'overview',
                        revisionId: rev.revisionId,
                      })
                    }
                  >
                    {isCurrent ? 'Viewing' : `Open R${rev.versionNumber}`}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
