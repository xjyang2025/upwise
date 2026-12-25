-- Who a centre-wide announcement is for. Everything already posted stays visible to everyone.
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'all' CHECK (audience IN ('all','teachers','students'));
