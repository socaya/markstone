import React, { useMemo, useState } from 'react';
import {
  Building2,
  Download,
  ExternalLink,
  Lock,
  ShieldCheck,
  Sliders,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { buildBoundaryExportPackage } from '../engine/boundaryPackage';
import { getActiveClientShares, isPlatformOperator } from '../engine/platformStore';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  AuditEventRecord,
  ClientDirectoryRecord,
  LocalParcelRecord,
  ModuleRegistryItem,
  SaasTierId,
  ShareGrantRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import {
  Button,
  EmptyState,
  MarkstoneLogo,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
} from './ui/DesignSystem';

interface ClientPortalSurfaceProps {
  clients: ClientDirectoryRecord[];
  selectedClientId: string;
  onSelectClientId: (clientId: string) => void;
  shareGrants: ShareGrantRecord[];
  parcels: LocalParcelRecord[];
  areaUnit: AreaUnit;
  onReturnToWorkspace: () => void;
}

export const ClientPortalSurface: React.FC<ClientPortalSurfaceProps> = ({
  clients,
  selectedClientId,
  onSelectClientId,
  shareGrants,
  parcels,
  areaUnit,
  onReturnToWorkspace,
}) => {
  const activeClient =
    clients.find((c) => c.id === selectedClientId) ?? clients[0] ?? null;

  const activeShares = useMemo(
    () => (activeClient ? getActiveClientShares(shareGrants, activeClient.id) : []),
    [shareGrants, activeClient]
  );

  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownloadSharedBoundary = async (grant: ShareGrantRecord) => {
    const parcel = parcels.find((p) => p.revision.parcelId === grant.parcelId);
    if (!parcel) return;
    setDownloadingId(grant.id);
    try {
      const pkg = await buildBoundaryExportPackage(parcel.revision, 3);
      const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${parcel.revision.alias.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-shared-boundary-v1.json`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={activeClient ? `${activeClient.name} — Client Portal` : 'Client Portal'}
        description="Read-only authorised surface showing exclusively parcel revisions actively shared with this client. Revoked shares are removed immediately."
        actions={
          <>
            <select
              aria-label="Preview client portal as"
              value={activeClient?.id ?? ''}
              onChange={(e) => onSelectClientId(e.target.value)}
              className="h-9 px-3 border border-ms-border rounded-[6px] bg-ms-surface text-[13px] text-ms-ink"
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  Client: {c.name}
                </option>
              ))}
            </select>
            <Button variant="outline" onClick={onReturnToWorkspace}>
              <ExternalLink className="w-3.5 h-3.5" />
              Return to Workspace
            </Button>
          </>
        }
      />

      {activeShares.length === 0 ? (
        <div className="bg-ms-surface border border-ms-border rounded-[8px]">
          <EmptyState
            title="No active shared revisions"
            description="No survey revisions are currently shared with this client, or previous shares have been revoked by the surveying practice."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeShares.map((grant) => {
            const parcel = parcels.find((p) => p.revision.parcelId === grant.parcelId);
            return (
              <div
                key={grant.id}
                className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-3 text-[13px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-ms-ink truncate">
                      {grant.parcelAlias}
                    </h2>
                    <div className="font-mono text-xs text-ms-muted mt-0.5">
                      Revision {grant.revisionId.slice(0, 14)}… · Granted by {grant.grantedBy}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-ms-brand shrink-0">
                    {parcel ? formatArea(parcel.revision.metrics.netM2, areaUnit) : '—'}
                  </span>
                </div>

                {parcel && (
                  <dl className="grid grid-cols-3 gap-3 bg-ms-surface-secondary border border-ms-border rounded-[6px] p-3 text-xs">
                    <div>
                      <dt className="text-ms-muted">Perimeter</dt>
                      <dd className="font-mono tabular-nums text-ms-ink font-medium mt-0.5">
                        {parcel.revision.metrics.outerM.toFixed(1)} m
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ms-muted">Method</dt>
                      <dd className="text-ms-ink font-medium truncate mt-0.5">
                        {parcel.revision.methods.join(', ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ms-muted">Expires</dt>
                      <dd className="font-mono tabular-nums text-ms-ink font-medium mt-0.5">
                        {grant.expiresAtUtc.slice(0, 10)}
                      </dd>
                    </div>
                  </dl>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-ms-secondary">
                    Indicative survey delivery — not a statutory title deed.
                  </span>
                  {grant.scope === 'view_and_download' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!parcel || downloadingId === grant.id}
                      onClick={() => handleDownloadSharedBoundary(grant)}
                    >
                      <Download className="w-3.5 h-3.5" />
                      {downloadingId === grant.id ? 'Building…' : 'Download Boundary JSON'}
                    </Button>
                  ) : (
                    <StatusIndicator status="active" label="View-only scope" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface PlatformOperatorSurfaceProps {
  currentRole: WorkspaceRole;
  workspaces: WorkspaceTenant[];
  modules: ModuleRegistryItem[];
  auditEvents: AuditEventRecord[];
  onToggleModule: (moduleKey: string) => void;
  onUpdateModuleTier: (moduleKey: string, tier: SaasTierId) => void;
  onUpdateWorkspaceTier: (workspaceId: string, tier: SaasTierId) => void;
  onReturnToWorkspace: () => void;
}

export const PlatformOperatorSurface: React.FC<PlatformOperatorSurfaceProps> = ({
  currentRole,
  workspaces,
  modules,
  auditEvents,
  onToggleModule,
  onUpdateModuleTier,
  onUpdateWorkspaceTier,
  onReturnToWorkspace,
}) => {
  if (!isPlatformOperator(currentRole)) {
    return (
      <div className="bg-ms-surface border border-ms-border rounded-[8px] p-10 text-center space-y-3">
        <Lock className="w-6 h-6 text-ms-error mx-auto" />
        <h1 className="text-base font-semibold text-ms-ink">
          Platform Operator Console Restricted
        </h1>
        <p className="text-[13px] text-ms-secondary max-w-md mx-auto">
          Access denied by default. The Platform Operator Console is strictly separated from
          subscriber workspaces and requires the <code className="font-mono text-ms-ink">platform_superadmin</code>{' '}
          role.
        </p>
        <div className="pt-1">
          <Button variant="primary" onClick={onReturnToWorkspace}>
            Return to Subscriber Workspace
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Platform Operator Console"
        description="Manage tenant organisations, enable or disable versioned modules, and control plan tier entitlements across the Markstone SaaS platform."
        actions={
          <div className="flex items-center gap-3">
            <MarkstoneLogo />
            <Button variant="outline" onClick={onReturnToWorkspace}>
              Exit Operator Console
            </Button>
          </div>
        }
      />

      <NoticeBanner tone="info">
        Restricted operator surface active for role{' '}
        <code className="font-mono font-medium">platform_superadmin</code>. Changes to module flags
        or workspace plan tiers immediately take effect in subscriber navigation.
      </NoticeBanner>

      {/* Tenant Workspaces */}
      <section className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
        <div className="px-4 py-3 border-b border-ms-border flex items-center justify-between gap-2 text-[13px] font-semibold text-ms-ink">
          <span className="inline-flex items-center gap-2">
            <Building2 className="w-4 h-4 text-ms-brand" />
            Tenant Workspaces ({workspaces.length})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                <th className="py-2.5 px-4 font-medium">Organisation</th>
                <th className="py-2.5 px-4 font-medium">Country</th>
                <th className="py-2.5 px-4 font-medium">Seats</th>
                <th className="py-2.5 px-4 font-medium">Plan Entitlement Tier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ms-border">
              {workspaces.map((ws) => (
                <tr key={ws.id} className="hover:bg-ms-surface-hover">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-ms-ink">{ws.name}</div>
                    <div className="font-mono text-xs text-ms-muted">{ws.slug}</div>
                  </td>
                  <td className="py-2.5 px-4 text-ms-secondary">{ws.country}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-ms-ink">
                    {ws.seatCount}
                  </td>
                  <td className="py-2.5 px-4">
                    <select
                      aria-label={`Plan tier for ${ws.name}`}
                      value={ws.tier}
                      onChange={(e) =>
                        onUpdateWorkspaceTier(ws.id, e.target.value as SaasTierId)
                      }
                      className="h-8 px-2.5 border border-ms-border rounded-[6px] bg-ms-surface text-xs text-ms-ink capitalize"
                    >
                      <option value="personal">Personal</option>
                      <option value="professional">Professional</option>
                      <option value="business">Business</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Versioned Module Registry & Entitlement Matrix */}
      <section className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
        <div className="px-4 py-3 border-b border-ms-border flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span className="font-semibold text-ms-ink inline-flex items-center gap-2">
            <Sliders className="w-4 h-4 text-ms-brand" />
            Versioned Module Registry ({modules.filter((m) => m.enabled).length}/{modules.length} enabled)
          </span>
          <span className="text-xs text-ms-muted">
            Live updates immediately reflect in subscriber sidebar
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                <th className="py-2.5 px-4 font-medium">Module</th>
                <th className="py-2.5 px-4 font-medium">Group</th>
                <th className="py-2.5 px-4 font-medium">Min Plan Tier</th>
                <th className="py-2.5 px-4 font-medium">Required RBAC</th>
                <th className="py-2.5 px-4 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ms-border">
              {modules.map((mod) => (
                <tr key={mod.key} className="hover:bg-ms-surface-hover">
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-ms-ink">
                      {mod.name}{' '}
                      <span className="font-mono text-[11px] text-ms-muted">v{mod.version}</span>
                    </div>
                    <div className="text-xs text-ms-secondary">{mod.description}</div>
                  </td>
                  <td className="py-2.5 px-4 text-ms-secondary whitespace-nowrap">{mod.group}</td>
                  <td className="py-2.5 px-4">
                    <select
                      aria-label={`Minimum plan tier for ${mod.name}`}
                      value={mod.minTier}
                      onChange={(e) =>
                        onUpdateModuleTier(mod.key, e.target.value as SaasTierId)
                      }
                      className="h-8 px-2.5 border border-ms-border rounded-[6px] bg-ms-surface text-xs text-ms-ink capitalize"
                    >
                      <option value="personal">Personal</option>
                      <option value="professional">Professional</option>
                      <option value="business">Business</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-ms-secondary">
                    {mod.requiredPermissions.length > 0
                      ? mod.requiredPermissions.join(', ')
                      : 'member'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onToggleModule(mod.key)}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium transition-colors ${
                        mod.enabled ? 'text-ms-brand' : 'text-ms-muted'
                      }`}
                    >
                      {mod.enabled ? (
                        <>
                          <ToggleRight className="w-5 h-5" />
                          Enabled
                        </>
                      ) : (
                        <>
                          <ToggleLeft className="w-5 h-5" />
                          Disabled
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Platform Audit Snapshot */}
      <section className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
        <div className="px-4 py-3 border-b border-ms-border font-semibold text-[13px] text-ms-ink flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-ms-brand" />
          Recent Platform Audit Events ({auditEvents.length})
        </div>
        <div className="divide-y divide-ms-border text-[13px]">
          {auditEvents.slice(0, 6).map((ev) => (
            <div key={ev.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0 truncate">
                <span className="font-mono text-xs text-ms-brand">{ev.action}</span>
                <span className="text-ms-muted mx-2">·</span>
                <span className="text-ms-ink">{ev.summary}</span>
              </div>
              <span className="font-mono tabular-nums text-xs text-ms-muted shrink-0">
                {ev.timestampUtc}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
