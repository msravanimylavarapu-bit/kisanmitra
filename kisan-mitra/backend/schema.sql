-- Database tables (PostgreSQL). Created automatically when the server starts.
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  pass_hash TEXT,                       -- bcrypt hash, never the real password
  google_sub TEXT,
  google_email TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_email TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_unique_idx
  ON users(google_sub) WHERE google_sub IS NOT NULL;
CREATE TABLE IF NOT EXISTS profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name TEXT, phone TEXT, state TEXT, district TEXT, village TEXT,
  occ TEXT, land TEXT, landdoc TEXT, age TEXT, inc TEXT,
  tax TEXT, govt TEXT,
  bank TEXT -- AES-256-GCM ciphertext written by the API
);
CREATE TABLE IF NOT EXISTS loans (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  who TEXT NOT NULL,
  principal DOUBLE PRECISION NOT NULL,
  rate DOUBLE PRECISION DEFAULT 0,
  interest_mode TEXT NOT NULL DEFAULT 'simple' CHECK (interest_mode IN ('simple','compound')),
  taken_on DATE DEFAULT CURRENT_DATE
);
ALTER TABLE loans ADD COLUMN IF NOT EXISTS interest_mode TEXT NOT NULL DEFAULT 'simple';
CREATE INDEX IF NOT EXISTS loans_user_idx ON loans(user_id);
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens(user_id);
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  amount DOUBLE PRECISION NOT NULL,
  paid_on TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS payments_loan_idx ON payments(loan_id);
CREATE TABLE IF NOT EXISTS checklist (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  PRIMARY KEY (user_id, item)
);
CREATE TABLE IF NOT EXISTS scheme_applications (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scheme_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'saved' CHECK (status IN ('saved','applied','approved')),
  reference TEXT NOT NULL DEFAULT '',
  renewal_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, scheme_id)
);
CREATE TABLE IF NOT EXISTS otps (
  phone TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  expires BIGINT NOT NULL,
  tries INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS otp_send_limits (
  phone TEXT PRIMARY KEY,
  next_allowed_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS password_reset_tokens_user_idx ON password_reset_tokens(user_id);
CREATE TABLE IF NOT EXISTS email_link_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS email_link_tokens_user_idx ON email_link_tokens(user_id);
