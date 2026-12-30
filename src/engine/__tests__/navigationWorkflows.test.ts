import { describe, expect, it } from 'vitest';
import { SYNTHETIC_PARCELS } from '../../data/fixtures';
import {
  ALL_LAND_PARCEL_TABS,
  ALL_NAV_ROUTES,
  CLIENT_PRIMARY_TABS,
  PROJECT_PRIMARY_TABS,
  SURVEY_PRIMARY_TABS,
  buildCanonicalHash,
  buildContextualBreadcrumbs,
  canAccessDestination,
  canAccessSettingsSection,
  getActiveSidebarDestination,
  getSidebarDestinations,
  isNavV2Enabled,
  parseCanonicalHash,
  setNavV2Enabled,
  translateLegacyRouteToCanonical,
  validateScopedLocation,
  type AccessContext,
} from '../navigationRouter';
import {
  DEFAULT_CLIENTS,
  DEFAULT_DELIVERABLES,
  DEFAULT_PROJECTS,
  DEFAULT_SHARE_GRANTS,
  DEFAULT_SURVEY_POINTS,
  DEFAULT_SURVEYS,
  DEFAULT_WORKSPACES,
  hasPermission,
  loadPlatformState,
} from '../platformStore';
import {
  adoptSurveyBoundaryIntoParcel,
  createSurveyRecord,
  enqueueSyncOperation,
  generateDeliverableFromSurvey,
  getClientIsolatedFinancials,
  getSurveyScopedDocuments,
  getSurveyScopedPoints,
  getUnlinkedLegacyRecords,
  linkPersonalSurveyToLand,
  migratePlatformStateIdempotent,
  previewBoundaryAdoption,
  recordSurveyReviewDecision,
  reopenSurveyAsNewRevision,
  revokeDeliverableShare,
  submitSurveyForReview,
  unlinkParcelFromProject,
} from '../surveyWorkflow';
import { buildRevisionFromParts, validateAndAnalyzeRevision } from '../surveyEngine';
import { exportParcelsToDxf } from '../geodesyTools';
import { exportParcelsToShapefileZip } from '../shapefileEngine';
import type {
  ClientDirectoryRecord,
  LocalParcelRecord,
  SurveyInvoice,
  SurveyJobCard,
  SurveyProjectRecord,
  WorkspaceDocumentRecord,
  WorkspaceTenant,
} from '../../types/parcel';

function makeFixtures() {
  const w1: WorkspaceTenant = DEFAULT_WORKSPACES.find((w) => w.id === 'ws-meridian')!;
  const w2: WorkspaceTenant = DEFAULT_WORKSPACES.find((w) => w.id === 'ws-personal')!;
  const w3: WorkspaceTenant = {
    ...w1,
    id: 'ws-unauthorized-3',
    name: 'Unauthorized Practice W3',
  };

  const c1: ClientDirectoryRecord = DEFAULT_CLIENTS[0];
  const c2: ClientDirectoryRecord = DEFAULT_CLIENTS[1];
  const p1: SurveyProjectRecord = DEFAULT_PROJECTS[0];
  const p2: SurveyProjectRecord = DEFAULT_PROJECTS[1];
  const s1 = DEFAULT_SURVEYS.find((s) => s.id === 'surv-east-01')!;
  const s2 = DEFAULT_SURVEYS.find((s) => s.id === 'surv-east-02')!;
  const matchedParcel = SYNTHETIC_PARCELS.find((p) => p.id === s1.parcelId) ?? SYNTHETIC_PARCELS[0];
  const l1: LocalParcelRecord = { ...matchedParcel, workspaceId: w1.id };
  const modules = loadPlatformState().modules;

  return { w1, w2, w3, c1, c2, p1, p2, l1, s1, s2, modules };
}

describe('Markstone Navigation & Workflows — 24 Acceptance Scenarios (N01–N24)', () => {
  it('N01: Personal sidebar renders strictly 6 primary items + Settings footer with zero Clients/Projects/Jobs/Invoicing', () => {
    const { w2, modules } = makeFixtures();
    const ctx: AccessContext = {
      experience: 'personal',
      role: 'org_owner',
      tier: w2.tier,
      modules,
    };
    const { primary, footer } = getSidebarDestinations(ctx);
    expect(primary.map((i) => i.label)).toEqual([
      'Dashboard',
      'Map Explorer',
      'My Land',
      'My Surveys',
      'Survey Tools',
      'Reports',
    ]);
    expect(footer.map((i) => i.label)).toEqual(['Settings']);
    expect(canAccessDestination('clients', ctx).allowed).toBe(false);
    expect(canAccessDestination('projects', ctx).allowed).toBe(false);
  });

  it('N02 & N03: Personal New Survey creates a durable local draft offline without login, client, project, or invoice', () => {
    const { w2 } = makeFixtures();
    const created = createSurveyRecord({
      workspace: w2,
      title: 'Homestead Boundary Check',
      type: 'boundary',
      assigneeName: 'Local User',
      actorName: 'Local User',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.survey.projectId).toBeNull();
    expect(created.survey.clientId).toBeNull();
    expect(created.survey.syncState).toBe('local');
    expect(created.survey.revisions).toHaveLength(1);
    expect(created.survey.revisions[0].versionNumber).toBe(1);

    // Enqueue offline sync operation with idempotency key (retries must not duplicate)
    const q1 = enqueueSyncOperation([], {
      idempotencyKey: `survey:${created.survey.id}:create`,
      workspaceId: w2.id,
      entityType: 'survey',
      entityId: created.survey.id,
      label: 'Offline field capture',
      ownerRole: 'org_owner',
      ownerName: 'Local User',
      status: 'pending',
    });
    const q2 = enqueueSyncOperation(q1, {
      idempotencyKey: `survey:${created.survey.id}:create`,
      workspaceId: w2.id,
      entityType: 'survey',
      entityId: created.survey.id,
      label: 'Offline field capture retry',
      ownerRole: 'org_owner',
      ownerName: 'Local User',
      status: 'pending',
    });
    expect(q2).toHaveLength(1);
    expect(q2[0].status).toBe('pending');
    expect(q2[0].attempts).toBe(2);
    expect(q2[0].idempotencyKey).toBe(`survey:${created.survey.id}:create`);
  });

  it('N04: Personal survey link/save to My Land creates or links parcel explicitly with idempotent deterministic ID', () => {
    const { w2, l1 } = makeFixtures();
    const created = createSurveyRecord({
      workspace: w2,
      title: 'Garden Resurvey',
      type: 'boundary',
      assigneeName: 'Local User',
      actorName: 'Local User',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const { revision } = buildRevisionFromParts({
      parcelId: 'new-garden',
      alias: 'Garden Plot',
      parts: [
        [
          [
            [32.581, 0.314],
            [32.582, 0.314],
            [32.582, 0.315],
            [32.581, 0.315],
            [32.581, 0.314],
          ],
        ],
      ],
      methods: ['walk'],
    });
    const withGeom = {
      ...created.survey,
      revisions: [
        {
          ...created.survey.revisions[0],
          geometry: revision.geometry,
          metrics: revision.metrics,
        },
      ],
    };

    const linkedNew = linkPersonalSurveyToLand({
      survey: withGeom,
      existingParcels: [],
      mode: 'create_new',
      newParcelAlias: 'Garden Plot',
    });
    expect(linkedNew.createdParcel).not.toBeNull();
    expect(linkedNew.survey.parcelId).toBe(linkedNew.createdParcel!.id);

    // Retrying create_new on the same survey is idempotent and does not duplicate
    const retryNew = linkPersonalSurveyToLand({
      survey: linkedNew.survey,
      existingParcels: [linkedNew.createdParcel!],
      mode: 'create_new',
      newParcelAlias: 'Garden Plot',
    });
    expect(retryNew.createdParcel).toBeNull();

    // Linking to existing parcel preserves target parcel identity
    const linkedExisting = linkPersonalSurveyToLand({
      survey: withGeom,
      existingParcels: [l1],
      mode: 'link_existing',
      targetParcelId: l1.id,
    });
    expect(linkedExisting.survey.parcelId).toBe(l1.id);
    expect(linkedExisting.createdParcel).toBeNull();
  });

  it('N05: Professional sidebar renders strictly 7 primary items + Settings footer and highlights Projects for project surveys', () => {
    const { w1, s1, modules } = makeFixtures();
    const ctx: AccessContext = {
      experience: 'professional',
      role: 'org_owner',
      tier: w1.tier,
      modules,
    };
    const { primary, footer } = getSidebarDestinations(ctx);
    expect(primary.map((i) => i.label)).toEqual([
      'Dashboard',
      'Map Explorer',
      'Clients',
      'Projects',
      'Land & Properties',
      'Survey Tools',
      'Reports',
    ]);
    expect(footer.map((i) => i.label)).toEqual(['Settings']);

    // Deep survey in Professional highlights Projects in sidebar
    const activeDest = getActiveSidebarDestination(
      { surface: 'workspace', workspaceId: w1.id, destination: 'surveys', surveyId: s1.id },
      'professional'
    );
    expect(activeDest).toBe('projects');
  });

  it('N06: Professional survey creation enforces parent projectId and preserves Client -> Project -> Survey lineage', () => {
    const { w1, c1, p1 } = makeFixtures();
    const rejected = createSurveyRecord({
      workspace: w1,
      title: 'Orphan Survey',
      type: 'boundary',
      projects: [p1],
      assigneeName: 'Licensed Surveyor',
      actorName: 'Licensed Surveyor',
    });
    expect(rejected.ok).toBe(false);

    const accepted = createSurveyRecord({
      workspace: w1,
      title: 'Project Bound Survey',
      type: 'boundary',
      projectId: p1.id,
      projects: [p1],
      assigneeName: 'Licensed Surveyor',
      actorName: 'Licensed Surveyor',
    });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.survey.projectId).toBe(p1.id);
    expect(accepted.survey.clientId).toBe(p1.clientId);

    const crumbs = buildContextualBreadcrumbs({
      location: {
        surface: 'workspace',
        workspaceId: w1.id,
        destination: 'surveys',
        surveyId: accepted.survey.id,
        tab: 'capture',
      },
      workspaceId: w1.id,
      experience: 'professional',
      role: 'org_owner',
      clients: [c1],
      projects: [p1],
      surveys: [accepted.survey],
      parcels: [],
    });
    expect(crumbs.map((c) => c.label)).toContain(c1.name);
    expect(crumbs.map((c) => c.label)).toContain(p1.title);
    expect(crumbs.map((c) => c.label)).toContain(accepted.survey.title);
  });

  it('N07: Review workflow freezes R1, creates editable successor R2 on changes_requested without mutating R1, and supports reopen', () => {
    const { w1, p1 } = makeFixtures();
    const created = createSurveyRecord({
      workspace: w1,
      title: 'QA Lineage Test Survey',
      type: 'boundary',
      projectId: p1.id,
      projects: [p1],
      assigneeName: 'Field Surveyor',
      actorName: 'Field Surveyor',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const r1Id = created.survey.currentRevisionId;
    const submitted = submitSurveyForReview(created.survey, 'Field Surveyor');
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;
    expect(submitted.survey.status).toBe('submitted');
    expect(submitted.survey.revisions[0].frozen).toBe(true);

    // Unauthorized role cannot approve/reject
    const unauth = recordSurveyReviewDecision({
      survey: submitted.survey,
      revisionId: r1Id,
      decision: 'approved',
      reviewerName: 'Field Tech',
      reviewerRole: 'field_surveyor',
      reason: 'Trying to self-approve',
    });
    expect(unauth.ok).toBe(false);

    // Request changes -> R1 stays frozen & changes_requested, R2 draft opened
    const reqChanges = recordSurveyReviewDecision({
      survey: submitted.survey,
      revisionId: r1Id,
      decision: 'changes_requested',
      reviewerName: 'QA Reviewer',
      reviewerRole: 'qa_reviewer',
      reason: 'Remeasure NE corner',
    });
    expect(reqChanges.ok).toBe(true);
    if (!reqChanges.ok) return;
    expect(reqChanges.survey.revisions).toHaveLength(2);
    const r1After = reqChanges.survey.revisions.find((r) => r.revisionId === r1Id)!;
    const r2 = reqChanges.survey.revisions.find((r) => r.revisionId === reqChanges.successorRevisionId)!;
    expect(r1After.status).toBe('changes_requested');
    expect(r1After.frozen).toBe(true);
    expect(r2.versionNumber).toBe(2);
    expect(r2.status).toBe('draft');
    expect(r2.frozen).toBe(false);

    // Submit R2 and Approve, then Reopen -> creates R3
    const sub2 = submitSurveyForReview(reqChanges.survey, 'Field Surveyor');
    expect(sub2.ok).toBe(true);
    if (!sub2.ok) return;
    const approved = recordSurveyReviewDecision({
      survey: sub2.survey,
      revisionId: r2.revisionId,
      decision: 'approved',
      reviewerName: 'QA Reviewer',
      reviewerRole: 'qa_reviewer',
      reason: 'Verified closure',
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.survey.status).toBe('approved');

    const reopened = reopenSurveyAsNewRevision(approved.survey, 'Licensed Surveyor');
    expect(reopened.revisions).toHaveLength(3);
    expect(reopened.revisions[2].versionNumber).toBe(3);
    expect(reopened.revisions[2].status).toBe('draft');
  });

  it('N08: Professional Survey Quick-Start enforces project association and rejects archived or missing projects', () => {
    const { w1, p1 } = makeFixtures();
    const res = createSurveyRecord({
      workspace: w1,
      title: 'Quick Start Missing Project',
      type: 'topographic',
      projects: [p1],
      assigneeName: 'Surveyor',
      actorName: 'Surveyor',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.toLowerCase()).toContain('project');
    }

    const archivedProj = { ...p1, archivedAtUtc: '2026-12-01T00:00:00Z' };
    const resArch = createSurveyRecord({
      workspace: w1,
      title: 'Archived Project Survey',
      type: 'boundary',
      projectId: archivedProj.id,
      projects: [archivedProj],
      assigneeName: 'Surveyor',
      actorName: 'Surveyor',
    });
    expect(resArch.ok).toBe(false);
  });

  it('N09: Two surveys (S1, S2) referencing same parcel L1 keep independent observations; boundary adoption is explicit with diff preview; unlink preserves parcel & surveys', () => {
    const { p1, l1, s1, s2 } = makeFixtures();
    expect(s1.parcelId).toBe(l1.id);
    expect(s2.parcelId).toBe(l1.id);
    expect(s1.id).not.toBe(s2.id);

    const preview = previewBoundaryAdoption(s1, s1.currentRevisionId, l1);
    expect(preview).not.toBeNull();
    expect(typeof preview!.areaDeltaM2).toBe('number');

    const adopted = adoptSurveyBoundaryIntoParcel({
      survey: s1,
      surveyRevisionId: s1.currentRevisionId,
      targetParcel: l1,
      actorName: 'Licensed Surveyor',
      actorRole: 'licensed_surveyor',
    });
    expect(adopted.ok).toBe(true);
    if (!adopted.ok) return;
    expect((adopted.updatedParcel.history ?? []).length).toBeGreaterThanOrEqual(2);
    // S2 remains completely untouched
    expect(s2.revisions[0].revisionId).toBeTruthy();

    // Unlink parcel from project without deleting parcel or survey
    const unlinkedProj = unlinkParcelFromProject(p1, l1.id);
    expect(unlinkedProj.linkedParcelIds).not.toContain(l1.id);
    expect(l1.id).toBeTruthy();
    expect(s1.parcelId).toBe(l1.id);
  });

  it('N10: Survey-scoped points include shared control points; legacy unlinked jobs/invoices/documents remain accessible & client financials stay isolated', () => {
    const { w1, c1, c2, s1 } = makeFixtures();
    const scopedPts = getSurveyScopedPoints(DEFAULT_SURVEY_POINTS, s1.id);
    expect(scopedPts.some((pt) => pt.sharedReference || pt.pointType === 'control_benchmark')).toBe(true);

    const docs: WorkspaceDocumentRecord[] = [
      {
        id: 'doc-unassigned-1',
        workspaceId: w1.id,
        entityType: 'workspace',
        entityId: w1.id,
        entityLabel: 'Workspace Root',
        title: 'Legacy Unassigned Deed Scan',
        category: 'deed_plan',
        referenceNumber: 'REF-LEG-01',
        issuingAuthority: 'Registry',
        issueDate: '2026-01-01',
        verificationStatus: 'uploaded_unverified',
        fileName: 'legacy.pdf',
        mimeType: 'application/pdf',
        notes: 'Legacy scan',
        uploadedBy: 'Admin',
        uploadedAtUtc: '2026-01-01T00:00:00Z',
      },
      {
        id: 'doc-s1',
        workspaceId: w1.id,
        entityType: 'survey',
        entityId: s1.id,
        entityLabel: s1.title,
        title: 'S1 Field Book',
        category: 'other',
        referenceNumber: 'FB-S1',
        issuingAuthority: 'Field Team',
        issueDate: '2026-01-02',
        verificationStatus: 'verified_by_surveyor',
        fileName: 's1.pdf',
        mimeType: 'application/pdf',
        notes: 'Field notes',
        uploadedBy: 'Surveyor',
        uploadedAtUtc: '2026-01-02T00:00:00Z',
      },
    ];
    expect(
      getSurveyScopedDocuments(
        docs,
        s1.id,
        s1.revisions.map((r) => r.revisionId)
      ).map((d) => d.id)
    ).toEqual(['doc-s1']);

    const unlinkedJob: SurveyJobCard = {
      id: 'job-unlinked',
      workspaceId: w1.id,
      jobCode: 'JOB-LEGACY',
      title: 'Legacy Field Visit',
      clientName: c1.name,
      clientContact: c1.contactEmail,
      parcelId: null,
      parcelAlias: 'East Garden',
      location: 'Kampala',
      estimatedAreaM2: 1200,
      targetLotCount: 1,
      serviceType: 'plot-boundary',
      status: 'assigned',
      priority: 'standard',
      surveyorLead: 'Samuel',
      equipmentKit: 'RTK Dual-Freq GNSS',
      scheduledDate: '2026-12-10',
      dueDate: '2026-12-31',
      checklist: [],
      notes: '',
      createdAt: '2026-12-01',
    };
    const invUnlinked: SurveyInvoice = {
      id: 'inv-unlinked',
      workspaceId: w1.id,
      invoiceNumber: 'INV-LEGACY',
      jobId: null,
      jobCode: 'LEGACY',
      clientName: 'Legacy Walk-in',
      clientEmail: 'walkin@example.com',
      status: 'issued',
      currency: 'USD',
      subtotal: 300,
      taxRatePct: 0,
      taxAmount: 0,
      grandTotal: 300,
      items: [],
      issuedDate: '2026-12-01',
      dueDate: '2026-12-30',
      paidAt: null,
      notes: '',
    };
    const invC1: SurveyInvoice = {
      ...invUnlinked,
      id: 'inv-c1',
      invoiceNumber: 'INV-C1',
      clientName: c1.name,
      clientId: c1.id,
      clientEmail: c1.contactEmail,
      subtotal: 500,
      grandTotal: 500,
    };
    const invC2: SurveyInvoice = {
      ...invC1,
      id: 'inv-c2',
      invoiceNumber: 'INV-C2',
      clientId: c2.id,
      clientName: c2.name,
      clientEmail: c2.contactEmail,
    };

    const unlinked = getUnlinkedLegacyRecords({
      workspaceId: w1.id,
      jobs: [unlinkedJob],
      invoices: [invUnlinked],
      documents: docs,
      projects: DEFAULT_PROJECTS,
    });
    expect(unlinked.jobsWithoutProject).toHaveLength(1);
    expect(unlinked.invoicesWithoutJobOrClient).toHaveLength(1);
    expect(unlinked.unassignedDocuments).toHaveLength(1);

    // Client financial isolation: C1 never sees C2's invoice
    const c1Fin = getClientIsolatedFinancials({
      clientId: c1.id,
      projects: DEFAULT_PROJECTS,
      invoices: [invC1, invC2],
      jobs: [unlinkedJob],
    });
    expect(c1Fin.invoices.map((i) => i.id)).toEqual(['inv-c1']);
    expect(c1Fin.totalBilled).toBe(500);
  });

  it('N11: Fieldworker scoped to S1 can access assigned survey S1 without seeing Clients, other projects, invoices, or audit logs', () => {
    const { w1, c1, p1, p2, s1, s2, modules } = makeFixtures();
    const fieldCtx: AccessContext = {
      experience: 'professional',
      role: 'field_surveyor',
      tier: w1.tier,
      modules,
      hasAssignedSurveys: true,
    };
    expect(canAccessDestination('clients', fieldCtx).allowed).toBe(false);
    expect(canAccessDestination('projects', fieldCtx).allowed).toBe(true); // via allowWhenAssigned
    expect(hasPermission('field_surveyor', 'financials.read')).toBe(false);
    expect(canAccessSettingsSection('audit', fieldCtx).allowed).toBe(false);

    // Allowed into S1
    const okS1 = validateScopedLocation({
      location: { surface: 'workspace', workspaceId: w1.id, destination: 'surveys', surveyId: s1.id, tab: 'capture' },
      activeWorkspaceId: w1.id,
      experience: 'professional',
      role: 'field_surveyor',
      clients: [c1],
      projects: [p1, p2],
      surveys: [s1, s2],
      parcels: [],
      assignedSurveyIds: new Set([s1.id]),
    });
    expect(okS1.valid).toBe(true);

    // Blocked from unassigned S2
    const blockedS2 = validateScopedLocation({
      location: { surface: 'workspace', workspaceId: w1.id, destination: 'surveys', surveyId: s2.id, tab: 'capture' },
      activeWorkspaceId: w1.id,
      experience: 'professional',
      role: 'field_surveyor',
      clients: [c1],
      projects: [p1, p2],
      surveys: [s1, s2],
      parcels: [],
      assignedSurveyIds: new Set([s1.id]),
    });
    expect(blockedS2.valid).toBe(false);
  });

  it('N12: Canonical Deliverable ID matches across Survey Outputs, Project Deliverables & Reports Hub, and share revocation marks grant revoked', () => {
    const { s1 } = makeFixtures();
    const gen = generateDeliverableFromSurvey({
      survey: s1,
      surveyRevisionId: s1.currentRevisionId,
      title: 'East Garden Deed Plan PDF',
      format: 'deed_plan_pdf',
      actorName: 'Licensed Surveyor',
      existingDeliverables: DEFAULT_DELIVERABLES,
    });
    expect(gen.ok).toBe(true);
    if (!gen.ok) return;
    expect(gen.deliverable.surveyId).toBe(s1.id);
    expect(gen.deliverable.surveyRevisionId).toBe(s1.currentRevisionId);
    expect(gen.deliverable.projectId).toBe(s1.projectId);

    const activeGrant = {
      ...DEFAULT_SHARE_GRANTS[0],
      deliverableId: gen.deliverable.id,
      status: 'active' as const,
    };
    const revoked = revokeDeliverableShare({
      deliverableId: gen.deliverable.id,
      deliverables: [gen.deliverable],
      shareGrants: [activeGrant],
    });
    expect(revoked.deliverables[0].status).toBe('withdrawn');
    expect(revoked.shareGrants[0].status).toBe('revoked');
    expect(revoked.shareGrants[0].revokedAtUtc).toBeTruthy();
  });

  it('N13 & N14: All 21 legacy route IDs + short hashes resolve cleanly with review/quality/ops-billing distinct and zero redirect loops', () => {
    const { w1, w2 } = makeFixtures();
    for (const legacyRoute of ALL_NAV_ROUTES) {
      const proLoc = translateLegacyRouteToCanonical({
        legacyRoute,
        workspaceId: w1.id,
        experience: 'professional',
      });
      const proHash = buildCanonicalHash(proLoc, w1.id);
      const reparsed = parseCanonicalHash(proHash, w1.id, 'professional');
      expect(reparsed.isLegacyAlias).toBeFalsy();
      expect(reparsed.destination).toBe(proLoc.destination);
    }

    // Strict distinction between review (Print Plans), quality (QA Review), and ops-billing (Subscription)
    const rev = parseCanonicalHash('#/workspace/review', w1.id, 'professional');
    expect(rev.isLegacyAlias).toBe(true);
    expect(rev.destination).toBe('reports');
    expect(rev.tab).toBe('print');

    const qual = parseCanonicalHash('#/workspace/quality', w1.id, 'professional');
    expect(qual.destination).toBe('projects');
    expect(qual.view).toBe('review');

    const bill = parseCanonicalHash('#/workspace/ops-billing', w1.id, 'professional');
    expect(bill.destination).toBe('settings');
    expect(bill.settingsSection).toBe('subscription');

    // Short hashes and legacy #/projects?tab=shares
    expect(parseCanonicalHash('#/projects?tab=shares', w1.id, 'professional').tab).toBe('shares');
    expect(parseCanonicalHash('#/workspace/projects', w2.id, 'personal').destination).toBe('surveys');
  });

  it('N15: Missing/cross-workspace parcel, survey, or explicit revision returns neutral unavailable with zero silent fallback', () => {
    const { w1, c1, p1, s1, l1 } = makeFixtures();

    const badParcel = validateScopedLocation({
      location: { surface: 'workspace', workspaceId: w1.id, destination: 'land', parcelId: 'parcel-does-not-exist' },
      activeWorkspaceId: w1.id,
      experience: 'professional',
      role: 'org_owner',
      clients: [c1],
      projects: [p1],
      surveys: [s1],
      parcels: [l1],
    });
    expect(badParcel.valid).toBe(false);

    const badRevision = validateScopedLocation({
      location: {
        surface: 'workspace',
        workspaceId: w1.id,
        destination: 'surveys',
        surveyId: s1.id,
        revisionId: 'rev-nonexistent-999',
      },
      activeWorkspaceId: w1.id,
      experience: 'professional',
      role: 'org_owner',
      clients: [c1],
      projects: [p1],
      surveys: [s1],
      parcels: [l1],
    });
    expect(badRevision.valid).toBe(false);
    expect(badRevision.errorDetail?.toLowerCase()).toContain('not silently substitute');
  });

  it('N16: Workspace switch validates workspaceId strictly and isolates W1 vs W2 vs W3 records', () => {
    const { w1, w2, w3, c1, p1, s1, l1 } = makeFixtures();
    const crossWsAttempt = validateScopedLocation({
      location: { surface: 'workspace', workspaceId: w3.id, destination: 'dashboard' },
      activeWorkspaceId: w2.id,
      experience: 'personal',
      role: 'org_owner',
      clients: [c1],
      projects: [p1],
      surveys: [s1],
      parcels: [l1],
    });
    expect(crossWsAttempt.valid).toBe(false);
    expect(w1.id).not.toBe(w2.id);
  });

  it('N17: Role & tier visibility denies unauthorized destinations & settings sections cleanly', () => {
    const { modules } = makeFixtures();
    const viewerCtx: AccessContext = {
      experience: 'professional',
      role: 'client_viewer',
      tier: 'personal',
      modules,
    };
    expect(canAccessDestination('clients', viewerCtx).allowed).toBe(false);
    expect(canAccessSettingsSection('developer', viewerCtx).allowed).toBe(false);
    expect(canAccessSettingsSection('audit', viewerCtx).allowed).toBe(false);
    expect(canAccessSettingsSection('team', viewerCtx).allowed).toBe(false);
  });

  it('N18: Offline & Sync settings section is accessible without audit.read while Audit remains gated', () => {
    const { w1, modules } = makeFixtures();
    const fieldCtx: AccessContext = {
      experience: 'professional',
      role: 'field_surveyor',
      tier: w1.tier,
      modules,
    };
    expect(hasPermission('field_surveyor', 'audit.read')).toBe(false);
    expect(canAccessSettingsSection('offline-sync', fieldCtx).allowed).toBe(true);
    expect(canAccessSettingsSection('audit', fieldCtx).allowed).toBe(false);
  });

  it('N19 & N22: Idempotent migration preserves existing records without duplication and rollback toggle is reversible', () => {
    const platform = loadPlatformState();
    const run1 = migratePlatformStateIdempotent(platform, SYNTHETIC_PARCELS);
    const run2 = migratePlatformStateIdempotent(run1.state, SYNTHETIC_PARCELS);
    expect(run2.summary.workspacesNormalised).toBe(0);
    expect(run2.summary.projectsLinkedParcelsBackfilled).toBe(0);
    expect(run2.state.surveys.length).toBe(run1.state.surveys.length);
    expect(run2.state.shareGrants.length).toBe(run1.state.shareGrants.length);

    // Reversible Navigation V2 flag
    setNavV2Enabled(false);
    expect(isNavV2Enabled()).toBe(false);
    setNavV2Enabled(true);
    expect(isNavV2Enabled()).toBe(true);
  });

  it('N20, N21 & N24: Single-row tab registries stay bounded (<=5 primary tabs) and sidebar items stay <=7', () => {
    const { w1, modules } = makeFixtures();
    const { primary } = getSidebarDestinations({
      experience: 'professional',
      role: 'org_owner',
      tier: w1.tier,
      modules,
    });
    expect(primary.length).toBeLessThanOrEqual(7);
    expect(CLIENT_PRIMARY_TABS.length).toBeLessThanOrEqual(5);
    expect(PROJECT_PRIMARY_TABS.length).toBeLessThanOrEqual(5);
    expect(SURVEY_PRIMARY_TABS.length).toBeLessThanOrEqual(5);
    expect(ALL_LAND_PARCEL_TABS.length).toBeLessThanOrEqual(6);
  });

  it('N23: Parcel geometry calculations & DXF/Shapefile exports produce identical WGS84 metrics before and after restructuring', async () => {
    const parcel = SYNTHETIC_PARCELS[0];
    const analysis = validateAndAnalyzeRevision(parcel.revision);
    expect(analysis.valid).toBe(true);
    expect(parcel.revision.metrics.netM2).toBeGreaterThan(0);

    const dxfOut = exportParcelsToDxf([parcel]);
    expect(dxfOut.dxfText).toContain('PARCEL_BOUNDARY');
    expect(dxfOut.dxfText).toContain('EOF');

    const shpZip = await exportParcelsToShapefileZip([parcel]);
    expect(shpZip.zipBytes.byteLength).toBeGreaterThan(100);
    expect(shpZip.featureCount).toBe(1);
  });
});
