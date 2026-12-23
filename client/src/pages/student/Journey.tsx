import React from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { relTime } from "../../lib/format";
import { Chip, Coin, Cols, Icon, IconTile, PageHeader, ProgressBar, Query, Stat, Tabs, TILE, Window } from "../../components/ui";
import { TOPIC_TONE } from "./Courses";
import { srv } from "../../lib/server-text";
import { useT } from "../../lib/i18n";
import { Missions } from "../../components/Missions";

export default function Journey() { const t = useT();
  const [side, setSide] = React.useState<"missions" | "badges" | "rewards">("missions");
  const q = useQuery({ queryKey: ["journey"], queryFn: () => api.get("/me/journey") });
  return (
    <Query q={q}>{(j: any) => {
      const s = j.stats; const lvl = Math.round(((s.xp - s.level_xp) / Math.max(1, s.next_level_xp - s.level_xp)) * 100);
      return (
        <div className="flex flex-col gap-4">
          <PageHeader icon="map" tone="sage" title="Learning journey" sub="Your path through each course, your achievements, and everything you've earned." />
          <Cols cols={{ xs: 2, sm: 4 }} className="shrink-0">
            <Stat label="Level" value={s.level} icon="star" tone="butter" sub={<span className="block w-24 pt-1"><ProgressBar value={lvl} tone="butter" label="Progress to next level" /></span>} />
            <Stat label="Total XP" value={s.xp} icon="bolt" tone="lilac" />
            <Stat label="Streak" value={t(s.streak === 1 ? "{n} day" : "{n} days", { n: s.streak })} icon="flame" tone="peach" sub={t("Best {n}", { n: s.longest_streak })} />
            <Stat label="Achievements" value={`${j.achievements.filter((a: any) => a.earned_at).length}/${j.achievements.length}`} icon="medal" tone="pink" />
          </Cols>
          <div className="row row-stretch g-4">
          <div className="col-lg-7"><Window tour="journey-map" title="Course paths" icon="map" bar="sage-soft" fill bodyClass="p-3 space-y-3">
          {j.courses.length === 0 && <p className="text-sm text-muted">{t("Join a course to see your path through it.")}</p>}
          {j.courses.map((k: any) => (
            <div key={k.id} className="rounded-2xl bg-sunken/70 p-3">
              <h3 className="mb-2 flex items-center gap-2 font-display font-extrabold"><span className={`icon-tile !h-7 !w-7 bg-${TILE[k.colour] ?? "sage"}-soft text-${TILE[k.colour] ?? "sage"}-ink`}><Icon name="map" size={14} /></span>{k.course_name}</h3>
              <div className="flex items-stretch overflow-x-auto pb-2 pt-1">{k.topics.map((tp: any, i: number) => {
                const st = tp.student?.state ?? tp.state; const [label, tone] = TOPIC_TONE[st] ?? ["", "muted"];
                return (
                  <div key={tp.id} className="flex items-center">
                    <div className={`relative w-44 shrink-0 rounded-2xl border-2 bg-surface p-3 ${st === "current" ? "border-primary bg-primary-soft" : st === "catchup" ? "border-warn bg-warn-soft" : st === "done" ? "border-success/60 bg-sage-soft/50" : "border-edge bg-sunken/60"}`}>
                      <div className="mb-1 flex items-center justify-between"><span className="font-display font-extrabold text-sm text-muted">{t("Stage")} {i + 1}</span><span className={st === "done" ? "text-success" : st === "current" ? "text-primary-ink" : st === "catchup" ? "text-warn" : "text-faint"}><Icon name={st === "done" ? "check" : st === "current" ? "flag" : st === "catchup" ? "alert" : "lock"} size={14} /></span></div>
                      <div className="font-semibold leading-tight">{tp.title}</div>
                      <div className="mt-1 flex items-center gap-1"><Chip tone={tone}>{t(label)}</Chip>{tp.student?.mastery != null && <span className="text-xs">{tp.student.mastery}%</span>}</div>
                    </div>
                    {i < k.topics.length - 1 && <span className="mx-1 h-1 w-5 shrink-0" style={{ backgroundImage: "linear-gradient(to right, rgb(var(--edge-strong)) 0 4px, transparent 4px)", backgroundSize: "7px 4px" }} aria-hidden="true" />}
                  </div>
                );
              })}</div>
            </div>
          ))}
          </Window></div>
          <div className="col-lg-5"><Window tour="journey-missions" title={side === "missions" ? "Today's missions" : side === "badges" ? "Achievements" : "Recent rewards"} icon={side === "missions" ? "target" : side === "badges" ? "trophy" : "coin"} bar="butter-soft" fill bodyClass="p-3"
            actions={<div className="font-sans"><Tabs tabs={[["missions", "Today"], ["badges", "Badges"], ["rewards", "Rewards"]]} value={side} onChange={setSide} /></div>}>
            {side === "missions" ? <Missions /> : side === "badges" ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">{j.achievements.map((a: any) => (
              <li key={a.code} className={`flex items-center gap-2.5 rounded-2xl border-2 p-2.5 ${a.earned_at ? "border-coin bg-butter-soft" : "border-edge bg-sunken/50 opacity-70"}`}>
                <IconTile name={a.earned_at ? a.icon : "lock"} tone={a.earned_at ? "butter" : "muted"} size={36} />
                <span className="min-w-0"><span className="block text-sm font-semibold">{t(a.title)}</span><span className="block text-xs text-muted">{t(a.desc)}</span>{a.earned_at && <span className="text-xs font-semibold text-butter-ink">{t("Earned {when}", { when: relTime(a.earned_at) })}</span>}</span>
              </li>))}</ul>
            : <ul className="space-y-1.5 text-sm">{j.timeline.length === 0 ? <li className="text-muted">{t("Nothing yet — finish an activity or hand in homework.")}</li> : j.timeline.map((e: any, i: number) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-1.5"><span>{srv(e.reason)}</span><span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted">{e.xp ? <Chip tone="lilac">+{e.xp} {t("XP")}</Chip> : null}{e.coins ? <Chip tone="butter"><Coin size={11} />+{e.coins}</Chip> : null}{relTime(e.created_at)}</span></li>))}</ul>}
          </Window></div>
          </div>
        </div>
      );
    }}</Query>
  );
}
