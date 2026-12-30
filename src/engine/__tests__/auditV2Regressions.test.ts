import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SYNTHETIC_PARCELS } from '../../data/fixtures';
import {
  applyOperationAcknowledgements,
  buildWorkspaceSyncPushPayload,
  computeEntityVersionMap,
  hydratePulledWorkspaceBundle,
  type SyncOperationRequest,
} from '../cloudSyncClient';
import {
  AUTHORITATIVE_PACKAGES,
  DEFAULT_PRICE_VERSIONS,
  computePriceSummary,
  createDraftPriceVersion,
  formatMinorUnits,
  getActivePriceVersion,
  processSandboxBillingEvent,
  transitionPriceVersion,
  validatePriceVersionDraft,
  type SubscriberEntitlementSnapshot,
} from '../commercialCatalogue';
import { buildDeliverableArtifact, computeSha256Hex } from '../deliverableGenerator';
import {
  buildCanonicalHash,
  canAccessSettingsSection,
  getSidebarDestinations,
  parseCanonicalHash,
  validateScopedLocation,
} from '../navigationRouter';
import {
  hasDeveloperWorkspaceAccess,
  hasPermission,
  loadPlatformState,
  resolveActiveMember,
} from '../platformStore';
import { SUBSCRIPTION_PLANS } from '../saasStore';
import {
  createSurveyRecord,
  recordSurveyReviewDecision,
  resolveAssignedSurveyIds,
  submitSurveyForReview,
} from '../surveyWorkflow';
import type {
  DeliverableFormat,
  SyncQueueItem,
  WorkspaceMemberRecord,
} from '../../types/parcel';

describe('Audit V2 Regressions R01–R12, Developer Workspace & Authoritative Pricing', () => {
  it('R01: resolves fieldworker assignments strictly by stable memberId, never by name substring heuristics', () => {
    const state = loadPlatformState();
    const ws = state.workspaces.find((w) => w.id === 'ws-meridian')!;
    const proj = state.projects.find((p) => p.workspaceId === ws.id)!;

    const customFieldworker: WorkspaceMemberRecord = {
      id: 'mem-mer-custom-09',
      workspaceId: ws.id,
      fullName: 'Grace Nabirye',
      email: 'grace@meridiansurvey.example',
      role: 'field_surveyor',
      licenseNumber: 'FLD-09',
      department: 'Field Survey',
      status: 'active',
      invitedBy: 'Admin',
      createdAtUtc: '2026-12-01T00:00:00Z',
    };
    const decoyMember: WorkspaceMemberRecord = {
      id: 'mem-mer-decoy-10',
      workspaceId: ws.id,
      fullName: 'Samuel Field Decoy',
      email: 'decoy@meridiansurvey.example',
      role: 'field_surveyor',
      licenseNumber: 'FLD-10',
      department: 'Field Survey',
      status: 'active',
      invitedBy: 'Admin',
      createdAtUtc: '2026-12-01T00:00:00Z',
    };

    const s1 = createSurveyRecord({
      workspace: ws,
      title: 'Assigned to Grace',
      type: 'boundary',
      projectId: proj.id,
      projects: state.projects,
      parcels: SYNTHETIC_PARCELS,
      assigneeName: customFieldworker.fullName,
      assigneeMemberId: customFieldworker.id,
      assigneeEmail: customFieldworker.email,
      assignmentId: 'asgn-grace-01',
      actorName: 'Admin',
    });
    const s2 = createSurveyRecord({
      workspace: ws,
      title: 'Assigned to Samuel Field Decoy',
      type: 'boundary',
      projectId: proj.id,
      projects: state.projects,
      parcels: SYNTHETIC_PARCELS,
      assigneeName: decoyMember.fullName,
      assigneeMemberId: decoyMember.id,
      assigneeEmail: decoyMember.email,
      assignmentId: 'asgn-decoy-01',
      actorName: 'Admin',
    });

    expect(s1.ok && s2.ok).toBe(true);
    if (!s1.ok || !s2.ok) return;

    const graceScope = resolveAssignedSurveyIds({
      surveys: [s1.survey, s2.survey],
      role: 'field_surveyor',
      activeMemberId: customFieldworker.id,
    });
    expect(graceScope.has(s1.survey.id)).toBe(true);
    expect(graceScope.has(s2.survey.id)).toBe(false);

    const resolved = resolveActiveMember({
      members: [...state.members, customFieldworker],
      workspaceId: ws.id,
      role: 'field_surveyor',
      activeMemberId: customFieldworker.id,
    });
    expect(resolved?.id).toBe(customFieldworker.id);
  });

  it('R02: qa_reviewer retains survey.approve & review queue access without receiving survey.edit', () => {
    expect(hasPermission('qa_reviewer', 'survey.approve')).toBe(true);
    expect(hasPermission('qa_reviewer', 'projects.read')).toBe(true);
    expect(hasPermission('qa_reviewer', 'survey.edit')).toBe(false);
    expect(hasPermission('qa_reviewer', 'survey.capture')).toBe(false);
  });

  it('R03: preserves project, parcel, and client context query parameters across build/parse round-trips', () => {
    const newSurveyLoc = {
      surface: 'workspace' as const,
      workspaceId: 'ws-meridian',
      destination: 'surveys' as const,
      view: 'new',
      projectId: 'prj-001',
      parcelId: 'parcel-001',
    };
    const surveyHash = buildCanonicalHash(newSurveyLoc, 'ws-meridian');
    expect(surveyHash).toContain('view=new');
    expect(surveyHash).toContain('project=prj-001');
    expect(surveyHash).toContain('parcel=parcel-001');

    const parsedSurvey = parseCanonicalHash(surveyHash, 'ws-meridian', 'professional');
    expect(parsedSurvey.view).toBe('new');
    expect(parsedSurvey.projectId).toBe('prj-001');
    expect(parsedSurvey.parcelId).toBe('parcel-001');

    const newProjectLoc = {
      surface: 'workspace' as const,
      workspaceId: 'ws-meridian',
      destination: 'projects' as const,
      view: 'new',
      clientId: 'cli-001',
    };
    const projHash = buildCanonicalHash(newProjectLoc, 'ws-meridian');
    expect(projHash).toContain('view=new');
    expect(projHash).toContain('client=cli-001');

    const parsedProj = parseCanonicalHash(projHash, 'ws-meridian', 'professional');
    expect(parsedProj.view).toBe('new');
    expect(parsedProj.clientId).toBe('cli-001');
  });

  it('R04: supports ?rev= and ?revision= aliases, rejects conflicting rev vs revision, and rejects missing parcelId/revisionId without silent fallback', () => {
    const viaRev = parseCanonicalHash(
      '#/w/ws-meridian/surveys/surv-001?tab=review&rev=srev-001-r1',
      'ws-meridian',
      'professional'
    );
    expect(viaRev.revisionId).toBe('srev-001-r1');
    expect(viaRev.tab).toBe('review');
    expect(viaRev.conflictingRevisionParams).toBeUndefined();

    const viaRevision = parseCanonicalHash(
      '#/w/ws-meridian/surveys/surv-001?revision=srev-001-r1',
      'ws-meridian',
      'professional'
    );
    expect(viaRevision.revisionId).toBe('srev-001-r1');

    const conflict = parseCanonicalHash(
      '#/w/ws-meridian/surveys/surv-001?rev=srev-001-r1&revision=srev-001-r2',
      'ws-meridian',
      'professional'
    );
    expect(conflict.conflictingRevisionParams).toBe(true);

    const state = loadPlatformState();
    const validationConflict = validateScopedLocation({
      location: conflict,
      activeWorkspaceId: 'ws-meridian',
      experience: 'professional',
      role: 'org_owner',
      clients: state.clients,
      projects: state.projects,
      surveys: state.surveys ?? [],
      parcels: SYNTHETIC_PARCELS,
      assignedSurveyIds: new Set((state.surveys ?? []).map((s) => s.id)),
    });
    expect(validationConflict.valid).toBe(false);

    const missingParcel = validateScopedLocation({
      location: {
        surface: 'workspace',
        workspaceId: 'ws-meridian',
        destination: 'land',
        parcelId: 'parcel-does-not-exist',
      },
      activeWorkspaceId: 'ws-meridian',
      experience: 'professional',
      role: 'org_owner',
      clients: state.clients,
      projects: state.projects,
      surveys: state.surveys ?? [],
      parcels: SYNTHETIC_PARCELS,
      assignedSurveyIds: new Set((state.surveys ?? []).map((s) => s.id)),
    });
    expect(missingParcel.valid).toBe(false);
    expect(missingParcel.errorTitle).toBeTruthy();
  });

  it('R06: enforces professional survey project requirement, rejects archived projects, and allows independent personal surveys', () => {
    const state = loadPlatformState();
    const proWs = state.workspaces.find((w) => w.experience === 'professional')!;
    const perWs = state.workspaces.find((w) => w.experience === 'personal')!;
    const archivedProject = {
      ...state.projects[0],
      id: 'prj-archived-test',
      workspaceId: proWs.id,
      archivedAtUtc: '2026-10-01T00:00:00Z',
    };

    const missingProj = createSurveyRecord({
      workspace: proWs,
      title: 'Orphan Pro Survey',
      type: 'boundary',
      projectId: null,
      projects: state.projects,
      parcels: SYNTHETIC_PARCELS,
      assigneeName: 'Admin',
      actorName: 'Admin',
    });
    expect(missingProj.ok).toBe(false);

    const onArchived = createSurveyRecord({
      workspace: proWs,
      title: 'Archived Project Survey',
      type: 'boundary',
      projectId: archivedProject.id,
      projects: [archivedProject],
      parcels: SYNTHETIC_PARCELS,
      assigneeName: 'Admin',
      actorName: 'Admin',
    });
    expect(onArchived.ok).toBe(false);

    const personalOk = createSurveyRecord({
      workspace: perWs,
      title: 'Personal Garden Boundary',
      type: 'boundary',
      projectId: null,
      projects: [],
      parcels: SYNTHETIC_PARCELS,
      assigneeName: 'Owner',
      actorName: 'Owner',
    });
    expect(personalOk.ok).toBe(true);
  });

  it('R07: sync push/pull preserves full relationships, enforces strict workspace parcel isolation, and never defaults missing QA status to approved', () => {
    const state = loadPlatformState();
    const proWs = state.workspaces.find((w) => w.id === 'ws-meridian')!;
    const taggedParcels = SYNTHETIC_PARCELS.map((p, idx) => ({
      ...p,
      workspaceId: idx === 0 ? 'ws-meridian' : 'ws-personal',
    }));

    const pushPayload = buildWorkspaceSyncPushPayload({
      workspace: proWs,
      platform: state,
      parcels: taggedParcels,
    });

    // Only ws-meridian parcels are included — never cross-workspace parcels
    expect(pushPayload.parcels.length).toBe(1);
    expect(pushPayload.parcels[0].id).toBe(taggedParcels[0].id);
    expect(pushPayload.clients.length).toBeGreaterThan(0);
    expect(pushPayload.projects.length).toBeGreaterThan(0);
    expect(pushPayload.surveys.length).toBeGreaterThan(0);

    // Hydrate a bundle whose quality review has missing/empty status -> MUST default to 'changes_requested', NEVER 'approved'
    const hydrated = hydratePulledWorkspaceBundle({
      workspaceId: proWs.id,
      currentPlatform: state,
      currentParcels: taggedParcels,
      bundle: {
        parcels: pushPayload.parcels,
        properties: pushPayload.properties,
        clients: pushPayload.clients,
        projects: pushPayload.projects,
        surveys: pushPayload.surveys,
        deliverables: pushPayload.deliverables,
        documents: pushPayload.documents,
        shareGrants: pushPayload.shareGrants,
        qualityReviews: [
          {
            id: 'qr-missing-status',
            parcelId: pushPayload.parcels[0].id,
            revisionId: pushPayload.parcels[0].currentRevisionId,
            reviewerName: 'QA Reviewer',
            reviewerRole: 'qa_reviewer',
            status: '',
            notes: 'Missing status field',
            reviewedAt: '2026-12-30T00:00:00Z',
          },
        ],
        surveyPoints: pushPayload.surveyPoints,
        mapLayers: pushPayload.mapLayers,
      },
    });

    const pulledQr = hydrated.platformPatch.qualityReviews?.find((q) => q.id === 'qr-missing-status');
    expect(pulledQr).toBeDefined();
    expect(pulledQr?.status).toBe('changes_requested');
    expect(pulledQr?.status).not.toBe('approved');
  });

  it('R08: applies per-operation sync acknowledgements and preserves pending state when an entity changes in flight', () => {
    const state = loadPlatformState();
    const parcels = SYNTHETIC_PARCELS.map((p) => ({ ...p, workspaceId: 'ws-meridian' }));
    const preVersions = computeEntityVersionMap({
      workspaceId: 'ws-meridian',
      parcels,
      platform: state,
    });

    // Simulate in-flight mutation on parcel[1] while sync is in progress
    const mutatedParcels = parcels.map((p, idx) =>
      idx === 1
        ? { ...p, revision: { ...p.revision, revisionId: 'rev-inflight-new' } }
        : p
    );
    const currentVersions = computeEntityVersionMap({
      workspaceId: 'ws-meridian',
      parcels: mutatedParcels,
      platform: state,
    });

    const queue: SyncQueueItem[] = [
      {
        id: 'op-1',
        idempotencyKey: 'idem-1',
        workspaceId: 'ws-meridian',
        entityType: 'parcel',
        entityId: parcels[0].id,
        label: 'Parcel 0 update',
        ownerRole: 'org_owner',
        ownerName: 'Admin',
        status: 'pending',
        updatedAtUtc: '2026-12-30T00:00:00Z',
        attempts: 0,
      },
      {
        id: 'op-2',
        idempotencyKey: 'idem-2',
        workspaceId: 'ws-meridian',
        entityType: 'parcel',
        entityId: parcels[1].id,
        label: 'Parcel 1 mutated in flight',
        ownerRole: 'org_owner',
        ownerName: 'Admin',
        status: 'pending',
        updatedAtUtc: '2026-12-30T00:00:00Z',
        attempts: 0,
      },
      {
        id: 'op-3',
        idempotencyKey: 'idem-3',
        workspaceId: 'ws-meridian',
        entityType: 'survey',
        entityId: 'surv-fail',
        label: 'Rejected survey',
        ownerRole: 'org_owner',
        ownerName: 'Admin',
        status: 'pending',
        updatedAtUtc: '2026-12-30T00:00:00Z',
        attempts: 0,
      },
    ];

    const sentOperations: SyncOperationRequest[] = queue.map((q) => ({
      operationId: q.id,
      idempotencyKey: q.idempotencyKey,
      entityType: q.entityType,
      entityId: q.entityId,
      capturedVersion: preVersions.get(`${q.entityType}:${q.entityId}`) ?? null,
    }));

    const updated = applyOperationAcknowledgements({
      queue,
      workspaceId: 'ws-meridian',
      sentOperations,
      operationResults: [
        {
          operationId: 'op-1',
          idempotencyKey: 'idem-1',
          entityType: 'parcel',
          entityId: parcels[0].id,
          status: 'synced',
        },
        {
          operationId: 'op-2',
          idempotencyKey: 'idem-2',
          entityType: 'parcel',
          entityId: parcels[1].id,
          status: 'synced',
        },
        {
          operationId: 'op-3',
          idempotencyKey: 'idem-3',
          entityType: 'survey',
          entityId: 'surv-fail',
          status: 'rejected',
          error: 'Archived project',
        },
      ],
      currentVersions,
    });

    expect(updated.find((q) => q.id === 'op-1')?.status).toBe('synced');
    // op-2 changed in-flight -> MUST remain pending!
    expect(updated.find((q) => q.id === 'op-2')?.status).toBe('pending');
    expect(updated.find((q) => q.id === 'op-3')?.status).toBe('failed');
    expect(updated.find((q) => q.id === 'op-3')?.lastError).toBe('Archived project');
  });

  it('R10: generates real downloadable bytes with verified SHA-256 and DRAFT watermark across all 6 deliverable formats', async () => {
    const state = loadPlatformState();
    const ws = state.workspaces.find((w) => w.id === 'ws-meridian')!;
    const parcel = { ...SYNTHETIC_PARCELS[0], workspaceId: ws.id };
    const proj = state.projects.find((p) => p.workspaceId === ws.id)!;

    const created = createSurveyRecord({
      workspace: ws,
      title: 'Deliverable Artifact Verification Survey',
      type: 'boundary',
      projectId: proj.id,
      projects: state.projects,
      parcelId: parcel.id,
      parcels: [parcel],
      assigneeName: 'Admin',
      actorName: 'Admin',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const formats: DeliverableFormat[] = [
      'deed_plan_pdf',
      'geojson',
      'dxf',
      'shapefile_zip',
      'coordinate_schedule_csv',
      'boundary_package_json',
    ];

    for (const fmt of formats) {
      const draftArtifact = await buildDeliverableArtifact({
        survey: created.survey,
        surveyRevisionId: created.survey.currentRevisionId,
        format: fmt,
        fileVersion: 1,
        workspace: ws,
        fallbackParcel: parcel,
      });

      expect(draftArtifact.byteLength).toBeGreaterThan(20);
      expect(draftArtifact.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(await computeSha256Hex(draftArtifact.bytes)).toBe(draftArtifact.sha256);
      expect(draftArtifact.watermarked).toBe(true);

      if (fmt === 'deed_plan_pdf') {
        const header = new TextDecoder().decode(draftArtifact.bytes.slice(0, 8));
        expect(header.startsWith('%PDF-1.')).toBe(true);
        const body = new TextDecoder().decode(draftArtifact.bytes);
        expect(body).toContain('DRAFT');
      }
      if (fmt === 'shapefile_zip') {
        expect(draftArtifact.bytes[0]).toBe(0x50); // 'P'
        expect(draftArtifact.bytes[1]).toBe(0x4b); // 'K'
      }
      if (fmt === 'geojson') {
        const parsed = JSON.parse(new TextDecoder().decode(draftArtifact.bytes));
        expect(parsed.type).toBe('FeatureCollection');
        expect(parsed.markstoneDeliverable.watermarked).toBe(true);
      }
    }

    // Submit & approve survey -> watermark MUST clear
    const submitted = submitSurveyForReview(created.survey, 'Admin');
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    const approved = recordSurveyReviewDecision({
      survey: submitted.survey,
      revisionId: submitted.survey.currentRevisionId,
      decision: 'approved',
      reviewerName: 'QA Reviewer',
      reviewerRole: 'qa_reviewer',
      reason: 'Closure passed',
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    const approvedPdf = await buildDeliverableArtifact({
      survey: approved.survey,
      surveyRevisionId: approved.survey.currentRevisionId,
      format: 'deed_plan_pdf',
      fileVersion: 2,
      workspace: ws,
      fallbackParcel: parcel,
    });
    expect(approvedPdf.watermarked).toBe(false);
  });

  it('Section 5: keeps Developer Workspace access independent of workspace type and preserves 6-item Personal / 7-item Professional sidebars', () => {
    const state = loadPlatformState();
    const personalWs = state.workspaces.find((w) => w.experience === 'personal')!;
    const proWs = state.workspaces.find((w) => w.experience === 'professional')!;

    const personalNav = getSidebarDestinations({
      experience: 'personal',
      role: 'org_owner',
      tier: personalWs.tier,
      modules: state.modules,
      hasAssignedSurveys: false,
      hasDeveloperAccess: true,
    });
    expect(personalNav.primary.length).toBe(6);
    expect(personalNav.footer.length).toBe(1);

    const proNav = getSidebarDestinations({
      experience: 'professional',
      role: 'org_owner',
      tier: proWs.tier,
      modules: state.modules,
      hasAssignedSurveys: true,
      hasDeveloperAccess: true,
    });
    expect(proNav.primary.length).toBe(7);
    expect(proNav.footer.length).toBe(1);

    // Personal user with developerAccess can access Settings -> Developer independently of workspace type
    const perMember = resolveActiveMember({
      members: state.members,
      workspaceId: personalWs.id,
      role: 'org_owner',
    });
    expect(hasDeveloperWorkspaceAccess('org_owner', perMember)).toBe(true);
    expect(
      canAccessSettingsSection('developer', {
        experience: 'personal',
        role: 'org_owner',
        tier: personalWs.tier,
        modules: state.modules,
        hasAssignedSurveys: false,
        hasDeveloperAccess: true,
      }).allowed
    ).toBe(true);

    // Field surveyor without developerAccess cannot access Developer Workspace
    const fieldMember = state.members.find(
      (m) => m.workspaceId === proWs.id && m.role === 'field_surveyor'
    );
    expect(hasDeveloperWorkspaceAccess('field_surveyor', fieldMember)).toBe(false);
  });

  it('Section 6: enforces single authoritative pricing catalogue, exact minor-unit math, overlap rejection, lifecycle transitions, and idempotent billing webhook', () => {
    // 1. Exact minor unit calculation: $10/mo (1000 cents) vs $96/yr (9600 cents) => $8/mo equiv, $24 savings (no double-multiplying)
    const samplePrice = {
      ...DEFAULT_PRICE_VERSIONS[0],
      currency: 'USD' as const,
      minorUnitExponent: 2,
      monthlyMinorUnits: 1000,
      annualTotalMinorUnits: 9600,
    };
    const summary = computePriceSummary(samplePrice);
    expect(summary.annualMonthlyEquivalentMinorUnits).toBe(800);
    expect(summary.annualSavingsMinorUnits).toBe(2400);
    expect(summary.annualDiscountPct).toBe(20);
    expect(formatMinorUnits(1000, 'USD')).toBe('$10');
    expect(formatMinorUnits(1050, 'USD')).toBe('$10.50');
    expect(formatMinorUnits(110000, 'UGX')).toBe('UGX 110,000');

    // 2. Single commercial truth: SUBSCRIPTION_PLANS matches AUTHORITATIVE_PACKAGES + DEFAULT_PRICE_VERSIONS ($29/$99/$299)
    for (const code of ['solo', 'practice', 'enterprise'] as const) {
      const pkg = AUTHORITATIVE_PACKAGES.find((p) => p.code === code);
      const activeUsd = getActivePriceVersion(DEFAULT_PRICE_VERSIONS, code, 'USD');
      const saasPlan = SUBSCRIPTION_PLANS[code];
      expect(pkg).toBeDefined();
      expect(activeUsd).not.toBeNull();
      expect(saasPlan).toBeDefined();
      expect(saasPlan.monthlyUsd * 100).toBe(activeUsd!.monthlyMinorUnits);
      expect(saasPlan.annualTotalUsd * 100).toBe(activeUsd!.annualTotalMinorUnits);
    }

    // 3. Reject overlapping active window
    const overlapErr = validatePriceVersionDraft(
      {
        packageCode: 'solo',
        currency: 'USD',
        monthlyMinorUnits: 3500,
        annualTotalMinorUnits: 33600,
        effectiveFromUtc: '2026-06-01T00:00:00Z',
        effectiveToUtc: null,
        status: 'active',
      },
      DEFAULT_PRICE_VERSIONS
    );
    expect(overlapErr).toBeTruthy();

    // 4. Lifecycle transitions: Draft -> Approved -> Active (cannot skip directly from Draft -> Active)
    const draftRes = createDraftPriceVersion({
      versions: DEFAULT_PRICE_VERSIONS,
      packageCode: 'solo',
      currency: 'USD',
      monthlyMinorUnits: 3200,
      annualTotalMinorUnits: 31200,
      effectiveFromUtc: '2027-06-01T00:00:00Z',
      notes: '2027 revision',
    });
    expect(draftRes.ok).toBe(true);
    if (!draftRes.ok) return;

    const illegalSkip = transitionPriceVersion({
      versions: draftRes.versions,
      versionId: draftRes.version.id,
      nextStatus: 'active',
      actorName: 'Operator',
    });
    expect(illegalSkip.ok).toBe(false);

    const approved = transitionPriceVersion({
      versions: draftRes.versions,
      versionId: draftRes.version.id,
      nextStatus: 'approved',
      actorName: 'Operator',
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;

    const activated = transitionPriceVersion({
      versions: approved.versions,
      versionId: draftRes.version.id,
      nextStatus: 'active',
      actorName: 'Operator',
    });
    expect(activated.ok).toBe(true);

    // 5. Idempotent sandbox billing webhook
    const processedIds = new Set<string>();
    const initialSub: SubscriberEntitlementSnapshot = {
      workspaceId: 'ws-meridian',
      packageCode: 'practice',
      priceVersionId: 'pv-practice-usd-v1',
      billingCycle: 'monthly',
      currency: 'USD',
      lockedAmountMinorUnits: 9900,
      status: 'active',
      trialEndsAtUtc: null,
      currentPeriodEndUtc: '2027-01-30T00:00:00Z',
      grandfathered: false,
      lastEventId: null,
    };

    const first = processSandboxBillingEvent({
      event: {
        eventId: 'evt-sub-001',
        workspaceId: 'ws-meridian',
        provider: 'sandbox',
        eventType: 'subscription.renewed',
        packageCode: 'practice',
        billingCycle: 'monthly',
      },
      processedEventIds: processedIds,
      current: initialSub,
      priceVersions: DEFAULT_PRICE_VERSIONS,
    });
    expect(first.duplicate).toBe(false);
    expect(first.next.lastEventId).toBe('evt-sub-001');
    processedIds.add('evt-sub-001');

    const replay = processSandboxBillingEvent({
      event: {
        eventId: 'evt-sub-001',
        workspaceId: 'ws-meridian',
        provider: 'sandbox',
        eventType: 'subscription.renewed',
        packageCode: 'practice',
        billingCycle: 'monthly',
      },
      processedEventIds: processedIds,
      current: first.next,
      priceVersions: DEFAULT_PRICE_VERSIONS,
    });
    expect(replay.duplicate).toBe(true);
    expect(replay.next.currentPeriodEndUtc).toBe(first.next.currentPeriodEndUtc);
  });

  it('R12: validates shared cross-platform v2 joint-field-pack fixture integrity (MultiPolygon + hole + detached part + 2 independent surveys)', () => {
    const fixturePath = path.resolve(process.cwd(), 'contracts/examples/joint-field-pack-v2.json');
    const schemaPath = path.resolve(process.cwd(), 'contracts/survey-assignment-v2.schema.json');
    expect(fs.existsSync(fixturePath)).toBe(true);
    expect(fs.existsSync(schemaPath)).toBe(true);

    const pack = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
    expect(pack.schemaVersion).toBe('markstone-work-exchange-v2');
    expect(pack.parcel.geometry.type).toBe('MultiPolygon');
    // 2 parts: first part has outer ring + 1 interior hole; second part is detached
    expect(pack.parcel.geometry.coordinates.length).toBe(2);
    expect(pack.parcel.geometry.coordinates[0].length).toBe(2);
    expect(pack.parcel.geometry.coordinates[1].length).toBe(1);
    // Two independent surveys on the same parcel
    expect(pack.survey.parcelId).toBe(pack.parcel.id);
    expect(pack.secondIndependentSurveyOnSameParcel.parcelId).toBe(pack.parcel.id);
    expect(pack.secondIndependentSurveyOnSameParcel.id).not.toBe(pack.survey.id);
    // Immutable observations across Android and iOS
    expect(pack.observations.every((o: { immutable: boolean }) => o.immutable === true)).toBe(true);
    expect(pack.observations.map((o: { devicePlatform: string }) => o.devicePlatform)).toEqual([
      'android',
      'ios',
    ]);
    // Assigned vs unassigned members
    expect(pack.assigneeMemberId).toBe('mem-mer-04');
    expect(pack.unassignedReferenceMember.memberId).toBe('mem-mer-02');
  });
});
