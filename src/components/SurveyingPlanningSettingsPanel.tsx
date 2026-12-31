import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Compass,
  Download,
  FileCheck2,
  Globe2,
  History,
  Layers,
  MapPin,
  RotateCcw,
  Route,
  Ruler,
  Search,
  ShieldAlert,
  Trees,
  Truck,
  Upload,
} from 'lucide-react';
import {
  GLOBAL_GEODETIC_CONTROL_POINTS,
  GLOBAL_GEODETIC_PORTAL_INFO,
} from '../data/globalGeodeticControl';
import {
  ALL_ACCESS_MODES,
  applyPlanningImport,
  canManagePlanningProfile,
  convertValueToMetric,
  createEmptyLandUseStandards,
  diffPlanningProfiles,
  evaluateCrossBoundaryHolding,
  loadPlanningSettingsStore,
  previewPlanningImport,
  restoreProfileRevision,
  savePlanningSettingsStore,
  STARTER_LAND_USE_CATALOGUE,
  STARTER_ROAD_CLASSES,
  suggestProfileForCoordinate,
  transitionProfileStatus,
  validateLocalRuleOverride,
  type PlanningProfileVersion,
  type PlanningRule,
  type PlanningSettingsStore,
  type RuleOutcome,
} from '../engine/planningSettings';
import {
  CONTROL_DESCRIPTOR_LABELS,
  exportControlRegisterCsv,
  previewControlBulkImportCsv,
  searchControlRegister,
  type SurveyControlDescriptorCode,
  type SurveyControlStation,
} from '../engine/surveyControlRegister';
import type { WorkspaceRole } from '../types/parcel';
import { Badge, Button, NoticeBanner } from './ui/DesignSystem';

export type PlanningSettingsModuleId =
  | 'country-jurisdiction'
  | 'survey-control'
  | 'crs-units'
  | 'land-use-zoning'
  | 'roads-access'
  | 'commercial-service-lanes'
  | 'subdivision-rules'
  | 'development-standards'
  | 'environmental-restrictions'
  | 'standards-regulations'
  | 'import-export';

const PLANNING_MODULES: Array<{
  id: PlanningSettingsModuleId;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'country-jurisdiction', label: '1. Country & Jurisdiction', shortDesc: 'Profiles, scopes & conflict review', icon: Globe2 },
  { id: 'survey-control', label: '2. Survey Control Points', shortDesc: 'Survey Control Register & CSV import', icon: Compass },
  { id: 'crs-units', label: '3. Coordinate Systems & Units', shortDesc: 'Datum checks & exact conversions', icon: Ruler },
  { id: 'land-use-zoning', label: '4. Land Use & Zoning', shortDesc: '32 categories, custom codes & uses', icon: Layers },
  { id: 'roads-access', label: '5. Roads & Access', shortDesc: '12 road classes & cross-sections', icon: Route },
  { id: 'commercial-service-lanes', label: '6. Commercial Service Lanes', shortDesc: 'Rear lanes, loading, waste & emergency', icon: Truck },
  { id: 'subdivision-rules', label: '7. Subdivision Rules', shortDesc: 'Targets, residuals, setbacks & phases', icon: Building2 },
  { id: 'development-standards', label: '8. Development Standards', shortDesc: 'Density, coverage, FAR & height', icon: FileCheck2 },
  { id: 'environmental-restrictions', label: '9. Environmental Restrictions', shortDesc: 'Buffers, wetlands & hazard overlays', icon: Trees },
  { id: 'standards-regulations', label: '10. Standards & Regulations', shortDesc: 'Versions, diffs, audit & restore', icon: History },
  { id: 'import-export', label: '11. Import & Export', shortDesc: 'Versioned JSON dry-run & rollback', icon: Upload },
];

interface SurveyingPlanningSettingsPanelProps {
  role: WorkspaceRole;
  actorName: string;
  initialModule?: PlanningSettingsModuleId;
  onOpenControlRegister?: () => void;
  onOpenSubdivision?: () => void;
  onAudit?: (action: string, targetType: string, targetId: string, summary: string) => void;
}

export const SurveyingPlanningSettingsPanel: React.FC<SurveyingPlanningSettingsPanelProps> = ({
  role,
  actorName,
  initialModule = 'country-jurisdiction',
  onOpenControlRegister,
  onOpenSubdivision,
  onAudit,
}) => {
  const [store, setStore] = useState<PlanningSettingsStore>(() => loadPlanningSettingsStore());
  const [activeModule, setActiveModule] = useState<PlanningSettingsModuleId>(initialModule);
  const [moduleSearch, setModuleSearch] = useState('');
  const [selectedUseCode, setSelectedUseCode] = useState('LU01');
  const [selectedRoadCode, setSelectedRoadCode] = useState('RC04');
  const [newCustomUseLabel, setNewCustomUseLabel] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [controlCsvText, setControlCsvText] = useState('');
  const [controlSearch, setControlSearch] = useState('');
  const [controlTypeFilter, setControlTypeFilter] = useState<SurveyControlDescriptorCode | 'all'>('all');
  const [controlStations, setControlStations] = useState<SurveyControlStation[]>([]);
  const [notice, setNotice] = useState<{ tone: 'info' | 'warning' | 'success' | 'error'; text: string } | null>(null);

  const activeProfile: PlanningProfileVersion = useMemo(
    () =>
      store.profiles.find((p) => p.profileId === store.activeProfileId) ??
      store.profiles[0],
    [store.profiles, store.activeProfileId]
  );

  const canEdit = canManagePlanningProfile(role, 'edit').allowed;
  const canActivate = canManagePlanningProfile(role, 'activate').allowed;

  const persistStore = (next: PlanningSettingsStore) => {
    setStore(next);
    savePlanningSettingsStore(next);
  };

  const visibleModules = useMemo(() => {
    const q = moduleSearch.trim().toLowerCase();
    if (!q) return PLANNING_MODULES;
    return PLANNING_MODULES.filter(
      (m) => m.label.toLowerCase().includes(q) || m.shortDesc.toLowerCase().includes(q)
    );
  }, [moduleSearch]);

  const allLandUses = useMemo(
    () => [...STARTER_LAND_USE_CATALOGUE, ...store.customLandUseCatalogue],
    [store.customLandUseCatalogue]
  );

  const selectedUseStandards =
    activeProfile.landUseStandards[selectedUseCode] ?? createEmptyLandUseStandards(selectedUseCode);

  const selectedRoadConfig = activeProfile.roadClasses[selectedRoadCode];

  const updateActiveProfile = (updater: (p: PlanningProfileVersion) => PlanningProfileVersion, auditMsg: string) => {
    if (!canEdit) {
      setNotice({ tone: 'warning', text: `Role "${role}" is read-only for planning settings.` });
      return;
    }
    const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const updated = updater({ ...activeProfile, updatedAtUtc: now, updatedBy: actorName });
    const nextProfiles = store.profiles.map((p) =>
      p.profileId === activeProfile.profileId ? updated : p
    );
    const nextStore: PlanningSettingsStore = {
      ...store,
      profiles: nextProfiles,
      auditLog: [
        {
          id: `plaud-${Date.now().toString(36)}`,
          timestampUtc: now,
          actor: actorName,
          role,
          action: 'profile.updated',
          profileId: activeProfile.profileId,
          version: updated.version,
          summary: auditMsg,
        },
        ...store.auditLog,
      ].slice(0, 200),
    };
    persistStore(nextStore);
    onAudit?.('planning.updated', 'planning_profile', activeProfile.profileId, auditMsg);
    setNotice({ tone: 'success', text: auditMsg });
  };

  const handleAddCustomLandUse = () => {
    const label = newCustomUseLabel.trim();
    if (!label || !canEdit) return;
    const code = `LU-CUST-${store.customLandUseCatalogue.length + 1}`;
    const nextStore: PlanningSettingsStore = {
      ...store,
      customLandUseCatalogue: [
        ...store.customLandUseCatalogue,
        { code, label, localCodes: [], authorityStatus: 'draft', isCustom: true },
      ],
      profiles: store.profiles.map((p) =>
        p.profileId === activeProfile.profileId
          ? {
              ...p,
              landUseStandards: {
                ...p.landUseStandards,
                [code]: createEmptyLandUseStandards(code),
              },
            }
          : p
      ),
    };
    persistStore(nextStore);
    setSelectedUseCode(code);
    setNewCustomUseLabel('');
    setNotice({ tone: 'success', text: `Added custom land-use category ${code} (${label}) without renumbering.` });
  };

  const handleAddDraftRule = (parameter: string, value: number, unit: 'm' | 'm2' | 'ft' | 'pct') => {
    const rule: PlanningRule = {
      id: `RULE-${parameter}-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      profileId: activeProfile.profileId,
      scopeLevel: 'authority',
      jurisdictionId: activeProfile.scopes[0]?.id ?? 'scope-ug',
      zoneCode: null,
      overlayCode: null,
      useCode: selectedUseCode,
      roadClassCode: null,
      accessMode: 'customer vehicle',
      parameter,
      operator: '>=',
      value,
      unit,
      outcome: 'conditional',
      severity: 'assumption',
      authority: activeProfile.authority,
      instrumentTitle: 'Local draft assumption (unverified)',
      clause: null,
      page: null,
      sourceUrl: null,
      effectiveFrom: null,
      effectiveTo: null,
      version: activeProfile.version,
      reviewState: 'draft',
      evidenceNote: 'User-entered draft parameter; requires authoritative source before activation.',
    };
    // Verify against any existing binding rule on the same parameter
    const binding = activeProfile.rules.find(
      (r) => r.parameter === parameter && r.severity === 'binding'
    );
    if (binding) {
      const check = validateLocalRuleOverride(binding, rule, activeProfile.exemptions);
      if (!check.allowed) {
        setNotice({ tone: 'error', text: check.reason });
        return;
      }
    }
    updateActiveProfile(
      (p) => ({ ...p, rules: [...p.rules, rule] }),
      `Added draft rule ${rule.id} (${parameter} >= ${value} ${unit}).`
    );
  };

  const handleStatusTransition = (target: 'reviewed' | 'active' | 'withdrawn') => {
    const res = transitionProfileStatus(
      store,
      activeProfile.profileId,
      target,
      actorName,
      role,
      `Manual ${target} transition from Settings > Surveying & Land Planning.`
    );
    if (!res.ok) {
      setNotice({ tone: 'warning', text: res.message });
      return;
    }
    persistStore(res.store);
    setNotice({ tone: 'success', text: res.message });
  };

  const handleExportProfileJson = () => {
    const json = JSON.stringify(activeProfile, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProfile.profileId}-v${activeProfile.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice({ tone: 'info', text: `Exported ${activeProfile.profileId} v${activeProfile.version} JSON.` });
  };

  const importPreview = useMemo(
    () => (importJsonText.trim() ? previewPlanningImport(store, importJsonText) : null),
    [store, importJsonText]
  );

  const controlImportPreview = useMemo(
    () => (controlCsvText.trim() ? previewControlBulkImportCsv(controlCsvText, controlStations) : null),
    [controlCsvText, controlStations]
  );

  const filteredControls = useMemo(
    () =>
      searchControlRegister(controlStations, controlSearch, {
        stationType: controlTypeFilter,
      }),
    [controlStations, controlSearch, controlTypeFilter]
  );

  const locationSuggestion = useMemo(
    () => suggestProfileForCoordinate(store, 32.582, 0.346),
    [store]
  );

  const crossZoneSample = useMemo(
    () =>
      evaluateCrossBoundaryHolding(
        activeProfile,
        ['ZONE-RES-1', 'ZONE-MIX-2'],
        selectedUseCode,
        { minFrontageM: selectedUseStandards.minFrontageM }
      ),
    [activeProfile, selectedUseCode, selectedUseStandards.minFrontageM]
  );

  const latestDiff = useMemo(() => {
    const prev = store.revisionHistory.find((h) => h.profileId === activeProfile.profileId);
    return prev ? diffPlanningProfiles(prev, activeProfile) : [];
  }, [store.revisionHistory, activeProfile]);

  return (
    <div className="space-y-4" data-testid="surveying-planning-settings">
      {/* Header banner showing active jurisdiction, version, and review status */}
      <div className="bg-ms-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold font-display text-ms-ink">
              Surveying &amp; Land Planning
            </h2>
            <Badge tone="warning">
              {activeProfile.label} · {activeProfile.profileId} v{activeProfile.version}
            </Badge>
            <Badge tone={activeProfile.status === 'active' ? 'success' : 'neutral'}>
              Status: {activeProfile.status}
            </Badge>
            {!store.confirmedJurisdiction && (
              <Badge tone="warning">Jurisdiction unconfirmed</Badge>
            )}
          </div>
          <p className="text-xs text-ms-secondary mt-1">
            Configure country profiles, Survey Control Register rules, 32 land-use categories, 12 road classes, and subdivision parameters. Unverified standards remain in draft status and never imply governmental approval.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowAdvanced((v) => !v)}
          >
            {showAdvanced ? 'Hide Advanced' : 'Show Advanced'}
          </Button>
          {onOpenSubdivision && (
            <Button size="sm" variant="primary" onClick={onOpenSubdivision}>
              Open Guided Subdivision
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <NoticeBanner tone={notice.tone} title="Planning Settings">
          {notice.text}
        </NoticeBanner>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-4">
        {/* Left searchable 11-module rail */}
        <div className="bg-ms-surface p-3 space-y-2 h-fit">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-2.5" />
            <input
              type="search"
              value={moduleSearch}
              onChange={(e) => setModuleSearch(e.target.value)}
              placeholder="Search 11 modules..."
              aria-label="Search surveying and land planning modules"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-ms-surface-secondary text-ms-ink"
            />
          </div>
          <nav aria-label="Surveying and land planning modules" className="space-y-1">
            {visibleModules.map((mod) => {
              const Icon = mod.icon;
              const isActive = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  data-planning-module={mod.id}
                  onClick={() => setActiveModule(mod.id)}
                  className={`w-full flex items-start gap-2 px-2.5 py-2 text-left transition-colors ${
                    isActive
                      ? 'bg-ms-brand-subtle text-ms-ink font-semibold border-l-2 border-ms-brand'
                      : 'text-ms-secondary hover:bg-ms-surface-secondary'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs leading-tight truncate">{mod.label}</div>
                    <div className="text-[11px] text-ms-muted truncate">{mod.shortDesc}</div>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Active Module Editor */}
        <div className="bg-ms-surface border border-ms-border p-4 space-y-4 min-w-0">
          {/* 1. Country & Jurisdiction */}
          {activeModule === 'country-jurisdiction' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ms-border pb-3">
                <div>
                  <h3 className="text-sm font-bold text-ms-ink">Country &amp; Jurisdiction</h3>
                  <p className="text-xs text-ms-secondary">
                    Multi-level hierarchy: Country → Region → District → Municipality → Authority → Zone → Overlay → Organisation → Project.
                  </p>
                </div>
                <select
                  aria-label="Select country planning profile"
                  value={activeProfile.profileId}
                  onChange={(e) =>
                    persistStore({ ...store, activeProfileId: e.target.value, confirmedJurisdiction: false })
                  }
                  className="px-2.5 py-1.5 text-xs bg-ms-surface-secondary border border-ms-border text-ms-ink"
                >
                  {store.profiles
                    .filter((p) => !p.fixture)
                    .map((p) => (
                      <option key={p.profileId} value={p.profileId}>
                        {p.label} ({p.profileId} v{p.version} · {p.status})
                      </option>
                    ))}
                </select>
              </div>

              {locationSuggestion && !store.confirmedJurisdiction && (
                <div className="p-3 bg-ms-surface-secondary border border-ms-border flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2 text-xs text-ms-ink">
                    <MapPin className="w-4 h-4 text-ms-brand-fg shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">Suggested jurisdiction from map extent:</span>{' '}
                      {locationSuggestion.label} — {locationSuggestion.scopeName}. Device language or GPS is never applied silently.
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      persistStore({
                        ...store,
                        activeProfileId: locationSuggestion.profileId,
                        confirmedJurisdiction: true,
                      });
                      setNotice({
                        tone: 'success',
                        text: `Confirmed active jurisdiction profile ${locationSuggestion.label} (${locationSuggestion.profileId}).`,
                      });
                    }}
                  >
                    Confirm jurisdiction
                  </Button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-ms-surface-secondary border border-ms-border space-y-1.5">
                  <div className="font-semibold text-ms-ink">Active Hierarchy Scopes</div>
                  {activeProfile.scopes.map((sc) => (
                    <div key={sc.id} className="flex items-center justify-between py-1 border-b border-ms-border/50 last:border-0">
                      <span className="font-medium text-ms-ink">{sc.localName}</span>
                      <span className="font-mono text-[11px] text-ms-muted">
                        {sc.level} · {sc.code}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="p-3 bg-ms-surface-secondary border border-ms-border space-y-1.5">
                  <div className="font-semibold text-ms-ink">Official Research References (Uganda)</div>
                  {activeProfile.referenceSources.map((src) => (
                    <div key={src.url} className="py-1 border-b border-ms-border/50 last:border-0">
                      <div className="font-medium text-ms-ink">{src.title}</div>
                      <div className="text-[11px] text-ms-secondary">{src.note}</div>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[11px] text-ms-link underline break-all"
                      >
                        {src.url}
                      </a>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-3 border border-ms-border bg-ms-canvas text-xs flex items-center justify-between">
                <span>
                  Cross-boundary zone check ({crossZoneSample.zonesEvaluated.join(' + ')}):{' '}
                  {crossZoneSample.hasUnresolvedOverlap
                    ? `${crossZoneSample.conflicts.length} conflict(s) flagged`
                    : `${crossZoneSample.missingRules.length} unverified parameter(s) kept unknown`}
                </span>
                <Badge tone={crossZoneSample.hasUnresolvedOverlap ? 'error' : 'neutral'}>
                  {crossZoneSample.hasUnresolvedOverlap ? 'Conflict review required' : 'Per-zone evaluation active'}
                </Badge>
              </div>
            </div>
          )}

          {/* 2. Survey Control Points */}
          {activeModule === 'survey-control' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ms-border pb-3">
                <div>
                  <h3 className="text-sm font-bold text-ms-ink">Survey Control Points &amp; Register</h3>
                  <p className="text-xs text-ms-secondary">
                    Supports SC01–SC09, Temporary Control, and Boundary Monuments. Retains &ldquo;Primary Markstone&rdquo; as a searchable legacy alias. Synthetic or unverified stations are excluded from verified ties.
                  </p>
                </div>
                <div className="flex gap-2">
                  {onOpenControlRegister && (
                    <Button size="sm" variant="primary" onClick={onOpenControlRegister}>
                      Open Full Control Register
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const csv = exportControlRegisterCsv(controlStations);
                      const blob = new Blob([csv], { type: 'text/csv' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = 'survey-control-register.csv';
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                  >
                    <Download className="w-3.5 h-3.5 mr-1" /> Export CSV
                  </Button>
                </div>
              </div>

              <div className="bg-ms-surface-secondary p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-ms-ink">
                  <strong>{GLOBAL_GEODETIC_CONTROL_POINTS.length} preloaded {GLOBAL_GEODETIC_PORTAL_INFO.catalogEdition} reference stations</strong>{' '}
                  are available in Map Explorer &amp; Survey Control Register (including{' '}
                  {GLOBAL_GEODETIC_CONTROL_POINTS.filter((s) => s.country === 'Uganda').length} Uganda MLHUD UGRF hubs and published IGS20/ITRF2020 global stations). Import official CSV datasets from ugrf.mlhud.go.ug/sbc below or in the full Control Register.
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-xs font-semibold text-ms-ink block">
                    Bulk CSV Import Preview (32-column control-import.csv format)
                  </label>
                  <textarea
                    rows={5}
                    value={controlCsvText}
                    onChange={(e) => setControlCsvText(e.target.value)}
                    placeholder="Paste CSV with headers: station_id,authority,station_code,...,horizontal_crs,verification_status"
                    className="w-full p-2 text-xs font-mono bg-ms-surface-secondary border border-ms-border text-ms-ink"
                  />
                  {controlImportPreview && (
                    <div className="p-2.5 bg-ms-surface-secondary border border-ms-border text-xs space-y-1">
                      <div className="flex flex-wrap gap-2 font-mono">
                        <Badge tone="success">Ready: {controlImportPreview.readyCount}</Badge>
                        <Badge tone="neutral">Duplicates: {controlImportPreview.duplicateCount}</Badge>
                        <Badge tone="error">Errors: {controlImportPreview.errorCount}</Badge>
                      </div>
                      {controlImportPreview.rows.map((row) => (
                        <div key={row.rowIndex} className="text-[11px] text-ms-secondary">
                          Row {row.rowIndex} ({row.stationCode || '—'}): <strong>{row.status}</strong>{' '}
                          {[...row.errors, ...row.warnings].join(' ')}
                        </div>
                      ))}
                      {controlImportPreview.readyCount > 0 && canEdit && (
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => {
                            const ready = controlImportPreview.rows
                              .filter((r) => r.status === 'ready' && r.station)
                              .map((r) => r.station!);
                            setControlStations((prev) => [...prev, ...ready]);
                            setControlCsvText('');
                            setNotice({
                              tone: 'success',
                              text: `Staged ${ready.length} control station(s) into local Survey Control Register (imported verification flags downgraded pending review).`,
                            });
                          }}
                        >
                          Import {controlImportPreview.readyCount} Staged Station(s)
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="search"
                      value={controlSearch}
                      onChange={(e) => setControlSearch(e.target.value)}
                      placeholder="Search code, authority, or 'Primary Markstone'..."
                      className="flex-1 px-2.5 py-1.5 text-xs bg-ms-surface-secondary border border-ms-border text-ms-ink"
                    />
                    <select
                      aria-label="Filter control station type"
                      value={controlTypeFilter}
                      onChange={(e) =>
                        setControlTypeFilter(e.target.value as SurveyControlDescriptorCode | 'all')
                      }
                      className="px-2 py-1.5 text-xs bg-ms-surface-secondary border border-ms-border text-ms-ink"
                    >
                      <option value="all">All types</option>
                      {Object.entries(CONTROL_DESCRIPTOR_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {k} · {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="p-2.5 bg-ms-surface-secondary border border-ms-border text-xs space-y-1.5 max-h-56 overflow-y-auto">
                    {filteredControls.length === 0 ? (
                      <div className="text-ms-muted">
                        No imported local stations yet. Paste a CSV batch or open the full Survey Control Register.
                      </div>
                    ) : (
                      filteredControls.map(({ station }) => (
                        <div key={station.stationId} className="p-2 bg-ms-surface border border-ms-border">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-ms-ink">
                              {station.stationCode} · {station.stationType}
                            </span>
                            <Badge tone={station.verificationStatus === 'synthetic_sample' ? 'warning' : 'neutral'}>
                              {station.verificationStatus}
                            </Badge>
                          </div>
                          <div className="text-[11px] text-ms-secondary">
                            {CONTROL_DESCRIPTOR_LABELS[station.stationType]} · CRS: {station.horizontalCrs ?? 'Vertical-only'} · Rev {station.revision}
                            {!station.visitableGroundMark && ' · Non-visitable CORS'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 3. Coordinate Systems & Units */}
          {activeModule === 'crs-units' && (
            <div className="space-y-3 text-xs">
              <h3 className="text-sm font-bold text-ms-ink border-b border-ms-border pb-2">
                Coordinate Systems &amp; Units
              </h3>
              <p className="text-ms-secondary">
                Canonical geometry calculations run in WGS 84 ellipsoidal / metric projection. Raw observations are preserved immutably; missing datum grids block cross-datum merging rather than silently substituting parameters.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 bg-ms-surface-secondary border border-ms-border ">
                  <div className="font-semibold text-ms-ink">Profile Display Unit</div>
                  <div className="mt-2 flex gap-2">
                    {(['m', 'ft'] as const).map((u) => (
                      <Button
                        key={u}
                        size="sm"
                        variant={activeProfile.displayUnit === u ? 'primary' : 'secondary'}
                        onClick={() =>
                          updateActiveProfile(
                            (p) => ({ ...p, displayUnit: u }),
                            `Changed profile display unit to ${u} (stored metric values unchanged).`
                          )
                        }
                      >
                        {u === 'm' ? 'Metric (m / m²)' : 'Imperial (ft / ft²)'}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className="p-3 bg-ms-surface-secondary border border-ms-border font-mono">
                  <div className="font-sans font-semibold text-ms-ink mb-1">Exact Conversion Verification</div>
                  <div>50 × 100 ft = {convertValueToMetric(50, 'ft')} × {convertValueToMetric(100, 'ft')} m</div>
                  <div>40 ft frontage = {convertValueToMetric(40, 'ft')} m</div>
                </div>
                <div className="p-3 bg-ms-surface-secondary border border-ms-border ">
                  <div className="font-semibold text-ms-ink mb-1">Datum Transformation Guard</div>
                  <div className="text-ms-secondary">
                    WGS 84 (EPSG:4326) ↔ UTM 36N supported. Arc 1960 shifts require explicit verified grid metadata before combining control stations.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. Land Use & Zoning */}
          {activeModule === 'land-use-zoning' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ms-border pb-2">
                <div>
                  <h3 className="text-sm font-bold text-ms-ink">
                    Land Use &amp; Zoning ({allLandUses.length} Categories)
                  </h3>
                  <p className="text-ms-secondary">
                    Existing land use, proposed land use, zoning designation, tenure, ownership, and development permission are stored as separate concepts. Selecting a category never implies a right to build.
                  </p>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newCustomUseLabel}
                    onChange={(e) => setNewCustomUseLabel(e.target.value)}
                    placeholder="Add custom local category..."
                    className="px-2.5 py-1.5 text-xs bg-ms-surface-secondary border border-ms-border text-ms-ink"
                  />
                  <Button size="sm" variant="primary" onClick={handleAddCustomLandUse} disabled={!canEdit}>
                    Add Category
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-3">
                <div className="border border-ms-border bg-ms-surface-secondary max-h-72 overflow-y-auto divide-y divide-ms-border/50">
                  {allLandUses.map((lu) => (
                    <button
                      key={lu.code}
                      type="button"
                      onClick={() => setSelectedUseCode(lu.code)}
                      className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-1 ${
                        selectedUseCode === lu.code
                          ? 'bg-ms-brand-subtle text-ms-ink font-semibold'
                          : 'text-ms-secondary hover:bg-ms-surface'
                      }`}
                    >
                      <span className="truncate">
                        <span className="font-mono text-[11px] mr-1.5">{lu.code}</span>
                        {lu.label}
                      </span>
                      {lu.isOverlay && <Badge tone="neutral">Overlay</Badge>}
                    </button>
                  ))}
                </div>

                <div className="p-3 border border-ms-border bg-ms-surface-secondary space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-ms-ink">
                      {selectedUseCode} · {allLandUses.find((x) => x.code === selectedUseCode)?.label}
                    </div>
                    <Badge tone="warning">Source: {selectedUseStandards.sourceStatus}</Badge>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { key: 'minPlotAreaM2', label: 'Min Plot Area (m²)' },
                      { key: 'maxPlotAreaM2', label: 'Max Plot Area (m²)' },
                      { key: 'minFrontageM', label: 'Min Frontage (m)' },
                      { key: 'minDepthM', label: 'Min Depth (m)' },
                      { key: 'frontSetbackM', label: 'Front Setback (m)' },
                      { key: 'rearSetbackM', label: 'Rear Setback (m)' },
                      { key: 'sideSetbackM', label: 'Side Setback (m)' },
                      { key: 'maxCoveragePct', label: 'Max Coverage (%)' },
                      { key: 'maxHeightM', label: 'Max Height (m)' },
                    ].map(({ key, label }) => {
                      const val = selectedUseStandards[key as keyof typeof selectedUseStandards];
                      return (
                        <label key={key} className="block space-y-1">
                          <span className="text-[11px] text-ms-secondary">{label}</span>
                          <input
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            placeholder="Unknown (unset)"
                            value={typeof val === 'number' ? val : ''}
                            onChange={(e) => {
                              const parsed = e.target.value === '' ? null : Number(e.target.value);
                              updateActiveProfile(
                                (p) => ({
                                  ...p,
                                  landUseStandards: {
                                    ...p.landUseStandards,
                                    [selectedUseCode]: {
                                      ...selectedUseStandards,
                                      [key]: parsed,
                                      sourceStatus: parsed === null ? 'unset' : 'sandbox_assumption',
                                    },
                                  },
                                }),
                                `Updated ${selectedUseCode}.${key} = ${parsed ?? 'unknown'}.`
                              );
                            }}
                            className="w-full px-2 py-1 text-xs font-mono bg-ms-surface border border-ms-border text-ms-ink"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 5. Roads & Access */}
          {activeModule === 'roads-access' && selectedRoadConfig && (
            <div className="space-y-4 text-xs">
              <div className="border-b border-ms-border pb-2">
                <h3 className="text-sm font-bold text-ms-ink">
                  Roads &amp; Access Classifications ({STARTER_ROAD_CLASSES.length} Classes)
                </h3>
                <p className="text-ms-secondary">
                  Legal right-of-way, reserve polygon, usable carriageway, footpaths, drainage, turning radius, and direct-entry permissions are configured independently.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)] gap-3">
                <div className="border border-ms-border bg-ms-surface-secondary max-h-72 overflow-y-auto divide-y divide-ms-border/50">
                  {STARTER_ROAD_CLASSES.map((rc) => (
                    <button
                      key={rc.code}
                      type="button"
                      onClick={() => setSelectedRoadCode(rc.code)}
                      className={`w-full px-2.5 py-2 text-left ${
                        selectedRoadCode === rc.code
                          ? 'bg-ms-brand-subtle text-ms-ink font-semibold'
                          : 'text-ms-secondary hover:bg-ms-surface'
                      }`}
                    >
                      <span className="font-mono text-[11px] mr-1.5">{rc.code}</span>
                      {rc.label}
                    </button>
                  ))}
                </div>
                <div className="p-3 border border-ms-border bg-ms-surface-secondary space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ms-ink">
                      {selectedRoadConfig.code} · {selectedRoadConfig.label}
                    </span>
                    <Badge tone={selectedRoadConfig.directPlotEntry === 'prohibited' ? 'error' : 'neutral'}>
                      Direct Entry: {selectedRoadConfig.directPlotEntry}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { key: 'legalRightOfWayM', label: 'Legal ROW (m)' },
                      { key: 'reserveWidthM', label: 'Reserve Width (m)' },
                      { key: 'carriagewayWidthM', label: 'Carriageway (m)' },
                      { key: 'footpathWidthM', label: 'Footpath (m)' },
                      { key: 'drainageWidthM', label: 'Drainage (m)' },
                      { key: 'minTurningRadiusM', label: 'Turning Radius (m)' },
                    ].map(({ key, label }) => {
                      const val = selectedRoadConfig[key as keyof typeof selectedRoadConfig];
                      return (
                        <label key={key} className="block space-y-1">
                          <span className="text-[11px] text-ms-secondary">{label}</span>
                          <input
                            type="number"
                            step="any"
                            disabled={!canEdit}
                            placeholder="Unknown"
                            value={typeof val === 'number' ? val : ''}
                            onChange={(e) => {
                              const parsed = e.target.value === '' ? null : Number(e.target.value);
                              updateActiveProfile(
                                (p) => ({
                                  ...p,
                                  roadClasses: {
                                    ...p.roadClasses,
                                    [selectedRoadCode]: {
                                      ...selectedRoadConfig,
                                      [key]: parsed,
                                      sourceStatus: parsed === null ? 'unset' : 'sandbox_assumption',
                                    },
                                  },
                                }),
                                `Updated ${selectedRoadCode}.${key} = ${parsed ?? 'unknown'}.`
                              );
                            }}
                            className="w-full px-2 py-1 text-xs font-mono bg-ms-surface border border-ms-border text-ms-ink"
                          />
                        </label>
                      );
                    })}
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-ms-ink mb-1">Permitted Access Modes</div>
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_ACCESS_MODES.map((mode) => {
                        const enabled = selectedRoadConfig.allowedAccessModes.includes(mode);
                        return (
                          <button
                            key={mode}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => {
                              const nextModes = enabled
                                ? selectedRoadConfig.allowedAccessModes.filter((m) => m !== mode)
                                : [...selectedRoadConfig.allowedAccessModes, mode];
                              updateActiveProfile(
                                (p) => ({
                                  ...p,
                                  roadClasses: {
                                    ...p.roadClasses,
                                    [selectedRoadCode]: {
                                      ...selectedRoadConfig,
                                      allowedAccessModes: nextModes,
                                    },
                                  },
                                }),
                                `Updated ${selectedRoadCode} allowed modes.`
                              );
                            }}
                            className={`px-2 py-1 text-[11px] border ${
                              enabled
                                ? 'bg-ms-brand text-ms-brand-fg border-ms-brand-edge font-semibold'
                                : 'bg-ms-surface text-ms-secondary border-ms-border'
                            }`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 6. Commercial Service Lanes */}
          {activeModule === 'commercial-service-lanes' && (
            <div className="space-y-3 text-xs">
              <h3 className="text-sm font-bold text-ms-ink border-b border-ms-border pb-2">
                Commercial Service Lanes &amp; Dual-Mode Access
              </h3>
              <p className="text-ms-secondary">
                Commercial sites evaluate customer vehicle entry, pedestrian frontage, deliveries, loading bays, waste collection, rear/side service lanes (RC07), and emergency routes (RC09) using independent graph queries. A pedestrian path never satisfies truck access, and disconnecting a rear service lane flags an explicit service exception even when customer frontage remains connected.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(['loadingBayRequired', 'rearOrSideServiceLane', 'emergencyAccessRequired'] as const).map((field) => {
                  const comm = activeProfile.landUseStandards['LU02'] ?? createEmptyLandUseStandards('LU02');
                  return (
                    <label key={field} className="p-3 bg-ms-surface-secondary border border-ms-border space-y-1.5 block">
                      <span className="font-semibold text-ms-ink block">
                        LU02 Commercial · {field.replace(/([A-Z])/g, ' $1')}
                      </span>
                      <select
                        disabled={!canEdit}
                        value={comm[field]}
                        onChange={(e) =>
                          updateActiveProfile(
                            (p) => ({
                              ...p,
                              landUseStandards: {
                                ...p.landUseStandards,
                                LU02: { ...comm, [field]: e.target.value as RuleOutcome },
                              },
                            }),
                            `Set LU02.${field} to ${e.target.value}.`
                          )
                        }
                        className="w-full px-2 py-1.5 text-xs bg-ms-surface border border-ms-border text-ms-ink"
                      >
                        <option value="unknown">unknown (unverified)</option>
                        <option value="required">required</option>
                        <option value="conditional">conditional</option>
                        <option value="optional">optional</option>
                        <option value="prohibited">prohibited</option>
                        <option value="inapplicable">inapplicable</option>
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* 7. Subdivision Rules */}
          {activeModule === 'subdivision-rules' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-ms-border pb-2">
                <h3 className="text-sm font-bold text-ms-ink">Subdivision Rules &amp; Constraints</h3>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!canEdit}
                  onClick={() => handleAddDraftRule('minContiguousFrontageM', 12, 'm')}
                >
                  + Add Draft Frontage Rule (12 m)
                </Button>
              </div>
              <p className="text-ms-secondary">
                Declarative rules only (no executable formulas). Local project preferences may tighten targets but cannot weaken binding rules without a recorded exemption.
              </p>
              {activeProfile.rules.length === 0 ? (
                <div className="p-3 bg-ms-surface-secondary border border-ms-border text-ms-muted">
                  No statutory subdivision rules are configured for {activeProfile.label} ({activeProfile.profileId}). All regulatory thresholds remain unknown until verified.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {activeProfile.rules.map((r) => (
                    <div key={r.id} className="p-2.5 bg-ms-surface-secondary border border-ms-border flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-ms-ink">{r.id}</span> ·{' '}
                        <span className="font-mono">
                          {r.parameter} {r.operator} {r.value ?? 'unknown'} {r.unit}
                        </span>
                        <div className="text-[11px] text-ms-secondary">
                          {r.severity} · {r.reviewState} · {r.evidenceNote}
                        </div>
                      </div>
                      <Badge tone={r.severity === 'binding' ? 'error' : 'warning'}>{r.severity}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 8. Development Standards */}
          {activeModule === 'development-standards' && (
            <div className="space-y-3 text-xs">
              <h3 className="text-sm font-bold text-ms-ink border-b border-ms-border pb-2">
                Development Standards Impact Preview
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 font-mono">
                <div className="p-3 bg-ms-surface-secondary border border-ms-border ">
                  <div className="font-sans text-[11px] text-ms-secondary">Max Coverage</div>
                  <div className="text-sm font-bold text-ms-ink mt-1">
                    {selectedUseStandards.maxCoveragePct != null ? `${selectedUseStandards.maxCoveragePct}%` : 'Unknown'}
                  </div>
                </div>
                <div className="p-3 bg-ms-surface-secondary border border-ms-border ">
                  <div className="font-sans text-[11px] text-ms-secondary">Max FAR</div>
                  <div className="text-sm font-bold text-ms-ink mt-1">
                    {selectedUseStandards.maxFloorAreaRatio != null ? selectedUseStandards.maxFloorAreaRatio : 'Unknown'}
                  </div>
                </div>
                <div className="p-3 bg-ms-surface-secondary border border-ms-border ">
                  <div className="font-sans text-[11px] text-ms-secondary">Max Height</div>
                  <div className="text-sm font-bold text-ms-ink mt-1">
                    {selectedUseStandards.maxHeightM != null ? `${selectedUseStandards.maxHeightM} m` : 'Unknown'}
                  </div>
                </div>
                <div className="p-3 bg-ms-surface-secondary border border-ms-border ">
                  <div className="font-sans text-[11px] text-ms-secondary">Public Open Space</div>
                  <div className="text-sm font-bold text-ms-ink mt-1">
                    {selectedUseStandards.publicOpenSpacePct != null ? `${selectedUseStandards.publicOpenSpacePct}%` : 'Unknown'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 9. Environmental Restrictions */}
          {activeModule === 'environmental-restrictions' && (
            <div className="space-y-3 text-xs">
              <h3 className="text-sm font-bold text-ms-ink border-b border-ms-border pb-2">
                Environmental Restrictions &amp; Protected Overlays
              </h3>
              <p className="text-ms-secondary">
                Water bodies (LU24), wetlands (LU25), conservation (LU26), and hazard zones (LU27) operate as overlays across any land use. Union of exclusions is deducted once (no double deduction), and absent environmental data is reported as unknown rather than clear land.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {STARTER_LAND_USE_CATALOGUE.filter((c) => c.isOverlay).map((ov) => (
                  <div key={ov.code} className="p-3 bg-ms-surface-secondary border border-ms-border flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-ms-ink">
                        <span className="font-mono mr-1.5">{ov.code}</span>
                        {ov.label}
                      </div>
                      <div className="text-[11px] text-ms-secondary">
                        Buffer: {activeProfile.landUseStandards[ov.code]?.environmentalBufferM ?? 'Unknown (verify NEMA / local plan)'}
                      </div>
                    </div>
                    <Badge tone="warning">Overlay</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 10. Standards & Regulations (Versions, Audit & Restore) */}
          {activeModule === 'standards-regulations' && (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ms-border pb-2">
                <div>
                  <h3 className="text-sm font-bold text-ms-ink">
                    Standards &amp; Regulations — Lifecycle, Diff &amp; Audit Trail
                  </h3>
                  <p className="text-ms-secondary">
                    Internal review/activation is strictly distinct from governmental approval.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={!canActivate} onClick={() => handleStatusTransition('reviewed')}>
                    Mark Reviewed
                  </Button>
                  <Button size="sm" variant="primary" disabled={!canActivate} onClick={() => handleStatusTransition('active')}>
                    Activate Internally
                  </Button>
                  <Button size="sm" variant="secondary" disabled={!canActivate} onClick={() => handleStatusTransition('withdrawn')}>
                    Withdraw
                  </Button>
                </div>
              </div>

              {latestDiff.length > 0 && (
                <div className="p-3 bg-ms-surface-secondary border border-ms-border space-y-1">
                  <div className="font-semibold text-ms-ink">Changes vs Previous Revision</div>
                  {latestDiff.map((d, idx) => (
                    <div key={idx} className="font-mono text-[11px] text-ms-secondary">
                      [{d.kind}] {d.key}: {d.beforeVal} → {d.afterVal}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 bg-ms-surface-secondary border border-ms-border space-y-1.5">
                  <div className="font-semibold text-ms-ink">Version History ({store.revisionHistory.length})</div>
                  {store.revisionHistory.length === 0 ? (
                    <div className="text-ms-muted">No archived revisions yet.</div>
                  ) : (
                    store.revisionHistory.slice(0, 8).map((rev) => (
                      <div key={`${rev.profileId}-${rev.version}`} className="flex items-center justify-between py-1 border-b border-ms-border/50">
                        <span className="font-mono">
                          {rev.profileId} v{rev.version} ({rev.status})
                        </span>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!canActivate}
                          onClick={() => {
                            const res = restoreProfileRevision(store, rev.profileId, rev.version, actorName, role);
                            if (res.ok) persistStore(res.store);
                            setNotice({ tone: res.ok ? 'success' : 'warning', text: res.message });
                          }}
                        >
                          <RotateCcw className="w-3 h-3 mr-1" /> Restore
                        </Button>
                      </div>
                    ))
                  )}
                </div>
                <div className="p-3 bg-ms-surface-secondary border border-ms-border space-y-1.5">
                  <div className="font-semibold text-ms-ink">Audit Trail ({store.auditLog.length})</div>
                  {store.auditLog.length === 0 ? (
                    <div className="text-ms-muted">No configuration audit events recorded yet.</div>
                  ) : (
                    store.auditLog.slice(0, 8).map((ev) => (
                      <div key={ev.id} className="text-[11px] py-1 border-b border-ms-border/50">
                        <div className="font-semibold text-ms-ink">
                          {ev.action} · {ev.actor}
                        </div>
                        <div className="text-ms-secondary">{ev.summary}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 11. Import & Export */}
          {activeModule === 'import-export' && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-ms-border pb-2">
                <h3 className="text-sm font-bold text-ms-ink">Versioned Profile Import &amp; Export</h3>
                <Button size="sm" variant="secondary" onClick={handleExportProfileJson}>
                  <Download className="w-3.5 h-3.5 mr-1" /> Export Active Profile JSON
                </Button>
              </div>
              <textarea
                rows={6}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder='Paste versioned profile JSON (e.g., {"profileId":"UG-draft-02","label":"Uganda Local Draft","rules":[]})'
                className="w-full p-2 text-xs font-mono bg-ms-surface-secondary border border-ms-border text-ms-ink"
              />
              {importPreview && (
                <div className="p-3 bg-ms-surface-secondary border border-ms-border space-y-2">
                  <div className="flex items-center gap-2">
                    {importPreview.valid ? (
                      <CheckCircle2 className="w-4 h-4 text-ms-success" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-ms-error" />
                    )}
                    <span className="font-semibold text-ms-ink">
                      Dry-run preview: {importPreview.valid ? `Valid (${importPreview.action})` : 'Validation failed'}
                    </span>
                  </div>
                  {importPreview.errors.map((err, i) => (
                    <div key={i} className="text-ms-error font-medium">{err}</div>
                  ))}
                  {importPreview.diffs.map((d, i) => (
                    <div key={i} className="font-mono text-[11px] text-ms-secondary">
                      [{d.kind}] {d.key}: {d.beforeVal} → {d.afterVal}
                    </div>
                  ))}
                  {importPreview.valid && canEdit && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        const res = applyPlanningImport(store, importJsonText, actorName, role);
                        if (res.ok) {
                          persistStore(res.store);
                          setImportJsonText('');
                          setNotice({ tone: 'success', text: `Profile import completed (${res.action}).` });
                        } else {
                          setNotice({ tone: 'error', text: res.errors.join(' ') });
                        }
                      }}
                    >
                      Apply Idempotent Import
                    </Button>
                  )}
                </div>
              )}
              {showAdvanced && (
                <div className="p-3 bg-ms-canvas border border-ms-border flex items-center justify-between">
                  <div className="flex items-center gap-2 text-ms-secondary">
                    <ShieldAlert className="w-4 h-4 text-ms-brand-fg" />
                    <span>Schema v{store.schemaVersion} · Offline local cache active</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
