import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { Chip, Confirm, Empty, Field, FileDrop, Icon, Modal, PageHeader, Query, StatusChip, Tabs, useToast, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

export function useMyCourses() {
  return useQuery({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
}

export default function TMaterials() { const t = useT();
  const q = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials"), refetchInterval: (qq) => ((qq.state.data as any[])?.some((m) => ["queued", "processing"].includes(m.analysis_status)) ? 4000 : false) });
  const [sp, setSp] = useSearchParams(); const [open, setOpen] = useState(sp.get("new") === "1"); const [del, setDel] = useState<any>(null);
  const [course, setCourse] = useState("");
  const courses = useMyCourses();
  const qc = useQueryClient(); const toast = useToast();
  const toggle = async (m: any) => { try { await api.patch(`/materials/${m.id}`, { visible: !m.visible }); qc.invalidateQueries({ queryKey: ["materials"] }); toast.ok(m.visible ? "Hidden from students." : "Visible to students — they've been notified."); } catch (e) { toast.err(e); } };
  const remove = async () => { try { await api.del(`/materials/${del.id}`); setDel(null); qc.invalidateQueries({ queryKey: ["materials"] }); } catch (e) { toast.err(e); } };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="file" tone="sky" title="Materials" sub="Upload notes, slides and worksheets. Each one can be turned into practice activities." actions={<button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="upload" size={14} /> {t("Upload")}</button>} />
      <Window title="Material library" icon="file" bar="sky-soft" fill  bodyClass="p-0">
      <div className="flex flex-wrap gap-1.5 border-b border-edge/60 p-3"><button className={`btn btn-sm ${!course ? "btn-primary" : "btn-soft"}`} onClick={() => setCourse("")}>{t("All courses")}</button>{(courses.data ?? []).map((c: any) => <button key={c.id} className={`btn btn-sm ${course === c.id ? "btn-primary" : "btn-soft"}`} onClick={() => setCourse(c.id)}><span className="max-w-[17rem] truncate">{c.name}</span></button>)}</div>
      <Query q={q}>{(list: any[]) => {
        const rows = list.filter((m) => !course || m.course_id === course);
        return rows.length === 0 ? <Empty title="No materials yet" icon="file" action={<button className="btn btn-primary" onClick={() => setOpen(true)}>{t("Upload your first")}</button>} /> : (
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("Material")}</th><th>{t("Course / topic")}</th><th>{t("Added")}</th><th>{t("Reading")}</th><th>{t("Activities")}</th><th>{t("Students")}</th><th /></tr></thead><tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td><Link className="link font-semibold" to={`/materials/${m.id}`}>{m.title}</Link><div className="text-xs text-muted">{t(m.kind)}{m.ext ? ` · ${m.ext.toUpperCase()}` : m.link_url ? ` · ${t("Link")}` : t(" · pasted text")}</div></td>
                <td className="text-sm">{m.course_name}<div className="text-xs text-muted">{m.topic_title ?? "—"}</div></td>
                <td className="whitespace-nowrap text-sm">{fmtDate(m.created_at)}</td>
                <td>{m.link_url && !m.file_id && m.analysis_status === "none" ? <span className="text-muted">—</span> : m.analysis_status === "done" ? <Chip tone="success">{t("Ready")}</Chip> : m.analysis_status === "failed" ? <span title={m.analysis_error ?? ""}><Chip tone="danger">{t("Couldn't read")}</Chip></span> : <StatusChip s="processing" />}</td>
                <td><Link className="link text-sm" to={`/teach/activities?material=${m.id}`}>{m.activities ? `${m.activities} · ` : ""}{t("Make one")}</Link></td>
                <td><button className={`chip ${m.visible ? "bg-success-soft text-success" : "bg-sunken text-muted border border-edge"}`} onClick={() => toggle(m)}>{m.visible ? t("Visible") : t("Hidden")}</button></td>
                <td><button className="btn btn-ghost btn-sm" aria-label={t("Delete")} onClick={() => setDel(m)}><Icon name="trash" size={14} /></button></td>
              </tr>))}
          </tbody></table></div>);
      }}</Query>
      </Window>
      <UploadMaterial open={open} onClose={() => { setOpen(false); if (sp.has("new")) setSp({}, { replace: true }); }} />
      <Confirm open={!!del} danger title={t("Delete “{title}”?", { title: del?.title ?? "" })} confirmLabel="Delete" onConfirm={remove} onClose={() => setDel(null)}>{t("Activities made from it are kept.")}</Confirm>
    </div>
  );
}

function UploadMaterial({ open, onClose }: { open: boolean; onClose: () => void }) { const t = useT();
  const courses = useMyCourses();
  const [f, setF] = useState({ course_id: "", topic_id: "", title: "", kind: "notes", description: "", visible: true, body_text: "", link_url: "" });
  const [file, setFile] = useState<File | null>(null); const [mode, setMode] = useState<"file" | "text" | "link">("file"); const [busy, setBusy] = useState(false);
  const qc = useQueryClient(); const toast = useToast();
  const course = (courses.data ?? []).find((c: any) => c.id === f.course_id);
  const save = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      for (const [k, v] of Object.entries(f)) if (v !== "" && !(k === "body_text" && mode !== "text") && !(k === "link_url" && mode !== "link")) fd.append(k, String(v));
      if (mode === "file" && file) fd.append("file", file);
      await api.upload("/materials", fd);
      toast.ok(mode === "link" ? "Link added." : "Uploaded. We're reading it now so you can make activities."); onClose(); setFile(null); setF({ ...f, title: "", description: "", body_text: "", link_url: "" });
      qc.invalidateQueries({ queryKey: ["materials"] });
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title="Upload material" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !f.course_id || !f.title || (mode === "file" ? !file : mode === "link" ? !/^https?:\/\/\S+\.\S+/i.test(f.link_url.trim()) : !f.body_text.trim())} onClick={save}>{busy ? t("Uploading…") : t("Upload")}</button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Course"><select className="input" value={f.course_id} onChange={(e) => setF({ ...f, course_id: e.target.value, topic_id: "" })}><option value="">{t("Choose…")}</option>{(courses.data ?? []).map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <Field label="Topic"><select className="input" value={f.topic_id} onChange={(e) => setF({ ...f, topic_id: e.target.value })} disabled={!course}><option value="">—</option>{(course?.topics ?? []).map((tp: any) => <option key={tp.id} value={tp.id}>{tp.title}</option>)}</select></Field>
          <Field label="Title"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Type"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{["notes", "slides", "worksheet", "reading", "vocabulary", "diagram", "guide", "other"].map((k) => <option key={k} value={k}>{t(k)}</option>)}</select></Field>
        </div>
        <Tabs tabs={[["file", "Upload a file"], ["text", "Paste text"], ["link", "Link"]]} value={mode} onChange={setMode} />
        {mode === "file" ? <><FileDrop accept=".pdf,.docx,.doc,.pptx,.png,.jpg,.jpeg,.webp,.txt" onFile={(x) => { setFile(x); if (!f.title) setF({ ...f, title: x.name.replace(/\.[^.]+$/, "") }); }} hint="PDF, Word, PowerPoint, images (read with OCR) or text." />{file && <p className="text-sm font-semibold">{file.name} · {(file.size / 1024).toFixed(0)} KB</p>}</>
          : mode === "link" ? <Field label="Web address" hint="YouTube, Vimeo, Bilibili and Google Drive videos play inside Upwise. Anything else opens in a new tab."><input className="input" type="url" inputMode="url" placeholder="https://" value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} /></Field>
          : <textarea className="input min-h-[11.25rem] font-mono text-sm" placeholder={t("Paste your notes here…")} value={f.body_text} onChange={(e) => setF({ ...f, body_text: e.target.value })} />}
        <Field label="Note for students (optional)"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={f.visible} onChange={(e) => setF({ ...f, visible: e.target.checked })} /> {t("Visible to students now (they'll be notified)")}</label>
      </div>
    </Modal>
  );
}
