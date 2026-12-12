// Staff view of one student: only classes this teacher teaches are shown.
import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, relTime } from "../../lib/format";
import { Chip, Cols, PageHeader, ProgressBar, Query, Section, Stat, StatusChip } from "../../components/ui";
import { useT } from "../../lib/i18n";

const STATE: Record<string, [string, string]> = { done: ["Done", "success"], catchup: ["Catch up", "danger"], practise: ["Practise", "warn"], current: ["Learning now", "info"], upcoming: ["Coming up", "muted"] };

export default function StudentProfile() { const t = useT();
  const { id } = useParams();
  const q = useQuery({ queryKey: ["t-student", id], queryFn: () => api.get(`/teach/students/${id}`) });
  return <Query q={q}>{(s: any) => (
    <div className="space-y-4">
      <PageHeader icon="star" tone="peach" back="/teach/classes" title={s.name} sub={<span>{s.year_level ?? t("Student")} · {t("joined {when}", { when: fmtDate(s.created_at) })}{s.status !== "active" && <Chip tone="warn">{t(s.status)}</Chip>}</span>}
        actions={<Link className="btn btn-soft btn-sm" to={`/messages?to=${s.id}`}>{t("Message")}</Link>} />
      <Cols cols={{ xs: 1, sm: 4 }}>
        <Stat label="Level" value={s.stats.level} icon="star" />
        <Stat label="Learning streak" value={t(s.stats.streak === 1 ? "{n} day" : "{n} days", { n: s.stats.streak ?? 0 })} icon="flame" tone="warn" />
        <Stat label="Mistakes mastered" value={`${s.mistakes?.mastered ?? 0}/${s.mistakes?.total ?? 0}`} icon="check" tone="success" />
        <Stat label="Guardian" value={s.guardian_name ?? "—"} sub={s.guardian_email ?? undefined} icon="users" tone="lilac" />
      </Cols>
      {s.classes.map((k: any) => (
        <Section key={k.id} title={`${k.name} · ${k.course_name}`} action={<span className="text-sm font-semibold">{t("Attendance")} {k.attendance.rate ?? "—"}{k.attendance.rate !== null && "%"} <span className="font-normal text-muted">{t("({absent} absent, {late} late)", { absent: k.attendance.absent, late: k.attendance.late })}</span></span>}>
          <ul className="divide-y divide-edge/60">{k.topics.map((tp: any) => {
            const [l, tone] = STATE[tp.student.state];
            return (
              <li key={tp.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="min-w-[160px] flex-1 font-semibold">{tp.title}</span>
                <Chip tone={tone}>{t(l)}</Chip>
                <span className="w-36">{tp.student.mastery !== null ? <ProgressBar value={tp.student.mastery} label={`${tp.student.mastery}%`} /> : <span className="text-xs text-muted">{t("No scores yet")}</span>}</span>
                {tp.student.reasons.length > 0 && <span className="w-full text-xs text-muted">{tp.student.reasons.join(" · ")}</span>}
              </li>);
          })}</ul>
        </Section>
      ))}
      <div className="row row-stretch g-4">
        <div className="col-lg-6"><Section title="Recent work" icon="note" tone="peach">{!s.submissions.length ? <p className="text-muted">{t("Nothing handed in yet.")}</p> : (
          <ul className="divide-y divide-edge/60">{s.submissions.map((x: any) => <li key={x.id} className="flex items-center gap-2 py-2"><Link className="link min-w-0 flex-1 truncate" to={`/teach/submissions/${x.id}`}>{x.title}</Link>{x.is_late ? <Chip tone="warn">{t("Late")}</Chip> : null}<StatusChip s={x.status} /><span className="w-16 text-right font-semibold">{x.score !== null && x.status === "released" ? `${x.score}/${x.max_score}` : ""}</span></li>)}</ul>)}
        </Section></div>
        <div className="col-lg-6"><Section title="Practice activities" icon="puzzle" tone="lilac">{!s.activity.length ? <p className="text-muted">{t("No activities played yet.")}</p> : (
          <ul className="divide-y divide-edge/60">{s.activity.map((a: any, i: number) => <li key={i} className="flex justify-between py-2"><span>{a.title}</span><span className="text-sm"><b>{a.score}/{a.max_score}</b> <span className="text-muted">{relTime(a.finished_at)}</span></span></li>)}</ul>)}
        </Section></div>
      </div>
    </div>
  )}</Query>;
}
