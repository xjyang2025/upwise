-- Per-day activity counters used for missions (e.g. flashcards reviewed today).
CREATE TABLE daily_counters (
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  key        TEXT NOT NULL,
  n          INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, day, key)
);
-- Materials opened by students (learning history + "who has read this").
CREATE TABLE material_views (
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_at    TEXT NOT NULL,
  last_at     TEXT NOT NULL,
  count       INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (material_id, student_id)
);
