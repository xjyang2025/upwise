-- Upwise schema for PostgreSQL. All timestamps are ISO-8601 UTC strings; money in cents.
CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('student','teacher','admin')),
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  must_change_password NUMERIC NOT NULL DEFAULT 0,
  prefs_json    TEXT NOT NULL DEFAULT '{}',
  created_at    TEXT NOT NULL,
  last_login_at TEXT
, onboarded_at TEXT);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE TABLE IF NOT EXISTS student_profiles (
  user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  year_level     TEXT,
  guardian_name  TEXT,
  guardian_email TEXT,
  guardian_phone TEXT,
  onboarded      NUMERIC NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS teacher_profiles (
  user_id  TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  subjects TEXT,
  bio      TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ip         TEXT,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS courses (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  subject     TEXT NOT NULL,
  level       TEXT,
  description TEXT,
  colour      TEXT NOT NULL DEFAULT 'primary',
  icon        TEXT NOT NULL DEFAULT 'book',
  grading_json TEXT NOT NULL DEFAULT '{"homework":40,"quiz":20,"exam":30,"essay":10}',
  archived    NUMERIC NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS topics (
  id          TEXT PRIMARY KEY,
  course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT,
  objectives  TEXT,
  position    NUMERIC NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_topics_course ON topics(course_id, position);
CREATE TABLE IF NOT EXISTS classes (
  id           TEXT PRIMARY KEY,
  course_id    TEXT NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  name         TEXT NOT NULL,
  teacher_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  room         TEXT,
  day_of_week  NUMERIC CHECK (day_of_week BETWEEN 0 AND 6), -- 0 = Monday
  start_time   TEXT,                                       -- HH:MM local
  duration_min NUMERIC NOT NULL DEFAULT 90 CHECK (duration_min > 0),
  term_start   TEXT,
  term_end     TEXT,
  join_code    TEXT NOT NULL UNIQUE,
  fee_cents    NUMERIC NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  archived     NUMERIC NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL
, repeat_json TEXT, link_url TEXT, alert_min NUMERIC DEFAULT 30);
CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id);
CREATE INDEX IF NOT EXISTS idx_classes_course ON classes(course_id);
CREATE TABLE IF NOT EXISTS enrolments (
  id         TEXT PRIMARY KEY,
  class_id   TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_date TEXT NOT NULL,
  end_date   TEXT,
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','left')),
  UNIQUE (class_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_enrol_student ON enrolments(student_id);
CREATE TABLE IF NOT EXISTS lessons (
  id         TEXT PRIMARY KEY,
  class_id   TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  topic_id   TEXT REFERENCES topics(id) ON DELETE SET NULL,
  title      TEXT NOT NULL,
  starts_at  TEXT NOT NULL,
  ends_at    TEXT NOT NULL,
  room       TEXT,
  status     TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','completed','cancelled')),
  cancel_reason TEXT,
  objectives TEXT,
  notes      TEXT,
  attendance_recorded_at TEXT, link_url TEXT, reminded_at TEXT, series_at TEXT,
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_lessons_class ON lessons(class_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_lessons_time ON lessons(starts_at);
CREATE TABLE IF NOT EXISTS attendance (
  lesson_id   TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL CHECK (status IN ('present','absent','late','excused')),
  note        TEXT,
  recorded_by TEXT REFERENCES users(id),
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (lesson_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_att_student ON attendance(student_id);
CREATE TABLE IF NOT EXISTS events (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('exam','event','holiday','announcement')),
  class_id    TEXT REFERENCES classes(id) ON DELETE CASCADE,
  starts_at   TEXT NOT NULL,
  ends_at     TEXT,
  description TEXT,
  created_by  TEXT REFERENCES users(id),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_time ON events(starts_at);
CREATE TABLE IF NOT EXISTS files (
  id            TEXT PRIMARY KEY,
  owner_id      TEXT NOT NULL REFERENCES users(id),
  original_name TEXT NOT NULL,
  mime          TEXT NOT NULL,
  ext           TEXT NOT NULL,
  size          NUMERIC NOT NULL CHECK (size > 0),
  sha256        TEXT NOT NULL,
  storage_path  TEXT NOT NULL,
  purpose       TEXT NOT NULL,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_sha ON files(sha256);
CREATE TABLE IF NOT EXISTS extractions (
  id          TEXT PRIMARY KEY,
  sha256      TEXT NOT NULL UNIQUE,   -- dedupe: identical bytes are processed once
  status      TEXT NOT NULL CHECK (status IN ('queued','processing','done','failed')),
  method      TEXT,
  text        TEXT,
  pages_json  TEXT,
  confidence  DOUBLE PRECISION,
  warnings_json TEXT NOT NULL DEFAULT '[]',
  error       TEXT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('queued','running','done','failed')),
  attempts     NUMERIC NOT NULL DEFAULT 0,
  max_attempts NUMERIC NOT NULL DEFAULT 3,
  dedupe_key   TEXT UNIQUE,
  last_error   TEXT,
  result_json  TEXT,
  run_after    TEXT NOT NULL,
  created_by   TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, run_after);
CREATE TABLE IF NOT EXISTS ai_calls (
  id         TEXT PRIMARY KEY,
  purpose    TEXT NOT NULL,
  provider   TEXT NOT NULL,
  model      TEXT,
  status     TEXT NOT NULL,
  latency_ms NUMERIC,
  input_tokens NUMERIC,
  output_tokens NUMERIC,
  error      TEXT,
  user_id    TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS materials (
  id          TEXT PRIMARY KEY,
  course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  topic_id    TEXT REFERENCES topics(id) ON DELETE SET NULL,
  lesson_id   TEXT REFERENCES lessons(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  description TEXT,
  kind        TEXT NOT NULL CHECK (kind IN ('notes','slides','worksheet','reading','vocabulary','diagram','guide','other')),
  file_id     TEXT REFERENCES files(id),
  body_text   TEXT,
  visible     NUMERIC NOT NULL DEFAULT 1,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  analysis_status TEXT NOT NULL DEFAULT 'none' CHECK (analysis_status IN ('none','queued','processing','done','failed')),
  analysis_json TEXT,
  analysis_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_mat_course ON materials(course_id, topic_id);
CREATE TABLE IF NOT EXISTS answer_keys (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  course_id   TEXT REFERENCES courses(id) ON DELETE SET NULL,
  owner_id    TEXT NOT NULL REFERENCES users(id),
  source_file_id TEXT REFERENCES files(id),
  status      TEXT NOT NULL CHECK (status IN ('processing','review','confirmed','failed')),
  error       TEXT,
  extraction_method TEXT,
  confirmed_at TEXT,
  confirmed_by TEXT REFERENCES users(id),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS key_items (
  id            TEXT PRIMARY KEY,
  answer_key_id TEXT NOT NULL REFERENCES answer_keys(id) ON DELETE CASCADE,
  position      NUMERIC NOT NULL,
  label         TEXT NOT NULL,                -- "1", "3a"
  prompt        TEXT,                         -- question text when known
  qtype         TEXT NOT NULL CHECK (qtype IN ('mcq','truefalse','short','numeric','math','subjective')),
  options_json  TEXT,                         -- for online MCQ: [{id,text}]
  answer        TEXT,
  alternatives_json TEXT NOT NULL DEFAULT '[]',
  marks         DOUBLE PRECISION NOT NULL DEFAULT 1 CHECK (marks >= 0),
  unit          TEXT,
  unit_required NUMERIC NOT NULL DEFAULT 0,
  tolerance     DOUBLE PRECISION,
  tolerance_pct DOUBLE PRECISION,
  case_sensitive NUMERIC NOT NULL DEFAULT 0,
  accept_spelling NUMERIC NOT NULL DEFAULT 1,
  manual_only   NUMERIC NOT NULL DEFAULT 0,   -- teacher wants to mark this by hand
  rubric        TEXT,                         -- guidance for subjective marking
  explanation   TEXT,
  instructions  TEXT,
  review_status TEXT NOT NULL DEFAULT 'ready' CHECK (review_status IN ('ready','needs_review')),
  review_reason TEXT,
  confidence    DOUBLE PRECISION,
  source_page   NUMERIC,
  source_text   TEXT,
  UNIQUE (answer_key_id, label)
);
CREATE INDEX IF NOT EXISTS idx_items_key ON key_items(answer_key_id, position);
CREATE TABLE IF NOT EXISTS rubrics (
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  owner_id  TEXT NOT NULL REFERENCES users(id),
  criteria_json TEXT NOT NULL,   -- [{id,label,description,max}]
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS assignments (
  id           TEXT PRIMARY KEY,
  course_id    TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  topic_id     TEXT REFERENCES topics(id) ON DELETE SET NULL,
  lesson_id    TEXT REFERENCES lessons(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  instructions TEXT,
  kind         TEXT NOT NULL CHECK (kind IN ('questions','file','essay','activity','offline')),
  category     TEXT NOT NULL DEFAULT 'homework' CHECK (category IN ('homework','quiz','exam','essay')),
  answer_key_id TEXT REFERENCES answer_keys(id),
  activity_id  TEXT,
  rubric_id    TEXT REFERENCES rubrics(id),
  max_marks    DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (max_marks >= 0),
  available_from TEXT,
  due_at       TEXT NOT NULL,
  allow_late   NUMERIC NOT NULL DEFAULT 1,
  late_cutoff_at TEXT,
  late_penalty_pct DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (late_penalty_pct BETWEEN 0 AND 100),
  max_attempts NUMERIC NOT NULL DEFAULT 1 CHECK (max_attempts >= 1),
  show_answers NUMERIC NOT NULL DEFAULT 1,
  submission_modes_json TEXT NOT NULL DEFAULT '["online"]',  -- online | upload
  essay_json   TEXT,   -- {prompt,min_words,max_words,time_limit_min,auto_submit,grace_min,allow_pause,allow_resume,formats}
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
  created_by   TEXT NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_asg_course ON assignments(course_id);
CREATE TABLE IF NOT EXISTS assignment_classes (
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  class_id      TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  PRIMARY KEY (assignment_id, class_id)
);
CREATE INDEX IF NOT EXISTS idx_asgc_class ON assignment_classes(class_id);
CREATE TABLE IF NOT EXISTS assignment_students (
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (assignment_id, student_id)
);
CREATE TABLE IF NOT EXISTS submissions (
  id            TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt       NUMERIC NOT NULL DEFAULT 1,
  status        TEXT NOT NULL CHECK (status IN ('draft','processing','submitted','needs_review','ready','released','returned')),
  answers_json  TEXT NOT NULL DEFAULT '{}',
  text_html     TEXT,
  text_plain    TEXT,
  word_count    NUMERIC,
  file_id       TEXT REFERENCES files(id),
  extracted_text TEXT,
  extraction_note TEXT,
  submitted_at  TEXT,
  is_late       NUMERIC NOT NULL DEFAULT 0,
  auto_submitted NUMERIC NOT NULL DEFAULT 0,
  submit_reason TEXT,
  score         DOUBLE PRECISION,
  max_score     DOUBLE PRECISION,
  penalty_pct   DOUBLE PRECISION NOT NULL DEFAULT 0,
  rubric_scores_json TEXT,
  ai_suggestion_json TEXT,
  feedback      TEXT,
  marked_by     TEXT REFERENCES users(id),
  released_at   TEXT,
  version       NUMERIC NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE (assignment_id, student_id, attempt)
);
CREATE INDEX IF NOT EXISTS idx_sub_student ON submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_sub_status ON submissions(status);
CREATE TABLE IF NOT EXISTS answer_results (
  id            TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  item_id       TEXT NOT NULL REFERENCES key_items(id) ON DELETE CASCADE,
  student_answer TEXT,
  source        TEXT NOT NULL DEFAULT 'typed',   -- typed | ocr | document
  read_confidence DOUBLE PRECISION,
  suggested     TEXT NOT NULL CHECK (suggested IN ('correct','incorrect','partial','uncertain','subjective','blank','manual')),
  suggested_marks DOUBLE PRECISION,
  confidence    DOUBLE PRECISION,
  reason        TEXT,
  ai_json       TEXT,
  final_marks   DOUBLE PRECISION,
  final_result  TEXT CHECK (final_result IN ('correct','incorrect','partial')),
  feedback      TEXT,
  reviewed_by   TEXT REFERENCES users(id),
  reviewed_at   TEXT,
  source_page   NUMERIC,
  UNIQUE (submission_id, item_id)
);
CREATE TABLE IF NOT EXISTS mark_history (
  id            TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  item_id       TEXT,
  old_value     TEXT,
  new_value     TEXT,
  changed_by    TEXT NOT NULL REFERENCES users(id),
  reason        TEXT,
  created_at    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS submission_comments (
  id            TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  author_id     TEXT NOT NULL REFERENCES users(id),
  quote         TEXT,
  body          TEXT NOT NULL,
  created_at    TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS writing_sessions (
  id            TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt       NUMERIC NOT NULL DEFAULT 1,
  started_at    TEXT NOT NULL,
  time_limit_sec NUMERIC,                -- NULL = untimed
  grace_sec     NUMERIC NOT NULL DEFAULT 0,
  deadline_at   TEXT,                    -- server-computed; changed only by staff
  status        TEXT NOT NULL CHECK (status IN ('active','paused','submitted')),
  paused_at     TEXT,
  paused_total_sec NUMERIC NOT NULL DEFAULT 0,
  version       NUMERIC NOT NULL DEFAULT 0,
  html          TEXT NOT NULL DEFAULT '',
  text_plain    TEXT NOT NULL DEFAULT '',
  word_count    NUMERIC NOT NULL DEFAULT 0,
  last_saved_at TEXT,
  submitted_at  TEXT,
  auto_submitted NUMERIC NOT NULL DEFAULT 0,
  extension_sec NUMERIC NOT NULL DEFAULT 0,
  submission_id TEXT REFERENCES submissions(id), last_seen_at TEXT,
  UNIQUE (assignment_id, student_id, attempt)
);
CREATE INDEX IF NOT EXISTS idx_ws_status ON writing_sessions(status, deadline_at);
CREATE TABLE IF NOT EXISTS writing_snapshots (
  id         TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES writing_sessions(id) ON DELETE CASCADE,
  version    NUMERIC NOT NULL,
  html       TEXT NOT NULL,
  word_count NUMERIC NOT NULL,
  saved_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snap_session ON writing_snapshots(session_id, version);
CREATE TABLE IF NOT EXISTS activities (
  id          TEXT PRIMARY KEY,
  course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  topic_id    TEXT REFERENCES topics(id) ON DELETE SET NULL,
  material_id TEXT REFERENCES materials(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('mcq','fill','crossword','matching','truefalse','categorise','flashcards','short','wordsearch','ordering','practice')),
  purpose     TEXT NOT NULL DEFAULT 'practice' CHECK (purpose IN ('practice','revision','challenge','homework')),
  difficulty  TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('generating','draft','published','archived','failed')),
  settings_json TEXT NOT NULL DEFAULT '{}',
  content_json  TEXT NOT NULL DEFAULT '{"items":[]}',
  generated_by TEXT,
  error        TEXT,
  created_by  TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_act_course ON activities(course_id, status);
CREATE TABLE IF NOT EXISTS activity_classes (
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  due_at      TEXT,
  published_at TEXT NOT NULL,
  PRIMARY KEY (activity_id, class_id)
);
CREATE TABLE IF NOT EXISTS activity_attempts (
  id          TEXT PRIMARY KEY,
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  score       DOUBLE PRECISION,
  max_score   DOUBLE PRECISION,
  time_spent_sec NUMERIC,
  answers_json TEXT NOT NULL DEFAULT '{}',
  results_json TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_att_act ON activity_attempts(activity_id, student_id);
CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  dedupe_key TEXT,
  read_at    TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at);
CREATE TABLE IF NOT EXISTS announcements (
  id         TEXT PRIMARY KEY,
  class_id   TEXT REFERENCES classes(id) ON DELETE CASCADE,  -- NULL = centre-wide
  author_id  TEXT NOT NULL REFERENCES users(id),
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  pinned     NUMERIC NOT NULL DEFAULT 0,
  notify_guardians NUMERIC NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS threads (
  id         TEXT PRIMARY KEY,
  subject    TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS thread_participants (
  thread_id    TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at TEXT,
  PRIMARY KEY (thread_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  sender_id  TEXT NOT NULL REFERENCES users(id),
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_msg_thread ON messages(thread_id, created_at);
CREATE TABLE IF NOT EXISTS outbound_emails (
  id         TEXT PRIMARY KEY,
  to_email   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  body       TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('queued','sent','failed','not_configured')),
  error      TEXT,
  related    TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  sent_at    TEXT
);
CREATE TABLE IF NOT EXISTS planner_tasks (
  id           TEXT PRIMARY KEY,
  student_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  notes        TEXT,
  kind         TEXT NOT NULL DEFAULT 'study' CHECK (kind IN ('study','revision','goal','homework')),
  course_id    TEXT REFERENCES courses(id) ON DELETE SET NULL,
  assignment_id TEXT REFERENCES assignments(id) ON DELETE SET NULL,
  due_date     TEXT,
  scheduled_at TEXT,
  duration_min NUMERIC,
  status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','done')),
  created_at   TEXT NOT NULL,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_plan_student ON planner_tasks(student_id, status);
CREATE TABLE IF NOT EXISTS mistakes (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_type   TEXT NOT NULL CHECK (source_type IN ('homework','activity','flashcard','manual')),
  source_id     TEXT,
  item_ref      TEXT,
  course_id     TEXT REFERENCES courses(id) ON DELETE SET NULL,
  topic_id      TEXT REFERENCES topics(id) ON DELETE SET NULL,
  question      TEXT NOT NULL,
  my_answer     TEXT,
  correct_answer TEXT,
  explanation   TEXT,
  teacher_feedback TEXT,
  note          TEXT,
  mastered      NUMERIC NOT NULL DEFAULT 0,
  reps          NUMERIC NOT NULL DEFAULT 0,
  interval_days DOUBLE PRECISION NOT NULL DEFAULT 0,
  ease          DOUBLE PRECISION NOT NULL DEFAULT 2.5,
  due_at        TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  UNIQUE (student_id, source_type, source_id, item_ref)
);
CREATE INDEX IF NOT EXISTS idx_mistakes_due ON mistakes(student_id, mastered, due_at);
CREATE TABLE IF NOT EXISTS student_stats (
  student_id  TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp          NUMERIC NOT NULL DEFAULT 0 CHECK (xp >= 0),
  coins       NUMERIC NOT NULL DEFAULT 0 CHECK (coins >= 0),   -- never negative
  streak      NUMERIC NOT NULL DEFAULT 0,
  longest_streak NUMERIC NOT NULL DEFAULT 0,
  last_active_date TEXT,
  shields     NUMERIC NOT NULL DEFAULT 1 CHECK (shields >= 0)
);
CREATE TABLE IF NOT EXISTS reward_ledger (
  id         TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_key TEXT NOT NULL,          -- e.g. "hw:<assignment>", "mission:quiz:2026-12-04"
  xp         NUMERIC NOT NULL DEFAULT 0,
  coins      NUMERIC NOT NULL DEFAULT 0,
  bond       NUMERIC NOT NULL DEFAULT 0,
  reason     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (student_id, source_key)    -- duplicate rewards are impossible
);
CREATE INDEX IF NOT EXISTS idx_ledger_student ON reward_ledger(student_id, created_at);
CREATE TABLE IF NOT EXISTS student_achievements (
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code       TEXT NOT NULL,
  earned_at  TEXT NOT NULL,
  PRIMARY KEY (student_id, code)
);
CREATE TABLE IF NOT EXISTS pets (
  student_id  TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  species     TEXT NOT NULL CHECK (species IN ('cat','dog','rabbit')),
  breed       TEXT NOT NULL,
  personality TEXT NOT NULL,
  outfit      TEXT,
  hat         TEXT,
  accessory   TEXT,
  hunger      NUMERIC NOT NULL DEFAULT 70 CHECK (hunger BETWEEN 0 AND 100),
  happiness   NUMERIC NOT NULL DEFAULT 70 CHECK (happiness BETWEEN 0 AND 100),
  energy      NUMERIC NOT NULL DEFAULT 80 CHECK (energy BETWEEN 0 AND 100),
  needs_at    TEXT NOT NULL,       -- time the stored needs were measured
  asleep      NUMERIC NOT NULL DEFAULT 0,
  bond_xp     NUMERIC NOT NULL DEFAULT 0,
  bond_today  NUMERIC NOT NULL DEFAULT 0,
  bond_day    TEXT,
  last_event  TEXT,                -- latest celebration for the pet to react to
  last_event_at TEXT,
  adopted_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inventory (
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_code  TEXT NOT NULL,
  qty        NUMERIC NOT NULL DEFAULT 1 CHECK (qty >= 0),
  acquired_at TEXT NOT NULL,
  PRIMARY KEY (student_id, item_code)
);
CREATE TABLE IF NOT EXISTS purchases (
  id         TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_code  TEXT NOT NULL,
  price      NUMERIC NOT NULL CHECK (price >= 0),
  request_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (student_id, request_id)   -- double-click safe
);
CREATE TABLE IF NOT EXISTS rooms (
  student_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  layout_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fee_payments (
  id          TEXT PRIMARY KEY,
  class_id    TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount_cents NUMERIC NOT NULL CHECK (amount_cents > 0),
  method      TEXT NOT NULL,
  paid_on     TEXT NOT NULL,
  note        TEXT,
  recorded_by TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fees ON fee_payments(class_id, student_id);
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT,
  actor_role  TEXT,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   TEXT,
  details_json TEXT,
  ip          TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS daily_counters (
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        TEXT NOT NULL,
  key        TEXT NOT NULL,
  n          NUMERIC NOT NULL DEFAULT 0,
  PRIMARY KEY (student_id, day, key)
);
CREATE TABLE IF NOT EXISTS material_views (
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  first_at    TEXT NOT NULL,
  last_at     TEXT NOT NULL,
  count       NUMERIC NOT NULL DEFAULT 1,
  PRIMARY KEY (material_id, student_id)
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  ip         TEXT
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_lessons_starts ON lessons(starts_at);
CREATE INDEX IF NOT EXISTS idx_lessons_series ON lessons(class_id, series_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_ci ON users (lower(email));

-- Uploaded files live in the database too, so nothing is kept on the server's disk.
CREATE TABLE IF NOT EXISTS file_blobs (
  sha256 TEXT PRIMARY KEY,
  data   BYTEA NOT NULL
);

-- A released score may only change when a mark-history entry was written in the last few seconds.
CREATE OR REPLACE FUNCTION released_score_guard() RETURNS trigger AS $$
BEGIN
  IF OLD.status = 'released' AND NEW.status = 'released' AND OLD.score IS DISTINCT FROM NEW.score
     AND NOT EXISTS (SELECT 1 FROM mark_history WHERE submission_id = OLD.id
                     AND created_at >= to_char((now() AT TIME ZONE 'UTC') - interval '5 seconds', 'YYYY-MM-DD"T"HH24:MI:SS')) THEN
    RAISE EXCEPTION 'Released scores can only change with a recorded mark-history entry';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_released_score_guard ON submissions;
CREATE TRIGGER trg_released_score_guard BEFORE UPDATE OF score ON submissions
  FOR EACH ROW EXECUTE FUNCTION released_score_guard();
