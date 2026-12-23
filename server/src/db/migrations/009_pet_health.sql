-- Pet care with real stakes: health, a feeding streak, a recovery plan and a pause for holidays or illness.
-- Rules live in services/pets.ts. Existing pets start healthy and fed today, whatever happened before this update.
ALTER TABLE pets ADD COLUMN IF NOT EXISTS health NUMERIC NOT NULL DEFAULT 100;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS critical NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS recovery_days NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS recovery_day TEXT;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS recoveries NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS fed_day TEXT;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS care_streak NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS best_care_streak NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS rest_days NUMERIC NOT NULL DEFAULT 1;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS paused_from TEXT;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS paused_until TEXT;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS pause_month TEXT;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS pause_used NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN IF NOT EXISTS told_stage TEXT;
UPDATE pets SET hunger = GREATEST(hunger, 70), happiness = GREATEST(happiness, 60), energy = GREATEST(energy, 60), asleep = 0,
  needs_at = to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
