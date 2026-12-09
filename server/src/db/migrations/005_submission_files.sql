-- A submission can carry several files (e.g. one photo per page). submissions.file_id stays as the first one.
CREATE TABLE IF NOT EXISTS submission_files (
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  file_id       TEXT NOT NULL REFERENCES files(id),
  position      NUMERIC NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  PRIMARY KEY (submission_id, file_id)
);
CREATE INDEX IF NOT EXISTS idx_subfiles_file ON submission_files(file_id);
INSERT INTO submission_files (submission_id, file_id, position, created_at)
  SELECT id, file_id, 0, COALESCE(submitted_at, created_at) FROM submissions WHERE file_id IS NOT NULL
  ON CONFLICT DO NOTHING;
