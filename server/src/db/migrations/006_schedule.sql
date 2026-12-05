-- Flexible class schedules (Apple-Calendar-style repeats), meeting links and lesson alerts.
-- `room` stays as the column name but is shown as "Location" and may hold any place name.
ALTER TABLE classes ADD COLUMN repeat_json TEXT;
ALTER TABLE classes ADD COLUMN link_url TEXT;
ALTER TABLE classes ADD COLUMN alert_min INTEGER DEFAULT 30;
ALTER TABLE lessons ADD COLUMN link_url TEXT;
ALTER TABLE lessons ADD COLUMN reminded_at TEXT;
CREATE INDEX IF NOT EXISTS idx_lessons_starts ON lessons(starts_at);
