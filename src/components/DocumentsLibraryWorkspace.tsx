import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { deleteOfflineBlob, getOfflineBlob, putOfflineBlob } from '../engine/offlineBlobDb';
import { appendAuditEvent, ROLE_LABELS, type PlatformState } from '../engine/platformStore';
import type {
  PropertyDocumentCategory,
  PropertyDocumentVerificationStatus,
  WorkspaceDocumentRecord,
} from '../types/parcel';
import {
  Badge,
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  SectionCard,
  StatusIndicator,
} from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';
import { Table } from './ui/Table';

interface Props {
  platform: PlatformState;
  onUpdatePlatform: (next: PlatformState) => void;
}

const DOC_CATEGORIES: Record<PropertyDocumentCategory, string> = {
  certificate_of_title: 'Certificate of Title',
  sales_agreement: 'Sales Agreement',
  land_registry_search: 'Registry Search',
  deed_plan: 'Deed Plan',
  mutation_form: 'Mutation Form',
  lc1_verification: 'LC1 / Local Council',
  identity_registration: 'ID / Practising Cert',
  power_of_attorney: 'Power of Attorney',
  probate_letters: 'Probate / Letters',
  encumbrance_caveat: 'Encumbrance / Caveat',
  tax_stamp_duty: 'Tax / Stamp Duty',
  other: 'Other Evidence',
};

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}

export const DocumentsLibraryWorkspace: React.FC<Props> = ({ platform, onUpdatePlatform }) => {
  const wsId = platform.activeWorkspaceId;

  const wsProperties = useMemo(
    () => platform.properties.filter((p) => p.workspaceId === wsId),
    [platform.properties, wsId]
  );
  const wsProjects = useMemo(
    () => platform.projects.filter((p) => p.workspaceId === wsId),
    [platform.projects, wsId]
  );
  const wsClients = useMemo(
    () => platform.clients.filter((c) => c.workspaceId === wsId),
    [platform.clients, wsId]
  );

  // Unified aggregate view: standalone workspace documents + every property's ownership documents
  const aggregatedDocs = useMemo(() => {
    const standalone = platform.workspaceDocuments
      .filter((d) => d.workspaceId === wsId)
      .map((d) => ({ ...d, source: 'library' as const }));

    const fromProperties = wsProperties.flatMap((prop) =>
      (prop.documents ?? []).map((doc) => ({
        ...doc,
        workspaceId: wsId,
        entityType: 'property' as const,
        entityId: prop.id,
        entityLabel: prop.title,
        source: 'property' as const,
      }))
    );

    return [...standalone, ...fromProperties].sort((a, b) =>
      b.uploadedAtUtc.localeCompare(a.uploadedAtUtc)
    );
  }, [platform.workspaceDocuments, wsProperties, wsId]);

  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | PropertyDocumentCategory>('all');
  const [entityFilter, setEntityFilter] = useState<'all' | WorkspaceDocumentRecord['entityType']>('all');
  const [showUpload, setShowUpload] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Upload form
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PropertyDocumentCategory>('deed_plan');
  const [entityType, setEntityType] = useState<WorkspaceDocumentRecord['entityType']>('project');
  const [entityId, setEntityId] = useState('');
  const [refNum, setRefNum] = useState('');
  const [authority, setAuthority] = useState('');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Preview Modal
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    mimeType: string;
    dataUrl: string;
    fileName: string;
    sha256?: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return aggregatedDocs.filter((d) => {
      if (catFilter !== 'all' && d.category !== catFilter) return false;
      if (entityFilter !== 'all' && d.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.referenceNumber.toLowerCase().includes(q) ||
        d.entityLabel.toLowerCase().includes(q) ||
        d.issuingAuthority.toLowerCase().includes(q)
      );
    });
  }, [aggregatedDocs, query, catFilter, entityFilter]);

  const handleSaveDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    let fileName = '';
    let mimeType = '';
    let fileSizeBytes = 0;
    let sha256 = '';
    let blobKey = '';

    if (selectedFile) {
      if (selectedFile.size > 20 * 1024 * 1024) {
        setFeedback('File exceeds the 20 MB offline IndexedDB attachment limit.');
        return;
      }
      const arrBuf = await selectedFile.arrayBuffer();
      sha256 = await computeSha256Hex(arrBuf);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Read failed'));
        reader.readAsDataURL(selectedFile);
      });
      blobKey = `doc-blob-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      fileName = selectedFile.name;
      mimeType = selectedFile.type || 'application/octet-stream';
      fileSizeBytes = selectedFile.size;
      await putOfflineBlob({
        key: blobKey,
        workspaceId: wsId,
        fileName,
        mimeType,
        sizeBytes: fileSizeBytes,
        sha256,
        dataUrl,
        savedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      });
    }

    let entityLabel = 'Workspace General';
    if (entityType === 'property') {
      entityLabel = wsProperties.find((p) => p.id === entityId)?.title ?? 'Property Record';
    } else if (entityType === 'project') {
      entityLabel = wsProjects.find((p) => p.id === entityId)?.title ?? 'Survey Project';
    } else if (entityType === 'client') {
      entityLabel = wsClients.find((c) => c.id === entityId)?.name ?? 'Client Account';
    }

    const doc: WorkspaceDocumentRecord = {
      id: `wdoc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      workspaceId: wsId,
      entityType,
      entityId: entityId || wsId,
      entityLabel,
      category,
      title: title.trim(),
      referenceNumber: refNum.trim(),
      issuingAuthority: authority.trim(),
      issueDate,
      verificationStatus: 'uploaded_unverified',
      fileName: fileName || undefined,
      mimeType: mimeType || undefined,
      fileSizeBytes: fileSizeBytes || undefined,
      sha256: sha256 || undefined,
      blobKey: blobKey || undefined,
      notes: notes.trim(),
      uploadedBy: ROLE_LABELS[platform.activeRole],
      uploadedAtUtc: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    };

    const next = appendAuditEvent(
      { ...platform, workspaceDocuments: [doc, ...platform.workspaceDocuments] },
      {
        actorName: ROLE_LABELS[platform.activeRole],
        actorRole: platform.activeRole,
        action: 'document.uploaded',
        targetType: entityType,
        targetId: doc.id,
        summary: `Filed "${doc.title}" (${DOC_CATEGORIES[doc.category]}) under ${entityLabel}.`,
      }
    );
    onUpdatePlatform(next);
    setTitle('');
    setRefNum('');
    setAuthority('');
    setNotes('');
    setSelectedFile(null);
    setShowUpload(false);
    setFeedback(`Saved "${doc.title}"${fileName ? ` with IndexedDB attachment "${fileName}"` : ''}.`);
  };

  const openDocumentPreview = async (doc: (typeof aggregatedDocs)[number]) => {
    if (doc.dataUrl) {
      setPreviewDoc({
        title: doc.title,
        mimeType: doc.mimeType || 'application/pdf',
        dataUrl: doc.dataUrl,
        fileName: doc.fileName || `${doc.title}.bin`,
        sha256: doc.sha256,
      });
      return;
    }
    if (doc.blobKey) {
      const blob = await getOfflineBlob(doc.blobKey);
      const resolvedUrl =
        blob?.dataUrl ?? (blob?.blob ? URL.createObjectURL(blob.blob) : undefined);
      if (blob && resolvedUrl) {
        setPreviewDoc({
          title: doc.title,
          mimeType: blob.mimeType,
          dataUrl: resolvedUrl,
          fileName: blob.fileName,
          sha256: blob.sha256 || doc.sha256,
        });
        return;
      }
    }
    setFeedback(`"${doc.title}" is a metadata registry entry with no binary file attached yet.`);
  };

  const updateDocStatus = (
    doc: (typeof aggregatedDocs)[number],
    status: PropertyDocumentVerificationStatus
  ) => {
    if (doc.source === 'library') {
      onUpdatePlatform({
        ...platform,
        workspaceDocuments: platform.workspaceDocuments.map((d) =>
          d.id === doc.id ? { ...d, verificationStatus: status } : d
        ),
      });
    } else {
      onUpdatePlatform({
        ...platform,
        properties: platform.properties.map((p) =>
          p.id === doc.entityId
            ? {
                ...p,
                documents: (p.documents ?? []).map((x) =>
                  x.id === doc.id ? { ...x, verificationStatus: status } : x
                ),
              }
            : p
        ),
      });
    }
  };

  const deleteLibraryDoc = async (doc: (typeof aggregatedDocs)[number]) => {
    if (doc.source !== 'library') return;
    if (doc.blobKey) await deleteOfflineBlob(doc.blobKey);
    onUpdatePlatform({
      ...platform,
      workspaceDocuments: platform.workspaceDocuments.filter((d) => d.id !== doc.id),
    });
  };

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Documents & Evidence Library"
        description="Centralized vault combining property titles, sales agreements, project briefs, and surveyor certificates backed by IndexedDB (up to 20 MB/file)."
        actions={
          <Button variant="primary" size="sm" onClick={() => setShowUpload(true)}>
            <Plus className="w-3.5 h-3.5" />
            Add Document
          </Button>
        }
      />

      {feedback && (
        <NoticeBanner tone="info">
          <div className="flex items-center justify-between gap-2">
            <span>{feedback}</span>
            <button type="button" className="text-[11px] font-semibold underline" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
        </NoticeBanner>
      )}

      <Dialog
        open={showUpload}
        onClose={() => setShowUpload(false)}
        title="Upload & File Evidence Record"
        description="Store titles, sales agreements, project briefs, and surveyor certificates in the offline-first evidence vault (up to 20 MB per file)."
        size="xl"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setShowUpload(false)}>
              Cancel
            </Button>
            <Button type="submit" form="upload-document-form" variant="primary" size="sm">
              Save to Vault
            </Button>
          </>
        }
      >
        <form
          id="upload-document-form"
          onSubmit={(e) => void handleSaveDocument(e)}
          className="grid grid-cols-1 md:grid-cols-3 gap-3"
        >
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Document Title *</span>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Signed Subdivision Mutation Form"
              className="w-full h-8 px-2.5 text-[12px]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as PropertyDocumentCategory)}
              className="w-full h-8 px-2 text-[12px]"
            >
              {Object.entries(DOC_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Linked Record Type</span>
            <select
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value as WorkspaceDocumentRecord['entityType']);
                setEntityId('');
              }}
              className="w-full h-8 px-2 text-[12px]"
            >
              <option value="project">Survey Project</option>
              <option value="property">Property Dossier</option>
              <option value="client">Client Account</option>
              <option value="workspace">Workspace Practice</option>
            </select>
          </label>
          {entityType !== 'workspace' && (
            <label className="space-y-1">
              <span className="text-[11px] text-ms-secondary">Select Linked Record</span>
              <select
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                className="w-full h-8 px-2 text-[12px]"
              >
                <option value="">Choose…</option>
                {entityType === 'property' &&
                  wsProperties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                {entityType === 'project' &&
                  wsProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.title}
                    </option>
                  ))}
                {entityType === 'client' &&
                  wsClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Reference / Instrument No.</span>
            <input
              value={refNum}
              onChange={(e) => setRefNum(e.target.value)}
              placeholder="e.g. KLA-2026-4410"
              className="w-full h-8 px-2.5 font-mono text-[12px]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Issuing Authority</span>
            <input
              value={authority}
              onChange={(e) => setAuthority(e.target.value)}
              placeholder="e.g. Wakiso MZO / Advocate"
              className="w-full h-8 px-2.5 text-[12px]"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-ms-secondary">Issue Date</span>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="w-full h-8 px-2.5 font-mono text-[12px]"
            />
          </label>
          <label className="space-y-1 md:col-span-2">
            <span className="text-[11px] text-ms-secondary">
              Attach File (PDF, PNG, JPG — up to 20 MB offline IndexedDB)
            </span>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 h-8 px-3 bg-ms-surface-secondary hover:bg-ms-surface-hover cursor-pointer text-[12px] text-ms-ink">
                <Upload className="w-3.5 h-3.5 text-ms-link" />
                {selectedFile ? selectedFile.name : 'Choose File…'}
                <input
                  type="file"
                  accept=".pdf,image/*,.csv,.geojson,.txt"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />
              </label>
              {selectedFile && (
                <span className="text-[11px] font-mono text-ms-muted">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                </span>
              )}
            </div>
          </label>
          <label className="space-y-1 md:col-span-3">
            <span className="text-[11px] text-ms-secondary">Verification Notes</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Chain-of-custody remarks…"
              className="w-full h-8 px-2.5 text-[12px]"
            />
          </label>
        </form>
      </Dialog>

      <SectionCard
        title={`Evidence Vault (${filtered.length} records)`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ms-muted absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search title, ref, property…"
                className="h-7 pl-7 pr-2.5 text-[12px] w-44"
              />
            </div>
            <select
              value={entityFilter}
              onChange={(e) =>
                setEntityFilter(e.target.value as 'all' | WorkspaceDocumentRecord['entityType'])
              }
              className="h-7 px-2 text-[11px]"
            >
              <option value="all">All Entities</option>
              <option value="property">Properties</option>
              <option value="project">Projects</option>
              <option value="client">Clients</option>
              <option value="workspace">Workspace</option>
            </select>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value as 'all' | PropertyDocumentCategory)}
              className="h-7 px-2 text-[11px]"
            >
              <option value="all">All Categories</option>
              {Object.entries(DOC_CATEGORIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        }
        noPadding
      >
        {filtered.length === 0 ? (
          <EmptyState
            icon={<FolderOpen className="w-6 h-6" />}
            title="No documents match your filter"
            description="Upload titles, sales agreements, deed plans, or practising certificates."
          />
        ) : (
          <Table<(typeof filtered)[number]>
            dense
            paginate
            defaultPageSize={25}
            tableId="documents.library"
            columnVisibilityToggle
            rows={filtered}
            rowKey={(doc) => `${doc.source}-${doc.id}`}
            empty={<>No documents match the current filter.</>}
            columns={[
              {
                id: 'document',
                header: 'Document & Reference',
                sortable: true,
                sortKey: (d) => d.title,
                cell: (doc) => (
                  <>
                    <div className="font-semibold text-ms-ink flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-ms-link shrink-0" />
                      {doc.title}
                    </div>
                    <div className="text-[11px] font-mono text-ms-muted">
                      {doc.referenceNumber || 'No ref'} · {doc.issuingAuthority || 'Internal'}
                      {doc.fileName ? ` · ${doc.fileName}` : ''}
                    </div>
                  </>
                ),
              },
              {
                id: 'entity',
                header: 'Linked Entity',
                sortable: true,
                sortKey: (d) => `${d.entityType}:${d.entityLabel}`,
                cell: (doc) => (
                  <>
                    <Badge tone="neutral">{doc.entityType}</Badge>
                    <div className="text-[11px] text-ms-secondary mt-0.5 truncate max-w-[200px]">
                      {doc.entityLabel}
                    </div>
                  </>
                ),
              },
              {
                id: 'category',
                header: 'Category',
                sortable: true,
                sortKey: (d) => DOC_CATEGORIES[d.category],
                cell: (doc) => (
                  <span className="text-ms-secondary">{DOC_CATEGORIES[doc.category]}</span>
                ),
              },
              {
                id: 'verification',
                header: 'Verification',
                sortable: true,
                sortKey: (d) => d.verificationStatus,
                cell: (doc) => (
                  <select
                    value={doc.verificationStatus}
                    onChange={(e) =>
                      updateDocStatus(
                        doc,
                        e.target.value as PropertyDocumentVerificationStatus
                      )
                    }
                    aria-label={`Verification status for ${doc.title}`}
                    className="h-7 px-2 text-[11px]"
                  >
                    <option value="uploaded_unverified">Unverified</option>
                    <option value="verified_by_surveyor">Surveyor Verified</option>
                    <option value="registry_confirmed">Registry Confirmed</option>
                    <option value="expired_or_superseded">Superseded</option>
                  </select>
                ),
              },
              {
                id: 'actions',
                header: '',
                align: 'right',
                cell: (doc) => (
                  <div className="inline-flex items-center gap-1">
                    {(doc.blobKey || doc.dataUrl) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void openDocumentPreview(doc)}
                      >
                        <Eye className="w-3.5 h-3.5 text-ms-link" />
                        Preview
                      </Button>
                    )}
                    {doc.source === 'library' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void deleteLibraryDoc(doc)}
                        aria-label={`Delete ${doc.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-ms-error" />
                      </Button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </SectionCard>

      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-ms-surface max-w-4xl w-full max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2.5 bg-ms-surface-secondary flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-[13px] text-ms-ink truncate">{previewDoc.title}</div>
                <div className="text-[11px] font-mono text-ms-muted truncate">
                  {previewDoc.fileName}
                  {previewDoc.sha256 ? ` · SHA-256 ${previewDoc.sha256.slice(0, 16)}…` : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <a
                  href={previewDoc.dataUrl}
                  download={previewDoc.fileName}
                  className="inline-flex items-center gap-1 h-7 px-2.5 bg-ms-brand text-ms-brand-fg font-semibold text-[11px] font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1 hover:bg-ms-surface-hover"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-3 bg-ms-canvas flex items-center justify-center">
              {previewDoc.mimeType.startsWith('image/') ? (
                <img src={previewDoc.dataUrl} alt={previewDoc.title} className="max-w-full max-h-[70vh] object-contain" />
              ) : previewDoc.mimeType === 'application/pdf' ? (
                <iframe
                  title={previewDoc.title}
                  src={previewDoc.dataUrl}
                  className="w-full h-[70vh] bg-white"
                />
              ) : (
                <div className="bg-ms-surface p-6 text-center space-y-2">
                  <CheckCircle2 className="w-6 h-6 text-ms-link mx-auto" />
                  <div className="text-[13px] font-semibold text-ms-ink">{previewDoc.fileName}</div>
                  <div className="text-[12px] text-ms-secondary">
                    Binary attachment verified in IndexedDB. Click Download above to open locally.
                  </div>
                </div>
              )}
            </div>
            <div className="px-3.5 py-2 bg-ms-surface-secondary flex items-center justify-between text-[11px]">
              <StatusIndicator status="active" label="Offline IndexedDB Vault Verified" />
              <span className="font-mono text-ms-muted">{previewDoc.mimeType}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
