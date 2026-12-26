// The tutor's side of the quest map: order the stops, set the rules, and see where each student is.
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Chip, Confirm, Empty, Field, Icon, Modal, PageHeader, Query, Tabs, useToast, Window } from "../../components/ui";
import { stageTone } from "../../components/QuestMap";
import { PublishMany } from "../../components/PublishMany";
import { useDragList } from "../../components/DragList";
import { useT } from "../../lib/i18n";

export default function TQuestMap() { const t = useT();
  const classes = useQuery<any[]>({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  const [sp, setSp] = useSearchParams(), id = sp.get("class") ?? (classes.data?.find((k) => k.games) ?? classes.data?.[0])?.id;
  const q = useQuery<any>({ queryKey: ["quest-map", id], queryFn: () => api.get(`/classes/${id}/quest-map`), enabled: !!id });
  const pick = (x: Record<string, string>) => { const n = new URLSearchParams(sp); Object.entries(x).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); setSp(n, { replace: true }); };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader back="/teach/activities" title="Quest map" sub="Your published games already form a map for each class. Change it only if you want to."
        actions={(classes.data?.length ?? 0) > 0 && <><select className="input w-[calc(100vw-2rem)] truncate sm:w-auto sm:max-w-md" aria-label={t("Class")} value={id ?? ""} onChange={(e) => pick({ class: e.target.value, map: "", stage: "" })}>{classes.data!.map((k) => <option key={k.id} value={k.id}>{k.course_name === k.name ? k.name : `${k.course_name} · ${k.name}`}</option>)}</select>
          {id && <Link className="btn btn-soft" data-tour="quest-preview" to={`/teach/quest-map/preview?class=${id}${sp.get("map") ? `&map=${sp.get("map")}` : ""}${sp.get("stage") ? `&stage=${sp.get("stage")}` : ""}`}><Icon name="eye" size={15} />{t("Preview as student")}</Link>}</>} />
      {classes.data && !classes.data.length ? <Window title="Quest map" icon="map" bar="lilac-soft"><Empty title="No classes yet" icon="users">{t("Create a class and publish a game to it. The map builds itself.")}</Empty></Window>
        : <Query q={id ? q : classes}>{(d: any) => d?.stages ? <Editor key={d.class_id} d={d} wanted={sp.get("stage")} map={sp.get("map")} pick={(stage, map) => pick({ class: d.class_id, stage, ...(map === undefined ? {} : { map }) })} /> : null}</Query>}
    </div>
  );
}

function Editor({ d, wanted, map, pick }: { d: any; wanted: string | null; map: string | null; pick: (stage: string, map?: string) => void }) { const t = useT();
  const qc = useQueryClient(), toast = useToast(), [busy, setBusy] = useState(false), [add, setAdd] = useState(false), [form, setForm] = useState<any>(null), list = useRef<HTMLOListElement>(null);
  const key = ["quest-map", d.class_id], whole: any[] = d.stages, maps: any[] = d.maps, name = (s: any) => s.title ?? t("Other games");
  // The map asked for, or the one the stage asked for is on, or the first with games.
  const rule = maps.find((m) => m.id === map) ?? maps.find((m) => whole.some((s) => s.key === wanted && s.path === m.id)) ?? maps.find((m) => whole.some((s) => s.path === m.id && s.games.length)) ?? maps[0], mapName = (m: any) => m.name ?? t("Main map");
  // A topic is a stage once it has a game; the empty ones are only listed when choosing a map's topics.
  const topics = whole.filter((s) => s.path === rule.id), stages = topics.filter((s) => s.games.length), shown = stages.filter((s) => s.games.some((g: any) => !g.hidden) && s.key !== "other");
  const st = stages.find((s) => s.key === wanted) ?? [...stages].reverse().find((s) => s.open) ?? stages[0];
  // Shown at once and saved behind it; a refused change snaps back to what the server has.
  const save = async (next: any, body: any) => {
    setBusy(true); qc.setQueryData(key, next);
    try { await api.put(`/classes/${d.class_id}/quest-map`, body); } catch (e) { toast.err(e); }
    await qc.invalidateQueries({ queryKey: key }); setBusy(false);
  };
  const setting = (x: any) => save({ ...d, maps: maps.map((m) => (m === rule ? { ...m, ...x } : m)) }, { ...x, map: rule.id });
  const games = (fn: (g: any[]) => any[]) => { const next = whole.map((s) => (s === st ? { ...s, games: fn([...s.games]) } : s)), all = next.flatMap((s) => s.games); return save({ ...d, stages: next }, { order: all.map((g) => g.id), hidden: all.filter((g) => g.hidden).map((g) => g.id) }); };
  const move = (from: number, to: number) => games((g) => { g.splice(to, 0, ...g.splice(from, 1)); return g; });
  const drag = useDragList(list, (from, to) => void move(from, to));
  const unlock = async (p: any) => {
    setBusy(true);
    try { const r = await api.post(`/classes/${d.class_id}/quest-map/unlock`, { student_id: p.id, stage: st.key }); toast.ok(t("{title} is now open for {name}.", { title: r.boss ? t("Boss level") : r.title, name: p.name })); } catch (e) { toast.err(e); }
    await qc.invalidateQueries({ queryKey: key }); setBusy(false);
  };
  const extras = <>{add && <AddGames d={d} onClose={() => setAdd(false)} />}{form && <MapForm d={d} m={form.id ? form : null} onClose={() => setForm(null)} onSaved={(id) => pick("", id)} />}</>;
  const bar = whole.length > 0 && <div className="flex flex-wrap items-center gap-2" data-tour="quest-maps">
    {maps.length > 1 && <Tabs tabs={maps.map((m) => [m.id, mapName(m)] as [string, string])} value={rule.id} onChange={(v) => pick("", v)} />}
    {(maps.length > 1 || rule.name) && <button className="btn btn-ghost btn-sm" onClick={() => setForm(rule)}><Icon name="edit" size={14} />{t("Edit this map")}</button>}
    <button className="btn btn-soft btn-sm" onClick={() => setForm({})}><Icon name="plus" size={14} />{t("New map")}</button></div>;
  if (!st) return <>{bar}<Window title="Quest map" icon="map" bar="lilac-soft">{whole.length && !topics.length ? <Empty title="No topics on this map" icon="map">{t("Every topic is on another map. Edit a map to bring one back here.")}</Empty>
    : <Empty title="No stops yet" icon="puzzle" action={<button className="btn btn-primary" onClick={() => setAdd(true)}>{t("Add games")}</button>}>{t("Publish a game to this class and it becomes the first stop.")}</Empty>}</Window>{extras}</>;
  const i = shown.includes(st) ? shown.indexOf(st) : shown.length; let n = 0;
  return (<>
    {bar}
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <Window tour="quest-stops" title={name(st)} icon="map" bar={stageTone(i)} actions={stages.length > 1 && <select className="input h-9 w-auto max-w-full truncate !py-0" aria-label={t("Stage")} value={st.key} onChange={(e) => pick(e.target.value)}>{stages.map((s) => <option key={s.key} value={s.key}>{shown.includes(s) ? `${shown.indexOf(s) + 1}. ${s.title}` : name(s)} ({s.games.length})</option>)}</select>}>
        {!st.open && <p className="mb-2 flex items-center gap-2 text-sm text-muted"><Icon name="lock" size={14} />{t("Students see this stage once its first lesson has started.")}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted">{t("Students meet these games in this order. Drag to change it.")}</p><button className="btn btn-soft btn-sm" onClick={() => setAdd(true)}><Icon name="plus" size={14} />{t("Add games")}</button></div>
          <ol ref={list} className={`quest-list ${drag.dragging ? "is-dragging" : ""}`}>{st.games.map((g: any, k: number) => (
            <li key={g.id} data-game={g.id} data-drag {...drag.row(k)}>{st.games.length > 1 && <span className="quest-grip -mr-1 grid h-11 w-8 shrink-0 place-items-center text-muted" title={t("Drag to move")} aria-hidden="true" onPointerDown={busy ? undefined : drag.start(k)}><Icon name="grip" size={18} /></span>}<span className="quest-num">{g.hidden ? "–" : ++n}</span>
              <span className={`min-w-0 flex-1 ${g.hidden ? "opacity-70" : ""}`}><Link className="block break-words font-semibold hover:underline" to={`/teach/activities/${g.id}`}>{g.title}</Link><span className="text-sm text-muted">{g.hidden ? t("Not on the map. Still on the shelf.") : t(g.label)}</span></span>
              <button className="btn btn-ghost btn-icon max-sm:sr-only" disabled={busy || !k} onClick={() => move(k, k - 1)} aria-label={t("Move {title} up", { title: g.title })}><Icon name="up" size={18} /></button>
              <button className="btn btn-ghost btn-icon max-sm:sr-only" disabled={busy || k === st.games.length - 1} onClick={() => move(k, k + 1)} aria-label={t("Move {title} down", { title: g.title })}><Icon name="chevron" size={18} /></button>
              <button className="btn btn-ghost btn-icon" disabled={busy} onClick={() => games((a) => a.map((y) => (y.id === g.id ? { ...y, hidden: !y.hidden } : y)))} aria-label={t(g.hidden ? "Put {title} on the map" : "Take {title} off the map", { title: g.title })} title={t(g.hidden ? "Put {title} on the map" : "Take {title} off the map", { title: g.title })}><Icon name={g.hidden ? "eyeoff" : "eye"} size={18} /></button></li>))}
            <li><span className="quest-num !bg-danger-soft !text-danger-ink"><Icon name="swords" size={15} /></span><span className="min-w-0 flex-1"><b>{t("Boss level")}</b><span className="block text-sm text-muted">{!rule.boss ? t("Turned off for this map.") : st.boss ? t("Upwise mixes questions from the games above. Nothing extra to write.") : t("Appears once this stage has {games} games on the map with {questions} questions between them.", { games: d.needs.minGames, questions: d.needs.minQuestions })}</span></span></li>
          </ol>
      </Window>
      <div className="grid gap-4">
        <Window tour="quest-settings" title={maps.length > 1 ? t("Settings: {name}", { name: mapName(rule) }) : "Map settings"} icon="gear" bar="sky-soft">
          <p className="mb-2 font-semibold" id="pass-label">{t("Score needed to open the next stop")}</p>
          <Tabs tabs={[["40", "40%"], ["60", "60%"]] as [string, string][]} value={String(rule.pass_pct) as any} onChange={(v) => setting({ pass_pct: Number(v) })} />
          <p className="mt-2 text-sm text-muted">{t("Stars: {pass}% for 1, 80% for 2 and 100% for 3.", { pass: rule.pass_pct })}</p>
          {([["boss", "Boss level at the end of each stage"], ["any_order", "Students can play stops in any order"]] as const).map(([k, l]) => <label key={k} className="mt-2 flex min-h-[2.75rem] cursor-pointer items-center gap-3 font-semibold"><input type="checkbox" className="switch" checked={rule[k]} disabled={busy} onChange={(e) => setting({ [k]: e.target.checked })} />{t(l)}</label>)}
          <p className="mt-2 text-sm text-muted">{t("Homework, games with a deadline and games already played are never locked.")}</p>
        </Window>
        <Window tour="quest-people" title="Where everyone is" icon="users" bar="sage-soft">
          {!d.students.length ? <p className="text-sm text-muted">{t("No students in this class yet.")}</p> : <ul className="quest-list !mt-0">{d.students.map((p: any) => { const x = p.stages[st.key]; return (
            <li key={p.id} className="flex-wrap"><span className="min-w-[9rem] flex-1"><b>{p.name}</b><span className="block text-sm text-muted">{!x?.open ? t("Stage not open yet") : x.now ? t("On {title}", { title: x.now.boss ? t("Boss level") : x.now.title }) : x.done ? t("Stage complete") : t("No stops here")}</span></span>
              <Chip tone="butter"><Icon name="star" size={12} />{p.stars}</Chip>
              {x?.locked && <button className="btn btn-soft btn-sm" disabled={busy} onClick={() => unlock(p)} aria-label={t("Open next stop for {name}", { name: p.name })}><Icon name="key" size={14} />{t("Open next stop")}</button>}</li>); })}</ul>}
        </Window>
      </div>
    </div>
    {extras}
  </>);
}

/** Everything in this course that isn't on the class's map yet, to publish in one go. */
function AddGames({ d, onClose }: { d: any; onClose: () => void }) { const t = useT();
  const q = useQuery<any[]>({ queryKey: ["t-activities", "course", d.course_id], queryFn: () => api.get(`/activities?course_id=${d.course_id}`) });
  const here = new Set(d.stages.flatMap((s: any) => s.games.map((g: any) => g.id)));
  const rank = new Map(d.stages.map((s: any, k: number) => [s.key, k])), at = (x: any) => Number(rank.get(x.topic_id) ?? 999);
  const items = (q.data ?? []).filter((x) => !here.has(x.id) && ["draft", "published"].includes(x.status)).sort((a, b) => at(a) - at(b) || a.title.localeCompare(b.title, undefined, { numeric: true }));
  if (!q.data || !items.length) return <Modal open onClose={onClose} title="Add games to the map" footer={<Link className="btn btn-primary" to="/teach/activities">{t("Go to activities")}</Link>}><Query q={q}>{() => <p>{t("Every game in this course is already published to this class. Make a new one in Activities.")}</p>}</Query></Modal>;
  return <PublishMany open choose onClose={onClose} items={items} classId={d.class_id} />;
}

/** Name a map and choose its topics. A topic is on one map at a time; what no map claims stays on the first one. */
function MapForm({ d, m, onClose, onSaved }: { d: any; m: any; onClose: () => void; onSaved: (id: string) => void }) { const t = useT();
  const qc = useQueryClient(), toast = useToast(), [busy, setBusy] = useState(false), [del, setDel] = useState(false), main = m?.id === "main";
  const [name, setName] = useState<string>(m?.name ?? (main ? t("Main map") : "")), [on, setOn] = useState<string[]>(m ? d.stages.filter((s: any) => s.path === m.id).map((s: any) => s.key) : []);
  const url = `/classes/${d.class_id}/quest-map/maps`, title = (s: any) => s.title ?? t("Other games"), other = (s: any) => d.maps.find((x: any) => x.id === s.path && x.id !== m?.id && x.id !== "main");
  const run = async (fn: () => Promise<string>, said: string) => { setBusy(true); try { const id = await fn(); await qc.invalidateQueries({ queryKey: ["quest-map", d.class_id] }); toast.ok(said); onSaved(id); onClose(); } catch (e) { toast.err(e); setBusy(false); } };
  const save = () => run(async () => { const b = { name: name.trim(), topics: main ? [] : on }; if (!m) return (await api.post(url, b)).id; await api.put(`${url}/${m.id}`, b); return m.id; }, "Map saved.");
  if (del) return <Confirm open danger title="Delete this map?" confirmLabel="Delete map" onClose={() => setDel(false)} onConfirm={() => run(async () => { await api.del(`${url}/${m.id}`); return "main"; }, "Map deleted.")}>{t("Its topics go back to the main map. Games, stars and boss wins are kept.")}</Confirm>;
  return (
    <Modal open onClose={onClose} title={m ? "Edit this map" : "New map"} footer={<>{m && !main && <button className="btn btn-ghost mr-auto text-danger" disabled={busy} onClick={() => setDel(true)}>{t("Delete map")}</button>}<button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !name.trim() || (!main && !on.length)} onClick={save}>{t(m ? "Save" : "Create map")}</button></>}>
      <div className="space-y-4">
        <Field label="Map name"><input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
        {main ? <p className="text-muted">{t("Topics that aren't on another map stay on this one.")}</p> : <fieldset><legend className="label">{t("Topics on this map")}</legend>
          <p className="mb-1 text-sm text-muted">{t("Each map has its own score and rules. A topic is on one map at a time.")}</p>
          {d.stages.map((s: any) => <label key={s.key} className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 py-1"><input type="checkbox" checked={on.includes(s.key)} onChange={(e) => setOn(e.target.checked ? [...on, s.key] : on.filter((k) => k !== s.key))} /><span className="min-w-0 flex-1"><span className="block break-words font-semibold">{title(s)}</span><span className="block text-sm text-muted">{t(s.games.length === 1 ? "1 game" : "{n} games", { n: s.games.length })}{other(s) ? ` · ${t("Now on {name}", { name: other(s).name })}` : ""}</span></span></label>)}</fieldset>}
      </div>
    </Modal>
  );
}
