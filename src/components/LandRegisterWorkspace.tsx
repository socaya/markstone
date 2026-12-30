import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  Edit3,
  Map as MapIcon,
  Search,
  Share2,
  Table as TableIcon,
} from 'lucide-react';
import { exportParcelsToShapefileZip } from '../engine/shapefileEngine';
import {
  ALL_LAND_PARCEL_TABS,
  type CanonicalLocation,
  type LandParcelTab,
} from '../engine/navigationRouter';
import { hasPermission } from '../engine/platformStore';
import { formatArea, validateAndAnalyzeRevision } from '../engine/surveyEngine';
import {
  adoptSurveyBoundaryIntoParcel,
  previewBoundaryAdoption,
} from '../engine/surveyWorkflow';
import type {
  AreaUnit,
  LengthUnit,
  LocalParcelRecord,
  MapLayerRecord,
  PropertyRecord,
  SurveyPointRecord,
  SurveyProjectRecord,
  SurveyRecord,
  WorkspaceDocumentRecord,
  WorkspaceRole,
  WorkspaceTenant,
} from '../types/parcel';
import { ParcelVectorCanvas } from './ParcelVectorCanvas';
import { PropertiesWorkspace } from './PropertiesWorkspace';
import { ContextMenuButton, useMarkstoneContextMenu, type ContextMenuItem } from './ui/ContextMenu';
import { Button, EmptyState, NoticeBanner, StatusIndicator } from './ui/DesignSystem';
import { SavedViews } from './ui/SavedViews';
import { Table } from './ui/Table';

interface LandRegisterWorkspaceProps {
  workspace: WorkspaceTenant;
  role: WorkspaceRole;
  actorName: string;
  parcels: LocalParcelRecord[];
  properties: PropertyRecord[];
  surveys: SurveyRecord[];
  projects: SurveyProjectRecord[];
  documents: WorkspaceDocumentRecord[];
  mapLayers: MapLayerRecord[];
  surveyPoints: SurveyPointRecord[];
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  selectedParcelId?: string;
  selectedPropertyId?: string;
  activeTab?: string;
  activeView?: string;
  onNavigate: (loc: CanonicalLocation) => void;
  onStartSurveyForParcel: (parcelId: string) => void;
  onAdoptBoundary: (updatedParcel: LocalParcelRecord, updatedSurvey: SurveyRecord) => void;
  onAddProperty: (prop: PropertyRecord) => void;
  onUpdateProperty: (prop: PropertyRecord) => void;
  onDeleteProperty: (id: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const PARCEL_TAB_LABELS: Record<LandParcelTab, string> = {
  overview: 'Overview',
  map: 'Map',
  history: 'Survey History',
  boundaries: 'Boundaries',
  documents: 'Documents',
  linked: 'Linked Records',
};

export const LandRegisterWorkspace: React.FC<LandRegisterWorkspaceProps> = ({
  workspace,
  role,
  actorName,
  parcels,
  properties,
  surveys,
  projects,
  documents,
  mapLayers,
  surveyPoints,
  areaUnit,
  lengthUnit,
  selectedParcelId,
  selectedPropertyId,
  activeTab = 'overview',
  activeView = 'parcels',
  onNavigate,
  onStartSurveyForParcel,
  onAdoptBoundary,
  onAddProperty,
  onUpdateProperty,
  onDeleteProperty,
  onDirtyChange,
}) => {
  const wsId = workspace.id;
  const isPersonal = workspace.experience === 'personal';
  const canManageProperties = isPersonal || hasPermission(role, 'properties.manage');
  const canCapture = isPersonal || hasPermission(role, 'survey.capture');
  const canAdopt =
    isPersonal || hasPermission(role, 'survey.edit') || hasPermission(role, 'survey.approve');

  const [search, setSearch] = useState('');
  const [showMapToggle, setShowMapToggle] = useState(false);
  const [adoptCandidate, setAdoptCandidate] = useState<{
    surveyId: string;
    revisionId: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedParcelKeys, setSelectedParcelKeys] = useState<Set<string>>(new Set());
  const { openAtEvent: openParcelContextMenu, menuElement: parcelContextMenu } =
    useMarkstoneContextMenu();

  const handleBulkExportShapefile = async (rows: LocalParcelRecord[]) => {
    if (rows.length === 0) return;
    try {
      const { zipBytes, fileName, featureCount } = await exportParcelsToShapefileZip(
        rows,
        `markstone_${rows.length}_parcels`
      );
      const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback(
        `Exported ESRI Shapefile "${fileName}" with ${featureCount} polygon feature${featureCount === 1 ? '' : 's'}.`
      );
      setSelectedParcelKeys(new Set());
    } catch (err) {
      setFeedback(
        `Shapefile export failed: ${err instanceof Error ? err.message : 'unknown error'}.`
      );
    }
  };

  const handleBulkCopySummaries = (rows: LocalParcelRecord[]) => {
    if (rows.length === 0) return;
    const text = rows
      .map((p) =>
        [
          p.revision.alias,
          p.metadata?.district,
          p.metadata?.blockNo ? `Block ${p.metadata.blockNo}` : '',
          p.metadata?.plotNo ? `Plot ${p.metadata.plotNo}` : '',
          formatArea(p.revision.metrics.netM2, areaUnit),
        ]
          .filter(Boolean)
          .join(' · ')
      )
      .join('\n');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setFeedback(`Copied cadastral summary for ${rows.length} parcel${rows.length === 1 ? '' : 's'}.`);
    setSelectedParcelKeys(new Set());
  };

  const handleBulkCopyLinks = (rows: LocalParcelRecord[]) => {
    if (rows.length === 0) return;
    const text = rows
      .map(
        (p) =>
          `${p.revision.alias}: ${window.location.origin}${window.location.pathname}#/w/${encodeURIComponent(wsId)}/land/${encodeURIComponent(p.id)}`
      )
      .join('\n');
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setFeedback(`Copied ${rows.length} parcel link${rows.length === 1 ? '' : 's'} to clipboard.`);
    setSelectedParcelKeys(new Set());
  };

  const buildParcelContextItems = (p: LocalParcelRecord): ContextMenuItem[] => [
    {
      id: 'open-map',
      label: 'Center & Edit Boundary on Map',
      icon: <Edit3 className="w-3.5 h-3.5" />,
      onSelect: () =>
        onNavigate({
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'map',
          parcelId: p.id,
        }),
    },
    ...(canCapture
      ? [
          {
            id: 'survey-parcel',
            label: 'Start Survey for This Parcel',
            icon: <Compass className="w-3.5 h-3.5" />,
            onSelect: () => onStartSurveyForParcel(p.id),
          },
        ]
      : []),
    {
      id: 'open-dossier',
      label: 'Open Land Record Overview',
      icon: <MapIcon className="w-3.5 h-3.5" />,
      onSelect: () =>
        onNavigate({
          surface: 'workspace',
          workspaceId: wsId,
          destination: 'land',
          parcelId: p.id,
          tab: 'overview',
        }),
    },
    {
      id: 'copy-summary',
      label: 'Copy Cadastral Summary',
      icon: <Copy className="w-3.5 h-3.5" />,
      dividerBefore: true,
      onSelect: () => {
        const ref = [
          p.revision.alias,
          p.metadata?.district,
          p.metadata?.blockNo ? `Block ${p.metadata.blockNo}` : '',
          p.metadata?.plotNo ? `Plot ${p.metadata.plotNo}` : '',
          formatArea(p.revision.metrics.netM2, areaUnit),
        ]
          .filter(Boolean)
          .join(' · ');
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(ref).catch(() => {});
        }
        setFeedback(`Copied summary for "${p.revision.alias}".`);
      },
    },
    {
      id: 'share-link',
      label: 'Copy Direct Parcel Link',
      icon: <Share2 className="w-3.5 h-3.5" />,
      onSelect: () => {
        const url = `${window.location.origin}${window.location.pathname}#/w/${encodeURIComponent(wsId)}/land/${encodeURIComponent(p.id)}`;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(url).catch(() => {});
        }
        setFeedback(`Copied link to "${p.revision.alias}".`);
      },
    },
  ];

  const selectedParcel = useMemo(
    () => (selectedParcelId ? parcels.find((p) => p.id === selectedParcelId) ?? null : null),
    [parcels, selectedParcelId]
  );

  const currentParcelTab: LandParcelTab = (
    ALL_LAND_PARCEL_TABS.includes(activeTab as LandParcelTab) ? activeTab : 'overview'
  ) as LandParcelTab;

  // --------------------------------------------------------------------------
  // PARCEL DETAIL VIEW
  // --------------------------------------------------------------------------
  if (selectedParcel) {
    const analysis = validateAndAnalyzeRevision(selectedParcel.revision);
    const parcelSurveys = surveys.filter((s) => s.parcelId === selectedParcel.id);
    const linkedProps = properties.filter((pr) => pr.linkedParcelIds.includes(selectedParcel.id));
    const linkedProjects = isPersonal
      ? []
      : projects.filter(
          (p) =>
            (p.linkedParcelIds ?? []).includes(selectedParcel.id) ||
            linkedProps.some((lp) => lp.id === p.propertyId)
        );
    const parcelDocs = documents.filter(
      (d) => d.entityType === 'parcel' && d.entityId === selectedParcel.id
    );

    const candidateSurvey = adoptCandidate
      ? parcelSurveys.find((s) => s.id === adoptCandidate.surveyId) ?? null
      : null;
    const adoptionPreview =
      candidateSurvey && adoptCandidate
        ? previewBoundaryAdoption(candidateSurvey, adoptCandidate.revisionId, selectedParcel)
        : null;

    return (
      <div className="space-y-3">
        <div className="bg-ms-surface px-4 py-3 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() =>
                  onNavigate({ surface: 'workspace', workspaceId: wsId, destination: 'land' })
                }
                className="inline-flex items-center gap-1 text-[11.5px] text-ms-secondary hover:text-ms-brand"
              >
                <ArrowLeft className="w-3 h-3" />
                {isPersonal ? 'My Land' : 'Land & Properties'}
              </button>
              <h1 className="text-[17px] font-semibold text-ms-ink">
                {selectedParcel.revision.alias}
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-[12px] text-ms-secondary font-mono">
                <span>{formatArea(selectedParcel.revision.metrics.netM2, areaUnit)}</span>
                <span>Perimeter {selectedParcel.revision.metrics.outerM.toFixed(1)} m</span>
                <span>Rev {selectedParcel.revision.revisionId.slice(0, 12)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: wsId,
                    destination: 'map',
                    parcelId: selectedParcel.id,
                  })
                }
              >
                <MapIcon className="w-3.5 h-3.5" />
                Edit boundary
              </Button>
              {canCapture && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => onStartSurveyForParcel(selectedParcel.id)}
                >
                  <Compass className="w-3.5 h-3.5" />
                  Survey this parcel
                </Button>
              )}
              <ContextMenuButton
                ariaLabel={`Actions for ${selectedParcel.revision.alias}`}
                items={buildParcelContextItems(selectedParcel)}
              />
            </div>
          </div>

          <div className="flex items-center gap-1 border-t border-black/8 pt-2 flex-wrap">
            {ALL_LAND_PARCEL_TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: wsId,
                    destination: 'land',
                    parcelId: selectedParcel.id,
                    tab: t,
                  })
                }
                className={`px-3 py-1.5 text-[12.5px] ${
                  currentParcelTab === t
                    ? 'bg-ms-brand-subtle text-ms-brand font-semibold border-b-2 border-ms-brand'
                    : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-secondary'
                }`}
              >
                {PARCEL_TAB_LABELS[t]}
              </button>
            ))}
          </div>
        </div>

        {feedback && <NoticeBanner tone="success" title={feedback} />}

        {/* Explicit Adopt Boundary Preview & Confirmation (N10) */}
        {adoptionPreview && candidateSurvey && adoptCandidate && (
          <div className="bg-ms-surface p-4 border-l-4 border-ms-brand space-y-2.5 text-[12.5px]">
            <div className="font-semibold text-ms-ink">
              Preview Boundary Adoption — {adoptionPreview.parcelAlias}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-ms-surface-secondary p-2.5 font-mono text-[12px]">
              <div>
                <div className="text-[10.5px] text-ms-muted font-sans">Current Net Area</div>
                <div>{formatArea(adoptionPreview.previousNetM2, areaUnit)}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-ms-muted font-sans">Proposed Net Area</div>
                <div>{formatArea(adoptionPreview.proposedNetM2, areaUnit)}</div>
              </div>
              <div>
                <div className="text-[10.5px] text-ms-muted font-sans">Delta</div>
                <div>
                  {adoptionPreview.areaDeltaM2 >= 0 ? '+' : ''}
                  {adoptionPreview.areaDeltaM2.toFixed(1)} m²
                </div>
              </div>
            </div>
            <p className="text-[11.5px] text-ms-secondary">
              Confirming creates a new attributed parcel revision preserving all prior revisions.
              Indicative WGS84 measurement — does not establish a legal cadastral title.
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setAdoptCandidate(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="primary"
                disabled={!adoptionPreview.valid}
                onClick={() => {
                  const res = adoptSurveyBoundaryIntoParcel({
                    survey: candidateSurvey,
                    surveyRevisionId: adoptCandidate.revisionId,
                    targetParcel: selectedParcel,
                    actorName,
                    actorRole: role,
                  });
                  if (res.ok) {
                    onAdoptBoundary(res.updatedParcel, res.updatedSurvey);
                    setAdoptCandidate(null);
                    setFeedback(
                      `Adopted boundary from "${candidateSurvey.title}" as new parcel revision ${res.updatedParcel.revision.revisionId.slice(0, 10)}.`
                    );
                  } else {
                    setFeedback(res.error);
                  }
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm Adopt Boundary
              </Button>
            </div>
          </div>
        )}

        {currentParcelTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="bg-ms-surface p-4 space-y-2 lg:col-span-2 text-[12.5px]">
              <div className="text-[13px] font-semibold text-ms-ink">Parcel Details</div>
              <div className="grid grid-cols-2 gap-2 text-[12px]">
                <div>
                  <span className="text-ms-muted block">Source</span>
                  <span className="text-ms-ink">{selectedParcel.sourceLabel}</span>
                </div>
                <div>
                  <span className="text-ms-muted block">Location</span>
                  <span className="text-ms-ink">{selectedParcel.metadata?.location || '—'}</span>
                </div>
                <div>
                  <span className="text-ms-muted block">Parts / Exclusions</span>
                  <span className="font-mono text-ms-ink">
                    {analysis.parts.length} part(s) ·{' '}
                    {analysis.parts.reduce((a, p) => a + p.holes.length, 0)} hole(s)
                  </span>
                </div>
                <div>
                  <span className="text-ms-muted block">Saved Revisions</span>
                  <span className="font-mono text-ms-ink">{selectedParcel.history.length}</span>
                </div>
              </div>
              {selectedParcel.metadata?.notes && (
                <p className="text-[12px] text-ms-secondary pt-2 border-t border-black/8">
                  {selectedParcel.metadata.notes}
                </p>
              )}
            </div>
            <div className="bg-ms-surface p-4 space-y-2 text-[12px]">
              <div className="text-[13px] font-semibold text-ms-ink">Actions</div>
              <div className="flex flex-col gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onNavigate({
                      surface: 'workspace',
                      workspaceId: wsId,
                      destination: 'map',
                      parcelId: selectedParcel.id,
                    })
                  }
                >
                  Open in Map Explorer
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    onNavigate({
                      surface: 'workspace',
                      workspaceId: wsId,
                      destination: 'reports',
                      parcelId: selectedParcel.id,
                      tab: 'print',
                    })
                  }
                >
                  Print / Export Plan
                </Button>
              </div>
            </div>
          </div>
        )}

        {currentParcelTab === 'map' && (
          <div className="bg-ms-surface p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-ms-ink">Parcel Geometry Preview</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  onNavigate({
                    surface: 'workspace',
                    workspaceId: wsId,
                    destination: 'map',
                    parcelId: selectedParcel.id,
                  })
                }
              >
                <MapIcon className="w-3.5 h-3.5" />
                Open Interactive Boundary Editor
              </Button>
            </div>
            <ParcelVectorCanvas
              parcels={[selectedParcel]}
              selectedParcelId={selectedParcel.id}
              selectedAnalysis={analysis}
              mapLayers={mapLayers}
              surveyPoints={surveyPoints.filter((pt) => pt.parcelId === selectedParcel.id)}
              selectedEdgeId={null}
              focusPartIndex={null}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              onSelectParcel={() => {}}
              onSelectEdge={() => {}}
              onClearFocusPart={() => {}}
            />
          </div>
        )}

        {currentParcelTab === 'history' && (
          <div className="bg-ms-surface p-4 space-y-2.5">
            <div className="text-[13px] font-semibold text-ms-ink">
              Survey History on This Parcel ({parcelSurveys.length})
            </div>
            {parcelSurveys.length === 0 ? (
              <p className="text-[12px] text-ms-muted">No surveys linked to this parcel yet.</p>
            ) : (
              <div className="divide-y divide-ms-surface-secondary">
                {parcelSurveys.map((s) => (
                  <div
                    key={s.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: wsId,
                            destination: 'surveys',
                            surveyId: s.id,
                            tab: 'overview',
                          })
                        }
                        className="font-semibold text-ms-ink hover:text-ms-brand"
                      >
                        {s.title}
                      </button>
                      <div className="text-ms-secondary">
                        Type: {s.type} · Rev <span className="font-mono">{s.currentRevisionId}</span> ·
                        Updated {s.updatedAtUtc.slice(0, 10)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusIndicator status="active" label={s.status.replace('_', ' ')} />
                      {canAdopt && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setAdoptCandidate({
                              surveyId: s.id,
                              revisionId: s.currentRevisionId,
                            })
                          }
                        >
                          Adopt boundary
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: wsId,
                            destination: 'surveys',
                            surveyId: s.id,
                            tab: 'overview',
                          })
                        }
                      >
                        Open Survey
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {currentParcelTab === 'boundaries' && (
          <div className="bg-ms-surface p-4 space-y-2">
            <div className="text-[13px] font-semibold text-ms-ink">
              Parcel Boundary Revisions ({selectedParcel.history.length})
            </div>
            <div className="divide-y divide-ms-surface-secondary text-[12px]">
              {selectedParcel.history.map((rev, idx) => (
                <div key={rev.revisionId} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-ms-ink">
                      {rev.revisionId} {idx === 0 ? '(Current)' : ''}
                    </div>
                    <div className="text-ms-secondary">
                      Saved {rev.savedAt.slice(0, 10)} · Methods: {rev.methods.join(', ')}
                    </div>
                  </div>
                  <div className="font-mono text-ms-ink">
                    {formatArea(rev.metrics.netM2, areaUnit)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {currentParcelTab === 'documents' && (
          <div className="bg-ms-surface p-4 space-y-2">
            <div className="text-[13px] font-semibold text-ms-ink">
              Parcel Documents ({parcelDocs.length})
            </div>
            {parcelDocs.length === 0 ? (
              <p className="text-[12px] text-ms-muted">No documents attached directly to this parcel.</p>
            ) : (
              parcelDocs.map((d) => (
                <div key={d.id} className="py-1.5 text-[12px] border-b border-black/5">
                  <div className="font-semibold text-ms-ink">{d.title}</div>
                  <div className="text-ms-muted">{d.referenceNumber}</div>
                </div>
              ))
            )}
          </div>
        )}

        {currentParcelTab === 'linked' && (
          <div className="bg-ms-surface p-4 space-y-3 text-[12.5px]">
            <div>
              <div className="font-semibold text-ms-ink mb-1">
                Linked Properties ({linkedProps.length})
              </div>
              {linkedProps.length === 0 ? (
                <p className="text-ms-muted text-[12px]">Not grouped under a property holding yet.</p>
              ) : (
                linkedProps.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() =>
                      onNavigate({
                        surface: 'workspace',
                        workspaceId: wsId,
                        destination: 'land',
                        propertyId: pr.id,
                        view: 'properties',
                      })
                    }
                    className="block text-ms-brand hover:underline text-[12px]"
                  >
                    {pr.title} ({pr.tenureType})
                  </button>
                ))
              )}
            </div>
            {!isPersonal && (
              <div className="pt-2 border-t border-black/8">
                <div className="font-semibold text-ms-ink mb-1">
                  Linked Projects ({linkedProjects.length})
                </div>
                {linkedProjects.length === 0 ? (
                  <p className="text-ms-muted text-[12px]">No projects linked to this parcel.</p>
                ) : (
                  linkedProjects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onNavigate({
                          surface: 'workspace',
                          workspaceId: wsId,
                          destination: 'projects',
                          projectId: p.id,
                          tab: 'overview',
                        })
                      }
                      className="block text-ms-brand hover:underline text-[12px]"
                    >
                      {p.code} · {p.title}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // LAND REGISTER TOP-LEVEL VIEWS (Parcels / Properties / Titles / Disputes...)
  // --------------------------------------------------------------------------
  const views: { id: string; label: string }[] = [
    { id: 'parcels', label: 'Parcels' },
    { id: 'properties', label: 'Properties' },
    { id: 'boundaries', label: 'Boundaries' },
    { id: 'titles', label: 'Titles & Tenure' },
    { id: 'land-use', label: 'Land Use' },
    { id: 'ownership', label: 'Ownership Records' },
    { id: 'disputes', label: 'Disputes' },
  ];

  const filteredParcels = parcels.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.revision.alias.toLowerCase().includes(q) ||
      (p.metadata?.location ?? '').toLowerCase().includes(q) ||
      (p.metadata?.reference ?? '').toLowerCase().includes(q)
    );
  });

  const isPropertySubView =
    activeView === 'properties' ||
    activeView === 'titles' ||
    activeView === 'land-use' ||
    activeView === 'ownership' ||
    activeView === 'disputes' ||
    Boolean(selectedPropertyId);

  return (
    <div className="space-y-3">
      <div className="bg-ms-surface px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[16px] font-semibold text-ms-ink">
            {isPersonal ? 'My Land' : 'Land & Properties'}
          </h1>
          <p className="text-[12px] text-ms-secondary">
            {isPersonal
              ? 'Your permanent land parcels, boundaries, and personal title records reusable across surveys.'
              : 'Permanent land register separated from engagements so parcels outlive clients and projects.'}
          </p>
        </div>
        {!isPropertySubView && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowMapToggle((v) => !v)}
          >
            {showMapToggle ? <TableIcon className="w-3.5 h-3.5" /> : <MapIcon className="w-3.5 h-3.5" />}
            {showMapToggle ? 'List view' : 'Map toggle'}
          </Button>
        )}
      </div>

      {/* View Switcher */}
      <div className="bg-ms-surface px-3 py-1.5 flex items-center gap-1 flex-wrap">
        {views.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() =>
              onNavigate({
                surface: 'workspace',
                workspaceId: wsId,
                destination: 'land',
                view: v.id,
              })
            }
            className={`px-3 py-1.5 text-[12px] ${
              activeView === v.id
                ? 'bg-ms-brand-subtle text-ms-brand font-semibold border-b-2 border-ms-brand'
                : 'text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-secondary'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {isPropertySubView ? (
        <PropertiesWorkspace
          workspaceId={wsId}
          properties={
            activeView === 'disputes'
              ? properties.filter(
                  (p) =>
                    p.encumbranceStatus === 'dispute_flagged' ||
                    p.encumbranceStatus === 'caveat_lodged' ||
                    p.encumbranceStatus === 'court_order'
                )
              : properties
          }
          parcels={parcels}
          areaUnit={areaUnit}
          actorName={actorName}
          canManage={canManageProperties}
          selectedPropertyId={selectedPropertyId}
          onSelectProperty={(propId) =>
            onNavigate({
              surface: 'workspace',
              workspaceId: wsId,
              destination: 'land',
              propertyId: propId,
              view: 'properties',
            })
          }
          onDirtyChange={onDirtyChange}
          onAddProperty={onAddProperty}
          onUpdateProperty={onUpdateProperty}
          onDeleteProperty={onDeleteProperty}
          onOpenParcel={(parcelId) =>
            onNavigate({
              surface: 'workspace',
              workspaceId: wsId,
              destination: 'land',
              parcelId,
              tab: 'overview',
            })
          }
        />
      ) : (
        <div className="bg-ms-surface p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search parcels by name, location, or reference…"
                aria-label="Search parcels"
                className="w-full h-8 pl-8 pr-2.5 text-[12.5px] text-ms-ink"
              />
            </div>
            <SavedViews<{ search: string }>
              viewsId="landregister.parcels"
              currentState={{ search }}
              onApply={(s) => setSearch(s.search)}
              isEmpty={(s) => s.search.trim().length === 0}
              placeholder="All parcels"
            />
            <span className="text-[11.5px] text-ms-muted tabular-nums">
              {filteredParcels.length} parcel(s)
            </span>
          </div>

          {showMapToggle ? (
            <ParcelVectorCanvas
              parcels={filteredParcels}
              selectedParcelId={filteredParcels[0]?.id ?? ''}
              selectedAnalysis={null}
              mapLayers={mapLayers}
              surveyPoints={surveyPoints}
              selectedEdgeId={null}
              focusPartIndex={null}
              areaUnit={areaUnit}
              lengthUnit={lengthUnit}
              onSelectParcel={(parcelId) =>
                onNavigate({
                  surface: 'workspace',
                  workspaceId: wsId,
                  destination: 'land',
                  parcelId,
                  tab: 'overview',
                })
              }
              onSelectEdge={() => {}}
              onClearFocusPart={() => {}}
            />
          ) : filteredParcels.length === 0 ? (
            <EmptyState
              icon={<MapIcon className="w-5 h-5" />}
              title="No land parcels yet"
              description="Create a survey or import boundaries to populate your land register."
            />
          ) : (
            <Table<LocalParcelRecord>
              tableId="landregister.parcels"
              columnVisibilityToggle
              paginate
              defaultPageSize={25}
              selectable
              selection={selectedParcelKeys}
              onSelectionChange={setSelectedParcelKeys}
              bulkActions={(_keys, selectedRows) => (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => void handleBulkExportShapefile(selectedRows)}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Shapefile ({selectedRows.length})
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkCopySummaries(selectedRows)}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Summaries
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkCopyLinks(selectedRows)}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Copy Links
                  </Button>
                </>
              )}
              rows={filteredParcels}
              rowKey={(p) => p.id}
              columns={[
                {
                  id: 'parcel',
                  header: 'Parcel',
                  sortable: true,
                  sortKey: (p) => p.revision.alias,
                  cell: (p) => (
                    <div
                      onContextMenu={(e) => openParcelContextMenu(e, buildParcelContextItems(p))}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            surface: 'workspace',
                            workspaceId: wsId,
                            destination: 'land',
                            parcelId: p.id,
                            tab: 'overview',
                          })
                        }
                        className="font-semibold text-ms-ink hover:text-ms-brand text-left"
                      >
                        {p.revision.alias}
                      </button>
                      <div className="text-[11px] text-ms-muted">
                        {[
                          p.metadata?.district,
                          p.metadata?.blockNo ? `Blk ${p.metadata.blockNo}` : '',
                          p.metadata?.plotNo ? `Plt ${p.metadata.plotNo}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') ||
                          p.metadata?.location ||
                          p.sourceLabel}
                      </div>
                    </div>
                  ),
                },
                {
                  id: 'area',
                  header: 'Area',
                  numeric: true,
                  sortable: true,
                  sortKey: (p) => p.revision.metrics.netM2,
                  cell: (p) => formatArea(p.revision.metrics.netM2, areaUnit),
                },
                {
                  id: 'revisions',
                  header: 'Revisions',
                  numeric: true,
                  sortable: true,
                  sortKey: (p) => p.history.length,
                  cell: (p) => <span className="text-ms-secondary">{p.history.length}</span>,
                },
                {
                  id: 'surveys',
                  header: 'Surveys',
                  numeric: true,
                  sortable: true,
                  sortKey: (p) => surveys.filter((s) => s.parcelId === p.id).length,
                  cell: (p) => (
                    <span className="text-ms-secondary">
                      {surveys.filter((s) => s.parcelId === p.id).length}
                    </span>
                  ),
                },
                {
                  id: 'actions',
                  header: '',
                  align: 'right',
                  cell: (p) => {
                    const ctxItems = buildParcelContextItems(p);
                    return (
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        {canCapture && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onStartSurveyForParcel(p.id)}
                          >
                            Survey
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            onNavigate({
                              surface: 'workspace',
                              workspaceId: wsId,
                              destination: 'land',
                              parcelId: p.id,
                              tab: 'overview',
                            })
                          }
                        >
                          Open
                        </Button>
                        <ContextMenuButton
                          ariaLabel={`Actions for ${p.revision.alias}`}
                          items={ctxItems}
                        />
                      </div>
                    );
                  },
                },
              ]}
            />
          )}
        </div>
      )}
      {parcelContextMenu}
    </div>
  );
};
