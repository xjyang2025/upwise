// The tutor's desk: what needs doing, the next lessons, and how each class is getting on.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dateLocale, fmtDate, fmtTime, relTime } from "../../lib/format";
import { Avatar, Chip, COLOUR_BG, Empty, Icon, IconTile, Query, Section, StatusChip, Window } from "../../components/ui";
import { Hint } from "../../components/Tour";
import { useT } from "../../lib/i18n";
import { srv } from "../../lib/server-text";

const QUEUE: Record<string, [string, string]> = { review: ["eye", "peach"], release: ["send", "sage"], missing: ["bell", "pink"], answer_key: ["answer", "butter"], activity: ["gamepad", "lilac"], attendance: ["users", "sky"], live_writing: ["edit", "lilac"], draft: ["alert", "butter"], reschedule: ["move", "butter"] };

function LessonRow({ l, showDay }: { l: any; showDay?: boolean }) { const t = useT();
  const past = l.ends_at && new Date(l.ends_at) < new Date(), now = !past && new Date(l.starts_at) <= new Date();
  return <Link to={`/teach/lessons/${l.id}`} className="row-item hover:bg-sunken">
    <span className="w-14 shrink-0"><span className="num block text-lg leading-tight">{fmtTime(l.starts_at)}</span>{showDay && <span className="block text-[0.8125rem] text-muted">{fmtDate(l.starts_at, { weekday: "short", day: "numeric" })}</span>}</span>
    <i className={`h-10 w-1 shrink-0 rounded-full ${COLOUR_BG[l.colour] ?? "bg-primary"}`} aria-hidden="true" />
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{l.class_name}</span><span className="block truncate text-sm text-muted">{[l.title, l.room].filter(Boolean).join(" · ")}</span></span>
    {now ? <Chip tone="success">{t("Now")}</Chip> : past && (l.attendance_recorded_at ? <Chip tone="success">{t("Register done")}</Chip> : <Chip tone="warn">{t("Take register")}</Chip>)}
  </Link>;
}

export default function TeachHome() { const t = useT();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["teach-dashboard"], queryFn: () => api.get("/teach/dashboard"), refetchInterval: 60_000 });
  const h = new Date().getHours(), hi = h < 12 ? "Good morning, {name}" : h < 18 ? "Good afternoon, {name}" : "Good evening, {name}";
  return (
    <Query q={q}>{(d: any) => {
      const queue = d.queue.reduce((a: number, w: any) => a + (w.count > 1 && w.kind !== "missing" ? w.count : 1), 0);
      const facts: [string, number, string][] = [["Students", d.totals.students, "/teach/students"], ["To mark", d.totals.to_mark, "/teach/assignments"], ["To send back", d.totals.to_release, "/teach/assignments"], ["Registers to take", d.totals.registers, "/calendar"]];
      return (
      <div className="flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4" data-tour="page-header">
          <div><p className="text-muted">{new Date().toLocaleDateString(dateLocale(), { weekday: "long", day: "numeric", month: "long" })}</p><h1 className="h1">{t(hi, { name: user?.name.split(" ")[0] ?? "" })}</h1>
            <p className="mt-1 text-[0.9375rem] text-muted">{d.today.length ? t(d.today.length === 1 ? "1 lesson today" : "{n} lessons today", { n: d.today.length }) : t("No lessons today")} · {queue ? t(queue === 1 ? "1 thing waiting for you" : "{n} things waiting for you", { n: queue }) : t("nothing waiting for you")}</p></div>
          <div className="flex flex-wrap gap-2" data-tour="t-quick">
            <Link to="/teach/assignments/new" className="btn btn-primary"><Icon name="plus" size={14} />{t("Set work")}</Link>
            <Link to="/teach/reports?new=1" className="btn btn-soft"><Icon name="file" size={14} />{t("Progress report")}</Link>
            <Link to="/teach/students?new=1" className="btn btn-soft"><Icon name="adduser" size={14} />{t("Add student")}</Link>
          </div>
        </header>
        <div className="panel !flex-row flex-wrap divide-line max-sm:!grid max-sm:grid-cols-2 sm:divide-x">{facts.map(([l, n, to]) => <Link key={l} to={to} className="flex flex-1 items-baseline gap-2.5 px-5 py-3.5 transition-colors hover:bg-sunken"><span className="num text-[1.625rem] leading-none">{n}</span><span className="text-sm text-muted">{t(l)}</span></Link>)}</div>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <div className="space-y-5">
            <Window tour="t-marking" title="Your work queue" bodyClass="px-2.5 pb-3" actions={d.queue.length > 1 && <span className="text-sm text-muted">{t("Most urgent first")}</span>}>
              {d.queue.length === 0 ? <Empty compact title="All clear" icon="check">{t("Nothing needs you right now.")}</Empty> : (
                <ul className="rows max-h-[26rem] overflow-y-auto">{d.queue.map((w: any, i: number) => { const [ic, tone] = QUEUE[w.kind] ?? ["flag", "sky"]; return (
                  <li key={i}><Link to={w.link} className="row-item group hover:bg-sunken"><IconTile name={ic} tone={tone} size={38} />
                    <span className="min-w-0 flex-1"><span className="block font-semibold leading-snug">{srv(w.title)}</span><span className="block text-sm text-muted">{srv(w.detail)}</span></span>
                    <span className="text-faint transition-transform group-hover:translate-x-0.5"><Icon name="arrow" size={15} /></span></Link></li>); })}</ul>)}
            </Window>
            <Section title="How your classes are doing" action={<Link to="/teach/insights" className="btn-quiet">{t("Insights")}</Link>}>
              {!d.classes.length ? <Empty compact title="No classes yet" icon="users" action={<Link className="btn btn-primary btn-sm" to="/teach/students?new=1">{t("Add a student")}</Link>} /> : <table className="tbl"><thead><tr><th className="!pl-0">{t("Class")}</th><th className="text-right">{t("Average")}</th><th className="text-right">{t("Attendance")}</th><th className="!pr-0 text-right">{t("Handed in")}</th></tr></thead><tbody>{d.classes.map((k: any) => (
                <tr key={k.id}><td className="!pl-0"><Link to={`/teach/classes/${k.id}`} className="flex items-center gap-2.5 font-semibold hover:underline"><i className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOUR_BG[k.colour] ?? "bg-primary"}`} /><span>{k.name}<span className="block text-sm font-normal text-muted">{t(k.students === 1 ? "1 student" : "{n} students", { n: k.students })}</span></span></Link></td>
                  {[k.average, k.attendance, k.handed_in].map((v, i) => <td key={i} className={`num text-right ${i === 2 ? "!pr-0" : ""} ${v !== null && v < 65 ? "text-danger-ink" : ""}`}>{v === null ? "–" : `${v}%`}</td>)}</tr>))}</tbody></table>}
            </Section>
          </div>
          <div className="space-y-5">
            <Window tour="t-today" title="Today's lessons" bodyClass="px-2.5 pb-3" actions={<Link to="/calendar" className="btn-quiet">{t("Calendar")}</Link>}>
              {d.today.length === 0 ? <p className="px-3 pb-1 text-muted">{t("No lessons today")}</p> : <ul className="rows">{d.today.map((l: any) => <li key={l.id}><LessonRow l={l} /></li>)}</ul>}
              {d.next_lessons.length > 0 && <><p className="mt-3 px-3 text-sm font-semibold text-muted">{t("Next")}</p><ul className="rows">{d.next_lessons.slice(0, 4).map((l: any) => <li key={l.id}><LessonRow l={l} showDay /></li>)}</ul></>}
            </Window>
            <Window title="Worth a check-in" bodyClass="px-2.5 pb-3">
              {!d.radar.length ? <p className="px-3 pb-1 text-muted">{t("No one is flagged right now.")}</p> : <ul className="rows">{d.radar.slice(0, 5).map((r: any) => <li key={r.student_id + r.class_id}><Link to={`/teach/students/${r.student_id}`} className="row-item hover:bg-sunken"><Avatar name={r.name} size={38} /><span className="min-w-0 flex-1"><span className="block font-semibold">{r.name}</span><span className="line-clamp-2 text-sm text-muted">{r.reasons.map(srv).join(" · ")}</span></span><Icon name="arrow" size={15} className="text-faint" /></Link></li>)}</ul>}
            </Window>
            <Window title="Just handed in" bodyClass="px-2.5 pb-3">
              {!d.recent_submissions.length ? <p className="px-3 pb-1 text-muted">{t("No recent hand-ins")}</p> : <ul className="rows">{d.recent_submissions.slice(0, 5).map((s: any) => <li key={s.id}><Link to={`/teach/submissions/${s.id}`} className="row-item hover:bg-sunken"><Avatar name={s.name} size={38} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{s.name}</span><span className="block truncate text-sm text-muted">{s.title}</span></span><span className="flex shrink-0 flex-col items-end gap-1"><StatusChip s={s.status} /><span className="text-[0.8125rem] text-muted">{relTime(s.submitted_at)}{s.is_late ? ` · ${t("Late")}` : ""}</span></span></Link></li>)}</ul>}
            </Window>
          </div>
        </div>
        {!d.ai.configured && <Hint id="teach-ai-off" title="AI features are off" icon="sparkle" tone="sky">{t("Marking, answer keys and activities all work without it. An AI key adds reading of messy handwriting, suggested marks for open answers and the teaching assistant.")}</Hint>}
      </div>); }}</Query>
  );
}
