// Sign in, sign up and password pages: the form on paper, beside the pets and their home.
import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { tr, useT } from "../../lib/i18n";
import { Field, Icon, Logo } from "../../components/ui";
import { LangPicker } from "../../components/LangPicker";
import { InstallButton } from "../../components/Install";
import { PetSprite, RoomStage, SHOW_ROOM, showItems } from "../../components/Pet";

const usePublic = () => useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });

function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const pub = usePublic();
  const perks: [string, string][] = [["note", "Homework, essays and quizzes in one place"], ["puzzle", "Practice games that remember your mistakes"], ["paw", "A study pet that grows as you learn"]];
  return (
    <div className="safe-top flex min-h-screen flex-col bg-canvas lg:h-screen lg:flex-row">
      <div className={`relative h-36 shrink-0 overflow-hidden sm:h-44 lg:order-2 lg:h-auto lg:flex-1 lg:p-3`}>
        <div className="absolute inset-0 overflow-hidden lg:inset-3 lg:rounded-[1.75rem]">
          <div className="cover vt-scene h-full !rounded-none !border-0 lg:!rounded-[1.75rem]" aria-hidden="true">
            <div className="absolute bottom-0 left-1/2 w-full max-w-[60rem] -translate-x-1/2 lg:bottom-10 lg:w-[86%] lg:overflow-hidden lg:rounded-[1.25rem] lg:shadow-lift"><RoomStage fit layout={SHOW_ROOM} items={showItems(SHOW_ROOM)} pet={<PetSprite look={{ breed: "cat_tabby" }} anim="happy" size="100%" />} /></div>
          </div>
        </div>
        <div className="relative hidden p-10 xl:p-14 lg:block">
          <p className="max-w-[34rem] font-display text-[2.75rem] font-extrabold leading-[1.06] tracking-tight xl:text-[3.25rem]">{t("A calmer place to learn, and to teach.")}</p>
          <ul className="mt-6 space-y-2.5">
            {perks.map(([ic, l]) => <li key={l} className="flex items-center gap-3 text-base font-semibold"><Icon name={ic} size={18} />{t(l)}</li>)}
          </ul>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col lg:w-[33rem] lg:flex-none lg:overflow-y-auto">
        <header className="flex items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link to="/" className="vt-logo" aria-label={t("About Upwise")}><Logo size={36} /></Link>
          <div className="flex items-center gap-2"><InstallButton /><LangPicker /></div>
        </header>
        <main className="mx-auto flex w-full max-w-[27rem] flex-1 flex-col justify-center px-5 pb-8 sm:px-6">
          {pub.data?.centre?.name && <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-muted"><Icon name="school" size={14} />{pub.data.centre.name}</p>}
          {children}
        </main>
        <footer className="px-6 pb-5 text-center text-xs text-faint">{t("© Upwise ·")} {t("Your cosy study corner")}</footer>
      </div>
    </div>
  );
}

/** The sample centre's two front doors. Shown only when the server says this is a sample centre. */
function DemoDoors() {
  const t = useT(); const pub = usePublic(); const qc = useQueryClient(); const nav = useNavigate();
  const [busy, setBusy] = useState(""); const [err, setErr] = useState<string | null>(null);
  const demo = pub.data?.demo;
  if (!demo) return null;
  const enter = async (role: "teacher" | "student") => {
    setBusy(role); setErr(null);
    try { const r = await api.post("/auth/demo", { role }); qc.clear(); qc.setQueryData(["me"], r.user); nav("/", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Couldn't sign in.")); setBusy(""); }
  };
  return (
    <section className="mb-6">
      <h2 className="h2">{t("Look around the sample")}</h2>
      <p className="mt-1 text-sm text-muted">{t("Real features, made-up people. Change anything you like.")}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {([["teacher", "school", "sky", "Enter as a tutor"], ["student", "cap", "sage", "Enter as a student"]] as const).filter(([r]) => demo[r]).map(([role, icon, tone, label]) => (
          <button key={role} type="button" disabled={!!busy} onClick={() => enter(role)} className={`card lift flex flex-col items-start gap-2 p-4 text-left bg-${tone}-soft`}>
            <Icon name={icon} size={24} className={`text-${tone}-ink`} />
            <span className="font-display font-extrabold leading-tight">{busy === role ? t("Signing in…") : t(label)}</span>
            <span className="text-sm text-muted">{demo[role]}</span>
          </button>
        ))}
      </div>
      <ErrLine err={err} />
      <div className="mt-6 flex items-center gap-3 text-sm text-faint"><span className="h-px flex-1 bg-line" />{t("or use your own account")}<span className="h-px flex-1 bg-line" /></div>
    </section>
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
      <DemoDoors />
      <h1 className="h1 mb-1">{t("Welcome back")}</h1>
      <p className="text-muted mb-6">{t("Sign in to continue your learning journey.")}</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t("Email")}><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-2"><label htmlFor="login-pw" className="label !mb-0">{t("Password")}</label><Link to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`} className="link text-xs font-semibold">{t("Forgot password?")}</Link></div>
          <div className="relative">
            <input id="login-pw" className="input pr-16" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-primary-ink" onClick={() => setShow(!show)}>{show ? t("Hide") : t("Show")}</button>
          </div>
        </div>
        {err && <p className="flex items-center gap-2 rounded-xl border border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink anim-shake" role="alert"><Icon name="alert" size={14} />{tr(err)}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !email || !password}>{busy ? t("Signing in…") : t("Sign in")}</button>
      </form>
      <p className="mt-5 text-sm text-muted">{t("New here?")} <Link to="/register" className="link">{t("Create an account")}</Link></p>
    </AuthLayout>
  );
}

export function Register() {
  const t = useT();
  const [sp] = useSearchParams(); const pub = usePublic();
  const [f, setF] = useState({ role: sp.get("role") === "teacher" ? "teacher" : "student", name: "", email: "", password: "", joinCode: "", centreCode: "", yearLevel: "" });
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const nav = useNavigate(); const qc = useQueryClient();
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const closed = pub.data ? !(f.role === "teacher" ? pub.data.centre.allowTeacherSignup : pub.data.centre.allowStudentSignup) : false;
  const rules = [[f.password.length >= 8, "8+ characters"], [/\d/.test(f.password), "a number"], [/[a-z]/.test(f.password) && /[A-Z]/.test(f.password), "upper & lower case"]] as const;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api.post("/auth/register", { ...f, joinCode: f.joinCode || undefined, centreCode: f.centreCode || undefined, yearLevel: f.yearLevel || undefined }); qc.setQueryData(["me"], r.user); nav("/welcome", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Couldn't create the account.")); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout>
      <h1 className="h1 mb-1">{t("Create your account")}</h1>
      <p className="text-muted mb-5">{t(f.role === "teacher" ? "Plan lessons, mark work and write reports." : "Join your class with the code your teacher gave you.")}</p>
      <div className="mb-4 grid grid-cols-2 gap-2">
        {(["student", "teacher"] as const).map((r) => (
          <button key={r} type="button" onClick={() => setF({ ...f, role: r })} className={`btn ${f.role === r ? "btn-primary" : "btn-soft"}`} aria-pressed={f.role === r}>
            <Icon name={r === "student" ? "star" : "school"} size={14} /> {t(r === "student" ? "I'm a student" : "I'm a teacher")}
          </button>
        ))}
      </div>
      {closed ? (
        <div className="space-y-4 rounded-2xl bg-sky-soft p-5" role="status">
          <p className="font-display text-lg font-extrabold">{t(f.role === "teacher" ? "Tutor accounts are opened by the administrator" : "Student sign-up is closed")}</p>
          <p>{t(f.role === "teacher" ? "This keeps student records private. Ask the person who runs this Upwise site to add you, or to give you a sign-up code." : "Ask your tutor to add you. They can make your account in a minute.")}</p>
          <Link to="/login" className="btn btn-primary">{t("I already have an account")}</Link>
        </div>
      ) : <form onSubmit={submit} className="space-y-3.5" noValidate>
        <Field label={t("Full name")}><input className="input" value={f.name} onChange={set("name")} autoComplete="name" /></Field>
        <Field label={t("Email")}><input className="input" type="email" value={f.email} onChange={set("email")} autoComplete="email" /></Field>
        <Field label={t("Password")} hint={<span className="flex flex-wrap gap-2" aria-label={t("Password rules")}>{rules.map(([ok, l]) => <span key={l} className={`inline-flex items-center gap-1 ${ok ? "text-success-ink font-semibold" : ""}`}><span className={`grid h-4 w-4 place-items-center rounded border ${ok ? "border-success bg-success text-primary-on" : "border-edge"}`}>{ok && <Icon name="check" size={10} />}</span>{t(l)}</span>)}</span>}>
          <input className="input" type="password" value={f.password} onChange={set("password")} autoComplete="new-password" />
        </Field>
        {f.role === "student" ? (
          <Field label={t("Class code")} hint={t("Optional — you can join later.")}><input className="input uppercase" value={f.joinCode} onChange={set("joinCode")} placeholder={t("e.g. ABC-1234")} /></Field>
        ) : (
          <Field label={t("Centre code")} hint={t("Your administrator gives you this.")}><input className="input uppercase" value={f.centreCode} onChange={set("centreCode")} /></Field>
        )}
        {err && <p className="flex items-center gap-2 rounded-xl border border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" role="alert"><Icon name="alert" size={14} />{tr(err)}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? t("Creating…") : t("Create account")}</button>
      </form>}
      <p className="mt-5 text-sm text-muted">{t("Already have an account?")} <Link to="/login" className="link">{t("Sign in")}</Link></p>
    </AuthLayout>
  );
}

const PasswordRules = ({ pw }: { pw: string }) => {
  const t = useT();
  const rules = [[pw.length >= 8, "8+ characters"], [/\d/.test(pw), "a number"], [/[a-z]/.test(pw) && /[A-Z]/.test(pw), "upper & lower case"]] as const;
  return <span className="flex flex-wrap gap-2" aria-label={t("Password rules")}>{rules.map(([ok, l]) => <span key={l} className={`inline-flex items-center gap-1 ${ok ? "text-success-ink font-semibold" : ""}`}><span className={`grid h-4 w-4 place-items-center rounded border ${ok ? "border-success bg-success text-primary-on" : "border-edge"}`}>{ok && <Icon name="check" size={10} />}</span>{t(l)}</span>)}</span>;
};
const ErrLine = ({ err }: { err: string | null }) => err ? <p className="flex items-center gap-2 rounded-xl border border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" role="alert"><Icon name="alert" size={14} />{tr(err)}</p> : null;

/** Ask for a reset link. The reply is the same whether or not the account exists. */
export function Forgot() {
  const t = useT();
  const [sp] = useSearchParams();
  const [email, setEmail] = useState(sp.get("email") ?? "");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { await api.post("/auth/forgot", { email }); setSent(true); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Something went wrong")); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout>
      <h1 className="h1 mb-1">{t("Forgot your password?")}</h1>
      {sent ? (
        <div className="mt-4 space-y-4" role="status">
          <div className="flex items-start gap-3 rounded-xl bg-sage-soft p-4 text-sm"><Icon name="mail" size={18} /><div><p className="font-semibold">{t("Check your email")}</p><p className="mt-1">{t("If {email} has an Upwise account, we've sent a link to reset the password. It works once and expires in 1 hour.", { email })}</p></div></div>
          <p className="text-sm text-muted">{t("No email after a few minutes? Check your spam folder, or ask your centre's admin to reset your password for you.")}</p>
          <Link to="/login" className="btn btn-primary w-full">{t("Back to sign in")}</Link>
        </div>
      ) : (
        <>
          <p className="text-muted mb-6">{t("Enter the email you sign in with and we'll send you a link to choose a new password.")}</p>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label={t("Email")}><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></Field>
            <ErrLine err={err} />
            <button className="btn btn-primary w-full" disabled={busy || !email.trim()}>{busy ? t("Sending…") : t("Send reset link")}</button>
          </form>
          <p className="mt-5 text-sm text-muted"><Link to="/login" className="link">{t("Back to sign in")}</Link></p>
        </>
      )}
    </AuthLayout>
  );
}

/** Opened from the emailed link: choose a new password, then you're signed in. */
export function ResetPassword() {
  const t = useT();
  const [sp] = useSearchParams();
  const token = sp.get("token") ?? "";
  const nav = useNavigate(); const qc = useQueryClient();
  const check = useQuery({ queryKey: ["reset-check", token], queryFn: () => api.post<{ valid: boolean }>("/auth/reset/check", { token }), enabled: token.length >= 10, retry: false });
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState(""); const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    if (pw !== pw2) return setErr(t("The new passwords don't match."));
    setBusy(true);
    try { const r = await api.post("/auth/reset", { token, password: pw }); qc.setQueryData(["me"], r.user); nav("/", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Something went wrong")); }
    finally { setBusy(false); }
  };
  const invalid = token.length < 10 || check.data?.valid === false || !!check.error;
  return (
    <AuthLayout>
      <h1 className="h1 mb-1">{t("Choose a new password")}</h1>
      {check.isLoading ? <p className="mt-4 text-muted">{t("Loading…")}</p> : invalid ? (
        <div className="mt-4 space-y-4">
          <ErrLine err={t("This reset link has expired or was already used. Ask for a new one.")} />
          <Link to="/forgot-password" className="btn btn-primary w-full">{t("Send a new link")}</Link>
          <p className="text-sm text-muted"><Link to="/login" className="link">{t("Back to sign in")}</Link></p>
        </div>
      ) : (
        <>
          <p className="text-muted mb-6">{t("You'll be signed in afterwards, and signed out on every other device.")}</p>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="rp-new" className="label">{t("New password")}</label>
              <div className="relative">
                <input id="rp-new" aria-describedby="rp-rules" className="input pr-16" type={show ? "text" : "password"} autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
                <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-primary-ink" onClick={() => setShow(!show)}>{show ? t("Hide") : t("Show")}</button>
              </div>
              <span id="rp-rules" className="mt-1 block text-xs text-muted"><PasswordRules pw={pw} /></span>
            </div>
            <div>
              <label htmlFor="rp-confirm" className="label">{t("Confirm new password")}</label>
              <input id="rp-confirm" className="input" type={show ? "text" : "password"} autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </div>
            <ErrLine err={err} />
            <button className="btn btn-primary w-full" disabled={busy || !pw || !pw2}>{busy ? t("Saving…") : t("Save new password")}</button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
