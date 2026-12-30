import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Briefcase,
  Building,
  ClipboardList,
  Compass,
  Globe,
  HelpCircle,
  Keyboard,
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
  AppNotificationItem,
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
import { Badge, Button } from './ui/DesignSystem';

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
      .slice(0, q ? 8 : 6);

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

  const grouped: { group: CommandItem['group']; rows: { item: CommandItem; flatIdx: number }[] }[] =
    [];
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
      className="no-print fixed inset-0 z-50 flex items-start justify-center bg-[#181f2a]/35 backdrop-blur-[2px] px-3 pt-12 sm:pt-16"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
    >
      <div
        className="w-full max-w-xl bg-ms-surface shadow-[0_12px_32px_rgba(20,28,39,0.16)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2 px-3 py-2 bg-ms-surface-secondary">
          <Search className="w-3.5 h-3.5 text-ms-muted shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search parcels, properties, COGO, points, layers, docs, team, jobs…"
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
              <div className="text-[13px] font-semibold text-ms-ink">
                No matching records or modules
              </div>
              <p className="text-[12px] text-ms-secondary">
                Try searching by parcel alias, property volume/folio, COGO, beacons, or workspace
                module.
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
                        active
                          ? 'bg-ms-brand-subtle text-ms-ink'
                          : 'text-ms-ink hover:bg-ms-surface-secondary'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {groupIcon(item.group)}
                        <div className="min-w-0">
                          <div className="text-[12.5px] font-medium truncate">{item.label}</div>
                          {item.subtitle && (
                            <div className="text-[11.5px] text-ms-secondary truncate">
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

        <div className="px-3 py-1.5 bg-ms-surface-secondary text-[11px] text-ms-muted flex items-center justify-between">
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
        className="w-full max-w-md bg-ms-surface shadow-[0_12px_32px_rgba(20,28,39,0.16)] p-4 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-ms-warning shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2
              id="unsaved-modal-title"
              className="font-display text-[15px] font-semibold text-ms-ink"
            >
              Leave with unsaved changes?
            </h2>
            <p className="text-[12.5px] text-ms-secondary leading-snug">
              You have unsaved edits in <strong className="text-ms-ink">{contextLabel}</strong>.
              Leaving now will discard the active form state unless you save first.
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
      aria-label="Workspace, role, and measurement unit settings"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-ms-surface shadow-[0_12px_32px_rgba(20,28,39,0.16)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary flex items-center justify-between">
          <h2 className="font-display text-[13.5px] font-semibold text-ms-ink">
            Workspace, Role &amp; Surface Controls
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
          <label className="block space-y-1">
            <span className="text-[11.5px] font-medium text-ms-secondary">Active Workspace</span>
            <select
              value={activeWorkspaceId}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              className="w-full h-8 px-2.5 text-[12.5px] text-ms-ink"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.tier})
                </option>
              ))}
            </select>
          </label>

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
            <span className="text-[11.5px] font-medium text-ms-secondary block">
              Active Surface
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant={surface === 'workspace' ? 'primary' : 'outline'}
                size="sm"
                onClick={() => {
                  onSelectSurface('workspace');
                  onClose();
                }}
              >
                Subscriber Workspace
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

          <div className="grid grid-cols-2 gap-2 pt-2 bg-ms-surface-secondary/50 -mx-3.5 -mb-3.5 px-3.5 py-2.5">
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
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary flex items-center justify-between">
          <div className="font-display text-[13.5px] font-semibold text-ms-ink flex items-center gap-1.5">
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

        <div className="flex-1 overflow-y-auto divide-y divide-ms-surface-secondary">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-ms-muted">
              All clear — no pending QA reviews, overlap warnings, or sync conflicts.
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
                    Open module →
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

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  open,
  onClose,
}) => {
  if (!open) return null;

  const shortcuts = [
    { keys: 'Ctrl / ⌘ + K', desc: 'Open global workspace search & quick module jump' },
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
        className="w-full max-w-md bg-ms-surface shadow-[0_12px_32px_rgba(20,28,39,0.16)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 bg-ms-surface-secondary flex items-center justify-between">
          <h2 className="font-display text-[13.5px] font-semibold text-ms-ink flex items-center gap-1.5">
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
          <div className="divide-y divide-ms-surface-secondary">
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
              All parcels, survey beacons, and up to 20 MB ownership attachments are saved locally
              on this device first with zero login required. Sign in via Account to push/pull across
              devices.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
