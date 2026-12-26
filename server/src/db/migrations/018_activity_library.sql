-- Finding and tidying answer keys. Only adds: every key, question and mark stays as it is.
ALTER TABLE answer_keys ADD COLUMN IF NOT EXISTS topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL; -- NULL = the topic of the homework that uses it
ALTER TABLE answer_keys ADD COLUMN IF NOT EXISTS archived_at TEXT;  -- set = put away; homework that uses it still works
ALTER TABLE answer_keys ADD COLUMN IF NOT EXISTS family_id TEXT;    -- versions of one key share this; NULL = its own id
ALTER TABLE answer_keys ADD COLUMN IF NOT EXISTS current_at TEXT;   -- the confirmed version with the latest time is the current one
CREATE INDEX IF NOT EXISTS idx_keys_family ON answer_keys(family_id);
UPDATE answer_keys SET current_at = confirmed_at WHERE current_at IS NULL AND confirmed_at IS NOT NULL;

-- Copies made with "Duplicate" before versions existed. They are known by the "(copy)" the server puts after the title …
WITH k AS (
  SELECT id, owner_id, COALESCE(course_id, '') course, created_at, title LIKE '% (copy)' AS copy, regexp_replace(title, '( \(copy\))+$', '') AS base FROM answer_keys
), g AS (
  SELECT id, first_value(id) OVER w AS root, bool_or(copy) OVER (PARTITION BY owner_id, course, base) AS copied, COUNT(*) OVER (PARTITION BY owner_id, course, base) AS n
  FROM k WINDOW w AS (PARTITION BY owner_id, course, base ORDER BY created_at, id)
)
UPDATE answer_keys a SET family_id = g.root FROM g WHERE a.id = g.id AND g.copied AND g.n > 1;
-- … or by still sharing the original's file, which only a duplicate does.
WITH f AS (
  SELECT COALESCE(family_id, id) AS fam, first_value(COALESCE(family_id, id)) OVER (PARTITION BY source_file_id ORDER BY created_at, id) AS root FROM answer_keys WHERE source_file_id IS NOT NULL
), m AS (SELECT fam, MIN(root) AS root FROM f WHERE fam <> root GROUP BY fam)
UPDATE answer_keys a SET family_id = m.root FROM m WHERE COALESCE(a.family_id, a.id) = m.fam;
