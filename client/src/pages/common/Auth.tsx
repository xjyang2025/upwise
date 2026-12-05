// Sign in / sign up. The left panel is a small interactive night garden: Sage the owl watches your cursor (and covers
// its eyes while you type a password), the pets hop and share a study tip when tapped, the scene shifts gently as you
// move, and now and then a shooting star crosses the sky — catch it to make a wish. Motion stops when reduced motion is on.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { useLang, useT } from "../../lib/i18n";
import { Field, Icon, IconName, IconTile, Logo, Owl, Scene, Sign, Svg, WordChips } from "../../components/ui";
import { LangPicker } from "../../components/LangPicker";
import { InstallButton } from "../../components/Install";
import { renderPet } from "../../pixel/pet.js";

const TIPS = [
  "Little and often beats one big cram.", "Mistakes are just practice in disguise.", "Explain it to a friend — that's how you know you've got it.",
  "Take a break. I'll keep your seat warm.", "Ten minutes of practice? Let's go!", "You've got this.", "Hoot! The stars are out — perfect for revision.",
];
const PETS = [
  { key: "cat", label: "cat", look: { skin: "cat_tabby", hat: "hat_beret" } },
  { key: "dog", label: "dog", look: { skin: "dog_shiba", outfit: "outfit_scarf" } },
  { key: "rabbit", label: "rabbit", look: { skin: "rabbit_lilac", accessory: "acc_flower" } },
];
// Fixed star field (deterministic, so it doesn't jump between renders).
const STARS = Array.from({ length: 34 }, (_, i) => ({ x: (i * 37.3 + 11) % 100, y: (i * 23.7 + 5) % 62, s: i % 5 === 0 ? 3 : i % 3 === 0 ? 2 : 1, d: (i % 7) * 0.4 }));

const calm = () => typeof window !== "undefined" && (document.documentElement.classList.contains("reduce-motion") || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** Pointer position over an element, -1..1 on each axis, updated at most once a frame. */
function usePointer(ref: React.RefObject<HTMLElement>) {
  const [p, setP] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current; if (!el || calm()) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { const r = el.getBoundingClientRect(); setP([((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1]); });
    };
    window.addEventListener("pointermove", move);
    return () => { window.removeEventListener("pointermove", move); cancelAnimationFrame(raf); };
  }, [ref]);
  return p;
}

function Garden({ owlPose }: { owlPose: string }) {
  const t = useT();
  const { lang } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const owlRef = useRef<HTMLButtonElement>(null);
  const [px, py] = usePointer(box);
  const [bubble, setBubble] = useState<{ who: string; text: string; n: number } | null>(null);
  const [hop, setHop] = useState<string | null>(null);
  const [star, setStar] = useState<{ top: number; n: number } | null>(null);
  const [wishes, setWishes] = useState(0);
  const tipN = useRef(Math.floor(Math.random() * TIPS.length));
  const say = useCallback((who: string, text: string) => setBubble({ who, text, n: Date.now() }), []);

  // Clear the speech bubble after a while.
  useEffect(() => { if (!bubble) return; const id = setTimeout(() => setBubble(null), 4200); return () => clearTimeout(id); }, [bubble]);
  useEffect(() => { if (!hop) return; const id = setTimeout(() => setHop(null), 900); return () => clearTimeout(id); }, [hop]);
  // A shooting star every 6–11 s, visible for ~2.6 s.
  useEffect(() => {
    if (calm()) return;
    let a: ReturnType<typeof setTimeout>, b: ReturnType<typeof setTimeout>;
    const loop = () => { a = setTimeout(() => { setStar({ top: 6 + Math.random() * 22, n: Date.now() }); b = setTimeout(() => { setStar(null); loop(); }, 2600); }, 6000 + Math.random() * 5000); };
    loop();
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);

  // Sage looks toward the pointer.
  const [look, setLook] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = owlRef.current; if (!el || !box.current) return;
    const r = el.getBoundingClientRect(), b = box.current.getBoundingClientRect();
    const cx = ((r.left + r.width / 2 - b.left) / b.width) * 2 - 1, cy = ((r.top + r.height / 2 - b.top) / b.height) * 2 - 1;
    setLook([Math.abs(px - cx) < 0.12 ? 0 : px > cx ? 1 : -1, py < cy - 0.15 ? -1 : py > cy + 0.15 ? 1 : 0]);
  }, [px, py]);

  const tip = () => { tipN.current = (tipN.current + 1) % TIPS.length; return t(TIPS[tipN.current]); };
  const wish = () => { setStar(null); setWishes((w) => w + 1); say("owl", t("Wish made. Good luck with your studies!")); };
  const shift = (k: number) => ({ transform: `translate3d(${(-px * k).toFixed(1)}px, ${(-py * k * 0.5).toFixed(1)}px, 0)` });

  const pub = useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });
  const stats: [string, number | undefined, IconName, string][] = [
    ["Lessons this week", pub.data?.insights?.lessonsThisWeek, "calendar", "sky"],
    ["Hand-ins this week", pub.data?.insights?.submissionsThisWeek, "inbox", "pink"],
    ["Games played", pub.data?.insights?.activitiesCompleted, "puzzle", "lilac"],
  ];
  const words: (string | [string, string])[] = lang === "zh" ? ["学习", ["升级", "pk"], "啦！"] : ["Learn", "it.", ["Level", "pk"], "up."];
  const pose = owlPose !== "idle" ? owlPose : bubble?.who === "owl" ? "happy" : "idle";

  return (
    <div ref={box} className="hero-dusk relative hidden min-h-screen flex-col overflow-hidden p-10 lg:flex" style={{ borderRight: "3px solid rgb(14 10 34)" }}>
      {/* Star layer (moves least) */}
      <div className="pointer-events-none absolute inset-0 transition-transform duration-300 ease-out" style={shift(6)} aria-hidden="true">
        {STARS.map((s, i) => <i key={i} className="login-star absolute block bg-[#f6ecff]" style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s * 2, height: s.s * 2, animationDelay: `${s.d}s` }} />)}
        <div className="absolute right-[12%] top-[9%] h-16 w-16 rounded-full bg-[#fff3c4]" style={{ boxShadow: "0 0 0 10px rgb(255 243 196 / .12), 0 0 0 24px rgb(255 243 196 / .06)", clipPath: "polygon(20% 0,80% 0,100% 20%,100% 80%,80% 100%,20% 100%,0 80%,0 20%)" }} />
      </div>

      {star && (
        <button key={star.n} type="button" onClick={wish} className="shooting-star absolute z-20" style={{ top: `${star.top}%` }} aria-label={t("Make a wish!")}>
          <span className="block h-[4px] w-24 bg-gradient-to-l from-[#fff6cf] to-transparent" /><span className="absolute -right-1 -top-[3px] block h-[10px] w-[10px] bg-[#fff6cf]" />
          <span className="chip absolute -bottom-7 right-0 whitespace-nowrap bg-butter text-ink" style={{ border: "2px solid rgb(14 10 34)" }}>{t("Make a wish!")}</span>
        </button>
      )}

      <div className="relative z-10 flex items-center justify-between gap-3">
        <Logo size={36} dark light />
        <span className="chip bg-white/10 text-white/85" style={{ border: "2px solid rgb(255 255 255 / .2)" }}><Icon name="moon" size={11} />{t("Your cosy study corner")}</span>
      </div>
      <div className="relative z-10 mt-12 flex flex-col items-start">
        <Sign className="-rotate-1"><span className="text-[44px] leading-none">Upwise</span></Sign>
        <WordChips key={lang} className="mt-6" size="text-[30px]" words={words} />
        <p className="mt-5 max-w-md text-[17px] leading-relaxed text-white/85">{t("Homework that marks itself (carefully), practice games made from your lessons, and a pixel pet who cheers you on.")}</p>
        <div className="mt-7 grid w-full max-w-lg grid-cols-3 gap-3">
          {stats.map(([l, v, ic, tone]) => (
            <div key={l} className="pxc2 bg-white/10 p-3 backdrop-blur-sm" style={{ border: "2px solid rgb(255 255 255 / .22)" }}><IconTile name={ic} tone={tone} size={30} /><div className="mt-2 font-pixel text-2xl leading-none text-white">{v ?? "–"}</div><div className="mt-1 text-xs text-white/70">{t(l)}</div></div>
          ))}
        </div>
      </div>
      <div className="flex-1" />
      <div className="pointer-events-none absolute inset-x-[-24px] bottom-0 h-[170px] transition-transform duration-300 ease-out" style={shift(14)}><Scene kind="hills" className="h-full w-full" /></div>

      <div className="relative z-10 transition-transform duration-300 ease-out" style={shift(22)}>
        <p className="mb-2 pl-[38%] text-xs font-semibold text-white/75"><Icon name="paw" size={11} /> {t("Tap a pet to say hi")}{wishes > 0 && <span className="ml-2 text-[#ffe7a6]">★ ×{wishes}</span>}</p>
        <div className="flex items-end gap-2 pl-[38%]">
          <div className="relative">
            <button ref={owlRef} type="button" className="block focus-visible:outline-white" onClick={() => say("owl", tip())} aria-label={t("Sage the owl")}>
              <Owl pose={pose} look={look} size={96} className="owl-bob" />
            </button>
            {bubble?.who === "owl" && <Bubble key={bubble.n} text={bubble.text} />}
          </div>
          {PETS.map((p) => (
            <div key={p.key} className="relative">
              <button type="button" className={`block ${hop === p.key ? "login-hop" : ""}`} onClick={() => { setHop(p.key); say(p.key, tip()); }} aria-label={`${t("Tap a pet to say hi")}: ${t(p.label)}`}>
                <Svg html={renderPet(p.look, { size: 84, action: hop === p.key ? "cheer" : p.key === "cat" ? "wave" : "idle" })} />
              </button>
              {bubble?.who === p.key && <Bubble key={bubble.n} text={bubble.text} />}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const Bubble = ({ text }: { text: string }) => (
  <div role="status" className="anim-pop absolute bottom-full left-1/2 z-30 mb-2 w-56 -translate-x-1/2 bg-surface px-3 py-2 text-center text-sm font-semibold text-ink pxc2" style={{ border: "3px solid rgb(14 10 34)" }}>
    {text}
    <i className="absolute left-1/2 top-full block h-2 w-3 -translate-x-1/2 bg-[rgb(14_10_34)]" style={{ clipPath: "polygon(0 0,100% 0,50% 100%)" }} />
  </div>
);

function AuthLayout({ owlPose, children }: { owlPose: string; children: React.ReactNode }) {
  const pub = useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr]">
      <Garden owlPose={owlPose} />
      <div className="flex flex-col">
        <div className="hero-dusk relative h-36 overflow-hidden lg:hidden" style={{ borderBottom: "3px solid rgb(14 10 34)" }}>
          <Scene kind="hills" className="absolute inset-0 h-full w-full" />
          <div className="relative flex items-start justify-between p-4"><Logo size={30} dark light /><Owl pose={owlPose} size={60} className="owl-bob" /></div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 px-5 pt-4 sm:px-10">
          <InstallButton />
          <LangPicker />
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
  const t = useT();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [pwFocus, setPwFocus] = useState(false); const [show, setShow] = useState(false);
  const nav = useNavigate(); const [sp] = useSearchParams(); const qc = useQueryClient();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    try { const r = await api.post("/auth/login", { email, password }); qc.setQueryData(["me"], r.user); nav(sp.get("next") || "/", { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Couldn't sign in.")); }
    finally { setBusy(false); }
  };
  return (
    <AuthLayout owlPose={err ? "sad" : pwFocus ? (show ? "peek" : "cover") : "idle"}>
      <h2 className="h1 mb-1">{t("Welcome back")}</h2>
      <p className="text-muted mb-6">{t("Sign in to continue your learning journey.")}</p>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label={t("Email")}><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label={t("Password")}>
          <div className="relative">
            <input className="input pr-16" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} onFocus={() => setPwFocus(true)} onBlur={() => setPwFocus(false)} required />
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
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [pwFocus, setPwFocus] = useState(false);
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
    <AuthLayout owlPose={err ? "sad" : pwFocus ? "cover" : "idle"}>
      <h2 className="h1 mb-1">{t("Create your account")}</h2>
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
          <input className="input" type="password" value={f.password} onChange={set("password")} onFocus={() => setPwFocus(true)} onBlur={() => setPwFocus(false)} autoComplete="new-password" />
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
