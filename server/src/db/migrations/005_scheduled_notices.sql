-- Homework published ahead of its "Opens" time: students are told when it opens, not when it was published.
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS notify_at TEXT;
CREATE INDEX IF NOT EXISTS idx_asg_notify ON assignments(notify_at) WHERE notify_at IS NOT NULL;
