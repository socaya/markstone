import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileJson, X } from 'lucide-react';
import type { StagedImportResult } from '../engine/importGuard';
import { formatArea, formatLength } from '../engine/surveyEngine';
import type { AreaUnit, LengthUnit } from '../types/parcel';

interface ImportPreviewModalProps {
  staged: StagedImportResult;
  isDuplicateId: boolean;
  areaUnit: AreaUnit;
  lengthUnit: LengthUnit;
  onConfirm: (customAlias: string) => void;
  onCancel: () => void;
}

export const ImportPreviewModal: React.FC<ImportPreviewModalProps> = ({
  staged,
  isDuplicateId,
  areaUnit,
  lengthUnit,
  onConfirm,
  onCancel,
}) => {
  const [alias, setAlias] = useState(staged.revision.alias);
  const { analysis } = staged;
  const metrics = analysis.computedMetrics ?? staged.revision.metrics;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-preview-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-xl w-full overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileJson className="w-4 h-4 text-[#00634F] shrink-0" />
            <h2 id="import-preview-title" className="text-sm font-semibold text-[#122E26] truncate">
              Staged Local Import Preview (CAP06)
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close import preview"
            className="p-1 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
          <p className="text-slate-600">
            Processed completely in your browser. Confirm the detected geometry, metrics, and
            validation status before adding to your local portfolio.
          </p>

          {/* File & Geometry Metadata */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 p-3 rounded-md bg-slate-50 border border-slate-200">
            <div>
              <dt className="text-slate-500">Source File</dt>
              <dd className="font-mono text-[#122E26] truncate" title={staged.fileName}>
                {staged.fileName} ({(staged.fileSizeBytes / 1024).toFixed(1)} KB)
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Detected Format</dt>
              <dd className="font-medium text-[#122E26]">{staged.detectedFormat}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Topology Structure</dt>
              <dd className="font-mono tabular-nums text-slate-800">
                {staged.revision.geometry.type} · {staged.partCount} part
                {staged.partCount === 1 ? '' : 's'} · {staged.holeCount} hole
                {staged.holeCount === 1 ? '' : 's'} · {staged.vertexCount} vertices
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">WGS84 Net Area / Outer</dt>
              <dd className="font-mono tabular-nums font-medium text-[#00634F]">
                {formatArea(metrics.netM2, areaUnit)} · {formatLength(metrics.outerM, lengthUnit)}
              </dd>
            </div>
          </dl>

          {/* Editable Alias before Commit */}
          <label className="block space-y-1">
            <span className="font-medium text-[#122E26]">Local Parcel Alias</span>
            <input
              type="text"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              maxLength={100}
              className="w-full px-3 py-2 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#00634F]"
            />
          </label>

          {/* Duplicate Parcel ID Notice */}
          {isDuplicateId && (
            <div className="p-3 rounded-md bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong>Existing Parcel ID detected:</strong> Importing will append a new local
                revision to the existing parcel instead of overwriting its history.
              </div>
            </div>
          )}

          {/* Validation Status */}
          {analysis.valid ? (
            <div className="p-3 rounded-md bg-[#E6F4EE] border border-[#00634F]/25 text-[#122E26] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#00634F] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-medium">Schema & topology validation passed</div>
                {staged.conversionNotes.map((n, i) => (
                  <div key={i} className="text-slate-700">
                    {n}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-900 space-y-1.5">
              <div className="font-medium flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Validation rejected this file ({analysis.issues.filter((i) => i.severity === 'error').length} error
                {analysis.issues.filter((i) => i.severity === 'error').length === 1 ? '' : 's'})
              </div>
              <ul className="space-y-0.5 font-mono text-[11px]">
                {analysis.issues.map((iss, idx) => (
                  <li key={idx}>
                    [{iss.code}] {iss.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!analysis.valid || alias.trim().length === 0}
            onClick={() => onConfirm(alias.trim())}
            className="px-4 py-2 text-xs font-medium rounded-md bg-[#00634F] text-white hover:bg-[#004D3D] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Confirm & Save Locally
          </button>
        </div>
      </div>
    </div>
  );
};
