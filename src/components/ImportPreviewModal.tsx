import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileJson, X } from 'lucide-react';
import type { StagedImportResult } from '../engine/importGuard';
import { formatArea, formatLength } from '../engine/surveyEngine';
import type { AreaUnit, LengthUnit } from '../types/parcel';
import { Button, NoticeBanner } from './ui/DesignSystem';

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
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-preview-title"
    >
      <div className="bg-ms-surface border border-ms-border rounded-[8px] max-w-xl w-full overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-ms-border flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <FileJson className="w-4 h-4 text-ms-brand shrink-0" />
            <h2 id="import-preview-title" className="text-sm font-semibold text-ms-ink truncate">
              Staged Local Import Preview (CAP06)
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close import preview"
            className="p-1 text-ms-muted hover:text-ms-ink rounded-[4px]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-[13px] max-h-[75vh] overflow-y-auto">
          <p className="text-xs text-ms-secondary">
            Processed completely in your browser. Confirm the detected geometry, metrics, and
            validation status before adding to your local portfolio.
          </p>

          {/* File & Geometry Metadata */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 p-3.5 rounded-[6px] bg-ms-surface-secondary border border-ms-border text-xs">
            <div>
              <dt className="text-ms-muted">Source File</dt>
              <dd className="font-mono text-ms-ink truncate mt-0.5" title={staged.fileName}>
                {staged.fileName} ({(staged.fileSizeBytes / 1024).toFixed(1)} KB)
              </dd>
            </div>
            <div>
              <dt className="text-ms-muted">Detected Format</dt>
              <dd className="font-medium text-ms-ink mt-0.5">{staged.detectedFormat}</dd>
            </div>
            <div>
              <dt className="text-ms-muted">Topology Structure</dt>
              <dd className="font-mono tabular-nums text-ms-ink mt-0.5">
                {staged.revision.geometry.type} · {staged.partCount} part
                {staged.partCount === 1 ? '' : 's'} · {staged.holeCount} hole
                {staged.holeCount === 1 ? '' : 's'} · {staged.vertexCount} vertices
              </dd>
            </div>
            <div>
              <dt className="text-ms-muted">WGS84 Net Area / Outer</dt>
              <dd className="font-mono tabular-nums font-semibold text-ms-brand mt-0.5">
                {formatArea(metrics.netM2, areaUnit)} · {formatLength(metrics.outerM, lengthUnit)}
              </dd>
            </div>
          </dl>

          {/* Editable Alias before Commit */}
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ms-ink">Local Parcel Alias</span>
            <input
              type="text"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              maxLength={100}
              className="w-full h-9 px-3 border border-ms-border rounded-[6px] bg-ms-surface text-[13px] text-ms-ink"
            />
          </label>

          {/* Duplicate Parcel ID Notice */}
          {isDuplicateId && (
            <NoticeBanner tone="warning">
              <strong className="font-semibold">Existing Parcel ID detected:</strong> Importing will
              append a new local revision to the existing parcel instead of overwriting its history.
            </NoticeBanner>
          )}

          {/* Validation Status */}
          {analysis.valid ? (
            <NoticeBanner tone="success">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-ms-success shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-ms-ink">
                    Schema &amp; topology validation passed
                  </div>
                  {staged.conversionNotes.map((n, i) => (
                    <div key={i} className="text-ms-secondary">
                      {n}
                    </div>
                  ))}
                </div>
              </div>
            </NoticeBanner>
          ) : (
            <NoticeBanner tone="error">
              <div className="space-y-1.5 text-xs">
                <div className="font-semibold flex items-center gap-1.5">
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
            </NoticeBanner>
          )}
        </div>

        <div className="px-5 py-3 border-t border-ms-border bg-ms-surface-secondary flex items-center justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!analysis.valid || alias.trim().length === 0}
            onClick={() => onConfirm(alias.trim())}
          >
            Confirm &amp; Save Locally
          </Button>
        </div>
      </div>
    </div>
  );
};
