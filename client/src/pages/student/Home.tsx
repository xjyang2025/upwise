import React from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { dueLabel, fmtDateTime, fmtTime, pct, relTime } from "../../lib/format";
import { COLOUR_BG, Chip, Coin, Empty, Icon, ProgressBar, Query, Section, useToast } from "../../components/ui";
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
          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="px-card relative overflow-hidden bg-primary p-5 text-white">
              <p className="font-bold text-white/80">{greeting()},</p>
              <h1 className="pixel text-3xl">{user?.name.split(" ")[0]}!</h1>
              <p className="mt-2 max-w-md text-white/90">{d.due.length ? `You have ${d.due.length} thing${d.due.length > 1 ? "s" : ""} due soon.` : "Nothing due right now — a great time for some practice."}{s.streak > 1 ? ` You're on a ${s.streak}-day streak 🔥` : ""}</p>
              <div className="mt-4 max-w-sm">
                <div className="mb-1 flex justify-between text-xs font-extrabold"><span>Level {s.level}</span><span>{s.xp - s.level_xp} / {s.next_level_xp - s.level_xp} XP</span></div>
                <div className="h-3 rounded-full border-2 border-plum bg-white/25"><div className="h-full rounded-full bg-coin" style={{ width: `${lvlPct}%` }} /></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-sm font-extrabold">
                <span className="chip bg-white/15 text-white"><Coin /> {s.coins}</span>
                <span className="chip bg-white/15 text-white"><Icon name="flame" size={14} /> {s.streak} days</span>
                {s.shields > 0 && <span className="chip bg-white/15 text-white" title="A streak shield saves your streak if you miss a day"><Icon name="shield" size={14} /> {s.shields}</span>}
              </div>
            </div>
            {d.pet && (
              <Link to="/pet" className="px-card flex items-center gap-4 p-4 hover:brightness-[1.02]">
                <PetSprite look={d.pet} anim={MOOD_ANIM[d.pet.mood] ?? "idle"} size={120} label={d.pet.name} />
                <div className="min-w-0 flex-1">
                  <div className="font-black text-lg">{d.pet.name}</div>
                  <div className="text-sm text-muted mb-2">Feeling {d.pet.mood}</div>
                  {[["Food", d.pet.hunger, "warn"], ["Fun", d.pet.happiness, "danger"], ["Energy", d.pet.energy, "info"]].map(([l, v, tone]) => (
                    <div key={l as string} className="mb-1"><div className="flex justify-between text-[11px] font-extrabold"><span>{l}</span><span>{v}%</span></div><ProgressBar value={v as number} tone={tone as string} /></div>
                  ))}
                </div>
              </Link>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Due soon" className="lg:col-span-2" action={<Link to="/homework" className="link text-sm">All homework</Link>}>
              {d.due.length === 0 ? <Empty title="You're all caught up" icon="check" /> : (
                <ul className="divide-y divide-edge/60">{d.due.map((a: any) => (
                  <li key={a.id}><Link to={a.kind === "essay" ? `/homework/${a.id}` : `/homework/${a.id}`} className="flex items-center gap-3 py-2.5 hover:bg-sunken rounded-[6px] px-1">
                    <span className={`h-9 w-1.5 rounded-full ${COLOUR_BG[a.colour] ?? "bg-primary"}`} />
                    <span className="min-w-0 flex-1"><span className="block font-extrabold truncate">{a.title}</span><span className="text-xs text-muted">{a.course_name} · {a.kind === "essay" ? "Writing" : a.kind === "offline" ? "On paper" : "Online"}</span></span>
                    {a.submitted ? <Chip tone="success">Handed in</Chip> : <Chip tone={new Date(a.due_at).getTime() - Date.now() < 864e5 ? "danger" : "warn"}>{dueLabel(a.due_at)}</Chip>}
                  </Link></li>))}</ul>
              )}
            </Section>
            <Section title="Today's missions">
              <ul className="space-y-2">{d.missions.map((m: any) => (
                <li key={m.code} className="rounded-[8px] border-2 border-edge p-2">
                  <div className="flex items-center justify-between gap-2 text-sm"><span className={`font-bold ${m.claimed ? "line-through text-muted" : ""}`}>{m.label}</span><span className="text-xs font-extrabold text-muted whitespace-nowrap">+{m.xp} XP</span></div>
                  <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><ProgressBar value={Math.min(m.progress, m.target)} max={m.target} tone="success" /></div>
                    {m.done && !m.claimed ? <button className="btn btn-success btn-sm" onClick={() => claim(m)}>Claim</button> : <span className="text-xs font-bold text-muted">{m.claimed ? "Claimed" : `${Math.min(m.progress, m.target)}/${m.target}`}</span>}</div>
                </li>))}</ul>
            </Section>
          </div>

          {d.catchup?.length > 0 && (
            <Section title="Catch-up radar" action={<Link to="/journey" className="link text-sm">Learning journey</Link>}>
              <p className="text-sm text-muted mb-3">Topics where a little extra time would help — based on lessons you missed and your recent marks.</p>
              <div className="grid gap-3 md:grid-cols-2">{d.catchup.map((c: any) => (
                <div key={c.id} className="rounded-[8px] border-2 border-warn bg-warn-soft p-3">
                  <div className="font-extrabold">{c.title}{c.student.mastery !== null && <span className="ml-2 text-xs text-muted">Mastery {c.student.mastery}%</span>}</div>
                  <ul className="mt-1 list-disc pl-5 text-sm">{c.student.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>
                  {c.student.missed?.length > 0 && <p className="mt-1 text-xs text-muted">Missed: {c.student.missed.map((l: any) => l.title).join(", ")}</p>}
                  <Link to="/materials" className="btn btn-soft btn-sm mt-2">Review materials</Link>
                </div>))}</div>
            </Section>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Next lessons" action={<Link to="/calendar" className="link text-sm">Calendar</Link>}>
              {d.next_lessons.length === 0 ? <p className="text-sm text-muted">No upcoming lessons.</p> : <ul className="space-y-2">{d.next_lessons.map((l: any) => (
                <li key={l.id} className="flex gap-3"><span className={`w-1.5 rounded-full ${COLOUR_BG[l.colour] ?? "bg-primary"}`} /><span><span className="block font-bold text-sm">{l.title}</span><span className="text-xs text-muted">{fmtDateTime(l.starts_at)} · {l.room ?? l.class_name}</span></span></li>))}</ul>}
            </Section>
            <Section title="New practice" action={<Link to="/activities" className="link text-sm">All activities</Link>}>
              {d.new_activities.length === 0 ? <p className="text-sm text-muted">No new activities. Your teachers will add more soon.</p> : <ul className="space-y-2">{d.new_activities.map((a: any) => (
                <li key={a.id}><Link to={`/play/${a.id}`} className="flex items-center gap-2 rounded-[8px] border-2 border-edge p-2 hover:bg-sunken"><Icon name="puzzle" size={16} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{a.title}</span><span className="text-xs text-muted">{a.course_name}</span></span><Icon name="play" size={14} /></Link></li>))}</ul>}
            </Section>
            <Section title="Recent marks" action={<Link to="/grades" className="link text-sm">Grades</Link>}>
              {d.grades.length === 0 ? <p className="text-sm text-muted">No marked work returned yet.</p> : <ul className="space-y-2">{d.grades.map((g: any) => (
                <li key={g.id}><Link to={`/homework/${g.assignment_id}`} className="flex items-center justify-between gap-2 rounded-[6px] p-1 hover:bg-sunken"><span className="min-w-0"><span className="block truncate text-sm font-bold">{g.title}</span><span className="text-xs text-muted">{relTime(g.released_at)}</span></span><span className="pixel text-lg">{pct(g.score, g.max_score)}%</span></Link></li>))}</ul>}
            </Section>
          </div>

          {d.announcements?.length > 0 && (
            <Section title="Announcements" action={<Link to="/announcements" className="link text-sm">See all</Link>}>
              <ul className="space-y-2">{d.announcements.map((a: any) => <li key={a.id} className="rounded-[8px] bg-sunken p-3"><div className="font-extrabold">{a.pinned ? "📌 " : ""}{a.title}</div><p className="text-sm text-muted line-clamp-2">{a.body}</p></li>)}</ul>
            </Section>
          )}
        </div>
      );
    }}</Query>
  );
}
