import React, { useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Field, Icon, PageHeader, Section, useToast } from "../../components/ui";
import { useTour } from "../../components/Tour";
import { useLang, useT } from "../../lib/i18n";
import { LangCards } from "../../components/LangPicker";
import { InstallCard } from "../../components/Install";

export default function Settings() {
  const { user, refresh } = useAuth();
  const t = useToast();
  const tr = useT();
  const { lang } = useLang();
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const { openHelp, available, start } = useTour();
  if (!user) return null;
  const pref = async (k: string, v: boolean) => { try { await api.patch("/auth/prefs", { [k]: v }); await refresh(); } catch (e) { t.err(e); } };
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return t.err(tr("The new passwords don't match."));
    setBusy(true);
    try { await api.post("/auth/password", { current: pw.current, next: pw.next }); setPw({ current: "", next: "", confirm: "" }); t.ok(tr("Password changed. Other devices were signed out.")); await refresh(); }
    catch (e) { t.err(e); } finally { setBusy(false); }
  };
  const join = async () => { try { const r = await api.post("/join", { code }); t.ok(r.already ? `You're already in ${r.name}.` : `Joined ${r.name}!`); setCode(""); } catch (e) { t.err(e); } };
  return (
    <div className="max-w-6xl">
      <PageHeader icon="gear" tone="muted" title="Settings" sub={`${user.name} · ${user.email}`} />
      {!!user.must_change_password && <div className="card mb-4 p-4 bg-warn-soft font-semibold">{tr("Please choose a new password — your account was set up with a temporary one.")}</div>}
      <div className="row g-4 items-start">
      <div className="col-lg-6 space-y-4">
      <Section title="Display & accessibility" icon="eye" tone="sky">
        {[["night", "Night mode", "Darker colours for evening study."], ["reduceMotion", "Reduce motion", "Turns off animations, including the pet's."], ["largeText", "Larger text", "Makes all text a little bigger."]].map(([k, l, d]) => (
          <label key={k} className="flex items-center justify-between gap-4 border-b border-edge/60 py-3 last:border-0">
            <span><span className="font-semibold block">{tr(l)}</span><span className="text-sm text-muted">{tr(d)}</span></span>
            <input type="checkbox" className="switch" checked={!!(user.prefs as any)[k]} onChange={(e) => pref(k, e.target.checked)} />
          </label>
        ))}
      </Section>
      <Section title="Language" icon="globe" tone="lilac" ><LangCards />{user && user.role !== "student" && lang === "zh" && <p className="mt-3 text-sm text-muted">教师和管理员页面目前只有部分翻译，部分内容会显示为英文。Teacher and admin screens are only partly translated, so some text stays in English.</p>}</Section>
      <Section title="Guides & help" icon="help" tone="butter" sub="Walkthroughs show the first time you open each page.">
        <div className="flex flex-wrap gap-2">
          {available && <button className="btn btn-soft btn-sm" onClick={() => start(available.id)}><Icon name="play" size={13} />{tr("Replay this page's guide")}</button>}
          <button className="btn btn-primary btn-sm" onClick={openHelp}><Icon name="book" size={13} />{tr("Open all guides")}</button>
        </div>
      </Section>
      </div>
      <div className="col-lg-6 space-y-4">
      <Section title="App" icon="download" tone="primary"><InstallCard /></Section>
      {user.role === "student" && (
        <Section title="Join a class" icon="key" tone="butter">
          <div className="flex gap-2"><input className="input uppercase" placeholder={tr("Class code, e.g. ABC-1234")} value={code} onChange={(e) => setCode(e.target.value)} /><button className="btn btn-primary" disabled={code.length < 3} onClick={join}>{tr("Join")}</button></div>
        </Section>
      )}
      <Section title="Change password" icon="lock" tone="pink">
        <form onSubmit={change} className="grid gap-3 sm:grid-cols-3">
          <Field label="Current"><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="New"><input className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          <Field label="Confirm"><input className="input" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
          <div className="sm:col-span-3"><button className="btn btn-primary" disabled={busy || !pw.current || !pw.next}>{tr("Update password")}</button></div>
        </form>
      </Section>
      </div>
      </div>
    </div>
  );
}
