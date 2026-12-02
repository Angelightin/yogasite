CREATE TABLE IF NOT EXISTS studio_drafts (
  collection TEXT NOT NULL,
  item_key TEXT NOT NULL,
  payload TEXT NOT NULL,
  baseline TEXT,
  token TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (collection, item_key)
);
--> statement-breakpoint
ALTER TABLE studio_content ADD COLUMN last_write TEXT;
