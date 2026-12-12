import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { relTime } from "../../lib/format";
import { Chip, Cols, Empty, Field, Icon, Modal, PageHeader, Query, useToast, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Announcements() { const t = useT();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["announcements"], queryFn: () => api.get("/announcements") });
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes"), enabled: user?.role !== "student" });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ class_id: "", title: "", body: "", pinned: false, notify_guardians: false });
  const qc = useQueryClient(); const toast = useToast();
  const post = async () => {
    try {
      const r = await api.post("/announcements", { ...f, class_id: f.class_id || null });
      toast.ok(`Posted to ${r.notified} people.${f.notify_guardians ? r.email_configured ? ` Emails sent: ${r.emails.sent}.` : " Guardian emails were logged but not sent: email (SMTP) isn't configured." : ""}`);
      setOpen(false); setF({ class_id: "", title: "", body: "", pinned: false, notify_guardians: false }); qc.invalidateQueries({ queryKey: ["announcements"] });
    } catch (e) { toast.err(e); }
  };
  const del = async (id: string) => { try { await api.del(`/announcements/${id}`); qc.invalidateQueries({ queryKey: ["announcements"] }); } catch (e) { toast.err(e); } };
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="pin" tone="pink" title="Announcements" sub="News for the whole centre and for each class. Pinned notes stay at the top." actions={user?.role !== "student" && <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={14} /> {t("New announcement")}</button>} />
      <Window title="Noticeboard" icon="pin" bar="pink-soft" fill className="fit-body" bodyClass="p-3 sm:p-4">
      <Query q={q}>{(items: any[]) => items.length === 0 ? <Empty title="No announcements yet" icon="pin">{user?.role === "student" ? t("News from your teachers and the centre will appear here.") : t("Post one with New announcement.")}</Empty> : (
        <Cols cols={{ xs: 1, md: 2, xxl: 3 }}>
          {items.map((a) => (
            <article key={a.id} className={`h-full ${a.pinned ? "note bg-butter-soft text-ink" : "card p-4"}`}>
              <div className="flex flex-wrap items-center gap-2 mb-1">{a.pinned ? <Chip tone="pink"><Icon name="pin" size={11} />{t("Pinned")}</Chip> : null}<Chip tone={a.class_name ? "info" : "lilac"}>{a.class_name ?? t("Whole centre")}</Chip><span className="text-xs text-muted">{a.author} · {relTime(a.created_at)}</span>
                {(user?.role === "admin" || a.author_id === user?.id) && <button className="ml-auto link text-xs" onClick={() => del(a.id)}>{t("Delete")}</button>}</div>
              <h3 className="font-semibold text-lg">{a.title}</h3>
              <p className="whitespace-pre-wrap text-sm mt-1">{a.body}</p>
            </article>
          ))}
        </Cols>)}</Query>
      </Window>
      <Modal open={open} onClose={() => setOpen(false)} title="New announcement" footer={<><button className="btn btn-ghost" onClick={() => setOpen(false)}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!f.title || !f.body} onClick={post}>{t("Post")}</button></>}>
        <div className="space-y-3">
          <Field label="Audience"><select className="input" value={f.class_id} onChange={(e) => setF({ ...f, class_id: e.target.value })}>
            {user?.role === "admin" && <option value="">{t("Whole centre")}</option>}
            {user?.role !== "admin" && <option value="" disabled>{t("Choose a class…")}</option>}
            {(classes.data ?? []).map((k: any) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select></Field>
          <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Message"><textarea className="input min-h-[120px]" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} /> {t("Pin to top")}</label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.notify_guardians} onChange={(e) => setF({ ...f, notify_guardians: e.target.checked })} /> {t("Also email parents/guardians")}</label>
        </div>
      </Modal>
    </div>
  );
}
