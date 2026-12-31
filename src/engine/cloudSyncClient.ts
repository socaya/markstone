import { auth, isFirebaseAuthConfigured } from '../lib/firebase';
import { getSessionApiToken } from './apiSession';
import { loadInvoices, loadJobs, saveInvoices, saveJobs } from './saasStore';
import type { PlatformState } from './platformStore';
import type {
  ClientDirectoryRecord,
  DeliverableRecord,
  LocalParcelRecord,
  MapLayerRecord,
  ParcelRevision,
  PropertyRecord,
  QualityReviewRecord,
  ShareGrantRecord,
  SurveyInvoice,
  SurveyJobCard,
  SurveyPointRecord,
  SurveyProjectRecord,
  SurveyRecord,
  SyncConflictRecord,
  SyncQueueItem,
  WorkspaceDocumentRecord,
  WorkspaceMemberRecord,
  WorkspaceTenant,
} from '../types/parcel';

async function buildSyncHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (isFirebaseAuthConfigured && auth) {
    try {
      await auth.authStateReady();
      const user = auth.currentUser;
      if (user) {
        const fbToken = await user.getIdToken();
        headers.Authorization = `Bearer ${fbToken}`;
        return headers;
      }
    } catch {
      // Fall through to workspace session token
    }
  }
  const sessionToken = await getSessionApiToken().catch(() => '');
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  return headers;
}

export interface SyncOperationRequest {
  operationId: string;
  idempotencyKey: string;
  entityType: 'survey' | 'parcel' | 'point' | 'document';
  entityId: string;
  capturedVersion?: string | null;
}

export interface SyncOperationAckResult {
  operationId: string;
  idempotencyKey: string;
  entityType: 'survey' | 'parcel' | 'point' | 'document';
  entityId: string;
  status: 'synced' | 'conflict' | 'rejected' | 'retryable_error';
  serverVersion?: string | null;
  error?: string | null;
}

export interface CloudSyncPushOutcome {
  persisted: boolean;
  conflicts: SyncConflictRecord[];
  operationResults: SyncOperationAckResult[];
  syncedAtUtc: string;
  message: string;
}

export interface CloudSyncPullOutcome {
  persisted: boolean;
  pulledParcels: LocalParcelRecord[];
  platformPatch: Partial<PlatformState> | null;
  syncedAtUtc: string;
  message: string;
}

/**
 * R07: Build workspace-scoped sync push payload preserving EVERY relationship field
 * and NEVER sweeping unscoped personal parcels into another workspace.
 */
export function buildWorkspaceSyncPushPayload(params: {
  workspace: WorkspaceTenant;
  platform: PlatformState;
  parcels: LocalParcelRecord[];
  forceOverwriteParcelIds?: string[];
  operations?: SyncOperationRequest[];
}) {
  const ws = params.workspace;
  const wsId = ws.id;
  // R07: Strict workspaceId equality — unscoped personal parcels stay local until explicitly assigned!
  const wsParcels = params.parcels.filter((p) => !p.deletedAtUtc && p.workspaceId === wsId);
  const wsJobs = loadJobs(wsId);
  const wsInvoices = loadInvoices(wsId);

  const entityVersionMap = computeEntityVersionMap({
    workspaceId: wsId,
    parcels: wsParcels,
    platform: params.platform,
  });

  const pendingOps: SyncOperationRequest[] =
    params.operations ??
    (params.platform.syncQueue ?? [])
      .filter((q) => q.workspaceId === wsId && (q.status === 'pending' || q.status === 'failed'))
      .map((q) => ({
        operationId: q.id,
        idempotencyKey: q.idempotencyKey,
        entityType: q.entityType,
        entityId: q.entityId,
        capturedVersion: q.capturedVersion ?? entityVersionMap.get(`${q.entityType}:${q.entityId}`) ?? null,
      }));

  return {
    workspace: {
      id: ws.id,
      slug: ws.slug,
      name: ws.name,
      experience: ws.experience,
      tier: ws.tier,
      country: ws.country,
      defaultUnit: ws.defaultUnit,
      currency: ws.settings?.defaultCurrency ?? 'USD',
      licenseNumber: ws.settings?.licenseNumber ?? '',
      sealText: ws.settings?.sealText ?? '',
      letterheadAddress: ws.settings?.letterheadAddress ?? '',
      taxRatePct: ws.settings?.defaultTaxRatePct ?? 18,
      seatLimit: ws.seatLimit ?? 10,
      status: ws.status,
      settingsJson: (ws.settings ?? {}) as Record<string, unknown>,
    },
    members: params.platform.members
      .filter((m) => m.workspaceId === wsId)
      .map((m) => ({
        id: m.id,
        email: m.email,
        fullName: m.fullName,
        role: m.role,
        licenseNumber: m.licenseNumber,
        department: m.department,
        status: m.status,
        developerAccess: Boolean(m.developerAccess),
        invitedBy: m.invitedBy,
      })),
    parcels: wsParcels.map((p) => ({
      id: p.id,
      origin: p.origin,
      sourceLabel: p.sourceLabel,
      alias: p.revision.alias,
      currentRevisionId: p.revision.revisionId,
      baseRevisionId: p.revision.baseRevisionId,
      revisionJson: p.revision,
      historyJson: p.history,
      metadataJson: p.metadata ?? {},
    })),
    surveyPoints: params.platform.surveyPoints
      .filter((pt) => pt.workspaceId === wsId)
      .map((pt) => ({
        id: pt.id,
        parcelId: pt.parcelId,
        surveyId: pt.surveyId ?? null,
        surveyRevisionId: pt.surveyRevisionId ?? null,
        sharedReference: Boolean(pt.sharedReference),
        code: pt.code,
        name: pt.name,
        pointType: pt.pointType,
        monumentType: pt.monumentType,
        lon: pt.lon,
        lat: pt.lat,
        elevationM: pt.elevationM,
        accuracyM: pt.accuracyM,
        status: pt.status,
        notes: pt.notes,
        photoRef: pt.photoBlobKey ?? '',
        observedAt: pt.observedAtUtc,
      })),
    mapLayers: params.platform.mapLayers
      .filter((l) => l.workspaceId === wsId)
      .map((l) => ({
        id: l.id,
        name: l.name,
        layerType: l.layerType,
        sourceUrl: l.sourceUrl,
        geojsonJson: l.geojson ?? null,
        visible: l.visible,
        opacity: l.opacity,
        color: l.color,
        offlineCachedTiles: l.offlineCachedTiles,
        boundsJson: l.bounds ?? null,
      })),
    properties: params.platform.properties
      .filter((pr) => pr.workspaceId === wsId)
      .map((pr) => ({
        id: pr.id,
        title: pr.title,
        tenureType: pr.tenureType,
        registryReference: pr.registryReference,
        ownerClaimant: pr.ownerClaimant,
        verificationStatus: pr.verificationStatus ?? 'unverified',
        payloadJson: pr,
      })),
    documents: params.platform.workspaceDocuments
      .filter((d) => d.workspaceId === wsId)
      .map((d) => ({
        id: d.id,
        entityType: d.entityType,
        entityId: d.entityId,
        category: d.category,
        title: d.title,
        referenceNumber: d.referenceNumber,
        issuingAuthority: d.issuingAuthority,
        issueDate: d.issueDate,
        expiryDate: d.expiryDate ?? '',
        verificationStatus: d.verificationStatus,
        fileName: d.fileName ?? '',
        mimeType: d.mimeType ?? '',
        fileSizeBytes: d.fileSizeBytes ?? 0,
        sha256: d.sha256 ?? '',
        blobKey: d.blobKey ?? '',
        notes: d.notes,
        uploadedBy: d.uploadedBy,
        uploadedAt: d.uploadedAtUtc,
      })),
    clients: params.platform.clients
      .filter((c) => c.workspaceId === wsId)
      .map((c) => ({
        id: c.id,
        name: c.name,
        contactEmail: c.contactEmail,
        phone: c.phone,
        organisationType: c.organisationType,
        portalAccessEnabled: c.portalAccessEnabled,
        createdAt: c.createdAtUtc,
      })),
    projects: params.platform.projects
      .filter((p) => p.workspaceId === wsId)
      .map((p) => ({
        id: p.id,
        code: p.code,
        title: p.title,
        clientId: p.clientId,
        propertyId: p.propertyId,
        linkedParcelIdsJson: p.linkedParcelIds ?? [],
        archivedAt: p.archivedAtUtc ?? null,
        status: p.status,
        leadSurveyor: p.leadSurveyor,
        dueDate: p.dueDate,
        budgetUsd: p.budgetUsd,
        tasksJson: p.tasks,
      })),
    surveys: (params.platform.surveys ?? [])
      .filter((s) => s.workspaceId === wsId)
      .map((s) => ({
        id: s.id,
        experience: s.experience,
        projectId: s.projectId,
        clientId: s.clientId,
        parcelId: s.parcelId,
        parcelRevisionId: s.parcelRevisionId,
        jobId: s.jobId ?? null,
        title: s.title,
        type: s.type,
        status: s.status,
        assigneeMemberId: s.assigneeMemberId ?? null,
        assignmentId: s.assignmentId ?? null,
        assigneeName: s.assigneeName,
        assigneeEmail: s.assigneeEmail ?? '',
        crs: s.crs,
        method: s.method,
        currentRevisionId: s.currentRevisionId,
        revisionsJson: s.revisions,
        syncState: s.syncState,
        notes: s.notes ?? '',
        createdAt: s.createdAtUtc,
        updatedAt: s.updatedAtUtc,
      })),
    deliverables: (params.platform.deliverables ?? [])
      .filter((d) => d.workspaceId === wsId)
      .map((d) => ({
        id: d.id,
        surveyId: d.surveyId,
        surveyRevisionId: d.surveyRevisionId,
        projectId: d.projectId,
        clientId: d.clientId,
        parcelId: d.parcelId,
        title: d.title,
        format: d.format,
        fileVersion: d.fileVersion,
        status: d.status,
        watermarked: d.watermarked,
        generatedBy: d.generatedBy,
        generatedAt: d.generatedAtUtc,
        checksumSha256: d.checksumSha256 ?? '',
        byteLength: d.byteLength ?? 0,
        generatorVersion: d.generatorVersion ?? 'markstone-deliverables-v2.0',
        blobRef: d.blobRef ?? '',
        fileName: d.fileName ?? '',
        mimeType: d.mimeType ?? '',
      })),
    shareGrants: params.platform.shareGrants
      .filter((g) => g.workspaceId === wsId)
      .map((g) => ({
        id: g.id,
        clientId: g.clientId,
        clientName: g.clientName,
        parcelId: g.parcelId,
        revisionId: g.revisionId,
        surveyId: g.surveyId ?? null,
        deliverableId: g.deliverableId ?? null,
        projectId: g.projectId ?? null,
        parcelAlias: g.parcelAlias,
        scope: g.scope,
        status: g.status,
        grantedBy: g.grantedBy,
        grantedAt: g.grantedAtUtc,
        revokedAt: g.revokedAtUtc ?? null,
        expiresAt: g.expiresAtUtc,
        clientCommentsJson: g.clientComments ?? [],
      })),
    qualityReviews: params.platform.qualityReviews
      .filter((q) => q.workspaceId === wsId)
      .map((q) => ({
        id: q.id,
        parcelId: q.parcelId,
        revisionId: q.revisionId,
        surveyId: q.surveyId ?? null,
        projectId: q.projectId ?? null,
        parcelAlias: q.parcelAlias,
        status: q.status,
        automatedChecksPassed: q.automatedChecksPassed,
        findingsJson: q.findings,
        reviewerName: q.reviewerName,
        reviewerRole: q.reviewerRole,
        reviewedAt: q.reviewedAtUtc,
        notes: q.notes,
        overrideReason: q.overrideReason ?? null,
      })),
    jobs: wsJobs.map((j) => ({
      id: j.id,
      jobCode: j.jobCode,
      title: j.title,
      clientId: j.clientId ?? '',
      projectId: j.projectId ?? '',
      clientName: j.clientName,
      clientContact: j.clientContact,
      serviceType: j.serviceType,
      parcelId: j.parcelId,
      parcelAlias: j.parcelAlias,
      location: j.location,
      estimatedAreaM2: j.estimatedAreaM2,
      targetLotCount: j.targetLotCount,
      surveyorLead: j.surveyorLead,
      equipmentKit: j.equipmentKit,
      scheduledDate: j.scheduledDate,
      dueDate: j.dueDate,
      status: j.status,
      priority: j.priority,
      checklistJson: j.checklist,
      notes: j.notes,
      createdAt: j.createdAt,
    })),
    invoices: wsInvoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      jobId: inv.jobId,
      jobCode: inv.jobCode,
      clientId: inv.clientId ?? '',
      clientName: inv.clientName,
      clientEmail: inv.clientEmail,
      currency: inv.currency,
      issuedDate: inv.issuedDate,
      dueDate: inv.dueDate,
      status: inv.status,
      itemsJson: inv.items,
      paymentsJson: inv.payments ?? [],
      subtotal: inv.subtotal,
      taxRatePct: inv.taxRatePct,
      taxAmount: inv.taxAmount,
      grandTotal: inv.grandTotal,
      amountPaid: inv.amountPaid ?? 0,
      paidAt: inv.paidAt,
      notes: inv.notes,
    })),
    forceOverwriteParcelIds: params.forceOverwriteParcelIds ?? [],
    operations: pendingOps,
  };
}

export function computeEntityVersionMap(params: {
  workspaceId: string;
  parcels: LocalParcelRecord[];
  platform: PlatformState;
}): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of params.parcels) {
    if (p.workspaceId === params.workspaceId) {
      map.set(`parcel:${p.id}`, p.revision.revisionId);
    }
  }
  for (const s of params.platform.surveys ?? []) {
    if (s.workspaceId === params.workspaceId) {
      map.set(`survey:${s.id}`, `${s.currentRevisionId}@${s.updatedAtUtc}`);
    }
  }
  for (const pt of params.platform.surveyPoints) {
    if (pt.workspaceId === params.workspaceId) {
      map.set(`point:${pt.id}`, pt.observedAtUtc);
    }
  }
  for (const d of params.platform.workspaceDocuments) {
    if (d.workspaceId === params.workspaceId) {
      map.set(`document:${d.id}`, d.sha256 || d.uploadedAtUtc);
    }
  }
  return map;
}

/**
 * R08: Apply per-operation acknowledgements safely.
 * - Never marks an unacknowledged item synced.
 * - Never marks a conflicted/rejected/retryable_error item synced.
 * - Never marks an item synced if the local entity changed while the push was in flight!
 */
export function applyOperationAcknowledgements(params: {
  queue: SyncQueueItem[];
  workspaceId: string;
  sentOperations: SyncOperationRequest[];
  operationResults: SyncOperationAckResult[];
  currentVersions: Map<string, string>;
}): SyncQueueItem[] {
  const sentMap = new Map(params.sentOperations.map((o) => [o.operationId, o]));
  const ackMap = new Map(params.operationResults.map((a) => [a.operationId, a]));
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  return params.queue.map((item) => {
    if (item.workspaceId !== params.workspaceId) return item;
    const sent = sentMap.get(item.id);
    if (!sent) {
      // Created while sync was in flight — MUST remain pending!
      return item;
    }
    const ack = ackMap.get(item.id);
    if (!ack) {
      // Missing explicit server acknowledgement — keep pending/retryable
      return {
        ...item,
        status: 'pending',
        lastError: 'Operation not explicitly acknowledged by server.',
        updatedAtUtc: nowIso,
      };
    }

    if (ack.status === 'synced') {
      const liveVersion = params.currentVersions.get(`${item.entityType}:${item.entityId}`) ?? null;
      if (sent.capturedVersion && liveVersion && sent.capturedVersion !== liveVersion) {
        // Local record was edited while sync was in flight — keep pending for next push!
        return {
          ...item,
          status: 'pending',
          capturedVersion: liveVersion,
          lastServerStatus: 'synced',
          lastError: 'Record was edited while sync was in flight; queued for follow-up sync.',
          updatedAtUtc: nowIso,
        };
      }
      return {
        ...item,
        status: 'synced',
        lastServerStatus: 'synced',
        lastError: null,
        updatedAtUtc: nowIso,
      };
    }

    if (ack.status === 'conflict') {
      return {
        ...item,
        status: 'conflict',
        lastServerStatus: 'conflict',
        lastError: ack.error ?? 'Revision conflict detected on server.',
        updatedAtUtc: nowIso,
      };
    }

    return {
      ...item,
      status: ack.status === 'rejected' ? 'failed' : 'pending',
      lastServerStatus: ack.status,
      lastError: ack.error ?? 'Server did not accept operation.',
      updatedAtUtc: nowIso,
    };
  });
}

export async function pushWorkspaceSnapshot(params: {
  workspace: WorkspaceTenant;
  platform: PlatformState;
  parcels: LocalParcelRecord[];
  forceOverwriteParcelIds?: string[];
}): Promise<CloudSyncPushOutcome & { sentOperations: SyncOperationRequest[] }> {
  const ws = params.workspace;
  const wsId = ws.id;
  const payload = buildWorkspaceSyncPushPayload(params);

  const headers = await buildSyncHeaders();
  const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(wsId)}/sync`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(errBody.message || `Cloud sync push failed (${res.status})`);
  }

  const data = (await res.json()) as {
    persisted: boolean;
    syncedAtUtc?: string;
    operationResults?: SyncOperationAckResult[];
    conflicts?: Array<{
      parcelId: string;
      parcelAlias: string;
      localRevisionId: string;
      serverRevisionId: string;
      localRevision: ParcelRevision;
      serverRevision: ParcelRevision;
    }>;
    syncedCounts?: Record<string, number>;
  };

  const conflicts: SyncConflictRecord[] = (data.conflicts ?? []).map((c) => ({
    id: `conf-${c.parcelId}-${c.serverRevisionId.slice(0, 8)}`,
    workspaceId: wsId,
    parcelId: c.parcelId,
    parcelAlias: c.parcelAlias,
    localRevisionId: c.localRevisionId,
    serverRevisionId: c.serverRevisionId,
    localRevision: c.localRevision,
    serverRevision: c.serverRevision,
    detectedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    status: 'open',
  }));

  const operationResults = Array.isArray(data.operationResults) ? data.operationResults : [];
  const ackSyncedCount = operationResults.filter((r) => r.status === 'synced').length;
  const ackConflictCount = operationResults.filter((r) => r.status === 'conflict').length;
  const ackFailedCount = operationResults.filter(
    (r) => r.status === 'rejected' || r.status === 'retryable_error'
  ).length;

  return {
    persisted: Boolean(data.persisted),
    conflicts,
    operationResults,
    sentOperations: payload.operations,
    syncedAtUtc: data.syncedAtUtc ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    message: !data.persisted
      ? 'PostgreSQL not attached in this runtime; data remains safely stored in local browser persistence.'
      : conflicts.length > 0 || ackConflictCount > 0
        ? `Synced workspace with ${conflicts.length} revision conflict(s) requiring resolution (${ackSyncedCount} op(s) synced).`
        : ackFailedCount > 0
          ? `Synced ${ackSyncedCount} op(s) to PostgreSQL; ${ackFailedCount} op(s) require attention.`
          : `Synced ${data.syncedCounts?.parcels ?? 0} parcel(s), ${data.syncedCounts?.surveys ?? 0} survey(s), ${data.syncedCounts?.surveyPoints ?? 0} beacon(s), and ${data.syncedCounts?.properties ?? 0} property dossier(s) to PostgreSQL.`,
  };
}

/**
 * R07: Hydrate pulled workspace bundle without dropping relationship fields
 * and NEVER defaulting unknown review status to 'approved'.
 */
export function hydratePulledWorkspaceBundle(params: {
  workspaceId: string;
  bundle: Record<string, unknown>;
  currentPlatform: PlatformState;
  currentParcels: LocalParcelRecord[];
}): { pulledParcels: LocalParcelRecord[]; platformPatch: Partial<PlatformState> } {
  const { workspaceId, bundle: b, currentPlatform, currentParcels } = params;

  const pulledParcelsRaw = Array.isArray(b.parcels) ? (b.parcels as Record<string, unknown>[]) : [];
  const pulledWsParcels: LocalParcelRecord[] = pulledParcelsRaw
    .filter((row) => !row.deletedAt)
    .map((row) => ({
      id: String(row.id),
      workspaceId,
      origin: (row.origin as LocalParcelRecord['origin']) ?? 'local-draft',
      sourceLabel: String(row.sourceLabel ?? 'PostgreSQL Sync'),
      revision: row.revisionJson as ParcelRevision,
      history: Array.isArray(row.historyJson)
        ? (row.historyJson as ParcelRevision[])
        : [row.revisionJson as ParcelRevision],
      metadata: (row.metadataJson as LocalParcelRecord['metadata']) ?? {},
    }));

  const otherParcels = currentParcels.filter((p) => p.workspaceId && p.workspaceId !== workspaceId);
  const mergedParcels =
    pulledWsParcels.length > 0 ? [...pulledWsParcels, ...otherParcels] : currentParcels;

  const replaceWsSlice = <T extends { workspaceId?: string }>(
    current: T[],
    incoming: T[]
  ): T[] => {
    if (incoming.length === 0) return current;
    return [...incoming, ...current.filter((item) => item.workspaceId !== workspaceId)];
  };

  const incomingMembers: WorkspaceMemberRecord[] = Array.isArray(b.members)
    ? (b.members as Record<string, unknown>[]).map((m) => ({
        id: String(m.id),
        workspaceId,
        email: String(m.email),
        fullName: String(m.fullName),
        role: (m.role as WorkspaceMemberRecord['role']) ?? 'field_surveyor',
        licenseNumber: String(m.licenseNumber ?? ''),
        department: String(m.department ?? 'Field Survey'),
        status: (m.status as WorkspaceMemberRecord['status']) ?? 'active',
        developerAccess: Boolean(m.developerAccess),
        invitedBy: String(m.invitedBy ?? ''),
        createdAtUtc: String(m.createdAt ?? new Date().toISOString()),
      }))
    : [];

  const incomingPoints: SurveyPointRecord[] = Array.isArray(b.surveyPoints)
    ? (b.surveyPoints as Record<string, unknown>[]).map((pt) => ({
        id: String(pt.id),
        workspaceId,
        parcelId: String(pt.parcelId ?? ''),
        surveyId: pt.surveyId ? String(pt.surveyId) : null,
        surveyRevisionId: pt.surveyRevisionId ? String(pt.surveyRevisionId) : null,
        sharedReference: Boolean(pt.sharedReference),
        code: String(pt.code),
        name: String(pt.name),
        pointType: (pt.pointType as SurveyPointRecord['pointType']) ?? 'boundary_beacon',
        monumentType: (pt.monumentType as SurveyPointRecord['monumentType']) ?? 'concrete_markstone',
        lon: Number(pt.lon),
        lat: Number(pt.lat),
        elevationM: pt.elevationM != null ? Number(pt.elevationM) : null,
        accuracyM: pt.accuracyM != null ? Number(pt.accuracyM) : null,
        status: (pt.status as SurveyPointRecord['status']) ?? 'observed',
        notes: String(pt.notes ?? ''),
        photoBlobKey: String(pt.photoRef ?? '') || undefined,
        observedAtUtc: String(pt.observedAt ?? new Date().toISOString()),
      }))
    : [];

  const incomingLayers: MapLayerRecord[] = Array.isArray(b.mapLayers)
    ? (b.mapLayers as Record<string, unknown>[]).map((l) => ({
        id: String(l.id),
        workspaceId,
        name: String(l.name),
        layerType: (l.layerType as MapLayerRecord['layerType']) ?? 'geojson',
        sourceUrl: String(l.sourceUrl ?? ''),
        geojson: (l.geojsonJson as MapLayerRecord['geojson']) ?? null,
        visible: Boolean(l.visible),
        opacity: Number(l.opacity ?? 0.75),
        color: String(l.color ?? '#2354AC'),
        offlineCachedTiles: Number(l.offlineCachedTiles ?? 0),
        bounds: (l.boundsJson as MapLayerRecord['bounds']) ?? null,
        createdAtUtc: String(l.createdAt ?? new Date().toISOString()),
      }))
    : [];

  const incomingProperties: PropertyRecord[] = Array.isArray(b.properties)
    ? (b.properties as Record<string, unknown>[]).map((pr) => ({
        ...(pr.payloadJson as PropertyRecord),
        id: String(pr.id),
        workspaceId,
      }))
    : [];

  const incomingDocs: WorkspaceDocumentRecord[] = Array.isArray(b.documents)
    ? (b.documents as Record<string, unknown>[]).map((d) => ({
        id: String(d.id),
        workspaceId,
        entityType: (d.entityType as WorkspaceDocumentRecord['entityType']) ?? 'property',
        entityId: String(d.entityId ?? ''),
        entityLabel: String(d.entityId ?? ''),
        category: (d.category as WorkspaceDocumentRecord['category']) ?? 'other',
        title: String(d.title),
        referenceNumber: String(d.referenceNumber ?? ''),
        issuingAuthority: String(d.issuingAuthority ?? ''),
        issueDate: String(d.issueDate ?? ''),
        expiryDate: String(d.expiryDate ?? '') || undefined,
        verificationStatus:
          (d.verificationStatus as WorkspaceDocumentRecord['verificationStatus']) ??
          'uploaded_unverified',
        fileName: String(d.fileName ?? '') || undefined,
        mimeType: String(d.mimeType ?? '') || undefined,
        fileSizeBytes: Number(d.fileSizeBytes ?? 0) || undefined,
        sha256: String(d.sha256 ?? '') || undefined,
        blobKey: String(d.blobKey ?? '') || undefined,
        notes: String(d.notes ?? ''),
        uploadedBy: String(d.uploadedBy ?? ''),
        uploadedAtUtc: String(d.uploadedAt ?? new Date().toISOString()),
      }))
    : [];

  const incomingClients: ClientDirectoryRecord[] = Array.isArray(b.clients)
    ? (b.clients as Record<string, unknown>[]).map((c) => ({
        id: String(c.id),
        workspaceId,
        name: String(c.name),
        contactEmail: String(c.contactEmail),
        phone: String(c.phone ?? ''),
        organisationType: (c.organisationType as ClientDirectoryRecord['organisationType']) ?? 'developer',
        portalAccessEnabled: Boolean(c.portalAccessEnabled),
        createdAtUtc: String(c.createdAt ?? new Date().toISOString()),
      }))
    : [];

  // R07: Preserve linkedParcelIds & archivedAtUtc on pull!
  const incomingProjects: SurveyProjectRecord[] = Array.isArray(b.projects)
    ? (b.projects as Record<string, unknown>[]).map((p) => ({
        id: String(p.id),
        workspaceId,
        code: String(p.code),
        title: String(p.title),
        clientId: String(p.clientId ?? ''),
        propertyId: String(p.propertyId ?? ''),
        linkedParcelIds: Array.isArray(p.linkedParcelIdsJson)
          ? (p.linkedParcelIdsJson as string[])
          : [],
        archivedAtUtc: p.archivedAt ? String(p.archivedAt) : null,
        status: (p.status as SurveyProjectRecord['status']) ?? 'planning',
        leadSurveyor: String(p.leadSurveyor ?? ''),
        dueDate: String(p.dueDate ?? ''),
        budgetUsd: Number(p.budgetUsd ?? 0),
        tasks: Array.isArray(p.tasksJson) ? (p.tasksJson as SurveyProjectRecord['tasks']) : [],
      }))
    : [];

  // R07: Preserve surveyId, deliverableId, projectId on ShareGrants!
  const incomingGrants: ShareGrantRecord[] = Array.isArray(b.shareGrants)
    ? (b.shareGrants as Record<string, unknown>[]).map((g) => ({
        id: String(g.id),
        workspaceId,
        clientId: String(g.clientId),
        clientName: String(g.clientName),
        parcelId: String(g.parcelId),
        revisionId: String(g.revisionId),
        surveyId: g.surveyId ? String(g.surveyId) : null,
        deliverableId: g.deliverableId ? String(g.deliverableId) : null,
        projectId: g.projectId ? String(g.projectId) : null,
        parcelAlias: String(g.parcelAlias),
        scope: (g.scope as ShareGrantRecord['scope']) ?? 'view_only',
        status: (g.status as ShareGrantRecord['status']) ?? 'active',
        grantedBy: String(g.grantedBy),
        grantedAtUtc: String(g.grantedAt),
        revokedAtUtc: g.revokedAt ? String(g.revokedAt) : undefined,
        expiresAtUtc: String(g.expiresAt),
        clientComments: Array.isArray(g.clientCommentsJson)
          ? (g.clientCommentsJson as ShareGrantRecord['clientComments'])
          : [],
      }))
    : [];

  // R07: Preserve surveyId, projectId on QualityReviews AND NEVER default missing status to 'approved'!
  const VALID_QA_STATUSES = new Set(['approved', 'changes_requested', 'overridden']);
  const incomingReviews: QualityReviewRecord[] = Array.isArray(b.qualityReviews)
    ? (b.qualityReviews as Record<string, unknown>[]).map((q) => {
        const rawStatus = typeof q.status === 'string' ? q.status : '';
        const safeStatus: QualityReviewRecord['status'] = VALID_QA_STATUSES.has(rawStatus)
          ? (rawStatus as QualityReviewRecord['status'])
          : 'changes_requested';
        return {
          id: String(q.id),
          workspaceId,
          parcelId: String(q.parcelId),
          revisionId: String(q.revisionId),
          surveyId: q.surveyId ? String(q.surveyId) : null,
          projectId: q.projectId ? String(q.projectId) : null,
          parcelAlias: String(q.parcelAlias),
          status: safeStatus,
          automatedChecksPassed: Boolean(q.automatedChecksPassed),
          findings: Array.isArray(q.findingsJson) ? (q.findingsJson as string[]) : [],
          reviewerName: String(q.reviewerName),
          reviewerRole: (q.reviewerRole as QualityReviewRecord['reviewerRole']) ?? 'qa_reviewer',
          reviewedAtUtc: String(q.reviewedAt),
          notes: String(q.notes ?? ''),
          overrideReason: q.overrideReason ? String(q.overrideReason) : undefined,
        };
      })
    : [];

  const incomingSurveys: SurveyRecord[] = Array.isArray(b.surveys)
    ? (b.surveys as Record<string, unknown>[]).map((s) => ({
        id: String(s.id),
        workspaceId,
        experience: (s.experience as SurveyRecord['experience']) ?? 'professional',
        projectId: s.projectId ? String(s.projectId) : null,
        clientId: s.clientId ? String(s.clientId) : null,
        parcelId: s.parcelId ? String(s.parcelId) : null,
        parcelRevisionId: s.parcelRevisionId ? String(s.parcelRevisionId) : null,
        jobId: s.jobId ? String(s.jobId) : null,
        title: String(s.title ?? 'Untitled Survey'),
        type: (s.type as SurveyRecord['type']) ?? 'boundary',
        status: (s.status as SurveyRecord['status']) ?? 'draft',
        assigneeMemberId: s.assigneeMemberId ? String(s.assigneeMemberId) : null,
        assignmentId: s.assignmentId ? String(s.assignmentId) : null,
        assigneeName: String(s.assigneeName ?? ''),
        assigneeEmail: s.assigneeEmail ? String(s.assigneeEmail) : undefined,
        crs: String(s.crs ?? 'EPSG:4326'),
        method: (s.method as SurveyRecord['method']) ?? 'gps',
        currentRevisionId: String(s.currentRevisionId ?? ''),
        revisions: Array.isArray(s.revisionsJson)
          ? (s.revisionsJson as SurveyRecord['revisions'])
          : [],
        syncState: 'synced',
        notes: String(s.notes ?? ''),
        createdAtUtc: String(s.createdAt ?? new Date().toISOString()),
        updatedAtUtc: String(s.updatedAt ?? new Date().toISOString()),
      }))
    : [];

  const incomingDeliverables: DeliverableRecord[] = Array.isArray(b.deliverables)
    ? (b.deliverables as Record<string, unknown>[]).map((d) => ({
        id: String(d.id),
        workspaceId,
        surveyId: String(d.surveyId),
        surveyRevisionId: String(d.surveyRevisionId),
        projectId: d.projectId ? String(d.projectId) : null,
        clientId: d.clientId ? String(d.clientId) : null,
        parcelId: d.parcelId ? String(d.parcelId) : null,
        title: String(d.title ?? ''),
        format: (d.format as DeliverableRecord['format']) ?? 'deed_plan_pdf',
        fileVersion: Number(d.fileVersion ?? 1),
        status: (d.status as DeliverableRecord['status']) ?? 'ready',
        watermarked: Boolean(d.watermarked),
        generatedBy: String(d.generatedBy ?? ''),
        generatedAtUtc: String(d.generatedAt ?? new Date().toISOString()),
        checksumSha256: d.checksumSha256 ? String(d.checksumSha256) : undefined,
        byteLength: typeof d.byteLength === 'number' ? d.byteLength : undefined,
        generatorVersion: d.generatorVersion ? String(d.generatorVersion) : undefined,
        blobRef: d.blobRef ? String(d.blobRef) : undefined,
        fileName: d.fileName ? String(d.fileName) : undefined,
        mimeType: d.mimeType ? String(d.mimeType) : undefined,
      }))
    : [];

  if (Array.isArray(b.jobs) && b.jobs.length > 0) {
    const incomingJobs: SurveyJobCard[] = (b.jobs as Record<string, unknown>[]).map((j) => ({
      id: String(j.id),
      workspaceId,
      jobCode: String(j.jobCode),
      title: String(j.title),
      clientId: String(j.clientId ?? ''),
      projectId: String(j.projectId ?? ''),
      clientName: String(j.clientName),
      clientContact: String(j.clientContact ?? ''),
      serviceType: (j.serviceType as SurveyJobCard['serviceType']) ?? 'plot-boundary',
      parcelId: j.parcelId ? String(j.parcelId) : null,
      parcelAlias: String(j.parcelAlias ?? ''),
      location: String(j.location ?? ''),
      estimatedAreaM2: Number(j.estimatedAreaM2 ?? 0),
      targetLotCount: Number(j.targetLotCount ?? 1),
      surveyorLead: String(j.surveyorLead ?? ''),
      equipmentKit: (j.equipmentKit as SurveyJobCard['equipmentKit']) ?? 'RTK Dual-Freq GNSS',
      scheduledDate: String(j.scheduledDate ?? ''),
      dueDate: String(j.dueDate ?? ''),
      status: (j.status as SurveyJobCard['status']) ?? 'planned',
      priority: (j.priority as SurveyJobCard['priority']) ?? 'standard',
      checklist: Array.isArray(j.checklistJson) ? (j.checklistJson as SurveyJobCard['checklist']) : [],
      notes: String(j.notes ?? ''),
      createdAt: String(j.createdAt ?? new Date().toISOString()),
    }));
    saveJobs(incomingJobs, workspaceId);
  }

  if (Array.isArray(b.invoices) && b.invoices.length > 0) {
    const incomingInvoices: SurveyInvoice[] = (b.invoices as Record<string, unknown>[]).map((inv) => ({
      id: String(inv.id),
      workspaceId,
      invoiceNumber: String(inv.invoiceNumber),
      jobId: inv.jobId ? String(inv.jobId) : null,
      jobCode: String(inv.jobCode ?? ''),
      clientId: String(inv.clientId ?? ''),
      clientName: String(inv.clientName),
      clientEmail: String(inv.clientEmail ?? ''),
      currency: (inv.currency as SurveyInvoice['currency']) ?? 'USD',
      issuedDate: String(inv.issuedDate),
      dueDate: String(inv.dueDate),
      status: (inv.status as SurveyInvoice['status']) ?? 'draft',
      items: Array.isArray(inv.itemsJson) ? (inv.itemsJson as SurveyInvoice['items']) : [],
      payments: Array.isArray(inv.paymentsJson) ? (inv.paymentsJson as SurveyInvoice['payments']) : [],
      subtotal: Number(inv.subtotal ?? 0),
      taxRatePct: Number(inv.taxRatePct ?? 18),
      taxAmount: Number(inv.taxAmount ?? 0),
      grandTotal: Number(inv.grandTotal ?? 0),
      amountPaid: Number(inv.amountPaid ?? 0),
      paidAt: inv.paidAt ? String(inv.paidAt) : null,
      notes: String(inv.notes ?? ''),
    }));
    saveInvoices(incomingInvoices, workspaceId);
  }

  const syncedAtUtc = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const platformPatch: Partial<PlatformState> = {
    members: replaceWsSlice(currentPlatform.members, incomingMembers),
    surveyPoints: replaceWsSlice(currentPlatform.surveyPoints, incomingPoints),
    mapLayers: replaceWsSlice(currentPlatform.mapLayers, incomingLayers),
    properties: replaceWsSlice(currentPlatform.properties, incomingProperties),
    workspaceDocuments: replaceWsSlice(currentPlatform.workspaceDocuments, incomingDocs),
    clients: replaceWsSlice(currentPlatform.clients, incomingClients),
    projects: replaceWsSlice(currentPlatform.projects, incomingProjects),
    surveys: replaceWsSlice(currentPlatform.surveys ?? [], incomingSurveys),
    deliverables: replaceWsSlice(currentPlatform.deliverables ?? [], incomingDeliverables),
    shareGrants: replaceWsSlice(currentPlatform.shareGrants, incomingGrants),
    qualityReviews: replaceWsSlice(currentPlatform.qualityReviews, incomingReviews),
    lastCloudSyncUtc: syncedAtUtc,
  };

  return { pulledParcels: mergedParcels, platformPatch };
}

export async function pullWorkspaceSnapshot(
  workspaceId: string,
  currentPlatform: PlatformState,
  currentParcels: LocalParcelRecord[]
): Promise<CloudSyncPullOutcome> {
  const headers = await buildSyncHeaders();
  const res = await fetch(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/sync`, {
    method: 'GET',
    headers,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(errBody.message || `Cloud sync pull failed (${res.status})`);
  }

  const data = (await res.json()) as {
    persisted: boolean;
    syncedAtUtc?: string;
    bundle: Record<string, unknown> | null;
    message?: string;
  };

  if (!data.persisted || !data.bundle) {
    return {
      persisted: false,
      pulledParcels: currentParcels,
      platformPatch: null,
      syncedAtUtc: data.syncedAtUtc ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      message: data.message ?? 'No cloud snapshot found yet for this workspace.',
    };
  }

  const hydrated = hydratePulledWorkspaceBundle({
    workspaceId,
    bundle: data.bundle,
    currentPlatform,
    currentParcels,
  });

  const pulledCount = Array.isArray(data.bundle.parcels) ? data.bundle.parcels.length : 0;
  const pointsCount = Array.isArray(data.bundle.surveyPoints) ? data.bundle.surveyPoints.length : 0;
  const surveysCount = Array.isArray(data.bundle.surveys) ? data.bundle.surveys.length : 0;

  return {
    persisted: true,
    pulledParcels: hydrated.pulledParcels,
    platformPatch: hydrated.platformPatch,
    syncedAtUtc: data.syncedAtUtc ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    message: `Pulled ${pulledCount} parcel(s), ${surveysCount} survey(s), and ${pointsCount} beacon(s) from PostgreSQL.`,
  };
}
