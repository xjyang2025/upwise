-- A picture shown with a question (a diagram, graph or photo).
ALTER TABLE key_items ADD COLUMN IF NOT EXISTS image_file_id TEXT REFERENCES files(id) ON DELETE SET NULL;
