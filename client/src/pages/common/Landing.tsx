// The front page for visitors: what Upwise is, a day with it told as you scroll, what each person can do, and the way in.
// Every claim here is a feature that exists; the small cards in the story are drawn with sample data and say so.
import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useT } from "../../lib/i18n";
import { ROOM } from "../../lib/pet-art";
import { Icon, Logo } from "../../components/ui";
import { LangPicker } from "../../components/LangPicker";
import { Art, PetSprite, RoomStage, showItems, type PetAnim, type PetPlace } from "../../components/Pet";

/** Goes to another page with the two pages blended by the browser, where it can do that. */
function useGo() {
  const nav = useNavigate();
  return (to: string) => (e?: React.MouseEvent) => {
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.button)) return;
    e?.preventDefault();
    const go = () => { flushSync(() => nav(to)); window.scrollTo(0, 0); };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    (document as any).startViewTransition && !still ? (document as any).startViewTransition(go) : go();
  };
}
const Go = ({ to, className, children, ...rest }: { to: string; className?: string; children: React.ReactNode } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) => { const go = useGo(); return <a href={to} onClick={go(to)} className={className} {...rest}>{children}</a>; };

/** Adds `is-in` once the block scrolls into view. */
function Reveal({ children, className = "", as: As = "div", delay = 0 }: { children: React.ReactNode; className?: string; as?: any; delay?: number }) {
  const ref = useRef<HTMLElement>(null); const [on, setOn] = useState(false);
  useEffect(() => { const io = new IntersectionObserver(([x]) => { if (x.isIntersecting) { setOn(true); io.disconnect(); } }, { rootMargin: "0px 0px -12% 0px" }); if (ref.current) io.observe(ref.current); return () => io.disconnect(); }, []);
  return <As ref={ref} className={`reveal ${on ? "is-in" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</As>;
}

// ───────────────────────── the opening room
/** Pieces of the opening room in room pixels: distance from the right edge, height above the floor line, order of arrival. */
const PIECES: [string, number, number][] = [["window_curtains", 88, 52], ["bookcase", 134, -9], ["trail_pearls", 48, 62], ["armchair_sage", 88, -14], ["tower_grey", 34, -16], ["plant_monstera", 176, -12]];
const FRIENDS: { look: string; x: number; y: number; anim: PetAnim }[] = [{ look: "cat_tabby", x: 112, y: -31, anim: "happy" }, { look: "dog_corgi", x: 60, y: -34, anim: "sitting" }, { look: "cat_grey", x: 154, y: -34, anim: "idle" }, { look: "dog_golden", x: 262, y: -36, anim: "idle" }];

function OpeningRoom() { const t = useT();
  const [patted, setPatted] = useState<string | null>(null);
  const pat = (k: string) => { setPatted(k); window.setTimeout(() => setPatted((x) => (x === k ? null : x)), 1800); };
  const u = (n: number) => `calc(var(--px) * ${n})`;
  return (
    <div className="open-room vt-scene" >
      <div className="open-floor" aria-hidden="true" />
      <div className="open-set">
        <Art k="room/bunting" className="open-bunting open-piece absolute max-w-none" style={{ right: u(12), bottom: u(106), width: u(150), animationDelay: "1.05s" }} />
        <span className="home-sky open-piece absolute" style={{ right: u(74), bottom: u(57), width: u(28), height: u(24), animationDelay: ".1s" }}><i /><i /></span>
        {PIECES.map(([k, right, up], i) => <Art key={k} k={`room/${k}`} className="open-piece absolute max-w-none" style={{ right: u(right - ROOM[`room/${k}`][0] / 2), bottom: u(up), width: u(ROOM[`room/${k}`][0]), animationDelay: `${0.1 + i * 0.12}s` }} />)}
        <Art k="room/rug_round" className="open-piece absolute max-w-none" style={{ right: u(68), bottom: u(-39), width: u(80), animationDelay: ".7s" }} />
        <Art k="room/toy_basket" className="open-piece absolute max-w-none max-lg:hidden" style={{ right: u(284), bottom: u(-30), width: u(26), animationDelay: ".85s" }} />
        {FRIENDS.map((f, i) => (
          <button key={f.look} type="button" onClick={() => pat(f.look)} onMouseEnter={() => pat(f.look)} aria-label={t("Pat the pet")} className={`open-pet absolute ${f.x > 200 ? "max-lg:hidden" : ""}`} style={{ right: u(f.x - 14), bottom: u(f.y), width: u(28.3), animationDelay: `${1.1 + i * 0.18}s` }}>
            <PetSprite look={{ breed: f.look }} anim={patted === f.look ? "petted" : f.anim} size="100%" />
          </button>))}
      </div>
    </div>
  );
}

// ───────────────────────── a day with Upwise
const Card = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`rounded-2xl border border-line bg-surface p-4 shadow-lift ${className}`}>{children}</div>;
const Tick = ({ d }: { d: number }) => <span className="story-tick grid h-6 w-6 place-items-center rounded-full bg-success text-primary-on" style={{ animationDelay: `${d}s` }}><Icon name="check" size={13} /></span>;

function WeekCard() { const t = useT();
  const cols: [string, string, string][] = [["Mon", "16:30", "lilac"], ["Tue", "", ""], ["Wed", "17:00", "sky"], ["Thu", "19:15", "peach"], ["Fri", "", ""], ["Sat", "10:00", "sage"]];
  return <Card><p className="mb-3 flex items-center gap-2 font-display font-extrabold"><Icon name="calendar" size={16} />{t("This week")}</p>
    <div className="grid grid-cols-6 gap-1.5">{cols.map(([d, at, c], i) => <div key={d} className="min-h-[4.25rem] rounded-lg bg-sunken p-1 text-center"><span className="block text-xs font-semibold text-muted">{t(d)}</span>{at && <span className={`story-pop num mt-1 block rounded-md bg-${c}-soft py-1.5 text-xs text-${c}-ink`} style={{ animationDelay: `${0.25 + i * 0.12}s` }}>{at}</span>}</div>)}</div>
    <p className="story-pop mt-3 flex items-center gap-2 rounded-lg bg-butter-soft px-3 py-2 text-sm font-semibold text-butter-ink" style={{ animationDelay: "1.1s" }}><Icon name="alert" size={14} />{t("That time overlaps another lesson")}</p></Card>;
}
function RegisterCard() { const t = useT();
  return <Card><p className="mb-2 flex items-center gap-2 font-display font-extrabold"><Icon name="users" size={16} />{t("Register")}</p>
    {["Aisha", "Daniel", "Mei"].map((n, i) => <div key={n} className="flex items-center justify-between border-t border-line py-2"><span className="font-semibold">{n}</span><span className="flex items-center gap-2 text-sm text-muted">{t("Present")}<Tick d={0.3 + i * 0.28} /></span></div>)}
    <p className="story-pop mt-1 rounded-lg bg-sage-soft px-3 py-2 text-sm text-sage-ink" style={{ animationDelay: "1.2s" }}><b>{t("Next step")}: </b>{t("Read the two highlighted paragraphs aloud.")}</p></Card>;
}
function MarkCard() { const t = useT();
  return <Card><p className="mb-2 flex items-center gap-2 font-display font-extrabold"><Icon name="pencil" size={16} />{t("Homework")}</p>
    {[["x² − 4x + 4 = (x − 2)²", true], ["12.5 cm", true]].map(([a], i) => <div key={i} className="flex items-center justify-between border-t border-line py-2.5"><span className="num">{a}</span><Tick d={0.3 + i * 0.3} /></div>)}
    <div className="flex items-center justify-between gap-3 border-t border-line py-2.5"><span className="text-sm">{t("Explain why the graph touches the axis once.")}</span><span className="story-pop chip bg-peach-soft text-peach-ink" style={{ animationDelay: "1s" }}>{t("For your tutor")}</span></div></Card>;
}
function MealCard() { const t = useT();
  return <Card className="flex items-center gap-4"><Art k="food/fish" className="story-pop h-12 w-auto" style={{ animationDelay: ".3s" }} /><div><p className="font-display text-lg font-extrabold">{t("Practice finished")}</p><p className="text-sm text-muted">{t("One meal earned for the pet")}</p></div></Card>;
}
function ReportCard() { const t = useT();
  return <Card><p className="flex items-center gap-2 font-display font-extrabold"><Icon name="chart" size={16} />{t("Progress report")}</p>
    <svg viewBox="0 0 260 84" className="mt-2 w-full" aria-hidden="true"><path d="M4 78H256M4 42H256" stroke="rgb(var(--line))" strokeWidth="1.500" /><path className="story-line" pathLength={1} d="M8 66L56 58L104 61L152 40L200 32L250 14" fill="none" stroke="rgb(var(--primary))" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
    <div className="mt-2 flex flex-wrap gap-2 text-sm font-semibold">{[["Attendance", "sky"], ["Homework", "peach"], ["Strengths", "sage"], ["Next steps", "lilac"]].map(([l, c], i) => <span key={l} className={`story-pop rounded-lg px-2.5 py-1 bg-${c}-soft text-${c}-ink`} style={{ animationDelay: `${0.5 + i * 0.14}s` }}>{t(l)}</span>)}</div></Card>;
}
const DAY: { at: string; title: string; body: string; card: () => React.JSX.Element; place: PetPlace; anim: PetAnim; night?: boolean }[] = [
  { at: "08:00", title: "The week is already laid out", body: "Book lessons one at a time or as a series, at any hour that suits. Upwise warns you when two overlap, and a student can ask to move one from their own calendar.", card: WeekCard, place: "floor", anim: "sitting" },
  { at: "16:30", title: "The lesson starts on time", body: "The register, the plan, the files and the video link sit on one page. Afterwards, write what went well and the next step. Private notes stay private.", card: RegisterCard, place: "floor", anim: "happy" },
  { at: "18:00", title: "Homework half marks itself", body: "Answers are checked against a key the tutor has confirmed. Anything open or unclear waits for the tutor, and no mark reaches a student until the tutor sends it.", card: MarkCard, place: "floor", anim: "idle" },
  { at: "19:30", title: "Practice fills the bowl", body: "Games made from the lesson bring back the questions a student got wrong. Finishing them earns food, coins and a very pleased pet.", card: MealCard, place: "bowl", anim: "eating" },
  { at: "21:00", title: "The pet sleeps. The report is ready.", body: "Choose any dates and Upwise gathers attendance, results, strengths and next steps into a draft. Edit it, then share it with parents as a PDF or a private link.", card: ReportCard, place: "bed", anim: "sleeping", night: true },
];
const DAY_ROOM = { walls: "wall_blue", boards: "floor_white", window: "window_blue", wall: "walk_hooks", storage: "desk", side: "lamp_table", plant: "plant_fig", table: "games_table", rug: "rug_stripe", bed: "bed_basket", tower: "post_rose", bowls: "bowls_double", corner: "book_pile", trail: "trail_ivy", toys: "toy_bone" };

function Day() { const t = useT();
  const [step, setStep] = useState(0); const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver((xs) => { for (const x of xs) if (x.isIntersecting) setStep(Number((x.target as HTMLElement).dataset.step)); }, { rootMargin: "-48% 0px -48% 0px" });
    box.current?.querySelectorAll("[data-step]").forEach((el) => io.observe(el)); return () => io.disconnect();
  }, []);
  const s = DAY[step], C = s.card;
  return (
    <section id="day" className={`story ${s.night ? "is-evening night" : ""}`} aria-labelledby="day-title">
      <div className="mx-auto max-w-[80rem] px-5 sm:px-8">
        <Reveal className="max-w-[40rem] pt-20 lg:pt-28"><h2 id="day-title" className="land-h2">{t("One day, start to finish")}</h2><p className="land-p mt-3">{t("Follow a lesson from the first booking to the report that goes home.")}</p></Reveal>
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-14">
          <div className="story-stage lg:order-2">
            <div className="relative" aria-hidden="true">
              <div className="overflow-hidden rounded-[1.25rem] border border-line shadow-lift"><RoomStage fit night={s.night} place={s.place} layout={DAY_ROOM} items={DAY_ITEMS} pet={<PetSprite look={{ breed: "dog_golden" }} anim={s.anim} size="100%" />} /></div>
              <div key={step} className="story-card absolute -bottom-10 -left-10 hidden w-[21rem] lg:block"><C /></div>
              <span className="num absolute right-4 top-4 rounded-xl bg-surface px-3 py-1.5 text-lg text-ink shadow-soft">{s.at}</span>
            </div>
          </div>
          <ol ref={box} className="lg:order-1 lg:pb-[24vh]">
            {DAY.map((d, i) => { const D = d.card; return (
              <li key={d.at} data-step={i} className={`story-step ${i === step ? "is-now" : ""}`}>
                <span className="num text-lg text-primary-ink">{d.at}</span>
                <h3 className="mt-1 font-display text-[1.625rem] font-extrabold leading-tight sm:text-[1.875rem]">{t(d.title)}</h3>
                <p className="land-p mt-3 max-w-[32rem]">{t(d.body)}</p>
                <div className="mt-5 max-w-[22rem] lg:hidden" aria-hidden="true">{i === step && <D />}</div>
              </li>); })}
          </ol>
        </div>
      </div>
    </section>
  );
}
const DAY_ITEMS = showItems(DAY_ROOM);

// ───────────────────────── what each person can do
type Role = "tutor" | "student" | "parent";
const CAN: Record<Role, { label: string; intro: string; tone: string; list: [string, string, string][] }> = {
  tutor: { label: "Tutors", intro: "Everything between the first lesson and the last report, for one student or a full group.", tone: "sky", list: [
    ["calendar", "Book lessons your way", "Singles, series and changes, with clash warnings."], ["pencil", "Set homework and timed essays", "Import questions from a document, or write your own."], ["check", "Mark faster, stay in charge", "The easy answers are checked for you. You decide the rest."],
    ["puzzle", "Turn a lesson into practice", "Quizzes, matching, flashcards and more, reviewed by you first."], ["chart", "See who needs help", "Topics, attendance and marks for every class."], ["file", "Send clear progress reports", "Any dates, edited by you, in English or Chinese."]] },
  student: { label: "Students", intro: "One place that says what to do next, and a reason to come back tomorrow.", tone: "sage", list: [
    ["note", "Know what is due", "Lessons and deadlines on one calendar."], ["pencil", "Hand in work anywhere", "Type it, upload it, or carry on with a saved draft."], ["puzzle", "Practise what you missed", "The mistake notebook brings questions back at the right time."],
    ["map", "Watch your progress", "Levels, streaks, badges and marks in plain view."], ["paw", "Look after a pet", "Learning earns its meals, its toys and its furniture."], ["calendar", "Ask to move a lesson", "Suggest a time and your tutor replies."]] },
  parent: { label: "Parents", intro: "No account and no app to install. Your child's tutor sends you a report and you read it.", tone: "peach", list: [
    ["link", "Open a private link", "It works on any phone and the tutor can switch it off."], ["chart", "See the whole picture", "Attendance, homework and results for the dates you agreed."], ["star", "Read strengths and next steps", "Written and checked by the tutor who knows your child."],
    ["file", "Keep a copy", "Print it or save it as a PDF."]] },
};
function People() { const t = useT();
  const [role, setRole] = useState<Role>("tutor"); const c = CAN[role]; const keys = Object.keys(CAN) as Role[];
  const key = (e: React.KeyboardEvent) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); const n = keys[(keys.indexOf(role) + d + 3) % 3]; setRole(n); document.getElementById(`tab-${n}`)?.focus(); };
  return (
    <section id="people" className="mx-auto max-w-[80rem] px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="people-title">
      <Reveal className="flex flex-wrap items-end justify-between gap-6"><h2 id="people-title" className="land-h2 max-w-[34rem]">{t("What would you like to do?")}</h2>
        <div role="tablist" aria-label={t("Choose who you are")} onKeyDown={key} className="role-tabs">
          <i aria-hidden="true" style={{ transform: `translateX(${keys.indexOf(role) * 100}%)` }} />
          {keys.map((k) => <button key={k} id={`tab-${k}`} role="tab" aria-selected={role === k} aria-controls="role-panel" tabIndex={role === k ? 0 : -1} onClick={() => setRole(k)}>{t(CAN[k].label)}</button>)}
        </div></Reveal>
      <div id="role-panel" role="tabpanel" aria-labelledby={`tab-${role}`} key={role} className={`role-panel mt-8 rounded-[1.75rem] bg-${c.tone}-soft p-6 sm:p-10`}>
        <p className={`max-w-[38rem] font-display text-xl font-extrabold leading-snug text-${c.tone}-ink sm:text-2xl`}>{t(c.intro)}</p>
        <ul className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">{c.list.map(([ic, h, b], i) => (
          <li key={h} className="role-item flex gap-3.5" style={{ animationDelay: `${0.06 * i}s` }}><span className={`mt-0.5 text-${c.tone}-ink`}><Icon name={ic} size={22} /></span><div><h3 className="font-display text-[1.0625rem] font-extrabold leading-snug">{t(h)}</h3><p className="mt-1 text-muted">{t(b)}</p></div></li>))}</ul>
      </div>
    </section>
  );
}

// ───────────────────────── try a pet
const LOOKS = ["cat_tabby", "dog_corgi", "cat_calico", "dog_golden", "cat_siamese", "dog_dalmatian", "cat_tuxedo", "dog_collie", "cat_grey", "dog_frenchie"];
const NAMES: Record<string, string> = { cat_tabby: "Orange tabby", cat_tuxedo: "Tuxedo", cat_calico: "Calico", cat_siamese: "Siamese", cat_grey: "Grey tabby", dog_golden: "Golden retriever", dog_corgi: "Corgi", dog_dalmatian: "Dalmatian", dog_collie: "Border collie", dog_frenchie: "French bulldog" };
const MOODS: [string, string, PetAnim, PetPlace][] = [["Feed it", "bone", "eating", "bowl"], ["Play", "ball", "playing", "floor"], ["Pat it", "heart", "petted", "floor"], ["Skip a few meals", "clinic", "hungry", "floor"], ["Bedtime", "moon", "sleeping", "bed"]];
const PLAY_ROOM = { walls: "wall_sage", boards: "floor_oak", window: "window_wood", wall: "picture_paw", storage: "fireplace", side: "armchair_blue", plant: "plant_fern", table: "round_table", rug: "rug_cream", bed: "bed_blue", tower: "tree_wood", bowls: "bowl_food", corner: "toy_basket", trail: "trail_pothos", toys: "toy_yarn" };
const PLAY_ITEMS = showItems(PLAY_ROOM);
function TryPet() { const t = useT();
  const [look, setLook] = useState("cat_calico"); const [m, setM] = useState(2); const [, , anim, place] = MOODS[m];
  return (
    <section id="pets" className="land-band" aria-labelledby="pets-title">
      <div className="mx-auto grid max-w-[80rem] items-center gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[1.35fr_1fr] lg:gap-16 lg:py-28">
        <Reveal><div className="overflow-hidden rounded-[1.25rem] shadow-lift"><RoomStage fit night={anim === "sleeping"} place={place} layout={PLAY_ROOM} items={PLAY_ITEMS} label={t("A pet in its room")} pet={<span key={look} className="block pop-in"><PetSprite look={{ breed: look }} anim={anim} size="100%" /></span>} /></div>
          <div className="mt-4 flex flex-wrap justify-center gap-2" role="group" aria-label={t("Try looking after it")}>{MOODS.map(([l, ic], i) => <button key={l} type="button" aria-pressed={m === i} onClick={() => setM(i)} className={`btn btn-sm ${m === i ? "btn-primary" : "btn-soft"}`}><Icon name={ic} size={14} />{t(l)}</button>)}</div></Reveal>
        <Reveal delay={120}><h2 id="pets-title" className="land-h2">{t("A pet that runs on learning")}</h2>
          <p className="land-p mt-4">{t("Homework, lessons and practice earn food. Miss too many meals and the pet gets hungry, then poorly. Three good days bring it back. It never dies, and nothing a student has earned is ever taken away.")}</p>
          <p className="mt-7 font-display font-extrabold" id="pick-pet">{t("Pick one to try")}</p>
          <div className="mt-3 grid grid-cols-5 gap-2" role="group" aria-labelledby="pick-pet">{LOOKS.map((k) => <button key={k} type="button" aria-pressed={look === k} aria-label={t(NAMES[k])} title={t(NAMES[k])} onClick={() => setLook(k)} className={`rounded-2xl p-1.5 transition ${look === k ? "bg-surface shadow-lift is-sel" : "hover:bg-surface/70"}`}><Art k={`pet/${k}`} className="w-full" /></button>)}</div></Reveal>
      </div>
    </section>
  );
}

// ───────────────────────── the way in
export default function Landing() { const t = useT();
  const pub = useQuery({ queryKey: ["public"], queryFn: () => api.get("/auth/public"), staleTime: 300_000 });
  const c = pub.data?.centre, tutorOpen = !!c?.allowTeacherSignup, studentOpen = c?.allowStudentSignup !== false, demo = pub.data?.demo;
  const [solid, setSolid] = useState(false);
  useEffect(() => { const f = () => setSolid(window.scrollY > 24); f(); window.addEventListener("scroll", f, { passive: true }); return () => window.removeEventListener("scroll", f); }, []);
  const jump = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <div className="landing">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-3">{t("Skip to content")}</a>
      <header className={`land-top safe-top ${solid ? "is-solid" : ""}`}>
        <div className="mx-auto flex max-w-[84rem] items-center gap-2 px-5 py-3 sm:gap-3 sm:px-8">
          <a href="/" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="vt-logo owl-awake mr-auto" aria-label="Upwise"><Logo size={36} /></a>
          <nav aria-label={t("On this page")} className="mr-3 hidden gap-1 lg:flex">{[["day", "A day with Upwise"], ["people", "What you can do"], ["pets", "The pets"]].map(([id, l]) => <a key={id} href={`#${id}`} onClick={jump(id)} className="rounded-xl px-3 py-2 font-semibold hover:bg-plum/[.07]">{t(l)}</a>)}</nav>
          <LangPicker />
          <Go to="/login" className="btn btn-ghost max-sm:!px-2.5">{t("Sign in")}</Go>
          <Go to="/register" className="btn btn-primary max-sm:!hidden">{t("Sign up")}</Go>
        </div>
      </header>
      <main id="main">
        <section className="open" aria-labelledby="open-title">
          <div className="relative z-10 mx-auto w-full max-w-[84rem] px-5 pt-28 sm:px-8 lg:pt-[max(8.5rem,17vh)]">
            <div className="max-w-[36rem]">
              <h1 id="open-title" className="open-title">{[t("Every lesson planned."), t("Every pet fed.")].map((l, i) => <span key={l} className="block overflow-hidden pb-[.12em]"><span className="open-line block" style={{ animationDelay: `${0.1 + i * 0.16}s` }}>{l}</span></span>)}</h1>
              <p className="open-rise mt-4 max-w-[31rem] text-lg leading-relaxed" style={{ animationDelay: ".45s" }}>{t("Upwise is a study space for private tutors and their students. Tutors plan, mark and report. Students learn, practise and look after a pixel pet that lives on what they learn.")}</p>
              <div className="open-rise mt-7 flex flex-wrap gap-3" style={{ animationDelay: ".6s" }}>
                <Go to="/register" className="btn btn-primary btn-lg">{t("Create an account")}</Go>
                <Go to="/login" className="btn btn-soft btn-lg">{t(demo ? "Look around the sample" : "Sign in")}</Go>
              </div>
            </div>
          </div>
          <OpeningRoom />
        </section>
        <Day />
        <People />
        <TryPet />
        <section className="mx-auto max-w-[80rem] px-5 py-20 sm:px-8 lg:py-28" aria-labelledby="start-title">
          <Reveal><h2 id="start-title" className="land-h2">{t("Come on in")}</h2></Reveal>
          <div className="mt-8 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
            <Reveal className="flex flex-col items-start rounded-[1.75rem] bg-sage-soft p-7 sm:p-10"><h3 className="font-display text-2xl font-extrabold text-sage-ink">{t("I'm a student")}</h3><p className="land-p mt-2 max-w-[30rem]">{t(studentOpen ? "Make an account, type in the class code from your tutor, and choose your pet. No code yet? You can add it later." : "Your tutor makes your account. Sign in with the email and password they gave you.")}</p>
              <Go to={studentOpen ? "/register" : "/login"} className="btn btn-primary btn-lg mt-6">{t(studentOpen ? "Sign up as a student" : "Sign in")}</Go>
              <div className="mt-8 flex w-full items-end gap-2 self-center" aria-hidden="true">{["cat_calico", "dog_dalmatian", "cat_tuxedo", "dog_golden"].map((k) => <span key={k} className="w-1/4 max-w-[7rem]"><PetSprite look={{ breed: k }} size="100%" /></span>)}</div></Reveal>
            <Reveal delay={120} className="flex flex-col items-start rounded-[1.75rem] bg-sky-soft p-7 sm:p-10"><h3 className="font-display text-2xl font-extrabold text-sky-ink">{t("I'm a tutor")}</h3><p className="land-p mt-2">{t(tutorOpen ? "Tutor accounts need a sign-up code from the person who runs this site, so student records stay private." : "Tutor accounts are opened by the person who runs this site, so student records stay private. Ask them to add you.")}</p>
              <div className="mt-6 flex flex-wrap gap-3">{tutorOpen && <Go to="/register?role=teacher" className="btn btn-primary btn-lg">{t("Sign up as a tutor")}</Go>}<Go to="/login" className={`btn btn-lg ${tutorOpen ? "btn-soft" : "btn-primary"}`}>{t("Sign in")}</Go></div></Reveal>
          </div>
        </section>
      </main>
      <footer className="border-t border-line"><div className="mx-auto flex max-w-[80rem] flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-muted sm:px-8"><Logo size={26} /><span>{t("The small cards on this page show sample data.")}</span><LangPicker /></div></footer>
    </div>
  );
}
