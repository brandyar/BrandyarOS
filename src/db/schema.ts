import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface StoredBilingualText {
  fa: string;
  en: string;
}

export interface StoredPartyPhoneContact {
  id: string;
  number: string;
  role: string;
  contactPerson?: string;
}

export interface StoredOrderLine {
  itemId?: string;
  description?: string;
  quantity: number;
  unitPriceCents: number;
}

export interface StoredQuoteLine {
  description: string;
  quantity: number;
  unitPriceCents: number;
  itemId?: string;
}

export interface StoredPurchaseOrderLine {
  itemId: string;
  variantId?: string;
  description: string;
  orderedQty: number;
  receivedQty: number;
  unitCostCents: number;
}

export interface StoredCommissionTier {
  id: string;
  minSalesUsd: number;
  maxSalesUsd?: number | null;
  ratePercent: number;
  bonusUsd?: number;
}

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  subscriptionPlan: text('subscription_plan').notNull().default('free'), // 'free' | 'pro' | 'enterprise'
  subscriptionPlanId: text('subscription_plan_id'),
  subscriptionStatus: text('subscription_status').notNull().default('active'), // 'active' | 'trial' | 'expired' | 'cancelled'
  subscriptionExpiresAt: timestamp('subscription_expires_at', { withTimezone: true }),
  trialUsedAt: timestamp('trial_used_at', { withTimezone: true }),
  desktopOnlineAccess: boolean('desktop_online_access').notNull().default(false),
  maxSeatsOverride: integer('max_seats_override'),
  registeredVia: text('registered_via').notNull().default('web'), // 'web' | 'desktop_offline' | 'desktop_online' | 'admin'
  lastDesktopSyncAt: timestamp('last_desktop_sync_at', { withTimezone: true }),
  subscriptionNotes: text('subscription_notes'),
  stripeCustomerId: text('stripe_customer_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameFa: text('name_fa').notNull(),
  nameEn: text('name_en').notNull(),
  country: text('country').notNull().default('IR'),
  status: text('status').notNull().default('active'), // 'active' | 'suspended'
  subscriptionPlan: text('subscription_plan').notNull().default('free'), // 'free' | 'pro' | 'enterprise'
  subscriptionPlanId: text('subscription_plan_id'),
  subscriptionStatus: text('subscription_status').notNull().default('active'), // 'active' | 'trial' | 'expired' | 'cancelled'
  subscriptionExpiresAt: timestamp('subscription_expires_at', { withTimezone: true }),
  trialUsedAt: timestamp('trial_used_at', { withTimezone: true }),
  maxSeats: integer('max_seats').notNull().default(3),
  ownerUserId: text('owner_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  stripeCustomerId: text('stripe_customer_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workspaces = pgTable(
  'workspaces',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    slug: text('slug').notNull().unique(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    locale: text('locale').notNull().default('fa'),
    calendar: text('calendar').notNull().default('jalali'),
    currency: text('currency').notNull().default('IRT'),
    countryCode: text('country_code').notNull().default('IR'),
    countryPack: text('country_pack').notNull().default('pack-ir-essentials'),
    fiscalYearStartFa: text('fiscal_year_start_fa')
      .notNull()
      .default('فروردین (۱۴۰۵)'),
    fiscalYearStartEn: text('fiscal_year_start_en')
      .notNull()
      .default('January (FY26)'),
    defaultTaxRateBps: integer('default_tax_rate_bps'),
    taxLabelFa: text('tax_label_fa'),
    taxLabelEn: text('tax_label_en'),
    taxInclusive: boolean('tax_inclusive').notNull().default(false),
    timezone: text('timezone').notNull().default('Asia/Tehran'),
    invoicePrefix: text('invoice_prefix').notNull().default('INV'),
    defaultPaymentTermsDays: integer('default_payment_terms_days')
      .notNull()
      .default(14),
    businessLegalName: text('business_legal_name'),
    businessTaxId: text('business_tax_id'),
    businessPhone: text('business_phone'),
    businessEmail: text('business_email'),
    businessAddress: text('business_address'),
    invoiceFooterNote: text('invoice_footer_note'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index('idx_workspaces_org').on(table.organizationId)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    activeWorkspaceId: text('active_workspace_id').references(() => workspaces.id, {
      onDelete: 'set null',
    }),
    tokenHash: text('token_hash').notNull().unique(),
    deviceId: text('device_id'),
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_sessions_user').on(table.userId),
    index('idx_sessions_user_device').on(table.userId, table.deviceId),
  ],
);

export const memberships = pgTable(
  'memberships',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('owner'), // 'owner' | 'admin' | 'manager' | 'member' | 'viewer'
    dataScope: text('data_scope').notNull().default('all'), // 'all' | 'own'
    status: text('status').notNull().default('active'), // 'active' | 'suspended'
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_memberships_ws_user').on(table.workspaceId, table.userId),
    index('idx_memberships_user').on(table.userId),
  ],
);

export const invitations = pgTable(
  'invitations',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id').references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    role: text('role').notNull().default('member'),
    dataScope: text('data_scope').notNull().default('all'), // 'all' | 'own'
    tokenHash: text('token_hash').notNull().unique(),
    tokenHint: text('token_hint').notNull(),
    invitedByUserId: text('invited_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'revoked'
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_invitations_ws').on(table.workspaceId),
    index('idx_invitations_email').on(table.email),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id'),
    workspaceId: text('workspace_id'),
    actorUserId: text('actor_user_id'),
    actorType: text('actor_type').notNull().default('USER'), // 'USER' | 'MCP_AGENT'
    apiKeyId: text('api_key_id'),
    actorEmail: text('actor_email').notNull(),
    actorName: text('actor_name').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    beforeJson: jsonb('before_json').$type<Record<string, unknown> | null>(),
    afterJson: jsonb('after_json').$type<Record<string, unknown> | null>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_logs_ws').on(table.workspaceId),
    index('idx_audit_logs_created').on(table.createdAt),
  ],
);

export interface DesktopDownloadsConfig {
  version?: string;
  releasesUrl?: string;
  windowsUrl?: string;
  macArmUrl?: string;
  macIntelUrl?: string;
  linuxUrl?: string;
}

export const platformSettings = pgTable('platform_settings', {
  id: text('id').primaryKey(), // singleton row 'default'
  instanceNameFa: text('instance_name_fa').notNull().default('برندیار'),
  instanceNameEn: text('instance_name_en').notNull().default('Brandyar'),
  deploymentMode: text('deployment_mode').notNull().default('self_hosted'), // 'self_hosted' | 'cloud'
  allowPublicRegistration: boolean('allow_public_registration').notNull().default(true),
  inviteDeliveryMode: text('invite_delivery_mode').notNull().default('link_only'), // 'link_only' | 'smtp_optional'
  desktopDownloads: jsonb('desktop_downloads')
    .$type<DesktopDownloadsConfig>()
    .notNull()
    .default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const platformLanguages = pgTable('platform_languages', {
  code: text('code').primaryKey(), // e.g. 'fa', 'en', 'ar', 'tr', 'de'
  nameNative: text('name_native').notNull(),
  nameEn: text('name_en').notNull(),
  direction: text('direction').notNull().default('ltr'), // 'rtl' | 'ltr'
  defaultCalendar: text('default_calendar').notNull().default('gregorian'), // 'jalali' | 'gregorian'
  enabled: boolean('enabled').notNull().default(true),
  isSystem: boolean('is_system').notNull().default(false),
  translations: jsonb('translations')
    .$type<Record<string, string>>()
    .notNull()
    .default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workspaceModules = pgTable(
  'workspace_modules',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    moduleId: text('module_id').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_ws_modules_ws_mod').on(table.workspaceId, table.moduleId),
  ],
);

export const parties = pgTable(
  'parties',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    contactFa: text('contact_fa').notNull(),
    contactEn: text('contact_en').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    phones: jsonb('phones').$type<StoredPartyPhoneContact[]>().notNull().default([]),
    cityFa: text('city_fa').notNull(),
    cityEn: text('city_en').notNull(),
    roles: jsonb('roles').$type<string[]>().notNull(),
    source: text('source').notNull().default('direct'),
    leadScore: integer('lead_score').notNull().default(50),
    nextFollowUpAt: timestamp('next_follow_up_at', { withTimezone: true }),
    preferredCurrency: text('preferred_currency'),
    taxId: text('tax_id'),
    taxCountryCode: text('tax_country_code'),
    taxExemptReason: text('tax_exempt_reason'),
    ownerUserId: text('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    lifetimeValueCents: bigint('lifetime_value_cents', { mode: 'number' })
      .notNull()
      .default(0),
    manualLifetimeValueCents: bigint('manual_lifetime_value_cents', { mode: 'number' })
      .notNull()
      .default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_parties_ws').on(table.workspaceId),
    index('idx_parties_ws_owner').on(table.workspaceId, table.ownerUserId),
  ],
);

export const crmDeals = pgTable(
  'crm_deals',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    titleFa: text('title_fa').notNull(),
    titleEn: text('title_en').notNull(),
    stage: text('stage').notNull().default('qualification'), // 'qualification' | 'discovery' | 'proposal' | 'negotiation' | 'won' | 'lost'
    valueCents: bigint('value_cents', { mode: 'number' }).notNull().default(0),
    probability: integer('probability').notNull().default(25),
    expectedCloseAt: timestamp('expected_close_at', { withTimezone: true }).notNull(),
    ownerUserId: text('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    ownerNameFa: text('owner_name_fa').notNull(),
    ownerNameEn: text('owner_name_en').notNull(),
    source: text('source').notNull().default('direct'),
    linkedOrderId: text('linked_order_id'),
    linkedProjectId: text('linked_project_id'),
    linkedQuoteId: text('linked_quote_id'),
    linkedContractId: text('linked_contract_id'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_deals_ws').on(table.workspaceId),
    index('idx_deals_party').on(table.partyId),
    index('idx_deals_ws_owner').on(table.workspaceId, table.ownerUserId),
  ],
);

export const partyNotes = pgTable(
  'party_notes',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'cascade' }),
    dealId: text('deal_id').references(() => crmDeals.id, { onDelete: 'set null' }),
    kind: text('kind').notNull().default('note'), // 'note' | 'call' | 'meeting' | 'email' | 'followup'
    authorName: text('author_name').notNull(),
    content: text('content').notNull(),
    phoneNumber: text('phone_number'),
    phoneRole: text('phone_role'),
    followUpAt: timestamp('follow_up_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_party_notes_ws').on(table.workspaceId),
    index('idx_party_notes_party').on(table.partyId),
  ],
);

export const productCategories = pgTable(
  'product_categories',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    slug: text('slug').notNull(),
    parentId: text('parent_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_product_categories_ws').on(table.workspaceId),
    uniqueIndex('uq_product_categories_ws_slug').on(table.workspaceId, table.slug),
  ],
);

export const catalogItems = pgTable(
  'catalog_items',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    barcode: text('barcode'),
    categoryId: text('category_id').references(() => productCategories.id, {
      onDelete: 'set null',
    }),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    itemType: text('item_type').notNull(),
    unitPriceCents: bigint('unit_price_cents', { mode: 'number' }).notNull(),
    costPriceCents: bigint('cost_price_cents', { mode: 'number' })
      .notNull()
      .default(0),
    trackInventory: boolean('track_inventory').notNull().default(false),
    hasVariants: boolean('has_variants').notNull().default(false),
    stockOnHand: integer('stock_on_hand').notNull().default(0),
    stockReserved: integer('stock_reserved').notNull().default(0),
    reorderPoint: integer('reorder_point').notNull().default(0),
    imageUrl: text('image_url'),
    isPublished: boolean('is_published').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    compareAtPriceCents: bigint('compare_at_price_cents', { mode: 'number' }),
    storeDescriptionFa: text('store_description_fa'),
    storeDescriptionEn: text('store_description_en'),
    storeSlug: text('store_slug'),
    seoTitleFa: text('seo_title_fa'),
    seoTitleEn: text('seo_title_en'),
    seoDescriptionFa: text('seo_description_fa'),
    seoDescriptionEn: text('seo_description_en'),
    projectTemplateTasks: jsonb('project_template_tasks').$type<
      StoredBilingualText[] | null
    >(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_catalog_ws').on(table.workspaceId)],
);

export const productVariants = pgTable(
  'product_variants',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    catalogItemId: text('catalog_item_id')
      .notNull()
      .references(() => catalogItems.id, { onDelete: 'cascade' }),
    sku: text('sku').notNull(),
    barcode: text('barcode'),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    attributes: jsonb('attributes').$type<Record<string, string>>().notNull().default({}),
    priceDeltaCents: bigint('price_delta_cents', { mode: 'number' }).notNull().default(0),
    costPriceCents: bigint('cost_price_cents', { mode: 'number' }).notNull().default(0),
    stockOnHand: integer('stock_on_hand').notNull().default(0),
    stockReserved: integer('stock_reserved').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_product_variants_ws').on(table.workspaceId),
    index('idx_product_variants_item').on(table.catalogItemId),
    uniqueIndex('uq_product_variants_ws_sku').on(table.workspaceId, table.sku),
  ],
);

export const warehouses = pgTable(
  'warehouses',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    cityFa: text('city_fa').notNull(),
    cityEn: text('city_en').notNull(),
    address: text('address'),
    isDefault: boolean('is_default').notNull().default(false),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_warehouses_ws').on(table.workspaceId),
    uniqueIndex('uq_warehouses_ws_code').on(table.workspaceId, table.code),
  ],
);

export const warehouseStocks = pgTable(
  'warehouse_stocks',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    warehouseId: text('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'cascade' }),
    catalogItemId: text('catalog_item_id')
      .notNull()
      .references(() => catalogItems.id, { onDelete: 'cascade' }),
    variantId: text('variant_id'),
    variantKey: text('variant_key').notNull().default(''),
    quantityOnHand: integer('quantity_on_hand').notNull().default(0),
    quantityReserved: integer('quantity_reserved').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_wh_stocks_ws').on(table.workspaceId),
    index('idx_wh_stocks_wh').on(table.warehouseId),
    uniqueIndex('uq_wh_stocks_unique').on(
      table.workspaceId,
      table.warehouseId,
      table.catalogItemId,
      table.variantKey,
    ),
  ],
);

export const stockMovements = pgTable(
  'stock_movements',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    movementType: text('movement_type').notNull(),
    catalogItemId: text('catalog_item_id')
      .notNull()
      .references(() => catalogItems.id, { onDelete: 'cascade' }),
    variantId: text('variant_id'),
    fromWarehouseId: text('from_warehouse_id').references(() => warehouses.id, {
      onDelete: 'set null',
    }),
    toWarehouseId: text('to_warehouse_id').references(() => warehouses.id, {
      onDelete: 'set null',
    }),
    quantity: integer('quantity').notNull(),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    note: text('note'),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_stock_movements_ws').on(table.workspaceId),
    index('idx_stock_movements_item').on(table.catalogItemId),
    index('idx_stock_movements_created').on(table.createdAt),
  ],
);

export const purchaseOrders = pgTable(
  'purchase_orders',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    vendorId: text('vendor_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    warehouseId: text('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    status: text('status').notNull().default('draft'),
    lines: jsonb('lines').$type<StoredPurchaseOrderLine[]>().notNull(),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    expectedDate: timestamp('expected_date', { withTimezone: true }),
    notes: text('notes'),
    linkedBillId: text('linked_bill_id'),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_purchase_orders_ws').on(table.workspaceId),
    index('idx_purchase_orders_vendor').on(table.vendorId),
  ],
);

export const vendorBills = pgTable(
  'vendor_bills',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    vendorId: text('vendor_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    purchaseOrderId: text('purchase_order_id').references(() => purchaseOrders.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('unpaid'),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    paidCents: bigint('paid_cents', { mode: 'number' }).notNull().default(0),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    dueDate: timestamp('due_date', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    notes: text('notes'),
    createdByName: text('created_by_name').notNull(),
  },
  (table) => [
    index('idx_vendor_bills_ws').on(table.workspaceId),
    index('idx_vendor_bills_vendor').on(table.vendorId),
  ],
);

export const vendorBillPayments = pgTable(
  'vendor_bill_payments',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    billId: text('bill_id')
      .notNull()
      .references(() => vendorBills.id, { onDelete: 'cascade' }),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    method: text('method').notNull().default('bank_transfer'),
    reference: text('reference').notNull(),
    note: text('note'),
    paidAt: timestamp('paid_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_vendor_bill_payments_ws').on(table.workspaceId),
    index('idx_vendor_bill_payments_bill').on(table.billId),
  ],
);

export const salesOrders = pgTable(
  'sales_orders',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    warehouseId: text('warehouse_id').references(() => warehouses.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('draft'),
    lines: jsonb('lines').$type<StoredOrderLine[]>().notNull(),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    linkedInvoiceId: text('linked_invoice_id'),
    linkedProjectId: text('linked_project_id'),
    ownerUserId: text('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_orders_ws').on(table.workspaceId),
    index('idx_orders_ws_owner').on(table.workspaceId, table.ownerUserId),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    titleFa: text('title_fa').notNull(),
    titleEn: text('title_en').notNull(),
    description: text('description'),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    linkedOrderId: text('linked_order_id'),
    hourlyRateCents: bigint('hourly_rate_cents', { mode: 'number' })
      .notNull()
      .default(8500),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_projects_ws').on(table.workspaceId)],
);

export const projectTasks = pgTable(
  'project_tasks',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    titleFa: text('title_fa').notNull(),
    titleEn: text('title_en').notNull(),
    assigneeFa: text('assignee_fa').notNull(),
    assigneeEn: text('assignee_en').notNull(),
    status: text('status').notNull().default('todo'),
    priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high' | 'urgent'
    estimatedMinutes: integer('estimated_minutes').notNull().default(120),
    dueDate: timestamp('due_date', { withTimezone: true }).notNull(),
  },
  (table) => [index('idx_tasks_project').on(table.projectId)],
);

export const projectSubtasks = pgTable(
  'project_subtasks',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, {
      onDelete: 'cascade',
    }),
    taskId: text('task_id')
      .notNull()
      .references(() => workspaceTasks.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    completed: boolean('completed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_subtasks_ws').on(table.workspaceId),
    index('idx_subtasks_task').on(table.taskId),
  ],
);

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    accountType: text('account_type').notNull(), // 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_ledger_accounts_ws_code').on(table.workspaceId, table.code),
    index('idx_ledger_accounts_ws').on(table.workspaceId),
  ],
);

export const financeQuotes = pgTable(
  'finance_quotes',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    status: text('status').notNull().default('draft'), // 'draft' | 'sent' | 'accepted' | 'declined' | 'converted'
    lines: jsonb('lines').$type<StoredQuoteLine[]>().notNull(),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    taxTreatment: text('tax_treatment'),
    taxExemptNote: text('tax_exempt_note'),
    customerTaxId: text('customer_tax_id'),
    customerCountryCode: text('customer_country_code'),
    validUntil: timestamp('valid_until', { withTimezone: true }).notNull(),
    notes: text('notes'),
    linkedInvoiceId: text('linked_invoice_id'),
    ownerUserId: text('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_finance_quotes_ws').on(table.workspaceId),
    index('idx_quotes_ws_owner').on(table.workspaceId, table.ownerUserId),
  ],
);

export const invoices = pgTable(
  'invoices',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    orderId: text('order_id').references(() => salesOrders.id, {
      onDelete: 'restrict',
    }),
    projectId: text('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    quoteId: text('quote_id').references(() => financeQuotes.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('unpaid'), // 'unpaid' | 'partial' | 'paid' | 'credited'
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    paidCents: bigint('paid_cents', { mode: 'number' }).notNull().default(0),
    creditedCents: bigint('credited_cents', { mode: 'number' }).notNull().default(0),
    currencyCode: text('currency_code'),
    fxRateMicros: bigint('fx_rate_micros', { mode: 'number' }),
    fxGainLossCents: bigint('fx_gain_loss_cents', { mode: 'number' })
      .notNull()
      .default(0),
    taxTreatment: text('tax_treatment'),
    taxExemptNote: text('tax_exempt_note'),
    customerTaxId: text('customer_tax_id'),
    customerCountryCode: text('customer_country_code'),
    countryPack: text('country_pack').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    dueDate: timestamp('due_date', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    lines: jsonb('lines').$type<StoredQuoteLine[] | null>(),
    notes: text('notes'),
    ownerUserId: text('owner_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    index('idx_invoices_ws').on(table.workspaceId),
    index('idx_invoices_ws_owner').on(table.workspaceId, table.ownerUserId),
  ],
);

export const creditNotes = pgTable(
  'credit_notes',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    reason: text('reason').notNull(),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    refundCents: bigint('refund_cents', { mode: 'number' }).notNull().default(0),
    arReducedCents: bigint('ar_reduced_cents', { mode: 'number' }).notNull().default(0),
    createdByName: text('created_by_name').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_credit_notes_ws').on(table.workspaceId),
    index('idx_credit_notes_invoice').on(table.invoiceId),
  ],
);

export const recurringInvoices = pgTable(
  'recurring_invoices',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    frequency: text('frequency').notNull().default('monthly'), // 'weekly' | 'monthly' | 'quarterly' | 'annual'
    lines: jsonb('lines').$type<StoredQuoteLine[]>().notNull(),
    subtotalCents: bigint('subtotal_cents', { mode: 'number' }).notNull(),
    taxRateBps: integer('tax_rate_bps').notNull(),
    taxCents: bigint('tax_cents', { mode: 'number' }).notNull(),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'paused' | 'completed'
    nextRunDate: timestamp('next_run_date', { withTimezone: true }).notNull(),
    lastGeneratedAt: timestamp('last_generated_at', { withTimezone: true }),
    endDate: timestamp('end_date', { withTimezone: true }),
    generatedCount: integer('generated_count').notNull().default(0),
    notes: text('notes'),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_recurring_invoices_ws').on(table.workspaceId),
    index('idx_recurring_invoices_next').on(table.workspaceId, table.status, table.nextRunDate),
  ],
);

export const invoicePayments = pgTable(
  'invoice_payments',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    method: text('method').notNull().default('bank_transfer'),
    reference: text('reference').notNull(),
    note: text('note'),
    paidAt: timestamp('paid_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_invoice_payments_ws').on(table.workspaceId),
    index('idx_invoice_payments_inv').on(table.invoiceId),
  ],
);

export const financeExpenses = pgTable(
  'finance_expenses',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    vendorName: text('vendor_name').notNull(),
    description: text('description').notNull(),
    accountCode: text('account_code').notNull(),
    projectId: text('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    expenseDate: timestamp('expense_date', { withTimezone: true }).defaultNow().notNull(),
    receiptRef: text('receipt_ref'),
    createdByName: text('created_by_name').notNull(),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_finance_expenses_ws').on(table.workspaceId),
    index('idx_finance_expenses_project').on(table.projectId),
  ],
);

export const timeEntries = pgTable(
  'time_entries',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    taskId: text('task_id').references(() => workspaceTasks.id, {
      onDelete: 'set null',
    }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    userName: text('user_name').notNull(),
    description: text('description').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    durationMinutes: integer('duration_minutes').notNull().default(0),
    billable: boolean('billable').notNull().default(true),
    hourlyRateCents: bigint('hourly_rate_cents', { mode: 'number' })
      .notNull()
      .default(8500),
    invoiceId: text('invoice_id').references(() => invoices.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_time_entries_ws').on(table.workspaceId),
    index('idx_time_entries_project').on(table.projectId),
  ],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    reference: text('reference').notNull(),
    descriptionFa: text('description_fa').notNull(),
    descriptionEn: text('description_en').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_journal_entries_ws').on(table.workspaceId)],
);

export const journalLines = pgTable(
  'journal_lines',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    entryId: text('entry_id')
      .notNull()
      .references(() => journalEntries.id, { onDelete: 'cascade' }),
    accountCode: text('account_code').notNull(),
    accountNameFa: text('account_name_fa').notNull(),
    accountNameEn: text('account_name_en').notNull(),
    debitCents: bigint('debit_cents', { mode: 'number' }).notNull().default(0),
    creditCents: bigint('credit_cents', { mode: 'number' }).notNull().default(0),
  },
  (table) => [index('idx_journal_lines_entry').on(table.entryId)],
);

export const activities = pgTable(
  'activities',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    actorType: text('actor_type').notNull(),
    actorNameFa: text('actor_name_fa').notNull(),
    actorNameEn: text('actor_name_en').notNull(),
    eventName: text('event_name').notNull(),
    summaryFa: text('summary_fa').notNull(),
    summaryEn: text('summary_en').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_activities_ws').on(table.workspaceId)],
);

export const automations = pgTable(
  'automations',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ruleKey: text('rule_key').notNull(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    triggerEvent: text('trigger_event').notNull(),
    conditionFa: text('condition_fa').notNull(),
    conditionEn: text('condition_en').notNull(),
    actionFa: text('action_fa').notNull(),
    actionEn: text('action_en').notNull(),
    targetModule: text('target_module').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    runsCount: integer('runs_count').notNull().default(0),
    isCustom: boolean('is_custom').notNull().default(false),
    actionType: text('action_type').notNull().default('builtin'),
    actionConfig: jsonb('action_config').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [index('idx_automations_ws').on(table.workspaceId)],
);

export const employees = pgTable(
  'employees',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    employeeCode: text('employee_code'),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    roleFa: text('role_fa').notNull(),
    roleEn: text('role_en').notNull(),
    departmentFa: text('department_fa').notNull(),
    departmentEn: text('department_en').notNull(),
    departmentId: text('department_id'),
    email: text('email').notNull(),
    phone: text('phone'),
    status: text('status').notNull().default('active'),
    customRoleId: text('custom_role_id'),
    customPermissions: jsonb('custom_permissions').$type<string[]>().notNull().default([]),
    compensationPlanId: text('compensation_plan_id'),
    compensationType: text('compensation_type').notNull().default('fixed'), // 'fixed' | 'fixed_plus_commission' | 'commission_only'
    commissionTierMode: text('commission_tier_mode').notNull().default('marginal'), // 'marginal' | 'non_marginal' | 'flat'
    baseSalaryCents: bigint('base_salary_cents', { mode: 'number' }).notNull().default(0),
    flatCommissionBps: integer('flat_commission_bps').notNull().default(0),
    commissionTiers: jsonb('commission_tiers').$type<StoredCommissionTier[]>().notNull().default([]),
    monthlySalesCents: bigint('monthly_sales_cents', { mode: 'number' }).notNull().default(0),
    annualLeaveQuotaDays: integer('annual_leave_quota_days').notNull().default(26),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_employees_ws').on(table.workspaceId),
    index('idx_employees_ws_email').on(table.workspaceId, table.email),
  ],
);

export const campaigns = pgTable(
  'campaigns',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    channelFa: text('channel_fa').notNull(),
    channelEn: text('channel_en').notNull(),
    audienceFa: text('audience_fa').notNull(),
    audienceEn: text('audience_en').notNull(),
    sentCount: integer('sent_count').notNull().default(0),
    conversionRateBps: integer('conversion_rate_bps').notNull().default(0),
    status: text('status').notNull().default('active'),
    launchedAt: timestamp('launched_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_campaigns_ws').on(table.workspaceId)],
);

export const fileFolders = pgTable(
  'file_folders',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    createdByUserId: text('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_file_folders_ws').on(table.workspaceId),
    index('idx_file_folders_parent').on(table.parentId),
  ],
);

export const workspaceFiles = pgTable(
  'workspace_files',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    folderId: text('folder_id').references(() => fileFolders.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    currentVersion: integer('current_version').notNull().default(1),
    storageDriver: text('storage_driver').notNull().default('local'),
    storageKey: text('storage_key').notNull(),
    linkedEntityType: text('linked_entity_type'),
    linkedEntityId: text('linked_entity_id'),
    uploadedByUserId: text('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    uploadedByName: text('uploaded_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_workspace_files_ws').on(table.workspaceId),
    index('idx_workspace_files_folder').on(table.folderId),
    index('idx_workspace_files_entity').on(table.linkedEntityType, table.linkedEntityId),
  ],
);

export const fileVersions = pgTable(
  'file_versions',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    fileId: text('file_id')
      .notNull()
      .references(() => workspaceFiles.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    mimeType: text('mime_type').notNull(),
    storageDriver: text('storage_driver').notNull().default('local'),
    storageKey: text('storage_key').notNull(),
    changeNote: text('change_note'),
    uploadedByUserId: text('uploaded_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    uploadedByName: text('uploaded_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_file_versions_ws').on(table.workspaceId),
    index('idx_file_versions_file').on(table.fileId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    recipientUserId: text('recipient_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: text('category').notNull().default('system'),
    titleFa: text('title_fa').notNull(),
    titleEn: text('title_en').notNull(),
    bodyFa: text('body_fa').notNull(),
    bodyEn: text('body_en').notNull(),
    linkSection: text('link_section'),
    linkEntityId: text('link_entity_id'),
    actorName: text('actor_name').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_notifications_recipient').on(table.workspaceId, table.recipientUserId, table.isRead),
    index('idx_notifications_created').on(table.createdAt),
  ],
);

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    inAppCrm: boolean('in_app_crm').notNull().default(true),
    inAppSales: boolean('in_app_sales').notNull().default(true),
    inAppProjects: boolean('in_app_projects').notNull().default(true),
    inAppFinance: boolean('in_app_finance').notNull().default(true),
    inAppFiles: boolean('in_app_files').notNull().default(true),
    inAppSystem: boolean('in_app_system').notNull().default(true),
    emailDigestEnabled: boolean('email_digest_enabled').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_notif_prefs_ws_user').on(table.workspaceId, table.userId),
  ],
);

export const contracts = pgTable(
  'contracts',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    title: text('title').notNull(),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'restrict' }),
    projectId: text('project_id').references(() => projects.id, {
      onDelete: 'set null',
    }),
    dealId: text('deal_id').references(() => crmDeals.id, {
      onDelete: 'set null',
    }),
    fileId: text('file_id').references(() => workspaceFiles.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('draft'),
    billingCycle: text('billing_cycle').notNull().default('one_time'),
    totalCents: bigint('total_cents', { mode: 'number' }).notNull().default(0),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }),
    notes: text('notes'),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_contracts_ws').on(table.workspaceId),
    index('idx_contracts_party').on(table.partyId),
    index('idx_contracts_status').on(table.workspaceId, table.status),
  ],
);

export const contractMilestones = pgTable(
  'contract_milestones',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    contractId: text('contract_id')
      .notNull()
      .references(() => contracts.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull().default(0),
    dueDate: timestamp('due_date', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('pending'),
    invoiceId: text('invoice_id').references(() => invoices.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_contract_milestones_ws').on(table.workspaceId),
    index('idx_contract_milestones_contract').on(table.contractId),
  ],
);

export const workspaceUiConfig = pgTable(
  'workspace_ui_config',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    businessMode: text('business_mode').notNull().default('hybrid'),
    primaryActionMode: text('primary_action_mode').notNull().default('quick_menu'),
    dealConversionTargets: jsonb('deal_conversion_targets')
      .$type<string[]>()
      .notNull()
      .default(['project', 'contract', 'quote', 'order']),
    hiddenNavSections: jsonb('hidden_nav_sections')
      .$type<string[]>()
      .notNull()
      .default([]),
    sidebarOrder: jsonb('sidebar_order')
      .$type<string[]>()
      .notNull()
      .default([]),
    labelOverrides: jsonb('label_overrides')
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_workspace_ui_config_ws').on(table.workspaceId),
  ],
);

export const apiKeys = pgTable(
  'api_keys',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdByUserId: text('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull(),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull().unique(),
    scopes: jsonb('scopes').$type<string[]>().notNull().default([]),
    rateLimitPerMin: integer('rate_limit_per_min').notNull().default(60),
    allowSensitiveActions: boolean('allow_sensitive_actions')
      .notNull()
      .default(false),
    status: text('status').notNull().default('active'), // 'active' | 'revoked'
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    lastUsedIp: text('last_used_ip'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_api_keys_ws').on(table.workspaceId),
    index('idx_api_keys_hash').on(table.keyHash),
  ],
);

export const hrDepartments = pgTable(
  'hr_departments',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    managerEmployeeId: text('manager_employee_id'),
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_hr_departments_ws').on(table.workspaceId),
    uniqueIndex('uq_hr_departments_ws_code').on(table.workspaceId, table.code),
  ],
);

export const hrCustomRoles = pgTable(
  'hr_custom_roles',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    description: text('description'),
    permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
    dataScope: text('data_scope').notNull().default('all'), // 'all' | 'own'
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_hr_custom_roles_ws').on(table.workspaceId)],
);

export const hrCompensationPlans = pgTable(
  'hr_compensation_plans',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    modelType: text('model_type').notNull().default('fixed_plus_commission'), // 'fixed' | 'fixed_plus_commission' | 'commission_only'
    tierMode: text('tier_mode').notNull().default('marginal'), // 'marginal' | 'non_marginal' | 'flat'
    defaultBaseSalaryCents: bigint('default_base_salary_cents', { mode: 'number' })
      .notNull()
      .default(0),
    flatCommissionBps: integer('flat_commission_bps').notNull().default(0),
    tiers: jsonb('tiers').$type<StoredCommissionTier[]>().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_hr_comp_plans_ws').on(table.workspaceId)],
);

export const hrLeaveRequests = pgTable(
  'hr_leave_requests',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    employeeId: text('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    leaveType: text('leave_type').notNull().default('annual'),
    durationUnit: text('duration_unit').notNull().default('daily'), // 'daily' | 'hourly'
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    startTime: text('start_time'),
    endTime: text('end_time'),
    hoursCount: integer('hours_count'),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pending'),
    reviewedByName: text('reviewed_by_name'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_hr_leaves_ws').on(table.workspaceId),
    index('idx_hr_leaves_emp').on(table.employeeId),
  ],
);

export const hrSalaryAdvances = pgTable(
  'hr_salary_advances',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    employeeId: text('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull().default(0),
    reason: text('reason').notNull(),
    repaymentMonth: text('repayment_month'),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'paid'
    reviewedByName: text('reviewed_by_name'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    journalEntryId: text('journal_entry_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_hr_advances_ws').on(table.workspaceId),
    index('idx_hr_advances_emp').on(table.employeeId),
  ],
);

export const hrPayslips = pgTable(
  'hr_payslips',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    number: text('number').notNull(),
    employeeId: text('employee_id')
      .notNull()
      .references(() => employees.id, { onDelete: 'cascade' }),
    periodLabel: text('period_label').notNull(),
    baseSalaryCents: bigint('base_salary_cents', { mode: 'number' }).notNull().default(0),
    salesVolumeCents: bigint('sales_volume_cents', { mode: 'number' }).notNull().default(0),
    commissionCents: bigint('commission_cents', { mode: 'number' }).notNull().default(0),
    bonusCents: bigint('bonus_cents', { mode: 'number' }).notNull().default(0),
    advanceDeductionCents: bigint('advance_deduction_cents', { mode: 'number' }).notNull().default(0),
    otherDeductionCents: bigint('other_deduction_cents', { mode: 'number' }).notNull().default(0),
    netPayableCents: bigint('net_payable_cents', { mode: 'number' }).notNull().default(0),
    status: text('status').notNull().default('issued'), // 'issued' | 'paid'
    notes: text('notes'),
    journalEntryId: text('journal_entry_id'),
    issuedByName: text('issued_by_name'),
    issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_hr_payslips_ws').on(table.workspaceId),
    index('idx_hr_payslips_emp').on(table.employeeId),
  ],
);

export const marketingLeadForms = pgTable(
  'marketing_lead_forms',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    titleFa: text('title_fa').notNull(),
    titleEn: text('title_en').notNull(),
    description: text('description'),
    defaultSource: text('default_source').notNull().default('inbound'),
    campaignId: text('campaign_id').references(() => campaigns.id, {
      onDelete: 'set null',
    }),
    active: boolean('active').notNull().default(true),
    submissionsCount: integer('submissions_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_marketing_forms_ws').on(table.workspaceId),
    uniqueIndex('uq_marketing_forms_slug').on(table.slug),
  ],
);

export const workflowRuns = pgTable(
  'workflow_runs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ruleId: text('rule_id').references(() => automations.id, {
      onDelete: 'set null',
    }),
    ruleNameFa: text('rule_name_fa').notNull(),
    ruleNameEn: text('rule_name_en').notNull(),
    triggerEvent: text('trigger_event').notNull(),
    actionType: text('action_type').notNull().default('builtin'),
    status: text('status').notNull().default('success'),
    summaryFa: text('summary_fa').notNull(),
    summaryEn: text('summary_en').notNull(),
    errorMessage: text('error_message'),
    durationMs: integer('duration_ms').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_workflow_runs_ws').on(table.workspaceId),
    index('idx_workflow_runs_created').on(table.createdAt),
  ],
);

export const projectTaskComments = pgTable(
  'project_task_comments',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    projectId: text('project_id').references(() => projects.id, {
      onDelete: 'cascade',
    }),
    taskId: text('task_id')
      .notNull()
      .references(() => workspaceTasks.id, { onDelete: 'cascade' }),
    authorUserId: text('author_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    authorName: text('author_name').notNull(),
    content: text('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_task_comments_ws').on(table.workspaceId),
    index('idx_task_comments_task').on(table.taskId),
  ],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    issuedByUserId: text('issued_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_pw_reset_user').on(table.userId),
    uniqueIndex('uq_pw_reset_hash').on(table.tokenHash),
  ],
);

export interface StoredSectionBlock {
  id: string;
  type: string;
  visible: boolean;
  settings: Record<string, unknown>;
}

export interface StoredShippingMethod {
  id: string;
  nameFa: string;
  nameEn: string;
  descriptionFa: string;
  descriptionEn: string;
  feeCents: number;
  freeOverCents?: number | null;
  estimatedDays: string;
  enabled: boolean;
}

export const storeConfigs = pgTable(
  'store_configs',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .unique()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull().unique(),
    customDomain: text('custom_domain'),
    customDomainVerified: boolean('custom_domain_verified').notNull().default(false),
    domainVerificationToken: text('domain_verification_token'),
    enabled: boolean('enabled').notNull().default(true),
    themeId: text('theme_id').notNull().default('minimal_apple'),
    brandNameFa: text('brand_name_fa').notNull(),
    brandNameEn: text('brand_name_en').notNull(),
    taglineFa: text('tagline_fa').notNull().default(''),
    taglineEn: text('tagline_en').notNull().default(''),
    logoUrl: text('logo_url'),
    accentColor: text('accent_color').notNull().default('#0071e3'),
    buttonStyle: text('button_style').notNull().default('pill'),
    announcementFa: text('announcement_fa').notNull().default(''),
    announcementEn: text('announcement_en').notNull().default(''),
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    contactAddressFa: text('contact_address_fa').notNull().default(''),
    contactAddressEn: text('contact_address_en').notNull().default(''),
    seoTitleFa: text('seo_title_fa').notNull().default(''),
    seoTitleEn: text('seo_title_en').notNull().default(''),
    seoDescriptionFa: text('seo_description_fa').notNull().default(''),
    seoDescriptionEn: text('seo_description_en').notNull().default(''),
    seoOgImageUrl: text('seo_og_image_url'),
    robotsDisallow: boolean('robots_disallow').notNull().default(false),
    shippingMethods: jsonb('shipping_methods')
      .$type<StoredShippingMethod[]>()
      .notNull()
      .default([]),
    enableCod: boolean('enable_cod').notNull().default(true),
    enableOnlineQuoteAccept: boolean('enable_online_quote_accept').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_store_configs_ws').on(table.workspaceId),
    uniqueIndex('uq_store_configs_slug').on(table.slug),
    index('idx_store_configs_custom_domain').on(table.customDomain),
  ],
);

export const storePages = pgTable(
  'store_pages',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    titleFa: text('title_fa').notNull(),
    titleEn: text('title_en').notNull(),
    isHome: boolean('is_home').notNull().default(false),
    published: boolean('published').notNull().default(true),
    showInNav: boolean('show_in_nav').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    seoTitleFa: text('seo_title_fa').notNull().default(''),
    seoTitleEn: text('seo_title_en').notNull().default(''),
    seoDescriptionFa: text('seo_description_fa').notNull().default(''),
    seoDescriptionEn: text('seo_description_en').notNull().default(''),
    sections: jsonb('sections').$type<StoredSectionBlock[]>().notNull().default([]),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_store_pages_ws').on(table.workspaceId),
    uniqueIndex('uq_store_pages_ws_slug').on(table.workspaceId, table.slug),
  ],
);

export const storeProductReviews = pgTable(
  'store_product_reviews',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    catalogItemId: text('catalog_item_id')
      .notNull()
      .references(() => catalogItems.id, { onDelete: 'cascade' }),
    authorName: text('author_name').notNull(),
    authorEmail: text('author_email'),
    rating: integer('rating').notNull(),
    title: text('title').notNull().default(''),
    comment: text('comment').notNull(),
    verifiedPurchase: boolean('verified_purchase').notNull().default(false),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    replyText: text('reply_text'),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_store_reviews_ws').on(table.workspaceId),
    index('idx_store_reviews_item_status').on(
      table.workspaceId,
      table.catalogItemId,
      table.status,
    ),
  ],
);

export const storeBlogPosts = pgTable(
  'store_blog_posts',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    slug: text('slug').notNull(),
    titleFa: text('title_fa').notNull(),
    titleEn: text('title_en').notNull(),
    excerptFa: text('excerpt_fa').notNull().default(''),
    excerptEn: text('excerpt_en').notNull().default(''),
    bodyFa: text('body_fa').notNull().default(''),
    bodyEn: text('body_en').notNull().default(''),
    coverImageUrl: text('cover_image_url'),
    categoryFa: text('category_fa').notNull().default(''),
    categoryEn: text('category_en').notNull().default(''),
    authorName: text('author_name').notNull().default(''),
    published: boolean('published').notNull().default(true),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    seoTitleFa: text('seo_title_fa').notNull().default(''),
    seoTitleEn: text('seo_title_en').notNull().default(''),
    seoDescriptionFa: text('seo_description_fa').notNull().default(''),
    seoDescriptionEn: text('seo_description_en').notNull().default(''),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_store_blog_ws').on(table.workspaceId),
    uniqueIndex('uq_store_blog_ws_slug').on(table.workspaceId, table.slug),
  ],
);

export const storePaymentGateways = pgTable(
  'store_payment_gateways',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // 'zarinpal' | 'zibal' | 'stripe'
    enabled: boolean('enabled').notNull().default(false),
    sandbox: boolean('sandbox').notNull().default(true),
    labelFa: text('label_fa').notNull(),
    labelEn: text('label_en').notNull(),
    merchantIdEnc: text('merchant_id_enc'),
    merchantIdPreview: text('merchant_id_preview'),
    secretKeyEnc: text('secret_key_enc'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_store_pg_ws').on(table.workspaceId),
    uniqueIndex('uq_store_pg_ws_provider').on(table.workspaceId, table.provider),
  ],
);

export const storePaymentTransactions = pgTable(
  'store_payment_transactions',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    orderId: text('order_id')
      .notNull()
      .references(() => salesOrders.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id').references(() => invoices.id, {
      onDelete: 'set null',
    }),
    partyId: text('party_id').references(() => parties.id, {
      onDelete: 'set null',
    }),
    provider: text('provider').notNull(), // 'zarinpal' | 'zibal' | 'stripe'
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    currency: text('currency').notNull().default('IRT'),
    status: text('status').notNull().default('pending'), // 'pending' | 'paid' | 'failed' | 'cancelled'
    authority: text('authority').notNull(),
    refId: text('ref_id'),
    sandbox: boolean('sandbox').notNull().default(true),
    storeSlug: text('store_slug').notNull(),
    portalRawToken: text('portal_raw_token'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_store_ptx_ws').on(table.workspaceId),
    index('idx_store_ptx_order').on(table.orderId),
    uniqueIndex('uq_store_ptx_authority').on(table.authority),
  ],
);

export const customerPortalTokens = pgTable(
  'customer_portal_tokens',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    partyId: text('party_id')
      .notNull()
      .references(() => parties.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    tokenPrefix: text('token_prefix').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    lastAccessedAt: timestamp('last_accessed_at', { withTimezone: true }),
    createdByUserId: text('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_portal_tokens_ws').on(table.workspaceId),
    index('idx_portal_tokens_party').on(table.partyId),
    uniqueIndex('uq_portal_tokens_hash').on(table.tokenHash),
  ],
);

// --- Treasury, Checks & Dual-Standard E-Invoicing (Iran Moadian / Global UBL 2.1) ---

export const treasuryAccounts = pgTable(
  'treasury_accounts',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    kind: text('kind').notNull().default('bank'), // 'bank' | 'cash' | 'pos' | 'petty_cash'
    bankName: text('bank_name'),
    accountNumber: text('account_number'),
    iban: text('iban'),
    cardNumber: text('card_number'),
    ledgerAccountCode: text('ledger_account_code').notNull().default('1000'),
    openingBalanceCents: bigint('opening_balance_cents', { mode: 'number' })
      .notNull()
      .default(0),
    currentBalanceCents: bigint('current_balance_cents', { mode: 'number' })
      .notNull()
      .default(0),
    currency: text('currency').notNull().default('IRT'),
    isDefault: boolean('is_default').notNull().default(false),
    status: text('status').notNull().default('active'), // 'active' | 'archived'
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_treasury_accounts_ws').on(table.workspaceId)],
);

export const treasuryChecks = pgTable(
  'treasury_checks',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    direction: text('direction').notNull().default('receivable'), // 'receivable' | 'payable'
    checkNumber: text('check_number').notNull(),
    sayadId: text('sayad_id'),
    bankName: text('bank_name').notNull(),
    branchName: text('branch_name'),
    issuerName: text('issuer_name').notNull(),
    partyId: text('party_id').references(() => parties.id, {
      onDelete: 'set null',
    }),
    invoiceId: text('invoice_id').references(() => invoices.id, {
      onDelete: 'set null',
    }),
    treasuryAccountId: text('treasury_account_id').references(
      () => treasuryAccounts.id,
      { onDelete: 'set null' },
    ),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    issueDate: timestamp('issue_date', { withTimezone: true }).defaultNow().notNull(),
    dueDate: timestamp('due_date', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('registered'), // 'registered' | 'in_bank' | 'cleared' | 'bounced' | 'endorsed' | 'cancelled'
    clearedAt: timestamp('cleared_at', { withTimezone: true }),
    journalEntryId: text('journal_entry_id').references(() => journalEntries.id, {
      onDelete: 'set null',
    }),
    notes: text('notes'),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_treasury_checks_ws').on(table.workspaceId),
    index('idx_treasury_checks_due').on(table.workspaceId, table.dueDate),
  ],
);

export const treasuryTransactions = pgTable(
  'treasury_transactions',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    treasuryAccountId: text('treasury_account_id')
      .notNull()
      .references(() => treasuryAccounts.id, { onDelete: 'cascade' }),
    counterpartAccountId: text('counterpart_account_id').references(
      () => treasuryAccounts.id,
      { onDelete: 'set null' },
    ),
    direction: text('direction').notNull().default('inflow'), // 'inflow' | 'outflow' | 'transfer'
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    sourceCurrency: text('source_currency'),
    targetCurrency: text('target_currency'),
    fxRateMicros: bigint('fx_rate_micros', { mode: 'number' }),
    targetAmountCents: bigint('target_amount_cents', { mode: 'number' }),
    reference: text('reference').notNull(),
    description: text('description').notNull(),
    partyId: text('party_id').references(() => parties.id, {
      onDelete: 'set null',
    }),
    invoiceId: text('invoice_id').references(() => invoices.id, {
      onDelete: 'set null',
    }),
    checkId: text('check_id').references(() => treasuryChecks.id, {
      onDelete: 'set null',
    }),
    journalEntryId: text('journal_entry_id').references(() => journalEntries.id, {
      onDelete: 'set null',
    }),
    reconciled: boolean('reconciled').notNull().default(false),
    reconciledAt: timestamp('reconciled_at', { withTimezone: true }),
    txDate: timestamp('tx_date', { withTimezone: true }).defaultNow().notNull(),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_treasury_tx_ws').on(table.workspaceId),
    index('idx_treasury_tx_account').on(table.treasuryAccountId),
  ],
);

export const taxComplianceProfiles = pgTable('tax_compliance_profiles', {
  workspaceId: text('workspace_id')
    .primaryKey()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  legalName: text('legal_name').notNull().default(''),
  economicCode: text('economic_code').notNull().default(''),
  nationalId: text('national_id').notNull().default(''),
  branchCode: text('branch_code').notNull().default('0000'),
  postalCode: text('postal_code').notNull().default(''),
  address: text('address').notNull().default(''),
  moadianMemoryId: text('moadian_memory_id').notNull().default(''),
  moadianMode: text('moadian_mode').notNull().default('sandbox'),
  globalScheme: text('global_scheme').notNull().default('UBL_2_1'),
  peppolEndpointId: text('peppol_endpoint_id').notNull().default(''),
  defaultInvoiceType: integer('default_invoice_type').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const invoiceESubmissions = pgTable(
  'invoice_e_submissions',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    standard: text('standard').notNull().default('ir_moadian'),
    taxId: text('tax_id').notNull(),
    invoiceType: integer('invoice_type').notNull().default(1),
    buyerTaxId: text('buyer_tax_id'),
    buyerNationalId: text('buyer_national_id'),
    status: text('status').notNull().default('ready'),
    referenceNumber: text('reference_number'),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
    errorMessage: text('error_message'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_invoice_esub_ws').on(table.workspaceId),
    uniqueIndex('uq_invoice_esub_ws_inv').on(table.workspaceId, table.invoiceId),
  ],
);

// --- Platform Subscription Plans, Billing Gateways (Zibal, Stripe, PayPal) & Payments ---
export const subscriptionPlans = pgTable(
  'subscription_plans',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    tier: text('tier').notNull().default('pro'), // 'free' | 'pro' | 'enterprise'
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    descriptionFa: text('description_fa').notNull().default(''),
    descriptionEn: text('description_en').notNull().default(''),
    badgeFa: text('badge_fa'),
    badgeEn: text('badge_en'),
    priceMonthlyIrt: bigint('price_monthly_irt', { mode: 'number' }).notNull().default(0),
    priceAnnualIrt: bigint('price_annual_irt', { mode: 'number' }).notNull().default(0),
    priceMonthlyUsdCents: integer('price_monthly_usd_cents').notNull().default(0),
    priceAnnualUsdCents: integer('price_annual_usd_cents').notNull().default(0),
    priceMonthlyEurCents: integer('price_monthly_eur_cents').notNull().default(0),
    priceAnnualEurCents: integer('price_annual_eur_cents').notNull().default(0),
    includedSeats: integer('included_seats').notNull().default(3),
    extraSeatMonthlyIrt: bigint('extra_seat_monthly_irt', { mode: 'number' }).notNull().default(0),
    extraSeatAnnualIrt: bigint('extra_seat_annual_irt', { mode: 'number' }).notNull().default(0),
    extraSeatMonthlyUsdCents: integer('extra_seat_monthly_usd_cents').notNull().default(0),
    extraSeatAnnualUsdCents: integer('extra_seat_annual_usd_cents').notNull().default(0),
    extraSeatMonthlyEurCents: integer('extra_seat_monthly_eur_cents').notNull().default(0),
    extraSeatAnnualEurCents: integer('extra_seat_annual_eur_cents').notNull().default(0),
    maxSeats: integer('max_seats').notNull().default(3),
    allowsDesktopOnline: boolean('allows_desktop_online').notNull().default(false),
    allowsCloudSync: boolean('allows_cloud_sync').notNull().default(false),
    allowsStorefront: boolean('allows_storefront').notNull().default(false),
    trialDays: integer('trial_days').notNull().default(0),
    featuresFa: jsonb('features_fa').$type<string[]>().notNull().default([]),
    featuresEn: jsonb('features_en').$type<string[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    isFeatured: boolean('is_featured').notNull().default(false),
    isSystem: boolean('is_system').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_subscription_plans_code').on(table.code),
    index('idx_subscription_plans_sort').on(table.sortOrder),
  ],
);

export const platformPaymentGateways = pgTable('platform_payment_gateways', {
  provider: text('provider').primaryKey(), // 'zibal' | 'stripe' | 'paypal'
  market: text('market').notNull().default('global'), // 'iran' | 'global'
  enabled: boolean('enabled').notNull().default(false),
  sandbox: boolean('sandbox').notNull().default(true),
  labelFa: text('label_fa').notNull(),
  labelEn: text('label_en').notNull(),
  supportedCurrencies: jsonb('supported_currencies')
    .$type<string[]>()
    .notNull()
    .default([]),
  merchantIdEnc: text('merchant_id_enc'),
  merchantIdPreview: text('merchant_id_preview'),
  secretKeyEnc: text('secret_key_enc'),
  webhookSecretEnc: text('webhook_secret_enc'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const subscriptionPayments = pgTable(
  'subscription_payments',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    organizationId: text('organization_id').references(() => organizations.id, {
      onDelete: 'set null',
    }),
    workspaceId: text('workspace_id'),
    planId: text('plan_id')
      .notNull()
      .references(() => subscriptionPlans.id, { onDelete: 'restrict' }),
    planCode: text('plan_code').notNull(),
    billingCycle: text('billing_cycle').notNull().default('monthly'), // 'monthly' | 'annual'
    seatCount: integer('seat_count').notNull().default(3),
    checkoutMode: text('checkout_mode').notNull().default('plan'), // 'plan' | 'add_seats'
    market: text('market').notNull().default('iran'), // 'iran' | 'global'
    provider: text('provider').notNull(), // 'zibal' | 'stripe' | 'paypal'
    currency: text('currency').notNull().default('IRT'), // 'IRT' | 'USD' | 'EUR'
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'paid' | 'failed' | 'cancelled'
    authority: text('authority').notNull().unique(),
    refId: text('ref_id'),
    sandbox: boolean('sandbox').notNull().default(true),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_sub_payments_user').on(table.userId),
    index('idx_sub_payments_created').on(table.createdAt),
    uniqueIndex('uq_sub_payments_authority').on(table.authority),
  ],
);

export const platformEmailSettings = pgTable('platform_email_settings', {
  id: text('id').primaryKey(), // singleton row 'default'
  enabled: boolean('enabled').notNull().default(false),
  provider: text('provider').notNull().default('sender'), // 'sender' | 'resend' | 'brevo' | 'smtp'
  fromName: text('from_name').notNull().default('Brandyar'),
  fromEmail: text('from_email').notNull().default(''),
  replyToEmail: text('reply_to_email'),
  apiKeyEnc: text('api_key_enc'),
  apiKeyPreview: text('api_key_preview'),
  smtpHost: text('smtp_host'),
  smtpPort: integer('smtp_port').notNull().default(587),
  smtpSecure: boolean('smtp_secure').notNull().default(false),
  smtpUser: text('smtp_user'),
  smtpPassEnc: text('smtp_pass_enc'),
  smtpPassPreview: text('smtp_pass_preview'),
  lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
  lastTestStatus: text('last_test_status'), // 'ok' | 'error'
  lastTestMessage: text('last_test_message'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const workspaceFxRates = pgTable(
  'workspace_fx_rates',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    currencyCode: text('currency_code').notNull(), // 'USD' | 'EUR' | 'GBP' | 'AED' | 'SAR' | 'TRY' | 'CAD' | 'AUD' | 'IRT'
    ratePerUsdMicros: bigint('rate_per_usd_micros', { mode: 'number' }).notNull(),
    source: text('source').notNull().default('manual'), // 'live' | 'manual' | 'default'
    updatedByName: text('updated_by_name'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_workspace_fx_ws').on(table.workspaceId),
    uniqueIndex('uq_workspace_fx_ws_currency').on(
      table.workspaceId,
      table.currencyCode,
    ),
  ],
);

export const invoicePaymentLinks = pgTable(
  'invoice_payment_links',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    provider: text('provider').notNull().default('stripe'), // 'stripe' | 'paypal'
    currencyCode: text('currency_code').notNull().default('USD'),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(), // USD cents equivalent
    billedAmountMinor: bigint('billed_amount_minor', { mode: 'number' }).notNull(), // minor units in currencyCode
    feeCents: bigint('fee_cents', { mode: 'number' }).notNull().default(0),
    status: text('status').notNull().default('active'), // 'active' | 'pending' | 'paid' | 'expired' | 'cancelled'
    gatewaySessionId: text('gateway_session_id'),
    gatewayPaymentUrl: text('gateway_payment_url'),
    refId: text('ref_id'),
    sandbox: boolean('sandbox').notNull().default(true),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_inv_pay_links_ws').on(table.workspaceId),
    index('idx_inv_pay_links_inv').on(table.invoiceId),
    uniqueIndex('uq_inv_pay_links_token').on(table.token),
  ],
);

export const workspaceTasks = pgTable(
  'workspace_tasks',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    taskType: text('task_type').notNull().default('todo'), // 'todo' | 'followup' | 'call' | 'meeting' | 'email'
    status: text('status').notNull().default('todo'), // 'todo' | 'in_progress' | 'done'
    priority: text('priority').notNull().default('medium'), // 'low' | 'medium' | 'high' | 'urgent'
    entityType: text('entity_type').notNull().default('general'), // 'general' | 'party' | 'deal' | 'project' | 'invoice' | 'contract' | 'order'
    entityId: text('entity_id'),
    assigneeUserId: text('assignee_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    assigneeName: text('assignee_name'),
    createdByUserId: text('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    estimatedMinutes: integer('estimated_minutes').notNull().default(120),
    dueAt: timestamp('due_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    outcomeNote: text('outcome_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ws_tasks_ws').on(table.workspaceId),
    index('idx_ws_tasks_due').on(table.workspaceId, table.status, table.dueAt),
    index('idx_ws_tasks_entity').on(table.workspaceId, table.entityType, table.entityId),
    index('idx_ws_tasks_assignee').on(table.workspaceId, table.assigneeUserId),
  ],
);

export const aiThreads = pgTable(
  'ai_threads',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('New conversation'),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    entityLabel: text('entity_label'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_threads_ws_user').on(table.workspaceId, table.userId, table.updatedAt),
    index('idx_ai_threads_entity').on(table.workspaceId, table.entityType, table.entityId),
  ],
);

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: text('id').primaryKey(),
    threadId: text('thread_id')
      .notNull()
      .references(() => aiThreads.id, { onDelete: 'cascade' }),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    text: text('text').notNull(),
    attachmentsJson: jsonb('attachments_json').$type<
      Array<{ name: string; mimeType: string; kind: 'image' | 'document' | 'audio' }>
    >(),
    toolTracesJson: jsonb('tool_traces_json').$type<unknown[]>(),
    pendingActionsJson: jsonb('pending_actions_json').$type<unknown[]>(),
    cardsJson: jsonb('cards_json').$type<unknown[]>(),
    navigationJson: jsonb('navigation_json').$type<Record<string, unknown> | null>(),
    mutated: boolean('mutated').notNull().default(false),
    feedback: text('feedback'),
    model: text('model'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_messages_thread').on(table.threadId, table.createdAt),
    index('idx_ai_messages_ws').on(table.workspaceId),
  ],
);

export const aiPendingActions = pgTable(
  'ai_pending_actions',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    threadId: text('thread_id').references(() => aiThreads.id, {
      onDelete: 'set null',
    }),
    messageId: text('message_id'),
    toolName: text('tool_name').notNull(),
    labelFa: text('label_fa').notNull(),
    labelEn: text('label_en').notNull(),
    summaryFa: text('summary_fa').notNull(),
    summaryEn: text('summary_en').notNull(),
    argsJson: jsonb('args_json').$type<Record<string, unknown>>().notNull(),
    previewJson: jsonb('preview_json').$type<Record<string, unknown>>(),
    status: text('status').notNull().default('pending'),
    resultJson: jsonb('result_json').$type<Record<string, unknown>>(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_ai_pending_ws_user').on(table.workspaceId, table.userId, table.status),
  ],
);

export const aiWorkspaceMemory = pgTable(
  'ai_workspace_memory',
  {
    id: text('id').primaryKey(),
    workspaceId: text('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    category: text('category').notNull().default('general'),
    title: text('title').notNull(),
    content: text('content').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_ai_memory_ws').on(table.workspaceId, table.enabled),
  ],
);



