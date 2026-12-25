-- Links to a lesson's slides (Google Slides, Canva, PowerPoint…): a JSON list of { title, url }, kept apart from its objectives.
ALTER TABLE lessons ADD COLUMN IF NOT EXISTS slides_json TEXT;
