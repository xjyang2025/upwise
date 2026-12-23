// Payments: what each student owes and what has come in. Every student or class can pay per lesson, per month, per term
// or by an arrangement of the tutor's own. It keeps the record only; Upwise never takes money itself.
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dateLocale, fmtDate, money } from "../../lib/format";
import { tr, useT } from "../../lib/i18n";
import { Avatar, Chip, Confirm, Empty, Field, Icon, Modal, PageHeader, Query, SearchBox, Section, Stat, Tabs, useToast } from "../../components/ui";

type Mode = "lesson" | "month" | "term" | "custom";
const METHODS: Record<string, string> = { cash: "Cash", transfer: "Bank transfer", paynow: "PayNow", card: "Card", other: "Other" };
const MODES: [Mode, string, string][] = [["lesson", "Per lesson", "Each lesson they attend is added up for the month."], ["month", "Per month", "The same amount every month."], ["term", "Per semester", "One amount for the whole term or semester."], ["custom", "Our own arrangement", "Lesson packs, deposits or anything else. You add what is owed."]];
const PER: Record<Mode, string> = { lesson: "per lesson", month: "per month", term: "per semester", custom: "Own arrangement" };
const pad = (n: number) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const shift = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number), d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthName = (m: string) => new Date(`${m}-01T12:00:00`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric" });
const cents = (v: string) => Math.round(Number(v) * 100);
const monthly = (r: any) => r.mode === "lesson" || r.mode === "month";
const unset = (r: any) => r.mode !== "custom" && !r.fee_cents;
const keyOf = (r: any) => `${r.student_id}|${r.class_id}`;
const lastMethod = () => localStorage.getItem("upwise.pay.method") ?? "transfer";
function useRefresh() { const qc = useQueryClient(); return () => { for (const k of ["pay", "pay-history", "fees", "fees-monthly", "classes", "class"]) qc.invalidateQueries({ queryKey: [k] }); }; }

export default function Payments() {
  return <div className="space-y-4"><PageHeader title="Payments" sub="Record what each student pays, your way. Upwise keeps the record; it doesn't take money." /><PaymentsBoard /></div>;
}

/** The tutor's own students, or everyone when an administrator opens it from Fees. */
export function PaymentsBoard() { const t = useT(); const role = useAuth().user?.role;
  const [sp, setSp] = useSearchParams();
  const [month, setMonth] = useState(today().slice(0, 7)); const [view, setView] = useState<"students" | "received">("students"); const [only, setOnly] = useState<"all" | "owing">("all"); const [s, setS] = useState("");
  const [rec, setRec] = useState<any>(sp.get("new") === "1" ? {} : null); const [plan, setPlan] = useState<any>(null); const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["pay", month], queryFn: () => api.get<any>(`/pay?month=${month}`), placeholderData: (p: any) => p });
  const closeRec = () => { setRec(null); if (sp.get("new")) { sp.delete("new"); setSp(sp, { replace: true }); } };
  return <Query q={q}>{(d: any) => {
    const all: any[] = d.rows, cur = d.currency, owing = all.filter((r) => r.outstanding_cents > 0), unmarked = [...new Set(all.map((r) => r.class_id))].reduce((n, k) => n + Math.max(...all.filter((r) => r.class_id === k).map((r) => r.unmarked)), 0);
    const rows = (only === "owing" ? owing : all).filter((r) => `${r.student_name} ${r.class_name}`.toLowerCase().includes(s.toLowerCase())), sel = all.find((r) => keyOf(r) === open);
    return <>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-soft btn-sm btn-icon" onClick={() => setMonth(shift(month, -1))} aria-label={t("Previous month")}><Icon name="back" size={14} /></button>
        <h2 className="min-w-0 text-center sm:min-w-[9.5rem] font-display text-lg font-semibold">{monthName(month)}</h2>
        <button className="btn btn-soft btn-sm btn-icon" onClick={() => setMonth(shift(month, 1))} aria-label={t("Next month")}><Icon name="arrow" size={14} /></button>
        {month !== d.this_month && <button className="btn btn-ghost btn-sm" onClick={() => setMonth(d.this_month)}>{t("This month")}</button>}
        <button className="btn btn-primary ml-auto max-sm:w-full" disabled={!all.length} onClick={() => setRec({})}><Icon name="plus" size={15} />{t("Record payment")}</button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 [&_.icon-tile]:hidden sm:[&_.icon-tile]:grid">
        <Stat label="Received" value={money(d.received_cents, cur)} sub={monthName(month)} icon="coin" tone="sage" />
        <Stat label="Still to pay" value={money(owing.reduce((n, r) => n + r.outstanding_cents, 0), cur)} sub={t(owing.length === 1 ? "{n} student" : "{n} students", { n: new Set(owing.map((r) => r.student_id)).size })} icon="alert" tone="butter" />
        <div className="col-span-2 lg:col-span-1"><Stat label="Left from the month before" value={money(d.before.outstanding_cents, cur)} sub={d.before.outstanding_cents ? <button className="link" onClick={() => { setMonth(d.before.month); setOnly("owing"); }}>{t("See {month}", { month: monthName(d.before.month) })}</button> : t("Nothing left over")} icon="calendar" tone="peach" /></div>
      </div>
      {unmarked > 0 && <p className="flex items-center gap-2 rounded-2xl bg-warn-soft px-4 py-2.5 text-warn-ink"><Icon name="alert" size={15} />{t(unmarked === 1 ? "1 lesson has no register yet, so it isn't counted." : "{n} lessons have no register yet, so they aren't counted.", { n: unmarked })}</p>}
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <Tabs tabs={[["students", "Students"], ["received", "Payments received"]]} value={view} onChange={setView} />
          {view === "students" && <div className="flex flex-wrap items-center gap-2"><Tabs tabs={[["all", "All"], ["owing", t("To pay ({n})", { n: owing.length })]]} value={only} onChange={setOnly} /><SearchBox value={s} onChange={setS} label="Find a student" placeholder="Find a student…" /></div>}
        </div>
        {view === "received" ? <Received month={month} cur={cur} me={d.me} admin={role === "admin"} /> : !all.length ? <Empty title="No students to bill yet" icon="coin" action={<Link className="btn btn-primary" to="/teach/students?new=1">{t("Add student")}</Link>}>{t("Add a student and choose how they pay. Their payments appear here.")}</Empty>
          : !rows.length ? <Empty compact title={only === "owing" ? "Everyone has paid" : "No one matches"} icon={only === "owing" ? "check" : "search"} /> : <>
          <div className="hidden overflow-x-auto md:block"><table className="tbl"><thead><tr><th className="!pl-5">{t("Student")}</th><th>{t("How they pay")}</th><th>{t("Charged for")}</th><th className="text-right">{t("Paid")}</th><th>{t("Status")}</th><th className="!pr-5"><span className="sr-only">{t("Actions")}</span></th></tr></thead><tbody>
            {rows.map((r) => <tr key={keyOf(r)}>
              <td className="!pl-5"><button className="group flex items-center gap-3 text-left" onClick={() => setOpen(keyOf(r))}><Avatar name={r.student_name} size={36} /><span><span className="block font-semibold group-hover:underline">{r.student_name}</span><span className="block text-sm text-muted">{r.solo ? t("One-to-one") : r.class_name}</span></span></button></td>
              <td><PlanButton r={r} cur={cur} onClick={() => setPlan(r)} /></td>
              <td className="text-sm"><For r={r} cur={cur} month={month} /></td>
              <td className="num text-right">{money(r.paid_cents, cur)}</td><td><State r={r} cur={cur} /></td>
              <td className="!pr-5 text-right"><button className="btn btn-soft btn-sm whitespace-nowrap" onClick={() => setRec(r)} aria-label={t("Record payment from {name}", { name: r.student_name })}><Icon name="plus" size={13} />{t("Record")}</button></td></tr>)}</tbody></table></div>
          <ul className="rows px-4 pb-3 md:hidden">{rows.map((r) => <li key={keyOf(r)} className="!py-4">
            <div className="flex items-start gap-3"><Avatar name={r.student_name} size={40} /><div className="min-w-0 flex-1"><button className="block text-left font-semibold hover:underline" onClick={() => setOpen(keyOf(r))}>{r.student_name}</button><span className="block text-sm text-muted">{r.solo ? t("One-to-one") : r.class_name}</span></div><State r={r} cur={cur} /></div>
            <div className="mt-2 text-sm"><For r={r} cur={cur} month={month} /></div>
            <div className="mt-2.5 flex items-center justify-between gap-2"><PlanButton r={r} cur={cur} onClick={() => setPlan(r)} /><button className="btn btn-soft btn-sm" onClick={() => setRec(r)} aria-label={t("Record payment from {name}", { name: r.student_name })}><Icon name="plus" size={13} />{t("Record")}</button></div></li>)}</ul></>}
      </section>
      {rec && <RecordPayment row={rec.student_id ? rec : null} rows={all.filter((r) => r.active)} month={month} cur={cur} onClose={closeRec} />}
      {plan && <PlanEditor r={plan} month={month} cur={cur} onClose={() => setPlan(null)} />}
      {sel && !rec && !plan && <Account r={sel} month={month} cur={cur} me={d.me} onClose={() => setOpen(null)} onPay={() => setRec(sel)} onPlan={() => setPlan(sel)} />}
    </>; }}</Query>;
}

const planText = (r: any, cur: string) => (r.mode === "custom" ? tr("Own arrangement") : unset(r) ? tr("Not set yet") : `${money(r.fee_cents, cur)} ${tr(PER[r.mode as Mode])}`);
function PlanButton({ r, cur, onClick }: { r: any; cur: string; onClick: () => void }) { const t = useT();
  return <button className="group inline-flex max-w-[16rem] items-start gap-1.5 text-left" onClick={onClick} aria-label={t("Change how {name} pays", { name: r.student_name })}><span className="min-w-0"><span className={`block font-semibold group-hover:underline ${unset(r) ? "text-primary-ink" : ""}`}>{unset(r) ? t("Choose how they pay") : planText(r, cur)}</span>{r.note && <span className="block text-sm text-muted">{r.note}</span>}</span><Icon name="edit" size={13} className="mt-1 text-muted" /></button>;
}
function State({ r, cur }: { r: any; cur: string }) { const t = useT();
  return r.outstanding_cents ? <Chip tone="warn">{t("Owes {amount}", { amount: money(r.outstanding_cents, cur) })}</Chip> : r.credit_cents ? <Chip tone="info">{t("In credit {amount}", { amount: money(r.credit_cents, cur) })}</Chip> : r.total_cents ? <Chip tone="success">{t("Paid")}</Chip> : <Chip tone="muted">{t("Nothing due")}</Chip>;
}
/** What the amount is made of, in one line. */
function For({ r, cur, month }: { r: any; cur: string; month: string }) { const t = useT();
  const extra = r.charges.length > 0 && r.mode !== "custom" ? ` · ${t(r.charges.length === 1 ? "1 change" : "{n} changes", { n: r.charges.length })}` : "";
  if (r.mode === "custom") return <><b className="num font-semibold">{money(r.total_cents, cur)}</b><span className="block text-muted">{t(r.quantity === 1 ? "1 lesson since the last payment" : "{n} lessons since the last payment", { n: r.quantity })}</span></>;
  if (unset(r)) return <span className="text-muted">–</span>;
  return <><b className="num font-semibold">{money(r.total_cents, cur)}</b><span className="block text-muted">{r.mode === "lesson" ? `${t(r.quantity === 1 ? "1 lesson" : "{n} lessons", { n: r.quantity })} × ${money(r.fee_cents, cur)}` : r.mode === "month" ? monthName(month) : t("The semester")}{extra}</span></>;
}

// ───────────────────────── record or correct a payment
const Months = ({ value, onChange, around }: { value: string; onChange: (m: string) => void; around: string }) => <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>{[...new Set([value, ...Array.from({ length: 19 }, (_, i) => shift(around, 6 - i))])].sort().reverse().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>;
export function RecordPayment({ row, rows, month, cur, edit, onClose }: { row: any; rows: any[]; month: string; cur: string; edit?: any; onClose: () => void }) { const t = useT(); const toast = useToast(); const refresh = useRefresh();
  const [who, setWho] = useState(row ? keyOf(row) : ""); const r = row ?? rows.find((x) => keyOf(x) === who);
  const [f, setF] = useState({ amount: edit ? (edit.amount_cents / 100).toFixed(2) : row?.outstanding_cents ? (row.outstanding_cents / 100).toFixed(2) : "", method: edit?.method ?? lastMethod(), paid_on: edit?.paid_on ?? today(), month: edit?.month ?? month, note: edit?.note ?? "" }); const [busy, setBusy] = useState(false);
  const pick = (k: string) => { setWho(k); const x = rows.find((y) => keyOf(y) === k); setF({ ...f, amount: x?.outstanding_cents ? (x.outstanding_cents / 100).toFixed(2) : "" }); };
  const quick: [string, number][] = !r || edit ? [] : ([[t("Everything still to pay"), r.outstanding_cents], [t("1 lesson"), r.mode === "lesson" ? r.fee_cents : 0]] as [string, number][]).filter(([, n], i, l) => n > 0 && l.findIndex((y) => y[1] === n) === i);
  const inMonth = edit ? !!edit.month : r ? monthly(r) : false;
  const save = async () => { setBusy(true);
    const body = { amount_cents: cents(f.amount), method: f.method, paid_on: f.paid_on, note: f.note || null, month: f.month };
    try {
      if (edit) await api.patch(`/pay/payments/${edit.id}`, inMonth ? body : { ...body, month: undefined });
      else await api.post("/pay/payments", { ...body, class_id: r.class_id, student_id: r.student_id });
      localStorage.setItem("upwise.pay.method", f.method); toast.ok(edit ? "Saved." : tr("Recorded {amount} from {name}.", { amount: money(body.amount_cents, cur), name: r.student_name })); refresh(); onClose();
    } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <Modal open onClose={onClose} title={edit ? "Correct a payment" : r && row ? t("Payment from {name}", { name: r.student_name }) : "Record payment"} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !(Number(f.amount) > 0) || !f.paid_on || (!edit && !r)} onClick={save}>{t(edit ? "Save" : "Record payment")}</button></>}>
    <div className="space-y-4">
      {!row && !edit && <Field label="Student"><select className="input" value={who} onChange={(e) => pick(e.target.value)}><option value="">{t("Choose a student…")}</option>{rows.map((x) => <option key={keyOf(x)} value={keyOf(x)}>{x.student_name} · {x.solo ? t("One-to-one") : x.class_name}</option>)}</select></Field>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("Amount ({cur})", { cur })}><input className="input num" type="number" inputMode="decimal" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Paid on"><input className="input" type="date" value={f.paid_on} onChange={(e) => setF({ ...f, paid_on: e.target.value })} /></Field>
      </div>
      {quick.length > 0 && <div className="flex flex-wrap gap-2">{quick.map(([l, n]) => <button key={l} type="button" className="btn btn-soft btn-sm" onClick={() => setF({ ...f, amount: (n / 100).toFixed(2) })}>{l} · {money(n, cur)}</button>)}</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Method"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{Object.entries(METHODS).map(([m, l]) => <option key={m} value={m}>{t(l)}</option>)}</select></Field>
        {inMonth ? <Field label="For the month of"><Months value={f.month} around={month} onChange={(m) => setF({ ...f, month: m })} /></Field> : r && <div><span className="label">{t("Goes towards")}</span><p className="py-2">{t(r.mode === "term" ? "This semester's fee" : "Their own arrangement")}</p></div>}
      </div>
      <Field label="Note" hint="Optional. Only you and the administrator see it."><input className="input" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
    </div></Modal>;
}

// ───────────────────────── how a student or a class pays
function PlanEditor({ r, month, cur, onClose }: { r: any; month: string; cur: string; onClose: () => void }) { const t = useT(); const toast = useToast(); const refresh = useRefresh();
  const [f, setF] = useState({ mode: (unset(r) ? "lesson" : r.mode) as Mode, fee: r.fee_cents ? (r.fee_cents / 100).toFixed(2) : "", note: r.note ?? "", from: month }); const [all, setAll] = useState(false); const [busy, setBusy] = useState(false);
  const left = !monthly(r) && f.mode !== r.mode && r.outstanding_cents > 0;
  const send = async (body: any) => { setBusy(true); try { await api.put("/pay/plan", { class_id: r.class_id, student_id: all ? null : r.student_id, from_month: f.from, ...body }); toast.ok("Saved."); refresh(); onClose(); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <Modal open wide onClose={onClose} title={t("How {name} pays", { name: r.student_name })} footer={<>{r.own && <button className="btn btn-ghost mr-auto" disabled={busy} onClick={() => send({ student_id: r.student_id, follow_class: true })}>{t("Same as the class")}</button>}<button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || (f.mode !== "custom" && !(Number(f.fee) > 0))} onClick={() => send({ fee_mode: f.mode, fee_cents: f.mode === "custom" ? 0 : cents(f.fee), note: f.note || null })}>{t("Save")}</button></>}>
    <div className="space-y-5">
      <div className="grid gap-2 sm:grid-cols-2">{MODES.map(([m, l, d]) => <button key={m} type="button" aria-pressed={f.mode === m} onClick={() => setF({ ...f, mode: m })} className={`card p-3.5 text-left ${f.mode === m ? "is-sel" : ""}`}><b className="block">{t(l)}</b><span className="text-sm text-muted">{t(d)}</span></button>)}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        {f.mode !== "custom" && <Field label={`${t("Amount ({cur})", { cur })}, ${t(PER[f.mode])}`}><input className="input num" type="number" inputMode="decimal" min={0} step="0.01" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} /></Field>}
        <Field label="Starting from" hint="Earlier months keep what they were billed."><Months value={f.from} around={month} onChange={(m) => setF({ ...f, from: m })} /></Field>
      </div>
      <Field label={f.mode === "custom" ? "What did you agree?" : "Note"}><input className="input" maxLength={200} value={f.note} placeholder={t("e.g. 10 lessons at a time, paid in advance")} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      {!r.solo && <div><span className="label">{t("Who is this for?")}</span><Tabs tabs={[["one", t("Only {name}", { name: r.student_name })], ["all", t("Everyone in {name}", { name: r.class_name })]]} value={all ? "all" : "one"} onChange={(v) => setAll(v === "all")} />{all && <p className="mt-2 text-sm text-muted">{t("Students with an arrangement of their own keep it.")}</p>}</div>}
      {left && <p className="flex items-start gap-2 rounded-2xl bg-warn-soft px-4 py-2.5 text-warn-ink"><Icon name="alert" size={15} className="mt-1" />{t("{amount} is still to pay under the old arrangement and won't carry over. Record it first, or add it again afterwards.", { amount: money(r.outstanding_cents, cur) })}</p>}
    </div></Modal>;
}

// ───────────────────────── one student's account
function Account({ r, month, cur, me, onClose, onPay, onPlan }: { r: any; month: string; cur: string; me: string; onClose: () => void; onPay: () => void; onPlan: () => void }) { const t = useT(); const toast = useToast(); const refresh = useRefresh();
  const [add, setAdd] = useState({ kind: "extra", amount: "", note: "" }); const [edit, setEdit] = useState<any>(null); const [drop, setDrop] = useState<any>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.ok(ok); refresh(); } catch (e) { toast.err(e); } };
  const addCharge = () => act(async () => { await api.post("/pay/charges", { class_id: r.class_id, student_id: r.student_id, month, amount_cents: (add.kind === "discount" ? -1 : 1) * cents(add.amount), note: add.note }); setAdd({ kind: "extra", amount: "", note: "" }); }, "Added.");
  const period = monthly(r) ? monthName(month) : t(r.mode === "term" ? "The semester" : "All payments");
  const line = r.mode === "lesson" ? `${t(r.quantity === 1 ? "1 lesson" : "{n} lessons", { n: r.quantity })} × ${money(r.fee_cents, cur)}` : r.mode === "month" ? t("Monthly fee") : t("Semester fee");
  const signed = (n: number) => `${n < 0 ? "−" : ""}${money(Math.abs(n), cur)}`;
  const text = () => [`${r.student_name} · ${r.class_name} · ${period}`, ...(r.base_cents ? [`${line}: ${money(r.base_cents, cur)}`] : []), ...r.charges.map((c: any) => `${c.note}: ${signed(c.amount_cents)}`), `${tr("Total")}: ${money(r.total_cents, cur)}`, ...r.payments.map((p: any) => `${tr("Paid")} ${fmtDate(p.paid_on)} (${tr(METHODS[p.method])}): ${money(p.amount_cents, cur)}`), r.credit_cents ? tr("In credit {amount}", { amount: money(r.credit_cents, cur) }) : `${tr("Still to pay")}: ${money(r.outstanding_cents, cur)}`].join("\n");
  const copy = async () => { try { await navigator.clipboard.writeText(text()); toast.ok("Statement copied. Paste it into a message to the family."); } catch { toast.err("Couldn't copy. Select the text and copy it instead."); } };
  if (edit) return <RecordPayment row={r} rows={[]} month={month} cur={cur} edit={edit} onClose={() => setEdit(null)} />;
  if (drop) return <Confirm open danger title="Remove this payment?" confirmLabel="Remove" onClose={() => setDrop(null)} onConfirm={async () => { await act(() => api.del(`/pay/payments/${drop.id}`), "Payment removed."); setDrop(null); }}>{t("{amount} on {date} will no longer count. The activity log keeps a copy.", { amount: money(drop.amount_cents, cur), date: fmtDate(drop.paid_on) })}</Confirm>;
  return <Modal open wide onClose={onClose} title={`${r.student_name} · ${period}`} footer={<><button className="btn btn-ghost mr-auto" onClick={copy}><Icon name="copy" size={14} />{t("Copy statement")}</button><button className="btn btn-primary" onClick={onPay}><Icon name="plus" size={14} />{t("Record payment")}</button></>}>
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sunken px-4 py-3"><span><b className="block">{planText(r, cur)}</b><span className="text-sm text-muted">{[r.solo ? t("One-to-one") : r.class_name, r.note].filter(Boolean).join(" · ")}</span></span><button className="btn-quiet" onClick={onPlan}><Icon name="edit" size={14} />{t("Change")}</button></div>
      <div>
        <h3 className="mb-1 font-semibold">{t("What they owe")}</h3>
        <ul className="rows">
          {r.base_cents > 0 && <li className="flex justify-between gap-3 !py-2"><span>{line}{r.mode === "lesson" && <span className="block text-sm text-muted">{r.dates.map((x: string) => fmtDate(x, { day: "numeric", month: "short" })).join(", ")}</span>}</span><b className="num">{money(r.base_cents, cur)}</b></li>}
          {r.charges.map((c: any) => <li key={c.id} className="flex justify-between gap-3 !py-2"><span>{c.note}{c.recorded_by === me && <button className="btn-quiet ml-2 text-sm text-danger" onClick={() => act(() => api.del(`/pay/charges/${c.id}`), "Removed.")}>{t("Remove")}</button>}</span><b className="num">{signed(c.amount_cents)}</b></li>)}
          {!r.base_cents && !r.charges.length && <li className="!py-2 text-muted">{t(r.mode === "custom" ? "Nothing added yet. Add what they owe below." : "Nothing to pay yet.")}</li>}
        </ul>
        <div className="mt-2 grid gap-2 rounded-2xl bg-sunken p-3 sm:grid-cols-[9rem_7rem_1fr_auto] sm:items-end">
          <Field label="Type"><select className="input" value={add.kind} onChange={(e) => setAdd({ ...add, kind: e.target.value })}><option value="extra">{t("Add to pay")}</option><option value="discount">{t("Discount")}</option></select></Field>
          <Field label={t("Amount ({cur})", { cur })}><input className="input num" type="number" inputMode="decimal" min={0} step="0.01" value={add.amount} onChange={(e) => setAdd({ ...add, amount: e.target.value })} /></Field>
          <Field label="What it's for"><input className="input" maxLength={200} placeholder={t(r.mode === "custom" ? "e.g. 10 lessons" : r.mode === "term" ? "e.g. Next semester" : "e.g. Workbook")} value={add.note} onChange={(e) => setAdd({ ...add, note: e.target.value })} /></Field>
          <button className="btn btn-soft" disabled={!(Number(add.amount) > 0) || !add.note.trim()} onClick={addCharge}>{t("Add")}</button>
        </div>
      </div>
      <div>
        <h3 className="mb-1 font-semibold">{t("Payments received")}</h3>
        <ul className="rows">
          {r.payments.map((p: any) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 !py-2"><span>{fmtDate(p.paid_on)} · {t(METHODS[p.method])}{p.note && <span className="text-muted"> · {p.note}</span>}</span><span className="flex items-center gap-2">{p.recorded_by === me ? <><button className="btn-quiet text-sm" onClick={() => setEdit(p)}>{t("Edit")}</button><button className="btn-quiet text-sm text-danger" onClick={() => setDrop(p)}>{t("Remove")}</button></> : <span className="text-sm text-muted">{t("Recorded by the office")}</span>}<b className="num">{money(p.amount_cents, cur)}</b></span></li>)}
          {r.office_cents !== 0 && <li className="flex justify-between gap-3 !py-2"><span>{t("Recorded by the office for all classes")}</span><b className="num">{signed(r.office_cents)}</b></li>}
          {!r.payments.length && !r.office_cents && <li className="!py-2 text-muted">{t("No payments recorded.")}</li>}
        </ul>
      </div>
      <p className="flex items-center justify-between border-t border-line pt-3 text-lg"><b>{t(r.credit_cents ? "In credit" : "Still to pay")}</b><b className="num">{money(r.credit_cents || r.outstanding_cents, cur)}</b></p>
    </div></Modal>;
}

/** Money as it came in. */
function Received({ month, cur, me, admin }: { month: string; cur: string; me: string; admin?: boolean }) {
  const [every, setEvery] = useState(false);
  const q = useQuery({ queryKey: ["pay-history", every ? "all" : month], queryFn: () => api.get<any[]>(`/pay/history${every ? "" : `?month=${month}`}`) });
  return <>{admin && <div className="flex justify-end px-5 pb-1"><Tabs tabs={[["month", monthName(month)], ["all", "All months"]]} value={every ? "all" : "month"} onChange={(v) => setEvery(v === "all")} /></div>}<Query q={q}>{(l: any[]) => !l.length ? <Empty compact title={every ? "No payments yet" : "No payments this month"} icon="coin" /> : admin ? <Clearable key={every ? "all" : month} l={l} cur={cur} me={me} /> : <History l={l} cur={cur} me={me} />}</Query></>;
}
/** For administrators: pick payments recorded by mistake, see the total and whose they are, then delete them together. */
function Clearable({ l, cur, me }: { l: any[]; cur: string; me: string }) { const t = useT();
  const [on, setOn] = useState<Set<string>>(new Set()); const [ask, setAsk] = useState(false); const [busy, setBusy] = useState(false); const toast = useToast(); const qc = useQueryClient();
  const picked = l.filter((p) => on.has(p.id)), total = picked.reduce((a, p) => a + p.amount_cents, 0);
  const whose = [...picked.reduce((m, p) => m.set(p.student_id, { name: p.student_name, n: (m.get(p.student_id)?.n ?? 0) + 1, c: (m.get(p.student_id)?.c ?? 0) + p.amount_cents }), new Map<string, any>()).values()];
  const flip = (id: string) => setOn((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const go = async () => { setBusy(true); try { const r = await api.post<any>("/admin/fees/payments/delete", { ids: picked.map((p) => p.id), total_cents: total }); toast.ok(t("{n} payments deleted.", { n: r.deleted })); setOn(new Set()); setAsk(false); } catch (e) { toast.err(e); setAsk(false); } finally { setBusy(false); qc.invalidateQueries(); } };
  return <>
    <div className="mx-5 flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-edge py-2">
      <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-4 w-4" checked={picked.length === l.length} onChange={(e) => setOn(new Set(e.target.checked ? l.map((p) => p.id) : []))} />{t("Select all")}</label>
      {picked.length ? <span className="flex flex-wrap items-center gap-3 text-sm"><span>{t("{n} selected", { n: picked.length })} · <b className="num">{money(total, cur)}</b></span><button className="btn btn-danger btn-sm" onClick={() => setAsk(true)}><Icon name="trash" size={13} />{t("Delete selected")}</button></span> : <span className="text-sm text-muted">{t("Recorded by mistake? Select payments to delete them.")}</span>}
    </div>
    <History l={l} cur={cur} me={me} pick={{ on, flip }} />
    <Confirm open={ask} danger busy={busy} title={t("Delete {n} payment records?", { n: picked.length })} confirmLabel="Delete for good" onClose={() => setAsk(false)} onConfirm={go}>
      <p>{t("The students' balances go back to what they were before these were recorded. This can't be undone.")}</p>
      <ul className="rows mt-3 max-h-60 overflow-auto rounded-xl bg-sunken px-4">{whose.map((w) => <li key={w.name} className="flex justify-between gap-3 !py-2 text-sm"><span className="min-w-0">{w.name} <span className="text-muted">× {w.n}</span></span><b className="num">{money(w.c, cur)}</b></li>)}</ul>
      <p className="mt-3 flex justify-between px-4 font-semibold"><span>{t("Total")}</span><span className="num">{money(total, cur)}</span></p>
    </Confirm></>;
}
function History({ l, cur, me, pick }: { l: any[]; cur: string; me: string; pick?: { on: Set<string>; flip: (id: string) => void } }) { const t = useT();
  return <ul className="rows px-5 pb-4">{l.map((p) => <li key={p.id} className="flex items-baseline gap-3 !py-3">{pick && <input type="checkbox" className="h-4 w-4 shrink-0 self-center" checked={pick.on.has(p.id)} onChange={() => pick.flip(p.id)} aria-label={`${p.student_name}, ${money(p.amount_cents, cur)}, ${fmtDate(p.paid_on)}`} />}<span className="min-w-0 flex-1"><b className="block font-semibold">{p.student_name}</b><span className="text-sm text-muted">{[fmtDate(p.paid_on), t(METHODS[p.method]), p.month ? t("for {month}", { month: monthName(p.month) }) : "", p.class_name, p.note, p.recorded_by !== me ? t("recorded by {name}", { name: p.recorded_by_name }) : ""].filter(Boolean).join(" · ")}</span></span><b className="num">{money(p.amount_cents, cur)}</b></li>)}</ul>; }

/** On a student's own page: how they pay and what is left, with a button to record a payment. */
export function StudentPayments({ id }: { id: string }) { const t = useT(); const month = today().slice(0, 7); const [rec, setRec] = useState<any>(null);
  const q = useQuery({ queryKey: ["pay", month, id], queryFn: () => api.get<any>(`/pay?month=${month}&student=${id}`), retry: false });
  if (!q.data?.rows.length) return null; // the office looks after payments here, or there is nothing to pay
  const d = q.data;
  return <Section icon="coin" tone="butter" title="Payments" action={<Link className="btn-quiet" to="/teach/payments">{t("See all")}</Link>}><ul className="rows">{d.rows.map((r: any) => <li key={keyOf(r)} className="flex flex-wrap items-center justify-between gap-2 !py-2"><span><span className="block font-semibold">{r.solo ? t("One-to-one") : r.class_name}</span><span className="text-sm text-muted">{planText(r, d.currency)}</span></span><span className="flex items-center gap-2"><State r={r} cur={d.currency} /><button className="btn btn-soft btn-sm" onClick={() => setRec(r)} aria-label={t("Record payment")}><Icon name="plus" size={13} />{t("Record")}</button></span></li>)}</ul>
    {rec && <RecordPayment row={rec} rows={[]} month={month} cur={d.currency} onClose={() => setRec(null)} />}</Section>;
}
