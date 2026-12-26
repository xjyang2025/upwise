// The shared layout of long tutor lists (activities, answer keys): folders by course and topic that start closed,
// search, filters and sorting that are remembered, a compact list or cards, and acting on several rows at once.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { currentLang, useT } from "../lib/i18n";
import { COLOUR_BG, Field, Icon, Modal, SearchBox, useToast } from "./ui";

export interface FolderRow { id: string; title: string; course_id: string | null; course_name: string | null; colour?: string | null; topic_id: string | null; topic_title: string | null; topic_position?: number | null; class_ids: string[]; created_at: string; last_used?: string | null }
export interface FolderOf<T> { key: string; course: string | null; topic: string | null; colour?: string | null; rows: T[] }
type View = Record<string, string>;

/** Filters, sorting and layout, saved to the tutor's account so they are the same next time and on any device. */
export function useListView(key: "list_activities" | "list_keys", start: View) {
  const { user } = useAuth(), qc = useQueryClient();
  const [view, setLocal] = useState<View>(() => ({ ...start, ...((user?.prefs as any)?.[key] ?? {}) }));
  const set = (patch: View) => {
    const next = { ...view, ...patch };
    setLocal(next);
    qc.setQueryData(["me"], (u: any) => (u ? { ...u, prefs: { ...u.prefs, [key]: next } } : u));
    api.patch("/auth/prefs", { [key]: next }).catch(() => { /* offline: it still holds on this page */ });
  };
  return [view, set] as const;
}
/** Which folders are open, kept until the tab closes, so coming back from an item finds the list as it was left. */
export function useOpenFolders(key: string) {
  const at = `upwise.folders.${key}`;
  const [open, setOpen] = useState<Set<string>>(() => { try { return new Set(JSON.parse(sessionStorage.getItem(at) ?? "[]")); } catch { return new Set(); } });
  const set = (next: Set<string>) => { setOpen(next); try { sessionStorage.setItem(at, JSON.stringify([...next])); } catch { /* storage blocked */ } };
  return [open, set] as const;
}
/** Numbers in titles count as numbers: Mouk 2 comes before Mouk 10. */
export function sortRows<T extends FolderRow>(rows: T[], by: string): T[] {
  const c = new Intl.Collator(currentLang() === "zh" ? "zh-Hans" : "en", { numeric: true, sensitivity: "base" });
  const title = (a: T, b: T) => c.compare(a.title, b.title) || a.created_at.localeCompare(b.created_at);
  const late = (f: (x: T) => string) => (a: T, b: T) => f(b).localeCompare(f(a)) || title(a, b);
  return [...rows].sort(by === "new" ? late((x) => x.created_at) : by === "used" ? late((x) => x.last_used ?? "") : title);
}
export function foldersOf<T extends FolderRow>(rows: T[]): FolderOf<T>[] {
  const m = new Map<string, FolderOf<T> & { at: number }>();
  for (const x of rows) {
    const key = `${x.course_id ?? ""}/${x.topic_id ?? ""}`;
    if (!m.has(key)) m.set(key, { key, course: x.course_name, topic: x.topic_title, colour: x.colour, rows: [], at: x.topic_id ? Number(x.topic_position ?? 0) : Infinity });
    m.get(key)!.rows.push(x);
  }
  const name = (f: FolderOf<T>) => f.course ?? "\uffff";
  return [...m.values()].sort((a, b) => name(a).localeCompare(name(b), undefined, { numeric: true }) || (a.at === b.at ? (a.topic ?? "").localeCompare(b.topic ?? "", undefined, { numeric: true }) : a.at - b.at));
}
/** The "place" filter: "c:course" is a whole course, "t:topic" one topic, "n:course" what has no topic yet. */
export const inPlace = (x: FolderRow, v: string) => !v || (v[0] === "c" ? x.course_id === v.slice(2) : v[0] === "t" ? x.topic_id === v.slice(2) : x.course_id === v.slice(2) && !x.topic_id);
/** Every word typed has to be somewhere in the row. */
export const matches = (q: string, ...text: (string | null | undefined)[]) => { const hay = text.join(" ").toLowerCase(); return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w)); };

type Option = [string, string];
export interface FilterDef { key: string; label: string; options?: Option[]; groups?: { label: string; options: Option[] }[] }
/** Class and place choices, taken from the rows so nothing on offer is empty. */
export function usePlaces(rows: FolderRow[]) {
  const t = useT(), classes = useQuery<any[]>({ queryKey: ["classes"], queryFn: () => api.get("/classes") });
  return useMemo(() => {
    const used = new Set(rows.flatMap((x) => x.class_ids));
    const courses = new Map<string, FolderOf<FolderRow>[]>();
    for (const f of foldersOf(rows)) { const id = f.rows[0].course_id; if (id) courses.set(id, [...(courses.get(id) ?? []), f]); }
    return {
      ready: !!classes.data,
      class: { key: "class", label: "All classes", options: (classes.data ?? []).filter((k) => used.has(k.id)).map((k): Option => [k.id, k.name]) } as FilterDef,
      place: { key: "place", label: "All topics", groups: [...courses].map(([id, fs]) => ({ label: fs[0].course ?? "", options: [[`c:${id}`, t("All of {course}", { course: fs[0].course ?? "" })] as Option, ...fs.map((f): Option => [f.topic ? `t:${f.rows[0].topic_id}` : `n:${id}`, f.topic ?? t("No topic")])] })) } as FilterDef,
    };
  }, [rows, classes.data, t]);
}
const valid = (d: FilterDef, v: string) => [...(d.options ?? []), ...(d.groups ?? []).flatMap((g) => g.options)].some(([k]) => k === v);
/** Remembered choices that still exist. A class deleted since must not leave the list looking empty. */
export const activeFilters = (defs: FilterDef[], view: View) => Object.fromEntries(defs.map((d) => [d.key, view[d.key] && valid(d, view[d.key]) ? view[d.key] : ""]));

const SORTS: Option[] = [["title", "Title or number"], ["new", "Newest first"], ["used", "Last used first"]];
export function LibraryBar({ search, setSearch, defs, on, view, setView, shown, total, folders, allOpen, toggleAll, searchLabel }: { search: string; setSearch: (s: string) => void; defs: FilterDef[]; on: Record<string, string>; view: View; setView: (v: View) => void; shown: number; total: number; folders: number; allOpen: boolean; toggleAll: () => void; searchLabel: string }) {
  const t = useT(), [more, setMore] = useState(false);
  const n = Object.values(on).filter(Boolean).length;
  const clear = () => { setSearch(""); setView(Object.fromEntries(defs.map((d) => [d.key, ""]))); };
  const text = (d: FilterDef, l: string) => (d.key === "class" || d.key === "place" ? l : t(l)); // names stay as the tutor wrote them
  return (
    <div className="lib-bar">
      <div className="flex flex-wrap gap-2">
        <SearchBox className="min-w-0 flex-1 max-sm:!basis-full sm:!w-auto" value={search} onChange={setSearch} label={searchLabel} placeholder={searchLabel} />
        <button className={`btn btn-soft shrink-0 !px-3 md:!hidden ${n ? "!border-primary !text-primary-ink" : ""}`} aria-expanded={more} onClick={() => setMore(!more)}><Icon name="chevron" size={14} className={more ? "rotate-180" : ""} />{n ? t("Filters ({n})", { n }) : t("Filters")}</button>
        <div role="group" aria-label={t("Layout")} className="ml-auto flex shrink-0 rounded-xl bg-plum/[.07] p-1">{([["list", "list", "Compact list"], ["cards", "grid", "Cards"]] as const).map(([k, icon, label]) => (
          <button key={k} aria-pressed={view.layout === k} aria-label={t(label)} title={t(label)} onClick={() => setView({ layout: k })} className={`grid min-h-[2.25rem] w-9 place-items-center rounded-lg ${view.layout === k ? "bg-surface text-primary-ink shadow-soft" : "text-muted hover:text-ink"}`}><Icon name={icon} size={16} /></button>))}</div>
      </div>
      <div className={`lib-filters ${more ? "" : "max-md:!hidden"}`}>
        {defs.map((d) => (
          <select key={d.key} className={`input ${on[d.key] ? "is-set" : ""}`} aria-label={t(d.label)} value={on[d.key]} onChange={(e) => setView({ [d.key]: e.target.value })}>
            <option value="">{t(d.label)}</option>
            {d.options?.map(([k, l]) => <option key={k} value={k}>{text(d, l)}</option>)}
            {d.groups?.map((g) => <optgroup key={g.label} label={g.label}>{g.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>)}
          </select>))}
        <select className="input" aria-label={t("Sort by")} value={SORTS.some(([k]) => k === view.sort) ? view.sort : "title"} onChange={(e) => setView({ sort: e.target.value })}>{SORTS.map(([k, l]) => <option key={k} value={k}>{t("Sort: {by}", { by: t(l) })}</option>)}</select>
      </div>
      <div className="flex min-h-[2rem] flex-wrap items-center gap-x-3 text-sm text-muted">
        <span role="status">{shown === total ? t("{n} in total", { n: total }) : t("Showing {n} of {total}", { n: shown, total })}</span>
        {(n > 0 || search) && <button className="btn-quiet" onClick={clear}><Icon name="close" size={13} />{t("Clear filters")}</button>}
        {folders > 1 && <button className="btn-quiet ml-auto" onClick={toggleAll}>{allOpen ? t("Close all folders") : t("Open all folders")}</button>}
      </div>
    </div>
  );
}

const Tick = ({ checked, some, onChange, label }: { checked: boolean; some?: boolean; onChange: (on: boolean) => void; label: string }) => {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = !!some && !checked; }, [some, checked]);
  return <label className="lib-tick"><input ref={ref} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} /></label>;
};
export { Tick };

export function Folder({ f, count, open, onToggle, ids, picked, pick, note, children }: { f: FolderOf<any>; count: number; open: boolean; onToggle: () => void; ids: string[]; picked: Set<string>; pick: (ids: string[], on: boolean) => void; note?: React.ReactNode; children: React.ReactNode }) {
  const t = useT(), n = ids.filter((id) => picked.has(id)).length;
  const course = f.course ?? t("No course"), topic = f.topic ?? t("No topic");
  return (
    <section className={`lib-folder ${open ? "is-open" : ""}`}>
      <div className="flex items-center">
        <Tick checked={n > 0 && n === ids.length} some={n > 0} onChange={(on) => pick(ids, on)} label={t("Select all in {name}", { name: `${course} › ${topic}` })} />
        <h3 className="min-w-0 flex-1"><button className="lib-head" aria-expanded={open} onClick={onToggle}>
          <Icon name="chevron" size={16} className={`shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} />
          <i className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOUR_BG[f.colour ?? ""] ?? "bg-faint"}`} aria-hidden="true" />
          <span className="min-w-0 break-words"><span className="text-muted">{course} › </span><b>{topic}</b> <span className="num whitespace-nowrap font-normal text-muted">({count})</span></span>
          {note && <span className="ml-auto flex shrink-0 gap-1.5 max-sm:hidden">{note}</span>}
        </button></h3>
      </div>
      {open && <div className="lib-body">{children}</div>}
    </section>
  );
}

/** Actions for the ticked rows. Stays in view at the bottom while the list scrolls. */
export function SelectBar({ n, onClear, children }: { n: number; onClear: () => void; children: React.ReactNode }) {
  const t = useT();
  if (!n) return null;
  return <div className="lib-select" role="region" aria-label={t("Selected")}><b className="whitespace-nowrap px-1">{t("{n} selected", { n })}</b><div className="flex min-w-0 flex-1 flex-wrap gap-1.5">{children}</div><button className="btn btn-ghost btn-sm btn-icon" onClick={onClear} aria-label={t("Clear selection")}><Icon name="close" size={14} /></button></div>;
}

export interface BulkResult { done: number; skipped: { id: string; title: string; reason: string }[] }
/** Sends a bulk change, says what happened, and lists anything that was left as it was. */
export function useBulk(base: string, keys: string[], after: () => void) {
  const t = useT(), toast = useToast(), qc = useQueryClient();
  const [left, setLeft] = useState<BulkResult | null>(null), [busy, setBusy] = useState(false);
  const send = async (path: string, body: object, said: string) => {
    setBusy(true);
    try {
      const r: BulkResult = await api.post(`${base}/bulk/${path}`, body);
      if (r.done) toast.ok(t(said, { n: r.done }));
      if (r.skipped.length) setLeft(r);
      keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      after(); return true;
    } catch (e) { toast.err(e); return false; } finally { setBusy(false); }
  };
  const report = <Modal open={!!left} onClose={() => setLeft(null)} title="Some were left as they were" footer={<button className="btn btn-primary" onClick={() => setLeft(null)}>{t("OK")}</button>}><ul className="rows">{left?.skipped.map((s) => <li key={s.id} className="!py-2"><b className="break-words">{s.title}</b><span className="block text-sm text-muted">{t(s.reason)}</span></li>)}</ul></Modal>;
  return { send, busy, report };
}

/** Pick a course and topic to move rows to. A new topic can be made on the spot. */
export function MoveTo({ rows, onClose, onMove, hint, noTopic = "No topic" }: { rows: FolderRow[]; onClose: () => void; onMove: (course_id: string, topic_id: string | null) => Promise<unknown>; hint?: string; noTopic?: string }) {
  const t = useT(), toast = useToast(), qc = useQueryClient();
  const courses = useQuery<any[]>({ queryKey: ["courses"], queryFn: () => api.get("/courses") });
  const [course, setCourse] = useState(rows[0]?.course_id ?? ""), [topic, setTopic] = useState("?"), [name, setName] = useState(""), [busy, setBusy] = useState(false);
  const topics: any[] = courses.data?.find((c) => c.id === course)?.topics ?? [];
  const go = async () => {
    setBusy(true);
    try {
      let to: string | null = topic === "none" ? null : topic;
      if (topic === "new") { to = (await api.post(`/courses/${course}/topics`, { title: name.trim() })).id; await qc.invalidateQueries({ queryKey: ["courses"] }); setTopic(to!); }
      await onMove(course, to);
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={t(rows.length === 1 ? "Move 1 item" : "Move {n} items", { n: rows.length })} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || !course || topic === "?" || (topic === "new" && !name.trim())} onClick={go}>{t("Move")}</button></>}>
      <div className="space-y-3">
        <Field label="Course"><select className="input" value={course} onChange={(e) => { setCourse(e.target.value); setTopic("?"); }}><option value="">{t("Choose…")}</option>{(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Topic"><select className="input" value={topic} disabled={!course} onChange={(e) => setTopic(e.target.value)}><option value="?">{t("Choose…")}</option>{topics.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}<option value="none">{t(noTopic)}</option><option value="new">{t("New topic…")}</option></select></Field>
        {topic === "new" && <Field label="Name of the new topic"><input className="input" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        {hint && <p className="text-sm text-muted">{t(hint)}</p>}
      </div>
    </Modal>
  );
}

/** Ticked rows. Only rows still on the list count, so a filter never leaves something ticked out of sight. */
export function usePicked(listed: string[]) {
  const [raw, setRaw] = useState<Set<string>>(new Set());
  const picked = useMemo(() => { const ok = new Set(listed); return new Set([...raw].filter((id) => ok.has(id))); }, [raw, listed]);
  const pick = (ids: string[], on: boolean) => setRaw(() => { const n = new Set(picked); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  return { picked, pick, clear: () => setRaw(new Set()) };
}
