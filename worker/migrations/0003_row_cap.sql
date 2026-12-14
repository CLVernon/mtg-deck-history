-- A per-account row counter kept by triggers, so the cap on rows per
-- account is checked with one primary-key read instead of a count that
-- scans the account's rows on every push. An upsert that only updates an
-- existing row fires no INSERT trigger, so the count is rows present.
ALTER TABLE users ADD COLUMN row_count INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER IF NOT EXISTS rows_count_insert AFTER INSERT ON rows
BEGIN
  UPDATE users SET row_count = row_count + 1 WHERE id = NEW.user_id;
END;

CREATE TRIGGER IF NOT EXISTS rows_count_delete AFTER DELETE ON rows
BEGIN
  UPDATE users SET row_count = row_count - 1 WHERE id = OLD.user_id;
END;

UPDATE users SET row_count = (SELECT COUNT(*) FROM rows WHERE rows.user_id = users.id);
