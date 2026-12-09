-- Topics with the same title in the same course (ignoring case and spacing) are merged into the first one:
-- lessons, materials, assignments, activities and mistakes move to it, then the copies are removed.
CREATE TEMP TABLE topic_dupes ON COMMIT DROP AS
SELECT t.id AS dupe_id, k.keep_id
FROM topics t
JOIN (
  SELECT course_id, lower(regexp_replace(trim(title), '\s+', ' ', 'g')) AS norm,
         (array_agg(id ORDER BY position, id))[1] AS keep_id
  FROM topics GROUP BY course_id, lower(regexp_replace(trim(title), '\s+', ' ', 'g')) HAVING COUNT(*) > 1
) k ON k.course_id = t.course_id AND k.norm = lower(regexp_replace(trim(t.title), '\s+', ' ', 'g'))
WHERE t.id <> k.keep_id;

UPDATE lessons     x SET topic_id = d.keep_id FROM topic_dupes d WHERE x.topic_id = d.dupe_id;
UPDATE materials   x SET topic_id = d.keep_id FROM topic_dupes d WHERE x.topic_id = d.dupe_id;
UPDATE assignments x SET topic_id = d.keep_id FROM topic_dupes d WHERE x.topic_id = d.dupe_id;
UPDATE activities  x SET topic_id = d.keep_id FROM topic_dupes d WHERE x.topic_id = d.dupe_id;
UPDATE mistakes    x SET topic_id = d.keep_id FROM topic_dupes d WHERE x.topic_id = d.dupe_id;
DELETE FROM topics WHERE id IN (SELECT dupe_id FROM topic_dupes);
