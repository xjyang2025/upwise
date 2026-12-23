import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime } from "../../lib/format";
import { Chip, COLOUR_BG, COLOUR_SOFT, Cols, Empty, Icon, PageHeader, ProgressBar, Query, TILE, Window } from "../../components/ui";
import { srv } from "../../lib/server-text";
import { useT } from "../../lib/i18n";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const TOPIC_TONE: Record<string, [string, string]> = { done: ["Covered", "success"], catchup: ["Catch up", "warn"], current: ["Now", "primary"], upcoming: ["Coming up", "muted"], practise: ["Practise more", "info"] };

export function Courses() { const t = useT();
  const q = useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
  return (
    <div>
      <PageHeader icon="book" tone="sage" title="My courses" sub="Your classes, where you are in each one, and what's coming next." />
      <Query q={q}>{(cs: any[]) => cs.length === 0 ? <Empty title="You're not in any classes yet" action={<Link to="/settings" className="btn btn-primary">{t("Join with a class code")}</Link>} /> : (
        <Cols cols={{ xs: 1, md: 2, xl: 3 }} g={4} tour="course-list">{cs.map((c) => {
          const k = c.classes[0]; const topics = k?.topics ?? [];
          const covered = topics.filter((tp: any) => tp.state === "covered").length;
          const catchup = topics.filter((tp: any) => tp.student?.state === "catchup").length;
          return (
            <Link key={c.id} to={`/courses/${c.id}`} className="card lift h-full overflow-hidden">
              <div className={`flex items-center gap-3 p-4 ${COLOUR_SOFT[TILE[c.colour] ?? "primary"] ?? "bg-sunken"}`} style={{ borderBottom: "2px solid rgb(var(--line))" }}><span className={`grid h-12 w-12 place-items-center pxc ${COLOUR_BG[c.colour] ?? "bg-primary"} text-white`} style={{ border: "1.5px solid rgb(var(--edge-strong) / .8)" }}><Icon name={c.icon || "book"} size={24} /></span>
                <div className="min-w-0"><h3 className="truncate font-display font-extrabold text-xl">{c.name}</h3><p className="text-sm text-muted">{k ? `${k.teacher_name} · ${t(`${DAYS[k.day_of_week]}s`)} ${k.start_time}` : c.subject}</p></div></div>
              <div className="p-4">
                <div className="mb-1 flex justify-between text-xs font-semibold"><span>{t("Course progress")}</span><span>{t("{n}/{total} topics", { n: covered, total: topics.length })}</span></div>
                <ProgressBar value={covered} max={Math.max(1, topics.length)} tone={c.colour} />
                {catchup > 0 && <p className="mt-2.5 inline-flex items-center gap-1.5 text-sm font-semibold text-warn-ink"><Icon name="alert" size={14} />{t(catchup > 1 ? "{n} topics to catch up on" : "{n} topic to catch up on", { n: catchup })}</p>}
              </div>
            </Link>
          );
        })}</Cols>)}</Query>
    </div>
  );
}

export function CourseDetail() { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["course", id], queryFn: () => api.get(`/courses/${id}`) });
  const lessons = useQuery({ queryKey: ["lessons", "upcoming"], queryFn: () => api.get(`/lessons?from=${encodeURIComponent(new Date().toISOString())}`) });
  const mats = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials") });
  return (
    <Query q={q}>{(c: any) => (
      <div className="flex flex-col gap-4">
        <PageHeader back="/courses" title={c.name} sub={c.description} icon={c.icon || "book"} tone={TILE[c.colour] ?? "sage"} />
        <div className="row row-stretch g-4">
          <div className="col-lg-7"><Window title="Topics" icon="map" bar="sage-soft" fill bodyClass="p-4"
            actions={<span className="font-sans text-xs text-muted">{t("{n}/{total} covered", { n: c.progress.filter((tp: any) => tp.state === "covered").length, total: c.progress.length })}</span>}>
            <ol className="relative space-y-4 pl-6" style={{ backgroundImage: "linear-gradient(rgb(var(--edge)) 0 6px, transparent 6px)", backgroundSize: "4px 10px", backgroundRepeat: "repeat-y", backgroundPosition: "6px 0" }}>{c.progress.map((tp: any) => {
              const [label, tone] = TOPIC_TONE[tp.student?.state ?? tp.state] ?? ["", "muted"];
              const topicMats = (mats.data ?? []).filter((m: any) => m.topic_id === tp.id);
              return (
                <li key={tp.id} className="relative">
                  <span className={`absolute -left-6 top-0.5 grid h-4 w-4 place-items-center pxc ${tp.state === "covered" ? "bg-success" : tp.state === "current" ? "bg-primary" : "bg-surface"}`} style={{ border: "1.5px solid rgb(var(--edge-strong) / .8)" }} />
                  <div className="flex flex-wrap items-center gap-2"><b>{tp.title}</b><Chip tone={tone}>{t(label)}</Chip>{tp.student?.mastery !== null && tp.student?.mastery !== undefined && <span className="text-xs text-muted">{t("Mastery {n}%", { n: tp.student.mastery })}</span>}</div>
                  <p className="text-xs text-muted">{t("{n}/{total} lessons taught", { n: tp.taught, total: tp.lessons })}</p>
                  {tp.student?.reasons?.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm text-warn-ink">{tp.student.reasons.map((r: string) => <li key={r}>{srv(r)}</li>)}</ul>}
                  {topicMats.length > 0 && <div className="mt-1 flex flex-wrap gap-1.5">{topicMats.map((m: any) => <Link key={m.id} to={`/materials/${m.id}`} className="chip bg-sky-soft text-sky-ink hover:bg-primary-soft"><Icon name="file" size={12} /> {m.title}</Link>)}</div>}
                </li>
              );
            })}</ol>
          </Window></div>
          <div className="col-lg-5"><div className="space-y-4 lg:overflow-y-auto lg:pr-1">
            <Window title="Your class" icon="users" bar="pink-soft">{c.classes.map((k: any) => <div key={k.id} className="text-sm"><b>{k.name}</b><div className="text-muted">{k.teacher_name} · {t(`${DAYS[k.day_of_week]}s`)} {k.start_time} · {t("{n} min", { n: k.duration_min })}{k.room ? ` · ${k.room}` : ""}</div></div>)}</Window>
            <Window title="How your grade is worked out" icon="chart" bar="lilac-soft"><ul className="text-sm space-y-1">{Object.entries(c.grading ?? {}).map(([k, v]) => <li key={k} className="flex justify-between capitalize"><span>{k}</span><b>{v as number}%</b></li>)}</ul></Window>
            <Window title="Upcoming lessons" icon="calendar" bar="sky-soft"><Query q={lessons}>{(ls: any[]) => {
              const up = ls.filter((l) => l.course_id === c.id && l.status !== "cancelled").slice(0, 5);
              return up.length ? <ul className="space-y-1.5 text-sm">{up.map((l) => <li key={l.id}><b>{l.title}</b><div className="text-muted">{fmtDateTime(l.starts_at)}</div></li>)}</ul> : <p className="text-sm text-muted">{t("No upcoming lessons.")}</p>;
            }}</Query></Window>
          </div></div>
        </div>

      </div>
    )}</Query>
  );
}
