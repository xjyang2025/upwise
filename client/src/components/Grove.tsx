// Upwise's own illustrations: a forest-school landscape that follows the time of day, and small desk still-lifes for
// empty states. Everything is drawn here as SVG, so it stays sharp at any size and needs no image files.
import React, { useMemo } from "react";
import { useNightMode } from "./ui";

export type Daypart = "morning" | "day" | "evening" | "night";
export const daypart = (h = new Date().getHours()): Daypart => (h >= 5 && h < 10 ? "morning" : h >= 10 && h < 17 ? "day" : h >= 17 && h < 20 ? "evening" : "night");

/** The scene's time of day (night theme always shows night), and whether its sky needs light text. */
export function useScene(): { part: Daypart; dark: boolean } { const part = useNightMode() ? "night" : daypart(); return { part, dark: part === "night" || part === "evening" }; }

const PAL: Record<Daypart, { sky: [string, string, string]; orb: string; glow: string; cloud: string; far: string; mid: string; near: string; front: string; ridge: string; water: string; path: string; wall: string; roof: string; pane: string; trunk: string; leaf: [string, string, string] }> = {
  morning: { sky: ["#F6CDB6", "#FAE3C8", "#FDF3DE"], orb: "#FFF3D2", glow: "#FFE7B8", cloud: "#FFF8EC", ridge: "#D3D0C6", far: "#B9CDB8", mid: "#93B291", near: "#749A76", front: "#4F7857", water: "#C9DEDF", path: "#EBD9B4", wall: "#F7E6CB", roof: "#B9654B", pane: "#8DB0BB", trunk: "#7A5B48", leaf: ["#5F8A64", "#D99A6C", "#7DA36F"] },
  day: { sky: ["#A9CFE2", "#CFE5E6", "#F5F0DC"], orb: "#FFF6D8", glow: "#FFF1C4", cloud: "#FFFFFF", ridge: "#BFD3D4", far: "#A8C6AC", mid: "#86AC84", near: "#6A946C", front: "#4A7452", water: "#A9D0DC", path: "#EAD8B0", wall: "#FAEBD2", roof: "#B3563D", pane: "#7FA9BC", trunk: "#6F5240", leaf: ["#588560", "#E0A15E", "#77A068"] },
  evening: { sky: ["#8E7FA8", "#E3A08D", "#F8D3A2"], orb: "#FFE3AE", glow: "#FFCB8A", cloud: "#F7C9B0", ridge: "#B892A0", far: "#93899A", mid: "#6F8579", near: "#55735F", front: "#395545", water: "#EBB99D", path: "#D9B98C", wall: "#EBCDA9", roof: "#93483A", pane: "#FFD98C", trunk: "#574036", leaf: ["#4B6E55", "#C67F55", "#63855C"] },
  night: { sky: ["#1D2B42", "#33475E", "#5A7180"], orb: "#F6EFD6", glow: "#8FA6B4", cloud: "#5E7486", ridge: "#4A6272", far: "#3D5762", mid: "#314B4E", near: "#284140", front: "#1C322D", water: "#5F7F92", path: "#75756A", wall: "#8C7D70", roof: "#5B3A38", pane: "#FFD68A", trunk: "#33292A", leaf: ["#2D4B45", "#5C5750", "#3A5A4B"] },
};

const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function Pine({ x, y, s, fill, trunk }: { x: number; y: number; s: number; fill: string; trunk: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <rect x="-2" y="-8" width="4" height="10" rx="1" fill={trunk} />
      <path d="M0 -64C4 -54 9 -48 13 -44C10 -43 8 -43 7 -43C11 -35 16 -30 20 -26C16 -25 13 -25 11 -25C15 -17 21 -12 26 -8C10 -4 -10 -4 -26 -8C-21 -12 -15 -17 -11 -25C-13 -25 -16 -25 -20 -26C-16 -30 -11 -35 -7 -43C-8 -43 -10 -43 -13 -44C-9 -48 -4 -54 0 -64Z" fill={fill} />
      <path d="M0 -64C4 -54 9 -48 13 -44C10 -43 8 -43 7 -43C11 -35 16 -30 20 -26C16 -25 13 -25 11 -25C15 -17 21 -12 26 -8C17 -6 9 -5 0 -5Z" fill="#000" opacity=".07" />
    </g>
  );
}
function Round({ x, y, s, fill, trunk }: { x: number; y: number; s: number; fill: string; trunk: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-2.5 2L-1.5 -22H1.5L2.5 2Z" fill={trunk} />
      <path d="M0 -16l8 -9M0 -20l-7 -8" stroke={trunk} strokeWidth="1.6" fill="none" />
      <path d="M-1 -60C10 -62 18 -54 18 -46C27 -42 26 -27 15 -25C8 -18 -8 -18 -14 -25C-26 -26 -28 -42 -18 -46C-18 -55 -10 -61 -1 -60Z" fill={fill} />
      <path d="M6 -59C14 -58 18 -52 18 -46C27 -42 26 -27 15 -25C11 -21 4 -20 -2 -20C12 -26 14 -46 6 -59Z" fill="#000" opacity=".08" />
      <path d="M-13 -42c2 -5 6 -7 10 -8" stroke="#fff" strokeOpacity=".28" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </g>
  );
}

/** The grove: hills, a lake, the little schoolhouse and its path. `part` defaults to the time on this device. */
export function Landscape({ part, className = "", focus = "right", clear }: { part?: Daypart; className?: string; focus?: "right" | "center"; /** no stars behind text on the left */ clear?: boolean }) {
  const night = useNightMode();
  const p = part ?? (night ? "night" : daypart());
  const c = PAL[p];
  const id = React.useId().replace(/:/g, "");
  const { back, midT, stars, flowers } = useMemo(() => {
    const r = rnd(4711);
    return {
      back: Array.from({ length: 26 }, (_, i) => ({ x: i * 48 + r() * 30, y: 226 + Math.sin(i * 0.9) * 9 + r() * 6, s: 0.42 + r() * 0.24 })),
      midT: Array.from({ length: 13 }, () => ({ x: r() * 640, y: 284 + r() * 12, s: 0.66 + r() * 0.34, k: r() })),
      stars: Array.from({ length: 46 }, () => ({ x: r() * 1200, y: r() * 150, r: 0.7 + r() * 1.2, d: r() * 3.5 })),
      flowers: Array.from({ length: 34 }, () => ({ x: r() * 1200, y: 366 + r() * 28, k: Math.floor(r() * 3) })),
    };
  }, []);
  const lit = p === "night" || p === "evening";
  const align = focus === "right" ? "xMaxYMax slice" : "xMidYMax slice";
  return (
    <svg viewBox="0 0 1200 400" preserveAspectRatio={align} className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c.sky[0]} /><stop offset=".55" stopColor={c.sky[1]} /><stop offset="1" stopColor={c.sky[2]} /></linearGradient>
        <radialGradient id={`g${id}`}><stop offset="0" stopColor={c.glow} stopOpacity=".95" /><stop offset="1" stopColor={c.glow} stopOpacity="0" /></radialGradient>
        <linearGradient id={`w${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c.water} /><stop offset="1" stopColor={c.water} stopOpacity=".75" /></linearGradient>
      </defs>
      <rect width="1200" height="400" fill={`url(#s${id})`} />
      {p === "night" && stars.filter((s) => !clear || s.x > 640).map((s, i) => <circle key={i} className="scene-star" style={{ animationDelay: `${s.d}s` }} cx={s.x} cy={s.y} r={s.r} fill="#FBF3DA" />)}
      <circle cx="742" cy={p === "day" ? 78 : p === "night" ? 74 : 142} r="120" fill={`url(#g${id})`} opacity={p === "night" ? 0.4 : 0.8} />
      <circle cx="742" cy={p === "day" ? 78 : p === "night" ? 74 : 142} r="29" fill={c.orb} />
      {p === "night" && <circle cx="753" cy="67" r="25" fill={c.sky[0]} opacity=".9" />}
      <g fill={c.cloud} opacity={p === "night" ? 0.35 : 0.9}>
        <path className="scene-cloud" d="M880 92c5-16 27-20 37-7c8-10 26-8 30 5c13-3 23 5 22 15c-1 6-7 9-13 9h-82c-14 0-13-20 6-22z" />
        <path className="scene-cloud b" d="M560 60c4-11 19-14 26-5c6-7 18-5 21 4c9-2 16 3 15 10c0 4-5 6-9 6h-57c-10 0-9-13 4-15z" opacity=".8" />
        <path className="scene-cloud b" d="M1080 50c4-11 19-14 26-5c6-7 18-5 21 4c9-2 16 3 15 10c0 4-5 6-9 6h-57c-10 0-9-13 4-15z" opacity=".75" />
        <path className="scene-cloud" d="M250 84c4-11 19-14 26-5c6-7 18-5 21 4c9-2 16 3 15 10c0 4-5 6-9 6h-57c-10 0-9-13 4-15z" opacity=".7" />
      </g>
      <path d="M0 214C90 170 150 176 230 196C330 150 400 144 500 190C590 160 660 150 760 184C850 138 930 132 1020 178C1090 160 1150 166 1200 184V400H0Z" fill={c.ridge} />
      <path d="M0 240C120 204 220 210 330 226C470 196 560 214 680 222C820 188 960 196 1200 230V400H0Z" fill={c.far} />
      {back.map((t, i) => <Pine key={i} {...t} fill={c.mid} trunk={c.mid} />)}
      <path d="M0 268C160 236 330 250 470 262C640 240 820 232 1200 262V400H0Z" fill={c.mid} />
      {/* lake */}
      <path d="M470 292C560 276 720 274 820 284C900 292 880 312 800 318C690 326 560 324 490 314C446 308 440 298 470 292Z" fill={`url(#w${id})`} />
      <path d="M540 294h70M640 304h96M580 312h52M720 292h44" stroke="#fff" strokeOpacity=".5" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M0 300C120 270 300 282 440 306C560 330 690 334 800 322C910 296 1050 280 1200 296V400H0Z" fill={c.near} />
      {midT.map((t, i) => (t.k > 0.45 ? <Pine key={i} x={t.x} y={t.y + 8} s={t.s} fill={c.leaf[0]} trunk={c.trunk} /> : <Round key={i} x={t.x} y={t.y + 8} s={t.s * 0.85} fill={c.leaf[t.k > 0.22 ? 2 : 1]} trunk={c.trunk} />))}
      {/* the schoolhouse */}
      <path d="M1000 330C960 344 900 352 860 366C820 380 800 392 790 400H910C916 388 936 376 968 362C1000 350 1022 342 1030 330Z" fill={c.path} />
      <g transform="translate(948 218)">
        <path d="M112 40v-38h14v50z" fill={c.roof} /><rect x="109" y="-2" width="20" height="7" rx="1.5" fill={c.trunk} />
        <g fill={c.cloud}>{[0, 1.6, 3.2].map((d) => <circle key={d} className="scene-smoke" style={{ animationDelay: `${d}s` }} cx="119" cy="-8" r="6" />)}</g>
        <rect x="12" y="52" width="136" height="68" rx="2" fill={c.wall} />
        <path d="M80 6L160 58H0Z" fill={c.roof} /><path d="M80 6L160 58H146L80 16L14 58H0Z" fill="#fff" opacity=".16" />
        <rect x="58" y="22" width="0" height="0" />
        <circle cx="80" cy="40" r="8.5" fill={lit ? c.pane : c.wall} /><path d="M80 31.500v17M71.500 40h17" stroke={c.trunk} strokeWidth="1.500" />
        <rect x="66" y="74" width="28" height="46" rx="13" fill={c.trunk} /><circle cx="88" cy="99" r="1.800" fill={c.pane} />
        {[24, 108].map((x) => <g key={x}><rect x={x} y="72" width="28" height="26" rx="3" fill={c.pane} /><path d={`M${x + 14} 72v26M${x} 85h28`} stroke={c.wall} strokeWidth="2.400" /><rect x={x - 3} y="98" width="34" height="6" rx="2" fill={c.trunk} /><g fill={c.leaf[1]}><circle cx={x + 5} cy="97" r="3" /><circle cx={x + 14} cy="96" r="3.400" /><circle cx={x + 23} cy="97" r="3" /></g></g>)}
        <path d="M54 120h52v6H54z" fill={c.path} />
      </g>
      <Round x={920} y={346} s={1.2} fill={c.leaf[1]} trunk={c.trunk} />
      <Pine x={1136} y={340} s={1.35} fill={c.leaf[0]} trunk={c.trunk} />
      <Pine x={1178} y={350} s={1.1} fill={c.front} trunk={c.trunk} />
      <g stroke={c.trunk} strokeWidth="3" strokeLinecap="round"><path d="M700 350v20M728 346v20M756 342v20M784 336v20" /><path d="M694 357L790 342" /></g>
      <path d="M0 356C140 338 320 352 470 366C640 380 700 372 800 372C940 356 1080 350 1200 362V400H0Z" fill={c.front} />
      <Pine x={30} y={384} s={1.9} fill={c.front} trunk={c.trunk} /><Pine x={92} y={392} s={1.45} fill={c.leaf[0]} trunk={c.trunk} />
      {flowers.map((f, i) => <circle key={i} cx={f.x} cy={f.y} r="2.300" fill={[c.leaf[1], c.wall, c.cloud][f.k]} opacity=".85" />)}
    </svg>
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
