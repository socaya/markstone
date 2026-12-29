import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Database,
  History,
} from 'lucide-react';
import { formatArea, validateAndAnalyzeRevision } from '../engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  LocalParcelRecord,
  QualityReviewRecord,
  WorkspaceRole,
} from '../types/parcel';
import {
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';

interface QualitySyncWorkspaceProps {
  initialTab: 'quality' | 'sync-audit';
  onTabChange?: (tab: 'quality' | 'sync-audit') => void;
  parcels: LocalParcelRecord[];
  areaUnit: AreaUnit;
  reviews: QualityReviewRecord[];
  auditEvents: AuditEventRecord[];
  currentRole: WorkspaceRole;
  actorName: string;
  canApprove: boolean;
  canReadAudit: boolean;
  onRecordReview: (review: QualityReviewRecord) => void;
  onOpenBackupSettings: () => void;
}

export const QualitySyncWorkspace: React.FC<QualitySyncWorkspaceProps> = ({
  initialTab,
  onTabChange,
  parcels,
  areaUnit,
  reviews,
  auditEvents,
  currentRole,
  actorName,
  canApprove,
  canReadAudit,
  onRecordReview,
  onOpenBackupSettings,
}) => {
  const [tab, setTab] = useState<'quality' | 'sync-audit'>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const switchTab = (next: 'quality' | 'sync-audit') => {
    setTab(next);
    onTabChange?.(next);
  };

  const [selectedParcelId, setSelectedParcelId] = useState<string>(parcels[0]?.id ?? '');
  const [notes, setNotes] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [serverAudit, setServerAudit] = useState<
    { id: string; actor: string; action: string; target: string; summary: string; timestampUtc: string }[]
  >([]);

  const selectedParcel = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null;

  const qaAnalysis = useMemo(() => {
    if (!selectedParcel) return null;
    const analysis = validateAndAnalyzeRevision(selectedParcel.revision);
    const findings: string[] = [];
    if (analysis.valid) {
      findings.push('RFC 7946 ring winding & closure verified');
      findings.push('Zero self-intersections detected across boundary segments');
      findings.push(
        `WGS84 geodesic net area verified (${(analysis.computedMetrics?.netM2 ?? selectedParcel.revision.metrics.netM2).toFixed(2)} m²)`
      );
    } else {
      for (const issue of analysis.issues) {
        findings.push(`[${issue.severity.toUpperCase()}] ${issue.message}`);
      }
    }
    if (selectedParcel.revision.methods.includes('gps')) {
      findings.push(
        `GNSS capture lineage recorded (${selectedParcel.history.length} immutable revision(s) retained)`
      );
    } else {
      findings.push(
        `Derived via ${selectedParcel.revision.methods.join(', ')} (${selectedParcel.history.length} revision(s) retained; no GNSS walk log attached)`
      );
    }
    return { analysis, findings };
  }, [selectedParcel]);

  const existingReview = useMemo(
    () =>
      selectedParcel
        ? reviews.find((r) => r.revisionId === selectedParcel.revision.revisionId) ?? null
        : null,
    [reviews, selectedParcel]
  );

  // Pull live server audit trail when viewing Sync & Audit tab
  useEffect(() => {
    if (tab !== 'sync-audit' || !canReadAudit) return;
    let active = true;
    (async () => {
      try {
        const boot = await fetch('/api/v1/session/bootstrap');
        if (!boot.ok) return;
        const { sessionToken } = (await boot.json()) as { sessionToken: string };
        const res = await fetch('/api/v1/audit', {
          headers: { Authorization: `Bearer ${sessionToken}` },
        });
        if (res.ok && active) {
          const data = await res.json();
          if (Array.isArray(data.events)) setServerAudit(data.events);
        }
      } catch {
        // Offline fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, canReadAudit]);

  const submitDecision = (status: QualityReviewRecord['status']) => {
    if (!canApprove || !selectedParcel || !qaAnalysis) return;
    if (status === 'overridden' && overrideReason.trim().length < 8) return;

    const record: QualityReviewRecord = {
      id: `qa-${Date.now().toString(36)}`,
      parcelId: selectedParcel.revision.parcelId,
      revisionId: selectedParcel.revision.revisionId,
      parcelAlias: selectedParcel.revision.alias,
      status,
      automatedChecksPassed: qaAnalysis.analysis.valid,
      findings: qaAnalysis.findings,
      reviewerName: actorName,
      reviewerRole: currentRole,
      reviewedAtUtc: new Date().toISOString(),
      notes: notes.trim() || `Marked ${status} by ${actorName}`,
      overrideReason: status === 'overridden' ? overrideReason.trim() : undefined,
    };
    onRecordReview(record);
    setNotes('');
    setOverrideReason('');
  };

  const reviewStatusMeta = (review?: QualityReviewRecord) => {
    if (!review) return { status: 'review' as const, label: 'Pending QA' };
    switch (review.status) {
      case 'approved':
        return { status: 'approved' as const, label: 'Approved' };
      case 'changes_requested':
        return { status: 'rejected' as const, label: 'Changes requested' };
      case 'overridden':
        return { status: 'review' as const, label: 'Overridden' };
      default:
        return { status: 'review' as const, label: 'Pending QA' };
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={tab === 'quality' ? 'Quality & Approvals' : 'Sync, Conflicts & Audit'}
        description={
          tab === 'quality'
            ? 'Verify WGS84 geometry, closure, and capture lineage before approving survey revisions for client delivery.'
            : 'Offline-first local storage posture, deterministic conflict rules, and append-only workspace audit trail.'
        }
        actions={
          <Button variant="outline" onClick={onOpenBackupSettings}>
            Open SHA-256 Local Backup &amp; Restore
          </Button>
        }
      />

      <div className="bg-ms-surface border border-ms-border rounded-[8px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-0.5 bg-ms-surface-secondary border border-ms-border rounded-[6px]">
          <button
            type="button"
            onClick={() => switchTab('quality')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[4px] whitespace-nowrap transition-colors ${
              tab === 'quality'
                ? 'bg-ms-surface text-ms-ink border border-ms-border'
                : 'text-ms-secondary hover:text-ms-ink border border-transparent'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Quality &amp; Approvals
          </button>
          <button
            type="button"
            onClick={() => switchTab('sync-audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[4px] whitespace-nowrap transition-colors ${
              tab === 'sync-audit'
                ? 'bg-ms-surface text-ms-ink border border-ms-border'
                : 'text-ms-secondary hover:text-ms-ink border border-transparent'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Sync, Conflicts &amp; Audit
          </button>
        </div>

        <StatusIndicator status="active" label="Zero silent overwrites enforced" />
      </div>

      {/* TAB 1: QUALITY & APPROVALS */}
      {tab === 'quality' && (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-4">
          <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
            <div className="px-4 py-3 border-b border-ms-border text-[13px] font-semibold text-ms-ink">
              Parcel Revisions Queue ({parcels.length})
            </div>
            <div className="divide-y divide-ms-border max-h-[540px] overflow-y-auto">
              {parcels.map((p) => {
                const revReview = reviews.find((r) => r.revisionId === p.revision.revisionId);
                const isSel = selectedParcel?.id === p.id;
                const statusMeta = reviewStatusMeta(revReview);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedParcelId(p.id)}
                    className={`w-full text-left p-3.5 space-y-1 transition-colors ${
                      isSel ? 'bg-ms-brand-subtle' : 'hover:bg-ms-surface-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="font-semibold text-ms-ink truncate">
                        {p.revision.alias}
                      </span>
                      <StatusIndicator status={statusMeta.status} label={statusMeta.label} />
                    </div>
                    <div className="text-xs text-ms-muted font-mono tabular-nums">
                      {formatArea(p.revision.metrics.netM2, areaUnit)} · Rev {p.history.length}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-ms-surface border border-ms-border rounded-[8px] p-5 space-y-4 text-[13px]">
            {!selectedParcel || !qaAnalysis ? (
              <EmptyState
                title="No parcel revision selected"
                description="Select a parcel revision from the queue to inspect automated WGS84 checks and record an approval decision."
              />
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ms-border pb-3.5">
                  <div>
                    <h2 className="text-base font-semibold text-ms-ink">
                      {selectedParcel.revision.alias}
                    </h2>
                    <div className="font-mono text-xs text-ms-muted mt-0.5">
                      Parcel {selectedParcel.revision.parcelId} · Revision{' '}
                      {selectedParcel.revision.revisionId}
                    </div>
                  </div>
                  <StatusIndicator
                    status={qaAnalysis.analysis.valid ? 'approved' : 'rejected'}
                    label={
                      qaAnalysis.analysis.valid
                        ? 'Automated WGS84 Checks Passed'
                        : 'Geometry Issues Detected'
                    }
                  />
                </div>

                {/* Automated Findings List */}
                <div className="space-y-1.5 bg-ms-surface-secondary border border-ms-border rounded-[6px] p-3.5 text-xs">
                  <div className="font-semibold text-ms-ink">
                    Automated Geometry &amp; Evidence Findings
                  </div>
                  <ul className="list-disc pl-5 space-y-1 text-ms-secondary">
                    {qaAnalysis.findings.map((f, idx) => (
                      <li key={idx}>{f}</li>
                    ))}
                  </ul>
                </div>

                {existingReview && (
                  <NoticeBanner
                    tone={
                      existingReview.status === 'approved'
                        ? 'success'
                        : existingReview.status === 'changes_requested'
                          ? 'error'
                          : 'warning'
                    }
                  >
                    <div className="space-y-1">
                      <div className="font-semibold capitalize">
                        Latest Decision: {existingReview.status.replace('_', ' ')}
                      </div>
                      <div className="text-xs text-ms-secondary">{existingReview.notes}</div>
                      {existingReview.overrideReason && (
                        <div className="text-xs font-medium text-ms-warning">
                          Audited Override Reason: {existingReview.overrideReason}
                        </div>
                      )}
                      <div className="text-[11px] text-ms-muted font-mono">
                        {existingReview.reviewerName} ({existingReview.reviewerRole}) ·{' '}
                        {existingReview.reviewedAtUtc}
                      </div>
                    </div>
                  </NoticeBanner>
                )}

                {/* Approval Action Box (Strictly RBAC Gated by survey.approve) */}
                {!canApprove ? (
                  <NoticeBanner tone="warning">
                    Current role (<code className="font-mono">{currentRole}</code>) does not hold{' '}
                    <code className="font-mono">survey.approve</code> permission. Switch to Licensed
                    Surveyor, QA Reviewer, or Organisation Owner to record approvals.
                  </NoticeBanner>
                ) : (
                  <div className="space-y-3 pt-3 border-t border-ms-border">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-ms-ink">Reviewer Notes</span>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Record verification remarks, beacon closure checks, or required corrections…"
                        className="w-full px-3 py-2 border border-ms-border rounded-[6px] bg-ms-surface text-[13px] text-ms-ink placeholder:text-ms-muted"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-ms-ink">
                        Audited Override Reason (Required only if overriding failed checks)
                      </span>
                      <input
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Min 8 chars — written permanently to Tenant Audit Log"
                        className="w-full h-9 px-3 border border-ms-border rounded-[6px] bg-ms-surface text-[13px] text-ms-ink placeholder:text-ms-muted"
                      />
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        disabled={!qaAnalysis.analysis.valid}
                        onClick={() => submitDecision('approved')}
                      >
                        Approve Revision
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => submitDecision('changes_requested')}
                      >
                        Request Changes
                      </Button>
                      <Button
                        variant="outline"
                        disabled={overrideReason.trim().length < 8}
                        onClick={() => submitDecision('overridden')}
                      >
                        Record Audited Override
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SYNC POSTURE, CONFLICT RULES & TENANT AUDIT LEDGER */}
      {tab === 'sync-audit' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
            <div className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-2">
              <div className="font-semibold text-ms-ink flex items-center gap-2">
                <Database className="w-4 h-4 text-ms-brand" />
                Offline-First Local Storage &amp; Sync Policy
              </div>
              <p className="text-xs text-ms-secondary leading-relaxed">
                Markstone captures and computes WGS84 boundaries locally with zero mandatory login.
                Publishing to the Markstone REST API v1 is always an explicit operator action.
              </p>
              <div className="text-xs text-ms-muted pt-1 flex flex-wrap items-center gap-3">
                <span>
                  Local Portfolio: <strong className="text-ms-ink">{parcels.length} parcel(s)</strong>
                </span>
                <StatusIndicator status="active" label="Storage Recovery Guard Active" />
              </div>
            </div>

            <div className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-2">
              <div className="font-semibold text-ms-ink flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-ms-warning" />
                Deterministic Conflict Rules (Zero Silent Overwrites)
              </div>
              <ul className="list-disc pl-4 space-y-1 text-xs text-ms-secondary">
                <li>
                  <strong className="text-ms-ink">Immutable Observations:</strong> Field GNSS points
                  are append-only and never mutated during boundary editing.
                </li>
                <li>
                  <strong className="text-ms-ink">Boundary Revisions:</strong> Competing edits
                  preserve full revision lineage rather than silent last-write-wins overwrites.
                </li>
                <li>
                  <strong className="text-ms-ink">Approvals &amp; Revocations:</strong> Every QA
                  decision, share grant, revocation, and API key rotation appends to the audit log
                  below.
                </li>
              </ul>
            </div>
          </div>

          {/* Audit Ledger Table */}
          <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
            <div className="px-4 py-3 border-b border-ms-border flex items-center justify-between text-[13px]">
              <span className="font-semibold text-ms-ink">
                Tenant &amp; API Audit Ledger ({auditEvents.length + serverAudit.length} events)
              </span>
              <span className="text-xs text-ms-muted">Append-only local + server stream</span>
            </div>
            {!canReadAudit ? (
              <EmptyState
                title="Audit log access restricted"
                description={`Current role (${currentRole}) does not hold the audit.read permission.`}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                      <th className="py-2.5 px-4 font-medium">Timestamp UTC</th>
                      <th className="py-2.5 px-4 font-medium">Actor / Role</th>
                      <th className="py-2.5 px-4 font-medium">Action</th>
                      <th className="py-2.5 px-4 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ms-border">
                    {[
                      ...auditEvents.map((e) => ({
                        id: e.id,
                        ts: e.timestampUtc,
                        actor: `${e.actorName} (${e.actorRole})`,
                        action: e.action,
                        summary: e.summary,
                      })),
                      ...serverAudit.map((e) => ({
                        id: `srv-${e.id}`,
                        ts: e.timestampUtc,
                        actor: e.actor,
                        action: e.action,
                        summary: e.summary,
                      })),
                    ]
                      .sort((a, b) => b.ts.localeCompare(a.ts))
                      .slice(0, 40)
                      .map((row) => (
                        <tr key={row.id} className="hover:bg-ms-surface-hover">
                          <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-ms-muted whitespace-nowrap">
                            {row.ts}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-ms-secondary whitespace-nowrap">
                            {row.actor}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs text-ms-brand whitespace-nowrap">
                            {row.action}
                          </td>
                          <td className="py-2.5 px-4 text-ms-ink">{row.summary}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
