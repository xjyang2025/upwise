import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { relTime, fmtDateTime } from "../../lib/format";
import { Empty, Field, Icon, Modal, PageHeader, Query, Window, useToast } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Messages() { const t = useT();
  const { id } = useParams();
  const { user } = useAuth();
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => api.get("/threads"), refetchInterval: 30_000 });
  const [sp, setSp] = useSearchParams();
  const presetTo = sp.get("to");
  const [compose, setCompose] = useState(!!presetTo);
  const initials = (n: string) => n.split(/[ ,]+/).filter(Boolean).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="mail" tone="sky" title="Messages" sub="Private conversations with your teachers, students and the centre." actions={<button data-tour="msg-compose" className="btn btn-primary" onClick={() => setCompose(true)}><Icon name="plus" size={14} /> {t("New message")}</button>} />
      <div className="row row-stretch g-4">
        <div className={`col-md-5 col-lg-4 col-xl-3 ${id ? "max-md:!hidden" : ""}`}>
          <Window title="Inbox" icon="inbox" bar="sky-soft" fill bodyClass="p-2" tour="msg-threads"
            actions={<span className="font-sans text-xs text-muted">{(() => { const n = (threads.data ?? []).filter((x: any) => x.unread > 0).length; return n ? t("{n} unread", { n }) : t("No unread"); })()}</span>}>
            <Query q={threads}>{(ts: any[]) => ts.length === 0 ? <Empty compact title="No conversations yet" icon="mail">{t("Start one with")} <b>{t("New message")}</b>.</Empty> : (
              <ul className="space-y-1.5">
                {ts.map((tp) => (
                  <li key={tp.id}><Link to={`/messages/${tp.id}`} aria-current={tp.id === id ? "page" : undefined} className={`flex items-start gap-2.5 rounded-2xl p-2.5 transition ${tp.id === id ? "bg-primary-soft ring-2 ring-primary/40" : "hover:bg-sunken"}`}>
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sky-soft font-display font-extrabold text-xs text-sky-ink" aria-hidden="true">{initials(tp.others || tp.subject)}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2"><span className={`truncate text-sm ${tp.unread > 0 ? "font-bold" : "font-semibold"}`}>{tp.subject}</span>{tp.unread > 0 && <span className="chip bg-primary text-primary-on num" aria-label={t("{n} unread", { n: tp.unread })}>{tp.unread}</span>}</span>
                      <span className="block truncate text-xs text-muted">{tp.others}</span>
                      <span className="block truncate text-xs text-faint">{tp.last_body} · {relTime(tp.updated_at)}</span>
                    </span>
                  </Link></li>
                ))}
              </ul>)}</Query>
          </Window>
        </div>
        <div className={`col-md-7 col-lg-8 col-xl-9 ${id ? "" : "max-md:!hidden"}`}>
          {id ? <Thread id={id} me={user!.id} /> : (
            <Window title="Conversation" icon="mail" bar="lilac-soft" fill bodyClass="grid place-items-center p-6">
              <Empty title="Choose a conversation" icon="mail">{t("Pick one from your inbox, or start a new message.")}</Empty>
            </Window>)}
        </div>
      </div>
      <Compose open={compose} presetTo={presetTo} onClose={() => { setCompose(false); if (presetTo) { sp.delete("to"); setSp(sp, { replace: true }); } }} />
    </div>
  );
}

function Thread({ id, me }: { id: string; me: string }) { const t = useT();
  const q = useQuery({ queryKey: ["thread", id], queryFn: () => api.get(`/threads/${id}`), refetchInterval: 15_000 });
  const [body, setBody] = useState(""); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast(); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); qc.invalidateQueries({ queryKey: ["threads"] }); }, [q.data?.messages?.length]);
  const send = async () => { setBusy(true); try { await api.post(`/threads/${id}/messages`, { body }); setBody(""); q.refetch(); } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return (
    <Query q={q}>{(th: any) => (
      <Window title={th.subject} icon="mail" bar="lilac-soft" fill className="max-lg:h-[72vh]" bodyClass="flex flex-col !overflow-hidden"
        actions={<Link to="/messages" className="btn-quiet !py-0.5 text-xs md:hidden"><Icon name="back" size={11} /> {t("Inbox")}</Link>}>
        <div className="shrink-0 border-b border-edge/70 px-4 py-2 text-xs text-muted">{t("With")} {th.participants.filter((p: any) => p.id !== me).map((p: any) => p.name).join(", ") || t("you")}</div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-sunken/40 p-4" aria-live="polite">
          {th.messages.map((m: any) => {
            const mine = m.sender_id === me;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : ""}`}>
                <div className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm ${mine ? "rounded-br-md bg-primary-soft" : "rounded-bl-md bg-surface"}`} style={{ border: "1.5px solid rgb(var(--edge-strong) / .8)" }}>
                  <div className="text-xs font-semibold text-muted">{mine ? t("You") : m.sender} · {fmtDateTime(m.created_at)}</div>
                  <div className="whitespace-pre-wrap">{m.body}</div>
                </div>
              </div>);
          })}
          <div ref={end} />
        </div>
        <form className="flex shrink-0 items-end gap-2 border-t-2 border-plum/20 p-3" onSubmit={(e) => { e.preventDefault(); if (body.trim()) send(); }}>
          <label className="sr-only" htmlFor="reply">{t("Reply")}</label>
          <textarea id="reply" className="input min-h-[2.75rem] flex-1" rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Write a reply… (Ctrl+Enter to send)")} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) send(); }} />
          <button className="btn btn-primary" disabled={busy || !body.trim()}><Icon name="send" size={14} />{t("Send")}</button>
        </form>
      </Window>
    )}</Query>
  );
}

function Compose({ open, onClose, presetTo }: { open: boolean; onClose: () => void; presetTo?: string | null }) { const t = useT();
  const contacts = useQuery({ queryKey: ["contacts"], queryFn: () => api.get("/contacts"), enabled: open });
  const [to, setTo] = useState<string[]>(presetTo ? [presetTo] : []); const [subject, setSubject] = useState(""); const [body, setBody] = useState("");
  const nav = useNavigate(); const toast = useToast(); const qc = useQueryClient();
  const send = async () => { try { const r = await api.post("/threads", { to, subject, body }); onClose(); setTo([]); setSubject(""); setBody(""); qc.invalidateQueries({ queryKey: ["threads"] }); nav(`/messages/${r.id}`); } catch (e) { toast.err(e); } };
  return (
    <Modal open={open} onClose={onClose} title="New message" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!to.length || !subject || !body} onClick={send}>{t("Send")}</button></>}>
      <div className="space-y-3">
        <Field label="To"><select multiple className="input h-32" value={to} onChange={(e) => setTo(Array.from(e.target.selectedOptions).map((o) => o.value))}>
          {(contacts.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name} ({c.role})</option>)}
        </select></Field>
        <Field label="Subject"><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label="Message"><textarea className="input min-h-[7.5rem]" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
