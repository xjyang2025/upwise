// Deleting an account or a course for good. Says exactly what would go, offers the choice that can be undone,
// and only works once the name has been typed (the server checks the name as well).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { money } from "../lib/format";
import { useT } from "../lib/i18n";
import { Field, Icon, Modal, Query, useToast } from "./ui";

const LABEL: Record<string, [string, string]> = {
  classes: ["class or one-to-one", "classes and one-to-ones"], students: ["student loses this course", "students lose this course"], lessons: ["lesson", "lessons"], attendance: ["attendance mark", "attendance marks"], assignments: ["piece of homework", "pieces of homework"], submissions: ["piece of work handed in", "pieces of work handed in"], marks: ["mark", "marks"],
  materials: ["learning material", "learning materials"], files: ["file", "files"], activities: ["practice activity", "practice activities"], answer_keys: ["answer key", "answer keys"], reports: ["progress report", "progress reports"], pets: ["pet, with its room and coins", "pets"], conversations: ["conversation", "conversations"], feedback: ["feedback message", "feedback messages"], announcements: ["announcement", "announcements"], payments: ["payment record", "payment records"],
};
function Counts({ d, cur }: { d: any; cur: string }) { const t = useT();
  const rows = Object.entries(LABEL).filter(([k]) => d[k] > 0);
  if (!rows.length) return <p className="text-sm text-muted">{t("Nothing. There is no work, mark or payment here.")}</p>;
  return <ul className="grid gap-x-6 text-sm sm:grid-cols-2">{rows.map(([k, l]) => <li key={k} className="flex items-baseline gap-2 py-0.5"><b className="num min-w-8 text-right">{d[k]}</b><span>{t(l[d[k] === 1 ? 0 : 1])}{k === "payments" && d.payments_cents !== undefined && <b className="num"> ({money(d.payments_cents, cur)})</b>}</span></li>)}</ul>;
}

export function DeleteForever({ kind, id, instead, onClose, onDone }: { kind: "users" | "courses"; id: string; instead?: { label: string; text: string; run: () => void }; onClose: () => void; onDone: () => void }) { const t = useT();
  const q = useQuery({ queryKey: ["deletion", kind, id], queryFn: () => api.get<any>(`/admin/${kind}/${id}/deletion`), gcTime: 0, staleTime: 0 });
  const moves = q.data?.move && Object.values(q.data.move).some((n: any) => n > 0);
  const people = useQuery({ queryKey: ["admin-users", "teach-capable"], enabled: !!moves, queryFn: async () => [...await api.get<any[]>("/admin/users?role=teacher"), ...await api.get<any[]>("/admin/users?role=admin")] });
  const cur = q.data?.currency ?? "SGD";
  const [typed, setTyped] = useState(""); const [to, setTo] = useState(""); const [busy, setBusy] = useState(false); const toast = useToast(); const qc = useQueryClient();
  const clean = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
  const ok = q.data && clean(typed) === clean(q.data.name);
  const go = async () => { setBusy(true);
    try { await api.post(`/admin/${kind}/${id}/delete`, { confirm: typed, ...(to ? { to } : {}) }); toast.ok(t("{name} deleted.", { name: q.data.name })); qc.invalidateQueries(); onDone(); }
    catch (e) { toast.err(e); setBusy(false); } };
  return (
    <Modal open onClose={onClose} title={kind === "users" ? "Delete this account for good?" : "Delete this course for good?"} footer={<>
      <button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>
      <button className="btn btn-danger" disabled={!ok || busy} onClick={go}><Icon name="trash" size={14} />{busy ? t("Deleting…") : t("Delete for good")}</button></>}>
      <Query q={q}>{(d: any) => <div className="space-y-4">
        <p>{t("This can't be undone. Everything listed here disappears from Upwise, for everyone.")}</p>
        <div className="rounded-xl bg-danger/10 p-4"><h3 className="mb-2 font-semibold">{t("What is deleted with {name}", { name: d.name })}</h3><Counts d={d.lose} cur={cur} /></div>
        {moves && <div className="rounded-xl bg-sunken p-4"><h3 className="mb-2 font-semibold">{t("What is kept for the students")}</h3><Counts d={d.move} cur={cur} />
          <div className="mt-3"><Field label="Who takes these over?"><select className="input" value={to} onChange={(e) => setTo(e.target.value)}><option value="">{t("Me")}</option>{(people.data ?? []).filter((u) => u.id !== id && u.status === "active").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field></div></div>}
        {instead && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-edge p-4"><p className="min-w-0 flex-1 basis-56 text-sm">{t(instead.text)}</p><button className="btn btn-soft" onClick={instead.run}>{t(instead.label)}</button></div>}
        <Field label={t("To delete, type the name: {name}", { name: d.name })}><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" placeholder={d.name} /></Field>
      </div>}</Query>
    </Modal>
  );
}
