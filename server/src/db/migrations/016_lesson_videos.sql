-- Videos attached to a lesson: a JSON list of { title, url }, like its slides.
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS videos_json TEXT;
