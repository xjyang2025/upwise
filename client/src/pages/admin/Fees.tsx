// Fees. Monthly bills add up each student's classes for a month: lessons attended × the class's per-lesson fee,
// plus flat monthly fees, plus any discounts or extras. Term fees (one fee per enrolment) keep their own tab.
// Upwise records payments; it does not take card payments.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dateLocale, fmtDate, money } from "../../lib/format";
import { Chip, Cols, Empty, Field, Icon, Modal, PageHeader, Query, Stat, Tabs, useToast } from "../../components/ui";
import { tr, useT } from "../../lib/i18n";
import { PaymentsBoard } from "../teacher/Payments";

const METHODS = ["transfer", "paynow", "cash", "card", "other"];
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const thisMonth = () => today().slice(0, 7);
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const monthLabel = (m: string) => new Date(`${m}-01T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
const toCents = (v: string) => Math.round(Number(v) * 100);

export default function Fees() {
  const [tab, setTab] = useState<"monthly" | "term" | "students">("monthly");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="coin" tone="butter" title="Fees" sub="Monthly bills are worked out from the registers. Upwise records payments; it doesn't take card payments."
        actions={<Tabs tabs={[["monthly", "Monthly"], ["term", "Term fees"], ["students", "By student"]]} value={tab} onChange={setTab} />} />
      {tab === "monthly" ? <Monthly /> : tab === "term" ? <TermFees /> : <PaymentsBoard />}
    </div>
  );
}

// ───────────────────────── monthly bills
function Monthly() { const t = useT();
  const [month, setMonth] = useState(thisMonth());
  const [filter, setFilter] = useState<"owing" | "all">("all");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [method, setMethod] = useState(() => localStorage.getItem("upwise.fees.method") ?? "transfer");
  const q = useQuery({ queryKey: ["fees-monthly", month], queryFn: () => api.get(`/admin/fees/monthly/${month}`) });
  const qc = useQueryClient(); const toast = useToast();
  const pickMethod = (m: string) => { setMethod(m); localStorage.setItem("upwise.fees.method", m); };
  const markPaid = async (s: any, cur: string) => {
    try {
      await api.post(`/admin/fees/monthly/${month}/payments`, { student_id: s.student_id, amount_cents: s.outstanding_cents, method, paid_on: today(), note: null });
      toast.ok(tr("Recorded {amount} from {name}.", { amount: money(s.outstanding_cents, cur), name: s.student_name }));
      qc.invalidateQueries({ queryKey: ["fees-monthly", month] });
    } catch (e) { toast.err(e); }
  };
  return (
    <Query q={q}>{(d: any) => {
      const cur = d.currency; const all: any[] = d.students;
      const owing = all.filter((s) => s.outstanding_cents > 0);
      const unmarked = all.reduce((a, s) => a + s.unmarked, 0);
      const rows = (filter === "owing" ? owing : all).filter((s) => !search || s.student_name.toLowerCase().includes(search.toLowerCase()));
      const sel = all.find((s) => s.student_id === open);
      return (<>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <button className="btn btn-soft btn-sm btn-icon" onClick={() => setMonth(shiftMonth(month, -1))} aria-label={t("Previous month")}><Icon name="back" size={13} /></button>
            <span className="min-w-[9.5rem] text-center font-display text-lg font-semibold">{monthLabel(month)}</span>
            <button className="btn btn-soft btn-sm btn-icon" onClick={() => setMonth(shiftMonth(month, 1))} aria-label={t("Next month")}><Icon name="arrow" size={13} /></button>
            {month !== thisMonth() && <button className="btn btn-ghost btn-sm" onClick={() => setMonth(thisMonth())}>{t("This month")}</button>}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <input className="input !w-44 !py-1.5 text-sm" placeholder={t("Search students")} value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("Search students")} />
            <Tabs tabs={[["all", "All"], ["owing", "Owing"]]} value={filter} onChange={setFilter} />
          </div>
        </div>
        <Cols cols={{ xs: 1, sm: 3 }} g={2} className="shrink-0">
          <Stat label="Billed" value={money(all.reduce((a, s) => a + s.total_cents, 0), cur)} icon="coin" />
          <Stat label="Received" value={money(all.reduce((a, s) => a + s.paid_cents, 0), cur)} icon="check" tone="success" />
          <Stat label="Outstanding" value={money(owing.reduce((a, s) => a + s.outstanding_cents, 0), cur)} sub={t(owing.length === 1 ? "{n} student" : "{n} students", { n: owing.length })} icon="alert" tone="warn" />
        </Cols>
        {unmarked > 0 && <p className="flex shrink-0 items-center gap-2 rounded-2xl bg-warn-soft px-3 py-2 text-sm text-warn-ink"><Icon name="alert" size={14} />{t(unmarked === 1 ? "1 register hasn't been taken this month, so a bill may be missing a lesson." : "{n} registers haven't been taken this month, so some bills may be missing lessons.", { n: unmarked })}</p>}
        <div className="card overflow-auto">
          {!all.length ? <Empty icon="coin" title="No bills this month">{t("Bills appear here once students attend classes that charge per lesson or per month. Set how a class is charged under Courses & classes › Edit.")}</Empty> : (<>
            {/* Phones: one card per student. */}
            <ul className="divide-y divide-edge/60 sm:hidden">
              <li className="flex items-center justify-between gap-2 px-4 py-2 text-xs text-muted">{t("Paid by")}<select className="input !w-auto !py-0.5 !text-xs" value={method} onChange={(e) => pickMethod(e.target.value)}>{METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></li>
              {rows.map((s) => (
                <li key={s.student_id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-2"><button className="link text-left font-semibold" onClick={() => setOpen(s.student_id)}>{s.student_name}</button><span className="font-semibold">{money(s.total_cents, cur)}</span></div>
                  <div className="mt-0.5 text-xs text-muted">{s.lines.map((l: any) => l.mode === "lesson" ? `${l.class_name} ${l.quantity} × ${money(l.rate_cents, cur)}` : `${l.class_name} ${t("monthly")}`).join(" · ") || "—"}</div>
                  {s.unmarked > 0 && <div className="text-xs text-warn-ink">{t(s.unmarked === 1 ? "1 register not taken" : "{n} registers not taken", { n: s.unmarked })}</div>}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {s.outstanding_cents ? <Chip tone="warn">{t("Owes {amount}", { amount: money(s.outstanding_cents, cur) })}</Chip> : s.credit_cents ? <Chip tone="info">{t("In credit {amount}", { amount: money(s.credit_cents, cur) })}</Chip> : s.total_cents ? <Chip tone="success">{t("Paid")}</Chip> : <Chip tone="muted">{t("Nothing due")}</Chip>}
                    <span className="ml-auto flex gap-1">{s.outstanding_cents > 0 && <button className="btn btn-success btn-sm" onClick={() => markPaid(s, cur)}><Icon name="check" size={12} />{t("Mark paid")}</button>}<button className="btn btn-ghost btn-sm" onClick={() => setOpen(s.student_id)}>{t("Details")}</button></span>
                  </div>
                </li>))}
              {!rows.length && <li className="py-6 text-center text-muted">{t(filter === "owing" ? "Nothing outstanding." : "No students match.")}</li>}
            </ul>
            <table className="tbl hidden sm:table">
              <thead><tr><th>{t("Student")}</th><th className="hidden lg:table-cell">{t("This month")}</th><th className="text-right">{t("Total")}</th><th className="hidden text-right sm:table-cell">{t("Paid")}</th><th>{t("Status")}</th><th className="text-right">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium normal-case tracking-normal">{t("Paid by")}<select className="input !w-auto !py-0.5 !text-xs" value={method} onChange={(e) => pickMethod(e.target.value)}>{METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></label>
              </th></tr></thead>
              <tbody>{rows.map((s) => (
                <tr key={s.student_id}>
                  <td className="whitespace-nowrap"><button className="link text-left font-semibold" onClick={() => setOpen(s.student_id)}>{s.student_name}</button>
                    {s.unmarked > 0 && <div className="text-xs text-warn-ink">{t(s.unmarked === 1 ? "1 register not taken" : "{n} registers not taken", { n: s.unmarked })}</div>}</td>
                  <td className="hidden text-sm text-muted lg:table-cell">{s.lines.map((l: any) => l.mode === "lesson" ? `${l.class_name} ${l.quantity} × ${money(l.rate_cents, cur)}` : `${l.class_name} ${t("monthly")}`).join(" · ") || "—"}
                    {s.adjustments.length > 0 && <span> · {t(s.adjustments.length === 1 ? "1 adjustment" : "{n} adjustments", { n: s.adjustments.length })}</span>}</td>
                  <td className="text-right font-semibold">{money(s.total_cents, cur)}</td>
                  <td className="hidden text-right sm:table-cell">{money(s.paid_cents, cur)}</td>
                  <td>{s.outstanding_cents ? <Chip tone="warn">{t("Owes {amount}", { amount: money(s.outstanding_cents, cur) })}</Chip> : s.credit_cents ? <Chip tone="info">{t("In credit {amount}", { amount: money(s.credit_cents, cur) })}</Chip> : s.total_cents ? <Chip tone="success">{t("Paid")}</Chip> : <Chip tone="muted">{t("Nothing due")}</Chip>}</td>
                  <td className="whitespace-nowrap text-right">
                    {s.outstanding_cents > 0 && <button className="btn btn-success btn-sm" onClick={() => markPaid(s, cur)}><Icon name="check" size={12} />{t("Mark paid")}</button>}
                    <button className="btn btn-ghost btn-sm ml-1" onClick={() => setOpen(s.student_id)}>{t("Details")}</button>
                  </td>
                </tr>))}
                {!rows.length && <tr><td colSpan={6} className="py-6 text-center text-muted">{t(filter === "owing" ? "Nothing outstanding." : "No students match.")}</td></tr>}
              </tbody>
            </table></>)}
        </div>
        {sel && <Statement s={sel} month={month} cur={cur} defaultMethod={method} onClose={() => setOpen(null)} />}
      </>);
    }}</Query>
  );
}

/** One student's bill for the month: what it's made of, adjustments, payments, and forms to add either. */
function Statement({ s, month, cur, defaultMethod, onClose }: { s: any; month: string; cur: string; defaultMethod: string; onClose: () => void }) { const t = useT();
  const qc = useQueryClient(); const toast = useToast();
  const [pay, setPay] = useState({ amount: s.outstanding_cents ? (s.outstanding_cents / 100).toFixed(2) : "", method: defaultMethod, paid_on: today(), note: "" });
  const [adj, setAdj] = useState({ kind: "discount", amount: "", note: "" });
  const refresh = () => qc.invalidateQueries({ queryKey: ["fees-monthly", month] });
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.ok(ok); refresh(); } catch (e) { toast.err(e); } };
  const recordPay = () => act(() => api.post(`/admin/fees/monthly/${month}/payments`, { student_id: s.student_id, amount_cents: toCents(pay.amount), method: pay.method, paid_on: pay.paid_on, note: pay.note || null }), "Payment recorded.");
  const addAdj = () => act(async () => { await api.post(`/admin/fees/monthly/${month}/adjustments`, { student_id: s.student_id, amount_cents: (adj.kind === "discount" ? -1 : 1) * toCents(adj.amount), note: adj.note }); setAdj({ kind: "discount", amount: "", note: "" }); }, "Adjustment added.");
  const statementText = () => [
    tr("{month} fees for {name}", { month: monthLabel(month), name: s.student_name }),
    ...s.lines.map((l: any) => l.mode === "lesson" ? `${l.class_name}: ${tr(l.quantity === 1 ? "1 lesson" : "{n} lessons", { n: l.quantity })} × ${money(l.rate_cents, cur)} = ${money(l.amount_cents, cur)}` : `${l.class_name}: ${tr("monthly fee")} ${money(l.amount_cents, cur)}`),
    ...s.adjustments.map((a: any) => `${a.note}: ${a.amount_cents < 0 ? "−" : "+"}${money(Math.abs(a.amount_cents), cur)}`),
    `${tr("Total")} ${money(s.total_cents, cur)} · ${tr("Paid")} ${money(s.paid_cents, cur)} · ${s.credit_cents ? tr("In credit {amount}", { amount: money(s.credit_cents, cur) }) : `${tr("Due")} ${money(s.outstanding_cents, cur)}`}`,
  ].join("\n");
  const copy = async () => { try { await navigator.clipboard.writeText(statementText()); toast.ok("Statement copied. Paste it into a message to the family."); } catch { toast.err("Couldn't copy. Select the text and copy it instead."); } };
  return (
    <Modal open wide onClose={onClose} title={`${s.student_name} · ${monthLabel(month)}`} footer={<><button className="btn btn-soft" onClick={copy}><Icon name="copy" size={13} />{t("Copy statement")}</button><button className="btn btn-primary" onClick={onClose}>{t("Done")}</button></>}>
      <div className="space-y-4">
        <table className="tbl"><thead><tr><th>{t("Class")}</th><th>{t("Charged for")}</th><th className="text-right">{t("Amount")}</th></tr></thead><tbody>
          {s.lines.map((l: any) => <tr key={l.class_id}><td className="font-semibold">{l.class_name}</td>
            <td className="text-sm">{l.mode === "lesson" ? <>{t(l.quantity === 1 ? "1 lesson" : "{n} lessons", { n: l.quantity })} × {money(l.rate_cents, cur)}<div className="text-xs text-muted">{l.dates.map((x: string) => fmtDate(x, { day: "numeric", month: "short" })).join(", ")}</div></> : t("Monthly fee")}</td>
            <td className="text-right">{money(l.amount_cents, cur)}</td></tr>)}
          {s.adjustments.map((a: any) => <tr key={a.id}><td colSpan={2} className="text-sm">{a.note} <button className="btn-quiet ml-1 text-xs text-danger" onClick={() => act(() => api.del(`/admin/fees/adjustments/${a.id}`), "Adjustment removed.")}>{t("Remove")}</button></td><td className="text-right">{a.amount_cents < 0 ? "−" : "+"}{money(Math.abs(a.amount_cents), cur)}</td></tr>)}
          {!s.lines.length && !s.adjustments.length && <tr><td colSpan={3} className="text-sm text-muted">{t("No lessons charged this month yet.")}</td></tr>}
          <tr><td colSpan={2} className="font-semibold">{t("Total")}</td><td className="text-right font-semibold">{money(s.total_cents, cur)}</td></tr>
          <tr><td colSpan={2}>{t("Paid")}</td><td className="text-right">{money(s.paid_cents, cur)}</td></tr>
          <tr><td colSpan={2} className="font-semibold">{t(s.credit_cents ? "In credit" : "Still to pay")}</td><td className="text-right font-semibold">{money(s.credit_cents || s.outstanding_cents, cur)}</td></tr>
        </tbody></table>
        {s.unmarked > 0 && <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn-ink">{t(s.unmarked === 1 ? "1 lesson this month has no register yet. Once it's taken, the bill updates by itself." : "{n} lessons this month have no register yet. Once they're taken, the bill updates by itself.", { n: s.unmarked })}</p>}

        <div>
          <h3 className="mb-1.5 font-display font-extrabold">{t("Payments")}</h3>
          {!s.payments.length ? <p className="text-sm text-muted">{t("No payments recorded.")}</p> : <ul className="divide-y divide-edge/60 text-sm">{s.payments.map((p: any) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5"><span>{fmtDate(p.paid_on)} · {t(p.method)}{p.note ? ` · ${p.note}` : ""}</span>
              <span className="flex items-center gap-2 font-semibold">{money(p.amount_cents, cur)}<button className="btn-quiet text-xs font-normal text-danger" onClick={() => act(() => api.del(`/admin/fees/payments/${p.id}`), "Payment removed.")}>{t("Remove")}</button></span></li>))}</ul>}
          <div className="mt-2 grid gap-2 rounded-2xl bg-sunken/60 p-3 sm:grid-cols-[1fr_1fr_1fr_1.4fr_auto] sm:items-end">
            <Field label={t("Amount ({cur})", { cur })}><input className="input" type="number" min={0} step="0.01" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
            <Field label="Method"><select className="input" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
            <Field label="Paid on"><input className="input" type="date" value={pay.paid_on} onChange={(e) => setPay({ ...pay, paid_on: e.target.value })} /></Field>
            <Field label="Note"><input className="input" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} /></Field>
            <button className="btn btn-primary" disabled={!(Number(pay.amount) > 0)} onClick={recordPay}>{t("Record payment")}</button>
          </div>
        </div>

        <div>
          <h3 className="mb-1.5 font-display font-extrabold">{t("Discount or extra charge")}</h3>
          <div className="grid gap-2 rounded-2xl bg-sunken/60 p-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
            <Field label="Type"><select className="input" value={adj.kind} onChange={(e) => setAdj({ ...adj, kind: e.target.value })}><option value="discount">{t("Discount")}</option><option value="extra">{t("Extra charge")}</option></select></Field>
            <Field label={t("Amount ({cur})", { cur })}><input className="input" type="number" min={0} step="0.01" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} /></Field>
            <Field label="What it's for"><input className="input" placeholder={t("e.g. Sibling discount, workbook")} value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} /></Field>
            <button className="btn btn-soft" disabled={!(Number(adj.amount) > 0) || !adj.note.trim()} onClick={addAdj}>{t("Add")}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ───────────────────────── term fees (one fee per enrolment)
function TermFees() { const t = useT();
  const q = useQuery({ queryKey: ["fees"], queryFn: () => api.get("/admin/fees") });
  const [rec, setRec] = useState<any>(null); const [hist, setHist] = useState<any>(null); const [filter, setFilter] = useState<"owing" | "all">("owing");
  return (
    <Query q={q}>{(d: any) => {
      const cur = d.currency; const owing = d.rows.filter((r: any) => r.outstanding_cents > 0);
      const rows = filter === "owing" ? owing : d.rows;
      if (!d.rows.length) return <div className="card"><Empty icon="coin" title="No term fees">{t("Classes charged once per term appear here. Most classes are billed monthly instead.")}</Empty></div>;
      return (<>
        <Cols cols={{ xs: 1, sm: 3 }} g={2} className="shrink-0">
          <Stat label="Billed" value={money(d.rows.reduce((a: number, r: any) => a + r.fee_cents, 0), cur)} icon="coin" />
          <Stat label="Received" value={money(d.rows.reduce((a: number, r: any) => a + r.paid_cents, 0), cur)} icon="check" tone="success" />
          <Stat label="Outstanding" value={money(owing.reduce((a: number, r: any) => a + r.outstanding_cents, 0), cur)} sub={t(owing.length === 1 ? "{n} enrolment" : "{n} enrolments", { n: owing.length })} icon="alert" tone="warn" />
        </Cols>
        <div className="shrink-0"><Tabs tabs={[["owing", "Owing"], ["all", "All"]]} value={filter} onChange={setFilter} /></div>
        <div className="card overflow-auto"><table className="tbl"><thead><tr><th>{t("Student")}</th><th>{t("Class")}</th><th>{t("Fee")}</th><th>{t("Paid")}</th><th>{t("Outstanding")}</th><th /></tr></thead><tbody>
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
  );
}

function RecordModal({ r, cur, onClose }: { r: any; cur: string; onClose: () => void }) { const t = useT();
  const [f, setF] = useState({ amount: r.outstanding_cents ? (r.outstanding_cents / 100).toFixed(2) : "", method: "transfer", paid_on: today(), note: "" });
  const toast = useToast(); const qc = useQueryClient();
  const go = async () => { try { await api.post("/admin/fees", { class_id: r.class_id, student_id: r.student_id, amount_cents: toCents(f.amount), method: f.method, paid_on: f.paid_on, note: f.note || null }); toast.ok("Payment recorded."); qc.invalidateQueries({ queryKey: ["fees"] }); onClose(); } catch (e) { toast.err(e); } };
  return (
    <Modal open onClose={onClose} title={t("Payment · {name}", { name: r.student_name })} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!(Number(f.amount) > 0)} onClick={go}>{t("Record")}</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Amount ({cur})", { cur })}><input className="input" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Method"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m} value={m}>{t(m)}</option>)}</select></Field>
        <Field label="Paid on"><input className="input" type="date" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></Field>
        <Field label="Note"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
      <p className="mt-2 text-xs text-muted">{r.class_name} · {t("outstanding {amount}", { amount: money(r.outstanding_cents, cur) })}</p>
    </Modal>
  );
}
function HistoryModal({ r, cur, onClose }: { r: any; cur: string; onClose: () => void }) { const t = useT();
  const q = useQuery({ queryKey: ["fees", r.student_id], queryFn: () => api.get(`/admin/fees/${r.student_id}`) });
  return <Modal open onClose={onClose} title={t("Payments · {name}", { name: r.student_name })}><Query q={q}>{(ps: any[]) => !ps.length ? <p className="text-muted">{t("No payments recorded.")}</p> : <table className="tbl"><thead><tr><th>{t("Date")}</th><th>{t("For")}</th><th>{t("Amount")}</th><th>{t("Method")}</th><th>{t("By")}</th></tr></thead><tbody>{ps.map((p) => <tr key={p.id}><td>{fmtDate(p.paid_on)}</td><td>{p.class_name ?? (p.month ? monthLabel(p.month) : "—")}</td><td>{money(p.amount_cents, cur)}</td><td>{t(p.method)}</td><td className="text-sm">{p.recorded_by_name}</td></tr>)}</tbody></table>}</Query></Modal>;
}
