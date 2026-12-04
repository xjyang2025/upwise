import React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { relTime } from "../../lib/format";
import { COLOUR_BG, Chip, Icon, PageHeader, ProgressBar, Query, Section, Stat } from "../../components/ui";
import { TOPIC_TONE } from "./Courses";

export default function Journey() {
  const q = useQuery({ queryKey: ["journey"], queryFn: () => api.get("/me/journey") });
  return (
    <Query q={q}>{(j: any) => {
      const s = j.stats; const lvl = Math.round(((s.xp - s.level_xp) / Math.max(1, s.next_level_xp - s.level_xp)) * 100);
      return (
        <div className="space-y-4">
          <PageHeader title="Learning journey" sub="Your path through each course, your achievements, and everything you've earned." />
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="Level" value={s.level} icon="star" sub={<ProgressBar value={lvl} tone="coin" />} />
            <Stat label="Total XP" value={s.xp} icon="bolt" tone="lilac" />
            <Stat label="Streak" value={`${s.streak} days`} icon="flame" tone="danger" sub={`Best ${s.longest_streak}`} />
            <Stat label="Achievements" value={`${j.achievements.filter((a: any) => a.earned_at).length}/${j.achievements.length}`} icon="medal" tone="warn" />
          </div>
          {j.courses.map((k: any) => (
            <Section key={k.id} title={<span className="flex items-center gap-2"><i className={`h-3 w-3 rounded-full ${COLOUR_BG[k.colour] ?? "bg-primary"}`} />{k.course_name}</span>}>
              <div className="flex gap-2 overflow-x-auto pb-2">{k.topics.map((t: any, i: number) => {
                const st = t.student?.state ?? t.state; const [label, tone] = TOPIC_TONE[st] ?? ["", "muted"];
                return (
                  <div key={t.id} className="flex items-center">
                    <div className={`w-44 shrink-0 rounded-[10px] border-2 p-3 ${st === "current" ? "border-primary bg-primary-soft" : st === "catchup" ? "border-warn bg-warn-soft" : st === "done" ? "border-success/60" : "border-edge opacity-75"}`}>
                      <div className="text-xs font-extrabold text-muted">Topic {i + 1}</div>
                      <div className="font-black leading-tight">{t.title}</div>
                      <div className="mt-1 flex items-center gap-1"><Chip tone={tone}>{label}</Chip>{t.student?.mastery != null && <span className="text-xs">{t.student.mastery}%</span>}</div>
                    </div>
                    {i < k.topics.length - 1 && <span className="mx-1 text-faint">›</span>}
                  </div>
                );
              })}</div>
            </Section>
          ))}
          <div className="grid gap-4 lg:grid-cols-2">
            <Section title="Achievements"><ul className="grid gap-2 sm:grid-cols-2">{j.achievements.map((a: any) => (
              <li key={a.code} className={`flex items-center gap-2 rounded-[8px] border-2 p-2 ${a.earned_at ? "border-coin bg-coin-soft" : "border-edge opacity-60"}`}>
                <span className="grid h-9 w-9 place-items-center rounded-full bg-surface"><Icon name={a.earned_at ? a.icon : "lock"} size={18} /></span>
                <span className="min-w-0"><span className="block text-sm font-extrabold">{a.title}</span><span className="block text-xs text-muted">{a.desc}</span>{a.earned_at && <span className="text-[11px] font-bold">Earned {relTime(a.earned_at)}</span>}</span>
              </li>))}</ul></Section>
            <Section title="Recent rewards"><ul className="space-y-1.5 text-sm">{j.timeline.length === 0 ? <li className="text-muted">Nothing yet — finish an activity or hand in homework.</li> : j.timeline.map((e: any, i: number) => (
              <li key={i} className="flex justify-between gap-2 border-b border-edge/50 pb-1"><span>{e.reason}</span><span className="whitespace-nowrap text-muted">{e.xp ? `+${e.xp} XP ` : ""}{e.coins ? `+${e.coins}🪙` : ""} · {relTime(e.created_at)}</span></li>))}</ul></Section>
          </div>
        </div>
      );
    }}</Query>
  );
}
