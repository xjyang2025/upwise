// Cards of different heights, packed so a short card never leaves a hole beside a tall one.
// Each child goes into the shortest column, in reading order; `Wide` cards take two columns. One column on phones.
import React, { useLayoutEffect, useRef } from "react";

const GAP = 20;

/** A card that takes two columns when there are three. `always`: also when there are only two (weeks, charts). */
export function Wide({ children }: { children: React.ReactNode; always?: boolean }) { return <>{children}</>; }

export function Flow({ children, min = 304, max = 3 }: { children: React.ReactNode; /** narrowest a column may be, in px */ min?: number; max?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const items = React.Children.toArray(children).filter(React.isValidElement) as React.ReactElement[];
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    let frame = 0;
    const place = () => {
      const cards = ([...el.children] as HTMLElement[]), n = Math.max(1, Math.min(max, Math.floor((el.clientWidth + GAP) / (min + GAP))));
      el.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      const span = (c: HTMLElement) => (c.dataset.wide && n > (c.dataset.wide === "always" ? 1 : 2) ? 2 : 1);
      for (const c of cards) { c.style.display = ""; c.style.gridColumn = `span ${span(c)}`; c.style.gridRow = "auto"; c.style.height = "auto"; }
      const tall = cards.map((c) => (c.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0);
      const col = new Array<number>(n).fill(0), last = new Array<number>(n).fill(-1), spot: { at: number; w: number; y: number }[] = [];
      cards.forEach((c, i) => {
        if (!tall[i]) { c.style.display = "none"; return; }
        const w = span(c); let at = 0, y = Infinity;
        for (let k = 0; k + w <= n; k++) { const top = Math.max(...col.slice(k, k + w)); if (top < y) { y = top; at = k; } }
        spot[i] = { at, w, y };
        for (let k = at; k < at + w; k++) { col[k] = y + tall[i] + GAP; last[k] = i; }
      });
      const end = Math.max(...col);
      cards.forEach((c, i) => {
        if (!tall[i]) return;
        const { at, w, y } = spot[i], spare = end - (y + tall[i] + GAP);
        // The last card of a column that ends a little early grows to line up with the others.
        const h = tall[i] + (spare <= 160 && last.slice(at, at + w).every((k) => k === i) ? spare : 0);
        c.style.gridColumn = `${at + 1} / span ${w}`; c.style.gridRow = `${Math.round(y) + 1} / span ${Math.ceil(h + GAP)}`; c.style.height = `${h}px`;
      });
    };
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
    place();
    const sizes = new ResizeObserver(later), words = new MutationObserver(later);
    sizes.observe(el); for (const c of el.children) { if (c.firstElementChild) sizes.observe(c.firstElementChild); words.observe(c, { childList: true, subtree: true, characterData: true }); }
    el.addEventListener("load", later, true); document.fonts?.ready.then(later);
    return () => { cancelAnimationFrame(frame); sizes.disconnect(); words.disconnect(); el.removeEventListener("load", later, true); };
  });
  return <div ref={box} className="flow">{items.map((c, i) => <div key={c.key ?? i} data-wide={c.type === Wide ? (c.props.always ? "always" : "yes") : undefined}>{c}</div>)}</div>;
}
