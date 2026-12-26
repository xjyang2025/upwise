// Cozy planner calendar pieces shared by the Calendar and the admin Timetable:
// a month grid, week columns, an agenda of "tickets", and a sheet for changing one lesson.
import { AskToMove } from "./Booking";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../lib/api";
import { useAuth } from "../lib/auth";
import { dateLocale, fmtTime } from "../lib/format";
import { useT } from "../lib/i18n";
import { COLOUR_BG, COLOUR_SOFT, Icon, Modal, useToast, Window } from "./ui";
import { LessonModal } from "../pages/teacher/Classes";
import { Sticker } from "./Scenery";
import { SlideLinks } from "./Slides";
import { VideoList } from "./Videos";

export interface CalItem {
  key: string; at: Date; end?: Date; title: string; sub?: string; place?: string | null; colour: string;
  kind: "lesson" | "deadline" | "event" | "study"; lessonId?: string; to?: string; link?: string | null;
  cancelled?: boolean; moved?: boolean; done?: boolean; clash?: string[];
}

export const DAY = 864e5;
export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const startOfWeek = (d: Date) => { const s = startOfDay(d); return addDays(s, -((s.getDay() + 6) % 7)); };
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const sameDay = (a: Date, b: Date) => ymd(a) === ymd(b);
/** Grid range for a month: Monday on/before the 1st through the Sunday on/after the last day. */
export function monthRange(cursor: Date): [Date, Date] {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1), last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  return [startOfWeek(first), addDays(startOfWeek(last), 7)];
}
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Lesson rows from the API → calendar items. */
export function lessonItem(l: any, opts: { sub?: string } = {}): CalItem {
  const moved = !!l.series_at && ymd(new Date(l.series_at)) !== ymd(new Date(l.starts_at));
  return { key: l.id, lessonId: l.id, at: new Date(l.starts_at), end: new Date(l.ends_at), title: l.class_name ?? l.title, sub: opts.sub ?? (l.title !== l.class_name ? l.title : undefined),
    place: l.room, colour: l.colour, kind: "lesson", link: l.link_url, cancelled: l.status === "cancelled", moved };
}

function useOpen() {
  const nav = useNavigate();
  const [sheet, setSheet] = useState<string | null>(null);
  const open = (e: CalItem) => { if (e.lessonId) setSheet(e.lessonId); else if (e.to) nav(e.to); };
  return { open, sheet: sheet && <LessonSheet id={sheet} onClose={() => setSheet(null)} /> };
}

function Pill({ e, onOpen }: { e: CalItem; onOpen: (e: CalItem) => void }) {
  const t = useT();
  const tone = e.kind === "deadline" ? "bg-surface ring-2 ring-inset ring-danger/70" : e.kind === "event" ? COLOUR_SOFT.warn : e.kind === "study" ? `${COLOUR_SOFT.primary} ring-1 ring-inset ring-primary/50` : COLOUR_SOFT[e.colour] ?? "bg-sunken";
  const label = `${e.kind === "deadline" ? t("Due") : fmtTime(e.at.toISOString())} ${e.title}${e.cancelled ? ` (${t("Cancelled")})` : ""}${e.moved ? ` (${t("Moved")})` : ""}`;
  return (
    <button type="button" onClick={(ev) => { ev.stopPropagation(); onOpen(e); }} title={[label, e.place, ...(e.clash ?? [])].filter(Boolean).join(" · ")} aria-label={label}
      className={`group flex w-full min-w-0 items-stretch gap-1.5 pxc py-1 pl-0 pr-1 text-left text-[0.7188rem] leading-tight hover:brightness-95 ${tone} ${e.cancelled ? "opacity-55" : ""} ${e.done ? "opacity-70" : ""} ${e.clash?.length ? "outline outline-2 -outline-offset-2 outline-danger" : ""}`}>
      <i className={`w-1 self-stretch shrink-0 ${e.kind === "lesson" ? COLOUR_BG[e.colour] ?? "bg-primary" : "bg-transparent"}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 font-semibold tabular-nums">{e.kind === "deadline" ? <><Icon name="clock" size={11} label={t("Deadline")} />{t("Due")}</> : fmtTime(e.at.toISOString())}
          {e.moved && <Icon name="refresh" size={10} label={t("Moved")} />}{e.link && !e.cancelled && <Icon name="link" size={10} label={t("Has a meeting link")} />}</span>
        <span className={`block truncate ${e.cancelled ? "line-through" : ""}`}>{e.title}</span>
      </span>
    </button>
  );
}

/** Month grid. Clicking a day selects it (the agenda then lists that day); clicking an item opens it. */
export function MonthGrid({ cursor, items, selected, onSelect, emptyLabel }: { cursor: Date; items: CalItem[]; selected?: Date | null; onSelect: (d: Date) => void; emptyLabel?: string }) {
  const t = useT(); const { open, sheet } = useOpen();
  const [start, end] = monthRange(cursor);
  const days = useMemo(() => { const out: Date[] = []; for (let d = start; d < end; d = addDays(d, 1)) out.push(d); return out; }, [start.getTime(), end.getTime()]);
  const byDay = useMemo(() => { const m = new Map<string, CalItem[]>(); for (const e of items) { const k = ymd(e.at); (m.get(k) ?? m.set(k, []).get(k)!).push(e); } return m; }, [items]);
  const today = new Date();
  // How many entries fit in a day cell at the current size; the rest become "+N more".
  const gridRef = useRef<HTMLDivElement>(null); const [fit, setFit] = useState(3);
  const rows = days.length / 7;
  useEffect(() => {
    const el = gridRef.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setFit(Math.max(1, Math.floor((el.clientHeight / rows - 34) / 33))));
    ro.observe(el); return () => ro.disconnect();
  }, [rows]);
  return (
    <div className="paper cal-fill p-2 sm:p-3">
      <div className="grid grid-cols-7 pb-1 text-center font-display font-extrabold text-[0.8125rem] uppercase tracking-wider">
        {WD.map((d) => <div key={d} className="text-muted">{t(d)}</div>)}
      </div>
      <div role="grid" data-tour="cal-grid" aria-label={cursor.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" })} ref={gridRef} style={{ gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }} className="cal-grow grid grid-cols-7 border-t border-line">
        {days.map((d) => {
          const list = byDay.get(ymd(d)) ?? [], inMonth = d.getMonth() === cursor.getMonth(), isToday = sameDay(d, today), isSel = !!selected && sameDay(d, selected);
          return (
            <div role="gridcell" key={ymd(d)} aria-selected={isSel} tabIndex={0} onClick={() => onSelect(d)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(d); } }}
              className={`paper-cell cal-cell relative flex min-h-[4rem] cursor-pointer flex-col gap-0.5 p-1 transition-colors sm:min-h-[7rem] sm:p-1.5 ${inMonth ? "" : "opacity-45"} ${isSel ? "!bg-lilac-soft/80 outline outline-2 -outline-offset-2 outline-lilac" : isToday ? "bg-primary-soft/60 hover:bg-primary-soft" : "hover:bg-surface/70"}`}>
              <span className={`mb-0.5 inline-grid h-6 min-w-6 place-items-center self-start px-1 num text-sm ${isToday ? "rounded-full bg-primary text-primary-on" : inMonth ? "text-ink" : "text-faint"}`}>{d.getDate()}</span>
              {/* Phones: coloured dots. Larger screens: readable pills. */}
              <div className="flex flex-wrap gap-0.5 sm:hidden" aria-hidden="true">{list.slice(0, 4).map((e) => <i key={e.kind + e.key} className={`h-1.5 w-1.5 ${e.cancelled ? "bg-faint" : e.kind === "deadline" ? "bg-danger" : COLOUR_BG[e.colour] ?? "bg-primary"}`} />)}</div>
              <div className="hidden space-y-0.5 sm:block">
                {(() => { const shown = list.length > fit ? Math.max(1, fit - 1) : list.length; return <>
                  {list.slice(0, shown).map((e) => <Pill key={e.kind + e.key} e={e} onOpen={open} />)}
                  {list.length > shown && <span className="block text-xs font-semibold text-muted">{t("+{n} more", { n: list.length - shown })}</span>}</>; })()}
                {!list.length && inMonth && emptyLabel && <span className="block text-xs text-faint">{t(emptyLabel)}</span>}
              </div>
            </div>);
        })}
      </div>
      {sheet}
    </div>
  );
}

/** One column per day (a single wide column for the day view). */
export function WeekColumns({ days, items, emptyLabel = "No class" }: { days: Date[]; items: CalItem[]; emptyLabel?: string }) {
  const t = useT(); const { open, sheet } = useOpen(); const today = new Date();
  return (
    <div className={`paper cal-fill cal-week !grid gap-2 p-2 sm:p-3 ${days.length > 1 ? "md:grid-cols-7" : ""}`}>
      {days.map((d) => {
        const list = items.filter((e) => sameDay(e.at, d)), isToday = sameDay(d, today);
        return (
          <section key={ymd(d)} aria-label={d.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })} className={`cal-col pxc min-h-[5.25rem] bg-surface/60 p-1.5 md:min-h-[16.25rem] ${isToday ? "!bg-primary-soft/60" : ""}`}>
            <header className="mb-1.5 flex items-baseline gap-1.5 border-b-2 border-dashed border-edge pb-1">
              <span className={`num text-xl leading-none ${isToday ? "text-primary-ink" : "text-ink"}`}>{d.getDate()}</span>
              <span className="text-xs font-semibold uppercase tracking-wider text-muted">{d.toLocaleDateString(dateLocale(), { weekday: "short" })}</span>
              {isToday && <span className="ml-auto pxc bg-primary px-1.5 text-xs font-semibold uppercase text-primary-on">{t("Today")}</span>}
            </header>
            <div className="space-y-1">
              {list.map((e) => (
                <button key={e.kind + e.key} type="button" onClick={() => open(e)} className={`block w-full pxc p-1.5 text-left text-xs hover:brightness-95 ${e.kind === "deadline" ? "bg-surface ring-2 ring-inset ring-danger/70" : e.kind === "event" ? COLOUR_SOFT.warn : COLOUR_SOFT[e.colour] ?? "bg-sunken"} ${e.cancelled ? "opacity-60" : ""} ${e.clash?.length ? "outline outline-2 -outline-offset-2 outline-danger" : ""}`}>
                  <span className="flex items-center gap-1 font-semibold tabular-nums">{e.kind === "deadline" ? <><Icon name="clock" size={11} />{t("Due")} {fmtTime(e.at.toISOString())}</> : <>{fmtTime(e.at.toISOString())}{e.end ? `–${fmtTime(e.end.toISOString())}` : ""}</>}
                    {e.moved && <span className="ml-auto text-xs uppercase text-info-ink">{t("Moved")}</span>}{e.cancelled && <span className="ml-auto text-xs uppercase text-danger-ink">{t("Cancelled")}</span>}</span>
                  <span className={`block truncate font-semibold ${e.cancelled ? "line-through" : ""}`}>{e.title}</span>
                  {(e.sub || e.place) && <span className="block truncate text-muted">{[e.sub, e.place].filter(Boolean).join(" · ")}</span>}
                  {e.link && !e.cancelled && <span className="flex items-center gap-1 text-muted"><Icon name="link" size={10} />{t("Online")}</span>}
                  {e.clash?.length ? <span className="flex items-center gap-1 font-semibold text-danger-ink"><Icon name="alert" size={11} />{t("Clash")}</span> : null}
                </button>))}
              {!list.length && <p className="text-xs text-faint">{t(emptyLabel)}</p>}
            </div>
          </section>);
      })}
      {sheet}
    </div>
  );
}

/** The /calendar response as calendar items, in time order. */
export function calItems(d: any, staff: boolean, t: (s: string) => string): CalItem[] {
  if (!d) return [];
  const out: CalItem[] = [];
  for (const l of d.lessons ?? []) out.push(lessonItem(l));
  for (const a of d.deadlines ?? []) out.push({ key: a.id, at: new Date(a.due_at), title: a.title, colour: a.colour, kind: "deadline", to: staff ? `/teach/assignments/${a.id}` : `/homework/${a.id}`, done: a.submitted });
  for (const e of d.events ?? []) out.push({ key: e.id, at: new Date(e.starts_at), end: e.ends_at ? new Date(e.ends_at) : undefined, title: e.title, sub: e.class_name ?? t(e.type ?? "Event"), colour: "warn", kind: "event" });
  for (const s of d.study ?? []) if (s.scheduled_at) out.push({ key: s.id, at: new Date(s.scheduled_at), end: new Date(new Date(s.scheduled_at).getTime() + (s.duration_min ?? 30) * 60000), title: s.title, sub: t("Study plan"), colour: "primary", kind: "study", to: "/planner", done: s.status === "done" });
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}
const useCal = (from: Date, to: Date, staff: boolean) => { const t = useT();
  const q = useQuery({ queryKey: ["calendar", ymd(from), ymd(to)], queryFn: () => api.get<any>(`/calendar${qs({ from: from.toISOString(), to: to.toISOString() })}`) });
  return useMemo(() => calItems(q.data, staff, t), [q.data, staff, t]);
};

/** This week at a glance, Monday to Sunday: lessons in their course colour, deadlines with a flag. For the top of a dashboard. */
export function WeekBoard({ staff, tour }: { staff: boolean; tour?: string }) {
  const t = useT(); const { open, sheet } = useOpen(); const now = new Date(), box = useRef<HTMLDivElement>(null);
  const [off, setOff] = useState(0); const start = addDays(startOfWeek(now), off * 7), items = useCal(start, addDays(start, 7), staff);
  // On a phone the week scrolls sideways: begin at today.
  useEffect(() => { const el = box.current, d = el?.querySelector<HTMLElement>("[data-today]"); if (el && d) el.scrollLeft = d.offsetLeft - el.offsetLeft; }, [off]);
  const range = `${start.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" })} – ${addDays(start, 6).toLocaleDateString(dateLocale(), { day: "numeric", month: "short" })}`;
  return (
    <Window title={off === 0 ? "This week" : range} icon="calendar" bar="sky-soft" bodyClass="p-2" tour={tour} actions={<span className="flex items-center gap-0.5">
      {off !== 0 && <button className="btn-quiet !py-1" onClick={() => setOff(0)}>{t("Today")}</button>}
      <button className="btn-quiet !px-1.5 !py-1.5" onClick={() => setOff(off - 1)} aria-label={t("Previous week")}><Icon name="back" size={14} /></button>
      <button className="btn-quiet !px-1.5 !py-1.5" onClick={() => setOff(off + 1)} aria-label={t("Next week")}><Icon name="arrow" size={14} /></button></span>}>
      <div ref={box} className="no-scrollbar relative grid auto-cols-[minmax(6.5rem,1fr)] lg:auto-cols-[minmax(0,1fr)] grid-flow-col gap-1 overflow-x-auto">{Array.from({ length: 7 }, (_, i) => { const d = addDays(start, i), today = sameDay(d, now), list = items.filter((e) => sameDay(e.at, d)); return (
        <div key={i} data-today={today || undefined} className={`min-h-[9.25rem] rounded-xl p-1.5 ${today ? "bg-primary-soft/70" : ""}`}>
          <p className="mb-1.5 flex items-baseline justify-between px-1"><span className={`text-[0.8125rem] font-semibold ${today ? "text-primary-ink" : "text-muted"}`}>{t(WD[i])}</span><span className={`num text-base ${today ? "text-primary-ink" : ""}`}>{d.getDate()}</span></p>
          <div className="space-y-1">{list.slice(0, 4).map((e) => <Pill key={e.kind + e.key} e={e} onOpen={open} />)}{list.length > 4 && <Link to="/calendar" className="block px-1 text-xs font-semibold text-muted hover:underline">{t("+{n} more", { n: list.length - 4 })}</Link>}</div>
        </div>); })}</div>
      {sheet}
    </Window>
  );
}

/** A small month to pick a day from. With no day picked it shows `children` (what comes next). */
export function MiniMonth({ staff, children, tour }: { staff: boolean; children?: React.ReactNode; tour?: string }) {
  const t = useT(); const { open, sheet } = useOpen(); const now = new Date();
  const [cursor, setCursor] = useState(() => startOfDay(now)); const [day, setDay] = useState<Date | null>(null);
  const [a, b] = monthRange(cursor), items = useCal(a, b, staff), days = Array.from({ length: Math.round((b.getTime() - a.getTime()) / DAY) }, (_, i) => addDays(a, i));
  const move = (n: number) => { setDay(null); setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + n, 1)); };
  const picked = day ? items.filter((e) => sameDay(e.at, day)) : [];
  return (
    <Window title={cursor.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" })} icon="calendar" bar="sage-soft" bodyClass="px-3 pb-3" tour={tour} actions={<span className="flex items-center gap-0.5">
      <button className="btn-quiet !px-1.5 !py-1.5" onClick={() => move(-1)} aria-label={t("Previous month")}><Icon name="back" size={14} /></button>
      <button className="btn-quiet !px-1.5 !py-1.5" onClick={() => move(1)} aria-label={t("Next month")}><Icon name="arrow" size={14} /></button>
      <Link to="/calendar" className="btn-quiet !py-1">{t("Open")}</Link></span>}>
      <div className="grid grid-cols-7 text-center">
        {WD.map((d) => <span key={d} className="pb-1 text-xs font-semibold text-muted">{t(d)}</span>)}
        {days.map((d) => { const list = items.filter((e) => sameDay(e.at, d) && !e.cancelled), today = sameDay(d, now), on = !!day && sameDay(d, day), here = d.getMonth() === cursor.getMonth(); return (
          <button key={ymd(d)} type="button" onClick={() => setDay(on ? null : d)} aria-pressed={on} aria-label={`${d.toLocaleDateString(dateLocale(), { day: "numeric", month: "long" })}${list.length ? `, ${t(list.length === 1 ? "1 thing" : "{n} things", { n: list.length })}` : ""}`}
            className={`relative mx-auto grid h-9 w-9 place-items-center rounded-full pb-1 num !font-semibold text-sm transition-colors ${on ? "bg-primary font-bold text-primary-on" : today ? "bg-primary-soft font-bold text-primary-ink" : `hover:bg-sunken ${here ? "" : "text-faint"}`}`}>
            {d.getDate()}<span className="absolute bottom-1 flex gap-0.5" aria-hidden="true">{list.slice(0, 3).map((e) => <i key={e.kind + e.key} className={`h-1 w-1 rounded-full ${on ? "bg-primary-on" : e.kind === "deadline" ? "bg-danger" : COLOUR_BG[e.colour] ?? "bg-primary"}`} />)}</span>
          </button>); })}
      </div>
      <div className="mt-2 border-t border-line pt-2">{day ? <>
        <p className="mb-1 px-1 text-sm font-semibold text-muted">{day.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })}</p>
        {picked.length ? <ul className="rows">{picked.map((e) => <li key={e.kind + e.key}><button type="button" onClick={() => open(e)} className="row-item w-full !px-1.5 text-left"><i className={`h-9 w-1 shrink-0 rounded-full ${e.kind === "deadline" ? "bg-danger" : COLOUR_BG[e.colour] ?? "bg-primary"}`} /><span className="min-w-0 flex-1"><span className={`block truncate font-semibold ${e.cancelled ? "text-muted line-through" : ""}`}>{e.title}</span><span className="block truncate text-sm text-muted">{e.kind === "deadline" ? `${t("Due")} ` : ""}{fmtTime(e.at.toISOString())}{e.place ? ` · ${e.place}` : ""}</span></span></button></li>)}</ul> : <p className="px-1 py-1 text-sm text-muted">{t("Nothing on this day.")}</p>}
      </> : children}</div>
      {sheet}
    </Window>
  );
}

/** Agenda of "tickets" with a coloured date tab — the side panel. */
export function Agenda({ title, items, empty, action }: { title: string; items: CalItem[]; empty: string; action?: React.ReactNode }) {
  const t = useT(); const { open, sheet } = useOpen();
  return (
    <section className="panel cal-agenda" style={{ ["--band" as any]: "var(--sage-soft)", ["--band-ink" as any]: "var(--sage-ink)" }}>
      <header className="panel-head shrink-0"><Icon name="clock" size={16} /><h2 className="h2 flex-1">{t(title)}</h2>{action}</header>
      {items.length ? <ul className="space-y-2 px-3 pb-3">{items.map((e) => (
        <li key={e.kind + e.key}>
          <button type="button" onClick={() => open(e)} className="flex w-full items-stretch overflow-hidden pxc bg-cream text-left hover:brightness-[.98]" style={{ backgroundColor: "rgb(var(--cream))" }}>
            <span className={`grid w-14 shrink-0 place-items-center py-1.5 text-center text-white ${e.cancelled ? "bg-faint" : e.kind === "deadline" ? "bg-danger" : e.kind === "event" ? "bg-warn" : COLOUR_BG[e.colour] ?? "bg-primary"}`}>
              <span className="text-xs font-semibold uppercase tracking-wider">{e.at.toLocaleDateString(dateLocale(), { weekday: "short" })}</span>
              <span className="num text-2xl leading-none">{e.at.getDate()}</span>
              <span className="text-xs font-semibold uppercase tracking-wider">{e.at.toLocaleDateString(dateLocale(), { month: "short" })}</span>
            </span>
            <span className="relative min-w-0 flex-1 px-2.5 py-1.5">
              <span className={`block truncate font-semibold ${e.cancelled ? "line-through text-muted" : ""} ${e.cancelled || e.moved ? "pr-24" : ""}`}>{e.title}</span>
              <span className="block truncate text-xs text-muted">{e.kind === "deadline" ? `${t("Due")} ${fmtTime(e.at.toISOString())}` : `${fmtTime(e.at.toISOString())}${e.end ? `–${fmtTime(e.end.toISOString())}` : ""}`}{e.place ? ` · ${e.place}` : ""}</span>
              {e.sub && <span className="block truncate text-xs text-faint">{e.sub}</span>}
              {(e.cancelled || e.moved) && <span style={{ backgroundColor: "rgb(var(--cream))" }} className={`stamp absolute right-2 top-2 ${e.cancelled ? "text-danger-ink" : "text-info-ink"}`}>{t(e.cancelled ? "Cancelled" : "Moved")}</span>}
            </span>
          </button>
        </li>))}</ul>
        : <p className="px-4 pb-4 text-sm text-muted">{t(empty)}</p>}
      {sheet}
    </section>
  );
}

/** The little corner under the agenda. */
export function CozyCorner({ caption }: { caption: string }) {
  const t = useT();
  return (
    <figure className="card cozy hidden overflow-hidden p-0 lg:block" aria-hidden="true">
      <div className="cover flex h-28 items-end justify-center gap-4 !rounded-none !border-0 pb-2"><img src="/art/wave/patch.webp" alt="" className="h-20 w-auto" /><img src="/art/plant/monstera.webp" alt="" className="h-20 w-auto" /></div>
      <figcaption className="px-3 py-2 text-center font-display font-extrabold text-sm text-muted">{t(caption)}</figcaption>
    </figure>
  );
}

/** Details of one lesson, with "this lesson only" changes for its teacher or an admin. */
export function LessonSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useT(); const toast = useToast(); const qc = useQueryClient(); const { user } = useAuth();
  const q = useQuery({ queryKey: ["lesson", id], queryFn: () => api.get<any>(`/lessons/${id}`) });
  const l = q.data;
  const k = useQuery({ queryKey: ["class", l?.class_id], queryFn: () => api.get<any>(`/classes/${l.class_id}`), enabled: !!l?.can_manage });
  const [mode, setMode] = useState<"view" | "edit" | "cancel" | "ask">("view");
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false);
  const refresh = () => { for (const key of ["lesson", "lessons", "calendar", "timetable", "teach-dashboard"]) qc.invalidateQueries({ queryKey: [key] }); };
  const patch = async (body: any, ok: string) => {
    setBusy(true);
    try { await api.patch(`/lessons/${id}`, body); toast.ok(ok); refresh(); setMode("view"); } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  if (mode === "edit" && l && k.data) return <LessonModal open onClose={() => { setMode("view"); refresh(); }} k={k.data} lesson={l} />;
  const staffLink = user?.role !== "student";
  const moved = l?.series_at && ymd(new Date(l.series_at)) !== ymd(new Date(l.starts_at));
  const when = (iso: string) => new Date(iso).toLocaleString(dateLocale(), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return (
    <Modal open onClose={onClose} title={l ? l.class_name : t("Lesson")}
      footer={l && <>
        {staffLink && <Link className="btn btn-ghost mr-auto" to={`/teach/lessons/${l.id}`} onClick={onClose}>{t("Open lesson page")}</Link>}
        {mode === "cancel" ? <><button className="btn btn-ghost" onClick={() => setMode("view")}>{t("Back")}</button><button className="btn btn-danger" disabled={busy} onClick={() => patch({ status: "cancelled", cancel_reason: reason.trim() || null }, t("Lesson cancelled. Students were told."))}>{t("Cancel this lesson")}</button></>
          : <button className="btn btn-primary" onClick={onClose}>{t("Done")}</button>}
      </>}>
      {!l ? <p className="text-sm text-muted">{t("Loading…")}</p> : (
        <div className="space-y-3">
          <div className={`pxc p-3 ${COLOUR_SOFT[l.colour] ?? "bg-sunken"}`}>
            <p className={`font-semibold ${l.status === "cancelled" ? "line-through" : ""}`}>{l.title}</p>
            <p className="text-sm">{when(l.starts_at)}–{fmtTime(l.ends_at)}</p>
            {moved && <p className="text-xs text-info-ink">{t("Moved from {when}", { when: when(l.series_at) })}</p>}
            {l.room && <p className="mt-1 flex items-center gap-1 text-sm"><Icon name="pin" size={13} />{l.room}</p>}
            {l.status === "cancelled" && <p className="mt-1 text-sm font-semibold text-danger-ink">{t("Cancelled")}{l.cancel_reason ? `: ${l.cancel_reason}` : ""}</p>}
          </div>
          {l.link_url && l.status !== "cancelled" && <a className="btn btn-soft w-full" href={l.link_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={14} />{t("Join link")}</a>}
          {l.slides.length > 0 && <div><p className="label !mb-1">{t("Slides")}</p><SlideLinks slides={l.slides} /></div>}
          {l.videos.length > 0 && <div><p className="label !mb-1">{t("Videos")}</p><VideoList videos={l.videos} /></div>}
          {l.recap && <div><p className="label !mb-0.5">{t("What we covered")}</p><p className="whitespace-pre-wrap">{l.recap}</p></div>}
          {l.my_feedback && (l.my_feedback.went_well || l.my_feedback.next_step) && <div className="flex items-start gap-3 rounded-xl bg-butter-soft p-3.5">{l.my_feedback.went_well && <Sticker name="happy" size={44} />}<div className="min-w-0 space-y-1.5">{l.my_feedback.went_well && <p><b>{t("Went well:")}</b> {l.my_feedback.went_well}</p>}{l.my_feedback.next_step && <p><b>{t("Next:")}</b> {l.my_feedback.next_step}</p>}</div></div>}
          {!staffLink && l.status === "scheduled" && new Date(l.starts_at) > new Date() && (mode === "ask" ? <AskToMove l={l} onBack={() => setMode("view")} onDone={() => setMode("view")} />
            : l.request?.status === "open" ? <div className="flex flex-wrap items-center gap-3 rounded-xl bg-info-soft p-3.5"><p className="min-w-[12rem] flex-1">{t("You asked to move this lesson. Your tutor hasn't answered yet.")}</p><button className="btn btn-soft btn-sm" onClick={async () => { try { await api.del(`/reschedule/${l.request.id}`); refresh(); } catch (e) { toast.err(e); } }}>{t("Take it back")}</button></div>
            : <>{l.request?.status === "declined" && <p className="rounded-xl bg-sunken p-3.5">{t("Your tutor kept this time.")} {l.request.reply}</p>}<button className="btn btn-soft w-full" onClick={() => setMode("ask")}><Icon name="move" size={15} />{t("Can't make it?")}</button></>)}
          {l.can_manage && mode === "view" && (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t("Change this lesson only")}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {l.status !== "cancelled" && <button className="btn btn-soft" disabled={!k.data} onClick={() => setMode("edit")}><Icon name="calendar" size={14} />{t("Move or edit")}</button>}
                {l.status === "scheduled" && <button className="btn btn-ghost text-danger" onClick={() => setMode("cancel")}><Icon name="close" size={14} />{t("Cancel this lesson")}</button>}
                {l.status === "cancelled" && <button className="btn btn-soft" disabled={busy} onClick={() => patch({ status: "scheduled" }, t("Lesson restored. Students were told."))}><Icon name="replay" size={14} />{t("Restore lesson")}</button>}
              </div>
              <p className="text-xs text-muted">{t("Other weeks stay as they are. Students are told about any change.")}{user?.role === "admin" && <> <Link className="link" to={`/admin/courses?class=${l.class_id}`} onClick={onClose}>{t("Edit every lesson in this class")}</Link></>}</p>
            </div>)}
          {mode === "cancel" && (
            <label className="block"><span className="label">{t("Reason (optional, shown to students)")}</span>
              <textarea className="input" rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("e.g. Teacher away — catch-up next week")} /></label>)}
        </div>)}
    </Modal>
  );
}
