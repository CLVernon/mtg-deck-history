-- One row per deck, version, sideboard plan or match, keyed by the app's
-- device-independent uid. Deleted rows stay as tombstones (deleted = 1).
-- `seq` grows with every write so a device can ask for "everything since".
CREATE TABLE IF NOT EXISTS rows (
  kind TEXT NOT NULL,
  uid TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL,
  seq INTEGER NOT NULL,
  device TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (kind, uid)
);
CREATE INDEX IF NOT EXISTS rows_seq ON rows (seq);
