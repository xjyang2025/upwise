import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime } from "../../lib/format";
import { COLOUR_BG, COLOUR_SOFT, Chip, Empty, Icon, PageHeader, ProgressBar, Query, Section } from "../../components/ui";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const TOPIC_TONE: Record<string, [string, string]> = { done: ["Covered", "success"], catchup: ["Catch up", "warn"], current: ["Now", "primary"], upcoming: ["Coming up", "muted"], practise: ["Practise more", "info"] };

export function Courses() {
  const q = useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
  return (
    <div>
      <PageHeader title="My courses" sub="Your classes, where you are in each one, and what's coming next." />
      <Query q={q}>{(cs: any[]) => cs.length === 0 ? <Empty title="You're not in any classes yet" action={<Link to="/settings" className="btn btn-primary">Join with a class code</Link>} /> : (
        <div className="grid gap-4 md:grid-cols-2">{cs.map((c) => {
          const k = c.classes[0]; const topics = k?.topics ?? [];
          const covered = topics.filter((t: any) => t.state === "covered").length;
          const catchup = topics.filter((t: any) => t.student?.state === "catchup").length;
          return (
            <Link key={c.id} to={`/courses/${c.id}`} className="px-card overflow-hidden hover:brightness-[1.02]">
              <div className={`flex items-center gap-3 p-4 ${COLOUR_SOFT[c.colour] ?? "bg-sunken"}`}><span className={`grid h-12 w-12 place-items-center rounded-[10px] border-2 border-plum ${COLOUR_BG[c.colour] ?? "bg-primary"} text-white`}><Icon name={c.icon || "book"} size={24} /></span>
                <div className="min-w-0"><h3 className="truncate font-black">{c.name}</h3><p className="text-sm text-muted">{k ? `${k.teacher_name} · ${DAYS[k.day_of_week]}s ${k.start_time}` : c.subject}</p></div></div>
              <div className="p-4">
                <div className="mb-1 flex justify-between text-xs font-extrabold"><span>Course progress</span><span>{covered}/{topics.length} topics</span></div>
                <ProgressBar value={covered} max={Math.max(1, topics.length)} tone={c.colour} />
                {catchup > 0 && <p className="mt-2 text-sm font-bold text-warn">{catchup} topic{catchup > 1 ? "s" : ""} to catch up on</p>}
              </div>
            </Link>
          );
        })}</div>)}</Query>
    </div>
  );
}

export function CourseDetail() {
  const { id } = useParams();
  const q = useQuery({ queryKey: ["course", id], queryFn: () => api.get(`/courses/${id}`) });
  const lessons = useQuery({ queryKey: ["lessons", "upcoming"], queryFn: () => api.get(`/lessons?from=${encodeURIComponent(new Date().toISOString())}`) });
  const mats = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials") });
  return (
    <Query q={q}>{(c: any) => (
      <div className="space-y-4">
        <PageHeader back="/courses" title={c.name} sub={c.description} />
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Section title="Topics">
            <ol className="relative space-y-3 border-l-4 border-edge pl-5">{c.progress.map((t: any) => {
              const [label, tone] = TOPIC_TONE[t.student?.state ?? t.state] ?? ["", "muted"];
              const topicMats = (mats.data ?? []).filter((m: any) => m.topic_id === t.id);
              return (
                <li key={t.id} className="relative">
                  <span className={`absolute -left-[30px] top-1 h-4 w-4 rounded-full border-2 border-plum ${t.state === "covered" ? "bg-success" : t.state === "current" ? "bg-primary" : "bg-surface"}`} />
                  <div className="flex flex-wrap items-center gap-2"><b>{t.title}</b><Chip tone={tone}>{label}</Chip>{t.student?.mastery !== null && t.student?.mastery !== undefined && <span className="text-xs text-muted">Mastery {t.student.mastery}%</span>}</div>
                  <p className="text-xs text-muted">{t.taught}/{t.lessons} lessons taught</p>
                  {t.student?.reasons?.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm text-warn">{t.student.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>}
                  {topicMats.length > 0 && <div className="mt-1 flex flex-wrap gap-1.5">{topicMats.map((m: any) => <Link key={m.id} to={`/materials/${m.id}`} className="chip bg-sunken border border-edge hover:bg-primary-soft"><Icon name="file" size={12} /> {m.title}</Link>)}</div>}
                </li>
              );
            })}</ol>
          </Section>
          <div className="space-y-4">
            <Section title="Your class">{c.classes.map((k: any) => <div key={k.id} className="text-sm"><b>{k.name}</b><div className="text-muted">{k.teacher_name} · {DAYS[k.day_of_week]}s {k.start_time} · {k.duration_min} min{k.room ? ` · ${k.room}` : ""}</div></div>)}</Section>
            <Section title="How your grade is worked out"><ul className="text-sm space-y-1">{Object.entries(c.grading ?? {}).map(([k, v]) => <li key={k} className="flex justify-between capitalize"><span>{k}</span><b>{v as number}%</b></li>)}</ul></Section>
            <Section title="Upcoming lessons"><Query q={lessons}>{(ls: any[]) => {
              const up = ls.filter((l) => l.course_id === c.id && l.status !== "cancelled").slice(0, 5);
              return up.length ? <ul className="space-y-1.5 text-sm">{up.map((l) => <li key={l.id}><b>{l.title}</b><div className="text-muted">{fmtDateTime(l.starts_at)}</div></li>)}</ul> : <p className="text-sm text-muted">No upcoming lessons.</p>;
            }}</Query></Section>
          </div>
        </div>
      </div>
    )}</Query>
  );
}
