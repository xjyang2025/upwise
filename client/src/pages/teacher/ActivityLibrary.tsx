// Every activity a tutor can see, in folders by course and topic. The page around it is in Activities.tsx.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { relTime } from "../../lib/format";
import { Chip, Cols, Confirm, Empty, Icon, Query, StatusChip, useToast, Window } from "../../components/ui";
import { activeFilters, type FilterDef, Folder, foldersOf, type FolderRow, inPlace, LibraryBar, matches, MoveTo, SelectBar, sortRows, Tick, useBulk, useListView, useOpenFolders, usePicked, usePlaces } from "../../components/Library";
import { PublishMany } from "../../components/PublishMany";
import { useT } from "../../lib/i18n";
import { TYPE_ICON } from "./Activities";

interface Row extends FolderRow { type: string; label: string; video: boolean; status: string; difficulty: string; generated_by: string | null; error: string | null; players: number; questions: number; guessable: boolean; course_id: string }
const QUIZ = ["practice", "mcq", "truefalse", "fill", "short"];
const groupOf = (x: Row) => (x.video ? "video" : QUIZ.includes(x.type) ? "quiz" : "game");
const TYPES: FilterDef = { key: "type", label: "All types", options: [["video", "Video"], ["quiz", "Quiz"], ["game", "Game"]] };
const CHECK: FilterDef = { key: "check", label: "Any questions", options: [["guess", "Easy to guess"]] };
const STATUSES: FilterDef = { key: "status", label: "Any status", options: [["draft", "Drafts"], ["published", "Published"], ["failed", "Couldn't create"], ["archived", "Archived"]] };

export function ActivityLibrary({ onNew }: { onNew: () => void }) { const t = useT();
  const q = useQuery<Row[]>({ queryKey: ["t-activities", "all"], queryFn: () => api.get("/activities?all=1"), refetchInterval: (qq) => ((qq.state.data as any[])?.some((x) => x.status === "generating") ? 3000 : false) });
  return <Query q={q}>{(all: Row[]) => !all.length ? <Empty title="No activities here" action={<button className="btn btn-primary" onClick={onNew}>{t("New activity")}</button>}>{t("Write your own questions (multiple choice, fill in the blanks and more), or let Upwise build them from a material you upload.")}</Empty> : <Library all={all} />}</Query>;
}

function Library({ all }: { all: Row[] }) { const t = useT(), toast = useToast();
  const [view, setView] = useListView("list_activities", { layout: "list", sort: "title" });
  const [search, setSearch] = useState(""), [open, setOpen] = useOpenFolders("activities");
  const [act, setAct] = useState<"publish" | "move" | "archive" | null>(null);
  const places = usePlaces(all);
  const guess = useMemo(() => all.filter((x) => x.guessable && x.status !== "archived").length, [all]);
  const defs = [places.class, places.place, TYPES, STATUSES, ...(guess ? [CHECK] : [])], on = activeFilters(defs, view), word = search.trim();
  const live = useMemo(() => all.filter((x) => x.status !== "archived"), [all]);
  const rows = useMemo(() => sortRows((on.status === "archived" ? all : live).filter((x) =>
    (!on.class || x.class_ids.includes(on.class)) && inPlace(x, on.place) && (!on.type || groupOf(x) === on.type)
    && (!on.check || x.guessable) && (!on.status || x.status === on.status || (on.status === "draft" && x.status === "generating"))
    && (!word || matches(word, x.title, x.course_name, x.topic_title, t(x.label)))), view.sort), [all, live, on.class, on.place, on.type, on.status, on.check, word, view.sort, t]);
  const listed = useMemo(() => rows.map((x) => x.id), [rows]);
  const { picked, pick, clear } = usePicked(listed);
  const folders = foldersOf(rows), isOpen = (key: string) => !!word || open.has(key), allOpen = folders.every((f) => isOpen(f.key));
  const toggle = (key: string) => { const n = new Set(open); n.has(key) ? n.delete(key) : n.add(key); setOpen(n); };
  const chosen = folders.flatMap((f) => f.rows).filter((x) => picked.has(x.id)), ids = chosen.map((x) => x.id);
  const bulk = useBulk("/activities", ["t-activities", "t-activity", "quest-map"], () => { clear(); setAct(null); });
  const publish = () => (new Set(chosen.map((x) => x.course_id)).size > 1 ? toast.err("Publish activities from one course at a time.") : setAct("publish"));
  return (
    <>
      <Window title="Activity library" icon="puzzle" bar="lilac-soft" bodyClass="p-3 sm:p-4">
        <LibraryBar searchLabel="Search activities" {...{ search, setSearch, defs, on, view, setView, allOpen }} shown={rows.length} total={on.status === "archived" ? all.length - live.length : live.length} folders={word ? 0 : folders.length} toggleAll={() => setOpen(new Set(allOpen ? [] : folders.map((f) => f.key)))} />
        {guess > 0 && !on.check && <p className="mb-3 flex flex-wrap items-center gap-2 pxc bg-warn-soft p-3 text-sm"><Icon name="alert" size={16} /><span className="min-w-[14rem] flex-1">{t(guess === 1 ? "1 activity can be passed by always picking the longest option." : "{n} activities can be passed by always picking the longest option.", { n: guess })}</span><button className="btn btn-soft btn-sm" onClick={() => { setSearch(""); setView({ class: "", place: "", type: "", status: "", check: "guess" }); setOpen(new Set(foldersOf(all.filter((x) => x.guessable && x.status !== "archived")).map((f) => f.key))); }}>{t("Show them")}</button></p>}
        {!rows.length ? <Empty compact title={on.status === "archived" && !word ? "Nothing is archived" : "Nothing matches"}>{t("Try fewer filters or another word.")}</Empty> : folders.map((f) => { const drafts = f.rows.filter((x) => x.status === "draft").length, busy = f.rows.filter((x) => x.status === "generating").length, failed = f.rows.filter((x) => x.status === "failed").length;
          return (
            <Folder key={f.key} f={f} count={f.rows.length} open={isOpen(f.key)} onToggle={() => !word && toggle(f.key)} ids={f.rows.map((x) => x.id)} picked={picked} pick={pick}
              note={<>{busy > 0 && <Chip tone="info">{t("Generating…")}</Chip>}{failed > 0 && <Chip tone="danger">{t("{n} failed", { n: failed })}</Chip>}{drafts > 0 && <Chip>{t(drafts === 1 ? "1 draft" : "{n} drafts", { n: drafts })}</Chip>}</>}>
              {view.layout === "cards" ? <Cols cols={{ xs: 1, sm: 2, xl: 3, xxl: 4 }}>{f.rows.map((x) => <Card key={x.id} x={x} on={picked.has(x.id)} pick={pick} />)}</Cols>
                : <ul className="lib-rows">{f.rows.map((x) => <Line key={x.id} x={x} on={picked.has(x.id)} pick={pick} sort={view.sort} />)}</ul>}
            </Folder>); })}
        <SelectBar n={ids.length} onClear={clear}>
          {on.status === "archived" ? <button className="btn btn-primary btn-sm" disabled={bulk.busy} onClick={() => bulk.send("restore", { ids }, "{n} restored.")}><Icon name="refresh" size={14} />{t("Restore")}</button> : <>
            <button className="btn btn-primary btn-sm" onClick={publish}><Icon name="rocket" size={14} />{t("Publish")}</button>
            <button className="btn btn-soft btn-sm" onClick={() => setAct("move")}><Icon name="folder" size={14} />{t("Move")}</button>
            <button className="btn btn-soft btn-sm" onClick={() => setAct("archive")}><Icon name="archive" size={14} />{t("Archive")}</button></>}
        </SelectBar>
      </Window>
      <PublishMany open={act === "publish"} onClose={() => setAct(null)} items={chosen} onDone={clear} />
      {act === "move" && <MoveTo rows={chosen} onClose={() => setAct(null)} onMove={(course_id, topic_id) => bulk.send("move", { ids, course_id, topic_id }, "{n} moved.")} hint="A topic is a stage on the quest map, so published activities move to that stage. Scores are kept." />}
      <Confirm open={act === "archive"} title={t(ids.length === 1 ? "Archive 1 activity?" : "Archive {n} activities?", { n: ids.length })} confirmLabel="Archive" busy={bulk.busy} onClose={() => setAct(null)} onConfirm={() => void bulk.send("archive", { ids }, "{n} archived.")}>{t("Students stop seeing them. Scores are kept, and you can restore them any time: choose Archived under Any status.")}</Confirm>
      {bulk.report}
    </>
  );
}

type P = { x: Row; on: boolean; pick: (ids: string[], on: boolean) => void };
const Status = ({ x }: { x: Row }) => { const t = useT(); return x.status === "generating" ? <Chip tone="info">{t("Generating…")}</Chip> : x.status === "failed" ? <Chip tone="danger">{t("Couldn't create")}</Chip> : <StatusChip s={x.status} />; };
const Tile = ({ x }: { x: Row }) => <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-ink"><Icon name={x.video ? "video" : TYPE_ICON[x.type] ?? "sparkle"} size={16} /></span>;

function Line({ x, on, pick, sort }: P & { sort: string }) { const t = useT();
  return (
    <li className={`lib-row ${on ? "is-on" : ""}`}>
      <Tick checked={on} onChange={(v) => pick([x.id], v)} label={t("Select {name}", { name: x.title })} />
      <Tile x={x} />
      <div className="min-w-0 flex-1"><Link className="lib-link" to={`/teach/activities/${x.id}`}>{x.title}</Link><p className="text-[0.8125rem] leading-snug text-muted">{t(x.label)}{x.questions > 0 && ` · ${t(x.questions === 1 ? "1 question" : "{n} questions", { n: x.questions })}`}{x.status === "failed" && x.error ? ` · ${x.error}` : ""}{x.guessable && <> · <span className="font-semibold text-warn-ink">{t("Easy to guess")}</span></>}</p></div>
      <span className="hidden w-24 text-right text-sm text-muted md:block">{x.status === "published" && t("{n} played", { n: x.players })}</span>
      <span className="hidden w-32 text-right text-sm text-muted lg:block">{sort === "used" ? (x.last_used ? t("Used {when}", { when: relTime(x.last_used) }) : t("Never used")) : t("Added {when}", { when: relTime(x.created_at) })}</span>
      <span className="flex shrink-0 justify-end sm:w-28"><Status x={x} /></span>
    </li>
  );
}
function Card({ x, on, pick }: P) { const t = useT();
  return (
    <div className={`lib-card card flex h-full flex-col gap-2 p-3 ${on ? "is-on" : ""}`}>
      <div className="flex items-start gap-2"><Tile x={x} /><div className="min-w-0 flex-1"><Link className="lib-link" to={`/teach/activities/${x.id}`}>{x.title}</Link><p className="text-xs text-muted">{t(x.label)}{x.questions > 0 && ` · ${t(x.questions === 1 ? "1 question" : "{n} questions", { n: x.questions })}`}</p></div><Tick checked={on} onChange={(v) => pick([x.id], v)} label={t("Select {name}", { name: x.title })} /></div>
      <div className="mt-auto flex flex-wrap items-center gap-2 text-xs"><Status x={x} /><Chip>{t(x.difficulty)}</Chip>{x.guessable && <Chip tone="warn">{t("Easy to guess")}</Chip>}{x.generated_by && <span className="text-muted">{t(x.generated_by === "ai" ? "AI-assisted" : x.generated_by === "manual" ? "Written by you" : "Built from text")}</span>}{x.status === "published" && <span className="ml-auto font-semibold">{t("{n} played", { n: x.players })}</span>}</div>
      {x.status === "failed" && <p className="text-xs text-danger">{x.error}</p>}
    </div>
  );
}
