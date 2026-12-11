// Apple-Calendar-style schedule editor: start, repeat (incl. custom), end repeat, location, link and alert.
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { dateLocale } from "../lib/format";
import { useT } from "../lib/i18n";
import { Field } from "./ui";

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export type Preset = "none" | "daily" | "weekdays" | "weekly" | "biweekly" | "monthly" | "custom";
export interface Rule { freq: "none" | "daily" | "weekly" | "monthly"; interval: number; days: number[]; ends: "never" | "on" | "after"; count?: number | null }
export interface Sched {
  start_date: string; start_time: string; duration_min: number | string;
  preset: Preset; interval: number | string; unit: "daily" | "weekly" | "monthly"; days: number[];
  ends: "never" | "on" | "after"; end_date: string; count: number | string;
  room: string; link_url: string; alert_min: string;
}
export const ALERTS: [string, string][] = [["", "None"], ["0", "At time of class"], ["5", "5 minutes before"], ["10", "10 minutes before"], ["15", "15 minutes before"], ["30", "30 minutes before"], ["60", "1 hour before"], ["120", "2 hours before"], ["1440", "1 day before"], ["2880", "2 days before"]];

/** 0 = Monday, matching the server. */
export const dowOf = (ymd: string) => (new Date(ymd + "T00:00:00").getDay() + 6) % 7;

export function ruleFrom(s: Sched): Rule {
  const one = s.start_date ? [dowOf(s.start_date)] : [];
  const ends = { ends: s.ends, count: s.ends === "after" ? Number(s.count) || 1 : null };
  switch (s.preset) {
    case "none": return { freq: "none", interval: 1, days: [], ...ends, ends: "on" };
    case "daily": return { freq: "daily", interval: 1, days: [], ...ends };
    case "weekdays": return { freq: "weekly", interval: 1, days: [0, 1, 2, 3, 4], ...ends };
    case "weekly": return { freq: "weekly", interval: 1, days: one, ...ends };
    case "biweekly": return { freq: "weekly", interval: 2, days: one, ...ends };
    case "monthly": return { freq: "monthly", interval: 1, days: [], ...ends };
    default: return { freq: s.unit, interval: Math.max(1, Number(s.interval) || 1), days: s.unit === "weekly" ? (s.days.length ? s.days : one) : [], ...ends };
  }
}

/** Editor state from a saved class (or blank for a new one). */
export function schedFrom(k: any): Sched {
  const r: Rule | null = k.repeat ?? null;
  const start = k.term_start ?? "";
  let preset: Preset = r ? "custom" : start ? "weekly" : "weekly";
  if (r) {
    const same = r.days.length <= 1 && (!r.days.length || !start || r.days[0] === dowOf(start));
    if (r.freq === "none") preset = "none";
    else if (r.freq === "daily" && r.interval === 1) preset = "daily";
    else if (r.freq === "monthly" && r.interval === 1) preset = "monthly";
    else if (r.freq === "weekly" && r.interval === 1 && r.days.join() === "0,1,2,3,4") preset = "weekdays";
    else if (r.freq === "weekly" && r.interval === 1 && same) preset = "weekly";
    else if (r.freq === "weekly" && r.interval === 2 && same) preset = "biweekly";
  }
  return {
    start_date: start, start_time: k.start_time ?? "", duration_min: k.duration_min ?? 90,
    preset, interval: r?.interval ?? 1, unit: r && r.freq !== "none" ? r.freq : "weekly", days: r?.days ?? [],
    ends: r?.ends ?? "on", end_date: k.term_end ?? "", count: r?.count ?? 10,
    room: k.room ?? "", link_url: k.link_url ?? "", alert_min: k.id ? (k.alert_min === null || k.alert_min === undefined ? "" : String(k.alert_min)) : "30",
  };
}

/** Fields to send to /classes for this schedule. */
export function schedBody(s: Sched) {
  const repeat = ruleFrom(s);
  return {
    term_start: s.start_date || null, term_end: repeat.freq === "none" ? s.start_date || null : s.ends === "on" ? s.end_date || null : null,
    start_time: s.start_time || null, duration_min: Number(s.duration_min) || 60, repeat: s.start_date ? repeat : null,
    room: s.room.trim() || null, link_url: s.link_url.trim() || null, alert_min: s.alert_min === "" ? null : Number(s.alert_min),
  };
}

export const linkProblem = (u: string) => (u.trim() && !/^https?:\/\/\S+$/i.test(u.trim()) ? "Links must start with http:// or https://" : null);

export function ScheduleFields({ s, onChange }: { s: Sched; onChange: (s: Sched) => void }) {
  const t = useT();
  const set = <K extends keyof Sched>(k: K, v: Sched[K]) => onChange({ ...s, [k]: v });
  const rule = ruleFrom(s);
  const preview = useQuery({
    queryKey: ["schedule-preview", JSON.stringify(rule), s.start_date, s.end_date],
    queryFn: () => api.post<any>("/schedule/preview", { repeat: rule, start: s.start_date, end: s.ends === "on" ? s.end_date || null : null }),
    enabled: !!s.start_date && (rule.freq === "none" || rule.ends !== "on" || !!s.end_date),
  });
  const day = (d: string) => new Date(d + "T00:00:00").toLocaleDateString(dateLocale(), { weekday: "short", day: "numeric", month: "short" });
  const startDay = s.start_date ? t(WEEKDAYS[dowOf(s.start_date)]) : "";
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Starts"><input className="input" type="date" value={s.start_date} onChange={(e) => set("start_date", e.target.value)} /></Field>
        <Field label="Time"><input className="input" type="time" value={s.start_time} onChange={(e) => set("start_time", e.target.value)} /></Field>
        <Field label="Minutes"><input className="input" type="number" min={15} max={480} value={s.duration_min} onChange={(e) => set("duration_min", e.target.value)} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Repeat">
          <select className="input" value={s.preset} onChange={(e) => set("preset", e.target.value as Preset)}>
            <option value="none">{t("Never")}</option>
            <option value="daily">{t("Every day")}</option>
            <option value="weekdays">{t("Every weekday (Mon–Fri)")}</option>
            <option value="weekly">{t("Every week")}{startDay ? ` (${startDay})` : ""}</option>
            <option value="biweekly">{t("Every 2 weeks")}{startDay ? ` (${startDay})` : ""}</option>
            <option value="monthly">{t("Every month")}</option>
            <option value="custom">{t("Custom…")}</option>
          </select>
        </Field>
        {s.preset !== "none" && (
          <Field label="End repeat">
            <select className="input" value={s.ends} onChange={(e) => set("ends", e.target.value as Sched["ends"])}>
              <option value="on">{t("On date")}</option><option value="after">{t("After a number of classes")}</option><option value="never">{t("Never (plans a year ahead)")}</option>
            </select>
          </Field>)}
      </div>
      {s.preset === "custom" && (
        <div className="pxc border-2 border-edge bg-sunken/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span>{t("Every")}</span>
            <input aria-label={t("Repeat every")} className="input h-9 w-20" type="number" min={1} max={52} value={s.interval} onChange={(e) => set("interval", e.target.value)} />
            <select aria-label={t("Unit")} className="input h-9 w-auto" value={s.unit} onChange={(e) => set("unit", e.target.value as Sched["unit"])}>
              <option value="daily">{t("day(s)")}</option><option value="weekly">{t("week(s)")}</option><option value="monthly">{t("month(s)")}</option>
            </select>
          </div>
          {s.unit === "weekly" && (
            <div role="group" aria-label={t("On these days")} className="flex flex-wrap gap-1">
              {WEEKDAYS.map((d, i) => { const on = (s.days.length ? s.days : s.start_date ? [dowOf(s.start_date)] : []).includes(i); return (
                <button key={d} type="button" aria-pressed={on} onClick={() => { const cur = s.days.length ? s.days : s.start_date ? [dowOf(s.start_date)] : []; const next = on ? cur.filter((x) => x !== i) : [...cur, i]; set("days", next.sort()); }}
                  className={`pxc min-h-[34px] min-w-[46px] border-2 px-2 text-xs font-semibold ${on ? "border-primary bg-primary text-white" : "border-edge bg-surface hover:bg-sunken"}`}>{t(d)}</button>); })}
            </div>)}
          {s.unit === "monthly" && <p className="text-xs text-muted">{t("On the same date each month (months without that date are skipped).")}</p>}
        </div>)}
      {s.preset !== "none" && s.ends === "on" && <Field label="End date"><input className="input" type="date" min={s.start_date || undefined} value={s.end_date} onChange={(e) => set("end_date", e.target.value)} /></Field>}
      {s.preset !== "none" && s.ends === "after" && <Field label="Number of classes"><input className="input" type="number" min={1} max={500} value={s.count} onChange={(e) => set("count", e.target.value)} /></Field>}
      {preview.data && (
        <p className="text-xs text-muted" aria-live="polite">
          <b className="text-ink">{preview.data.count}</b> {t(preview.data.count === 1 ? "class" : "classes")}: {preview.data.first.map(day).join(", ")}{preview.data.count > preview.data.first.length ? ` … ${day(preview.data.last)}` : ""}
        </p>)}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Location" hint="A room, an address, or “Online”."><input className="input" value={s.room} maxLength={120} onChange={(e) => set("room", e.target.value)} /></Field>
        <Field label="Link (optional)" hint="Meeting or class page, e.g. a Zoom or Teams link." error={linkProblem(s.link_url)}><input className="input" type="url" inputMode="url" placeholder={t("https://")} value={s.link_url} maxLength={500} onChange={(e) => set("link_url", e.target.value)} /></Field>
      </div>
      <Field label="Alert" hint="Teacher and enrolled students get a notification (and an email, if email is set up).">
        <select className="input" value={s.alert_min} onChange={(e) => set("alert_min", e.target.value)}>{ALERTS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>
      </Field>
    </div>
  );
}
