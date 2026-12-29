import React, { useMemo, useState } from 'react';
import { Building, Link2, MapPin, Plus, Search, Trash2 } from 'lucide-react';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  LocalParcelRecord,
  PropertyRecord,
} from '../types/parcel';
import { Button, EmptyState, NoticeBanner, PageHeader } from './ui/DesignSystem';

interface PropertiesWorkspaceProps {
  workspaceId: string;
  properties: PropertyRecord[];
  parcels: LocalParcelRecord[];
  areaUnit: AreaUnit;
  canManage: boolean;
  onAddProperty: (prop: PropertyRecord) => void;
  onUpdateProperty: (prop: PropertyRecord) => void;
  onDeleteProperty: (id: string) => void;
  onOpenParcel: (parcelId: string) => void;
}

const TENURE_OPTIONS: { value: PropertyRecord['tenureType']; label: string }[] = [
  { value: 'mailo', label: 'Mailo' },
  { value: 'freehold', label: 'Freehold' },
  { value: 'leasehold', label: 'Leasehold' },
  { value: 'customary', label: 'Customary' },
  { value: 'public', label: 'Public / Institutional' },
  { value: 'unverified', label: 'Unverified / Pending' },
];

const INPUT_CLASS =
  'w-full h-9 px-3 border border-ms-border rounded-[6px] bg-ms-surface text-[13px] text-ms-ink placeholder:text-ms-muted';

export const PropertiesWorkspace: React.FC<PropertiesWorkspaceProps> = ({
  workspaceId,
  properties,
  parcels,
  areaUnit,
  canManage,
  onAddProperty,
  onUpdateProperty,
  onDeleteProperty,
  onOpenParcel,
}) => {
  const [selectedPropId, setSelectedPropId] = useState<string>(properties[0]?.id ?? '');
  const [showForm, setShowForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tenureFilter, setTenureFilter] = useState<string>('all');

  const [title, setTitle] = useState('');
  const [tenureType, setTenureType] = useState<PropertyRecord['tenureType']>('mailo');
  const [district, setDistrict] = useState('Wakiso');
  const [county, setCounty] = useState('Kyadondo');
  const [subcounty, setSubcounty] = useState('');
  const [parish, setParish] = useState('');
  const [village, setVillage] = useState('');
  const [blockNumber, setBlockNumber] = useState('');
  const [plotNumber, setPlotNumber] = useState('');
  const [registryReference, setRegistryReference] = useState('');
  const [ownerClaimant, setOwnerClaimant] = useState('');
  const [notes, setNotes] = useState('');

  const filteredProperties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return properties.filter((prop) => {
      if (tenureFilter !== 'all' && prop.tenureType !== tenureFilter) return false;
      if (!q) return true;
      return (
        prop.title.toLowerCase().includes(q) ||
        prop.district.toLowerCase().includes(q) ||
        prop.county.toLowerCase().includes(q) ||
        prop.blockNumber.toLowerCase().includes(q) ||
        prop.plotNumber.toLowerCase().includes(q) ||
        prop.ownerClaimant.toLowerCase().includes(q)
      );
    });
  }, [properties, searchQuery, tenureFilter]);

  const selectedProp =
    filteredProperties.find((p) => p.id === selectedPropId) ??
    properties.find((p) => p.id === selectedPropId) ??
    filteredProperties[0] ??
    null;

  const parcelMap = useMemo(
    () => new Map(parcels.map((p) => [p.revision.parcelId, p])),
    [parcels]
  );

  const computeLinkedAreaM2 = (prop: PropertyRecord): number =>
    prop.linkedParcelIds.reduce((sum, pid) => {
      const rec = parcelMap.get(pid);
      return sum + (rec ? rec.revision.metrics.netM2 : 0);
    }, 0);

  const handleCreateProperty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !title.trim()) return;
    const created: PropertyRecord = {
      id: `prop-${Date.now().toString(36)}`,
      workspaceId,
      title: title.trim(),
      tenureType,
      district: district.trim() || 'Unspecified',
      county: county.trim() || 'Unspecified',
      subcounty: subcounty.trim() || 'Unspecified',
      parish: parish.trim() || 'Unspecified',
      village: village.trim() || 'Unspecified',
      blockNumber: blockNumber.trim() || '—',
      plotNumber: plotNumber.trim() || '—',
      registryReference: registryReference.trim() || 'Unverified Draft Reference',
      ownerClaimant: ownerClaimant.trim() || 'Recorded Claimant (Unverified)',
      linkedParcelIds: [],
      notes: notes.trim(),
      updatedAtUtc: new Date().toISOString(),
    };
    onAddProperty(created);
    setSelectedPropId(created.id);
    setShowForm(false);
    setTitle('');
    setSubcounty('');
    setParish('');
    setVillage('');
    setBlockNumber('');
    setPlotNumber('');
    setRegistryReference('');
    setOwnerClaimant('');
    setNotes('');
  };

  const handleToggleLinkParcel = (prop: PropertyRecord, parcelId: string) => {
    if (!canManage) return;
    const exists = prop.linkedParcelIds.includes(parcelId);
    const nextIds = exists
      ? prop.linkedParcelIds.filter((id) => id !== parcelId)
      : [...prop.linkedParcelIds, parcelId];
    onUpdateProperty({
      ...prop,
      linkedParcelIds: nextIds,
      updatedAtUtc: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Properties & Tenure Register"
        description="Group multiple measured parcels under a single land holding with administrative hierarchy (District → County → Subcounty → Parish → Village → Block / Plot)."
        actions={
          <Button
            variant={showForm ? 'outline' : 'primary'}
            disabled={!canManage}
            onClick={() => setShowForm((v) => !v)}
          >
            <Plus className="w-3.5 h-3.5" />
            {showForm ? 'Close Form' : 'New Property Record'}
          </Button>
        }
      />

      {/* Explicit Legal Disclaimer */}
      <NoticeBanner tone="warning">
        <strong className="font-semibold">Unverified Claim &amp; Indicative Measurement Notice:</strong>{' '}
        Registry references, tenure types, and claimant entries recorded here are administrative
        working records only. Neither an uploaded reference nor a GNSS/satellite polygon establishes
        legal ownership or an official cadastral boundary without statutory survey verification.
      </NoticeBanner>

      {showForm && (
        <form
          onSubmit={handleCreateProperty}
          className="bg-ms-surface border border-ms-border rounded-[8px] p-5 space-y-4 text-[13px]"
        >
          <div className="text-sm font-semibold text-ms-ink">
            Register Land Property Holding
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Property Title *</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Kyadondo Block 220 Estate"
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Tenure Regime</span>
              <select
                value={tenureType}
                onChange={(e) => setTenureType(e.target.value as PropertyRecord['tenureType'])}
                className={INPUT_CLASS}
              >
                {TENURE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Registry Reference (Draft)</span>
              <input
                value={registryReference}
                onChange={(e) => setRegistryReference(e.target.value)}
                placeholder="e.g., FRV / LRV / Instrument Ref"
                className={`${INPUT_CLASS} font-mono`}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">District</span>
              <input
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">County / Municipality</span>
              <input
                value={county}
                onChange={(e) => setCounty(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Subcounty / Division</span>
              <input
                value={subcounty}
                onChange={(e) => setSubcounty(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Parish / Ward</span>
              <input
                value={parish}
                onChange={(e) => setParish(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Village / Cell</span>
              <input
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Owner / Claimant (Unverified)</span>
              <input
                value={ownerClaimant}
                onChange={(e) => setOwnerClaimant(e.target.value)}
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Block Number</span>
              <input
                value={blockNumber}
                onChange={(e) => setBlockNumber(e.target.value)}
                placeholder="e.g., Block 214"
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Plot Number(s)</span>
              <input
                value={plotNumber}
                onChange={(e) => setPlotNumber(e.target.value)}
                placeholder="e.g., Plot 1184"
                className={INPUT_CLASS}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ms-ink">Notes</span>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Survey notes or holding context"
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Property Record
            </Button>
          </div>
        </form>
      )}

      {/* Split View: Property List + Detail & Multi-Parcel Linker */}
      <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-4">
        <div className="bg-ms-surface border border-ms-border rounded-[8px] overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-ms-border text-[13px] font-semibold text-ms-ink flex items-center justify-between">
            <span>
              Registered Properties ({filteredProperties.length}
              {filteredProperties.length !== properties.length ? ` of ${properties.length}` : ''})
            </span>
            <Building className="w-4 h-4 text-ms-brand" />
          </div>

          {/* Search & Tenure Filter */}
          <div className="p-3 border-b border-ms-border bg-ms-surface-secondary flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Filter registered properties"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, district, block…"
                className="w-full h-8 pl-8 pr-2.5 text-xs border border-ms-border rounded-[6px] bg-ms-surface text-ms-ink placeholder:text-ms-muted"
              />
            </div>
            <select
              aria-label="Filter by tenure regime"
              value={tenureFilter}
              onChange={(e) => setTenureFilter(e.target.value)}
              className="h-8 px-2 text-xs border border-ms-border rounded-[6px] bg-ms-surface text-ms-ink"
            >
              <option value="all">All tenure</option>
              {TENURE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-ms-border">
            {filteredProperties.length === 0 ? (
              <EmptyState
                title="No matching properties"
                description={
                  properties.length === 0
                    ? 'Register a property holding to group measured parcels and tenure metadata.'
                    : 'Adjust your search query or tenure filter to view registered properties.'
                }
              />
            ) : (
              filteredProperties.map((prop) => {
                const isSel = selectedProp?.id === prop.id;
                const totalM2 = computeLinkedAreaM2(prop);
                return (
                  <button
                    key={prop.id}
                    type="button"
                    onClick={() => setSelectedPropId(prop.id)}
                    className={`w-full text-left p-3.5 space-y-1 transition-colors ${
                      isSel ? 'bg-ms-brand-subtle' : 'hover:bg-ms-surface-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="font-semibold text-ms-ink truncate">{prop.title}</span>
                      <span className="font-mono text-xs tabular-nums font-semibold text-ms-brand shrink-0">
                        {formatArea(totalM2, areaUnit)}
                      </span>
                    </div>
                    <div className="text-xs text-ms-secondary truncate">
                      {prop.district} · {prop.county} · {prop.blockNumber} / {prop.plotNumber}
                    </div>
                    <div className="text-xs text-ms-muted">
                      Tenure: <span className="capitalize">{prop.tenureType}</span> ·{' '}
                      {prop.linkedParcelIds.length} linked parcel
                      {prop.linkedParcelIds.length === 1 ? '' : 's'}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Selected Property Inspector & Multi-Parcel Linker */}
        <div className="bg-ms-surface border border-ms-border rounded-[8px] p-5 space-y-5 text-[13px]">
          {!selectedProp ? (
            <EmptyState
              title="No property selected"
              description="Select a property holding on the left to inspect jurisdiction metadata and linked parcels."
            />
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ms-border pb-4">
                <div>
                  <h2 className="text-base font-semibold text-ms-ink">{selectedProp.title}</h2>
                  <div className="text-xs text-ms-secondary mt-1">
                    Claimant:{' '}
                    <span className="text-ms-ink font-medium">{selectedProp.ownerClaimant}</span> ·
                    Ref: <code className="font-mono text-ms-ink">{selectedProp.registryReference}</code>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs text-ms-muted">Combined Linked Area</div>
                    <div className="text-lg font-mono font-semibold tabular-nums text-ms-brand">
                      {formatArea(computeLinkedAreaM2(selectedProp), areaUnit)}
                    </div>
                  </div>
                  {canManage && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => onDeleteProperty(selectedProp.id)}
                      title="Delete property record"
                      aria-label="Delete property record"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {/* Administrative Hierarchy Grid */}
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-ms-surface-secondary border border-ms-border rounded-[6px] p-3.5 text-xs">
                <div>
                  <dt className="text-ms-muted">District</dt>
                  <dd className="font-medium text-ms-ink mt-0.5">{selectedProp.district}</dd>
                </div>
                <div>
                  <dt className="text-ms-muted">County / Municipality</dt>
                  <dd className="font-medium text-ms-ink mt-0.5">{selectedProp.county}</dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Subcounty / Division</dt>
                  <dd className="font-medium text-ms-ink mt-0.5">{selectedProp.subcounty}</dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Parish / Village</dt>
                  <dd className="font-medium text-ms-ink mt-0.5">
                    {selectedProp.parish} / {selectedProp.village}
                  </dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Block</dt>
                  <dd className="font-mono font-medium text-ms-ink mt-0.5">
                    {selectedProp.blockNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Plot Number(s)</dt>
                  <dd className="font-mono font-medium text-ms-ink mt-0.5">
                    {selectedProp.plotNumber}
                  </dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Tenure Regime</dt>
                  <dd className="capitalize font-medium text-ms-ink mt-0.5">
                    {selectedProp.tenureType}
                  </dd>
                </div>
                <div>
                  <dt className="text-ms-muted">Updated UTC</dt>
                  <dd className="font-mono tabular-nums text-ms-secondary mt-0.5">
                    {selectedProp.updatedAtUtc.slice(0, 10)}
                  </dd>
                </div>
              </dl>

              {selectedProp.notes && (
                <div className="text-ms-secondary">{selectedProp.notes}</div>
              )}

              {/* Multi-Parcel Linker */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-ms-ink flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-ms-brand" />
                    Linked Measured Parcels ({selectedProp.linkedParcelIds.length})
                  </h3>
                  {!canManage && (
                    <span className="text-xs text-ms-muted">
                      Read-only for current role
                    </span>
                  )}
                </div>

                <div className="border border-ms-border rounded-[6px] divide-y divide-ms-border max-h-72 overflow-y-auto">
                  {parcels.map((p) => {
                    const isLinked = selectedProp.linkedParcelIds.includes(p.revision.parcelId);
                    return (
                      <div
                        key={p.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-ms-surface-hover"
                      >
                        <label className="inline-flex items-center gap-2.5 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={!canManage}
                            checked={isLinked}
                            onChange={() =>
                              handleToggleLinkParcel(selectedProp, p.revision.parcelId)
                            }
                            className="accent-ms-brand"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-ms-ink truncate">
                              {p.revision.alias}
                            </div>
                            <div className="text-xs text-ms-muted font-mono truncate">
                              {p.revision.parcelId}
                            </div>
                          </div>
                        </label>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs tabular-nums text-ms-secondary">
                            {formatArea(p.revision.metrics.netM2, areaUnit)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenParcel(p.id)}
                            className="inline-flex items-center gap-1 text-xs text-ms-brand hover:underline font-medium"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            GIS Map
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
