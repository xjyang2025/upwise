-- Feedback from students and tutors, for administrators only. The picture sits beside its message, never among the
-- shared files, so no other page can hand it out.
CREATE TABLE IF NOT EXISTS feedback (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  sender_name TEXT NOT NULL,
  sender_role TEXT NOT NULL,
  sample      INTEGER NOT NULL DEFAULT 0, -- sent by an administrator trying a sample account
  kind        TEXT NOT NULL CHECK (kind IN ('problem', 'idea', 'question', 'other')),
  message     TEXT NOT NULL,
  page        TEXT,
  image       BYTEA,
  image_type  TEXT,
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'done')),
  handled_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  handled_at  TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status, created_at);
CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id, created_at);
