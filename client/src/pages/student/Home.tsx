import React from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dueLabel, fmtDateTime, fmtTime, pct, relTime } from "../../lib/format";
import { Chip, COLOUR_BG, Empty, Icon, IconTile, ProgressBar, Query, Scene, Section, TILE, useToast } from "../../components/ui";
import { MOOD_ANIM, PetSprite } from "../../components/Pet";

const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

export default function StudentHome() {
  const { user } = useAuth();
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get("/me/dashboard") });
  const qc = useQueryClient(); const t = useToast();
  const claim = async (m: any) => {
    try { await api.post(`/missions/${m.code}/claim`); t.ok(`Mission complete! +${m.xp} XP, +${m.coins} coins`); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["me"] }); }
    catch (e) { t.err(e); }
  };
  return (
    <Query q={q}>{(d: any) => {
      const s = d.stats; const lvlPct = Math.round(((s.xp - s.level_xp) / Math.max(1, s.next_level_xp - s.level_xp)) * 100);
      return (
        <div className="space-y-5">
          <section className="frame hero-dusk relative overflow-hidden" style={{ ["--bc" as any]: "rgb(14 10 34)", borderWidth: 3, borderBottomWidth: 6 }}>
            <Scene kind="hills" className="absolute inset-x-0 bottom-0 h-[150px] w-full" />
            <div className="relative z-10 flex min-h-[340px] flex-col gap-4 p-5 pb-[150px] sm:p-7 sm:pb-[150px] md:pr-[300px]">
              <div className="max-w-lg">
                <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-white/70 flex items-center gap-1.5"><Icon name="sparkle" size={12} />{greeting()}</p>
                <h1 className="title-outline mt-2 text-[40px] leading-none sm:text-[48px]">Hi, {user?.name.split(" ")[0]}!</h1>
                <p className="mt-3 text-white/85">{d.due.length ? `You have ${d.due.length} thing${d.due.length > 1 ? "s" : ""} due soon.` : "Nothing due right now. A good moment for some practice."}{s.streak > 1 ? ` Day ${s.streak} of your streak.` : ""}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-full max-w-xs bg-surface p-3 pxc text-ink" style={{ border: "2px solid rgb(14 10 34)", boxShadow: "inset 0 -4px 0 rgb(var(--plum) / .12)" }}>
                  <div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-pixel text-base text-ink">Level {s.level}</span><span className="text-muted">{s.xp - s.level_xp} / {s.next_level_xp - s.level_xp} XP</span></div>
                  <ProgressBar value={lvlPct} tone="butter" label="Progress to next level" />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Chip tone="peach"><Icon name="flame" size={12} />{s.streak}-day streak</Chip>
                    {s.shields > 0 && <span title="A streak shield saves your streak if you miss a day"><Chip tone="sky"><Icon name="shield" size={12} />{s.shields} shield{s.shields > 1 ? "s" : ""}</Chip></span>}
                  </div>
                </div>
                {d.due[0] && !d.due[0].submitted && <Link to={`/homework/${d.due[0].id}`} className="btn btn-primary"><Icon name="play" size={14} />Continue: {d.due[0].title.length > 26 ? d.due[0].title.slice(0, 25) + "…" : d.due[0].title}</Link>}
              </div>
            </div>
            {d.pet && (
              <Link to="/pet" className="group absolute bottom-2 right-6 z-10 hidden flex-col items-center md:flex" aria-label={`Visit ${d.pet.name}, feeling ${d.pet.mood}`}>
                <span className="mb-1 bg-surface px-2.5 py-1 text-xs text-ink pxc" style={{ border: "2px solid rgb(14 10 34)" }}><b className="font-pixel text-sm">{d.pet.name}</b> <span className="text-muted">is {d.pet.mood}</span></span>
                <span className="transition-transform group-hover:-translate-y-1"><PetSprite look={d.pet} anim={MOOD_ANIM[d.pet.mood] ?? "idle"} size={150} label={d.pet.name} /></span>
                <span className="mt-1 flex gap-1">{[["Food", d.pet.hunger, "peach"], ["Fun", d.pet.happiness, "pink"], ["Energy", d.pet.energy, "sky"]].map(([l, v, tone]) => (
                  <span key={l as string} className="w-16 bg-surface px-1.5 py-1 pxc text-[10px] font-semibold text-ink" title={`${l} ${v}%`}>{l}<ProgressBar value={v as number} tone={tone as string} label={`${l} ${v}%`} /></span>))}</span>
              </Link>
            )}
          </section>
          {d.pet && (
            <Link to="/pet" className="px-card relative block overflow-hidden !p-0 md:hidden">
              <div className="relative h-40"><Scene kind="room" className="absolute inset-0 h-full w-full" /><span className="absolute bottom-6 left-1/2 -translate-x-1/2"><PetSprite look={d.pet} anim={MOOD_ANIM[d.pet.mood] ?? "idle"} size={84} label={d.pet.name} /></span></div>
              <div className="flex items-center gap-3 p-3"><div className="min-w-0 flex-1"><div className="font-pixel text-lg">{d.pet.name}'s room</div><div className="text-xs text-muted mb-1">Feeling {d.pet.mood}</div>
                <div className="grid grid-cols-3 gap-1.5">{[["Food", d.pet.hunger, "peach"], ["Fun", d.pet.happiness, "pink"], ["Energy", d.pet.energy, "sky"]].map(([l, v, tone]) => <div key={l as string} className="text-[10px] font-semibold">{l}<ProgressBar value={v as number} tone={tone as string} label={`${l} ${v}%`} /></div>)}</div></div>
            </div></Link>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Due soon" icon="note" tone="peach" className="lg:col-span-2" action={<Link to="/homework" className="link text-sm">All homework</Link>}>
              {d.due.length === 0 ? <Empty title="You're all caught up" icon="check" /> : (
                <ul className="space-y-2">{d.due.map((a: any) => (
                  <li key={a.id}><Link to={`/homework/${a.id}`} className="row-item">
                    <IconTile name={a.kind === "essay" ? "pencil" : a.kind === "offline" ? "file" : "note"} tone={TILE[a.colour] ?? "primary"} size={36} />
                    <span className="min-w-0 flex-1"><span className="block font-semibold truncate">{a.title}</span><span className="text-xs text-muted">{a.course_name} · {a.kind === "essay" ? "Writing" : a.kind === "offline" ? "On paper" : "Online"}</span></span>
                    {a.submitted ? <Chip tone="success">Handed in</Chip> : <Chip tone={new Date(a.due_at).getTime() - Date.now() < 864e5 ? "danger" : "warn"}>{dueLabel(a.due_at)}</Chip>}
                  </Link></li>))}</ul>
              )}
            </Section>
            <Section title="Today's missions" icon="target" tone="sage">
              <ul className="space-y-2">{d.missions.map((m: any) => (
                <li key={m.code} className={`card-flat p-2.5 ${m.done && !m.claimed ? "!bg-sage-soft" : ""}`}>
                  <div className="flex items-start justify-between gap-2 text-sm"><span className={`flex items-start gap-2 font-medium ${m.claimed ? "line-through text-muted" : ""}`}><span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center pxc ${m.done ? "bg-success text-white" : "bg-surface"}`} style={{ border: "2px solid rgb(var(--plum) / .7)" }}>{m.done && <Icon name="check" size={10} />}</span>{m.label}</span><Chip tone="butter">+{m.xp} XP</Chip></div>
                  <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><ProgressBar value={Math.min(m.progress, m.target)} max={m.target} tone="success" /></div>
                    {m.done && !m.claimed ? <button className="btn btn-success btn-sm" onClick={() => claim(m)}>Claim</button> : <span className="text-xs font-semibold text-muted">{m.claimed ? "Claimed" : `${Math.min(m.progress, m.target)}/${m.target}`}</span>}</div>
                </li>))}</ul>
            </Section>
          </div>

          {d.catchup?.length > 0 && (
            <Section title="Catch-up radar" icon="target" tone="warn" action={<Link to="/journey" className="link text-sm">Learning journey</Link>}>
              <p className="text-sm text-muted mb-3">Topics where a little extra time would help — based on lessons you missed and your recent marks.</p>
              <div className="grid gap-3 md:grid-cols-2">{d.catchup.map((c: any) => (
                <div key={c.id} className="pxc bg-warn-soft/70 p-3.5" style={{ border: "2px solid rgb(var(--warn) / .45)" }}>
                  <div className="flex flex-wrap items-center gap-2 font-semibold">{c.title}{c.student.mastery !== null && <Chip tone="butter">Mastery {c.student.mastery}%</Chip>}</div>
                  <ul className="mt-1 list-disc pl-5 text-sm">{c.student.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>
                  {c.student.missed?.length > 0 && <p className="mt-1 text-xs text-muted">Missed: {c.student.missed.map((l: any) => l.title).join(", ")}</p>}
                  <Link to="/materials" className="btn btn-soft btn-sm mt-2">Review materials</Link>
                </div>))}</div>
            </Section>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Next lessons" icon="calendar" tone="sky" action={<Link to="/calendar" className="link text-sm">Calendar</Link>}>
              {d.next_lessons.length === 0 ? <p className="text-sm text-muted">No upcoming lessons.</p> : <ul className="space-y-2">{d.next_lessons.map((l: any) => (
                <li key={l.id} className="flex gap-3"><span className={`w-1.5 shrink-0 ${COLOUR_BG[l.colour] ?? "bg-primary"}`} /><span><span className="block font-semibold text-sm">{l.title}</span><span className="text-xs text-muted">{fmtDateTime(l.starts_at)} · {l.room ?? l.class_name}</span>{l.link_url && <a className="link flex items-center gap-1 text-xs font-semibold" href={l.link_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={11} />Join link</a>}</span></li>))}</ul>}
            </Section>
            <Section title="New practice" icon="puzzle" tone="lilac" action={<Link to="/activities" className="link text-sm">All activities</Link>}>
              {d.new_activities.length === 0 ? <p className="text-sm text-muted">No new activities. Your teachers will add more soon.</p> : <ul className="space-y-2">{d.new_activities.map((a: any) => (
                <li key={a.id}><Link to={`/play/${a.id}`} className="row-item !py-2"><IconTile name="puzzle" tone="lilac" size={30} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{a.title}</span><span className="text-xs text-muted">{a.course_name}</span></span><span className="text-primary-ink"><Icon name="play" size={14} /></span></Link></li>))}</ul>}
            </Section>
            <Section title="Recent marks" icon="chart" tone="pink" action={<Link to="/grades" className="link text-sm">Grades</Link>}>
              {d.grades.length === 0 ? <p className="text-sm text-muted">No marked work returned yet.</p> : <ul className="space-y-2">{d.grades.map((g: any) => (
                <li key={g.id}><Link to={`/homework/${g.assignment_id}`} className="row-item justify-between !py-2"><span className="min-w-0"><span className="block truncate text-sm font-semibold">{g.title}</span><span className="text-xs text-muted">{relTime(g.released_at)}</span></span><span className="font-pixel text-2xl text-primary-ink">{pct(g.score, g.max_score)}%</span></Link></li>))}</ul>}
            </Section>
          </div>

          {d.announcements?.length > 0 && (
            <Section title="Announcements" icon="pin" tone="pink" action={<Link to="/announcements" className="link text-sm">See all</Link>}>
              <ul className="space-y-2">{d.announcements.map((a: any) => <li key={a.id} className="card-flat p-3"><div className="flex items-center gap-2 font-semibold">{!!a.pinned && <span className="text-pink-ink" title="Pinned"><Icon name="pin" size={14} label="Pinned" /></span>}{a.title}</div><p className="text-sm text-muted line-clamp-2">{a.body}</p></li>)}</ul>
            </Section>
          )}
        </div>
      );
    }}</Query>
  );
}
