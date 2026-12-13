import React from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dueLabel, fmtDateTime, fmtTime, pct, relTime } from "../../lib/format";
import { Chip, COLOUR_BG, Empty, Icon, IconTile, ProgressBar, Query, Scene, Tabs, TILE, useToast, Window } from "../../components/ui";
import { MOOD_ANIM, PetSprite } from "../../components/Pet";
import { tr, useT } from "../../lib/i18n";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

export default function StudentHome() { const t = useT();
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/me/dashboard") });
  const qc = useQueryClient(); const toast = useToast();
  const claim = async (m: any) => {
    try { await api.post(`/missions/${m.code}/claim`); toast.ok(tr("Mission complete! +{xp} XP, +{coins} coins", { xp: m.xp, coins: m.coins })); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["me"] }); }
    catch (e) { toast.err(e); }
  };
  const [board, setBoard] = React.useState<"practice" | "marks" | "news" | "catchup">("practice");
  return (
    <Query q={q}>{(d: any) => {
      const s = d.stats; const lvlPct = Math.round(((s.xp - s.level_xp) / Math.max(1, s.next_level_xp - s.level_xp)) * 100);
      const first = user?.name.split(" ")[0];
      const done = d.missions.filter((m: any) => m.done).length;
      const boardTabs: [typeof board, string][] = [["practice", "Practice"], ["marks", "Marks"], ["news", "News"]];
      if (d.catchup?.length) boardTabs.push(["catchup", "Catch-up"]);
      return (
        <div className="fit flex flex-col gap-4">
          {/* ── Top row: hero + next lessons */}
          <div className="row row-stretch g-4 shrink-0">
            <div className="col-lg-8"><section data-tour="home-hero" className="hero-dusk relative overflow-hidden rounded-[24px]" style={{ border: "2px solid rgb(var(--plum))", boxShadow: "0 4px 0 rgb(var(--plum)), var(--shadow-card)" }}>
              <Scene kind="hills" className="absolute inset-x-0 bottom-0 h-[110px] w-full opacity-95" />
              <div className="relative z-10 flex min-h-[236px] flex-col gap-3 p-5 pb-[96px] sm:p-6 sm:pb-[100px] md:pr-[220px] lg:min-h-[226px]">
                <div>
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[.18em] text-white/75"><Icon name="sparkle" size={12} />{t(greeting())}</p>
                  <h1 className="title-outline mt-1 text-[34px] font-bold leading-none sm:text-[40px]">{t("Hi, {name}!", { name: first ?? "" })}</h1>
                  <p className="mt-2 max-w-md text-sm text-white/85">{d.due.length ? `You have ${d.due.length} thing${d.due.length > 1 ? "s" : ""} due soon.` : t("Nothing due right now. A good moment for some practice.")}{s.streak > 1 ? ` Day ${s.streak} of your streak.` : ""}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link to="/journey" className="flex min-w-[210px] items-center gap-3 rounded-2xl bg-surface/95 px-3 py-2 text-ink transition hover:-translate-y-0.5" style={{ border: "2px solid rgb(var(--plum))", boxShadow: "0 3px 0 rgb(var(--plum))" }}>
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-butter-soft font-pixel text-lg text-butter-ink">{s.level}</span>
                    <span className="min-w-0 flex-1"><span className="flex justify-between text-[11px] text-muted"><span className="font-semibold text-ink">{t("Level {n}", { n: s.level })}</span><span>{s.xp - s.level_xp}/{s.next_level_xp - s.level_xp} {t("XP")}</span></span><ProgressBar value={lvlPct} tone="butter" label="Progress to next level" /></span>
                  </Link>
                  {d.due[0] && !d.due[0].submitted && <Link to={`/homework/${d.due[0].id}`} className="btn btn-pink"><Icon name="play" size={14} />{t("Continue:")} {d.due[0].title.length > 22 ? d.due[0].title.slice(0, 21) + "…" : d.due[0].title}</Link>}
                </div>
              </div>
              {d.pet && (
                <Link to="/pet" data-tour="home-pet" className="group absolute bottom-3 right-5 z-10 hidden flex-col items-center md:flex" aria-label={`Visit ${d.pet.name}, feeling ${d.pet.mood}`}>
                  <span className="mb-1 rounded-full bg-surface px-3 py-1 text-xs text-ink" style={{ border: "2px solid rgb(var(--plum))" }}><b className="font-display">{d.pet.name}</b> <span className="text-muted">{t("is {mood}", { mood: t(d.pet.mood) })}</span></span>
                  <span className="transition-transform group-hover:-translate-y-1"><PetSprite look={d.pet} anim={MOOD_ANIM[d.pet.mood] ?? "idle"} size={118} label={d.pet.name} /></span>
                  <span className="mt-0.5 flex gap-1">{[["Food", d.pet.hunger, "peach"], ["Fun", d.pet.happiness, "pink"], ["Energy", d.pet.energy, "sky"]].map(([l, v, tone]) => (
                    <span key={l as string} className="w-[58px] rounded-lg bg-surface px-1.5 py-1 text-[10px] font-semibold text-ink" title={`${l} ${v}%`}>{t(l as string)}<ProgressBar value={v as number} tone={tone as string} label={`${t(l as string)} ${v}%`} /></span>))}</span>
                </Link>
              )}
            </section></div>
            <div className="col-lg-4"><Window title="Next lessons" icon="calendar" bar="sky-soft" bodyClass="p-3" actions={<Link to="/calendar" className="btn-quiet !py-0.5 text-xs">{t("Calendar")}</Link>}>
              {d.next_lessons.length === 0 ? <Empty compact title="No upcoming lessons" icon="calendar" /> : <ul className="space-y-1.5 lg:max-h-[170px] lg:overflow-y-auto">{d.next_lessons.map((l: any) => (
                <li key={l.id} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-sunken">
                  <span className={`grid w-12 shrink-0 place-items-center rounded-xl py-1 text-white ${COLOUR_BG[l.colour] ?? "bg-primary"}`}><span className="font-pixel text-[15px] leading-none">{fmtTime(l.starts_at)}</span></span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{l.title}</span><span className="block truncate text-xs text-muted">{fmtDateTime(l.starts_at)} · {l.room ?? l.class_name}</span></span>
                  {l.link_url && <a className="btn btn-soft btn-sm btn-icon" href={l.link_url} target="_blank" rel="noopener noreferrer" aria-label={t("Join link")} title={t("Join link")}><Icon name="link" size={13} /></a>}
                </li>))}</ul>}
            </Window></div>
          </div>

          {d.pet && (
            <Link to="/pet" className="card relative flex items-center gap-3 overflow-hidden p-3 md:hidden">
              <PetSprite look={d.pet} anim={MOOD_ANIM[d.pet.mood] ?? "idle"} size={64} label={d.pet.name} />
              <div className="min-w-0 flex-1"><div className="font-display font-semibold">{t("{name}'s room", { name: d.pet.name })}</div><div className="mb-1 text-xs text-muted">{t("Feeling {mood}", { mood: t(d.pet.mood) })}</div>
                <div className="grid grid-cols-3 gap-1.5">{[["Food", d.pet.hunger, "peach"], ["Fun", d.pet.happiness, "pink"], ["Energy", d.pet.energy, "sky"]].map(([l, v, tone]) => <div key={l as string} className="text-[10px] font-semibold">{t(l as string)}<ProgressBar value={v as number} tone={tone as string} label={`${t(l as string)} ${v}%`} /></div>)}</div></div>
            </Link>
          )}

          {/* ── Bottom row: work, missions, board. Each panel scrolls inside on desktop. */}
          <div className="row row-fill-xl row-stretch g-4">
            <div className="col-md-6 col-xl-5"><Window tour="home-due" title="Due soon" icon="note" bar="peach-soft" fill bodyClass="p-3" actions={<Link to="/homework" className="btn-quiet !py-0.5 text-xs">{t("All homework")}</Link>}>
              {d.due.length === 0 ? <Empty title="You're all caught up" icon="check" compact /> : (
                <ul className="space-y-2">{d.due.map((a: any) => (
                  <li key={a.id}><Link to={`/homework/${a.id}`} className="row-item">
                    <IconTile name={a.kind === "essay" ? "pencil" : a.kind === "offline" ? "file" : "note"} tone={TILE[a.colour] ?? "primary"} size={38} />
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.title}</span><span className="text-xs text-muted">{a.course_name} · {a.kind === "essay" ? t("Writing") : a.kind === "offline" ? t("On paper") : t("Online")}</span></span>
                    {a.submitted ? <Chip tone="success">{t("Handed in")}</Chip> : <Chip tone={new Date(a.due_at).getTime() - Date.now() < 864e5 ? "danger" : "warn"}>{dueLabel(a.due_at)}</Chip>}
                  </Link></li>))}</ul>
              )}
            </Window></div>
            <div className="col-md-6 col-xl-4"><Window tour="home-missions" title="Today's missions" icon="target" bar="sage-soft" fill bodyClass="p-3" actions={<span className="font-pixel text-sm text-sage-ink">{done}/{d.missions.length}</span>}>
              <ul className="space-y-2">{d.missions.map((m: any) => (
                <li key={m.code} className={`rounded-2xl p-2.5 ${m.done && !m.claimed ? "bg-sage-soft" : "bg-sunken"}`}>
                  <div className="flex items-start justify-between gap-2 text-sm"><span className={`flex items-start gap-2 font-medium ${m.claimed ? "line-through text-muted" : ""}`}><span className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md ${m.done ? "bg-success text-white" : "bg-surface"}`} style={{ border: "2px solid rgb(var(--plum) / .7)" }}>{m.done && <Icon name="check" size={10} />}</span>{t(m.label)}</span><Chip tone="butter">+{m.xp} {t("XP")}</Chip></div>
                  <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><ProgressBar value={Math.min(m.progress, m.target)} max={m.target} tone="success" /></div>
                    {m.done && !m.claimed ? <button className="btn btn-success btn-sm" onClick={() => claim(m)}>{t("Claim")}</button> : <span className="text-xs font-semibold text-muted">{m.claimed ? t("Claimed") : `${Math.min(m.progress, m.target)}/${m.target}`}</span>}</div>
                </li>))}</ul>
            </Window></div>
            <div className="col-xl-3"><Window title="Noticeboard" icon="pin" bar="pink-soft" fill bodyClass="p-3 flex flex-col gap-3">
              <Tabs tabs={boardTabs} value={board} onChange={setBoard} />
              {board === "practice" && (d.new_activities.length === 0 ? <p className="text-sm text-muted">{t("No new activities. Your teachers will add more soon.")}</p> : <ul className="space-y-2">{d.new_activities.map((a: any) => (
                <li key={a.id}><Link to={`/play/${a.id}`} className="row-item !py-2"><IconTile name="puzzle" tone="lilac" size={30} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.title}</span><span className="text-xs text-muted">{a.course_name}</span></span><span className="text-primary-ink"><Icon name="play" size={14} /></span></Link></li>))}
                <li><Link to="/activities" className="btn-quiet text-xs">{t("All activities →")}</Link></li></ul>)}
              {board === "marks" && (d.grades.length === 0 ? <p className="text-sm text-muted">{t("No marked work returned yet.")}</p> : <ul className="space-y-2">{d.grades.map((g: any) => (
                <li key={g.id}><Link to={`/homework/${g.assignment_id}`} className="row-item justify-between !py-2"><span className="min-w-0"><span className="block truncate text-sm font-semibold">{g.title}</span><span className="text-xs text-muted">{relTime(g.released_at)}</span></span><span className="font-pixel text-2xl text-primary-ink">{pct(g.score, g.max_score)}%</span></Link></li>))}
                <li><Link to="/grades" className="btn-quiet text-xs">{t("All grades →")}</Link></li></ul>)}
              {board === "news" && (!d.announcements?.length ? <p className="text-sm text-muted">{t("No announcements right now.")}</p> : <ul className="space-y-2">{d.announcements.map((a: any) => <li key={a.id} className="note bg-butter-soft !p-3 !pt-4"><div className="flex items-center gap-2 text-sm font-semibold">{!!a.pinned && <span className="text-pink-ink" title={t("Pinned")}><Icon name="pin" size={13} label="Pinned" /></span>}{a.title}</div><p className="text-xs text-muted line-clamp-3">{a.body}</p></li>)}
                <li><Link to="/announcements" className="btn-quiet text-xs">{t("See all →")}</Link></li></ul>)}
              {board === "catchup" && <div className="space-y-2"><p className="text-xs text-muted">{t("Topics where a little extra time would help, based on missed lessons and recent marks.")}</p>{d.catchup.map((c: any) => (
                <div key={c.id} className="rounded-2xl bg-warn-soft/70 p-3" style={{ border: "1.5px solid rgb(var(--warn) / .45)" }}>
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">{c.title}{c.student.mastery !== null && <Chip tone="butter">{t("Mastery {n}%", { n: c.student.mastery })}</Chip>}</div>
                  <ul className="mt-1 list-disc pl-5 text-xs">{c.student.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>
                  {c.student.missed?.length > 0 && <p className="mt-1 text-xs text-muted">{t("Missed:")} {c.student.missed.map((l: any) => l.title).join(", ")}</p>}
                  <Link to="/materials" className="btn btn-soft btn-sm mt-2">{t("Review materials")}</Link>
                </div>))}</div>}
            </Window></div>
          </div>

        </div>
      );
    }}</Query>
  );
}
