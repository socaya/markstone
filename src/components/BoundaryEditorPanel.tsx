import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Copy,
  Crosshair,
  Edit3,
  Hand,
  Lock,
  Magnet,
  Move,
  Plus,
  Redo2,
  Save,
  Scissors,
  ShieldCheck,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import {
  deleteBoundaryVertices,
  evaluateBoundarySession,
  formatVertexUtm,
  insertPointOnBoundaryEdge,
  moveBoundaryVertex,
  offsetBoundaryEdgeParallel,
  parseNumericCoordinate,
  parseUtmPairInput,
  redoBoundaryEdit,
  setVerticesLocked,
  trimSessionOverlapAgainstPortfolio,
  undoBoundaryEdit,
  type BoundaryEdgeRef,
  type BoundaryEditSession,
  type BoundaryEditorTool,
} from '../engine/boundaryEditor';
import { wgs84ToArc1960Utm } from '../engine/geodesyTools';
import { checkCandidateRingOverlaps } from '../engine/plotStandards';
import {
  computeGeodesicLeg,
  formatArea,
  formatBearing,
  formatLength,
} from '../engine/surveyEngine';
import type { AreaUnit, LengthUnit, LocalParcelRecord, MapLayerRecord } from '../types/parcel';
import { ContextMenuButton } from './ui/ContextMenu';
import { InfoHint } from './ui/DesignSystem';

interface BoundaryEditorPanelProps {
  session: BoundaryEditSession;
  portfolioParcels: LocalParcelRecord[];
  mapLayers?: MapLayerRecord[];
  workspaceId?: string;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  mapLockedForEdit?: boolean;
  onToggleMapLock?: () => void;
  snapToNeighbors?: boolean;
  onToggleSnapToNeighbors?: (v: boolean) => void;
  preventOverlap?: boolean;
  onTogglePreventOverlap?: (v: boolean) => void;
  onChangeSession: (next: BoundaryEditSession) => void;
  onSaveRevision: () => void;
  onCancel: () => void;
  onSelectVertexFocus?: (lon: number, lat: number) => void;
}

export const BoundaryEditorPanel: React.FC<BoundaryEditorPanelProps> = ({
  session,
  portfolioParcels,
  mapLayers = [],
  workspaceId,
  areaUnit,
  lengthUnit,
  mapLockedForEdit = true,
  onToggleMapLock,
  snapToNeighbors = true,
  onToggleSnapToNeighbors,
  preventOverlap = true,
  onTogglePreventOverlap,
  onChangeSession,
  onSaveRevision,
  onCancel,
  onSelectVertexFocus,
}) => {
  const [coordMode, setCoordMode] = useState<'wgs84' | 'utm'>('wgs84');
  const [moveDistInput, setMoveDistInput] = useState('2.5');
  const [moveDirection, setMoveDirection] = useState<'outward' | 'inward'>('outward');
  const [editingCell, setEditingCell] = useState<{
    vertexId: string;
    latStr: string;
    lonStr: string;
    eastingStr: string;
    northingStr: string;
    zone: number;
    hemisphere: 'N' | 'S';
  } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showOverlapDetails, setShowOverlapDetails] = useState(false);

  const metrics = useMemo(
    () => evaluateBoundarySession(session, portfolioParcels, workspaceId),
    [session, portfolioParcels, workspaceId]
  );

  const selectedSet = useMemo(() => new Set(session.selectedVertexIds), [session.selectedVertexIds]);

  const activePart = session.present.parts[0];
  const activeRing = activePart?.rings[0];
  const vertices = activeRing?.vertices ?? [];

  const candidateOverlap = useMemo(() => {
    const openCoords = vertices.map((v): [number, number] => [v.lon, v.lat]);
    return checkCandidateRingOverlaps(openCoords, portfolioParcels, {
      excludeParcelId: session.parcelId,
      mapLayers,
    });
  }, [vertices, portfolioParcels, session.parcelId, mapLayers]);

  const hasBlockingOverlap =
    candidateOverlap.hasOverlap || metrics.overlaps.findings.length > 0;
  const saveBlockedByOverlap = Boolean(preventOverlap && hasBlockingOverlap);

  const allSelectedLocked = useMemo(() => {
    if (session.selectedVertexIds.length === 0) return false;
    return vertices
      .filter((v) => selectedSet.has(v.vertexId))
      .every((v) => v.locked);
  }, [vertices, selectedSet, session.selectedVertexIds.length]);

  const selectedEdgeMeta = useMemo(() => {
    if (!session.selectedEdge || !activeRing) return null;
    const { edgeIndex } = session.selectedEdge;
    const n = activeRing.vertices.length;
    if (edgeIndex < 0 || edgeIndex >= n) return null;
    const a = activeRing.vertices[edgeIndex];
    const b = activeRing.vertices[(edgeIndex + 1) % n];
    const leg = computeGeodesicLeg([a.lon, a.lat], [b.lon, b.lat]);
    return {
      edgeRef: session.selectedEdge,
      fromLabel: `P${edgeIndex + 1}`,
      toLabel: `P${((edgeIndex + 1) % n) + 1}`,
      a,
      b,
      locked: a.locked || b.locked,
      distanceM: leg.distanceM,
      bearingDeg: leg.bearingDeg,
    };
  }, [session.selectedEdge, activeRing]);

  const handleSetTool = (tool: BoundaryEditorTool) => {
    setLocalError(null);
    onChangeSession({ ...session, tool, lastError: null });
  };

  const toggleSelectVertex = (vertexId: string, multi: boolean) => {
    const next = multi
      ? selectedSet.has(vertexId)
        ? session.selectedVertexIds.filter((id) => id !== vertexId)
        : [...session.selectedVertexIds, vertexId]
      : [vertexId];
    onChangeSession({ ...session, selectedVertexIds: next, lastError: null });
  };

  const startInlineEdit = (v: (typeof vertices)[number]) => {
    if (v.locked) {
      setLocalError(`Point ${v.vertexId} is locked. Unlock it before editing coordinates.`);
      return;
    }
    setLocalError(null);
    const utm = formatVertexUtm(v);
    setEditingCell({
      vertexId: v.vertexId,
      latStr: v.lat.toFixed(6),
      lonStr: v.lon.toFixed(6),
      eastingStr: utm.easting,
      northingStr: utm.northing,
      zone: utm.zone,
      hemisphere: utm.hemisphere,
    });
  };

  const commitInlineEdit = () => {
    if (!editingCell) return;
    setLocalError(null);

    let nextLon: number;
    let nextLat: number;

    if (coordMode === 'wgs84') {
      const latRes = parseNumericCoordinate(editingCell.latStr, 'lat');
      if (!latRes.ok) {
        setLocalError(latRes.error);
        return;
      }
      const lonRes = parseNumericCoordinate(editingCell.lonStr, 'lon');
      if (!lonRes.ok) {
        setLocalError(lonRes.error);
        return;
      }
      nextLat = latRes.value;
      nextLon = lonRes.value;
    } else {
      const utmRes = parseUtmPairInput({
        eastingRaw: editingCell.eastingStr,
        northingRaw: editingCell.northingStr,
        zone: editingCell.zone,
        hemisphere: editingCell.hemisphere,
      });
      if (!utmRes.ok) {
        setLocalError(utmRes.error);
        return;
      }
      nextLon = utmRes.lon;
      nextLat = utmRes.lat;
    }

    const res = moveBoundaryVertex(session, editingCell.vertexId, nextLon, nextLat);
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    onChangeSession(res.session);
    setEditingCell(null);
  };

  const handleApplyEdgeMove = () => {
    if (!selectedEdgeMeta) {
      setLocalError('Select a boundary edge first.');
      return;
    }
    const trimmed = moveDistInput.trim();
    if (!trimmed) {
      setLocalError('Enter a distance in metres.');
      return;
    }
    const dist = Number(trimmed);
    if (!Number.isFinite(dist) || dist <= 0) {
      setLocalError('Move distance must be a positive number in metres.');
      return;
    }
    const res = offsetBoundaryEdgeParallel(
      session,
      selectedEdgeMeta.edgeRef,
      dist,
      moveDirection
    );
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setLocalError(null);
    onChangeSession(res.session);
  };

  const handleToggleLockSelected = () => {
    if (session.selectedVertexIds.length === 0) return;
    setLocalError(null);
    onChangeSession(setVerticesLocked(session, session.selectedVertexIds, !allSelectedLocked));
  };

  const handleDeleteSelected = () => {
    if (session.selectedVertexIds.length === 0) return;
    const res = deleteBoundaryVertices(session, session.selectedVertexIds);
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setLocalError(null);
    onChangeSession(res.session);
  };

  const handleInsertOnSelectedEdge = () => {
    if (!selectedEdgeMeta) return;
    const res = insertPointOnBoundaryEdge(session, selectedEdgeMeta.edgeRef);
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setLocalError(null);
    onChangeSession(res.session);
  };

  const handleUndo = () => {
    const res = undoBoundaryEdit(session);
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setLocalError(null);
    onChangeSession(res.session);
  };

  const handleRedo = () => {
    const res = redoBoundaryEdit(session);
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setLocalError(null);
    onChangeSession(res.session);
  };

  const handleAutoTrimOverlap = () => {
    const res = trimSessionOverlapAgainstPortfolio(session, portfolioParcels, mapLayers);
    if (!res.ok) {
      setLocalError(res.error);
      return;
    }
    setLocalError(null);
    onChangeSession(res.session);
  };

  const activeError = localError || session.lastError || (!metrics.valid ? metrics.validationError : null);

  return (
    <div className="bg-ms-surface border-t border-ms-border text-[12px]">
      {/* Compact Unified Editor Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-ms-surface-secondary">
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-semibold text-ms-ink mr-1 inline-flex items-center gap-1">
            Editing: {session.alias}
            <InfoHint
              label="Boundary editor"
              content="Drag unlocked corner pins on the map, click an edge (+) to insert a corner, or drag/offset an edge parallel to resize. Locked points cannot move or be deleted."
            />
          </span>

          {(
            [
              { id: 'select', label: 'Select', icon: Move },
              { id: 'add_point', label: 'Add point', icon: Plus },
              { id: 'move_edge', label: 'Move edge', icon: ArrowLeftRight },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = session.tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleSetTool(t.id)}
                className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium cursor-pointer ${
                  active
                    ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                    : 'bg-ms-surface text-ms-secondary hover:text-ms-ink hover:bg-ms-surface-hover'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}

          <button
            type="button"
            disabled={session.selectedVertexIds.length === 0}
            onClick={handleToggleLockSelected}
            className="inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium bg-ms-surface text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 cursor-pointer"
          >
            {allSelectedLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {allSelectedLocked ? 'Unlock' : 'Lock'}
            {session.selectedVertexIds.length > 0 ? ` (${session.selectedVertexIds.length})` : ''}
          </button>

          <button
            type="button"
            disabled={session.selectedVertexIds.length === 0}
            onClick={handleDeleteSelected}
            title="Delete selected unlocked point(s)"
            className="inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium bg-ms-surface text-ms-error hover:bg-ms-error-subtle disabled:opacity-40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          <div className="inline-flex items-center gap-0.5 ml-1">
            <button
              type="button"
              disabled={session.past.length === 0}
              onClick={handleUndo}
              title="Undo"
              aria-label="Undo boundary change"
              className="px-2 h-7 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={session.future.length === 0}
              onClick={handleRedo}
              title="Redo"
              aria-label="Redo boundary change"
              className="px-2 h-7 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {onToggleMapLock && (
            <button
              type="button"
              onClick={onToggleMapLock}
              title={
                mapLockedForEdit
                  ? 'Map dragging is locked for precise vertex editing — click to temporarily pan the map'
                  : 'Pan mode active — click to lock map dragging while editing corners'
              }
              className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium cursor-pointer ml-1 ${
                mapLockedForEdit
                  ? 'bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border'
                  : 'bg-ms-brand text-ms-brand-fg border border-ms-brand-edge'
              }`}
            >
              {mapLockedForEdit ? <Lock className="w-3 h-3" /> : <Hand className="w-3 h-3" />}
              {mapLockedForEdit ? 'Map Locked (Edit)' : 'Pan Map'}
            </button>
          )}

          {onToggleSnapToNeighbors && (
            <button
              type="button"
              onClick={() => onToggleSnapToNeighbors(!snapToNeighbors)}
              title="Snap dragged corners to nearby plot boundaries within 2 m"
              className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium cursor-pointer ${
                snapToNeighbors
                  ? 'bg-ms-brand-subtle text-ms-link border border-ms-brand/30'
                  : 'bg-ms-surface text-ms-secondary hover:text-ms-ink'
              }`}
            >
              <Magnet className="w-3 h-3" />
              Snap {snapToNeighbors ? 'On' : 'Off'}
            </button>
          )}

          {onTogglePreventOverlap && (
            <button
              type="button"
              onClick={() => onTogglePreventOverlap(!preventOverlap)}
              title="Block saving while overlapping neighboring plots or road reserves"
              className={`inline-flex items-center gap-1 px-2 h-7 text-[12px] font-medium cursor-pointer ${
                preventOverlap
                  ? 'bg-ms-brand-subtle text-ms-link border border-ms-brand/30'
                  : 'bg-ms-surface text-ms-secondary hover:text-ms-ink'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              No Overlap {preventOverlap ? 'On' : 'Off'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="text-[12px] tabular-nums text-ms-secondary flex items-center gap-2">
            <span className="font-semibold text-ms-ink">
              {formatArea(metrics.areaM2, areaUnit)}
            </span>
            <span>· {formatLength(metrics.perimeterM, lengthUnit)}</span>
            <span>· {metrics.vertexCount} pts</span>
            {metrics.lockedCount > 0 && (
              <span className="text-ms-link font-medium">· {metrics.lockedCount} locked</span>
            )}
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 px-2.5 h-7 text-[12px] font-medium bg-ms-surface text-ms-secondary hover:text-ms-ink cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancel
          </button>
          <button
            type="button"
            disabled={!metrics.valid || !session.dirty || saveBlockedByOverlap}
            title={
              saveBlockedByOverlap
                ? 'Trim overlap or disable No Overlap before saving'
                : 'Save boundary revision'
            }
            onClick={onSaveRevision}
            className="inline-flex items-center gap-1 px-3 h-7 text-[12px] font-medium bg-ms-brand text-ms-brand-fg font-semibold hover:bg-ms-brand-hover disabled:opacity-40 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save revision
          </button>
        </div>
      </div>

      {/* Inline Validation / Lock / Overlap Feedback */}
      {activeError && (
        <div
          role="alert"
          className="px-3 py-1.5 bg-ms-error-subtle text-ms-error text-[12px] flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {activeError}
          </span>
          <button
            type="button"
            onClick={() => setLocalError(null)}
            className="text-[11px] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {hasBlockingOverlap && (
        <div className="px-3 py-1.5 bg-ms-warning-subtle text-ms-ink text-[12px] flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 flex-wrap">
            <AlertTriangle className="w-3.5 h-3.5 text-ms-warning shrink-0" />
            <span>
              <strong>
                Overlap detected (
                {Math.max(
                  candidateOverlap.totalOverlapM2,
                  metrics.overlaps.multiplyCoveredAreaM2
                ).toFixed(1)}{' '}
                m²
                {candidateOverlap.overlappingNames.length > 0
                  ? ` with ${candidateOverlap.overlappingNames.slice(0, 2).join(', ')}`
                  : ''}
                )
              </strong>
              {saveBlockedByOverlap
                ? ' — trim overlap or turn off No Overlap to save.'
                : ''}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAutoTrimOverlap}
              className="inline-flex items-center gap-1 px-2.5 h-6 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium hover:bg-ms-brand-hover cursor-pointer"
            >
              <Scissors className="w-3 h-3" />
              Auto-Trim Overlap
            </button>
            {metrics.overlaps.findings.length > 0 && (
              <button
                type="button"
                onClick={() => setShowOverlapDetails((v) => !v)}
                className="text-[11px] font-medium text-ms-link hover:underline cursor-pointer"
              >
                {showOverlapDetails ? 'Hide details' : 'Inspect overlaps'}
              </button>
            )}
          </div>
        </div>
      )}

      {showOverlapDetails && metrics.overlaps.findings.length > 0 && (
        <div className="px-3 py-2 bg-ms-surface-secondary/60 space-y-1 text-[11px]">
          {metrics.overlaps.findings.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 bg-ms-surface px-2.5 py-1.5">
              <span className="text-ms-ink">
                <strong className="uppercase text-[11px] mr-1.5 text-ms-error">
                  {f.classification.replace('_', ' ')}
                </strong>
                {f.detail}
              </span>
              <span className="font-mono text-ms-secondary tabular-nums">
                {f.sharedAreaM2.toFixed(2)} m²
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Docked Coordinates & Parallel Edge Resize Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 p-3">
        {/* Coordinate Table */}
        <div className="xl:col-span-8 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12px] font-semibold text-ms-ink flex items-center gap-1">
              <span>Boundary Coordinates (EPSG:4326 / UTM)</span>
              <InfoHint
                label="Coordinate editing"
                content="Closing corner syncs automatically with P1. Blank values are rejected while valid 0° coordinates are preserved."
              />
            </div>
            <div className="inline-flex bg-ms-surface-secondary p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCoordMode('wgs84')}
                className={`px-2 py-0.5 cursor-pointer ${
                  coordMode === 'wgs84' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                }`}
              >
                WGS84
              </button>
              <button
                type="button"
                onClick={() => setCoordMode('utm')}
                className={`px-2 py-0.5 cursor-pointer ${
                  coordMode === 'utm' ? 'bg-ms-brand text-ms-brand-fg font-semibold' : 'text-ms-secondary'
                }`}
              >
                UTM (m)
              </button>
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto border border-ms-border">
            <table className="w-full text-left tabular-nums text-[11px]">
              <thead className="bg-ms-surface-secondary text-ms-muted uppercase text-[11px]">
                <tr>
                  <th className="py-1.5 px-2 w-7">Sel</th>
                  <th className="py-1.5 px-2">Pt</th>
                  <th className="py-1.5 px-2">Lock</th>
                  <th className="py-1.5 px-2">
                    {coordMode === 'wgs84' ? 'Latitude' : 'UTM Northing'}
                  </th>
                  <th className="py-1.5 px-2">
                    {coordMode === 'wgs84' ? 'Longitude' : 'UTM Easting'}
                  </th>
                  <th className="py-1.5 px-2">Outgoing Edge</th>
                  <th className="py-1.5 px-2 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ms-border">
                {vertices.map((v, idx) => {
                  const nextV = vertices[(idx + 1) % vertices.length];
                  const leg = computeGeodesicLeg([v.lon, v.lat], [nextV.lon, nextV.lat]);
                  const utm = formatVertexUtm(v);
                  const isSel = selectedSet.has(v.vertexId);
                  const isEditing = editingCell?.vertexId === v.vertexId;
                  const edgeRef: BoundaryEdgeRef = { partIndex: 0, ringIndex: 0, edgeIndex: idx };
                  const isEdgeSelected =
                    session.selectedEdge?.partIndex === 0 &&
                    session.selectedEdge?.ringIndex === 0 &&
                    session.selectedEdge?.edgeIndex === idx;

                  return (
                    <tr
                      key={v.vertexId}
                      className={isSel ? 'bg-ms-brand-subtle/40' : 'hover:bg-ms-surface-hover/50'}
                    >
                      <td className="py-1 px-2">
                        <input
                          type="checkbox"
                          aria-label={`Select corner P${idx + 1}`}
                          checked={isSel}
                          onChange={() => toggleSelectVertex(v.vertexId, true)}
                          className="accent-ms-brand cursor-pointer"
                        />
                      </td>
                      <td className="py-1 px-2 font-semibold text-ms-ink">
                        <button
                          type="button"
                          onClick={() => {
                            toggleSelectVertex(v.vertexId, false);
                            onSelectVertexFocus?.(v.lon, v.lat);
                          }}
                          className="hover:text-ms-link cursor-pointer"
                        >
                          P{idx + 1}
                        </button>
                      </td>
                      <td className="py-1 px-2">
                        <button
                          type="button"
                          aria-label={v.locked ? `Unlock P${idx + 1}` : `Lock P${idx + 1}`}
                          onClick={() =>
                            onChangeSession(setVerticesLocked(session, [v.vertexId], !v.locked))
                          }
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] cursor-pointer ${
                            v.locked
                              ? 'bg-ms-rail-bg text-ms-rail-text border border-ms-rail-border'
                              : 'bg-ms-surface-secondary text-ms-muted hover:text-ms-ink'
                          }`}
                        >
                          {v.locked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                          {v.locked ? 'Locked' : 'Free'}
                        </button>
                      </td>
                      <td className="py-1 px-2 font-mono">
                        {isEditing ? (
                          <input
                            type="text"
                            aria-label={coordMode === 'wgs84' ? 'Latitude value' : 'UTM Northing value'}
                            value={coordMode === 'wgs84' ? editingCell.latStr : editingCell.northingStr}
                            onChange={(e) =>
                              setEditingCell((prev) =>
                                prev
                                  ? coordMode === 'wgs84'
                                    ? { ...prev, latStr: e.target.value }
                                    : { ...prev, northingStr: e.target.value }
                                  : prev
                              )
                            }
                            className="w-28 px-1.5 py-0.5 bg-ms-surface border border-ms-brand text-[11px]"
                          />
                        ) : coordMode === 'wgs84' ? (
                          v.lat.toFixed(6)
                        ) : (
                          `${utm.northing} N`
                        )}
                      </td>
                      <td className="py-1 px-2 font-mono">
                        {isEditing ? (
                          <input
                            type="text"
                            aria-label={coordMode === 'wgs84' ? 'Longitude value' : 'UTM Easting value'}
                            value={coordMode === 'wgs84' ? editingCell.lonStr : editingCell.eastingStr}
                            onChange={(e) =>
                              setEditingCell((prev) =>
                                prev
                                  ? coordMode === 'wgs84'
                                    ? { ...prev, lonStr: e.target.value }
                                    : { ...prev, eastingStr: e.target.value }
                                  : prev
                              )
                            }
                            className="w-28 px-1.5 py-0.5 bg-ms-surface border border-ms-brand text-[11px]"
                          />
                        ) : coordMode === 'wgs84' ? (
                          v.lon.toFixed(6)
                        ) : (
                          `${utm.easting} E (${utm.zone}${utm.hemisphere})`
                        )}
                      </td>
                      <td className="py-1 px-2">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeSession({
                              ...session,
                              selectedEdge: edgeRef,
                              tool: 'move_edge',
                            })
                          }
                          className={`px-1.5 py-0.5 text-[11px] cursor-pointer ${
                            isEdgeSelected
                              ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                              : 'bg-ms-surface-secondary text-ms-secondary hover:text-ms-ink'
                          }`}
                        >
                          P{idx + 1}→P{((idx + 1) % vertices.length) + 1} ·{' '}
                          {formatLength(leg.distanceM, lengthUnit)} ({formatBearing(leg.bearingDeg)})
                        </button>
                      </td>
                      <td className="py-1 px-2 text-right">
                        {isEditing ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={commitInlineEdit}
                              className="px-1.5 py-0.5 bg-ms-brand text-ms-brand-fg font-semibold cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCell(null)}
                              className="px-1.5 py-0.5 bg-ms-surface-secondary text-ms-secondary cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 justify-end">
                            <button
                              type="button"
                              disabled={v.locked}
                              onClick={() => startInlineEdit(v)}
                              className="px-1.5 py-0.5 bg-ms-surface-secondary text-ms-ink hover:bg-ms-surface-hover disabled:opacity-40 cursor-pointer"
                            >
                              Edit
                            </button>
                            <ContextMenuButton
                              ariaLabel={`Actions for corner P${idx + 1}`}
                              size="sm"
                              items={[
                                {
                                  id: 'center',
                                  label: `Center Map on P${idx + 1}`,
                                  icon: <Crosshair className="w-3.5 h-3.5" />,
                                  disabled: !onSelectVertexFocus,
                                  onSelect: () => {
                                    toggleSelectVertex(v.vertexId, false);
                                    onSelectVertexFocus?.(v.lon, v.lat);
                                  },
                                },
                                {
                                  id: 'edit-coords',
                                  label: 'Edit Coordinates',
                                  icon: <Edit3 className="w-3.5 h-3.5" />,
                                  disabled: v.locked,
                                  onSelect: () => startInlineEdit(v),
                                },
                                {
                                  id: 'toggle-lock',
                                  label: v.locked ? 'Unlock Monument' : 'Lock Monument',
                                  icon: v.locked ? (
                                    <Unlock className="w-3.5 h-3.5" />
                                  ) : (
                                    <Lock className="w-3.5 h-3.5" />
                                  ),
                                  onSelect: () =>
                                    onChangeSession(
                                      setVerticesLocked(session, [v.vertexId], !v.locked)
                                    ),
                                },
                                {
                                  id: 'copy-coords',
                                  label: 'Copy WGS84 & Arc 1960',
                                  icon: <Copy className="w-3.5 h-3.5" />,
                                  dividerBefore: true,
                                  onSelect: () => {
                                    const arc = wgs84ToArc1960Utm(v.lon, v.lat);
                                    const txt = `P${idx + 1}: ${v.lat.toFixed(6)}, ${v.lon.toFixed(6)} | Arc1960 ${arc.zone}${arc.hemisphere} ${arc.easting.toFixed(2)}E ${arc.northing.toFixed(2)}N`;
                                    if (navigator.clipboard?.writeText) {
                                      navigator.clipboard.writeText(txt).catch(() => {});
                                    }
                                  },
                                },
                                {
                                  id: 'delete',
                                  label: `Delete Corner P${idx + 1}`,
                                  icon: <Trash2 className="w-3.5 h-3.5" />,
                                  danger: true,
                                  disabled: v.locked || vertices.length <= 3,
                                  onSelect: () => {
                                    const res = deleteBoundaryVertices(session, [v.vertexId]);
                                    if (!res.ok) {
                                      setLocalError(res.error);
                                      return;
                                    }
                                    setLocalError(null);
                                    onChangeSession(res.session);
                                  },
                                },
                              ]}
                            />
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Parallel Edge Resize Studio */}
        <div className="xl:col-span-4 bg-ms-surface-secondary p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-ms-ink text-[12px] inline-flex items-center gap-1">
              Move Edge (Parallel)
              <InfoHint
                label="Parallel edge resize"
                content="Moves both endpoints along the perpendicular normal so the edge stays parallel and preserves its length. Disabled when either endpoint is locked."
                align="right"
              />
            </span>
          </div>

          {selectedEdgeMeta ? (
            <div className="space-y-2">
              <div className="bg-ms-surface p-2 text-[11px] space-y-0.5 tabular-nums">
                <div className="font-semibold text-ms-ink">
                  Edge {selectedEdgeMeta.fromLabel} → {selectedEdgeMeta.toLabel}
                </div>
                <div className="text-ms-secondary">
                  Length {formatLength(selectedEdgeMeta.distanceM, lengthUnit)} · Bearing{' '}
                  {formatBearing(selectedEdgeMeta.bearingDeg)}
                </div>
              </div>

              {selectedEdgeMeta.locked ? (
                <div className="p-2 bg-ms-warning-subtle text-ms-ink text-[11px]">
                  Parallel move disabled because one or both endpoints are locked. Unlock endpoints first.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMoveDirection('outward')}
                      className={`h-7 text-[11px] font-medium cursor-pointer ${
                        moveDirection === 'outward'
                          ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                          : 'bg-ms-surface text-ms-secondary'
                      }`}
                    >
                      Outward (+land)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMoveDirection('inward')}
                      className={`h-7 text-[11px] font-medium cursor-pointer ${
                        moveDirection === 'inward'
                          ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                          : 'bg-ms-surface text-ms-secondary'
                      }`}
                    >
                      Inward (−land)
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.1"
                      min="0.05"
                      aria-label="Parallel edge offset in metres"
                      value={moveDistInput}
                      onChange={(e) => setMoveDistInput(e.target.value)}
                      className="flex-1 h-7 px-2 bg-ms-surface font-mono text-[12px]"
                    />
                    <span className="text-[11px] text-ms-secondary">m</span>
                    <button
                      type="button"
                      onClick={handleApplyEdgeMove}
                      className="px-2.5 h-7 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium hover:bg-ms-brand-hover cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={handleInsertOnSelectedEdge}
                className="w-full h-7 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Insert midpoint on {selectedEdgeMeta.fromLabel}→{selectedEdgeMeta.toLabel}
              </button>
            </div>
          ) : (
            <div className="bg-ms-surface p-2.5 text-[11px] text-ms-secondary">
              Select an outgoing edge in the table or on the map to resize it parallel or insert a corner.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
