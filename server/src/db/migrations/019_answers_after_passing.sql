-- Correct answers stay hidden until the student opens them. A replay on the same day is then practice and can't raise the stars.
ALTER TABLE activity_attempts ADD COLUMN IF NOT EXISTS answers_seen_at TEXT;               -- when this attempt's correct answers were shown
ALTER TABLE activity_attempts ADD COLUMN IF NOT EXISTS counts INTEGER NOT NULL DEFAULT 1;  -- 0 = practice after seeing the answers that day
-- Every attempt finished before this showed its answers straight away.
UPDATE activity_attempts SET answers_seen_at = finished_at WHERE finished_at IS NOT NULL AND answers_seen_at IS NULL;
