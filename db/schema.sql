-- Life Analytics v2: apply once to the dedicated Neon database.
-- The statements are idempotent and do not delete existing records.
CREATE TABLE IF NOT EXISTS la_users (
  google_sub text PRIMARY KEY,
  email text NOT NULL,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS la_oauth_attempts (
  state_hash text PRIMARY KEY,
  browser_hash text NOT NULL,
  nonce text NOT NULL,
  code_verifier text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS la_oauth_attempts_expiry_idx ON la_oauth_attempts(expires_at);

CREATE TABLE IF NOT EXISTS la_sessions (
  token_hash text PRIMARY KEY,
  google_sub text NOT NULL REFERENCES la_users(google_sub) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS la_sessions_expiry_idx ON la_sessions(expires_at);
CREATE INDEX IF NOT EXISTS la_sessions_user_idx ON la_sessions(google_sub);

-- One versioned dashboard document per Google account. A conditional UPDATE
-- prevents one device from silently overwriting another device's edits.
CREATE TABLE IF NOT EXISTS la_dashboards (
  google_sub text PRIMARY KEY REFERENCES la_users(google_sub) ON DELETE CASCADE,
  state jsonb NOT NULL CHECK (jsonb_typeof(state) = 'object'),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
