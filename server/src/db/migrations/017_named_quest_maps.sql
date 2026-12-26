-- Several named quest maps for one class. Only adds. Every class keeps its first map (the row in quest_maps, or the
-- defaults); a topic listed below sits on a map of its own choosing instead. Stars, unlocks and boss wins stay as they are.
ALTER TABLE quest_maps ADD COLUMN IF NOT EXISTS name TEXT;
CREATE TABLE IF NOT EXISTS quest_paths (
  id         TEXT PRIMARY KEY,
  class_id   TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  pass_pct   NUMERIC NOT NULL DEFAULT 60 CHECK (pass_pct BETWEEN 1 AND 100),
  boss       NUMERIC NOT NULL DEFAULT 1,
  any_order  NUMERIC NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quest_paths_class ON quest_paths(class_id, created_at);
CREATE TABLE IF NOT EXISTS quest_path_stages (
  class_id TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  stage    TEXT NOT NULL,   -- a topic id, or 'other' for games without a topic
  path_id  TEXT NOT NULL REFERENCES quest_paths(id) ON DELETE CASCADE,
  PRIMARY KEY (class_id, stage)
);
