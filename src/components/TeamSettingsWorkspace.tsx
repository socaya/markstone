import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  CloudUpload,
  Database,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import type { PlatformState } from '../engine/platformStore';
import {
  appendAuditEvent,
  defaultSettingsFor,
  hasPermission,
  ROLE_LABELS,
} from '../engine/platformStore';
import { getOfflineBlobStats } from '../engine/offlineBlobDb';
import type {
  AreaUnit,
  LengthUnit,
  WorkspaceMemberRecord,
  WorkspaceRole,
  WorkspaceSettings,
} from '../types/parcel';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  SectionCard,
  StatusIndicator,
} from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';
import { Table } from './ui/Table';

interface Props {
  mode: 'team' | 'settings';
  platform: PlatformState;
  onUpdatePlatform: (next: PlatformState) => void;
  onChangeAreaUnit?: (unit: AreaUnit) => void;
  onChangeLengthUnit?: (unit: LengthUnit) => void;
  onSyncPush?: () => Promise<void>;
  onSyncPull?: () => Promise<void>;
  syncBusy?: boolean;
  userEmail?: string | null;
}

const ASSIGNABLE_ROLES: WorkspaceRole[] = [
  'org_owner',
  'licensed_surveyor',
  'qa_reviewer',
  'field_surveyor',
  'client_viewer',
];

export const TeamSettingsWorkspace: React.FC<Props> = ({
  mode,
  platform,
  onUpdatePlatform,
  onChangeAreaUnit,
  onChangeLengthUnit,
  onSyncPush,
  onSyncPull,
  syncBusy = false,
  userEmail,
}) => {
  const activeWs =
    platform.workspaces.find((w) => w.id === platform.activeWorkspaceId) ?? platform.workspaces[0];
  const wsMembers = platform.members.filter((m) => m.workspaceId === activeWs.id);
  const canManageTeam = hasPermission(platform.activeRole, 'team.manage');
  const canManageWorkspace = hasPermission(platform.activeRole, 'workspace.manage');

  const [inviteOpen, setInviteOpen] = useState(false);
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState<WorkspaceRole>('field_surveyor');
  const [invLicense, setInvLicense] = useState('');
  const [invDept, setInvDept] = useState('Field Survey');
  const [feedback, setFeedback] = useState<string | null>(null);

  const initialSettings: WorkspaceSettings =
    activeWs.settings ?? defaultSettingsFor(activeWs.name, 'SRB-PENDING', activeWs.country);
  const [settingsDraft, setSettingsDraft] = useState<WorkspaceSettings>(initialSettings);
  const [blobStats, setBlobStats] = useState<{ count: number; totalBytes: number }>({
    count: 0,
    totalBytes: 0,
  });

  useEffect(() => {
    setSettingsDraft(
      activeWs.settings ?? defaultSettingsFor(activeWs.name, 'SRB-PENDING', activeWs.country)
    );
    void getOfflineBlobStats(activeWs.id).then(setBlobStats);
  }, [activeWs.id, activeWs.name, activeWs.country, activeWs.settings]);

  const seatLimit = activeWs.seatLimit ?? 10;
  const activeSeats = wsMembers.filter((m) => m.status !== 'suspended').length;

  const handleInviteMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim() || !invEmail.trim()) return;
    if (activeSeats >= seatLimit) {
      setFeedback(
        `Seat limit reached (${activeSeats}/${seatLimit}). Upgrade plan tier or suspend an inactive seat first.`
      );
      return;
    }
    const member: WorkspaceMemberRecord = {
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      workspaceId: activeWs.id,
      fullName: invName.trim(),
      email: invEmail.trim().toLowerCase(),
      role: invRole,
      licenseNumber: invLicense.trim(),
      department: invDept.trim() || 'Field Survey',
      status: 'invited',
      invitedBy: userEmail || ROLE_LABELS[platform.activeRole],
      createdAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    const nextWs = platform.workspaces.map((w) =>
      w.id === activeWs.id ? { ...w, seatCount: activeSeats + 1 } : w
    );
    const updated = appendAuditEvent(
      { ...platform, workspaces: nextWs, members: [member, ...platform.members] },
      {
        actorName: userEmail || ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'team.member.invited',
        targetType: 'member',
        targetId: member.id,
        summary: `Invited ${member.fullName} (${member.email}) as ${ROLE_LABELS[member.role]}.`,
      }
    );
    onUpdatePlatform(updated);
    setInvName('');
    setInvEmail('');
    setInvLicense('');
    setInviteOpen(false);
    setFeedback(`Invitation recorded for ${member.fullName} (${ROLE_LABELS[member.role]}).`);
  };

  const updateMember = (id: string, patch: Partial<WorkspaceMemberRecord>, summary: string) => {
    const nextMembers = platform.members.map((m) => (m.id === id ? { ...m, ...patch } : m));
    const activeCount = nextMembers.filter(
      (m) => m.workspaceId === activeWs.id && m.status !== 'suspended'
    ).length;
    const nextWs = platform.workspaces.map((w) =>
      w.id === activeWs.id ? { ...w, seatCount: activeCount } : w
    );
    const updated = appendAuditEvent(
      { ...platform, workspaces: nextWs, members: nextMembers },
      {
        actorName: userEmail || ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'team.member.updated',
        targetType: 'member',
        targetId: id,
        summary,
      }
    );
    onUpdatePlatform(updated);
    setFeedback(summary);
  };

  const removeMember = (m: WorkspaceMemberRecord) => {
    const nextMembers = platform.members.filter((x) => x.id !== m.id);
    const activeCount = nextMembers.filter(
      (x) => x.workspaceId === activeWs.id && x.status !== 'suspended'
    ).length;
    const nextWs = platform.workspaces.map((w) =>
      w.id === activeWs.id ? { ...w, seatCount: activeCount } : w
    );
    const updated = appendAuditEvent(
      { ...platform, workspaces: nextWs, members: nextMembers },
      {
        actorName: userEmail || ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'team.member.removed',
        targetType: 'member',
        targetId: m.id,
        summary: `Removed ${m.fullName} from ${activeWs.name}.`,
      }
    );
    onUpdatePlatform(updated);
    setFeedback(`Removed ${m.fullName} from workspace roster.`);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const nextWorkspaces = platform.workspaces.map((w) =>
      w.id === activeWs.id
        ? {
            ...w,
            name: settingsDraft.organizationName.trim() || w.name,
            defaultUnit: settingsDraft.defaultAreaUnit,
            settings: settingsDraft,
          }
        : w
    );
    const updated = appendAuditEvent(
      { ...platform, workspaces: nextWorkspaces },
      {
        actorName: userEmail || ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'workspace.settings.updated',
        targetType: 'workspace',
        targetId: activeWs.id,
        summary: `Updated firm letterhead, seal (${settingsDraft.licenseNumber}), and defaults for ${settingsDraft.organizationName}.`,
      }
    );
    onUpdatePlatform(updated);
    onChangeAreaUnit?.(settingsDraft.defaultAreaUnit);
    onChangeLengthUnit?.(settingsDraft.defaultLengthUnit);
    setFeedback('Workspace profile, surveyor seal, and measurement defaults saved.');
  };

  if (mode === 'team') {
    return (
      <div className="space-y-2.5">
        <PageHeader
          title="Team & Staff Management"
          description={`Manage licensed surveyors, QA reviewers, field crews, and seat allocation for ${activeWs.name}.`}
          actions={
            canManageTeam ? (
              <Button variant="primary" size="sm" onClick={() => setInviteOpen(true)}>
                <UserPlus className="w-3.5 h-3.5" />
                Invite Member
              </Button>
            ) : undefined
          }
        />

        {feedback && (
          <NoticeBanner tone="success">
            <div className="flex items-center justify-between gap-2">
              <span>{feedback}</span>
              <button
                type="button"
                className="text-[11px] font-semibold underline"
                onClick={() => setFeedback(null)}
              >
                Dismiss
              </button>
            </div>
          </NoticeBanner>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="bg-ms-surface p-2.5">
            <div className="text-[11px] text-ms-muted">Allocated Seats</div>
            <div className="text-lg font-bold font-mono text-ms-ink mt-0.5">
              {activeSeats} / {seatLimit}
            </div>
            <div className="w-full h-1.5 bg-ms-surface-secondary mt-1.5 overflow-hidden">
              <div
                className="h-full bg-ms-brand"
                style={{ width: `${Math.min(100, (activeSeats / Math.max(1, seatLimit)) * 100)}%` }}
              />
            </div>
          </div>
          <div className="bg-ms-surface p-2.5">
            <div className="text-[11px] text-ms-muted">Licensed Approvers</div>
            <div className="text-lg font-bold font-mono text-ms-ink mt-0.5">
              {
                wsMembers.filter(
                  (m) =>
                    m.status === 'active' &&
                    (m.role === 'org_owner' ||
                      m.role === 'licensed_surveyor' ||
                      m.role === 'qa_reviewer')
                ).length
              }
            </div>
            <div className="text-[11px] text-ms-muted mt-0.5">Hold survey.approve authority</div>
          </div>
          <div className="bg-ms-surface p-2.5">
            <div className="text-[11px] text-ms-muted">Field Surveyors</div>
            <div className="text-lg font-bold font-mono text-ms-ink mt-0.5">
              {wsMembers.filter((m) => m.role === 'field_surveyor').length}
            </div>
            <div className="text-[11px] text-ms-muted mt-0.5">RTK & walk-track capture</div>
          </div>
          <div className="bg-ms-surface p-2.5">
            <div className="text-[11px] text-ms-muted">Pending Invites</div>
            <div className="text-lg font-bold font-mono text-ms-ink mt-0.5">
              {wsMembers.filter((m) => m.status === 'invited').length}
            </div>
            <div className="text-[11px] text-ms-muted mt-0.5">Workspace tier: {activeWs.tier}</div>
          </div>
        </div>

        <Dialog
          open={inviteOpen && canManageTeam}
          onClose={() => setInviteOpen(false)}
          title="Invite Team Member"
          description="Assign RBAC role and professional registration details."
          size="lg"
          footer={
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form="invite-member-form" variant="primary" size="sm">
                <Plus className="w-3.5 h-3.5" />
                Add to Roster
              </Button>
            </>
          }
        >
          <form
            id="invite-member-form"
            onSubmit={handleInviteMember}
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ms-secondary">Full Name *</span>
              <input
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                placeholder="e.g. Surv. Grace Achieng"
                className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ms-secondary">Work Email *</span>
              <input
                required
                type="email"
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="grace@firm.example"
                className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ms-secondary">RBAC Role</span>
              <select
                value={invRole}
                onChange={(e) => setInvRole(e.target.value as WorkspaceRole)}
                className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ms-secondary">Surveyor License / Reg No.</span>
              <input
                value={invLicense}
                onChange={(e) => setInvLicense(e.target.value)}
                placeholder="e.g. SRB-UG-2026-0812"
                className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
              />
            </label>
            <label className="block space-y-1 md:col-span-2">
              <span className="text-[11px] font-medium text-ms-secondary">Department / Crew</span>
              <input
                value={invDept}
                onChange={(e) => setInvDept(e.target.value)}
                placeholder="Cadastral QA / RTK Party B"
                className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
              />
            </label>
          </form>
        </Dialog>

        <SectionCard
          title={`Workspace Staff Roster (${wsMembers.length})`}
          description="Role changes and status updates are appended permanently to the workspace audit ledger."
          noPadding
        >
          {wsMembers.length === 0 ? (
            <EmptyState
              icon={<Users className="w-6 h-6" />}
              title="No team members in this workspace"
              description="Invite licensed surveyors, QA reviewers, and field technicians."
            />
          ) : (
            <Table<WorkspaceMemberRecord>
              dense
              paginate
              defaultPageSize={25}
              tableId="team.members"
              columnVisibilityToggle
              rows={wsMembers}
              rowKey={(m) => m.id}
              empty={<>No team members in this workspace yet.</>}
              columns={[
                {
                  id: 'member',
                  header: 'Member',
                  sortable: true,
                  sortKey: (m) => m.fullName,
                  cell: (m) => (
                    <>
                      <div className="font-semibold text-ms-ink">{m.fullName}</div>
                      <div className="text-[11px] font-mono text-ms-muted">{m.email}</div>
                    </>
                  ),
                },
                {
                  id: 'department',
                  header: 'Department',
                  sortable: true,
                  sortKey: (m) => m.department,
                  cell: (m) => <span className="text-ms-secondary">{m.department}</span>,
                },
                {
                  id: 'license',
                  header: 'License / Reg',
                  sortable: true,
                  sortKey: (m) => m.licenseNumber ?? '',
                  cell: (m) => (
                    <span className="font-mono text-[11px] text-ms-ink">
                      {m.licenseNumber || '—'}
                    </span>
                  ),
                },
                {
                  id: 'role',
                  header: 'RBAC Role',
                  sortable: true,
                  sortKey: (m) => ROLE_LABELS[m.role],
                  cell: (m) =>
                    canManageTeam ? (
                      <select
                        value={m.role}
                        onChange={(e) =>
                          updateMember(
                            m.id,
                            { role: e.target.value as WorkspaceRole },
                            `Changed ${m.fullName} role to ${ROLE_LABELS[e.target.value as WorkspaceRole]}.`
                          )
                        }
                        aria-label={`Role for ${m.fullName}`}
                        className="h-7 px-2 text-[11px] text-ms-ink"
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge tone="brand">{ROLE_LABELS[m.role]}</Badge>
                    ),
                },
                {
                  id: 'status',
                  header: 'Status',
                  sortable: true,
                  sortKey: (m) => m.status,
                  cell: (m) => (
                    <StatusIndicator
                      status={
                        m.status === 'active'
                          ? 'active'
                          : m.status === 'invited'
                            ? 'pending'
                            : 'revoked'
                      }
                      label={m.status}
                    />
                  ),
                },
                {
                  id: 'actions',
                  header: '',
                  align: 'right',
                  cell: (m) =>
                    canManageTeam && (
                      <div className="inline-flex items-center gap-1">
                        {m.status !== 'active' ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              updateMember(
                                m.id,
                                { status: 'active' },
                                `Activated seat for ${m.fullName}.`
                              )
                            }
                          >
                            <UserCheck className="w-3.5 h-3.5 text-ms-success" />
                            Activate
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              updateMember(
                                m.id,
                                { status: 'suspended' },
                                `Suspended seat for ${m.fullName}.`
                              )
                            }
                          >
                            <UserX className="w-3.5 h-3.5 text-ms-warning" />
                            Suspend
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => removeMember(m)}
                          aria-label={`Remove ${m.fullName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-ms-error" />
                        </Button>
                      </div>
                    ),
                },
              ]}
            />
          )}
        </SectionCard>
      </div>
    );
  }

  // Dedicated Workspace Settings Mode
  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Workspace Settings & Firm Seal"
        description={`Configure official letterhead, surveyor registration seal, tolerances, and cloud sync for ${activeWs.name}.`}
        actions={
          <div className="flex items-center gap-1.5">
            {onSyncPull && (
              <Button variant="secondary" size="sm" disabled={syncBusy} onClick={() => void onSyncPull()}>
                <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                Pull Cloud Snapshot
              </Button>
            )}
            {onSyncPush && (
              <Button variant="primary" size="sm" disabled={syncBusy} onClick={() => void onSyncPush()}>
                <CloudUpload className="w-3.5 h-3.5" />
                {syncBusy ? 'Syncing…' : 'Sync Now'}
              </Button>
            )}
          </div>
        }
      />

      {feedback && (
        <NoticeBanner tone="success">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {feedback}
            </span>
            <button
              type="button"
              className="text-[11px] font-semibold underline"
              onClick={() => setFeedback(null)}
            >
              Dismiss
            </button>
          </div>
        </NoticeBanner>
      )}

      <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
        <div className="lg:col-span-2 space-y-2.5">
          <SectionCard
            title="Organization Profile & Statutory Title Block"
            description="Applied automatically to printed survey deed plans, batch booklets, and QA verification certificates."
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Practice / Organisation Name</span>
                <input
                  value={settingsDraft.organizationName}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, organizationName: e.target.value })
                  }
                  className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Surveyor License / Reg. Number</span>
                <input
                  value={settingsDraft.licenseNumber}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, licenseNumber: e.target.value })
                  }
                  className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
                />
              </label>
              <label className="block space-y-1 md:col-span-2">
                <span className="text-[11px] font-medium text-ms-secondary">Official Seal / Endorsement Line</span>
                <input
                  value={settingsDraft.sealText}
                  onChange={(e) => setSettingsDraft({ ...settingsDraft, sealText: e.target.value })}
                  className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
                />
              </label>
              <label className="block space-y-1 md:col-span-2">
                <span className="text-[11px] font-medium text-ms-secondary">Letterhead Physical & Postal Address</span>
                <input
                  value={settingsDraft.letterheadAddress}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, letterheadAddress: e.target.value })
                  }
                  className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Official Contact Phone</span>
                <input
                  value={settingsDraft.contactPhone}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, contactPhone: e.target.value })
                  }
                  className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Official Contact Email</span>
                <input
                  type="email"
                  value={settingsDraft.contactEmail}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, contactEmail: e.target.value })
                  }
                  className="w-full h-8 px-2.5 text-[12px] text-ms-ink"
                />
              </label>
            </div>
          </SectionCard>

          <SectionCard
            title="Measurement, QA Tolerances & Billing Defaults"
            description="Controls default reporting units, declared-vs-measured title area thresholds, and invoice tax defaults."
          >
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Default Area Unit</span>
                <select
                  value={settingsDraft.defaultAreaUnit}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      defaultAreaUnit: e.target.value as AreaUnit,
                    })
                  }
                  className="w-full h-8 px-2 text-[12px] text-ms-ink"
                >
                  <option value="m2">Square meters</option>
                  <option value="ha">Hectares</option>
                  <option value="acres">Acres</option>
                  <option value="decimals">Decimals</option>
                  <option value="ft2">Square feet</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Default Length Unit</span>
                <select
                  value={settingsDraft.defaultLengthUnit}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      defaultLengthUnit: e.target.value as LengthUnit,
                    })
                  }
                  className="w-full h-8 px-2 text-[12px] text-ms-ink"
                >
                  <option value="m">Meters</option>
                  <option value="ft">Feet</option>
                  <option value="yd">Yards</option>
                  <option value="km">Kilometers</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Default Currency</span>
                <select
                  value={settingsDraft.defaultCurrency}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      defaultCurrency: e.target.value as WorkspaceSettings['defaultCurrency'],
                    })
                  }
                  className="w-full h-8 px-2 text-[12px] text-ms-ink"
                >
                  <option value="USD">USD</option>
                  <option value="UGX">UGX</option>
                  <option value="KES">KES</option>
                  <option value="EUR">EUR</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Default Tax Rate (%)</span>
                <input
                  type="number"
                  step="0.5"
                  value={settingsDraft.defaultTaxRatePct}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      defaultTaxRatePct: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Closure Ratio Min (1:N)</span>
                <input
                  type="number"
                  min={500}
                  step={500}
                  value={settingsDraft.closureToleranceRatio}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      closureToleranceRatio: Number(e.target.value) || 5000,
                    })
                  }
                  className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-ms-secondary">Title Area Variance (%)</span>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={settingsDraft.areaTolerancePct}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      areaTolerancePct: Number(e.target.value) || 2.0,
                    })
                  }
                  className="w-full h-8 px-2.5 text-[12px] font-mono text-ms-ink"
                />
              </label>
            </div>

            <div className="mt-3 pt-2.5 flex flex-wrap items-center gap-4 text-[12px]">
              <label className="inline-flex items-center gap-1.5 text-ms-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsDraft.notifyQaPending}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, notifyQaPending: e.target.checked })
                  }
                />
                Alert on pending QA reviews
              </label>
              <label className="inline-flex items-center gap-1.5 text-ms-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsDraft.notifyShareExpiry}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, notifyShareExpiry: e.target.checked })
                  }
                />
                Alert on expiring share grants
              </label>
              <label className="inline-flex items-center gap-1.5 text-ms-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={settingsDraft.notifySyncConflicts}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, notifySyncConflicts: e.target.checked })
                  }
                />
                Alert on revision sync conflicts
              </label>
            </div>

            <div className="mt-3 flex justify-end">
              <Button type="submit" variant="primary" size="sm" disabled={!canManageWorkspace}>
                <Building2 className="w-3.5 h-3.5" />
                Save Workspace Settings
              </Button>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-2.5">
          <SectionCard title="Offline Vault & PostgreSQL Sync">
            <div className="space-y-2 text-[12px]">
              <div className="bg-ms-surface-secondary p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-ms-secondary flex items-center gap-1.5">
                    <Database className="w-3.5 h-3.5 text-ms-link" />
                    IndexedDB Attachments
                  </span>
                  <span className="font-mono font-semibold text-ms-ink">{blobStats.count} files</span>
                </div>
                <div className="text-[11px] font-mono text-ms-muted">
                  {(blobStats.totalBytes / 1024 / 1024).toFixed(2)} MB cached locally for offline field preview
                </div>
              </div>
              <div className="bg-ms-surface-secondary p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-ms-secondary flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-ms-success" />
                    Cloud SQL PostgreSQL
                  </span>
                  <Badge tone="success">Configured</Badge>
                </div>
                <div className="text-[11px] font-mono text-ms-muted">
                  Last sync: {platform.lastCloudSyncUtc ? platform.lastCloudSyncUtc.replace('T', ' ') : 'Local only — click Sync'}
                </div>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Live Seal Preview">
            <div className="bg-ms-surface-secondary p-3 space-y-1 text-[11px]">
              <div className="font-display font-bold text-[13px] text-ms-ink">
                {settingsDraft.organizationName}
              </div>
              <div className="font-mono text-ms-link font-semibold">
                LIC: {settingsDraft.licenseNumber || 'UNSET'}
              </div>
              <div className="text-ms-secondary">{settingsDraft.sealText}</div>
              <div className="text-ms-muted">{settingsDraft.letterheadAddress}</div>
              <div className="font-mono text-ms-muted">
                {settingsDraft.contactPhone} · {settingsDraft.contactEmail}
              </div>
            </div>
          </SectionCard>
        </div>
      </form>
    </div>
  );
};
