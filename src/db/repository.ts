import { and, desc, eq } from 'drizzle-orm';
import { db, isPostgresConfigured } from './index.ts';
import {
  assertVertexLocksPreserved,
  type PersistedVertexLockMeta,
} from '../engine/boundaryEditor.ts';
import { normalizeGeometryToParts } from '../engine/surveyEngine.ts';
import type { ParcelGeometry } from '../types/parcel.ts';
import {
  apiTokens,
  auditLogs,
  cataloguePackages,
  clients,
  deliverableArtifacts,
  deliverables,
  developerApps,
  documents,
  evidenceBlobs,
  invoices,
  jobs,
  mapLayers,
  parcels,
  priceVersions,
  projects,
  properties,
  qualityReviews,
  shareGrants,
  subscriptionEvents,
  surveyPoints,
  surveys,
  syncOperationLogs,
  users,
  webhookDeliveries,
  webhookSubscriptions,
  workspaceMembers,
  workspaces,
} from './schema.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`[Markstone DB] ${context}:`, error);
  throw new Error('Database operation failed. Please try again later.', { cause: error });
}

export async function upsertUserAccount(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? '',
        photoUrl: params.photoUrl ?? '',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName ?? '',
          photoUrl: params.photoUrl ?? '',
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertUserAccount', error);
  }
}

export async function ensureWorkspaceExists(ws: {
  id: string;
  slug: string;
  name: string;
  experience?: string;
  tier?: string;
  country?: string;
  defaultUnit?: string;
  currency?: string;
  licenseNumber?: string;
  sealText?: string;
  letterheadAddress?: string;
  taxRatePct?: number;
  seatLimit?: number;
  status?: string;
  ownerUid?: string;
  settingsJson?: Record<string, unknown>;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(workspaces)
      .values({
        id: ws.id,
        slug: ws.slug,
        name: ws.name,
        experience:
          ws.experience ??
          (ws.tier === 'personal' || ws.id === 'ws-personal' ? 'personal' : 'professional'),
        tier: ws.tier ?? (ws.id === 'ws-personal' ? 'personal' : 'business'),
        country: ws.country ?? 'Uganda',
        defaultUnit: ws.defaultUnit ?? 'acres',
        currency: ws.currency ?? 'USD',
        licenseNumber: ws.licenseNumber ?? '',
        sealText: ws.sealText ?? '',
        letterheadAddress: ws.letterheadAddress ?? '',
        taxRatePct: ws.taxRatePct ?? 18,
        seatLimit: ws.seatLimit ?? 10,
        status: ws.status ?? 'active',
        ownerUid: ws.ownerUid ?? '',
        settingsJson: ws.settingsJson ?? {},
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: workspaces.id,
        set: {
          name: ws.name,
          experience:
            ws.experience ??
            (ws.tier === 'personal' || ws.id === 'ws-personal' ? 'personal' : 'professional'),
          tier: ws.tier ?? (ws.id === 'ws-personal' ? 'personal' : 'business'),
          country: ws.country ?? 'Uganda',
          defaultUnit: ws.defaultUnit ?? 'acres',
          currency: ws.currency ?? 'USD',
          licenseNumber: ws.licenseNumber ?? '',
          sealText: ws.sealText ?? '',
          letterheadAddress: ws.letterheadAddress ?? '',
          taxRatePct: ws.taxRatePct ?? 18,
          seatLimit: ws.seatLimit ?? 10,
          status: ws.status ?? 'active',
          settingsJson: ws.settingsJson ?? {},
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('ensureWorkspaceExists', error);
  }
}

export async function listWorkspacesDb() {
  if (!isPostgresConfigured()) return [];
  try {
    return await db.select().from(workspaces).orderBy(workspaces.name);
  } catch (error) {
    wrapDbError('listWorkspacesDb', error);
  }
}

export async function getWorkspaceByIdDb(workspaceId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getWorkspaceByIdDb', error);
  }
}

export async function getProjectByIdDb(workspaceId: string, projectId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(projects)
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getProjectByIdDb', error);
  }
}

export async function getClientByIdDb(workspaceId: string, clientId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(clients)
      .where(and(eq(clients.workspaceId, workspaceId), eq(clients.id, clientId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getClientByIdDb', error);
  }
}

export async function appendAuditLogDb(entry: {
  id: string;
  workspaceId: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  timestamp: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    await ensureWorkspaceExists({
      id: entry.workspaceId,
      slug: entry.workspaceId,
      name: entry.workspaceId,
    }).catch(() => null);
    const [row] = await db
      .insert(auditLogs)
      .values(entry)
      .onConflictDoNothing()
      .returning();
    return row ?? entry;
  } catch (error) {
    console.error('[Markstone DB] appendAuditLogDb error:', error);
    return null;
  }
}

export async function listAuditLogsDb(workspaceId?: string, limitCount = 100) {
  if (!isPostgresConfigured()) return [];
  try {
    const query = workspaceId
      ? db
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.workspaceId, workspaceId))
          .orderBy(desc(auditLogs.timestamp))
          .limit(limitCount)
      : db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp)).limit(limitCount);
    return await query;
  } catch (error) {
    wrapDbError('listAuditLogsDb', error);
  }
}

export async function upsertParcelDb(record: {
  id: string;
  workspaceId: string;
  origin: string;
  sourceLabel: string;
  alias: string;
  currentRevisionId: string;
  revisionJson: unknown;
  historyJson: unknown;
  metadataJson: unknown;
  updatedBy: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(parcels)
      .values({
        ...record,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: parcels.id,
        set: {
          alias: record.alias,
          origin: record.origin,
          sourceLabel: record.sourceLabel,
          currentRevisionId: record.currentRevisionId,
          revisionJson: record.revisionJson,
          historyJson: record.historyJson,
          metadataJson: record.metadataJson,
          deletedAt: null,
          updatedBy: record.updatedBy,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertParcelDb', error);
  }
}

export async function listParcelsDb(workspaceId: string) {
  if (!isPostgresConfigured()) return [];
  try {
    return await db
      .select()
      .from(parcels)
      .where(eq(parcels.workspaceId, workspaceId))
      .orderBy(desc(parcels.updatedAt));
  } catch (error) {
    wrapDbError('listParcelsDb', error);
  }
}

export async function getParcelDb(workspaceId: string, parcelId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(parcels)
      .where(and(eq(parcels.workspaceId, workspaceId), eq(parcels.id, parcelId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getParcelDb', error);
  }
}

export async function saveApiTokenDb(token: {
  id: string;
  workspaceId: string;
  label: string;
  prefix: string;
  tokenHash: string;
  scopesJson: string[];
  createdBy: string;
  createdAt: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db.insert(apiTokens).values(token).returning();
    return row;
  } catch (error) {
    wrapDbError('saveApiTokenDb', error);
  }
}

export async function listApiTokensDb(workspaceId: string) {
  if (!isPostgresConfigured()) return [];
  try {
    return await db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.workspaceId, workspaceId))
      .orderBy(desc(apiTokens.createdAt));
  } catch (error) {
    wrapDbError('listApiTokensDb', error);
  }
}

export async function findApiTokenByHashDb(tokenHash: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.tokenHash, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('findApiTokenByHashDb', error);
  }
}

export async function revokeApiTokenDb(workspaceId: string, tokenId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .update(apiTokens)
      .set({ revokedAt: new Date().toISOString() })
      .where(and(eq(apiTokens.workspaceId, workspaceId), eq(apiTokens.id, tokenId)))
      .returning();
    return row ?? null;
  } catch (error) {
    wrapDbError('revokeApiTokenDb', error);
  }
}

export async function listWebhookSubscriptionsDb(workspaceId: string) {
  if (!isPostgresConfigured()) return [];
  try {
    return await db
      .select()
      .from(webhookSubscriptions)
      .where(eq(webhookSubscriptions.workspaceId, workspaceId))
      .orderBy(desc(webhookSubscriptions.createdAt));
  } catch (error) {
    wrapDbError('listWebhookSubscriptionsDb', error);
  }
}

export async function upsertWebhookSubscriptionDb(sub: {
  id: string;
  workspaceId: string;
  url: string;
  eventsJson: string[];
  secretHash: string;
  secretPreview: string;
  active: boolean;
  createdAt: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(webhookSubscriptions)
      .values(sub)
      .onConflictDoUpdate({
        target: webhookSubscriptions.id,
        set: {
          url: sub.url,
          eventsJson: sub.eventsJson,
          secretHash: sub.secretHash,
          secretPreview: sub.secretPreview,
          active: sub.active,
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertWebhookSubscriptionDb', error);
  }
}

export async function deleteWebhookSubscriptionDb(workspaceId: string, id: string) {
  if (!isPostgresConfigured()) return false;
  try {
    const rows = await db
      .delete(webhookSubscriptions)
      .where(and(eq(webhookSubscriptions.workspaceId, workspaceId), eq(webhookSubscriptions.id, id)))
      .returning();
    return rows.length > 0;
  } catch (error) {
    wrapDbError('deleteWebhookSubscriptionDb', error);
  }
}

export async function saveWebhookDeliveryDb(delivery: {
  id: string;
  workspaceId: string;
  subscriptionId: string;
  event: string;
  targetUrl: string;
  status: string;
  httpStatus: number | null;
  signature: string;
  attempts: number;
  payloadJson: unknown;
  timestamp: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(webhookDeliveries)
      .values(delivery)
      .onConflictDoNothing()
      .returning();
    return row ?? delivery;
  } catch (error) {
    wrapDbError('saveWebhookDeliveryDb', error);
  }
}

export async function listWebhookDeliveriesDb(workspaceId: string, limitCount = 50) {
  if (!isPostgresConfigured()) return [];
  try {
    return await db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.workspaceId, workspaceId))
      .orderBy(desc(webhookDeliveries.timestamp))
      .limit(limitCount);
  } catch (error) {
    wrapDbError('listWebhookDeliveriesDb', error);
  }
}

export async function loadWorkspaceBundleDb(workspaceId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const [
      wsRows,
      memberRows,
      parcelRows,
      pointRows,
      layerRows,
      propertyRows,
      docRows,
      clientRows,
      projectRows,
      surveyRows,
      deliverableRows,
      grantRows,
      qaRows,
      jobRows,
      invoiceRows,
      auditRows,
    ] = await Promise.all([
      db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1),
      db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspaceId)),
      db.select().from(parcels).where(eq(parcels.workspaceId, workspaceId)),
      db.select().from(surveyPoints).where(eq(surveyPoints.workspaceId, workspaceId)),
      db.select().from(mapLayers).where(eq(mapLayers.workspaceId, workspaceId)),
      db.select().from(properties).where(eq(properties.workspaceId, workspaceId)),
      db.select().from(documents).where(eq(documents.workspaceId, workspaceId)),
      db.select().from(clients).where(eq(clients.workspaceId, workspaceId)),
      db.select().from(projects).where(eq(projects.workspaceId, workspaceId)),
      db.select().from(surveys).where(eq(surveys.workspaceId, workspaceId)),
      db.select().from(deliverables).where(eq(deliverables.workspaceId, workspaceId)),
      db.select().from(shareGrants).where(eq(shareGrants.workspaceId, workspaceId)),
      db.select().from(qualityReviews).where(eq(qualityReviews.workspaceId, workspaceId)),
      db.select().from(jobs).where(eq(jobs.workspaceId, workspaceId)),
      db.select().from(invoices).where(eq(invoices.workspaceId, workspaceId)),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.workspaceId, workspaceId))
        .orderBy(desc(auditLogs.timestamp))
        .limit(100),
    ]);

    return {
      workspace: wsRows[0] ?? null,
      members: memberRows,
      parcels: parcelRows,
      surveyPoints: pointRows,
      mapLayers: layerRows,
      properties: propertyRows,
      documents: docRows,
      clients: clientRows,
      projects: projectRows,
      surveys: surveyRows,
      deliverables: deliverableRows,
      shareGrants: grantRows,
      qualityReviews: qaRows,
      jobs: jobRows,
      invoices: invoiceRows,
      auditLogs: auditRows,
    };
  } catch (error) {
    wrapDbError('loadWorkspaceBundleDb', error);
  }
}

export async function listSurveysDb(workspaceId: string) {
  if (!isPostgresConfigured()) return [];
  try {
    return await db
      .select()
      .from(surveys)
      .where(eq(surveys.workspaceId, workspaceId))
      .orderBy(desc(surveys.updatedAt));
  } catch (error) {
    wrapDbError('listSurveysDb', error);
  }
}

export async function getSurveyByIdDb(workspaceId: string, surveyId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(surveys)
      .where(and(eq(surveys.workspaceId, workspaceId), eq(surveys.id, surveyId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getSurveyByIdDb', error);
  }
}

export async function upsertSurveyDb(rec: {
  id: string;
  workspaceId: string;
  experience: string;
  projectId?: string | null;
  clientId?: string | null;
  parcelId?: string | null;
  parcelRevisionId?: string | null;
  jobId?: string | null;
  title: string;
  type: string;
  status: string;
  assigneeMemberId?: string | null;
  assignmentId?: string | null;
  assigneeName: string;
  assigneeEmail?: string;
  crs: string;
  method: string;
  currentRevisionId: string;
  revisionsJson: unknown;
  syncState: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(surveys)
      .values({
        ...rec,
        projectId: rec.projectId ?? null,
        clientId: rec.clientId ?? null,
        parcelId: rec.parcelId ?? null,
        parcelRevisionId: rec.parcelRevisionId ?? null,
        jobId: rec.jobId ?? null,
        assigneeMemberId: rec.assigneeMemberId ?? null,
        assignmentId: rec.assignmentId ?? null,
        assigneeEmail: rec.assigneeEmail ?? '',
        notes: rec.notes ?? '',
      })
      .onConflictDoUpdate({
        target: surveys.id,
        set: {
          projectId: rec.projectId ?? null,
          clientId: rec.clientId ?? null,
          parcelId: rec.parcelId ?? null,
          parcelRevisionId: rec.parcelRevisionId ?? null,
          title: rec.title,
          type: rec.type,
          status: rec.status,
          assigneeMemberId: rec.assigneeMemberId ?? null,
          assignmentId: rec.assignmentId ?? null,
          assigneeName: rec.assigneeName,
          assigneeEmail: rec.assigneeEmail ?? '',
          crs: rec.crs,
          method: rec.method,
          currentRevisionId: rec.currentRevisionId,
          revisionsJson: rec.revisionsJson,
          syncState: rec.syncState,
          notes: rec.notes ?? '',
          updatedAt: rec.updatedAt,
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertSurveyDb', error);
  }
}

export async function upsertDeliverableDb(rec: {
  id: string;
  workspaceId: string;
  surveyId: string;
  surveyRevisionId: string;
  projectId?: string | null;
  clientId?: string | null;
  parcelId?: string | null;
  title: string;
  format: string;
  fileVersion: number;
  status: string;
  watermarked: boolean;
  generatedBy: string;
  generatedAt: string;
  checksumSha256?: string;
  byteLength?: number;
  generatorVersion?: string;
  blobRef?: string;
  fileName?: string;
  mimeType?: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(deliverables)
      .values({
        ...rec,
        projectId: rec.projectId ?? null,
        clientId: rec.clientId ?? null,
        parcelId: rec.parcelId ?? null,
        checksumSha256: rec.checksumSha256 ?? '',
        byteLength: rec.byteLength ?? 0,
        generatorVersion: rec.generatorVersion ?? 'markstone-deliverables-v2.0',
        blobRef: rec.blobRef ?? '',
        fileName: rec.fileName ?? '',
        mimeType: rec.mimeType ?? '',
      })
      .onConflictDoUpdate({
        target: deliverables.id,
        set: {
          status: rec.status,
          watermarked: rec.watermarked,
          fileVersion: rec.fileVersion,
          checksumSha256: rec.checksumSha256 ?? '',
          byteLength: rec.byteLength ?? 0,
          generatorVersion: rec.generatorVersion ?? 'markstone-deliverables-v2.0',
          blobRef: rec.blobRef ?? '',
          fileName: rec.fileName ?? '',
          mimeType: rec.mimeType ?? '',
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertDeliverableDb', error);
  }
}

export async function saveEvidenceBlobDb(rec: {
  id: string;
  workspaceId: string;
  documentId: string;
  surveyId?: string | null;
  surveyRevisionId?: string | null;
  fileName: string;
  mimeType: string;
  byteLength: number;
  sha256: string;
  contentBase64: string;
  uploadedBy: string;
  uploadedAt: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(evidenceBlobs)
      .values({
        ...rec,
        surveyId: rec.surveyId ?? null,
        surveyRevisionId: rec.surveyRevisionId ?? null,
      })
      .onConflictDoUpdate({
        target: evidenceBlobs.id,
        set: {
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          byteLength: rec.byteLength,
          sha256: rec.sha256,
          contentBase64: rec.contentBase64,
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('saveEvidenceBlobDb', error);
  }
}

export async function getEvidenceBlobDb(workspaceId: string, blobId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(evidenceBlobs)
      .where(and(eq(evidenceBlobs.workspaceId, workspaceId), eq(evidenceBlobs.id, blobId)))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getEvidenceBlobDb', error);
  }
}

export async function saveDeliverableArtifactDb(rec: {
  deliverableId: string;
  workspaceId: string;
  fileName: string;
  mimeType: string;
  byteLength: number;
  sha256: string;
  contentBase64: string;
  createdAt: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(deliverableArtifacts)
      .values(rec)
      .onConflictDoUpdate({
        target: deliverableArtifacts.deliverableId,
        set: {
          fileName: rec.fileName,
          mimeType: rec.mimeType,
          byteLength: rec.byteLength,
          sha256: rec.sha256,
          contentBase64: rec.contentBase64,
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('saveDeliverableArtifactDb', error);
  }
}

export async function getDeliverableArtifactDb(workspaceId: string, deliverableId: string) {
  if (!isPostgresConfigured()) return null;
  try {
    const rows = await db
      .select()
      .from(deliverableArtifacts)
      .where(
        and(
          eq(deliverableArtifacts.workspaceId, workspaceId),
          eq(deliverableArtifacts.deliverableId, deliverableId)
        )
      )
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    wrapDbError('getDeliverableArtifactDb', error);
  }
}

export async function listDeveloperAppsDb(workspaceId: string) {
  if (!isPostgresConfigured()) return [];
  try {
    return await db
      .select()
      .from(developerApps)
      .where(eq(developerApps.workspaceId, workspaceId))
      .orderBy(desc(developerApps.updatedAt));
  } catch (error) {
    wrapDbError('listDeveloperAppsDb', error);
  }
}

export async function upsertDeveloperAppDb(rec: {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  environment: string;
  scopesJson: string[];
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(developerApps)
      .values(rec)
      .onConflictDoUpdate({
        target: developerApps.id,
        set: {
          name: rec.name,
          description: rec.description,
          environment: rec.environment,
          scopesJson: rec.scopesJson,
          status: rec.status,
          updatedAt: rec.updatedAt,
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertDeveloperAppDb', error);
  }
}

export async function deleteDeveloperAppDb(workspaceId: string, appId: string) {
  if (!isPostgresConfigured()) return false;
  try {
    const rows = await db
      .delete(developerApps)
      .where(and(eq(developerApps.workspaceId, workspaceId), eq(developerApps.id, appId)))
      .returning();
    return rows.length > 0;
  } catch (error) {
    wrapDbError('deleteDeveloperAppDb', error);
  }
}

export async function listCataloguePackagesDb() {
  if (!isPostgresConfigured()) return [];
  try {
    return await db.select().from(cataloguePackages);
  } catch (error) {
    wrapDbError('listCataloguePackagesDb', error);
  }
}

export async function listPriceVersionsDb() {
  if (!isPostgresConfigured()) return [];
  try {
    return await db.select().from(priceVersions).orderBy(desc(priceVersions.createdAt));
  } catch (error) {
    wrapDbError('listPriceVersionsDb', error);
  }
}

export async function upsertPriceVersionDb(rec: {
  id: string;
  packageCode: string;
  versionNumber: number;
  currency: string;
  minorUnitExponent: number;
  monthlyMinorUnits: number;
  annualTotalMinorUnits: number;
  status: string;
  effectiveFromUtc: string;
  effectiveToUtc?: string | null;
  taxDisplayMode: string;
  approvedBy?: string | null;
  approvedAtUtc?: string | null;
  notes?: string;
  createdAt: string;
}) {
  if (!isPostgresConfigured()) return null;
  try {
    const [row] = await db
      .insert(priceVersions)
      .values({
        ...rec,
        effectiveToUtc: rec.effectiveToUtc ?? null,
        approvedBy: rec.approvedBy ?? null,
        approvedAtUtc: rec.approvedAtUtc ?? null,
        notes: rec.notes ?? '',
      })
      .onConflictDoUpdate({
        target: priceVersions.id,
        set: {
          status: rec.status,
          effectiveFromUtc: rec.effectiveFromUtc,
          effectiveToUtc: rec.effectiveToUtc ?? null,
          approvedBy: rec.approvedBy ?? null,
          approvedAtUtc: rec.approvedAtUtc ?? null,
          notes: rec.notes ?? '',
        },
      })
      .returning();
    return row;
  } catch (error) {
    wrapDbError('upsertPriceVersionDb', error);
  }
}

export async function recordSubscriptionEventIdempotentDb(rec: {
  id: string;
  eventId: string;
  workspaceId: string;
  provider: string;
  eventType: string;
  payloadJson: unknown;
  processedAt: string;
}): Promise<{ duplicate: boolean }> {
  if (!isPostgresConfigured()) return { duplicate: false };
  try {
    const inserted = await db
      .insert(subscriptionEvents)
      .values(rec)
      .onConflictDoNothing({ target: subscriptionEvents.eventId })
      .returning();
    return { duplicate: inserted.length === 0 };
  } catch (error) {
    wrapDbError('recordSubscriptionEventIdempotentDb', error);
  }
}

export interface WorkspaceSyncPushPayload {
  workspace: {
    id: string;
    slug: string;
    name: string;
    experience?: string;
    tier: string;
    country: string;
    defaultUnit: string;
    currency?: string;
    licenseNumber?: string;
    sealText?: string;
    letterheadAddress?: string;
    taxRatePct?: number;
    seatLimit?: number;
    status: string;
    settingsJson?: Record<string, unknown>;
  };
  members?: Array<{
    id: string;
    email: string;
    fullName: string;
    role: string;
    licenseNumber?: string;
    department?: string;
    status: string;
    developerAccess?: boolean;
    invitedBy?: string;
  }>;
  parcels?: Array<{
    id: string;
    origin: string;
    sourceLabel: string;
    alias: string;
    currentRevisionId: string;
    baseRevisionId?: string | null;
    revisionJson: unknown;
    historyJson: unknown;
    metadataJson: unknown;
  }>;
  surveyPoints?: Array<{
    id: string;
    parcelId?: string;
    surveyId?: string | null;
    surveyRevisionId?: string | null;
    sharedReference?: boolean;
    code: string;
    name: string;
    pointType: string;
    monumentType: string;
    lon: number;
    lat: number;
    elevationM?: number | null;
    accuracyM?: number | null;
    status: string;
    notes?: string;
    photoRef?: string;
    observedAt: string;
  }>;
  mapLayers?: Array<{
    id: string;
    name: string;
    layerType: string;
    sourceUrl?: string;
    geojsonJson?: unknown;
    visible: boolean;
    opacity: number;
    color: string;
    offlineCachedTiles?: number;
    boundsJson?: unknown;
  }>;
  properties?: Array<{
    id: string;
    title: string;
    tenureType: string;
    registryReference?: string;
    ownerClaimant?: string;
    verificationStatus?: string;
    payloadJson: unknown;
  }>;
  documents?: Array<{
    id: string;
    entityType: string;
    entityId: string;
    category: string;
    title: string;
    referenceNumber?: string;
    issuingAuthority?: string;
    issueDate?: string;
    expiryDate?: string;
    verificationStatus?: string;
    fileName?: string;
    mimeType?: string;
    fileSizeBytes?: number;
    sha256?: string;
    blobKey?: string;
    notes?: string;
    uploadedBy?: string;
    uploadedAt: string;
  }>;
  clients?: Array<{
    id: string;
    name: string;
    contactEmail: string;
    phone?: string;
    organisationType: string;
    portalAccessEnabled: boolean;
    createdAt: string;
  }>;
  projects?: Array<{
    id: string;
    code: string;
    title: string;
    clientId?: string;
    propertyId?: string;
    linkedParcelIdsJson?: unknown;
    archivedAt?: string | null;
    status: string;
    leadSurveyor?: string;
    dueDate?: string;
    budgetUsd?: number;
    tasksJson: unknown;
  }>;
  surveys?: Array<{
    id: string;
    experience: string;
    projectId?: string | null;
    clientId?: string | null;
    parcelId?: string | null;
    parcelRevisionId?: string | null;
    jobId?: string | null;
    title: string;
    type: string;
    status: string;
    assigneeMemberId?: string | null;
    assignmentId?: string | null;
    assigneeName: string;
    assigneeEmail?: string;
    crs: string;
    method: string;
    currentRevisionId: string;
    revisionsJson: unknown;
    syncState: string;
    notes?: string;
    createdAt: string;
    updatedAt: string;
  }>;
  deliverables?: Array<{
    id: string;
    surveyId: string;
    surveyRevisionId: string;
    projectId?: string | null;
    clientId?: string | null;
    parcelId?: string | null;
    title: string;
    format: string;
    fileVersion: number;
    status: string;
    watermarked: boolean;
    generatedBy: string;
    generatedAt: string;
    checksumSha256?: string;
    byteLength?: number;
    generatorVersion?: string;
    blobRef?: string;
    fileName?: string;
    mimeType?: string;
  }>;
  shareGrants?: Array<{
    id: string;
    clientId: string;
    clientName: string;
    parcelId: string;
    revisionId: string;
    surveyId?: string | null;
    deliverableId?: string | null;
    projectId?: string | null;
    parcelAlias: string;
    scope: string;
    status: string;
    grantedBy: string;
    grantedAt: string;
    revokedAt?: string | null;
    expiresAt: string;
    clientCommentsJson?: unknown;
  }>;
  qualityReviews?: Array<{
    id: string;
    parcelId: string;
    revisionId: string;
    surveyId?: string | null;
    projectId?: string | null;
    parcelAlias: string;
    status: string;
    automatedChecksPassed: boolean;
    findingsJson: unknown;
    reviewerName: string;
    reviewerRole: string;
    reviewedAt: string;
    notes?: string;
    overrideReason?: string | null;
  }>;
  jobs?: Array<{
    id: string;
    jobCode: string;
    title: string;
    clientId?: string;
    projectId?: string;
    clientName: string;
    clientContact?: string;
    serviceType: string;
    parcelId?: string | null;
    parcelAlias?: string;
    location?: string;
    estimatedAreaM2?: number;
    targetLotCount?: number;
    surveyorLead?: string;
    equipmentKit?: string;
    scheduledDate?: string;
    dueDate?: string;
    status: string;
    priority?: string;
    checklistJson: unknown;
    notes?: string;
    createdAt: string;
  }>;
  invoices?: Array<{
    id: string;
    invoiceNumber: string;
    jobId?: string | null;
    jobCode?: string;
    clientId?: string;
    clientName: string;
    clientEmail?: string;
    currency: string;
    issuedDate: string;
    dueDate: string;
    status: string;
    itemsJson: unknown;
    paymentsJson?: unknown;
    subtotal: number;
    taxRatePct: number;
    taxAmount: number;
    grandTotal: number;
    amountPaid?: number;
    paidAt?: string | null;
    notes?: string;
  }>;
  forceOverwriteParcelIds?: string[];
  operations?: Array<{
    operationId: string;
    idempotencyKey: string;
    entityType: 'survey' | 'parcel' | 'point' | 'document';
    entityId: string;
    capturedVersion?: string | null;
  }>;
}

export interface SyncOperationAck {
  operationId: string;
  idempotencyKey: string;
  entityType: 'survey' | 'parcel' | 'point' | 'document';
  entityId: string;
  status: 'synced' | 'conflict' | 'rejected' | 'retryable_error';
  serverVersion?: string | null;
  error?: string | null;
}

export async function syncWorkspaceToDb(
  payload: WorkspaceSyncPushPayload,
  actorUid: string,
  actorEmail: string
) {
  if (!isPostgresConfigured()) {
    return {
      persisted: false,
      conflicts: [],
      operationResults: (payload.operations ?? []).map<SyncOperationAck>((op) => ({
        operationId: op.operationId,
        idempotencyKey: op.idempotencyKey,
        entityType: op.entityType,
        entityId: op.entityId,
        status: 'retryable_error',
        error: 'PostgreSQL is not configured in this runtime.',
      })),
      syncedCounts: {},
    };
  }

  try {
    const wsId = payload.workspace.id;
    await ensureWorkspaceExists({
      ...payload.workspace,
      ownerUid: actorUid,
    });

    const conflicts: Array<{
      parcelId: string;
      parcelAlias: string;
      localRevisionId: string;
      serverRevisionId: string;
      serverRevision: unknown;
      localRevision: unknown;
    }> = [];
    const forceSet = new Set(payload.forceOverwriteParcelIds ?? []);
    let syncedParcels = 0;

    if (payload.parcels?.length) {
      const existingRows = await db
        .select()
        .from(parcels)
        .where(eq(parcels.workspaceId, wsId));
      const existingMap = new Map(existingRows.map((r) => [r.id, r]));

      for (const p of payload.parcels) {
        const existing = existingMap.get(p.id);
        if (
          existing &&
          existing.currentRevisionId !== p.currentRevisionId &&
          p.baseRevisionId !== existing.currentRevisionId &&
          !forceSet.has(p.id)
        ) {
          // Deterministic conflict detection: neither fast-forward nor identical
          conflicts.push({
            parcelId: p.id,
            parcelAlias: p.alias,
            localRevisionId: p.currentRevisionId,
            serverRevisionId: existing.currentRevisionId,
            serverRevision: existing.revisionJson,
            localRevision: p.revisionJson,
          });
          continue;
        }
        if (existing && !forceSet.has(p.id)) {
          const existingMetaObj = (existing.metadataJson ?? {}) as {
            vertexMeta?: PersistedVertexLockMeta[];
          };
          const incomingMetaObj = (p.metadataJson ?? {}) as {
            vertexMeta?: PersistedVertexLockMeta[];
          };
          const existingVertexMeta = Array.isArray(existingMetaObj.vertexMeta)
            ? existingMetaObj.vertexMeta
            : [];
          if (existingVertexMeta.some((m) => m.locked)) {
            const incomingRev = p.revisionJson as { geometry?: ParcelGeometry } | undefined;
            if (incomingRev?.geometry) {
              const lockCheck = assertVertexLocksPreserved({
                existingMeta: existingVertexMeta,
                candidateParts: normalizeGeometryToParts(incomingRev.geometry),
                candidateMeta: Array.isArray(incomingMetaObj.vertexMeta)
                  ? incomingMetaObj.vertexMeta
                  : undefined,
              });
              if (!lockCheck.ok) {
                conflicts.push({
                  parcelId: p.id,
                  parcelAlias: `${p.alias} (${lockCheck.error})`,
                  localRevisionId: p.currentRevisionId,
                  serverRevisionId: existing.currentRevisionId,
                  serverRevision: existing.revisionJson,
                  localRevision: p.revisionJson,
                });
                continue;
              }
            }
          }
        }
        await upsertParcelDb({
          id: p.id,
          workspaceId: wsId,
          origin: p.origin,
          sourceLabel: p.sourceLabel,
          alias: p.alias,
          currentRevisionId: p.currentRevisionId,
          revisionJson: p.revisionJson,
          historyJson: p.historyJson,
          metadataJson: p.metadataJson,
          updatedBy: actorEmail || actorUid,
        });
        syncedParcels++;
      }
    }

    if (payload.members?.length) {
      for (const m of payload.members) {
        await db
          .insert(workspaceMembers)
          .values({
            id: m.id,
            workspaceId: wsId,
            email: m.email,
            fullName: m.fullName,
            role: m.role,
            licenseNumber: m.licenseNumber ?? '',
            department: m.department ?? 'Field Survey',
            status: m.status,
            developerAccess: Boolean(m.developerAccess),
            invitedBy: m.invitedBy ?? actorEmail,
          })
          .onConflictDoUpdate({
            target: workspaceMembers.id,
            set: {
              fullName: m.fullName,
              role: m.role,
              licenseNumber: m.licenseNumber ?? '',
              department: m.department ?? 'Field Survey',
              status: m.status,
              developerAccess: Boolean(m.developerAccess),
            },
          });
      }
    }

    if (payload.surveyPoints?.length) {
      for (const pt of payload.surveyPoints) {
        await db
          .insert(surveyPoints)
          .values({
            id: pt.id,
            workspaceId: wsId,
            parcelId: pt.parcelId ?? '',
            surveyId: pt.surveyId ?? null,
            surveyRevisionId: pt.surveyRevisionId ?? null,
            sharedReference: Boolean(pt.sharedReference),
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
            photoRef: pt.photoRef ?? '',
            observedAt: pt.observedAt,
          })
          .onConflictDoUpdate({
            target: surveyPoints.id,
            set: {
              parcelId: pt.parcelId ?? '',
              surveyId: pt.surveyId ?? null,
              surveyRevisionId: pt.surveyRevisionId ?? null,
              sharedReference: Boolean(pt.sharedReference),
              name: pt.name,
              pointType: pt.pointType,
              monumentType: pt.monumentType,
              lon: pt.lon,
              lat: pt.lat,
              elevationM: pt.elevationM ?? null,
              accuracyM: pt.accuracyM ?? null,
              status: pt.status,
              notes: pt.notes ?? '',
              photoRef: pt.photoRef ?? '',
            },
          });
      }
    }

    if (payload.mapLayers?.length) {
      for (const layer of payload.mapLayers) {
        await db
          .insert(mapLayers)
          .values({
            id: layer.id,
            workspaceId: wsId,
            name: layer.name,
            layerType: layer.layerType,
            sourceUrl: layer.sourceUrl ?? '',
            geojsonJson: layer.geojsonJson ?? null,
            visible: layer.visible,
            opacity: layer.opacity,
            color: layer.color,
            offlineCachedTiles: layer.offlineCachedTiles ?? 0,
            boundsJson: layer.boundsJson ?? null,
          })
          .onConflictDoUpdate({
            target: mapLayers.id,
            set: {
              name: layer.name,
              visible: layer.visible,
              opacity: layer.opacity,
              color: layer.color,
              offlineCachedTiles: layer.offlineCachedTiles ?? 0,
              geojsonJson: layer.geojsonJson ?? null,
            },
          });
      }
    }

    if (payload.properties?.length) {
      for (const prop of payload.properties) {
        await db
          .insert(properties)
          .values({
            id: prop.id,
            workspaceId: wsId,
            title: prop.title,
            tenureType: prop.tenureType,
            registryReference: prop.registryReference ?? '',
            ownerClaimant: prop.ownerClaimant ?? '',
            verificationStatus: prop.verificationStatus ?? 'unverified',
            payloadJson: prop.payloadJson,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: properties.id,
            set: {
              title: prop.title,
              tenureType: prop.tenureType,
              registryReference: prop.registryReference ?? '',
              ownerClaimant: prop.ownerClaimant ?? '',
              verificationStatus: prop.verificationStatus ?? 'unverified',
              payloadJson: prop.payloadJson,
              updatedAt: new Date(),
            },
          });
      }
    }

    if (payload.documents?.length) {
      for (const d of payload.documents) {
        await db
          .insert(documents)
          .values({
            id: d.id,
            workspaceId: wsId,
            entityType: d.entityType,
            entityId: d.entityId,
            category: d.category,
            title: d.title,
            referenceNumber: d.referenceNumber ?? '',
            issuingAuthority: d.issuingAuthority ?? '',
            issueDate: d.issueDate ?? '',
            expiryDate: d.expiryDate ?? '',
            verificationStatus: d.verificationStatus ?? 'uploaded_unverified',
            fileName: d.fileName ?? '',
            mimeType: d.mimeType ?? '',
            fileSizeBytes: d.fileSizeBytes ?? 0,
            sha256: d.sha256 ?? '',
            blobKey: d.blobKey ?? '',
            notes: d.notes ?? '',
            uploadedBy: d.uploadedBy ?? actorEmail,
            uploadedAt: d.uploadedAt,
          })
          .onConflictDoUpdate({
            target: documents.id,
            set: {
              title: d.title,
              verificationStatus: d.verificationStatus ?? 'uploaded_unverified',
              notes: d.notes ?? '',
            },
          });
      }
    }

    if (payload.clients?.length) {
      for (const c of payload.clients) {
        await db
          .insert(clients)
          .values({
            id: c.id,
            workspaceId: wsId,
            name: c.name,
            contactEmail: c.contactEmail,
            phone: c.phone ?? '',
            organisationType: c.organisationType,
            portalAccessEnabled: c.portalAccessEnabled,
            createdAt: c.createdAt,
          })
          .onConflictDoUpdate({
            target: clients.id,
            set: {
              name: c.name,
              contactEmail: c.contactEmail,
              phone: c.phone ?? '',
              organisationType: c.organisationType,
              portalAccessEnabled: c.portalAccessEnabled,
            },
          });
      }
    }

    if (payload.projects?.length) {
      for (const pr of payload.projects) {
        await db
          .insert(projects)
          .values({
            id: pr.id,
            workspaceId: wsId,
            code: pr.code,
            title: pr.title,
            clientId: pr.clientId ?? '',
            propertyId: pr.propertyId ?? '',
            linkedParcelIdsJson: pr.linkedParcelIdsJson ?? [],
            archivedAt: pr.archivedAt ?? null,
            status: pr.status,
            leadSurveyor: pr.leadSurveyor ?? '',
            dueDate: pr.dueDate ?? '',
            budgetUsd: pr.budgetUsd ?? 0,
            tasksJson: pr.tasksJson,
          })
          .onConflictDoUpdate({
            target: projects.id,
            set: {
              title: pr.title,
              clientId: pr.clientId ?? '',
              propertyId: pr.propertyId ?? '',
              linkedParcelIdsJson: pr.linkedParcelIdsJson ?? [],
              archivedAt: pr.archivedAt ?? null,
              status: pr.status,
              leadSurveyor: pr.leadSurveyor ?? '',
              dueDate: pr.dueDate ?? '',
              budgetUsd: pr.budgetUsd ?? 0,
              tasksJson: pr.tasksJson,
            },
          });
      }
    }

    if (payload.shareGrants?.length) {
      for (const g of payload.shareGrants) {
        await db
          .insert(shareGrants)
          .values({
            id: g.id,
            workspaceId: wsId,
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
            grantedAt: g.grantedAt,
            revokedAt: g.revokedAt ?? null,
            expiresAt: g.expiresAt,
            clientCommentsJson: g.clientCommentsJson ?? [],
          })
          .onConflictDoUpdate({
            target: shareGrants.id,
            set: {
              surveyId: g.surveyId ?? null,
              deliverableId: g.deliverableId ?? null,
              projectId: g.projectId ?? null,
              status: g.status,
              scope: g.scope,
              revokedAt: g.revokedAt ?? null,
              expiresAt: g.expiresAt,
              clientCommentsJson: g.clientCommentsJson ?? [],
            },
          });
      }
    }

    if (payload.qualityReviews?.length) {
      for (const q of payload.qualityReviews) {
        await db
          .insert(qualityReviews)
          .values({
            id: q.id,
            workspaceId: wsId,
            parcelId: q.parcelId,
            revisionId: q.revisionId,
            surveyId: q.surveyId ?? null,
            projectId: q.projectId ?? null,
            parcelAlias: q.parcelAlias,
            status: q.status,
            automatedChecksPassed: q.automatedChecksPassed,
            findingsJson: q.findingsJson,
            reviewerName: q.reviewerName,
            reviewerRole: q.reviewerRole,
            reviewedAt: q.reviewedAt,
            notes: q.notes ?? '',
            overrideReason: q.overrideReason ?? null,
          })
          .onConflictDoUpdate({
            target: qualityReviews.id,
            set: {
              surveyId: q.surveyId ?? null,
              projectId: q.projectId ?? null,
              status: q.status,
              notes: q.notes ?? '',
              overrideReason: q.overrideReason ?? null,
              reviewedAt: q.reviewedAt,
            },
          });
      }
    }

    if (payload.jobs?.length) {
      for (const j of payload.jobs) {
        await db
          .insert(jobs)
          .values({
            id: j.id,
            workspaceId: wsId,
            jobCode: j.jobCode,
            title: j.title,
            clientId: j.clientId ?? '',
            projectId: j.projectId ?? '',
            clientName: j.clientName,
            clientContact: j.clientContact ?? '',
            serviceType: j.serviceType,
            parcelId: j.parcelId ?? null,
            parcelAlias: j.parcelAlias ?? '',
            location: j.location ?? '',
            estimatedAreaM2: j.estimatedAreaM2 ?? 0,
            targetLotCount: j.targetLotCount ?? 1,
            surveyorLead: j.surveyorLead ?? '',
            equipmentKit: j.equipmentKit ?? 'RTK Dual-Freq GNSS',
            scheduledDate: j.scheduledDate ?? '',
            dueDate: j.dueDate ?? '',
            status: j.status,
            priority: j.priority ?? 'standard',
            checklistJson: j.checklistJson,
            notes: j.notes ?? '',
            createdAt: j.createdAt,
          })
          .onConflictDoUpdate({
            target: jobs.id,
            set: {
              title: j.title,
              status: j.status,
              priority: j.priority ?? 'standard',
              checklistJson: j.checklistJson,
              notes: j.notes ?? '',
            },
          });
      }
    }

    if (payload.invoices?.length) {
      for (const inv of payload.invoices) {
        await db
          .insert(invoices)
          .values({
            id: inv.id,
            workspaceId: wsId,
            invoiceNumber: inv.invoiceNumber,
            jobId: inv.jobId ?? null,
            jobCode: inv.jobCode ?? '',
            clientId: inv.clientId ?? '',
            clientName: inv.clientName,
            clientEmail: inv.clientEmail ?? '',
            currency: inv.currency,
            issuedDate: inv.issuedDate,
            dueDate: inv.dueDate,
            status: inv.status,
            itemsJson: inv.itemsJson,
            paymentsJson: inv.paymentsJson ?? [],
            subtotal: inv.subtotal,
            taxRatePct: inv.taxRatePct,
            taxAmount: inv.taxAmount,
            grandTotal: inv.grandTotal,
            amountPaid: inv.amountPaid ?? 0,
            paidAt: inv.paidAt ?? null,
            notes: inv.notes ?? '',
          })
          .onConflictDoUpdate({
            target: invoices.id,
            set: {
              status: inv.status,
              itemsJson: inv.itemsJson,
              paymentsJson: inv.paymentsJson ?? [],
              amountPaid: inv.amountPaid ?? 0,
              paidAt: inv.paidAt ?? null,
              notes: inv.notes ?? '',
            },
          });
      }
    }

    const syncedSurveyIds = new Set<string>();
    const syncedSurveyVersions = new Map<string, string>();
    const rejectedSurveyErrors = new Map<string, string>();

    if (payload.surveys?.length) {
      for (const s of payload.surveys) {
        // R06: Enforce professional workspace survey project requirement inside sync too
        const wsExp = payload.workspace.experience === 'personal' ? 'personal' : 'professional';
        if (wsExp === 'professional' && !s.projectId) {
          rejectedSurveyErrors.set(
            s.id,
            'Professional surveys require a valid projectId before syncing.'
          );
          continue;
        }
        await upsertSurveyDb({ ...s, workspaceId: wsId, experience: wsExp });
        syncedSurveyIds.add(s.id);
        syncedSurveyVersions.set(s.id, s.currentRevisionId);
      }
    }

    if (payload.deliverables?.length) {
      for (const d of payload.deliverables) {
        await upsertDeliverableDb({ ...d, workspaceId: wsId });
      }
    }

    // R08: Produce explicit per-operation acknowledgements (never bulk-mark on one boolean)
    const conflictByParcelId = new Map(conflicts.map((c) => [c.parcelId, c]));
    const syncedParcelMap = new Map(
      (payload.parcels ?? [])
        .filter((p) => !conflictByParcelId.has(p.id))
        .map((p) => [p.id, p.currentRevisionId])
    );
    const syncedPointIds = new Set((payload.surveyPoints ?? []).map((pt) => pt.id));
    const syncedDocIds = new Set((payload.documents ?? []).map((d) => d.id));
    const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    const operationResults: SyncOperationAck[] = [];
    for (const op of payload.operations ?? []) {
      let ack: SyncOperationAck;
      if (op.entityType === 'parcel') {
        const conflict = conflictByParcelId.get(op.entityId);
        if (conflict) {
          ack = {
            operationId: op.operationId,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'conflict',
            serverVersion: conflict.serverRevisionId,
            error: `Revision conflict: server holds ${conflict.serverRevisionId}.`,
          };
        } else if (syncedParcelMap.has(op.entityId)) {
          ack = {
            operationId: op.operationId,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'synced',
            serverVersion: syncedParcelMap.get(op.entityId) ?? null,
          };
        } else {
          ack = {
            operationId: op.operationId,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'rejected',
            error: 'Parcel was not present in workspace sync payload.',
          };
        }
      } else if (op.entityType === 'survey') {
        if (rejectedSurveyErrors.has(op.entityId)) {
          ack = {
            operationId: op.operationId,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'rejected',
            error: rejectedSurveyErrors.get(op.entityId) ?? 'Survey rejected by server validation.',
          };
        } else if (syncedSurveyIds.has(op.entityId)) {
          ack = {
            operationId: op.operationId,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'synced',
            serverVersion: syncedSurveyVersions.get(op.entityId) ?? null,
          };
        } else {
          ack = {
            operationId: op.operationId,
            idempotencyKey: op.idempotencyKey,
            entityType: op.entityType,
            entityId: op.entityId,
            status: 'rejected',
            error: 'Survey was not present in workspace sync payload.',
          };
        }
      } else if (op.entityType === 'point') {
        ack = syncedPointIds.has(op.entityId)
          ? {
              operationId: op.operationId,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'synced',
            }
          : {
              operationId: op.operationId,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'rejected',
              error: 'Survey point not found in sync payload.',
            };
      } else {
        ack = syncedDocIds.has(op.entityId)
          ? {
              operationId: op.operationId,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'synced',
            }
          : {
              operationId: op.operationId,
              idempotencyKey: op.idempotencyKey,
              entityType: op.entityType,
              entityId: op.entityId,
              status: 'rejected',
              error: 'Document not found in sync payload.',
            };
      }
      operationResults.push(ack);
      await db
        .insert(syncOperationLogs)
        .values({
          id: `oplog-${op.operationId}-${Date.now().toString(36)}`,
          workspaceId: wsId,
          operationId: op.operationId,
          idempotencyKey: op.idempotencyKey,
          entityType: op.entityType,
          entityId: op.entityId,
          capturedVersion: op.capturedVersion ?? null,
          status: ack.status,
          serverVersion: ack.serverVersion ?? null,
          errorMessage: ack.error ?? null,
          processedAt: nowIso,
        })
        .onConflictDoNothing()
        .catch(() => null);
    }

    return {
      persisted: true,
      conflicts,
      operationResults,
      syncedCounts: {
        parcels: syncedParcels,
        members: payload.members?.length ?? 0,
        surveyPoints: payload.surveyPoints?.length ?? 0,
        mapLayers: payload.mapLayers?.length ?? 0,
        properties: payload.properties?.length ?? 0,
        documents: payload.documents?.length ?? 0,
        clients: payload.clients?.length ?? 0,
        projects: payload.projects?.length ?? 0,
        surveys: syncedSurveyIds.size,
        deliverables: payload.deliverables?.length ?? 0,
        shareGrants: payload.shareGrants?.length ?? 0,
        qualityReviews: payload.qualityReviews?.length ?? 0,
        jobs: payload.jobs?.length ?? 0,
        invoices: payload.invoices?.length ?? 0,
      },
    };
  } catch (error) {
    wrapDbError('syncWorkspaceToDb', error);
  }
}
