import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime, pct } from "../../lib/format";
import { Empty, PageHeader, ProgressBar, Query, Section, Stat, StatusChip, TILE } from "../../components/ui";

export default function Grades() {
  const q = useQuery({ queryKey: ["grades"], queryFn: () => api.get("/me/grades") });
  const att = useQuery({ queryKey: ["my-attendance"], queryFn: () => api.get("/me/attendance") });
  return (
    <Query q={q}>{(g: any) => (
      <div className="space-y-4">
        <PageHeader icon="chart" tone="pink" title="Grades & attendance" sub="Only marks your teacher has released appear here." />
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Attendance" value={g.attendance.total ? `${g.attendance.rate}%` : "—"} icon="calendar" tone="sky" sub={`${g.attendance.present} present · ${g.attendance.late} late · ${g.attendance.absent} absent`} />
          <Stat label="Marked pieces" value={g.submissions.length} icon="check" tone="sage" />
          <Stat label="Courses with grades" value={g.courses.filter((c: any) => c.overall !== null).length} icon="chart" tone="lilac" />
        </div>
        {g.courses.length === 0 ? <Empty title="No released grades yet" icon="chart" /> : (
          <div className="grid gap-3 md:grid-cols-2">{g.courses.map((c: any) => (
            <Section key={c.course_id} icon="book" tone={TILE[c.colour] ?? "primary"} title={c.name}>
              <div className="mb-3 flex items-end justify-between"><span className="font-pixel text-4xl">{c.overall ?? "—"}{c.overall !== null && "%"}</span><span className="text-xs text-muted">weighted overall</span></div>
              <ul className="space-y-2 text-sm">{Object.entries(c.weights).map(([cat, w]) => (
                <li key={cat}><div className="flex justify-between capitalize"><span>{cat} <span className="text-muted">({w as number}%)</span></span><b>{c.by_category[cat] !== undefined ? `${c.by_category[cat]}%` : "No marks yet"}</b></div>{c.by_category[cat] !== undefined && <ProgressBar value={c.by_category[cat]} tone={c.colour} />}</li>))}</ul>
              <p className="mt-2 text-xs text-muted">Categories without marks yet are left out of the overall, not counted as zero.</p>
            </Section>))}</div>
        )}
        <Section title="Marked work" icon="check" tone="sage">
          {g.submissions.length === 0 ? <p className="text-sm text-muted">Nothing released yet.</p> : (
            <table className="tbl"><thead><tr><th>Work</th><th>Course</th><th>Released</th><th className="text-right">Mark</th></tr></thead><tbody>
              {g.submissions.map((s: any) => <tr key={s.id}><td><Link className="link" to={`/homework/${s.assignment_id}`}>{s.title}</Link></td><td>{s.course_name}</td><td>{fmtDate(s.released_at)}</td><td className="text-right font-semibold whitespace-nowrap">{s.score}/{s.max_score} ({pct(s.score, s.max_score)}%){s.penalty_pct ? <span className="text-xs text-danger"> −{s.penalty_pct}% late</span> : null}</td></tr>)}
            </tbody></table>)}
        </Section>
        <Section title="Attendance record" icon="calendar" tone="sky"><Query q={att}>{(a: any) => a.records.length === 0 ? <p className="text-sm text-muted">No attendance recorded yet.</p> : (
          <table className="tbl"><thead><tr><th>Lesson</th><th>Class</th><th>When</th><th>Status</th></tr></thead><tbody>
            {a.records.map((r: any) => <tr key={r.id}><td>{r.title}</td><td>{r.class_name}</td><td>{fmtDateTime(r.starts_at)}</td><td><StatusChip s={r.status} />{r.note && <span className="ml-1 text-xs text-muted">{r.note}</span>}</td></tr>)}
          </tbody></table>)}</Query></Section>
      </div>
    )}</Query>
  );
}
