// Shared UI primitives in the Upwise pixel style.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { iconSvg } from "../pixel/icons.js";
import { pxCoin } from "../pixel/kit.js";
import { logoMarkSvg } from "../brand/logo.js";
import { sceneSvg, propSvg } from "../pixel/scenes.js";
import { renderPet } from "../pixel/pet.js";
import { api, ApiError } from "../lib/api";
import { FileLink, viewerKind } from "./FileViewer";
import { tr, useT } from "../lib/i18n";
const TrText = ({ s }: { s: string }) => <>{useT()(s)}</>;
/** Translate a node if it is a plain string (subscribes the component to language changes). */
function useTn() { const t = useT(); return (n: React.ReactNode) => (typeof n === "string" ? t(n) : n); }

export type IconName = "help" | "home" | "map" | "sword" | "calendar" | "bag" | "paw" | "medal" | "target" | "bell" | "book" | "chart" | "gear" | "users" | "star" | "coin" | "heart" | "bolt" | "flame" | "moon" | "sun" | "check" | "lock" | "chest" | "flag" | "clock" | "puzzle" | "fish" | "ball" | "sparkle" | "shield" | "swords" | "plus" | "close" | "arrow" | "back" | "play" | "replay" | "pin" | "file" | "note" | "hanger" | "sofa" | "coin_stack" | "logout" | "menu" | "upload" | "edit" | "trash" | "eye" | "rocket" | "globe" | "archive" | "search" | "image" | "video" | "link" | "screen" | "school" | "alert" | "info" | "refresh" | "pencil" | "inbox" | "download" | "chevron" | "more" | "trophy" | "mail" | "send" | "clipboard" | "key" | "leaf" | "cards";

/** Inline trusted SVG produced by our own pixel renderers (never user content). */
export const Svg = ({ html, className, style, title }: { html: string; className?: string; style?: React.CSSProperties; title?: string }) =>
  <span className={className} style={style} title={title} dangerouslySetInnerHTML={{ __html: html }} />;
export const Icon = ({ name, size = 18, className = "", label }: { name: IconName | string; size?: number; className?: string; label?: string }) => {
  const t = useT();
  return <Svg html={iconSvg(name, size, label ? t(label) : label)} className={`inline-flex shrink-0 ${className}`} />;
};

/** Coloured pixel tile holding an icon: the main way colour enters the interface. */
export const TONE_TILE: Record<string, string> = {
  primary: "bg-primary-soft text-primary-ink", lilac: "bg-lilac-soft text-lilac-ink", pink: "bg-pink-soft text-pink-ink", sage: "bg-sage-soft text-sage-ink",
  sky: "bg-sky-soft text-sky-ink", peach: "bg-peach-soft text-peach-ink", butter: "bg-butter-soft text-butter-ink",
  success: "bg-success-soft text-success-ink", warn: "bg-warn-soft text-warn-ink", danger: "bg-danger-soft text-danger-ink", info: "bg-info-soft text-info-ink", muted: "bg-sunken text-muted",
};
export const IconTile = ({ name, tone = "primary", size = 36, className = "", style }: { name: string; tone?: string; size?: number; className?: string; style?: React.CSSProperties }) => (
  <span className={`icon-tile ${TONE_TILE[tone] ?? TONE_TILE.primary} ${className}`} style={{ width: size, height: size, ["--icon-fill-op" as any]: 0.35, ...style }}>
    <Icon name={name} size={Math.round(size * 0.5)} />
  </span>
);

/** The Upwise sticker mark and wordmark. `light` sets the word in white for dark backgrounds. */
export const Logo = ({ size = 36, withText = true, light = false }: { size?: number; withText?: boolean; dark?: boolean; light?: boolean }) => { const t = useT(); return (
  <span className="inline-flex items-center gap-2.5">
    <Svg html={logoMarkSvg(size, !withText)} className="inline-flex drop-shadow-sm" />
    {withText && <span className={`font-display font-bold leading-none tracking-tight ${light ? "text-white" : "text-ink"}`} style={{ fontSize: Math.round(size * 0.62) }}>{t("Upwise")}</span>}
  </span>
); };
/** Glowing circular stage for a mascot. */
export const Orb = ({ size = 140, children, className = "" }: { size?: number; children: React.ReactNode; className?: string }) => <div className={`orb ${className}`} style={{ width: size, height: size }}>{children}</div>;
export const Coin = ({ size = 16 }: { size?: number }) => <Svg html={pxCoin(size)} className="inline-flex" />;

/** A wide pixel-art scene (garden, classroom, library, study) that follows night mode. */
/** Tracks the `night` class on <html>, which the auth provider toggles from the user's prefs. */
export function useNightMode() {
  const read = () => typeof document !== "undefined" && document.documentElement.classList.contains("night");
  const [night, setNight] = useState(read);
  useEffect(() => {
    const o = new MutationObserver(() => setNight(read()));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    setNight(read());
    return () => o.disconnect();
  }, []);
  return night;
}

const SCENE_SIZE: Record<string, [number, number]> = { dusk: [240, 80], room: [160, 100], hills: [360, 80] };
export function Scene({ kind, className = "", night }: { kind: "garden" | "classroom" | "library" | "study" | "dusk" | "room" | "hills"; className?: string; night?: boolean }) {
  const auto = useNightMode();
  const isNight = night ?? auto;
  const [w, h] = SCENE_SIZE[kind] ?? [240, 72];
  return <Svg html={sceneSvg(kind, isNight, w, h)} className={`block overflow-hidden ${className}`} />;
}

const VIGNETTES: [string, string, string][] = [["cat_calico", "sleep", "cushion"], ["dog_beagle", "idle", "basket"], ["rabbit_snow", "idle", "books"], ["cat_grey", "idle", "books"], ["rabbit_cinnamon", "sleep", "cushion"], ["dog_shiba", "sleep", "basket"]];
const hash = (tp: string) => [...tp].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
/** A little resting pet: the shared illustration for empty and success states. */
export function Vignette({ seed = "", size = 84, pick }: { seed?: string; size?: number; pick?: number }) {
  const [skin, action, prop] = VIGNETTES[(pick ?? hash(seed)) % VIGNETTES.length];
  return (
    <span className="relative inline-block" style={{ width: size, height: size * 0.95 }} aria-hidden="true">
      <Svg html={propSvg(prop)} className="absolute inset-x-0 bottom-0 block" />
      <Svg html={renderPet({ skin }, { action, size: Math.round(size * 0.78), animate: true })} className="absolute left-1/2 -translate-x-1/2 block" style={{ bottom: size * 0.12 }} />
    </span>
  );
}

/** Inline pixel loader: three hopping squares. */
export const PxDots = ({ className = "bg-primary" }: { className?: string }) => (
  <span className="inline-grid shrink-0 grid-cols-3 gap-[3px]" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={`block h-[6px] w-[6px] ${className}`} style={{ animation: `pxdot .9s steps(2) ${i * 0.15}s infinite` }} />)}</span>
);

export function Spinner({ label = "Loading…" }: { label?: string }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3 p-2" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm text-muted">
        <span className="inline-grid grid-cols-3 gap-[3px]" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className="block h-[6px] w-[6px] bg-primary" style={{ animation: `pxdot .9s steps(2) ${i * 0.15}s infinite` }} />)}</span>
        <span className="font-pixel">{t(label)}</span>
      </div>
      <div className="skeleton h-4 w-2/3" /><div className="skeleton h-4 w-1/2" /><div className="skeleton h-16 w-full" />
    </div>
  );
}
export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const t = useT();
  const msg = t(error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Something went wrong");
  return (
    <div className="card p-5 flex flex-wrap items-center gap-4 bg-danger-soft/50" role="alert">
      <IconTile name="alert" tone="danger" size={44} />
      <div className="flex-1 min-w-[12rem]"><p className="font-display font-semibold text-lg text-danger-ink">{t("That didn't load")}</p><p className="text-sm text-muted">{msg}</p></div>
      {retry && <button className="btn btn-soft btn-sm" onClick={retry}><Icon name="refresh" size={14} />{t("Try again")}</button>}
    </div>
  );
}
export function Empty({ title, children, icon, action, compact }: { title: string; children?: React.ReactNode; icon?: string; action?: React.ReactNode; compact?: boolean }) {
  const tn = useTn();
  return (
    <div className={`card-flat ${compact ? "p-5" : "p-8"} text-center flex flex-col items-center gap-2 border-dashed`}>
      {icon && compact ? <IconTile name={icon} tone="lilac" size={40} /> : <Orb size={compact ? 92 : 124} className="mb-3 mt-1"><Vignette seed={title} size={compact ? 60 : 82} /></Orb>}
      <p className="font-display text-lg font-semibold text-ink">{tn(title)}</p>
      {children && <div className="text-sm text-muted max-w-md">{tn(children)}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
/** Handles the three async states consistently. */
export function Query<T>({ q, children, label }: { q: { data?: T; isLoading: boolean; error: unknown; refetch: () => unknown }; children: (d: T) => React.ReactNode; label?: string }) {
  if (q.isLoading) return <Spinner label={label} />;
  if (q.error) return <ErrorBox error={q.error} retry={() => q.refetch()} />;
  if (q.data === undefined) return null;
  return <>{children(q.data)}</>;
}

export function PageHeader({ title, sub, actions, back, icon, tone = "primary", eyebrow }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; back?: string; icon?: string; tone?: string; eyebrow?: React.ReactNode }) {
  const tn = useTn();
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3" data-tour="page-header">
      <div className="min-w-0 flex items-center gap-3.5">
        {icon && <IconTile name={icon} tone={tone} size={48} className="hidden sm:inline-grid -rotate-3" style={{ border: "2px solid rgb(var(--plum))", boxShadow: "0 3px 0 rgb(var(--plum))", borderRadius: 14 }} />}
        <div className="min-w-0">
          {back && <Link to={back} className="link text-sm inline-flex items-center gap-1.5 mb-1.5"><Icon name="back" size={12} /> {tn("Back")}</Link>}
          {eyebrow && !back && <div className="eyebrow mb-1">{tn(eyebrow)}</div>}
          <h1 className="h1 break-words">{tn(title)}</h1>
          {sub && <p className="text-muted mt-1 max-w-2xl text-[0.875rem]">{tn(sub)}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
export function Section({ title, action, children, className = "", icon, tone = "primary", sub }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; icon?: string; tone?: string; sub?: React.ReactNode }) {
  const tn = useTn();
  return (
    <section className={`card min-w-0 p-4 sm:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && <IconTile name={icon} tone={tone} size={30} />}
            <div className="min-w-0">{title && <h2 className="h2 min-w-0">{tn(title)}</h2>}{sub && <p className="text-xs text-muted mt-0.5">{tn(sub)}</p>}</div>
          </div>
          {action}
        </div>
      )}
      <div className="min-w-0 overflow-x-auto">{children}</div>
    </section>
  );
}

const TONES: Record<string, string> = {
  primary: "bg-primary-soft text-primary-ink", success: "bg-success-soft text-success-ink", warn: "bg-warn-soft text-warn-ink", danger: "bg-danger-soft text-danger-ink",
  info: "bg-info-soft text-info-ink", lilac: "bg-lilac-soft text-lilac-ink", pink: "bg-pink-soft text-pink-ink", sage: "bg-sage-soft text-sage-ink", sky: "bg-sky-soft text-sky-ink",
  peach: "bg-peach-soft text-peach-ink", butter: "bg-butter-soft text-butter-ink", muted: "bg-sunken text-muted",
};
export const Chip = ({ tone = "muted", children, className = "" }: { tone?: string; children: React.ReactNode; className?: string }) => <span className={`chip ${TONES[tone] ?? TONES.muted} ${className}`}>{children}</span>;

export const STATUS: Record<string, [string, string]> = {
  todo: ["To do", "info"], draft: ["Draft", "muted"], in_progress: ["In progress", "lilac"], submitted: ["Submitted", "primary"], processing: ["Marking…", "lilac"], reading: ["Reading your key…", "lilac"],
  needs_review: ["Needs review", "warn"], ready: ["Marked, not sent", "success"], released: ["Released", "success"], graded: ["Marked", "success"], returned: ["Returned for revision", "warn"],
  overdue: ["Overdue", "danger"], missing: ["Missing", "danger"], published: ["Published", "success"], closed: ["Closed", "muted"], review: ["Needs checking", "warn"],
  confirmed: ["Confirmed", "success"], failed: ["Failed", "danger"], generating: ["Generating…", "lilac"], archived: ["Archived", "muted"], scheduled: ["Scheduled", "info"],
  completed: ["Completed", "success"], taught: ["Lessons taught", "success"], not_planned: ["Not planned", "muted"], cancelled: ["Cancelled", "danger"], not_due: ["Not due", "muted"], present: ["Present", "success"], absent: ["Absent", "danger"], late: ["Late", "warn"], excused: ["Excused", "info"],
};
const DOT: Record<string, string> = { info: "bg-info", muted: "bg-faint", lilac: "bg-lilac", primary: "bg-primary", warn: "bg-warn", success: "bg-success", danger: "bg-danger" };
export const StatusChip = ({ s }: { s: string }) => { const tr = useT(); const [l, t] = STATUS[s] ?? [s, "muted"]; return <Chip tone={t}><i className={`inline-block h-[6px] w-[6px] ${DOT[t] ?? "bg-faint"}`} aria-hidden="true" />{tr(l)}</Chip>; };

export const ProgressBar = ({ value, max = 100, tone = "primary", label }: { value: number; max?: number; tone?: string; label?: string }) => { const t = useT(); return (
  <div className="bar" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max} aria-label={label ? t(label) : undefined}>
    <span className={`bg-${tone}`} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
  </div>
); };
export const COLOUR_BG: Record<string, string> = { primary: "bg-primary", lilac: "bg-lilac", success: "bg-success", warn: "bg-warn", info: "bg-info", danger: "bg-danger", pink: "bg-pink", sage: "bg-sage", sky: "bg-sky", peach: "bg-peach", butter: "bg-butter" };
export const COLOUR_SOFT: Record<string, string> = { primary: "bg-primary-soft", lilac: "bg-lilac-soft", success: "bg-success-soft", warn: "bg-warn-soft", info: "bg-info-soft", danger: "bg-danger-soft", pink: "bg-pink-soft", sage: "bg-sage-soft", sky: "bg-sky-soft", peach: "bg-peach-soft", butter: "bg-butter-soft" };

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) { const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  // Keep the latest onClose without re-running the open effect: callers often pass a new arrow function
  // each render, and re-running would move focus back to the first field while someone is typing.
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", k);
    const timer = setTimeout(() => { if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLElement>("input,textarea,select,button:not([data-close])")?.focus(); }, 30);
    return () => { clearTimeout(timer); window.removeEventListener("keydown", k); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  // Rendered at the end of <body> so no parent (e.g. a clipped calendar card) can cut it off.
  // Clicks and keys inside stay inside, so they don't also trigger the element that opened it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-plum/40 backdrop-blur-[2px] p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}
        className={`px-card pop-in w-full ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"} max-h-[92vh] flex flex-col`}>
        <div className="window-bar justify-between !py-2 !px-4 rounded-t-[1.125rem]">
          <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
          <h2 className="flex-1 font-display text-[1.0625rem] font-semibold">{typeof title === "string" ? <TrText s={title} /> : title}</h2>
          <button data-close className="btn btn-ghost btn-sm btn-icon" onClick={onClose} aria-label={t("Close")}><Icon name="close" size={14} /></button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 px-4 py-3 bg-sunken/60 rounded-b-[1.125rem]" style={{ borderTop: "1.5px solid rgb(var(--line))" }}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, React.ReactNode][]; value: T; onChange: (t: T) => void }) {
  const tn = useTn();
  return (
    <div role="tablist" className="inline-flex shrink-0 flex-nowrap gap-1 max-w-full overflow-x-auto no-scrollbar rounded-2xl bg-sunken p-1" style={{ border: "1.5px solid rgb(var(--line))" }}>
      {tabs.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`min-h-[2.125rem] rounded-xl px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap transition ${value === k ? "bg-surface text-primary-ink shadow-[0_2px_0_rgb(var(--plum)/.85)] ring-[1.5px] ring-plum/80" : "text-muted hover:text-ink hover:bg-surface/60"}`}>{tn(l)}</button>
      ))}
    </div>
  );
}

/** A search input with a pixel magnifier. */
export const SearchBox = ({ value, onChange, label = "Search", placeholder = "Search…", className = "" }: { value: string; onChange: (v: string) => void; label?: string; placeholder?: string; className?: string }) => { const t = useT(); return (
  <label className={`relative block w-full sm:w-64 ${className}`}>
    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"><Icon name="search" size={15} /></span>
    <input type="search" className="input pl-9" placeholder={t(placeholder)} value={value} onChange={(e) => onChange(e.target.value)} aria-label={t(label)} />
  </label>
); };

/** Course colour → icon tile tone. */
export const TILE: Record<string, string> = { primary: "primary", lilac: "lilac", success: "sage", warn: "peach", info: "sky", danger: "pink" };

/** An inline callout: info, success, warning or danger, with a pixel icon. */
export function Notice({ tone = "info", icon, title, children, action, className = "" }: { tone?: "info" | "success" | "warn" | "danger" | "primary" | "lilac"; icon?: string; title?: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  const tn = useTn();
  const ic = icon ?? { info: "info", success: "check", warn: "alert", danger: "alert", primary: "sparkle", lilac: "sparkle" }[tone];
  return (
    <div className={`flex flex-wrap items-start gap-3 rounded-2xl p-3.5 ${TONES[tone]} ${className}`} style={{ border: `1.5px solid rgb(var(--${tone}) / .35)` }} role={tone === "danger" ? "alert" : undefined}>
      <span className="mt-0.5"><Icon name={ic} size={18} /></span>
      <div className="min-w-[12rem] flex-1 text-sm text-ink">{title && <p className="font-semibold">{tn(title)}</p>}{tn(children)}</div>
      {action}
    </div>
  );
}

export const Field = ({ label, hint, error, children }: { label: string; hint?: React.ReactNode; error?: string | null; children: React.ReactNode }) => { const tn = useTn(); return (
  <label className="block">
    <span className="label">{tn(label)}</span>
    {children}
    {hint && !error && <span className="mt-1 block text-xs text-muted">{tn(hint)}</span>}
    {error && <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-danger-ink"><Icon name="alert" size={12} />{error}</span>}
  </label>
); };

// ───────── toasts
type Toast = { id: number; kind: "ok" | "err" | "info"; text: string };
const ToastCtx = createContext<{ push: (kind: Toast["kind"], text: string) => void }>({ push: () => {} });
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], text: string) => {
    const id = Math.random();
    setItems((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((tp) => tp.id !== id)), kind === "err" ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] sm:bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm" aria-live="polite">
        {items.map((tp) => (
          <div key={tp.id} role={tp.kind === "err" ? "alert" : "status"} className="px-card anim-rise flex items-start gap-3 px-3 py-3 text-sm font-medium !rounded-2xl">
            <IconTile name={tp.kind === "err" ? "alert" : tp.kind === "ok" ? "check" : "bell"} tone={tp.kind === "err" ? "danger" : tp.kind === "ok" ? "success" : "primary"} size={28} />
            <span className="pt-1">{tp.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export function useToast() {
  const { push } = useContext(ToastCtx);
  // Messages are translated here, so callers pass plain English (or a server message, which falls back to itself).
  return { ok: (m: string) => push("ok", tr(m)), err: (e: unknown) => push("err", tr(e instanceof Error ? e.message : String(e))), info: (m: string) => push("info", tr(m)) };
}

export function Confirm({ open, title, children, confirmLabel = "Confirm", danger, onConfirm, onClose, busy }: { open: boolean; title: string; children?: React.ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void; busy?: boolean }) {
  const t = useT();
  return (
    <Modal open={open} onClose={onClose} title={t(title)} footer={<>
      <button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button>
      <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={busy} onClick={onConfirm}>{busy ? t("Working…") : t(confirmLabel)}</button>
    </>}>{children}</Modal>
  );
}

export const Stat = ({ label, value, icon, tone = "primary", sub }: { label: string; value: React.ReactNode; icon?: string; tone?: string; sub?: React.ReactNode }) => { const tn = useTn(); return (
  <div className="card flex items-center gap-2.5 p-3 lift sm:gap-3.5 sm:p-4">
    {icon && <><IconTile name={icon} tone={tone} size={34} className="sm:hidden" style={{ borderRadius: 11 }} /><IconTile name={icon} tone={tone} size={46} className="hidden sm:inline-grid" style={{ borderRadius: 14 }} /></>}
    <div className="min-w-0"><div className="text-xs font-medium leading-tight text-muted">{tn(label)}</div><div className="num text-[1.375rem] leading-tight text-ink sm:text-[1.625rem]">{tn(value)}</div>{sub && <div className="text-xs text-muted">{tn(sub)}</div>}</div>
  </div>
); };

export function FileDrop({ accept, onFile, label = "Choose a file or drop it here", hint, disabled }: { accept: string; onFile: (f: File) => void; label?: string; hint?: string; disabled?: boolean }) { const t = useT();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f && !disabled) onFile(f); }}
      className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${over ? "border-primary bg-primary-soft" : "border-edge-strong bg-sunken"}`}>
      <IconTile name="upload" tone={over ? "primary" : "sky"} size={44} className={over ? "sticker" : ""} />
      <p className="mt-2 font-semibold">{t(label)}</p>
      {hint && <p className="text-xs text-muted mt-1">{t(hint)}</p>}
      <button type="button" className="btn btn-soft btn-sm mt-3" disabled={disabled} onClick={() => input.current?.click()}>{t("Browse…")}</button>
      <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
  );
}

/** A retro OS-style window: title bar with three dots, a title and optional actions, then the body.
 *  `fill` makes the body take the remaining height and scroll inside (for fit-to-screen desktop layouts). */
export function Window({ title, icon, actions, children, className = "", bodyClass = "p-4", bar, fill, tour }: { title: React.ReactNode; icon?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClass?: string; bar?: string; fill?: boolean; tour?: string }) {
  const tn = useTn();
  return (
    <section className={`window ${className}`} data-tour={tour}>
      <header className="window-bar" style={bar ? ({ ["--bar" as any]: `rgb(var(--${bar}))` }) : undefined}>
        <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
        {icon && <Icon name={icon} size={15} className="ml-1" />}
        <h2 className="min-w-[7rem] flex-1 truncate">{tn(title)}</h2>
        {actions}
      </header>
      <div className={`${fill ? "flex-1 min-h-0 overflow-y-auto" : ""} ${bodyClass}`}>{children}</div>
    </section>
  );
}

type Bp = "xs" | "sm" | "md" | "lg" | "xl" | "xxl";
/**
 * A Bootstrap grid row that puts each child in its own equal-width column.
 * `cols` sets how many columns per row at each breakpoint, e.g. { xs: 1, sm: 2, xl: 4 }; `g` is the gutter (0–5).
 * Children stretch to the tallest one in their row.
 */
export function Cols({ cols = { xs: 1 }, g = 3, className = "", tour, children }: { cols?: Partial<Record<Bp, number>>; g?: 0 | 1 | 2 | 3 | 4 | 5; className?: string; tour?: string; children: React.ReactNode }) {
  const rc = Object.entries(cols).map(([bp, n]) => (bp === "xs" ? `row-cols-${n}` : `row-cols-${bp}-${n}`)).join(" ");
  return (
    <div className={`row row-stretch g-${g} ${rc} ${className}`} data-tour={tour}>
      {React.Children.map(children, (c) => (c === null || c === undefined || c === false ? null : <div className="col">{c}</div>))}
    </div>
  );
}

/** Plain text with web links made clickable (http/https and www. only; everything else stays text). */
export function Linkify({ text }: { text: string }) {
  const parts = text.split(/((?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]'])/gi);
  return <>{parts.map((p, i) => i % 2 === 1
    ? <a key={i} href={/^www\./i.test(p) ? `https://${p}` : p} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-primary-ink underline">{p}</a>
    : <React.Fragment key={i}>{p}</React.Fragment>)}</>;
}

/** Inline formatting: **bold**, *italic*, [text](https://link) and bare web links. Builds elements, never HTML. */
function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\(((?:https?:\/\/|www\.|mailto:)[^\s)]+)\)/g;
  let last = 0, m: RegExpExecArray | null, n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(<Linkify key={`${key}t${n++}`} text={text.slice(last, m.index)} />);
    if (m[1] !== undefined) out.push(<strong key={`${key}b${n++}`}>{inline(m[1], `${key}b${n}`)}</strong>);
    else if (m[2] !== undefined) out.push(<em key={`${key}i${n++}`}>{inline(m[2], `${key}i${n}`)}</em>);
    else out.push(<a key={`${key}a${n++}`} href={/^www\./i.test(m[4]) ? `https://${m[4]}` : m[4]} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary-ink underline">{m[3]}</a>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(<Linkify key={`${key}t${n++}`} text={text.slice(last)} />);
  return out;
}

/** Teacher notes and instructions with light formatting: "## Heading", "- bullet", "1. step", **bold**, *italic*, [links](https://…). Plain text shows as typed. */
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(l);
    if (h) { blocks.push(<p key={i} className={`font-semibold ${h[1].length === 1 ? "text-lg" : "text-base"}`}>{inline(h[2], `h${i}`)}</p>); i++; continue; }
    const list = (re: RegExp) => { const items: React.ReactNode[] = []; while (i < lines.length && re.test(lines[i])) { items.push(<li key={i}>{inline(lines[i].replace(re, ""), `l${i}`)}</li>); i++; } return items; };
    if (/^\s*[-*•]\s+/.test(l)) { blocks.push(<ul key={i} className="list-disc space-y-0.5 pl-5">{list(/^\s*[-*•]\s+/)}</ul>); continue; }
    if (/^\s*\d+[.)]\s+/.test(l)) { blocks.push(<ol key={i} className="list-decimal space-y-0.5 pl-5">{list(/^\s*\d+[.)]\s+/)}</ol>); continue; }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\s*[-*•]\s|\s*\d+[.)]\s)/.test(lines[i])) { para.push(lines[i]); i++; }
    blocks.push(<p key={i} className="whitespace-pre-wrap">{inline(para.join("\n"), `p${i}`)}</p>);
  }
  return <div className={`space-y-2 break-words ${className}`}>{blocks}</div>;
}

/** A notes box with buttons for bold, italic, bullets and links, and a preview of what students see. */
export function NotesEditor({ label, hint, value, onChange, disabled, placeholder, minRows = 5 }: { label: string; hint?: string; value: string; onChange: (v: string) => void; disabled?: boolean; placeholder?: string; minRows?: number }) { const t = useT();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [preview, setPreview] = useState(false);
  const id = useRef(`notes-${Math.random().toString(36).slice(2)}`).current;
  const wrap = (before: string, after = before, fallback = "text") => {
    const el = ref.current; if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd, sel = value.slice(a, b) || fallback;
    onChange(value.slice(0, a) + before + sel + after + value.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + before.length, a + before.length + sel.length); });
  };
  const bullets = () => {
    const el = ref.current; if (!el) return;
    const a = value.lastIndexOf("\n", el.selectionStart - 1) + 1, b = el.selectionEnd;
    const block = value.slice(a, b) || "";
    const next = (block || t("Point")).split("\n").map((l) => (/^\s*[-*•]\s+/.test(l) ? l : `- ${l}`)).join("\n");
    onChange(value.slice(0, a) + next + value.slice(b));
    requestAnimationFrame(() => el.focus());
  };
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-1">
        <label htmlFor={id} className="label mb-0 mr-auto">{label}</label>
        {!disabled && !preview && <>
          <button type="button" className="btn btn-ghost btn-sm font-bold" onClick={() => wrap("**", "**", t("text"))} aria-label={t("Bold")} title={t("Bold")}>B</button>
          <button type="button" className="btn btn-ghost btn-sm italic" onClick={() => wrap("*", "*", t("text"))} aria-label={t("Italic")} title={t("Italic")}>I</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={bullets} aria-label={t("Bulleted list")} title={t("Bulleted list")}>• {t("List")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => wrap("[", "](https://)", t("link text"))} aria-label={t("Link")} title={t("Link")}>{t("Link")}</button>
        </>}
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? t("Edit") : t("Preview")}</button>
      </div>
      {preview ? <div className="input min-h-[5.625rem] h-auto">{value.trim() ? <RichText text={value} /> : <span className="text-muted">{t("Nothing yet.")}</span>}</div>
        : <textarea id={id} ref={ref} className="input" style={{ minHeight: `${minRows * 1.5 + 1}rem` }} disabled={disabled} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </div>
  );
}

/** Materials attached to an assignment. PDFs and pictures open over the homework; anything else opens its material page. */
export function AttachedMaterials({ items }: { items?: { id: string; title: string; file_id?: string | null; original_name?: string | null }[] }) { const t = useT();
  if (!items?.length) return null;
  return (
    <div>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{t("Materials")}</div>
      <ul className="space-y-1">{items.map((m) => {
        const cls = "flex w-full items-center gap-2 rounded-xl bg-sky-soft px-2.5 py-1.5 text-left text-sm font-semibold text-sky-ink hover:underline";
        const body = <><Icon name={m.file_id ? "file" : "note"} size={14} /><span className="flex-1">{m.title}</span>{m.original_name && <span className="text-[0.6875rem] font-normal opacity-70">{m.original_name.split(".").pop()?.toUpperCase()}</span>}</>;
        return <li key={m.id}>{m.file_id && viewerKind(m.original_name)
          // Fetching the material is what records "Who has opened it" for the teacher.
          ? <FileLink fileId={m.file_id} name={m.original_name!} className={cls} onOpen={() => void api.get(`/materials/${m.id}`).catch(() => undefined)}>{body}</FileLink>
          : <a href={`/materials/${m.id}`} target="_blank" rel="noopener noreferrer" className={cls}>{body}</a>}</li>;
      })}</ul>
    </div>
  );
}
