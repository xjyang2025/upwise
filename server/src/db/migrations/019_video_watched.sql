-- How far a student has watched the video of a video activity. Only adds a table. Until `done`, they can't jump past `seconds`.
CREATE TABLE IF NOT EXISTS video_watched (
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url         TEXT NOT NULL,               -- a different video starts again
  seconds     NUMERIC NOT NULL DEFAULT 0,
  done        NUMERIC NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (activity_id, student_id)
);
