import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Building,
  ClipboardList,
  Compass,
  MapPin,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { AppSurface, NavRoute } from '../engine/navigationRouter';
import { isPlatformOperator, ROLE_LABELS } from '../engine/platformStore';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  ClientDirectoryRecord,
  LengthUnit,
  LocalParcelRecord,
  PropertyRecord,
  SurveyJobCard,
  SurveyProjectRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { Button } from './ui/DesignSystem';

export interface CommandItem {
  id: string;
  group: 'Parcels' | 'Properties & Titles' | 'Projects & Clients' | 'Job Cards' | 'Modules';
  label: string;
  subtitle?: string;
  meta?: string;
  onSelect: () => void;
}

interface QuickCommandModalProps {
  open: boolean;
  initialQuery?: string;
  parcels: LocalParcelRecord[];
  properties: PropertyRecord[];
  projects: SurveyProjectRecord[];
  clients: ClientDirectoryRecord[];
  jobs: SurveyJobCard[];
  modules: { id: NavRoute; label: string; section: string }[];
  areaUnit: AreaUnit;
  onClose: () => void;
  onSelectParcel: (parcelId: string) => void;
  onSelectProperty: (propertyId: string) => void;
  onNavigateRoute: (route: NavRoute) => void;
}

export const QuickCommandModal: React.FC<QuickCommandModalProps> = ({
  open,
  initialQuery = '',
  parcels,
  properties,
  projects,
  clients,
  jobs,
  modules,
  areaUnit,
  onClose,
  onSelectParcel,
  onSelectProperty,
  onNavigateRoute,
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

    const matchedParcels = parcels
      .filter(
        (p) =>
          !p.metadata?.archived &&
          (!q ||
            p.revision.alias.toLowerCase().includes(q) ||
            (p.metadata?.reference ?? '').toLowerCase().includes(q) ||
            (p.metadata?.location ?? '').toLowerCase().includes(q))
      )
      .slice(0, q ? 5 : 3);

    for (const p of matchedParcels) {
      out.push({
        id: `parcel-${p.id}`,
        group: 'Parcels',
        label: p.revision.alias,
        subtitle: p.metadata?.location || p.metadata?.reference || 'Measured parcel',
        meta: formatArea(p.revision.metrics.netM2, areaUnit),
        onSelect: () => {
          onSelectParcel(p.id);
          onClose();
        },
      });
    }

    const matchedProps = properties
      .filter(
        (prop) =>
          !q ||
          prop.title.toLowerCase().includes(q) ||
          prop.district.toLowerCase().includes(q) ||
          prop.blockNumber.toLowerCase().includes(q) ||
          prop.plotNumber.toLowerCase().includes(q) ||
          prop.ownerClaimant.toLowerCase().includes(q) ||
          (prop.volumeNumber ?? '').toLowerCase().includes(q) ||
          (prop.folioNumber ?? '').toLowerCase().includes(q) ||
          (prop.instrumentNumber ?? '').toLowerCase().includes(q) ||
          (prop.salesAgreementReference ?? '').toLowerCase().includes(q)
      )
      .slice(0, q ? 5 : 2);

    for (const prop of matchedProps) {
      out.push({
        id: `prop-${prop.id}`,
        group: 'Properties & Titles',
        label: prop.title,
        subtitle: `${prop.ownerClaimant} · ${prop.district} ${prop.blockNumber} ${prop.plotNumber}`,
        meta: prop.volumeNumber || prop.tenureType,
        onSelect: () => {
          onSelectProperty(prop.id);
          onClose();
        },
      });
    }

    const matchedProjects = projects
      .filter(
        (proj) =>
          !q ||
          proj.title.toLowerCase().includes(q) ||
          proj.code.toLowerCase().includes(q) ||
          proj.leadSurveyor.toLowerCase().includes(q)
      )
      .slice(0, q ? 3 : 0);

    for (const proj of matchedProjects) {
      out.push({
        id: `proj-${proj.id}`,
        group: 'Projects & Clients',
        label: `${proj.code} — ${proj.title}`,
        subtitle: `Lead: ${proj.leadSurveyor}`,
        meta: proj.status,
        onSelect: () => {
          onNavigateRoute('projects');
          onClose();
        },
      });
    }

    const matchedClients = clients
      .filter(
        (cli) =>
          !q ||
          cli.name.toLowerCase().includes(q) ||
          cli.contactEmail.toLowerCase().includes(q)
      )
      .slice(0, q ? 3 : 0);

    for (const cli of matchedClients) {
      out.push({
        id: `cli-${cli.id}`,
        group: 'Projects & Clients',
        label: cli.name,
        subtitle: cli.contactEmail,
        meta: cli.organisationType,
        onSelect: () => {
          onNavigateRoute('projects');
          onClose();
        },
      });
    }

    const matchedJobs = jobs
      .filter(
        (j) =>
          !q ||
          j.jobCode.toLowerCase().includes(q) ||
          j.title.toLowerCase().includes(q) ||
          j.clientName.toLowerCase().includes(q) ||
          j.parcelAlias.toLowerCase().includes(q)
      )
      .slice(0, q ? 4 : 0);

    for (const j of matchedJobs) {
      out.push({
        id: `job-${j.id}`,
        group: 'Job Cards',
        label: `${j.jobCode} · ${j.title}`,
        subtitle: `${j.clientName} · ${j.parcelAlias}`,
        meta: j.status,
        onSelect: () => {
          onNavigateRoute('ops-jobs');
          onClose();
        },
      });
    }

    const matchedModules = modules
      .filter(
        (m) =>
          !q ||
          m.label.toLowerCase().includes(q) ||
          m.section.toLowerCase().includes(q)
      )
      .slice(0, q ? 6 : 5);

    for (const m of matchedModules) {
      out.push({
        id: `mod-${m.id}`,
        group: 'Modules',
        label: m.label,
        subtitle: m.section,
        onSelect: () => {
          onNavigateRoute(m.id);
          onClose();
        },
      });
    }

    return out;
  }, [
    query,
    parcels,
    properties,
    projects,
    clients,
    jobs,
    modules,
    areaUnit,
    onSelectParcel,
    onSelectProperty,
    onNavigateRoute,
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
      setActiveIndex((prev) =>
        items.length > 0 ? (prev - 1 + items.length) % items.length : 0
      );
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].onSelect();
    }
  };

  const groupIcon = (group: CommandItem['group']) => {
    switch (group) {
      case 'Parcels':
        return <MapPin className="w-3.5 h-3.5 text-ms-brand shrink-0" />;
      case 'Properties & Titles':
        return <Building className="w-3.5 h-3.5 text-ms-brand shrink-0" />;
      case 'Projects & Clients':
        return <Briefcase className="w-3.5 h-3.5 text-ms-secondary shrink-0" />;
      case 'Job Cards':
        return <ClipboardList className="w-3.5 h-3.5 text-ms-secondary shrink-0" />;
      default:
        return <Compass className="w-3.5 h-3.5 text-ms-secondary shrink-0" />;
    }
  };

  // Group items preserving flat index for keyboard highlight
  const grouped: { group: CommandItem['group']; rows: { item: CommandItem; flatIdx: number }[] }[] = [];
  items.forEach((item, flatIdx) => {
    const existing = grouped.find((g) => g.group === item.group);
    if (existing) {
      existing.rows.push({ item, flatIdx });
    } else {
      grouped.push({ group: item.group, rows: [{ item, flatIdx }] });
    }
  });

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-16 sm:pt-24"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
    >
      <div
        className="w-full max-w-xl bg-ms-surface border border-ms-border rounded-[8px] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-ms-border bg-ms-topbar">
          <Search className="w-4 h-4 text-ms-muted shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search parcels, properties, titles, owners, jobs, clients, or modules…"
            className="flex-1 bg-transparent text-sm text-ms-ink placeholder:text-ms-muted outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-[4px] text-ms-secondary hover:bg-ms-surface-secondary"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-2">
          {items.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-1">
              <div className="text-sm font-semibold text-ms-ink">
                No matching records or modules
              </div>
              <p className="text-xs text-ms-secondary">
                Try searching by parcel alias, property volume/folio, owner name, job code, or workspace module.
              </p>
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="space-y-0.5">
                <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-semibold text-ms-muted">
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
                      className={`w-full text-left px-2.5 py-2 rounded-[6px] flex items-center justify-between gap-3 transition-colors ${
                        active
                          ? 'bg-ms-brand-subtle text-ms-ink'
                          : 'text-ms-ink hover:bg-ms-surface-secondary'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {groupIcon(item.group)}
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium truncate">{item.label}</div>
                          {item.subtitle && (
                            <div className="text-xs text-ms-secondary truncate">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                      </div>
                      {item.meta && (
                        <span className="font-mono text-[11px] text-ms-secondary shrink-0">
                          {item.meta}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-ms-border bg-ms-surface-secondary text-[11px] text-ms-muted flex items-center justify-between">
          <span>Use ↑ / ↓ to navigate · Enter to open · Esc to close</span>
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
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-modal-title"
      onClick={onStay}
    >
      <div
        className="w-full max-w-md bg-ms-surface border border-ms-border rounded-[8px] shadow-xl p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-ms-warning shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 id="unsaved-modal-title" className="font-display text-base font-semibold text-ms-ink">
              Leave with unsaved changes?
            </h2>
            <p className="text-[13px] text-ms-secondary leading-relaxed">
              You have unsaved edits in <strong className="text-ms-ink">{contextLabel}</strong>. Leaving now will discard the active form state unless you save first.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onStay}>
            Keep Editing
          </Button>
          <Button variant="destructive" onClick={onDiscard}>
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
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace, role, and measurement unit settings"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-ms-surface border border-ms-border rounded-[8px] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-ms-border bg-ms-surface-secondary flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-ms-ink">
            Workspace, Role &amp; Surface Controls
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace controls"
            className="p-1 rounded-[4px] text-ms-secondary hover:bg-ms-border/50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-[13px]">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ms-secondary">Active Workspace</span>
            <select
              value={activeWorkspaceId}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              className="w-full h-9 px-2.5 rounded-[6px] bg-ms-surface border border-ms-border text-ms-ink text-[13px]"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.tier})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ms-secondary">Active RBAC Role</span>
            <select
              value={currentRole}
              onChange={(e) => onSelectRole(e.target.value as WorkspaceRole)}
              className="w-full h-9 px-2.5 rounded-[6px] bg-ms-surface border border-ms-border text-ms-ink text-[13px]"
            >
              {(Object.keys(ROLE_LABELS) as WorkspaceRole[]).map((roleKey) => (
                <option key={roleKey} value={roleKey}>
                  {ROLE_LABELS[roleKey].label}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-ms-secondary block">Active Surface</span>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={surface === 'workspace' ? 'primary' : 'outline'}
                onClick={() => {
                  onSelectSurface('workspace');
                  onClose();
                }}
              >
                Subscriber Workspace
              </Button>
              <Button
                variant={surface === 'client-portal' ? 'primary' : 'outline'}
                onClick={() => {
                  onSelectSurface('client-portal');
                  onClose();
                }}
              >
                <Users className="w-3.5 h-3.5" />
                Client Portal
              </Button>
              {isPlatformOperator(currentRole) && (
                <Button
                  variant={surface === 'platform-operator' ? 'primary' : 'outline'}
                  className="col-span-2"
                  onClick={() => {
                    onSelectSurface('platform-operator');
                    onClose();
                  }}
                >
                  <Shield className="w-3.5 h-3.5" />
                  Platform Operator Console
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-ms-border">
            <label className="space-y-1">
              <span className="block text-xs font-medium text-ms-secondary">Area Unit</span>
              <select
                value={areaUnit}
                onChange={(e) => onChangeAreaUnit(e.target.value as AreaUnit)}
                className="w-full h-9 px-2.5 rounded-[6px] bg-ms-surface border border-ms-border text-ms-ink text-[13px]"
              >
                <option value="ha">Hectares (ha)</option>
                <option value="acres">Acres (ac)</option>
                <option value="m2">Square Metres (m²)</option>
                <option value="decimals">Decimals (dec)</option>
                <option value="ft2">Square Feet (ft²)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="block text-xs font-medium text-ms-secondary">Length Unit</span>
              <select
                value={lengthUnit}
                onChange={(e) => onChangeLengthUnit(e.target.value as LengthUnit)}
                className="w-full h-9 px-2.5 rounded-[6px] bg-ms-surface border border-ms-border text-ms-ink text-[13px]"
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
