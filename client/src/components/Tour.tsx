// Guided tours: on the first visit to a page, a short walkthrough spotlights the parts of the page that matter
// (what it is for, what you can do, which buttons to press). Finished or skipped tours are saved in the user's
// preferences (prefs.tours) so they don't repeat on any device; the Guide button in the top bar replays them.
// Contextual hints (<Hint>) are dismissible tips stored the same way (prefs.hints).
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth, type User } from "../lib/auth";
import { useT } from "../lib/i18n";
import { Icon, Modal } from "./ui";
import { TOURS, tourFor, type TourDef } from "../lib/tours";
import { renderPet } from "../pixel/pet.js";

type Ctx = {
  start: (id: string) => void;
  active: string | null;
  available: TourDef | null;
  seenTour: (id: string) => boolean;
  openHelp: () => void;
  hintSeen: (id: string) => boolean;
  dismissHint: (id: string) => void;
};
const TourCtx = createContext<Ctx>({ start: () => {}, active: null, available: null, seenTour: () => true, openHelp: () => {}, hintSeen: () => true, dismissHint: () => {} });
export const useTour = () => useContext(TourCtx);

/** Automated browsers (end-to-end tests) don't get tours unless a test asks for them, so they never cover the page. */
const autoAllowed = () => {
  try { if (localStorage.getItem("upwise:tours") === "on") return true; if (localStorage.getItem("upwise:tours") === "off") return false; } catch { /* storage blocked */ }
  return !(navigator as any).webdriver;
};

function usePrefSet(user: User | null, key: "tours" | "hints") {
  const qc = useQueryClient();
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const server = (user?.prefs?.[key] ?? {}) as Record<string, boolean>;
  const all = useMemo(() => ({ ...server, ...local }), [server, local]);
  const add = useCallback(async (id: string, value = true) => {
    const next = { ...all, [id]: value };
    if (!value) delete next[id];
    setLocal((l) => ({ ...l, [id]: value }));
    try {
      // Only this key goes back into the cached user: the reply could predate a language change made meanwhile.
      const r: any = await api.patch("/auth/prefs", { [key]: next });
      qc.setQueryData(["me"], (u: any) => (u ? { ...u, prefs: { ...u.prefs, [key]: r.prefs?.[key] ?? {} } } : u));
    } catch { /* offline: the local copy still stops it repeating in this session */ }
  }, [all, key, qc]);
  const reset = useCallback(async () => {
    setLocal({});
    try { const r: any = await api.patch("/auth/prefs", { [key]: {} }); qc.setQueryData(["me"], (u: any) => (u ? { ...u, prefs: { ...u.prefs, [key]: r.prefs?.[key] ?? {} } } : u)); } catch { /* ignore */ }
  }, [key, qc]);
  return { all, add, reset };
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const loc = useLocation();
  const nav = useNavigate();
  const tours = usePrefSet(user, "tours");
  const hints = usePrefSet(user, "hints");
  const [active, setActive] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const pending = useRef<string | null>(null);
  const role = user?.role ?? null;
  const available = role ? tourFor(role, loc.pathname) : null;

  // First visit: start this page's tour once the page has had a moment to render.
  useEffect(() => {
    if (!user || !available || active || tours.all[available.id] || !autoAllowed()) return;
    if (user.must_change_password) return;
    const t = setTimeout(() => setActive(available.id), 900);
    return () => clearTimeout(t);
  }, [user?.id, available?.id, loc.pathname, active, tours.all]);

  // A tour picked from the help centre for another page starts after navigating there.
  useEffect(() => {
    if (pending.current && available?.id === pending.current) { const id = pending.current; pending.current = null; setTimeout(() => setActive(id), 700); }
  }, [available?.id]);
  // Leaving the page closes its tour (it'll show again next time unless finished or skipped).
  useEffect(() => { setActive((a) => (a && available?.id === a ? a : null)); }, [loc.pathname]);

  const start = useCallback((id: string) => {
    const def = TOURS.find((x) => x.id === id);
    if (!def) return;
    if (role && tourFor(role, loc.pathname)?.id === id) { setActive(null); setTimeout(() => setActive(id), 30); return; }
    pending.current = id;
    nav(def.path);
  }, [role, loc.pathname, nav]);

  const value: Ctx = {
    start, active, available,
    seenTour: (id) => !!tours.all[id],
    openHelp: () => setHelp(true),
    hintSeen: (id) => !!hints.all[id],
    dismissHint: (id) => { void hints.add(id); },
  };
  const def = active ? TOURS.find((x) => x.id === active) ?? null : null;
  return (
    <TourCtx.Provider value={value}>
      {children}
      {def && user && <TourRunner key={def.id} def={def} onDone={() => { setActive(null); void tours.add(def.id); }} />}
      {user && <HelpCenter open={help} onClose={() => setHelp(false)} role={user.role} seen={tours.all} onStart={(id) => { setHelp(false); start(id); }}
        onReset={async () => { await tours.reset(); await hints.reset(); }} />}
    </TourCtx.Provider>
  );
}

type Rect = { top: number; left: number; width: number; height: number };
const visibleTarget = (sel?: string) => {
  if (!sel) return null;
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${sel}"]`));
  return all.find((el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== "hidden"; }) ?? null;
};

function TourRunner({ def, onDone }: { def: TourDef; onDone: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const step = def.steps[i];
  const last = i === def.steps.length - 1;

  const measure = useCallback(() => {
    const el = visibleTarget(step.target);
    if (!el) { setRect(null); return; }
    const r = el.getBoundingClientRect();
    const pad = 6;
    setRect({ top: r.top - pad, left: r.left - pad, width: r.width + pad * 2, height: r.height + pad * 2 });
  }, [step.target]);

  // Bring the target into view, then measure; follow resizes and scrolling.
  useEffect(() => {
    const el = visibleTarget(step.target);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > window.innerHeight - 20) el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    measure();
    const t1 = setTimeout(measure, 350);
    const on = () => measure();
    window.addEventListener("resize", on);
    window.addEventListener("scroll", on, true);
    return () => { clearTimeout(t1); window.removeEventListener("resize", on); window.removeEventListener("scroll", on, true); };
  }, [i, measure, step.target]);

  // Place the popover next to the target (below, above, right, left), kept inside the window.
  useLayoutEffect(() => {
    const p = pop.current;
    if (!p) return;
    const w = p.offsetWidth, h = p.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, m = 12;
    if (!rect) { setPos({ top: Math.max(m, (vh - h) / 2), left: Math.max(m, (vw - w) / 2) }); return; }
    const clampX = (x: number) => Math.min(Math.max(m, x), vw - w - m);
    const clampY = (y: number) => Math.min(Math.max(m, y), vh - h - m);
    const cx = rect.left + rect.width / 2 - w / 2, cy = rect.top + rect.height / 2 - h / 2;
    const options = [
      { ok: rect.top + rect.height + h + m * 2 < vh, top: rect.top + rect.height + m, left: clampX(cx) },
      { ok: rect.top - h - m > m, top: rect.top - h - m, left: clampX(cx) },
      { ok: rect.left + rect.width + w + m * 2 < vw, top: clampY(cy), left: rect.left + rect.width + m },
      { ok: rect.left - w - m > m, top: clampY(cy), left: rect.left - w - m },
    ];
    const o = options.find((x) => x.ok) ?? { top: vh - h - m, left: clampX(cx) };
    setPos({ top: o.top, left: o.left });
  }, [rect, i]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone();
      else if (e.key === "ArrowRight") { if (last) onDone(); else setI((n) => n + 1); }
      else if (e.key === "ArrowLeft") setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [last, onDone]);
  useEffect(() => { pop.current?.querySelector<HTMLElement>("[data-primary]")?.focus(); }, [i]);

  const guide = useMemo(() => renderPet({ skin: def.role === "student" ? "cat_calico" : "rabbit_snow" }, { action: last ? "cheer" : "idle", size: 44, animate: true }), [def.role, last]);
  return createPortal(
    <div aria-live="polite">
      {/* Clicks outside the popover are caught so the page underneath isn't changed mid-tour. */}
      <div className="fixed inset-0 z-[80]" onClick={() => {}} style={rect ? undefined : { background: "rgb(28 22 48 / .55)" }} />
      {rect && <div className="tour-ring pulse" style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }} />}
      <div ref={pop} role="dialog" aria-modal="true" aria-labelledby="tour-title" className="tour-pop pop-in"
        style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}>
        <div className="window" style={{ boxShadow: "0 4px 0 rgb(var(--plum)), 0 30px 60px -20px rgb(0 0 0 / .5)" }}>
          <div className="window-bar" style={{ ["--bar" as any]: "rgb(var(--butter-soft))" }}>
            <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
            <span className="flex-1 truncate text-[0.875rem]">{t(def.title)}</span>
            <span className="font-pixel text-xs text-muted">{i + 1}/{def.steps.length}</span>
          </div>
          <div className="flex gap-3 p-4">
            <span className="shrink-0 -mt-1" aria-hidden="true" dangerouslySetInnerHTML={{ __html: guide }} />
            <div className="min-w-0">
              <h2 id="tour-title" className="font-display text-[1.0625rem] font-semibold leading-snug">{t(step.title)}</h2>
              <p className="mt-1 text-sm text-muted">{t(step.body)}</p>
              {step.tip && <p className="mt-2 flex items-start gap-1.5 rounded-xl bg-butter-soft px-2.5 py-1.5 text-xs text-butter-ink"><Icon name="sparkle" size={12} className="mt-0.5" />{t(step.tip)}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 px-4 pb-4">
            <div className="flex flex-1 gap-1" aria-hidden="true">
              {def.steps.map((_, n) => <i key={n} className={`block h-2 rounded-full transition-all ${n === i ? "w-5 bg-primary" : "w-2 bg-edge"}`} />)}
            </div>
            {!last && <button className="btn btn-ghost btn-sm" onClick={onDone}>{t("Skip")}</button>}
            {i > 0 && <button className="btn btn-soft btn-sm" onClick={() => setI(i - 1)}>{t("Back")}</button>}
            <button data-primary className="btn btn-primary btn-sm" onClick={() => (last ? onDone() : setI(i + 1))}>{last ? t("Finish") : t("Next")}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const AREA: Record<string, string> = { student: "Your guides", teacher: "Teacher guides", admin: "Admin guides" };
function HelpCenter({ open, onClose, role, seen, onStart, onReset }: { open: boolean; onClose: () => void; role: string; seen: Record<string, boolean>; onStart: (id: string) => void; onReset: () => Promise<void> }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const list = TOURS.filter((x) => x.role === role || x.role === "any");
  const done = list.filter((x) => seen[x.id]).length;
  return (
    <Modal open={open} onClose={onClose} title={t("Guide & help")} wide footer={<>
      <button className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => { setBusy(true); await onReset(); setBusy(false); }}>
        <Icon name="replay" size={14} />{t("Show all guides again")}
      </button>
      <button className="btn btn-primary btn-sm" onClick={onClose}>{t("Done")}</button>
    </>}>
      <p className="text-sm text-muted">{t("Each page has a short walkthrough. Pick one to replay it, or press the Guide button on any page.")}</p>
      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-sunken p-3">
        <span className="font-pixel text-2xl text-primary-ink">{done}/{list.length}</span>
        <div className="flex-1"><div className="bar"><span className="bg-primary" style={{ width: `${list.length ? (done / list.length) * 100 : 0}%` }} /></div></div>
        <span className="text-xs text-muted">{t(AREA[role] ?? "Guides")}</span>
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {list.map((x) => (
          <li key={x.id}>
            <button className="row-item w-full text-left" onClick={() => onStart(x.id)}>
              <span className={`icon-tile ${seen[x.id] ? "bg-sage-soft text-sage-ink" : "bg-primary-soft text-primary-ink"}`}><Icon name={x.icon} size={18} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{t(x.title)}</span><span className="block truncate text-xs text-muted">{t(x.summary)}</span></span>
              {seen[x.id] ? <span className="chip bg-sage-soft text-sage-ink"><Icon name="check" size={11} />{t("Seen")}</span> : <span className="chip bg-butter-soft text-butter-ink">{t("New")}</span>}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** The top-bar Guide button: replays this page's tour, or opens the help centre. */
export function GuideButton() {
  const t = useT();
  const { available, start, openHelp, seenTour } = useTour();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, []);
  const fresh = available && !seenTour(available.id);
  return (
    <div className="relative" ref={ref} data-tour="guide">
      <button className="btn btn-soft btn-sm gap-1.5 !px-2.5" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t("Guide")}>
        <Icon name="help" size={16} /><span className="hidden md:inline">{t("Guide")}</span>
        {fresh && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-pink ring-2 ring-surface" />}
      </button>
      {open && (
        <div className="px-card pop-in absolute right-0 top-11 z-40 w-64 p-1.5">
          {available && <button className="menu-item" onClick={() => { setOpen(false); start(available.id); }}><span className="icon-tile !h-7 !w-7 bg-primary-soft text-primary-ink"><Icon name="play" size={14} /></span>{t("Show me around this page")}</button>}
          <button className="menu-item" onClick={() => { setOpen(false); openHelp(); }}><span className="icon-tile !h-7 !w-7 bg-butter-soft text-butter-ink"><Icon name="book" size={14} /></span>{t("All guides")}</button>
        </div>
      )}
    </div>
  );
}

/** A dismissible contextual tip. Once closed it stays closed (saved in prefs.hints). */
export function Hint({ id, title, children, icon = "sparkle", tone = "butter", className = "" }: { id: string; title: string; children: React.ReactNode; icon?: string; tone?: "butter" | "lilac" | "sky" | "sage" | "pink"; className?: string }) {
  const t = useT();
  const { hintSeen, dismissHint } = useTour();
  if (hintSeen(id)) return null;
  return (
    <div className={`flex items-start gap-3 rounded-2xl border-[1.5px] border-dashed p-3 bg-${tone}-soft anim-rise ${className}`} style={{ borderColor: `rgb(var(--${tone}) / .7)` }} role="note">
      <span className={`icon-tile !h-8 !w-8 bg-surface text-${tone}-ink`}><Icon name={icon} size={16} /></span>
      <div className="min-w-0 flex-1 text-sm"><p className="font-semibold text-ink">{t(title)}</p><div className="text-muted">{typeof children === "string" ? t(children) : children}</div></div>
      <button className="btn btn-ghost btn-sm btn-icon shrink-0" onClick={() => dismissHint(id)} aria-label={t("Dismiss tip")}><Icon name="close" size={12} /></button>
    </div>
  );
}
