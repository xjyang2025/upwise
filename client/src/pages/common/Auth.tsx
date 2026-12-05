// Sign in / sign up: a clean, centred card on a soft background, with the sticker logo, a language switch and
// the three pets peeking over the card.
import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { useLang, useT } from "../../lib/i18n";
import { Field, Icon, Logo, Svg } from "../../components/ui";
import { LangPicker } from "../../components/LangPicker";
import { InstallButton } from "../../components/Install";
import { renderPet } from "../../pixel/pet.js";

const PETS = [
  { skin: "cat_tabby", hat: "hat_beret" },
  { skin: "dog_shiba", outfit: "outfit_scarf" },
  { skin: "rabbit_lilac", accessory: "acc_flower" },
];

function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { lang } = useLang();
  const pub = useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });
  return (
    <div className="auth-bg relative flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <Logo size={36} />
        <div className="flex flex-wrap items-center gap-2"><InstallButton /><LangPicker /></div>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-12 pt-4">
        <p className="mb-16 text-center text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
          {lang === "zh" ? "学习，升级。" : "Learn it. Level up."}
        </p>
        <div className="relative w-full max-w-[420px]">
          <div className="pointer-events-none absolute -top-[46px] left-1/2 flex -translate-x-1/2 items-end gap-1" aria-hidden="true">
            {PETS.map((p, i) => <Svg key={i} html={renderPet(p, { size: 56, action: i === 0 ? "wave" : "idle" })} />)}
          </div>
          <div className="auth-card relative bg-surface p-6 sm:p-8">
            {pub.data?.centre?.name && <p className="eyebrow mb-2 flex items-center gap-1.5"><Icon name="school" size={12} />{pub.data.centre.name}</p>}
            {children}
          </div>
        </div>
      </main>
      <footer className="pb-5 text-center text-xs text-faint">© Upwise · {t("Your cosy study corner")}</footer>
    </div>
  );
}

export function Login() {
  const t = useT();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [show, setShow] = useState(false);
  const nav = useNavigate(); const [sp] = useSearchParams(); const qc = useQueryClient();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api.post("/auth/login", { email, password }); qc.setQueryData(["me"], r.user); nav(sp.get("next") || "/", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Couldn't sign in.")); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout>
      <h2 className="mb-1 font-sans text-2xl font-extrabold tracking-tight">{t("Welcome back")}</h2>
      <p className="text-muted mb-6">{t("Sign in to continue your learning journey.")}</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t("Email")}><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label={t("Password")}>
          <div className="relative">
            <input className="input pr-16" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-primary-ink" onClick={() => setShow(!show)}>{show ? t("Hide") : t("Show")}</button>
          </div>
        </Field>
        {err && <p className="flex items-center gap-2 pxc border-2 border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink anim-shake" role="alert"><Icon name="alert" size={14} />{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !email || !password}>{busy ? t("Signing in…") : t("Sign in")}</button>
      </form>
      <p className="mt-5 text-sm text-muted">{t("New here?")} <Link to="/register" className="link">{t("Create an account")}</Link></p>
    </AuthLayout>
  );
}

export function Register() {
  const t = useT();
  const [f, setF] = useState({ role: "student", name: "", email: "", password: "", joinCode: "", centreCode: "", yearLevel: "" });
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const nav = useNavigate(); const qc = useQueryClient();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const rules = [[f.password.length >= 8, "8+ characters"], [/\d/.test(f.password), "a number"], [/[a-z]/.test(f.password) && /[A-Z]/.test(f.password), "upper & lower case"]] as const;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api.post("/auth/register", { ...f, joinCode: f.joinCode || undefined, centreCode: f.centreCode || undefined, yearLevel: f.yearLevel || undefined }); qc.setQueryData(["me"], r.user); nav("/welcome", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Couldn't create the account.")); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout>
      <h2 className="mb-1 font-sans text-2xl font-extrabold tracking-tight">{t("Create your account")}</h2>
      <p className="text-muted mb-5">{t("Join your class with the code your teacher gave you.")}</p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {(["student", "teacher"] as const).map((r) => (
          <button key={r} type="button" onClick={() => setF({ ...f, role: r })} className={`btn ${f.role === r ? "btn-primary" : "btn-soft"}`} aria-pressed={f.role === r}>
            <Icon name={r === "student" ? "star" : "school"} size={14} /> {t(r === "student" ? "I'm a student" : "I'm a teacher")}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-3.5" noValidate>
        <Field label={t("Full name")}><input className="input" value={f.name} onChange={set("name")} autoComplete="name" /></Field>
        <Field label={t("Email")}><input className="input" type="email" value={f.email} onChange={set("email")} autoComplete="email" /></Field>
        <Field label={t("Password")} hint={<span className="flex flex-wrap gap-2" aria-label={t("Password rules")}>{rules.map(([ok, l]) => <span key={l} className={`inline-flex items-center gap-1 ${ok ? "text-success-ink font-semibold" : ""}`}><span className={`grid h-3.5 w-3.5 place-items-center border-2 ${ok ? "border-success bg-success text-white" : "border-edge"}`}>{ok && <Icon name="check" size={8} />}</span>{t(l)}</span>)}</span>}>
          <input className="input" type="password" value={f.password} onChange={set("password")} autoComplete="new-password" />
        </Field>
        {f.role === "student" ? (
          <Field label={t("Class code")} hint={t("Optional — you can join later.")}><input className="input uppercase" value={f.joinCode} onChange={set("joinCode")} placeholder={t("e.g. AM-0606")} /></Field>
        ) : (
          <Field label={t("Centre code")} hint={t("Your administrator gives you this.")}><input className="input uppercase" value={f.centreCode} onChange={set("centreCode")} /></Field>
        )}
        {err && <p className="flex items-center gap-2 pxc border-2 border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" role="alert"><Icon name="alert" size={14} />{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? t("Creating…") : t("Create account")}</button>
      </form>
      <p className="mt-5 text-sm text-muted">{t("Already have an account?")} <Link to="/login" className="link">{t("Sign in")}</Link></p>
    </AuthLayout>
  );
}
