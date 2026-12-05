-- Onboarding for every role. Existing accounts are treated as already onboarded, except students who have not
-- finished their original welcome (adopting a pet), who go through the new flow.
ALTER TABLE users ADD COLUMN onboarded_at TEXT;
UPDATE users SET onboarded_at = created_at
  WHERE role IN ('teacher', 'admin') OR id IN (SELECT user_id FROM student_profiles WHERE onboarded = 1);
