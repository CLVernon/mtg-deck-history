-- A per-account count of live rows kept by triggers, so the wipe guard in
-- /sync (how much of the account would a push's deletions remove?) costs one
-- primary-key read, and an index so counting a device's recent deletions
-- reads only those rows.
ALTER TABLE users ADD COLUMN live_count INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER IF NOT EXISTS rows_live_insert AFTER INSERT ON rows WHEN NEW.deleted = 0
BEGIN
  UPDATE users SET live_count = live_count + 1 WHERE id = NEW.user_id;
END;

CREATE TRIGGER IF NOT EXISTS rows_live_delete AFTER DELETE ON rows WHEN OLD.deleted = 0
BEGIN
  UPDATE users SET live_count = live_count - 1 WHERE id = OLD.user_id;
END;

CREATE TRIGGER IF NOT EXISTS rows_live_update AFTER UPDATE OF deleted ON rows WHEN NEW.deleted <> OLD.deleted
BEGIN
  UPDATE users SET live_count = live_count + (CASE WHEN NEW.deleted = 0 THEN 1 ELSE -1 END) WHERE id = NEW.user_id;
END;

UPDATE users SET live_count = (SELECT COUNT(*) FROM rows WHERE rows.user_id = users.id AND rows.deleted = 0);

CREATE INDEX IF NOT EXISTS rows_user_deleted_at ON rows (user_id, deleted, updated_at);
