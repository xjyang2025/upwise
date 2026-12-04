// Weighted gradebook per class. Only released marks count towards the overall; unreleased work shows as "to mark".
import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { Empty, Icon, PageHeader, Query, Section } from "../../components/ui";

const CELL: Record<string, string> = { missing: "bg-danger-soft text-danger", submitted: "bg-warn-soft", draft: "bg-sunken text-faint", not_due: "text-faint" };

export default function Gradebook() {
  const { classId } = useParams(); const nav = useNavigate();
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const id = classId ?? classes.data?.[0]?.id;
  const q = useQuery({ queryKey: ["gradebook", id], queryFn: () => api.get(`/teach/gradebook/${id}`), enabled: !!id });
  return (
    <div className="space-y-4">
      <PageHeader icon="chart" tone="sage" title="Gradebook" sub="Overall marks are weighted by category and use released marks only."
        actions={<>
          <select className="input h-9 w-auto" aria-label="Class" value={id ?? ""} onChange={(e) => nav(`/teach/gradebook/${e.target.value}`)}>{(classes.data ?? []).map((k: any) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
          {id && <a className="btn btn-soft btn-sm" href={`/api/teach/gradebook/${id}/export.csv`} download><Icon name="download" size={14} /> CSV</a>}
        </>} />
      {classes.data && !classes.data.length ? <Empty title="No classes yet">You'll see a gradebook once you have a class.</Empty> : id && <Query q={q}>{(g: any) => (
        <>
          <Section title="Weights" icon="chart" tone="butter"><div className="flex flex-wrap gap-2 text-sm">{Object.entries(g.weights).map(([k, v]) => <span key={k} className="pxc bg-sunken px-2 py-0.5 font-semibold capitalize">{k} {v as number}%</span>)}</div></Section>
          {!g.columns.length ? <Empty title="No published work yet">Published assignments for {g.class.name} will appear as columns.</Empty> : (
            <div className="card overflow-x-auto">
              <table className="tbl min-w-max">
                <thead><tr><th className="sticky left-0 z-10 bg-surface">Student</th><th>Overall</th><th>Attend.</th>
                  {g.columns.map((c: any) => <th key={c.id} className="max-w-[140px]"><Link to={`/teach/assignments/${c.id}`} className="link block truncate" title={c.title}>{c.title}</Link><span className="text-[11px] font-normal capitalize text-muted">{c.category} · {fmtDate(c.due_at)}</span></th>)}</tr></thead>
                <tbody>{g.rows.map((r: any) => (
                  <tr key={r.id}>
                    <td className="sticky left-0 bg-surface font-semibold"><Link className="link" to={`/teach/students/${r.id}`}>{r.name}</Link></td>
                    <td className={`font-semibold ${r.overall !== null && r.overall < 50 ? "text-danger" : ""}`}>{r.overall !== null ? `${r.overall}%` : "—"}</td>
                    <td className={r.attendance !== null && r.attendance < 80 ? "font-semibold text-warn" : ""}>{r.attendance !== null ? `${r.attendance}%` : "—"}</td>
                    {g.columns.map((c: any) => {
                      const x = r.cells[c.id];
                      const body = x.status === "released" ? `${x.score}/${x.max}` : x.status === "submitted" ? "To mark" : x.status === "missing" ? "Missing" : x.status === "draft" ? "Started" : "–";
                      return <td key={c.id} className={`text-center text-sm ${CELL[x.status] ?? ""}`}>{x.submission_id ? <Link to={`/teach/submissions/${x.submission_id}`} className="hover:underline">{body}</Link> : body}{x.late && <span className="ml-1 text-[10px] font-semibold text-warn" title="Late">L</span>}</td>;
                    })}
                  </tr>))}</tbody>
              </table>
            </div>)}
          <p className="text-xs text-muted">Missing = past due with no hand-in. L = handed in late.</p>
        </>
      )}</Query>}
    </div>
  );
}
