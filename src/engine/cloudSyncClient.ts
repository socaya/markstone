import { optionalAuthFetch } from '../lib/firebase';
import {
  loadInvoices,
  loadJobs,
  saveInvoices,
  saveJobs,
} from './saasStore';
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
  WorkspaceDocumentRecord,
  WorkspaceMemberRecord,
  WorkspaceTenant,
} from '../types/parcel';

let cachedSessionToken: string | null = null;

async function getFallbackSessionToken(): Promise<string | null> {
  if (cachedSessionToken) return cachedSessionToken;
  try {
    const res = await fetch('/api/v1/session/bootstrap');
    if (!res.ok) return null;
    const data = (await res.json()) as { sessionToken?: string; token?: string };
    const tok = data.sessionToken ?? data.token;
    if (tok) {
      cachedSessionToken = tok;
      return tok;
    }
  } catch {
    // Offline
  }
  return null;
}

async function syncFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const res = await optionalAuthFetch(url, init);
  if (res.status !== 401) return res;
  const tok = await getFallbackSessionToken();
  if (!tok) return res;
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${tok}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { ...init, headers });
}

export interface SyncPushOutcome {
  persisted: boolean;
  syncedAtUtc: string;
  conflicts: SyncConflictRecord[];
  message: string;
}

export async function pushWorkspaceSnapshot(params: {
  workspace: WorkspaceTenant;
  platform: PlatformState;
  parcels: LocalParcelRecord[];
  forceOverwriteParcelIds?: string[];
}): Promise<SyncPushOutcome> {
  const { workspace, platform, parcels, forceOverwriteParcelIds } = params;
  const wsId = workspace.id;
  const wsParcels = parcels.filter(
    (p) => !p.deletedAtUtc && (!p.workspaceId || p.workspaceId === wsId)
  );
  const wsJobs = loadJobs(wsId);
  const wsInvoices = loadInvoices(wsId);

  const body = {
    workspace: {
      id: workspace.id,
      slug: workspace.slug,
      name: workspace.name,
      experience: workspace.experience,
      tier: workspace.tier,
      country: workspace.country,
      defaultUnit: workspace.defaultUnit,
      currency: workspace.settings?.defaultCurrency ?? 'USD',
      licenseNumber: workspace.settings?.licenseNumber ?? '',
      sealText: workspace.settings?.sealText ?? '',
      letterheadAddress: workspace.settings?.letterheadAddress ?? '',
      taxRatePct: workspace.settings?.defaultTaxRatePct ?? 18,
      seatLimit: workspace.seatLimit ?? 10,
      status: workspace.status,
      settingsJson: workspace.settings ?? {},
    },
    members: platform.members
      .filter((m) => m.workspaceId === wsId)
      .map((m) => ({
        id: m.id,
        email: m.email,
        fullName: m.fullName,
        role: m.role,
        licenseNumber: m.licenseNumber,
        department: m.department,
        status: m.status,
        invitedBy: m.invitedBy,
      })),
    parcels: wsParcels.map((p) => ({
      id: p.id,
      origin: p.origin,
      sourceLabel: p.sourceLabel,
      alias: p.revision.alias,
      currentRevisionId: p.revision.revisionId,
      baseRevisionId: p.revision.baseRevisionId ?? null,
      revisionJson: p.revision,
      historyJson: p.history ?? [p.revision],
      metadataJson: p.metadata ?? {},
    })),
    surveyPoints: platform.surveyPoints
      .filter((pt) => pt.workspaceId === wsId)
      .map((pt) => ({
        id: pt.id,
        parcelId: pt.parcelId ?? '',
        code: pt.code,
        name: pt.name,
        pointType: pt.pointType,
        monumentType: pt.monumentType,
        lon: pt.lon,
        lat: pt.lat,
        elevationM: pt.elevationM ?? null,
        accuracyM: pt.accuracyM ?? null,
        status: pt.status,
        notes: pt.notes ?? '',
        photoRef: pt.photoBlobKey ?? '',
        observedAt: pt.observedAtUtc,
      })),
    mapLayers: platform.mapLayers
      .filter((l) => l.workspaceId === wsId)
      .map((l) => ({
        id: l.id,
        name: l.name,
        layerType: l.layerType,
        sourceUrl: l.sourceUrl ?? '',
        geojsonJson: l.geojson ?? null,
        visible: l.visible,
        opacity: l.opacity,
        color: l.color,
        offlineCachedTiles: l.offlineCachedTiles ?? 0,
        boundsJson: l.bounds ?? null,
      })),
    properties: platform.properties
      .filter((pr) => pr.workspaceId === wsId)
      .map((pr) => ({
        id: pr.id,
        title: pr.title,
        tenureType: pr.tenureType,
        registryReference: pr.registryReference,
        ownerClaimant: pr.ownerClaimant,
        verificationStatus: pr.verificationStatus,
        payloadJson: pr,
      })),
    documents: platform.workspaceDocuments
      .filter((d) => d.workspaceId === wsId)
      .map((d) => ({
        id: d.id,
        entityType: d.entityType,
        entityId: d.entityId,
        category: d.category,
        title: d.title,
        referenceNumber: d.referenceNumber ?? '',
        issuingAuthority: d.issuingAuthority ?? '',
        issueDate: d.issueDate ?? '',
        expiryDate: d.expiryDate ?? '',
        verificationStatus: d.verificationStatus,
        fileName: d.fileName ?? '',
        mimeType: d.mimeType ?? '',
        fileSizeBytes: d.fileSizeBytes ?? 0,
        sha256: d.sha256 ?? '',
        blobKey: d.blobKey ?? '',
        notes: d.notes ?? '',
        uploadedBy: d.uploadedBy,
        uploadedAt: d.uploadedAtUtc,
      })),
    clients: platform.clients
      .filter((c) => c.workspaceId === wsId)
      .map((c) => ({
        id: c.id,
        name: c.name,
        contactEmail: c.contactEmail,
        phone: c.phone ?? '',
        organisationType: c.organisationType,
        portalAccessEnabled: c.portalAccessEnabled,
        createdAt: c.createdAtUtc,
      })),
    projects: platform.projects
      .filter((pr) => pr.workspaceId === wsId)
      .map((pr) => ({
        id: pr.id,
        code: pr.code,
        title: pr.title,
        clientId: pr.clientId ?? '',
        propertyId: pr.propertyId ?? '',
        linkedParcelIdsJson: pr.linkedParcelIds ?? [],
        archivedAt: pr.archivedAtUtc ?? null,
        status: pr.status,
        leadSurveyor: pr.leadSurveyor,
        dueDate: pr.dueDate ?? '',
        budgetUsd: pr.budgetUsd ?? 0,
        tasksJson: pr.tasks ?? [],
      })),
    surveys: (platform.surveys ?? [])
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
    deliverables: (platform.deliverables ?? [])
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
      })),
    shareGrants: platform.shareGrants
      .filter((g) => g.workspaceId === wsId)
      .map((g) => ({
        id: g.id,
        clientId: g.clientId,
        clientName: g.clientName,
        parcelId: g.parcelId,
        revisionId: g.revisionId,
        parcelAlias: g.parcelAlias,
        scope: g.scope,
        status: g.status,
        grantedBy: g.grantedBy,
        grantedAt: g.grantedAtUtc,
        revokedAt: g.revokedAtUtc ?? null,
        expiresAt: g.expiresAtUtc,
        clientCommentsJson: g.clientComments ?? [],
      })),
    qualityReviews: platform.qualityReviews
      .filter((q) => q.workspaceId === wsId)
      .map((q) => ({
        id: q.id,
        parcelId: q.parcelId,
        revisionId: q.revisionId,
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
      parcelId: j.parcelId ?? null,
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
      jobId: inv.jobId ?? null,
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
      paidAt: inv.paidAt ?? null,
      notes: inv.notes,
    })),
    forceOverwriteParcelIds,
  };

  const res = await syncFetch(`/api/v1/workspaces/${encodeURIComponent(wsId)}/sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Workspace-Id': wsId,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloud sync push failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as {
    persisted?: boolean;
    syncedAtUtc?: string;
    conflicts?: Array<{
      parcelId: string;
      parcelAlias: string;
      localRevisionId: string;
      serverRevisionId: string;
      serverRevision: ParcelRevision;
      localRevision: ParcelRevision;
    }>;
  };

  const now = data.syncedAtUtc ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const conflicts: SyncConflictRecord[] = (data.conflicts ?? []).map((c) => ({
    id: `conf-${c.parcelId}-${c.serverRevisionId.slice(0, 8)}`,
    workspaceId: wsId,
    parcelId: c.parcelId,
    parcelAlias: c.parcelAlias,
    localRevisionId: c.localRevisionId,
    serverRevisionId: c.serverRevisionId,
    localRevision: c.localRevision,
    serverRevision: c.serverRevision,
    detectedAtUtc: now,
    status: 'open',
  }));

  return {
    persisted: Boolean(data.persisted),
    syncedAtUtc: now,
    conflicts,
    message: data.persisted
      ? conflicts.length > 0
        ? `Synced to PostgreSQL with ${conflicts.length} revision conflict(s) flagged for review.`
        : `Workspace snapshot synced to PostgreSQL (${wsParcels.length} parcel(s), ${wsJobs.length} job(s), ${wsInvoices.length} invoice(s)).`
      : 'PostgreSQL is not attached; snapshot kept safely in local offline storage.',
  };
}

export interface SyncPullOutcome {
  persisted: boolean;
  syncedAtUtc: string;
  pulledParcels: LocalParcelRecord[];
  platformPatch: Partial<PlatformState> | null;
  message: string;
}

export async function pullWorkspaceSnapshot(
  workspaceId: string,
  currentPlatform: PlatformState,
  currentParcels: LocalParcelRecord[]
): Promise<SyncPullOutcome> {
  const res = await syncFetch(`/api/v1/workspaces/${encodeURIComponent(workspaceId)}/sync`, {
    method: 'GET',
    headers: { 'X-Workspace-Id': workspaceId },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Cloud sync pull failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as {
    persisted?: boolean;
    syncedAtUtc?: string;
    bundle?: {
      parcels?: Array<{
        id: string;
        workspaceId: string;
        origin: LocalParcelRecord['origin'];
        sourceLabel: string;
        revisionJson: ParcelRevision;
        historyJson: ParcelRevision[];
        metadataJson: LocalParcelRecord['metadata'];
      }>;
      members?: WorkspaceMemberRecord[];
      surveyPoints?: SurveyPointRecord[];
      mapLayers?: Array<Record<string, unknown>>;
      properties?: Array<{ payloadJson?: PropertyRecord }>;
      documents?: WorkspaceDocumentRecord[];
      clients?: ClientDirectoryRecord[];
      projects?: Array<Record<string, unknown>>;
      surveys?: Array<Record<string, unknown>>;
      deliverables?: Array<Record<string, unknown>>;
      shareGrants?: Array<Record<string, unknown>>;
      qualityReviews?: Array<Record<string, unknown>>;
      jobs?: Array<Record<string, unknown>>;
      invoices?: Array<Record<string, unknown>>;
    } | null;
  };

  const now = data.syncedAtUtc ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  if (!data.persisted || !data.bundle) {
    return {
      persisted: false,
      syncedAtUtc: now,
      pulledParcels: currentParcels,
      platformPatch: null,
      message: 'No cloud snapshot found for this workspace yet; push your local workspace first.',
    };
  }

  const b = data.bundle;
  const mergeById = <T extends { id: string }>(existing: T[], incoming: T[], wsId: string): T[] => {
    if (!incoming.length) return existing;
    const incomingIds = new Set(incoming.map((item) => item.id));
    const kept = existing.filter((item) => {
      const rec = item as unknown as { workspaceId?: string };
      if (rec.workspaceId && rec.workspaceId !== wsId) return true;
      return !incomingIds.has(item.id);
    });
    return [...incoming, ...kept];
  };

  const dbParcels: LocalParcelRecord[] = (b.parcels ?? [])
    .filter((p) => p.revisionJson && typeof p.revisionJson === 'object')
    .map((p) => ({
      id: p.id,
      workspaceId: p.workspaceId || workspaceId,
      origin: p.origin || 'local-draft',
      sourceLabel: p.sourceLabel || 'Cloud Sync',
      revision: p.revisionJson,
      history: Array.isArray(p.historyJson) && p.historyJson.length ? p.historyJson : [p.revisionJson],
      metadata: p.metadataJson,
    }));

  const mergedParcels = mergeById(currentParcels, dbParcels, workspaceId);

  const dbProperties: PropertyRecord[] = (b.properties ?? [])
    .map((row) => row.payloadJson)
    .filter((pr): pr is PropertyRecord => Boolean(pr && pr.id));

  const dbMapLayers: MapLayerRecord[] = (b.mapLayers ?? []).map((l) => ({
    id: String(l.id),
    workspaceId: String(l.workspaceId ?? workspaceId),
    name: String(l.name ?? 'Layer'),
    layerType: (l.layerType as MapLayerRecord['layerType']) ?? 'geojson',
    sourceUrl: typeof l.sourceUrl === 'string' ? l.sourceUrl : '',
    geojson: l.geojsonJson as MapLayerRecord['geojson'],
    visible: Boolean(l.visible),
    opacity: Number(l.opacity ?? 0.75),
    color: String(l.color ?? '#0284c7'),
    offlineCachedTiles: Number(l.offlineCachedTiles ?? 0),
    bounds: l.boundsJson as MapLayerRecord['bounds'],
    createdAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  }));

  const dbProjects: SurveyProjectRecord[] = (b.projects ?? []).map((pr) => ({
    id: String(pr.id),
    workspaceId: String(pr.workspaceId ?? workspaceId),
    code: String(pr.code ?? ''),
    title: String(pr.title ?? ''),
    clientId: String(pr.clientId ?? ''),
    propertyId: String(pr.propertyId ?? ''),
    status: (pr.status as SurveyProjectRecord['status']) ?? 'planning',
    leadSurveyor: String(pr.leadSurveyor ?? ''),
    dueDate: String(pr.dueDate ?? ''),
    budgetUsd: Number(pr.budgetUsd ?? 0),
    tasks: Array.isArray(pr.tasksJson) ? (pr.tasksJson as SurveyProjectRecord['tasks']) : [],
  }));

  const dbShareGrants: ShareGrantRecord[] = (b.shareGrants ?? []).map((g) => ({
    id: String(g.id),
    workspaceId: String(g.workspaceId ?? workspaceId),
    clientId: String(g.clientId ?? ''),
    clientName: String(g.clientName ?? ''),
    parcelId: String(g.parcelId ?? ''),
    revisionId: String(g.revisionId ?? ''),
    parcelAlias: String(g.parcelAlias ?? ''),
    scope: (g.scope as ShareGrantRecord['scope']) ?? 'view_and_download',
    status: (g.status as ShareGrantRecord['status']) ?? 'active',
    grantedBy: String(g.grantedBy ?? ''),
    grantedAtUtc: String(g.grantedAt ?? now),
    revokedAtUtc: typeof g.revokedAt === 'string' ? g.revokedAt : undefined,
    expiresAtUtc: String(g.expiresAt ?? now),
    clientComments: Array.isArray(g.clientCommentsJson)
      ? (g.clientCommentsJson as ShareGrantRecord['clientComments'])
      : [],
  }));

  const dbQaReviews: QualityReviewRecord[] = (b.qualityReviews ?? []).map((q) => ({
    id: String(q.id),
    workspaceId: String(q.workspaceId ?? workspaceId),
    parcelId: String(q.parcelId ?? ''),
    revisionId: String(q.revisionId ?? ''),
    parcelAlias: String(q.parcelAlias ?? ''),
    status: (q.status as QualityReviewRecord['status']) ?? 'approved',
    automatedChecksPassed: Boolean(q.automatedChecksPassed),
    findings: Array.isArray(q.findingsJson) ? (q.findingsJson as string[]) : [],
    reviewerName: String(q.reviewerName ?? ''),
    reviewerRole: (q.reviewerRole as QualityReviewRecord['reviewerRole']) ?? 'qa_reviewer',
    reviewedAtUtc: String(q.reviewedAt ?? now),
    notes: String(q.notes ?? ''),
    overrideReason: typeof q.overrideReason === 'string' ? q.overrideReason : undefined,
  }));

  // Also hydrate workspace-scoped jobs & invoices into saasStore
  if (b.jobs && b.jobs.length > 0) {
    const incomingJobs: SurveyJobCard[] = b.jobs.map((j) => ({
      id: String(j.id),
      workspaceId,
      jobCode: String(j.jobCode ?? ''),
      title: String(j.title ?? ''),
      clientId: typeof j.clientId === 'string' ? j.clientId : undefined,
      projectId: typeof j.projectId === 'string' ? j.projectId : undefined,
      clientName: String(j.clientName ?? ''),
      clientContact: String(j.clientContact ?? ''),
      serviceType: (j.serviceType as SurveyJobCard['serviceType']) ?? 'plot-boundary',
      parcelId: typeof j.parcelId === 'string' ? j.parcelId : null,
      parcelAlias: String(j.parcelAlias ?? ''),
      location: String(j.location ?? ''),
      estimatedAreaM2: Number(j.estimatedAreaM2 ?? 0),
      targetLotCount: Number(j.targetLotCount ?? 1),
      surveyorLead: String(j.surveyorLead ?? ''),
      equipmentKit:
        (j.equipmentKit as SurveyJobCard['equipmentKit']) || 'RTK Dual-Freq GNSS',
      scheduledDate: String(j.scheduledDate ?? ''),
      dueDate: String(j.dueDate ?? ''),
      status: (j.status as SurveyJobCard['status']) ?? 'intake',
      priority: (j.priority as SurveyJobCard['priority']) ?? 'standard',
      checklist: Array.isArray(j.checklistJson) ? (j.checklistJson as SurveyJobCard['checklist']) : [],
      notes: String(j.notes ?? ''),
      createdAt: String(j.createdAt ?? now),
    }));
    saveJobs(mergeById(loadJobs(workspaceId), incomingJobs, workspaceId), workspaceId);
  }

  if (b.invoices && b.invoices.length > 0) {
    const incomingInvoices: SurveyInvoice[] = b.invoices.map((inv) => ({
      id: String(inv.id),
      workspaceId,
      invoiceNumber: String(inv.invoiceNumber ?? ''),
      jobId: typeof inv.jobId === 'string' ? inv.jobId : null,
      jobCode: String(inv.jobCode ?? ''),
      clientId: typeof inv.clientId === 'string' ? inv.clientId : undefined,
      clientName: String(inv.clientName ?? ''),
      clientEmail: String(inv.clientEmail ?? ''),
      currency: (inv.currency as SurveyInvoice['currency']) || 'USD',
      issuedDate: String(inv.issuedDate ?? ''),
      dueDate: String(inv.dueDate ?? ''),
      status: (inv.status as SurveyInvoice['status']) ?? 'draft',
      items: Array.isArray(inv.itemsJson) ? (inv.itemsJson as SurveyInvoice['items']) : [],
      payments: Array.isArray(inv.paymentsJson) ? (inv.paymentsJson as SurveyInvoice['payments']) : [],
      subtotal: Number(inv.subtotal ?? 0),
      taxRatePct: Number(inv.taxRatePct ?? 0),
      taxAmount: Number(inv.taxAmount ?? 0),
      grandTotal: Number(inv.grandTotal ?? 0),
      amountPaid: Number(inv.amountPaid ?? 0),
      paidAt: typeof inv.paidAt === 'string' ? inv.paidAt : null,
      notes: String(inv.notes ?? ''),
    }));
    saveInvoices(mergeById(loadInvoices(workspaceId), incomingInvoices, workspaceId), workspaceId);
  }

  const dbSurveys: SurveyRecord[] = (b.surveys ?? []).map((s) => ({
    id: String(s.id),
    workspaceId: String(s.workspaceId ?? workspaceId),
    experience: s.experience === 'personal' ? 'personal' : 'professional',
    projectId: typeof s.projectId === 'string' ? s.projectId : null,
    clientId: typeof s.clientId === 'string' ? s.clientId : null,
    parcelId: typeof s.parcelId === 'string' ? s.parcelId : null,
    parcelRevisionId: typeof s.parcelRevisionId === 'string' ? s.parcelRevisionId : null,
    jobId: typeof s.jobId === 'string' ? s.jobId : null,
    title: String(s.title ?? 'Untitled Survey'),
    type: (s.type as SurveyRecord['type']) ?? 'boundary',
    status: (s.status as SurveyRecord['status']) ?? 'draft',
    assigneeName: String(s.assigneeName ?? ''),
    assigneeEmail: typeof s.assigneeEmail === 'string' ? s.assigneeEmail : undefined,
    crs: String(s.crs ?? 'EPSG:4326'),
    method: (s.method as SurveyRecord['method']) ?? 'gps',
    currentRevisionId: String(s.currentRevisionId ?? `${String(s.id)}-r1`),
    revisions: Array.isArray(s.revisionsJson)
      ? (s.revisionsJson as SurveyRecord['revisions'])
      : [],
    syncState: (s.syncState as SurveyRecord['syncState']) ?? 'synced',
    notes: typeof s.notes === 'string' ? s.notes : '',
    createdAtUtc: String(s.createdAt ?? now),
    updatedAtUtc: String(s.updatedAt ?? now),
  }));

  const dbDeliverables: DeliverableRecord[] = (b.deliverables ?? []).map((d) => ({
    id: String(d.id),
    workspaceId: String(d.workspaceId ?? workspaceId),
    surveyId: String(d.surveyId ?? ''),
    surveyRevisionId: String(d.surveyRevisionId ?? ''),
    projectId: typeof d.projectId === 'string' ? d.projectId : null,
    clientId: typeof d.clientId === 'string' ? d.clientId : null,
    parcelId: typeof d.parcelId === 'string' ? d.parcelId : null,
    title: String(d.title ?? 'Deliverable'),
    format: (d.format as DeliverableRecord['format']) ?? 'deed_plan_pdf',
    fileVersion: Number(d.fileVersion ?? 1),
    status: (d.status as DeliverableRecord['status']) ?? 'ready',
    watermarked: Boolean(d.watermarked),
    generatedBy: String(d.generatedBy ?? ''),
    generatedAtUtc: String(d.generatedAt ?? now),
    checksumSha256: typeof d.checksumSha256 === 'string' ? d.checksumSha256 : undefined,
  }));

  const platformPatch: Partial<PlatformState> = {
    lastCloudSyncUtc: now,
    members: mergeById(currentPlatform.members, b.members ?? [], workspaceId),
    surveyPoints: mergeById(currentPlatform.surveyPoints, b.surveyPoints ?? [], workspaceId),
    mapLayers: mergeById(currentPlatform.mapLayers, dbMapLayers, workspaceId),
    properties: mergeById(currentPlatform.properties, dbProperties, workspaceId),
    workspaceDocuments: mergeById(currentPlatform.workspaceDocuments, b.documents ?? [], workspaceId),
    clients: mergeById(currentPlatform.clients, b.clients ?? [], workspaceId),
    projects: mergeById(currentPlatform.projects, dbProjects, workspaceId),
    surveys: mergeById(currentPlatform.surveys ?? [], dbSurveys, workspaceId),
    deliverables: mergeById(currentPlatform.deliverables ?? [], dbDeliverables, workspaceId),
    shareGrants: mergeById(currentPlatform.shareGrants, dbShareGrants, workspaceId),
    qualityReviews: mergeById(currentPlatform.qualityReviews, dbQaReviews, workspaceId),
  };

  return {
    persisted: true,
    syncedAtUtc: now,
    pulledParcels: mergedParcels,
    platformPatch,
    message: `Pulled PostgreSQL snapshot (${dbParcels.length} parcel(s), ${dbProperties.length} title(s), ${dbProjects.length} project(s)).`,
  };
}
