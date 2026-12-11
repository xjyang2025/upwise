// Weighted gradebook per class. Only released marks count towards the overall; unreleased work shows as "to mark".
import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { Cols, Empty, Icon, PageHeader, Query, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

const CELL: Record<string, string> = { missing: "bg-danger-soft text-danger", submitted: "bg-warn-soft", draft: "bg-sunken text-faint", not_due: "text-faint" };

export default function Gradebook() { const t = useT();
  const { classId } = useParams(); const nav = useNavigate();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const id = classId ?? classes.data?.[0]?.id;
  const q = useQuery({ queryKey: ["gradebook", id], queryFn: () => api.get(`/teach/gradebook/${id}`), enabled: !!id });
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="chart" tone="sage" title="Gradebook" sub="Overall marks are weighted by category and use released marks only."
        actions={<>
          <select className="input h-9 w-auto" aria-label={t("Class")} value={id ?? ""} onChange={(e) => nav(`/teach/gradebook/${e.target.value}`)}>{(classes.data ?? []).map((k: any) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
          {id && <a className="btn btn-soft btn-sm" href={`/api/teach/gradebook/${id}/export.csv`} download><Icon name="download" size={14} /> {t("CSV")}</a>}
        </>} />
      {classes.data && !classes.data.length ? <Empty title="No classes yet">{t("You'll see a gradebook once you have a class.")}</Empty> : id && <Query q={q}>{(g: any) => {
        const overall = g.rows.map((r: any) => r.overall).filter((x: any) => x !== null);
        const avg = overall.length ? Math.round(overall.reduce((x: number, y: number) => x + y, 0) / overall.length) : null;
        const toMark = g.rows.reduce((n: number, r: any) => n + Object.values(r.cells).filter((x: any) => x.status === "submitted").length, 0);
        const missing = g.rows.reduce((n: number, r: any) => n + Object.values(r.cells).filter((x: any) => x.status === "missing").length, 0);
        return (
        <div className="row row-fill row-stretch g-4">
          <div className="col-lg-4 col-xl-3"><Window title="Class summary" icon="chart" bar="butter-soft" fill bodyClass="p-3 space-y-3">
            <Cols cols={{ xs: 3, lg: 1, xl: 1 }} g={2}>
              <div className="h-full rounded-2xl bg-sage-soft p-3"><span className="block font-pixel text-3xl text-sage-ink">{avg === null ? "—" : `${avg}%`}</span><span className="text-xs font-semibold">{t("Class average")}</span></div>
              <div className="h-full rounded-2xl bg-warn-soft p-3"><span className="block font-pixel text-3xl text-warn-ink">{toMark}</span><span className="text-xs font-semibold">{t("Waiting to be marked")}</span></div>
              <div className="h-full rounded-2xl bg-danger-soft p-3"><span className="block font-pixel text-3xl text-danger-ink">{missing}</span><span className="text-xs font-semibold">{t("Missing hand-ins")}</span></div>
            </Cols>
            <div><p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">{t("Weights")}</p><div className="flex flex-wrap gap-2 text-sm">{Object.entries(g.weights).map(([k, v]) => <span key={k} className="pxc bg-sunken px-2 py-0.5 font-semibold capitalize">{k} {v as number}%</span>)}</div></div>
            <p className="text-xs text-muted">{t("Missing = past due with no hand-in. L = handed in late. Click a mark to open the hand-in.")}</p>
          </Window></div>
          <div className="col-lg-8 col-xl-9"><Window title={`${g.class.name} · marks`} icon="note" bar="sage-soft" fill bodyClass="p-0 !overflow-auto">
          {!g.columns.length ? <div className="p-4"><Empty title="No published work yet">{t("Published assignments for {name} will appear as columns.", { name: g.class.name })}</Empty></div> : (
              <table className="tbl min-w-max">
                <thead><tr><th className="sticky left-0 z-10 bg-surface">{t("Student")}</th><th>{t("Overall")}</th><th>{t("Attend.")}</th>
                  {g.columns.map((c: any) => <th key={c.id} className="max-w-[140px]"><Link to={`/teach/assignments/${c.id}`} className="link block truncate" title={c.title}>{c.title}</Link><span className="text-[11px] font-normal capitalize text-muted">{c.category} · {fmtDate(c.due_at)}</span></th>)}</tr></thead>
                <tbody>{g.rows.map((r: any) => (
                  <tr key={r.id}>
                    <td className="sticky left-0 bg-surface font-semibold"><Link className="link" to={`/teach/students/${r.id}`}>{r.name}</Link></td>
                    <td className={`font-semibold ${r.overall !== null && r.overall < 50 ? "text-danger" : ""}`}>{r.overall !== null ? `${r.overall}%` : "—"}</td>
                    <td className={r.attendance !== null && r.attendance < 80 ? "font-semibold text-warn" : ""}>{r.attendance !== null ? `${r.attendance}%` : "—"}</td>
                    {g.columns.map((c: any) => {
                      const x = r.cells[c.id];
                      const body = x.status === "released" ? `${x.score}/${x.max}` : x.status === "submitted" ? "To mark" : x.status === "missing" ? "Missing" : x.status === "draft" ? "Started" : "–";
                      return <td key={c.id} className={`text-center text-sm ${CELL[x.status] ?? ""}`}>{x.submission_id ? <Link to={`/teach/submissions/${x.submission_id}`} className="hover:underline">{body}</Link> : body}{x.late && <span className="ml-1 text-[10px] font-semibold text-warn" title={t("Late")}>L</span>}</td>;
                    })}
                  </tr>))}</tbody>
              </table>)}
          </Window></div>
        </div>);
      }}</Query>}
    </div>
  );
}
