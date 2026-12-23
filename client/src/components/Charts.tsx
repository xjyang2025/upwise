// Small charts drawn in the app's own ink: one hue per chart, thin marks, a readout on hover, tap or arrow keys.
import React, { useEffect, useRef, useState } from "react";
import { useT } from "../lib/i18n";
import { Icon } from "./ui";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null); const [w, setW] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const o = new ResizeObserver(([e]) => setW(e.contentRect.width)); o.observe(el); return () => o.disconnect(); }, []);
  return [ref, w] as const;
}
export type Point = { label: string; value: number | null; detail?: string; note?: string };

/** Percentages in the order they happened. */
export function TrendChart({ points, height = 220, label }: { points: Point[]; height?: number; label: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(); const [on, setOn] = useState<number | null>(null);
  const pts = points.filter((p): p is Point & { value: number } => p.value !== null);
  const L = 34, R = 16, T = 14, B = 28, W = Math.max(0, w - L - R), H = height - T - B;
  const lo = Math.max(0, Math.min(50, Math.floor((Math.min(100, ...pts.map((p) => p.value)) - 5) / 10) * 10));
  const x = (i: number) => L + (pts.length < 2 ? W / 2 : (i * W) / (pts.length - 1)), y = (v: number) => T + H - ((v - lo) / (100 - lo)) * H;
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(p.value)}`).join("");
  const near = (cx: number) => { const r = ref.current!.getBoundingClientRect(); return pts.reduce((b, _, i) => (Math.abs(x(i) - (cx - r.left)) < Math.abs(x(b) - (cx - r.left)) ? i : b), 0); };
  const h = on !== null ? pts[on] : null;
  const ticks = lo >= 40 ? [lo, (lo + 100) / 2, 100] : [lo, 50, 100];
  return (
    <div ref={ref} className="relative select-none rounded-xl" style={{ height }} tabIndex={0} role="img" aria-label={`${label}: ${pts.map((p) => `${p.label} ${p.value}%`).join(", ")}`}
      onPointerMove={(e) => pts.length && setOn(near(e.clientX))} onPointerDown={(e) => pts.length && setOn(near(e.clientX))} onPointerLeave={() => setOn(null)} onBlur={() => setOn(null)}
      onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); setOn((i) => Math.min(pts.length - 1, (i ?? -1) + 1)); } if (e.key === "ArrowLeft") { e.preventDefault(); setOn((i) => Math.max(0, (i ?? pts.length) - 1)); } }}>
      {w > 0 && <svg width={w} height={height} className="block overflow-visible" aria-hidden="true">
        {ticks.map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="rgb(var(--line))" /><text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-muted text-xs tabular-nums">{Math.round(v)}</text></g>)}
        {pts.length > 1 && <path d={`${line}L${x(pts.length - 1)} ${T + H}L${x(0)} ${T + H}Z`} fill="rgb(var(--primary) / .1)" />}
        <path d={line} fill="none" stroke="rgb(var(--primary))" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        {on !== null && <line x1={x(on)} x2={x(on)} y1={T} y2={T + H} stroke="rgb(var(--edge-strong))" />}
        {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r={on === i ? 6 : 4.5} fill="rgb(var(--primary))" stroke="rgb(var(--surface))" strokeWidth="2" />)}
        {pts.length > 0 && <text x={Math.min(x(pts.length - 1), w - R)} y={y(pts[pts.length - 1].value) - 12} textAnchor="end" className="fill-ink text-sm font-bold tabular-nums">{pts[pts.length - 1].value}%</text>}
        {pts.length > 0 && [0, pts.length - 1].filter((i, k, a) => a.indexOf(i) === k).map((i) => <text key={i} x={x(i)} y={height - 7} textAnchor={pts.length < 2 ? "middle" : i ? "end" : "start"} className="fill-muted text-xs">{pts[i].note ?? pts[i].label}</text>)}
      </svg>}
      {h && <div className="pointer-events-none absolute z-10 w-max max-w-[15rem] rounded-xl border border-line bg-surface px-3 py-2 text-sm" style={{ boxShadow: "var(--shadow-pop)", top: 0, left: Math.max(0, Math.min(w - 200, x(on!) - 90)) }}>
        <p className="font-semibold leading-snug">{h.label}</p><p className="text-muted"><b className="num text-ink">{h.value}%</b>{h.detail ? ` · ${h.detail}` : ""}</p>
      </div>}
    </div>
  );
}

/** Labelled bars, longest reading first as given. The number sits beside the bar, so colour is never the only cue. */
export function BarRows({ rows, max = 100, unit = "%", empty = "No marks yet" }: { rows: { id: string; label: React.ReactNode; value: number | null; note?: React.ReactNode; tone?: string }[]; max?: number; unit?: string; empty?: string }) {
  const t = useT();
  return (
    <ul className="space-y-3.5">{rows.map((r) => (
      <li key={r.id}>
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[0.9375rem]"><span className="min-w-0 font-semibold">{r.label}</span><span className="shrink-0 text-sm text-muted">{r.value === null ? t(empty) : <b className="num text-[0.9375rem] text-ink">{r.value}{unit}</b>}</span></div>
        <div className="bar"><span className={`bg-${r.tone ?? "primary"}`} style={{ width: `${r.value === null ? 0 : Math.max(1.5, (r.value / max) * 100)}%` }} /></div>
        {r.note && <p className="mt-1 text-sm text-muted">{r.note}</p>}
      </li>))}</ul>
  );
}

/** Upright bars with the value on top. */
export function Columns({ items, height = 150, max, unit = "", label }: { items: { label: string; value: number; title?: string }[]; height?: number; max?: number; unit?: string; label: string }) {
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  const many = items.length > 7;
  return (
    <div role="img" aria-label={`${label}: ${items.map((i) => `${i.label} ${i.value}${unit}`).join(", ")}`}>
      <div className="flex items-end gap-1.5 border-b border-edge sm:gap-2" style={{ height }}>
        {items.map((i, k) => (
          <div key={k} className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={i.title ?? `${i.label}: ${i.value}${unit}`}>
            <span className={`num mb-1 text-xs text-muted ${many ? "opacity-0 transition-opacity group-hover:opacity-100" : ""}`}>{i.value}{unit}</span>
            <span className="w-full max-w-9 rounded-t bg-primary/85 transition-colors group-hover:bg-primary" style={{ height: `${(i.value / top) * (100 - 2200 / height)}%`, minHeight: i.value ? 3 : 0 }} />
          </div>))}
      </div>
      <div className="mt-1.5 flex gap-1.5 sm:gap-2">{items.map((i, k) => <span key={k} className="min-w-0 flex-1 truncate text-center text-xs text-muted">{many && k % Math.ceil(items.length / 5) && k !== items.length - 1 ? "" : i.label}</span>)}</div>
    </div>
  );
}

/** A word-sized line for table rows. */
export function Sparkline({ values, w = 84, h = 26 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return <span className="text-sm text-faint">–</span>;
  const lo = Math.min(...values), hi = Math.max(...values), span = Math.max(8, hi - lo);
  const x = (i: number) => 3 + (i * (w - 8)) / (values.length - 1), y = (v: number) => h - 4 - ((v - lo) / span) * (h - 8);
  return <svg width={w} height={h} aria-hidden="true" className="block"><path d={values.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join("")} fill="none" stroke="rgb(var(--primary))" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /><circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r="3" fill="rgb(var(--primary))" /></svg>;
}

/** Change since earlier work: arrow, sign and number, so it reads without colour. */
export const Change = ({ v }: { v: number | null }) => { const t = useT(); return v === null ? <span className="text-faint">–</span> : Math.abs(v) < 2 ? <span className="text-sm text-muted">{t("Steady")}</span>
  : <span className={`inline-flex items-center gap-1 text-sm font-semibold ${v > 0 ? "text-success-ink" : "text-danger-ink"}`}><Icon name={v > 0 ? "trend" : "trenddown"} size={13} />{v > 0 ? "+" : "−"}{Math.abs(v)}</span>; };

/** A progress ring with the number in the middle. */
export function Ring({ value, size = 64, tone = "primary", label }: { value: number | null; size?: number; tone?: string; label?: string }) {
  const r = size / 2 - 4, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${label ?? ""} ${value === null ? "–" : `${value}%`}`}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--plum) / .1)" strokeWidth="6" />
        {value !== null && value > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`rgb(var(--${tone}))`} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} style={{ transition: "stroke-dasharray .7s var(--ease)" }} />}</svg>
      <span className="num relative" style={{ fontSize: size * 0.25 }}>{value === null ? "–" : `${value}%`}</span>
    </span>
  );
}

/** Parts of a whole, with the counts written beside it so nothing depends on telling the colours apart. */
export function Donut({ parts, centre, note, size = 132, label }: { parts: { label: string; value: number; tone: string }[]; centre: React.ReactNode; note?: string; size?: number; label: string }) {
  const t = useT(); const all = parts.filter((p) => p.value > 0), total = all.reduce((a, p) => a + p.value, 0), r = size / 2 - 9, c = 2 * Math.PI * r, gap = all.length > 1 ? 3 : 0; let at = 0;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${label}: ${all.map((p) => `${t(p.label)} ${p.value}`).join(", ")}`}>
        <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--line))" strokeWidth="14" />
          {all.map((p) => { const len = (p.value / total) * c, el = <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`rgb(var(--${p.tone}))`} strokeWidth="14" strokeDasharray={`${Math.max(1, len - gap)} ${c}`} strokeDashoffset={-at}><title>{`${t(p.label)}: ${p.value}`}</title></circle>; at += len; return el; })}</svg>
        <span className="relative text-center"><span className="num block text-2xl leading-none">{centre}</span>{note && <span className="mt-0.5 block text-xs text-muted">{t(note)}</span>}</span>
      </span>
      <ul className="min-w-[8rem] flex-1 space-y-1.5 text-sm">{parts.map((p) => <li key={p.label} className="flex items-center gap-2"><i className={`h-2.5 w-2.5 shrink-0 rounded-full`} style={{ background: `rgb(var(--${p.tone}))` }} /><span className="flex-1 text-muted">{t(p.label)}</span><b className="num">{p.value}</b></li>)}</ul>
    </div>
  );
}
