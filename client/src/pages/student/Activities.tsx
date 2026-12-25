// Practice: the quest map (each topic a stage, each game a stop) and the same games as a shelf of cards.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dueLabel } from "../../lib/format";
import { Chip, Coin, Cols, Empty, Icon, IconTile, PageHeader, Query, Tabs, TILE, Window } from "../../components/ui";
import { GAME_ICON, MapStage, Stars, stageTone, type Stage, type Stop } from "../../components/QuestMap";
import { useT } from "../../lib/i18n";

interface ClassMap { class_id: string; class_name: string; course_id: string; course_name: string; colour: string; settings: { pass_pct: number; two_pct: number; any_order: boolean }; stages: Stage[] }
interface Maps { maps: ClassMap[]; pet: any; boss: { toWin: number; hearts: number; xp: number; coins: number }; game: { xp: number; coins: number } }
const has = (s: Stage, id?: string | null) => !!id && s.stops.some((p) => p.id === id);

export default function Activities() { const t = useT();
  const q = useQuery({ queryKey: ["activities"], queryFn: () => api.get("/activities") });
  const m = useQuery<Maps>({ queryKey: ["quest-maps"], queryFn: () => api.get("/quest-maps") });
  const [sp, setSp] = useSearchParams(), shelf = sp.get("view") === "shelf";
  const put = (x: Record<string, string | null>) => { const n = new URLSearchParams(sp); Object.entries(x).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); setSp(n, { replace: true }); };
  const both = { data: q.data && m.data ? { list: q.data as any[], ...m.data } : undefined, isLoading: q.isLoading || m.isLoading, error: q.error ?? m.error, refetch: () => { q.refetch(); m.refetch(); } };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="puzzle" tone="lilac" sticker="bulb" title="Practice" sub="Follow the map, or pick any open game from the shelf."
        actions={<div data-tour="act-view"><Tabs tabs={[["map", <span key="m" className="inline-flex items-center gap-1.5"><Icon name="map" size={15} />{t("Map")}</span>], ["shelf", <span key="s" className="inline-flex items-center gap-1.5"><Icon name="shelf" size={15} />{t("Game shelf")}</span>]]} value={shelf ? "shelf" : "map"} onChange={(v) => put({ view: v === "shelf" ? "shelf" : null })} /></div>} />
      <Query q={both}>{(d) => !d.list.length ? <Window tour="act-list" title="Game shelf" icon="puzzle" bar="lilac-soft"><Empty title="No activities yet" icon="puzzle">{t("When your teacher publishes practice activities they'll appear here.")}</Empty></Window>
        : shelf ? <Shelf d={d} /> : <QuestMap d={d} sp={sp} put={put} />}</Query>
    </div>
  );
}

function QuestMap({ d, sp, put }: { d: Maps; sp: URLSearchParams; put: (x: Record<string, string | null>) => void }) { const t = useT();
  const loc = useLocation(), state = loc.state as { won?: string; walk?: boolean } | null;
  const [won] = useState(state?.won ?? null), [walk] = useState(!!state?.walk);
  // The walk plays once: forget it, so a refresh or the Back button doesn't play it again.
  useEffect(() => { if (state?.won) window.history.replaceState({ ...window.history.state, usr: null }, ""); }, []);
  const maps = d.maps.filter((x) => x.stages.some((s) => s.stops.length || s.hidden.length));
  const cls = maps.find((x) => x.class_id === sp.get("class")) ?? maps.find((x) => x.stages.some((s) => has(s, won))) ?? maps.find((x) => x.stages.some((s) => s.next)) ?? maps[0];
  const stages = cls?.stages ?? [];
  const stage = useMemo(() => stages.find((s) => s.key === sp.get("stage")) ?? stages.find((s) => has(s, won)) ?? stages.find((s) => s.next && !s.next.startsWith("boss:")) ?? stages.find((s) => s.next) ?? [...stages].reverse().find((s) => s.stops.length && s.open) ?? stages[0], [stages, sp, won]);
  const [picked, setPicked] = useState<string | null>(null), strip = useRef<HTMLDivElement>(null), land = useRef<HTMLDivElement>(null);
  const sel = stage?.stops.find((p) => p.id === picked) ?? stage?.stops.find((p) => p.id === stage.next) ?? stage?.stops[stage.stops.length - 1];
  useEffect(() => { const el = strip.current, on = el?.querySelector<HTMLElement>("[aria-pressed=true]"); if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - 24; }, [stage?.key, cls?.class_id]);
  // On a phone the path is taller than the screen: bring the next stop above the card at the bottom.
  useEffect(() => { if (window.innerWidth >= 640) return; const id = window.setTimeout(() => {
    const stop = land.current?.querySelector(".quest-stop.is-now"), card = land.current?.parentElement?.querySelector(".quest-card");
    const by = stop && card ? stop.getBoundingClientRect().bottom - card.getBoundingClientRect().top + 12 : 0;
    if (by > 0) window.scrollBy({ top: by, behavior: "smooth" });
  }, 150); return () => window.clearTimeout(id); }, [stage?.key, cls?.class_id]);
  if (!cls || !stage) return null;
  const twice = (x: ClassMap) => maps.filter((y) => y.course_name === x.course_name).length > 1, at = stages.indexOf(stage);
  const name = (s: Stage) => s.title ?? t("Other games");
  return (
    <section className="panel" data-tour="act-list" aria-label={t("Quest map")}>
      {maps.length > 1 && <div className="px-3 pt-3"><Tabs tabs={maps.map((x) => [x.class_id, twice(x) ? `${x.course_name} · ${x.class_name}` : x.course_name] as [string, string])} value={cls.class_id} onChange={(v) => { setPicked(null); put({ class: v, stage: null }); }} /></div>}
      <div ref={strip} className="quest-stages" role="group" aria-label={t("Stages")}>{stages.map((s, i) => { const tone = stageTone(i); return (
        <button key={s.key} type="button" data-stage={s.key} aria-pressed={s === stage} onClick={() => { setPicked(null); put({ class: cls.class_id, stage: s.key }); }} className={s.open ? "" : "is-shut"} style={{ ["--t" as any]: `var(--${tone})`, ["--t-soft" as any]: `var(--${tone}-soft)`, ["--t-ink" as any]: `var(--${tone}-ink)` }}>
          <small><span>{s.key === "other" ? t("Extra") : t("Stage {n}", { n: i + 1 })}</span>{!s.open ? <Icon name="lock" size={13} label={t("Locked")} /> : s.stops.length > 0 && <span className="inline-flex items-center gap-1">{s.stops.reduce((n, p) => n + p.stars, 0)}/{s.stops.length * 3}<Icon name="star" size={12} label={t("stars")} /></span>}</small>
          <b title={name(s)}>{name(s)}</b>
        </button>); })}</div>
      <div ref={land} className="px-2.5 pt-2.5">{!stage.open || !stage.stops.length
        ? <div className="quest-land grid place-content-center justify-items-center gap-1.5 p-5 text-center" style={{ height: 240, ["--t-soft" as any]: "var(--sunken)" }}><span className="text-muted"><Icon name={stage.open ? "map" : "lock"} size={34} /></span>
          <h2 className="h2">{stage.open ? t("No stops on this stage yet") : t("{title} is coming up", { title: name(stage) })}</h2><p className="text-muted">{stage.open ? t("Games your tutor publishes for this topic will show up here.") : t("This stage opens when your tutor teaches the first lesson on it.")}</p></div>
        : <MapStage key={`${cls.class_id}:${stage.key}`} stage={stage} tone={stageTone(at)} selected={sel?.id ?? null} onPick={setPicked} pet={d.pet} walkFrom={walk && has(stage, won) ? won : null} />}</div>
      {stage.open && sel ? <StopCard p={sel} stage={stage} cls={cls} d={d} title={name(stage)} /> : <div className="h-2.5" />}
    </section>
  );
}

function StopCard({ p, stage, cls, d, title }: { p: Stop; stage: Stage; cls: ClassMap; d: Maps; title: string }) { const t = useT();
  const { pass_pct: pass, two_pct: two } = cls.settings, pay = p.boss ? d.boss : d.game;
  const line = !p.open ? (p.boss ? t("Earn at least 1 star on every stop in this stage to face the boss.") : t("Earn at least 1 star on the stop before this one to open it."))
    : p.boss ? (p.stars === 3 ? t("You beat this boss without losing a heart.") : p.stars ? t("You beat this boss. Play again to win with more hearts left.") : t("{n} right answers win. You have {hearts} hearts. Losing costs nothing, so try as often as you like.", { n: d.boss.toWin, hearts: d.boss.hearts }))
    : p.stars === 3 ? t("Full stars. Play again any time to keep it fresh.") : p.stars === 2 ? t("Best so far: {best}%. Get every question right for 3 stars.", { best: p.best ?? 0 }) : p.stars === 1 ? t("Best so far: {best}%. Score {pct}% for 2 stars.", { best: p.best ?? 0, pct: two })
    : p.type === "flashcards" ? t("Go through every card to earn 3 stars.") : t("Score {pass}% for 1 star, {two}% for 2 and 100% for 3.", { pass, two });
  return (
    <div className="quest-card" aria-live="polite">
      <div className="min-w-0 flex-1 basis-72"><div className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><h2 className="h2">{p.boss ? t("Boss level: {title}", { title }) : p.title}</h2><Chip tone="lilac">{t(p.boss ? "Mixed questions" : p.label!)}</Chip>{p.stars > 0 && <Stars n={p.stars} />}</div><p className="mt-0.5 text-[0.9375rem] text-muted">{line}</p></div>
      {!p.stars && !p.played && <Chip tone="butter"><Coin size={14} /> {t("+{coins} coins, +{xp} XP", { coins: pay.coins, xp: pay.xp })}</Chip>}
      {p.open ? <Link className="btn btn-primary max-sm:flex-1" to={p.boss ? `/boss/${cls.class_id}/${stage.key}` : `/play/${p.id}`}><Icon name={p.boss ? "swords" : "play"} size={15} />{p.stars ? t("Play again") : p.boss ? t("Face the boss") : t("Play")}</Link>
        : <button className="btn btn-soft max-sm:flex-1" disabled><Icon name="lock" size={15} />{t("Locked")}</button>}
    </div>
  );
}

function Shelf({ d }: { d: Maps & { list: any[] } }) { const t = useT();
  const [course, setCourse] = useState("");
  const list = d.list, courses = Array.from(new Map(list.map((a) => [a.course_id, a.course_name])).entries());
  // A game in two of the student's classes is open if either map opens it.
  const stops = useMemo(() => { const by = new Map<string, { open: boolean; stars: number }>(); for (const m of d.maps) for (const s of m.stages) for (const p of [...s.stops, ...s.hidden]) { const b = by.get(p.id); by.set(p.id, { open: p.open || !!b?.open, stars: Math.max(p.stars, b?.stars ?? 0) }); } return by; }, [d.maps]);
  const isOpen = (a: any) => stops.get(a.id)?.open ?? true;
  const rows = list.filter((a) => !course || a.course_id === course), fresh = list.filter((a) => a.attempts === 0 && isOpen(a)).length;
  return (
    <Window tour="act-list" title="Game shelf" icon="puzzle" bar="lilac-soft" fill bodyClass="p-3 sm:p-4 space-y-4"
      actions={<span className="font-sans text-xs text-muted">{t("{n} games", { n: list.length })}{fresh ? ` · ${t("{n} new", { n: fresh })}` : ""}</span>}>
      {courses.length > 1 && <Tabs tabs={[["", "All courses"], ...courses.map(([id, n]) => [id, n] as [string, string])]} value={course} onChange={setCourse} />}
      <Cols cols={{ xs: 1, sm: 2, lg: 3, xxl: 4 }}>{rows.map((a) => {
        const open = isOpen(a), stars = stops.get(a.id)?.stars ?? 0;
        const body = <>
          <div className="mb-3 flex items-center gap-2"><IconTile name={a.video ? "video" : GAME_ICON[a.type] ?? "puzzle"} tone={TILE[a.colour] ?? "lilac"} size={44} /><Chip tone="lilac">{t(a.label)}</Chip>{a.attempts === 0 && open && <Chip tone="pink"><Icon name="sparkle" size={11} />{t("New")}</Chip>}</div>
          <h3 className="font-semibold leading-snug">{a.title}</h3>
          <p className="text-sm text-muted">{a.course_name}{a.topic_title ? ` · ${a.topic_title}` : ""}</p>
          <div className="mt-auto flex items-center justify-between gap-2 pt-4 text-xs font-medium text-muted">
            <span>{!open ? t("Opens on the map") : a.due_at ? dueLabel(a.due_at) : a.attempts ? t("Played {n}×", { n: a.attempts }) : t("Not played yet")}{stars > 0 && <Stars n={stars} className="mt-0.5" />}</span>
            {!open ? <Chip><Icon name="lock" size={12} />{t("Locked")}</Chip> : a.best !== null && a.max ? <span className="num text-lg text-primary-ink">{t("Best")} {Math.round((a.best / a.max) * 100)}%</span> : <span className="btn btn-primary btn-sm">{t("Play")}<Icon name="play" size={12} /></span>}
          </div></>;
        return open ? <Link key={a.id} to={`/play/${a.id}`} className="card lift group flex h-full flex-col p-4">{body}</Link> : <div key={a.id} className="card flex h-full flex-col p-4">{body}</div>;
      })}</Cols>
    </Window>
  );
}
