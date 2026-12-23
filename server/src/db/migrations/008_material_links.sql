-- Materials can be a web link (a video, an article, a shared folder) as well as a file or pasted text.
ALTER TABLE materials ADD COLUMN IF NOT EXISTS link_url TEXT;
