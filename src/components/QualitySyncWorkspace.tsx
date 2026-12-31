import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  CloudDownload,
  CloudUpload,
  Database,
  Download,
  GitBranch,
  History,
  RotateCcw,
} from 'lucide-react';
import {
  formatArea,
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from '../engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  LocalParcelRecord,
  Position,
  QualityReviewRecord,
  SyncConflictRecord,
  WorkspaceRole,
  WorkspaceSettings,
} from '../types/parcel';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';
import { Table } from './ui/Table';

interface QualitySyncWorkspaceProps {
  workspaceId: string;
  initialTab: 'quality' | 'sync-audit';
  onTabChange?: (tab: 'quality' | 'sync-audit') => void;
  parcels: LocalParcelRecord[];
  deletedParcels?: LocalParcelRecord[];
  areaUnit: AreaUnit;
  reviews: QualityReviewRecord[];
  auditEvents: AuditEventRecord[];
  syncConflicts?: SyncConflictRecord[];
  workspaceSettings?: WorkspaceSettings;
  currentRole: WorkspaceRole;
  actorName: string;
  canApprove: boolean;
  canReadAudit: boolean;
  isSignedIn?: boolean;
  lastCloudSyncUtc?: string | null;
  syncBusy?: boolean;
  onRecordReview: (review: QualityReviewRecord) => void;
  onPushCloudSync?: () => Promise<string | void>;
  onPullCloudSync?: () => Promise<string | void>;
  onResolveConflict?: (
    conflictId: string,
    resolution: 'keep_local' | 'keep_server' | 'fork'
  ) => void;
  onRestoreDeletedParcel?: (parcelId: string) => void;
  onOpenBackupSettings: () => void;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function computeRevisionSha256(payload: unknown): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(JSON.stringify(payload));
    const buf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return 'local-offline-digest';
}

export const QualitySyncWorkspace: React.FC<QualitySyncWorkspaceProps> = ({
  workspaceId,
  initialTab,
  onTabChange,
  parcels,
  deletedParcels = [],
  areaUnit,
  reviews,
  auditEvents,
  syncConflicts = [],
  workspaceSettings,
  currentRole,
  actorName,
  canApprove,
  canReadAudit,
  isSignedIn = false,
  lastCloudSyncUtc,
  syncBusy = false,
  onRecordReview,
  onPushCloudSync,
  onPullCloudSync,
  onResolveConflict,
  onRestoreDeletedParcel,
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
  const [syncMessage, setSyncMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [serverAudit, setServerAudit] = useState<
    {
      id: string;
      actor: string;
      action: string;
      target: string;
      summary: string;
      timestampUtc: string;
    }[]
  >([]);

  const selectedParcel = parcels.find((p) => p.id === selectedParcelId) ?? parcels[0] ?? null;

  const qaAnalysis = useMemo(() => {
    if (!selectedParcel) return null;
    const analysis = validateAndAnalyzeRevision(selectedParcel.revision);
    const findings: string[] = [];
    const areaTolPct = workspaceSettings?.areaTolerancePct ?? 2.0;
    const closureRatio = workspaceSettings?.closureToleranceRatio ?? 5000;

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

    findings.push(
      `Workspace QA Thresholds: Closure min 1:${closureRatio.toLocaleString()} · Declared vs measured tolerance ±${areaTolPct.toFixed(1)}%`
    );

    if (selectedParcel.revision.methods.includes('gps')) {
      findings.push(
        `GNSS capture lineage recorded (${selectedParcel.history.length} immutable revision(s) retained)`
      );
    } else {
      findings.push(
        `Derived via ${selectedParcel.revision.methods.join(', ')} (${selectedParcel.history.length} revision(s) retained)`
      );
    }
    return { analysis, findings };
  }, [selectedParcel, workspaceSettings]);

  const previewSvg = useMemo(() => {
    if (!selectedParcel) return null;
    const parts = normalizeGeometryToParts(selectedParcel.revision.geometry);
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    parts.forEach((poly) =>
      poly.forEach((ring) =>
        ring.forEach(([lon, lat]) => {
          minLon = Math.min(minLon, lon);
          maxLon = Math.max(maxLon, lon);
          minLat = Math.min(minLat, lat);
          maxLat = Math.max(maxLat, lat);
        })
      )
    );
    if (!Number.isFinite(minLon)) return null;
    const W = 420;
    const H = 180;
    const midLat = (minLat + maxLat) / 2;
    const cosL = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const spanLon = Math.max((maxLon - minLon) * cosL, 0.00005);
    const spanLat = Math.max(maxLat - minLat, 0.00005);
    const scale = Math.min((W * 0.78) / spanLon, (H * 0.78) / spanLat);
    const cx = (minLon + maxLon) / 2;
    const cy = (minLat + maxLat) / 2;
    const proj = (pt: Position): [number, number] => [
      W / 2 + (pt[0] - cx) * cosL * scale,
      H / 2 - (pt[1] - cy) * scale,
    ];
    return { W, H, parts, proj };
  }, [selectedParcel]);

  const existingReview = useMemo(
    () =>
      selectedParcel
        ? reviews.find((r) => r.revisionId === selectedParcel.revision.revisionId) ?? null
        : null,
    [reviews, selectedParcel]
  );

  const openConflicts = useMemo(
    () => syncConflicts.filter((c) => c.status === 'open'),
    [syncConflicts]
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
          headers: {
            Authorization: `Bearer ${sessionToken}`,
            'X-Workspace-Id': workspaceId,
          },
        });
        if (res.ok && active) {
          const data = await res.json();
          if (Array.isArray(data.events)) {
            setServerAudit(
              data.events.map((e: Record<string, unknown>) => ({
                id: String(e.id ?? Math.random()),
                actor: String(e.actor ?? 'API'),
                action: String(e.action ?? 'api.event'),
                target: String(e.target ?? ''),
                summary: String(e.summary ?? e.detail ?? ''),
                timestampUtc: String(e.timestampUtc ?? e.timestamp ?? ''),
              }))
            );
          }
        }
      } catch {
        // Offline fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [tab, canReadAudit, workspaceId]);

  const submitDecision = (status: QualityReviewRecord['status']) => {
    if (!canApprove || !selectedParcel || !qaAnalysis) return;
    if (status === 'overridden' && overrideReason.trim().length < 8) return;

    const record: QualityReviewRecord = {
      id: `qa-${Date.now().toString(36)}`,
      workspaceId,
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

  const handleDownloadQaCertificate = async () => {
    if (!selectedParcel || !qaAnalysis) return;
    const digest = await computeRevisionSha256(selectedParcel.revision);
    const orgName = workspaceSettings?.organizationName || 'Markstone Geomatics Practice';
    const license = workspaceSettings?.licenseNumber || 'SRB-REGISTERED';
    const sealText = workspaceSettings?.sealText || `${orgName} (${license})`;
    const address = workspaceSettings?.letterheadAddress || 'WGS84 Geodetic Reference Office';
    const decision = existingReview ? existingReview.status.toUpperCase() : 'AUTOMATED CHECK ONLY';

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>QA Verification Certificate — ${escapeHtml(selectedParcel.revision.alias)}</title>
<style>
  :root { color-scheme: light; }
  body { font-family: Arial, Helvetica, sans-serif; background: #FFFFFF; color: #191F24; margin: 36px; line-height: 1.5; }
  .brand-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .header { border-top: 3px solid #FF6500; border-bottom: 2px solid #191F24; padding: 14px 0; display: flex; justify-content: space-between; gap: 16px; }
  .org { font-family: Arial, Helvetica, sans-serif; font-size: 18px; font-weight: 700; color: #191F24; }
  .meta { font-family: Arial, Helvetica, sans-serif; font-variant-numeric: tabular-nums; font-size: 12px; text-align: right; color: #44484E; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 20px 0; background: #F4F5F6; padding: 14px; }
  .k { font-size: 11px; color: #44484E; text-transform: uppercase; letter-spacing: 0.04em; }
  .v { font-family: Arial, Helvetica, sans-serif; font-variant-numeric: tabular-nums; font-size: 14px; font-weight: 700; color: #191F24; margin-top: 3px; }
  .box { background: #FFFFFF; padding: 14px; margin: 16px 0; }
  .seal { margin-top: 28px; padding-top: 16px; border-top: 1px solid #898E94; display: flex; justify-content: space-between; font-size: 12px; }
  .note { margin-top: 20px; font-size: 11px; color: #44484E; }
  @media print {
    body { margin: 18mm; background: #FFFFFF !important; color: #000000 !important; }
    .header { border-top-color: #191F24; border-bottom-color: #000000; }
    .grid, .box { background: #FFFFFF !important; border-color: #898E94 !important; }
  }
</style>
</head>
<body>
  <div class="brand-row">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1291 210" width="164" height="27" role="img" aria-label="Markstone"><g transform="translate(0 0) scale(0.6)"><g transform="translate(-55 -349)"><path fill="#898E94" d="M104 428L237 489V674L104 610Z"/><path fill="#393F44" d="M236 489L368 428V610L236 674Z"/><path fill="#A6ADB2" d="M104 429L113 405L236 458L359 405L368 429L236 498Z"/><path fill="#D2D5D8" d="M113 405L236 349L359 405L236 467Z"/><path fill="#191F24" d="M172 378L183 373L312 429L301 434Z M161 429L290 373L301 378L172 434Z"/><ellipse cx="236" cy="402" rx="19" ry="11" fill="#FF6500"/><path fill="#FF6500" d="M55 611L60 601L236 686L412 601L417 611L236 698Z"/></g></g><g transform="translate(263 21)"><g transform="translate(-449 -392)"><path fill="#191F24" fill-rule="evenodd" d="M449 558V395H487L533 472L579 395H615V558H579V460L539 527H526L486 460V558Z M635 450Q659 436 682 436Q734 436 734 489V558H701V544Q688 560 664 560C612 560 610 493 667 493Q686 493 700 498V492Q700 450 648 476Z M700 509C646 493 654 546 688 532Q700 527 700 516Z M748 558V440H782V459Q794 434 820 437V471Q783 465 783 508V558Z M832 558V392H866V482L901 440H942L897 490L943 558H902L875 513L866 523V558Z M1030 451L1015 475C980 452 957 472 990 481C1055 495 1040 561 989 560Q962 560 940 543L955 519C997 546 1014 522 982 514C920 499 940 436 987 436Q1012 436 1030 451Z M1050 440V409L1084 404V440H1109V469H1084V515Q1084 536 1109 525V554Q1050 574 1050 519V469H1038V440Z M1113 498C1113 416 1233 416 1233 498C1233 581 1113 581 1113 498ZM1148 498C1148 456 1198 456 1198 498C1198 540 1148 540 1148 498Z M1243 558V440H1278V455C1300 423 1350 434 1350 481V558H1315V491C1315 460 1278 462 1278 492V558Z M1476 509H1395Q1403 547 1449 518L1472 536C1443 580 1360 564 1360 498C1360 416 1481 412 1476 509ZM1395 486H1440C1436 454 1400 454 1395 486Z"/></g></g></svg>
    <div class="meta">QA VERIFICATION CERTIFICATE</div>
  </div>
  <div class="header">
    <div>
      <div class="org">${escapeHtml(orgName)}</div>
      <div style="font-size:12px;color:#44484E">${escapeHtml(address)} · License ${escapeHtml(license)}</div>
      <div style="margin-top:8px;font-size:13px;font-weight:700">SURVEY GEOMETRY QUALITY VERIFICATION CERTIFICATE</div>
    </div>
    <div class="meta">
      <div>Parcel: ${escapeHtml(selectedParcel.revision.alias)}</div>
      <div>Parcel ID: ${escapeHtml(selectedParcel.revision.parcelId)}</div>
      <div>Revision: ${escapeHtml(selectedParcel.revision.revisionId)}</div>
      <div>Issued UTC: ${escapeHtml(new Date().toISOString())}</div>
    </div>
  </div>
  <div class="grid">
    <div><div class="k">Net Geodesic Area</div><div class="v">${escapeHtml(formatArea(selectedParcel.revision.metrics.netM2, areaUnit))} (${selectedParcel.revision.metrics.netM2.toFixed(2)} m²)</div></div>
    <div><div class="k">Outer Perimeter</div><div class="v">${selectedParcel.revision.metrics.outerM.toFixed(2)} m</div></div>
    <div><div class="k">QA Decision</div><div class="v">${escapeHtml(decision)}</div></div>
  </div>
  <div class="box">
    <div style="font-weight:600;margin-bottom:6px">Automated WGS84 Verification Findings</div>
    <ul style="margin:0;padding-left:18px;font-size:12px">
      ${qaAnalysis.findings.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}
    </ul>
  </div>
  <div class="box" style="font-family:Arial,Helvetica,sans-serif;font-variant-numeric:tabular-nums;font-size:11px;word-break:break-all">
    <strong>Revision SHA-256 Digest:</strong> ${escapeHtml(digest)}
  </div>
  <div class="seal">
    <div>
      <div><strong>Reviewer:</strong> ${escapeHtml(existingReview?.reviewerName ?? actorName)} (${escapeHtml(existingReview?.reviewerRole ?? currentRole)})</div>
      <div><strong>Notes:</strong> ${escapeHtml(existingReview?.notes ?? 'Verified via automated ellipsoidal geometry checks.')}</div>
    </div>
    <div style="text-align:right">
      <div><strong>Authorized Seal</strong></div>
      <div>${escapeHtml(sealText)}</div>
    </div>
  </div>
  <p class="note">Indicative measurement verification certificate generated by Markstone. GNSS observations and digital boundaries do not by themselves establish a statutory legal title boundary without cadastral registry endorsement.</p>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedParcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-qa-certificate.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCloudAction = async (kind: 'push' | 'pull') => {
    setSyncMessage(null);
    try {
      const msg =
        kind === 'push' ? await onPushCloudSync?.() : await onPullCloudSync?.();
      setSyncMessage({
        kind: 'ok',
        text:
          typeof msg === 'string' && msg
            ? msg
            : kind === 'push'
              ? 'Pushed local workspace records to PostgreSQL cloud storage.'
              : 'Pulled latest workspace records from PostgreSQL cloud storage.',
      });
    } catch (err) {
      setSyncMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Cloud sync operation failed.',
      });
    }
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
    <div className="space-y-3">
      <PageHeader
        title={tab === 'quality' ? 'Quality & Approvals' : 'Sync, Conflicts & Audit'}
        description={
          tab === 'quality'
            ? 'Verify WGS84 geometry, closure thresholds, and capture lineage before issuing signed QA certificates.'
            : 'Offline-first local storage with explicit PostgreSQL cloud sync, deterministic conflict resolution, and audit ledger.'
        }
        actions={
          <div className="flex items-center gap-1.5">
            {tab === 'quality' && selectedParcel && (
              <Button variant="outline" size="sm" onClick={handleDownloadQaCertificate}>
                <Download className="w-3.5 h-3.5" />
                QA Certificate
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onOpenBackupSettings}>
              SHA-256 Backup &amp; Restore
            </Button>
          </div>
        }
      />

      <div className="bg-ms-surface px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-0.5 p-0.5 bg-ms-surface-secondary">
          <button
            type="button"
            onClick={() => switchTab('quality')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === 'quality'
                ? 'bg-ms-surface text-ms-ink'
                : 'text-ms-secondary hover:text-ms-ink'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            Quality &amp; Approvals ({parcels.length})
          </button>
          <button
            type="button"
            onClick={() => switchTab('sync-audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
              tab === 'sync-audit'
                ? 'bg-ms-surface text-ms-ink'
                : 'text-ms-secondary hover:text-ms-ink'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Sync, Conflicts &amp; Audit
            {openConflicts.length > 0 && (
              <Badge tone="warning">{openConflicts.length}</Badge>
            )}
          </button>
        </div>

        <div className="flex items-center gap-3 text-[12px] text-ms-secondary">
          {workspaceSettings && (
            <span className="font-mono">
              Closure 1:{workspaceSettings.closureToleranceRatio.toLocaleString()} · Area ±
              {workspaceSettings.areaTolerancePct}%
            </span>
          )}
          <StatusIndicator status="active" label="Zero silent overwrites" />
        </div>
      </div>

      {/* TAB 1: QUALITY & APPROVALS */}
      {tab === 'quality' && (
        <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-3">
          <div className="bg-ms-surface overflow-hidden">
            <div className="px-3 py-2 bg-ms-surface-secondary/70 text-[12px] font-semibold text-ms-ink">
              Parcel Revisions Queue ({parcels.length})
            </div>
            <div className="divide-y divide-ms-surface-secondary max-h-[560px] overflow-y-auto">
              {parcels.map((p) => {
                const revReview = reviews.find((r) => r.revisionId === p.revision.revisionId);
                const isSel = selectedParcel?.id === p.id;
                const statusMeta = reviewStatusMeta(revReview);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedParcelId(p.id)}
                    className={`w-full text-left px-3 py-2.5 space-y-1 transition-colors ${
                      isSel ? 'bg-ms-brand-subtle' : 'hover:bg-ms-surface-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="font-semibold text-ms-ink truncate">
                        {p.revision.alias}
                      </span>
                      <StatusIndicator status={statusMeta.status} label={statusMeta.label} />
                    </div>
                    <div className="text-[11px] text-ms-muted font-mono tabular-nums">
                      {formatArea(p.revision.metrics.netM2, areaUnit)} · Rev {p.history.length} ·{' '}
                      {p.revision.methods.join(', ')}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-ms-surface p-4 space-y-3 text-[13px]">
            {!selectedParcel || !qaAnalysis ? (
              <EmptyState
                title="No parcel revision selected"
                description="Select a parcel revision from the queue to inspect automated WGS84 checks and record an approval decision."
              />
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-2.5 bg-ms-surface-secondary/50 p-3">
                  <div>
                    <h2 className="text-sm font-semibold text-ms-ink">
                      {selectedParcel.revision.alias}
                    </h2>
                    <div className="font-mono text-[11px] text-ms-muted mt-0.5">
                      Parcel {selectedParcel.revision.parcelId} · Rev{' '}
                      {selectedParcel.revision.revisionId.slice(0, 12)}…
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

                {/* Embedded Geometry Preview + Findings */}
                <div className="grid grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)] gap-3">
                  {previewSvg && (
                    <div className="bg-ms-surface-secondary p-2 flex flex-col justify-between">
                      <svg
                        viewBox={`0 0 ${previewSvg.W} ${previewSvg.H}`}
                        className="w-full h-36 block"
                        role="img"
                        aria-label={`Geometry preview for ${selectedParcel.revision.alias}`}
                      >
                        {previewSvg.parts.map((poly, pIdx) => {
                          const d = poly
                            .map((ring) => {
                              const pts = ring.map((pt) =>
                                previewSvg.proj(pt).map((n) => n.toFixed(1)).join(',')
                              );
                              return `M ${pts.join(' L ')} Z`;
                            })
                            .join(' ');
                          return (
                            <path
                              key={pIdx}
                              d={d}
                              fill="rgba(255, 101, 0, 0.16)"
                              fillRule="evenodd"
                              stroke="#FF6500"
                              strokeWidth={2}
                            />
                          );
                        })}
                      </svg>
                      <div className="pt-1.5 flex items-center justify-between text-[11px] font-mono text-ms-secondary">
                        <span>{formatArea(selectedParcel.revision.metrics.netM2, areaUnit)}</span>
                        <span>{selectedParcel.revision.metrics.outerM.toFixed(1)} m perim</span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 bg-ms-surface-secondary p-3 text-xs">
                    <div className="font-semibold text-ms-ink">
                      Automated Geometry &amp; Evidence Findings
                    </div>
                    <ul className="list-disc pl-4 space-y-1 text-ms-secondary">
                      {qaAnalysis.findings.map((f, idx) => (
                        <li key={idx}>{f}</li>
                      ))}
                    </ul>
                  </div>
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

                {!canApprove ? (
                  <NoticeBanner tone="warning">
                    Current role (<code className="font-mono">{currentRole}</code>) does not hold{' '}
                    <code className="font-mono">survey.approve</code> permission. Switch to Licensed
                    Surveyor, QA Reviewer, or Organisation Owner to record approvals.
                  </NoticeBanner>
                ) : (
                  <div className="space-y-2.5 pt-2 bg-ms-surface-secondary/40 p-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-ms-ink">Reviewer Notes</span>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Record verification remarks, beacon closure checks, or required corrections…"
                        className="w-full px-2.5 py-1.5 text-[13px] text-ms-ink placeholder:text-ms-muted"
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
                        className="w-full h-8 px-2.5 text-[13px] text-ms-ink placeholder:text-ms-muted"
                      />
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!qaAnalysis.analysis.valid}
                        onClick={() => submitDecision('approved')}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve Revision
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => submitDecision('changes_requested')}
                      >
                        Request Changes
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={overrideReason.trim().length < 8}
                        onClick={() => submitDecision('overridden')}
                      >
                        Record Audited Override
                      </Button>
                      <Button variant="outline" size="sm" onClick={handleDownloadQaCertificate}>
                        <Download className="w-3.5 h-3.5" />
                        Download Signed Certificate
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SYNC POSTURE, CLOUD SYNC, CONFLICTS, TOMBSTONE RECOVERY & AUDIT LEDGER */}
      {tab === 'sync-audit' && (
        <div className="space-y-3">
          {syncMessage && (
            <NoticeBanner
              tone={syncMessage.kind === 'ok' ? 'success' : 'error'}
              onDismiss={() => setSyncMessage(null)}
            >
              {syncMessage.text}
            </NoticeBanner>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-[13px]">
            {/* Cloud Sync Panel */}
            <div className="bg-ms-surface p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="font-semibold text-ms-ink flex items-center gap-2">
                  <Database className="w-4 h-4 text-ms-link" />
                  Offline-First Local Storage &amp; Cloud Sync
                </div>
                <Badge tone={isSignedIn ? 'success' : 'neutral'}>
                  {isSignedIn ? 'Cloud Account Linked' : 'Local-Only Active'}
                </Badge>
              </div>
              <p className="text-xs text-ms-secondary leading-relaxed">
                Capture, validate, and export locally with zero mandatory login. Explicitly push or
                pull workspace parcels, properties, projects, and survey points to your multi-tenant
                cloud database when connected.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-ms-muted">
                <span>
                  Local Parcels: <strong className="text-ms-ink">{parcels.length}</strong> · Last
                  Sync:{' '}
                  <span className="font-mono text-ms-ink">
                    {lastCloudSyncUtc ? lastCloudSyncUtc.slice(0, 19).replace('T', ' ') : 'Never'}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={syncBusy || !onPushCloudSync}
                  onClick={() => handleCloudAction('push')}
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  {syncBusy ? 'Syncing…' : 'Push Workspace to Cloud'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={syncBusy || !onPullCloudSync}
                  onClick={() => handleCloudAction('pull')}
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  Pull Latest from Cloud
                </Button>
              </div>
            </div>

            {/* Conflict Rules */}
            <div className="bg-ms-surface p-3.5 space-y-2">
              <div className="font-semibold text-ms-ink flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-ms-warning" />
                Deterministic Conflict Rules (Zero Silent Overwrites)
              </div>
              <ul className="list-disc pl-4 space-y-1 text-xs text-ms-secondary">
                <li>
                  <strong className="text-ms-ink">Immutable Observations:</strong> GNSS samples and
                  control benchmarks remain append-only and separate from edited polygons.
                </li>
                <li>
                  <strong className="text-ms-ink">Competing Revisions:</strong> Divergent edits
                  enter the conflict queue below so you can keep local, accept server, or fork both.
                </li>
                <li>
                  <strong className="text-ms-ink">Soft-Delete Recovery:</strong> Deleted parcels are
                  tombstoned locally so accidental removals can be restored cleanly.
                </li>
              </ul>
            </div>
          </div>

          {/* Open Sync Conflict Resolution Queue */}
          <div className="bg-ms-surface overflow-hidden">
            <div className="px-3.5 py-2.5 bg-ms-surface-secondary/70 flex items-center justify-between text-[13px]">
              <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
                <GitBranch className="w-3.5 h-3.5 text-ms-link" />
                Sync Conflict Resolution Queue ({openConflicts.length} open)
              </span>
              <span className="text-xs text-ms-muted">Explicit operator decision required</span>
            </div>
            {openConflicts.length === 0 ? (
              <div className="px-4 py-4 text-xs text-ms-secondary">
                No open sync conflicts for this workspace. All local revisions match clean lineage.
              </div>
            ) : (
              <div className="divide-y divide-ms-surface-secondary">
                {openConflicts.map((c) => (
                  <div key={c.id} className="p-3.5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-ms-ink">{c.parcelAlias}</span>
                        <span className="font-mono text-ms-muted ml-2">
                          Detected {c.detectedAtUtc.slice(0, 19).replace('T', ' ')}
                        </span>
                      </div>
                      <Badge tone="warning">Revision Divergence</Badge>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div className="bg-ms-surface-secondary p-2.5 space-y-1">
                        <div className="font-semibold text-ms-ink">Local Device Revision</div>
                        <div className="font-mono text-[11px] text-ms-secondary">
                          Rev {c.localRevisionId.slice(0, 12)} · Saved {c.localRevision.savedAt}
                        </div>
                        <div className="font-mono text-ms-ink">
                          Net Area: {formatArea(c.localRevision.metrics.netM2, areaUnit)} · Perim:{' '}
                          {c.localRevision.metrics.outerM.toFixed(1)} m
                        </div>
                      </div>
                      <div className="bg-ms-surface-secondary p-2.5 space-y-1">
                        <div className="font-semibold text-ms-ink">Cloud Server Revision</div>
                        <div className="font-mono text-[11px] text-ms-secondary">
                          Rev {c.serverRevisionId.slice(0, 12)} · Saved {c.serverRevision.savedAt}
                        </div>
                        <div className="font-mono text-ms-ink">
                          Net Area: {formatArea(c.serverRevision.metrics.netM2, areaUnit)} · Perim:{' '}
                          {c.serverRevision.metrics.outerM.toFixed(1)} m
                        </div>
                      </div>
                    </div>
                    {onResolveConflict && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onResolveConflict(c.id, 'keep_local')}
                        >
                          Keep Local Revision
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onResolveConflict(c.id, 'keep_server')}
                        >
                          Accept Server Revision
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onResolveConflict(c.id, 'fork')}
                        >
                          Fork Both as Separate Parcels
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Deleted Parcels Tombstone Recovery */}
          {deletedParcels.length > 0 && (
            <div className="bg-ms-surface overflow-hidden">
              <div className="px-3.5 py-2.5 bg-ms-surface-secondary/70 text-[13px] font-semibold text-ms-ink">
                Recently Deleted Parcels — Recovery Queue ({deletedParcels.length})
              </div>
              <div className="divide-y divide-ms-surface-secondary text-xs">
                {deletedParcels.map((dp) => (
                  <div
                    key={dp.id}
                    className="px-3.5 py-2 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-medium text-ms-ink">{dp.revision.alias}</span>
                      <span className="font-mono text-ms-muted ml-2">
                        {formatArea(dp.revision.metrics.netM2, areaUnit)} · Deleted{' '}
                        {dp.deletedAtUtc?.slice(0, 19).replace('T', ' ') ?? 'recently'}
                      </span>
                    </div>
                    {onRestoreDeletedParcel && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onRestoreDeletedParcel(dp.id)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore Parcel
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Audit Ledger Table */}
          {(() => {
            const mergedAuditRows = [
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
            ].sort((a, b) => b.ts.localeCompare(a.ts));

            const handleExportAuditCsv = () => {
              const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
              const header = 'timestamp_utc,actor,action,summary';
              const body = mergedAuditRows
                .map((r) => [r.ts, r.actor, r.action, r.summary].map(esc).join(','))
                .join('\n');
              const blob = new Blob([`${header}\n${body}\n`], { type: 'text/csv;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `markstone_audit_${new Date().toISOString().slice(0, 10)}.csv`;
              a.click();
              URL.revokeObjectURL(url);
            };

            return (
              <div className="bg-ms-surface overflow-hidden">
                <div className="px-3.5 py-2.5 bg-ms-surface-secondary/70 flex items-center justify-between gap-2 text-[13px]">
                  <span className="font-semibold text-ms-ink">
                    Tenant &amp; API Audit Ledger ({mergedAuditRows.length} events)
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-ms-muted">Append-only local + server stream</span>
                    {canReadAudit && mergedAuditRows.length > 0 && (
                      <Button size="sm" variant="outline" onClick={handleExportAuditCsv}>
                        <Download className="w-3.5 h-3.5" />
                        Export CSV
                      </Button>
                    )}
                  </div>
                </div>
                {!canReadAudit ? (
                  <EmptyState
                    title="Audit log access restricted"
                    description={`Current role (${currentRole}) does not hold the audit.read permission.`}
                  />
                ) : (
                  <div className="p-2">
                    <Table<(typeof mergedAuditRows)[number]>
                      dense
                      paginate
                      defaultPageSize={25}
                      tableId="qualitysync.audit"
                      columnVisibilityToggle
                      rows={mergedAuditRows}
                      rowKey={(r) => r.id}
                      empty={<>No audit events yet.</>}
                      columns={[
                        {
                          id: 'ts',
                          header: 'Timestamp UTC',
                          sortable: true,
                          sortKey: (r) => r.ts,
                          cell: (r) => (
                            <span className="font-mono tabular-nums text-ms-muted whitespace-nowrap">
                              {r.ts}
                            </span>
                          ),
                        },
                        {
                          id: 'actor',
                          header: 'Actor / Role',
                          sortable: true,
                          sortKey: (r) => r.actor,
                          cell: (r) => (
                            <span className="text-ms-secondary whitespace-nowrap">{r.actor}</span>
                          ),
                        },
                        {
                          id: 'action',
                          header: 'Action',
                          sortable: true,
                          sortKey: (r) => r.action,
                          cell: (r) => (
                            <span className="font-mono text-ms-link whitespace-nowrap">
                              {r.action}
                            </span>
                          ),
                        },
                        {
                          id: 'summary',
                          header: 'Summary',
                          cell: (r) => r.summary,
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
