// Feedback from a student or a tutor, straight to the administrator, with a picture if it helps.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { relTime } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Chip, Field, FileDrop, Icon, PageHeader, Section, useToast } from "../../components/ui";

export const KINDS: [string, string, string][] = [["problem", "Something's wrong", "alert"], ["idea", "An idea", "idea"], ["question", "A question", "help"], ["other", "Something else", "chat"]];
export const FEEDBACK_STATE: Record<string, [string, string]> = { new: ["Sent", "muted"], read: ["Read", "info"], done: ["Sorted", "success"] };
const TYPES = ["image/png", "image/jpeg", "image/webp"], MAX = 8 * 1024 * 1024;

export default function Feedback() { const t = useT(); const toast = useToast(); const qc = useQueryClient(); const { user } = useAuth();
  const [kind, setKind] = useState("problem"); const [message, setMessage] = useState(""); const [file, setFile] = useState<File | null>(null); const [url, setUrl] = useState(""); const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false);
  const mine = useQuery({ queryKey: ["my-feedback"], queryFn: () => api.get<any[]>("/feedback/mine") });
  useEffect(() => { if (!file) { setUrl(""); return; } const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  const pick = (f: File) => { if (!TYPES.includes(f.type)) toast.err("Attach a PNG, JPG or WebP picture."); else if (f.size > MAX) toast.err("Pictures must be under 8 MB."); else setFile(f); };
  const send = async () => { setBusy(true);
    const f = new FormData(); f.set("kind", kind); f.set("message", message); const page = sessionStorage.getItem("upwise.lastpage"); if (page) f.set("page", page); if (file) f.set("image", file);
    try { await api.upload("/feedback", f); setSent(true); setMessage(""); setFile(null); qc.invalidateQueries({ queryKey: ["my-feedback"] }); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <div className="max-w-5xl">
    <PageHeader title="Send feedback" sub={user?.role === "student" ? "Only the administrator can read this. Your tutor can't see it." : "Only the administrator can read this."} />
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section className="panel p-5" aria-live="polite">{sent ? <div className="flex flex-col items-center gap-2 py-8 text-center"><span className="grid h-14 w-14 place-items-center rounded-full bg-success-soft text-success-ink"><Icon name="check" size={28} /></span><h2 className="font-display text-xl font-semibold">{t("Thank you, we've got it")}</h2><p className="max-w-sm text-muted">{t("The administrator has been told. You can follow it on this page.")}</p><button className="btn btn-soft mt-3" onClick={() => setSent(false)}>{t("Send another")}</button></div>
        : <div className="space-y-5">
          <div role="group" aria-label={t("What is it about?")}><span className="label">{t("What is it about?")}</span><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{KINDS.map(([k, l, i]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={`card flex flex-col items-center gap-1.5 p-3 text-center text-sm font-semibold ${kind === k ? "is-sel" : ""}`}><Icon name={i} size={20} />{t(l)}</button>)}</div></div>
          <Field label="What happened, or what would you like?" hint="The more you say, the easier it is to help."><textarea className="input min-h-[9rem]" maxLength={4000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("e.g. When I press Hand in, nothing happens.")} /></Field>
          <div><span className="label">{t("Picture")} <span className="font-normal text-muted">({t("optional")})</span></span>{file ? <div className="flex items-center gap-3 rounded-2xl bg-sunken p-3">{url && <img src={url} alt={t("The picture you chose")} className="h-20 w-20 rounded-xl object-cover" />}<span className="min-w-0 flex-1 truncate">{file.name}</span><button className="btn btn-ghost btn-sm" onClick={() => setFile(null)}>{t("Remove")}</button></div> : <FileDrop accept={TYPES.join(",")} onFile={pick} label="Choose a picture or drop it here" hint={t("A screenshot or photo: PNG, JPG or WebP, up to 8 MB")} />}</div>
          <button className="btn btn-primary w-full sm:w-auto" disabled={busy || message.trim().length < 5} onClick={send}><Icon name="send" size={15} />{t(busy ? "Sending…" : "Send to the administrator")}</button></div>}</section>
      <Section icon="clock" tone="sky" title="What you've sent">{!mine.data?.length ? <p className="text-muted">{t("Nothing yet.")}</p> : <ul className="rows">{mine.data.map((f) => { const [l, tone] = FEEDBACK_STATE[f.status]; return <li key={f.id} className="flex items-start justify-between gap-3 !py-3"><span className="min-w-0"><span className="line-clamp-2 break-words">{f.message}</span><span className="text-sm text-muted">{relTime(f.created_at)}{f.has_image ? ` · ${t("with a picture")}` : ""}</span></span><Chip tone={tone}>{t(l)}</Chip></li>; })}</ul>}</Section>
    </div></div>;
}
