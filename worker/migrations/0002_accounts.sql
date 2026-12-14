-- Accounts: one global database shared by every user of the app. Each
-- user signs in with a passkey; rows belong to a user.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,            -- credential id, base64url
  user_id TEXT NOT NULL,
  public_key TEXT NOT NULL,       -- COSE public key, base64url
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT NOT NULL DEFAULT '[]',
  backed_up INTEGER NOT NULL DEFAULT 0,
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys (user_id);

-- One-time WebAuthn challenges, deleted when used or expired.
CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,             -- 'register' | 'login' | 'add'
  challenge TEXT NOT NULL,
  user_id TEXT,
  name TEXT,
  expires_at TEXT NOT NULL
);

-- Rows become per user. The single-user table held nothing worth keeping.
DROP TABLE IF EXISTS rows;
CREATE TABLE rows (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  uid TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL,
  seq INTEGER NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (user_id, kind, uid)
);
-- Every pull is "this user's rows after seq", so this index makes a sync
-- that finds nothing new cost one index probe.
CREATE INDEX IF NOT EXISTS rows_user_seq ON rows (user_id, seq);
