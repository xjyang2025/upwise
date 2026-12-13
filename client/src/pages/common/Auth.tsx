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
import { RoomStage } from "../../components/Pet";

const PETS = [
  { skin: "cat_tabby", hat: "hat_beret" },
  { skin: "dog_shiba", outfit: "outfit_scarf" },
  { skin: "rabbit_lilac", accessory: "acc_flower" },
];

// A ready-made cosy room for the welcome screen (art-library furniture, positioned by the room stage).
const DEMO_ROOM: Record<string, string> = { window: "room_window", wall: "room_cork_board", shelf: "room_plant_shelf_wall", lamp: "room_floor_lamp", plant: "room_monstera", furniture: "room_tall_bookshelf", desk: "room_study_desk", seat: "room_armchair", tabletop: "room_table_lamp", rug: "room_round_rug", floor: "room_toy_basket", wallpaper: "wall_lavender", flooring: "floor_wood" };
const DEMO_ITEMS = new Map(Object.values(DEMO_ROOM).filter((c) => c.startsWith("room_")).map((c) => [c, { code: c, effect: { art: `room/${c.slice(5)}`, ...(c === "room_study_desk" ? { top: 12 } : {}) } }]));

function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { lang } = useLang();
  const pub = useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });
  const perks: [string, string, string][] = [["note", "sky", "Homework, essays and quizzes in one place"], ["puzzle", "lilac", "Practice games that remember your mistakes"], ["paw", "pink", "A pixel pet that grows as you learn"]];
  return (
    <div className="auth-bg safe-top relative flex min-h-screen flex-col lg:h-screen lg:min-h-[40rem]">
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
        <Logo size={36} />
        <div className="flex flex-wrap items-center gap-2"><InstallButton /><LangPicker /></div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 pb-8 lg:min-h-0 lg:px-8">
        <div className="row g-5 lg:h-full lg:min-h-0">
        <section className="col-lg-7 hidden lg:flex lg:flex-col lg:justify-center" aria-hidden="true">
          <h1 className="font-display text-[2.75rem] font-bold leading-[1.05] tracking-tight text-ink">{lang === "zh" ? "学习，升级。" : <>{t("Learn it.")}<br /><span className="text-primary">{t("Level up.")}</span></>}</h1>
          <p className="mt-3 max-w-md text-muted">{t("Your cosy study corner: lessons, homework and practice, with a little friend cheering you on.")}</p>
          <div className="window mt-6 max-w-[33.75rem] -rotate-1">
            <div className="window-bar"><span className="window-dots"><i /><i /><i /></span><span>{t("my_study_room.exe")}</span></div>
            <RoomStage layout={DEMO_ROOM} items={DEMO_ITEMS} pet={<Svg html={renderPet(PETS[0], { size: 70, action: "wave" })} />} />
          </div>
          <ul className="mt-6 space-y-2">
            {perks.map(([ic, tone, l]) => <li key={l} className="flex items-center gap-3 text-sm font-medium text-ink"><span className={`icon-tile !h-8 !w-8 bg-${tone}-soft text-${tone}-ink`}><Icon name={ic} size={16} /></span>{t(l)}</li>)}
          </ul>
        </section>
        <div className="col-lg-5 lg:flex lg:max-h-full lg:flex-col lg:justify-center">
        <div className="relative mx-auto w-full max-w-[28.75rem] lg:max-h-full lg:overflow-y-auto lg:px-2 lg:pb-8 lg:pt-14">
          <p className="mb-14 text-center font-display text-2xl font-bold tracking-tight text-ink lg:hidden">{lang === "zh" ? "学习，升级。" : t("Learn it. Level up.")}</p>
          <div className="relative">
            <div className="pointer-events-none absolute -top-[2.875rem] left-1/2 flex -translate-x-1/2 items-end gap-1" aria-hidden="true">
              {PETS.map((p, i) => <Svg key={i} html={renderPet(p, { size: 56, action: i === 0 ? "wave" : "idle" })} />)}
            </div>
            <div className="px-card relative p-6 sm:p-8">
              {pub.data?.centre?.name && <p className="eyebrow mb-2 flex items-center gap-1.5"><Icon name="school" size={12} />{pub.data.centre.name}</p>}
              {children}
            </div>
          </div>
        </div>
        </div>
        </div>
      </main>
      <footer className="pb-5 text-center text-xs text-faint">{t("© Upwise ·")} {t("Your cosy study corner")}</footer>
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
      <h2 className="mb-1 font-display text-2xl font-semibold tracking-tight">{t("Welcome back")}</h2>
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
        {err && <p className="flex items-center gap-2 rounded-xl border-2 border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink anim-shake" role="alert"><Icon name="alert" size={14} />{err}</p>}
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
      <h2 className="mb-1 font-display text-2xl font-semibold tracking-tight">{t("Create your account")}</h2>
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
          <Field label={t("Class code")} hint={t("Optional — you can join later.")}><input className="input uppercase" value={f.joinCode} onChange={set("joinCode")} placeholder={t("e.g. ABC-1234")} /></Field>
        ) : (
          <Field label={t("Centre code")} hint={t("Your administrator gives you this.")}><input className="input uppercase" value={f.centreCode} onChange={set("centreCode")} /></Field>
        )}
        {err && <p className="flex items-center gap-2 rounded-xl border-2 border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" role="alert"><Icon name="alert" size={14} />{err}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>{busy ? t("Creating…") : t("Create account")}</button>
      </form>
      <p className="mt-5 text-sm text-muted">{t("Already have an account?")} <Link to="/login" className="link">{t("Sign in")}</Link></p>
    </AuthLayout>
  );
}

const PasswordRules = ({ pw }: { pw: string }) => {
  const t = useT();
  const rules = [[pw.length >= 8, "8+ characters"], [/\d/.test(pw), "a number"], [/[a-z]/.test(pw) && /[A-Z]/.test(pw), "upper & lower case"]] as const;
  return <span className="flex flex-wrap gap-2" aria-label={t("Password rules")}>{rules.map(([ok, l]) => <span key={l} className={`inline-flex items-center gap-1 ${ok ? "text-success-ink font-semibold" : ""}`}><span className={`grid h-3.5 w-3.5 place-items-center border-2 ${ok ? "border-success bg-success text-white" : "border-edge"}`}>{ok && <Icon name="check" size={8} />}</span>{t(l)}</span>)}</span>;
};
const ErrLine = ({ err }: { err: string | null }) => err ? <p className="flex items-center gap-2 rounded-xl border-2 border-danger/40 bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" role="alert"><Icon name="alert" size={14} />{err}</p> : null;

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
      <h2 className="mb-1 font-display text-2xl font-semibold tracking-tight">{t("Forgot your password?")}</h2>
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
      <h2 className="mb-1 font-display text-2xl font-semibold tracking-tight">{t("Choose a new password")}</h2>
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
