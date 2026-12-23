// Covers built from the supplied plants and pet furniture, and small desk still-lifes for empty states (drawn as SVG).
import React from "react";

const TALL: Record<string, number> = { "home/tower": 9, "home/tree": 8.5, "plant/fig": 8, "plant/monstera": 6, "plant/pothos": 4.5, "plant/fern": 5, "plant/cactus": 3.6, "plant/spider": 4.6, "plant/bonsai": 4.6 };
/** A wide, calm banner: things stand on its floor at the right, words go on the left. */
export function Cover({ things = [], children, className = "", tour }: { things?: string[]; children: React.ReactNode; className?: string; tour?: string }) {
  return (
    <section className={`cover ${className}`} data-tour={tour}>
      <div className="cover-things max-lg:hidden" style={{ right: "1.5rem" }} aria-hidden="true">{things.map((k) => <img key={k} src={`/art/${k}.webp`} alt="" style={{ height: `${TALL[k] ?? 5}rem` }} />)}</div>
      {children}
    </section>
  );
}

const v = (n: string, a = 1) => `rgb(var(--${n}) / ${a})`;
type SpotName = "books" | "mail" | "planner" | "tea" | "search" | "game" | "people" | "pin";
const SPOT: Record<string, SpotName> = {
  check: "tea", calendar: "planner", clock: "planner", mail: "mail", inbox: "mail", bell: "mail", puzzle: "game", target: "game", trophy: "game", search: "search",
  users: "people", school: "people", pin: "pin", flag: "planner", star: "tea", sparkle: "tea",
};
/** A small desk still-life for empty and finished states. Pick by icon name or directly by `name`. */
export function Spot({ icon, name, size = 120, className = "" }: { icon?: string; name?: SpotName; size?: number; className?: string }) {
  const kind = name ?? SPOT[icon ?? ""] ?? "books";
  const leaf = (x: number, y: number, s = 1) => <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M0 0V-26" stroke={v("sage-ink")} strokeWidth="2.500" strokeLinecap="round" /><path d="M0 -10C-12 -10 -16 -18 -16 -26C-6 -26 0 -20 0 -10ZM0 -16C10 -16 16 -24 15 -33C5 -32 0 -26 0 -16ZM0 -24C-9 -26 -11 -34 -8 -42C0 -38 3 -31 0 -24Z" fill={v("sage")} /></g>;
  const pot = (x: number, y: number) => <g transform={`translate(${x} ${y})`}>{leaf(12, 2)}<path d="M0 0H24L21 20Q20 23 17 23H7Q4 23 3 20Z" fill={v("peach")} /><rect x="-2" y="-3" width="28" height="7" rx="2.500" fill={v("peach")} /><rect x="-2" y="-3" width="28" height="7" rx="2.500" fill="#000" opacity=".08" /></g>;
  return (
    <svg viewBox="0 0 160 120" width={size} height={size * 0.75} className={className} aria-hidden="true" focusable="false">
      <ellipse cx="80" cy="66" rx="70" ry="50" fill={v("sage-soft")} />
      <path d="M12 104H148" stroke={v("edge-strong")} strokeWidth="3" strokeLinecap="round" />
      {kind === "books" && <>{pot(112, 80)}
        <g transform="rotate(-2 70 96)"><rect x="32" y="90" width="70" height="13" rx="3" fill={v("sky")} /><rect x="38" y="93" width="64" height="7" fill={v("surface")} /><rect x="38" y="76" width="60" height="13" rx="3" fill={v("pink")} /><rect x="38" y="79" width="55" height="7" fill={v("surface")} /></g>
        <path d="M34 70C46 60 60 60 70 68C80 60 94 60 106 70V42C94 34 80 34 70 42C60 34 46 34 34 42Z" fill={v("surface")} stroke={v("edge-strong")} strokeWidth="2.500" strokeLinejoin="round" /><path d="M70 42V68M43 47c6-3 12-3 18-1M43 55c6-3 12-3 18-1M79 46c6-2 12-2 18 1M79 54c6-2 12-2 18 1" stroke={v("edge-strong")} strokeWidth="2" strokeLinecap="round" fill="none" /></>}
      {kind === "tea" && <>{pot(24, 80)}
        <g><path d="M62 28H122V92H62Z" transform="rotate(4 92 60)" fill={v("surface")} stroke={v("edge")} strokeWidth="2" /><g transform="rotate(4 92 60)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M70 44l4 4 7-8M70 60l4 4 7-8M70 76l4 4 7-8" stroke={v("success")} /><path d="M90 44h24M90 60h18M90 76h22" stroke={v("edge-strong")} /></g></g>
        <g><path d="M94 78H130V92Q130 104 118 104H106Q94 104 94 92Z" fill={v("butter")} /><path d="M130 82h5q6 0 6 6t-6 6h-6" fill="none" stroke={v("butter")} strokeWidth="4" /><path d="M105 70q-4-5 0-10t0-10M116 70q-4-5 0-10t0-10" stroke={v("edge-strong")} strokeWidth="2.500" strokeLinecap="round" fill="none" opacity=".7" /></g></>}
      {kind === "planner" && <>{pot(18, 80)}<g transform="rotate(-3 88 62)"><rect x="50" y="26" width="78" height="74" rx="7" fill={v("surface")} stroke={v("edge")} strokeWidth="2" /><path d="M50 33q0-7 7-7h64q7 0 7 7v9H50z" fill={v("pink")} />{[62, 80, 98, 116].map((x) => <path key={x} d={`M${x} 20v12`} stroke={v("edge-strong")} strokeWidth="3.500" strokeLinecap="round" />)}{[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((cc) => <rect key={`${r}${cc}`} x={57 + cc * 17} y={49 + r * 16} width="13" height="12" rx="3" fill={r === 1 && cc === 2 ? v("butter") : v("sunken")} />))}</g></>}
      {kind === "mail" && <><g transform="rotate(-4 78 66)"><rect x="34" y="40" width="88" height="58" rx="7" fill={v("surface")} stroke={v("edge-strong")} strokeWidth="2.500" /><path d="M36 45L78 74L120 45" fill="none" stroke={v("edge-strong")} strokeWidth="2.500" strokeLinejoin="round" /><circle cx="78" cy="73" r="9" fill={v("pink")} /><path d="M78 69v8M74 73h8" stroke={v("surface")} strokeWidth="2" strokeLinecap="round" /></g><g transform="rotate(35 122 40)">{leaf(122, 52, 0.9)}</g></>}
      {kind === "search" && <>{pot(112, 80)}<circle cx="68" cy="60" r="27" fill={v("surface")} stroke={v("peach")} strokeWidth="7" /><path d="M88 80L104 98" stroke={v("peach-ink")} strokeWidth="9" strokeLinecap="round" /><path d="M54 54q4-10 14-11" stroke={v("sky")} strokeWidth="4" strokeLinecap="round" fill="none" />{leaf(68, 76, 0.8)}</>}
      {kind === "game" && <><g strokeWidth="2.500" strokeLinejoin="round"><path d="M36 58h14c-4-10 14-10 10 0h16v14c10-4 10 14 0 10v20H36z" fill={v("lilac")} /><path d="M82 34h16c-4-10 14-10 10 0h14v36h-14c4 10-14 10-10 0H82V60c-10 4-10-14 0-10z" fill={v("butter")} transform="rotate(8 102 52)" /></g>{pot(108, 80)}</>}
      {kind === "people" && <><g><circle cx="80" cy="46" r="13" fill={v("peach")} /><path d="M56 104V88q0-22 24-22t24 22v16z" fill={v("sage")} /><circle cx="44" cy="60" r="10" fill={v("butter")} /><path d="M26 104V94q0-18 18-18q10 0 15 7q-6 6-6 17v4z" fill={v("sky")} /><circle cx="116" cy="60" r="10" fill={v("lilac")} /><path d="M134 104V94q0-18-18-18q-10 0-15 7q6 6 6 17v4z" fill={v("pink")} /></g></>}
      {kind === "pin" && <><g transform="rotate(-4 72 62)"><rect x="42" y="30" width="60" height="62" rx="3" fill={v("butter-soft")} stroke={v("butter")} strokeWidth="2" /><path d="M52 50h40M52 61h32M52 72h36" stroke={v("butter-ink", 0.5)} strokeWidth="3" strokeLinecap="round" /><circle cx="72" cy="30" r="7" fill={v("pink")} /></g><g transform="rotate(7 112 74)"><rect x="92" y="54" width="38" height="40" rx="3" fill={v("sky-soft")} stroke={v("sky")} strokeWidth="2" /><circle cx="111" cy="55" r="5" fill={v("sage")} /></g></>}
    </svg>
  );
}
