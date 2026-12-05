// Sign in / sign up, with Sage the owl (covers its eyes while you type a password).
import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { Field, Icon, IconName, IconTile, Logo, Owl, Scene, Sign, Svg, WordChips } from "../../components/ui";
import { renderPet } from "../../pixel/pet.js";

function AuthLayout({ owlPose, children }: { owlPose: string; children: React.ReactNode }) {
  const pub = useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });
  const stats: [string, number | undefined, IconName, string][] = [
    ["Lessons this week", pub.data?.insights?.lessonsThisWeek, "calendar", "sky"],
    ["Hand-ins this week", pub.data?.insights?.submissionsThisWeek, "inbox", "pink"],
    ["Games played", pub.data?.insights?.activitiesCompleted, "puzzle", "lilac"],
  ];
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr]">
      <div className="hero-dusk relative hidden min-h-screen flex-col overflow-hidden p-10 lg:flex" style={{ borderRight: "3px solid rgb(14 10 34)" }}>
        <div className="relative flex items-center justify-between"><Logo size={36} dark light /><span className="chip bg-white/10 text-white/85" style={{ border: "2px solid rgb(255 255 255 / .2)" }}><Icon name="moon" size={11} />Your cosy study corner</span></div>
        <div className="relative mt-12 flex flex-col items-start">
          <Sign className="-rotate-1"><span className="text-[44px] leading-none">Upwise</span></Sign>
          <WordChips className="mt-6" size="text-[30px]" words={["Learn", "it.", ["Level", "pk"], "up."]} />
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-white/85">Homework that marks itself (carefully), practice games made from your lessons, and a pixel pet who cheers you on.</p>
          <div className="mt-7 grid w-full max-w-lg grid-cols-3 gap-3">
            {stats.map(([l, v, ic, t]) => (
              <div key={l} className="pxc2 bg-white/10 p-3 backdrop-blur-sm" style={{ border: "2px solid rgb(255 255 255 / .22)" }}><IconTile name={ic} tone={t as any} size={30} /><div className="mt-2 font-pixel text-2xl leading-none text-white">{v ?? "–"}</div><div className="mt-1 text-xs text-white/70">{l}</div></div>
            ))}
          </div>
        </div>
        <div className="flex-1" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[170px]"><Scene kind="hills" className="h-full w-full" /></div>
        <div className="relative flex items-end gap-2 pl-[38%]" aria-hidden="true">
          <Owl pose={owlPose} size={96} className="owl-bob" />
          <Svg html={renderPet({ skin: "cat_tabby", hat: "hat_beret" }, { size: 84, action: "wave" })} />
          <Svg html={renderPet({ skin: "dog_shiba", outfit: "outfit_scarf" }, { size: 84, action: "idle" })} />
          <Svg html={renderPet({ skin: "rabbit_lilac", accessory: "acc_flower" }, { size: 84, action: "idle" })} />
        </div>
      </div>
      <div className="flex flex-col">
        <div className="hero-dusk relative h-36 overflow-hidden lg:hidden" style={{ borderBottom: "3px solid rgb(14 10 34)" }}>
          <Scene kind="hills" className="absolute inset-0 h-full w-full" />
          <div className="relative flex items-start justify-between p-4"><Logo size={30} dark light /><Owl pose={owlPose} size={60} className="owl-bob" /></div>
        </div>
        <div className="flex flex-1 items-center justify-center p-5 sm:p-10">
          <div className="w-full max-w-md px-card p-6 sm:p-8 pop-in">
            {pub.data?.centre?.name && <p className="eyebrow mb-2 flex items-center gap-1.5"><Icon name="school" size={12} />{pub.data.centre.name}</p>}
            {children}
          </div>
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
    <AuthLayout owlPose={err ? "sad" : pwFocus ? (show ? "peek" : "cover") : "idle"}>
      <h2 className="h1 mb-1">Welcome back</h2>
      <p className="text-muted mb-6">Sign in to continue your learning journey.</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Password">
          <div className="relative">
            <input className="input pr-16" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} onFocus={() => setPwFocus(true)} onBlur={() => setPwFocus(false)} required />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-primary-ink" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
          </div>
        </Field>
        {err && <p className="flex items-center gap-2 pxc border-2 border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink anim-shake" role="alert"><Icon name="alert" size={14} />{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p className="mt-5 text-sm text-muted">New here? <Link to="/register" className="link">Create an account</Link></p>
      <details className="mt-6 card-flat p-3 text-sm">
        <summary className="flex cursor-pointer items-center gap-2 font-semibold"><Icon name="key" size={14} />Demo accounts</summary>
        <p className="mt-2 text-xs text-muted">This is demo data. Password for all: <code className="kbd">Upwise2026!</code></p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {[["Student · Mei", "mei.chen@upwise.demo"], ["Student · Sofia (new)", "sofia.lim@upwise.demo"], ["Teacher · Mr Koh", "daniel.koh@upwise.demo"], ["Teacher · Ms Tan", "rachel.tan@upwise.demo"], ["Admin · Grace", "grace.ho@upwise.demo"]].map(([l, e]) =>
            <button key={e} type="button" className="btn btn-soft btn-sm" onClick={() => demo(e)}>{l}</button>)}
        </div>
      </details>
    </AuthLayout>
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
    <AuthLayout owlPose={err ? "sad" : pwFocus ? "cover" : "idle"}>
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
        <Field label="Password" hint={<span className="flex flex-wrap gap-2">{rules.map(([ok, l]) => <span key={l} className={`inline-flex items-center gap-1 ${ok ? "text-success-ink font-semibold" : ""}`}><span className={`grid h-3.5 w-3.5 place-items-center border-2 ${ok ? "border-success bg-success text-white" : "border-edge"}`}>{ok && <Icon name="check" size={8} />}</span>{l}</span>)}</span>}>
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
        {err && <p className="flex items-center gap-2 pxc border-2 border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" role="alert"><Icon name="alert" size={14} />{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
      </form>
      <p className="mt-5 text-sm text-muted">Already have an account? <Link to="/login" className="link">Sign in</Link></p>
    </AuthLayout>
  );
}
