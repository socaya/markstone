import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Briefcase,
  Building,
  Compass,
  FileOutput,
  Globe,
  HelpCircle,
  Keyboard,
  MapPin,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import {
  canAccessDestination,
  canAccessSettingsSection,
  NAV_REGISTRY,
  type AccessContext,
  type AppSurface,
  type CanonicalLocation,
  type NavRoute,
} from '../engine/navigationRouter';
import { hasPermission, isPlatformOperator, ROLE_LABELS } from '../engine/platformStore';
import { formatArea } from '../engine/surveyEngine';
import type {
  AppNotificationItem,
  AreaUnit,
  ClientDirectoryRecord,
  DeliverableRecord,
  LengthUnit,
  LocalParcelRecord,
  PropertyRecord,
  SurveyPointRecord,
  SurveyProjectRecord,
  SurveyRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { Badge, Button } from './ui/DesignSystem';

export interface CommandItem {
  id: string;
  group:
    | 'Actions'
    | 'Surveys'
    | 'Parcels & Land'
    | 'Properties & Titles'
    | 'Projects'
    | 'Clients'
    | 'Beacons & Points'
    | 'Deliverables'
    | 'Destinations';
  label: string;
  subtitle?: string;
  meta?: string;
  onSelect: () => void;
}

interface QuickCommandModalProps {
  open: boolean;
  initialQuery?: string;
  workspace: WorkspaceTenant;
  accessCtx: AccessContext;
  parcels: LocalParcelRecord[];
  properties: PropertyRecord[];
  surveys: SurveyRecord[];
  projects: SurveyProjectRecord[];
  clients: ClientDirectoryRecord[];
  surveyPoints: SurveyPointRecord[];
  deliverables: DeliverableRecord[];
  assignedSurveyIds?: Set<string>;
  activeSurveyId?: string;
  areaUnit: AreaUnit;
  onClose: () => void;
  onNavigateCanonical: (loc: CanonicalLocation) => void;
  onStartNewSurvey: () => void;
}

interface SynonymShortcut {
  id: string;
  label: string;
  subtitle: string;
  keywords: string[];
  check: (ctx: AccessContext) => boolean;
  target: (wsId: string, experience: WorkspaceTenant['experience']) => CanonicalLocation;
}

const SYNONYM_SHORTCUTS: SynonymShortcut[] = [
  {
    id: 'syn-plots',
    label: 'Map Explorer (Plots & Satellite GIS)',
    subtitle: 'Interactive satellite & vector parcel map',
    keywords: ['plots', 'satellite', 'gis', 'map', 'layers', 'offline', 'remote plot'],
    check: (ctx) => canAccessDestination('map', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'map' }),
  },
  {
    id: 'syn-print-plans',
    label: 'Survey Drawings & Print Plans',
    subtitle: 'Reports → Print Plans (scaled survey/deed plan PDF)',
    keywords: ['plans', 'print plans', 'deed plan', 'drawings', 'review', 'pdf', 'report'],
    check: (ctx) => canAccessDestination('reports', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'reports', tab: 'print' }),
  },
  {
    id: 'syn-project-plans',
    label: 'Project Planning & Schedules',
    subtitle: 'Projects workspace (Professional)',
    keywords: ['plans', 'project planning', 'projects', 'jobs', 'job cards', 'dispatch'],
    check: (ctx) => ctx.experience === 'professional' && canAccessDestination('projects', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'projects' }),
  },
  {
    id: 'syn-subscription-plans',
    label: 'Subscription Plans & Billing',
    subtitle: 'Settings → Subscription',
    keywords: ['plans', 'subscription', 'billing', 'upgrade', 'tier'],
    check: (ctx) => canAccessSettingsSection('subscription', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'settings', settingsSection: 'subscription' }),
  },
  {
    id: 'syn-cogo',
    label: 'COGO & Coordinate Calculations',
    subtitle: 'Survey Tools → Independent COGO, Inverse/Direct & CRS',
    keywords: ['cogo', 'geodesy', 'inverse', 'direct', 'crs', 'utm', 'traverse', 'tools'],
    check: (ctx) => canAccessDestination('tools', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'tools', tab: 'cogo' }),
  },
  {
    id: 'syn-beacons',
    label: 'Control Points & Beacons',
    subtitle: 'Survey Tools → Shared control network & beacons',
    keywords: ['beacons', 'points', 'control', 'benchmarks', 'markstone'],
    check: (ctx) => canAccessDestination('tools', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'tools', tab: 'control-points' }),
  },
  {
    id: 'syn-exports',
    label: 'Shapefile & AutoCAD DXF Exports',
    subtitle: 'Reports → Export Centre',
    keywords: ['dxf', 'shapefile', 'shp', 'cad', 'geojson', 'export'],
    check: (ctx) => canAccessDestination('reports', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'reports', tab: 'export' }),
  },
  {
    id: 'syn-invoices',
    label: 'Financials & Invoicing',
    subtitle: 'Projects → Cross-Project Financials (Professional)',
    keywords: ['invoices', 'invoicing', 'quotes', 'financials', 'payments'],
    check: (ctx) => ctx.experience === 'professional' && hasPermission(ctx.role, 'financials.read'),
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'projects', view: 'financials' }),
  },
  {
    id: 'syn-webhooks',
    label: 'API Keys & Webhooks',
    subtitle: 'Settings → Developer',
    keywords: ['webhooks', 'api', 'api keys', 'developer', 'rest'],
    check: (ctx) => canAccessSettingsSection('developer', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'settings', settingsSection: 'developer', tab: 'webhooks' }),
  },
  {
    id: 'syn-offline-sync',
    label: 'Offline Storage & Sync Queue',
    subtitle: 'Settings → Offline & Sync',
    keywords: ['offline', 'sync', 'conflicts', 'queue', 'tombstone'],
    check: (ctx) => canAccessSettingsSection('offline-sync', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'settings', settingsSection: 'offline-sync' }),
  },
  {
    id: 'syn-audit',
    label: 'Workspace Audit Log',
    subtitle: 'Settings → Audit Log',
    keywords: ['audit', 'compliance', 'ledger', 'logs'],
    check: (ctx) => canAccessSettingsSection('audit', ctx).allowed,
    target: (wsId) => ({ surface: 'workspace', workspaceId: wsId, destination: 'settings', settingsSection: 'audit' }),
  },
];

export const QuickCommandModal: React.FC<QuickCommandModalProps> = ({
  open,
  initialQuery = '',
  workspace,
  accessCtx,
  parcels,
  properties,
  surveys,
  projects,
  clients,
  surveyPoints,
  deliverables,
  assignedSurveyIds,
  activeSurveyId,
  areaUnit,
  onClose,
  onNavigateCanonical,
  onStartNewSurvey,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery(initialQuery);
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open, initialQuery]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const out: CommandItem[] = [];
    const isPersonal = workspace.experience === 'personal';
    const canEdit = hasPermission(accessCtx.role, 'survey.edit');
    const canReadClients = !isPersonal && hasPermission(accessCtx.role, 'clients.read');
    const canReadProjects = !isPersonal && hasPermission(accessCtx.role, 'projects.read');

    // Smart "Capture" / "GNSS" / "Field" intent (N24)
    if (
      canEdit &&
      (!q || ['capture', 'gnss', 'field', 'measure', 'new survey', 'rtk'].some((k) => k.includes(q) || q.includes(k)))
    ) {
      const editableActive = activeSurveyId
        ? surveys.find(
            (s) => s.id === activeSurveyId && (s.status === 'draft' || s.status === 'changes_requested')
          )
        : null;
      out.push({
        id: 'act-capture',
        group: 'Actions',
        label: editableActive
          ? `Open Capture in "${editableActive.title}"`
          : isPersonal
            ? 'Start New Survey Capture'
            : 'Start Field Capture (Select Project / Survey)',
        subtitle: editableActive
          ? 'Jump straight into the active survey Capture tab'
          : isPersonal
            ? 'Creates a local draft survey immediately'
            : 'Choose an assigned survey or project to capture into',
        onSelect: () => {
          if (editableActive) {
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: 'surveys',
              surveyId: editableActive.id,
              tab: 'capture',
              revisionId: editableActive.currentRevisionId,
            });
          } else {
            onStartNewSurvey();
          }
          onClose();
        },
      });
    }

    // Permitted Surveys
    const visibleSurveys =
      !isPersonal && !canReadProjects
        ? surveys.filter((s) => assignedSurveyIds?.has(s.id))
        : surveys;

    for (const s of visibleSurveys
      .filter((x) => !q || x.title.toLowerCase().includes(q) || x.id.toLowerCase().includes(q))
      .slice(0, q ? 5 : 2)) {
      const curRev = s.revisions.find((r) => r.revisionId === s.currentRevisionId) ?? s.revisions[0];
      out.push({
        id: `surv-${s.id}`,
        group: 'Surveys',
        label: s.title,
        subtitle: `${s.type} · ${s.status}`,
        meta: `R${curRev?.versionNumber ?? 1}`,
        onSelect: () => {
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: workspace.id,
            destination: 'surveys',
            surveyId: s.id,
            tab: 'overview',
            revisionId: s.currentRevisionId,
          });
          onClose();
        },
      });
    }

    // Parcels
    for (const p of parcels
      .filter(
        (x) =>
          !x.metadata?.archived &&
          (!q ||
            x.revision.alias.toLowerCase().includes(q) ||
            (x.metadata?.reference ?? '').toLowerCase().includes(q) ||
            (x.metadata?.location ?? '').toLowerCase().includes(q))
      )
      .slice(0, q ? 5 : 2)) {
      out.push({
        id: `parcel-${p.id}`,
        group: 'Parcels & Land',
        label: p.revision.alias,
        subtitle: p.metadata?.location || p.metadata?.reference || 'Measured parcel',
        meta: formatArea(p.revision.metrics.netM2, areaUnit),
        onSelect: () => {
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: workspace.id,
            destination: 'land',
            parcelId: p.id,
            tab: 'overview',
          });
          onClose();
        },
      });
    }

    // Properties
    for (const prop of properties
      .filter(
        (x) =>
          !q ||
          x.title.toLowerCase().includes(q) ||
          x.district.toLowerCase().includes(q) ||
          x.plotNumber.toLowerCase().includes(q) ||
          x.ownerClaimant.toLowerCase().includes(q)
      )
      .slice(0, q ? 4 : 1)) {
      out.push({
        id: `prop-${prop.id}`,
        group: 'Properties & Titles',
        label: prop.title,
        subtitle: `${prop.ownerClaimant} · ${prop.district} ${prop.plotNumber}`,
        meta: prop.volumeNumber || prop.tenureType,
        onSelect: () => {
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: workspace.id,
            destination: 'land',
            view: 'properties',
            propertyId: prop.id,
          });
          onClose();
        },
      });
    }

    // Projects (strictly permitted)
    if (canReadProjects) {
      for (const proj of projects
        .filter(
          (x) =>
            !q ||
            x.title.toLowerCase().includes(q) ||
            x.code.toLowerCase().includes(q)
        )
        .slice(0, q ? 4 : 0)) {
        const projClientName = clients.find((c) => c.id === proj.clientId)?.name ?? 'Client';
        out.push({
          id: `proj-${proj.id}`,
          group: 'Projects',
          label: `${proj.code} — ${proj.title}`,
          subtitle: canReadClients ? projClientName : `Lead: ${proj.leadSurveyor}`,
          meta: proj.status,
          onSelect: () => {
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: 'projects',
              projectId: proj.id,
              tab: 'overview',
            });
            onClose();
          },
        });
      }
    }

    // Clients (strictly permitted — hidden in Personal & hidden from unauthorized roles N17!)
    if (canReadClients) {
      for (const cli of clients
        .filter(
          (x) =>
            !q ||
            x.name.toLowerCase().includes(q) ||
            x.contactEmail.toLowerCase().includes(q)
        )
        .slice(0, q ? 4 : 0)) {
        out.push({
          id: `cli-${cli.id}`,
          group: 'Clients',
          label: cli.name,
          subtitle: cli.contactEmail,
          meta: cli.organisationType,
          onSelect: () => {
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: 'clients',
              clientId: cli.id,
              tab: 'overview',
            });
            onClose();
          },
        });
      }
    }

    // Beacons / Points
    if (q) {
      for (const pt of surveyPoints
        .filter(
          (x) =>
            x.code.toLowerCase().includes(q) ||
            x.name.toLowerCase().includes(q)
        )
        .slice(0, 4)) {
        out.push({
          id: `pt-${pt.id}`,
          group: 'Beacons & Points',
          label: `${pt.code} — ${pt.name}`,
          subtitle: `${pt.lat.toFixed(6)}, ${pt.lon.toFixed(6)}`,
          meta: pt.pointType,
          onSelect: () => {
            if (pt.surveyId) {
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'surveys',
                surveyId: pt.surveyId,
                tab: 'points',
              });
            } else {
              onNavigateCanonical({
                surface: 'workspace',
                workspaceId: workspace.id,
                destination: 'tools',
                tab: 'control-points',
              });
            }
            onClose();
          },
        });
      }

      // Deliverables
      for (const d of deliverables
        .filter((x) => x.title.toLowerCase().includes(q) || x.format.toLowerCase().includes(q))
        .slice(0, 3)) {
        out.push({
          id: `deliv-${d.id}`,
          group: 'Deliverables',
          label: d.title,
          subtitle: `${d.format.toUpperCase()} · ${d.status}`,
          onSelect: () => {
            onNavigateCanonical({
              surface: 'workspace',
              workspaceId: workspace.id,
              destination: 'reports',
              tab: 'outputs',
            });
            onClose();
          },
        });
      }
    }

    // Synonyms & Canonical Destinations (strictly permission- & experience-filtered)
    for (const s of SYNONYM_SHORTCUTS) {
      if (!s.check(accessCtx)) continue;
      if (
        q &&
        !s.label.toLowerCase().includes(q) &&
        !s.subtitle.toLowerCase().includes(q) &&
        !s.keywords.some((k) => k.includes(q) || q.includes(k))
      ) {
        continue;
      }
      if (!q && out.length > 10) continue;
      out.push({
        id: s.id,
        group: 'Destinations',
        label: s.label,
        subtitle: s.subtitle,
        onSelect: () => {
          onNavigateCanonical(s.target(workspace.id, workspace.experience));
          onClose();
        },
      });
    }

    // Direct Sidebar Destinations
    for (const def of NAV_REGISTRY) {
      if (!canAccessDestination(def.id, accessCtx).allowed) continue;
      const label = def.labels[workspace.experience];
      if (!label) continue;
      if (
        q &&
        !label.toLowerCase().includes(q) &&
        !def.searchAliases.some((s) => s.toLowerCase().includes(q))
      ) {
        continue;
      }
      if (out.some((x) => x.label === label)) continue;
      out.push({
        id: `dest-${def.id}`,
        group: 'Destinations',
        label,
        subtitle: workspace.experience === 'personal' ? 'Personal workspace' : 'Professional workspace',
        onSelect: () => {
          onNavigateCanonical({
            surface: 'workspace',
            workspaceId: workspace.id,
            destination: def.id,
          });
          onClose();
        },
      });
    }

    return out;
  }, [
    query,
    workspace,
    accessCtx,
    parcels,
    properties,
    surveys,
    projects,
    clients,
    surveyPoints,
    deliverables,
    assignedSurveyIds,
    activeSurveyId,
    areaUnit,
    onNavigateCanonical,
    onStartNewSurvey,
    onClose,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length > 0 ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].onSelect();
    }
  };

  const groupIcon = (group: CommandItem['group']) => {
    switch (group) {
      case 'Parcels & Land':
      case 'Beacons & Points':
        return <MapPin className="w-3.5 h-3.5 text-ms-brand shrink-0" />;
      case 'Properties & Titles':
        return <Building className="w-3.5 h-3.5 text-ms-brand shrink-0" />;
      case 'Projects':
      case 'Clients':
        return <Briefcase className="w-3.5 h-3.5 text-ms-secondary shrink-0" />;
      case 'Deliverables':
        return <FileOutput className="w-3.5 h-3.5 text-ms-secondary shrink-0" />;
      default:
        return <Compass className="w-3.5 h-3.5 text-ms-secondary shrink-0" />;
    }
  };

  const grouped: { group: CommandItem['group']; rows: { item: CommandItem; flatIdx: number }[] }[] = [];
  items.forEach((item, flatIdx) => {
    const existing = grouped.find((g) => g.group === item.group);
    if (existing) existing.rows.push({ item, flatIdx });
    else grouped.push({ group: item.group, rows: [{ item, flatIdx }] });
  });

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-[#181f2a]/35 backdrop-blur-[2px] px-3 pt-12 sm:pt-16"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
    >
      <div
        className="w-full max-w-xl bg-ms-surface border border-ms-border shadow-[0_12px_32px_rgba(20,28,39,0.16)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2 px-3 py-2 bg-ms-surface-secondary border-b border-ms-border">
          <Search className="w-3.5 h-3.5 text-ms-muted shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              workspace.experience === 'personal'
                ? 'Search surveys, parcels, beacons, COGO, DXF, print plans…'
                : 'Search surveys, projects, clients, parcels, beacons, COGO, invoices, webhooks…'
            }
            className="flex-1 bg-transparent! text-[13px] text-ms-ink placeholder:text-ms-muted outline-none shadow-none!"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-1.5 space-y-1.5">
          {items.length === 0 ? (
            <div className="py-7 px-3 text-center space-y-1">
              <div className="text-[13px] font-semibold text-ms-ink">No matching records or tools</div>
              <p className="text-[12px] text-ms-secondary">
                Try searching by survey name, parcel alias, beacon code, COGO, DXF, or print plans.
              </p>
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="space-y-0.5">
                <div className="px-2 pt-1 pb-0.5 text-[10.5px] font-semibold text-ms-muted">
                  {section.group}
                </div>
                {section.rows.map(({ item, flatIdx }) => {
                  const active = flatIdx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={item.onSelect}
                      className={`w-full text-left px-2.5 py-1.5 flex items-center justify-between gap-2.5 transition-colors ${
                        active ? 'bg-ms-brand-subtle text-ms-ink' : 'text-ms-ink hover:bg-ms-surface-secondary'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {groupIcon(item.group)}
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium truncate">{item.label}</div>
                          {item.subtitle && (
                            <div className="text-[11.5px] text-ms-secondary truncate">{item.subtitle}</div>
                          )}
                        </div>
                      </div>
                      {item.meta && (
                        <span className="font-mono text-[11px] text-ms-secondary shrink-0">{item.meta}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-3 py-1.5 bg-ms-surface-secondary border-t border-ms-border text-[11px] text-ms-muted flex items-center justify-between">
          <span>↑ / ↓ navigate · Enter open · Esc close</span>
          <span className="font-mono">Ctrl / ⌘ K</span>
        </div>
      </div>
    </div>
  );
};

interface UnsavedChangesModalProps {
  open: boolean;
  contextLabel: string;
  onStay: () => void;
  onDiscard: () => void;
}

export const UnsavedChangesModal: React.FC<UnsavedChangesModalProps> = ({
  open,
  contextLabel,
  onStay,
  onDiscard,
}) => {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#181f2a]/35 backdrop-blur-[2px] px-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-modal-title"
      onClick={onStay}
    >
      <div
        className="w-full max-w-md bg-ms-surface border border-ms-border shadow-[0_12px_32px_rgba(20,28,39,0.16)] p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-ms-warning shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 id="unsaved-modal-title" className="text-[15px] font-semibold text-ms-ink">
              Leave with unsaved changes?
            </h2>
            <p className="text-[12.5px] text-ms-secondary leading-snug">
              You have unsaved edits in <strong className="text-ms-ink">{contextLabel}</strong>. Leaving
              now will discard unsaved form edits unless you save first.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-1.5 pt-1">
          <Button variant="outline" size="sm" onClick={onStay}>
            Keep Editing
          </Button>
          <Button variant="destructive" size="sm" onClick={onDiscard}>
            Discard &amp; Leave
          </Button>
        </div>
      </div>
    </div>
  );
};

interface WorkspaceContextModalProps {
  open: boolean;
  workspaces: WorkspaceTenant[];
  activeWorkspaceId: string;
  currentRole: WorkspaceRole;
  surface: AppSurface;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  onSelectWorkspace: (wsId: string) => void;
  onSelectRole: (role: WorkspaceRole) => void;
  onSelectSurface: (surface: AppSurface) => void;
  onChangeAreaUnit: (u: AreaUnit) => void;
  onChangeLengthUnit: (u: LengthUnit) => void;
  onClose: () => void;
}

export const WorkspaceContextModal: React.FC<WorkspaceContextModalProps> = ({
  open,
  workspaces,
  activeWorkspaceId,
  currentRole,
  surface,
  areaUnit,
  lengthUnit,
  onSelectWorkspace,
  onSelectRole,
  onSelectSurface,
  onChangeAreaUnit,
  onChangeLengthUnit,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#181f2a]/35 backdrop-blur-[2px] px-3"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace, role, and surface controls"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-ms-surface border border-ms-border shadow-[0_12px_32px_rgba(20,28,39,0.16)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary border-b border-ms-border flex items-center justify-between">
          <h2 className="text-[13.5px] font-semibold text-ms-ink">
            Switch Workspace &amp; View Context
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace controls"
            className="p-1 text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-3.5 space-y-3 text-[12.5px]">
          <div className="space-y-1.5">
            <span className="text-[11.5px] font-medium text-ms-secondary block">Workspaces</span>
            <div className="space-y-1">
              {workspaces.map((ws) => {
                const active = ws.id === activeWorkspaceId;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => {
                      onSelectWorkspace(ws.id);
                      onClose();
                    }}
                    className={`w-full text-left px-2.5 py-2 border flex items-center justify-between gap-2 ${
                      active
                        ? 'border-ms-brand bg-ms-brand-subtle text-ms-ink'
                        : 'border-ms-border bg-ms-surface hover:bg-ms-surface-hover text-ms-ink'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{ws.name}</div>
                      <div className="text-[11px] text-ms-secondary">
                        {ws.country} · {ws.tier}
                      </div>
                    </div>
                    <Badge tone={ws.experience === 'personal' ? 'neutral' : 'brand'}>
                      {ws.experience === 'personal' ? 'Personal' : 'Professional'}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-ms-secondary">Active RBAC Role</span>
            <select
              value={currentRole}
              onChange={(e) => onSelectRole(e.target.value as WorkspaceRole)}
              className="w-full h-8 px-2.5 text-[12.5px] text-ms-ink"
            >
              {(Object.keys(ROLE_LABELS) as WorkspaceRole[]).map((roleKey) => (
                <option key={roleKey} value={roleKey}>
                  {ROLE_LABELS[roleKey]}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1">
            <span className="text-[11.5px] font-medium text-ms-secondary block">Active Surface</span>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant={surface === 'workspace' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => {
                  onSelectSurface('workspace');
                  onClose();
                }}
              >
                Workspace
              </Button>
              <Button
                variant={surface === 'client-portal' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => {
                  onSelectSurface('client-portal');
                  onClose();
                }}
              >
                <Users className="w-3.5 h-3.5" />
                Client Portal
              </Button>
              <Button
                variant={surface === 'public' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => {
                  onSelectSurface('public');
                  onClose();
                }}
              >
                <Globe className="w-3.5 h-3.5" />
                Public Overview
              </Button>
              {isPlatformOperator(currentRole) && (
                <Button
                  variant={surface === 'platform-operator' ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => {
                    onSelectSurface('platform-operator');
                    onClose();
                  }}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Operator Console
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 bg-ms-surface-secondary/50 -mx-3.5 -mb-3.5 px-3.5 py-2.5 border-t border-ms-border">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-ms-secondary">Area Unit</span>
              <select
                value={areaUnit}
                onChange={(e) => onChangeAreaUnit(e.target.value as AreaUnit)}
                className="w-full h-7 px-2 text-[12px] text-ms-ink bg-ms-surface!"
              >
                <option value="ha">Hectares (ha)</option>
                <option value="acres">Acres (ac)</option>
                <option value="m2">Square Metres (m²)</option>
                <option value="decimals">Decimals (dec)</option>
                <option value="ft2">Square Feet (ft²)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-ms-secondary">Length Unit</span>
              <select
                value={lengthUnit}
                onChange={(e) => onChangeLengthUnit(e.target.value as LengthUnit)}
                className="w-full h-7 px-2 text-[12px] text-ms-ink bg-ms-surface!"
              >
                <option value="m">Metres (m)</option>
                <option value="ft">Feet (ft)</option>
                <option value="yd">Yards (yd)</option>
                <option value="km">Kilometres (km)</option>
              </select>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};

interface NotificationsDrawerProps {
  open: boolean;
  notifications: AppNotificationItem[];
  onClose: () => void;
  onNavigateRoute: (route: NavRoute) => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  notifications,
  onClose,
  onNavigateRoute,
}) => {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-[#181f2a]/30 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Workspace notifications"
    >
      <div
        className="w-full max-w-sm bg-ms-surface h-full flex flex-col shadow-[-8px_0_24px_rgba(20,28,39,0.14)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary border-b border-ms-border flex items-center justify-between">
          <div className="text-[13.5px] font-semibold text-ms-ink flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-ms-brand" />
            Workspace Alerts ({notifications.length})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-1 text-ms-secondary hover:text-ms-ink"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-ms-border">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-ms-muted">
              All clear — no pending reviews, overlap warnings, or sync conflicts.
            </div>
          ) : (
            notifications.map((n) => (
              <div key={n.id} className="p-3 space-y-1 text-xs hover:bg-ms-surface-hover">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ms-ink">{n.title}</span>
                  <Badge
                    tone={
                      n.tone === 'error'
                        ? 'error'
                        : n.tone === 'warning'
                          ? 'warning'
                          : n.tone === 'success'
                            ? 'success'
                            : 'brand'
                    }
                  >
                    {n.tone}
                  </Badge>
                </div>
                <p className="text-ms-secondary leading-snug">{n.detail}</p>
                {n.route && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateRoute(n.route as NavRoute);
                      onClose();
                    }}
                    className="text-ms-brand font-medium hover:underline pt-0.5"
                  >
                    Open →
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  const shortcuts = [
    { keys: 'Ctrl / ⌘ + K', desc: 'Open global workspace search & quick jump' },
    { keys: '?', desc: 'Toggle keyboard shortcuts & field guide modal' },
    { keys: 'Esc', desc: 'Close active modal, command palette, or drawer' },
    { keys: '↑ / ↓ + Enter', desc: 'Navigate and select results inside quick search' },
  ];

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#181f2a]/35 backdrop-blur-[2px] px-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts and field help"
    >
      <div
        className="w-full max-w-md bg-ms-surface border border-ms-border shadow-[0_12px_32px_rgba(20,28,39,0.16)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary border-b border-ms-border flex items-center justify-between">
          <h2 className="text-[13.5px] font-semibold text-ms-ink flex items-center gap-1.5">
            <Keyboard className="w-4 h-4 text-ms-brand" />
            Keyboard Shortcuts &amp; Quick Guide
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="p-1 text-ms-secondary hover:text-ms-ink"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="p-3.5 space-y-3 text-xs">
          <div className="divide-y divide-ms-border">
            {shortcuts.map((s) => (
              <div key={s.keys} className="py-2 flex items-center justify-between gap-3">
                <span className="text-ms-secondary">{s.desc}</span>
                <kbd className="font-mono text-[11px] bg-ms-surface-secondary px-2 py-0.5 text-ms-ink shrink-0">
                  {s.keys}
                </kbd>
              </div>
            ))}
          </div>
          <div className="bg-ms-surface-secondary p-2.5 text-[11.5px] text-ms-secondary space-y-1">
            <div className="font-semibold text-ms-ink flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5 text-ms-brand" />
              Offline-First &amp; Cloud Sync Posture
            </div>
            <p>
              All surveys, parcels, beacons, and evidence are saved locally on this device first with
              zero login required. Sign in via Account to push/pull across devices.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
