CREATE TABLE IF NOT EXISTS cms_pages (
  key TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  draft TEXT NOT NULL,
  live TEXT,
  revision INTEGER NOT NULL DEFAULT 0,
  live_version INTEGER,
  updated_at TEXT,
  published_at TEXT
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS cms_history (
  key TEXT NOT NULL,
  version INTEGER NOT NULL,
  label TEXT NOT NULL,
  payload TEXT NOT NULL,
  published_at TEXT NOT NULL,
  PRIMARY KEY (key, version)
);
