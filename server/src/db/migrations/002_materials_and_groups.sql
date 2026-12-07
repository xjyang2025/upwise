-- Lesson materials attached to an assignment, shown to students with the instructions.
CREATE TABLE IF NOT EXISTS assignment_materials (
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  material_id   TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  position      NUMERIC NOT NULL DEFAULT 0,
  PRIMARY KEY (assignment_id, material_id)
);
-- Questions that share one passage or one box of options (gap-fill passages, matching, word banks).
-- Every member item carries the same group_key; group_json holds {kind, title, passage, bank}.
ALTER TABLE key_items ADD COLUMN IF NOT EXISTS group_key TEXT;
ALTER TABLE key_items ADD COLUMN IF NOT EXISTS group_json TEXT;
