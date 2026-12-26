// The quest map: a stage's stops along a road, with the student's own pet standing at the next one.
import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./ui";
import { PetSprite, type PetLook } from "./Pet";
import { Sticker, type StickerName } from "./Scenery";
import { useT } from "../lib/i18n";

export interface Stop { id: string; boss: boolean; title: string | null; type: string | null; label: string | null; stars: number; open: boolean; played: number; best: number | null }
/** The one stop to play now, worked out from the timetable. */
export interface Week { class_id: string; course_name: string; class_name: string; map_id: string; stage: string; stage_title: string | null; stop: Stop; lesson: { id: string; title: string; starts_at: string }; when: "week" | "last" | "next"; linked: boolean; opens_at: string | null }
export interface Stage { key: string; title: string | null; open: boolean; stops: Stop[]; hidden: Stop[]; next: string | null }
export const GAME_ICON: Record<string, string> = { mcq: "target", truefalse: "check", fill: "edit", short: "note", flashcards: "cards", matching: "link", ordering: "flag", categorise: "puzzle", crossword: "puzzle", wordsearch: "search", practice: "medal", video: "video" };
/** The boss is another pet: the tuxedo cat, or the grey one for a student whose own pet is the tuxedo. */
export const bossOf = (breed?: string | null) => breed === "cat_tuxedo" ? { breed: "cat_grey", name: "Professor Ash" } : { breed: "cat_tuxedo", name: "Professor Tux" };
const TONES = ["sage", "butter", "sky", "peach", "lilac"];
export const stageTone = (i: number) => TONES[i % TONES.length];

export const Stars = ({ n, size = 16, className = "" }: { n: number; size?: number; className?: string }) => { const t = useT(); return (
  <span className={`quest-stars flex ${className}`} role="img" aria-label={t("{n} of 3 stars", { n })}>{[1, 2, 3].map((k) => <span key={k} className={k <= n ? "is-on" : ""}><Icon name="star" size={size} /></span>)}</span>
); };

type P = [number, number];
/** Where the stops go for the width there is: one gentle wave, rows that turn back when there are many, or a zigzag on phones. */
function place(stops: Stop[], W: number, short: boolean) {
  const n = stops.length;
  if (W < 620) return { wide: false, H: Math.max(300, 112 + 100 * (n - 1) + 160), pts: stops.map((s, k): P => [W * (s.boss ? 0.6 : k % 2 ? 0.72 : 0.28), 112 + 100 * k + (s.boss ? 44 : 0)]) };
  const cols = Math.max(4, Math.floor((W - 60) / 138)), rows = Math.ceil(n / cols), h = short ? 292 : 352, dy = (352 - h) * 0.72;
  const y = (k: number, boss: boolean) => boss ? 168 - dy * 0.6 : k % 2 ? 232 - dy : 142 - dy * 0.7;
  if (rows === 1) return { wide: true, H: h, pts: stops.map((s, k): P => [n < 2 ? W / 2 : 80 + ((W - 180) * k) / (n - 1), y(k, s.boss)]) };
  const gap = 176;
  return { wide: true, H: 130 + gap * (rows - 1) + 170, pts: stops.map((s, k): P => { const r = Math.floor(k / cols), c = k % cols; return [90 + ((W - 190) * (r % 2 ? cols - 1 - c : c)) / (cols - 1), 128 + gap * r + (s.boss ? 26 : c % 2 ? 30 : 0)]; }) };
}
const road = (pts: P[], wide: boolean) => pts.map((p, k) => {
  if (!k) return `M${p}`;
  const q = pts[k - 1];
  if (wide && Math.abs(p[0] - q[0]) < 60) { const out = q[0] > 300 ? 70 : -70; return `C${q[0] + out},${q[1]} ${p[0] + out},${p[1]} ${p}`; } // the turn into the next row
  return wide ? `C${(q[0] + p[0]) / 2},${q[1]} ${(q[0] + p[0]) / 2},${p[1]} ${p}` : `C${q[0]},${(q[1] + p[1]) / 2} ${p[0]},${(q[1] + p[1]) / 2} ${p}`;
}).join("");

export function MapStage({ stage, tone, selected, onPick, pet, walkFrom }: { stage: Stage; tone: string; selected: string | null; onPick: (id: string) => void; pet: PetLook | null; walkFrom?: string | null }) {
  const t = useT(), box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ W: number; short: boolean } | null>(null);
  useLayoutEffect(() => {
    const read = () => { if (box.current) setSize({ W: box.current.clientWidth, short: window.innerHeight < 780 }); };
    read(); const ro = new ResizeObserver(read); ro.observe(box.current!); return () => ro.disconnect();
  }, []);
  const { stops } = stage, n = stops.length;
  const goal = Math.max(0, stage.next ? stops.findIndex((s) => s.id === stage.next) : n - 1);
  // After a win the pet starts on the stop just cleared and walks on to the next one.
  const from = walkFrom ? stops.findIndex((s) => s.id === walkFrom) : -1;
  const [at, setAt] = useState(from >= 0 ? from : goal), [walking, setWalking] = useState(false);
  useLayoutEffect(() => {
    if (at === goal) return;
    if (from < 0 || at !== from) { setAt(goal); return; }
    const a = window.setTimeout(() => { setWalking(true); setAt(goal); }, 350);
    return () => window.clearTimeout(a);
  }, [goal]);
  useLayoutEffect(() => { if (!walking) return; const b = window.setTimeout(() => setWalking(false), 2200); return () => window.clearTimeout(b); }, [walking]);

  const W = size?.W ?? 0, { H, pts, wide } = place(stops, W || 900, !!size?.short), g = n > 1 ? (W - 160) / (n - 1) : W;
  const one = wide && H < 360, hill = (y: number, a: number) => `M0,${y}C${W * 0.2},${y - a} ${W * 0.32},${y - a} ${W * 0.5},${y}S${W * 0.82},${y + a} ${W},${y - a * 0.4}V${H}H0Z`;
  // Plants stand only where no stop or label can be.
  const plants: [StickerName, number, number, number][] = !W || !n ? [] : !wide ? [["bluebells", 62, W * 0.76, 88]] : !one ? [] : n === 1 ? [["bluebells", 66, W * 0.2, H * 0.2], ["monstera", 88, W * 0.8, H - 98]]
    : [["bluebells", 66, 80 + g * 1.5, H * 0.1], ["daisies", 58, 80 + g * 0.05, H - 76], ...(n > 4 && g > 150 ? [["violet", 58, 80 + g * 3.5, H * 0.12], ["cactus", 58, 80 + g * 2.02, H - 62]] as [StickerName, number, number, number][] : [])];
  const spot = pts[Math.min(at, n - 1)], big = !!stops[at]?.boss;
  return (
    <div ref={box} className="quest-land" data-tall={H > 420 || undefined} style={{ height: H, ["--t" as any]: `var(--${tone})`, ["--t-soft" as any]: `var(--${tone}-soft)` }}>
      {W > 0 && <>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <path className="quest-hill a" d={hill(H * 0.3, 34)} /><path className="quest-hill b" d={hill(H * 0.56, -30)} /><path className="quest-hill c" d={hill(H * 0.83, 22)} />
          {n > 1 && <><path className="quest-road r0" transform="translate(0 4)" d={road(pts, wide)} /><path className="quest-road r1" d={road(pts, wide)} /><path className="quest-road r2" d={road(pts, wide)} />{goal > 0 && <path className="quest-road r3" d={road(pts.slice(0, goal + 1), wide)} />}</>}
        </svg>
        {plants.map(([name, h, x, y]) => <span key={name} className="quest-plant" style={{ left: x, top: y }} aria-hidden="true"><Sticker name={name} size={h} /></span>)}
        {stops.map((s, k) => {
          const title = s.boss ? t("Boss level") : s.title!, state = s.stars ? "is-done" : !s.open ? "is-shut" : s.id === stage.next ? "is-now" : "";
          return (
            <button key={s.id} type="button" data-stop={s.id} aria-pressed={selected === s.id} onClick={() => onPick(s.id)} style={{ left: pts[k][0], top: pts[k][1] }} className={`quest-stop ${state} ${s.boss ? "is-boss" : ""}`}
              aria-label={`${title}, ${s.stars ? t("{n} of 3 stars", { n: s.stars }) : s.open ? t("ready to play") : t("Locked")}`}>
              <span className="quest-disc">{s.boss ? <><span className="quest-face"><PetSprite look={{ breed: bossOf(pet?.breed).breed }} size="100%" /></span><span className="quest-tag"><Icon name={s.stars ? "trophy" : s.open ? "swords" : "lock"} size={15} /></span></> : <Icon name={s.open ? GAME_ICON[s.type!] ?? "puzzle" : "lock"} size={24} />}</span>
              <span className="quest-cap"><span className={s.stars ? "line-clamp-2" : "line-clamp-3"}>{title}</span>{s.stars > 0 && <Stars n={s.stars} className="justify-center" />}</span>
            </button>);
        })}
        {pet && n > 0 && <span className={`quest-pet ${big ? "is-big" : ""}`} style={{ left: spot[0], top: spot[1] }} aria-hidden="true"><PetSprite look={pet} anim={walking ? "walking" : "idle"} size="100%" /></span>}
      </>}
    </div>
  );
}
