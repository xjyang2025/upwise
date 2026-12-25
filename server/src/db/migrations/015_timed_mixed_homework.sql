-- Homework of any type can have a time limit, and one homework can hold several types. Only adds: existing homework,
-- timed essays and hand-ins stay exactly as they are (no limit, one type).
ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_kind_check;
ALTER TABLE assignments ADD CONSTRAINT assignments_kind_check CHECK (kind IN ('questions','file','essay','activity','offline','mixed'));
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS time_limit_min DOUBLE PRECISION CHECK (time_limit_min > 0); -- NULL = no limit. Essays keep theirs in essay_json.
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS parts_json TEXT;        -- kind 'mixed': [{type, marks?, instructions?}] in the order students see them
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS part_scores_json TEXT;  -- kind 'mixed': {essay, file, activity} marks, and activity_auto {score, max, review}

-- One row per timed attempt. The server's clock decides; the student's screen only shows it.
CREATE TABLE IF NOT EXISTS work_sessions (
  id             TEXT PRIMARY KEY,
  assignment_id  TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  submission_id  TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  started_at     TEXT NOT NULL,
  time_limit_sec NUMERIC NOT NULL,
  deadline_at    TEXT NOT NULL,
  extension_sec  NUMERIC NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','submitted')),
  submitted_at   TEXT,
  auto_submitted NUMERIC NOT NULL DEFAULT 0,
  UNIQUE (submission_id)
);
CREATE INDEX IF NOT EXISTS idx_work_active ON work_sessions(deadline_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS idx_work_student ON work_sessions(assignment_id, student_id);
