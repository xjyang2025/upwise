import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { fmtTime, relTime } from "../../lib/format";
import { COLOUR_BG, Chip, Empty, Icon, Owl, PageHeader, Query, Section, StatusChip } from "../../components/ui";

const QUEUE_ICON: Record<string, string> = { review: "eye", release: "rocket", missing: "bell", answer_key: "note", activity: "puzzle", attendance: "users", writing: "edit" };

export default function TeachHome() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["teach-dashboard"], queryFn: () => api.get("/teach/dashboard"), refetchInterval: 60_000 });
  return (
    <Query q={q}>{(d: any) => (
      <div className="space-y-4">
        <PageHeader title={`Hello, ${user?.name.split(" ")[0]}`} sub={new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}
          actions={<><Link to="/teach/assignments/new" className="btn btn-primary"><Icon name="plus" size={14} /> Set work</Link><Link to="/teach/materials" className="btn btn-soft"><Icon name="upload" size={14} /> Upload material</Link></>} />
        {!d.ai.configured && <div className="card flex items-start gap-3 bg-info-soft p-3 text-sm"><Icon name="sparkle" size={18} /><div><b>AI features are off.</b> Marking, answer-key reading and activity generation all work with the built-in engines; an AI key adds reading of messy handwriting, open-ended marking suggestions and the teaching assistant. {d.ai.reason}</div></div>}
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <Section title="Your work queue" action={<span className="text-xs font-bold text-muted">Most urgent first</span>}>
            {d.queue.length === 0 ? <div className="flex items-center gap-3 py-4"><Owl pose="happy" size={64} /><p className="font-bold">All clear — nothing needs you right now.</p></div> : (
              <ul className="space-y-2">{d.queue.map((w: any, i: number) => (
                <li key={i}><Link to={w.link} className="flex items-center gap-3 rounded-[8px] border-2 border-edge p-3 hover:bg-sunken">
                  <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[8px] ${w.priority >= 3 ? "bg-danger-soft" : w.priority === 2 ? "bg-warn-soft" : "bg-info-soft"}`}><Icon name={QUEUE_ICON[w.kind] ?? "flag"} size={18} /></span>
                  <span className="min-w-0 flex-1"><span className="block font-extrabold">{w.title}</span><span className="block text-xs text-muted">{w.detail}</span></span>
                  {w.count > 1 && <span className="chip bg-primary text-white">{w.count}</span>}<Icon name="arrow" size={14} />
                </Link></li>))}</ul>)}
          </Section>
          <Section title="Today's lessons" action={<Link to="/calendar" className="link text-sm">Calendar</Link>}>
            {d.today.length === 0 ? <p className="text-sm text-muted">No lessons today.</p> : <ul className="space-y-2">{d.today.map((l: any) => (
              <li key={l.id}><Link to={`/teach/lessons/${l.id}`} className="flex items-center gap-3 rounded-[8px] p-2 hover:bg-sunken"><span className={`w-1.5 self-stretch rounded-full ${COLOUR_BG[l.colour] ?? "bg-primary"}`} /><span className="flex-1"><b className="block">{fmtTime(l.starts_at)} · {l.title}</b><span className="text-xs text-muted">{l.class_name}{l.room ? ` · ${l.room}` : ""}</span></span>{l.attendance_recorded_at ? <Chip tone="success">Register done</Chip> : <Chip tone="warn">Take register</Chip>}</Link></li>))}</ul>}
          </Section>
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <Section title="Catch-up radar" className="lg:col-span-2">
            <p className="mb-2 text-sm text-muted">Students who missed lessons or are behind on a topic. Each reason comes from attendance and released marks.</p>
            {d.radar.length === 0 ? <p className="text-sm text-muted">No one is flagged right now.</p> : (
              <ul className="grid gap-2 sm:grid-cols-2">{d.radar.map((r: any) => (
                <li key={r.student_id + r.class_id}><Link to={`/teach/students/${r.student_id}`} className="block rounded-[8px] border-2 border-warn/60 bg-warn-soft p-2 hover:brightness-95"><b>{r.name}</b> <span className="text-xs text-muted">· {r.class_name}</span><ul className="mt-1 list-disc pl-5 text-xs">{r.reasons.map((x: string) => <li key={x}>{x}</li>)}</ul></Link></li>))}</ul>)}
          </Section>
          <Section title="Your classes">
            <ul className="space-y-2">{d.classes.map((k: any) => <li key={k.id}><Link to={`/teach/classes/${k.id}`} className="flex items-center gap-2 rounded-[8px] p-2 hover:bg-sunken"><i className={`h-3 w-3 rounded-full ${COLOUR_BG[k.colour] ?? "bg-primary"}`} /><span className="flex-1 font-bold">{k.name}</span><span className="text-xs text-muted">{k.students} students</span></Link></li>)}</ul>
          </Section>
        </div>
        <Section title="Recent hand-ins">
          {d.recent_submissions.length === 0 ? <Empty title="No recent hand-ins" /> : (
            <table className="tbl"><thead><tr><th>Student</th><th>Work</th><th>When</th><th>Status</th><th /></tr></thead><tbody>
              {d.recent_submissions.map((s: any) => <tr key={s.id}><td className="font-bold">{s.name}</td><td>{s.title}</td><td className="whitespace-nowrap">{relTime(s.submitted_at)}{s.is_late ? <Chip tone="warn" className="ml-1">Late</Chip> : null}{s.auto_submitted ? <Chip tone="info" className="ml-1">Auto</Chip> : null}</td><td><StatusChip s={s.status} /></td><td><Link className="link" to={`/teach/submissions/${s.id}`}>Open</Link></td></tr>)}
            </tbody></table>)}
        </Section>
      </div>
    )}</Query>
  );
}
