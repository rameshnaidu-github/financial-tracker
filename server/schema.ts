// Generated from server/schema.sql by scripts/generate-schema-module.mjs. Do not edit.
//
// The schema is carried as a string rather than read from disk, because a serverless function
// is a bundle: there is no file beside it to read.
export const SCHEMA_SQL = `-- The application's schema, in Postgres.
--
-- First derived from the schema the application actually has, by .unlazy/ship-7/derive-schema.mjs.
-- That derivation is finished: this file has since gained the composite primary keys that make a
-- row belong to one person, the row-level-security block, schema_state, and the foreign-key
-- comments below, none of which that script produces -- re-running it would discard all of them.
-- This file is the authored schema now, so edit it here, then run
-- \`node scripts/generate-schema-module.mjs\` to carry the change into server/schema.ts.
--
-- Order matters only in that every table exists before any foreign key is added, which is why
-- the keys are ALTERs at the end rather than clauses inside the CREATEs.
--
-- schema_state below is the one table added by hand rather than derived: it records which version
-- of this file has been applied, so a cold start can find out without re-running it.

CREATE EXTENSION IF NOT EXISTS citext;

-- Which version of this file the database already has.
--
-- Re-running the whole schema looked free, because every statement is IF NOT EXISTS. It is not:
-- the foreign keys below are DROP CONSTRAINT / ADD CONSTRAINT pairs, and each pair takes an
-- ACCESS EXCLUSIVE lock on two tables. One row here lets a cold start answer "already applied"
-- with a single cheap query instead.
CREATE TABLE IF NOT EXISTS schema_state (
  id BIGINT PRIMARY KEY,
  fingerprint TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT NOT NULL,
  name CITEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('bank', 'credit_card', 'food_card')),
  starting_balance_paise BIGINT NOT NULL DEFAULT 0,
  credit_limit_paise BIGINT,
  is_archived BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  payment_due_day BIGINT,
  -- The balance this account should not fall below. Zero means no alert, which is the default so
  -- nobody is warned against a figure they never chose.
  minimum_balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (minimum_balance_paise >= 0),
  user_id TEXT NOT NULL DEFAULT '',
  -- Fields the person added themselves, as a JSON list. See customFieldSchema.
  custom_fields TEXT NOT NULL DEFAULT '[]',
  -- The logo shown for it: a brand's key from shared/brands.ts, 'none' for no logo, or NULL to
  -- guess one from the name.
  logo TEXT,
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS autopay_payments (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  subscription_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id),
  UNIQUE (user_id, transaction_id)
);

-- Failed sign-ins, so the limit on guessing holds across server instances. Keyed by the email
-- as typed (lower-cased), not by user, because it has to work for addresses with no account too
-- and must not reveal which ones do. No user_id: nobody is signed in yet.
CREATE TABLE IF NOT EXISTS sign_in_failures (
  email TEXT NOT NULL,
  failed_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sign_in_failures_email ON sign_in_failures(email, failed_at);

CREATE TABLE IF NOT EXISTS insurance_payments (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  policy_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id),
  UNIQUE (user_id, transaction_id)
);

-- Money lent to someone. The amount is what was lent; what is still owed is that less the
-- repayments linked to it, so nothing here has to be kept in step with the ledger by hand.
CREATE TABLE IF NOT EXISTS lent_loans (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name CITEXT NOT NULL,
  -- Lent outright. Nought for somebody who only owes their share of bills; see bill_shares.
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  lent_on TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id)
);

-- Which ledger entries belong to a lent loan: the lending itself, when the app wrote it, and
-- every repayment. A table of its own, as for insurance, so that deleting the loan drops the
-- link and keeps the money that moved.
CREATE TABLE IF NOT EXISTS lent_loan_transactions (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  lent_loan_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id),
  UNIQUE (user_id, transaction_id)
);

-- What each person owes of a bill the owner paid. The transaction keeps the whole amount, because
-- that is what left the account; only what is not here counts as the owner's own spending. The
-- lent loan goes blank when that record is deleted, and the share stays so the bill still adds up.
CREATE TABLE IF NOT EXISTS bill_shares (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  lent_loan_id TEXT,
  name CITEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id)
);

-- A policy, and the premium it takes. Shaped on autopay_subscriptions deliberately: the money
-- comes out the same way, so the engine that takes it can be one engine. What a policy has that
-- a subscription does not is a kind, a number and an insurer's idea of when cover stops.
CREATE TABLE IF NOT EXISTS insurance_policies (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  name CITEXT NOT NULL,
  policy_number TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  cadence TEXT NOT NULL DEFAULT 'yearly',
  premium_paise BIGINT NOT NULL CHECK (premium_paise > 0),
  -- The account it is taken from, and how far it has been taken. A policy with no account pays
  -- nothing; one that is given an account pays from that day on, never back-dated.
  account_id TEXT,
  debited_through TEXT,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  -- Fields the person added themselves, as a JSON list. See customFieldSchema.
  custom_fields TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS autopay_subscriptions (
  id TEXT NOT NULL,
  name CITEXT NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  start_date TEXT NOT NULL,
  duration_months BIGINT NOT NULL CHECK (duration_months > 0),
  -- The bank it is taken from, and how far it has been taken. A subscription with no account
  -- pays nothing; one that is given an account pays from that day on, never back-dated.
  account_id TEXT,
  debited_through TEXT,
  is_archived BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  user_id TEXT NOT NULL DEFAULT '',
  -- As accounts.logo.
  logo TEXT,
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS budget_lines (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  month TEXT NOT NULL CHECK (month ~ '^[0-9][0-9][0-9][0-9]-[0-9][0-9]$'),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('type', 'subcategory')),
  scope_type_id TEXT,
  scope_subcategory_id TEXT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  -- Exactly one scope, and it must be the one scope_type names.
       CHECK ((scope_type = 'type' AND scope_type_id IS NOT NULL AND scope_subcategory_id IS NULL)
           OR (scope_type = 'subcategory' AND scope_subcategory_id IS NOT NULL AND scope_type_id IS NULL)),
  UNIQUE (user_id, month, scope_type, scope_type_id, scope_subcategory_id),
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS category_types (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name CITEXT NOT NULL,
  behavior TEXT NOT NULL CHECK (behavior IN ('expense', 'income', 'loan', 'investment', 'transfer', 'card_payment', 'refund', 'adjustment')),
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  is_system BIGINT NOT NULL DEFAULT 0,
  is_locked BIGINT NOT NULL DEFAULT 0,
  sort_order BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  UNIQUE (user_id, name),
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS entry_batches (
  id TEXT NOT NULL,
  week_start TEXT NOT NULL,
  week_end TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'saved')) DEFAULT 'draft',
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  saved_at TEXT,
  user_id TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS investment_payments (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  investment_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id),
  UNIQUE (user_id, transaction_id)
);

CREATE TABLE IF NOT EXISTS investments (
  id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('stocks', 'mutual_funds', 'gold', 'land', 'property', 'pf', 'fd', 'bonds', 'post_office', 'other')),
  name TEXT NOT NULL,
  invested_paise BIGINT NOT NULL CHECK (invested_paise >= 0),
  current_value_paise BIGINT NOT NULL CHECK (current_value_paise >= 0),
  shares REAL,
  purchase_date TEXT,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  invested_as_of TEXT,
  value_as_of TEXT,
  -- A holding that pays money back at a fixed interval -- a post office scheme and nothing else
  -- so far. How often, how much, on which day of the month, and into which bank. payout_through
  -- is the last due date already written out, so a credit the owner deletes is not written again.
  payout_frequency TEXT CHECK (payout_frequency IN ('monthly', 'quarterly', 'half_yearly', 'yearly')),
  payout_amount_paise BIGINT CHECK (payout_amount_paise > 0),
  payout_day BIGINT CHECK (payout_day BETWEEN 1 AND 31),
  payout_account_id TEXT,
  payout_through TEXT,
  -- The final day the scheme pays interest. A credit falling on it is paid; none after it.
  payout_end_date TEXT,
  -- An income on any other holding (rent, a dividend): a day it pays, which fixes the months it
  -- lands in. A yearly dividend comes in August whatever month the shares were bought in.
  payout_from TEXT,
  -- A fund bought a little at a time: how much each month, on which day, from which bank, and
  -- how far it has been taken. A fund with no schedule was bought in one go.
  sip_amount_paise BIGINT CHECK (sip_amount_paise > 0),
  sip_day BIGINT CHECK (sip_day BETWEEN 1 AND 31),
  sip_account_id TEXT,
  sip_through TEXT,
  user_id TEXT NOT NULL DEFAULT '',
  -- Fields the person added themselves, as a JSON list. See customFieldSchema.
  custom_fields TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS loan_payments (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  loan_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('emi', 'prepayment')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  principal_paise BIGINT NOT NULL CHECK (principal_paise >= 0),
  interest_paise BIGINT NOT NULL CHECK (interest_paise >= 0),
  outstanding_before_paise BIGINT NOT NULL CHECK (outstanding_before_paise >= 0),
  outstanding_after_paise BIGINT NOT NULL CHECK (outstanding_after_paise >= 0),
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id),
  UNIQUE (user_id, transaction_id)
);

CREATE TABLE IF NOT EXISTS loans (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name CITEXT NOT NULL,
  subcategory_id TEXT NOT NULL,
  principal_amount_paise BIGINT NOT NULL CHECK (principal_amount_paise > 0),
  starting_outstanding_paise BIGINT NOT NULL CHECK (starting_outstanding_paise >= 0),
  start_month TEXT NOT NULL CHECK (start_month ~ '^[0-9][0-9][0-9][0-9]-[0-9][0-9]$'),
  annual_interest_rate_bps BIGINT NOT NULL CHECK (annual_interest_rate_bps >= 0),
  tenure_months BIGINT NOT NULL CHECK (tenure_months > 0),
  monthly_emi_paise BIGINT NOT NULL CHECK (monthly_emi_paise > 0),
  emi_due_day BIGINT,
  -- The credit card this sits on. Null is an ordinary loan; set makes it a card EMI, whose unpaid
  -- principal counts towards that card's outstanding.
  account_id TEXT,
  is_archived BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  -- Fields the person added themselves, as a JSON list. See customFieldSchema.
  custom_fields TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS net_worth_snapshots (
  user_id TEXT NOT NULL,
  month TEXT NOT NULL CHECK (month ~ '^[0-9][0-9][0-9][0-9]-[0-9][0-9]$'),
  liquid_paise BIGINT NOT NULL,
  investments_paise BIGINT NOT NULL,
  liabilities_paise BIGINT NOT NULL,
  net_worth_paise BIGINT NOT NULL,
  captured_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (user_id, month)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  last_seen_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subcategories (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  type_id TEXT NOT NULL,
  name CITEXT NOT NULL,
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  is_system BIGINT NOT NULL DEFAULT 0,
  is_locked BIGINT NOT NULL DEFAULT 0,
  sort_order BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  UNIQUE (user_id, type_id, name),
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS transaction_links (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  source_transaction_id TEXT NOT NULL,
  target_transaction_id TEXT NOT NULL,
  link_type TEXT NOT NULL CHECK (link_type IN ('refund', 'reversal', 'duplicate', 'card_payment')),
  amount_paise BIGINT,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS transaction_splits (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  subcategory_id TEXT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  batch_id TEXT,
  date TEXT NOT NULL,
  account_id TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('upi', 'credit_card', 'bank_transfer', 'cash', 'other')),
  merchant TEXT,
  note TEXT,
  type_id TEXT,
  subcategory_id TEXT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  direction TEXT NOT NULL CHECK (direction IN ('inflow', 'outflow')),
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'income', 'refund', 'transfer', 'card_payment', 'reversal', 'investment', 'emi', 'adjustment')),
  status TEXT NOT NULL CHECK (status IN ('categorized', 'uncategorized', 'split')) DEFAULT 'categorized',
  transfer_account_id TEXT,
  linked_transaction_id TEXT,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email CITEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  password_hash TEXT
);

CREATE TABLE IF NOT EXISTS vacation_expenses (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  vacation_id TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id),
  UNIQUE (user_id, transaction_id)
);

CREATE TABLE IF NOT EXISTS vacations (
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  budget_paise BIGINT CHECK (budget_paise IS NULL OR budget_paise > 0),
  note TEXT,
  is_archived BIGINT NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  user_id TEXT NOT NULL DEFAULT '',
  -- Fields the person added themselves, as a JSON list. See customFieldSchema.
  custom_fields TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_accounts_active_name ON accounts(is_archived, name);
CREATE INDEX IF NOT EXISTS idx_accounts_owner ON accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_accounts_type ON accounts(type);
CREATE INDEX IF NOT EXISTS idx_autopay_payments_owner ON autopay_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_autopay_payments_subscription ON autopay_payments(subscription_id);
CREATE INDEX IF NOT EXISTS idx_autopay_payments_transaction ON autopay_payments(transaction_id);
CREATE INDEX IF NOT EXISTS idx_autopay_subscriptions_archived ON autopay_subscriptions(is_archived);
CREATE INDEX IF NOT EXISTS idx_autopay_subscriptions_owner ON autopay_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_budget_lines_month ON budget_lines(month);
CREATE INDEX IF NOT EXISTS idx_budget_lines_owner ON budget_lines(user_id);
CREATE INDEX IF NOT EXISTS idx_budget_lines_subcategory_scope ON budget_lines(scope_subcategory_id);
CREATE INDEX IF NOT EXISTS idx_budget_lines_type_scope ON budget_lines(scope_type_id);
CREATE INDEX IF NOT EXISTS idx_category_types_behavior ON category_types(behavior);
CREATE INDEX IF NOT EXISTS idx_category_types_owner ON category_types(user_id);
CREATE INDEX IF NOT EXISTS idx_entry_batches_owner ON entry_batches(user_id);
CREATE INDEX IF NOT EXISTS idx_investment_payments_investment ON investment_payments(investment_id);
CREATE INDEX IF NOT EXISTS idx_investment_payments_owner ON investment_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_investment_payments_transaction ON investment_payments(transaction_id);
CREATE INDEX IF NOT EXISTS idx_investments_owner ON investments(user_id);
CREATE INDEX IF NOT EXISTS idx_investments_type ON investments(type);
CREATE INDEX IF NOT EXISTS idx_loan_payments_loan ON loan_payments(loan_id);
CREATE INDEX IF NOT EXISTS idx_loan_payments_owner ON loan_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_loan_payments_transaction ON loan_payments(transaction_id);
CREATE INDEX IF NOT EXISTS idx_loans_archived ON loans(is_archived);
CREATE INDEX IF NOT EXISTS idx_loans_owner ON loans(user_id);
CREATE INDEX IF NOT EXISTS idx_loans_subcategory ON loans(subcategory_id);
CREATE INDEX IF NOT EXISTS idx_net_worth_snapshots_owner ON net_worth_snapshots(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_owner ON sessions(user_id);

-- A link to choose a new password, sent by email. Only the SHA-256 of its token is kept, as with
-- sessions, so this table is no use to anyone who can read it. One use, then spent; thirty minutes,
-- then dead. Goes with the person.
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_subcategories_owner ON subcategories(user_id);
CREATE INDEX IF NOT EXISTS idx_subcategories_type ON subcategories(type_id);
CREATE INDEX IF NOT EXISTS idx_transaction_links_owner ON transaction_links(user_id);
CREATE INDEX IF NOT EXISTS idx_transaction_splits_owner ON transaction_splits(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_batch ON transactions(batch_id);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
CREATE INDEX IF NOT EXISTS idx_transactions_owner ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_subcategory ON transactions(subcategory_id);
CREATE INDEX IF NOT EXISTS idx_transactions_transfer_account ON transactions(transfer_account_id);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON transactions(type_id);
CREATE INDEX IF NOT EXISTS idx_vacation_expenses_owner ON vacation_expenses(user_id);
CREATE INDEX IF NOT EXISTS idx_vacation_expenses_transaction ON vacation_expenses(transaction_id);
CREATE INDEX IF NOT EXISTS idx_vacation_expenses_vacation ON vacation_expenses(vacation_id);
CREATE INDEX IF NOT EXISTS idx_vacations_archived ON vacations(is_archived);
CREATE INDEX IF NOT EXISTS idx_vacations_owner ON vacations(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_accounts_id_owner ON accounts(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_autopay_subscriptions_id_owner ON autopay_subscriptions(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_category_types_id_owner ON category_types(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_entry_batches_id_owner ON entry_batches(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_investments_id_owner ON investments(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_loans_id_owner ON loans(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_subcategories_id_owner ON subcategories(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_id_owner ON transactions(id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vacations_id_owner ON vacations(id, user_id);
-- The same uniqueness, made per person.
ALTER TABLE autopay_payments DROP CONSTRAINT IF EXISTS autopay_payments_transaction_id_key;
ALTER TABLE autopay_payments DROP CONSTRAINT IF EXISTS autopay_payments_user_id_transaction_id_key;
ALTER TABLE autopay_payments ADD CONSTRAINT autopay_payments_user_id_transaction_id_key UNIQUE (user_id, transaction_id);
ALTER TABLE investment_payments DROP CONSTRAINT IF EXISTS investment_payments_transaction_id_key;
ALTER TABLE investment_payments DROP CONSTRAINT IF EXISTS investment_payments_user_id_transaction_id_key;
ALTER TABLE investment_payments ADD CONSTRAINT investment_payments_user_id_transaction_id_key UNIQUE (user_id, transaction_id);
ALTER TABLE loan_payments DROP CONSTRAINT IF EXISTS loan_payments_transaction_id_key;
ALTER TABLE loan_payments DROP CONSTRAINT IF EXISTS loan_payments_user_id_transaction_id_key;
ALTER TABLE loan_payments ADD CONSTRAINT loan_payments_user_id_transaction_id_key UNIQUE (user_id, transaction_id);
ALTER TABLE vacation_expenses DROP CONSTRAINT IF EXISTS vacation_expenses_transaction_id_key;
ALTER TABLE vacation_expenses DROP CONSTRAINT IF EXISTS vacation_expenses_user_id_transaction_id_key;
ALTER TABLE vacation_expenses ADD CONSTRAINT vacation_expenses_user_id_transaction_id_key UNIQUE (user_id, transaction_id);
ALTER TABLE subcategories DROP CONSTRAINT IF EXISTS subcategories_type_id_name_key;
ALTER TABLE subcategories DROP CONSTRAINT IF EXISTS subcategories_user_id_type_id_name_key;
ALTER TABLE subcategories ADD CONSTRAINT subcategories_user_id_type_id_name_key UNIQUE (user_id, type_id, name);

-- The same key, on a database that already has the old one.
--
-- A row's id was unique across the whole database, but the default taxonomy ships fixed ids --
-- type_expense, sub_groceries, sub_transfer_self -- that every installation shares. So a second
-- person could not hold their own copy of it: \`duplicate key value violates unique constraint
-- category_types_pkey\`. Their transactions then had nothing valid to point at, because every
-- child key here is already composite.
--
-- Only the primary key was ever keyed on id alone. The UNIQUE (id, user_id) indexes and the
-- composite foreign keys that depend on them were already right, which is why this is a key
-- change rather than a redesign, and why no foreign key has to be touched.
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_pkey;
ALTER TABLE accounts ADD CONSTRAINT accounts_pkey PRIMARY KEY (id, user_id);
ALTER TABLE autopay_payments DROP CONSTRAINT IF EXISTS autopay_payments_pkey;
ALTER TABLE autopay_payments ADD CONSTRAINT autopay_payments_pkey PRIMARY KEY (id, user_id);
ALTER TABLE autopay_subscriptions DROP CONSTRAINT IF EXISTS autopay_subscriptions_pkey;
ALTER TABLE autopay_subscriptions ADD CONSTRAINT autopay_subscriptions_pkey PRIMARY KEY (id, user_id);
ALTER TABLE budget_lines DROP CONSTRAINT IF EXISTS budget_lines_pkey;
ALTER TABLE budget_lines ADD CONSTRAINT budget_lines_pkey PRIMARY KEY (id, user_id);
ALTER TABLE category_types DROP CONSTRAINT IF EXISTS category_types_pkey;
ALTER TABLE category_types ADD CONSTRAINT category_types_pkey PRIMARY KEY (id, user_id);
ALTER TABLE entry_batches DROP CONSTRAINT IF EXISTS entry_batches_pkey;
ALTER TABLE entry_batches ADD CONSTRAINT entry_batches_pkey PRIMARY KEY (id, user_id);
ALTER TABLE investment_payments DROP CONSTRAINT IF EXISTS investment_payments_pkey;
ALTER TABLE investment_payments ADD CONSTRAINT investment_payments_pkey PRIMARY KEY (id, user_id);
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_pkey;
ALTER TABLE investments ADD CONSTRAINT investments_pkey PRIMARY KEY (id, user_id);
ALTER TABLE loan_payments DROP CONSTRAINT IF EXISTS loan_payments_pkey;
ALTER TABLE loan_payments ADD CONSTRAINT loan_payments_pkey PRIMARY KEY (id, user_id);
ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_pkey;
ALTER TABLE loans ADD CONSTRAINT loans_pkey PRIMARY KEY (id, user_id);
ALTER TABLE subcategories DROP CONSTRAINT IF EXISTS subcategories_pkey;
ALTER TABLE subcategories ADD CONSTRAINT subcategories_pkey PRIMARY KEY (id, user_id);
ALTER TABLE transaction_links DROP CONSTRAINT IF EXISTS transaction_links_pkey;
ALTER TABLE transaction_links ADD CONSTRAINT transaction_links_pkey PRIMARY KEY (id, user_id);
ALTER TABLE transaction_splits DROP CONSTRAINT IF EXISTS transaction_splits_pkey;
ALTER TABLE transaction_splits ADD CONSTRAINT transaction_splits_pkey PRIMARY KEY (id, user_id);
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_pkey;
ALTER TABLE transactions ADD CONSTRAINT transactions_pkey PRIMARY KEY (id, user_id);
ALTER TABLE vacation_expenses DROP CONSTRAINT IF EXISTS vacation_expenses_pkey;
ALTER TABLE vacation_expenses ADD CONSTRAINT vacation_expenses_pkey PRIMARY KEY (id, user_id);
ALTER TABLE vacations DROP CONSTRAINT IF EXISTS vacations_pkey;
ALTER TABLE vacations ADD CONSTRAINT vacations_pkey PRIMARY KEY (id, user_id);


ALTER TABLE accounts DROP CONSTRAINT IF EXISTS fk_accounts_0;
ALTER TABLE accounts ADD CONSTRAINT fk_accounts_0 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE autopay_payments DROP CONSTRAINT IF EXISTS fk_autopay_payments_1;
ALTER TABLE autopay_payments ADD CONSTRAINT fk_autopay_payments_1 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE autopay_payments DROP CONSTRAINT IF EXISTS fk_autopay_payments_2;
ALTER TABLE autopay_payments ADD CONSTRAINT fk_autopay_payments_2 FOREIGN KEY (subscription_id, user_id) REFERENCES autopay_subscriptions(id, user_id) ON DELETE CASCADE;
ALTER TABLE autopay_payments DROP CONSTRAINT IF EXISTS fk_autopay_payments_3;
ALTER TABLE autopay_payments ADD CONSTRAINT fk_autopay_payments_3 FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE autopay_subscriptions DROP CONSTRAINT IF EXISTS fk_autopay_subscriptions_4;
ALTER TABLE autopay_subscriptions ADD CONSTRAINT fk_autopay_subscriptions_4 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE budget_lines DROP CONSTRAINT IF EXISTS fk_budget_lines_5;
ALTER TABLE budget_lines ADD CONSTRAINT fk_budget_lines_5 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE budget_lines DROP CONSTRAINT IF EXISTS fk_budget_lines_6;
ALTER TABLE budget_lines ADD CONSTRAINT fk_budget_lines_6 FOREIGN KEY (scope_type_id, user_id) REFERENCES category_types(id, user_id) ON DELETE CASCADE;
ALTER TABLE budget_lines DROP CONSTRAINT IF EXISTS fk_budget_lines_7;
ALTER TABLE budget_lines ADD CONSTRAINT fk_budget_lines_7 FOREIGN KEY (scope_subcategory_id, user_id) REFERENCES subcategories(id, user_id) ON DELETE CASCADE;
ALTER TABLE category_types DROP CONSTRAINT IF EXISTS fk_category_types_8;
ALTER TABLE category_types ADD CONSTRAINT fk_category_types_8 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE entry_batches DROP CONSTRAINT IF EXISTS fk_entry_batches_9;
ALTER TABLE entry_batches ADD CONSTRAINT fk_entry_batches_9 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE investment_payments DROP CONSTRAINT IF EXISTS fk_investment_payments_10;
ALTER TABLE investment_payments ADD CONSTRAINT fk_investment_payments_10 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE investment_payments DROP CONSTRAINT IF EXISTS fk_investment_payments_11;
ALTER TABLE investment_payments ADD CONSTRAINT fk_investment_payments_11 FOREIGN KEY (investment_id, user_id) REFERENCES investments(id, user_id) ON DELETE CASCADE;
ALTER TABLE investment_payments DROP CONSTRAINT IF EXISTS fk_investment_payments_12;
ALTER TABLE investment_payments ADD CONSTRAINT fk_investment_payments_12 FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE investments DROP CONSTRAINT IF EXISTS fk_investments_13;
ALTER TABLE investments ADD CONSTRAINT fk_investments_13 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE loan_payments DROP CONSTRAINT IF EXISTS fk_loan_payments_14;
ALTER TABLE loan_payments ADD CONSTRAINT fk_loan_payments_14 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE loan_payments DROP CONSTRAINT IF EXISTS fk_loan_payments_15;
ALTER TABLE loan_payments ADD CONSTRAINT fk_loan_payments_15 FOREIGN KEY (loan_id, user_id) REFERENCES loans(id, user_id) ON DELETE CASCADE;
ALTER TABLE loan_payments DROP CONSTRAINT IF EXISTS fk_loan_payments_16;
ALTER TABLE loan_payments ADD CONSTRAINT fk_loan_payments_16 FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE loans DROP CONSTRAINT IF EXISTS fk_loans_17;
ALTER TABLE loans ADD CONSTRAINT fk_loans_17 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE loans DROP CONSTRAINT IF EXISTS fk_loans_18;
ALTER TABLE loans ADD CONSTRAINT fk_loans_18 FOREIGN KEY (subcategory_id, user_id) REFERENCES subcategories(id, user_id) ON DELETE RESTRICT;
ALTER TABLE net_worth_snapshots DROP CONSTRAINT IF EXISTS fk_net_worth_snapshots_19;
ALTER TABLE net_worth_snapshots ADD CONSTRAINT fk_net_worth_snapshots_19 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE sessions DROP CONSTRAINT IF EXISTS fk_sessions_20;
ALTER TABLE sessions ADD CONSTRAINT fk_sessions_20 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE subcategories DROP CONSTRAINT IF EXISTS fk_subcategories_21;
ALTER TABLE subcategories ADD CONSTRAINT fk_subcategories_21 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE subcategories DROP CONSTRAINT IF EXISTS fk_subcategories_22;
ALTER TABLE subcategories ADD CONSTRAINT fk_subcategories_22 FOREIGN KEY (type_id, user_id) REFERENCES category_types(id, user_id) ON DELETE CASCADE;
ALTER TABLE transaction_links DROP CONSTRAINT IF EXISTS fk_transaction_links_23;
ALTER TABLE transaction_links ADD CONSTRAINT fk_transaction_links_23 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE transaction_links DROP CONSTRAINT IF EXISTS fk_transaction_links_24;
ALTER TABLE transaction_links ADD CONSTRAINT fk_transaction_links_24 FOREIGN KEY (source_transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE transaction_links DROP CONSTRAINT IF EXISTS fk_transaction_links_25;
ALTER TABLE transaction_links ADD CONSTRAINT fk_transaction_links_25 FOREIGN KEY (target_transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE transaction_splits DROP CONSTRAINT IF EXISTS fk_transaction_splits_26;
ALTER TABLE transaction_splits ADD CONSTRAINT fk_transaction_splits_26 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE transaction_splits DROP CONSTRAINT IF EXISTS fk_transaction_splits_27;
ALTER TABLE transaction_splits ADD CONSTRAINT fk_transaction_splits_27 FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE transaction_splits DROP CONSTRAINT IF EXISTS fk_transaction_splits_28;
ALTER TABLE transaction_splits ADD CONSTRAINT fk_transaction_splits_28 FOREIGN KEY (subcategory_id, user_id) REFERENCES subcategories(id, user_id) ON DELETE RESTRICT;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_29;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_29 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_30;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_30 FOREIGN KEY (account_id, user_id) REFERENCES accounts(id, user_id) ON DELETE RESTRICT;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_31;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_31 FOREIGN KEY (transfer_account_id, user_id) REFERENCES accounts(id, user_id) ON DELETE RESTRICT;
-- The two keys below name the column they null, and must keep naming it.
--
-- Both are composite because a row's id is only unique per person, so a key has to carry user_id
-- to point at one. A bare ON DELETE SET NULL nulls *every* column of the referencing side, which
-- here means user_id as well -- and user_id is NOT NULL, so deleting a purchase that had a linked
-- refund failed outright with "null value in column user_id ... violates not-null constraint",
-- and deleting an entry batch would have failed the same way. Naming the one column to null is
-- the fix; Postgres has accepted the column list since 15, and the hosted database is 17.
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_32;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_32 FOREIGN KEY (batch_id, user_id) REFERENCES entry_batches(id, user_id) ON DELETE SET NULL (batch_id);
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_33;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_33 FOREIGN KEY (type_id, user_id) REFERENCES category_types(id, user_id) ON DELETE RESTRICT;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_34;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_34 FOREIGN KEY (subcategory_id, user_id) REFERENCES subcategories(id, user_id) ON DELETE RESTRICT;
ALTER TABLE transactions DROP CONSTRAINT IF EXISTS fk_transactions_35;
ALTER TABLE transactions ADD CONSTRAINT fk_transactions_35 FOREIGN KEY (linked_transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE SET NULL (linked_transaction_id);
ALTER TABLE user_settings DROP CONSTRAINT IF EXISTS fk_user_settings_36;
ALTER TABLE user_settings ADD CONSTRAINT fk_user_settings_36 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE vacation_expenses DROP CONSTRAINT IF EXISTS fk_vacation_expenses_37;
ALTER TABLE vacation_expenses ADD CONSTRAINT fk_vacation_expenses_37 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE vacation_expenses DROP CONSTRAINT IF EXISTS fk_vacation_expenses_38;
ALTER TABLE vacation_expenses ADD CONSTRAINT fk_vacation_expenses_38 FOREIGN KEY (vacation_id, user_id) REFERENCES vacations(id, user_id) ON DELETE CASCADE;
ALTER TABLE vacation_expenses DROP CONSTRAINT IF EXISTS fk_vacation_expenses_39;
ALTER TABLE vacation_expenses ADD CONSTRAINT fk_vacation_expenses_39 FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE vacations DROP CONSTRAINT IF EXISTS fk_vacations_40;
ALTER TABLE vacations ADD CONSTRAINT fk_vacations_40 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

-- The card a loan sits on, on a database that predates card EMIs.
ALTER TABLE loans ADD COLUMN IF NOT EXISTS account_id TEXT;
ALTER TABLE loans DROP CONSTRAINT IF EXISTS fk_loans_account;
ALTER TABLE loans ADD CONSTRAINT fk_loans_account
  FOREIGN KEY (account_id, user_id) REFERENCES accounts(id, user_id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_loans_account ON loans(account_id);

-- The per-account minimum, on a database that kept one figure for the whole person instead.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS minimum_balance_paise BIGINT NOT NULL DEFAULT 0;

-- A fund bought by instalments, on a database that predates them.
ALTER TABLE investments ADD COLUMN IF NOT EXISTS sip_amount_paise BIGINT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS sip_day BIGINT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS sip_account_id TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS sip_through TEXT;
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_sip_amount_paise_check;
ALTER TABLE investments ADD CONSTRAINT investments_sip_amount_paise_check CHECK (sip_amount_paise > 0);
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_sip_day_check;
ALTER TABLE investments ADD CONSTRAINT investments_sip_day_check CHECK (sip_day BETWEEN 1 AND 31);
ALTER TABLE investments DROP CONSTRAINT IF EXISTS fk_investments_sip_account;
ALTER TABLE investments ADD CONSTRAINT fk_investments_sip_account
  FOREIGN KEY (sip_account_id, user_id) REFERENCES accounts(id, user_id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_investments_sip_account ON investments(sip_account_id);

-- The day a scheme stops paying, and the bank an AutoPay is taken from, on a database that
-- predates both.
ALTER TABLE investments ADD COLUMN IF NOT EXISTS payout_end_date TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS payout_from TEXT;
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS account_id TEXT;
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS debited_through TEXT;
ALTER TABLE autopay_subscriptions DROP CONSTRAINT IF EXISTS fk_autopay_subscriptions_account;
ALTER TABLE autopay_subscriptions ADD CONSTRAINT fk_autopay_subscriptions_account
  FOREIGN KEY (account_id, user_id) REFERENCES accounts(id, user_id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_autopay_subscriptions_account ON autopay_subscriptions(account_id);

-- The fields a person adds to a record themselves, on a database that predates them.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS custom_fields TEXT NOT NULL DEFAULT '[]';
ALTER TABLE insurance_policies ADD COLUMN IF NOT EXISTS custom_fields TEXT NOT NULL DEFAULT '[]';
ALTER TABLE investments ADD COLUMN IF NOT EXISTS custom_fields TEXT NOT NULL DEFAULT '[]';
ALTER TABLE loans ADD COLUMN IF NOT EXISTS custom_fields TEXT NOT NULL DEFAULT '[]';
ALTER TABLE vacations ADD COLUMN IF NOT EXISTS custom_fields TEXT NOT NULL DEFAULT '[]';

-- The logo chosen for an account or an AutoPay, on a database that predates logos. NULL, the
-- default, guesses one from the name, so nothing already stored needs a value.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS logo TEXT;
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS logo TEXT;

-- ---------------------------------------------------------------------------------------------
-- A cadence, and an end date where there used to be a count of months.
--
-- The count and the date say the same thing while everything is monthly, and stop saying it the
-- moment a subscription comes out quarterly. So "end_date" is added, backfilled from the count
-- that is already stored, and becomes the thing the application reads.
--
-- "duration_months" is deliberately NOT dropped. It is the owner's real money in this database,
-- the drop is irreversible, and keeping the column costs a few bytes a row. It is kept in step
-- with "end_date" by the service that writes one, so a rollback to the previous build still
-- finds the value it expects rather than a NULL it will divide by.
--
-- The backfill uses the same arithmetic the application used to compute an expiry from a count,
-- so every row that existed before this runs expires on exactly the day it expired before. That
-- is not asserted here; it is measured, in insurance-16 leaf-1.1.1:G1.
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS cadence TEXT NOT NULL DEFAULT 'monthly';
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS end_date TEXT;
--
-- Postgres adds months by clamping a month end -- 31 January + 1 month is 28 February -- and
-- so does the application's addMonthsToIsoDate, which is what computed every expiry before this
-- column existed. So the plain interval is the right arithmetic.
--
-- A version of this backfill that rolled instead (31 January + 1 month = 3 March) shipped for a
-- while, certified by a check whose oracle was a re-implementation rather than the application's
-- own function. It moved month-end subscriptions' end dates a few days later, which let one more
-- due date in before them: one extra debit at the end of the term.
UPDATE autopay_subscriptions
   SET end_date = to_char((to_date(start_date, 'YYYY-MM-DD') + (duration_months || ' months')::interval), 'YYYY-MM-DD')
 WHERE end_date IS NULL;

-- repair:start
-- Puts back the rows that rolling backfill moved. They are exactly the rows whose end date equals
-- start + duration rolled, where that differs from start + duration clamped. A row whose end date
-- was chosen by hand never matches: its duration_months is computed from that end date, so the
-- rolled date it would need is always a different day. Safe to run on every start -- once a row
-- is repaired it no longer matches.
UPDATE autopay_subscriptions
   SET end_date = to_char((to_date(start_date, 'YYYY-MM-DD') + (duration_months || ' months')::interval), 'YYYY-MM-DD')
 WHERE end_date = to_char(date_trunc('month', to_date(start_date, 'YYYY-MM-DD')) + (duration_months || ' months')::interval + ((extract(day from to_date(start_date, 'YYYY-MM-DD'))::int - 1) || ' days')::interval, 'YYYY-MM-DD')
   AND to_char(date_trunc('month', to_date(start_date, 'YYYY-MM-DD')) + (duration_months || ' months')::interval + ((extract(day from to_date(start_date, 'YYYY-MM-DD'))::int - 1) || ' days')::interval, 'YYYY-MM-DD') <> to_char((to_date(start_date, 'YYYY-MM-DD') + (duration_months || ' months')::interval), 'YYYY-MM-DD');
-- repair:end

-- The insurance tables, on a database that predates them.
ALTER TABLE insurance_policies DROP CONSTRAINT IF EXISTS fk_insurance_policies_user;
ALTER TABLE insurance_policies ADD CONSTRAINT fk_insurance_policies_user
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE insurance_policies DROP CONSTRAINT IF EXISTS fk_insurance_policies_account;
ALTER TABLE insurance_policies ADD CONSTRAINT fk_insurance_policies_account
  FOREIGN KEY (account_id, user_id) REFERENCES accounts(id, user_id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_insurance_policies_id_owner ON insurance_policies(id, user_id);
CREATE INDEX IF NOT EXISTS idx_insurance_policies_owner ON insurance_policies(user_id);
CREATE INDEX IF NOT EXISTS idx_insurance_policies_account ON insurance_policies(account_id);

ALTER TABLE insurance_payments DROP CONSTRAINT IF EXISTS fk_insurance_payments_user;
ALTER TABLE insurance_payments ADD CONSTRAINT fk_insurance_payments_user
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
-- Cascading from the policy is what lets a policy be deleted while its premiums stay: the link
-- row goes, the transaction it pointed at does not, because the link lives in a table of its own
-- rather than in a column on the transaction.
ALTER TABLE insurance_payments DROP CONSTRAINT IF EXISTS fk_insurance_payments_policy;
ALTER TABLE insurance_payments ADD CONSTRAINT fk_insurance_payments_policy
  FOREIGN KEY (policy_id, user_id) REFERENCES insurance_policies(id, user_id) ON DELETE CASCADE;
ALTER TABLE insurance_payments DROP CONSTRAINT IF EXISTS fk_insurance_payments_transaction;
ALTER TABLE insurance_payments ADD CONSTRAINT fk_insurance_payments_transaction
  FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_insurance_payments_owner ON insurance_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_insurance_payments_policy ON insurance_payments(policy_id);
CREATE INDEX IF NOT EXISTS idx_insurance_payments_transaction ON insurance_payments(transaction_id);

-- The lent loan tables, on a database that predates them.
ALTER TABLE lent_loans DROP CONSTRAINT IF EXISTS fk_lent_loans_user;
ALTER TABLE lent_loans ADD CONSTRAINT fk_lent_loans_user
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_lent_loans_owner ON lent_loans(user_id);

ALTER TABLE lent_loan_transactions DROP CONSTRAINT IF EXISTS fk_lent_loan_transactions_user;
ALTER TABLE lent_loan_transactions ADD CONSTRAINT fk_lent_loan_transactions_user
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE lent_loan_transactions DROP CONSTRAINT IF EXISTS fk_lent_loan_transactions_loan;
ALTER TABLE lent_loan_transactions ADD CONSTRAINT fk_lent_loan_transactions_loan
  FOREIGN KEY (lent_loan_id, user_id) REFERENCES lent_loans(id, user_id) ON DELETE CASCADE;
ALTER TABLE lent_loan_transactions DROP CONSTRAINT IF EXISTS fk_lent_loan_transactions_transaction;
ALTER TABLE lent_loan_transactions ADD CONSTRAINT fk_lent_loan_transactions_transaction
  FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_lent_loan_transactions_owner ON lent_loan_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_lent_loan_transactions_loan ON lent_loan_transactions(lent_loan_id);
CREATE INDEX IF NOT EXISTS idx_lent_loan_transactions_transaction ON lent_loan_transactions(transaction_id);

-- Bills split with people, on a database that predates them. Somebody who owes only shares has
-- been lent nothing outright, which the first version of this table did not allow.
ALTER TABLE lent_loans DROP CONSTRAINT IF EXISTS lent_loans_amount_paise_check;
ALTER TABLE lent_loans ADD CONSTRAINT lent_loans_amount_paise_check CHECK (amount_paise >= 0);
ALTER TABLE bill_shares DROP CONSTRAINT IF EXISTS fk_bill_shares_user;
ALTER TABLE bill_shares ADD CONSTRAINT fk_bill_shares_user
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE bill_shares DROP CONSTRAINT IF EXISTS fk_bill_shares_transaction;
ALTER TABLE bill_shares ADD CONSTRAINT fk_bill_shares_transaction
  FOREIGN KEY (transaction_id, user_id) REFERENCES transactions(id, user_id) ON DELETE CASCADE;
ALTER TABLE bill_shares DROP CONSTRAINT IF EXISTS fk_bill_shares_loan;
ALTER TABLE bill_shares ADD CONSTRAINT fk_bill_shares_loan
  FOREIGN KEY (lent_loan_id, user_id) REFERENCES lent_loans(id, user_id) ON DELETE SET NULL (lent_loan_id);
CREATE INDEX IF NOT EXISTS idx_bill_shares_owner ON bill_shares(user_id);
CREATE INDEX IF NOT EXISTS idx_bill_shares_transaction ON bill_shares(transaction_id);
CREATE INDEX IF NOT EXISTS idx_bill_shares_loan ON bill_shares(lent_loan_id);

-- A holding that pays money back at an interval, on a database that predates post office schemes.
ALTER TABLE investments ADD COLUMN IF NOT EXISTS payout_frequency TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS payout_amount_paise BIGINT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS payout_day BIGINT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS payout_account_id TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS payout_through TEXT;
-- A holding of a kind the owner named (Silver): the Investment SubType that names and groups it.
-- Built-in kinds leave it empty; their type says what they are.
ALTER TABLE investments ADD COLUMN IF NOT EXISTS subcategory_id TEXT;
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_payout_frequency_check;
ALTER TABLE investments ADD CONSTRAINT investments_payout_frequency_check
  CHECK (payout_frequency IN ('monthly', 'quarterly', 'half_yearly', 'yearly'));
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_payout_amount_paise_check;
ALTER TABLE investments ADD CONSTRAINT investments_payout_amount_paise_check CHECK (payout_amount_paise > 0);
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_payout_day_check;
ALTER TABLE investments ADD CONSTRAINT investments_payout_day_check CHECK (payout_day BETWEEN 1 AND 31);
ALTER TABLE investments DROP CONSTRAINT IF EXISTS fk_investments_payout_account;
ALTER TABLE investments ADD CONSTRAINT fk_investments_payout_account
  FOREIGN KEY (payout_account_id, user_id) REFERENCES accounts(id, user_id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_investments_payout_account ON investments(payout_account_id);
-- The type list, on a database that predates post office schemes.
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_type_check;
ALTER TABLE investments ADD CONSTRAINT investments_type_check
  CHECK (type IN ('stocks', 'mutual_funds', 'gold', 'land', 'property', 'pf', 'fd', 'bonds', 'post_office', 'other'));

-- Gold by the gram and stocks by the share. The typed quantity stays in shares (grams for gold),
-- counted as of its own day the way invested is, so a payment dated after it adds its quantity on
-- top. Gold is 24K, 22K or 18K and valued at the household's price for that purity, kept in
-- user_settings; a stock carries its own price per share and the day it was set.
ALTER TABLE investments ADD COLUMN IF NOT EXISTS quantity_as_of TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS purity TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS unit_price_paise BIGINT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS price_as_of TEXT;
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_purity_check;
ALTER TABLE investments ADD CONSTRAINT investments_purity_check CHECK (purity IN ('24k', '22k', '18k'));
ALTER TABLE investments DROP CONSTRAINT IF EXISTS investments_unit_price_paise_check;
ALTER TABLE investments ADD CONSTRAINT investments_unit_price_paise_check CHECK (unit_price_paise > 0);
-- The grams or shares one payment bought. Empty on payments from before it was asked.
ALTER TABLE investment_payments ADD COLUMN IF NOT EXISTS quantity REAL;
ALTER TABLE investment_payments DROP CONSTRAINT IF EXISTS investment_payments_quantity_check;
ALTER TABLE investment_payments ADD CONSTRAINT investment_payments_quantity_check CHECK (quantity > 0);

-- Savings goals: a target, an optional date, and what fills it -- a bank account's balance, an
-- investment's value, or an amount the person types in. The link columns carry no foreign key on
-- purpose: an account or holding deleted later leaves the goal standing on its typed amount, and a
-- composite key with ON DELETE SET NULL would null the owner column too.
CREATE TABLE IF NOT EXISTS savings_goals (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  target_paise BIGINT NOT NULL CHECK (target_paise > 0),
  target_date TEXT,
  account_id TEXT,
  investment_id TEXT,
  saved_paise BIGINT NOT NULL DEFAULT 0 CHECK (saved_paise >= 0),
  created_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  updated_at TEXT NOT NULL DEFAULT to_char((now() AT TIME ZONE 'utc'), 'YYYY-MM-DD HH24:MI:SS'),
  PRIMARY KEY (id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_savings_goals_owner ON savings_goals(user_id);
ALTER TABLE savings_goals DROP CONSTRAINT IF EXISTS fk_savings_goals_owner;
ALTER TABLE savings_goals ADD CONSTRAINT fk_savings_goals_owner FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
-- The order the goals were put in: lowest first, and one never placed comes after them all. Only the
-- order is read from it; the 1, 2, 3 a person sees is counted off, so removing a goal leaves no gap.
ALTER TABLE savings_goals ADD COLUMN IF NOT EXISTS priority INTEGER;

-- An AutoPay or a fund's SIP stopped for a while: nothing is taken from paused_from up to, and not
-- including, paused_until. No paused_until waits until the person resumes it. A pause that is over
-- stays here, so the days it skipped are still known to be skipped rather than missed; once there is
-- another, it moves to the earlier ones, a JSON list.
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS paused_from TEXT;
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS paused_until TEXT;
ALTER TABLE autopay_subscriptions ADD COLUMN IF NOT EXISTS earlier_pauses TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS sip_paused_from TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS sip_paused_until TEXT;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS sip_earlier_pauses TEXT;

-- Deny by default to anyone who does not bypass row level security.
--
-- The application reaches this database over a Postgres connection as a role that bypasses
-- RLS, so none of this applies to it. What it closes is the REST endpoint a hosted Postgres
-- puts in front of the same tables: its anonymous key is public by design, and with RLS off
-- it could read and write everything here. Measured before this was added -- that key returned
-- the owner's transactions and email over the open internet.
--
-- No policy here grants the REST endpoint's roles anything; there is nobody who should reach
-- these tables that way at all. The policies at the end of this file are for finance_app alone.
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE autopay_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE autopay_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE insurance_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE insurance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE lent_loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE bill_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE lent_loan_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sign_in_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE budget_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE category_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE investment_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE loan_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE net_worth_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subcategories ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE vacation_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE vacations ENABLE ROW LEVEL SECURITY;
ALTER TABLE savings_goals ENABLE ROW LEVEL SECURITY;

-- The policies for finance_app, the role row-level security applies to.
--
-- They were first written straight into the hosted database (migration rls_app_role_and_policies),
-- and every table added after that arrived with RLS on and no policy: insurance, money lent, the
-- sign-in failures. Here they are applied with the schema, so a new table gets its policy the day
-- it ships. Only where finance_app exists -- an in-process database has no such role, and nothing
-- connects to it that row-level security would apply to.
--
-- "Nobody identified yet" is tested as an empty setting, not a NULL one. A setting made LOCAL to
-- a transaction reads back as '' once that transaction ends, not as NULL, and a pooled
-- connection has almost always served an earlier request. The first policies tested IS NULL,
-- which would have refused every sign-in on a reused connection.
DO $policies$
DECLARE
  t text;
  unidentified constant text := $u$COALESCE(current_setting('app.user_id', true), '') = ''$u$;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finance_app') THEN
    RETURN;
  END IF;

  -- Every table that carries a person and has no policy of its own yet: only that person's rows.
  FOR t IN
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    WHERE c.relkind = 'r'
      AND c.relname <> 'sessions'
      AND c.relname <> 'password_resets'
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'user_id' AND NOT a.attisdropped)
      AND NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid)
  LOOP
    EXECUTE format(
      'CREATE POLICY app_owns_row ON public.%I FOR ALL TO finance_app '
      || 'USING (user_id = current_setting(''app.user_id'', true)) '
      || 'WITH CHECK (user_id = current_setting(''app.user_id'', true))', t);
  END LOOP;

  -- The authentication surface: reached before anybody is known, so unscoped only then.
  DROP POLICY IF EXISTS app_sessions ON public.sessions;
  EXECUTE 'CREATE POLICY app_sessions ON public.sessions FOR ALL TO finance_app USING ('
    || unidentified || ' OR user_id = current_setting(''app.user_id'', true)) WITH CHECK ('
    || unidentified || ' OR user_id = current_setting(''app.user_id'', true))';
  DROP POLICY IF EXISTS app_users ON public.users;
  EXECUTE 'CREATE POLICY app_users ON public.users FOR ALL TO finance_app USING ('
    || unidentified || ' OR id = current_setting(''app.user_id'', true)) WITH CHECK ('
    || unidentified || ' OR id = current_setting(''app.user_id'', true))';

  -- Failed sign-ins belong to no person and are only ever counted during sign-in itself, so a
  -- signed-in request cannot read which addresses have been tried.
  DROP POLICY IF EXISTS app_sign_in ON public.sign_in_failures;
  EXECUTE 'CREATE POLICY app_sign_in ON public.sign_in_failures FOR ALL TO finance_app USING ('
    || unidentified || ') WITH CHECK (' || unidentified || ')';

  -- Reset links are asked for and used by somebody who cannot sign in, so like the failures they
  -- are reachable only before anybody is identified: a signed-in request cannot read them at all.
  -- Granted here as well, because the role's grants were given once, to the tables of the day, and
  -- a table created since is closed to it until somebody grants it.
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.password_resets TO finance_app';
  -- Tables added since the role's grants were given, for the same reason.
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.savings_goals TO finance_app';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.bill_shares TO finance_app';
  DROP POLICY IF EXISTS app_password_resets ON public.password_resets;
  EXECUTE 'CREATE POLICY app_password_resets ON public.password_resets FOR ALL TO finance_app USING ('
    || unidentified || ') WITH CHECK (' || unidentified || ')';

  -- Facts about the installation rather than a person.
  DROP POLICY IF EXISTS app_global ON public.app_settings;
  CREATE POLICY app_global ON public.app_settings FOR ALL TO finance_app USING (true) WITH CHECK (true);
  DROP POLICY IF EXISTS app_global ON public.schema_state;
  CREATE POLICY app_global ON public.schema_state FOR ALL TO finance_app USING (true) WITH CHECK (true);
END
$policies$;
`;
