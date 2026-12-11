// Term fees: what's owed per enrolment and payment records. Upwise records payments; it does not take card payments.
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, money } from "../../lib/format";
import { Chip, Cols, Field, Modal, PageHeader, Query, Stat, useToast } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Fees() { const t = useT();
  const q = useQuery({ queryKey: ["fees"], queryFn: () => api.get("/admin/fees") });
  const [rec, setRec] = useState<any>(null); const [hist, setHist] = useState<any>(null); const [filter, setFilter] = useState("owing");
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="coin" tone="butter" title="Fees" sub="Record payments received. Upwise doesn't process card payments." />
      <Query q={q}>{(d: any) => {
        const cur = d.currency; const owing = d.rows.filter((r: any) => r.outstanding_cents > 0);
        const rows = filter === "owing" ? owing : d.rows;
        return (<>
          <Cols cols={{ xs: 1, sm: 3 }} className="shrink-0">
            <Stat label="Billed" value={money(d.rows.reduce((a: number, r: any) => a + r.fee_cents, 0), cur)} icon="coin" />
            <Stat label="Received" value={money(d.rows.reduce((a: number, r: any) => a + r.paid_cents, 0), cur)} icon="check" tone="success" />
            <Stat label="Outstanding" value={money(owing.reduce((a: number, r: any) => a + r.outstanding_cents, 0), cur)} sub={t(owing.length === 1 ? "{n} enrolment" : "{n} enrolments", { n: owing.length })} icon="alert" tone="warn" />
          </Cols>
          <div className="flex shrink-0 gap-2"><button className={`btn btn-sm ${filter === "owing" ? "btn-primary" : "btn-soft"}`} onClick={() => setFilter("owing")}>{t("Owing")}</button><button className={`btn btn-sm ${filter === "all" ? "btn-primary" : "btn-soft"}`} onClick={() => setFilter("all")}>{t("All")}</button></div>
          <div className="card fit-body overflow-auto"><table className="tbl"><thead><tr><th>{t("Student")}</th><th>{t("Class")}</th><th>{t("Fee")}</th><th>{t("Paid")}</th><th>{t("Outstanding")}</th><th /></tr></thead><tbody>
            {rows.map((r: any) => (
              <tr key={r.class_id + r.student_id}>
                <td className="font-semibold"><button className="link" onClick={() => setHist(r)}>{r.student_name}</button></td><td>{r.class_name}</td><td>{money(r.fee_cents, cur)}</td><td>{money(r.paid_cents, cur)}</td>
                <td>{r.outstanding_cents ? <Chip tone="warn">{money(r.outstanding_cents, cur)}</Chip> : <Chip tone="success">{t("Paid")}</Chip>}</td>
                <td><button className="btn btn-soft btn-sm" onClick={() => setRec(r)}>{t("Record payment")}</button></td>
              </tr>))}
            {!rows.length && <tr><td colSpan={6} className="py-6 text-center text-muted">{t("Nothing outstanding.")}</td></tr>}
          </tbody></table></div>
          {rec && <RecordModal r={rec} cur={cur} onClose={() => setRec(null)} />}
          {hist && <HistoryModal r={hist} cur={cur} onClose={() => setHist(null)} />}
        </>);
      }}</Query>
    </div>
  );
}

function RecordModal({ r, cur, onClose }: { r: any; cur: string; onClose: () => void }) { const t = useT();
  const [f, setF] = useState({ amount: r.outstanding_cents ? (r.outstanding_cents / 100).toFixed(2) : "", method: "transfer", paid_on: new Date().toISOString().slice(0, 10), note: "" });
  const toast = useToast(); const qc = useQueryClient();
  const go = async () => { try { await api.post("/admin/fees", { class_id: r.class_id, student_id: r.student_id, amount_cents: Math.round(Number(f.amount) * 100), method: f.method, paid_on: f.paid_on, note: f.note || null }); toast.ok("Payment recorded."); qc.invalidateQueries({ queryKey: ["fees"] }); onClose(); } catch (e) { toast.err(e); } };
  return (
    <Modal open onClose={onClose} title={`Payment · ${r.student_name}`} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!(Number(f.amount) > 0)} onClick={go}>{t("Record")}</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`Amount (${cur})`}><input className="input" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Method"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{["transfer", "paynow", "cash", "card", "other"].map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
        <Field label="Paid on"><input className="input" type="date" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></Field>
        <Field label="Note"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
      <p className="mt-2 text-xs text-muted">{r.class_name} · {t("outstanding {amount}", { amount: money(r.outstanding_cents, cur) })}</p>
    </Modal>
  );
}
function HistoryModal({ r, cur, onClose }: { r: any; cur: string; onClose: () => void }) { const t = useT();
  const q = useQuery({ queryKey: ["fees", r.student_id], queryFn: () => api.get(`/admin/fees/${r.student_id}`) });
  return <Modal open onClose={onClose} title={`Payments · ${r.student_name}`}><Query q={q}>{(ps: any[]) => !ps.length ? <p className="text-muted">{t("No payments recorded.")}</p> : <table className="tbl"><thead><tr><th>{t("Date")}</th><th>{t("Class")}</th><th>{t("Amount")}</th><th>{t("Method")}</th><th>{t("By")}</th></tr></thead><tbody>{ps.map((p) => <tr key={p.id}><td>{fmtDate(p.paid_on)}</td><td>{p.class_name}</td><td>{money(p.amount_cents, cur)}</td><td>{p.method}</td><td className="text-sm">{p.recorded_by_name}</td></tr>)}</tbody></table>}</Query></Modal>;
}
