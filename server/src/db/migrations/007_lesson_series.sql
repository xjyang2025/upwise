-- Which occurrence of the class's repeat a lesson belongs to (its original start), so a lesson that was
-- moved (e.g. Wed → Tue) or cancelled for one week is never re-created when the schedule is applied again.
-- NULL for one-off lessons added by hand.
ALTER TABLE lessons ADD COLUMN series_at TEXT;
UPDATE lessons SET series_at = starts_at;
CREATE INDEX IF NOT EXISTS idx_lessons_series ON lessons(class_id, series_at);
