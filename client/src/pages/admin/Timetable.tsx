// Centre-wide timetable (month or week) on cozy planner paper, with clash detection (teacher or location)
// and a side agenda. Clicking a lesson opens it, where one date can be moved or cancelled.
import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dateLocale } from "../../lib/format";
import { srv } from "../../lib/server-text";
import { useT } from "../../lib/i18n";
import { Icon, PageHeader, Query, Tabs } from "../../components/ui";
import { addDays, Agenda, CozyCorner, lessonItem, MonthGrid, monthRange, sameDay, startOfDay, startOfWeek, WeekColumns, type CalItem } from "../../components/CalendarKit";

type View = "week" | "month";

export default function Timetable() {
  const t = useT();
  const [view, setView] = useState<View>(() => (localStorage.getItem("upwise.timetable.view") as View) || "month");
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [selected, setSelected] = useState<Date | null>(null);
  const pick = (v: View) => { setView(v); setSelected(null); try { localStorage.setItem("upwise.timetable.view", v); } catch { /* only a view preference */ } };
  const [start, end] = useMemo<[Date, Date]>(() => view === "week" ? [startOfWeek(cursor), addDays(startOfWeek(cursor), 7)] : monthRange(cursor), [view, cursor]);
  const q = useQuery({ queryKey: ["timetable", start.toISOString(), end.toISOString()], queryFn: () => api.get<any>(`/timetable?from=${start.toISOString()}&to=${end.toISOString()}`) });
  const shift = (n: number) => { setSelected(null); setCursor(view === "week" ? addDays(cursor, 7 * n) : new Date(cursor.getFullYear(), cursor.getMonth() + n, 1)); };
  const title = view === "month" ? cursor.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" })
    : `${start.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" })} – ${addDays(end, -1).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" })}`;
  return (
    <div className="cal-fit space-y-4">
      <PageHeader icon="calendar" tone="sky" title="Timetable" sub="Every class in the centre. Click a lesson to move or cancel just that date." />
      <Toolbar title={title} onPrev={() => shift(-1)} onNext={() => shift(1)} onToday={() => { setSelected(null); setCursor(startOfDay(new Date())); }}
        prevLabel={t(view === "week" ? "Previous week" : "Previous month")} nextLabel={t(view === "week" ? "Next week" : "Next month")} todayLabel={t(view === "week" ? "This week" : "This month")}
        tabs={<Tabs tabs={[["month", "Month"], ["week", "Week"]]} value={view} onChange={pick} />} />
      <div className="cal-body"><Query q={q}>{(d: any) => <Body d={d} view={view} cursor={cursor} start={start} selected={selected} onSelect={(x) => setSelected(selected && sameDay(selected, x) ? null : x)} />}</Query></div>
    </div>
  );
}

export function Toolbar({ title, onPrev, onNext, onToday, prevLabel, nextLabel, todayLabel, tabs }: { title: string; onPrev: () => void; onNext: () => void; onToday: () => void; prevLabel: string; nextLabel: string; todayLabel: string; tabs: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1">
        <button className="btn btn-soft btn-sm !px-2.5" onClick={onPrev} aria-label={prevLabel}><Icon name="back" size={14} /></button>
        <button className="btn btn-soft btn-sm !px-2.5" onClick={onNext} aria-label={nextLabel}><Icon name="arrow" size={14} /></button>
      </div>
      <h2 className="font-display font-extrabold text-2xl leading-none text-ink sm:text-3xl" aria-live="polite">{title}</h2>
      <button className="btn btn-ghost btn-sm" onClick={onToday}>{todayLabel}</button>
      <div className="ml-auto">{tabs}</div>
    </div>
  );
}

function Body({ d, view, cursor, start, selected, onSelect }: { d: any; view: View; cursor: Date; start: Date; selected: Date | null; onSelect: (d: Date) => void }) {
  const t = useT();
  const items: CalItem[] = useMemo(() => {
    const clash: Record<string, string[]> = {};
    for (const c of d.conflicts) { (clash[c.a] ??= []).push(c.reason); (clash[c.b] ??= []).push(c.reason); }
    return d.lessons.map((l: any) => ({ ...lessonItem(l, { sub: [l.teacher_name ?? t("No teacher"), l.title !== l.class_name ? l.title : null].filter(Boolean).join(" · ") }), clash: clash[l.id] }));
  }, [d, t]);
  const now = new Date();
  const agenda = selected ? items.filter((e) => sameDay(e.at, selected)) : items.filter((e) => e.at >= now || (e.end && e.end > now)).slice(0, 6);
  const reasons = [...new Set<string>(d.conflicts.map((c: any) => c.reason))];
  return (
    <div className="cal-fill !grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[minmax(0,1fr)]">
      <div className="cal-fill min-w-0">
        {view === "month" ? <MonthGrid cursor={cursor} items={items} selected={selected} onSelect={onSelect} emptyLabel="No class" />
          : <WeekColumns days={Array.from({ length: 7 }, (_, i) => addDays(start, i))} items={items} />}
      </div>
      <aside className="cal-aside space-y-4">
        {reasons.length > 0 && (
          <div className="card bg-danger-soft p-3 text-sm" role="status">
            <p className="flex items-center gap-1.5 font-semibold text-danger-ink"><Icon name="alert" size={14} />{reasons.length} {t(reasons.length > 1 ? "clashes" : "clash")}</p>
            <ul className="mt-1 list-disc pl-5">{reasons.map((r) => <li key={r}>{srv(r)}</li>)}</ul>
          </div>)}
        <Agenda title={selected ? selected.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" }) : "Coming up"} items={agenda}
          empty={selected ? "No class on this day." : "Nothing else in this view."}
          action={selected && <button className="link text-xs" onClick={() => onSelect(selected)}>{t("Show coming up")}</button>} />
        <CozyCorner caption="Little lessons, every week" />
      </aside>
    </div>
  );
}
