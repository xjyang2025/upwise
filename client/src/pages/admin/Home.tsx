// Centre overview for administrators.
import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { relTime } from "../../lib/format";
import { Chip, Icon, PageHeader, Query, Section, Stat } from "../../components/ui";

export default function AdminHome() {
  const q = useQuery({ queryKey: ["admin-overview"], queryFn: () => api.get("/admin/overview") });
  return <Query q={q}>{(o: any) => {
    const count = (role: string) => o.users.filter((u: any) => u.role === role && u.status === "active").reduce((a: number, u: any) => a + u.n, 0);
    const failed = o.jobs.find((j: any) => j.status === "failed")?.n ?? 0;
    return (
      <div className="space-y-4">
        <PageHeader icon="school" tone="primary" title="Centre overview" sub="People, classes and activity across your centre."
          actions={<div className="flex flex-wrap gap-2" data-tour="a-actions">
            <Link to="/admin/users" className="btn btn-primary"><Icon name="plus" size={14} />Add people</Link>
            <Link to="/admin/courses" className="btn btn-soft"><Icon name="school" size={14} />Courses</Link>
            <Link to="/admin/timetable" className="btn btn-soft"><Icon name="calendar" size={14} />Timetable</Link>
            <Link to="/announcements" className="btn btn-soft"><Icon name="pin" size={14} />Announce</Link>
          </div>} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-tour="a-stats">
          <Stat label="Students" value={count("student")} icon="users" />
          <Stat label="Teachers" value={count("teacher")} icon="school" tone="lilac" />
          <Stat label="Classes" value={o.classes} sub={`${o.courses} courses`} icon="book" tone="info" />
          <Stat label="Attendance (30 days)" value={o.attendance_rate !== null ? `${o.attendance_rate}%` : "—"} icon="check" tone="success" />
          <Stat label="Lessons this week" value={o.lessons_week} icon="calendar" tone="info" />
          <Stat label="Hand-ins this week" value={o.submissions_week} icon="inbox" />
          <Stat label="Awaiting teacher review" value={o.awaiting_review} icon="pencil" tone="warn" />
          <Stat label="Registers not taken" value={o.unrecorded_attendance} sub="last 14 days" icon="alert" tone={o.unrecorded_attendance ? "danger" : "success"} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Services" icon="gear" tone="sage" action={<Link to="/admin/audit" className="link text-sm">Details</Link>}>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center justify-between"><span>AI provider</span>{o.ai.configured ? <Chip tone="success">{o.ai.provider} · {o.ai.model}</Chip> : <Chip tone="muted">Off — local engines in use</Chip>}</li>
              <li className="flex items-center justify-between"><span>Email (SMTP)</span>{o.email ? <Chip tone="success">Configured</Chip> : <Chip tone="muted">Not configured — emails are logged only</Chip>}</li>
              <li className="flex items-center justify-between"><span>Background jobs</span>{failed ? <Chip tone="danger">{failed} failed</Chip> : <Chip tone="success">Healthy</Chip>}</li>
            </ul>
            {!o.ai.configured && <p className="mt-3 text-xs text-muted">{o.ai.reason} Handwriting reading, AI-suggested essay marks and the teaching assistant need a key; see README › AI features.</p>}
          </Section>
          <Section title="Recent activity" icon="clock" tone="sky" action={<Link to="/admin/audit" className="link text-sm">Audit log</Link>}>
            <ul className="divide-y divide-edge/60 text-sm">{o.recent_audit.map((a: any, i: number) => <li key={i} className="flex justify-between gap-2 py-1.5"><span><b>{a.actor ?? "System"}</b> {a.action.replace(/[._]/g, " ")}</span><span className="text-muted">{relTime(a.created_at)}</span></li>)}</ul>
          </Section>
        </div>
      </div>
    );
  }}</Query>;
}
