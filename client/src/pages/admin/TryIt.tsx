// Try Upwise as a sample tutor or one of their students. They live apart from the real centre, so anything goes.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Confirm, Icon, PageHeader, useToast } from "../../components/ui";

export type SampleRole = "teacher" | "student";
/** Opens a sample account (or goes back) and reloads, so nothing of the other person's pages is left on screen. */
export async function openSample(role: SampleRole | null) { await (role ? api.post("/sample/enter", { role }) : api.post("/sample/leave")); window.location.assign(role ? "/" : "/admin/try"); }

const WHO: { role: SampleRole; icon: string; tone: string; name: string; title: string; text: string; tries: string[] }[] = [
  { role: "teacher", icon: "school", tone: "bg-sky-soft text-sky-ink", name: "Rachel Tan", title: "Sample tutor", text: "Teaches two classes and two one-to-one students.", tries: ["Book or move a lesson and take the register", "Set homework and mark what comes in", "Record a payment and send a progress report"] },
  { role: "student", icon: "cap", tone: "bg-sage-soft text-sage-ink", name: "Mei Chen", title: "Sample student", text: "One of Rachel's students, with homework due and a pet to look after.", tries: ["Hand in homework, then mark it as Rachel", "Play a practice activity and feed the pet", "Ask to move a lesson"] },
];
export default function TryIt() { const t = useT(); const toast = useToast(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ["sample"], queryFn: () => api.get<any>("/sample") });
  const [busy, setBusy] = useState<string | null>(null); const [ask, setAsk] = useState(false);
  const enter = async (role: SampleRole) => { setBusy(role); try { await openSample(role); } catch (e) { toast.err(e); setBusy(null); } };
  const reset = async () => { setBusy("reset"); try { qc.setQueryData(["sample"], await api.post("/sample/reset")); toast.ok("The sample is new again."); } catch (e) { toast.err(e); } finally { setBusy(null); setAsk(false); } };
  return <div className="max-w-5xl space-y-5">
    <PageHeader title="Try as tutor or student" sub="See what your tutors and students see, with made-up people. Nothing you do there reaches a real person." />
    <div className="grid gap-4 md:grid-cols-2">{WHO.map((w) => <section key={w.role} className="panel flex flex-col p-5">
      <div className="flex items-center gap-3"><span className={`grid h-12 w-12 place-items-center rounded-2xl ${w.tone}`}><Icon name={w.icon} size={24} /></span><div><h2 className="font-display text-xl font-semibold">{t(w.title)}</h2><p className="text-muted">{w.name}</p></div></div>
      <p className="mt-4">{t(w.text)}</p>
      <ul className="mt-3 flex-1 space-y-1.5">{w.tries.map((x) => <li key={x} className="flex items-start gap-2 text-muted"><Icon name="check" size={15} className="mt-1 text-success" />{t(x)}</li>)}</ul>
      <button className="btn btn-primary mt-5 w-full" disabled={!!busy} onClick={() => enter(w.role)}>{busy === w.role ? t(q.data?.ready ? "Opening…" : "Getting the sample ready…") : t(w.role === "teacher" ? "Open as the tutor" : "Open as the student")}</button></section>)}</div>
    <section className="panel p-5"><div className="flex flex-wrap items-center justify-between gap-4"><div className="max-w-2xl"><h2 className="font-semibold">{t("Kept apart from your centre")}</h2><p className="mt-1 text-muted">{t("The sample has its own classes, payments and reports. They never count in yours, and it sends no email. Only administrators can open it.")}{q.data?.made_at ? ` ${t("Made on {date}.", { date: fmtDate(q.data.made_at, { day: "numeric", month: "long", year: "numeric" }) })}` : ""}</p></div>
      {q.data?.ready && <button className="btn btn-soft" disabled={!!busy} onClick={() => setAsk(true)}><Icon name="refresh" size={15} />{t("Start afresh")}</button>}</div></section>
    <Confirm open={ask} title="Start the sample afresh?" confirmLabel="Start afresh" busy={busy === "reset"} onClose={() => setAsk(false)} onConfirm={reset}>{t("Everything you tried in the sample is cleared and today's dates are used. Your real centre isn't touched.")}</Confirm>
  </div>;
}
