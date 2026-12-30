import JSZip from 'jszip';
import { utmToWgs84 } from './advancedSurvey';
import { arc1960UtmToWgs84 } from './geodesyTools';
import {
  buildRevisionFromParts,
  normalizeGeometryToParts,
  pointInRing,
  validateAndAnalyzeRevision,
} from './surveyEngine';
import type {
  LocalParcelRecord,
  ParcelRevision,
  Position,
  SubdivisionResult,
  SurveyAnalysis,
} from '../types/parcel';

const WGS84_PRJ =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

const MAX_ZIP_UNCOMPRESSED_BYTES = 10 * 1024 * 1024;
const MAX_SHP_VERTICES = 15_000;

interface DbfFieldDef {
  name: string; // max 10 ASCII chars
  type: 'C' | 'N';
  length: number;
  decimals: number;
}

interface ShpFeatureInput {
  rings: Position[][]; // closed rings; outer rings CW for ESRI, holes CCW
  attributes: Record<string, string | number>;
}

function signedShoelace(ring: Position[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[i + 1];
    sum += x1 * y2 - x2 * y1;
  }
  return sum * 0.5;
}

function ensureRingWinding(ring: Position[], wantClockwise: boolean): Position[] {
  if (ring.length < 4) return ring;
  const closed =
    ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
      ? ring
      : [...ring, ring[0]];
  const isCw = signedShoelace(closed) < 0;
  if (isCw === wantClockwise) return closed;
  return closed.slice().reverse();
}

function encodeAscii(str: string, maxLen: number): Uint8Array {
  const out = new Uint8Array(maxLen);
  out.fill(0x20); // space padded
  const clean = str.replace(/[^\x20-\x7E]/g, '?');
  for (let i = 0; i < Math.min(clean.length, maxLen); i++) {
    out[i] = clean.charCodeAt(i);
  }
  return out;
}

function buildDbfBuffer(
  fields: DbfFieldDef[],
  rows: Record<string, string | number>[]
): Uint8Array {
  const recordLen = 1 + fields.reduce((acc, f) => acc + f.length, 0);
  const headerLen = 32 + fields.length * 32 + 1;
  const totalLen = headerLen + rows.length * recordLen + 1;
  const buf = new Uint8Array(totalLen);
  const view = new DataView(buf.buffer);

  const now = new Date();
  buf[0] = 0x03; // dBASE III+
  buf[1] = now.getUTCFullYear() - 1900;
  buf[2] = now.getUTCMonth() + 1;
  buf[3] = now.getUTCDate();
  view.setUint32(4, rows.length, true);
  view.setUint16(8, headerLen, true);
  view.setUint16(10, recordLen, true);

  let offset = 32;
  for (const field of fields) {
    const nameBytes = encodeAscii(field.name.slice(0, 10), 11);
    for (let i = 0; i < 11; i++) {
      buf[offset + i] = i < field.name.length ? nameBytes[i] : 0;
    }
    buf[offset + 11] = field.type.charCodeAt(0);
    buf[offset + 16] = field.length;
    buf[offset + 17] = field.decimals;
    offset += 32;
  }
  buf[offset] = 0x0d; // field terminator
  offset += 1;

  for (const row of rows) {
    buf[offset] = 0x20; // active record flag
    offset += 1;
    for (const field of fields) {
      const raw = row[field.name];
      let text = '';
      if (field.type === 'N') {
        const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : Number(raw) || 0;
        text =
          field.decimals > 0 ? num.toFixed(field.decimals) : String(Math.round(num));
        text = text.padStart(field.length, ' ').slice(-field.length);
      } else {
        text = String(raw ?? '').slice(0, field.length).padEnd(field.length, ' ');
      }
      const bytes = encodeAscii(text, field.length);
      buf.set(bytes, offset);
      offset += field.length;
    }
  }
  buf[offset] = 0x1a; // EOF marker
  return buf;
}

function buildShpAndShx(features: ShpFeatureInput[]): {
  shp: Uint8Array;
  shx: Uint8Array;
} {
  let gMinX = Infinity;
  let gMinY = Infinity;
  let gMaxX = -Infinity;
  let gMaxY = -Infinity;

  const recordBuffers: Uint8Array[] = [];

  for (const feat of features) {
    const numParts = feat.rings.length;
    const partStarts: number[] = [];
    const allPts: Position[] = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const ring of feat.rings) {
      partStarts.push(allPts.length);
      for (const pt of ring) {
        allPts.push(pt);
        minX = Math.min(minX, pt[0]);
        maxX = Math.max(maxX, pt[0]);
        minY = Math.min(minY, pt[1]);
        maxY = Math.max(maxY, pt[1]);
      }
    }

    gMinX = Math.min(gMinX, minX);
    gMaxX = Math.max(gMaxX, maxX);
    gMinY = Math.min(gMinY, minY);
    gMaxY = Math.max(gMaxY, maxY);

    const contentLenBytes = 4 + 32 + 4 + 4 + numParts * 4 + allPts.length * 16;
    const recBuf = new Uint8Array(contentLenBytes);
    const rv = new DataView(recBuf.buffer);
    let p = 0;
    rv.setInt32(p, 5, true); // Shape Type 5 = Polygon
    p += 4;
    rv.setFloat64(p, minX, true);
    p += 8;
    rv.setFloat64(p, minY, true);
    p += 8;
    rv.setFloat64(p, maxX, true);
    p += 8;
    rv.setFloat64(p, maxY, true);
    p += 8;
    rv.setInt32(p, numParts, true);
    p += 4;
    rv.setInt32(p, allPts.length, true);
    p += 4;
    for (const startIdx of partStarts) {
      rv.setInt32(p, startIdx, true);
      p += 4;
    }
    for (const [lon, lat] of allPts) {
      rv.setFloat64(p, lon, true);
      p += 8;
      rv.setFloat64(p, lat, true);
      p += 8;
    }
    recordBuffers.push(recBuf);
  }

  if (!Number.isFinite(gMinX)) {
    gMinX = 0;
    gMinY = 0;
    gMaxX = 0;
    gMaxY = 0;
  }

  const shpTotalBytes =
    100 + recordBuffers.reduce((acc, r) => acc + 8 + r.length, 0);
  const shxTotalBytes = 100 + recordBuffers.length * 8;

  const shp = new Uint8Array(shpTotalBytes);
  const shx = new Uint8Array(shxTotalBytes);
  const shpView = new DataView(shp.buffer);
  const shxView = new DataView(shx.buffer);

  const writeHeader = (view: DataView, byteLength: number) => {
    view.setInt32(0, 9994, false); // Big-endian File Code
    view.setInt32(24, byteLength / 2, false); // File Length in 16-bit words
    view.setInt32(28, 1000, true); // Version
    view.setInt32(32, 5, true); // Shape Type 5 = Polygon
    view.setFloat64(36, gMinX, true);
    view.setFloat64(44, gMinY, true);
    view.setFloat64(52, gMaxX, true);
    view.setFloat64(60, gMaxY, true);
  };

  writeHeader(shpView, shpTotalBytes);
  writeHeader(shxView, shxTotalBytes);

  let shpOffset = 100;
  let shxOffset = 100;

  recordBuffers.forEach((rec, idx) => {
    const contentWords = rec.length / 2;
    shxView.setInt32(shxOffset, shpOffset / 2, false);
    shxView.setInt32(shxOffset + 4, contentWords, false);
    shxOffset += 8;

    shpView.setInt32(shpOffset, idx + 1, false); // 1-based record number
    shpView.setInt32(shpOffset + 4, contentWords, false);
    shp.set(rec, shpOffset + 8);
    shpOffset += 8 + rec.length;
  });

  return { shp, shx };
}

export async function exportParcelsToShapefileZip(
  parcels: LocalParcelRecord[],
  layerBaseName = 'markstone_parcels'
): Promise<{ zipBytes: Uint8Array; fileName: string; featureCount: number }> {
  const safeBase = layerBaseName.toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'markstone_parcels';

  const features: ShpFeatureInput[] = parcels.map((p) => {
    const parts = normalizeGeometryToParts(p.revision.geometry);
    const esriRings: Position[][] = [];
    for (const poly of parts) {
      poly.forEach((ring, rIdx) => {
        // ESRI Shapefile Polygon: outer rings CW, inner holes CCW
        esriRings.push(ensureRingWinding(ring, rIdx === 0));
      });
    }
    return {
      rings: esriRings,
      attributes: {
        PARCEL_ID: p.revision.parcelId.slice(0, 36),
        ALIAS: p.revision.alias.slice(0, 48),
        NET_M2: p.revision.metrics.netM2,
        GROSS_M2: p.revision.metrics.grossM2,
        EXCL_M2: p.revision.metrics.excludedM2,
        OUTER_M: p.revision.metrics.outerM,
        METHODS: p.revision.methods.join(';').slice(0, 24),
        TENURE: (p.metadata?.tenure || '').slice(0, 16),
        REF: (p.metadata?.reference || '').slice(0, 24),
        STATUS: p.revision.status,
      },
    };
  });

  const fields: DbfFieldDef[] = [
    { name: 'PARCEL_ID', type: 'C', length: 36, decimals: 0 },
    { name: 'ALIAS', type: 'C', length: 48, decimals: 0 },
    { name: 'NET_M2', type: 'N', length: 16, decimals: 3 },
    { name: 'GROSS_M2', type: 'N', length: 16, decimals: 3 },
    { name: 'EXCL_M2', type: 'N', length: 16, decimals: 3 },
    { name: 'OUTER_M', type: 'N', length: 14, decimals: 3 },
    { name: 'METHODS', type: 'C', length: 24, decimals: 0 },
    { name: 'TENURE', type: 'C', length: 16, decimals: 0 },
    { name: 'REF', type: 'C', length: 24, decimals: 0 },
    { name: 'STATUS', type: 'C', length: 16, decimals: 0 },
  ];

  const { shp, shx } = buildShpAndShx(features);
  const dbf = buildDbfBuffer(
    fields,
    features.map((f) => f.attributes)
  );

  const zip = new JSZip();
  zip.file(`${safeBase}.shp`, shp);
  zip.file(`${safeBase}.shx`, shx);
  zip.file(`${safeBase}.dbf`, dbf);
  zip.file(`${safeBase}.prj`, WGS84_PRJ);
  zip.file(`${safeBase}.cpg`, 'UTF-8');

  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
  });
  return {
    zipBytes,
    fileName: `${safeBase}.shp.zip`,
    featureCount: features.length,
  };
}

export async function exportSubdivisionToShapefileZip(
  parentAlias: string,
  subdivision: SubdivisionResult
): Promise<{ zipBytes: Uint8Array; fileName: string; featureCount: number }> {
  const safeBase =
    `${parentAlias.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_subdivision`.slice(0, 40) ||
    'markstone_subdivision';

  const features: ShpFeatureInput[] = subdivision.lots.map((lot) => ({
    rings: [ensureRingWinding(lot.corners, true)],
    attributes: {
      LOT_ID: lot.id.slice(0, 20),
      LABEL: lot.label.slice(0, 36),
      KIND: lot.kind.slice(0, 12),
      AREA_M2: lot.areaM2,
      WIDTH_M: lot.widthM,
      DEPTH_M: lot.depthM,
      ROAD_ACC: lot.hasRoadAccess ? 'YES' : 'NO',
      FRONTAGE_M: lot.roadFrontageM,
      ACCESS_RD: (lot.accessRoadLabel || '').slice(0, 32),
    },
  }));

  const fields: DbfFieldDef[] = [
    { name: 'LOT_ID', type: 'C', length: 20, decimals: 0 },
    { name: 'LABEL', type: 'C', length: 36, decimals: 0 },
    { name: 'KIND', type: 'C', length: 12, decimals: 0 },
    { name: 'AREA_M2', type: 'N', length: 14, decimals: 3 },
    { name: 'WIDTH_M', type: 'N', length: 12, decimals: 2 },
    { name: 'DEPTH_M', type: 'N', length: 12, decimals: 2 },
    { name: 'ROAD_ACC', type: 'C', length: 6, decimals: 0 },
    { name: 'FRONTAGE_M', type: 'N', length: 10, decimals: 2 },
    { name: 'ACCESS_RD', type: 'C', length: 32, decimals: 0 },
  ];

  const { shp, shx } = buildShpAndShx(features);
  const dbf = buildDbfBuffer(
    fields,
    features.map((f) => f.attributes)
  );

  const zip = new JSZip();
  zip.file(`${safeBase}.shp`, shp);
  zip.file(`${safeBase}.shx`, shx);
  zip.file(`${safeBase}.dbf`, dbf);
  zip.file(`${safeBase}.prj`, WGS84_PRJ);
  zip.file(`${safeBase}.cpg`, 'UTF-8');

  const zipBytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
  });
  return {
    zipBytes,
    fileName: `${safeBase}.shp.zip`,
    featureCount: features.length,
  };
}

function parseDbfBuffer(buf: Uint8Array): Record<string, string>[] {
  if (buf.length < 33) return [];
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const numRecords = view.getUint32(4, true);
  const headerLen = view.getUint16(8, true);
  const recordLen = view.getUint16(10, true);
  if (headerLen >= buf.length || recordLen <= 0) return [];

  const decoder = new TextDecoder('utf-8');
  const fields: { name: string; length: number }[] = [];
  let offset = 32;
  while (offset + 32 <= headerLen && buf[offset] !== 0x0d) {
    const rawName = decoder.decode(buf.subarray(offset, offset + 11)).replace(/\0.*$/, '').trim();
    const length = buf[offset + 16];
    if (rawName && length > 0) {
      fields.push({ name: rawName, length });
    }
    offset += 32;
  }

  const rows: Record<string, string>[] = [];
  let recOffset = headerLen;
  for (let r = 0; r < numRecords; r++) {
    if (recOffset + recordLen > buf.length) break;
    const deleted = buf[recOffset] === 0x2a;
    let p = recOffset + 1;
    const row: Record<string, string> = {};
    for (const f of fields) {
      row[f.name] = decoder.decode(buf.subarray(p, p + f.length)).trim();
      p += f.length;
    }
    if (!deleted) rows.push(row);
    recOffset += recordLen;
  }
  return rows;
}

export interface ImportedShapefileFeature {
  revision: ParcelRevision;
  analysis: SurveyAnalysis;
  attributes: Record<string, string>;
}

export function parseShapefileBuffers(
  shpBytes: Uint8Array,
  dbfBytes: Uint8Array | null,
  fallbackBaseName: string,
  reprojectPoint?: ((x: number, y: number) => Position) | null
): { ok: true; features: ImportedShapefileFeature[]; totalVertices: number } | { ok: false; error: string } {
  if (shpBytes.length < 100) {
    return { ok: false, error: 'Shapefile (.shp) is smaller than the mandatory 100-byte header.' };
  }
  const view = new DataView(shpBytes.buffer, shpBytes.byteOffset, shpBytes.byteLength);
  const fileCode = view.getInt32(0, false);
  if (fileCode !== 9994) {
    return { ok: false, error: `Invalid Shapefile magic code (${fileCode}; expected 9994).` };
  }
  const shapeType = view.getInt32(32, true);
  if (shapeType !== 5 && shapeType !== 15 && shapeType !== 25) {
    return {
      ok: false,
      error: `Unsupported Shapefile geometry type (${shapeType}). Polygon (5), PolygonZ (15), or PolygonM (25) is required.`,
    };
  }

  const dbfRows = dbfBytes ? parseDbfBuffer(dbfBytes) : [];
  const features: ImportedShapefileFeature[] = [];
  let totalVertices = 0;
  let offset = 100;
  let featureIdx = 0;

  while (offset + 8 <= shpBytes.length) {
    const contentWords = view.getInt32(offset + 4, false);
    const contentBytes = contentWords * 2;
    const recStart = offset + 8;
    const recEnd = recStart + contentBytes;
    if (contentBytes <= 0 || recEnd > shpBytes.length) break;

    const recShapeType = view.getInt32(recStart, true);
    if (recShapeType === 5 || recShapeType === 15 || recShapeType === 25) {
      const numParts = view.getInt32(recStart + 36, true);
      const numPoints = view.getInt32(recStart + 40, true);
      totalVertices += numPoints;
      if (totalVertices > MAX_SHP_VERTICES) {
        return {
          ok: false,
          error: `Shapefile exceeds the ${MAX_SHP_VERTICES.toLocaleString()} vertex safety cap.`,
        };
      }

      const partStarts: number[] = [];
      let p = recStart + 44;
      for (let i = 0; i < numParts; i++) {
        partStarts.push(view.getInt32(p, true));
        p += 4;
      }

      const allPts: Position[] = [];
      for (let i = 0; i < numPoints; i++) {
        const x = view.getFloat64(p, true);
        const y = view.getFloat64(p + 8, true);
        p += 16;
        allPts.push(reprojectPoint ? reprojectPoint(x, y) : [x, y]);
      }

      const rawRings: Position[][] = [];
      for (let i = 0; i < numParts; i++) {
        const start = partStarts[i];
        const end = i + 1 < numParts ? partStarts[i + 1] : numPoints;
        const slice = allPts.slice(start, end);
        if (slice.length >= 4) {
          // Drop duplicate closure point for buildRevisionFromParts
          const open =
            slice[0][0] === slice[slice.length - 1][0] &&
            slice[0][1] === slice[slice.length - 1][1]
              ? slice.slice(0, -1)
              : slice;
          if (open.length >= 3) rawRings.push(open);
        }
      }

      // Group ESRI outer rings (CW) and inner holes (CCW) into GeoJSON MultiPolygon parts
      const outerPolys: Position[][][] = [];
      const holeRings: Position[][] = [];

      for (const open of rawRings) {
        const closed = [...open, open[0]];
        const area = signedShoelace(closed);
        if (area < 0 || outerPolys.length === 0) {
          outerPolys.push([open]);
        } else {
          holeRings.push(open);
        }
      }

      for (const hole of holeRings) {
        const parent = outerPolys.find((poly) => {
          const extClosed = [...poly[0], poly[0][0]];
          return pointInRing(hole[0], extClosed);
        });
        if (parent) {
          parent.push(hole);
        } else {
          outerPolys.push([hole]);
        }
      }

      if (outerPolys.length > 0) {
        const attrs = dbfRows[featureIdx] ?? {};
        const alias =
          attrs.ALIAS ||
          attrs.NAME ||
          attrs.LABEL ||
          attrs.PLOT_NO ||
          `${fallbackBaseName} #${featureIdx + 1}`;
        const built = buildRevisionFromParts({
          alias,
          parts: outerPolys,
          methods: ['import'],
        });
        const analysis = validateAndAnalyzeRevision(built.revision);
        features.push({ revision: built.revision, analysis, attributes: attrs });
      }
    }

    offset = recEnd;
    featureIdx++;
  }

  if (features.length === 0) {
    return { ok: false, error: 'Shapefile contained no valid Polygon records.' };
  }

  return { ok: true, features, totalVertices };
}

function detectPrjReprojector(
  prjText: string | null
): { label: string; fn: ((x: number, y: number) => Position) | null } {
  if (!prjText) return { label: 'EPSG:4326 (Assumed WGS84)', fn: null };
  const upper = prjText.toUpperCase();
  const isArc1960 = upper.includes('ARC_1960') || upper.includes('ARC 1960') || upper.includes('CLARKE_1880');
  const utmMatch = /UTM[_\s]*ZONE[_\s]*(\d{1,2})([NS])/i.exec(prjText);
  if (utmMatch) {
    const zone = Number(utmMatch[1]);
    const hemi = utmMatch[2].toUpperCase() === 'S' ? 'S' : 'N';
    if (zone >= 1 && zone <= 60) {
      if (isArc1960) {
        return {
          label: `Arc 1960 / UTM Zone ${zone}${hemi} → WGS84`,
          fn: (x, y) => arc1960UtmToWgs84(x, y, zone, hemi),
        };
      }
      return {
        label: `WGS84 / UTM Zone ${zone}${hemi} → EPSG:4326`,
        fn: (x, y) => utmToWgs84(x, y, zone, hemi),
      };
    }
  }
  return { label: 'EPSG:4326 (WGS84)', fn: null };
}

export async function importShapefileFromZip(
  zipBytes: ArrayBuffer | Uint8Array,
  fileName: string
): Promise<
  | {
      ok: true;
      features: ImportedShapefileFeature[];
      totalVertices: number;
      prjText: string | null;
      detectedCrsLabel?: string;
    }
  | { ok: false; error: string }
> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes);
  } catch {
    return { ok: false, error: `Could not open "${fileName}" as a valid ZIP Shapefile archive.` };
  }

  const entries = Object.values(zip.files).filter((f) => !f.dir);
  const shpEntry = entries.find((f) => f.name.toLowerCase().endsWith('.shp'));
  if (!shpEntry) {
    return { ok: false, error: 'ZIP archive does not contain a .shp geometry file.' };
  }

  const dbfEntry = entries.find((f) => f.name.toLowerCase().endsWith('.dbf'));
  const prjEntry = entries.find((f) => f.name.toLowerCase().endsWith('.prj'));

  const shpBuf = await shpEntry.async('uint8array');
  const dbfBuf = dbfEntry ? await dbfEntry.async('uint8array') : null;
  const prjText = prjEntry ? await prjEntry.async('text') : null;

  const totalUncompressed = shpBuf.length + (dbfBuf?.length ?? 0) + (prjText?.length ?? 0);
  if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
    return {
      ok: false,
      error: 'Uncompressed Shapefile contents exceed the 10 MB safety limit.',
    };
  }

  const reprojector = detectPrjReprojector(prjText);
  const baseName = fileName.replace(/\.shp\.zip$|\.zip$/i, '') || 'Shapefile Import';
  const parsed = parseShapefileBuffers(shpBuf, dbfBuf, baseName, reprojector.fn);
  if (!parsed.ok) return parsed;

  return {
    ok: true,
    features: parsed.features,
    totalVertices: parsed.totalVertices,
    prjText,
    detectedCrsLabel: reprojector.label,
  };
}
