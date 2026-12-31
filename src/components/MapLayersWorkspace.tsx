import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  HardDrive,
  Layers,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteOfflineTilePack,
  listOfflineTilePacks,
  resolveOfflinePackAvailability,
  saveOfflineTilePack,
  type OfflineTilePackManifest,
} from '../engine/offlineBlobDb';
import { appendAuditEvent, ROLE_LABELS, type PlatformState } from '../engine/platformStore';
import { validateAndAnalyzeRevision } from '../engine/surveyEngine';
import type { LocalParcelRecord, MapLayerRecord } from '../types/parcel';
import { ContextMenuButton, useMarkstoneContextMenu, type ContextMenuItem } from './ui/ContextMenu';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  SectionCard,
} from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';

interface Props {
  platform: PlatformState;
  parcels: LocalParcelRecord[];
  selectedParcelId: string;
  onUpdatePlatform: (next: PlatformState) => void;
}

function estimateTileCount(
  bounds: { minLon: number; maxLon: number; minLat: number; maxLat: number },
  minZoom: number,
  maxZoom: number
): number {
  const lon2tile = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
  const lat2tile = (lat: number, z: number) =>
    Math.floor(
      ((1 -
        Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) /
          Math.PI) /
        2) *
        2 ** z
    );
  let total = 0;
  for (let z = minZoom; z <= maxZoom; z++) {
    const x1 = lon2tile(bounds.minLon, z);
    const x2 = lon2tile(bounds.maxLon, z);
    const y1 = lat2tile(bounds.maxLat, z);
    const y2 = lat2tile(bounds.minLat, z);
    total += (Math.abs(x2 - x1) + 1) * (Math.abs(y2 - y1) + 1);
  }
  return Math.max(1, total);
}

export const MapLayersWorkspace: React.FC<Props> = ({
  platform,
  parcels,
  selectedParcelId,
  onUpdatePlatform,
}) => {
  const wsId = platform.activeWorkspaceId;
  const layers = useMemo(
    () => platform.mapLayers.filter((l) => l.workspaceId === wsId),
    [platform.mapLayers, wsId]
  );

  const [packs, setPacks] = useState<OfflineTilePackManifest[]>([]);
  const [storageAvailable, setStorageAvailable] = useState<boolean>(
    () => typeof indexedDB !== 'undefined'
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showAddLayerModal, setShowAddLayerModal] = useState(false);
  const [showOfflinePackModal, setShowOfflinePackModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<MapLayerRecord['layerType']>('wms');
  const [newUrl, setNewUrl] = useState('');
  const [newColor, setNewColor] = useState('#FF6500');
  const [packName, setPackName] = useState('');
  const [minZoom, setMinZoom] = useState(14);
  const [maxZoom, setMaxZoom] = useState(17);
  const [customExtent, setCustomExtent] = useState<{
    minLon: string;
    maxLon: string;
    minLat: string;
    maxLat: string;
  }>({ minLon: '', maxLon: '', minLat: '', maxLat: '' });
  const { openAtEvent: openLayerContextMenu, menuElement: layerContextMenu } =
    useMarkstoneContextMenu();

  useEffect(() => {
    setStorageAvailable(typeof indexedDB !== 'undefined');
    void listOfflineTilePacks(wsId)
      .then(setPacks)
      .catch(() => setStorageAvailable(false));
  }, [wsId]);

  const activeParcelBounds = useMemo(() => {
    const parcel = parcels.find((p) => p.id === selectedParcelId) ?? null;
    if (parcel) {
      const analysis = validateAndAnalyzeRevision(parcel.revision);
      if (analysis.bounds) {
        const pad = 0.006;
        return {
          minLon: analysis.bounds.minLon - pad,
          maxLon: analysis.bounds.maxLon + pad,
          minLat: analysis.bounds.minLat - pad,
          maxLat: analysis.bounds.maxLat + pad,
          source: 'parcel' as const,
        };
      }
    }
    const minLon = Number(customExtent.minLon);
    const maxLon = Number(customExtent.maxLon);
    const minLat = Number(customExtent.minLat);
    const maxLat = Number(customExtent.maxLat);
    if (
      customExtent.minLon.trim() &&
      customExtent.maxLon.trim() &&
      customExtent.minLat.trim() &&
      customExtent.maxLat.trim() &&
      Number.isFinite(minLon) &&
      Number.isFinite(maxLon) &&
      Number.isFinite(minLat) &&
      Number.isFinite(maxLat) &&
      minLon < maxLon &&
      minLat < maxLat &&
      Math.abs(minLat) <= 85 &&
      Math.abs(maxLat) <= 85 &&
      Math.abs(minLon) <= 180 &&
      Math.abs(maxLon) <= 180
    ) {
      return { minLon, maxLon, minLat, maxLat, source: 'custom' as const };
    }
    return null;
  }, [parcels, selectedParcelId, customExtent]);

  const estTiles = useMemo(
    () => (activeParcelBounds ? estimateTileCount(activeParcelBounds, minZoom, maxZoom) : 0),
    [activeParcelBounds, minZoom, maxZoom]
  );

  const handleUploadGeoJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        type?: string;
        features?: Array<{ type: 'Feature'; properties?: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }>;
        geometry?: { type: string; coordinates: unknown };
      };
      const fc =
        parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)
          ? { type: 'FeatureCollection' as const, features: parsed.features }
          : parsed.type === 'Feature' && parsed.geometry
            ? {
                type: 'FeatureCollection' as const,
                features: [{ type: 'Feature' as const, properties: {}, geometry: parsed.geometry }],
              }
            : null;
      if (!fc) {
        setFeedback('Uploaded file must be a valid GeoJSON FeatureCollection or Feature.');
        return;
      }
      const layer: MapLayerRecord = {
        id: `lyr-${Date.now()}`,
        workspaceId: wsId,
        name: file.name.replace(/\.(geo)?json$/i, ''),
        layerType: 'geojson',
        sourceUrl: '',
        geojson: fc,
        visible: true,
        opacity: 0.8,
        color: newColor,
        offlineCachedTiles: 0,
        createdAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      };
      const next = appendAuditEvent(
        { ...platform, mapLayers: [layer, ...platform.mapLayers] },
        {
          actorName: ROLE_LABELS[platform.activeRole],
          actorRole: platform.activeRole,
          action: 'layer.geojson.uploaded',
          targetType: 'map_layer',
          targetId: layer.id,
          summary: `Uploaded GeoJSON map overlay "${layer.name}" (${fc.features.length} features).`,
        }
      );
      onUpdatePlatform(next);
      setFeedback(`Added GeoJSON overlay "${layer.name}" (${fc.features.length} features) — visible live on Satellite GIS map.`);
    } catch {
      setFeedback('Could not parse GeoJSON file. Verify valid JSON syntax.');
    }
  };

  const handleAddExternalLayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const layer: MapLayerRecord = {
      id: `lyr-${Date.now()}`,
      workspaceId: wsId,
      name: newName.trim(),
      layerType: newType,
      sourceUrl: newUrl.trim(),
      geojson: null,
      visible: true,
      opacity: 0.75,
      color: newColor,
      offlineCachedTiles: 0,
      createdAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };
    onUpdatePlatform({ ...platform, mapLayers: [layer, ...platform.mapLayers] });
    setNewName('');
    setNewUrl('');
    setShowAddLayerModal(false);
    setFeedback(`Added ${newType.toUpperCase()} layer "${layer.name}".`);
  };

  const handleCacheOfflinePack = async () => {
    if (!activeParcelBounds) {
      setFeedback('Select a parcel with valid bounds or enter a deliberate bounding box before saving a pack definition.');
      return;
    }
    const label = packName.trim() || `Field Pack Z${minZoom}–Z${maxZoom}`;
    const bounds = {
      minLon: activeParcelBounds.minLon,
      maxLon: activeParcelBounds.maxLon,
      minLat: activeParcelBounds.minLat,
      maxLat: activeParcelBounds.maxLat,
    };
    const manifest: OfflineTilePackManifest = {
      packId: `pack-${Date.now()}`,
      workspaceId: wsId,
      name: label,
      bounds,
      minZoom,
      maxZoom,
      tileCount: estTiles,
      estimatedMb: Number(((estTiles * 28) / 1024).toFixed(2)),
      cachedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      sampleTiles: [],
      verifiedCachedTiles: 0,
      availabilityState: storageAvailable ? 'definition_only' : 'unavailable',
    };
    await saveOfflineTilePack(manifest);
    const layer: MapLayerRecord = {
      id: `lyr-${manifest.packId}`,
      workspaceId: wsId,
      name: label,
      layerType: 'offline_pack',
      sourceUrl: 'indexeddb://markstone_offline_blobs_v1/tile_packs',
      geojson: null,
      visible: true,
      opacity: 1,
      color: '#35662C',
      offlineCachedTiles: 0,
      bounds,
      minZoom,
      maxZoom,
      createdAtUtc: manifest.cachedAtUtc,
    };
    onUpdatePlatform({ ...platform, mapLayers: [layer, ...platform.mapLayers] });
    setPacks((prev) => [manifest, ...prev]);
    setPackName('');
    setFeedback(
      `Pack definition saved: "${label}" (estimated ${estTiles} tiles / ~${manifest.estimatedMb} MB; 0 tiles cached locally until downloaded).`
    );
  };

  const toggleLayer = (id: string) => {
    onUpdatePlatform({
      ...platform,
      mapLayers: platform.mapLayers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
    });
  };

  const updateLayerOpacity = (id: string, opacity: number) => {
    onUpdatePlatform({
      ...platform,
      mapLayers: platform.mapLayers.map((l) => (l.id === id ? { ...l, opacity } : l)),
    });
  };

  const removeLayer = async (layer: MapLayerRecord) => {
    onUpdatePlatform({
      ...platform,
      mapLayers: platform.mapLayers.filter((l) => l.id !== layer.id),
    });
    if (layer.id.startsWith('lyr-pack-')) {
      const packId = layer.id.replace('lyr-', '');
      await deleteOfflineTilePack(packId);
      setPacks((prev) => prev.filter((p) => p.packId !== packId));
    }
  };

  const exportLayerGeoJson = (layer: MapLayerRecord) => {
    if (!layer.geojson) return;
    const blob = new Blob([JSON.stringify(layer.geojson, null, 2)], {
      type: 'application/geo+json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${layer.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'layer'}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const buildLayerMenuItems = (layer: MapLayerRecord): ContextMenuItem[] => [
    {
      id: 'toggle-vis',
      label: layer.visible ? 'Hide Layer on Maps' : 'Show Layer on Maps',
      icon: layer.visible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />,
      onSelect: () => toggleLayer(layer.id),
    },
    ...(layer.geojson
      ? [
          {
            id: 'export-geojson',
            label: 'Export Layer GeoJSON',
            icon: <Download className="w-3.5 h-3.5" />,
            onSelect: () => exportLayerGeoJson(layer),
          },
        ]
      : []),
    {
      id: 'copy-info',
      label: 'Copy Layer Details',
      icon: <Copy className="w-3.5 h-3.5" />,
      onSelect: () => {
        const text = `${layer.name} (${layer.layerType})${layer.sourceUrl ? ` · ${layer.sourceUrl}` : ''}`;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(text).catch(() => {});
        }
        setFeedback(`Copied details for "${layer.name}".`);
      },
    },
    {
      id: 'delete',
      label: 'Delete Layer',
      icon: <Trash2 className="w-3.5 h-3.5" />,
      danger: true,
      dividerBefore: true,
      onSelect: () => void removeLayer(layer),
    },
  ];

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Map Layers & Offline Tile Packs"
        description="Upload GeoJSON reference overlays, attach WMS/XYZ cadastral tile services, and cache offline field tile packs in IndexedDB."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => setShowAddLayerModal(true)}>
              <Plus className="w-3.5 h-3.5" />
              Register WMS / XYZ Layer
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setShowOfflinePackModal(true)}>
              <HardDrive className="w-3.5 h-3.5" />
              Offline Tile Pack
            </Button>
            <label className="inline-flex items-center gap-1.5 h-8 px-3 bg-ms-brand text-ms-brand-fg font-semibold text-[12px] cursor-pointer hover:bg-ms-brand-hover">
              <Upload className="w-3.5 h-3.5" />
              Upload GeoJSON Overlay
              <input
                type="file"
                accept=".geojson,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadGeoJson(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        }
      />

      {feedback && (
        <NoticeBanner tone="success">
          <div className="flex items-center justify-between gap-2">
            <span>{feedback}</span>
            <button type="button" className="text-[11px] font-semibold underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </NoticeBanner>
      )}

      <Dialog
        open={showAddLayerModal}
        onClose={() => setShowAddLayerModal(false)}
        title="Register WMS / XYZ / Reference Layer"
        description="Connect external cadastral tile services, orthophoto endpoints, or local control grids."
        size="lg"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setShowAddLayerModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-external-layer-form" variant="primary" size="sm">
              <Plus className="w-3.5 h-3.5" />
              Add Layer
            </Button>
          </>
        }
      >
        <form
          id="add-external-layer-form"
          onSubmit={handleAddExternalLayer}
          className="grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Layer Title *</span>
            <input
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. MLHUD Cadastral Block Grid"
              className="w-full h-8 px-2.5 text-[12px]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Layer Protocol</span>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as MapLayerRecord['layerType'])}
              className="w-full h-8 px-2 text-[12px]"
            >
              <option value="wms">WMS / WMTS Service</option>
              <option value="xyz_tiles">XYZ Orthophoto / Tile URL</option>
              <option value="control_grid">Local Control Grid</option>
            </select>
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-[11px] text-ms-secondary">Endpoint URL (HTTPS)</span>
            <input
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://tiles.example.org/cadastral/{z}/{x}/{y}.png"
              className="w-full h-8 px-2.5 font-mono text-[12px]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Stroke Accent Color</span>
            <input
              type="color"
              value={newColor}
              onChange={(e) => setNewColor(e.target.value)}
              className="h-8 w-16 p-0.5 cursor-pointer"
            />
          </label>
        </form>
      </Dialog>

      <Dialog
        open={showOfflinePackModal}
        onClose={() => setShowOfflinePackModal(false)}
        title="Offline Field Tile Pack Generator (IndexedDB)"
        description="Pre-cache the bounding corridor around your selected parcel for zero-signal field capture."
        size="lg"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setShowOfflinePackModal(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!activeParcelBounds}
              onClick={async () => {
                await handleCacheOfflinePack();
                setShowOfflinePackModal(false);
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Save Pack Definition
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 col-span-2">
              <span className="text-[11px] text-ms-secondary">Offline Pack Label</span>
              <input
                value={packName}
                onChange={(e) => setPackName(e.target.value)}
                placeholder="e.g. Wakiso Block 118 Field Pack"
                className="w-full h-8 px-2.5 text-[12px]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Min Zoom</span>
              <input
                type="number"
                min={10}
                max={18}
                value={minZoom}
                onChange={(e) => setMinZoom(Math.min(maxZoom, Number(e.target.value) || 14))}
                className="w-full h-8 px-2.5 font-mono text-[12px]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Max Zoom</span>
              <input
                type="number"
                min={minZoom}
                max={19}
                value={maxZoom}
                onChange={(e) => setMaxZoom(Math.max(minZoom, Number(e.target.value) || 17))}
                className="w-full h-8 px-2.5 font-mono text-[12px]"
              />
            </label>
          </div>
          {!activeParcelBounds && (
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <input
                aria-label="West longitude"
                placeholder="Min Lon (e.g. 32.57)"
                value={customExtent.minLon}
                onChange={(e) => setCustomExtent((prev) => ({ ...prev, minLon: e.target.value }))}
                className="h-8 px-2.5 font-mono"
              />
              <input
                aria-label="East longitude"
                placeholder="Max Lon (e.g. 32.60)"
                value={customExtent.maxLon}
                onChange={(e) => setCustomExtent((prev) => ({ ...prev, maxLon: e.target.value }))}
                className="h-8 px-2.5 font-mono"
              />
              <input
                aria-label="South latitude"
                placeholder="Min Lat (e.g. 0.30)"
                value={customExtent.minLat}
                onChange={(e) => setCustomExtent((prev) => ({ ...prev, minLat: e.target.value }))}
                className="h-8 px-2.5 font-mono"
              />
              <input
                aria-label="North latitude"
                placeholder="Max Lat (e.g. 0.33)"
                value={customExtent.maxLat}
                onChange={(e) => setCustomExtent((prev) => ({ ...prev, maxLat: e.target.value }))}
                className="h-8 px-2.5 font-mono"
              />
            </div>
          )}
          <div className="bg-ms-surface-secondary p-3 text-[12px]">
            <div className="font-mono text-[11px] text-ms-secondary">
              <HardDrive className="w-3.5 h-3.5 inline mr-1 text-ms-link" />
              {activeParcelBounds ? (
                <>
                  Est. {estTiles} tiles · ~{((estTiles * 28) / 1024).toFixed(2)} MB · BBox{' '}
                  {activeParcelBounds.minLon.toFixed(3)},{activeParcelBounds.minLat.toFixed(3)}
                </>
              ) : (
                'Select a parcel or enter a custom extent to estimate pack size.'
              )}
            </div>
          </div>
        </div>
      </Dialog>

      <SectionCard
        title={`Active Workspace Map Layers (${layers.length})`}
        description="Visible GeoJSON overlays and offline pack bounds render automatically inside Plots & Satellite GIS."
        noPadding
      >
        {layers.length === 0 ? (
          <EmptyState
            icon={<Layers className="w-6 h-6" />}
            title="No custom map layers"
            description="Upload a GeoJSON overlay or cache an offline field tile pack."
          />
        ) : (
          <div className="divide-y">
            {layers.map((layer) => {
              const ctxItems = buildLayerMenuItems(layer);
              return (
                <div
                  key={layer.id}
                  onContextMenu={(e) => openLayerContextMenu(e, ctxItems)}
                  className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-ms-surface-hover text-[12px]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3 h-3 shrink-0"
                      style={{ backgroundColor: layer.color }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-ms-ink truncate">{layer.name}</div>
                      <div className="text-[11px] font-mono text-ms-muted flex items-center gap-2">
                        <Badge tone={layer.layerType === 'offline_pack' ? 'success' : 'brand'}>
                          {layer.layerType}
                        </Badge>
                        {layer.geojson && <span>{layer.geojson.features.length} GeoJSON features</span>}
                        {layer.offlineCachedTiles > 0 && (
                          <span>{layer.offlineCachedTiles} cached tiles</span>
                        )}
                        {layer.sourceUrl && (
                          <span className="truncate max-w-xs">
                            <Globe className="w-3 h-3 inline mr-0.5" />
                            {layer.sourceUrl}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-ms-muted font-mono">
                      Opacity
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={layer.opacity}
                        onChange={(e) => updateLayerOpacity(layer.id, Number(e.target.value))}
                        className="w-20"
                      />
                    </label>
                    <Button size="sm" variant="secondary" onClick={() => toggleLayer(layer.id)}>
                      {layer.visible ? (
                        <>
                          <Eye className="w-3.5 h-3.5 text-ms-link" /> Visible
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-ms-muted" /> Hidden
                        </>
                      )}
                    </Button>
                    <ContextMenuButton
                      ariaLabel={`Actions for ${layer.name}`}
                      items={ctxItems}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {packs.length > 0 && (
        <SectionCard title={`IndexedDB Offline Tile Pack Manifests (${packs.length})`} noPadding>
          <div className="divide-y text-[12px]">
            {packs.map((p) => {
              const avail = resolveOfflinePackAvailability(p, storageAvailable);
              const badgeTone =
                avail.state === 'verified'
                  ? 'success'
                  : avail.state === 'unavailable'
                    ? 'error'
                    : 'warning';
              return (
                <div key={p.packId} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-ms-ink">{p.name}</div>
                    <div className="text-[11px] font-mono text-ms-muted">
                      Z{p.minZoom}–Z{p.maxZoom} · {avail.detailLabel} · Saved {p.cachedAtUtc}
                    </div>
                  </div>
                  <Badge tone={badgeTone}>{avail.badgeLabel}</Badge>
                </div>
              );
            })}
          </div>
        </SectionCard>
      )}
      {layerContextMenu}
    </div>
  );
};
