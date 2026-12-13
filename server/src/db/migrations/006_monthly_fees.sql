-- Monthly billing. A class's fee is charged per lesson attended, per month, or once per term (the old behaviour,
-- kept for existing classes). Monthly payments and adjustments belong to a student and a month, not to one class.
ALTER TABLE classes ADD COLUMN IF NOT EXISTS fee_mode TEXT NOT NULL DEFAULT 'term';
ALTER TABLE classes DROP CONSTRAINT IF EXISTS classes_fee_mode_check;
ALTER TABLE classes ADD CONSTRAINT classes_fee_mode_check CHECK (fee_mode IN ('term', 'lesson', 'month'));

ALTER TABLE fee_payments ALTER COLUMN class_id DROP NOT NULL;
ALTER TABLE fee_payments ADD COLUMN IF NOT EXISTS month TEXT; -- YYYY-MM for monthly bills; NULL for term fees
CREATE INDEX IF NOT EXISTS idx_fees_month ON fee_payments(student_id, month) WHERE month IS NOT NULL;

-- Discounts (negative) or extra charges (positive) on one student's monthly bill, e.g. a sibling discount or a book.
CREATE TABLE IF NOT EXISTS fee_adjustments (
  id           TEXT PRIMARY KEY,
  student_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  month        TEXT NOT NULL,
  amount_cents NUMERIC NOT NULL CHECK (amount_cents <> 0),
  note         TEXT NOT NULL,
  recorded_by  TEXT NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fee_adj ON fee_adjustments(student_id, month);
