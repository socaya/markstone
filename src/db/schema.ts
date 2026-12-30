import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  platformRole: text('platform_role').notNull().default('licensed_surveyor'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workspaces = pgTable('workspaces', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  experience: text('experience').notNull().default('professional'),
  tier: text('tier').notNull().default('business'),
  country: text('country').notNull().default('Uganda'),
  defaultUnit: text('default_unit').notNull().default('acres'),
  currency: text('currency').notNull().default('USD'),
  licenseNumber: text('license_number').notNull().default(''),
  sealText: text('seal_text').notNull().default(''),
  letterheadAddress: text('letterhead_address').notNull().default(''),
  taxRatePct: doublePrecision('tax_rate_pct').notNull().default(18),
  seatLimit: integer('seat_limit').notNull().default(10),
  status: text('status').notNull().default('active'),
  ownerUid: text('owner_uid').notNull().default(''),
  settingsJson: jsonb('settings_json').notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workspaceMembers = pgTable('workspace_members', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid').notNull().default(''),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('field_surveyor'),
  licenseNumber: text('license_number').notNull().default(''),
  department: text('department').notNull().default('Field Survey'),
  status: text('status').notNull().default('active'),
  invitedBy: text('invited_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const parcels = pgTable('parcels', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  origin: text('origin').notNull().default('local-draft'),
  sourceLabel: text('source_label').notNull().default(''),
  alias: text('alias').notNull(),
  currentRevisionId: text('current_revision_id').notNull(),
  revisionJson: jsonb('revision_json').notNull(),
  historyJson: jsonb('history_json').notNull().default([]),
  metadataJson: jsonb('metadata_json').notNull().default({}),
  deletedAt: timestamp('deleted_at'),
  updatedBy: text('updated_by').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const surveyPoints = pgTable('survey_points', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  parcelId: text('parcel_id').notNull().default(''),
  surveyId: text('survey_id'),
  surveyRevisionId: text('survey_revision_id'),
  code: text('code').notNull(),
  name: text('name').notNull(),
  pointType: text('point_type').notNull().default('boundary_beacon'),
  monumentType: text('monument_type').notNull().default('concrete_markstone'),
  lon: doublePrecision('lon').notNull(),
  lat: doublePrecision('lat').notNull(),
  elevationM: doublePrecision('elevation_m'),
  accuracyM: doublePrecision('accuracy_m'),
  status: text('status').notNull().default('observed'),
  notes: text('notes').notNull().default(''),
  photoRef: text('photo_ref').notNull().default(''),
  observedAt: text('observed_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mapLayers = pgTable('map_layers', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  layerType: text('layer_type').notNull().default('geojson'),
  sourceUrl: text('source_url').notNull().default(''),
  geojsonJson: jsonb('geojson_json'),
  visible: boolean('visible').notNull().default(true),
  opacity: doublePrecision('opacity').notNull().default(0.75),
  color: text('color').notNull().default('#2451a6'),
  offlineCachedTiles: integer('offline_cached_tiles').notNull().default(0),
  boundsJson: jsonb('bounds_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const properties = pgTable('properties', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  tenureType: text('tenure_type').notNull().default('mailo'),
  registryReference: text('registry_reference').notNull().default(''),
  ownerClaimant: text('owner_claimant').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('unverified'),
  payloadJson: jsonb('payload_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const documents = pgTable('documents', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  entityType: text('entity_type').notNull().default('property'),
  entityId: text('entity_id').notNull().default(''),
  category: text('category').notNull().default('other'),
  title: text('title').notNull(),
  referenceNumber: text('reference_number').notNull().default(''),
  issuingAuthority: text('issuing_authority').notNull().default(''),
  issueDate: text('issue_date').notNull().default(''),
  expiryDate: text('expiry_date').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('uploaded_unverified'),
  fileName: text('file_name').notNull().default(''),
  mimeType: text('mime_type').notNull().default(''),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  sha256: text('sha256').notNull().default(''),
  blobKey: text('blob_key').notNull().default(''),
  notes: text('notes').notNull().default(''),
  uploadedBy: text('uploaded_by').notNull().default(''),
  uploadedAt: text('uploaded_at').notNull(),
});

export const clients = pgTable('clients', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  contactEmail: text('contact_email').notNull(),
  phone: text('phone').notNull().default(''),
  organisationType: text('organisation_type').notNull().default('developer'),
  portalAccessEnabled: boolean('portal_access_enabled').notNull().default(true),
  createdAt: text('created_at').notNull(),
});

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  clientId: text('client_id').notNull().default(''),
  propertyId: text('property_id').notNull().default(''),
  status: text('status').notNull().default('planning'),
  leadSurveyor: text('lead_surveyor').notNull().default(''),
  dueDate: text('due_date').notNull().default(''),
  budgetUsd: doublePrecision('budget_usd').notNull().default(0),
  linkedParcelIdsJson: jsonb('linked_parcel_ids_json').notNull().default([]),
  archivedAt: text('archived_at'),
  tasksJson: jsonb('tasks_json').notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shareGrants = pgTable('share_grants', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  clientId: text('client_id').notNull(),
  clientName: text('client_name').notNull(),
  parcelId: text('parcel_id').notNull(),
  revisionId: text('revision_id').notNull(),
  surveyId: text('survey_id'),
  deliverableId: text('deliverable_id'),
  projectId: text('project_id'),
  parcelAlias: text('parcel_alias').notNull(),
  scope: text('scope').notNull().default('view_only'),
  status: text('status').notNull().default('active'),
  grantedBy: text('granted_by').notNull(),
  grantedAt: text('granted_at').notNull(),
  revokedAt: text('revoked_at'),
  expiresAt: text('expires_at').notNull(),
  clientCommentsJson: jsonb('client_comments_json').notNull().default([]),
});

export const qualityReviews = pgTable('quality_reviews', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  parcelId: text('parcel_id').notNull(),
  revisionId: text('revision_id').notNull(),
  surveyId: text('survey_id'),
  projectId: text('project_id'),
  parcelAlias: text('parcel_alias').notNull(),
  status: text('status').notNull(),
  automatedChecksPassed: boolean('automated_checks_passed').notNull().default(true),
  findingsJson: jsonb('findings_json').notNull().default([]),
  reviewerName: text('reviewer_name').notNull(),
  reviewerRole: text('reviewer_role').notNull(),
  reviewedAt: text('reviewed_at').notNull(),
  notes: text('notes').notNull().default(''),
  overrideReason: text('override_reason'),
});

export const jobs = pgTable('jobs', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  jobCode: text('job_code').notNull(),
  title: text('title').notNull(),
  clientId: text('client_id').notNull().default(''),
  projectId: text('project_id').notNull().default(''),
  clientName: text('client_name').notNull(),
  clientContact: text('client_contact').notNull().default(''),
  serviceType: text('service_type').notNull().default('plot-boundary'),
  parcelId: text('parcel_id'),
  parcelAlias: text('parcel_alias').notNull().default(''),
  location: text('location').notNull().default(''),
  estimatedAreaM2: doublePrecision('estimated_area_m2').notNull().default(0),
  targetLotCount: integer('target_lot_count').notNull().default(1),
  surveyorLead: text('surveyor_lead').notNull().default(''),
  equipmentKit: text('equipment_kit').notNull().default('RTK Dual-Freq GNSS'),
  scheduledDate: text('scheduled_date').notNull().default(''),
  dueDate: text('due_date').notNull().default(''),
  status: text('status').notNull().default('planned'),
  priority: text('priority').notNull().default('standard'),
  checklistJson: jsonb('checklist_json').notNull().default([]),
  notes: text('notes').notNull().default(''),
  createdAt: text('created_at').notNull(),
});

export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  invoiceNumber: text('invoice_number').notNull(),
  jobId: text('job_id'),
  jobCode: text('job_code').notNull().default(''),
  clientId: text('client_id').notNull().default(''),
  clientName: text('client_name').notNull(),
  clientEmail: text('client_email').notNull().default(''),
  currency: text('currency').notNull().default('USD'),
  issuedDate: text('issued_date').notNull(),
  dueDate: text('due_date').notNull(),
  status: text('status').notNull().default('draft'),
  itemsJson: jsonb('items_json').notNull().default([]),
  paymentsJson: jsonb('payments_json').notNull().default([]),
  subtotal: doublePrecision('subtotal').notNull().default(0),
  taxRatePct: doublePrecision('tax_rate_pct').notNull().default(18),
  taxAmount: doublePrecision('tax_amount').notNull().default(0),
  grandTotal: doublePrecision('grand_total').notNull().default(0),
  amountPaid: doublePrecision('amount_paid').notNull().default(0),
  paidAt: text('paid_at'),
  notes: text('notes').notNull().default(''),
});

export const apiTokens = pgTable('api_tokens', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  label: text('label').notNull(),
  prefix: text('prefix').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  scopesJson: jsonb('scopes_json').notNull().default([]),
  createdBy: text('created_by').notNull().default(''),
  createdAt: text('created_at').notNull(),
  lastUsedAt: text('last_used_at'),
  revokedAt: text('revoked_at'),
});

export const webhookSubscriptions = pgTable('webhook_subscriptions', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  url: text('url').notNull(),
  eventsJson: jsonb('events_json').notNull().default([]),
  secretHash: text('secret_hash').notNull(),
  secretPreview: text('secret_preview').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: text('created_at').notNull(),
  lastTriggeredAt: text('last_triggered_at'),
});

export const webhookDeliveries = pgTable('webhook_deliveries', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  subscriptionId: text('subscription_id').notNull().default(''),
  event: text('event').notNull(),
  targetUrl: text('target_url').notNull(),
  status: text('status').notNull(),
  httpStatus: integer('http_status'),
  signature: text('signature').notNull(),
  attempts: integer('attempts').notNull().default(1),
  payloadJson: jsonb('payload_json').notNull().default({}),
  timestamp: text('timestamp').notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  actorName: text('actor_name').notNull(),
  actorRole: text('actor_role').notNull().default('licensed_surveyor'),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').notNull(),
  summary: text('summary').notNull(),
  timestamp: text('timestamp').notNull(),
});

export const surveys = pgTable('surveys', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  experience: text('experience').notNull().default('professional'),
  projectId: text('project_id'),
  clientId: text('client_id'),
  parcelId: text('parcel_id'),
  parcelRevisionId: text('parcel_revision_id'),
  jobId: text('job_id'),
  title: text('title').notNull(),
  type: text('type').notNull().default('boundary'),
  status: text('status').notNull().default('draft'),
  assigneeName: text('assignee_name').notNull().default(''),
  assigneeEmail: text('assignee_email').notNull().default(''),
  crs: text('crs').notNull().default('EPSG:4326'),
  method: text('method').notNull().default('gps'),
  currentRevisionId: text('current_revision_id').notNull(),
  revisionsJson: jsonb('revisions_json').notNull().default([]),
  syncState: text('sync_state').notNull().default('local'),
  notes: text('notes').notNull().default(''),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const deliverables = pgTable('deliverables', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id')
    .references(() => workspaces.id, { onDelete: 'cascade' })
    .notNull(),
  surveyId: text('survey_id').notNull(),
  surveyRevisionId: text('survey_revision_id').notNull(),
  projectId: text('project_id'),
  clientId: text('client_id'),
  parcelId: text('parcel_id'),
  title: text('title').notNull(),
  format: text('format').notNull().default('deed_plan_pdf'),
  fileVersion: integer('file_version').notNull().default(1),
  status: text('status').notNull().default('ready'),
  watermarked: boolean('watermarked').notNull().default(false),
  generatedBy: text('generated_by').notNull().default(''),
  generatedAt: text('generated_at').notNull(),
  checksumSha256: text('checksum_sha256').notNull().default(''),
});

