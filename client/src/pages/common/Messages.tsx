import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { relTime, fmtDateTime } from "../../lib/format";
import { Empty, Field, Icon, Modal, PageHeader, Query, useToast } from "../../components/ui";

export default function Messages() {
  const { id } = useParams();
  const { user } = useAuth();
  const threads = useQuery({ queryKey: ["threads"], queryFn: () => api.get("/threads"), refetchInterval: 30_000 });
  const [sp, setSp] = useSearchParams();
  const presetTo = sp.get("to");
  const [compose, setCompose] = useState(!!presetTo);
  return (
    <div>
      <PageHeader icon="mail" tone="sky" title="Messages" actions={<button data-tour="msg-compose" className="btn btn-primary" onClick={() => setCompose(true)}><Icon name="plus" size={14} /> New message</button>} />
      <div className="grid gap-4 md:grid-cols-[300px_1fr]">
        <div className={`${id ? "hidden md:block" : ""}`}>
          <Query q={threads}>{(ts: any[]) => ts.length === 0 ? <Empty title="No conversations" icon="bell">Start one with the New message button.</Empty> : (
            <ul className="card divide-y divide-edge/70 overflow-hidden" data-tour="msg-threads">
              {ts.map((t) => (
                <li key={t.id}><Link to={`/messages/${t.id}`} className={`block p-3 hover:bg-sunken ${t.id === id ? "bg-primary-soft" : ""}`}>
                  <div className="flex items-center justify-between gap-2"><span className="font-semibold truncate">{t.subject}</span>{t.unread > 0 && <span className="chip bg-primary text-white">{t.unread}</span>}</div>
                  <div className="text-xs text-muted truncate">{t.others}</div>
                  <div className="text-xs text-faint truncate">{t.last_body} · {relTime(t.updated_at)}</div>
                </Link></li>
              ))}
            </ul>)}</Query>
        </div>
        <div className={`${id ? "" : "hidden md:block"}`}>{id ? <Thread id={id} me={user!.id} /> : <Empty title="Choose a conversation" icon="bell" />}</div>
      </div>
      <Compose open={compose} presetTo={presetTo} onClose={() => { setCompose(false); if (presetTo) { sp.delete("to"); setSp(sp, { replace: true }); } }} />
    </div>
  );
}

function Thread({ id, me }: { id: string; me: string }) {
  const q = useQuery({ queryKey: ["thread", id], queryFn: () => api.get(`/threads/${id}`), refetchInterval: 15_000 });
  const [body, setBody] = useState(""); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const t = useToast(); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); qc.invalidateQueries({ queryKey: ["threads"] }); }, [q.data?.messages?.length]);
  const send = async () => { setBusy(true); try { await api.post(`/threads/${id}/messages`, { body }); setBody(""); q.refetch(); } catch (e) { t.err(e); } finally { setBusy(false); } };
  return (
    <Query q={q}>{(th: any) => (
      <div className="card flex h-[70vh] flex-col">
        <div className="border-b border-edge p-3"><Link to="/messages" className="link inline-flex items-center gap-1 text-xs md:hidden"><Icon name="back" size={11} />All messages</Link><div className="font-semibold">{th.subject}</div><div className="text-xs text-muted">{th.participants.map((p: any) => p.name).join(", ")}</div></div>
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {th.messages.map((m: any) => (
            <div key={m.id} className={`flex ${m.sender_id === me ? "justify-end" : ""}`}>
              <div className={`max-w-[80%] pxc px-3 py-2 text-sm border-2 border-plum/70 ${m.sender_id === me ? "bg-primary-soft" : "bg-sunken"}`}>
                <div className="text-[11px] font-semibold text-muted">{m.sender} · {fmtDateTime(m.created_at)}</div>
                <div className="whitespace-pre-wrap">{m.body}</div>
              </div>
            </div>
          ))}
          <div ref={end} />
        </div>
        <div className="flex gap-2 border-t border-edge p-3">
          <textarea className="input min-h-[44px]" rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a reply…" onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && body.trim()) send(); }} />
          <button className="btn btn-primary" disabled={busy || !body.trim()} onClick={send}>Send</button>
        </div>
      </div>
    )}</Query>
  );
}

function Compose({ open, onClose, presetTo }: { open: boolean; onClose: () => void; presetTo?: string | null }) {
  const contacts = useQuery({ queryKey: ["contacts"], queryFn: () => api.get("/contacts"), enabled: open });
  const [to, setTo] = useState<string[]>(presetTo ? [presetTo] : []); const [subject, setSubject] = useState(""); const [body, setBody] = useState("");
  const nav = useNavigate(); const t = useToast(); const qc = useQueryClient();
  const send = async () => { try { const r = await api.post("/threads", { to, subject, body }); onClose(); setTo([]); setSubject(""); setBody(""); qc.invalidateQueries({ queryKey: ["threads"] }); nav(`/messages/${r.id}`); } catch (e) { t.err(e); } };
  return (
    <Modal open={open} onClose={onClose} title="New message" footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!to.length || !subject || !body} onClick={send}>Send</button></>}>
      <div className="space-y-3">
        <Field label="To"><select multiple className="input h-32" value={to} onChange={(e) => setTo(Array.from(e.target.selectedOptions).map((o) => o.value))}>
          {(contacts.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name} ({c.role})</option>)}
        </select></Field>
        <Field label="Subject"><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label="Message"><textarea className="input min-h-[120px]" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
