// The tutor's side of the quest map: order the stops, set the rules, and see where each student is.
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Chip, Empty, Icon, PageHeader, Query, Tabs, useToast, Window } from "../../components/ui";
import { stageTone } from "../../components/QuestMap";
import { useT } from "../../lib/i18n";

export default function TQuestMap() { const t = useT();
  const classes = useQuery<any[]>({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const [sp, setSp] = useSearchParams(), id = sp.get("class") ?? (classes.data?.find((k) => k.games) ?? classes.data?.[0])?.id;
  const q = useQuery<any>({ queryKey: ["quest-map", id], queryFn: () => api.get(`/classes/${id}/quest-map`), enabled: !!id });
  const pick = (x: Record<string, string>) => { const n = new URLSearchParams(sp); Object.entries(x).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); setSp(n, { replace: true }); };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/teach/activities" title="Quest map" sub="Your published games already form a map for each class. Change it only if you want to."
        actions={(classes.data?.length ?? 0) > 0 && <select className="input w-[calc(100vw-2rem)] truncate sm:w-auto sm:max-w-md" aria-label={t("Class")} value={id ?? ""} onChange={(e) => pick({ class: e.target.value, stage: "" })}>{classes.data!.map((k) => <option key={k.id} value={k.id}>{k.course_name === k.name ? k.name : `${k.course_name} · ${k.name}`}</option>)}</select>} />
      {classes.data && !classes.data.length ? <Window title="Quest map" icon="map" bar="lilac-soft"><Empty title="No classes yet" icon="users">{t("Create a class and publish a game to it. The map builds itself.")}</Empty></Window>
        : <Query q={id ? q : classes}>{(d: any) => d?.stages ? <Editor key={d.class_id} d={d} wanted={sp.get("stage")} pick={(s) => pick({ class: d.class_id, stage: s })} /> : null}</Query>}
    </div>
  );
}

function Editor({ d, wanted, pick }: { d: any; wanted: string | null; pick: (stage: string) => void }) { const t = useT();
  const qc = useQueryClient(), toast = useToast(), [busy, setBusy] = useState(false);
  const key = ["quest-map", d.class_id], stages: any[] = d.stages, name = (s: any) => s.title ?? t("Other games");
  const st = stages.find((s) => s.key === wanted) ?? [...stages].reverse().find((s) => s.open && s.games.length) ?? stages.find((s) => s.games.length) ?? stages[0];
  // Shown at once and saved behind it; a refused change snaps back to what the server has.
  const save = async (next: any, body: any) => {
    setBusy(true); qc.setQueryData(key, next);
    try { await api.put(`/classes/${d.class_id}/quest-map`, body); } catch (e) { toast.err(e); }
    await qc.invalidateQueries({ queryKey: key }); setBusy(false);
  };
  const setting = (x: any) => save({ ...d, settings: { ...d.settings, ...x } }, x);
  const games = (fn: (g: any[]) => any[]) => { const next = stages.map((s) => (s === st ? { ...s, games: fn([...s.games]) } : s)), all = next.flatMap((s) => s.games); return save({ ...d, stages: next }, { order: all.map((g) => g.id), hidden: all.filter((g) => g.hidden).map((g) => g.id) }); };
  const move = (k: number, by: number) => games((g) => { [g[k], g[k + by]] = [g[k + by], g[k]]; return g; });
  const unlock = async (p: any) => {
    setBusy(true);
    try { const r = await api.post(`/classes/${d.class_id}/quest-map/unlock`, { student_id: p.id, stage: st.key }); toast.ok(t("{title} is now open for {name}.", { title: r.boss ? t("Boss level") : r.title, name: p.name })); } catch (e) { toast.err(e); }
    await qc.invalidateQueries({ queryKey: key }); setBusy(false);
  };
  if (!st) return <Window title="Quest map" icon="map" bar="lilac-soft"><Empty title="No stops yet" icon="puzzle" action={<Link className="btn btn-primary" to="/teach/activities">{t("Go to activities")}</Link>}>{t("Publish a game to this class and it becomes the first stop.")}</Empty></Window>;
  const i = stages.indexOf(st); let n = 0;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <Window tour="quest-stops" title={name(st)} icon="map" bar={stageTone(i)} actions={stages.length > 1 && <select className="input h-9 w-auto max-w-full truncate !py-0" aria-label={t("Stage")} value={st.key} onChange={(e) => pick(e.target.value)}>{stages.map((s, k) => <option key={s.key} value={s.key}>{s.key === "other" ? t("Other games") : `${k + 1}. ${s.title}`} ({s.games.length})</option>)}</select>}>
        {!st.open && <p className="mb-2 flex items-center gap-2 text-sm text-muted"><Icon name="lock" size={14} />{t("Students see this stage once its first lesson has started.")}</p>}
        {!st.games.length ? <Empty compact title="No games in this stage yet" icon="puzzle" action={<Link className="btn btn-soft" to="/teach/activities">{t("Go to activities")}</Link>}>{t("Publish a game for this topic to this class and it appears here.")}</Empty> : <>
          <p className="text-sm text-muted">{t("Students meet these games in this order.")}</p>
          <ol className="quest-list">{st.games.map((g: any, k: number) => (
            <li key={g.id} data-game={g.id}><span className="quest-num">{g.hidden ? "–" : ++n}</span>
              <span className={`min-w-0 flex-1 ${g.hidden ? "opacity-70" : ""}`}><Link className="block break-words font-semibold hover:underline" to={`/teach/activities/${g.id}`}>{g.title}</Link><span className="text-sm text-muted">{g.hidden ? t("Not on the map. Still on the shelf.") : t(g.label)}</span></span>
              <button className="btn btn-ghost btn-icon" disabled={busy || !k} onClick={() => move(k, -1)} aria-label={t("Move {title} up", { title: g.title })}><Icon name="up" size={18} /></button>
              <button className="btn btn-ghost btn-icon" disabled={busy || k === st.games.length - 1} onClick={() => move(k, 1)} aria-label={t("Move {title} down", { title: g.title })}><Icon name="chevron" size={18} /></button>
              <button className="btn btn-ghost btn-icon" disabled={busy} onClick={() => games((a) => a.map((y) => (y.id === g.id ? { ...y, hidden: !y.hidden } : y)))} aria-label={t(g.hidden ? "Put {title} on the map" : "Take {title} off the map", { title: g.title })} title={t(g.hidden ? "Put {title} on the map" : "Take {title} off the map", { title: g.title })}><Icon name={g.hidden ? "eyeoff" : "eye"} size={18} /></button></li>))}
            <li><span className="quest-num !bg-danger-soft !text-danger-ink"><Icon name="swords" size={15} /></span><span className="min-w-0 flex-1"><b>{t("Boss level")}</b><span className="block text-sm text-muted">{!d.settings.boss ? t("Turned off for this class.") : st.boss ? t("Upwise mixes questions from the games above. Nothing extra to write.") : t("Appears once this stage has {games} games on the map with {questions} questions between them.", { games: d.needs.minGames, questions: d.needs.minQuestions })}</span></span></li>
          </ol></>}
      </Window>
      <div className="grid gap-4">
        <Window tour="quest-settings" title="Map settings" icon="gear" bar="sky-soft">
          <p className="mb-2 font-semibold" id="pass-label">{t("Score needed to open the next stop")}</p>
          <Tabs tabs={[["40", "40%"], ["60", "60%"], ["80", "80%"]]} value={String(d.settings.pass_pct) as any} onChange={(v) => setting({ pass_pct: Number(v) })} />
          {([["boss", "Boss level at the end of each stage"], ["any_order", "Students can play stops in any order"]] as const).map(([k, l]) => <label key={k} className="mt-2 flex min-h-[2.75rem] cursor-pointer items-center gap-3 font-semibold"><input type="checkbox" className="switch" checked={d.settings[k]} disabled={busy} onChange={(e) => setting({ [k]: e.target.checked })} />{t(l)}</label>)}
          <p className="mt-2 text-sm text-muted">{t("Homework, games with a deadline and games already played are never locked.")}</p>
        </Window>
        <Window tour="quest-people" title="Where everyone is" icon="users" bar="sage-soft">
          {!d.students.length ? <p className="text-sm text-muted">{t("No students in this class yet.")}</p> : <ul className="quest-list !mt-0">{d.students.map((p: any) => { const x = p.stages[st.key]; return (
            <li key={p.id} className="flex-wrap"><span className="min-w-[9rem] flex-1"><b>{p.name}</b><span className="block text-sm text-muted">{!st.games.length ? t("No stops here") : !x?.open ? t("Stage not open yet") : x.now ? t("On {title}", { title: x.now.boss ? t("Boss level") : x.now.title }) : x.done ? t("Stage complete") : t("No stops here")}</span></span>
              <Chip tone="butter"><Icon name="star" size={12} />{p.stars}</Chip>
              {x?.locked && <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => unlock(p)} aria-label={t("Open next stop for {name}", { name: p.name })}><Icon name="key" size={14} />{t("Open next stop")}</button>}</li>); })}</ul>}
        </Window>
      </div>
    </div>
  );
}
