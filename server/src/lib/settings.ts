import { all, isSample, run } from "./db.js";
import { nowIso } from "./util.js";

export const DEFAULT_SETTINGS = {
  // No teacher sign-up code until an administrator sets one, so a new site is never open to teacher sign-ups by default.
  centre: { name: "Upwise", tagline: "Learn it. Level up.", currency: "SGD", centreCode: "", allowStudentSignup: true, allowTeacherSignup: true,
    tutorsManage: true }, // tutors add their own students and classes
  rewards: {
    homeworkSubmit: { xp: 30, coins: 15 },
    homeworkOnTime: { xp: 10, coins: 5 },
    homeworkGreat: { xp: 20, coins: 10, threshold: 80 },
    essaySubmit: { xp: 40, coins: 20 },
    lessonAttended: { xp: 20, coins: 10 },
    activityComplete: { xp: 15, coins: 8 },
    activityPerfect: { xp: 10, coins: 5 },
    bossWin: { xp: 40, coins: 20 }, // a boss level on the quest map, once per stage
    mistakeMastered: { xp: 5, coins: 2 },
    plannerTask: { xp: 5, coins: 2 },
    dailyActivityCap: 6, // max activity rewards per day — avoid rewarding rushing
    minActivitySeconds: 20, // an attempt faster than this earns no reward
  },
  missions: [
    { code: "activity", label: "Finish 1 practice activity", target: 1, xp: 15, coins: 10 },
    { code: "homework", label: "Work on your homework", target: 1, xp: 15, coins: 10 },
    { code: "review", label: "Review 3 cards in your mistake notebook", target: 3, xp: 10, coins: 8 },
    { code: "care", label: "Feed and play with your pet", target: 1, xp: 5, coins: 5 },
  ],
  // care: "full" pets can fall ill when neglected; "gentle" pets get hungry but stay healthy.
  pets: { allowBreedSwitch: true, lockSpecies: true, care: "full" as "full" | "gentle" },
  shop: { disabled: [] as string[], priceOverrides: {} as Record<string, number> },
  marking: { autoReleaseWhenNoReview: false, fuzzySpelling: true, defaultConfidenceThreshold: 0.8 },
};
export type Settings = typeof DEFAULT_SETTINGS;

// Read on almost every request, so all keys come back in one query and are kept briefly in memory.
// Saves on this server clear the copy at once; other server instances see a change within a few seconds.
const TTL_MS = 5_000;
type Cached = { at: number; value: Promise<Settings> };
const kept = new Map<boolean, Cached>(); // the sample centre has settings of its own
async function loadSettings(): Promise<Settings> {
  const s: any = structuredClone(DEFAULT_SETTINGS);
  for (const r of await all<{ key: string; value_json: string }>("SELECT key, value_json FROM settings")) {
    if (!(r.key in s)) continue;
    const v = JSON.parse(r.value_json);
    s[r.key] = Array.isArray(v) ? v : { ...s[r.key], ...v };
  }
  return s;
}
export async function getSettings(): Promise<Settings> {
  const side = isSample(); let cached = kept.get(side);
  if (!cached || Date.now() - cached.at > TTL_MS) {
    const value = loadSettings();
    cached = { at: Date.now(), value }; kept.set(side, cached);
    value.catch(() => { if (kept.get(side)?.value === value) kept.delete(side); });
  }
  return structuredClone(await cached.value);
}
export async function saveSetting(key: keyof Settings, value: unknown, by: string) {
  await run("INSERT INTO settings (key, value_json, updated_at, updated_by) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at, updated_by=excluded.updated_by",
    [key, JSON.stringify(value), nowIso(), by]);
  kept.delete(isSample());
}
export const forgetSettings = () => kept.delete(isSample());
