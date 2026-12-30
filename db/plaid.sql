-- Additive v3 migration; existing dashboard and Google sessions stay untouched.
CREATE TABLE IF NOT EXISTS la_bank_items (
  id text PRIMARY KEY,
  google_sub text NOT NULL REFERENCES la_users(google_sub) ON DELETE CASCADE,
  environment text NOT NULL CHECK (environment IN ('sandbox','production')),
  plaid_item_id text NOT NULL,
  institution_id text NOT NULL,
  institution_name text NOT NULL,
  encrypted_token text NOT NULL,
  cursor text,
  accounts jsonb NOT NULL DEFAULT '[]'::jsonb,
  transactions jsonb NOT NULL DEFAULT '{}'::jsonb,
  overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision integer NOT NULL DEFAULT 0,
  last_sync_at timestamptz,
  sync_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(environment,plaid_item_id),
  UNIQUE(google_sub,environment,institution_id)
);
CREATE INDEX IF NOT EXISTS la_bank_items_owner ON la_bank_items(google_sub,environment);
CREATE TABLE IF NOT EXISTS la_bank_flows (
  id_hash text PRIMARY KEY,
  google_sub text NOT NULL REFERENCES la_users(google_sub) ON DELETE CASCADE,
  environment text NOT NULL,
  reconnect_item text,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS la_bank_flows_expiry ON la_bank_flows(expires_at);
CREATE TABLE IF NOT EXISTS la_bank_rules (
  google_sub text NOT NULL REFERENCES la_users(google_sub) ON DELETE CASCADE,
  environment text NOT NULL,
  merchant_key text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('out','in')),
  classification jsonb NOT NULL,
  PRIMARY KEY(google_sub,environment,merchant_key,direction)
);
