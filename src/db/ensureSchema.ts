import { getPool } from './index.ts';
import { isDesktopEdition } from '../server/edition.ts';

let schemaReadyPromise: Promise<void> | null = null;

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'active',
    subscription_plan TEXT NOT NULL DEFAULT 'free',
    subscription_status TEXT NOT NULL DEFAULT 'active',
    subscription_expires_at TIMESTAMPTZ,
    trial_used_at TIMESTAMPTZ,
    desktop_online_access BOOLEAN NOT NULL DEFAULT FALSE,
    max_seats_override INTEGER,
    registered_via TEXT NOT NULL DEFAULT 'web',
    last_desktop_sync_at TIMESTAMPTZ,
    subscription_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'active';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_used_at TIMESTAMPTZ;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS desktop_online_access BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS max_seats_override INTEGER;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS registered_via TEXT NOT NULL DEFAULT 'web';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_desktop_sync_at TIMESTAMPTZ;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_notes TEXT;`,
  `CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    country TEXT NOT NULL DEFAULT 'IR',
    status TEXT NOT NULL DEFAULT 'active',
    subscription_plan TEXT NOT NULL DEFAULT 'free',
    subscription_status TEXT NOT NULL DEFAULT 'active',
    subscription_expires_at TIMESTAMPTZ,
    trial_used_at TIMESTAMPTZ,
    max_seats INTEGER NOT NULL DEFAULT 3,
    owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free';`,
  `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS subscription_status TEXT NOT NULL DEFAULT 'active';`,
  `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS subscription_expires_at TIMESTAMPTZ;`,
  `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS trial_used_at TIMESTAMPTZ;`,
  `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS max_seats INTEGER NOT NULL DEFAULT 3;`,
  `CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
    slug TEXT NOT NULL UNIQUE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    locale TEXT NOT NULL DEFAULT 'fa',
    calendar TEXT NOT NULL DEFAULT 'jalali',
    currency TEXT NOT NULL DEFAULT 'IRT',
    country_pack TEXT NOT NULL DEFAULT 'pack-ir-essentials',
    fiscal_year_start_fa TEXT NOT NULL DEFAULT 'فروردین (۱۴۰۵)',
    fiscal_year_start_en TEXT NOT NULL DEFAULT 'January (FY26)',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS country_code TEXT NOT NULL DEFAULT 'IR';`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS default_tax_rate_bps INTEGER;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tax_label_fa TEXT;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tax_label_en TEXT;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS tax_inclusive BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'Asia/Tehran';`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_prefix TEXT NOT NULL DEFAULT 'INV';`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS default_payment_terms_days INTEGER NOT NULL DEFAULT 14;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS business_legal_name TEXT;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS business_tax_id TEXT;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS business_phone TEXT;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS business_email TEXT;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS business_address TEXT;`,
  `ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS invoice_footer_note TEXT;`,
  `CREATE INDEX IF NOT EXISTS idx_workspaces_org ON workspaces(organization_id);`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    active_workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL,
    token_hash TEXT NOT NULL UNIQUE,
    device_id TEXT,
    user_agent TEXT,
    ip_address TEXT,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS active_workspace_id TEXT REFERENCES workspaces(id) ON DELETE SET NULL;`,
  `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS device_id TEXT;`,
  `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS user_agent TEXT;`,
  `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ip_address TEXT;`,
  `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user_device ON sessions(user_id, device_id);`,
  `CREATE TABLE IF NOT EXISTS memberships (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'owner',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_memberships_ws_user ON memberships(workspace_id, user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_memberships_user ON memberships(user_id);`,
  `CREATE TABLE IF NOT EXISTS invitations (
    id TEXT PRIMARY KEY,
    organization_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    token_hash TEXT NOT NULL UNIQUE,
    token_hint TEXT NOT NULL,
    invited_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_invitations_ws ON invitations(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_invitations_email ON invitations(email);`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    organization_id TEXT,
    workspace_id TEXT,
    actor_user_id TEXT,
    actor_type TEXT NOT NULL DEFAULT 'USER',
    api_key_id TEXT,
    actor_email TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    before_json JSONB,
    after_json JSONB,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_type TEXT NOT NULL DEFAULT 'USER';`,
  `ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS api_key_id TEXT;`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_ws ON audit_logs(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_ws_created ON audit_logs(workspace_id, created_at DESC);`,
  `CREATE TABLE IF NOT EXISTS platform_settings (
    id TEXT PRIMARY KEY,
    instance_name_fa TEXT NOT NULL DEFAULT 'برندیار',
    instance_name_en TEXT NOT NULL DEFAULT 'Brandyar',
    deployment_mode TEXT NOT NULL DEFAULT 'self_hosted',
    allow_public_registration BOOLEAN NOT NULL DEFAULT TRUE,
    invite_delivery_mode TEXT NOT NULL DEFAULT 'link_only',
    desktop_downloads JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS desktop_downloads JSONB NOT NULL DEFAULT '{}'::jsonb;`,
  `INSERT INTO platform_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;`,
  `CREATE TABLE IF NOT EXISTS platform_languages (
    code TEXT PRIMARY KEY,
    name_native TEXT NOT NULL,
    name_en TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'ltr',
    default_calendar TEXT NOT NULL DEFAULT 'gregorian',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    translations JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `INSERT INTO platform_languages (code, name_native, name_en, direction, default_calendar, enabled, is_system, translations)
   VALUES
     ('fa', 'فارسی', 'Persian', 'rtl', 'jalali', TRUE, TRUE, '{}'::jsonb),
     ('en', 'English', 'English', 'ltr', 'gregorian', TRUE, TRUE, '{}'::jsonb),
     ('de', 'Deutsch', 'German', 'ltr', 'gregorian', TRUE, TRUE, '{}'::jsonb),
     ('it', 'Italiano', 'Italian', 'ltr', 'gregorian', TRUE, TRUE, '{}'::jsonb),
     ('es', 'Español', 'Spanish', 'ltr', 'gregorian', TRUE, TRUE, '{}'::jsonb)
   ON CONFLICT (code) DO UPDATE SET is_system = TRUE;`,
  `CREATE TABLE IF NOT EXISTS workspace_modules (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    module_id TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_ws_modules_ws_mod ON workspace_modules(workspace_id, module_id);`,
  `CREATE TABLE IF NOT EXISTS parties (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    contact_fa TEXT NOT NULL,
    contact_en TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    city_fa TEXT NOT NULL,
    city_en TEXT NOT NULL,
    roles JSONB NOT NULL,
    source TEXT NOT NULL DEFAULT 'direct',
    lead_score INTEGER NOT NULL DEFAULT 50,
    next_follow_up_at TIMESTAMPTZ,
    lifetime_value_cents BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'direct';`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS lead_score INTEGER NOT NULL DEFAULT 50;`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS next_follow_up_at TIMESTAMPTZ;`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS phones JSONB NOT NULL DEFAULT '[]'::jsonb;`,
  `CREATE INDEX IF NOT EXISTS idx_parties_ws ON parties(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS crm_deals (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'qualification',
    value_cents BIGINT NOT NULL DEFAULT 0,
    probability INTEGER NOT NULL DEFAULT 25,
    expected_close_at TIMESTAMPTZ NOT NULL,
    owner_name_fa TEXT NOT NULL,
    owner_name_en TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'direct',
    linked_order_id TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_deals_ws ON crm_deals(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_deals_party ON crm_deals(party_id);`,
  `CREATE TABLE IF NOT EXISTS party_notes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
    deal_id TEXT REFERENCES crm_deals(id) ON DELETE SET NULL,
    kind TEXT NOT NULL DEFAULT 'note',
    author_name TEXT NOT NULL,
    content TEXT NOT NULL,
    phone_number TEXT,
    phone_role TEXT,
    follow_up_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE party_notes ADD COLUMN IF NOT EXISTS phone_number TEXT;`,
  `ALTER TABLE party_notes ADD COLUMN IF NOT EXISTS phone_role TEXT;`,
  `CREATE INDEX IF NOT EXISTS idx_party_notes_ws ON party_notes(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_party_notes_party ON party_notes(party_id);`,
  `CREATE TABLE IF NOT EXISTS catalog_items (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    sku TEXT NOT NULL,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    item_type TEXT NOT NULL,
    unit_price_cents BIGINT NOT NULL,
    track_inventory BOOLEAN NOT NULL DEFAULT FALSE,
    stock_on_hand INTEGER NOT NULL DEFAULT 0,
    stock_reserved INTEGER NOT NULL DEFAULT 0,
    reorder_point INTEGER NOT NULL DEFAULT 0,
    image_url TEXT,
    project_template_tasks JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_ws ON catalog_items(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS sales_orders (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'draft',
    lines JSONB NOT NULL,
    subtotal_cents BIGINT NOT NULL,
    tax_rate_bps INTEGER NOT NULL,
    tax_cents BIGINT NOT NULL,
    total_cents BIGINT NOT NULL,
    linked_invoice_id TEXT,
    linked_project_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    confirmed_at TIMESTAMPTZ
  );`,
  `CREATE INDEX IF NOT EXISTS idx_orders_ws ON sales_orders(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    description TEXT,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    linked_order_id TEXT,
    hourly_rate_cents BIGINT NOT NULL DEFAULT 8500,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE projects ADD COLUMN IF NOT EXISTS description TEXT;`,
  `ALTER TABLE projects ADD COLUMN IF NOT EXISTS hourly_rate_cents BIGINT NOT NULL DEFAULT 8500;`,
  `CREATE INDEX IF NOT EXISTS idx_projects_ws ON projects(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS project_tasks (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    assignee_fa TEXT NOT NULL,
    assignee_en TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo',
    priority TEXT NOT NULL DEFAULT 'medium',
    estimated_minutes INTEGER NOT NULL DEFAULT 120,
    due_date TIMESTAMPTZ NOT NULL
  );`,
  `ALTER TABLE project_tasks ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'medium';`,
  `ALTER TABLE project_tasks ADD COLUMN IF NOT EXISTS estimated_minutes INTEGER NOT NULL DEFAULT 120;`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_project ON project_tasks(project_id);`,
  `CREATE TABLE IF NOT EXISTS project_subtasks (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    completed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_subtasks_ws ON project_subtasks(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_subtasks_task ON project_subtasks(task_id);`,
  `CREATE TABLE IF NOT EXISTS ledger_accounts (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    account_type TEXT NOT NULL,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workspace_id, code)
  );`,
  `CREATE INDEX IF NOT EXISTS idx_ledger_accounts_ws ON ledger_accounts(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS finance_quotes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'draft',
    lines JSONB NOT NULL,
    subtotal_cents BIGINT NOT NULL,
    tax_rate_bps INTEGER NOT NULL,
    tax_cents BIGINT NOT NULL,
    total_cents BIGINT NOT NULL,
    valid_until TIMESTAMPTZ NOT NULL,
    notes TEXT,
    linked_invoice_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_finance_quotes_ws ON finance_quotes(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    order_id TEXT REFERENCES sales_orders(id) ON DELETE RESTRICT,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    quote_id TEXT REFERENCES finance_quotes(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'unpaid',
    subtotal_cents BIGINT NOT NULL,
    tax_rate_bps INTEGER NOT NULL,
    tax_cents BIGINT NOT NULL,
    total_cents BIGINT NOT NULL,
    paid_cents BIGINT NOT NULL DEFAULT 0,
    country_pack TEXT NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_date TIMESTAMPTZ,
    paid_at TIMESTAMPTZ
  );`,
  `ALTER TABLE invoices ALTER COLUMN order_id DROP NOT NULL;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS quote_id TEXT REFERENCES finance_quotes(id) ON DELETE SET NULL;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS paid_cents BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS credited_cents BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS due_date TIMESTAMPTZ;`,
  `UPDATE invoices SET paid_cents = total_cents WHERE status = 'paid' AND paid_cents = 0;`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_ws ON invoices(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS credit_notes (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    reason TEXT NOT NULL,
    subtotal_cents BIGINT NOT NULL,
    tax_rate_bps INTEGER NOT NULL,
    tax_cents BIGINT NOT NULL,
    total_cents BIGINT NOT NULL,
    refund_cents BIGINT NOT NULL DEFAULT 0,
    ar_reduced_cents BIGINT NOT NULL DEFAULT 0,
    created_by_name TEXT NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_credit_notes_ws ON credit_notes(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_credit_notes_invoice ON credit_notes(invoice_id);`,
  `CREATE TABLE IF NOT EXISTS recurring_invoices (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    frequency TEXT NOT NULL DEFAULT 'monthly',
    lines JSONB NOT NULL,
    subtotal_cents BIGINT NOT NULL,
    tax_rate_bps INTEGER NOT NULL,
    tax_cents BIGINT NOT NULL,
    total_cents BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    next_run_date TIMESTAMPTZ NOT NULL,
    last_generated_at TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    generated_count INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_recurring_invoices_ws ON recurring_invoices(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_recurring_invoices_next ON recurring_invoices(workspace_id, status, next_run_date);`,
  `CREATE TABLE IF NOT EXISTS invoice_payments (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    amount_cents BIGINT NOT NULL,
    method TEXT NOT NULL DEFAULT 'bank_transfer',
    reference TEXT NOT NULL,
    note TEXT,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_invoice_payments_ws ON invoice_payments(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_invoice_payments_inv ON invoice_payments(invoice_id);`,
  `CREATE TABLE IF NOT EXISTS finance_expenses (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    vendor_name TEXT NOT NULL,
    description TEXT NOT NULL,
    account_code TEXT NOT NULL,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    amount_cents BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    expense_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    receipt_ref TEXT,
    created_by_name TEXT NOT NULL,
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_finance_expenses_ws ON finance_expenses(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_finance_expenses_project ON finance_expenses(project_id);`,
  `CREATE TABLE IF NOT EXISTS time_entries (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    task_id TEXT REFERENCES project_tasks(id) ON DELETE SET NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    user_name TEXT NOT NULL,
    description TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    duration_minutes INTEGER NOT NULL DEFAULT 0,
    billable BOOLEAN NOT NULL DEFAULT TRUE,
    hourly_rate_cents BIGINT NOT NULL DEFAULT 8500,
    invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_time_entries_ws ON time_entries(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_time_entries_project ON time_entries(project_id);`,
  `CREATE TABLE IF NOT EXISTS journal_entries (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    reference TEXT NOT NULL,
    description_fa TEXT NOT NULL,
    description_en TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_journal_entries_ws ON journal_entries(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS journal_lines (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    account_code TEXT NOT NULL,
    account_name_fa TEXT NOT NULL,
    account_name_en TEXT NOT NULL,
    debit_cents BIGINT NOT NULL DEFAULT 0,
    credit_cents BIGINT NOT NULL DEFAULT 0
  );`,
  `CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines(entry_id);`,
  `CREATE TABLE IF NOT EXISTS activities (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    actor_type TEXT NOT NULL,
    actor_name_fa TEXT NOT NULL,
    actor_name_en TEXT NOT NULL,
    event_name TEXT NOT NULL,
    summary_fa TEXT NOT NULL,
    summary_en TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_activities_ws ON activities(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS automations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    rule_key TEXT NOT NULL,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    trigger_event TEXT NOT NULL,
    condition_fa TEXT NOT NULL,
    condition_en TEXT NOT NULL,
    action_fa TEXT NOT NULL,
    action_en TEXT NOT NULL,
    target_module TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    runs_count INTEGER NOT NULL DEFAULT 0
  );`,
  `CREATE INDEX IF NOT EXISTS idx_automations_ws ON automations(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    role_fa TEXT NOT NULL,
    role_en TEXT NOT NULL,
    department_fa TEXT NOT NULL,
    department_en TEXT NOT NULL,
    email TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_employees_ws ON employees(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    channel_fa TEXT NOT NULL,
    channel_en TEXT NOT NULL,
    audience_fa TEXT NOT NULL,
    audience_en TEXT NOT NULL,
    sent_count INTEGER NOT NULL DEFAULT 0,
    conversion_rate_bps INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    launched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_campaigns_ws ON campaigns(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS file_folders (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    parent_id TEXT,
    name TEXT NOT NULL,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_file_folders_ws ON file_folders(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_file_folders_parent ON file_folders(parent_id);`,
  `CREATE TABLE IF NOT EXISTS workspace_files (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    folder_id TEXT REFERENCES file_folders(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    current_version INTEGER NOT NULL DEFAULT 1,
    storage_driver TEXT NOT NULL DEFAULT 'local',
    storage_key TEXT NOT NULL,
    linked_entity_type TEXT,
    linked_entity_id TEXT,
    uploaded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    uploaded_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_workspace_files_ws ON workspace_files(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_workspace_files_folder ON workspace_files(folder_id);`,
  `CREATE INDEX IF NOT EXISTS idx_workspace_files_entity ON workspace_files(linked_entity_type, linked_entity_id);`,
  `CREATE TABLE IF NOT EXISTS file_versions (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    file_id TEXT NOT NULL REFERENCES workspace_files(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    mime_type TEXT NOT NULL,
    storage_driver TEXT NOT NULL DEFAULT 'local',
    storage_key TEXT NOT NULL,
    change_note TEXT,
    uploaded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    uploaded_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_file_versions_ws ON file_versions(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_file_versions_file ON file_versions(file_id);`,
  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL DEFAULT 'system',
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    body_fa TEXT NOT NULL,
    body_en TEXT NOT NULL,
    link_section TEXT,
    link_entity_id TEXT,
    actor_name TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(workspace_id, recipient_user_id, is_read);`,
  `CREATE INDEX IF NOT EXISTS idx_notifications_created ON notifications(created_at);`,
  `CREATE TABLE IF NOT EXISTS notification_preferences (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    in_app_crm BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_sales BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_projects BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_finance BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_files BOOLEAN NOT NULL DEFAULT TRUE,
    in_app_system BOOLEAN NOT NULL DEFAULT TRUE,
    email_digest_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_notif_prefs_ws_user ON notification_preferences(workspace_id, user_id);`,
  `ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS linked_project_id TEXT;`,
  `ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS linked_quote_id TEXT;`,
  `ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS linked_contract_id TEXT;`,
  `CREATE TABLE IF NOT EXISTS contracts (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    title TEXT NOT NULL,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    deal_id TEXT REFERENCES crm_deals(id) ON DELETE SET NULL,
    file_id TEXT REFERENCES workspace_files(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    billing_cycle TEXT NOT NULL DEFAULT 'one_time',
    total_cents BIGINT NOT NULL DEFAULT 0,
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ,
    notes TEXT,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_contracts_ws ON contracts(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_contracts_party ON contracts(party_id);`,
  `CREATE INDEX IF NOT EXISTS idx_contracts_status ON contracts(workspace_id, status);`,
  `CREATE TABLE IF NOT EXISTS contract_milestones (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    contract_id TEXT NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    amount_cents BIGINT NOT NULL DEFAULT 0,
    due_date TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_contract_milestones_ws ON contract_milestones(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_contract_milestones_contract ON contract_milestones(contract_id);`,
  `CREATE TABLE IF NOT EXISTS workspace_ui_config (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    business_mode TEXT NOT NULL DEFAULT 'hybrid',
    primary_action_mode TEXT NOT NULL DEFAULT 'quick_menu',
    deal_conversion_targets JSONB NOT NULL DEFAULT '["project","contract","quote","order"]'::jsonb,
    hidden_nav_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    sidebar_order JSONB NOT NULL DEFAULT '[]'::jsonb,
    label_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_workspace_ui_config_ws ON workspace_ui_config(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT NOT NULL,
    name TEXT NOT NULL,
    key_prefix TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
    rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
    allow_sensitive_actions BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'active',
    expires_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    last_used_ip TEXT,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_api_keys_ws ON api_keys(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);`,
  `CREATE TABLE IF NOT EXISTS product_categories (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    slug TEXT NOT NULL,
    parent_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_product_categories_ws ON product_categories(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_product_categories_ws_slug ON product_categories(workspace_id, slug);`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS barcode TEXT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS category_id TEXT REFERENCES product_categories(id) ON DELETE SET NULL;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS cost_price_cents BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS has_variants BOOLEAN NOT NULL DEFAULT FALSE;`,
  `CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    catalog_item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
    sku TEXT NOT NULL,
    barcode TEXT,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
    price_delta_cents BIGINT NOT NULL DEFAULT 0,
    cost_price_cents BIGINT NOT NULL DEFAULT 0,
    stock_on_hand INTEGER NOT NULL DEFAULT 0,
    stock_reserved INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_product_variants_ws ON product_variants(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_product_variants_item ON product_variants(catalog_item_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_product_variants_ws_sku ON product_variants(workspace_id, sku);`,
  `CREATE TABLE IF NOT EXISTS warehouses (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    city_fa TEXT NOT NULL,
    city_en TEXT NOT NULL,
    address TEXT,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_warehouses_ws ON warehouses(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouses_ws_code ON warehouses(workspace_id, code);`,
  `CREATE TABLE IF NOT EXISTS warehouse_stocks (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
    catalog_item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
    variant_id TEXT,
    variant_key TEXT NOT NULL DEFAULT '',
    quantity_on_hand INTEGER NOT NULL DEFAULT 0,
    quantity_reserved INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_wh_stocks_ws ON warehouse_stocks(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_wh_stocks_wh ON warehouse_stocks(warehouse_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_wh_stocks_unique ON warehouse_stocks(workspace_id, warehouse_id, catalog_item_id, variant_key);`,
  `CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    movement_type TEXT NOT NULL,
    catalog_item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
    variant_id TEXT,
    from_warehouse_id TEXT REFERENCES warehouses(id) ON DELETE SET NULL,
    to_warehouse_id TEXT REFERENCES warehouses(id) ON DELETE SET NULL,
    quantity INTEGER NOT NULL,
    reference_type TEXT,
    reference_id TEXT,
    note TEXT,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_stock_movements_ws ON stock_movements(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_stock_movements_item ON stock_movements(catalog_item_id);`,
  `CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements(created_at);`,
  `CREATE TABLE IF NOT EXISTS purchase_orders (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    vendor_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'draft',
    lines JSONB NOT NULL,
    subtotal_cents BIGINT NOT NULL,
    tax_rate_bps INTEGER NOT NULL,
    tax_cents BIGINT NOT NULL,
    total_cents BIGINT NOT NULL,
    expected_date TIMESTAMPTZ,
    notes TEXT,
    linked_bill_id TEXT,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    received_at TIMESTAMPTZ
  );`,
  `CREATE INDEX IF NOT EXISTS idx_purchase_orders_ws ON purchase_orders(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_purchase_orders_vendor ON purchase_orders(vendor_id);`,
  `CREATE TABLE IF NOT EXISTS vendor_bills (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    vendor_id TEXT NOT NULL REFERENCES parties(id) ON DELETE RESTRICT,
    purchase_order_id TEXT REFERENCES purchase_orders(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'unpaid',
    subtotal_cents BIGINT NOT NULL,
    tax_rate_bps INTEGER NOT NULL,
    tax_cents BIGINT NOT NULL,
    total_cents BIGINT NOT NULL,
    paid_cents BIGINT NOT NULL DEFAULT 0,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_date TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    notes TEXT,
    created_by_name TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_vendor_bills_ws ON vendor_bills(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_vendor_bills_vendor ON vendor_bills(vendor_id);`,
  `CREATE TABLE IF NOT EXISTS vendor_bill_payments (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    bill_id TEXT NOT NULL REFERENCES vendor_bills(id) ON DELETE CASCADE,
    amount_cents BIGINT NOT NULL,
    method TEXT NOT NULL DEFAULT 'bank_transfer',
    reference TEXT NOT NULL,
    note TEXT,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_vendor_bill_payments_ws ON vendor_bill_payments(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_vendor_bill_payments_bill ON vendor_bill_payments(bill_id);`,
  `ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS warehouse_id TEXT REFERENCES warehouses(id) ON DELETE SET NULL;`,
  `ALTER TABLE automations ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE automations ADD COLUMN IF NOT EXISTS action_type TEXT NOT NULL DEFAULT 'builtin';`,
  `ALTER TABLE automations ADD COLUMN IF NOT EXISTS action_config JSONB NOT NULL DEFAULT '{}'::jsonb;`,
  `CREATE TABLE IF NOT EXISTS hr_leave_requests (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    leave_type TEXT NOT NULL DEFAULT 'annual',
    start_date TIMESTAMPTZ NOT NULL,
    end_date TIMESTAMPTZ NOT NULL,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    reviewed_by_name TEXT,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_hr_leaves_ws ON hr_leave_requests(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_hr_leaves_emp ON hr_leave_requests(employee_id);`,
  `CREATE TABLE IF NOT EXISTS marketing_lead_forms (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    slug TEXT NOT NULL UNIQUE,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    description TEXT,
    default_source TEXT NOT NULL DEFAULT 'inbound',
    campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    submissions_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_marketing_forms_ws ON marketing_lead_forms(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_marketing_forms_slug ON marketing_lead_forms(slug);`,
  `CREATE TABLE IF NOT EXISTS workflow_runs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    rule_id TEXT REFERENCES automations(id) ON DELETE SET NULL,
    rule_name_fa TEXT NOT NULL,
    rule_name_en TEXT NOT NULL,
    trigger_event TEXT NOT NULL,
    action_type TEXT NOT NULL DEFAULT 'builtin',
    status TEXT NOT NULL DEFAULT 'success',
    summary_fa TEXT NOT NULL,
    summary_en TEXT NOT NULL,
    error_message TEXT,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_workflow_runs_ws ON workflow_runs(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_workflow_runs_created ON workflow_runs(created_at);`,
  `CREATE TABLE IF NOT EXISTS project_task_comments (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    task_id TEXT NOT NULL REFERENCES project_tasks(id) ON DELETE CASCADE,
    author_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    author_name TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_task_comments_ws ON project_task_comments(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_task_comments_task ON project_task_comments(task_id);`,
  `CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    issued_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_pw_reset_user ON password_reset_tokens(user_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_pw_reset_hash ON password_reset_tokens(token_hash);`,
  // High-Scale Catalog, Variants, Warehouse & Operational Composite Indexes
  `CREATE INDEX IF NOT EXISTS idx_catalog_ws_sku ON catalog_items(workspace_id, sku);`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_ws_barcode ON catalog_items(workspace_id, barcode) WHERE barcode IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_ws_type_cat ON catalog_items(workspace_id, item_type, category_id);`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_ws_low_stock ON catalog_items(workspace_id) WHERE track_inventory = TRUE AND (stock_on_hand - stock_reserved) <= reorder_point;`,
  `CREATE INDEX IF NOT EXISTS idx_variants_ws_sku ON product_variants(workspace_id, sku);`,
  `CREATE INDEX IF NOT EXISTS idx_variants_ws_barcode ON product_variants(workspace_id, barcode) WHERE barcode IS NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS idx_variants_ws_item ON product_variants(workspace_id, catalog_item_id);`,
  `CREATE INDEX IF NOT EXISTS idx_wh_stocks_ws_item ON warehouse_stocks(workspace_id, catalog_item_id);`,
  `CREATE INDEX IF NOT EXISTS idx_wh_stocks_ws_wh ON warehouse_stocks(workspace_id, warehouse_id);`,
  `CREATE INDEX IF NOT EXISTS idx_stock_mov_ws_created ON stock_movements(workspace_id, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_parties_ws_created ON parties(workspace_id, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_orders_ws_created ON sales_orders(workspace_id, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_po_ws_created ON purchase_orders(workspace_id, created_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_ws_issued ON invoices(workspace_id, issued_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_vendor_bills_ws_issued ON vendor_bills(workspace_id, issued_at DESC);`,
  `CREATE INDEX IF NOT EXISTS idx_journal_entries_ws_created ON journal_entries(workspace_id, created_at DESC);`,
  // HR Departments, Custom Roles, Compensation Plans, Leaves & Salary Advances
  `CREATE TABLE IF NOT EXISTS hr_departments (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    manager_employee_id TEXT,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_hr_departments_ws ON hr_departments(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_hr_departments_ws_code ON hr_departments(workspace_id, code);`,
  `CREATE TABLE IF NOT EXISTS hr_custom_roles (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    description TEXT,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_hr_custom_roles_ws ON hr_custom_roles(workspace_id);`,
  `CREATE TABLE IF NOT EXISTS hr_compensation_plans (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    model_type TEXT NOT NULL DEFAULT 'fixed_plus_commission',
    tier_mode TEXT NOT NULL DEFAULT 'marginal',
    default_base_salary_cents BIGINT NOT NULL DEFAULT 0,
    flat_commission_bps INTEGER NOT NULL DEFAULT 0,
    tiers JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_hr_comp_plans_ws ON hr_compensation_plans(workspace_id);`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS employee_code TEXT;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS department_id TEXT;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS phone TEXT;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS custom_role_id TEXT;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS custom_permissions JSONB NOT NULL DEFAULT '[]'::jsonb;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS compensation_plan_id TEXT;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS compensation_type TEXT NOT NULL DEFAULT 'fixed';`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS commission_tier_mode TEXT NOT NULL DEFAULT 'marginal';`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS base_salary_cents BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS flat_commission_bps INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS commission_tiers JSONB NOT NULL DEFAULT '[]'::jsonb;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS monthly_sales_cents BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE employees ADD COLUMN IF NOT EXISTS annual_leave_quota_days INTEGER NOT NULL DEFAULT 26;`,
  `CREATE INDEX IF NOT EXISTS idx_employees_ws_email ON employees(workspace_id, email);`,
  `ALTER TABLE hr_leave_requests ADD COLUMN IF NOT EXISTS duration_unit TEXT NOT NULL DEFAULT 'daily';`,
  `ALTER TABLE hr_leave_requests ADD COLUMN IF NOT EXISTS start_time TEXT;`,
  `ALTER TABLE hr_leave_requests ADD COLUMN IF NOT EXISTS end_time TEXT;`,
  `ALTER TABLE hr_leave_requests ADD COLUMN IF NOT EXISTS hours_count INTEGER;`,
  `CREATE TABLE IF NOT EXISTS hr_salary_advances (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    amount_cents BIGINT NOT NULL DEFAULT 0,
    reason TEXT NOT NULL,
    repayment_month TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    reviewed_by_name TEXT,
    reviewed_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    journal_entry_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_hr_advances_ws ON hr_salary_advances(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_hr_advances_emp ON hr_salary_advances(employee_id);`,
  `CREATE TABLE IF NOT EXISTS hr_payslips (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    employee_id TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    period_label TEXT NOT NULL,
    base_salary_cents BIGINT NOT NULL DEFAULT 0,
    sales_volume_cents BIGINT NOT NULL DEFAULT 0,
    commission_cents BIGINT NOT NULL DEFAULT 0,
    bonus_cents BIGINT NOT NULL DEFAULT 0,
    advance_deduction_cents BIGINT NOT NULL DEFAULT 0,
    other_deduction_cents BIGINT NOT NULL DEFAULT 0,
    net_payable_cents BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'issued',
    notes TEXT,
    journal_entry_id TEXT,
    issued_by_name TEXT,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_hr_payslips_ws ON hr_payslips(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_hr_payslips_emp ON hr_payslips(employee_id);`,
  // --- Phase 3.6: Online Storefront, Modular Website Builder & Customer Portal ---
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT TRUE;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS compare_at_price_cents BIGINT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS store_description_fa TEXT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS store_description_en TEXT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS store_slug TEXT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS seo_title_fa TEXT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS seo_title_en TEXT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS seo_description_fa TEXT;`,
  `ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS seo_description_en TEXT;`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_ws_published ON catalog_items(workspace_id, is_published, is_featured);`,
  `CREATE INDEX IF NOT EXISTS idx_catalog_ws_store_slug ON catalog_items(workspace_id, store_slug);`,
  `CREATE TABLE IF NOT EXISTS store_configs (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL UNIQUE REFERENCES workspaces(id) ON DELETE CASCADE,
    slug TEXT NOT NULL UNIQUE,
    custom_domain TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    theme_id TEXT NOT NULL DEFAULT 'minimal_apple',
    brand_name_fa TEXT NOT NULL,
    brand_name_en TEXT NOT NULL,
    tagline_fa TEXT NOT NULL DEFAULT '',
    tagline_en TEXT NOT NULL DEFAULT '',
    logo_url TEXT,
    accent_color TEXT NOT NULL DEFAULT '#0071e3',
    button_style TEXT NOT NULL DEFAULT 'pill',
    announcement_fa TEXT NOT NULL DEFAULT '',
    announcement_en TEXT NOT NULL DEFAULT '',
    contact_phone TEXT,
    contact_email TEXT,
    contact_address_fa TEXT NOT NULL DEFAULT '',
    contact_address_en TEXT NOT NULL DEFAULT '',
    seo_title_fa TEXT NOT NULL DEFAULT '',
    seo_title_en TEXT NOT NULL DEFAULT '',
    seo_description_fa TEXT NOT NULL DEFAULT '',
    seo_description_en TEXT NOT NULL DEFAULT '',
    enable_cod BOOLEAN NOT NULL DEFAULT TRUE,
    enable_online_quote_accept BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_store_configs_ws ON store_configs(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_store_configs_slug ON store_configs(slug);`,
  `CREATE TABLE IF NOT EXISTS store_pages (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    is_home BOOLEAN NOT NULL DEFAULT FALSE,
    published BOOLEAN NOT NULL DEFAULT TRUE,
    sections JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_store_pages_ws ON store_pages(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_store_pages_ws_slug ON store_pages(workspace_id, slug);`,
  `CREATE TABLE IF NOT EXISTS customer_portal_tokens (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    party_id TEXT NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    expires_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    last_accessed_at TIMESTAMPTZ,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_portal_tokens_ws ON customer_portal_tokens(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_portal_tokens_party ON customer_portal_tokens(party_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_portal_tokens_hash ON customer_portal_tokens(token_hash);`,
  // Phase 3.6.2: Tenant Subdomains, Custom Domains, Multi-Page Nav, Shipping Rules & Payment Gateways
  `ALTER TABLE store_configs ADD COLUMN IF NOT EXISTS custom_domain_verified BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE store_configs ADD COLUMN IF NOT EXISTS domain_verification_token TEXT;`,
  `ALTER TABLE store_configs ADD COLUMN IF NOT EXISTS shipping_methods JSONB NOT NULL DEFAULT '[]'::jsonb;`,
  `CREATE INDEX IF NOT EXISTS idx_store_configs_custom_domain ON store_configs(custom_domain);`,
  `ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS show_in_nav BOOLEAN NOT NULL DEFAULT TRUE;`,
  `ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;`,
  `CREATE TABLE IF NOT EXISTS store_payment_gateways (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    sandbox BOOLEAN NOT NULL DEFAULT TRUE,
    label_fa TEXT NOT NULL,
    label_en TEXT NOT NULL,
    merchant_id_enc TEXT,
    merchant_id_preview TEXT,
    secret_key_enc TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_store_pg_ws ON store_payment_gateways(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_store_pg_ws_provider ON store_payment_gateways(workspace_id, provider);`,
  `CREATE TABLE IF NOT EXISTS store_payment_transactions (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    order_id TEXT NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    party_id TEXT REFERENCES parties(id) ON DELETE SET NULL,
    provider TEXT NOT NULL,
    amount_cents BIGINT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'IRT',
    status TEXT NOT NULL DEFAULT 'pending',
    authority TEXT NOT NULL,
    ref_id TEXT,
    sandbox BOOLEAN NOT NULL DEFAULT TRUE,
    store_slug TEXT NOT NULL,
    portal_raw_token TEXT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_store_ptx_ws ON store_payment_transactions(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_store_ptx_order ON store_payment_transactions(order_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_store_ptx_authority ON store_payment_transactions(authority);`,
  // Phase 3.6.3: Technical SEO, Customer Product Reviews & Blog Articles
  `ALTER TABLE store_configs ADD COLUMN IF NOT EXISTS seo_og_image_url TEXT;`,
  `ALTER TABLE store_configs ADD COLUMN IF NOT EXISTS robots_disallow BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS seo_title_fa TEXT NOT NULL DEFAULT '';`,
  `ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS seo_title_en TEXT NOT NULL DEFAULT '';`,
  `ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS seo_description_fa TEXT NOT NULL DEFAULT '';`,
  `ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS seo_description_en TEXT NOT NULL DEFAULT '';`,
  `CREATE TABLE IF NOT EXISTS store_product_reviews (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    catalog_item_id TEXT NOT NULL REFERENCES catalog_items(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    author_email TEXT,
    rating INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    comment TEXT NOT NULL,
    verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'pending',
    reply_text TEXT,
    replied_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_store_reviews_ws ON store_product_reviews(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_store_reviews_item_status ON store_product_reviews(workspace_id, catalog_item_id, status);`,
  `CREATE TABLE IF NOT EXISTS store_blog_posts (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,
    title_fa TEXT NOT NULL,
    title_en TEXT NOT NULL,
    excerpt_fa TEXT NOT NULL DEFAULT '',
    excerpt_en TEXT NOT NULL DEFAULT '',
    body_fa TEXT NOT NULL DEFAULT '',
    body_en TEXT NOT NULL DEFAULT '',
    cover_image_url TEXT,
    category_fa TEXT NOT NULL DEFAULT '',
    category_en TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL DEFAULT '',
    published BOOLEAN NOT NULL DEFAULT TRUE,
    published_at TIMESTAMPTZ,
    seo_title_fa TEXT NOT NULL DEFAULT '',
    seo_title_en TEXT NOT NULL DEFAULT '',
    seo_description_fa TEXT NOT NULL DEFAULT '',
    seo_description_en TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_store_blog_ws ON store_blog_posts(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_store_blog_ws_slug ON store_blog_posts(workspace_id, slug);`,

  // --- Treasury, Checks & Dual-Standard E-Invoicing ---
  `CREATE TABLE IF NOT EXISTS treasury_accounts (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'bank',
    bank_name TEXT,
    account_number TEXT,
    iban TEXT,
    card_number TEXT,
    ledger_account_code TEXT NOT NULL DEFAULT '1000',
    opening_balance_cents BIGINT NOT NULL DEFAULT 0,
    current_balance_cents BIGINT NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'IRT',
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'active',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_treasury_accounts_ws ON treasury_accounts(workspace_id);`,

  `CREATE TABLE IF NOT EXISTS treasury_checks (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    direction TEXT NOT NULL DEFAULT 'receivable',
    check_number TEXT NOT NULL,
    sayad_id TEXT,
    bank_name TEXT NOT NULL,
    branch_name TEXT,
    issuer_name TEXT NOT NULL,
    party_id TEXT REFERENCES parties(id) ON DELETE SET NULL,
    invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    treasury_account_id TEXT REFERENCES treasury_accounts(id) ON DELETE SET NULL,
    amount_cents BIGINT NOT NULL,
    issue_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_date TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'registered',
    cleared_at TIMESTAMPTZ,
    journal_entry_id TEXT REFERENCES journal_entries(id) ON DELETE SET NULL,
    notes TEXT,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_treasury_checks_ws ON treasury_checks(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_treasury_checks_due ON treasury_checks(workspace_id, due_date);`,

  `CREATE TABLE IF NOT EXISTS treasury_transactions (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    treasury_account_id TEXT NOT NULL REFERENCES treasury_accounts(id) ON DELETE CASCADE,
    counterpart_account_id TEXT REFERENCES treasury_accounts(id) ON DELETE SET NULL,
    direction TEXT NOT NULL DEFAULT 'inflow',
    amount_cents BIGINT NOT NULL,
    reference TEXT NOT NULL,
    description TEXT NOT NULL,
    party_id TEXT REFERENCES parties(id) ON DELETE SET NULL,
    invoice_id TEXT REFERENCES invoices(id) ON DELETE SET NULL,
    check_id TEXT REFERENCES treasury_checks(id) ON DELETE SET NULL,
    journal_entry_id TEXT REFERENCES journal_entries(id) ON DELETE SET NULL,
    reconciled BOOLEAN NOT NULL DEFAULT FALSE,
    reconciled_at TIMESTAMPTZ,
    tx_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_treasury_tx_ws ON treasury_transactions(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_treasury_tx_account ON treasury_transactions(treasury_account_id);`,

  `CREATE TABLE IF NOT EXISTS tax_compliance_profiles (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    legal_name TEXT NOT NULL DEFAULT '',
    economic_code TEXT NOT NULL DEFAULT '',
    national_id TEXT NOT NULL DEFAULT '',
    branch_code TEXT NOT NULL DEFAULT '0000',
    postal_code TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    moadian_memory_id TEXT NOT NULL DEFAULT '',
    moadian_mode TEXT NOT NULL DEFAULT 'sandbox',
    global_scheme TEXT NOT NULL DEFAULT 'UBL_2_1',
    peppol_endpoint_id TEXT NOT NULL DEFAULT '',
    default_invoice_type INTEGER NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS invoice_e_submissions (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    standard TEXT NOT NULL DEFAULT 'ir_moadian',
    tax_id TEXT NOT NULL,
    invoice_type INTEGER NOT NULL DEFAULT 1,
    buyer_tax_id TEXT,
    buyer_national_id TEXT,
    status TEXT NOT NULL DEFAULT 'ready',
    reference_number TEXT,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    error_message TEXT,
    submitted_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_invoice_esub_ws ON invoice_e_submissions(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_invoice_esub_ws_inv ON invoice_e_submissions(workspace_id, invoice_id);`,

  // --- Platform Subscription Plans, Payment Gateways (Zibal, Stripe, PayPal) & Billing Payments ---
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_plan_id TEXT;`,
  `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS subscription_plan_id TEXT;`,

  `CREATE TABLE IF NOT EXISTS subscription_plans (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    tier TEXT NOT NULL DEFAULT 'pro',
    name_fa TEXT NOT NULL,
    name_en TEXT NOT NULL,
    description_fa TEXT NOT NULL DEFAULT '',
    description_en TEXT NOT NULL DEFAULT '',
    badge_fa TEXT,
    badge_en TEXT,
    price_monthly_irt BIGINT NOT NULL DEFAULT 0,
    price_annual_irt BIGINT NOT NULL DEFAULT 0,
    price_monthly_usd_cents INTEGER NOT NULL DEFAULT 0,
    price_annual_usd_cents INTEGER NOT NULL DEFAULT 0,
    price_monthly_eur_cents INTEGER NOT NULL DEFAULT 0,
    price_annual_eur_cents INTEGER NOT NULL DEFAULT 0,
    included_seats INTEGER NOT NULL DEFAULT 3,
    extra_seat_monthly_irt BIGINT NOT NULL DEFAULT 0,
    extra_seat_annual_irt BIGINT NOT NULL DEFAULT 0,
    extra_seat_monthly_usd_cents INTEGER NOT NULL DEFAULT 0,
    extra_seat_annual_usd_cents INTEGER NOT NULL DEFAULT 0,
    extra_seat_monthly_eur_cents INTEGER NOT NULL DEFAULT 0,
    extra_seat_annual_eur_cents INTEGER NOT NULL DEFAULT 0,
    max_seats INTEGER NOT NULL DEFAULT 3,
    allows_desktop_online BOOLEAN NOT NULL DEFAULT FALSE,
    allows_cloud_sync BOOLEAN NOT NULL DEFAULT FALSE,
    allows_storefront BOOLEAN NOT NULL DEFAULT FALSE,
    trial_days INTEGER NOT NULL DEFAULT 0,
    features_fa JSONB NOT NULL DEFAULT '[]'::jsonb,
    features_en JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS included_seats INTEGER NOT NULL DEFAULT 3;`,
  `ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS extra_seat_monthly_irt BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS extra_seat_annual_irt BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS extra_seat_monthly_usd_cents INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS extra_seat_annual_usd_cents INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS extra_seat_monthly_eur_cents INTEGER NOT NULL DEFAULT 0;`,
  `ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS extra_seat_annual_eur_cents INTEGER NOT NULL DEFAULT 0;`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_plans_code ON subscription_plans(code);`,
  `CREATE INDEX IF NOT EXISTS idx_subscription_plans_sort ON subscription_plans(sort_order);`,

  `CREATE TABLE IF NOT EXISTS platform_payment_gateways (
    provider TEXT PRIMARY KEY,
    market TEXT NOT NULL DEFAULT 'global',
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    sandbox BOOLEAN NOT NULL DEFAULT TRUE,
    label_fa TEXT NOT NULL,
    label_en TEXT NOT NULL,
    supported_currencies JSONB NOT NULL DEFAULT '[]'::jsonb,
    merchant_id_enc TEXT,
    merchant_id_preview TEXT,
    secret_key_enc TEXT,
    webhook_secret_enc TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,

  `CREATE TABLE IF NOT EXISTS subscription_payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
    workspace_id TEXT,
    plan_id TEXT NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
    plan_code TEXT NOT NULL,
    billing_cycle TEXT NOT NULL DEFAULT 'monthly',
    seat_count INTEGER NOT NULL DEFAULT 3,
    checkout_mode TEXT NOT NULL DEFAULT 'plan',
    market TEXT NOT NULL DEFAULT 'iran',
    provider TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'IRT',
    amount_minor BIGINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    authority TEXT NOT NULL UNIQUE,
    ref_id TEXT,
    sandbox BOOLEAN NOT NULL DEFAULT TRUE,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS seat_count INTEGER NOT NULL DEFAULT 3;`,
  `ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS checkout_mode TEXT NOT NULL DEFAULT 'plan';`,
  `CREATE INDEX IF NOT EXISTS idx_sub_payments_user ON subscription_payments(user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_sub_payments_created ON subscription_payments(created_at DESC);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_sub_payments_authority ON subscription_payments(authority);`,

  `CREATE TABLE IF NOT EXISTS platform_email_settings (
    id TEXT PRIMARY KEY,
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    provider TEXT NOT NULL DEFAULT 'sender',
    from_name TEXT NOT NULL DEFAULT 'Brandyar',
    from_email TEXT NOT NULL DEFAULT '',
    reply_to_email TEXT,
    api_key_enc TEXT,
    api_key_preview TEXT,
    smtp_host TEXT,
    smtp_port INTEGER NOT NULL DEFAULT 587,
    smtp_secure BOOLEAN NOT NULL DEFAULT FALSE,
    smtp_user TEXT,
    smtp_pass_enc TEXT,
    smtp_pass_preview TEXT,
    last_tested_at TIMESTAMPTZ,
    last_test_status TEXT,
    last_test_message TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `INSERT INTO platform_email_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS preferred_currency TEXT;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS currency_code TEXT;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fx_rate_micros BIGINT;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS fx_gain_loss_cents BIGINT NOT NULL DEFAULT 0;`,
  `CREATE TABLE IF NOT EXISTS workspace_fx_rates (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    currency_code TEXT NOT NULL,
    rate_per_usd_micros BIGINT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual',
    updated_by_name TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_workspace_fx_ws ON workspace_fx_rates(workspace_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_workspace_fx_ws_currency ON workspace_fx_rates(workspace_id, currency_code);`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS tax_id TEXT;`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS tax_country_code TEXT;`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS tax_exempt_reason TEXT;`,
  `ALTER TABLE finance_quotes ADD COLUMN IF NOT EXISTS tax_treatment TEXT;`,
  `ALTER TABLE finance_quotes ADD COLUMN IF NOT EXISTS tax_exempt_note TEXT;`,
  `ALTER TABLE finance_quotes ADD COLUMN IF NOT EXISTS customer_tax_id TEXT;`,
  `ALTER TABLE finance_quotes ADD COLUMN IF NOT EXISTS customer_country_code TEXT;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_treatment TEXT;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS tax_exempt_note TEXT;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_tax_id TEXT;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS customer_country_code TEXT;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;`,
  `ALTER TABLE organizations ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;`,
  `ALTER TABLE treasury_transactions ADD COLUMN IF NOT EXISTS source_currency TEXT;`,
  `ALTER TABLE treasury_transactions ADD COLUMN IF NOT EXISTS target_currency TEXT;`,
  `ALTER TABLE treasury_transactions ADD COLUMN IF NOT EXISTS fx_rate_micros BIGINT;`,
  `ALTER TABLE treasury_transactions ADD COLUMN IF NOT EXISTS target_amount_cents BIGINT;`,
  `CREATE TABLE IF NOT EXISTS invoice_payment_links (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    token TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'stripe',
    currency_code TEXT NOT NULL DEFAULT 'USD',
    amount_cents BIGINT NOT NULL,
    billed_amount_minor BIGINT NOT NULL,
    fee_cents BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    gateway_session_id TEXT,
    gateway_payment_url TEXT,
    ref_id TEXT,
    sandbox BOOLEAN NOT NULL DEFAULT TRUE,
    paid_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    created_by_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `CREATE INDEX IF NOT EXISTS idx_inv_pay_links_ws ON invoice_payment_links(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_inv_pay_links_inv ON invoice_payment_links(invoice_id);`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_inv_pay_links_token ON invoice_payment_links(token);`,
  `ALTER TABLE memberships ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'all';`,
  `ALTER TABLE invitations ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'all';`,
  `ALTER TABLE hr_custom_roles ADD COLUMN IF NOT EXISTS data_scope TEXT NOT NULL DEFAULT 'all';`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;`,
  `ALTER TABLE crm_deals ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;`,
  `ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;`,
  `ALTER TABLE finance_quotes ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;`,
  `CREATE INDEX IF NOT EXISTS idx_parties_ws_owner ON parties(workspace_id, owner_user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_deals_ws_owner ON crm_deals(workspace_id, owner_user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_orders_ws_owner ON sales_orders(workspace_id, owner_user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_quotes_ws_owner ON finance_quotes(workspace_id, owner_user_id);`,
  `CREATE INDEX IF NOT EXISTS idx_invoices_ws_owner ON invoices(workspace_id, owner_user_id);`,
  `ALTER TABLE parties ADD COLUMN IF NOT EXISTS manual_lifetime_value_cents BIGINT NOT NULL DEFAULT 0;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS lines JSONB;`,
  `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes TEXT;`,
  `CREATE TABLE IF NOT EXISTS workspace_tasks (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    task_type TEXT NOT NULL DEFAULT 'todo',
    status TEXT NOT NULL DEFAULT 'todo',
    priority TEXT NOT NULL DEFAULT 'medium',
    entity_type TEXT NOT NULL DEFAULT 'general',
    entity_id TEXT,
    assignee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    assignee_name TEXT,
    created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    due_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    outcome_note TEXT,
    estimated_minutes INTEGER NOT NULL DEFAULT 120,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE workspace_tasks ADD COLUMN IF NOT EXISTS estimated_minutes INTEGER NOT NULL DEFAULT 120;`,
  `ALTER TABLE project_subtasks ALTER COLUMN project_id DROP NOT NULL;`,
  `ALTER TABLE project_task_comments ALTER COLUMN project_id DROP NOT NULL;`,
  `CREATE INDEX IF NOT EXISTS idx_ws_tasks_ws ON workspace_tasks(workspace_id);`,
  `CREATE INDEX IF NOT EXISTS idx_ws_tasks_due ON workspace_tasks(workspace_id, status, due_at);`,
  `CREATE INDEX IF NOT EXISTS idx_ws_tasks_entity ON workspace_tasks(workspace_id, entity_type, entity_id);`,
  `CREATE INDEX IF NOT EXISTS idx_ws_tasks_assignee ON workspace_tasks(workspace_id, assignee_user_id);`,
];

export function ensureDatabaseSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const pool = getPool();
      const client = await pool.connect();
      try {
        try {
          await client.query('CREATE EXTENSION IF NOT EXISTS vector;');
        } catch {
          // Managed PostgreSQL instances without superuser extension privilege can pre-enable vector.
        }
        for (const sql of SCHEMA_STATEMENTS) {
          await client.query(sql);
        }

        // Backfill organizations for any pre-existing workspaces
        const orphanWs = await client.query<{
          id: string;
          slug: string;
          name_fa: string;
          name_en: string;
          country_pack: string;
        }>(
          `SELECT id, slug, name_fa, name_en, country_pack FROM workspaces WHERE organization_id IS NULL`,
        );

        for (const ws of orphanWs.rows) {
          const ownerRes = await client.query<{ user_id: string }>(
            `SELECT user_id FROM memberships WHERE workspace_id = $1 AND role = 'owner' ORDER BY created_at ASC LIMIT 1`,
            [ws.id],
          );
          const ownerUserId = ownerRes.rows[0]?.user_id ?? null;
          const orgId = `org_${ws.id.replace(/^ws_/, '')}`;
          const orgSlug = `org-${ws.slug}`;
          const country = ws.country_pack === 'pack-ir-essentials' ? 'IR' : 'US';

          await client.query(
            `INSERT INTO organizations (id, slug, name_fa, name_en, country, owner_user_id)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (id) DO NOTHING`,
            [orgId, orgSlug, ws.name_fa, ws.name_en, country, ownerUserId],
          );
          await client.query(
            `UPDATE workspaces SET organization_id = $1 WHERE id = $2`,
            [orgId, ws.id],
          );
        }

        if (isDesktopEdition()) {
          // Desktop Offline edition never exposes the SaaS Platform Super Admin panel
          await client.query(
            `UPDATE users SET is_platform_admin = FALSE WHERE is_platform_admin = TRUE`,
          );
        } else {
          // Ensure first existing user becomes Platform Admin on Cloud/Self-Hosted if none exists yet
          const adminCheck = await client.query<{ cnt: string }>(
            `SELECT COUNT(*)::text AS cnt FROM users WHERE is_platform_admin = TRUE`,
          );
          if (Number(adminCheck.rows[0]?.cnt ?? 0) === 0) {
            await client.query(
              `UPDATE users
               SET is_platform_admin = TRUE
               WHERE id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1)`,
            );
          }
        }

        // Backfill 'website' module row for any existing workspace that does not have it yet
        await client.query(
          `INSERT INTO workspace_modules (id, workspace_id, module_id, enabled)
           SELECT 'wm_' || substr(md5(w.id || '_website'), 1, 12), w.id, 'website', TRUE
           FROM workspaces w
           WHERE NOT EXISTS (
             SELECT 1 FROM workspace_modules wm
             WHERE wm.workspace_id = w.id AND wm.module_id = 'website'
           )`,
        );

        // Upgrade legacy default 14-day trial on seeded Pro/Enterprise plans to 30 days
        await client.query(
          `UPDATE subscription_plans
           SET trial_days = 30, updated_at = NOW()
           WHERE id IN ('plan_pro', 'plan_enterprise') AND trial_days = 14`,
        );

        // One-time backfill of seat-based pricing defaults on legacy seeded Pro & Enterprise plans
        await client.query(
          `UPDATE subscription_plans
           SET included_seats = 3,
               max_seats = GREATEST(max_seats, 50),
               extra_seat_monthly_irt = 200000,
               extra_seat_annual_irt = 1920000,
               extra_seat_monthly_usd_cents = 600,
               extra_seat_annual_usd_cents = 5800,
               extra_seat_monthly_eur_cents = 550,
               extra_seat_annual_eur_cents = 5300,
               updated_at = NOW()
           WHERE id = 'plan_pro'
             AND extra_seat_monthly_irt = 0
             AND extra_seat_monthly_usd_cents = 0`,
        );
        await client.query(
          `UPDATE subscription_plans
           SET included_seats = 10,
               max_seats = GREATEST(max_seats, 500),
               extra_seat_monthly_irt = 180000,
               extra_seat_annual_irt = 1720000,
               extra_seat_monthly_usd_cents = 500,
               extra_seat_annual_usd_cents = 4800,
               extra_seat_monthly_eur_cents = 450,
               extra_seat_annual_eur_cents = 4300,
               updated_at = NOW()
           WHERE id = 'plan_enterprise'
             AND extra_seat_monthly_irt = 0
             AND extra_seat_monthly_usd_cents = 0`,
        );

        // Backfill country_code for existing non-Iran workspaces using pack-global-standard
        await client.query(
          `UPDATE workspaces
           SET country_code = 'US'
           WHERE country_code = 'IR' AND country_pack = 'pack-global-standard'`,
        );

        // Unified Task System migration: migrate any legacy project_tasks rows into workspace_tasks (preserving exact IDs)
        await client.query(`
          INSERT INTO workspace_tasks (
            id,
            workspace_id,
            title,
            description,
            task_type,
            status,
            priority,
            entity_type,
            entity_id,
            assignee_user_id,
            assignee_name,
            estimated_minutes,
            due_at,
            completed_at,
            created_at,
            updated_at
          )
          SELECT
            pt.id,
            pt.workspace_id,
            CASE
              WHEN w.locale = 'en' THEN COALESCE(NULLIF(TRIM(pt.title_en), ''), pt.title_fa)
              ELSE COALESCE(NULLIF(TRIM(pt.title_fa), ''), pt.title_en)
            END,
            NULL,
            'todo',
            COALESCE(pt.status, 'todo'),
            COALESCE(pt.priority, 'medium'),
            'project',
            pt.project_id,
            (
              SELECT m.user_id
              FROM memberships m
              JOIN users u ON u.id = m.user_id
              WHERE m.workspace_id = pt.workspace_id
                AND m.status = 'active'
                AND (
                  LOWER(TRIM(u.full_name)) = LOWER(TRIM(pt.assignee_fa))
                  OR LOWER(TRIM(u.full_name)) = LOWER(TRIM(pt.assignee_en))
                )
              LIMIT 1
            ),
            CASE
              WHEN w.locale = 'en' THEN COALESCE(NULLIF(TRIM(pt.assignee_en), ''), pt.assignee_fa)
              ELSE COALESCE(NULLIF(TRIM(pt.assignee_fa), ''), pt.assignee_en)
            END,
            COALESCE(pt.estimated_minutes, 120),
            pt.due_date,
            CASE WHEN pt.status = 'done' THEN NOW() ELSE NULL END,
            NOW(),
            NOW()
          FROM project_tasks pt
          JOIN workspaces w ON w.id = pt.workspace_id
          ON CONFLICT (id) DO NOTHING;
        `);

        // Repoint task_id FKs on project_subtasks, project_task_comments, and time_entries from project_tasks -> workspace_tasks
        await client.query(`
          DO $$
          DECLARE
            r RECORD;
          BEGIN
            FOR r IN
              SELECT conname, conrelid::regclass AS tbl
              FROM pg_constraint
              WHERE contype = 'f'
                AND confrelid = 'project_tasks'::regclass
                AND conrelid IN ('project_subtasks'::regclass, 'project_task_comments'::regclass, 'time_entries'::regclass)
            LOOP
              EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', r.tbl, r.conname);
            END LOOP;

            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint
              WHERE conname = 'fk_project_subtasks_ws_task'
                AND conrelid = 'project_subtasks'::regclass
            ) THEN
              DELETE FROM project_subtasks WHERE task_id NOT IN (SELECT id FROM workspace_tasks);
              ALTER TABLE project_subtasks
                ADD CONSTRAINT fk_project_subtasks_ws_task
                FOREIGN KEY (task_id) REFERENCES workspace_tasks(id) ON DELETE CASCADE;
            END IF;

            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint
              WHERE conname = 'fk_project_task_comments_ws_task'
                AND conrelid = 'project_task_comments'::regclass
            ) THEN
              DELETE FROM project_task_comments WHERE task_id NOT IN (SELECT id FROM workspace_tasks);
              ALTER TABLE project_task_comments
                ADD CONSTRAINT fk_project_task_comments_ws_task
                FOREIGN KEY (task_id) REFERENCES workspace_tasks(id) ON DELETE CASCADE;
            END IF;

            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint
              WHERE conname = 'fk_time_entries_ws_task'
                AND conrelid = 'time_entries'::regclass
            ) THEN
              UPDATE time_entries SET task_id = NULL WHERE task_id IS NOT NULL AND task_id NOT IN (SELECT id FROM workspace_tasks);
              ALTER TABLE time_entries
                ADD CONSTRAINT fk_time_entries_ws_task
                FOREIGN KEY (task_id) REFERENCES workspace_tasks(id) ON DELETE SET NULL;
            END IF;
          END $$;
        `);

        // AI-First persistent threads, messages, HITL pending approvals, and workspace memory
        // Execute one statement per query so embedded PGlite (prepared statement protocol) succeeds cleanly.
        const aiSchemaStatements: string[] = [
          `CREATE TABLE IF NOT EXISTS ai_threads (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title TEXT NOT NULL DEFAULT 'New conversation',
            entity_type TEXT,
            entity_id TEXT,
            entity_label TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );`,
          `CREATE INDEX IF NOT EXISTS idx_ai_threads_ws_user ON ai_threads(workspace_id, user_id, updated_at DESC);`,
          `CREATE INDEX IF NOT EXISTS idx_ai_threads_entity ON ai_threads(workspace_id, entity_type, entity_id);`,
          `CREATE TABLE IF NOT EXISTS ai_messages (
            id TEXT PRIMARY KEY,
            thread_id TEXT NOT NULL REFERENCES ai_threads(id) ON DELETE CASCADE,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            role TEXT NOT NULL,
            text TEXT NOT NULL,
            attachments_json JSONB,
            tool_traces_json JSONB,
            pending_actions_json JSONB,
            cards_json JSONB,
            navigation_json JSONB,
            mutated BOOLEAN NOT NULL DEFAULT FALSE,
            feedback TEXT,
            model TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );`,
          `CREATE INDEX IF NOT EXISTS idx_ai_messages_thread ON ai_messages(thread_id, created_at ASC);`,
          `CREATE INDEX IF NOT EXISTS idx_ai_messages_ws ON ai_messages(workspace_id);`,
          `CREATE TABLE IF NOT EXISTS ai_pending_actions (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            thread_id TEXT REFERENCES ai_threads(id) ON DELETE SET NULL,
            message_id TEXT,
            tool_name TEXT NOT NULL,
            label_fa TEXT NOT NULL,
            label_en TEXT NOT NULL,
            summary_fa TEXT NOT NULL,
            summary_en TEXT NOT NULL,
            args_json JSONB NOT NULL,
            preview_json JSONB,
            status TEXT NOT NULL DEFAULT 'pending',
            result_json JSONB,
            error_message TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            resolved_at TIMESTAMPTZ
          );`,
          `CREATE INDEX IF NOT EXISTS idx_ai_pending_ws_user ON ai_pending_actions(workspace_id, user_id, status);`,
          `CREATE TABLE IF NOT EXISTS ai_workspace_memory (
            id TEXT PRIMARY KEY,
            workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
            category TEXT NOT NULL DEFAULT 'general',
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            enabled BOOLEAN NOT NULL DEFAULT TRUE,
            created_by_name TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );`,
          `CREATE INDEX IF NOT EXISTS idx_ai_memory_ws ON ai_workspace_memory(workspace_id, enabled);`,
        ];
        for (const sql of aiSchemaStatements) {
          await client.query(sql);
        }
      } finally {
        client.release();
      }
    })().catch((err) => {
      // Allow retry on next request if transient network error or secret updated
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}
