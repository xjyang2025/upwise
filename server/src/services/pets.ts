// Pet needs drift gently with floors — pets never get ill, run away or die. Studying is never punished.
import { one, run, tx, lock } from "../lib/db.js";
import { config } from "../lib/config.js";
import { clamp, dayKey, nowIso } from "../lib/util.js";

export const FLOORS = { hunger: 20, happiness: 30, energy: 15 };
export const BOND_DAILY_CAP = 60;

export function needsNow(p: any, at = new Date()) {
  const h = Math.max(0, (at.getTime() - new Date(p.needs_at).getTime()) / 36e5);
  const decay = (v: number, rate: number, floor: number) => Math.max(Math.min(v, floor), Math.round(v - rate * h));
  return {
    hunger: decay(p.hunger, 2, FLOORS.hunger),
    happiness: decay(p.happiness, 1.2, FLOORS.happiness),
    energy: p.asleep ? Math.min(100, Math.round(p.energy + 15 * h)) : decay(p.energy, 1.5, FLOORS.energy),
  };
}
export function moodFor(n: { hunger: number; happiness: number; energy: number }, asleep: boolean) {
  if (asleep) return "sleeping";
  if (n.energy < 25) return "tired";
  if (n.hunger < 30) return "hungry";
  if (n.happiness < 40) return "lonely";
  if (n.hunger >= 60 && n.happiness >= 75) return "cheerful";
  return "content";
}
export const bondLevel = (xp: number) => 1 + Math.floor(Math.max(0, xp) / 100);

export async function petView(studentId: string) {
  const p = await one<any>("SELECT * FROM pets WHERE student_id = ?", [studentId]);
  if (!p) return null;
  const n = needsNow(p);
  const recent = p.last_event_at && Date.now() - new Date(p.last_event_at).getTime() < 6 * 36e5 ? p.last_event : null;
  return { ...p, ...n, mood: moodFor(n, !!p.asleep), bond_level: bondLevel(p.bond_xp), event: recent };
}

/** Persist the current computed needs, then apply deltas. */
export async function applyNeeds(studentId: string, delta: Partial<Record<"hunger" | "happiness" | "energy", number>>, extra: Record<string, unknown> = {}) {
  return await tx(async () => {
    await lock(`pet:${studentId}`);
    const p = await one<any>("SELECT * FROM pets WHERE student_id = ?", [studentId]);
    if (!p) return null;
    const n = needsNow(p);
    const next = { hunger: clamp(n.hunger + (delta.hunger ?? 0), 0, 100), happiness: clamp(n.happiness + (delta.happiness ?? 0), 0, 100), energy: clamp(n.energy + (delta.energy ?? 0), 0, 100) };
    const sets = { ...next, needs_at: nowIso(), ...extra };
    await run(`UPDATE pets SET ${Object.keys(sets).map((k) => `${k} = @${k}`).join(", ")} WHERE student_id = @sid`, { ...sets, sid: studentId });
    return next;
  });
}

export async function addBond(studentId: string, amount: number) {
  const p = await one<any>("SELECT bond_today, bond_day FROM pets WHERE student_id = ?", [studentId]);
  if (!p) return 0;
  const d = dayKey(new Date(), config.timezone);
  const used = p.bond_day === d ? p.bond_today : 0;
  const give = Math.max(0, Math.min(amount, BOND_DAILY_CAP - used));
  await run("UPDATE pets SET bond_xp = bond_xp + ?, bond_today = ?, bond_day = ? WHERE student_id = ?", [give, used + give, d, studentId]);
  return give;
}
export async function petEvent(studentId: string, event: string) {
  await run("UPDATE pets SET last_event = ?, last_event_at = ? WHERE student_id = ?", [event, nowIso(), studentId]);
}
