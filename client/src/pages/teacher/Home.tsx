import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { fmtTime, relTime } from "../../lib/format";
import { Chip, COLOUR_BG, Empty, Icon, IconTile, PageHeader, Query, StatusChip, Tabs, Window } from "../../components/ui";
import { Hint } from "../../components/Tour";
import { useT } from "../../lib/i18n";

const QUEUE_ICON: Record<string, string> = { review: "eye", release: "rocket", missing: "bell", answer_key: "note", activity: "puzzle", attendance: "users", writing: "edit", draft: "alert" };

export default function TeachHome() { const t = useT();
  const { user } = useAuth();
  const [pulse, setPulse] = React.useState<"handins" | "radar">("handins");
  const q = useQuery({ queryKey: ["teach-dashboard"], queryFn: () => api.get("/teach/dashboard"), refetchInterval: 60_000 });
  return (
    <Query q={q}>{(d: any) => (
      <div className="fit flex flex-col gap-4">
        <div className="shrink-0">
          <PageHeader title={`Hello, ${user?.name.split(" ")[0]}`} eyebrow="Teacher desk" icon="school" tone="lilac" sub={`${d.today.length ? `${d.today.length} lesson${d.today.length > 1 ? "s" : ""} today` : "No lessons today"} · ${d.queue.length ? `${d.queue.length} thing${d.queue.length > 1 ? "s" : ""} waiting for you` : "nothing waiting for you"}`}
            actions={<div className="flex flex-wrap gap-2" data-tour="t-quick">
              <Link to="/teach/assignments/new" className="btn btn-primary"><Icon name="plus" size={14} /> {t("Set work")}</Link>
              <Link to="/teach/activities" className="btn btn-soft"><Icon name="puzzle" size={14} /> {t("Practice game")}</Link>
              <Link to="/teach/materials" className="btn btn-soft"><Icon name="upload" size={14} /> {t("Upload material")}</Link>
            </div>} />
          {!d.ai.configured && <Hint id="teach-ai-off" title="AI features are off" icon="sparkle" tone="sky">{`Marking, answer-key reading and activity generation all work with the built-in engines; an AI key adds reading of messy handwriting, open-ended marking suggestions and the teaching assistant. ${d.ai.reason ?? ""}`}</Hint>}
        </div>
        <div className="row row-fill-xl row-stretch g-4">
          <div className="col-md-6 col-xl-5"><Window tour="t-marking" title="Your work queue" icon="inbox" bar="pink-soft" fill bodyClass="p-3" actions={<span className="font-sans text-[0.6875rem] text-muted">{t("Most urgent first")}</span>}>
            {d.queue.length === 0 ? <Empty compact title="All clear" icon="check">{t("Nothing needs you right now.")}</Empty> : (
              <ul className="space-y-2">{d.queue.map((w: any, i: number) => (
                <li key={i}><Link to={w.link} className="row-item group">
                  <IconTile name={(QUEUE_ICON[w.kind] ?? "flag") as any} tone={w.priority >= 3 ? "pink" : w.priority === 2 ? "peach" : "sky"} size={40} />
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{w.title}</span><span className="block text-xs text-muted">{w.detail}</span></span>
                  {w.count > 1 && <span className="chip bg-primary text-white font-pixel">{w.count}</span>}<span className="text-faint transition-transform group-hover:translate-x-0.5"><Icon name="arrow" size={14} /></span>
                </Link></li>))}</ul>)}
          </Window></div>
          <div className="col-md-6 col-xl-4"><div className="flex min-h-0 flex-col gap-4">
            <Window tour="t-today" title="Today's lessons" icon="clock" bar="sky-soft" fill className="xl:min-h-0 xl:flex-[3_1_0]" bodyClass="p-3" actions={<Link to="/calendar" className="btn-quiet !py-0.5 text-xs">{t("Calendar")}</Link>}>
              {d.today.length === 0 ? <Empty compact title="No lessons today" icon="calendar" /> : <ul className="space-y-2">{d.today.map((l: any) => (
                <li key={l.id}><Link to={`/teach/lessons/${l.id}`} className="row-item"><span className={`grid w-12 shrink-0 place-items-center rounded-xl py-1 font-pixel text-[0.9375rem] text-white ${COLOUR_BG[l.colour] ?? "bg-primary"}`}>{fmtTime(l.starts_at)}</span><span className="min-w-0 flex-1"><b className="block truncate">{l.title}</b><span className="text-xs text-muted">{l.class_name}{l.room ? ` · ${l.room}` : ""}</span></span>{l.attendance_recorded_at ? <Chip tone="success">{t("Register done")}</Chip> : <Chip tone="warn">{t("Take register")}</Chip>}</Link></li>))}</ul>}
            </Window>
            <Window title="Your classes" icon="users" bar="sage-soft" fill className="xl:min-h-0 xl:flex-[2_1_0]" bodyClass="p-3">
              <ul className="space-y-2">{d.classes.map((k: any) => <li key={k.id}><Link to={`/teach/classes/${k.id}`} className="row-item !py-2"><i className={`h-3 w-3 rounded-full ${COLOUR_BG[k.colour] ?? "bg-primary"}`} /><span className="flex-1 font-semibold">{k.name}</span><span className="text-xs text-muted">{t("{n} students", { n: k.students })}</span></Link></li>)}</ul>
            </Window>
          </div></div>
          <div className="col-xl-3"><Window title="Class pulse" icon="heart" bar="lilac-soft" fill bodyClass="p-3 flex flex-col gap-3">
            <Tabs tabs={[["handins", "Hand-ins"], ["radar", `Catch-up${d.radar.length ? ` (${d.radar.length})` : ""}`]]} value={pulse} onChange={setPulse} />
            {pulse === "handins" && (d.recent_submissions.length === 0 ? <Empty compact icon="inbox" title="No recent hand-ins" /> : (
              <ul className="space-y-2">{d.recent_submissions.map((s: any) => (
                <li key={s.id}><Link to={`/teach/submissions/${s.id}`} className="row-item !items-start !py-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-pink-soft font-pixel text-xs text-pink-ink">{s.name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{s.name}</span><span className="block truncate text-xs text-muted">{s.title}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-1 text-[0.6875rem] text-faint">{relTime(s.submitted_at)}<StatusChip s={s.status} />{s.is_late ? <Chip tone="warn">{t("Late")}</Chip> : null}{s.auto_submitted ? <Chip tone="info">{t("Auto")}</Chip> : null}</span></span>
                </Link></li>))}</ul>))}
            {pulse === "radar" && <>
              <p className="text-xs text-muted">{t("Students who missed lessons or are behind on a topic, from attendance and released marks.")}</p>
              {d.radar.length === 0 ? <p className="text-sm text-muted">{t("No one is flagged right now.")}</p> : (
                <ul className="space-y-2">{d.radar.map((r: any) => (
                  <li key={r.student_id + r.class_id}><Link to={`/teach/students/${r.student_id}`} className="lift block rounded-2xl border-2 border-peach/70 bg-peach-soft p-2.5"><b>{r.name}</b> <span className="text-xs text-muted">· {r.class_name}</span><ul className="mt-1 list-disc pl-5 text-xs">{r.reasons.map((x: string) => <li key={x}>{x}</li>)}</ul></Link></li>))}</ul>)}
            </>}
          </Window></div>
        </div>

      </div>
    )}</Query>
  );
}
