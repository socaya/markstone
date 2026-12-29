import React, { useState } from 'react';
import {
  Briefcase,
  CheckSquare,
  Plus,
  Share2,
  ShieldOff,
  Square,
  Users,
} from 'lucide-react';
import type {
  ClientDirectoryRecord,
  LocalParcelRecord,
  PropertyRecord,
  ShareGrantRecord,
  SurveyProjectRecord,
} from '../types/parcel';
import { Button, PageHeader, StatusIndicator } from './ui/DesignSystem';

interface ProjectsClientsWorkspaceProps {
  workspaceId: string;
  projects: SurveyProjectRecord[];
  clients: ClientDirectoryRecord[];
  properties: PropertyRecord[];
  parcels: LocalParcelRecord[];
  shareGrants: ShareGrantRecord[];
  actorName: string;
  canManageProjects: boolean;
  canManageSharing: boolean;
  onAddProject: (project: SurveyProjectRecord) => void;
  onUpdateProject: (project: SurveyProjectRecord) => void;
  onAddClient: (client: ClientDirectoryRecord) => void;
  onGrantShare: (grant: ShareGrantRecord) => void;
  onRevokeShare: (grantId: string) => void;
  onOpenClientPortal: (clientId: string) => void;
}

const INPUT_CLASS =
  'w-full h-9 px-3 border border-ms-border rounded-[6px] bg-ms-surface text-[13px] text-ms-ink placeholder:text-ms-muted';

export const ProjectsClientsWorkspace: React.FC<ProjectsClientsWorkspaceProps> = ({
  workspaceId,
  projects,
  clients,
  properties,
  parcels,
  shareGrants,
  actorName,
  canManageProjects,
  canManageSharing,
  onAddProject,
  onUpdateProject,
  onAddClient,
  onGrantShare,
  onRevokeShare,
  onOpenClientPortal,
}) => {
  const [subTab, setSubTab] = useState<'projects' | 'clients' | 'shares'>('projects');

  // New Project form
  const [projTitle, setProjTitle] = useState('');
  const [projClientId, setProjClientId] = useState(clients[0]?.id ?? '');
  const [projPropId, setProjPropId] = useState(properties[0]?.id ?? '');
  const [projBudget, setProjBudget] = useState(1500);
  const [projDue, setProjDue] = useState('2026-07-15');

  // New Client form
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('+256 700 000 300');
  const [clientType, setClientType] =
    useState<ClientDirectoryRecord['organisationType']>('developer');

  // New Explicit Revision Share Grant form
  const [shareClientId, setShareClientId] = useState(clients[0]?.id ?? '');
  const [shareParcelId, setShareParcelId] = useState(parcels[0]?.revision.parcelId ?? '');
  const [shareScope, setShareScope] = useState<ShareGrantRecord['scope']>('view_and_download');

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageProjects || !projTitle.trim()) return;
    const next: SurveyProjectRecord = {
      id: `proj-${Date.now().toString(36)}`,
      workspaceId,
      code: `PRJ-2026-${String(projects.length + 20).padStart(3, '0')}`,
      title: projTitle.trim(),
      clientId: projClientId || clients[0]?.id || '',
      propertyId: projPropId || properties[0]?.id || '',
      status: 'planning',
      leadSurveyor: actorName,
      dueDate: projDue,
      budgetUsd: projBudget,
      tasks: [
        { id: `t-${Date.now()}-1`, label: 'Field reconnaissance & GNSS control setup', done: false },
        { id: `t-${Date.now()}-2`, label: 'Boundary traverse & automated QA verification', done: false },
        { id: `t-${Date.now()}-3`, label: 'Publish approved revision to Client Portal', done: false },
      ],
    };
    onAddProject(next);
    setProjTitle('');
  };

  const handleCreateClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageProjects || !clientName.trim()) return;
    const next: ClientDirectoryRecord = {
      id: `cli-${Date.now().toString(36)}`,
      workspaceId,
      name: clientName.trim(),
      contactEmail: clientEmail.trim() || 'client@example.org',
      phone: clientPhone.trim(),
      organisationType: clientType,
      portalAccessEnabled: true,
      createdAtUtc: new Date().toISOString(),
    };
    onAddClient(next);
    setShareClientId(next.id);
    setClientName('');
    setClientEmail('');
  };

  const handleCreateShare = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSharing) return;
    const client = clients.find((c) => c.id === shareClientId) ?? clients[0];
    const parcel =
      parcels.find((p) => p.revision.parcelId === shareParcelId) ?? parcels[0];
    if (!client || !parcel) return;

    const now = new Date();
    const exp = new Date(now.getTime() + 90 * 24 * 3600 * 1000);
    const grant: ShareGrantRecord = {
      id: `shr-${Date.now().toString(36)}`,
      workspaceId,
      clientId: client.id,
      clientName: client.name,
      parcelId: parcel.revision.parcelId,
      revisionId: parcel.revision.revisionId,
      parcelAlias: parcel.revision.alias,
      scope: shareScope,
      status: 'active',
      grantedBy: actorName,
      grantedAtUtc: now.toISOString(),
      expiresAtUtc: exp.toISOString(),
    };
    onGrantShare(grant);
  };

  const toggleProjectTask = (proj: SurveyProjectRecord, taskId: string) => {
    if (!canManageProjects) return;
    onUpdateProject({
      ...proj,
      tasks: proj.tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t)),
    });
  };

  const updateProjectStatus = (
    proj: SurveyProjectRecord,
    status: SurveyProjectRecord['status']
  ) => {
    if (!canManageProjects) return;
    onUpdateProject({ ...proj, status });
  };

  const projectStatusIndicator = (status: SurveyProjectRecord['status']) => {
    switch (status) {
      case 'delivered':
        return { status: 'approved' as const, label: 'Delivered' };
      case 'qa_review':
        return { status: 'review' as const, label: 'QA Review' };
      case 'fieldwork':
        return { status: 'in_progress' as const, label: 'Fieldwork' };
      default:
        return { status: 'planned' as const, label: 'Planning' };
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Projects, Clients & Explicit Sharing"
        description="Coordinate survey deliverables, manage client organisations, and grant or revoke explicit read-only parcel revision access."
      />

      {/* Sub-navigation bar */}
      <div className="bg-ms-surface border border-ms-border rounded-[8px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-0.5 bg-ms-surface-secondary border border-ms-border rounded-[6px]">
          {(
            [
              { id: 'projects', label: `Projects (${projects.length})`, icon: Briefcase },
              { id: 'clients', label: `Clients (${clients.length})`, icon: Users },
              {
                id: 'shares',
                label: `Explicit Shares (${shareGrants.filter((s) => s.status === 'active').length} active)`,
                icon: Share2,
              },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[4px] whitespace-nowrap transition-colors ${
                  subTab === t.id
                    ? 'bg-ms-surface text-ms-ink border border-ms-border'
                    : 'text-ms-secondary hover:text-ms-ink border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="text-xs text-ms-secondary">
          Sharing is strictly owner-controlled by explicit parcel revision grant.
        </div>
      </div>

      {/* TAB 1: PROJECTS */}
      {subTab === 'projects' && (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-4">
          <form
            onSubmit={handleCreateProject}
            className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-3 text-[13px] h-fit"
          >
            <h2 className="text-sm font-semibold text-ms-ink">Create Survey Project</h2>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Project Title</span>
              <input
                required
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                placeholder="e.g., Entebbe Road Plot Demarcation"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Client</span>
              <select
                value={projClientId}
                onChange={(e) => setProjClientId(e.target.value)}
                className={INPUT_CLASS}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Property Holding</span>
              <select
                value={projPropId}
                onChange={(e) => setProjPropId(e.target.value)}
                className={INPUT_CLASS}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ms-ink">Budget (USD)</span>
                <input
                  type="number"
                  min={0}
                  value={projBudget}
                  onChange={(e) => setProjBudget(Number(e.target.value) || 0)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ms-ink">Target Date</span>
                <input
                  type="date"
                  value={projDue}
                  onChange={(e) => setProjDue(e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </label>
            </div>
            <Button
              type="submit"
              variant="primary"
              disabled={!canManageProjects}
              className="w-full"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Project
            </Button>
          </form>

          <div className="space-y-3">
            {projects.map((proj) => {
              const client = clients.find((c) => c.id === proj.clientId);
              const prop = properties.find((p) => p.id === proj.propertyId);
              const doneCount = proj.tasks.filter((t) => t.done).length;
              const statusMeta = projectStatusIndicator(proj.status);
              return (
                <div
                  key={proj.id}
                  className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-3 text-[13px]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-xs text-ms-muted">{proj.code}</span>
                        <StatusIndicator status={statusMeta.status} label={statusMeta.label} />
                      </div>
                      <h3 className="text-sm font-semibold text-ms-ink mt-0.5">{proj.title}</h3>
                      <div className="text-xs text-ms-secondary mt-0.5">
                        Client: <strong className="text-ms-ink font-medium">{client?.name ?? 'Unassigned'}</strong> ·
                        Property: <span>{prop?.title ?? 'Unassigned'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <select
                        aria-label={`Project status for ${proj.title}`}
                        disabled={!canManageProjects}
                        value={proj.status}
                        onChange={(e) =>
                          updateProjectStatus(
                            proj,
                            e.target.value as SurveyProjectRecord['status']
                          )
                        }
                        className="h-8 px-2.5 border border-ms-border rounded-[6px] bg-ms-surface text-xs font-medium text-ms-ink"
                      >
                        <option value="planning">Planning</option>
                        <option value="fieldwork">Fieldwork</option>
                        <option value="qa_review">QA Review</option>
                        <option value="delivered">Delivered</option>
                      </select>
                      <span className="font-mono tabular-nums font-semibold text-ms-brand">
                        ${proj.budgetUsd.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="border-t border-ms-border pt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-ms-muted">
                      <span>
                        Deliverable Checklist ({doneCount}/{proj.tasks.length} complete)
                      </span>
                      <span className="font-mono tabular-nums">Due {proj.dueDate}</span>
                    </div>
                    {proj.tasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        disabled={!canManageProjects}
                        onClick={() => toggleProjectTask(proj, task.id)}
                        className="w-full text-left flex items-center gap-2 py-1 text-xs text-ms-ink hover:text-ms-brand disabled:opacity-60"
                      >
                        {task.done ? (
                          <CheckSquare className="w-3.5 h-3.5 text-ms-brand shrink-0" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-ms-muted shrink-0" />
                        )}
                        <span className={task.done ? 'line-through text-ms-muted' : ''}>
                          {task.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: CLIENT DIRECTORY */}
      {subTab === 'clients' && (
        <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] gap-4">
          <form
            onSubmit={handleCreateClient}
            className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-3 text-[13px] h-fit"
          >
            <h2 className="text-sm font-semibold text-ms-ink">Add Client Organisation</h2>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Client Name</span>
              <input
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., Kampala Urban Housing Trust"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Contact Email</span>
              <input
                type="email"
                required
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                placeholder="client@example.org"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Phone</span>
              <input
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Client Type</span>
              <select
                value={clientType}
                onChange={(e) =>
                  setClientType(e.target.value as ClientDirectoryRecord['organisationType'])
                }
                className={INPUT_CLASS}
              >
                <option value="developer">Real Estate Developer</option>
                <option value="cooperative">Land / Agri Cooperative</option>
                <option value="individual">Individual Landowner</option>
                <option value="institution">Institution / Utility</option>
              </select>
            </label>
            <Button
              type="submit"
              variant="primary"
              disabled={!canManageProjects}
              className="w-full"
            >
              Add Client
            </Button>
          </form>

          <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                    <th className="py-2.5 px-4 font-medium">Client</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Active Shares</th>
                    <th className="py-2.5 px-4 font-medium text-right">Portal View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ms-border">
                  {clients.map((c) => {
                    const activeCount = shareGrants.filter(
                      (g) => g.clientId === c.id && g.status === 'active'
                    ).length;
                    return (
                      <tr key={c.id} className="hover:bg-ms-surface-hover">
                        <td className="py-3 px-4">
                          <div className="font-medium text-ms-ink">{c.name}</div>
                          <div className="text-xs text-ms-muted">
                            {c.contactEmail} · {c.phone}
                          </div>
                        </td>
                        <td className="py-3 px-4 capitalize text-ms-secondary">
                          {c.organisationType}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-ms-brand font-semibold">
                          {activeCount}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenClientPortal(c.id)}
                            className="text-xs text-ms-brand font-medium hover:underline"
                          >
                            Preview Client Portal →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EXPLICIT OWNER-CONTROLLED REVISION SHARING & REVOCATION */}
      {subTab === 'shares' && (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4">
          <form
            onSubmit={handleCreateShare}
            className="bg-ms-surface border border-ms-border rounded-[8px] p-4 space-y-3 text-[13px] h-fit"
          >
            <div>
              <h2 className="text-sm font-semibold text-ms-ink">
                Grant Explicit Revision Share
              </h2>
              <p className="text-xs text-ms-secondary mt-0.5">
                Clients only see parcel revisions explicitly granted here. Revocation takes effect
                immediately in the Client Portal and writes an audit event.
              </p>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Recipient Client</span>
              <select
                value={shareClientId}
                onChange={(e) => setShareClientId(e.target.value)}
                className={INPUT_CLASS}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Parcel Revision</span>
              <select
                value={shareParcelId}
                onChange={(e) => setShareParcelId(e.target.value)}
                className={INPUT_CLASS}
              >
                {parcels.map((p) => (
                  <option key={p.id} value={p.revision.parcelId}>
                    {p.revision.alias} (Rev {p.history.length})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ms-ink">Access Scope</span>
              <select
                value={shareScope}
                onChange={(e) => setShareScope(e.target.value as ShareGrantRecord['scope'])}
                className={INPUT_CLASS}
              >
                <option value="view_and_download">View &amp; Download Boundary JSON</option>
                <option value="view_only">Read-Only Inspection</option>
              </select>
            </label>
            <Button
              type="submit"
              variant="primary"
              disabled={!canManageSharing}
              className="w-full"
            >
              Grant Client Portal Access
            </Button>
            {!canManageSharing && (
              <div className="text-xs text-ms-muted">
                Requires <code className="font-mono">sharing.manage</code> permission.
              </div>
            )}
          </form>

          <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden">
            <div className="px-4 py-3 border-b border-ms-border text-[13px] font-semibold text-ms-ink">
              Revision Share Grants ({shareGrants.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-ms-border bg-ms-surface-secondary text-xs text-ms-secondary">
                    <th className="py-2.5 px-4 font-medium">Parcel / Revision</th>
                    <th className="py-2.5 px-4 font-medium">Client</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ms-border">
                  {shareGrants.map((g) => (
                    <tr key={g.id} className="hover:bg-ms-surface-hover">
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-ms-ink">{g.parcelAlias}</div>
                        <div className="text-xs font-mono text-ms-muted">
                          Rev {g.revisionId.slice(0, 12)}… · {g.scope}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-ms-secondary">{g.clientName}</td>
                      <td className="py-2.5 px-4">
                        <StatusIndicator
                          status={g.status === 'active' ? 'active' : 'revoked'}
                          label={g.status === 'active' ? 'Active' : 'Revoked'}
                        />
                        {g.revokedAtUtc && (
                          <div className="text-[11px] font-mono text-ms-muted mt-0.5">
                            Revoked {g.revokedAtUtc.slice(0, 10)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {g.status === 'active' ? (
                          <Button
                            variant="destructive"
                            size="sm"
                            disabled={!canManageSharing}
                            onClick={() => onRevokeShare(g.id)}
                          >
                            <ShieldOff className="w-3 h-3" />
                            Revoke
                          </Button>
                        ) : (
                          <span className="text-xs text-ms-muted">Revoked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
