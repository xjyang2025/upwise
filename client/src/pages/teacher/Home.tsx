// The tutor's desk: what needs doing, the next lessons, and how each class is getting on.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dateLocale, fmtDate, fmtTime, relTime } from "../../lib/format";
import { Avatar, Chip, COLOUR_BG, COLOUR_SOFT, Empty, Icon, IconTile, ProgressBar, Query, Stat, StatusChip, TILE, Window } from "../../components/ui";
import { Donut, TrendChart } from "../../components/Charts";
import { MiniMonth, WeekBoard } from "../../components/CalendarKit";
import { Hint } from "../../components/Tour";
import { useT } from "../../lib/i18n";
import { srv } from "../../lib/server-text";
import { Flow, Wide } from "../../components/Flow";

const QUEUE: Record<string, [string, string]> = { review: ["eye", "peach"], release: ["send", "sage"], missing: ["bell", "pink"], answer_key: ["answer", "butter"], activity: ["gamepad", "lilac"], attendance: ["users", "sky"], live_writing: ["edit", "lilac"], draft: ["alert", "butter"], reschedule: ["move", "butter"] };

function LessonRow({ l, showDay }: { l: any; showDay?: boolean }) { const t = useT();
  const off = l.status === "cancelled"; // still listed, so the day makes sense, but there is no register to take
  const past = l.ends_at && new Date(l.ends_at) < new Date(), now = !past && new Date(l.starts_at) <= new Date();
  return <Link to={`/teach/lessons/${l.id}`} className="row-item !px-1.5">
    <span className="w-14 shrink-0"><span className="num block text-lg leading-tight">{fmtTime(l.starts_at)}</span>{showDay && <span className="block text-[0.8125rem] text-muted">{fmtDate(l.starts_at, { weekday: "short", day: "numeric" })}</span>}</span>
    <i className={`h-10 w-1 shrink-0 rounded-full ${COLOUR_BG[l.colour] ?? "bg-primary"}`} aria-hidden="true" />
    <span className="min-w-0 flex-1"><span className={`block truncate font-semibold ${off ? "text-muted line-through" : ""}`}>{l.class_name}</span><span className="block truncate text-sm text-muted">{[l.title, l.room].filter(Boolean).join(" · ")}</span></span>
    {off ? <Chip tone="danger">{t("Cancelled")}</Chip> : now ? <Chip tone="success">{t("Now")}</Chip> : past && (l.attendance_recorded_at ? <Chip tone="success">{t("Register done")}</Chip> : <Chip tone="warn">{t("Take register")}</Chip>)}
  </Link>;
}

/** One class: who is in it and the three numbers that say how it is going. */
function ClassCard({ k }: { k: any }) { const t = useT(); const tone = TILE[k.colour] ?? "primary";
  return <Link to={`/teach/classes/${k.id}`} className="card lift flex flex-col overflow-hidden">
    <span className={`course-cover block px-4 pb-2.5 pt-3 ${COLOUR_SOFT[tone]} text-${tone}-ink`}><b className="relative z-[1] block truncate font-display font-extrabold leading-tight">{k.name}</b><span className="relative z-[1] block truncate text-[0.8125rem]">{t(k.students === 1 ? "1 student" : "{n} students", { n: k.students })}</span></span>
    <span className="grid grid-cols-3 gap-2 px-4 py-3">{([["Average", k.average], ["Attendance", k.attendance], ["Handed in", k.handed_in]] as [string, number | null][]).map(([l, v]) => <span key={l} className="min-w-0"><b className={`num block text-lg leading-tight ${v !== null && v < 65 ? "text-danger-ink" : ""}`}>{v === null ? "–" : `${v}%`}</b><span className="mb-1.5 block truncate text-[0.8125rem] text-muted">{t(l)}</span><ProgressBar value={v ?? 0} tone={tone} label={l} /></span>)}</span>
  </Link>;
}

export default function TeachHome() { const t = useT();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["teach-dashboard"], queryFn: () => api.get("/teach/dashboard"), refetchInterval: 60_000 });
  const h = new Date().getHours(), hi = h < 12 ? "Good morning, {name}" : h < 18 ? "Good afternoon, {name}" : "Good evening, {name}";
  return (
    <Query q={q}>{(d: any) => {
      const queue = d.queue.reduce((a: number, w: any) => a + (w.count > 1 && w.kind !== "missing" ? w.count : 1), 0);
      const onToday = d.today.filter((l: any) => l.status !== "cancelled").length;
      return (
      <div className="flex flex-col gap-4">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4" data-tour="page-header">
          <div><p className="text-muted">{new Date().toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })}</p><h1 className="h1">{t(hi, { name: user?.name.split(" ")[0] ?? "" })}</h1>
            <p className="mt-1 text-[0.9375rem] text-muted">{onToday ? t(onToday === 1 ? "1 lesson today" : "{n} lessons today", { n: onToday }) : t("No lessons today")} · {queue ? t(queue === 1 ? "1 thing waiting for you" : "{n} things waiting for you", { n: queue }) : t("nothing waiting for you")}</p></div>
          <div className="flex flex-wrap gap-2" data-tour="t-quick">
            <Link to="/teach/assignments/new" className="btn btn-primary"><Icon name="plus" size={14} />{t("Set work")}</Link>
            <Link to="/teach/reports?new=1" className="btn btn-soft"><Icon name="file" size={14} />{t("Progress report")}</Link>
            <Link to="/teach/students?new=1" className="btn btn-soft"><Icon name="adduser" size={14} />{t("Add student")}</Link>
          </div>
        </header>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <Stat label="Students" value={d.totals.students} icon="users" tone="sky" to="/teach/students" sub={t(d.classes.length === 1 ? "in 1 class" : "in {n} classes", { n: d.classes.length })} />
          <Stat label="To mark" value={d.totals.to_mark} icon="eye" tone="peach" to="/teach/assignments" sub={d.totals.to_mark ? "Waiting for your decision" : "All marked"} />
          <Stat label="To send back" value={d.totals.to_release} icon="send" tone="sage" to="/teach/assignments" sub={d.totals.to_release ? "Marked, not sent yet" : "All sent"} />
          <Stat label="Registers to take" value={d.totals.registers} icon="clipboard" tone="butter" to="/calendar" sub={d.totals.registers ? "Lessons already taught" : "Up to date"} />
        </div>
        <Flow>
          <Wide always><WeekBoard staff /></Wide>
          <MiniMonth staff tour="t-today">
              <p className="px-1 text-sm font-semibold text-muted">{t("Today's lessons")}</p>
              {d.today.length === 0 ? <p className="px-1 py-1 text-sm text-muted">{t("No lessons today")}</p> : <ul className="rows">{d.today.map((l: any) => <li key={l.id}><LessonRow l={l} /></li>)}</ul>}
              {d.next_lessons.length > 0 && <><p className="mt-2 px-1 text-sm font-semibold text-muted">{t("Coming up")}</p><ul className="rows">{d.next_lessons.slice(0, 3).map((l: any) => <li key={l.id}><LessonRow l={l} showDay /></li>)}</ul></>}
            </MiniMonth>
          <Wide><Window tour="t-marking" title="Your work queue" icon="clipboard" bar="peach-soft" bodyClass="px-2.5 pb-3" actions={d.queue.length > 1 && <span className="px-2 text-sm">{t("Most urgent first")}</span>}>
              {d.queue.length === 0 ? <Empty compact title="All clear" icon="check">{t("Nothing needs you right now.")}</Empty> : (
                <ul className="rows max-h-[18.5rem] overflow-y-auto">{d.queue.map((w: any, i: number) => { const [ic, tone] = QUEUE[w.kind] ?? ["flag", "sky"]; return (
                  <li key={i}><Link to={w.link} className="row-item group"><IconTile name={ic} tone={tone} size={38} />
                    <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{srv(w.title)}</span><span className="block text-sm text-muted">{srv(w.detail)}</span></span>
                    <span className="text-faint transition-transform group-hover:translate-x-0.5"><Icon name="arrow" size={15} /></span></Link></li>); })}</ul>)}
            </Window></Wide>
          <Window title="Worth a check-in" icon="heart" bar="pink-soft" bodyClass="px-2.5 pb-3">
              {!d.radar.length ? <p className="px-3 pb-1 text-muted">{t("No one is flagged right now.")}</p> : <ul className="rows">{d.radar.slice(0, 3).map((r: any) => <li key={r.student_id + r.class_id}><Link to={`/teach/students/${r.student_id}`} className="row-item"><Avatar name={r.name} size={38} /><span className="min-w-0 flex-1"><span className="block font-semibold">{r.name}</span><span className="line-clamp-2 text-sm text-muted">{r.reasons.map(srv).join(" · ")}</span></span><Icon name="arrow" size={15} className="text-faint" /></Link></li>)}</ul>}
            </Window>
          <Wide><Window title="Your classes" icon="school" bar="lilac-soft" bodyClass="grid gap-3 px-3 pb-3 grid-cols-[repeat(auto-fit,minmax(min(100%,16.5rem),1fr))]" actions={<Link to="/teach/classes" className="btn-quiet">{t("All classes")}</Link>}>
              {!d.classes.length ? <div className="col-span-full"><Empty compact title="No classes yet" icon="users" action={<Link className="btn btn-primary btn-sm" to="/teach/students?new=1">{t("Add a student")}</Link>} /></div> : d.classes.map((k: any) => <ClassCard key={k.id} k={k} />)}
            </Window></Wide>
          <Window title="Just handed in" icon="inbox" bar="sky-soft" bodyClass="px-2.5 pb-3">
              {!d.recent_submissions.length ? <p className="px-3 pb-1 text-muted">{t("No recent hand-ins")}</p> : <ul className="rows">{d.recent_submissions.slice(0, 3).map((s: any) => <li key={s.id}><Link to={`/teach/submissions/${s.id}`} className="row-item"><Avatar name={s.name} size={38} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.name}</span><span className="block truncate text-sm text-muted">{s.title}</span></span><span className="flex shrink-0 flex-col items-end gap-1"><StatusChip s={s.status} /><span className="text-[0.8125rem] text-muted">{relTime(s.submitted_at)}{s.is_late ? ` · ${t("Late")}` : ""}</span></span></Link></li>)}</ul>}
            </Window>
          <Window title="Average mark by week" icon="trend" bar="sage-soft" bodyClass="px-4 pb-3" actions={<Link to="/teach/insights" className="btn-quiet">{t("Insights")}</Link>}>
              {d.trend.length < 2 ? <p className="text-muted">{t("The line starts once you've sent marks back in two different weeks.")}</p> : <TrendChart height={190} label={t("Average mark by week")} points={d.trend.map((w: any) => ({ label: t("Week of {date}", { date: fmtDate(w.week, { day: "numeric", month: "short" }) }), note: fmtDate(w.week, { day: "numeric", month: "short" }), value: w.average, detail: t(w.count === 1 ? "1 piece sent back" : "{n} pieces sent back", { n: w.count }) }))} />}
            </Window>
          <Window title="Attendance, last 30 days" icon="users" bar="butter-soft" bodyClass="px-4 pb-4">
              {d.attendance.total === 0 ? <p className="text-muted">{t("No registers taken yet.")}</p> : <Donut label={t("Attendance, last 30 days")} centre={`${d.attendance.rate}%`} note="attended" parts={[{ label: "Present", value: d.attendance.present, tone: "sage" }, { label: "Late", value: d.attendance.late, tone: "butter" }, { label: "Absent", value: d.attendance.absent, tone: "danger" }, { label: "Excused", value: d.attendance.excused, tone: "edge-strong" }]} />}
            </Window>
        </Flow>
        {!d.ai.configured && <Hint id="teach-ai-off" title="AI features are off" icon="sparkle" tone="sky">{t("Marking, answer keys and activities all work without it. An AI key adds reading of messy handwriting, suggested marks for open answers and the teaching assistant.")}</Hint>}
      </div>); }}</Query>
  );
}
