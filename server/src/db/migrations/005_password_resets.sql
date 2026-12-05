-- One-time password reset links. Only a hash of the token is stored.
CREATE TABLE password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  ip         TEXT
);
CREATE INDEX idx_password_resets_user ON password_resets(user_id, created_at);
