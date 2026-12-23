-- Private tutoring: one-to-one classes with no fixed week, students asking for another time, what happened in a lesson,
-- and progress reports a tutor can edit and share with parents.
ALTER TABLE classes ADD COLUMN IF NOT EXISTS format TEXT NOT NULL DEFAULT 'group' CHECK (format IN ('solo','group'));
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS recap TEXT;          -- shared with students and used in reports (lessons.notes stays private)
CREATE TABLE IF NOT EXISTS lesson_feedback (
  lesson_id   TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  effort      NUMERIC CHECK (effort BETWEEN 1 AND 5),
  went_well   TEXT,
  next_step   TEXT,
  private_note TEXT,                                               -- only the tutor sees this
  updated_by  TEXT NOT NULL REFERENCES users(id),
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (lesson_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_lfb_student ON lesson_feedback(student_id);
CREATE TABLE IF NOT EXISTS reschedule_requests (
  id          TEXT PRIMARY KEY,
  lesson_id   TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason      TEXT,
  options_json TEXT NOT NULL DEFAULT '[]',                         -- times the student can do, as ISO strings
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','declined','withdrawn')),
  reply       TEXT,
  decided_by  TEXT REFERENCES users(id),
  decided_at  TEXT,
  created_at  TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_resched_open ON reschedule_requests(lesson_id, student_id) WHERE status='open';
CREATE TABLE IF NOT EXISTS reports (
  id          TEXT PRIMARY KEY,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id   TEXT NOT NULL REFERENCES users(id),
  title       TEXT NOT NULL,
  period_from TEXT NOT NULL,
  period_to   TEXT NOT NULL,
  lang        TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en','zh')),
  class_ids_json TEXT NOT NULL DEFAULT '[]',
  data_json   TEXT NOT NULL,                                       -- the figures as they were when compiled
  content_json TEXT NOT NULL,                                      -- the tutor's words and which sections show
  share_token TEXT UNIQUE,
  share_until TEXT,
  views       NUMERIC NOT NULL DEFAULT 0,
  last_viewed_at TEXT,
  emailed_to  TEXT,
  emailed_at  TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_student ON reports(student_id, period_to);
