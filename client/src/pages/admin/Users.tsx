// People: create, bulk import (validated before anything is created), edit roles, disable, reset passwords.
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { relTime } from "../../lib/format";
import { Chip, Confirm, Field, FileDrop, Icon, Modal, PageHeader, Query, Tabs, useToast, Window } from "../../components/ui";

export default function Users() {
  const [role, setRole] = useState<string>("student"); const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["admin-users", role, search], queryFn: () => api.get(`/admin/users?role=${role}${search ? `&q=${encodeURIComponent(search)}` : ""}`) });
  const [edit, setEdit] = useState<any>(null); const [imp, setImp] = useState(false);
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="users" tone="pink" title="People" sub="Students, teachers and admins at your centre." actions={<><button className="btn btn-soft" onClick={() => setImp(true)}><Icon name="upload" size={14} /> Import CSV</button><button data-tour="users-add" className="btn btn-primary" onClick={() => setEdit({ role })}><Icon name="plus" size={14} /> Add person</button></>} />
      <Window title="Directory" icon="users" bar="pink-soft" fill className="fit-body" bodyClass="p-0 !overflow-auto"
        actions={q.data ? <span className="font-sans text-[11px] text-muted">{q.data.length} {role === "student" ? "students" : role === "teacher" ? "teachers" : "admins"}</span> : null}>
      <div className="flex flex-wrap items-center gap-3 border-b border-edge/60 p-3">
        <Tabs tabs={[["student", "Students"], ["teacher", "Teachers"], ["admin", "Admins"]]} value={role as any} onChange={setRole} />
        <input className="input h-9 max-w-xs" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
      </div>
      <Query q={q}>{(rows: any[]) => (
        <div><table className="tbl">
          <thead><tr><th>Name</th><th>Email</th><th>{role === "student" ? "Classes" : role === "teacher" ? "Teaching" : ""}</th>{role === "student" && <th>Guardian</th>}<th>Last sign-in</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((u) => (
            <tr key={u.id}>
              <td className="font-semibold">{u.name}{u.must_change_password ? <Chip tone="info" className="ml-2">temp password</Chip> : null}</td>
              <td className="text-sm">{u.email}</td>
              <td className="text-sm">{u.classes ?? u.teaching ?? "—"}</td>
              {role === "student" && <td className="text-sm">{u.guardian_name ?? "—"}</td>}
              <td className="text-sm text-muted">{u.last_login ? relTime(u.last_login) : "Never"}</td>
              <td><Chip tone={u.status === "active" ? "success" : "muted"}>{u.status}</Chip></td>
              <td><button className="btn btn-ghost btn-sm" onClick={() => setEdit(u)}>Edit</button></td>
            </tr>))}
            {!rows.length && <tr><td colSpan={7} className="py-6 text-center text-muted">Nobody here yet.</td></tr>}
          </tbody></table></div>)}</Query>
      </Window>
      {edit && <UserModal u={edit} onClose={() => setEdit(null)} />}
      <ImportModal open={imp} onClose={() => setImp(false)} />
    </div>
  );
}

function UserModal({ u, onClose }: { u: any; onClose: () => void }) {
  const isNew = !u.id; const me = useAuth().user;
  const classes = useQuery({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const [f, setF] = useState<any>({ name: u.name ?? "", email: u.email ?? "", role: u.role ?? "student", year_level: u.year_level ?? "", guardian_name: u.guardian_name ?? "", guardian_email: u.guardian_email ?? "", guardian_phone: u.guardian_phone ?? "", class_ids: [] as string[] });
  const [temp, setTemp] = useState<string | null>(null); const [confirm, setConfirm] = useState<null | "disable" | "reset">(null);
  const t = useToast(); const qc = useQueryClient();
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const done = () => qc.invalidateQueries({ queryKey: ["admin-users"] });
  const save = async () => {
    try {
      const body: any = { name: f.name, email: f.email, role: f.role };
      if (f.role === "student") Object.assign(body, { year_level: f.year_level || null, guardian_name: f.guardian_name || null, guardian_email: f.guardian_email || "", guardian_phone: f.guardian_phone || null });
      if (isNew) { const r = await api.post("/admin/users", { ...body, class_ids: f.class_ids }); done(); if (r.temp_password) setTemp(r.temp_password); else onClose(); }
      else { await api.patch(`/admin/users/${u.id}`, body); t.ok("Saved."); done(); onClose(); }
    } catch (e) { t.err(e); }
  };
  const status = async () => { try { await api.patch(`/admin/users/${u.id}`, { status: u.status === "active" ? "disabled" : "active" }); t.ok(u.status === "active" ? "Account disabled and signed out." : "Account re-enabled."); done(); onClose(); } catch (e) { t.err(e); } };
  const reset = async () => { try { const r = await api.post(`/admin/users/${u.id}/reset-password`); setTemp(r.temp_password); setConfirm(null); done(); } catch (e) { t.err(e); } };
  if (temp) return (
    <Modal open onClose={onClose} title="Temporary password" footer={<button className="btn btn-primary" onClick={onClose}>Done</button>}>
      <p className="text-sm">Share this with {f.name} privately. They'll be asked to choose a new one when they sign in. It won't be shown again.</p>
      <div className="mt-3 flex items-center gap-2"><code className="pixel pxc bg-sunken px-3 py-2 text-lg">{temp}</code><button className="btn btn-soft btn-sm" onClick={() => { navigator.clipboard.writeText(temp); t.ok("Copied."); }}>Copy</button></div>
    </Modal>);
  return (
    <Modal open onClose={onClose} title={isNew ? "Add person" : `Edit ${u.name}`} footer={<>
      {!isNew && u.id !== me?.id && <button className="btn btn-ghost mr-auto text-danger" onClick={() => setConfirm("disable")}>{u.status === "active" ? "Disable" : "Enable"}</button>}
      {!isNew && <button className="btn btn-ghost" onClick={() => setConfirm("reset")}>Reset password</button>}
      <button className="btn btn-primary" disabled={!f.name || !f.email} onClick={save}>{isNew ? "Create" : "Save"}</button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Name"><input className="input" value={f.name} onChange={set("name")} /></Field><Field label="Email"><input className="input" type="email" value={f.email} onChange={set("email")} /></Field></div>
        <Field label="Role"><select className="input" value={f.role} onChange={set("role")} disabled={u.id === me?.id}><option value="student">Student</option><option value="teacher">Teacher</option><option value="admin">Administrator</option></select></Field>
        {f.role === "student" && <>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Year / grade"><input className="input" value={f.year_level} onChange={set("year_level")} /></Field><Field label="Guardian name"><input className="input" value={f.guardian_name} onChange={set("guardian_name")} /></Field>
            <Field label="Guardian email"><input className="input" type="email" value={f.guardian_email} onChange={set("guardian_email")} /></Field><Field label="Guardian phone"><input className="input" value={f.guardian_phone} onChange={set("guardian_phone")} /></Field></div>
          {isNew && <Field label="Enrol in classes"><div className="grid max-h-40 grid-cols-2 gap-1 overflow-auto">{(classes.data ?? []).map((k: any) => <label key={k.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.class_ids.includes(k.id)} onChange={(e) => setF({ ...f, class_ids: e.target.checked ? [...f.class_ids, k.id] : f.class_ids.filter((x: string) => x !== k.id) })} />{k.name}</label>)}</div></Field>}
        </>}
        {isNew && <p className="text-xs text-muted">A temporary password is generated and shown once.</p>}
      </div>
      <Confirm open={confirm === "disable"} danger title={`${u.status === "active" ? "Disable" : "Enable"} ${u.name}?`} onClose={() => setConfirm(null)} onConfirm={status}>{u.status === "active" ? "They'll be signed out and can't sign in. Their work is kept." : "They'll be able to sign in again."}</Confirm>
      <Confirm open={confirm === "reset"} title="Reset password?" onClose={() => setConfirm(null)} onConfirm={reset}>They'll be signed out everywhere and given a temporary password.</Confirm>
    </Modal>
  );
}

// Minimal CSV parser with quoted-field support.
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<any[]>([]); const [check, setCheck] = useState<any>(null); const [result, setResult] = useState<any>(null);
  const t = useToast(); const qc = useQueryClient();
  const load = async (f: File) => { const r = parseCsv(await f.text()); setRows(r); setResult(null); try { setCheck(await api.post("/admin/users/import", { rows: r, dry_run: true })); } catch (e) { t.err(e); } };
  const go = async () => { try { const r = await api.post("/admin/users/import", { rows }); setResult(r); qc.invalidateQueries({ queryKey: ["admin-users"] }); } catch (e) { t.err(e); } };
  const close = () => { setRows([]); setCheck(null); setResult(null); onClose(); };
  const download = () => { const csv = ["email,temp_password", ...result.created.map((c: any) => `${c.email},${c.temp_password}`)].join("\n"); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = "new-accounts.csv"; a.click(); };
  return (
    <Modal open={open} onClose={close} wide title="Import people from CSV" footer={result ? <button className="btn btn-primary" onClick={close}>Done</button> : <><button className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={!check?.ok} onClick={go}>Create {check?.valid ?? 0} accounts</button></>}>
      {result ? (<div className="space-y-2"><p className="font-semibold">Created {result.created.length} accounts.</p><p className="text-sm">Download their temporary passwords now — they won't be shown again.</p><button className="btn btn-soft" onClick={download}>Download passwords (CSV)</button></div>) : (
        <div className="space-y-3">
          <p className="text-sm">Columns: <code>name, email, role, year_level, guardian_name, guardian_email, guardian_phone, classes</code> (classes separated by <code>;</code>, by name or join code). Every row is checked first; nothing is created if any row has a problem.</p>
          <FileDrop accept=".csv,text/csv" onFile={load} label="Choose a CSV file" />
          {check && (check.ok ? <p className="pxc bg-success-soft p-2 text-sm font-semibold">All {check.valid} rows look good.</p> : <div className="pxc bg-danger-soft p-2 text-sm"><p className="font-semibold">{check.errors.length} problem{check.errors.length > 1 ? "s" : ""} to fix:</p><ul className="list-disc pl-5">{check.errors.slice(0, 20).map((e: any) => <li key={e.row}>Row {e.row}: {e.error}</li>)}</ul></div>)}
          {rows.length > 0 && <p className="text-xs text-muted">{rows.length} rows read.</p>}
        </div>)}
    </Modal>
  );
}
