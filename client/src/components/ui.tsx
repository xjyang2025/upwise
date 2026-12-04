// Shared UI primitives in the Upwise pixel style.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { iconSvg } from "../pixel/icons.js";
import { logoMarkSvg, owlSvgG, pxSvg, pxCoin } from "../pixel/kit.js";
import { ApiError } from "../lib/api";

export type IconName = "home" | "map" | "sword" | "calendar" | "bag" | "paw" | "medal" | "target" | "bell" | "book" | "chart" | "gear" | "users" | "star" | "coin" | "heart" | "bolt" | "flame" | "moon" | "sun" | "check" | "lock" | "chest" | "flag" | "clock" | "puzzle" | "fish" | "ball" | "sparkle" | "shield" | "swords" | "plus" | "close" | "arrow" | "back" | "play" | "replay" | "pin" | "file" | "note" | "hanger" | "sofa" | "coin_stack" | "logout" | "menu" | "upload" | "edit" | "trash" | "eye" | "rocket" | "globe" | "archive" | "search" | "image" | "video" | "link" | "screen" | "school";

/** Inline trusted SVG produced by our own pixel renderers (never user content). */
export const Svg = ({ html, className, style, title }: { html: string; className?: string; style?: React.CSSProperties; title?: string }) =>
  <span className={className} style={style} title={title} dangerouslySetInnerHTML={{ __html: html }} />;
export const Icon = ({ name, size = 18, className = "", label }: { name: IconName | string; size?: number; className?: string; label?: string }) =>
  <Svg html={iconSvg(name, size, label)} className={`inline-flex shrink-0 ${className}`} />;
export const Logo = ({ size = 36, withText = true, dark = false }: { size?: number; withText?: boolean; dark?: boolean }) => (
  <span className="inline-flex items-center gap-2">
    <Svg html={logoMarkSvg(size, true, dark)} className="inline-flex" />
    {withText && <span className="pixel text-lg font-bold tracking-tight">Upwise</span>}
  </span>
);
export const Owl = ({ pose = "idle", size = 80, look = [0, 0], className = "" }: { pose?: string; size?: number; look?: number[]; className?: string }) =>
  <Svg html={pxSvg("-1 -1 22 24", owlSvgG(pose, look, 0, 0, ""), `width="${size}" height="${size * 24 / 22}" aria-hidden="true"`)} className={`inline-flex ${className}`} />;
export const Coin = ({ size = 16 }: { size?: number }) => <Svg html={pxCoin(size)} className="inline-flex" />;

export function Spinner({ label = "Loading…" }: { label?: string }) {
  return <div className="flex items-center gap-3 p-6 text-muted" role="status"><span className="h-4 w-4 animate-spin rounded-[3px] border-[3px] border-primary border-t-transparent" />{label}</div>;
}
export function ErrorBox({ error, retry }: { error: unknown; retry?: () => void }) {
  const msg = error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div className="card p-5 flex items-start gap-4 border-danger/40" role="alert">
      <Owl pose="sad" size={48} />
      <div className="flex-1"><p className="font-extrabold">That didn't load</p><p className="text-sm text-muted">{msg}</p></div>
      {retry && <button className="btn btn-soft btn-sm" onClick={retry}>Try again</button>}
    </div>
  );
}
export function Empty({ title, children, icon = "sparkle", action }: { title: string; children?: React.ReactNode; icon?: string; action?: React.ReactNode }) {
  return (
    <div className="card p-8 text-center flex flex-col items-center gap-2">
      <Icon name={icon} size={32} />
      <p className="font-extrabold text-lg">{title}</p>
      {children && <div className="text-sm text-muted max-w-md">{children}</div>}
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

export function PageHeader({ title, sub, actions, back }: { title: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; back?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back && <Link to={back} className="link text-sm inline-flex items-center gap-1 mb-1"><Icon name="back" size={12} /> Back</Link>}
        <h1 className="h1">{title}</h1>
        {sub && <p className="text-muted mt-1">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
export function Section({ title, action, children, className = "" }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card min-w-0 p-4 sm:p-5 ${className}`}>
      {(title || action) && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">{title && <h2 className="h2 min-w-0">{title}</h2>}{action}</div>}
      <div className="min-w-0 overflow-x-auto">{children}</div>
    </section>
  );
}

const TONES: Record<string, string> = {
  primary: "bg-primary-soft text-primary-ink", success: "bg-success-soft text-success", warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info", lilac: "bg-lilac-soft text-lilac", muted: "bg-sunken text-muted border border-edge",
};
export const Chip = ({ tone = "muted", children, className = "" }: { tone?: string; children: React.ReactNode; className?: string }) => <span className={`chip ${TONES[tone] ?? TONES.muted} ${className}`}>{children}</span>;

export const STATUS: Record<string, [string, string]> = {
  todo: ["To do", "info"], draft: ["Draft", "muted"], in_progress: ["In progress", "lilac"], submitted: ["Submitted", "primary"], processing: ["Marking…", "lilac"],
  needs_review: ["Needs review", "warn"], ready: ["Ready to release", "success"], released: ["Released", "success"], graded: ["Marked", "success"], returned: ["Returned for revision", "warn"],
  overdue: ["Overdue", "danger"], missing: ["Missing", "danger"], published: ["Published", "success"], closed: ["Closed", "muted"], review: ["Needs checking", "warn"],
  confirmed: ["Confirmed", "success"], failed: ["Failed", "danger"], generating: ["Generating…", "lilac"], archived: ["Archived", "muted"], scheduled: ["Scheduled", "info"],
  completed: ["Completed", "success"], cancelled: ["Cancelled", "danger"], not_due: ["Not due", "muted"], present: ["Present", "success"], absent: ["Absent", "danger"], late: ["Late", "warn"], excused: ["Excused", "info"],
};
export const StatusChip = ({ s }: { s: string }) => { const [l, t] = STATUS[s] ?? [s, "muted"]; return <Chip tone={t}>{l}</Chip>; };

export const ProgressBar = ({ value, max = 100, tone = "primary", label }: { value: number; max?: number; tone?: string; label?: string }) => (
  <div className="bar" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
    <span className={`bg-${tone}`} style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }} />
  </div>
);
export const COLOUR_BG: Record<string, string> = { primary: "bg-primary", lilac: "bg-lilac", success: "bg-success", warn: "bg-warn", info: "bg-info", danger: "bg-danger" };
export const COLOUR_SOFT: Record<string, string> = { primary: "bg-primary-soft", lilac: "bg-lilac-soft", success: "bg-success-soft", warn: "bg-warn-soft", info: "bg-info-soft", danger: "bg-danger-soft" };

export function Modal({ open, onClose, title, children, wide, footer }: { open: boolean; onClose: () => void; title: React.ReactNode; children: React.ReactNode; wide?: boolean; footer?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    setTimeout(() => ref.current?.querySelector<HTMLElement>("input,textarea,select,button")?.focus(), 30);
    return () => { window.removeEventListener("keydown", k); prev?.focus?.(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}
        className={`px-card anim-pop w-full ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"} max-h-[92vh] flex flex-col rounded-b-none sm:rounded-[10px]`}>
        <div className="flex items-center justify-between gap-2 border-b-2 border-plum/80 px-4 py-3">
          <h2 className="h2">{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close"><Icon name="close" size={14} /></button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-edge px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, React.ReactNode][]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 rounded-[10px] bg-sunken p-1 border border-edge w-fit max-w-full overflow-x-auto">
      {tabs.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`rounded-[7px] px-3 py-1.5 text-sm font-extrabold whitespace-nowrap ${value === k ? "bg-surface text-ink shadow-pxsm border-2 border-plum" : "text-muted hover:text-ink border-2 border-transparent"}`}>{l}</button>
      ))}
    </div>
  );
}

export const Field = ({ label, hint, error, children }: { label: string; hint?: React.ReactNode; error?: string | null; children: React.ReactNode }) => (
  <label className="block">
    <span className="label">{label}</span>
    {children}
    {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    {error && <span className="mt-1 block text-xs font-bold text-danger">{error}</span>}
  </label>
);

// ───────── toasts
type Toast = { id: number; kind: "ok" | "err" | "info"; text: string };
const ToastCtx = createContext<{ push: (kind: Toast["kind"], text: string) => void }>({ push: () => {} });
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast["kind"], text: string) => {
    const id = Math.random();
    setItems((x) => [...x.slice(-3), { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === "err" ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-20 sm:bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`px-card anim-rise px-4 py-3 text-sm font-bold flex items-start gap-2 ${t.kind === "err" ? "bg-danger-soft" : t.kind === "ok" ? "bg-success-soft" : ""}`}>
            <Icon name={t.kind === "err" ? "close" : t.kind === "ok" ? "check" : "bell"} size={14} className="mt-0.5" />{t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export function useToast() {
  const { push } = useContext(ToastCtx);
  return { ok: (t: string) => push("ok", t), err: (e: unknown) => push("err", e instanceof Error ? e.message : String(e)), info: (t: string) => push("info", t) };
}

export function Confirm({ open, title, children, confirmLabel = "Confirm", danger, onConfirm, onClose, busy }: { open: boolean; title: string; children?: React.ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<>
      <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={busy} onClick={onConfirm}>{busy ? "Working…" : confirmLabel}</button>
    </>}>{children}</Modal>
  );
}

export const Stat = ({ label, value, icon, tone = "primary", sub }: { label: string; value: React.ReactNode; icon?: string; tone?: string; sub?: React.ReactNode }) => (
  <div className="card p-4 flex items-center gap-3">
    {icon && <span className={`grid h-10 w-10 place-items-center rounded-[8px] ${COLOUR_SOFT[tone] ?? "bg-sunken"}`}><Icon name={icon} size={20} /></span>}
    <div className="min-w-0"><div className="text-xs font-extrabold uppercase tracking-wide text-muted">{label}</div><div className="text-xl font-black">{value}</div>{sub && <div className="text-xs text-muted">{sub}</div>}</div>
  </div>
);

export function FileDrop({ accept, onFile, label = "Choose a file or drop it here", hint, disabled }: { accept: string; onFile: (f: File) => void; label?: string; hint?: string; disabled?: boolean }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files?.[0]; if (f && !disabled) onFile(f); }}
      className={`rounded-[10px] border-2 border-dashed p-6 text-center transition ${over ? "border-primary bg-primary-soft" : "border-edge bg-sunken"}`}>
      <Icon name="upload" size={28} />
      <p className="mt-2 font-extrabold">{label}</p>
      {hint && <p className="text-xs text-muted mt-1">{hint}</p>}
      <button type="button" className="btn btn-soft btn-sm mt-3" disabled={disabled} onClick={() => input.current?.click()}>Browse…</button>
      <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
  );
}
