// Reorder a list by dragging a row's handle, with a mouse, a finger or a pen. Rows only slide while dragging; the list
// itself changes once, on drop. The caller keeps its up and down buttons, so the keyboard can do the same.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointer, type RefObject } from "react";

interface Drag { from: number; to: number; dy: number; size: number }
export function useDragList(list: RefObject<HTMLElement | null>, onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null), stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const start = (from: number) => (e: RPointer<HTMLElement>) => {
    if (e.button || !list.current) return;
    e.preventDefault();
    const rows = [...list.current.querySelectorAll<HTMLElement>("[data-drag]")].map((el) => { const r = el.getBoundingClientRect(); return { mid: r.top + window.scrollY + r.height / 2, h: r.height }; });
    const y0 = e.clientY + window.scrollY, pid = e.pointerId; let y = e.clientY, to = from, frame = 0;
    const measure = () => {
      const dy = y + window.scrollY - y0, mid = rows[from].mid + dy;
      to = from;
      rows.forEach((r, k) => { if (k < from && mid < r.mid) to = Math.min(to, k); if (k > from && mid > r.mid) to = Math.max(to, k); });
      setDrag({ from, to, dy, size: rows[from].h });
    };
    // Near the top or bottom of the screen the page scrolls along, faster the closer it gets.
    const tick = () => {
      const top = 110 - y, bottom = y - (window.innerHeight - 110), by = top > 0 ? -Math.min(16, top / 5) : bottom > 0 ? Math.min(16, bottom / 5) : 0;
      const last = rows[rows.length - 1].mid + 160 - window.innerHeight;
      if (by && (by < 0 || window.scrollY < last)) { window.scrollBy(0, by); measure(); }
      frame = requestAnimationFrame(tick);
    };
    const move = (ev: PointerEvent) => { if (ev.pointerId === pid) { y = ev.clientY; measure(); } };
    const end = (keep: boolean) => { stop.current?.(); if (keep && to !== from) onMove(from, to); };
    const up = (ev: PointerEvent) => { if (ev.pointerId === pid) end(true); }, cancel = (ev: PointerEvent) => { if (ev.pointerId === pid) end(false); }, key = (ev: KeyboardEvent) => { if (ev.key === "Escape") end(false); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel); window.addEventListener("keydown", key);
    stop.current = () => { cancelAnimationFrame(frame); window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); window.removeEventListener("keydown", key); stop.current = null; setDrag(null); };
    measure(); frame = requestAnimationFrame(tick);
  };
  const row = (k: number): { className: string; style?: CSSProperties } => {
    if (!drag) return { className: "" };
    if (k === drag.from) return { className: "is-dragged", style: { transform: `translateY(${drag.dy}px)` } };
    const by = k > drag.from && k <= drag.to ? -drag.size : k < drag.from && k >= drag.to ? drag.size : 0;
    return { className: "", style: { transform: `translateY(${by}px)` } };
  };
  return { start, row, dragging: !!drag };
}
