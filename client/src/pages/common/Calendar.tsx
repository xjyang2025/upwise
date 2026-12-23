// Calendar for everyone: lessons, deadlines, events and (for students) the study plan, on cozy planner paper.
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dateLocale, isoLocalInput } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Field, Icon, Modal, PageHeader, Query, Tabs, useToast } from "../../components/ui";
import { addDays, Agenda, CozyCorner, DAY, lessonItem, MonthGrid, monthRange, sameDay, startOfDay, startOfWeek, WeekColumns, ymd, type CalItem } from "../../components/CalendarKit";
import { Toolbar } from "../admin/Timetable";

type View = "day" | "week" | "month";

export default function Calendar() {
  const { user } = useAuth(); const t = useT();
  const [view, setView] = useState<View>(() => (window.innerWidth < 700 ? "week" : "month"));
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [selected, setSelected] = useState<Date | null>(null);
  const range = useMemo<[Date, Date]>(() => {
    if (view === "day") return [cursor, addDays(cursor, 1)];
    if (view === "week") { const s = startOfWeek(cursor); return [s, addDays(s, 7)]; }
    return monthRange(cursor);
  }, [view, cursor]);
  const q = useQuery({ queryKey: ["calendar", ymd(range[0]), ymd(range[1])], queryFn: () => api.get(`/calendar${qs({ from: range[0].toISOString(), to: range[1].toISOString() })}`) });
  const staff = user?.role !== "student";
  const items: CalItem[] = useMemo(() => {
    const d: any = q.data; if (!d) return [];
    const out: CalItem[] = [];
    for (const l of d.lessons ?? []) out.push(lessonItem(l));
    for (const a of d.deadlines ?? []) out.push({ key: a.id, at: new Date(a.due_at), title: a.title, colour: a.colour, kind: "deadline", to: staff ? `/teach/assignments/${a.id}` : `/homework/${a.id}`, done: a.submitted });
    for (const e of d.events ?? []) out.push({ key: e.id, at: new Date(e.starts_at), end: e.ends_at ? new Date(e.ends_at) : undefined, title: e.title, sub: e.class_name ?? t(e.type ?? "Event"), colour: "warn", kind: "event" });
    for (const s of d.study ?? []) if (s.scheduled_at) out.push({ key: s.id, at: new Date(s.scheduled_at), end: new Date(new Date(s.scheduled_at).getTime() + (s.duration_min ?? 30) * 60000), title: s.title, sub: t("Study plan"), colour: "primary", kind: "study", to: "/planner", done: s.status === "done" });
    return out.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [q.data, staff, t]);
  const pick = (v: View) => { setView(v); setSelected(null); };
  const move = (n: number) => { setSelected(null); setCursor((c) => view === "month" ? new Date(c.getFullYear(), c.getMonth() + n, 1) : addDays(c, n * (view === "day" ? 1 : 7))); };
  const title = view === "month" ? cursor.toLocaleDateString(dateLocale(), { month: "long", year: "numeric" })
    : view === "week" ? `${range[0].toLocaleDateString(dateLocale(), { day: "numeric", month: "short" })} – ${new Date(range[1].getTime() - DAY).toLocaleDateString(dateLocale(), { day: "numeric", month: "short", year: "numeric" })}`
    : cursor.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" });
  const [sp, setSp] = useSearchParams(); const [adding, setAdding] = useState(staff && sp.get("new") === "1");
  const now = new Date();
  const agenda = selected ? items.filter((e) => sameDay(e.at, selected)) : items.filter((e) => e.at >= now || (e.end && e.end > now)).slice(0, 6);
  return (
    <div className="cal-fit space-y-4">
      <PageHeader icon="calendar" tone="sky" title="Calendar" sub="Lessons, deadlines, events and your study plan in one place." actions={staff && <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> {t("Add event")}</button>} />
      <Toolbar title={title} onPrev={() => move(-1)} onNext={() => move(1)} onToday={() => { setSelected(null); setCursor(startOfDay(new Date())); }}
        prevLabel={t("Previous")} nextLabel={t("Next")} todayLabel={t("Today")} tabs={<span data-tour="cal-views"><Tabs tabs={[["day", "Day"], ["week", "Week"], ["month", "Month"]]} value={view} onChange={pick} /></span>} />
      <div className="cal-body"><Query q={q}>{() => (
        <div className="cal-fill !grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[minmax(0,1fr)]">
          <div className="cal-fill min-w-0 gap-2">
            <div className="cal-grow">
            {view === "month" ? <MonthGrid cursor={cursor} items={items} selected={selected} onSelect={(d) => setSelected(selected && sameDay(selected, d) ? null : d)} />
              : <WeekColumns days={view === "day" ? [cursor] : Array.from({ length: 7 }, (_, i) => addDays(range[0], i))} items={items} emptyLabel="Nothing scheduled" />}
            </div>
            <div className="mt-2 flex shrink-0 flex-wrap gap-3 text-xs font-medium text-muted">
              <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 pxc bg-info" /> {t("Lesson (class colour)")}</span>
              <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 pxc border-2 border-danger" /> {t("Deadline")}</span>
              <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 pxc bg-warn" /> {t("Event")}</span>
              {!staff && <span className="flex items-center gap-1"><i className="inline-block h-3 w-3 pxc border border-primary bg-primary-soft" /> {t("Study plan")}</span>}
            </div>
          </div>
          <aside className="cal-aside space-y-4">
            <Agenda title={selected ? selected.toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" }) : "Coming up"} items={agenda}
              empty={selected ? "Nothing on this day." : "Nothing else in this view."}
              action={selected && <button className="link text-xs" onClick={() => setSelected(null)}>{t("Show coming up")}</button>} />
            <CozyCorner caption="Learn it. Level up." />
          </aside>
        </div>)}</Query></div>
      {staff && <AddEvent open={adding} onClose={() => { setAdding(false); if (sp.has("new")) setSp({}, { replace: true }); }} />}
    </div>
  );
}

function AddEvent({ open, onClose }: { open: boolean; onClose: () => void }) { const t = useT();
  const { user } = useAuth();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes"), enabled: open });
  const [f, setF] = useState({ title: "", type: "event", class_id: "", starts_at: isoLocalInput(new Date()), ends_at: "", description: "" });
  const toast = useToast(); const qc = useQueryClient();
  const save = async () => {
    try {
      await api.post("/events", { ...f, class_id: f.class_id || null, starts_at: new Date(f.starts_at).toISOString(), ends_at: f.ends_at ? new Date(f.ends_at).toISOString() : null });
      toast.ok("Event added."); onClose(); qc.invalidateQueries({ queryKey: ["calendar"] });
    } catch (e) { toast.err(e); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add an event" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!f.title.trim() || (user?.role !== "admin" && !f.class_id)} onClick={save}>{t("Add")}</button></>}>
      <div className="space-y-3">
        <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{["event", "exam", "holiday"].map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></Field>
          <Field label="For"><select className="input" value={f.class_id} onChange={(e) => setF({ ...f, class_id: e.target.value })}>{user?.role === "admin" && <option value="">{t("Whole centre")}</option>}{user?.role !== "admin" && <option value="" disabled>{t("Choose a class…")}</option>}{(classes.data ?? []).map((k: any) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></Field>
          <Field label="Starts"><input className="input" type="datetime-local" value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} /></Field>
          <Field label="Ends (optional)"><input className="input" type="datetime-local" value={f.ends_at} onChange={(e) => setF({ ...f, ends_at: e.target.value })} /></Field>
        </div>
        <Field label="Details"><textarea className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
