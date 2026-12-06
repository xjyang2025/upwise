// First-run welcome for new students and teachers: language, a little about them, a short tour, then on to their pet or desk.
// Nothing here is required beyond pressing on; every answer is saved to the server (never only on this device).
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { useT } from "../../lib/i18n";
import { Icon, IconTile, Logo, Orb, Scene, Svg } from "../../components/ui";
import { logoMarkSvg } from "../../brand/logo.js";
import { LangCards, LangPicker } from "../../components/LangPicker";
import { InstallCard } from "../../components/Install";
import { renderPet } from "../../pixel/pet.js";

type Step = "lang" | "about" | "join" | "tour" | "subjects" | "start";
const STUDENT: Step[] = ["lang", "about", "join", "tour"];
const TEACHER: Step[] = ["lang", "subjects", "tour", "start"];
const YEARS = ["Year 7", "Year 8", "Year 9", "Year 10", "Year 11", "Year 12", "Year 13", "Other"];
const SUBJECTS = ["Maths", "English", "Physics", "Chemistry", "Biology", "History", "Geography", "Computing", "Languages", "Art"];

export default function Onboarding() {
  const { user, refresh } = useAuth();
  const t = useT();
  const nav = useNavigate();
  const qc = useQueryClient();
  const isStudent = user?.role === "student";
  const steps = isStudent ? STUDENT : TEACHER;
  const [i, setI] = useState(0);
  const step = steps[i];
  const [year, setYear] = useState(user?.profile?.year_level ?? "");
  const [subjects, setSubjects] = useState(user?.teacher_profile?.subjects ?? "");
  const [code, setCode] = useState("");
  const [joined, setJoined] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [i]);
  if (!user) return null;
  const first = user.name.split(" ")[0];

  const save = async (body: Record<string, unknown>) => { await api.post("/auth/onboarding", body); };
  const next = async () => {
    setErr(null); setBusy(true);
    try {
      if (step === "about" && year) await save({ yearLevel: year });
      if (step === "subjects") await save({ subjects: subjects.trim() });
      if (i < steps.length - 1) { setI(i + 1); return; }
      await save({ done: true });
      await refresh(); qc.invalidateQueries();
      nav(isStudent ? "/adopt" : "/teach", { replace: true });
    } catch (e) { setErr(e instanceof ApiError ? e.message : t("Something went wrong")); }
    finally { setBusy(false); }
  };
  const finishTo = async (to: string) => {
    setErr(null); setBusy(true);
    try { await save({ subjects: subjects.trim(), done: true }); await refresh(); nav(to, { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Something went wrong")); setBusy(false); }
  };
  const join = async () => {
    if (!code.trim()) return;
    setErr(null); setBusy(true);
    try { const r = await api.post<{ name: string }>("/join", { code: code.trim() }); setJoined((j) => [...new Set([...j, r.name])]); setCode(""); }
    catch (e) { setErr(e instanceof ApiError ? e.message : t("Something went wrong")); }
    finally { setBusy(false); }
  };
  const toggleSubject = (s: string) => {
    const list = subjects.split(",").map((x) => x.trim()).filter(Boolean);
    const has = list.some((x) => x.toLowerCase() === s.toLowerCase());
    setSubjects((has ? list.filter((x) => x.toLowerCase() !== s.toLowerCase()) : [...list, s]).join(", "));
  };
  const picked = new Set(subjects.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean));

  const tour: [string, string, string, string][] = isStudent ? [
    ["Homework, marked carefully", "Clear answers are marked straight away. Anything uncertain goes to your teacher — never guessed.", "check", "sage"],
    ["Practice from your lessons", "Games and quizzes made from your teacher's materials, plus a mistake notebook that brings tricky questions back.", "puzzle", "lilac"],
    ["A pet that grows with you", "Learning earns coins for food, toys and outfits. Your pet never gets sick — it's just happy to see you.", "paw", "pink"],
  ] : [
    ["Your work queue", "Everything that needs you, most urgent first: answers to check, results to release, registers to take.", "inbox", "sky"],
    ["Marking you stay in charge of", "The engine marks clear answers and shows its reasons. Uncertain ones wait for you, and nothing is released until you say so.", "shield", "sage"],
    ["Practice made from your materials", "Turn notes and slides into games and quizzes. They're always drafts until you review and publish them.", "puzzle", "lilac"],
  ];
  const greeting = step === "lang" ? t("Hi {name}! Let's get you set up — it takes about a minute.", { name: first })
    : step === "tour" ? t("How Upwise works") : step === "start" ? t("You're all set") : t("You've got this.");
  const last = i === steps.length - 1;

  return (
    <div className="hero-dusk relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[150px] opacity-90"><Scene kind="hills" className="h-full w-full" /></div>
      <div className="relative mx-auto flex min-h-screen max-w-3xl flex-col px-4 py-6 sm:py-10 short:!py-4">
        <header className="flex items-center justify-between gap-3">
          <Logo size={32} dark light />
          <LangPicker onDark />
        </header>

        <div className="mt-6 flex items-end gap-3 sm:gap-5 short:mt-3">
          <Orb size={104} className="shrink-0 short:scale-75 short:-my-3"><Svg html={logoMarkSvg(64, false)} className="inline-flex animate-[sticker_2.4s_ease-in-out_infinite]" /></Orb>
          <div key={step} className="anim-pop relative mb-4 flex-1 rounded-2xl rounded-bl-md bg-surface px-4 py-3 text-[15px] text-ink" style={{ border: "2px solid rgb(var(--plum))", boxShadow: "0 3px 0 rgb(var(--plum))" }} aria-live="polite">
            {greeting}
          </div>
        </div>

        <main className="px-card anim-rise mt-5 p-5 text-ink sm:p-7" key={`m-${step}`}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Step {n} of {total}", { n: i + 1, total: steps.length })}</p>
            <div className="flex gap-1.5" aria-hidden="true">
              {steps.map((s, k) => <i key={s} className={`block h-2.5 ${k === i ? "w-7 bg-pink" : k < i ? "w-2.5 bg-primary" : "w-2.5 bg-sunken"}`} style={{ border: "2px solid rgb(var(--plum))" }} />)}
            </div>
          </div>

          <h1 ref={heading} tabIndex={-1} className="mt-3 font-display text-3xl font-semibold leading-tight outline-none sm:text-4xl">
            {step === "lang" ? t("Choose your language") : step === "about" ? t("Which year are you in?") : step === "join" ? t("Join your class")
              : step === "tour" ? t("How Upwise works") : step === "subjects" ? t("What do you teach?") : t("A few good first steps:")}
          </h1>

          {step === "lang" && (<><p className="mt-1 text-muted">{t("You can change this any time in Settings.")}</p><div className="mt-5"><LangCards /></div></>)}

          {step === "about" && (
            <>
              <p className="mt-1 text-muted">{t("This helps your teachers set the right work.")}</p>
              <div role="radiogroup" aria-label={t("Year / grade")} className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {YEARS.map((y) => (
                  <button key={y} type="button" role="radio" aria-checked={year === y} onClick={() => setYear(y)}
                    className={`card lift px-3 py-3 text-center font-semibold ${year === y ? "!bg-pink-soft is-sel" : ""}`}>{t(y)}</button>
                ))}
              </div>
            </>
          )}

          {step === "join" && (
            <>
              <p className="mt-1 text-muted">{t("Enter the code your teacher gave you.")}</p>
              <form className="mt-5 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); join(); }}>
                <label className="sr-only" htmlFor="ob-code">{t("Class code")}</label>
                <input id="ob-code" className="input max-w-xs flex-1 font-mono uppercase tracking-widest" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABC123" autoComplete="off" />
                <button className="btn btn-primary" disabled={busy || !code.trim()}>{t("Join")}</button>
              </form>
              {joined.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-2 anim-pop">
                  <span className="text-sm font-semibold">{t("You're in:")}</span>
                  {joined.map((n) => <span key={n} className="chip bg-sage-soft"><Icon name="check" size={11} />{n}</span>)}
                </div>
              )}
            </>
          )}

          {step === "subjects" && (
            <>
              <p className="mt-1 text-muted">{t("Saved to your profile.")}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                {SUBJECTS.map((s) => (
                  <button key={s} type="button" aria-pressed={picked.has(s.toLowerCase())} onClick={() => toggleSubject(s)}
                    className={`btn btn-sm ${picked.has(s.toLowerCase()) ? "btn-pink" : "btn-soft"}`}>{picked.has(s.toLowerCase()) && <Icon name="check" size={11} />}{t(s)}</button>
                ))}
              </div>
              <label className="mt-4 block text-sm font-semibold" htmlFor="ob-subj">{t("Subjects")}</label>
              <input id="ob-subj" className="input mt-1" value={subjects} maxLength={200} onChange={(e) => setSubjects(e.target.value)} placeholder={t("e.g. Maths, Physics")} />
            </>
          )}

          {step === "tour" && (
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {tour.map(([title, body, ic, tone], k) => (
                <div key={title} className="card anim-rise p-4" style={{ animationDelay: `${k * 90}ms` }}>
                  <IconTile name={ic} tone={tone} size={38} />
                  <p className="mt-3 font-semibold leading-snug">{t(title)}</p>
                  <p className="mt-1 text-sm text-muted">{t(body)}</p>
                </div>
              ))}
            </div>
          )}

          {step === "start" && (
            <>
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {([["See your classes", "/teach/classes", "users", "sky"], ["Upload a material", "/teach/materials", "upload", "lilac"], ["Set work", "/teach/assignments/new", "pencil", "pink"]] as const).map(([l, to, ic, tone]) => (
                  <button key={to} type="button" disabled={busy} onClick={() => finishTo(to)} className="card lift flex items-center gap-3 p-4 text-left font-semibold"><IconTile name={ic} tone={tone} size={34} />{t(l)}</button>
                ))}
              </div>
              <InstallCard className="mt-5 card p-4" />
            </>
          )}

          {isStudent && last && (
            <div className="mt-5 flex items-center gap-3 bg-pink-soft p-3 pxc2" style={{ border: "2px solid rgb(var(--plum) / .5)" }}>
              <div className="flex -space-x-3" aria-hidden="true">
                <Svg html={renderPet({ skin: "cat_tabby" }, { size: 44, action: "wave" })} />
                <Svg html={renderPet({ skin: "dog_shiba" }, { size: 44, action: "idle" })} />
                <Svg html={renderPet({ skin: "rabbit_lilac" }, { size: 44, action: "idle" })} />
              </div>
              <p className="font-semibold">{t("Last step: meet your pet!")}</p>
            </div>
          )}

          {err && <p role="alert" className="mt-4 text-sm font-semibold text-danger">{err}</p>}

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
            <button type="button" className="btn btn-soft" onClick={() => { setErr(null); setI(i - 1); }} disabled={i === 0 || busy} style={{ visibility: i === 0 ? "hidden" : undefined }}>
              <Icon name="back" size={14} />{t("Back")}
            </button>
            <div className="flex flex-wrap items-center gap-2">
              {(step === "join" && !joined.length) || (step === "about" && !year) ? <button type="button" className="btn btn-ghost" onClick={next} disabled={busy}>{step === "join" ? t("I'll do this later") : t("Skip")}</button> : null}
              {!((step === "join" && !joined.length) || (step === "about" && !year)) && (
                <button type="button" className="btn btn-primary" onClick={next} disabled={busy}>
                  {last ? (isStudent ? t("Choose my pet") : t("Go to my desk")) : t("Continue")}<Icon name="arrow" size={14} />
                </button>
              )}
            </div>
          </div>
        </main>
        <div className="h-24 short:h-4" />
      </div>
    </div>
  );
}
