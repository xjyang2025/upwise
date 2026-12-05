import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useT } from "../../lib/i18n";
import { fmtTime, isoLocalInput } from "../../lib/format";
import { COLOUR_SOFT, Field, Icon, Modal, PageHeader, Query, Tabs, useToast } from "../../components/ui";

type View = "day" | "week" | "month";
const DAY = 864e5;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const startOfWeek = (d: Date) => { const s = startOfDay(d); const dow = (s.getDay() + 6) % 7; return new Date(s.getTime() - dow * DAY); };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const sameDay = (a: Date, b: Date) => ymd(a) === ymd(b);

interface Entry { key: string; at: Date; end?: Date; title: string; sub?: string; colour: string; kind: "lesson" | "deadline" | "event" | "study"; to?: string; done?: boolean; cancelled?: boolean; link?: string }

export default function Calendar() {
  const { user } = useAuth();
  const [view, setView] = useState<View>(() => (window.innerWidth < 700 ? "day" : "week"));
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const range = useMemo(() => {
    if (view === "day") return [cursor, new Date(cursor.getTime() + DAY)];
    if (view === "week") { const s = startOfWeek(cursor); return [s, new Date(s.getTime() + 7 * DAY)]; }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1); const s = startOfWeek(first);
    return [s, new Date(s.getTime() + 42 * DAY)];
  }, [view, cursor]);
  const q = useQuery({ queryKey: ["calendar", ymd(range[0]), ymd(range[1])], queryFn: () => api.get(`/calendar${qs({ from: range[0].toISOString(), to: range[1].toISOString() })}`) });
  const staff = user?.role !== "student";
  const entries: Entry[] = useMemo(() => {
    const d = q.data; if (!d) return [];
    const out: Entry[] = [];
    for (const l of d.lessons ?? []) out.push({ key: l.id, at: new Date(l.starts_at), end: new Date(l.ends_at), title: l.title || l.class_name, sub: `${l.class_name}${l.room ? " · " + l.room : ""}`, colour: l.colour, kind: "lesson", to: staff ? `/teach/lessons/${l.id}` : undefined, cancelled: l.status === "cancelled", link: l.link_url || undefined });
    for (const a of d.deadlines ?? []) out.push({ key: a.id, at: new Date(a.due_at), title: a.title, sub: "Due", colour: a.colour, kind: "deadline", to: staff ? `/teach/assignments/${a.id}` : `/homework/${a.id}`, done: a.submitted });
    for (const e of d.events ?? []) out.push({ key: e.id, at: new Date(e.starts_at), end: e.ends_at ? new Date(e.ends_at) : undefined, title: e.title, sub: e.type ?? "Event", colour: "warn", kind: "event" });
    for (const s of d.study ?? []) if (s.scheduled_at) out.push({ key: s.id, at: new Date(s.scheduled_at), end: new Date(new Date(s.scheduled_at).getTime() + (s.duration_min ?? 30) * 60000), title: s.title, sub: "Study plan", colour: "primary", kind: "study", to: "/planner", done: s.status === "done" });
    return out.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [q.data, staff]);
  const move = (n: number) => setCursor((c) => view === "month" ? new Date(c.getFullYear(), c.getMonth() + n, 1) : new Date(c.getTime() + n * (view === "day" ? 1 : 7) * DAY));
  const title = view === "month" ? cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
    : view === "week" ? `${range[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${new Date(range[1].getTime() - DAY).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
    : cursor.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const [adding, setAdding] = useState(false);
  return (
    <div>
      <PageHeader icon="calendar" tone="sky" title="Calendar" sub="Lessons, deadlines, events and your study plan in one place." actions={staff && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> Add event</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className="btn btn-soft btn-sm" onClick={() => move(-1)} aria-label="Previous"><Icon name="back" size={13} /></button>
        <button className="btn btn-soft btn-sm" onClick={() => setCursor(startOfDay(new Date()))}>Today</button>
        <button className="btn btn-soft btn-sm" onClick={() => move(1)} aria-label="Next"><Icon name="arrow" size={13} /></button>
        <h2 className="h2 mx-2">{title}</h2>
        <div className="ml-auto"><Tabs tabs={[["day", "Day"], ["week", "Week"], ["month", "Month"]]} value={view} onChange={setView} /></div>
      </div>
      <div className="mb-3 flex flex-wrap gap-3 text-xs font-medium text-muted">
        <span className="flex items-center gap-1"><i className="h-3 w-3 pxc bg-info inline-block" /> Lesson (class colour)</span>
        <span className="flex items-center gap-1"><i className="h-3 w-3 pxc border-2 border-danger inline-block" /> Deadline</span>
        <span className="flex items-center gap-1"><i className="h-3 w-3 pxc bg-warn inline-block" /> Event</span>
        <span className="flex items-center gap-1"><i className="h-3 w-3 pxc bg-primary-soft border border-primary inline-block" /> Study plan</span>
      </div>
      <Query q={q}>{() => view === "month" ? <Month start={range[0]} cursor={cursor} entries={entries} onDay={(d) => { setCursor(d); setView("day"); }} />
        : <Days days={view === "day" ? [cursor] : Array.from({ length: 7 }, (_, i) => new Date(range[0].getTime() + i * DAY))} entries={entries} />}</Query>
      {staff && <AddEvent open={adding} onClose={() => setAdding(false)} />}
    </div>
  );
}

function Chip({ e, compact }: { e: Entry; compact?: boolean }) {
  const t = useT();
  const cls = e.kind === "deadline" ? `border-2 border-danger bg-surface` : e.kind === "study" ? `border border-primary ${COLOUR_SOFT.primary}` : `${COLOUR_SOFT[e.colour] ?? "bg-sunken"} border-l-4 ${e.kind === "event" ? "border-warn" : "border-plum/60"}`;
  const body = (
    <div className={`w-full min-w-0 pxc px-2 py-1 text-xs ${cls} ${e.cancelled ? "line-through opacity-60" : ""} ${e.done ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-1 font-semibold leading-snug"><span className="shrink-0 pt-px empty:hidden">{e.kind === "deadline" ? <Icon name="clock" size={11} label="Deadline" /> : null}{e.done ? <Icon name="check" size={11} label="Done" /> : null}</span><span className={compact ? "truncate" : "line-clamp-2 break-words"}>{compact && e.kind !== "deadline" ? `${fmtTime(e.at.toISOString())} ` : ""}{e.title}</span></div>
      {!compact && <div className="text-muted truncate">{fmtTime(e.at.toISOString())}{e.end ? `–${fmtTime(e.end.toISOString())}` : ""} · {e.cancelled ? "Cancelled" : e.sub}</div>}
    </div>
  );
  const main = e.to ? <Link to={e.to} className="block w-full hover:brightness-95">{body}</Link> : body;
  if (compact || !e.link || e.cancelled) return main;
  return <div>{main}<a href={e.link} target="_blank" rel="noopener noreferrer" className="mt-0.5 flex items-center gap-1 pxc px-2 py-0.5 text-[11px] font-semibold text-primary-ink hover:bg-sunken"><Icon name="link" size={11} />{t("Join link")}</a></div>;
}

function Days({ days, entries }: { days: Date[]; entries: Entry[] }) {
  const today = new Date();
  return (
    <div className={`grid gap-2 ${days.length === 1 ? "" : "md:grid-cols-7"}`}>
      {days.map((d) => {
        const list = entries.filter((e) => sameDay(e.at, d));
        return (
          <div key={ymd(d)} className={`card min-h-[140px] p-2 ${sameDay(d, today) ? "!bg-primary-soft/50 is-sel" : ""}`}>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase text-muted">{d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}{sameDay(d, today) && <span className="chip bg-primary text-white !py-0 normal-case">Today</span>}</div>
            <div className="space-y-1.5">{list.length ? list.map((e) => <Chip key={e.kind + e.key} e={e} />) : <p className="text-xs text-faint">Nothing scheduled</p>}</div>
          </div>
        );
      })}
    </div>
  );
}

function Month({ start, cursor, entries, onDay }: { start: Date; cursor: Date; entries: Entry[]; onDay: (d: Date) => void }) {
  const today = new Date();
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-edge bg-sunken text-center text-xs font-semibold text-muted">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="py-1.5">{d}</div>)}</div>
      <div className="grid grid-cols-7">
        {Array.from({ length: 42 }, (_, i) => new Date(start.getTime() + i * DAY)).map((d) => {
          const list = entries.filter((e) => sameDay(e.at, d));
          return (
            <button key={ymd(d)} onClick={() => onDay(d)} className={`min-h-[92px] border-b border-r border-edge/60 p-1 text-left align-top hover:bg-sunken ${d.getMonth() !== cursor.getMonth() ? "opacity-45" : ""}`}>
              <div className={`mb-1 inline-grid h-6 w-6 place-items-center text-xs font-semibold ${sameDay(d, today) ? "bg-primary text-white" : ""}`}>{d.getDate()}</div>
              <div className="space-y-0.5">{list.slice(0, 3).map((e) => <div key={e.kind + e.key} className="pointer-events-none"><Chip e={e} compact /></div>)}{list.length > 3 && <div className="text-[11px] font-semibold text-muted">+{list.length - 3} more</div>}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AddEvent({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes"), enabled: open });
  const [f, setF] = useState({ title: "", type: "event", class_id: "", starts_at: isoLocalInput(new Date()), ends_at: "", description: "" });
  const t = useToast(); const qc = useQueryClient();
  const save = async () => {
    try {
      await api.post("/events", { ...f, class_id: f.class_id || null, starts_at: new Date(f.starts_at).toISOString(), ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null });
      t.ok("Event added."); onClose(); qc.invalidateQueries({ queryKey: ["calendar"] });
    } catch (e) { t.err(e); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add an event" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!f.title} onClick={save}>Add</button></>}>
      <div className="space-y-3">
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{["event", "exam", "holiday"].map((k) => <option key={k}>{k}</option>)}</select></Field>
          <Field label="For"><select className="input" value={f.class_id} onChange={(e) => setF({ ...f, class_id: e.target.value })}>{user?.role === "admin" && <option value="">Whole centre</option>}{user?.role !== "admin" && <option value="" disabled>Choose a class…</option>}{(classes.data ?? []).map((k: any) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
          <Field label="Starts"><input className="input" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
          <Field label="Ends (optional)"><input className="input" type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
        </div>
        <Field label="Details"><textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
