// Centre overview for administrators.
import { auditText } from "../../lib/audit-text";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { draftWarning, relTime } from "../../lib/format";
import { Chip, Cols, Icon, PageHeader, Query, Stat, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";


export default function AdminHome() { const t = useT();
  const q = useQuery({ queryKey: ["admin-overview"], queryFn: () => api.get("/admin/overview") });
  return <Query q={q}>{(o: any) => {
    const count = (role: string) => o.users.filter((u: any) => u.role === role && u.status === "active").reduce((a: number, u: any) => a + u.n, 0);
    const failed = o.jobs.find((j: any) => j.status === "failed")?.n ?? 0;
    return (
      <div className="flex flex-col gap-4">
        <div className="shrink-0">
        <PageHeader icon="school" tone="primary" title="Centre overview" sub="People, classes and activity across your centre."
          actions={<div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" data-tour="a-actions">
            <Link to="/admin/users" className="btn btn-primary"><Icon name="plus" size={14} />{t("Add people")}</Link>
            <Link to="/admin/courses" className="btn btn-soft"><Icon name="school" size={14} />{t("Courses")}</Link>
            <Link to="/admin/timetable" className="btn btn-soft"><Icon name="calendar" size={14} />{t("Timetable")}</Link>
            <Link to="/announcements" className="btn btn-soft"><Icon name="pin" size={14} />{t("Announce")}</Link>
            <Link to="/admin/try" className="btn btn-soft max-sm:col-span-2"><Icon name="eye" size={14} />{t("Try as tutor or student")}</Link>
          </div>} />
        </div>
        <Cols cols={{ xs: 2, md: 4 }} g={2} className="shrink-0" tour="a-stats">
          <Stat label="Students" value={count("student")} icon="users" />
          <Stat label="Teaching" value={o.teaching ?? count("teacher")} sub={o.teaching_admins ? `incl. ${o.teaching_admins} admin${o.teaching_admins > 1 ? "s" : ""} with classes` : "teacher accounts"} icon="school" tone="lilac" />
          <Stat label="Classes" value={o.classes} sub={t(o.courses === 1 ? "{n} course" : "{n} courses", { n: o.courses })} icon="book" tone="info" />
          <Stat label="Attendance (30 days)" value={o.attendance_rate !== null ? `${o.attendance_rate}%` : "—"} icon="check" tone="success" />
          <Stat label="Lessons this week" value={o.lessons_week} sub="Monday to Sunday" icon="calendar" tone="info" />
          <Stat label="Hand-ins this week" value={o.submissions_week} sub="Monday to Sunday" icon="inbox" />
          <Stat label="Awaiting teacher review" value={o.awaiting_review} sub={t("pieces of work")} icon="pencil" tone="warn" />
          <Stat label="Registers not taken" value={o.unrecorded_attendance} sub="last 14 days" icon="alert" tone={o.unrecorded_attendance ? "danger" : "success"} />
        </Cols>
        <div className="row row-stretch g-4">
          <div className="col-lg-5"><Window title="Services" icon="gear" bar="sage-soft" fill actions={<Link to="/admin/audit" className="btn-quiet !py-0.5 text-xs">{t("Details")}</Link>}>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center justify-between"><span>{t("AI provider")}</span>{o.ai.configured ? <Chip tone="success">{o.ai.provider} · {o.ai.model}</Chip> : <Chip tone="muted">{t("Off — local engines in use")}</Chip>}</li>
              <li className="flex items-center justify-between"><span>{t("Email (SMTP)")}</span>{o.email ? <Chip tone="success">{t("Configured")}</Chip> : <Chip tone="muted">{t("Not configured — emails are logged only")}</Chip>}</li>
              <li className="flex items-center justify-between"><span>{t("Background jobs")}</span>{failed ? <Link to="/admin/audit" title={t("See the error under System status")}><Chip tone="danger">{t("{n} failed this week", { n: failed })}</Chip></Link> : <Chip tone="success">{t("Healthy")}</Chip>}</li>
            </ul>
            {!o.ai.configured && <p className="mt-3 text-xs text-muted">{t(o.ai.reason)} {t("Handwriting reading, AI-suggested essay marks and the teaching assistant need a key; see README › AI features.")}</p>}
          </Window></div>
          <div className="col-lg-7"><Window title="Recent activity" icon="clock" bar="sky-soft" fill bodyClass="px-4 py-2" actions={<Link to="/admin/audit" className="btn-quiet !py-0.5 text-xs">{t("Audit log")}</Link>}>
            <ul className="divide-y divide-edge/60 text-sm">{!o.recent_audit.length && <li className="py-1.5 text-muted">{t("Nothing yet.")}</li>}{o.recent_audit.map((a: any, i: number) => <li key={i} className="flex justify-between gap-2 py-1.5"><span><b>{a.actor ?? t("System")}</b> {auditText(a.action)}</span><span className="text-muted">{relTime(a.created_at)}</span></li>)}</ul>
          </Window></div>

        </div>
        {o.stale_drafts?.length > 0 && <Window title="Drafts due soon" icon="alert" bar="peach-soft" bodyClass="px-4 py-2" className="shrink-0">
          <p className="pb-1 text-xs text-muted">{t("These have a due date but were never published, so students can't see them.")}</p>
          <ul className="divide-y divide-edge/60 text-sm">{o.stale_drafts.map((a: any) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <Link className="font-semibold hover:underline" to={`/teach/assignments/${a.id}`}>{a.title}</Link>
            <span className="flex items-center gap-2 text-muted">{a.owner}<Chip tone="danger">{draftWarning({ status: "draft", due_at: a.due_at })}</Chip></span></li>)}</ul>
        </Window>}
      </div>
    );
  }}</Query>;
}
