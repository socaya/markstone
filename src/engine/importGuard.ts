import { parseCsvToCorners, parseKmlToGeometry } from './advancedSurvey';
import { importShapefileFromZip } from './shapefileEngine';
import {
  buildRevisionFromParts,
  coerceGeoJsonToLocalRevision,
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from './surveyEngine';
import type { ParcelRevision, SurveyAnalysis } from '../types/parcel';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB limit (privacy-release.md)
export const MAX_IMPORT_VERTICES = 15_000;

export interface StagedImportResult {
  fileName: string;
  fileSizeBytes: number;
  detectedFormat:
    | 'Markstone v1 JSON'
    | 'GeoJSON'
    | 'KML'
    | 'CSV Coordinate Table'
    | 'ESRI Shapefile (.zip)';
  revision: ParcelRevision;
  analysis: SurveyAnalysis;
  vertexCount: number;
  partCount: number;
  holeCount: number;
  conversionNotes: string[];
  additionalRevisions?: ParcelRevision[];
}

function countGeometryVertices(rev: ParcelRevision): {
  vertices: number;
  parts: number;
  holes: number;
} {
  const parts = normalizeGeometryToParts(rev.geometry);
  let vertices = 0;
  let holes = 0;
  for (const poly of parts) {
    holes += Math.max(0, poly.length - 1);
    for (const ring of poly) {
      vertices += Math.max(0, ring.length - 1);
    }
  }
  return { vertices, parts: parts.length, holes };
}

export function stageLocalFileImport(params: {
  fileName: string;
  fileSizeBytes: number;
  text: string;
}): { ok: true; staged: StagedImportResult } | { ok: false; error: string } {
  const { fileName, fileSizeBytes, text } = params;

  if (fileSizeBytes > MAX_IMPORT_BYTES || text.length > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `File exceeds the ${(MAX_IMPORT_BYTES / (1024 * 1024)).toFixed(0)} MB safety limit for local import.`,
    };
  }

  const lower = fileName.toLowerCase();
  const conversionNotes: string[] = [];

  if (lower.endsWith('.kml')) {
    if (/<NetworkLink\b/i.test(text) || /https?:\/\/[^\s<"]+/i.test(text)) {
      conversionNotes.push(
        'Remote KML links/NetworkLinks are ignored and never fetched automatically (IO02).'
      );
    }
    const parsed = parseKmlToGeometry(text);
    if (!parsed.ok) return { ok: false, error: parsed.error };

    const parts =
      parsed.geometry.type === 'Polygon'
        ? [parsed.geometry.coordinates.map((r) => r.slice(0, -1))]
        : parsed.geometry.coordinates.map((poly) => poly.map((r) => r.slice(0, -1)));
    const built = buildRevisionFromParts({
      alias: parsed.name || fileName.replace(/\.kml$/i, ''),
      parts,
      methods: ['import'],
    });
    const counts = countGeometryVertices(built.revision);
    if (counts.vertices > MAX_IMPORT_VERTICES) {
      return {
        ok: false,
        error: `Parcel contains ${counts.vertices.toLocaleString()} vertices, exceeding the ${MAX_IMPORT_VERTICES.toLocaleString()} vertex safety cap.`,
      };
    }
    conversionNotes.push('Normalized KML coordinates into canonical WGS84 RFC 7946 winding.');
    return {
      ok: true,
      staged: {
        fileName,
        fileSizeBytes,
        detectedFormat: 'KML',
        revision: built.revision,
        analysis: built.analysis,
        vertexCount: counts.vertices,
        partCount: counts.parts,
        holeCount: counts.holes,
        conversionNotes,
      },
    };
  }

  if (lower.endsWith('.csv')) {
    const parsed = parseCsvToCorners(text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    if (parsed.corners.length > MAX_IMPORT_VERTICES) {
      return {
        ok: false,
        error: `CSV contains ${parsed.corners.length.toLocaleString()} rows, exceeding the ${MAX_IMPORT_VERTICES.toLocaleString()} vertex safety cap.`,
      };
    }
    const built = buildRevisionFromParts({
      alias: fileName.replace(/\.csv$/i, ''),
      parts: [[parsed.corners]],
      methods: ['import'],
    });
    conversionNotes.push(
      'Parsed WGS84 [longitude, latitude] table rows as a single exterior polygon ring (formula cells neutralized).'
    );
    const counts = countGeometryVertices(built.revision);
    return {
      ok: true,
      staged: {
        fileName,
        fileSizeBytes,
        detectedFormat: 'CSV Coordinate Table',
        revision: built.revision,
        analysis: built.analysis,
        vertexCount: counts.vertices,
        partCount: counts.parts,
        holeCount: counts.holes,
        conversionNotes,
      },
    };
  }

  // JSON or GeoJSON
  let rawJson: unknown;
  try {
    rawJson = JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: `Could not parse "${fileName}" as valid JSON.`,
    };
  }

  const coerced = coerceGeoJsonToLocalRevision(rawJson, fileName);
  if (!coerced.ok) return { ok: false, error: coerced.error };

  const counts = countGeometryVertices(coerced.revision);
  if (counts.vertices > MAX_IMPORT_VERTICES) {
    return {
      ok: false,
      error: `Geometry contains ${counts.vertices.toLocaleString()} vertices, exceeding the ${MAX_IMPORT_VERTICES.toLocaleString()} vertex safety cap.`,
    };
  }

  if (coerced.convertedFromGeoJson) {
    conversionNotes.push(
      'Converted GeoJSON feature into a local Markstone v1 revision with computed WGS84 geodesic totals.'
    );
  } else {
    conversionNotes.push('Validated directly against Markstone Parcel Revision v1 schema.');
  }

  const analysis = validateAndAnalyzeRevision(coerced.revision);

  return {
    ok: true,
    staged: {
      fileName,
      fileSizeBytes,
      detectedFormat: coerced.convertedFromGeoJson ? 'GeoJSON' : 'Markstone v1 JSON',
      revision: coerced.revision,
      analysis,
      vertexCount: counts.vertices,
      partCount: counts.parts,
      holeCount: counts.holes,
      conversionNotes,
    },
  };
}

export async function stageShapefileZipImport(params: {
  fileName: string;
  fileSizeBytes: number;
  bytes: ArrayBuffer | Uint8Array;
}): Promise<{ ok: true; staged: StagedImportResult } | { ok: false; error: string }> {
  const { fileName, fileSizeBytes, bytes } = params;
  if (fileSizeBytes > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      error: `Shapefile archive exceeds the ${(MAX_IMPORT_BYTES / (1024 * 1024)).toFixed(0)} MB safety limit.`,
    };
  }
  const parsed = await importShapefileFromZip(bytes, fileName);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const primary = parsed.features[0];
  const counts = countGeometryVertices(primary.revision);
  const notes = [
    `Extracted ${parsed.features.length} polygon feature${parsed.features.length === 1 ? '' : 's'} from ESRI Shapefile (.shp/.dbf) into canonical WGS84 RFC 7946 winding.`,
  ];
  if (parsed.prjText) {
    notes.push('Detected .prj projection metadata inside Shapefile bundle.');
  }
  if (parsed.features.length > 1) {
    notes.push(
      `Confirming will import all ${parsed.features.length} Shapefile polygon features into your Local Portfolio.`
    );
  }
  return {
    ok: true,
    staged: {
      fileName,
      fileSizeBytes,
      detectedFormat: 'ESRI Shapefile (.zip)',
      revision: primary.revision,
      analysis: primary.analysis,
      vertexCount: parsed.totalVertices,
      partCount: counts.parts,
      holeCount: counts.holes,
      conversionNotes: notes,
      additionalRevisions: parsed.features.slice(1).map((f) => f.revision),
    },
  };
}
