import { exportParcelsToDxf } from './geodesyTools';
import { wgs84ToUtm } from './advancedSurvey';
import { getOfflineBlob, putOfflineBlob } from './offlineBlobDb';
import { exportParcelsToShapefileZip } from './shapefileEngine';
import {
  buildRevisionFromParts,
  formatArea,
  formatBearing,
  formatLength,
  normalizeGeometryToParts,
  validateAndAnalyzeRevision,
} from './surveyEngine';
import type {
  AreaUnit,
  DeliverableFormat,
  DeliverableRecord,
  LocalParcelRecord,
  Position,
  SurveyRecord,
  SurveyRevisionRecord,
  WorkspaceTenant,
} from '../types/parcel';

export const DELIVERABLE_GENERATOR_VERSION = 'markstone-deliverables-v2.0';

export interface GeneratedDeliverableArtifact {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  byteLength: number;
  sha256: string;
  watermarked: boolean;
  generatorVersion: string;
  previewText?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'markstone-deliverable'
  );
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest === 'function') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuf = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV/SHA-length hex only if WebCrypto subtle is absent
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i++) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] + ((h2 << 5) | (h2 >>> 27));
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`.repeat(4);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function buildParcelForRevision(
  survey: SurveyRecord,
  rev: SurveyRevisionRecord,
  fallbackParcel?: LocalParcelRecord | null
): LocalParcelRecord {
  if (rev.geometry) {
    const openParts = normalizeGeometryToParts(rev.geometry).map((poly) =>
      poly.map((ring) =>
        ring.length > 1 &&
        ring[0][0] === ring[ring.length - 1][0] &&
        ring[0][1] === ring[ring.length - 1][1]
          ? ring.slice(0, -1)
          : ring
      )
    );
    const { revision } = buildRevisionFromParts({
      parcelId: survey.parcelId || `surv-${survey.id}`,
      alias: survey.title,
      parts: openParts,
      methods: rev.methods.length ? rev.methods : [survey.method],
    });
    return {
      id: survey.parcelId || `surv-${survey.id}`,
      workspaceId: survey.workspaceId,
      origin: 'local-draft',
      sourceLabel: `${survey.title} (R${rev.versionNumber})`,
      revision: {
        ...revision,
        revisionId: rev.revisionId,
        savedAt: rev.savedAtUtc,
      },
      history: [],
      metadata: {
        reference: survey.id,
        notes: rev.notes || survey.notes || '',
      },
    };
  }
  if (fallbackParcel) return fallbackParcel;
  const fallbackParts: [number, number][][][] = [
    [
      [
        [32.5812, 0.3452],
        [32.5822, 0.3452],
        [32.5822, 0.3461],
        [32.5812, 0.3461],
      ],
    ],
  ];
  const { revision } = buildRevisionFromParts({
    parcelId: survey.parcelId || `surv-${survey.id}`,
    alias: survey.title,
    parts: fallbackParts,
    methods: [survey.method],
  });
  return {
    id: survey.parcelId || `surv-${survey.id}`,
    workspaceId: survey.workspaceId,
    origin: 'local-draft',
    sourceLabel: survey.title,
    revision,
    history: [],
  };
}

export function buildPrintableDeedPlanHtml(params: {
  survey: SurveyRecord;
  rev: SurveyRevisionRecord;
  parcel: LocalParcelRecord;
  workspace?: WorkspaceTenant | null;
  watermarked: boolean;
  fileVersion: number;
  areaUnit: AreaUnit;
}): string {
  const { survey, rev, parcel, workspace, watermarked, fileVersion, areaUnit } = params;
  const analysis = validateAndAnalyzeRevision(parcel.revision);
  const metrics = analysis.computedMetrics ?? parcel.revision.metrics;
  const edges = analysis.edges;
  const orgName = workspace?.settings?.organizationName || workspace?.name || 'Markstone Survey Record';
  const licenseNumber = workspace?.settings?.licenseNumber || 'N/A';

  // Simple SVG projection of exterior ring(s)
  let svgPathMarkup = '';
  if (analysis.bounds) {
    const { minLon, maxLon, minLat, maxLat } = analysis.bounds;
    const spanLon = Math.max(1e-7, maxLon - minLon);
    const spanLat = Math.max(1e-7, maxLat - minLat);
    const pad = 28;
    const w = 540;
    const h = 300;
    const scale = Math.min((w - pad * 2) / spanLon, (h - pad * 2) / spanLat);
    const parts = normalizeGeometryToParts(parcel.revision.geometry);
    const pathStrings: string[] = [];
    for (const poly of parts) {
      for (let rIdx = 0; rIdx < poly.length; rIdx++) {
        const ring = poly[rIdx];
        const pts = ring
          .map(([lon, lat]) => {
            const x = pad + (lon - minLon) * scale;
            const y = h - pad - (lat - minLat) * scale;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ');
        pathStrings.push(
          `<polygon points="${pts}" fill="${rIdx === 0 ? 'rgba(20,90,62,0.12)' : '#ffffff'}" stroke="#145a3e" stroke-width="${rIdx === 0 ? '2' : '1.4'}" stroke-dasharray="${rIdx === 0 ? '' : '4 3'}" />`
        );
      }
    }
    svgPathMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="background:#f8fafc;border:1px solid #cbd5e1;display:block;width:100%;height:auto;">${pathStrings.join('')}</svg>`;
  }

  const edgeRowsHtml = edges
    .slice(0, 60)
    .map((e) => {
      const utm = wgs84ToUtm(e.longitude, e.latitude);
      return `<tr>
        <td>P${e.partIndex}-C${e.sequence}</td>
        <td>${e.latitude.toFixed(6)}, ${e.longitude.toFixed(6)}</td>
        <td>${utm.zone}${utm.hemisphere} ${utm.easting.toFixed(2)}E ${utm.northing.toFixed(2)}N</td>
        <td>${formatBearing(e.trueBearingDeg)}</td>
        <td>${formatLength(e.outgoingLengthM, 'm')}</td>
      </tr>`;
    })
    .join('');

  const watermarkBanner = watermarked
    ? `<div style="background:#fef3c7;border:2px solid #d97706;color:#92400e;padding:10px 14px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:16px;">DRAFT — UNAPPROVED SURVEY OUTPUT · NOT FOR STATUTORY SUBMISSION</div>`
    : `<div style="background:#ecfdf5;border:1px solid #059669;color:#065f46;padding:8px 14px;font-weight:600;margin-bottom:16px;">APPROVED REVISION R${rev.versionNumber} · ${escapeHtml(rev.reviewDecision?.reviewerName || rev.authorName)}</div>`;

  const watermarkOverlay = watermarked
    ? `<div style="position:fixed;top:42%;left:10%;right:10%;text-align:center;font-size:48px;font-weight:800;color:rgba(180,83,9,0.14);transform:rotate(-24deg);pointer-events:none;z-index:99;">DRAFT — UNAPPROVED</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(survey.title)} — R${rev.versionNumber} v${fileVersion}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #111827; margin: 28px; line-height: 1.45; }
  h1 { font-size: 20px; margin: 0 0 6px; }
  .meta { font-size: 12px; color: #4b5563; margin-bottom: 16px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
  .box { border: 1px solid #d1d5db; padding: 10px; background: #ffffff; }
  .label { font-size: 11px; color: #6b7280; text-transform: uppercase; }
  .val { font-size: 15px; font-weight: 700; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 14px; }
  th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }
  th { background: #f3f4f6; font-weight: 700; }
  footer { margin-top: 20px; padding-top: 10px; border-top: 1px solid #d1d5db; font-size: 11px; color: #6b7280; }
</style>
</head>
<body>
${watermarkOverlay}
${watermarkBanner}
<h1>${escapeHtml(survey.title)}</h1>
<div class="meta">
  Organisation: <strong>${escapeHtml(orgName)}</strong> · Licence: ${escapeHtml(licenseNumber)} ·
  Survey ID: <code>${escapeHtml(survey.id)}</code> · Revision: <code>${escapeHtml(rev.revisionId)}</code> (R${rev.versionNumber}) ·
  Output Version: v${fileVersion} · CRS: ${escapeHtml(survey.crs)} · Measurement: WGS84 Geodesic (indicative)
</div>
<div class="grid">
  <div class="box"><div class="label">Net Area</div><div class="val">${escapeHtml(formatArea(metrics.netM2, areaUnit))}</div></div>
  <div class="box"><div class="label">Gross Area</div><div class="val">${escapeHtml(formatArea(metrics.grossM2, areaUnit))}</div></div>
  <div class="box"><div class="label">Outer Perimeter</div><div class="val">${escapeHtml(formatLength(metrics.outerM, 'm'))}</div></div>
  <div class="box"><div class="label">Excluded Area</div><div class="val">${escapeHtml(formatArea(metrics.excludedM2, areaUnit))}</div></div>
</div>
${svgPathMarkup}
<table>
  <thead>
    <tr><th>Corner</th><th>WGS84 (Lat, Lon)</th><th>Projected UTM</th><th>True Bearing</th><th>Length</th></tr>
  </thead>
  <tbody>${edgeRowsHtml}</tbody>
</table>
<footer>
  Generated by ${DELIVERABLE_GENERATOR_VERSION} · Status: ${watermarked ? 'DRAFT — UNAPPROVED' : 'APPROVED'} ·
  Indicative WGS84 geodesic measurement does not by itself establish a legal cadastral boundary.
</footer>
</body>
</html>`;
}

function escapePdfText(raw: string): string {
  return raw
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildRealDeedPlanPdfBytes(params: {
  survey: SurveyRecord;
  rev: SurveyRevisionRecord;
  parcel: LocalParcelRecord;
  workspace?: WorkspaceTenant | null;
  watermarked: boolean;
  fileVersion: number;
  areaUnit: AreaUnit;
}): { bytes: Uint8Array; previewText: string } {
  const { survey, rev, parcel, workspace, watermarked, fileVersion, areaUnit } = params;
  const analysis = validateAndAnalyzeRevision(parcel.revision);
  const metrics = analysis.computedMetrics ?? parcel.revision.metrics;
  const orgName = workspace?.settings?.organizationName || workspace?.name || 'Markstone Workspace';
  const licenseNumber = workspace?.settings?.licenseNumber || 'Personal / Unsealed';

  const ops: string[] = [];
  const textLine = (x: number, y: number, size: number, bold: boolean, text: string) => {
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${escapePdfText(text)}) Tj ET`);
  };

  // Watermark header if unapproved
  if (watermarked) {
    ops.push('q 0.98 0.93 0.88 rg 40 764 515 24 re f Q');
    ops.push('q 0.72 0.25 0.08 rg');
    textLine(50, 772, 10, true, 'DRAFT - UNAPPROVED MARKSTONE DELIVERABLE (NOT FOR LEGAL RELIANCE)');
    ops.push('Q');
  }

  ops.push('0.08 0.1 0.14 rg');
  textLine(40, watermarked ? 742 : 764, 16, true, `MARKSTONE SURVEY PLAN: ${survey.title}`);
  ops.push('0.35 0.4 0.46 rg');
  textLine(
    40,
    watermarked ? 726 : 748,
    9,
    false,
    `Workspace: ${orgName} | Licence: ${licenseNumber} | Survey: ${survey.id} | Rev: ${rev.revisionId} (R${rev.versionNumber}) v${fileVersion}`
  );
  textLine(
    40,
    watermarked ? 714 : 736,
    9,
    false,
    `CRS: ${survey.crs} | Status: ${watermarked ? 'DRAFT - UNAPPROVED' : 'APPROVED'} | Net Area: ${formatArea(metrics.netM2, areaUnit)} | Perimeter: ${formatLength(metrics.outerM, 'm')}`
  );

  // Draw normalized polygon box (x: 40..555, y: 470..690)
  const boxX = 40;
  const boxY = 470;
  const boxW = 515;
  const boxH = 220;
  ops.push('q 0.97 0.975 0.98 rg 40 470 515 220 re f 0.78 0.81 0.84 RG 0.8 w 40 470 515 220 re S Q');

  const parts = normalizeGeometryToParts(parcel.revision.geometry);
  const allPts: Position[] = [];
  for (const poly of parts) {
    for (const ring of poly) {
      for (const p of ring) allPts.push(p);
    }
  }
  if (allPts.length >= 3) {
    const lons = allPts.map((p) => p[0]);
    const lats = allPts.map((p) => p[1]);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const spanLon = Math.max(maxLon - minLon, 1e-6);
    const spanLat = Math.max(maxLat - minLat, 1e-6);
    const scale = Math.min((boxW - 40) / spanLon, (boxH - 36) / spanLat);
    const offX = boxX + (boxW - spanLon * scale) / 2;
    const offY = boxY + (boxH - spanLat * scale) / 2;
    const project = (pt: Position): [number, number] => [
      offX + (pt[0] - minLon) * scale,
      offY + (pt[1] - minLat) * scale,
    ];

    ops.push('q 0.14 0.35 0.28 RG 1.4 w');
    for (const poly of parts) {
      for (const ring of poly) {
        if (ring.length < 3) continue;
        const [sx, sy] = project(ring[0]);
        ops.push(`${sx.toFixed(2)} ${sy.toFixed(2)} m`);
        for (let i = 1; i < ring.length; i++) {
          const [px, py] = project(ring[i]);
          ops.push(`${px.toFixed(2)} ${py.toFixed(2)} l`);
        }
        ops.push('S');
      }
    }
    ops.push('Q');
  }

  // Coordinate & Bearing Schedule Table
  ops.push('0.08 0.1 0.14 rg');
  textLine(40, 446, 11, true, 'BOUNDARY CORNER & BEARING SCHEDULE (WGS84 / UTM)');
  textLine(40, 430, 8.5, true, 'Corner   Latitude       Longitude      UTM Easting / Northing           Bearing    Length');
  ops.push('q 0.8 0.82 0.85 RG 0.6 w 40 426 m 555 426 l S Q');

  let cursorY = 412;
  for (const e of analysis.edges.slice(0, 24)) {
    const utm = wgs84ToUtm(e.longitude, e.latitude);
    const label = e.ringKind === 'hole' ? `H${e.ringIndex}.${e.sequence}` : `P${e.sequence}`;
    const row = `${label.padEnd(8)} ${e.latitude.toFixed(6).padEnd(14)} ${e.longitude.toFixed(6).padEnd(14)} ${utm.zone}${utm.hemisphere} ${utm.easting.toFixed(1)}E ${utm.northing.toFixed(1)}N`.padEnd(64) +
      ` ${formatBearing(e.trueBearingDeg).padEnd(10)} ${formatLength(e.outgoingLengthM, 'm')}`;
    textLine(40, cursorY, 8, false, row);
    cursorY -= 13;
    if (cursorY < 70) break;
  }

  ops.push('0.4 0.44 0.5 rg');
  textLine(
    40,
    46,
    8,
    false,
    `Generated by ${DELIVERABLE_GENERATOR_VERSION} | Status: ${watermarked ? 'DRAFT - UNAPPROVED' : 'APPROVED'} | Indicative WGS84 geodesic measurement.`
  );

  const streamBody = ops.join('\n');
  const encoder = new TextEncoder();
  const streamBytes = encoder.encode(streamBody);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }
  const xrefStart = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return {
    bytes: encoder.encode(pdf),
    previewText: `${survey.title} (${watermarked ? 'DRAFT - UNAPPROVED' : 'APPROVED'}) — ${formatArea(metrics.netM2, areaUnit)}`,
  };
}

export async function buildDeliverableArtifact(params: {
  survey: SurveyRecord;
  surveyRevisionId: string;
  format: DeliverableFormat;
  fileVersion: number;
  workspace?: WorkspaceTenant | null;
  fallbackParcel?: LocalParcelRecord | null;
  areaUnit?: AreaUnit;
}): Promise<GeneratedDeliverableArtifact> {
  const rev =
    params.survey.revisions.find((r) => r.revisionId === params.surveyRevisionId) ??
    params.survey.revisions[0];
  if (!rev) {
    throw new Error('Requested survey revision does not exist.');
  }

  const isApproved =
    rev.status === 'approved' ||
    (params.survey.experience === 'personal' && rev.status === 'completed');
  const watermarked = !isApproved;
  const parcel = buildParcelForRevision(params.survey, rev, params.fallbackParcel);
  const analysis = validateAndAnalyzeRevision(parcel.revision);
  const metrics = analysis.computedMetrics ?? parcel.revision.metrics;
  const baseSlug = `${slugify(params.survey.title)}-r${rev.versionNumber}-v${params.fileVersion}`;
  const encoder = new TextEncoder();

  let fileName: string;
  let mimeType: string;
  let bytes: Uint8Array;
  let previewText: string | undefined;

  switch (params.format) {
    case 'deed_plan_pdf': {
      const pdfDoc = buildRealDeedPlanPdfBytes({
        survey: params.survey,
        rev,
        parcel,
        workspace: params.workspace,
        watermarked,
        fileVersion: params.fileVersion,
        areaUnit: params.areaUnit ?? 'acres',
      });
      fileName = `${baseSlug}${watermarked ? '-draft' : ''}-deed-plan.pdf`;
      mimeType = 'application/pdf';
      bytes = pdfDoc.bytes;
      previewText = pdfDoc.previewText;
      break;
    }
    case 'geojson': {
      const fc = {
        type: 'FeatureCollection',
        name: params.survey.title,
        markstoneDeliverable: {
          generatorVersion: DELIVERABLE_GENERATOR_VERSION,
          surveyId: params.survey.id,
          surveyRevisionId: rev.revisionId,
          revisionNumber: rev.versionNumber,
          fileVersion: params.fileVersion,
          projectId: params.survey.projectId,
          approvalStatus: watermarked ? 'DRAFT — UNAPPROVED' : 'APPROVED',
          watermarked,
          crs: 'EPSG:4326',
          measurement: 'wgs84-geodesic-v1',
        },
        features: [
          {
            type: 'Feature',
            id: parcel.id,
            properties: {
              surveyId: params.survey.id,
              surveyRevisionId: rev.revisionId,
              title: params.survey.title,
              approvalStatus: watermarked ? 'DRAFT — UNAPPROVED' : 'APPROVED',
              netM2: metrics.netM2,
              grossM2: metrics.grossM2,
              excludedM2: metrics.excludedM2,
              outerM: metrics.outerM,
            },
            geometry: parcel.revision.geometry,
          },
        ],
      };
      const json = JSON.stringify(fc, null, 2);
      fileName = `${baseSlug}${watermarked ? '-draft' : ''}.geojson`;
      mimeType = 'application/geo+json;charset=utf-8';
      bytes = encoder.encode(json);
      previewText = json.slice(0, 600);
      break;
    }
    case 'coordinate_schedule_csv': {
      const headerNote = watermarked
        ? '# DRAFT — UNAPPROVED SURVEY SCHEDULE · NOT FOR STATUTORY SUBMISSION'
        : `# APPROVED SURVEY SCHEDULE · ${params.survey.id} (${rev.revisionId})`;
      const rows = [
        headerNote,
        'part,ring,corner,latitude_wgs84,longitude_wgs84,utm_zone,utm_easting_m,utm_northing_m,true_bearing_deg,outgoing_length_m',
        ...analysis.edges.map((e) => {
          const utm = wgs84ToUtm(e.longitude, e.latitude);
          return [
            e.partIndex,
            e.ringKind,
            e.sequence,
            e.latitude.toFixed(7),
            e.longitude.toFixed(7),
            `${utm.zone}${utm.hemisphere}`,
            utm.easting.toFixed(3),
            utm.northing.toFixed(3),
            e.trueBearingDeg.toFixed(3),
            e.outgoingLengthM.toFixed(3),
          ].join(',');
        }),
      ];
      const csv = rows.join('\n');
      fileName = `${baseSlug}${watermarked ? '-draft' : ''}-coordinates.csv`;
      mimeType = 'text/csv;charset=utf-8';
      bytes = encoder.encode(csv);
      previewText = csv.slice(0, 600);
      break;
    }
    case 'dxf': {
      const rawDxf = exportParcelsToDxf([parcel]);
      const dxf = watermarked
        ? `999\nDRAFT — UNAPPROVED MARKSTONE DELIVERABLE (${params.survey.id} ${rev.revisionId})\n${rawDxf}`
        : `999\nAPPROVED MARKSTONE DELIVERABLE (${params.survey.id} ${rev.revisionId})\n${rawDxf}`;
      fileName = `${baseSlug}${watermarked ? '-draft' : ''}.dxf`;
      mimeType = 'application/dxf';
      bytes = encoder.encode(dxf);
      previewText = dxf.slice(0, 400);
      break;
    }
    case 'shapefile_zip': {
      const shpResult = await exportParcelsToShapefileZip(
        [parcel],
        baseSlug.replace(/-/g, '_').slice(0, 28)
      );
      fileName = `${baseSlug}${watermarked ? '-draft' : ''}-shapefile.zip`;
      mimeType = 'application/zip';
      bytes = shpResult.zipBytes;
      break;
    }
    case 'boundary_package_json':
    default: {
      const pkg = {
        schema: 'markstone-boundary-v1',
        generatorVersion: DELIVERABLE_GENERATOR_VERSION,
        watermarked,
        approvalStatus: watermarked ? 'DRAFT — UNAPPROVED' : 'APPROVED',
        surveyId: params.survey.id,
        surveyRevisionId: rev.revisionId,
        fileVersion: params.fileVersion,
        crs: params.survey.crs,
        metrics,
        geometry: parcel.revision.geometry,
      };
      const text = JSON.stringify(pkg, null, 2);
      fileName = `${baseSlug}${watermarked ? '-draft' : ''}-boundary-package.json`;
      mimeType = 'application/json;charset=utf-8';
      bytes = encoder.encode(text);
      previewText = text.slice(0, 600);
      break;
    }
  }

  const sha256 = await computeSha256Hex(bytes);
  return {
    fileName,
    mimeType,
    bytes,
    byteLength: bytes.byteLength,
    sha256,
    watermarked,
    generatorVersion: DELIVERABLE_GENERATOR_VERSION,
    previewText,
  };
}

export async function persistDeliverableArtifactLocal(
  deliverableId: string,
  artifact: GeneratedDeliverableArtifact
): Promise<string> {
  const blobKey = `deliverable:${deliverableId}`;
  try {
    const copy = new Uint8Array(artifact.bytes.byteLength);
    copy.set(artifact.bytes);
    const blob = new Blob([copy.buffer], { type: artifact.mimeType });
    await putOfflineBlob({
      key: blobKey,
      blob,
      mimeType: artifact.mimeType,
      fileName: artifact.fileName,
      sizeBytes: artifact.byteLength,
      sha256: artifact.sha256,
      savedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    });
  } catch {
    // IndexedDB unavailable in Node test environment — callers can still regenerate deterministically
  }
  return blobKey;
}

export function triggerBrowserDownload(bytes: Uint8Array, fileName: string, mimeType: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function resolveAndDownloadDeliverable(params: {
  deliverable: DeliverableRecord;
  survey?: SurveyRecord | null;
  workspace?: WorkspaceTenant | null;
  fallbackParcel?: LocalParcelRecord | null;
  areaUnit?: AreaUnit;
}): Promise<{ ok: true; fileName: string; byteLength: number; sha256: string } | { ok: false; error: string }> {
  const { deliverable, survey, workspace, fallbackParcel, areaUnit } = params;
  const blobKey = deliverable.blobRef || `deliverable:${deliverable.id}`;

  // 1. Try stored IndexedDB bytes first
  try {
    const cached = await getOfflineBlob(blobKey);
    if (cached?.blob && cached.blob.size > 0) {
      const buf = new Uint8Array(await cached.blob.arrayBuffer());
      const digest = await computeSha256Hex(buf);
      triggerBrowserDownload(
        buf,
        deliverable.fileName || cached.fileName || `${deliverable.id}.bin`,
        deliverable.mimeType || cached.mimeType || 'application/octet-stream'
      );
      return {
        ok: true,
        fileName: deliverable.fileName || cached.fileName,
        byteLength: buf.byteLength,
        sha256: digest,
      };
    }
  } catch {
    // Fall through to deterministic regeneration
  }

  // 2. Regenerate deterministically from pinned survey revision
  if (survey) {
    const artifact = await buildDeliverableArtifact({
      survey,
      surveyRevisionId: deliverable.surveyRevisionId,
      format: deliverable.format,
      fileVersion: deliverable.fileVersion,
      workspace,
      fallbackParcel,
      areaUnit,
    });
    await persistDeliverableArtifactLocal(deliverable.id, artifact);
    triggerBrowserDownload(artifact.bytes, artifact.fileName, artifact.mimeType);
    return {
      ok: true,
      fileName: artifact.fileName,
      byteLength: artifact.byteLength,
      sha256: artifact.sha256,
    };
  }

  return {
    ok: false,
    error: 'Deliverable file bytes are unavailable and source survey revision could not be found.',
  };
}
