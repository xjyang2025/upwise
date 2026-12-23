import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, fmtDateTime, pct } from "../../lib/format";
import { Cols, Empty, Icon, PageHeader, ProgressBar, Query, Stat, StatusChip, Tabs, TILE, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Grades() { const t = useT();
  const [tab, setTab] = React.useState<"courses" | "work" | "attendance">("courses");
  const q = useQuery({ queryKey: ["grades"], queryFn: () => api.get("/me/grades") });
  const att = useQuery({ queryKey: ["my-attendance"], queryFn: () => api.get("/me/attendance") });
  return (
    <Query q={q}>{(g: any) => (
      <div className="flex flex-col gap-4">
        <PageHeader icon="chart" tone="pink" sticker="hundred" title="Grades & attendance" sub="Only marks your teacher has released appear here." />
        <Cols cols={{ xs: 1, sm: 3 }} className="shrink-0">
          <Stat label="Attendance" value={g.attendance.total ? `${g.attendance.rate}%` : "—"} icon="calendar" tone="sky" sub={t("{p} present · {l} late · {a} absent", { p: g.attendance.present, l: g.attendance.late, a: g.attendance.absent })} />
          <Stat label="Marked pieces" value={g.submissions.length} icon="check" tone="sage" />
          <Stat label="Courses with grades" value={g.courses.filter((c: any) => c.overall !== null).length} icon="chart" tone="lilac" />
        </Cols>
        <Window tour="grades-list" title={tab === "courses" ? "Course grades" : tab === "work" ? "Marked work" : "Attendance record"} icon={tab === "attendance" ? "calendar" : "chart"} bar="pink-soft" fill 
          bodyClass="p-3 sm:p-4" actions={<div className="font-sans"><Tabs tabs={[["courses", "Courses"], ["work", "Marked work"], ["attendance", "Attendance"]]} value={tab} onChange={setTab} /></div>}>
          {tab === "courses" && (g.courses.length === 0 ? <Empty title="No released grades yet" icon="chart">{t("When your teacher releases a mark, it appears here with your feedback.")}</Empty> : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{g.courses.map((c: any) => (
              <div key={c.course_id} className="rounded-2xl bg-sunken p-4">
                <div className="flex items-start justify-between gap-2"><h3 className="font-display text-[1.0625rem] font-semibold leading-tight">{c.name}</h3><span className={`icon-tile !h-8 !w-8 bg-${TILE[c.colour] ?? "primary"}-soft text-${TILE[c.colour] ?? "primary"}-ink`}><Icon name="book" size={15} /></span></div>
                <div className="mb-3 mt-1 flex items-end justify-between"><span className="num text-4xl">{c.overall ?? "—"}{c.overall !== null && "%"}</span><span className="text-xs text-muted">{t("weighted overall")}</span></div>
                <ul className="space-y-2 text-sm">{Object.entries(c.weights).map(([cat, w]) => (
                  <li key={cat}><div className="flex justify-between capitalize"><span>{t(cat)} <span className="text-muted">({w as number}%)</span></span><b>{c.by_category[cat] !== undefined ? `${c.by_category[cat]}%` : t("No marks yet")}</b></div>{c.by_category[cat] !== undefined && <ProgressBar value={c.by_category[cat]} tone={c.colour} />}</li>))}</ul>
                <p className="mt-2 text-xs text-muted">{t("Categories without marks yet are left out of the overall, not counted as zero.")}</p>
              </div>))}</div>
          ))}
          {tab === "work" && (g.submissions.length === 0 ? <Empty compact icon="check" title="Nothing released yet" /> : (
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Work")}</th><th>{t("Course")}</th><th>{t("Released")}</th><th className="text-right">{t("Mark")}</th></tr></thead><tbody>
              {g.submissions.map((s: any) => <tr key={s.id}><td><Link className="link" to={`/homework/${s.assignment_id}`}>{s.title}</Link></td><td>{s.course_name}</td><td>{fmtDate(s.released_at)}</td><td className="text-right font-semibold whitespace-nowrap">{s.score}/{s.max_score} ({pct(s.score, s.max_score)}%){s.penalty_pct ? <span className="text-xs text-danger"> {t("−{n}% late", { n: s.penalty_pct })}</span> : null}</td></tr>)}
            </tbody></table></div>))}
          {tab === "attendance" && <Query q={att}>{(a: any) => a.records.length === 0 ? <Empty compact icon="calendar" title="No attendance recorded yet" /> : (
            <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Lesson")}</th><th>{t("Class")}</th><th>{t("When")}</th><th>{t("Status")}</th></tr></thead><tbody>
              {a.records.map((r: any) => <tr key={r.id}><td>{r.title}</td><td>{r.class_name}</td><td>{fmtDateTime(r.starts_at)}</td><td><StatusChip s={r.status} />{r.note && <span className="ml-1 text-xs text-muted">{r.note}</span>}</td></tr>)}
            </tbody></table></div>)}</Query>}
        </Window>
      </div>
    )}</Query>
  );
}
