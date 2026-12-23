-- Tutors record payments their own way. Only adds: every class, fee and payment already recorded stays as it is.
-- "custom" is the tutor's own arrangement: nothing is billed automatically, the tutor adds what is owed.
ALTER TABLE classes DROP CONSTRAINT IF EXISTS classes_fee_mode_check;
ALTER TABLE classes ADD CONSTRAINT classes_fee_mode_check CHECK (fee_mode IN ('term', 'lesson', 'month', 'custom'));
ALTER TABLE classes ADD COLUMN IF NOT EXISTS fee_note TEXT;

-- How one student pays for one class, from a month onwards. Without a row, the class's own fee applies.
-- own = 1: agreed with this student. own = 0: follows the class, kept so that a new class fee never rewrites old bills.
CREATE TABLE IF NOT EXISTS fee_plans (
  id         TEXT PRIMARY KEY,
  class_id   TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_month TEXT NOT NULL, -- YYYY-MM; '0000-00' = from the beginning
  fee_mode   TEXT NOT NULL CHECK (fee_mode IN ('term', 'lesson', 'month', 'custom')),
  fee_cents  NUMERIC NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  note       TEXT,
  own        INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (class_id, student_id, from_month)
);

-- Charges and discounts can now belong to one class, and to no month (per term, or the tutor's own arrangement).
ALTER TABLE fee_adjustments ADD COLUMN IF NOT EXISTS class_id TEXT REFERENCES classes(id) ON DELETE CASCADE;
ALTER TABLE fee_adjustments ALTER COLUMN month DROP NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fee_adj_class ON fee_adjustments(class_id, student_id);
