// Student home: what to do next, the week ahead, and a friend waiting to be fed.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dateLocale, dueLabel, fmtDate, fmtDateTime, fmtTime, pct, relTime } from "../../lib/format";
import { Chip, COLOUR_BG, Empty, Icon, IconTile, ProgressBar, Query, TILE, Window } from "../../components/ui";
import { Landscape, useScene } from "../../components/Grove";
import { MOOD_ANIM, PetSprite } from "../../components/Pet";
import { Missions } from "../../components/Missions";
import { LessonSheet } from "../../components/CalendarKit";
import { useState } from "react";
import { useT } from "../../lib/i18n";

export default function StudentHome() { const t = useT();
  const { user } = useAuth(); const { part, dark } = useScene(); const [sheet, setSheet] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/me/dashboard") });
  const h = new Date().getHours(), hi = h < 12 ? "Good morning, {name}" : h < 18 ? "Good afternoon, {name}" : "Good evening, {name}";
  return (
    <Query q={q}>{(d: any) => {
      const todo = d.due.filter((a: any) => !a.submitted), first = todo[0], next = d.next_lessons[0], pet = d.pet;
      const line = [todo.length ? t(todo.length === 1 ? "{n} piece of homework to do" : "{n} pieces of homework to do", { n: todo.length }) : t("No homework to do"), next ? t("next class {when}", { when: fmtDateTime(next.starts_at) }) : null].filter(Boolean).join(" · ");
      const petLine = !pet ? "" : pet.paused ? t("{name} is on a break", { name: pet.name }) : pet.stage === "critical" ? t("{name} is in the clinic", { name: pet.name }) : pet.stage === "poorly" ? t("{name} feels poorly", { name: pet.name }) : pet.stage === "hungry" ? t("{name} is hungry", { name: pet.name }) : pet.fed_today ? t("{name} has eaten today", { name: pet.name }) : t("{name} is ready for dinner", { name: pet.name });
      return (
        <div className="flex flex-col gap-5">
          <section className={`relative isolate overflow-hidden rounded-[1.5rem] ${dark ? "scene-dark" : ""}`} data-tour="home-hero">
            <Landscape part={part} className="absolute inset-0 -z-10 h-full w-full" />
            <div className="flex min-h-[15rem] flex-col items-stretch justify-between gap-1 p-5 sm:min-h-[17rem] sm:flex-row sm:items-end sm:gap-4 sm:p-8">
              <div className="scene-type min-w-0 max-w-xl sm:self-center" data-tour="page-header">
                <h1 className="font-display text-[1.875rem] font-extrabold leading-[1.1] sm:text-[2.5rem]">{t(hi, { name: user?.name.split(" ")[0] ?? "" })}</h1>
                <p className="mt-2 font-semibold">{line}</p>
                <div className="mt-5 flex flex-wrap gap-2">{first ? <Link to={`/homework/${first.id}`} className="btn btn-primary btn-lg max-w-full"><Icon name="play" size={15} /><span className="truncate">{first.title}</span></Link> : <Link to="/activities" className="btn btn-primary btn-lg"><Icon name="gamepad" size={16} />{t("Practise for five minutes")}</Link>}</div>
              </div>
              {pet && <Link to="/pet" className={`group relative flex shrink-0 items-end justify-end gap-2 text-center sm:block care-${pet.paused ? "paused" : pet.stage}`} aria-label={petLine}>
                <span className={`mb-6 inline-block rounded-xl sm:mb-1 px-3 py-1.5 text-sm font-bold shadow-soft ${pet.needs_care && !pet.paused ? "bg-butter-soft text-butter-ink" : "bg-surface text-ink"}`}>{petLine}</span>
                <span className="care-pet block transition-transform group-hover:-translate-y-1 max-sm:-mb-3"><PetSprite look={pet} anim={pet.paused || pet.stage === "critical" ? "sleeping" : MOOD_ANIM[pet.mood] ?? "idle"} size={132} /></span></Link>}
            </div>
          </section>
          <WeekStrip onLesson={setSheet} />
          {d.catchup?.length > 0 && <Link to="/journey" className="flex items-center gap-3 rounded-2xl bg-warn-soft px-5 py-3 text-warn-ink"><Icon name="alert" size={17} /><span className="min-w-0 flex-1 font-semibold">{t(d.catchup.length === 1 ? "1 topic to catch up on: {names}" : "{n} topics to catch up on: {names}", { n: d.catchup.length, names: d.catchup.map((c: any) => c.title).join(", ") })}</span><Icon name="arrow" size={15} /></Link>}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <Window tour="home-due" title="Homework" bar="peach-soft" bodyClass="px-2.5 pb-3" actions={<Link to="/homework" className="btn-quiet">{t("All homework")}</Link>}>
                {d.due.length === 0 ? <Empty title="You're all caught up" icon="check" compact /> : (
                  <ul className="rows">{d.due.map((a: any) => (
                    <li key={a.id}><Link to={`/homework/${a.id}`} className="row-item hover:bg-sunken"><IconTile name={a.kind === "essay" ? "pencil" : a.kind === "offline" ? "file" : "note"} tone={TILE[a.colour] ?? "primary"} size={42} />
                      <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{a.title}</span><span className="block text-sm text-muted">{a.course_name} · {a.kind === "essay" ? t("Writing") : a.kind === "offline" ? t("On paper") : t("Online")}</span></span>
                      {a.submitted ? <Chip tone="success">{t("Handed in")}</Chip> : <Chip tone={new Date(a.due_at).getTime() - Date.now() < 864e5 ? "danger" : "warn"}>{dueLabel(a.due_at)}</Chip>}</Link></li>))}</ul>)}
              </Window>
              <CoursesNow />
              <Window title="New marks" bar="sage-soft" bodyClass="px-2.5 pb-3" actions={<Link to="/grades" className="btn-quiet">{t("All grades")}</Link>}>
                {d.grades.length === 0 ? <p className="px-3 text-muted">{t("No marked work returned yet.")}</p> : <ul className="rows">{d.grades.slice(0, 4).map((g: any) => <li key={g.id}><Link to={`/homework/${g.assignment_id}`} className="row-item hover:bg-sunken"><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{g.title}</span><span className="text-sm text-muted">{relTime(g.released_at)}</span></span><span className="num text-2xl text-primary-ink">{pct(g.score, g.max_score)}%</span></Link></li>)}</ul>}
              </Window>
            </div>
            <div className="space-y-5">
              <Window title="Today's missions" bar="butter-soft" bodyClass="px-4 pb-4"><Missions /></Window>
              <Window tour="home-classes" title="Upcoming classes" bar="sky-soft" bodyClass="px-2.5 pb-3" actions={<Link to="/calendar" className="btn-quiet">{t("Calendar")}</Link>}>
                {d.next_lessons.length === 0 ? <Empty compact title="No upcoming lessons" icon="calendar" /> : <ul className="rows">{d.next_lessons.slice(0, 4).map((l: any) => (
                  <li key={l.id} className="flex items-center"><button onClick={() => setSheet(l.id)} className="row-item min-w-0 flex-1 text-left hover:bg-sunken"><i className={`h-10 w-1 shrink-0 rounded-full ${COLOUR_BG[l.colour] ?? "bg-primary"}`} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{l.class_name ?? l.title}</span><span className="block text-sm text-muted">{fmtDate(l.starts_at, { weekday: "short", day: "numeric", month: "short" })}, {fmtTime(l.starts_at)}{l.room ? ` · ${l.room}` : ""}</span></span></button>
                    {l.link_url && <a className="btn btn-soft btn-sm" href={l.link_url} target="_blank" rel="noopener noreferrer">{t("Join")}</a>}</li>))}</ul>}
              </Window>
              {d.announcements?.length > 0 && <section><div className="mb-3 flex items-center justify-between"><h2 className="h2">{t("Announcements")}</h2><Link to="/announcements" className="btn-quiet">{t("See all")}</Link></div>
                <div className="space-y-4">{d.announcements.slice(0, 2).map((a: any, i: number) => <Link to="/announcements" key={a.id} className={`note block ${i ? "bg-pink-soft" : "bg-butter-soft"}`}><b className="font-display">{a.title}</b><p className="line-clamp-3">{a.body}</p><p className="mt-1 text-sm text-muted">{a.author}{a.created_at ? ` · ${relTime(a.created_at)}` : ""}</p></Link>)}</div></section>}
            </div>
          </div>
          {sheet && <LessonSheet id={sheet} onClose={() => setSheet(null)} />}
        </div>
      );
    }}</Query>
  );
}

/** Seven days from today, with lessons and deadlines on them. */
function WeekStrip({ onLesson }: { onLesson: (id: string) => void }) { const t = useT();
  const start = new Date(); start.setHours(0, 0, 0, 0); const end = new Date(start); end.setDate(end.getDate() + 7);
  const q = useQuery({ queryKey: ["calendar", "strip", start.toISOString()], queryFn: () => api.get<any>(`/calendar${qs({ from: start.toISOString(), to: end.toISOString() })}`) });
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return d; }), on = (x: string, d: Date) => new Date(x).toDateString() === d.toDateString();
  return (
    <section aria-label={t("The next seven days")} className="no-scrollbar card grid auto-cols-[minmax(7.75rem,1fr)] grid-flow-col overflow-x-auto">{days.map((d, i) => { const ls = (q.data?.lessons ?? []).filter((l: any) => l.status !== "cancelled" && on(l.starts_at, d)), due = (q.data?.deadlines ?? []).filter((a: any) => on(a.due_at, d)); return (
      <div key={i} className={`min-h-[7rem] border-line p-3 [&:not(:last-child)]:border-r ${i === 0 ? "bg-primary-soft/60" : ""}`}>
        <p className="mb-1.5 flex items-baseline gap-1.5"><span className="num text-xl">{d.getDate()}</span><span className="text-sm text-muted">{i === 0 ? t("Today") : d.toLocaleDateString(dateLocale(), { weekday: "short" })}</span></p>
        <div className="space-y-1">{ls.map((l: any) => <button key={l.id} onClick={() => onLesson(l.id)} className="flex w-full items-center gap-1.5 rounded-lg text-left text-[0.8125rem] leading-tight hover:underline"><i className={`h-4 w-1 shrink-0 rounded-full ${COLOUR_BG[l.colour] ?? "bg-primary"}`} /><span className="min-w-0 truncate"><b className="num">{fmtTime(l.starts_at)}</b> {l.course_name?.replace(/^IGCSE /, "")}</span></button>)}
          {due.map((a: any) => <Link key={a.id} to={`/homework/${a.id}`} className={`flex items-center gap-1.5 text-[0.8125rem] leading-tight hover:underline ${a.submitted ? "text-muted line-through" : "text-danger-ink"}`}><Icon name={a.submitted ? "check" : "flag"} size={12} /><span className="truncate">{a.title}</span></Link>)}</div>
      </div>); })}</section>
  );
}

function CoursesNow() { const t = useT();
  const q = useQuery({ queryKey: ["courses"], queryFn: () => api.get<any[]>("/courses") });
  if (!q.data?.length) return null;
  return (
    <Window title="Your courses" bar="lilac-soft" bodyClass="grid gap-3 px-5 pb-5 sm:grid-cols-2" actions={<Link to="/courses" className="btn-quiet">{t("All courses")}</Link>}>
      {q.data.slice(0, 4).map((c) => { const tp = c.classes?.[0]?.topics ?? [], done = tp.filter((x: any) => x.state === "covered").length, now = tp.find((x: any) => x.state === "current") ?? tp.find((x: any) => x.state !== "covered"); return (
        <Link key={c.id} to={`/courses/${c.id}`} className="group rounded-2xl border border-line p-4 transition-colors hover:bg-sunken"><span className="flex items-center gap-2.5"><IconTile name={c.icon === "calc" ? "calculator" : c.icon} tone={TILE[c.colour] ?? "primary"} size={36} /><b className="min-w-0 leading-tight">{c.name}</b></span>
          <p className="mb-2 mt-3 truncate text-sm text-muted">{now ? t("Now: {title}", { title: now.title }) : t("{n} topics", { n: tp.length })}</p><ProgressBar value={done} max={Math.max(1, tp.length)} tone={c.colour} label="Topics covered" /></Link>); })}
    </Window>
  );
}
