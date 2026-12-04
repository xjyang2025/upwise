import React, { useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Confirm, Field, PageHeader, Section, useToast } from "../../components/ui";

export default function Settings() {
  const { user, refresh } = useAuth();
  const t = useToast();
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  if (!user) return null;
  const pref = async (k: string, v: boolean) => { try { await api.patch("/auth/prefs", { [k]: v }); await refresh(); } catch (e) { t.err(e); } };
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return t.err("The new passwords don't match.");
    setBusy(true);
    try { await api.post("/auth/password", { current: pw.current, next: pw.next }); setPw({ current: "", next: "", confirm: "" }); t.ok("Password changed. Other devices were signed out."); await refresh(); }
    catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const join = async () => { try { const r = await api.post("/join", { code }); t.ok(r.already ? `You're already in ${r.name}.` : `Joined ${r.name}!`); setCode(""); } catch (e) { t.err(e); } };
  return (
    <div className="space-y-5 max-w-2xl">
      <PageHeader icon="gear" tone="muted" title="Settings" sub={`${user.name} · ${user.email}`} />
      {!!user.must_change_password && <div className="card p-4 bg-warn-soft font-semibold">Please choose a new password — your account was set up with a temporary one.</div>}
      <Section title="Display & accessibility" icon="eye" tone="sky">
        {[["night", "Night mode", "Darker colours for evening study."], ["reduceMotion", "Reduce motion", "Turns off animations, including the pet's."], ["largeText", "Larger text", "Makes all text a little bigger."]].map(([k, l, d]) => (
          <label key={k} className="flex items-center justify-between gap-4 border-b border-edge/60 py-3 last:border-0">
            <span><span className="font-semibold block">{l}</span><span className="text-sm text-muted">{d}</span></span>
            <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--primary))]" checked={!!(user.prefs as any)[k]} onChange={(e) => pref(k, e.target.checked)} />
          </label>
        ))}
      </Section>
      {user.role === "student" && (
        <Section title="Join a class" icon="key" tone="butter">
          <div className="flex gap-2"><input className="input uppercase" placeholder="Class code, e.g. FR-0520" value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn btn-primary" disabled={code.length < 3} onClick={join}>Join</button></div>
        </Section>
      )}
      <Section title="Change password" icon="lock" tone="pink">
        <form onSubmit={change} className="grid gap-3 sm:grid-cols-3">
          <Field label="Current"><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="New"><input className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          <Field label="Confirm"><input className="input" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
          <div className="sm:col-span-3"><button className="btn btn-primary" disabled={busy || !pw.current || !pw.next}>Update password</button></div>
        </form>
      </Section>
    </div>
  );
}
