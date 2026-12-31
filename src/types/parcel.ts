import type { LandUseCategoryId } from '../data/landUseCategories';

export type { LandUseCategoryId };

export type Position = [number, number]; // [longitude, latitude]
export type LinearRing = Position[];
export type PolygonCoords = LinearRing[];
export type MultiPolygonCoords = PolygonCoords[];

export type ParcelMethod =
  | 'gps'
  | 'external'
  | 'map'
  | 'manual'
  | 'traverse'
  | 'walk'
  | 'import';

export interface ParcelGeometryPolygon {
  type: 'Polygon';
  coordinates: PolygonCoords;
}

export interface ParcelGeometryMultiPolygon {
  type: 'MultiPolygon';
  coordinates: MultiPolygonCoords;
}

export type ParcelGeometry = ParcelGeometryPolygon | ParcelGeometryMultiPolygon;

export interface ParcelMetrics {
  grossM2: number;
  excludedM2: number;
  netM2: number;
  outerM: number;
  allEdgesM: number;
}

export interface ParcelRevision {
  schemaVersion: 1;
  parcelId: string;
  revisionId: string;
  baseRevisionId: string | null;
  alias: string;
  savedAt: string;
  methods: ParcelMethod[];
  measurement: 'wgs84-geodesic-v1';
  status: 'indicative';
  geometry: ParcelGeometry;
  metrics: ParcelMetrics;
}

export type ParcelOrigin = 'synthetic-fixture' | 'local-import' | 'local-draft';

export type UgandaLandBoardStage =
  | 'instruction_issued'
  | 'alc_demarcation'
  | 'control_tied'
  | 'jrj_submitted'
  | 'dlb_approved'
  | 'nlis_registered';

export interface PropertyMetadata {
  reference?: string;
  location?: string;
  tenure?: 'Customary' | 'Freehold' | 'Mailo' | 'Leasehold' | 'Other' | '';
  notes?: string;
  archived?: boolean;
  // Uganda MLHUD / NLIS & District Land Board cadastral metadata
  district?: string;
  county?: string;
  subCounty?: string;
  parish?: string;
  blockNo?: string;
  plotNo?: string;
  frvLrvFolio?: string;
  instructionToSurveyNo?: string;
  jobRecordJacketNo?: string;
  landBoardMinuteRef?: string;
  surveyorRegNo?: string;
  primaryMarkstoneId?: string;
  primaryMarkstoneCode?: string;
  landBoardStage?: UgandaLandBoardStage;
  alcWitnessed?: boolean;
  nlisSearchVerified?: boolean;
  vertexMeta?: Array<{
    vertexId: string;
    partIndex: number;
    ringIndex: number;
    vertexIndex: number;
    locked: boolean;
    lon?: number;
    lat?: number;
  }>;
}

export interface LocalParcelRecord {
  id: string;
  workspaceId?: string;
  origin: ParcelOrigin;
  sourceLabel: string;
  revision: ParcelRevision;
  history: ParcelRevision[];
  metadata?: PropertyMetadata;
  deletedAtUtc?: string | null;
}

export type AreaUnit = 'm2' | 'km2' | 'ft2' | 'yd2' | 'ha' | 'acres' | 'decimals';
export type LengthUnit = 'm' | 'km' | 'ft' | 'yd' | 'mi';

export interface CornerEdgeRow {
  id: string;
  partIndex: number; // 1-based
  ringIndex: number; // 0 = exterior, 1+ = hole
  ringKind: 'exterior' | 'hole';
  sequence: number; // 1-based vertex number (closure suppressed)
  longitude: number;
  latitude: number;
  nextLongitude: number;
  nextLatitude: number;
  outgoingLengthM: number;
  trueBearingDeg: number;
  interiorAngleDeg: number | null;
}

export interface PartBreakdown {
  partIndex: number;
  exteriorAreaM2: number;
  exteriorPerimeterM: number;
  exteriorVertexCount: number;
  holes: {
    holeIndex: number;
    areaM2: number;
    perimeterM: number;
    vertexCount: number;
  }[];
  netAreaM2: number;
}

export interface ValidationIssue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
  path?: string;
}

export interface MetricDelta {
  field: keyof ParcelMetrics;
  declared: number;
  computed: number;
  difference: number;
  withinTolerance: boolean;
}

export interface SurveyAnalysis {
  valid: boolean;
  issues: ValidationIssue[];
  computedMetrics: ParcelMetrics | null;
  metricDeltas: MetricDelta[];
  metricsMatch: boolean;
  parts: PartBreakdown[];
  edges: CornerEdgeRow[];
  centroid: Position | null;
  bounds: {
    minLon: number;
    maxLon: number;
    minLat: number;
    maxLat: number;
  } | null;
}

export interface GnssSample {
  id: number;
  lon: number;
  lat: number;
  reportedRadiusM: number;
  timestampMs: number;
  elapsedMs: number;
  mock?: boolean;
  rejectedReason?: string;
}

export interface GnssWindowEvaluation {
  state: 'idle' | 'acquiring' | 'sampling' | 'ready';
  acceptedCount: number;
  totalCount: number;
  inlierCount: number;
  inlierRatio: number;
  coverageSec: number;
  medianRadiusM: number | null;
  maxResidualM: number | null;
  radialRmsM: number | null;
  endpointDriftM: number | null;
  center: Position | null;
  reason: string;
  inlierSampleIds: Set<number>;
}

export interface TraverseLegInput {
  id: string;
  bearingDeg: number;
  distanceM: number;
}

export interface TraverseSolution {
  points: Position[]; // open traverse points from start to end
  misclosureM: number;
  misclosureBearingDeg: number;
  totalDistanceM: number;
  precisionRatio: string;
  adjustedPoints: Position[]; // Bowditch / Compass Rule closed positions
}

export interface SubdivisionLot {
  id: string;
  label: string;
  kind: 'lot' | 'road' | 'residual';
  roadRole?: 'spine' | 'feeder' | 'perimeter';
  corners: Position[]; // closed ring
  areaM2: number;
  widthM: number;
  depthM: number;
  hasRoadAccess: boolean;
  roadFrontageM: number;
  accessRoadLabel: string | null;
}

export interface SubdivisionAccessAudit {
  totalBuildableLots: number;
  lotsWithRoadAccess: number;
  landlockedCount: number;
  allLotsServed: boolean;
  roadSegmentCount: number;
  roadSharePct: number;
}

export interface SubdivisionResult {
  parentAreaM2: number;
  roadAreaM2: number;
  developableAreaM2: number;
  allocatedLotsAreaM2: number;
  residualAreaM2: number;
  reconciliationDiffM2: number;
  reconciliationToleranceM2: number;
  reconciled: boolean;
  lots: SubdivisionLot[];
  accessAudit: SubdivisionAccessAudit;
  warnings: string[];
}

export interface NmeaFixSummary {
  valid: boolean;
  sentenceType: 'GGA' | 'RMC' | 'UNKNOWN';
  lon: number;
  lat: number;
  fixQuality:
    | 'Invalid'
    | 'GPS SPS'
    | 'DGPS'
    | 'PPS'
    | 'RTK Fixed'
    | 'RTK Float'
    | 'Estimated';
  fixQualityCode: number;
  satellites: number;
  hdop: number | null;
  altitudeM: number | null;
  geoidSepM: number | null;
  estimatedAccuracyM: number;
  utcTime: string;
}

export type SurveyServiceType =
  | 'plot-boundary'
  | 'large-land-survey'
  | 'subdivision-beaconing'
  | 'topographic-gis'
  | 'gis-cad-handoff';

export type JobCardStatus =
  | 'planned'
  | 'assigned'
  | 'in-progress'
  | 'qa-review'
  | 'completed';

export interface SurveyJobCard {
  id: string;
  workspaceId?: string;
  jobCode: string;
  title: string;
  clientId?: string;
  projectId?: string;
  clientName: string;
  clientContact: string;
  serviceType: SurveyServiceType;
  parcelId: string | null;
  parcelAlias: string;
  location: string;
  estimatedAreaM2: number;
  targetLotCount: number;
  surveyorLead: string;
  equipmentKit: 'RTK Dual-Freq GNSS' | 'Total Station + GNSS' | 'Handheld GNSS + Tape' | 'UAV Photogrammetry + GCP';
  scheduledDate: string;
  dueDate: string;
  status: JobCardStatus;
  priority: 'standard' | 'priority' | 'urgent';
  checklist: { id: string; label: string; done: boolean }[];
  notes: string;
  createdAt: string;
}

export interface PricingRateCard {
  currency: 'USD' | 'UGX' | 'KES' | 'EUR';
  mobilizationBase: number;
  plotBoundaryPerAcre: number;
  largeLandPerHectare: number;
  subdivisionPerLot: number;
  roadNetworkDesignFee: number;
  shapefileBoundaryPack: number;
  taxRatePct: number;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
}

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'overdue';

export interface SurveyInvoice {
  id: string;
  workspaceId?: string;
  invoiceNumber: string;
  jobId: string | null;
  jobCode: string;
  clientId?: string;
  clientName: string;
  clientEmail: string;
  currency: PricingRateCard['currency'];
  issuedDate: string;
  dueDate: string;
  status: InvoiceStatus;
  items: InvoiceLineItem[];
  payments?: InvoicePaymentRecord[];
  subtotal: number;
  taxRatePct: number;
  taxAmount: number;
  grandTotal: number;
  amountPaid?: number;
  paidAt: string | null;
  notes: string;
}

export type SubscriptionPlanId = 'solo' | 'practice' | 'enterprise';

export interface SubscriptionState {
  planId: SubscriptionPlanId;
  billingCycle: 'monthly' | 'annual';
  organizationName: string;
  billingEmail: string;
  seatsUsed: number;
  apiCallsThisMonth: number;
  shapefileExportsThisMonth: number;
  nextRenewalDate: string;
  status: 'active' | 'trialing';
  paymentMethodSummary: string;
  billingHistory: {
    id: string;
    date: string;
    description: string;
    amountUsd: number;
    status: 'paid' | 'upcoming';
  }[];
}

export interface BoundaryExportPackage {
  schema: 'markstone-boundary-v1';
  generatedAt: string;
  signatureSha256: string;
  source: {
    platform: 'Markstone';
    parcelId: string;
    revisionId: string;
    alias: string;
    measurement: 'wgs84-geodesic-v1';
    status: 'indicative';
  };
  projection: {
    geographicCrs: 'EPSG:4326';
    projectedUtmEpsg: number;
    utmZone: string;
    localOriginWgs84: Position;
  };
  metrics: ParcelMetrics & {
    buildableEnvelopeM2: number;
    setbackM: number;
  };
  geojson: {
    type: 'Feature';
    id: string;
    properties: Record<string, unknown>;
    geometry: ParcelGeometry;
  };
  localMetricEnvelopeM: {
    xM: number;
    yM: number;
    cornerSeq: number;
    bearingDeg: number;
    lengthM: number;
    interiorAngleDeg: number | null;
  }[];
  buildableSetbackRingWgs84: Position[];
}

// ============================================================================
// Markstone SaaS Master Plan Domain Types (Sections 4, 5, 6, 8)
// ============================================================================
export type WorkspaceRole =
  | 'platform_superadmin'
  | 'org_owner'
  | 'licensed_surveyor'
  | 'qa_reviewer'
  | 'field_surveyor'
  | 'client_viewer';

export type WorkspaceExperience = 'personal' | 'professional';

export type PermissionKey =
  | 'workspace.manage'
  | 'team.manage'
  | 'platform.operate'
  | 'modules.configure'
  | 'survey.capture'
  | 'survey.edit'
  | 'survey.approve'
  | 'properties.manage'
  | 'projects.read'
  | 'projects.manage'
  | 'clients.read'
  | 'financials.read'
  | 'sharing.manage'
  | 'billing.manage'
  | 'api_keys.manage'
  | 'developer.read'
  | 'developer.apps.manage'
  | 'developer.sandbox.use'
  | 'webhooks.manage'
  | 'audit.read';

export type SaasTierId = 'personal' | 'professional' | 'business' | 'enterprise';

export interface WorkspaceTenant {
  id: string;
  slug: string;
  name: string;
  experience: WorkspaceExperience;
  tier: SaasTierId;
  country: string;
  defaultUnit: AreaUnit;
  seatCount: number;
  seatLimit?: number;
  activeParcelsCount: number;
  status: 'active' | 'trial' | 'suspended';
  settings?: WorkspaceSettings;
}

export interface ModuleRegistryItem {
  key: string;
  name: string;
  group: 'Overview' | 'Surveying' | 'Land & Maps' | 'Operations' | 'Administration';
  route: string;
  version: string;
  minTier: SaasTierId;
  enabled: boolean;
  dependencies: string[];
  requiredPermissions: PermissionKey[];
  description: string;
}

export type PropertyDocumentCategory =
  | 'certificate_of_title'
  | 'sales_agreement'
  | 'land_registry_search'
  | 'deed_plan'
  | 'mutation_form'
  | 'lc1_verification'
  | 'identity_registration'
  | 'power_of_attorney'
  | 'probate_letters'
  | 'encumbrance_caveat'
  | 'tax_stamp_duty'
  | 'other';

export type PropertyDocumentVerificationStatus =
  | 'uploaded_unverified'
  | 'verified_by_surveyor'
  | 'registry_confirmed'
  | 'expired_or_superseded';

export interface PropertyDocumentRecord {
  id: string;
  category: PropertyDocumentCategory;
  title: string;
  referenceNumber: string;
  issuingAuthority: string;
  issueDate: string;
  expiryDate?: string;
  verificationStatus: PropertyDocumentVerificationStatus;
  notes: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  blobKey?: string;
  dataUrl?: string;
  uploadedBy: string;
  uploadedAtUtc: string;
}

export interface PropertyRecord {
  id: string;
  workspaceId: string;
  title: string;
  tenureType: 'mailo' | 'freehold' | 'leasehold' | 'customary' | 'public' | 'unverified';
  district: string;
  county: string;
  subcounty: string;
  parish: string;
  village: string;
  blockNumber: string;
  plotNumber: string;
  registryReference: string;
  ownerClaimant: string;
  linkedParcelIds: string[];
  notes: string;
  updatedAtUtc: string;

  // Title & Registry Instrument Details
  titleInstrumentType?:
    | 'certificate_of_title'
    | 'freehold_title'
    | 'leasehold_title'
    | 'customary_cco'
    | 'kibanja_equitable'
    | 'allocation_letter'
    | 'unregistered';
  volumeNumber?: string;
  folioNumber?: string;
  instrumentNumber?: string;
  deedPlanReference?: string;
  titleIssueDate?: string;
  leaseTermYears?: number;
  leaseExpiryDate?: string;
  landUseZoning?: LandUseCategoryId;
  proposedLandUse?: LandUseCategoryId;
  localZoningCode?: string;
  declaredAreaText?: string;

  // Proprietor, Ownership & Conveyance / Sales Details
  proprietorType?:
    | 'individual'
    | 'joint_owners'
    | 'company'
    | 'cooperative'
    | 'trust_estate'
    | 'government';
  ownerIdOrRegNumber?: string;
  ownerContactPhone?: string;
  ownerContactEmail?: string;
  ownerPostalAddress?: string;
  coOwners?: string;
  acquisitionMethod?:
    | 'purchase_sale'
    | 'inheritance_probate'
    | 'gift_transfer'
    | 'subdivision_mutation'
    | 'government_grant'
    | 'customary_occupation'
    | 'other';
  acquisitionDate?: string;
  sellerOrPreviousOwner?: string;
  purchasePriceAmount?: number;
  purchasePriceCurrency?: 'UGX' | 'USD' | 'KES' | 'TZS' | 'EUR' | 'GBP';
  salesAgreementReference?: string;
  witnessOrAdvocateName?: string;

  // Encumbrances & Verification Posture
  encumbranceStatus?:
    | 'none_recorded'
    | 'mortgage_charge'
    | 'caveat_lodged'
    | 'easement_wayleave'
    | 'dispute_flagged'
    | 'court_order';
  encumbranceDetails?: string;
  verificationStatus?:
    | 'unverified'
    | 'documents_attached'
    | 'registry_search_pending'
    | 'registry_search_verified'
    | 'survey_reconciled';
  lastRegistrySearchDate?: string;

  // Proof of Ownership & Conveyance Document Vault
  documents?: PropertyDocumentRecord[];
  mutationHistory?: PropertyMutationEvent[];
}

export interface SurveyProjectRecord {
  id: string;
  workspaceId: string;
  code: string;
  title: string;
  clientId: string;
  propertyId: string;
  linkedParcelIds?: string[];
  status: 'planning' | 'fieldwork' | 'qa_review' | 'delivered';
  leadSurveyor: string;
  dueDate: string;
  budgetUsd: number;
  archivedAtUtc?: string | null;
  tasks: { id: string; label: string; done: boolean }[];
}

export interface ClientDirectoryRecord {
  id: string;
  workspaceId: string;
  name: string;
  contactEmail: string;
  phone: string;
  organisationType: 'developer' | 'cooperative' | 'individual' | 'institution';
  portalAccessEnabled: boolean;
  createdAtUtc: string;
}

export interface ShareGrantRecord {
  id: string;
  workspaceId: string;
  clientId: string;
  clientName: string;
  parcelId: string;
  revisionId: string;
  surveyId?: string | null;
  deliverableId?: string | null;
  projectId?: string | null;
  parcelAlias: string;
  scope: 'view_only' | 'view_and_download';
  status: 'active' | 'revoked';
  grantedBy: string;
  grantedAtUtc: string;
  revokedAtUtc?: string;
  expiresAtUtc: string;
  clientComments?: ClientShareComment[];
}

export interface QualityReviewRecord {
  id: string;
  workspaceId?: string;
  parcelId: string;
  revisionId: string;
  surveyId?: string | null;
  projectId?: string | null;
  parcelAlias: string;
  status: 'approved' | 'changes_requested' | 'overridden';
  automatedChecksPassed: boolean;
  findings: string[];
  reviewerName: string;
  reviewerRole: WorkspaceRole;
  reviewedAtUtc: string;
  notes: string;
  overrideReason?: string;
}

export interface AuditEventRecord {
  id: string;
  workspaceId: string;
  actorName: string;
  actorRole: WorkspaceRole;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  timestampUtc: string;
}

export interface PropertyMutationEvent {
  id: string;
  date: string;
  eventType:
    | 'initial_registration'
    | 'sale_transfer'
    | 'subdivision_mutation'
    | 'caveat_lodged'
    | 'caveat_lifted'
    | 'mortgage_charge'
    | 'succession_probate'
    | 'boundary_re_survey';
  instrumentNumber: string;
  fromParty: string;
  toParty: string;
  notes: string;
}

export interface WorkspaceSettings {
  organizationName: string;
  licenseNumber: string;
  sealText: string;
  letterheadAddress: string;
  contactPhone: string;
  contactEmail: string;
  defaultAreaUnit: AreaUnit;
  defaultLengthUnit: LengthUnit;
  defaultCurrency: 'USD' | 'UGX' | 'KES' | 'EUR';
  defaultTaxRatePct: number;
  closureToleranceRatio: number; // e.g. 5000 for 1:5000
  areaTolerancePct: number; // e.g. 0.5%
  notifyQaPending: boolean;
  notifyShareExpiry: boolean;
  notifySyncConflicts: boolean;
}

export interface WorkspaceMemberRecord {
  id: string;
  workspaceId: string;
  email: string;
  fullName: string;
  role: WorkspaceRole;
  licenseNumber: string;
  department: string;
  status: 'active' | 'invited' | 'suspended';
  developerAccess?: boolean;
  invitedBy: string;
  createdAtUtc: string;
}

export type SurveyPointType =
  | 'primary_markstone'
  | 'control_benchmark'
  | 'boundary_beacon'
  | 'traverse_station'
  | 'stakeout_target';

export type MonumentType =
  | 'concrete_markstone'
  | 'iron_pin'
  | 'brass_plaque'
  | 'cairn'
  | 'wooden_peg'
  | 'virtual';

export type GeodeticControlOrder =
  | 'primary_order_1'
  | 'secondary_order_2'
  | 'tertiary_cadastral'
  | 'plot_corner';

export interface SurveyPointRecord {
  id: string;
  workspaceId: string;
  parcelId: string;
  surveyId?: string | null;
  surveyRevisionId?: string | null;
  sharedReference?: boolean;
  isOfficialPrimary?: boolean;
  controlOrder?: GeodeticControlOrder;
  authority?: string;
  datum?: 'Arc1960_UTM36N' | 'Arc1960_UTM36S' | 'WGS84_UTM36N' | 'WGS84_DD';
  code: string;
  name: string;
  pointType: SurveyPointType;
  monumentType: MonumentType;
  lon: number;
  lat: number;
  elevationM: number | null;
  accuracyM: number | null;
  status: 'observed' | 'verified' | 'staked' | 'damaged';
  notes: string;
  photoBlobKey?: string;
  photoDataUrl?: string;
  observedAtUtc: string;
}

export interface MapLayerRecord {
  id: string;
  workspaceId: string;
  name: string;
  layerType: 'geojson' | 'wms' | 'xyz_tiles' | 'control_grid' | 'offline_pack';
  sourceUrl: string;
  geojson?: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      properties?: Record<string, unknown>;
      geometry: {
        type: string;
        coordinates: unknown;
      };
    }>;
  } | null;
  visible: boolean;
  opacity: number;
  color: string;
  offlineCachedTiles: number;
  bounds?: { minLon: number; maxLon: number; minLat: number; maxLat: number } | null;
  minZoom?: number;
  maxZoom?: number;
  createdAtUtc: string;
}

export interface WorkspaceDocumentRecord {
  id: string;
  workspaceId: string;
  entityType:
    | 'property'
    | 'parcel'
    | 'project'
    | 'client'
    | 'workspace'
    | 'survey'
    | 'survey_revision';
  entityId: string;
  entityLabel: string;
  category: PropertyDocumentCategory;
  title: string;
  referenceNumber: string;
  issuingAuthority: string;
  issueDate: string;
  expiryDate?: string;
  verificationStatus: PropertyDocumentVerificationStatus;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  sha256?: string;
  blobKey?: string;
  dataUrl?: string;
  notes: string;
  uploadedBy: string;
  uploadedAtUtc: string;
}

export interface InvoicePaymentRecord {
  id: string;
  date: string;
  amount: number;
  method: 'bank_transfer' | 'mobile_money' | 'cheque' | 'card' | 'cash';
  reference: string;
  notes: string;
}

export interface WebhookSubscriptionRecord {
  id: string;
  workspaceId: string;
  url: string;
  events: string[];
  secretPreview: string;
  active: boolean;
  createdAt: string;
  lastTriggeredAt: string | null;
}

export interface SyncConflictRecord {
  id: string;
  workspaceId: string;
  parcelId: string;
  parcelAlias: string;
  localRevisionId: string;
  serverRevisionId: string;
  localRevision: ParcelRevision;
  serverRevision: ParcelRevision;
  detectedAtUtc: string;
  status: 'open' | 'resolved_local' | 'resolved_server' | 'forked';
}

export interface ClientShareComment {
  id: string;
  authorName: string;
  message: string;
  decision: 'comment' | 'approved_by_client' | 'change_requested';
  createdAtUtc: string;
}

export interface AppNotificationItem {
  id: string;
  title: string;
  detail: string;
  tone: 'info' | 'warning' | 'success' | 'error';
  route?: string;
  targetHash?: string;
  timestampUtc: string;
  read: boolean;
}

// ============================================================================
// First-Class Survey, Deliverable & Sync Queue Records (Navigation & Workflows Spec)
// ============================================================================
export type SurveyType =
  | 'boundary'
  | 'area_measurement'
  | 'traverse'
  | 'subdivision'
  | 'topographic'
  | 'reconnaissance';

export type SurveyStatus =
  | 'draft'
  | 'in_progress'
  | 'submitted'
  | 'in_review'
  | 'changes_requested'
  | 'approved'
  | 'completed'
  | 'archived';

export type SyncState = 'local' | 'pending' | 'synced' | 'failed' | 'conflict';

export interface SurveyRevisionDecision {
  status: 'approved' | 'changes_requested';
  reviewerName: string;
  reviewerRole: WorkspaceRole;
  reason: string;
  decidedAtUtc: string;
}

export interface SurveyRevisionRecord {
  revisionId: string;
  versionNumber: number;
  parentRevisionId: string | null;
  frozen: boolean;
  status: SurveyStatus;
  savedAtUtc: string;
  authorName: string;
  parcelId: string | null;
  parcelRevisionId: string | null;
  geometry: ParcelGeometry | null;
  metrics: ParcelMetrics | null;
  methods: ParcelMethod[];
  observationPointIds: string[];
  notes: string;
  submittedAtUtc?: string | null;
  reviewDecision?: SurveyRevisionDecision | null;
}

export interface SurveyRecord {
  id: string;
  workspaceId: string;
  experience: WorkspaceExperience;
  projectId: string | null;
  clientId: string | null;
  parcelId: string | null;
  parcelRevisionId: string | null;
  jobId?: string | null;
  title: string;
  type: SurveyType;
  status: SurveyStatus;
  assigneeMemberId?: string | null;
  assignmentId?: string | null;
  assigneeName: string;
  assigneeEmail?: string;
  crs: string;
  method: ParcelMethod;
  currentRevisionId: string;
  revisions: SurveyRevisionRecord[];
  syncState: SyncState;
  notes?: string;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export type DeliverableFormat =
  | 'deed_plan_pdf'
  | 'coordinate_schedule_csv'
  | 'geojson'
  | 'shapefile_zip'
  | 'dxf'
  | 'boundary_package_json';

export interface DeliverableRecord {
  id: string;
  workspaceId: string;
  surveyId: string;
  surveyRevisionId: string;
  projectId: string | null;
  clientId: string | null;
  parcelId: string | null;
  title: string;
  format: DeliverableFormat;
  fileVersion: number;
  status: 'draft' | 'ready' | 'shared' | 'withdrawn' | 'expired';
  watermarked: boolean;
  generatedBy: string;
  generatedAtUtc: string;
  checksumSha256?: string;
  byteLength?: number;
  generatorVersion?: string;
  blobRef?: string;
  fileName?: string;
  mimeType?: string;
}

export interface SyncQueueItem {
  id: string;
  idempotencyKey: string;
  workspaceId: string;
  entityType: 'survey' | 'parcel' | 'point' | 'document';
  entityId: string;
  label: string;
  ownerRole: WorkspaceRole;
  ownerName: string;
  status: SyncState;
  attempts: number;
  capturedVersion?: string | null;
  lastServerStatus?: 'synced' | 'conflict' | 'rejected' | 'retryable_error' | null;
  lastError?: string | null;
  updatedAtUtc: string;
}





