import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckSquare,
  Copy,
  Edit3,
  Plus,
  Share2,
  ShieldOff,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import { loadInvoices, loadJobs } from '../engine/saasStore';
import type {
  ClientDirectoryRecord,
  LocalParcelRecord,
  PropertyRecord,
  ShareGrantRecord,
  SurveyProjectRecord,
} from '../types/parcel';
import { ContextMenuButton, useMarkstoneContextMenu, type ContextMenuItem } from './ui/ContextMenu';
import { Button, PageHeader, StatusIndicator } from './ui/DesignSystem';
import { Table } from './ui/Table';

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
  onDirtyChange?: (dirty: boolean) => void;
  onAddProject: (project: SurveyProjectRecord) => void;
  onUpdateProject: (project: SurveyProjectRecord) => void;
  onDeleteProject?: (projectId: string) => void;
  onAddClient: (client: ClientDirectoryRecord) => void;
  onUpdateClient?: (client: ClientDirectoryRecord) => void;
  onDeleteClient?: (clientId: string) => void;
  onGrantShare: (grant: ShareGrantRecord) => void;
  onRevokeShare: (grantId: string) => void;
  onOpenClientPortal: (clientId: string) => void;
}

const INPUT_CLASS =
  'w-full h-8 px-2.5 text-[12.5px] text-ms-ink placeholder:text-ms-muted';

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
  onDirtyChange,
  onAddProject,
  onUpdateProject,
  onDeleteProject,
  onAddClient,
  onUpdateClient,
  onDeleteClient,
  onGrantShare,
  onRevokeShare,
  onOpenClientPortal,
}) => {
  const [subTab, setSubTab] = useState<'projects' | 'clients' | 'shares'>('projects');
  const [copiedGrantId, setCopiedGrantId] = useState<string | null>(null);
  const { openAtEvent: openItemContextMenu, menuElement: itemContextMenu } =
    useMarkstoneContextMenu();

  // Project create / edit form
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [projTitle, setProjTitle] = useState('');
  const [projClientId, setProjClientId] = useState(clients[0]?.id ?? '');
  const [projPropId, setProjPropId] = useState(properties[0]?.id ?? '');
  const [projBudget, setProjBudget] = useState(1500);
  const [projDue, setProjDue] = useState('2026-07-15');
  const [newTaskDrafts, setNewTaskDrafts] = useState<Record<string, string>>({});

  // Client create / edit form
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('+256 700 000 300');
  const [clientType, setClientType] =
    useState<ClientDirectoryRecord['organisationType']>('developer');

  // Explicit Revision Share Grant form
  const [shareClientId, setShareClientId] = useState(clients[0]?.id ?? '');
  const [shareParcelId, setShareParcelId] = useState(parcels[0]?.revision.parcelId ?? '');
  const [shareRevisionId, setShareRevisionId] = useState(parcels[0]?.revision.revisionId ?? '');
  const [shareScope, setShareScope] = useState<ShareGrantRecord['scope']>('view_and_download');
  const [shareExpiryDays, setShareExpiryDays] = useState(90);

  const selectedShareParcel =
    parcels.find((p) => p.revision.parcelId === shareParcelId) ?? parcels[0] ?? null;

  useEffect(() => {
    if (selectedShareParcel) {
      const exists = selectedShareParcel.history.some((r) => r.revisionId === shareRevisionId);
      if (!exists) setShareRevisionId(selectedShareParcel.revision.revisionId);
    }
  }, [selectedShareParcel, shareRevisionId]);

  useEffect(() => {
    const dirty =
      projTitle.trim().length > 0 ||
      clientName.trim().length > 0 ||
      Boolean(editingProjectId) ||
      Boolean(editingClientId);
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [projTitle, clientName, editingProjectId, editingClientId, onDirtyChange]);

  const workspaceJobs = loadJobs(workspaceId);
  const workspaceInvoices = loadInvoices(workspaceId);

  const handleSaveProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageProjects || !projTitle.trim()) return;
    if (editingProjectId) {
      const existing = projects.find((p) => p.id === editingProjectId);
      if (existing) {
        onUpdateProject({
          ...existing,
          title: projTitle.trim(),
          clientId: projClientId || existing.clientId,
          propertyId: projPropId || existing.propertyId,
          budgetUsd: projBudget,
          dueDate: projDue,
        });
      }
      setEditingProjectId(null);
      setProjTitle('');
      return;
    }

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

  const handleStartEditProject = (proj: SurveyProjectRecord) => {
    setEditingProjectId(proj.id);
    setProjTitle(proj.title);
    setProjClientId(proj.clientId);
    setProjPropId(proj.propertyId);
    setProjBudget(proj.budgetUsd);
    setProjDue(proj.dueDate);
  };

  const handleAddTaskToProject = (proj: SurveyProjectRecord) => {
    const text = (newTaskDrafts[proj.id] ?? '').trim();
    if (!canManageProjects || !text) return;
    onUpdateProject({
      ...proj,
      tasks: [...proj.tasks, { id: `t-${Date.now().toString(36)}`, label: text, done: false }],
    });
    setNewTaskDrafts((prev) => ({ ...prev, [proj.id]: '' }));
  };

  const handleDeleteTaskFromProject = (proj: SurveyProjectRecord, taskId: string) => {
    if (!canManageProjects) return;
    onUpdateProject({
      ...proj,
      tasks: proj.tasks.filter((t) => t.id !== taskId),
    });
  };

  const handleSaveClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageProjects || !clientName.trim()) return;
    if (editingClientId && onUpdateClient) {
      const existing = clients.find((c) => c.id === editingClientId);
      if (existing) {
        onUpdateClient({
          ...existing,
          name: clientName.trim(),
          contactEmail: clientEmail.trim() || existing.contactEmail,
          phone: clientPhone.trim(),
          organisationType: clientType,
        });
      }
      setEditingClientId(null);
      setClientName('');
      setClientEmail('');
      return;
    }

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

  const handleStartEditClient = (c: ClientDirectoryRecord) => {
    setEditingClientId(c.id);
    setClientName(c.name);
    setClientEmail(c.contactEmail);
    setClientPhone(c.phone);
    setClientType(c.organisationType);
  };

  const handleCreateShare = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSharing) return;
    const client = clients.find((c) => c.id === shareClientId) ?? clients[0];
    const parcel = selectedShareParcel;
    if (!client || !parcel) return;

    const chosenRev =
      parcel.history.find((r) => r.revisionId === shareRevisionId) ?? parcel.revision;
    const now = new Date();
    const exp = new Date(now.getTime() + Math.max(1, shareExpiryDays) * 24 * 3600 * 1000);
    const grant: ShareGrantRecord = {
      id: `shr-${Date.now().toString(36)}`,
      workspaceId,
      clientId: client.id,
      clientName: client.name,
      parcelId: parcel.revision.parcelId,
      revisionId: chosenRev.revisionId,
      parcelAlias: chosenRev.alias,
      scope: shareScope,
      status: 'active',
      grantedBy: actorName,
      grantedAtUtc: now.toISOString(),
      expiresAtUtc: exp.toISOString(),
    };
    onGrantShare(grant);
  };

  const handleCopyShareLink = async (grant: ShareGrantRecord) => {
    const shareUrl = `${window.location.origin}${window.location.pathname}#/client?client=${encodeURIComponent(grant.clientId)}&grant=${encodeURIComponent(grant.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedGrantId(grant.id);
      setTimeout(() => setCopiedGrantId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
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
    <div className="space-y-3">
      <PageHeader
        title="Projects, Clients & Explicit Sharing"
        description="Coordinate survey deliverables, manage client organisations with linked billing rollups, and grant or revoke explicit read-only parcel revision access."
      />

      {/* Sub-navigation bar */}
      <div className="bg-ms-surface px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-ms-surface-secondary p-0.5">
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  subTab === t.id
                    ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                    : 'text-ms-secondary hover:text-ms-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="text-[11.5px] text-ms-secondary">
          Sharing is strictly owner-controlled by explicit parcel revision grant.
        </div>
      </div>

      {/* TAB 1: PROJECTS */}
      {subTab === 'projects' && (
        <div className="grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] gap-3">
          <form
            onSubmit={handleSaveProject}
            className="bg-ms-surface p-3.5 space-y-2.5 text-[12.5px] h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-semibold text-ms-ink">
                {editingProjectId ? 'Edit Survey Project' : 'Create Survey Project'}
              </h2>
              {editingProjectId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingProjectId(null);
                    setProjTitle('');
                  }}
                  className="text-[11px] text-ms-muted hover:text-ms-ink"
                >
                  Cancel
                </button>
              )}
            </div>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-ms-ink">Project Title</span>
              <input
                required
                value={projTitle}
                onChange={(e) => setProjTitle(e.target.value)}
                placeholder="e.g., Entebbe Road Plot Demarcation"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-ms-ink">Client</span>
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
              <span className="text-[11.5px] font-medium text-ms-ink">Property Holding</span>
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
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-ms-ink">Budget (USD)</span>
                <input
                  type="number"
                  min={0}
                  value={projBudget}
                  onChange={(e) => setProjBudget(Number(e.target.value) || 0)}
                  className={`${INPUT_CLASS} font-mono tabular-nums`}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-ms-ink">Target Date</span>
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
              {editingProjectId ? 'Update Project' : 'Add Project'}
            </Button>
          </form>

          <div className="space-y-2.5">
            {projects.map((proj) => {
              const client = clients.find((c) => c.id === proj.clientId);
              const prop = properties.find((p) => p.id === proj.propertyId);
              const doneCount = proj.tasks.filter((t) => t.done).length;
              const statusMeta = projectStatusIndicator(proj.status);
              const linkedJobsCount = workspaceJobs.filter(
                (j) => j.projectId === proj.id || j.clientId === proj.clientId
              ).length;
              const projCtxItems: ContextMenuItem[] = [
                ...(canManageProjects
                  ? [
                      {
                        id: 'edit-proj',
                        label: 'Edit Project Details',
                        icon: <Edit3 className="w-3.5 h-3.5" />,
                        onSelect: () => handleStartEditProject(proj),
                      },
                    ]
                  : []),
                ...(client
                  ? [
                      {
                        id: 'open-client-portal',
                        label: 'Open Client Portal',
                        icon: <Share2 className="w-3.5 h-3.5" />,
                        onSelect: () => onOpenClientPortal(client.id),
                      },
                    ]
                  : []),
                {
                  id: 'copy-proj',
                  label: 'Copy Project Summary',
                  icon: <Copy className="w-3.5 h-3.5" />,
                  onSelect: () => {
                    const txt = `${proj.code} — ${proj.title} | Client: ${client?.name ?? 'Unassigned'} | Status: ${proj.status} | Budget: $${proj.budgetUsd}`;
                    if (navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(txt).catch(() => {});
                    }
                  },
                },
                ...(canManageProjects && onDeleteProject
                  ? [
                      {
                        id: 'delete-proj',
                        label: 'Delete Project',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        danger: true,
                        dividerBefore: true,
                        onSelect: () => onDeleteProject(proj.id),
                      },
                    ]
                  : []),
              ];
              return (
                <div
                  key={proj.id}
                  onContextMenu={(e) => openItemContextMenu(e, projCtxItems)}
                  className="bg-ms-surface p-3.5 space-y-2.5 text-[12.5px]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-ms-muted">{proj.code}</span>
                        <StatusIndicator status={statusMeta.status} label={statusMeta.label} />
                        {linkedJobsCount > 0 && (
                          <span className="text-[10.5px] font-mono text-ms-muted">
                            · {linkedJobsCount} dispatch job{linkedJobsCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>
                      <h3 className="text-[14px] font-semibold text-ms-ink mt-0.5">{proj.title}</h3>
                      <div className="text-xs text-ms-secondary mt-0.5">
                        Client: <strong className="text-ms-ink font-medium">{client?.name ?? 'Unassigned'}</strong> ·
                        Property: <span>{prop?.title ?? 'Unassigned'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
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
                        className="h-7 px-2 bg-ms-surface-secondary text-xs font-medium text-ms-ink"
                      >
                        <option value="planning">Planning</option>
                        <option value="fieldwork">Fieldwork</option>
                        <option value="qa_review">QA Review</option>
                        <option value="delivered">Delivered</option>
                      </select>
                      <span className="font-mono tabular-nums font-semibold text-ms-link px-1.5">
                        ${proj.budgetUsd.toLocaleString()}
                      </span>
                      <ContextMenuButton
                        ariaLabel={`Actions for project ${proj.title}`}
                        items={projCtxItems}
                      />
                    </div>
                  </div>

                  <div className="bg-ms-surface-secondary/50 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-ms-muted">
                      <span>
                        Deliverable Checklist ({doneCount}/{proj.tasks.length} complete)
                      </span>
                      <span className="font-mono tabular-nums">Due {proj.dueDate}</span>
                    </div>
                    {proj.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-2 py-0.5 text-xs"
                      >
                        <button
                          type="button"
                          disabled={!canManageProjects}
                          onClick={() => toggleProjectTask(proj, task.id)}
                          className="text-left flex items-center gap-2 text-ms-ink hover:text-ms-link disabled:opacity-60"
                        >
                          {task.done ? (
                            <CheckSquare className="w-3.5 h-3.5 text-ms-link shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-ms-muted shrink-0" />
                          )}
                          <span className={task.done ? 'line-through text-ms-muted' : ''}>
                            {task.label}
                          </span>
                        </button>
                        {canManageProjects && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTaskFromProject(proj, task.id)}
                            className="text-ms-muted hover:text-ms-error p-0.5"
                            title="Remove task"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                    {canManageProjects && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          value={newTaskDrafts[proj.id] ?? ''}
                          onChange={(e) =>
                            setNewTaskDrafts((prev) => ({ ...prev, [proj.id]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddTaskToProject(proj);
                            }
                          }}
                          placeholder="Add custom deliverable task..."
                          className="flex-1 h-7 px-2 bg-ms-surface text-xs text-ms-ink"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddTaskToProject(proj)}
                          className="px-2.5 h-7 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: CLIENT DIRECTORY */}
      {subTab === 'clients' && (
        <div className="grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] gap-3">
          <form
            onSubmit={handleSaveClient}
            className="bg-ms-surface p-3.5 space-y-2.5 text-[12.5px] h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[13.5px] font-semibold text-ms-ink">
                {editingClientId ? 'Edit Client Organisation' : 'Add Client Organisation'}
              </h2>
              {editingClientId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingClientId(null);
                    setClientName('');
                    setClientEmail('');
                  }}
                  className="text-[11px] text-ms-muted hover:text-ms-ink"
                >
                  Cancel
                </button>
              )}
            </div>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-ms-ink">Client Name</span>
              <input
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., Kampala Urban Housing Trust"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-ms-ink">Contact Email</span>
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
              <span className="text-[11.5px] font-medium text-ms-ink">Phone</span>
              <input
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-ms-ink">Client Type</span>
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
              {editingClientId ? 'Update Client' : 'Add Client'}
            </Button>
          </form>

          <Table<ClientDirectoryRecord>
            tableId="projectsclients.clients"
            columnVisibilityToggle
            paginate
            defaultPageSize={25}
            rows={clients}
            rowKey={(c) => c.id}
            empty={<>No clients registered yet.</>}
            columns={[
              {
                id: 'client',
                header: 'Client',
                sortable: true,
                sortKey: (c) => c.name,
                cell: (c) => (
                  <>
                    <div className="font-medium text-ms-ink">{c.name}</div>
                    <div className="text-[11px] text-ms-muted">
                      {c.contactEmail} · {c.phone}
                    </div>
                  </>
                ),
              },
              {
                id: 'type',
                header: 'Type',
                sortable: true,
                sortKey: (c) => c.organisationType,
                cell: (c) => (
                  <span className="capitalize text-ms-secondary">{c.organisationType}</span>
                ),
              },
              {
                id: 'jobsBilled',
                header: 'Jobs / Billed',
                align: 'right',
                sortable: true,
                sortKey: (c) => {
                  const cliInvoices = workspaceInvoices.filter(
                    (inv) =>
                      inv.clientId === c.id ||
                      inv.clientName.toLowerCase() === c.name.toLowerCase()
                  );
                  return cliInvoices.reduce((s, inv) => s + inv.grandTotal, 0);
                },
                cell: (c) => {
                  const cliJobs = workspaceJobs.filter(
                    (j) =>
                      j.clientId === c.id ||
                      j.clientName.toLowerCase() === c.name.toLowerCase()
                  );
                  const cliInvoices = workspaceInvoices.filter(
                    (inv) =>
                      inv.clientId === c.id ||
                      inv.clientName.toLowerCase() === c.name.toLowerCase()
                  );
                  const cliBilled = cliInvoices.reduce((s, inv) => s + inv.grandTotal, 0);
                  return (
                    <span className="font-mono text-[11.5px] tabular-nums text-ms-secondary">
                      {cliJobs.length} jobs · ${cliBilled.toLocaleString()}
                    </span>
                  );
                },
              },
              {
                id: 'activeShares',
                header: 'Active Shares',
                align: 'right',
                numeric: true,
                sortable: true,
                sortKey: (c) =>
                  shareGrants.filter((g) => g.clientId === c.id && g.status === 'active').length,
                cell: (c) => {
                  const activeCount = shareGrants.filter(
                    (g) => g.clientId === c.id && g.status === 'active'
                  ).length;
                  return <span className="text-ms-link font-semibold">{activeCount}</span>;
                },
              },
              {
                id: 'actions',
                header: '',
                align: 'right',
                cell: (c) => {
                  const cliCtxItems: ContextMenuItem[] = [
                    {
                      id: 'portal',
                      label: 'Open Client Portal',
                      icon: <Share2 className="w-3.5 h-3.5" />,
                      onSelect: () => onOpenClientPortal(c.id),
                    },
                    ...(canManageProjects && onUpdateClient
                      ? [
                          {
                            id: 'edit-client',
                            label: 'Edit Client Details',
                            icon: <Edit3 className="w-3.5 h-3.5" />,
                            onSelect: () => handleStartEditClient(c),
                          },
                        ]
                      : []),
                    {
                      id: 'copy-contact',
                      label: 'Copy Contact Info',
                      icon: <Copy className="w-3.5 h-3.5" />,
                      onSelect: () => {
                        const txt = `${c.name} | ${c.contactEmail} | ${c.phone}`;
                        if (navigator.clipboard?.writeText) {
                          navigator.clipboard.writeText(txt).catch(() => {});
                        }
                      },
                    },
                    ...(canManageProjects && onDeleteClient
                      ? [
                          {
                            id: 'delete-client',
                            label: 'Delete Client',
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            danger: true,
                            dividerBefore: true,
                            onSelect: () => onDeleteClient(c.id),
                          },
                        ]
                      : []),
                  ];
                  return (
                    <div
                      onContextMenu={(e) => openItemContextMenu(e, cliCtxItems)}
                      className="inline-flex items-center gap-1.5 justify-end whitespace-nowrap"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenClientPortal(c.id)}
                        className="text-xs text-ms-link font-medium hover:underline"
                      >
                        Portal →
                      </button>
                      <ContextMenuButton
                        ariaLabel={`Actions for client ${c.name}`}
                        items={cliCtxItems}
                      />
                    </div>
                  );
                },
              },
            ]}
          />
        </div>
      )}

      {/* TAB 3: EXPLICIT OWNER-CONTROLLED REVISION SHARING & REVOCATION */}
      {subTab === 'shares' && (
        <div className="grid grid-cols-1 lg:grid-cols-[350px_minmax(0,1fr)] gap-3">
          <form
            onSubmit={handleCreateShare}
            className="bg-ms-surface p-3.5 space-y-2.5 text-[12.5px] h-fit"
          >
            <div>
              <h2 className="text-[13.5px] font-semibold text-ms-ink">
                Grant Explicit Revision Share
              </h2>
              <p className="text-[11.5px] text-ms-secondary mt-0.5">
                Clients only see parcel revisions explicitly granted here. Revocation takes effect
                immediately in the Client Portal and writes an audit event.
              </p>
            </div>
            <label className="block space-y-1">
              <span className="text-[11.5px] font-medium text-ms-ink">Recipient Client</span>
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
              <span className="text-[11.5px] font-medium text-ms-ink">Parcel</span>
              <select
                value={shareParcelId}
                onChange={(e) => setShareParcelId(e.target.value)}
                className={INPUT_CLASS}
              >
                {parcels.map((p) => (
                  <option key={p.id} value={p.revision.parcelId}>
                    {p.revision.alias}
                  </option>
                ))}
              </select>
            </label>
            {selectedShareParcel && (
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-ms-ink">Specific Revision</span>
                <select
                  value={shareRevisionId}
                  onChange={(e) => setShareRevisionId(e.target.value)}
                  className={`${INPUT_CLASS} font-mono`}
                >
                  {selectedShareParcel.history.map((rev, idx) => (
                    <option key={rev.revisionId} value={rev.revisionId}>
                      Rev #{idx + 1} · {rev.savedAt.slice(0, 10)} ({rev.metrics.netM2.toFixed(0)} m²)
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-ms-ink">Access Scope</span>
                <select
                  value={shareScope}
                  onChange={(e) => setShareScope(e.target.value as ShareGrantRecord['scope'])}
                  className={INPUT_CLASS}
                >
                  <option value="view_and_download">View &amp; Download</option>
                  <option value="view_only">Read-Only</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11.5px] font-medium text-ms-ink">Validity (Days)</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={shareExpiryDays}
                  onChange={(e) => setShareExpiryDays(Number(e.target.value) || 30)}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </label>
            </div>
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

          <div className="bg-ms-surface overflow-hidden">
            <div className="px-3.5 py-2.5 bg-ms-surface-secondary text-[13px] font-semibold text-ms-ink">
              Revision Share Grants ({shareGrants.length})
            </div>
            <Table<ShareGrantRecord>
              dense
              paginate
              defaultPageSize={25}
              tableId="projectsclients.shares"
              columnVisibilityToggle
              rows={shareGrants}
              rowKey={(g) => g.id}
              empty={<>No share grants yet.</>}
              columns={[
                {
                  id: 'parcel',
                  header: 'Parcel / Revision',
                  sortable: true,
                  sortKey: (g) => g.parcelAlias,
                  cell: (g) => (
                    <>
                      <div className="font-medium text-ms-ink">{g.parcelAlias}</div>
                      <div className="text-[11px] font-mono text-ms-muted">
                        Rev {g.revisionId.slice(0, 12)}… · {g.scope}
                      </div>
                    </>
                  ),
                },
                {
                  id: 'client',
                  header: 'Client',
                  sortable: true,
                  sortKey: (g) => g.clientName,
                  cell: (g) => <span className="text-ms-secondary">{g.clientName}</span>,
                },
                {
                  id: 'expiry',
                  header: 'Expiry',
                  sortable: true,
                  sortKey: (g) => g.expiresAtUtc,
                  cell: (g) => (
                    <span className="font-mono text-[11px] text-ms-muted">
                      {g.expiresAtUtc.slice(0, 10)}
                    </span>
                  ),
                },
                {
                  id: 'status',
                  header: 'Status',
                  sortable: true,
                  sortKey: (g) => g.status,
                  cell: (g) => (
                    <>
                      <StatusIndicator
                        status={g.status === 'active' ? 'active' : 'revoked'}
                        label={g.status === 'active' ? 'Active' : 'Revoked'}
                      />
                      {g.revokedAtUtc && (
                        <div className="text-[10.5px] font-mono text-ms-muted mt-0.5">
                          Revoked {g.revokedAtUtc.slice(0, 10)}
                        </div>
                      )}
                    </>
                  ),
                },
                {
                  id: 'actions',
                  header: '',
                  align: 'right',
                  cell: (g) => {
                    const shareCtxItems: ContextMenuItem[] = [
                      {
                        id: 'copy-share-link',
                        label: 'Copy Client Portal Share Link',
                        icon: <Copy className="w-3.5 h-3.5" />,
                        disabled: g.status !== 'active',
                        onSelect: () => void handleCopyShareLink(g),
                      },
                      {
                        id: 'open-portal',
                        label: 'Preview Client Portal',
                        icon: <Share2 className="w-3.5 h-3.5" />,
                        onSelect: () => onOpenClientPortal(g.clientId),
                      },
                      ...(g.status === 'active'
                        ? [
                            {
                              id: 'revoke',
                              label: 'Revoke Access Immediately',
                              icon: <ShieldOff className="w-3.5 h-3.5" />,
                              danger: true,
                              dividerBefore: true,
                              disabled: !canManageSharing,
                              onSelect: () => onRevokeShare(g.id),
                            },
                          ]
                        : []),
                    ];
                    return (
                      <div
                        onContextMenu={(e) => openItemContextMenu(e, shareCtxItems)}
                        className="inline-flex items-center gap-1.5 justify-end whitespace-nowrap"
                      >
                        {g.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleCopyShareLink(g)}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-ms-surface-secondary text-ms-ink text-[11px] hover:bg-ms-surface-hover"
                            title="Copy direct Client Portal share link"
                            aria-label="Copy share link"
                          >
                            {copiedGrantId === g.id ? (
                              <>
                                <Check className="w-3 h-3 text-ms-link" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Link
                              </>
                            )}
                          </button>
                        )}
                        <ContextMenuButton
                          ariaLabel={`Actions for share ${g.parcelAlias}`}
                          items={shareCtxItems}
                        />
                      </div>
                    );
                  },
                },
              ]}
            />
          </div>
        </div>
      )}
      {itemContextMenu}
    </div>
  );
};
