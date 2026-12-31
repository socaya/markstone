import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  Link2,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  LAND_USE_GROUPS,
  getLandUseCategory,
  getLandUseLabel,
  getLandUseShortLabel,
  type LandUseCategoryId,
} from '../data/landUseCategories';
import { evaluateDeclaredAreaDiscrepancy } from '../engine/geodesyTools';
import { deleteOfflineBlob, getOfflineBlob, putOfflineBlob } from '../engine/offlineBlobDb';
import { formatArea } from '../engine/surveyEngine';
import type {
  AreaUnit,
  LocalParcelRecord,
  PropertyDocumentCategory,
  PropertyDocumentRecord,
  PropertyDocumentVerificationStatus,
  PropertyMutationEvent,
  PropertyRecord,
} from '../types/parcel';
import {
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  StatusIndicator,
  type OperationalStatus,
} from './ui/DesignSystem';
import { Dialog } from './ui/Dialog';
import { Table } from './ui/Table';

interface PropertiesWorkspaceProps {
  workspaceId: string;
  properties: PropertyRecord[];
  parcels: LocalParcelRecord[];
  areaUnit: AreaUnit;
  actorName?: string;
  canManage: boolean;
  selectedPropertyId?: string;
  onSelectProperty?: (propertyId: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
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

const TITLE_INSTRUMENT_OPTIONS: {
  value: NonNullable<PropertyRecord['titleInstrumentType']>;
  label: string;
}[] = [
  { value: 'certificate_of_title', label: 'Certificate of Title (Mailo)' },
  { value: 'freehold_title', label: 'Freehold Certificate of Title' },
  { value: 'leasehold_title', label: 'Leasehold Certificate of Title' },
  { value: 'customary_cco', label: 'Certificate of Customary Ownership (CCO)' },
  { value: 'kibanja_equitable', label: 'Kibanja / Bibanja Equitable Interest' },
  { value: 'allocation_letter', label: 'Allocation / Offer Letter' },
  { value: 'unregistered', label: 'Unregistered / Informal Holding' },
];

// Land use categories are sourced from src/data/landUseCategories.ts (38 categories across 7 groups).

const PROPRIETOR_TYPE_OPTIONS: {
  value: NonNullable<PropertyRecord['proprietorType']>;
  label: string;
}[] = [
  { value: 'individual', label: 'Individual Owner' },
  { value: 'joint_owners', label: 'Joint / Co-Owners' },
  { value: 'company', label: 'Registered Company' },
  { value: 'cooperative', label: 'Cooperative / Association' },
  { value: 'trust_estate', label: 'Trust / Family Estate' },
  { value: 'government', label: 'Government / Public Body' },
];

const ACQUISITION_OPTIONS: {
  value: NonNullable<PropertyRecord['acquisitionMethod']>;
  label: string;
}[] = [
  { value: 'purchase_sale', label: 'Purchase / Land Sale' },
  { value: 'inheritance_probate', label: 'Inheritance / Probate' },
  { value: 'gift_transfer', label: 'Gift / Family Transfer' },
  { value: 'subdivision_mutation', label: 'Subdivision / Mutation' },
  { value: 'government_grant', label: 'Government Grant / Lease' },
  { value: 'customary_occupation', label: 'Customary Occupation' },
  { value: 'other', label: 'Other' },
];

const ENCUMBRANCE_OPTIONS: {
  value: NonNullable<PropertyRecord['encumbranceStatus']>;
  label: string;
}[] = [
  { value: 'none_recorded', label: 'None Recorded' },
  { value: 'mortgage_charge', label: 'Mortgage / Bank Charge' },
  { value: 'caveat_lodged', label: 'Caveat Lodged' },
  { value: 'easement_wayleave', label: 'Easement / Road Wayleave' },
  { value: 'dispute_flagged', label: 'Boundary / Ownership Dispute Flagged' },
  { value: 'court_order', label: 'Court Order / Restraint' },
];

const VERIFICATION_OPTIONS: {
  value: NonNullable<PropertyRecord['verificationStatus']>;
  label: string;
}[] = [
  { value: 'unverified', label: 'Unverified Draft' },
  { value: 'documents_attached', label: 'Ownership Documents Attached' },
  { value: 'registry_search_pending', label: 'Registry Search Pending' },
  { value: 'registry_search_verified', label: 'Registry Search Confirmed' },
  { value: 'survey_reconciled', label: 'Survey & Title Reconciled' },
];

const DOC_CATEGORY_OPTIONS: { value: PropertyDocumentCategory; label: string }[] = [
  { value: 'certificate_of_title', label: 'Certificate of Title / Deed' },
  { value: 'sales_agreement', label: 'Sales / Purchase Agreement' },
  { value: 'land_registry_search', label: 'Land Registry Search Report' },
  { value: 'deed_plan', label: 'Deed Plan / Survey Print' },
  { value: 'mutation_form', label: 'Mutation / Subdivision Form' },
  { value: 'lc1_verification', label: 'LC1 / Local Council Endorsement' },
  { value: 'identity_registration', label: 'National ID (NIN) / Company Cert.' },
  { value: 'power_of_attorney', label: 'Power of Attorney' },
  { value: 'probate_letters', label: 'Probate / Letters of Administration' },
  { value: 'encumbrance_caveat', label: 'Mortgage / Caveat / Discharge Notice' },
  { value: 'tax_stamp_duty', label: 'Stamp Duty / Ground Rent Receipt' },
  { value: 'other', label: 'Other Supporting Evidence' },
];

const DOC_STATUS_OPTIONS: {
  value: PropertyDocumentVerificationStatus;
  label: string;
  indicator: OperationalStatus;
}[] = [
  { value: 'uploaded_unverified', label: 'Uploaded (Unverified)', indicator: 'draft' },
  { value: 'verified_by_surveyor', label: 'Verified by Surveyor', indicator: 'in_progress' },
  { value: 'registry_confirmed', label: 'Registry Confirmed', indicator: 'approved' },
  { value: 'expired_or_superseded', label: 'Expired / Superseded', indicator: 'overdue' },
];

const MAX_LOCAL_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per IndexedDB offline vault file

const INPUT_CLASS =
  'w-full h-8 px-2.5 text-[13px] text-ms-ink placeholder:text-ms-muted';

function labelFor<T extends string>(options: { value: T; label: string }[], value?: T): string {
  if (!value) return '—';
  return options.find((o) => o.value === value)?.label ?? value;
}

function verificationIndicator(
  status?: PropertyRecord['verificationStatus']
): { status: OperationalStatus; label: string } {
  switch (status) {
    case 'survey_reconciled':
      return { status: 'approved', label: 'Survey & Title Reconciled' };
    case 'registry_search_verified':
      return { status: 'active', label: 'Registry Search Confirmed' };
    case 'documents_attached':
      return { status: 'in_progress', label: 'Documents Attached' };
    case 'registry_search_pending':
      return { status: 'review', label: 'Registry Search Pending' };
    default:
      return { status: 'draft', label: 'Unverified Draft' };
  }
}

function encumbranceIndicator(
  status?: PropertyRecord['encumbranceStatus']
): { status: OperationalStatus; label: string } {
  switch (status) {
    case 'none_recorded':
      return { status: 'active', label: 'No Encumbrances Recorded' };
    case 'easement_wayleave':
      return { status: 'in_progress', label: 'Easement / Wayleave Noted' };
    case 'mortgage_charge':
      return { status: 'review', label: 'Mortgage / Charge' };
    case 'caveat_lodged':
    case 'dispute_flagged':
    case 'court_order':
      return { status: 'overdue', label: labelFor(ENCUMBRANCE_OPTIONS, status) };
    default:
      return { status: 'draft', label: 'Not Recorded' };
  }
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!window.crypto?.subtle) return 'unavailable';
  const digest = await window.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function formatBytes(bytes?: number): string {
  if (!bytes) return 'Metadata only';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface PropertyFormState {
  title: string;
  tenureType: PropertyRecord['tenureType'];
  titleInstrumentType: NonNullable<PropertyRecord['titleInstrumentType']>;
  landUseZoning: LandUseCategoryId;
  proposedLandUse: '' | LandUseCategoryId;
  localZoningCode: string;
  district: string;
  county: string;
  subcounty: string;
  parish: string;
  village: string;
  blockNumber: string;
  plotNumber: string;
  declaredAreaText: string;
  registryReference: string;
  volumeNumber: string;
  folioNumber: string;
  instrumentNumber: string;
  deedPlanReference: string;
  titleIssueDate: string;
  leaseTermYears: string;
  leaseExpiryDate: string;
  ownerClaimant: string;
  proprietorType: NonNullable<PropertyRecord['proprietorType']>;
  ownerIdOrRegNumber: string;
  ownerContactPhone: string;
  ownerContactEmail: string;
  ownerPostalAddress: string;
  coOwners: string;
  acquisitionMethod: NonNullable<PropertyRecord['acquisitionMethod']>;
  acquisitionDate: string;
  sellerOrPreviousOwner: string;
  purchasePriceAmount: string;
  purchasePriceCurrency: NonNullable<PropertyRecord['purchasePriceCurrency']>;
  salesAgreementReference: string;
  witnessOrAdvocateName: string;
  encumbranceStatus: NonNullable<PropertyRecord['encumbranceStatus']>;
  encumbranceDetails: string;
  verificationStatus: NonNullable<PropertyRecord['verificationStatus']>;
  lastRegistrySearchDate: string;
  notes: string;
}

function createEmptyFormState(): PropertyFormState {
  return {
    title: '',
    tenureType: 'mailo',
    titleInstrumentType: 'certificate_of_title',
    landUseZoning: 'residential',
    proposedLandUse: '',
    localZoningCode: '',
    district: 'Wakiso',
    county: 'Kyadondo',
    subcounty: '',
    parish: '',
    village: '',
    blockNumber: '',
    plotNumber: '',
    declaredAreaText: '',
    registryReference: '',
    volumeNumber: '',
    folioNumber: '',
    instrumentNumber: '',
    deedPlanReference: '',
    titleIssueDate: '',
    leaseTermYears: '',
    leaseExpiryDate: '',
    ownerClaimant: '',
    proprietorType: 'individual',
    ownerIdOrRegNumber: '',
    ownerContactPhone: '',
    ownerContactEmail: '',
    ownerPostalAddress: '',
    coOwners: '',
    acquisitionMethod: 'purchase_sale',
    acquisitionDate: '',
    sellerOrPreviousOwner: '',
    purchasePriceAmount: '',
    purchasePriceCurrency: 'UGX',
    salesAgreementReference: '',
    witnessOrAdvocateName: '',
    encumbranceStatus: 'none_recorded',
    encumbranceDetails: '',
    verificationStatus: 'unverified',
    lastRegistrySearchDate: '',
    notes: '',
  };
}

function propertyToFormState(prop: PropertyRecord): PropertyFormState {
  return {
    title: prop.title,
    tenureType: prop.tenureType,
    titleInstrumentType: prop.titleInstrumentType ?? 'certificate_of_title',
    landUseZoning: prop.landUseZoning ?? 'residential',
    proposedLandUse: prop.proposedLandUse ?? '',
    localZoningCode: prop.localZoningCode ?? '',
    district: prop.district,
    county: prop.county,
    subcounty: prop.subcounty === 'Unspecified' ? '' : prop.subcounty,
    parish: prop.parish === 'Unspecified' ? '' : prop.parish,
    village: prop.village === 'Unspecified' ? '' : prop.village,
    blockNumber: prop.blockNumber === '—' ? '' : prop.blockNumber,
    plotNumber: prop.plotNumber === '—' ? '' : prop.plotNumber,
    declaredAreaText: prop.declaredAreaText ?? '',
    registryReference: prop.registryReference,
    volumeNumber: prop.volumeNumber ?? '',
    folioNumber: prop.folioNumber ?? '',
    instrumentNumber: prop.instrumentNumber ?? '',
    deedPlanReference: prop.deedPlanReference ?? '',
    titleIssueDate: prop.titleIssueDate ?? '',
    leaseTermYears: prop.leaseTermYears ? String(prop.leaseTermYears) : '',
    leaseExpiryDate: prop.leaseExpiryDate ?? '',
    ownerClaimant: prop.ownerClaimant,
    proprietorType: prop.proprietorType ?? 'individual',
    ownerIdOrRegNumber: prop.ownerIdOrRegNumber ?? '',
    ownerContactPhone: prop.ownerContactPhone ?? '',
    ownerContactEmail: prop.ownerContactEmail ?? '',
    ownerPostalAddress: prop.ownerPostalAddress ?? '',
    coOwners: prop.coOwners ?? '',
    acquisitionMethod: prop.acquisitionMethod ?? 'purchase_sale',
    acquisitionDate: prop.acquisitionDate ?? '',
    sellerOrPreviousOwner: prop.sellerOrPreviousOwner ?? '',
    purchasePriceAmount:
      typeof prop.purchasePriceAmount === 'number' ? String(prop.purchasePriceAmount) : '',
    purchasePriceCurrency: prop.purchasePriceCurrency ?? 'UGX',
    salesAgreementReference: prop.salesAgreementReference ?? '',
    witnessOrAdvocateName: prop.witnessOrAdvocateName ?? '',
    encumbranceStatus: prop.encumbranceStatus ?? 'none_recorded',
    encumbranceDetails: prop.encumbranceDetails ?? '',
    verificationStatus: prop.verificationStatus ?? 'unverified',
    lastRegistrySearchDate: prop.lastRegistrySearchDate ?? '',
    notes: prop.notes,
  };
}

export const PropertiesWorkspace: React.FC<PropertiesWorkspaceProps> = ({
  workspaceId,
  properties,
  parcels,
  areaUnit,
  actorName = 'Surveyor',
  canManage,
  selectedPropertyId,
  onSelectProperty,
  onDirtyChange,
  onAddProperty,
  onUpdateProperty,
  onDeleteProperty,
  onOpenParcel,
}) => {
  const [selectedPropId, setSelectedPropId] = useState<string>(
    selectedPropertyId || properties[0]?.id || ''
  );
  const [detailTab, setDetailTab] = useState<'title' | 'ownership' | 'documents' | 'parcels'>(
    'title'
  );
  const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [form, setForm] = useState<PropertyFormState>(() => createEmptyFormState());

  useEffect(() => {
    if (selectedPropertyId && selectedPropertyId !== selectedPropId) {
      setSelectedPropId(selectedPropertyId);
      setFormMode('closed');
    }
  }, [selectedPropertyId]);

  useEffect(() => {
    if (selectedPropId) {
      onSelectProperty?.(selectedPropId);
    }
  }, [selectedPropId]);

  const [searchQuery, setSearchQuery] = useState('');
  const [tenureFilter, setTenureFilter] = useState<string>('all');
  const [landUseGroupFilter, setLandUseGroupFilter] = useState<string>('all');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'warning'; text: string } | null>(
    null
  );

  // Proof of Ownership Document upload state
  const [showDocForm, setShowDocForm] = useState(false);

  useEffect(() => {
    onDirtyChange?.(formMode !== 'closed' || showDocForm);
    return () => {
      onDirtyChange?.(false);
    };
  }, [formMode, showDocForm, onDirtyChange]);
  const [docCategory, setDocCategory] = useState<PropertyDocumentCategory>('certificate_of_title');
  const [docTitle, setDocTitle] = useState('');
  const [docRef, setDocRef] = useState('');
  const [docAuthority, setDocAuthority] = useState('');
  const [docIssueDate, setDocIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [docExpiryDate, setDocExpiryDate] = useState('');
  const [docStatus, setDocStatus] =
    useState<PropertyDocumentVerificationStatus>('uploaded_unverified');
  const [docNotes, setDocNotes] = useState('');
  const [docFileMeta, setDocFileMeta] = useState<{
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    sha256: string;
    dataUrl?: string;
    blobKey?: string;
    rawFile?: File;
  } | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    fileName?: string;
    mimeType?: string;
    url: string;
  } | null>(null);

  // Ownership Transfer & Mutation History form state
  const [showMutationForm, setShowMutationForm] = useState(false);
  const [mutDate, setMutDate] = useState(new Date().toISOString().slice(0, 10));
  const [mutType, setMutType] = useState<PropertyMutationEvent['eventType']>('sale_transfer');
  const [mutFrom, setMutFrom] = useState('');
  const [mutTo, setMutTo] = useState('');
  const [mutRef, setMutRef] = useState('');
  const [mutSummary, setMutSummary] = useState('');

  const filteredProperties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return properties.filter((prop) => {
      if (tenureFilter !== 'all' && prop.tenureType !== tenureFilter) return false;
      if (landUseGroupFilter !== 'all') {
        const cat = getLandUseCategory(prop.landUseZoning ?? 'residential');
        if (!cat || cat.groupId !== landUseGroupFilter) return false;
      }
      if (!q) return true;
      return (
        prop.title.toLowerCase().includes(q) ||
        prop.district.toLowerCase().includes(q) ||
        prop.county.toLowerCase().includes(q) ||
        prop.blockNumber.toLowerCase().includes(q) ||
        prop.plotNumber.toLowerCase().includes(q) ||
        prop.ownerClaimant.toLowerCase().includes(q) ||
        getLandUseLabel(prop.landUseZoning).toLowerCase().includes(q) ||
        (prop.localZoningCode ?? '').toLowerCase().includes(q) ||
        (prop.volumeNumber ?? '').toLowerCase().includes(q) ||
        (prop.instrumentNumber ?? '').toLowerCase().includes(q) ||
        (prop.salesAgreementReference ?? '').toLowerCase().includes(q)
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

  const openCreateForm = () => {
    setForm(createEmptyFormState());
    setFormMode('create');
    setNotice(null);
  };

  const openEditForm = (prop: PropertyRecord) => {
    setForm(propertyToFormState(prop));
    setFormMode('edit');
    setNotice(null);
  };

  const handleSaveProperty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !form.title.trim()) return;

    const existing = formMode === 'edit' ? selectedProp : null;
    const parsedPrice = form.purchasePriceAmount.trim()
      ? Number(form.purchasePriceAmount)
      : undefined;
    const parsedLeaseTerm = form.leaseTermYears.trim()
      ? Number(form.leaseTermYears)
      : undefined;

    const record: PropertyRecord = {
      id: existing ? existing.id : `prop-${Date.now().toString(36)}`,
      workspaceId,
      title: form.title.trim(),
      tenureType: form.tenureType,
      district: form.district.trim() || 'Unspecified',
      county: form.county.trim() || 'Unspecified',
      subcounty: form.subcounty.trim() || 'Unspecified',
      parish: form.parish.trim() || 'Unspecified',
      village: form.village.trim() || 'Unspecified',
      blockNumber: form.blockNumber.trim() || '—',
      plotNumber: form.plotNumber.trim() || '—',
      registryReference: form.registryReference.trim() || 'Unverified Draft Reference',
      ownerClaimant: form.ownerClaimant.trim() || 'Recorded Claimant (Unverified)',
      linkedParcelIds: existing ? existing.linkedParcelIds : [],
      notes: form.notes.trim(),
      updatedAtUtc: new Date().toISOString(),
      titleInstrumentType: form.titleInstrumentType,
      volumeNumber: form.volumeNumber.trim() || undefined,
      folioNumber: form.folioNumber.trim() || undefined,
      instrumentNumber: form.instrumentNumber.trim() || undefined,
      deedPlanReference: form.deedPlanReference.trim() || undefined,
      titleIssueDate: form.titleIssueDate || undefined,
      leaseTermYears:
        parsedLeaseTerm && Number.isFinite(parsedLeaseTerm) ? parsedLeaseTerm : undefined,
      leaseExpiryDate: form.leaseExpiryDate || undefined,
      landUseZoning: form.landUseZoning,
      proposedLandUse: form.proposedLandUse || undefined,
      localZoningCode: form.localZoningCode.trim() || undefined,
      declaredAreaText: form.declaredAreaText.trim() || undefined,
      proprietorType: form.proprietorType,
      ownerIdOrRegNumber: form.ownerIdOrRegNumber.trim() || undefined,
      ownerContactPhone: form.ownerContactPhone.trim() || undefined,
      ownerContactEmail: form.ownerContactEmail.trim() || undefined,
      ownerPostalAddress: form.ownerPostalAddress.trim() || undefined,
      coOwners: form.coOwners.trim() || undefined,
      acquisitionMethod: form.acquisitionMethod,
      acquisitionDate: form.acquisitionDate || undefined,
      sellerOrPreviousOwner: form.sellerOrPreviousOwner.trim() || undefined,
      purchasePriceAmount:
        parsedPrice && Number.isFinite(parsedPrice) ? parsedPrice : undefined,
      purchasePriceCurrency: form.purchasePriceCurrency,
      salesAgreementReference: form.salesAgreementReference.trim() || undefined,
      witnessOrAdvocateName: form.witnessOrAdvocateName.trim() || undefined,
      encumbranceStatus: form.encumbranceStatus,
      encumbranceDetails: form.encumbranceDetails.trim() || undefined,
      verificationStatus: form.verificationStatus,
      lastRegistrySearchDate: form.lastRegistrySearchDate || undefined,
      documents: existing?.documents ?? [],
    };

    if (existing) {
      onUpdateProperty(record);
      setNotice({ tone: 'success', text: `Updated full property dossier for "${record.title}".` });
    } else {
      onAddProperty(record);
      setSelectedPropId(record.id);
      setNotice({
        tone: 'success',
        text: `Registered "${record.title}". Attach Certificate of Title, Sales Agreement, and Registry Search documents in the Proof of Ownership tab.`,
      });
    }
    setFormMode('closed');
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

  const handleSelectDocumentFile: React.ChangeEventHandler<HTMLInputElement> = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const arrayBuf = await file.arrayBuffer();
      const sha256 = await computeSha256Hex(arrayBuf);
      if (file.size > MAX_LOCAL_FILE_BYTES) {
        setDocFileMeta({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSizeBytes: file.size,
          sha256,
        });
        setNotice({
          tone: 'warning',
          text: `"${file.name}" exceeds the 20 MB offline vault limit — its exact SHA-256 fingerprint and metadata were recorded without storing raw bytes.`,
        });
      } else {
        const blobKey = `prop-doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
        await putOfflineBlob({
          key: blobKey,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          sha256,
          blob: file,
          savedAtUtc: new Date().toISOString(),
        });
        // Keep lightweight dataUrl only for small files <= 400 KB; larger files load on-demand from IndexedDB
        let dataUrl: string | undefined;
        if (file.size <= 400 * 1024) {
          dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error('Failed to read file'));
            reader.readAsDataURL(file);
          });
        }
        setDocFileMeta({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSizeBytes: file.size,
          sha256,
          dataUrl,
          blobKey,
          rawFile: file,
        });
        setNotice(null);
      }
      if (!docTitle.trim()) {
        setDocTitle(file.name.replace(/\.[^.]+$/, ''));
      }
    } catch {
      setNotice({ tone: 'error', text: `Could not read "${file.name}".` });
    }
  };

  const handleAddDocument = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedProp || !docTitle.trim()) return;

    const newDoc: PropertyDocumentRecord = {
      id: `doc-${Date.now().toString(36)}`,
      category: docCategory,
      title: docTitle.trim(),
      referenceNumber: docRef.trim() || 'Not specified',
      issuingAuthority: docAuthority.trim() || 'Not specified',
      issueDate: docIssueDate || new Date().toISOString().slice(0, 10),
      expiryDate: docExpiryDate || undefined,
      verificationStatus: docStatus,
      notes: docNotes.trim(),
      fileName: docFileMeta?.fileName,
      mimeType: docFileMeta?.mimeType,
      fileSizeBytes: docFileMeta?.fileSizeBytes,
      sha256: docFileMeta?.sha256,
      dataUrl: docFileMeta?.dataUrl,
      blobKey: docFileMeta?.blobKey,
      uploadedBy: actorName,
      uploadedAtUtc: new Date().toISOString(),
    };

    const nextDocs = [newDoc, ...(selectedProp.documents ?? [])];
    const nextVerification =
      selectedProp.verificationStatus === 'unverified' || !selectedProp.verificationStatus
        ? 'documents_attached'
        : selectedProp.verificationStatus;

    onUpdateProperty({
      ...selectedProp,
      documents: nextDocs,
      verificationStatus: nextVerification,
      updatedAtUtc: new Date().toISOString(),
    });

    setShowDocForm(false);
    setDocTitle('');
    setDocRef('');
    setDocAuthority('');
    setDocExpiryDate('');
    setDocNotes('');
    setDocFileMeta(null);
    setNotice({
      tone: 'success',
      text: `Recorded "${newDoc.title}" in the Proof of Ownership vault for "${selectedProp.title}".`,
    });
  };

  const handleUpdateDocStatus = (
    docId: string,
    status: PropertyDocumentVerificationStatus
  ) => {
    if (!canManage || !selectedProp) return;
    onUpdateProperty({
      ...selectedProp,
      documents: (selectedProp.documents ?? []).map((d) =>
        d.id === docId ? { ...d, verificationStatus: status } : d
      ),
      updatedAtUtc: new Date().toISOString(),
    });
  };

  const handleDeleteDocument = (docId: string) => {
    if (!canManage || !selectedProp) return;
    const target = (selectedProp.documents ?? []).find((d) => d.id === docId);
    if (target?.blobKey) {
      deleteOfflineBlob(target.blobKey).catch(() => {});
    }
    onUpdateProperty({
      ...selectedProp,
      documents: (selectedProp.documents ?? []).filter((d) => d.id !== docId),
      updatedAtUtc: new Date().toISOString(),
    });
  };

  const resolveDocumentUrl = async (doc: PropertyDocumentRecord): Promise<string | null> => {
    if (doc.dataUrl) return doc.dataUrl;
    if (doc.blobKey) {
      const rec = await getOfflineBlob(doc.blobKey);
      if (rec?.blob) return URL.createObjectURL(rec.blob);
    }
    return null;
  };

  const handleDownloadDocument = async (doc: PropertyDocumentRecord) => {
    const url = await resolveDocumentUrl(doc);
    if (!url) {
      setNotice({
        tone: 'warning',
        text: `No binary payload stored locally for "${doc.title}" (metadata & SHA-256 record only).`,
      });
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName || `${doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.bin`;
    a.click();
    if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handlePreviewDocument = async (doc: PropertyDocumentRecord) => {
    const url = await resolveDocumentUrl(doc);
    if (!url) {
      setNotice({
        tone: 'warning',
        text: `No local preview binary available for "${doc.title}".`,
      });
      return;
    }
    setPreviewDoc({
      title: doc.title,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      url,
    });
  };

  const handleAddMutationEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !selectedProp || !mutSummary.trim()) return;
    const evt: PropertyMutationEvent = {
      id: `mut-${Date.now().toString(36)}`,
      date: mutDate || new Date().toISOString().slice(0, 10),
      eventType: mutType,
      fromParty: mutFrom.trim(),
      toParty: mutTo.trim(),
      instrumentNumber: mutRef.trim() || 'Not specified',
      notes: mutSummary.trim(),
    };
    onUpdateProperty({
      ...selectedProp,
      mutationHistory: [evt, ...(selectedProp.mutationHistory ?? [])],
      updatedAtUtc: new Date().toISOString(),
    });
    setMutFrom('');
    setMutTo('');
    setMutRef('');
    setMutSummary('');
    setShowMutationForm(false);
    setNotice({ tone: 'success', text: `Recorded mutation timeline event on "${selectedProp.title}".` });
  };

  const handleExportPropertyDossier = (prop: PropertyRecord) => {
    const linkedParcels = prop.linkedParcelIds
      .map((pid) => parcelMap.get(pid))
      .filter((p): p is LocalParcelRecord => Boolean(p))
      .map((p) => ({
        parcelId: p.revision.parcelId,
        revisionId: p.revision.revisionId,
        alias: p.revision.alias,
        netM2: p.revision.metrics.netM2,
        outerM: p.revision.metrics.outerM,
      }));

    const payload = {
      schema: 'markstone-property-dossier-v1',
      exportedAtUtc: new Date().toISOString(),
      disclaimer:
        'Administrative survey and property evidence dossier. Does not independently establish statutory title without official land registry verification.',
      property: {
        ...prop,
        documents: (prop.documents ?? []).map(({ dataUrl: _omitBytes, ...meta }) => ({
          ...meta,
          embeddedFileAttached: Boolean(_omitBytes),
        })),
      },
      linkedMeasuredParcels: linkedParcels,
      combinedMeasuredNetAreaM2: computeLinkedAreaM2(prop),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${prop.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-property-dossier.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const docs = selectedProp?.documents ?? [];
  const hasTitleDoc = docs.some((d) => d.category === 'certificate_of_title');
  const hasSalesDoc = docs.some((d) => d.category === 'sales_agreement');
  const hasSearchDoc = docs.some((d) => d.category === 'land_registry_search');
  const hasLinkedSurvey = (selectedProp?.linkedParcelIds.length ?? 0) > 0;

  return (
    <div className="space-y-2.5">
      <PageHeader
        title="Properties, Titles & Proof of Ownership"
        description="Complete land holding dossiers: administrative jurisdiction, Certificate of Title & Volume/Folio particulars, Sales Agreements, proprietor records, encumbrances, and SHA-256 verified ownership evidence."
        actions={
          <Button
            variant="primary"
            size="sm"
            disabled={!canManage}
            onClick={() => openCreateForm()}
          >
            <Plus className="w-3.5 h-3.5" />
            New Property Dossier
          </Button>
        }
      />

      {/* Explicit Legal Disclaimer */}
      <NoticeBanner tone="warning">
        <strong className="font-semibold">Unverified Claim &amp; Indicative Measurement Notice:</strong>{' '}
        Title numbers, sales agreements, proprietor details, and uploaded documents recorded here
        serve as structured survey and conveyance evidence only. Neither an uploaded document nor a
        GNSS/satellite polygon establishes statutory title without official land registry verification.
      </NoticeBanner>

      {notice && (
        <NoticeBanner tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      )}

      {/* COMPREHENSIVE CREATE / EDIT PROPERTY DOSSIER MODAL (NEVER STACKED ON PAGE) */}
      <Dialog
        open={formMode !== 'closed'}
        onClose={() => setFormMode('closed')}
        size="2xl"
        title={
          formMode === 'edit'
            ? `Edit Property Dossier — ${selectedProp?.title ?? ''}`
            : 'Register Complete Land Property Dossier'
        }
        description="Capture jurisdiction, land title register numbers, proprietor & sales agreement particulars, and encumbrances."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setFormMode('closed')}>
              Cancel
            </Button>
            <Button type="submit" form="property-dossier-form" variant="primary" size="sm">
              {formMode === 'edit' ? 'Save Changes' : 'Save Property Dossier'}
            </Button>
          </>
        }
      >
        <form
          id="property-dossier-form"
          onSubmit={handleSaveProperty}
          className="text-[13px]"
        >
          <div className="p-5 space-y-5">
            {/* Section 1: Jurisdiction & Parcel Location */}
            <section className="space-y-2.5">
              <h3 className="font-display text-[13px] font-semibold text-ms-ink pb-1">
                1. Administrative Jurisdiction &amp; Parcel Identification
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs font-medium text-ms-ink">Property Holding Title *</span>
                  <input
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="e.g., Kyadondo Block 220 Plot 418 Estate"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Existing Land Use / Zoning</span>
                  <select
                    value={form.landUseZoning}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        landUseZoning: e.target.value as LandUseCategoryId,
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    {LAND_USE_GROUPS.map((group) => (
                      <optgroup key={group.id} label={`${group.label} (${group.codeRange})`}>
                        {group.categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.catalogueCode} · {cat.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs font-medium text-ms-ink">
                    Proposed / Planned Land Use (Optional)
                  </span>
                  <select
                    value={form.proposedLandUse}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        proposedLandUse: e.target.value as '' | LandUseCategoryId,
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="">Same as existing / Not specified</option>
                    {LAND_USE_GROUPS.map((group) => (
                      <optgroup key={group.id} label={`${group.label} (${group.codeRange})`}>
                        {group.categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.catalogueCode} · {cat.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Local Zoning Code</span>
                  <input
                    value={form.localZoningCode}
                    onChange={(e) => setForm({ ...form, localZoningCode: e.target.value })}
                    placeholder="e.g., R2, C1, AG1, KCCA-LU03"
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">District</span>
                  <input
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">County / Municipality</span>
                  <input
                    value={form.county}
                    onChange={(e) => setForm({ ...form, county: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Subcounty / Division</span>
                  <input
                    value={form.subcounty}
                    onChange={(e) => setForm({ ...form, subcounty: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Parish / Ward</span>
                  <input
                    value={form.parish}
                    onChange={(e) => setForm({ ...form, parish: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Village / Cell</span>
                  <input
                    value={form.village}
                    onChange={(e) => setForm({ ...form, village: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Declared Area (per Title/Deed)</span>
                  <input
                    value={form.declaredAreaText}
                    onChange={(e) => setForm({ ...form, declaredAreaText: e.target.value })}
                    placeholder="e.g., 1.25 ha / 3.09 acres"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Block Number</span>
                  <input
                    value={form.blockNumber}
                    onChange={(e) => setForm({ ...form, blockNumber: e.target.value })}
                    placeholder="e.g., Block 214"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Plot Number(s)</span>
                  <input
                    value={form.plotNumber}
                    onChange={(e) => setForm({ ...form, plotNumber: e.target.value })}
                    placeholder="e.g., Plot 1184"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
              </div>
            </section>

            {/* Section 2: Land Title & Registry Instrument Particulars */}
            <section className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-ms-ink pb-1.5 border-b border-ms-border">
                2. Land Title, Volume / Folio &amp; Registry Instrument
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Tenure Regime</span>
                  <select
                    value={form.tenureType}
                    onChange={(e) =>
                      setForm({ ...form, tenureType: e.target.value as PropertyRecord['tenureType'] })
                    }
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
                  <span className="text-xs font-medium text-ms-ink">Title / Instrument Type</span>
                  <select
                    value={form.titleInstrumentType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        titleInstrumentType: e.target.value as NonNullable<
                          PropertyRecord['titleInstrumentType']
                        >,
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    {TITLE_INSTRUMENT_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Registry Reference / File No.</span>
                  <input
                    value={form.registryReference}
                    onChange={(e) => setForm({ ...form, registryReference: e.target.value })}
                    placeholder="e.g., FRV / LRV / MZO File Ref"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Volume Number (FRV / LRV / Mailo)</span>
                  <input
                    value={form.volumeNumber}
                    onChange={(e) => setForm({ ...form, volumeNumber: e.target.value })}
                    placeholder="e.g., FRV 1420 / Mailo Vol. 214"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Folio Number</span>
                  <input
                    value={form.folioNumber}
                    onChange={(e) => setForm({ ...form, folioNumber: e.target.value })}
                    placeholder="e.g., Folio 18"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Instrument / Transfer No.</span>
                  <input
                    value={form.instrumentNumber}
                    onChange={(e) => setForm({ ...form, instrumentNumber: e.target.value })}
                    placeholder="e.g., WAK-0049218"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Deed Plan / Print Reference</span>
                  <input
                    value={form.deedPlanReference}
                    onChange={(e) => setForm({ ...form, deedPlanReference: e.target.value })}
                    placeholder="e.g., DP-WAK-214-1184"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Title Issue Date</span>
                  <input
                    type="date"
                    value={form.titleIssueDate}
                    onChange={(e) => setForm({ ...form, titleIssueDate: e.target.value })}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Last Registry Search Date</span>
                  <input
                    type="date"
                    value={form.lastRegistrySearchDate}
                    onChange={(e) => setForm({ ...form, lastRegistrySearchDate: e.target.value })}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                {form.tenureType === 'leasehold' && (
                  <>
                    <label className="space-y-1">
                      <span className="text-xs font-medium text-ms-ink">Lease Term (Years)</span>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={form.leaseTermYears}
                        onChange={(e) => setForm({ ...form, leaseTermYears: e.target.value })}
                        placeholder="e.g., 49 or 99"
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-xs font-medium text-ms-ink">Lease Expiry Date</span>
                      <input
                        type="date"
                        value={form.leaseExpiryDate}
                        onChange={(e) => setForm({ ...form, leaseExpiryDate: e.target.value })}
                        className={`${INPUT_CLASS} font-mono`}
                      />
                    </label>
                  </>
                )}
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Verification Posture</span>
                  <select
                    value={form.verificationStatus}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        verificationStatus: e.target.value as NonNullable<
                          PropertyRecord['verificationStatus']
                        >,
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    {VERIFICATION_OPTIONS.map((v) => (
                      <option key={v.value} value={v.value}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            {/* Section 3: Registered Proprietor & Sales Agreement / Conveyance */}
            <section className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-ms-ink pb-1.5 border-b border-ms-border">
                3. Registered Proprietor, Acquisition &amp; Sales Agreement Details
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">
                    Registered Proprietor / Claimant *
                  </span>
                  <input
                    required
                    value={form.ownerClaimant}
                    onChange={(e) => setForm({ ...form, ownerClaimant: e.target.value })}
                    placeholder="Full legal name or company name"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Proprietor Category</span>
                  <select
                    value={form.proprietorType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        proprietorType: e.target.value as NonNullable<
                          PropertyRecord['proprietorType']
                        >,
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    {PROPRIETOR_TYPE_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">
                    National ID (NIN) / Company Reg. No.
                  </span>
                  <input
                    value={form.ownerIdOrRegNumber}
                    onChange={(e) => setForm({ ...form, ownerIdOrRegNumber: e.target.value })}
                    placeholder="e.g., CM90012345 / REG-800200..."
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Owner Phone</span>
                  <input
                    value={form.ownerContactPhone}
                    onChange={(e) => setForm({ ...form, ownerContactPhone: e.target.value })}
                    placeholder="+256 700 000 000"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Owner Email</span>
                  <input
                    type="email"
                    value={form.ownerContactEmail}
                    onChange={(e) => setForm({ ...form, ownerContactEmail: e.target.value })}
                    placeholder="owner@example.org"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Postal / Physical Address</span>
                  <input
                    value={form.ownerPostalAddress}
                    onChange={(e) => setForm({ ...form, ownerPostalAddress: e.target.value })}
                    placeholder="P.O. Box / Street address"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1 md:col-span-3">
                  <span className="text-xs font-medium text-ms-ink">
                    Co-Owners / Joint Proprietors / Beneficiaries
                  </span>
                  <input
                    value={form.coOwners}
                    onChange={(e) => setForm({ ...form, coOwners: e.target.value })}
                    placeholder="List joint owners, shareholding split, or spouse consent remarks"
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Acquisition Method</span>
                  <select
                    value={form.acquisitionMethod}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        acquisitionMethod: e.target.value as NonNullable<
                          PropertyRecord['acquisitionMethod']
                        >,
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    {ACQUISITION_OPTIONS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Acquisition / Agreement Date</span>
                  <input
                    type="date"
                    value={form.acquisitionDate}
                    onChange={(e) => setForm({ ...form, acquisitionDate: e.target.value })}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Sales Agreement Reference</span>
                  <input
                    value={form.salesAgreementReference}
                    onChange={(e) => setForm({ ...form, salesAgreementReference: e.target.value })}
                    placeholder="e.g., SPA-2026-0412"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Seller / Previous Owner</span>
                  <input
                    value={form.sellerOrPreviousOwner}
                    onChange={(e) => setForm({ ...form, sellerOrPreviousOwner: e.target.value })}
                    placeholder="Name of vendor / previous title holder"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">
                    Declared Purchase Price / Consideration
                  </span>
                  <div className="flex gap-2">
                    <select
                      aria-label="Purchase price currency"
                      value={form.purchasePriceCurrency}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          purchasePriceCurrency: e.target.value as NonNullable<
                            PropertyRecord['purchasePriceCurrency']
                          >,
                        })
                      }
                      className="h-9 w-24 px-2 border border-ms-border bg-ms-surface text-xs font-mono text-ms-ink"
                    >
                      <option value="UGX">UGX</option>
                      <option value="USD">USD</option>
                      <option value="KES">KES</option>
                      <option value="TZS">TZS</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      value={form.purchasePriceAmount}
                      onChange={(e) => setForm({ ...form, purchasePriceAmount: e.target.value })}
                      placeholder="Amount"
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">
                    Conveyancing Advocate / LC1 Witness
                  </span>
                  <input
                    value={form.witnessOrAdvocateName}
                    onChange={(e) => setForm({ ...form, witnessOrAdvocateName: e.target.value })}
                    placeholder="Law firm, advocate, or local council witness"
                    className={INPUT_CLASS}
                  />
                </label>
              </div>
            </section>

            {/* Section 4: Encumbrances & Notes */}
            <section className="space-y-3">
              <h3 className="font-display text-sm font-semibold text-ms-ink pb-1.5 border-b border-ms-border">
                4. Encumbrances, Caveats &amp; Surveyor Remarks
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ms-ink">Encumbrance Status</span>
                  <select
                    value={form.encumbranceStatus}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        encumbranceStatus: e.target.value as NonNullable<
                          PropertyRecord['encumbranceStatus']
                        >,
                      })
                    }
                    className={INPUT_CLASS}
                  >
                    {ENCUMBRANCE_OPTIONS.map((enc) => (
                      <option key={enc.value} value={enc.value}>
                        {enc.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="text-xs font-medium text-ms-ink">
                    Encumbrance / Mortgage / Wayleave Details
                  </span>
                  <input
                    value={form.encumbranceDetails}
                    onChange={(e) => setForm({ ...form, encumbranceDetails: e.target.value })}
                    placeholder="Record lender charge, caveat instrument, access road reserve, or dispute notes"
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="space-y-1 md:col-span-3">
                  <span className="text-xs font-medium text-ms-ink">General Property &amp; Survey Notes</span>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    placeholder="Field monument observations, neighbouring boundary confirmations, or title mutation notes…"
                    className="w-full px-3 py-2 border border-ms-border bg-ms-surface text-[13px] text-ms-ink placeholder:text-ms-muted"
                  />
                </label>
              </div>
            </section>
          </div>
        </form>
      </Dialog>

      {/* SPLIT VIEW: PROPERTY REGISTER LIST + FULL PROPERTY DOSSIER INSPECTOR */}
      <div className="grid grid-cols-1 lg:grid-cols-[296px_minmax(0,1fr)] gap-2.5">
        {/* Left Register Column */}
        <div className="bg-ms-surface overflow-hidden flex flex-col">
          <div className="px-3 py-2 bg-ms-surface-secondary text-[13px] font-semibold text-ms-ink flex items-center justify-between">
            <span className="font-display">
              Property Register ({filteredProperties.length}
              {filteredProperties.length !== properties.length ? ` of ${properties.length}` : ''})
            </span>
            <Building className="w-3.5 h-3.5 text-ms-link" />
          </div>

          <div className="p-2 bg-ms-surface-secondary/50 flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3 h-3 text-ms-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Filter registered properties"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, Vol/Folio…"
                className="w-full h-7 pl-7 pr-2 text-[12px] bg-ms-surface! text-ms-ink placeholder:text-ms-muted"
              />
            </div>
            <select
              aria-label="Filter by tenure regime"
              value={tenureFilter}
              onChange={(e) => setTenureFilter(e.target.value)}
              className="h-7 px-1.5 text-[12px] bg-ms-surface! text-ms-ink"
            >
              <option value="all">All tenure</option>
              {TENURE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div className="px-2 pb-2 bg-ms-surface-secondary/50">
            <select
              aria-label="Filter by land use category group"
              value={landUseGroupFilter}
              onChange={(e) => setLandUseGroupFilter(e.target.value)}
              className="w-full h-7 px-2 text-[12px] bg-ms-surface! text-ms-ink"
            >
              <option value="all">All land use categories (38)</option>
              {LAND_USE_GROUPS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label} ({g.codeRange})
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
                    ? 'Register a property dossier to capture land titles, sales agreements, and linked parcels.'
                    : 'Adjust your search query or tenure filter to view registered properties.'
                }
              />
            ) : (
              filteredProperties.map((prop) => {
                const isSel = selectedProp?.id === prop.id;
                const totalM2 = computeLinkedAreaM2(prop);
                const docCount = prop.documents?.length ?? 0;
                const vMeta = verificationIndicator(prop.verificationStatus);
                return (
                  <button
                    key={prop.id}
                    type="button"
                    onClick={() => setSelectedPropId(prop.id)}
                    className={`w-full text-left px-3 py-2 space-y-1 transition-colors ${
                      isSel ? 'bg-ms-brand-subtle' : 'hover:bg-ms-surface-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="font-semibold text-ms-ink truncate">{prop.title}</span>
                      <span className="font-mono text-[12px] tabular-nums font-semibold text-ms-link shrink-0">
                        {formatArea(totalM2, areaUnit)}
                      </span>
                    </div>
                    <div className="text-[12px] text-ms-secondary truncate">
                      {prop.district} · {prop.blockNumber} / {prop.plotNumber} ·{' '}
                      {getLandUseShortLabel(prop.landUseZoning)}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <StatusIndicator status={vMeta.status} label={vMeta.label} />
                      <span className="font-mono text-[11px] text-ms-muted">
                        {docCount} doc{docCount === 1 ? '' : 's'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detailed Property Dossier Inspector */}
        <div className="bg-ms-surface overflow-hidden flex flex-col text-[13px]">
          {!selectedProp ? (
            <EmptyState
              title="No property selected"
              description="Select a property dossier on the left to inspect title details, owner/sales records, proof-of-ownership documents, and linked parcels."
            />
          ) : (
            <>
              {/* Dossier Summary Header */}
              <div className="p-3.5 bg-ms-surface-secondary/70 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-[16px] font-bold text-ms-ink">
                        {selectedProp.title}
                      </h2>
                      <StatusIndicator
                        status={verificationIndicator(selectedProp.verificationStatus).status}
                        label={verificationIndicator(selectedProp.verificationStatus).label}
                      />
                    </div>
                    <div className="text-[12px] text-ms-secondary">
                      Proprietor:{' '}
                      <strong className="text-ms-ink font-medium">
                        {selectedProp.ownerClaimant}
                      </strong>{' '}
                      · Tenure:{' '}
                      <span className="capitalize font-medium text-ms-ink">
                        {selectedProp.tenureType}
                      </span>{' '}
                      · Instrument:{' '}
                      <code className="font-mono text-ms-ink">
                        {selectedProp.instrumentNumber || selectedProp.registryReference}
                      </code>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {canManage && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditForm(selectedProp)}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleExportPropertyDossier(selectedProp)}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export
                    </Button>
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

                {/* Compact Evidence & Measurement Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-[12px]">
                  <div className="bg-ms-surface px-2.5 py-1.5">
                    <div className="text-[11px] text-ms-muted">Measured WGS84 Area</div>
                    <div className="font-mono font-semibold text-[13px] tabular-nums text-ms-link mt-0.5">
                      {formatArea(computeLinkedAreaM2(selectedProp), areaUnit)}
                    </div>
                  </div>
                  <div className="bg-ms-surface px-2.5 py-1.5">
                    <div className="text-[11px] text-ms-muted">Declared Title Area</div>
                    <div className="font-medium text-ms-ink mt-0.5 truncate">
                      {selectedProp.declaredAreaText || 'Not specified'}
                    </div>
                  </div>
                  <div className="bg-ms-surface px-2.5 py-1.5">
                    <div className="text-[11px] text-ms-muted">Proof of Ownership</div>
                    <div className="font-mono font-semibold text-ms-ink mt-0.5">
                      {docs.length} document{docs.length === 1 ? '' : 's'} attached
                    </div>
                  </div>
                  <div className="bg-ms-surface px-2.5 py-1.5">
                    <div className="text-[11px] text-ms-muted">Encumbrance Posture</div>
                    <div className="mt-0.5">
                      <StatusIndicator
                        status={encumbranceIndicator(selectedProp.encumbranceStatus).status}
                        label={encumbranceIndicator(selectedProp.encumbranceStatus).label}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Dossier Sub-Tabs */}
              <div className="px-3.5 py-2 bg-ms-surface flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-0.5 p-0.5 bg-ms-surface-secondary">
                  {(
                    [
                      { id: 'title', label: 'Title & Jurisdiction', icon: ShieldCheck },
                      { id: 'ownership', label: 'Owner & Sales', icon: FileText },
                      {
                        id: 'documents',
                        label: `Ownership Vault (${docs.length})`,
                        icon: FileCheck2,
                      },
                      {
                        id: 'parcels',
                        label: `Linked Parcels (${selectedProp.linkedParcelIds.length})`,
                        icon: Link2,
                      },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDetailTab(t.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors ${
                          detailTab === t.id
                            ? 'bg-ms-brand text-ms-brand-fg font-semibold'
                            : 'text-ms-secondary hover:bg-ms-surface-hover hover:text-ms-ink'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SUB-TAB 1: TITLE & JURISDICTION */}
              {detailTab === 'title' && (
                <div className="p-3.5 space-y-3.5">
                  {(() => {
                    const disc = evaluateDeclaredAreaDiscrepancy(
                      selectedProp.declaredAreaText,
                      computeLinkedAreaM2(selectedProp)
                    );
                    if (!disc.parsedDeclaredM2 || disc.measuredM2 <= 0) return null;
                    const diffText =
                      disc.diffM2 !== null && disc.variancePct !== null
                        ? `Declared ${formatArea(disc.parsedDeclaredM2, areaUnit)} vs measured ${formatArea(disc.measuredM2, areaUnit)} (Δ ${disc.diffM2 >= 0 ? '+' : ''}${disc.diffM2.toFixed(1)} m², ${disc.variancePct.toFixed(2)}% variance).`
                        : '';
                    return (
                      <div
                        className={`p-2.5 text-xs flex items-start gap-2 ${
                          disc.status === 'material_discrepancy'
                            ? 'bg-ms-error-subtle text-ms-error'
                            : disc.status === 'minor_variance'
                              ? 'bg-ms-warning-subtle text-ms-warning'
                              : 'bg-ms-success-subtle text-ms-success'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="font-semibold">
                            Title vs. Measured Survey Reconciliation ({disc.status.replace('_', ' ').toUpperCase()})
                          </div>
                          <div>{diffText}</div>
                        </div>
                      </div>
                    );
                  })()}
                  <section className="space-y-2">
                    <h3 className="font-display text-[13px] font-semibold text-ms-ink">
                      Land Title &amp; Registry Register Particulars
                    </h3>
                    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-ms-surface-secondary p-3 text-xs">
                      <div>
                        <dt className="text-ms-muted">Title / Instrument Type</dt>
                        <dd className="font-medium text-ms-ink mt-0.5">
                          {labelFor(TITLE_INSTRUMENT_OPTIONS, selectedProp.titleInstrumentType)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Volume Number</dt>
                        <dd className="font-mono font-medium text-ms-ink mt-0.5">
                          {selectedProp.volumeNumber || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Folio Number</dt>
                        <dd className="font-mono font-medium text-ms-ink mt-0.5">
                          {selectedProp.folioNumber || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Instrument / Transfer No.</dt>
                        <dd className="font-mono font-medium text-ms-ink mt-0.5">
                          {selectedProp.instrumentNumber || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Deed Plan Reference</dt>
                        <dd className="font-mono font-medium text-ms-ink mt-0.5">
                          {selectedProp.deedPlanReference || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Registry File Reference</dt>
                        <dd className="font-mono font-medium text-ms-ink mt-0.5">
                          {selectedProp.registryReference}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Title Issue Date</dt>
                        <dd className="font-mono tabular-nums text-ms-ink mt-0.5">
                          {selectedProp.titleIssueDate || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Last Registry Search</dt>
                        <dd className="font-mono tabular-nums text-ms-ink mt-0.5">
                          {selectedProp.lastRegistrySearchDate || 'Not yet recorded'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Existing Land Use / Zoning</dt>
                        <dd className="font-medium text-ms-ink mt-0.5">
                          {getLandUseLabel(selectedProp.landUseZoning)}
                          {selectedProp.localZoningCode ? ` (${selectedProp.localZoningCode})` : ''}
                        </dd>
                      </div>
                      {selectedProp.proposedLandUse && (
                        <div>
                          <dt className="text-ms-muted">Proposed Land Use</dt>
                          <dd className="font-medium text-ms-ink mt-0.5">
                            {getLandUseLabel(selectedProp.proposedLandUse)}
                          </dd>
                        </div>
                      )}
                      {selectedProp.tenureType === 'leasehold' && (
                        <>
                          <div>
                            <dt className="text-ms-muted">Lease Term</dt>
                            <dd className="font-mono text-ms-ink mt-0.5">
                              {selectedProp.leaseTermYears
                                ? `${selectedProp.leaseTermYears} years`
                                : '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-ms-muted">Lease Expiry</dt>
                            <dd className="font-mono text-ms-ink mt-0.5">
                              {selectedProp.leaseExpiryDate || '—'}
                            </dd>
                          </div>
                        </>
                      )}
                    </dl>
                  </section>

                  <section className="space-y-2.5">
                    <h3 className="font-display text-sm font-semibold text-ms-ink">
                      Administrative Location Hierarchy
                    </h3>
                    <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 bg-ms-surface-secondary border border-ms-border p-4 text-xs">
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
                  </section>

                  <section className="space-y-2">
                    <h3 className="font-display text-sm font-semibold text-ms-ink">
                      Encumbrances, Easements &amp; Field Notes
                    </h3>
                    <div className="p-4 border border-ms-border bg-ms-surface-secondary/50 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ms-ink">Encumbrance Status</span>
                        <StatusIndicator
                          status={encumbranceIndicator(selectedProp.encumbranceStatus).status}
                          label={encumbranceIndicator(selectedProp.encumbranceStatus).label}
                        />
                      </div>
                      {selectedProp.encumbranceDetails && (
                        <p className="text-ms-secondary">{selectedProp.encumbranceDetails}</p>
                      )}
                      {selectedProp.notes && (
                        <p className="text-ms-secondary pt-2 border-t border-ms-border">
                          {selectedProp.notes}
                        </p>
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* SUB-TAB 2: REGISTERED PROPRIETOR & SALES AGREEMENT / CONVEYANCE */}
              {detailTab === 'ownership' && (
                <div className="p-3.5 space-y-3.5">
                  <section className="space-y-2">
                    <h3 className="font-display text-[13px] font-semibold text-ms-ink">
                      Registered Proprietor / Claimant Record
                    </h3>
                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-ms-surface-secondary p-3 text-xs">
                      <div>
                        <dt className="text-ms-muted">Proprietor / Claimant</dt>
                        <dd className="font-semibold text-ms-ink mt-0.5">
                          {selectedProp.ownerClaimant}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Proprietor Category</dt>
                        <dd className="font-medium text-ms-ink mt-0.5">
                          {labelFor(PROPRIETOR_TYPE_OPTIONS, selectedProp.proprietorType)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">National ID (NIN) / Reg. No.</dt>
                        <dd className="font-mono font-medium text-ms-ink mt-0.5">
                          {selectedProp.ownerIdOrRegNumber || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Contact Phone</dt>
                        <dd className="font-mono text-ms-ink mt-0.5">
                          {selectedProp.ownerContactPhone || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Contact Email</dt>
                        <dd className="text-ms-ink mt-0.5">
                          {selectedProp.ownerContactEmail || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Postal / Physical Address</dt>
                        <dd className="text-ms-ink mt-0.5">
                          {selectedProp.ownerPostalAddress || '—'}
                        </dd>
                      </div>
                      <div className="sm:col-span-3 pt-1.5">
                        <dt className="text-ms-muted">Co-Owners / Joint Proprietors</dt>
                        <dd className="text-ms-ink mt-0.5">
                          {selectedProp.coOwners || 'None recorded'}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <section className="space-y-2">
                    <h3 className="font-display text-[13px] font-semibold text-ms-ink">
                      Acquisition &amp; Sales Agreement Particulars
                    </h3>
                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-ms-surface-secondary p-3 text-xs">
                      <div>
                        <dt className="text-ms-muted">Acquisition Method</dt>
                        <dd className="font-medium text-ms-ink mt-0.5">
                          {labelFor(ACQUISITION_OPTIONS, selectedProp.acquisitionMethod)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Acquisition / Agreement Date</dt>
                        <dd className="font-mono tabular-nums text-ms-ink mt-0.5">
                          {selectedProp.acquisitionDate || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Sales Agreement Ref.</dt>
                        <dd className="font-mono font-medium text-ms-ink mt-0.5">
                          {selectedProp.salesAgreementReference || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Seller / Previous Owner</dt>
                        <dd className="font-medium text-ms-ink mt-0.5">
                          {selectedProp.sellerOrPreviousOwner || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Declared Consideration</dt>
                        <dd className="font-mono font-semibold tabular-nums text-ms-link mt-0.5">
                          {typeof selectedProp.purchasePriceAmount === 'number'
                            ? `${selectedProp.purchasePriceCurrency ?? 'UGX'} ${selectedProp.purchasePriceAmount.toLocaleString()}`
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ms-muted">Advocate / LC1 Witness</dt>
                        <dd className="text-ms-ink mt-0.5">
                          {selectedProp.witnessOrAdvocateName || '—'}
                        </dd>
                      </div>
                    </dl>
                  </section>

                  {/* Ownership Transfer & Mutation History Timeline */}
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-[13px] font-semibold text-ms-ink flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-ms-link" />
                        Ownership Transfer &amp; Mutation Timeline ({(selectedProp.mutationHistory ?? []).length})
                      </h3>
                      {canManage && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setShowMutationForm(true)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Record Mutation / Transfer
                        </Button>
                      )}
                    </div>

                    <Dialog
                      open={showMutationForm}
                      onClose={() => setShowMutationForm(false)}
                      size="lg"
                      title="Record Mutation / Ownership Transfer Event"
                      description={`Log a chain-of-title mutation, subdivision, caveat, mortgage, or registry search for ${selectedProp.title}.`}
                      footer={
                        <>
                          <Button variant="secondary" size="sm" onClick={() => setShowMutationForm(false)}>
                            Cancel
                          </Button>
                          <Button type="submit" form="property-mutation-form" variant="primary" size="sm">
                            Save Event
                          </Button>
                        </>
                      }
                    >
                      <form
                        id="property-mutation-form"
                        onSubmit={handleAddMutationEvent}
                        className="p-5 space-y-3.5 text-xs"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-ms-secondary">Date</span>
                            <input
                              type="date"
                              value={mutDate}
                              onChange={(e) => setMutDate(e.target.value)}
                              className={`${INPUT_CLASS} font-mono`}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-ms-secondary">Event Type</span>
                            <select
                              value={mutType}
                              onChange={(e) =>
                                setMutType(e.target.value as PropertyMutationEvent['eventType'])
                              }
                              className={INPUT_CLASS}
                            >
                              <option value="transfer">Ownership Transfer</option>
                              <option value="subdivision">Subdivision / Mutation</option>
                              <option value="caveat">Caveat Lodged</option>
                              <option value="mortgage">Mortgage / Charge</option>
                              <option value="discharge">Discharge / Release</option>
                              <option value="registry_search">Official Registry Search</option>
                              <option value="survey_reconciliation">Survey Reconciliation</option>
                            </select>
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-ms-secondary">From Party</span>
                            <input
                              value={mutFrom}
                              onChange={(e) => setMutFrom(e.target.value)}
                              placeholder="Previous proprietor / grantor"
                              className={INPUT_CLASS}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-ms-secondary">To Party</span>
                            <input
                              value={mutTo}
                              onChange={(e) => setMutTo(e.target.value)}
                              placeholder="New proprietor / beneficiary"
                              className={INPUT_CLASS}
                            />
                          </label>
                          <label className="space-y-1">
                            <span className="text-[11px] font-medium text-ms-secondary">Instrument Ref</span>
                            <input
                              value={mutRef}
                              onChange={(e) => setMutRef(e.target.value)}
                              placeholder="e.g. WAK-2026-8812"
                              className={`${INPUT_CLASS} font-mono`}
                            />
                          </label>
                          <label className="space-y-1 md:col-span-2">
                            <span className="text-[11px] font-medium text-ms-secondary">Summary *</span>
                            <input
                              required
                              value={mutSummary}
                              onChange={(e) => setMutSummary(e.target.value)}
                              placeholder="Describe mutation, subdivision, transfer or search findings"
                              className={INPUT_CLASS}
                            />
                          </label>
                        </div>
                      </form>
                    </Dialog>

                    {(selectedProp.mutationHistory ?? []).length === 0 ? (
                      <div className="p-3 bg-ms-surface-secondary/60 text-xs text-ms-muted">
                        No transfer or mutation events recorded yet. Use &quot;Record Mutation / Transfer&quot; to log historical chain-of-title events.
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {(selectedProp.mutationHistory ?? []).map((m) => (
                          <div key={m.id} className="p-2.5 bg-ms-surface-secondary text-xs flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="font-semibold text-ms-ink">
                                <span className="uppercase text-[11px] font-mono text-ms-link mr-1.5">
                                  {m.eventType.replace(/_/g, ' ')}
                                </span>
                                {m.notes}
                              </div>
                              {(m.fromParty || m.toParty) && (
                                <div className="text-[11px] text-ms-secondary">
                                  {m.fromParty || '—'} → {m.toParty || '—'}
                                </div>
                              )}
                            </div>
                            <div className="text-right font-mono text-[11px] text-ms-muted shrink-0">
                              <div>{m.date}</div>
                              {m.instrumentNumber && (
                                <div className="text-ms-ink">{m.instrumentNumber}</div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* SUB-TAB 3: PROOF OF OWNERSHIP, TITLES & SALES AGREEMENTS VAULT */}
              {detailTab === 'documents' && (
                <div className="p-3.5 space-y-3">
                  {/* Evidence Completeness Bar */}
                  <div className="p-2.5 bg-ms-surface-secondary flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                      <span className="font-semibold text-ms-ink">Ownership Evidence Checklist:</span>
                      {[
                        { ok: hasTitleDoc, label: 'Certificate of Title' },
                        { ok: hasSalesDoc, label: 'Sales Agreement' },
                        { ok: hasSearchDoc, label: 'Registry Search' },
                        { ok: hasLinkedSurvey, label: 'Linked Survey Parcel' },
                      ].map((chk) => (
                        <span
                          key={chk.label}
                          className={`inline-flex items-center gap-1 ${
                            chk.ok ? 'text-ms-success font-medium' : 'text-ms-muted'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          {chk.label}
                        </span>
                      ))}
                    </div>
                    {canManage && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setShowDocForm(true)}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Attach Proof of Ownership
                      </Button>
                    )}
                  </div>

                  {/* Attach New Proof of Ownership Document Modal */}
                  <Dialog
                    open={showDocForm}
                    onClose={() => setShowDocForm(false)}
                    size="xl"
                    title="Attach Proof of Ownership Document"
                    description="Upload a Certificate of Title, Sales Agreement, Land Registry Search, or Deed Plan hashed locally with SHA-256."
                    footer={
                      <>
                        <Button variant="secondary" size="sm" onClick={() => setShowDocForm(false)}>
                          Cancel
                        </Button>
                        <Button type="submit" form="property-document-form" variant="primary" size="sm">
                          Save to Ownership Vault
                        </Button>
                      </>
                    }
                  >
                    <form
                      id="property-document-form"
                      onSubmit={handleAddDocument}
                      className="p-5 space-y-4 text-xs"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                        <label className="space-y-1">
                          <span className="font-medium text-ms-ink">Document Category *</span>
                          <select
                            value={docCategory}
                            onChange={(e) =>
                              setDocCategory(e.target.value as PropertyDocumentCategory)
                            }
                            className={INPUT_CLASS}
                          >
                            {DOC_CATEGORY_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="space-y-1 md:col-span-2">
                          <span className="font-medium text-ms-ink">Document Title *</span>
                          <input
                            required
                            value={docTitle}
                            onChange={(e) => setDocTitle(e.target.value)}
                            placeholder="e.g., Duplicate Certificate of Title — Block 214 Plot 1184"
                            className={INPUT_CLASS}
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="font-medium text-ms-ink">
                            Instrument / Agreement Ref No.
                          </span>
                          <input
                            value={docRef}
                            onChange={(e) => setDocRef(e.target.value)}
                            placeholder="e.g., WAK-0049218 / SPA-2026-041"
                            className={`${INPUT_CLASS} font-mono`}
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="font-medium text-ms-ink">
                            Issuing Authority / Advocate / Witness
                          </span>
                          <input
                            value={docAuthority}
                            onChange={(e) => setDocAuthority(e.target.value)}
                            placeholder="e.g., Wakiso MZO / Law Firm / LC1"
                            className={INPUT_CLASS}
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="font-medium text-ms-ink">Verification Status</span>
                          <select
                            value={docStatus}
                            onChange={(e) =>
                              setDocStatus(
                                e.target.value as PropertyDocumentVerificationStatus
                              )
                            }
                            className={INPUT_CLASS}
                          >
                            {DOC_STATUS_OPTIONS.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="space-y-1">
                          <span className="font-medium text-ms-ink">Issue / Execution Date</span>
                          <input
                            type="date"
                            value={docIssueDate}
                            onChange={(e) => setDocIssueDate(e.target.value)}
                            className={`${INPUT_CLASS} font-mono`}
                          />
                        </label>

                        <label className="space-y-1">
                          <span className="font-medium text-ms-ink">Expiry Date (Optional)</span>
                          <input
                            type="date"
                            value={docExpiryDate}
                            onChange={(e) => setDocExpiryDate(e.target.value)}
                            className={`${INPUT_CLASS} font-mono`}
                          />
                        </label>

                        <div className="space-y-1">
                          <span className="font-medium text-ms-ink block">
                            Upload Scanned File (PDF / Image / Doc)
                          </span>
                          <input
                            ref={docFileInputRef}
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt"
                            onChange={handleSelectDocumentFile}
                            className="hidden"
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            className="w-full h-9"
                            onClick={() => docFileInputRef.current?.click()}
                          >
                            <Upload className="w-3.5 h-3.5" />
                            {docFileMeta ? docFileMeta.fileName : 'Select File (SHA-256 hashed)'}
                          </Button>
                        </div>

                        <label className="space-y-1 md:col-span-3">
                          <span className="font-medium text-ms-ink">Document Remarks</span>
                          <input
                            value={docNotes}
                            onChange={(e) => setDocNotes(e.target.value)}
                            placeholder="Witness remarks, certified copy details, stamp duty confirmation…"
                            className={INPUT_CLASS}
                          />
                        </label>
                      </div>

                      {docFileMeta && (
                        <div className="px-3 py-2 bg-[var(--msb-subtle)] font-mono text-[11px] text-ms-secondary flex flex-wrap items-center justify-between gap-2">
                          <span>
                            File: <strong className="text-ms-ink">{docFileMeta.fileName}</strong> (
                            {formatBytes(docFileMeta.fileSizeBytes)})
                          </span>
                          <span>SHA-256: {docFileMeta.sha256.slice(0, 20)}…</span>
                        </div>
                      )}
                    </form>
                  </Dialog>

                  {/* Document Evidence Table */}
                  {docs.length === 0 ? (
                    <div className="border border-ms-border ">
                      <EmptyState
                        title="No proof-of-ownership documents attached"
                        description="Attach the Certificate of Title, Sales Agreement, Land Registry Search, Deed Plan, or LC1 endorsement to maintain a complete local evidence dossier."
                        action={
                          canManage ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => setShowDocForm(true)}
                            >
                              <Upload className="w-3.5 h-3.5" />
                              Attach First Document
                            </Button>
                          ) : undefined
                        }
                      />
                    </div>
                  ) : (
                    <Table<PropertyDocumentRecord>
                      dense
                      paginate
                      defaultPageSize={25}
                      tableId="properties.documents"
                      columnVisibilityToggle
                      rows={docs}
                      rowKey={(doc) => doc.id}
                      columns={[
                        {
                          id: 'document',
                          header: 'Document & Category',
                          sortable: true,
                          sortKey: (doc) => doc.title,
                          cell: (doc) => (
                            <>
                              <div className="font-semibold text-ms-ink">{doc.title}</div>
                              <div className="text-[11px] text-ms-link font-medium">
                                {labelFor(DOC_CATEGORY_OPTIONS, doc.category)}
                              </div>
                              {doc.notes && (
                                <div className="text-[11px] text-ms-muted mt-0.5">{doc.notes}</div>
                              )}
                            </>
                          ),
                        },
                        {
                          id: 'reference',
                          header: 'Ref & Authority',
                          sortable: true,
                          sortKey: (doc) => doc.referenceNumber,
                          cell: (doc) => (
                            <>
                              <div className="font-mono text-ms-ink">{doc.referenceNumber}</div>
                              <div className="text-[11px] text-ms-secondary">
                                {doc.issuingAuthority}
                              </div>
                            </>
                          ),
                        },
                        {
                          id: 'dateHash',
                          header: 'Date & File Hash',
                          sortable: true,
                          sortKey: (doc) => doc.issueDate,
                          cell: (doc) => (
                            <div className="font-mono tabular-nums">
                              <div className="text-ms-ink">{doc.issueDate}</div>
                              <div className="text-[11px] text-ms-muted">
                                {doc.fileName
                                  ? `${doc.fileName} (${formatBytes(doc.fileSizeBytes)})`
                                  : 'Registry reference record'}
                              </div>
                              {doc.sha256 && (
                                <div
                                  className="text-[11px] text-ms-muted"
                                  title={`SHA-256: ${doc.sha256}`}
                                >
                                  sha256:{doc.sha256.slice(0, 14)}…
                                </div>
                              )}
                            </div>
                          ),
                        },
                        {
                          id: 'verification',
                          header: 'Verification',
                          sortable: true,
                          sortKey: (doc) => doc.verificationStatus,
                          cell: (doc) => {
                            const statusMeta =
                              DOC_STATUS_OPTIONS.find(
                                (s) => s.value === doc.verificationStatus
                              ) ?? DOC_STATUS_OPTIONS[0];
                            return canManage ? (
                              <select
                                aria-label={`Verification status for ${doc.title}`}
                                value={doc.verificationStatus}
                                onChange={(e) =>
                                  handleUpdateDocStatus(
                                    doc.id,
                                    e.target.value as PropertyDocumentVerificationStatus
                                  )
                                }
                                className="h-7 px-2 text-[11px] text-ms-ink"
                              >
                                {DOC_STATUS_OPTIONS.map((s) => (
                                  <option key={s.value} value={s.value}>
                                    {s.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <StatusIndicator
                                status={statusMeta.indicator}
                                label={statusMeta.label}
                              />
                            );
                          },
                        },
                        {
                          id: 'actions',
                          header: '',
                          align: 'right',
                          cell: (doc) => (
                            <span className="whitespace-nowrap space-x-2">
                              {(doc.dataUrl || doc.blobKey) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handlePreviewDocument(doc)}
                                    className="inline-flex items-center gap-1 text-ms-ink font-medium hover:text-ms-link"
                                    title="Preview attached document"
                                    aria-label={`Preview ${doc.title}`}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Preview
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadDocument(doc)}
                                    className="inline-flex items-center gap-1 text-ms-link font-medium hover:underline"
                                    aria-label={`Download ${doc.title}`}
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    Download
                                  </button>
                                </>
                              )}
                              {canManage && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteDocument(doc.id)}
                                  className="inline-flex items-center gap-1 text-ms-muted hover:text-ms-error"
                                  title="Remove document from vault"
                                  aria-label={`Delete ${doc.title}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </span>
                          ),
                        },
                      ]}
                    />
                  )}
                </div>
              )}

              {/* SUB-TAB 4: LINKED MEASURED PARCELS */}
              {detailTab === 'parcels' && (
                <div className="p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-[13px] font-semibold text-ms-ink flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-ms-link" />
                      Linked Measured WGS84 Parcels ({selectedProp.linkedParcelIds.length})
                    </h3>
                    {!canManage && (
                      <span className="text-xs text-ms-muted">Read-only for current role</span>
                    )}
                  </div>

                  <div className="bg-ms-surface-secondary/40 divide-y divide-ms-border max-h-80 overflow-y-auto">
                    {parcels.map((p) => {
                      const isLinked = selectedProp.linkedParcelIds.includes(p.revision.parcelId);
                      return (
                        <div
                          key={p.id}
                          className="px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-ms-surface-hover transition-colors"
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
                              className="inline-flex items-center gap-1 text-xs text-ms-link hover:underline font-medium"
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
              )}
            </>
          )}
        </div>
      </div>

      {/* In-App Document Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewDoc.title}`}
        >
          <div className="bg-ms-surface w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-ms-surface-secondary flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-ms-ink truncate">
                  {previewDoc.title}
                </div>
                {previewDoc.fileName && (
                  <div className="text-[11px] font-mono text-ms-muted truncate">
                    {previewDoc.fileName}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (previewDoc.url.startsWith('blob:')) URL.revokeObjectURL(previewDoc.url);
                  setPreviewDoc(null);
                }}
                className="p-1.5 bg-ms-surface text-ms-ink hover:bg-ms-surface-hover"
                aria-label="Close document preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-ms-surface-secondary/50 p-3 flex items-center justify-center min-h-[360px]">
              {previewDoc.mimeType?.startsWith('image/') ? (
                <img
                  src={previewDoc.url}
                  alt={previewDoc.title}
                  className="max-w-full max-h-[72vh] object-contain"
                />
              ) : previewDoc.mimeType === 'application/pdf' ||
                previewDoc.fileName?.toLowerCase().endsWith('.pdf') ? (
                <iframe
                  src={previewDoc.url}
                  title={previewDoc.title}
                  className="w-full h-[72vh] bg-white"
                />
              ) : (
                <div className="text-center space-y-2 p-6 text-xs text-ms-secondary">
                  <FileText className="w-8 h-8 mx-auto text-ms-muted" />
                  <div>Inline preview is available for PDF and image files.</div>
                  <a
                    href={previewDoc.url}
                    download={previewDoc.fileName || 'document'}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-ms-brand text-ms-brand-fg font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download File
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
