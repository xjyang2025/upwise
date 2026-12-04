// Sign in / sign up, with Sage the owl (covers its eyes while you type a password).
import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { Field, Icon, Logo, Owl, Svg } from "../../components/ui";
import { renderPet } from "../../pixel/pet.js";

function Scene({ owlPose, children }: { owlPose: string; children: React.ReactNode }) {
  const pub = useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-primary p-10 text-white">
        <Logo size={40} dark />
        <div className="relative">
          <h1 className="pixel text-4xl leading-tight">Learn it.<br />Level up.</h1>
          <p className="mt-4 max-w-md text-white/85 text-lg">Homework that marks itself (carefully), practice games made from your lessons, and a pixel pet who cheers you on.</p>
          <div className="mt-8 flex items-end gap-3">
            <Owl pose={owlPose} size={120} className="owl-bob" />
            <Svg html={renderPet({ skin: "cat_tabby", hat: "hat_beret" }, { size: 92, action: "wave" })} />
            <Svg html={renderPet({ skin: "dog_shiba", outfit: "outfit_scarf" }, { size: 92, action: "idle" })} />
            <Svg html={renderPet({ skin: "rabbit_lilac", accessory: "acc_flower" }, { size: 92, action: "idle" })} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          {[["Lessons this week", pub.data?.insights?.lessonsThisWeek], ["Hand-ins this week", pub.data?.insights?.submissionsThisWeek], ["Games played", pub.data?.insights?.activitiesCompleted]].map(([l, v]) => (
            <div key={l as string} className="rounded-[10px] bg-white/10 border-2 border-white/25 p-3"><div className="pixel text-2xl">{v ?? "–"}</div><div className="text-xs text-white/80 font-bold">{l}</div></div>
          ))}
        </div>
      </div>
      <div className="flex flex-col items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-6 flex items-center justify-between"><Logo size={34} /><Owl pose={owlPose} size={56} /></div>
          {pub.data?.centre?.name && <p className="text-sm font-bold text-muted mb-1">{pub.data.centre.name}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

export function Login() {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [pwFocus, setPwFocus] = useState(false); const [show, setShow] = useState(false);
  const nav = useNavigate(); const [sp] = useSearchParams(); const qc = useQueryClient();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api.post("/auth/login", { email, password }); qc.setQueryData(["me"], r.user); nav(sp.get("next") || "/", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't sign in."); }
    finally { setBusy(false); }
  };
  const demo = (e: string) => { setEmail(e); setPassword("Upwise2026!"); };
  return (
    <Scene owlPose={err ? "sad" : pwFocus ? (show ? "peek" : "cover") : "idle"}>
      <h2 className="h1 mb-1">Welcome back</h2>
      <p className="text-muted mb-6">Sign in to continue your learning journey.</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password">
          <div className="relative">
            <input className="input pr-16" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} onFocus={() => setPwFocus(true)} onBlur={() => setPwFocus(false)} required />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-extrabold text-primary-ink" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
          </div>
        </Field>
        {err && <p className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm font-bold text-danger anim-shake" role="alert">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="mt-5 text-sm text-muted">New here? <Link to="/register" className="link">Create an account</Link></p>
      <details className="mt-8 rounded-[10px] border border-edge bg-sunken p-3 text-sm">
        <summary className="cursor-pointer font-extrabold">Demo accounts</summary>
        <p className="mt-2 text-xs text-muted">This is demo data. Password for all: <code className="font-bold">Upwise2026!</code></p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[["Student · Mei", "mei.chen@upwise.demo"], ["Student · Sofia (new)", "sofia.lim@upwise.demo"], ["Teacher · Mr Koh", "daniel.koh@upwise.demo"], ["Teacher · Ms Tan", "rachel.tan@upwise.demo"], ["Admin · Grace", "grace.ho@upwise.demo"]].map(([l, e]) =>
            <button key={e} type="button" className="btn btn-soft btn-sm" onClick={() => demo(e)}>{l}</button>)}
        </div>
      </details>
    </Scene>
  );
}

export function Register() {
  const [f, setF] = useState({ role: "student", name: "", email: "", password: "", joinCode: "", centreCode: "", yearLevel: "" });
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [pwFocus, setPwFocus] = useState(false);
  const nav = useNavigate(); const qc = useQueryClient();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const rules = [[f.password.length >= 8, "8+ characters"], [/\d/.test(f.password), "a number"], [/[a-z]/.test(f.password) && /[A-Z]/.test(f.password), "upper & lower case"]] as const;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api.post("/auth/register", { ...f, joinCode: f.joinCode || undefined, centreCode: f.centreCode || undefined, yearLevel: f.yearLevel || undefined }); qc.setQueryData(["me"], r.user); nav(f.role === "student" ? "/adopt" : "/teach", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't create the account."); }
    finally { setBusy(false); }
  };
  return (
    <Scene owlPose={err ? "sad" : pwFocus ? "cover" : "idle"}>
      <h2 className="h1 mb-1">Create your account</h2>
      <p className="text-muted mb-5">Join your class with the code your teacher gave you.</p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {(["student", "teacher"] as const).map((r) => (
          <button key={r} type="button" onClick={() => setF({ ...f, role: r })} className={`btn ${f.role === r ? "btn-primary" : "btn-soft"}`} aria-pressed={f.role === r}>
            <Icon name={r === "student" ? "star" : "school"} size={14} /> I'm a {r}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <Field label="Full name"><input className="input" value={f.name} onChange={set("name")} autoComplete="name" /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={set("email")} autoComplete="email" /></Field>
        <Field label="Password" hint={<span className="flex flex-wrap gap-2">{rules.map(([ok, l]) => <span key={l} className={ok ? "text-success font-bold" : ""}>{ok ? "✓" : "○"} {l}</span>)}</span>}>
          <input className="input" type="password" value={f.password} onChange={set("password")} onFocus={() => setPwFocus(true)} onBlur={() => setPwFocus(false)} autoComplete="new-password" />
        </Field>
        {f.role === "student" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Class code" hint="Optional — you can join later."><input className="input uppercase" value={f.joinCode} onChange={set("joinCode")} placeholder="e.g. AM-0606" /></Field>
            <Field label="Year / grade"><input className="input" value={f.yearLevel} onChange={set("yearLevel")} placeholder="Year 10" /></Field>
          </div>
        ) : (
          <Field label="Centre code" hint="Your administrator gives you this."><input className="input uppercase" value={f.centreCode} onChange={set("centreCode")} /></Field>
        )}
        {err && <p className="rounded-[8px] bg-danger-soft px-3 py-2 text-sm font-bold text-danger" role="alert">{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      </form>
      <p className="mt-5 text-sm text-muted">Already have an account? <Link to="/login" className="link">Sign in</Link></p>
    </Scene>
  );
}
