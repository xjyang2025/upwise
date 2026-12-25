-- The quest map in Practice. Only adds: activities, scores and rewards stay exactly as they are. Stars are worked out
-- from the best score already recorded, so nothing is copied or changed.
-- A class without a row here uses the defaults in services/quest.ts.
CREATE TABLE IF NOT EXISTS quest_maps (
  class_id    TEXT PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
  pass_pct    NUMERIC NOT NULL DEFAULT 60 CHECK (pass_pct BETWEEN 1 AND 100),
  boss        NUMERIC NOT NULL DEFAULT 1,
  any_order   NUMERIC NOT NULL DEFAULT 0,
  order_json  TEXT NOT NULL DEFAULT '[]',   -- activity ids in the tutor's order; ones not listed follow, oldest first
  hidden_json TEXT NOT NULL DEFAULT '[]',   -- activity ids kept off the map (still on the game shelf)
  updated_at  TEXT NOT NULL
);
-- Stops a tutor opened early for one student. stop = an activity id, or 'boss:' and the stage's key.
CREATE TABLE IF NOT EXISTS quest_unlocks (
  class_id   TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stop       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (class_id, student_id, stop)
);
CREATE TABLE IF NOT EXISTS boss_attempts (
  id          TEXT PRIMARY KEY,
  class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stage       TEXT NOT NULL,                -- a topic id, or 'other' for games without a topic
  items_json  TEXT NOT NULL,                -- the shuffled questions, with answers: never sent to the student whole
  position    NUMERIC NOT NULL DEFAULT 0,
  correct     NUMERIC NOT NULL DEFAULT 0,
  wrong       NUMERIC NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','won','lost')),
  started_at  TEXT NOT NULL,
  finished_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_boss_active ON boss_attempts(class_id, student_id, stage) WHERE status='active';
CREATE INDEX IF NOT EXISTS idx_boss_student ON boss_attempts(student_id, class_id);
