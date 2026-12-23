// Centre reports: per-class attendance, marks and marking backlog, plus students with low attendance.
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Chip, PageHeader, ProgressBar, Query, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Reports() { const t = useT();
  const q = useQuery({ queryKey: ["admin-reports"], queryFn: () => api.get("/admin/reports") });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="chart" tone="lilac" title="Reports" sub="Averages use released marks only." />
      <Query q={q}>{(d: any) => (<div className="row row-stretch g-4">
        <div className="col-xl-9"><Window title="Classes" icon="users" bar="pink-soft" fill bodyClass="p-0 !overflow-auto" actions={<span className="font-sans text-xs text-muted">{t("{n} classes", { n: d.classes.length })}</span>}>
          <div><table className="tbl"><thead><tr><th className="w-[30%]">{t("Class")}</th><th>{t("Teacher")}</th><th>{t("Students")}</th><th className="w-28">{t("Attendance")}</th><th className="w-28">{t("Average mark")}</th><th>{t("Hand-ins")}</th><th className="whitespace-normal">{t("Awaiting release")}</th></tr></thead><tbody>
            {d.classes.map((k: any) => (
              <tr key={k.id}>
                <td className="font-semibold"><Link className="link" to={`/teach/gradebook/${k.id}`}>{k.name}</Link><span className="block text-xs font-normal text-muted">{k.course_name}</span></td>
                <td>{k.teacher_name ?? "—"}</td><td>{k.students}</td>
                <td>{k.attendance_rate !== null ? <ProgressBar value={k.attendance_rate} tone={k.attendance_rate < 80 ? "warn" : "success"} label={`${k.attendance_rate}%`} /> : "—"}<span className="text-xs">{k.attendance_rate !== null ? `${k.attendance_rate}%` : ""}</span></td>
                <td>{k.average !== null ? <ProgressBar value={k.average} label={`${k.average}%`} /> : "—"}<span className="text-xs">{k.average !== null ? `${k.average}%` : ""}</span></td>
                <td>{k.submissions}</td>
                <td>{k.awaiting_release ? <Chip tone="warn">{k.awaiting_release}</Chip> : "0"}</td>
              </tr>))}
          </tbody></table></div>
        </Window></div>
        <div className="col-xl-3"><Window title="Attendance below 80%" icon="alert" bar="peach-soft" fill bodyClass="px-4 py-2" actions={<span className="font-sans text-xs text-muted">{t("last 30 days")}</span>}>
          {!d.at_risk.length ? <p className="text-muted">{t("No students below 80% attendance.")}</p> : (
            <ul className="divide-y divide-edge/60">{d.at_risk.map((s: any) => <li key={s.id} className="flex items-center justify-between py-2"><Link className="link font-semibold" to={`/teach/students/${s.id}`}>{s.name}</Link><span className="text-sm"><b className="text-warn">{s.att.rate}%</b> · {t("{n} absent of {total}", { n: s.att.absent, total: s.att.total })}</span></li>)}</ul>)}
        </Window></div>
      </div>)}</Query>
    </div>
  );
}
