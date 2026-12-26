// Every answer key a tutor can see: the same folders as activities, plus where each key is used and which version is current.
import React from "react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate, relTime } from "../../lib/format";
import { Chip, Cols, Confirm, Empty, Icon, Section, StatusChip, useToast, Window } from "../../components/ui";
import { activeFilters, type FilterDef, Folder, foldersOf, type FolderRow, inPlace, LibraryBar, matches, MoveTo, SelectBar, sortRows, Tick, useBulk, useListView, useOpenFolders, usePicked, usePlaces } from "../../components/Library";
import { useT } from "../../lib/i18n";

interface Use { kind: "homework" | "activity"; id: string; title: string; status: string }
export interface KeyRow extends FolderRow { status: string; items: number; flagged: number; total_marks: number; original_name: string | null; archived_at: string | null; uses: Use[]; family: string; version: number; versions: number; current: boolean }
const USES: FilterDef = { key: "use", label: "Used or unused", options: [["used", "In use"], ["unused", "Unused"]] };
const STATUSES: FilterDef = { key: "status", label: "Any status", options: [["review", "Needs confirming"], ["confirmed", "Confirmed"], ["archived", "Archived"]] };

export function KeyLibrary({ all }: { all: KeyRow[] }) { const t = useT(), toast = useToast(), qc = useQueryClient();
  const [view, setView] = useListView("list_keys", { layout: "list", sort: "title" });
  const [search, setSearch] = useState(""), [open, setOpen] = useOpenFolders("keys"), [shown, setShown] = useState<Set<string>>(new Set());
  const [act, setAct] = useState<"move" | "archive" | "group" | null>(null);
  const places = usePlaces(all);
  const defs = [places.class, places.place, USES, STATUSES], on = activeFilters(defs, view), word = search.trim(), narrowed = !!word || Object.values(on).some(Boolean);
  const live = useMemo(() => all.filter((k) => !k.archived_at), [all]);
  const hits = useMemo(() => (on.status === "archived" ? all.filter((k) => k.archived_at) : live).filter((k) =>
    (!on.class || k.class_ids.includes(on.class)) && inPlace(k, on.place) && (!on.use || (on.use === "used") === k.uses.length > 0)
    && (!on.status || on.status === "archived" || (on.status === "confirmed") === (k.status === "confirmed"))
    && (!word || matches(word, k.title, k.original_name, k.course_name, k.topic_title, ...k.uses.map((u) => u.title)))), [all, live, on.class, on.place, on.use, on.status, word]);
  // One row per key: its current version, or the newest one that fits the filters. The other versions sit under it.
  const families = useMemo(() => {
    const m = new Map<string, KeyRow[]>();
    for (const k of hits) m.set(k.family, [...(m.get(k.family) ?? []), k]);
    return new Map([...m].map(([id, vs]) => { vs.sort((a, b) => Number(b.current) - Number(a.current) || b.version - a.version); return [id, vs]; }));
  }, [hits]);
  const heads = useMemo(() => sortRows([...families.values()].map((v) => v[0]), view.sort), [families, view.sort]);
  const listed = useMemo(() => hits.map((k) => k.id), [hits]);
  const { picked, pick, clear } = usePicked(listed);
  const folders = foldersOf(heads), isOpen = (key: string) => !!word || open.has(key), allOpen = folders.every((f) => isOpen(f.key));
  const flip = (s: Set<string>, k: string) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; };
  const chosen = hits.filter((k) => picked.has(k.id)), ids = chosen.map((k) => k.id);
  const bulk = useBulk("/answer-keys", ["answer-keys", "answer-key"], () => { clear(); setAct(null); });
  const group = () => (ids.length < 2 ? toast.err("Choose at least two keys to group.") : setAct("group"));
  const makeCurrent = async (k: KeyRow) => { try { await api.post(`/answer-keys/${k.id}/make-current`); toast.ok(t("“{title}” is now the current version.", { title: k.title })); qc.invalidateQueries({ queryKey: ["answer-keys"] }); } catch (e) { toast.err(e); } };
  return (
    <>
      <Window title="Your answer keys" icon="key" bar="butter-soft" bodyClass="p-3 sm:p-4">
        <LibraryBar searchLabel="Search keys or homework" {...{ search, setSearch, defs, on, view, setView, allOpen }} shown={hits.length} total={on.status === "archived" ? all.length - live.length : live.length} folders={word ? 0 : folders.length} toggleAll={() => setOpen(new Set(allOpen ? [] : folders.map((f) => f.key)))} />
        {!hits.length ? <Empty compact icon="key" title={on.status === "archived" && !word ? "Nothing is archived" : "Nothing matches"}>{t("Try fewer filters or another word.")}</Empty> : folders.map((f) => { const inside = f.rows.flatMap((k: KeyRow) => families.get(k.family)!), check = inside.filter((k) => k.status === "review").length, unused = inside.filter((k) => !k.uses.length).length;
          return (
            <Folder key={f.key} f={f} count={inside.length} open={isOpen(f.key)} onToggle={() => !word && setOpen(flip(open, f.key))} ids={inside.map((k) => k.id)} picked={picked} pick={pick}
              note={<>{check > 0 && <Chip tone="warn">{t("{n} to confirm", { n: check })}</Chip>}{unused > 0 && <Chip>{t("{n} unused", { n: unused })}</Chip>}</>}>
              {(() => { const body = f.rows.map((k: KeyRow) => { const rest = families.get(k.family)!.slice(1), more = narrowed || shown.has(k.family) || rest.some((v) => picked.has(v.id));
                const toggle = rest.length > 0 && !narrowed && <button className="btn-quiet relative z-[1] !px-1.5 !py-0.5 !text-[0.8125rem]" aria-expanded={more} onClick={() => setShown(flip(shown, k.family))}><Icon name="chevron" size={13} className={more ? "" : "-rotate-90"} />{t(rest.length === 1 ? "1 other version" : "{n} other versions", { n: rest.length })}</button>;
                const p = { on: picked, pick, sort: view.sort, makeCurrent };
                return view.layout === "cards" ? <div key={k.id} className="flex h-full flex-col gap-2"><Card k={k} {...p} more={toggle} />{more && rest.map((v) => <Card key={v.id} k={v} {...p} />)}</div>
                  : <li key={k.id}><Line k={k} {...p} more={toggle} />{more && rest.length > 0 && <ul className="lib-older">{rest.map((v) => <li key={v.id}><Line k={v} {...p} /></li>)}</ul>}</li>; });
                return view.layout === "cards" ? <Cols cols={{ xs: 1, sm: 2, xl: 3 }}>{body}</Cols> : <ul className="lib-rows">{body}</ul>; })()}
            </Folder>); })}
        <SelectBar n={ids.length} onClear={clear}>
          {on.status === "archived" ? <button className="btn btn-primary btn-sm" disabled={bulk.busy} onClick={() => bulk.send("restore", { ids }, "{n} restored.")}><Icon name="refresh" size={14} />{t("Restore")}</button> : <>
            <button className="btn btn-soft btn-sm" onClick={() => setAct("move")}><Icon name="folder" size={14} />{t("Move")}</button>
            <button className="btn btn-soft btn-sm" onClick={group}><Icon name="stack" size={14} />{t("Group as versions")}</button>
            <button className="btn btn-soft btn-sm" onClick={() => setAct("archive")}><Icon name="archive" size={14} />{t("Archive")}</button></>}
        </SelectBar>
      </Window>
      {act === "move" && <MoveTo rows={chosen} onClose={() => setAct(null)} noTopic="Same topic as its homework" onMove={(course_id, topic_id) => bulk.send("move", { ids, course_id, topic_id }, "{n} moved.")} />}
      <Confirm open={act === "group"} title={t("Group {n} keys as versions of one key?", { n: ids.length })} confirmLabel="Group as versions" busy={bulk.busy} onClose={() => setAct(null)} onConfirm={() => void bulk.send("group", { ids }, "{n} keys grouped.")}>{t("The version you confirmed last becomes the current one. Homework keeps the version it already uses. You can take a version out again on its own page.")}</Confirm>
      <Confirm open={act === "archive"} title={t(ids.length === 1 ? "Archive 1 key?" : "Archive {n} keys?", { n: ids.length })} confirmLabel="Archive" busy={bulk.busy} onClose={() => setAct(null)} onConfirm={() => void bulk.send("archive", { ids }, "{n} archived.")}>{t("They leave this list, but homework that uses them is still marked as before. You can restore them any time: choose Archived under Any status.")}</Confirm>
      {bulk.report}
    </>
  );
}

type P = { k: KeyRow; on: Set<string>; pick: (ids: string[], on: boolean) => void; more?: React.ReactNode; makeCurrent: (k: KeyRow) => void };
const VersionChip = ({ k }: { k: { version: number; versions?: number; current: boolean } }) => { const t = useT(); return k.current ? <Chip tone="success">{t("Version {n}, current", { n: k.version })}</Chip> : <Chip>{t("Version {n}", { n: k.version })}</Chip>; };
const Uses = ({ k }: { k: KeyRow }) => { const t = useT(); return !k.uses.length ? <Chip tone="peach">{t("Unused")}</Chip> : <span className="min-w-0 text-[0.8125rem] leading-snug"><span className="text-muted">{t("Used by")} </span>{k.uses.slice(0, 2).map((u, i) => <span key={u.id}>{i > 0 && ", "}<Link className="link relative z-[1]" to={u.kind === "homework" ? `/teach/assignments/${u.id}` : `/teach/activities/${u.id}`}>{u.title}</Link>{u.kind === "activity" && <span className="text-muted"> ({t("activity")})</span>}</span>)}{k.uses.length > 2 && <span className="text-muted"> {t("and {n} others", { n: k.uses.length - 2 })}</span>}</span>; };
const Facts = ({ k }: { k: KeyRow }) => { const t = useT(); return <>{t(k.items === 1 ? "1 question" : "{n} questions", { n: k.items })} {t("({n} marks)", { n: k.total_marks })} · {k.original_name ?? t("Typed by hand")}</>; };
const Current = ({ k, makeCurrent }: { k: KeyRow; makeCurrent: (k: KeyRow) => void }) => { const t = useT(); return k.versions > 1 && !k.current && k.status === "confirmed" && !k.archived_at ? <button className="btn-quiet relative z-[1] !px-1.5 !py-0.5 !text-[0.8125rem]" onClick={() => makeCurrent(k)}>{t("Make current")}</button> : null; };

function Line({ k, on, pick, more, sort, makeCurrent }: P & { sort: string }) { const t = useT(), ticked = on.has(k.id);
  return (
    <div className={`lib-row ${ticked ? "is-on" : ""}`}>
      <Tick checked={ticked} onChange={(v) => pick([k.id], v)} label={t("Select {name}", { name: k.title })} />
      <div className="min-w-0 flex-1 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-center md:gap-4">
        <div className="min-w-0"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><Link className="lib-link" to={`/teach/answer-keys/${k.id}`}>{k.title}</Link>{k.versions > 1 && <VersionChip k={k} />}{more}<Current k={k} makeCurrent={makeCurrent} /></div><p className="break-words text-[0.8125rem] leading-snug text-muted"><Facts k={k} /></p></div>
        <div className="max-md:mt-1"><Uses k={k} /></div>
      </div>
      <span className="hidden w-28 text-right text-sm text-muted xl:block">{sort === "used" ? (k.last_used ? t("Used {when}", { when: relTime(k.last_used) }) : t("Never used")) : t("Added {when}", { when: relTime(k.created_at) })}</span>
      <span className="flex shrink-0 justify-end sm:w-36"><StatusChip s={k.status === "processing" ? "reading" : k.status} /></span>
    </div>
  );
}
function Card({ k, on, pick, more, makeCurrent }: P) { const t = useT(), ticked = on.has(k.id);
  return (
    <div className={`lib-card card flex flex-1 flex-col gap-2 p-3 ${ticked ? "is-on" : ""}`}>
      <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><Link className="lib-link" to={`/teach/answer-keys/${k.id}`}>{k.title}</Link><p className="break-words text-xs text-muted"><Facts k={k} /></p></div><Tick checked={ticked} onChange={(v) => pick([k.id], v)} label={t("Select {name}", { name: k.title })} /></div>
      <Uses k={k} />
      <div className="mt-auto flex flex-wrap items-center gap-2"><StatusChip s={k.status === "processing" ? "reading" : k.status} />{k.versions > 1 && <VersionChip k={k} />}{more}<Current k={k} makeCurrent={makeCurrent} /></div>
    </div>
  );
}

/** On a key's own page: its other versions, which one is current, and a way out of the group. */
export function KeyVersions({ k, onDone }: { k: any; onDone: () => void }) { const t = useT(), toast = useToast();
  if ((k.versions?.length ?? 0) < 2) return null;
  const post = async (id: string, path: string, said: string) => { try { await api.post(`/answer-keys/${id}/${path}`); toast.ok(said); onDone(); } catch (e) { toast.err(e); } };
  return (
    <Section title={t("Versions ({n})", { n: k.versions.length })} icon="stack" tone="butter" action={<button className="btn-quiet" onClick={() => post(k.id, "ungroup", "This key now stands on its own.")}>{t("Take this key out")}</button>}>
      <ul className="rows">{[...k.versions].reverse().map((v: any) => (
        <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 !py-2"><VersionChip k={v} />
          <span className="min-w-[10rem] flex-1">{v.id === k.id ? <b>{v.title} <span className="font-normal text-muted">{t("(this page)")}</span></b> : <Link className="link" to={`/teach/answer-keys/${v.id}`}>{v.title}</Link>}</span>
          <span className="text-sm text-muted">{t("Added {when}", { when: fmtDate(v.created_at) })} · {v.used_by ? t(v.used_by === 1 ? "Used by 1 homework" : "Used by {n} homework", { n: v.used_by }) : t("No homework uses it")}</span>
          {v.archived ? <Chip>{t("Archived")}</Chip> : <StatusChip s={v.status} />}
          {!v.current && !v.archived && v.status === "confirmed" && <button className="btn btn-soft btn-sm" onClick={() => post(v.id, "make-current", "Changed the current version.")}>{t("Make current")}</button>}
        </li>))}</ul>
    </Section>
  );
}
