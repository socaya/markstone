import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building,
  ChevronDown,
  ExternalLink,
  FileText,
  FolderKanban,
  Mail,
  Phone,
  Plus,
  Search,
  ShieldOff,
  Users,
} from 'lucide-react';
import {
  CLIENT_OVERFLOW_TABS,
  CLIENT_PRIMARY_TABS,
  type CanonicalLocation,
  type ClientDetailTab,
} from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import { loadInvoices, loadJobs } from '../engine/saasStore';
import { getClientIsolatedFinancials } from '../engine/surveyWorkflow';
import type {
  ClientDirectoryRecord,
  LocalParcelRecord,
  PropertyRecord,
  ShareGrantRecord,
  SurveyProjectRecord,
  WorkspaceDocumentRecord,
  WorkspaceRole,
} from '../types/parcel';
import { Button, EmptyState, NoticeBanner, StatusIndicator } from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';
import { Table } from './ui/Table';

interface ClientDetailWorkspaceProps {
  workspaceId: string;
  role: WorkspaceRole;
  clients: ClientDirectoryRecord[];
  projects: SurveyProjectRecord[];
  properties: PropertyRecord[];
  parcels: LocalParcelRecord[];
  documents: WorkspaceDocumentRecord[];
  shareGrants: ShareGrantRecord[];
  selectedClientId?: string;
  activeTab?: string;
  onNavigate: (loc: CanonicalLocation) => void;
  onAddClient: (client: ClientDirectoryRecord) => void;
  onUpdateClient: (client: ClientDirectoryRecord) => void;
  onAddProject: (project: SurveyProjectRecord) => void;
  onRevokeShare: (grantId: string) => void;
  onOpenClientPortal: (clientId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const TAB_LABELS: Record<ClientDetailTab, string> = {
  overview: 'Overview',
  projects: 'Projects',
  properties: 'Properties',
  documents: 'Documents',
  contacts: 'Contacts',
  financials: 'Financials',
  communications: 'Communications',
  activity: 'Activity',
  portal: 'Portal Access',
};

export const ClientDetailWorkspace: React.FC<ClientDetailWorkspaceProps> = ({
  workspaceId,
  role,
  clients,
  projects,
  properties,
  documents,
  shareGrants,
  selectedClientId,
  activeTab = 'overview',
  onNavigate,
  onAddClient,
  onUpdateClient,
  onAddProject,
  onRevokeShare,
  onOpenClientPortal,
  onDirtyChange,
}) => {
  const [search, setSearch] = useState('');
  const [showNewClient, setShowNewClient] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newOrgType, setNewOrgType] =
    useState<ClientDirectoryRecord['organisationType']>('developer');

  const [showNewProject, setShowNewProject] = useState(false);
  const [projTitle, setProjTitle] = useState('');
  const [projDue, setProjDue] = useState('2027-03-01');
  const [moreOpen, setMoreOpen] = useState(false);

  const canManageProjects = hasPermission(role, 'projects.manage');
  const canReadFinancials = hasPermission(role, 'financials.read');
  const canManageSharing = hasPermission(role, 'sharing.manage');

  const currentTab: ClientDetailTab = (
    [...CLIENT_PRIMARY_TABS, ...CLIENT_OVERFLOW_TABS].includes(activeTab as ClientDetailTab)
      ? activeTab
      : 'overview'
  ) as ClientDetailTab;

  const selectedClient = useMemo(
    () => (selectedClientId ? clients.find((c) => c.id === selectedClientId) ?? null : null),
    [clients, selectedClientId]
  );

  const wsJobs = useMemo(() => loadJobs(workspaceId), [workspaceId]);
  const wsInvoices = useMemo(() => loadInvoices(workspaceId), [workspaceId]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.contactEmail.toLowerCase().includes(q) ||
        c.organisationType.toLowerCase().includes(q)
    );
  }, [clients, search]);

  const handleCreateClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim()) return;
    const cli: ClientDirectoryRecord = {
      id: `cli-${Date.now().toString(36)}`,
      workspaceId,
      name: newName.trim(),
      contactEmail: newEmail.trim(),
      phone: newPhone.trim(),
      organisationType: newOrgType,
      portalAccessEnabled: false,
      createdAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    onAddClient(cli);
    setNewName('');
    setNewEmail('');
    setNewPhone('');
    setShowNewClient(false);
    onDirtyChange?.(false);
    onNavigate({
      surface: 'workspace',
      workspaceId,
      destination: 'clients',
      clientId: cli.id,
      tab: 'overview',
    });
  };

  const handleCreateProjectForClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient || !projTitle.trim()) return;
    const nextNum = String(projects.length + 1).padStart(3, '0');
    const proj: SurveyProjectRecord = {
      id: `proj-${Date.now().toString(36)}`,
      workspaceId,
      code: `MS-PRJ-2026-${nextNum}`,
      title: projTitle.trim(),
      clientId: selectedClient.id,
      propertyId: '',
      linkedParcelIds: [],
      status: 'planning',
      leadSurveyor: 'Lead Surveyor',
      dueDate: projDue,
      budgetUsd: 0,
      tasks: [],
    };
    onAddProject(proj);
    setProjTitle('');
    setShowNewProject(false);
    onDirtyChange?.(false);
    onNavigate({
      surface: 'workspace',
      workspaceId,
      destination: 'projects',
      projectId: proj.id,
      tab: 'overview',
    });
  };

  // --------------------------------------------------------------------------
  // DIRECTORY VIEW
  // --------------------------------------------------------------------------
  if (!selectedClient) {
    return (
      <div className="space-y-3">
        <div className="bg-ms-surface px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[16px] font-semibold text-ms-ink">Clients</h1>
            <p className="text-[12px] text-ms-secondary">
              Commissioning organisations and individuals with linked engagements, properties, and portal access.
            </p>
          </div>
          {canManageProjects && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                setShowNewClient(true);
                onDirtyChange?.(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              New Client
            </Button>
          )}
        </div>

        <Dialog
          open={showNewClient && canManageProjects}
          onClose={() => {
            setShowNewClient(false);
            onDirtyChange?.(false);
          }}
          size="lg"
          title="Create Client Record"
          description="Register a commissioning organisation or individual for projects, properties, and client portal access."
          footer={
            <>
              <Button
                size="sm"
                variant="secondary"
                type="button"
                onClick={() => {
                  setShowNewClient(false);
                  onDirtyChange?.(false);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" variant="primary" type="submit" form="create-client-form">
                Save Client
              </Button>
            </>
          }
        >
          <form id="create-client-form" onSubmit={handleCreateClient} className="p-5 space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="space-y-1 text-[12px]">
                <span className="text-ms-secondary font-medium">Client name *</span>
                <input
                  required
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    onDirtyChange?.(true);
                  }}
                  placeholder="Acacia Estates Ltd"
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                />
              </label>
              <label className="space-y-1 text-[12px]">
                <span className="text-ms-secondary font-medium">Primary contact email *</span>
                <input
                  required
                  type="email"
                  value={newEmail}
                  onChange={(e) => {
                    setNewEmail(e.target.value);
                    onDirtyChange?.(true);
                  }}
                  placeholder="contact@acacia.example"
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                />
              </label>
              <label className="space-y-1 text-[12px]">
                <span className="text-ms-secondary font-medium">Phone</span>
                <input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+256 700 000 000"
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                />
              </label>
              <label className="space-y-1 text-[12px]">
                <span className="text-ms-secondary font-medium">Organisation type</span>
                <select
                  value={newOrgType}
                  onChange={(e) =>
                    setNewOrgType(e.target.value as ClientDirectoryRecord['organisationType'])
                  }
                  className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
                >
                  <option value="developer">Developer</option>
                  <option value="cooperative">Cooperative</option>
                  <option value="individual">Individual</option>
                  <option value="institution">Institution</option>
                </select>
              </label>
            </div>
          </form>
        </Dialog>

        <div className="bg-ms-surface p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search clients by name, contact, or type…"
                className="w-full h-8 pl-8 pr-2.5 text-[13px] text-ms-ink"
              />
            </div>
            <span className="text-[12px] text-ms-muted tabular-nums">
              {filteredClients.length} client(s)
            </span>
          </div>

          {filteredClients.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" />}
              title="No clients found"
              description="Adjust your search filter or add a commissioning client."
            />
          ) : (
            <Table<ClientDirectoryRecord>
              paginate
              defaultPageSize={25}
              tableId="clientdetail.clients"
              columnVisibilityToggle
              rows={filteredClients}
              rowKey={(cli) => cli.id}
              onRowClick={(cli) =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId,
                  destination: 'clients',
                  clientId: cli.id,
                  tab: 'overview',
                })
              }
              columns={[
                {
                  id: 'client',
                  header: 'Client',
                  sortable: true,
                  sortKey: (cli) => cli.name,
                  cell: (cli) => (
                    <>
                      <div className="font-semibold text-ms-ink">{cli.name}</div>
                      <div className="text-[11px] text-ms-muted capitalize">
                        {cli.organisationType}
                      </div>
                    </>
                  ),
                },
                {
                  id: 'contact',
                  header: 'Contact',
                  sortable: true,
                  sortKey: (cli) => cli.contactEmail,
                  cell: (cli) => (
                    <>
                      <div className="text-ms-secondary">{cli.contactEmail}</div>
                      {cli.phone && <div className="text-[11px] text-ms-muted">{cli.phone}</div>}
                    </>
                  ),
                },
                {
                  id: 'activeProjects',
                  header: 'Active Projects',
                  sortable: true,
                  sortKey: (cli) =>
                    projects.filter((p) => p.clientId === cli.id && p.status !== 'delivered').length,
                  cell: (cli) => {
                    const cliProjects = projects.filter((p) => p.clientId === cli.id);
                    const activeCount = cliProjects.filter((p) => p.status !== 'delivered').length;
                    return (
                      <span className="tabular-nums">
                        {activeCount} active / {cliProjects.length} total
                      </span>
                    );
                  },
                },
                {
                  id: 'portal',
                  header: 'Portal',
                  sortable: true,
                  sortKey: (cli) => (cli.portalAccessEnabled ? '1' : '0'),
                  cell: (cli) => (
                    <StatusIndicator
                      status={cli.portalAccessEnabled ? 'active' : 'archived'}
                      label={cli.portalAccessEnabled ? 'Enabled' : 'Not invited'}
                    />
                  ),
                },
                {
                  id: 'action',
                  header: '',
                  align: 'right',
                  cell: (cli) => (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate({
                          surface: 'workspace',
                          workspaceId,
                          destination: 'clients',
                          clientId: cli.id,
                          tab: 'overview',
                        });
                      }}
                    >
                      Open
                    </Button>
                  ),
                },
              ]}
            />
          )}
        </div>
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // CLIENT DETAIL VIEW (Single Local Tab Row + Overflow Menu)
  // --------------------------------------------------------------------------
  const clientProjects = projects.filter((p) => p.clientId === selectedClient.id);
  const linkedPropertyIds = new Set(clientProjects.map((p) => p.propertyId).filter(Boolean));
  const clientProperties = properties.filter((pr) => linkedPropertyIds.has(pr.id));
  const clientDocs = documents.filter(
    (d) =>
      (d.entityType === 'client' && d.entityId === selectedClient.id) ||
      (d.entityType === 'project' && clientProjects.some((p) => p.id === d.entityId))
  );
  const clientGrants = shareGrants.filter((g) => g.clientId === selectedClient.id);
  const clientFinancials = getClientIsolatedFinancials({
    clientId: selectedClient.id,
    projects: clientProjects,
    jobs: wsJobs,
    invoices: wsInvoices,
  });

  const overflowSelected = CLIENT_OVERFLOW_TABS.includes(currentTab);
  const permittedOverflowTabs = CLIENT_OVERFLOW_TABS.filter((t) => {
    if (t === 'financials' && !canReadFinancials) return false;
    if (t === 'portal' && !canManageSharing) return false;
    return true;
  });

  const setTab = (tab: ClientDetailTab) => {
    setMoreOpen(false);
    onNavigate({
      surface: 'workspace',
      workspaceId,
      destination: 'clients',
      clientId: selectedClient.id,
      tab,
    });
  };

  return (
    <div className="space-y-3">
      {/* Persistent Record Header */}
      <div className="bg-ms-surface px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() =>
                onNavigate({ surface: 'workspace', workspaceId, destination: 'clients' })
              }
              className="inline-flex items-center gap-1 text-[12px] text-ms-secondary hover:text-ms-link"
            >
              <ArrowLeft className="w-3 h-3" />
              All Clients
            </button>
            <h1 className="text-[17px] font-semibold text-ms-ink">{selectedClient.name}</h1>
            <div className="flex flex-wrap items-center gap-3 text-[12px] text-ms-secondary">
              <span className="capitalize">{selectedClient.organisationType}</span>
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3 h-3 text-ms-muted" />
                {selectedClient.contactEmail}
              </span>
              {selectedClient.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="w-3 h-3 text-ms-muted" />
                  {selectedClient.phone}
                </span>
              )}
            </div>
          </div>

          {canManageProjects && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => setShowNewProject((v) => !v)}
            >
              <Plus className="w-3.5 h-3.5" />
              New Project
            </Button>
          )}
        </div>

        {/* Single Local Navigation Row + More Overflow */}
        <div className="flex items-center gap-1 border-t border-black/8 pt-2 flex-wrap">
          {CLIENT_PRIMARY_TABS.map((t) => {
            const active = currentTab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 text-[13px] transition-colors ${
                  active
                    ? 'bg-ms-brand-subtle text-ms-link font-semibold border-b-2 border-ms-brand'
                    : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-secondary'
                }`}
              >
                {TAB_LABELS[t]}
              </button>
            );
          })}

          {permittedOverflowTabs.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                className={`px-3 py-1.5 text-[13px] inline-flex items-center gap-1 transition-colors ${
                  overflowSelected
                    ? 'bg-ms-brand-subtle text-ms-link font-semibold border-b-2 border-ms-brand'
                    : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-secondary'
                }`}
              >
                {overflowSelected ? `More: ${TAB_LABELS[currentTab]}` : 'More'}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {moreOpen && (
                <div className="absolute left-0 top-full mt-1 z-30 bg-ms-surface shadow-md border border-ms-border min-w-[170px] py-1">
                  {permittedOverflowTabs.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTab(t)}
                      className={`w-full text-left px-3 py-1.5 text-[12px] ${
                        currentTab === t
                          ? 'bg-ms-brand-subtle text-ms-link font-semibold'
                          : 'text-ms-ink hover:bg-ms-surface-secondary'
                      }`}
                    >
                      {TAB_LABELS[t]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* New Project Modal (Client Preselected — N05) */}
      <Dialog
        open={showNewProject && canManageProjects}
        onClose={() => {
          setShowNewProject(false);
          setProjTitle('');
          onDirtyChange?.(false);
        }}
        size="lg"
        title={`New Project for ${selectedClient.name}`}
        description="Commission a new survey project linked directly to this client."
        footer={
          <>
            <Button
              size="sm"
              variant="secondary"
              type="button"
              onClick={() => {
                setShowNewProject(false);
                setProjTitle('');
                onDirtyChange?.(false);
              }}
            >
              Cancel
            </Button>
            <Button size="sm" variant="primary" type="submit" form="client-new-project-form">
              Create Project
            </Button>
          </>
        }
      >
        <form id="client-new-project-form" onSubmit={handleCreateProjectForClient} className="p-5 space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1 text-[12px] md:col-span-2">
              <span className="text-ms-secondary font-medium">Project title *</span>
              <input
                required
                value={projTitle}
                onChange={(e) => {
                  setProjTitle(e.target.value);
                  onDirtyChange?.(true);
                }}
                placeholder="Boundary opening & subdivision design"
                className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
              />
            </label>
            <label className="space-y-1 text-[12px]">
              <span className="text-ms-secondary font-medium">Target due date</span>
              <input
                type="date"
                value={projDue}
                onChange={(e) => setProjDue(e.target.value)}
                className="w-full h-9 px-2.5 text-[13px] text-ms-ink"
              />
            </label>
          </div>
        </form>
      </Dialog>

      {/* TAB CONTENT */}
      {currentTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="bg-ms-surface p-4 space-y-2 lg:col-span-2">
            <div className="text-[13px] font-semibold text-ms-ink">Open Engagements</div>
            {clientProjects.length === 0 ? (
              <p className="text-[12px] text-ms-muted">No projects commissioned yet.</p>
            ) : (
              <div className="divide-y divide-ms-surface-secondary">
                {clientProjects.map((p) => (
                  <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId,
                            destination: 'projects',
                            projectId: p.id,
                            tab: 'overview',
                          })
                        }
                        className="text-[13px] font-semibold text-ms-ink hover:text-ms-link"
                      >
                        {p.code} · {p.title}
                      </button>
                      <div className="text-[11px] text-ms-muted">
                        Lead: {p.leadSurveyor} · Due {p.dueDate || 'TBD'}
                      </div>
                    </div>
                    <StatusIndicator status="active" label={p.status.replace('_', ' ')} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-ms-surface p-4 space-y-2.5 text-[12px]">
            <div className="text-[13px] font-semibold text-ms-ink">Client Summary</div>
            <div className="flex justify-between">
              <span className="text-ms-secondary">Projects</span>
              <span className="font-mono text-ms-ink">{clientProjects.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ms-secondary">Linked Properties</span>
              <span className="font-mono text-ms-ink">{clientProperties.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ms-secondary">Active Share Grants</span>
              <span className="font-mono text-ms-ink">
                {clientGrants.filter((g) => g.status === 'active').length}
              </span>
            </div>
            <p className="text-[11px] text-ms-muted pt-1 border-t border-black/8">
              A client record does not imply verified land ownership, active portal access, or permission to view unshared surveys.
            </p>
          </div>
        </div>
      )}

      {currentTab === 'projects' && (
        <div className="bg-ms-surface p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-semibold text-ms-ink">
              Projects ({clientProjects.length})
            </div>
            {canManageProjects && (
              <Button size="sm" variant="outline" onClick={() => setShowNewProject(true)}>
                <Plus className="w-3.5 h-3.5" />
                New Project
              </Button>
            )}
          </div>
          {clientProjects.length === 0 ? (
            <EmptyState
              icon={<FolderKanban className="w-5 h-5" />}
              title="No projects for this client"
              description="Start a new project with this client preselected."
            />
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {clientProjects.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-semibold text-ms-ink">
                      {p.code} — {p.title}
                    </div>
                    <div className="text-[12px] text-ms-secondary">
                      Lead: {p.leadSurveyor} · Due: {p.dueDate}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId,
                        destination: 'projects',
                        projectId: p.id,
                        tab: 'surveys',
                      })
                    }
                  >
                    Open Project
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {currentTab === 'properties' && (
        <div className="bg-ms-surface p-4 space-y-2">
          <div className="text-[13px] font-semibold text-ms-ink">
            Explicitly Linked Properties ({clientProperties.length})
          </div>
          {clientProperties.length === 0 ? (
            <EmptyState
              icon={<Building className="w-5 h-5" />}
              title="No linked properties"
              description="Link properties through this client's project records."
            />
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {clientProperties.map((pr) => (
                <div key={pr.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-semibold text-ms-ink">{pr.title}</div>
                    <div className="text-[12px] text-ms-secondary">
                      Relationship: Commissioning client on project · Tenure: {pr.tenureType} · Ref:{' '}
                      {pr.registryReference}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId,
                        destination: 'land',
                        propertyId: pr.id,
                        view: 'properties',
                      })
                    }
                  >
                    View Property
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {currentTab === 'documents' && (
        <div className="bg-ms-surface p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-semibold text-ms-ink">
              Client-Scoped Documents ({clientDocs.length})
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId,
                  destination: 'reports',
                  tab: 'documents',
                })
              }
            >
              Open Document Library
            </Button>
          </div>
          {clientDocs.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title="No client-scoped documents"
              description="Upload briefs or agreements in the Document Library or Project Documents."
            />
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {clientDocs.map((d) => (
                <div key={d.id} className="py-2 text-[12px] flex justify-between gap-2">
                  <div>
                    <div className="font-semibold text-ms-ink">{d.title}</div>
                    <div className="text-[11px] text-ms-muted">
                      {d.referenceNumber} · {d.issuingAuthority}
                    </div>
                  </div>
                  <span className="text-[11px] text-ms-secondary">{d.uploadedAtUtc.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {currentTab === 'financials' && (
        <div className="bg-ms-surface p-4 space-y-3">
          {!canReadFinancials ? (
            <NoticeBanner
              tone="warning"
              title="Financials restricted"
              description="Your role does not permit viewing client financial records."
            />
          ) : (
            <>
              <div className="flex items-center justify-between">
                <div className="text-[13px] font-semibold text-ms-ink">
                  Client Financials (Aggregated From Authorised Projects Only)
                </div>
                <span className="font-mono text-[13px] font-semibold text-ms-ink">
                  Total Billed: ${clientFinancials.totalBilled.toLocaleString()}
                </span>
              </div>
              <Table<(typeof clientFinancials.invoices)[number]>
                dense
                paginate
                defaultPageSize={25}
                tableId="clientdetail.invoices"
                rows={clientFinancials.invoices}
                rowKey={(inv) => inv.id}
                empty={<>No invoices recorded for this client.</>}
                columns={[
                  {
                    id: 'number',
                    header: 'Invoice',
                    sortable: true,
                    sortKey: (inv) => inv.invoiceNumber,
                    cell: (inv) => (
                      <span className="font-mono">{inv.invoiceNumber}</span>
                    ),
                  },
                  {
                    id: 'issued',
                    header: 'Issued',
                    sortable: true,
                    sortKey: (inv) => inv.issuedDate,
                    cell: (inv) => inv.issuedDate,
                  },
                  {
                    id: 'status',
                    header: 'Status',
                    sortable: true,
                    sortKey: (inv) => inv.status,
                    cell: (inv) => <span className="capitalize">{inv.status}</span>,
                  },
                  {
                    id: 'amount',
                    header: 'Amount',
                    numeric: true,
                    sortable: true,
                    sortKey: (inv) => inv.grandTotal,
                    cell: (inv) => (
                      <>
                        {inv.currency} {inv.grandTotal.toLocaleString()}
                      </>
                    ),
                  },
                ]}
              />
            </>
          )}
        </div>
      )}

      {currentTab === 'portal' && (
        <div className="bg-ms-surface p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[13px] font-semibold text-ms-ink">
                Portal Access &amp; Explicit Revision Share Grants
              </div>
              <p className="text-[12px] text-ms-secondary">
                Invite, Share revision, and Revoke are independent actions.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canManageSharing && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onUpdateClient({
                      ...selectedClient,
                      portalAccessEnabled: !selectedClient.portalAccessEnabled,
                    })
                  }
                >
                  {selectedClient.portalAccessEnabled ? 'Disable Portal Invite' : 'Invite to Portal'}
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onOpenClientPortal(selectedClient.id)}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Preview Client Portal
              </Button>
            </div>
          </div>

          {clientGrants.length === 0 ? (
            <p className="text-[12px] text-ms-muted">No revision share grants issued to this client.</p>
          ) : (
            <div className="divide-y divide-ms-surface-secondary">
              {clientGrants.map((g) => (
                <div key={g.id} className="py-2 flex items-center justify-between gap-2 text-[12px]">
                  <div>
                    <div className="font-semibold text-ms-ink">{g.parcelAlias}</div>
                    <div className="text-[11px] text-ms-muted">
                      Rev: <span className="font-mono">{g.revisionId.slice(0, 12)}</span> · Scope:{' '}
                      {g.scope} · Expires {g.expiresAtUtc.slice(0, 10)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusIndicator
                      status={g.status === 'active' ? 'active' : 'archived'}
                      label={g.status}
                    />
                    {g.status === 'active' && canManageSharing && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onRevokeShare(g.id)}
                      >
                        <ShieldOff className="w-3 h-3" />
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {(currentTab === 'contacts' ||
        currentTab === 'communications' ||
        currentTab === 'activity') && (
        <div className="bg-ms-surface p-4 space-y-2 text-[13px]">
          <div className="text-[13px] font-semibold text-ms-ink">{TAB_LABELS[currentTab]}</div>
          {currentTab === 'contacts' && (
            <div className="space-y-1 text-ms-secondary">
              <div>Primary email: {selectedClient.contactEmail}</div>
              <div>Phone: {selectedClient.phone || 'Not recorded'}</div>
            </div>
          )}
          {currentTab === 'communications' && (
            <p className="text-ms-secondary">
              Client portal review comments ({clientGrants.reduce((acc, g) => acc + (g.clientComments?.length ?? 0), 0)}) are linked to their respective shared revisions.
            </p>
          )}
          {currentTab === 'activity' && (
            <p className="text-ms-secondary">
              Client record created {selectedClient.createdAtUtc.slice(0, 10)} · {clientProjects.length} linked engagement(s).
            </p>
          )}
        </div>
      )}
    </div>
  );
};
