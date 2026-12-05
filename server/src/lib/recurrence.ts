// Expands an Apple-Calendar-style repeat rule into calendar days (YYYY-MM-DD).
// Pure and timezone-free: callers turn each day + start time into an instant.
import { z } from "zod";
import { addDays, dowOf } from "./util.js";

export const RepeatRule = z.object({
  freq: z.enum(["none", "daily", "weekly", "monthly"]),
  interval: z.number().int().min(1).max(52).default(1),
  /** Weekdays for weekly rules, 0 = Monday. Empty means "the start date's weekday". */
  days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  ends: z.enum(["never", "on", "after"]).default("on"),
  count: z.number().int().min(1).max(500).nullable().optional(),
});
export type RepeatRule = z.infer<typeof RepeatRule>;

/** Hard limits so a "never ends" rule can't create an unbounded number of lessons. */
export const MAX_OCCURRENCES = 500;
export const NEVER_HORIZON_DAYS = 365;

const day = /^\d{4}-\d{2}-\d{2}$/;
function addMonths(d: string, n: number): string | null {
  const [y, m, dd] = d.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, dd));
  // Skip months that don't have this date (e.g. the 31st), as calendar apps do.
  return t.getUTCDate() === dd ? t.toISOString().slice(0, 10) : null;
}

/**
 * Days on which the rule occurs, starting on `start` (inclusive).
 * `end` bounds the series when rule.ends is "on"; "never" stops after NEVER_HORIZON_DAYS.
 */
export function expand(rule: RepeatRule, start: string, end?: string | null): string[] {
  if (!day.test(start)) return [];
  if (rule.freq === "none") return [start];
  const limit = rule.ends === "after" ? Math.min(rule.count ?? 1, MAX_OCCURRENCES) : MAX_OCCURRENCES;
  const last = rule.ends === "on" && end && day.test(end) ? end : addDays(start, NEVER_HORIZON_DAYS);
  if (rule.ends === "on" && (!end || end < start)) return [];
  const out: string[] = [];
  const push = (d: string) => { if (d >= start && d <= last && out.length < limit) out.push(d); };
  const n = Math.max(1, rule.interval || 1);
  if (rule.freq === "daily") {
    for (let d = start; d <= last && out.length < limit; d = addDays(d, n)) push(d);
  } else if (rule.freq === "weekly") {
    const days = [...new Set(rule.days.length ? rule.days : [dowOf(start)])].sort();
    const monday = addDays(start, -dowOf(start));
    for (let w = monday; w <= last && out.length < limit; w = addDays(w, 7 * n)) for (const k of days) push(addDays(w, k));
  } else {
    for (let i = 0; out.length < limit; i += n) {
      if (addMonths(start.slice(0, 8) + "01", i)! > last) break;
      const d = addMonths(start, i);
      if (d) push(d);
    }
  }
  return out;
}

/** Short human description, e.g. "Every 2 weeks on Mon, Wed". */
export function describe(rule: RepeatRule, start: string): string {
  const D = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const n = rule.interval || 1;
  if (rule.freq === "none") return "Does not repeat";
  if (rule.freq === "daily") return n === 1 ? "Every day" : `Every ${n} days`;
  if (rule.freq === "monthly") return `${n === 1 ? "Every month" : `Every ${n} months`} on day ${Number(start.slice(8))}`;
  const days = (rule.days.length ? rule.days : [dowOf(start)]).slice().sort().map((k) => D[k]).join(", ");
  return `${n === 1 ? "Every week" : `Every ${n} weeks`} on ${days}`;
}
