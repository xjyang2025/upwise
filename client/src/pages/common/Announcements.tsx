import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { relTime } from "../../lib/format";
import { Chip, Cols, Confirm, Empty, Field, Icon, Modal, PageHeader, Query, useToast, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

/** The Audience list holds groups and classes together: "all", "teachers", "students", or a class id. */
const GROUPS: Record<string, string> = { all: "Whole centre", teachers: "Teachers only", students: "Students only" };

export default function Announcements() { const t = useT();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["announcements"], queryFn: () => api.get("/announcements") });
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes"), enabled: user?.role !== "student" });
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState(sp.get("new") === "1" && user?.role !== "student"); const [edit, setEdit] = useState<string | null>(null); const [gone, setGone] = useState<any>(null);
  const BLANK = { to: user?.role === "admin" ? "all" : "", title: "", body: "", pinned: false, notify_guardians: false };
  const close = () => { setOpen(false); setEdit(null); setF(BLANK); if (sp.has("new")) setSp({}, { replace: true }); };
  const startEdit = (a: any) => { setEdit(a.id); setF({ to: a.class_id ?? a.audience, title: a.title, body: a.body, pinned: !!a.pinned, notify_guardians: false }); setOpen(true); };
  const [f, setF] = useState(BLANK);
  const qc = useQueryClient(); const toast = useToast();
  const post = async () => {
    try {
      if (edit) { await api.patch(`/announcements/${edit}`, { title: f.title, body: f.body, pinned: f.pinned }); toast.ok("Announcement updated."); close(); qc.invalidateQueries({ queryKey: ["announcements"] }); return; }
      const r = await api.post("/announcements", { title: f.title, body: f.body, pinned: f.pinned, notify_guardians: f.notify_guardians, ...(GROUPS[f.to] ? { audience: f.to } : { class_id: f.to }) });
      toast.ok([t("Posted to {n} people.", { n: r.notified }), f.notify_guardians && (r.email_configured ? t("Emails sent: {n}.", { n: r.emails.sent }) : t("Guardian emails were logged but not sent: email (SMTP) isn't configured."))].filter(Boolean).join(" "));
      close(); qc.invalidateQueries({ queryKey: ["announcements"] });
    } catch (e) { toast.err(e); }
  };
  const del = async (id: string) => { try { await api.del(`/announcements/${id}`); qc.invalidateQueries({ queryKey: ["announcements"] }); } catch (e) { toast.err(e); } };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="pin" tone="pink" title="Announcements" sub="News for the whole centre and for each class. Pinned notes stay at the top." actions={user?.role !== "student" && <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={14} /> {t("New announcement")}</button>} />
      <Window title="Noticeboard" icon="pin" bar="pink-soft" fill  bodyClass="p-3 sm:p-4">
      <Query q={q}>{(items: any[]) => items.length === 0 ? <Empty title="No announcements yet" icon="pin">{user?.role === "student" ? t("News from your teachers and the centre will appear here.") : t("Post one with New announcement.")}</Empty> : (
        <Cols cols={{ xs: 1, md: 2, xxl: 3 }}>
          {items.map((a) => (
            <article key={a.id} className={`h-full ${a.pinned ? "note bg-butter-soft text-ink" : "card p-4"}`}>
              <div className="flex flex-wrap items-center gap-2 mb-1">{a.pinned ? <Chip tone="pink"><Icon name="pin" size={11} />{t("Pinned")}</Chip> : null}<Chip tone={a.class_name ? "info" : "lilac"}>{a.class_name ?? t(GROUPS[a.audience] ?? GROUPS.all)}</Chip><span className="text-xs text-muted">{a.author} · {relTime(a.created_at)}</span>
                {(user?.role === "admin" || a.author_id === user?.id) && <span className="ml-auto flex gap-1"><button className="btn-quiet" onClick={() => startEdit(a)}>{t("Edit")}</button><button className="btn-quiet" onClick={() => setGone(a)}>{t("Delete")}</button></span>}</div>
              <h3 className="font-semibold text-lg">{a.title}</h3>
              <p className="whitespace-pre-wrap text-sm mt-1">{a.body}</p>
            </article>
          ))}
        </Cols>)}</Query>
      </Window>
      <Confirm open={!!gone} danger title={t("Delete “{title}”?", { title: gone?.title ?? "" })} confirmLabel="Delete" onClose={() => setGone(null)} onConfirm={async () => { await del(gone.id); setGone(null); }}>{t("It disappears for everyone.")}</Confirm>
      <Modal open={open} onClose={close} title={edit ? "Edit announcement" : "New announcement"} footer={<><button className="btn btn-ghost" onClick={close}>{t("Cancel")}</button><button className="btn btn-primary" disabled={!f.title.trim() || !f.body.trim() || (!edit && !f.to)} onClick={post}>{t(edit ? "Save" : "Post")}</button></>}>
        <div className="space-y-3">
          <Field label="Audience"><select className="input" disabled={!!edit} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value, notify_guardians: e.target.value !== "teachers" && f.notify_guardians })}>
            {user?.role === "admin" && Object.entries(GROUPS).map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}
            {user?.role !== "admin" && <option value="" disabled>{t("Choose a class…")}</option>}
            {(classes.data ?? []).map((k: any) => <option key={k.id} value={k.id}>{k.name}</option>)}
          </select></Field>
          <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Message"><textarea className="input min-h-[7.5rem]" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} /> {t("Pin to top")}</label>
          {!edit && f.to !== "teachers" && <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.notify_guardians} onChange={(e) => setF({ ...f, notify_guardians: e.target.checked })} /> {t("Also email parents/guardians")}</label>}
        </div>
      </Modal>
    </div>
  );
}
