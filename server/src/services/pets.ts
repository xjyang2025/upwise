// How a study pet lives. Everything is worked out from the time since the last visit, so nothing has to run in the
// background and two devices always agree.
//
//   Fullness   100 to 0. Falls 2 an hour (1 while asleep): a full pet needs its next meal within about a day and a half.
//   Health     100 to 0. Rises while fullness is 40 or more, holds from 20 to 40, and falls while the pet is hungry (below 20)
//              or starving (0). A pet that was full and is then forgotten: hungry on day 2, poorly around day 4, critical
//              around day 6.
//   Stages     thriving, well, hungry, poorly, critical. Each looks different and the student is told once per stage.
//   Critical   the pet moves to the clinic. It never dies, runs away or loses coins, items, level or bond. Three care days
//              (a meal and one bit of learning on the same day) bring it home.
//   Food       earned by learning (see FOOD_FOR) or bought with coins. A hungry pet whose student has no food gets one free
//              bowl a day, so nobody is stuck because no homework was set.
//   Streak     days in a row with a meal. Rest days are earned and used automatically when a day is missed.
//   Pause      up to 10 days a month from the student (holiday, exams, illness); a tutor can pause for longer. Nothing falls
//              while paused.
import { item, needsNewLook } from "./catalog.js";
import { all, one, run, tx, lock } from "../lib/db.js";
import { config } from "../lib/config.js";
import { addDays, badRequest, clamp, dayKey, nowIso } from "../lib/util.js";
import { getSettings } from "../lib/settings.js";
import { notify } from "./notify.js";

export const RULES = {
  hungerPerHour: 2, asleepFactor: 0.5, happinessPerHour: 1.2, energyPerHour: 1.5, restPerHour: 15,
  fed: 40, hungry: 20, // fullness lines
  healPerHour: 0.75, hungryPerHour: 0.4, starvingPerHour: 0.95, // health per hour
  poorly: 60, critical: 20, criticalFloor: 10,
  careDays: 3, careDayHealth: 22, homeHealth: 75,
  graceDays: 3, // a newly adopted pet can't fall ill
  pausePerMonth: 10, restDayEvery: 7, maxRestDays: 2, freeBowl: 30, waterPerDay: 3,
};
export const FLOORS = { happiness: 20, energy: 15 };
export const BOND_DAILY_CAP = 60;
export const STREAK_REWARDS: Record<number, { coins: number; food: number }> = { 3: { coins: 15, food: 1 }, 7: { coins: 40, food: 2 }, 14: { coins: 80, food: 3 }, 30: { coins: 160, food: 5 }, 60: { coins: 300, food: 8 }, 100: { coins: 500, food: 12 } };
/** Meals earned with each kind of learning, by reward ledger prefix. */
const FOOD_FOR: Record<string, number> = { hw: 2, "hw-ontime": 1, act: 1, "act-perfect": 1, boss: 1, mastered: 0, lesson: 2, "hw-great": 1, review: 1, plan: 0 };
const FAVOURITE: Record<string, string> = { cat: "food_fish", dog: "food_cookie" };

export type Stage = "thriving" | "well" | "hungry" | "poorly" | "critical";
type Needs = { hunger: number; happiness: number; energy: number; health: number; asleep: boolean; critical: boolean };
export const petToday = (at = new Date()) => dayKey(at, config.timezone);
const isPaused = (p: any, ms: number) => !!p.paused_until && ms < Date.parse(p.paused_until) && (!p.paused_from || ms >= Date.parse(p.paused_from));

/** The pet's needs at a moment, from what was last stored. `gentle` pets get hungry but never ill. */
export function needsNow(p: any, at = new Date(), gentle = false): Needs {
  const n: Needs = { hunger: Number(p.hunger), happiness: Number(p.happiness), energy: Number(p.energy), health: Number(p.health ?? 100), asleep: !!Number(p.asleep), critical: !!Number(p.critical ?? 0) };
  let ms = Date.parse(p.needs_at);
  const end = at.getTime(), grace = Date.parse(p.adopted_at ?? p.needs_at) + RULES.graceDays * 864e5;
  // Hour by hour, because hunger decides which way health moves. Sixty days settles every meter.
  for (let i = 0; i < 1440 && ms < end; i++) {
    const h = Math.min(1, (end - ms) / 36e5);
    if (!isPaused(p, ms)) {
      n.hunger = Math.max(0, n.hunger - RULES.hungerPerHour * (n.asleep ? RULES.asleepFactor : 1) * h);
      n.happiness = Math.max(Math.min(n.happiness, FLOORS.happiness), n.happiness - RULES.happinessPerHour * h);
      n.energy = n.asleep ? Math.min(100, n.energy + RULES.restPerHour * h) : Math.max(Math.min(n.energy, FLOORS.energy), n.energy - RULES.energyPerHour * h);
      if (n.asleep && n.energy >= 100) n.asleep = false; // wakes up rested
      const change = n.hunger >= RULES.fed ? (n.critical ? 0 : RULES.healPerHour) : n.hunger > RULES.hungry ? 0 : n.hunger > 0 ? -RULES.hungryPerHour : -RULES.starvingPerHour;
      if (change > 0 || (!gentle && ms >= grace)) n.health = clamp(n.health + change * h, RULES.criticalFloor, 100);
      if (n.health <= RULES.critical && !gentle) n.critical = true;
    }
    ms += 36e5;
  }
  return n;
}
export function stageFor(n: Pick<Needs, "hunger" | "health" | "critical">): Stage {
  if (n.critical) return "critical";
  if (n.health < RULES.poorly) return "poorly";
  if (n.hunger <= 25) return "hungry";
  return n.health >= 85 && n.hunger >= 50 ? "thriving" : "well";
}
export function moodFor(n: { hunger: number; happiness: number; energy: number; health?: number; critical?: boolean }, asleep: boolean) {
  const stage = stageFor({ hunger: n.hunger, health: n.health ?? 100, critical: !!n.critical });
  if (stage === "critical" || stage === "poorly") return "poorly";
  if (asleep) return "sleeping";
  if (stage === "hungry") return "hungry";
  if (n.energy < 25) return "tired";
  if (n.happiness < 40) return "lonely";
  if (n.hunger >= 60 && n.happiness >= 75) return "cheerful";
  return "content";
}
export const bondLevel = (xp: number) => 1 + Math.floor(Math.max(0, xp) / 100);
const gentle = async () => (await getSettings()).pets.care === "gentle";
/** Hours until fullness reaches the hungry line. */
const hoursLeft = (n: Needs) => Math.max(0, (n.hunger - RULES.hungry) / RULES.hungerPerHour);
/** The streak as it stands today: gone once more days were missed than rest days can cover. Paused days don't count. */
function streakNow(p: any, d = petToday()) {
  if (!p.fed_day || !Number(p.care_streak)) return { streak: 0, missed: 0 };
  let missed = 0;
  for (let x = addDays(p.fed_day, 1), i = 0; x < d && i < 400; x = addDays(x, 1), i++) if (!isPaused(p, Date.parse(`${x}T12:00:00Z`))) missed++;
  return missed <= Number(p.rest_days) ? { streak: Number(p.care_streak), missed } : { streak: 0, missed };
}

export async function petView(studentId: string) {
  const p = await one<any>("SELECT * FROM pets WHERE student_id = ?", [studentId]);
  if (!p) return null;
  const d = petToday(), n = needsNow(p, new Date(), await gentle());
  const recent = p.last_event_at && Date.now() - new Date(p.last_event_at).getTime() < 6 * 36e5 ? p.last_event : null;
  const [counters, food] = await Promise.all([
    all<{ key: string; n: number }>("SELECT key, n FROM daily_counters WHERE student_id=? AND day=?", [studentId, d]),
    one<{ n: number }>("SELECT COALESCE(SUM(qty),0) n FROM inventory WHERE student_id=? AND item_code LIKE 'food_%'", [studentId]),
  ]);
  const c = (k: string) => Number(counters.find((x) => x.key === k)?.n ?? 0);
  const paused = isPaused(p, Date.now()), stage = stageFor(n), next = [3, 7, 14, 30, 60, 100].find((x) => x > streakNow(p).streak) ?? null;
  const used = p.pause_month === d.slice(0, 7) ? Number(p.pause_used) : 0;
  return {
    ...p, hat: item(p.hat ?? "") ? p.hat : null, accessory: item(p.accessory ?? "") ? p.accessory : null, outfit: null, choose_look: needsNewLook(p.breed),
    hunger: Math.round(n.hunger), happiness: Math.round(n.happiness), energy: Math.round(n.energy), health: Math.round(n.health), asleep: n.asleep ? 1 : 0, critical: n.critical ? 1 : 0,
    stage, mood: moodFor(n, n.asleep), bond_level: bondLevel(p.bond_xp), event: stage === "critical" || stage === "poorly" ? null : recent, needs_care: stage === "hungry" || stage === "poorly" || stage === "critical",
    hours_left: Math.round(hoursLeft(n)), fed_today: p.fed_day === d, learned_today: c("learn") > 0, food_left: Number(food?.n ?? 0), free_bowl: !paused && n.hunger <= 45 && !Number(food?.n ?? 0) && !c("bowl"), water_left: Math.max(0, RULES.waterPerDay - c("water")),
    streak: streakNow(p, d).streak, next_reward: next ? { at: next, ...STREAK_REWARDS[next] } : null, recovery: n.critical ? { done: Number(p.recovery_days), of: RULES.careDays, today: p.recovery_day === d } : null,
    paused, pause_left: Math.max(0, RULES.pausePerMonth - used), gentle: await gentle(),
  };
}

/** Persist the current computed needs, then apply deltas. */
export async function applyNeeds(studentId: string, delta: Partial<Record<"hunger" | "happiness" | "energy" | "health", number>>, extra: Record<string, unknown> = {}) {
  return await tx(async () => {
    await lock(`pet:${studentId}`);
    const p = await one<any>("SELECT * FROM pets WHERE student_id = ?", [studentId]);
    if (!p) return null;
    const n = needsNow(p, new Date(), await gentle());
    const r = (v: number) => Math.round(clamp(v, 0, 100) * 100) / 100;
    const next = { hunger: r(n.hunger + (delta.hunger ?? 0)), happiness: r(n.happiness + (delta.happiness ?? 0)), energy: r(n.energy + (delta.energy ?? 0)), health: r(n.health + (delta.health ?? 0)), critical: n.critical ? 1 : 0, asleep: n.asleep ? 1 : 0 };
    const sets = { ...next, needs_at: nowIso(), ...extra };
    await run(`UPDATE pets SET ${Object.keys(sets).map((k) => `${k} = @${k}`).join(", ")} WHERE student_id = @sid`, { ...sets, sid: studentId });
    return next;
  });
}

const counter = (studentId: string, key: string, n = 1) =>
  run("INSERT INTO daily_counters (student_id, day, key, n) VALUES (?,?,?,?) ON CONFLICT(student_id, day, key) DO UPDATE SET n = daily_counters.n + excluded.n", [studentId, petToday(), key, n]);
export async function giveFood(studentId: string, qty: number) {
  const p = await one<any>("SELECT species FROM pets WHERE student_id=?", [studentId]);
  if (!p || qty <= 0) return 0;
  await run("INSERT INTO inventory (student_id, item_code, qty, acquired_at) VALUES (?,?,?,?) ON CONFLICT(student_id, item_code) DO UPDATE SET qty = inventory.qty + excluded.qty", [studentId, FAVOURITE[p.species] ?? "food_fish", qty, nowIso()]);
  return qty;
}
/** Called with every reward that is actually paid: learning fills the food bowl. */
export const foodFor = (sourceKey: string) => FOOD_FOR[sourceKey.split(":")[0]] ?? 0;

/** A meal was eaten: keeps the feeding streak, pays its milestones and counts towards recovery. */
export async function petFed(studentId: string): Promise<{ streak: number; reward: { coins: number; food: number } | null; home: boolean }> {
  const d = petToday();
  const streak = await tx(async () => {
    await lock(`pet:${studentId}`);
    const p = await one<any>("SELECT * FROM pets WHERE student_id=?", [studentId]);
    if (p.fed_day === d) return null;
    const s = streakNow(p, d), next = s.streak + 1;
    let rest = Number(p.rest_days) - (s.streak ? s.missed : 0);
    if (next % RULES.restDayEvery === 0) rest = Math.min(RULES.maxRestDays, rest + 1);
    await run("UPDATE pets SET fed_day=?, care_streak=?, best_care_streak=GREATEST(best_care_streak, ?), rest_days=? WHERE student_id=?", [d, next, next, Math.max(0, rest), studentId]);
    return next;
  });
  const { grant } = await import("./rewards.js");
  const m = streak ? STREAK_REWARDS[streak] : undefined;
  const paid = m && await grant(studentId, `feed-streak:${streak}:${d}`, 10, m.coins, `Fed ${streak} days in a row`, 5);
  if (m && paid) await giveFood(studentId, m.food);
  return { streak: streak ?? 0, reward: m && paid ? m : null, home: await careDay(studentId) };
}
/** Called on any meaningful learning action. A pet picks up a little when its student studies. */
export async function petLearned(studentId: string) {
  if (!await one("SELECT 1 FROM pets WHERE student_id=?", [studentId])) return;
  const seen = Number((await one<any>("SELECT n FROM daily_counters WHERE student_id=? AND day=? AND key='learn'", [studentId, petToday()]))?.n ?? 0);
  await counter(studentId, "learn");
  if (seen < 3) await applyNeeds(studentId, { happiness: 5, health: 2 });
  await careDay(studentId);
}
/** During recovery, a day with a meal and some learning is a care day; the last one brings the pet home. */
async function careDay(studentId: string): Promise<boolean> {
  const d = petToday();
  const home = await tx(async () => {
    await lock(`pet:${studentId}`);
    const p = await one<any>("SELECT * FROM pets WHERE student_id=?", [studentId]);
    if (!p || !Number(p.critical) || p.recovery_day === d || p.fed_day !== d) return false;
    if (!await one("SELECT 1 FROM daily_counters WHERE student_id=? AND day=? AND key='learn' AND n>0", [studentId, d])) return false;
    const done = Number(p.recovery_days) + 1;
    if (done < RULES.careDays) { await run("UPDATE pets SET recovery_days=?, recovery_day=?, health=LEAST(100, health+?) WHERE student_id=?", [done, d, RULES.careDayHealth, studentId]); return false; }
    await run("UPDATE pets SET critical=0, recovery_days=0, recovery_day=NULL, recoveries=recoveries+1, health=GREATEST(health,?), happiness=GREATEST(happiness,70), told_stage=NULL WHERE student_id=?", [RULES.homeHealth, studentId]);
    return true;
  });
  if (home) {
    const { grant, award } = await import("./rewards.js");
    await grant(studentId, `recovered:${d}`, 30, 30, "Nursed your pet back to health", 10);
    await award(studentId, "comeback");
    await petEvent(studentId, "celebrate");
  }
  return home;
}

/** One free bowl a day when the cupboard is empty. */
export async function freeBowl(studentId: string) {
  const v = await petView(studentId);
  if (!v?.free_bowl) throw badRequest(v?.food_left ? "Use the food you have first." : "The free bowl is for hungry pets, once a day.");
  await counter(studentId, "bowl");
  await applyNeeds(studentId, { hunger: RULES.freeBowl });
}
export async function drinkWater(studentId: string) {
  const v = await petView(studentId);
  if (!v?.water_left) throw badRequest("That's enough water for today.");
  await counter(studentId, "water");
}

/** Freeze every meter for a while. Students have a monthly allowance; tutors decide for themselves. */
export async function pausePet(studentId: string, days: number, by: "student" | "staff") {
  const p = await one<any>("SELECT * FROM pets WHERE student_id=?", [studentId]);
  if (!p) throw badRequest("Adopt a pet first.");
  if (isPaused(p, Date.now())) throw badRequest(`${p.name} is already on a break.`);
  const month = petToday().slice(0, 7), used = p.pause_month === month ? Number(p.pause_used) : 0;
  if (by === "student" && used + days > RULES.pausePerMonth) throw badRequest(`You have ${Math.max(0, RULES.pausePerMonth - used)} pause days left this month. Ask your tutor if you need longer.`);
  await applyNeeds(studentId, {}, { paused_from: nowIso(), paused_until: new Date(Date.now() + days * 864e5).toISOString(), pause_month: month, pause_used: by === "student" ? used + days : used, asleep: 0 });
}
export async function resumePet(studentId: string) {
  const p = await one<any>("SELECT * FROM pets WHERE student_id=?", [studentId]);
  if (!p || !isPaused(p, Date.now())) return;
  // Unused days go back in the allowance. The break's start is kept so the days it covered still don't count against the streak.
  const left = Math.floor((Date.parse(p.paused_until) - Date.now()) / 864e5);
  await applyNeeds(studentId, {}, { paused_until: nowIso(), pause_used: Math.max(0, Number(p.pause_used) - left) });
}

export async function addBond(studentId: string, amount: number) {
  const p = await one<any>("SELECT bond_today, bond_day FROM pets WHERE student_id = ?", [studentId]);
  if (!p) return 0;
  const d = petToday();
  const used = p.bond_day === d ? p.bond_today : 0;
  const give = Math.max(0, Math.min(amount, BOND_DAILY_CAP - used));
  await run("UPDATE pets SET bond_xp = bond_xp + ?, bond_today = ?, bond_day = ? WHERE student_id = ?", [give, used + give, d, studentId]);
  return give;
}
export async function petEvent(studentId: string, event: string) {
  await run("UPDATE pets SET last_event = ?, last_event_at = ? WHERE student_id = ?", [event, nowIso(), studentId]);
}

/** Tells a student once when their pet moves to a worse stage. Runs with the other reminders; quiet at night. */
const TELL: Partial<Record<Stage, [string, string]>> = {
  hungry: ["{name} is hungry", "One meal keeps {name} well. Learning earns food, and there's a free bowl if you've run out."],
  poorly: ["{name} isn't feeling well", "Feed {name} today and tomorrow and their health will climb again."],
  critical: ["{name} is at the clinic", "Nothing is lost. Three care days, each with a meal and a little learning, bring {name} home."],
};
const RANK: Record<string, number> = { thriving: 0, well: 0, hungry: 1, poorly: 2, critical: 3 };
export async function sendPetWarnings(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: config.timezone, hour: "2-digit", hourCycle: "h23" }).format(now));
  if (hour < 8 || hour >= 21) return 0;
  const soft = await gentle(); let sent = 0;
  for (const p of await all<any>("SELECT p.* FROM pets p JOIN users u ON u.id=p.student_id WHERE u.status='active' AND (p.paused_until IS NULL OR p.paused_until < ?) AND p.needs_at < ?", [now.toISOString(), new Date(now.getTime() - 12 * 36e5).toISOString()])) {
    const stage = stageFor(needsNow(p, now, soft)), told = p.told_stage ?? "well";
    if (stage === told || (RANK[stage] === 0 && RANK[told] === 0)) continue;
    await run("UPDATE pets SET told_stage=? WHERE student_id=?", [stage, p.student_id]);
    if (RANK[stage] <= RANK[told]) continue;
    const [title, body] = TELL[stage]!.map((x) => x.replaceAll("{name}", p.name));
    await notify(p.student_id, "pet", title, body, "/pet", `pet:${stage}:${petToday(now)}`); sent++;
  }
  return sent;
}
