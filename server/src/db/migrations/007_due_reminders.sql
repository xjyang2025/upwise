-- Automatic reminder a day before the deadline, to students who haven't handed in.
-- auto_remind: the teacher can turn it off per assignment. due_reminded_for: the due time a reminder was
-- already sent for, so moving the deadline sends a fresh one and the 15-second sweep never sends twice.
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS auto_remind NUMERIC NOT NULL DEFAULT 1;
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS due_reminded_for TEXT;
