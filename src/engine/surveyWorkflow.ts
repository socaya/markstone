import type {
  DeliverableFormat,
  DeliverableRecord,
  LocalParcelRecord,
  ParcelGeometry,
  ParcelMethod,
  ShareGrantRecord,
  SurveyInvoice,
  SurveyJobCard,
  SurveyPointRecord,
  SurveyProjectRecord,
  SurveyRecord,
  SurveyRevisionRecord,
  SurveyStatus,
  SurveyType,
  SyncQueueItem,
  WorkspaceDocumentRecord,
  WorkspaceExperience,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { buildRevisionFromParts, normalizeGeometryToParts, validateAndAnalyzeRevision } from './surveyEngine';
import type { PlatformState } from './platformStore';
import { hasPermission } from './platformStore';

function nowUtc(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function geometryToOpenParts(geom: ParcelGeometry): [number, number][][][] {
  return normalizeGeometryToParts(geom).map((poly) =>
    poly.map((ring) => {
      if (
        ring.length > 1 &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1]
      ) {
        return ring.slice(0, -1);
      }
      return ring;
    })
  );
}

// ============================================================================
// 1. Survey Creation (Personal vs Professional Guards)
// ============================================================================
export interface CreateSurveyInput {
  id?: string;
  workspace: WorkspaceTenant;
  title: string;
  type: SurveyType;
  method?: ParcelMethod;
  projectId?: string | null;
  projects?: SurveyProjectRecord[];
  parcelId?: string | null;
  parcels?: LocalParcelRecord[];
  assigneeMemberId?: string | null;
  assignmentId?: string | null;
  assigneeName: string;
  assigneeEmail?: string;
  crs?: string;
  notes?: string;
  actorName: string;
}

/**
 * R01: Stable assignment matching by explicit member ID — NEVER by display-name substrings.
 * Returns only surveys explicitly assigned to activeMemberId when role is field_surveyor.
 */
export function resolveAssignedSurveyIds(params: {
  surveys: SurveyRecord[];
  role: WorkspaceRole;
  activeMemberId: string | null | undefined;
}): Set<string> {
  if (params.role !== 'field_surveyor') {
    return new Set(params.surveys.map((s) => s.id));
  }
  const memberId = (params.activeMemberId ?? '').trim();
  if (!memberId) return new Set();
  const matched = new Set<string>();
  for (const s of params.surveys) {
    if (s.assigneeMemberId && s.assigneeMemberId === memberId) {
      matched.add(s.id);
    }
  }
  return matched;
}

export type CreateSurveyResult =
  | { ok: true; survey: SurveyRecord }
  | { ok: false; error: string };

export function createSurveyRecord(input: CreateSurveyInput): CreateSurveyResult {
  const experience: WorkspaceExperience = input.workspace.experience;
  const cleanTitle = input.title.trim() || 'Untitled Survey';

  let resolvedProjectId: string | null = null;
  let resolvedClientId: string | null = null;

  if (experience === 'professional') {
    if (!input.projectId) {
      return {
        ok: false,
        error: 'Professional surveys require an authorised project with a commissioning client before saving.',
      };
    }
    const project = (input.projects ?? []).find(
      (p) => p.id === input.projectId && p.workspaceId === input.workspace.id
    );
    if (!project) {
      return {
        ok: false,
        error: 'Selected project was not found in this workspace.',
      };
    }
    if (project.archivedAtUtc) {
      return {
        ok: false,
        error: 'Cannot create a new survey inside an archived project.',
      };
    }
    if (!project.clientId) {
      return {
        ok: false,
        error: 'Project must have a validated commissioning client before creating a survey.',
      };
    }
    resolvedProjectId = project.id;
    resolvedClientId = project.clientId;
  }

  let resolvedParcelId: string | null = null;
  let resolvedParcelRevisionId: string | null = null;
  let initialGeometry: ParcelGeometry | null = null;
  let initialMetrics = null;

  if (input.parcelId) {
    const parcel = (input.parcels ?? []).find(
      (p) =>
        p.id === input.parcelId &&
        (!p.workspaceId || p.workspaceId === input.workspace.id || p.origin === 'synthetic-fixture')
    );
    if (parcel) {
      resolvedParcelId = parcel.id;
      resolvedParcelRevisionId = parcel.revision.revisionId;
      initialGeometry = parcel.revision.geometry;
      initialMetrics = parcel.revision.metrics;
    }
  }

  const ts = nowUtc();
  const surveyId = input.id || makeId('surv');
  const revId = `${surveyId}-r1`;

  const initialRevision: SurveyRevisionRecord = {
    revisionId: revId,
    versionNumber: 1,
    parentRevisionId: null,
    frozen: false,
    status: 'draft',
    savedAtUtc: ts,
    authorName: input.actorName,
    parcelId: resolvedParcelId,
    parcelRevisionId: resolvedParcelRevisionId,
    geometry: initialGeometry,
    metrics: initialMetrics,
    methods: [input.method ?? 'gps'],
    observationPointIds: [],
    notes: input.notes ?? '',
    submittedAtUtc: null,
    reviewDecision: null,
  };

  const survey: SurveyRecord = {
    id: surveyId,
    workspaceId: input.workspace.id,
    experience,
    projectId: resolvedProjectId,
    clientId: resolvedClientId,
    parcelId: resolvedParcelId,
    parcelRevisionId: resolvedParcelRevisionId,
    title: cleanTitle,
    type: input.type,
    status: 'draft',
    assigneeMemberId: input.assigneeMemberId ?? null,
    assignmentId: input.assignmentId ?? (input.assigneeMemberId ? makeId('asg') : null),
    assigneeName: input.assigneeName,
    assigneeEmail: input.assigneeEmail,
    crs: input.crs ?? 'EPSG:4326 / UTM 36N',
    method: input.method ?? 'gps',
    currentRevisionId: revId,
    revisions: [initialRevision],
    syncState: 'local',
    notes: input.notes ?? '',
    createdAtUtc: ts,
    updatedAtUtc: ts,
  };

  return { ok: true, survey };
}

// ============================================================================
// 2. Revision State Machine (Submit, Freeze, QA Decision, Successor R2)
// ============================================================================
export function submitSurveyForReview(
  survey: SurveyRecord,
  actorName: string
): { ok: true; survey: SurveyRecord } | { ok: false; error: string } {
  const rev = survey.revisions.find((r) => r.revisionId === survey.currentRevisionId);
  if (!rev) return { ok: false, error: 'Active survey revision not found.' };
  if (rev.frozen && (rev.status === 'submitted' || rev.status === 'approved')) {
    return { ok: false, error: 'This revision is already frozen.' };
  }
  const ts = nowUtc();
  const nextStatus: SurveyStatus = survey.experience === 'personal' ? 'completed' : 'submitted';
  const nextRevisions = survey.revisions.map((r) =>
    r.revisionId === rev.revisionId
      ? {
          ...r,
          frozen: true,
          status: nextStatus,
          submittedAtUtc: ts,
          savedAtUtc: ts,
          authorName: r.authorName || actorName,
        }
      : r
  );
  return {
    ok: true,
    survey: {
      ...survey,
      status: nextStatus,
      revisions: nextRevisions,
      updatedAtUtc: ts,
    },
  };
}

export function recordSurveyReviewDecision(params: {
  survey: SurveyRecord;
  revisionId: string;
  decision: 'approved' | 'changes_requested';
  reviewerName: string;
  reviewerRole: WorkspaceRole;
  reason: string;
}): { ok: true; survey: SurveyRecord; successorRevisionId?: string } | { ok: false; error: string } {
  const { survey, revisionId, decision, reviewerName, reviewerRole, reason } = params;

  if (!hasPermission(reviewerRole, 'survey.approve')) {
    return {
      ok: false,
      error: 'Unauthorised review decision: role lacks survey.approve permission.',
    };
  }
  if (!reason.trim()) {
    return { ok: false, error: 'An actionable review reason is required.' };
  }
  const targetRev = survey.revisions.find((r) => r.revisionId === revisionId);
  if (!targetRev) {
    return { ok: false, error: 'Requested survey revision does not exist (no fallback to latest).' };
  }
  if (targetRev.status !== 'submitted' && targetRev.status !== 'in_review') {
    return {
      ok: false,
      error: 'Only submitted or in-review revisions can receive a review decision.',
    };
  }

  const ts = nowUtc();
  const updatedRevisions = survey.revisions.map((r) =>
    r.revisionId === revisionId
      ? {
          ...r,
          frozen: true,
          status: (decision === 'approved' ? 'approved' : 'changes_requested') as SurveyStatus,
          reviewDecision: {
            status: decision,
            reviewerName,
            reviewerRole,
            reason: reason.trim(),
            decidedAtUtc: ts,
          },
        }
      : r
  );

  if (decision === 'changes_requested') {
    const nextVersion = Math.max(...updatedRevisions.map((r) => r.versionNumber), 0) + 1;
    const successorId = `${survey.id}-r${nextVersion}`;
    const successor: SurveyRevisionRecord = {
      revisionId: successorId,
      versionNumber: nextVersion,
      parentRevisionId: targetRev.revisionId,
      frozen: false,
      status: 'draft',
      savedAtUtc: ts,
      authorName: survey.assigneeName,
      parcelId: targetRev.parcelId,
      parcelRevisionId: targetRev.parcelRevisionId,
      geometry: targetRev.geometry,
      metrics: targetRev.metrics,
      methods: [...targetRev.methods],
      observationPointIds: [...targetRev.observationPointIds],
      notes: `Correction draft created from R${targetRev.versionNumber}: ${reason.trim()}`,
      submittedAtUtc: null,
      reviewDecision: null,
    };
    return {
      ok: true,
      successorRevisionId: successorId,
      survey: {
        ...survey,
        status: 'changes_requested',
        currentRevisionId: successorId,
        revisions: [...updatedRevisions, successor],
        updatedAtUtc: ts,
      },
    };
  }

  return {
    ok: true,
    survey: {
      ...survey,
      status: 'approved',
      revisions: updatedRevisions,
      updatedAtUtc: ts,
    },
  };
}

export function reopenSurveyAsNewRevision(
  survey: SurveyRecord,
  actorName: string
): SurveyRecord {
  const current =
    survey.revisions.find((r) => r.revisionId === survey.currentRevisionId) ??
    survey.revisions[survey.revisions.length - 1];
  const nextVersion = Math.max(...survey.revisions.map((r) => r.versionNumber), 0) + 1;
  const ts = nowUtc();
  const nextId = `${survey.id}-r${nextVersion}`;
  const nextRev: SurveyRevisionRecord = {
    revisionId: nextId,
    versionNumber: nextVersion,
    parentRevisionId: current?.revisionId ?? null,
    frozen: false,
    status: 'draft',
    savedAtUtc: ts,
    authorName: actorName,
    parcelId: current?.parcelId ?? survey.parcelId,
    parcelRevisionId: current?.parcelRevisionId ?? survey.parcelRevisionId,
    geometry: current?.geometry ?? null,
    metrics: current?.metrics ?? null,
    methods: current ? [...current.methods] : [survey.method],
    observationPointIds: current ? [...current.observationPointIds] : [],
    notes: '',
    submittedAtUtc: null,
    reviewDecision: null,
  };
  return {
    ...survey,
    status: 'draft',
    currentRevisionId: nextId,
    revisions: [...survey.revisions, nextRev],
    updatedAtUtc: ts,
  };
}

// ============================================================================
// 3. Explicit Boundary Adoption & Parcel Link/Unlink (Never Silent!)
// ============================================================================
export interface BoundaryAdoptionPreview {
  parcelId: string;
  parcelAlias: string;
  previousNetM2: number;
  proposedNetM2: number;
  areaDeltaM2: number;
  previousOuterM: number;
  proposedOuterM: number;
  valid: boolean;
  warnings: string[];
}

export function previewBoundaryAdoption(
  survey: SurveyRecord,
  surveyRevisionId: string,
  targetParcel: LocalParcelRecord
): BoundaryAdoptionPreview | null {
  const rev = survey.revisions.find((r) => r.revisionId === surveyRevisionId);
  if (!rev || !rev.geometry) return null;

  const parts = geometryToOpenParts(rev.geometry);
  const { revision: candidateRev } = buildRevisionFromParts({
    parcelId: targetParcel.revision.parcelId,
    alias: targetParcel.revision.alias,
    parts,
    methods: rev.methods.length ? rev.methods : [survey.method],
    baseRevisionId: targetParcel.revision.revisionId,
  });
  const analysis = validateAndAnalyzeRevision(candidateRev);

  return {
    parcelId: targetParcel.id,
    parcelAlias: targetParcel.revision.alias,
    previousNetM2: targetParcel.revision.metrics.netM2,
    proposedNetM2: candidateRev.metrics.netM2,
    areaDeltaM2: candidateRev.metrics.netM2 - targetParcel.revision.metrics.netM2,
    previousOuterM: targetParcel.revision.metrics.outerM,
    proposedOuterM: candidateRev.metrics.outerM,
    valid: analysis.valid,
    warnings: analysis.issues.map((i) => i.message),
  };
}

export function adoptSurveyBoundaryIntoParcel(params: {
  survey: SurveyRecord;
  surveyRevisionId: string;
  targetParcel: LocalParcelRecord;
  actorName: string;
  actorRole: WorkspaceRole;
}): { ok: true; updatedParcel: LocalParcelRecord; updatedSurvey: SurveyRecord } | { ok: false; error: string } {
  const { survey, surveyRevisionId, targetParcel, actorName, actorRole } = params;
  if (!hasPermission(actorRole, 'survey.edit') && !hasPermission(actorRole, 'survey.approve')) {
    return { ok: false, error: 'Role is not authorised to adopt a parcel boundary revision.' };
  }
  const rev = survey.revisions.find((r) => r.revisionId === surveyRevisionId);
  if (!rev || !rev.geometry) {
    return { ok: false, error: 'Selected survey revision has no valid boundary geometry.' };
  }
  const parts = geometryToOpenParts(rev.geometry);
  const { revision: nextParcelRev } = buildRevisionFromParts({
    parcelId: targetParcel.revision.parcelId,
    alias: targetParcel.revision.alias,
    parts,
    methods: rev.methods.length ? rev.methods : [survey.method],
    baseRevisionId: targetParcel.revision.revisionId,
  });
  const analysis = validateAndAnalyzeRevision(nextParcelRev);
  if (!analysis.valid) {
    return { ok: false, error: 'Proposed boundary geometry failed WGS84 validation.' };
  }

  const updatedParcel: LocalParcelRecord = {
    ...targetParcel,
    sourceLabel: `Adopted from ${survey.title} (R${rev.versionNumber}) by ${actorName}`,
    revision: nextParcelRev,
    history: [nextParcelRev, ...(targetParcel.history ?? [targetParcel.revision])],
  };

  const updatedSurvey: SurveyRecord = {
    ...survey,
    parcelId: targetParcel.id,
    parcelRevisionId: nextParcelRev.revisionId,
    updatedAtUtc: nowUtc(),
  };

  return { ok: true, updatedParcel, updatedSurvey };
}

export function linkPersonalSurveyToLand(params: {
  survey: SurveyRecord;
  existingParcels: LocalParcelRecord[];
  mode: 'create_new' | 'link_existing';
  targetParcelId?: string;
  newParcelAlias?: string;
}): {
  survey: SurveyRecord;
  createdParcel: LocalParcelRecord | null;
} {
  const { survey, existingParcels, mode, targetParcelId, newParcelAlias } = params;
  // Idempotent guard: if already linked to an existing parcel with same ID, do not duplicate!
  if (mode === 'create_new' && survey.parcelId) {
    const already = existingParcels.find((p) => p.id === survey.parcelId);
    if (already) {
      return { survey, createdParcel: null };
    }
  }

  const rev =
    survey.revisions.find((r) => r.revisionId === survey.currentRevisionId) ??
    survey.revisions[survey.revisions.length - 1];

  if (mode === 'link_existing' && targetParcelId) {
    const target = existingParcels.find((p) => p.id === targetParcelId);
    if (!target) return { survey, createdParcel: null };
    return {
      survey: {
        ...survey,
        parcelId: target.id,
        parcelRevisionId: target.revision.revisionId,
        revisions: survey.revisions.map((r) =>
          r.revisionId === survey.currentRevisionId
            ? { ...r, parcelId: target.id, parcelRevisionId: target.revision.revisionId }
            : r
        ),
        updatedAtUtc: nowUtc(),
      },
      createdParcel: null,
    };
  }

  // Deterministic parcel ID derived from survey ID so retries never create duplicate parcels!
  const deterministicParcelId = `land-${survey.id}`;
  const existingDet = existingParcels.find((p) => p.id === deterministicParcelId);
  if (existingDet) {
    return {
      survey: {
        ...survey,
        parcelId: existingDet.id,
        parcelRevisionId: existingDet.revision.revisionId,
        updatedAtUtc: nowUtc(),
      },
      createdParcel: null,
    };
  }

  const geom = rev?.geometry ?? {
    type: 'Polygon' as const,
    coordinates: [
      [
        [32.5812, 0.3452],
        [32.5822, 0.3452],
        [32.5822, 0.3461],
        [32.5812, 0.3461],
        [32.5812, 0.3452],
      ],
    ],
  };
  const parts = geometryToOpenParts(geom);
  const { revision: newRev } = buildRevisionFromParts({
    alias: newParcelAlias?.trim() || survey.title,
    parts,
    methods: rev?.methods.length ? rev.methods : [survey.method],
  });

  const createdParcel: LocalParcelRecord = {
    id: deterministicParcelId,
    workspaceId: survey.workspaceId,
    origin: 'local-draft',
    sourceLabel: `Personal Survey · ${survey.title}`,
    revision: newRev,
    history: [newRev],
    metadata: {
      notes: `Linked from personal survey ${survey.id}`,
    },
  };

  return {
    survey: {
      ...survey,
      parcelId: createdParcel.id,
      parcelRevisionId: newRev.revisionId,
      revisions: survey.revisions.map((r) =>
        r.revisionId === survey.currentRevisionId
          ? { ...r, parcelId: createdParcel.id, parcelRevisionId: newRev.revisionId }
          : r
      ),
      updatedAtUtc: nowUtc(),
    },
    createdParcel,
  };
}

export function unlinkParcelFromProject(
  project: SurveyProjectRecord,
  parcelId: string
): SurveyProjectRecord {
  return {
    ...project,
    linkedParcelIds: (project.linkedParcelIds ?? []).filter((id) => id !== parcelId),
  };
}

// ============================================================================
// 4. Deliverables & Revision-Pinned Grants (Canonical Output ID)
// ============================================================================
export function generateDeliverableFromSurvey(params: {
  survey: SurveyRecord;
  surveyRevisionId: string;
  format: DeliverableFormat;
  title?: string;
  actorName: string;
  existingDeliverables: DeliverableRecord[];
  checksumSha256?: string;
  byteLength?: number;
  generatorVersion?: string;
  blobRef?: string;
  fileName?: string;
  mimeType?: string;
}): { ok: true; deliverable: DeliverableRecord } | { ok: false; error: string } {
  const { survey, surveyRevisionId, format, title, actorName, existingDeliverables } = params;
  const rev = survey.revisions.find((r) => r.revisionId === surveyRevisionId);
  if (!rev) {
    return { ok: false, error: 'Requested survey revision does not exist.' };
  }

  const sameFamily = existingDeliverables.filter(
    (d) =>
      d.workspaceId === survey.workspaceId &&
      d.surveyId === survey.id &&
      d.surveyRevisionId === surveyRevisionId &&
      d.format === format
  );
  const nextVersion = sameFamily.length + 1;
  const isApproved = rev.status === 'approved' || (survey.experience === 'personal' && rev.status === 'completed');

  const deliverable: DeliverableRecord = {
    id: makeId('deliv'),
    workspaceId: survey.workspaceId,
    surveyId: survey.id,
    surveyRevisionId: rev.revisionId,
    projectId: survey.projectId,
    clientId: survey.clientId,
    parcelId: rev.parcelId ?? survey.parcelId,
    title: title?.trim() || `${survey.title} · R${rev.versionNumber} (${format.toUpperCase()})`,
    format,
    fileVersion: nextVersion,
    status: isApproved ? 'ready' : 'draft',
    watermarked: !isApproved,
    generatedBy: actorName,
    generatedAtUtc: nowUtc(),
    checksumSha256: params.checksumSha256,
    byteLength: params.byteLength,
    generatorVersion: params.generatorVersion ?? 'markstone-deliverables-v2.0',
    blobRef: params.blobRef,
    fileName: params.fileName,
    mimeType: params.mimeType,
  };

  return { ok: true, deliverable };
}

export function revokeDeliverableShare(params: {
  deliverableId: string;
  deliverables: DeliverableRecord[];
  shareGrants: ShareGrantRecord[];
}): { deliverables: DeliverableRecord[]; shareGrants: ShareGrantRecord[] } {
  const ts = nowUtc();
  const nextGrants = params.shareGrants.map((g) =>
    g.deliverableId === params.deliverableId && g.status === 'active'
      ? { ...g, status: 'revoked' as const, revokedAtUtc: ts }
      : g
  );
  const nextDeliverables = params.deliverables.map((d) =>
    d.id === params.deliverableId ? { ...d, status: 'withdrawn' as const } : d
  );
  return { deliverables: nextDeliverables, shareGrants: nextGrants };
}

// ============================================================================
// 5. Isolation Selectors (S1 vs S2 sharing L1 — N08)
// ============================================================================
export function getSurveyScopedPoints(
  points: SurveyPointRecord[],
  surveyId: string,
  includeSharedControl = true
): SurveyPointRecord[] {
  return points.filter((pt) => {
    if (pt.surveyId === surveyId) return true;
    if (includeSharedControl && !pt.surveyId && (pt.sharedReference || pt.pointType === 'control_benchmark')) {
      return true;
    }
    return false;
  });
}

export function getSurveyScopedDocuments(
  docs: WorkspaceDocumentRecord[],
  surveyId: string,
  revisionIds: string[]
): WorkspaceDocumentRecord[] {
  const revSet = new Set(revisionIds);
  return docs.filter(
    (d) =>
      (d.entityType === 'survey' && d.entityId === surveyId) ||
      (d.entityType === 'survey_revision' && revSet.has(d.entityId))
  );
}

export function getClientIsolatedFinancials(params: {
  clientId: string;
  projects: SurveyProjectRecord[];
  jobs: SurveyJobCard[];
  invoices: SurveyInvoice[];
}): { jobs: SurveyJobCard[]; invoices: SurveyInvoice[]; totalBilled: number } {
  const clientProjectIds = new Set(
    params.projects.filter((p) => p.clientId === params.clientId).map((p) => p.id)
  );
  const scopedJobs = params.jobs.filter(
    (j) => j.clientId === params.clientId || (j.projectId && clientProjectIds.has(j.projectId))
  );
  const scopedJobIds = new Set(scopedJobs.map((j) => j.id));
  const scopedInvoices = params.invoices.filter(
    (inv) =>
      inv.clientId === params.clientId || (inv.jobId != null && scopedJobIds.has(inv.jobId))
  );
  const totalBilled = scopedInvoices.reduce((acc, i) => acc + i.grandTotal, 0);
  return { jobs: scopedJobs, invoices: scopedInvoices, totalBilled };
}

// ============================================================================
// 6. Sync Queue Idempotency (N18)
// ============================================================================
export function enqueueSyncOperation(
  queue: SyncQueueItem[],
  item: Omit<SyncQueueItem, 'id' | 'attempts' | 'updatedAtUtc'>
): SyncQueueItem[] {
  // Idempotent by idempotencyKey: never duplicate work on retry!
  const existing = queue.find((q) => q.idempotencyKey === item.idempotencyKey);
  const ts = nowUtc();
  if (existing) {
    return queue.map((q) =>
      q.idempotencyKey === item.idempotencyKey
        ? {
            ...q,
            status: item.status,
            attempts: q.attempts + 1,
            lastError: item.lastError ?? q.lastError,
            updatedAtUtc: ts,
          }
        : q
    );
  }
  return [
    {
      ...item,
      id: makeId('syncq'),
      attempts: 1,
      updatedAtUtc: ts,
    },
    ...queue,
  ];
}

// ============================================================================
// 7. Idempotent Legacy Data Migration & Needs-Linking Reconciliation (N20)
// ============================================================================
export interface UnlinkedLegacyRecords {
  jobsWithoutProject: SurveyJobCard[];
  invoicesWithoutJobOrClient: SurveyInvoice[];
  unassignedDocuments: WorkspaceDocumentRecord[];
}

export function getUnlinkedLegacyRecords(params: {
  workspaceId: string;
  projects: SurveyProjectRecord[];
  jobs: SurveyJobCard[];
  invoices: SurveyInvoice[];
  documents: WorkspaceDocumentRecord[];
}): UnlinkedLegacyRecords {
  const projectIds = new Set(
    params.projects.filter((p) => p.workspaceId === params.workspaceId).map((p) => p.id)
  );
  const jobIds = new Set(params.jobs.map((j) => j.id));

  const jobsWithoutProject = params.jobs.filter(
    (j) => (!j.workspaceId || j.workspaceId === params.workspaceId) && (!j.projectId || !projectIds.has(j.projectId))
  );
  const invoicesWithoutJobOrClient = params.invoices.filter(
    (inv) =>
      (!inv.workspaceId || inv.workspaceId === params.workspaceId) &&
      (!inv.clientId || (inv.jobId != null && !jobIds.has(inv.jobId)))
  );
  const unassignedDocuments = params.documents.filter(
    (d) => d.workspaceId === params.workspaceId && d.entityType === 'workspace'
  );

  return { jobsWithoutProject, invoicesWithoutJobOrClient, unassignedDocuments };
}

export interface MigrationSummary {
  workspacesNormalised: number;
  projectsLinkedParcelsBackfilled: number;
  surveysPreserved: number;
  shareGrantsPreserved: number;
}

/**
 * Pure, additive, idempotent, restartable migration helper (Section 8 / N20).
 * Running twice on the same state produces byte-equivalent counts, IDs, links, and totals.
 * Never creates dummy clients/projects, never reassigns cross-workspace records, and never grants new shares.
 */
export function migratePlatformStateIdempotent(
  state: PlatformState,
  parcels: LocalParcelRecord[]
): { state: PlatformState; summary: MigrationSummary } {
  let workspacesNormalised = 0;
  const nextWorkspaces = state.workspaces.map((ws) => {
    const inferredExp: WorkspaceExperience =
      ws.experience ?? (ws.tier === 'personal' ? 'personal' : 'professional');
    if (ws.experience !== inferredExp) workspacesNormalised++;
    return {
      ...ws,
      experience: inferredExp,
    };
  });

  // Backfill unambiguous project.linkedParcelIds from project.propertyId -> property.linkedParcelIds
  let projectsLinkedParcelsBackfilled = 0;
  const propById = new Map(state.properties.map((p) => [p.id, p]));
  const parcelIdSet = new Set(parcels.map((p) => p.id));

  const nextProjects = state.projects.map((proj) => {
    if (Array.isArray(proj.linkedParcelIds) && proj.linkedParcelIds.length > 0) {
      return proj;
    }
    const prop = proj.propertyId ? propById.get(proj.propertyId) : undefined;
    if (prop && prop.workspaceId === proj.workspaceId) {
      const unambiguous = prop.linkedParcelIds.filter((pid) => parcelIdSet.has(pid));
      if (unambiguous.length > 0) {
        projectsLinkedParcelsBackfilled++;
        return {
          ...proj,
          linkedParcelIds: Array.from(new Set(unambiguous)),
        };
      }
    }
    return {
      ...proj,
      linkedParcelIds: proj.linkedParcelIds ?? [],
    };
  });

  const nextSurveys = Array.isArray(state.surveys) ? state.surveys : [];
  const nextDeliverables = Array.isArray(state.deliverables) ? state.deliverables : [];
  const nextSyncQueue = Array.isArray(state.syncQueue) ? state.syncQueue : [];

  return {
    state: {
      ...state,
      workspaces: nextWorkspaces,
      projects: nextProjects,
      surveys: nextSurveys,
      deliverables: nextDeliverables,
      syncQueue: nextSyncQueue,
    },
    summary: {
      workspacesNormalised,
      projectsLinkedParcelsBackfilled,
      surveysPreserved: nextSurveys.length,
      shareGrantsPreserved: state.shareGrants.length,
    },
  };
}
