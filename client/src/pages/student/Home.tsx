// Student home: how things stand, the week, what to do next, and a friend waiting to be fed.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dateLocale, dueLabel, fmtDate, fmtTime, pct, relTime } from "../../lib/format";
import { Chip, COLOUR_BG, Empty, Icon, IconTile, Query, Stat, TILE, Window } from "../../components/ui";
import { Cover } from "../../components/Scenery";
import { CourseCard } from "./Courses";
import { MOOD_ANIM, PetSprite } from "../../components/Pet";
import { Missions } from "../../components/Missions";
import { LessonSheet, MiniMonth, WeekBoard } from "../../components/CalendarKit";
import { useState } from "react";
import { useT } from "../../lib/i18n";

export default function StudentHome() { const t = useT();
  const { user } = useAuth(); const [sheet, setSheet] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/me/dashboard") });
  const h = new Date().getHours(), hi = h < 12 ? "Good morning, {name}" : h < 18 ? "Good afternoon, {name}" : "Good evening, {name}";
  return (
    <Query q={q}>{(d: any) => {
      const todo = d.due.filter((a: any) => !a.submitted), first = todo[0], next = d.next_lessons[0], pet = d.pet;
      const petLine = !pet ? "" : pet.paused ? t("{name} is on a break", { name: pet.name }) : pet.stage === "critical" ? t("{name} is in the clinic", { name: pet.name }) : pet.stage === "poorly" ? t("{name} feels poorly", { name: pet.name }) : pet.stage === "hungry" ? t("{name} is hungry", { name: pet.name }) : pet.fed_today ? t("{name} has eaten today", { name: pet.name }) : t("{name} is ready for dinner", { name: pet.name });
      return (
        <div className="flex flex-col gap-5">
          <Cover tour="home-hero" things={["plant_monstera", "armchair_sage", "plant_cactus"]} className={pet ? "[&_.cover-things]:lg:!right-[14.5rem]" : ""}>
            <div className="flex min-h-[10rem] items-end justify-between gap-3 pb-2 pl-5 pr-3 pt-5 sm:pl-7 sm:pr-7">
              <div className="min-w-0 flex-1 self-center pb-5 md:max-w-[26rem] lg:max-w-[30rem]" data-tour="page-header">
                <p className="text-sm font-semibold text-muted">{new Date().toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })}</p>
                <h1 className="h1 mt-0.5">{t(hi, { name: user?.name.split(" ")[0] ?? "" })}</h1>
                <div className="mt-3.5 flex flex-wrap gap-2">{first ? <Link to={`/homework/${first.id}`} className="btn btn-primary max-w-full"><Icon name="play" size={14} /><span className="truncate">{first.title}</span></Link> : <Link to="/activities" className="btn btn-primary"><Icon name="gamepad" size={15} />{t("Practise for five minutes")}</Link>}</div>
              </div>
              {pet && <Link to="/pet" className={`group flex w-[7.5rem] shrink-0 flex-col items-center gap-1.5 text-center sm:w-[11rem] care-${pet.paused ? "paused" : pet.stage}`} aria-label={petLine}>
                <span className={`rounded-xl px-2.5 py-1 text-[0.8125rem] font-bold leading-tight ${pet.needs_care && !pet.paused ? "bg-butter-soft text-butter-ink shadow-soft" : "bg-surface text-ink"}`}>{petLine}</span>
                <span className="care-pet block transition-transform group-hover:-translate-y-1"><PetSprite look={pet} anim={pet.paused || pet.stage === "critical" ? (pet.paused ? "sleeping" : "ill") : MOOD_ANIM[pet.mood] ?? "idle"} size={112} /></span></Link>}
            </div>
          </Cover>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <Stat label="Homework to do" value={todo.length} icon="pencil" tone="peach" to="/homework" sub={first ? dueLabel(first.due_at) : "All handed in"} />
            <Stat label="Next class" value={next ? fmtTime(next.starts_at) : "–"} icon="calendar" tone="sky" to="/calendar" sub={next ? `${fmtDate(next.starts_at, { weekday: "short", day: "numeric", month: "short" })} · ${next.course_name ?? next.class_name}` : "No upcoming lessons"} />
            <Stat label="Average mark" value={d.average === null ? "–" : `${d.average}%`} icon="chart" tone="sage" to="/grades" sub={d.grades[0] ? t("Latest: {title}", { title: d.grades[0].title }) : "No marks yet"} />
            <Stat label="Attendance" value={d.attendance.rate === null ? "–" : `${d.attendance.rate}%`} icon="check" tone="butter" to="/grades" sub={t("{n} of {total} lessons", { n: d.attendance.present + d.attendance.late, total: d.attendance.total })} />
          </div>
          {d.catchup?.length > 0 && <Link to="/journey" className="flex items-center gap-3 rounded-2xl bg-warn-soft px-5 py-3 text-warn-ink"><Icon name="alert" size={17} /><span className="min-w-0 flex-1 font-semibold">{t(d.catchup.length === 1 ? "1 topic to catch up on: {names}" : "{n} topics to catch up on: {names}", { n: d.catchup.length, names: d.catchup.map((c: any) => c.title).join(", ") })}</span><Icon name="arrow" size={15} /></Link>}
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <WeekBoard staff={false} tour="home-week" />
              <Window tour="home-due" title="Homework" icon="pencil" bar="peach-soft" bodyClass="px-2.5 pb-3" actions={<Link to="/homework" className="btn-quiet">{t("All homework")}</Link>}>
                {d.due.length === 0 ? <Empty title="You're all caught up" icon="check" compact /> : (
                  <ul className="rows">{d.due.map((a: any) => (
                    <li key={a.id}><Link to={`/homework/${a.id}`} className="row-item hover:bg-sunken"><IconTile name={a.kind === "essay" ? "pencil" : a.kind === "offline" ? "file" : "note"} tone={TILE[a.colour] ?? "primary"} size={42} />
                      <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{a.title}</span><span className="block text-sm text-muted">{a.course_name} · {a.kind === "essay" ? t("Writing") : a.kind === "offline" ? t("On paper") : t("Online")}</span></span>
                      {a.submitted ? <Chip tone="success">{t("Handed in")}</Chip> : <Chip tone={new Date(a.due_at).getTime() - Date.now() < 864e5 ? "danger" : "warn"}>{dueLabel(a.due_at)}</Chip>}</Link></li>))}</ul>)}
              </Window>
              <CoursesNow />
              <Window title="New marks" icon="chart" bar="sage-soft" bodyClass="px-2.5 pb-3" actions={<Link to="/grades" className="btn-quiet">{t("All grades")}</Link>}>
                {d.grades.length === 0 ? <p className="px-3 text-muted">{t("No marked work returned yet.")}</p> : <ul className="rows">{d.grades.slice(0, 4).map((g: any) => <li key={g.id}><Link to={`/homework/${g.assignment_id}`} className="row-item hover:bg-sunken"><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{g.title}</span><span className="text-sm text-muted">{relTime(g.released_at)}</span></span><span className="num text-2xl text-primary-ink">{pct(g.score, g.max_score)}%</span></Link></li>)}</ul>}
              </Window>
            </div>
            <div className="space-y-5">
              <MiniMonth staff={false} tour="home-classes">
                <p className="px-1 text-sm font-semibold text-muted">{t("Upcoming classes")}</p>
                {d.next_lessons.length === 0 ? <p className="px-1 py-1 text-sm text-muted">{t("No upcoming lessons")}</p> : <ul className="rows">{d.next_lessons.slice(0, 3).map((l: any) => (
                  <li key={l.id} className="flex items-center"><button onClick={() => setSheet(l.id)} className="row-item min-w-0 flex-1 !px-1.5 text-left"><i className={`h-10 w-1 shrink-0 rounded-full ${COLOUR_BG[l.colour] ?? "bg-primary"}`} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{l.class_name ?? l.title}</span><span className="block text-sm text-muted">{fmtDate(l.starts_at, { weekday: "short", day: "numeric", month: "short" })}, {fmtTime(l.starts_at)}{l.room ? ` · ${l.room}` : ""}</span></span></button>
                    {l.link_url && <a className="btn btn-soft btn-sm" href={l.link_url} target="_blank" rel="noopener noreferrer">{t("Join")}</a>}</li>))}</ul>}
              </MiniMonth>
              <Window title="Today's missions" icon="target" bar="butter-soft" bodyClass="px-4 pb-4"><Missions /></Window>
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

function CoursesNow() { const t = useT();
  const q = useQuery({ queryKey: ["courses"], queryFn: () => api.get<any[]>("/courses") });
  if (!q.data?.length) return null;
  return (
    <Window title="Your courses" icon="book" bar="lilac-soft" bodyClass="grid gap-3 px-3 pb-3 sm:grid-cols-2 xl:grid-cols-3" actions={<Link to="/courses" className="btn-quiet">{t("All courses")}</Link>}>
      {q.data.slice(0, 6).map((c) => <CourseCard key={c.id} c={c} small />)}
    </Window>
  );
}
