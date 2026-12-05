// Centre-wide timetable (week or month) with double-booking detection (teacher or location).
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtTime } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { COLOUR_SOFT, Icon, PageHeader, Query, Tabs } from "../../components/ui";

type View = "week" | "month";
const DAY = 864e5;
const monday = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export default function Timetable() {
  const t = useT();
  const [view, setView] = useState<View>(() => (localStorage.getItem("upwise.timetable.view") as View) || "week");
  const [cursor, setCursor] = useState(() => new Date());
  const pick = (v: View) => { setView(v); try { localStorage.setItem("upwise.timetable.view", v); } catch { /* view preference only */ } };
  const [start, end] = useMemo(() => {
    if (view === "week") { const s = monday(cursor); return [s, addDays(s, 7)]; }
    const s = monday(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
    return [s, addDays(s, 42)];
  }, [view, cursor]);
  const q = useQuery({ queryKey: ["timetable", start.toISOString(), end.toISOString()], queryFn: () => api.get(`/timetable?from=${start.toISOString()}&to=${end.toISOString()}`) });
  const shift = (n: number) => setCursor(view === "week" ? addDays(cursor, 7 * n) : new Date(cursor.getFullYear(), cursor.getMonth() + n, 1));
  const title = view === "month" ? cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })
    : `${start.toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${addDays(end, -1).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`;
  return (
    <div className="space-y-4">
      <PageHeader icon="calendar" tone="sky" title="Timetable" sub={title}
        actions={<>
          <button className="btn btn-ghost btn-sm" onClick={() => shift(-1)} aria-label={t(view === "week" ? "Previous week" : "Previous month")}>‹</button>
          <button className="btn btn-soft btn-sm" onClick={() => setCursor(new Date())}>{t(view === "week" ? "This week" : "This month")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => shift(1)} aria-label={t(view === "week" ? "Next week" : "Next month")}>›</button>
          <Tabs tabs={[["week", "Week"], ["month", "Month"]]} value={view} onChange={pick} />
        </>} />
      <Query q={q}>{(d: any) => <Grid d={d} start={start} view={view} month={cursor.getMonth()} />}</Query>
    </div>
  );
}

function Grid({ d, start, view, month }: { d: any; start: Date; view: View; month: number }) {
  const t = useT();
  const clash = useMemo(() => { const m: Record<string, string[]> = {}; for (const c of d.conflicts) { (m[c.a] ??= []).push(c.reason); (m[c.b] ??= []).push(c.reason); } return m; }, [d]);
  const days = Array.from({ length: view === "week" ? 7 : 42 }, (_, i) => addDays(start, i));
  const today = new Date();
  const count = d.conflicts.length;
  return (
    <>
      {count > 0 && <div className="card bg-danger-soft p-3 text-sm"><p className="font-semibold">{count} {t(count > 1 ? "clashes" : "clash")} {t(view === "week" ? "this week" : "in this view")}</p><ul className="list-disc pl-5">{[...new Set(d.conflicts.map((c: any) => c.reason))].map((r: any) => <li key={r}>{r}</li>)}</ul></div>}
      {view === "month" && <div className="hidden grid-cols-7 gap-2 text-center text-xs font-semibold uppercase text-muted md:grid">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => <div key={x}>{t(x)}</div>)}</div>}
      <div className="grid gap-2 md:grid-cols-7">
        {days.map((day) => {
          const ls = d.lessons.filter((l: any) => same(new Date(l.starts_at), day));
          const out = view === "month" && day.getMonth() !== month;
          if (out && !ls.length) return <div key={day.toISOString()} className="hidden md:block" aria-hidden="true" />;
          return (
            <div key={day.toISOString()} className={`card p-2 ${view === "week" ? "min-h-[120px]" : "min-h-[96px]"} ${out ? "opacity-50" : ""} ${same(day, today) ? "!bg-primary-soft/50" : ""}`}>
              <p className={`mb-1.5 text-xs font-semibold uppercase ${same(day, today) ? "text-primary-ink" : "text-muted"}`}>{day.toLocaleDateString(undefined, view === "week" ? { weekday: "short", day: "numeric" } : { day: "numeric", month: "short" })}<span className="md:hidden"> · {day.toLocaleDateString(undefined, { weekday: "short" })}</span></p>
              <div className="space-y-1">{ls.map((l: any) => (
                <Link key={l.id} to={`/teach/lessons/${l.id}`} className={`block pxc border-2 p-1.5 text-xs ${clash[l.id] ? "border-danger" : "border-transparent"} ${COLOUR_SOFT[l.colour] ?? "bg-sunken"}`} title={[l.class_name, l.room, l.link_url ? t("Has a meeting link") : null, ...(clash[l.id] ?? [])].filter(Boolean).join(" · ")}>
                  <b>{fmtTime(l.starts_at)}–{fmtTime(l.ends_at)}</b><span className="block truncate font-semibold">{l.class_name}</span>
                  {view === "week" && <span className="block truncate text-muted">{l.teacher_name ?? t("No teacher")}{l.room ? ` · ${l.room}` : ""}</span>}
                  {l.link_url && <span className="flex items-center gap-1 text-muted"><Icon name="link" size={11} />{t("Online link")}</span>}
                  {clash[l.id] && <span className="flex items-center gap-1 font-semibold text-danger-ink"><Icon name="alert" size={12} />{t("Clash")}</span>}
                </Link>))}
                {!ls.length && <p className="text-xs text-faint">{t("No class")}</p>}</div>
            </div>);
        })}
      </div>
    </>
  );
}
