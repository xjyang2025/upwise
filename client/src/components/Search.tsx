// Search everything you can open: pages, classes, work, materials, people. Opens from the top bar or with Ctrl/Cmd + K.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../lib/api";
import { useT } from "../lib/i18n";
import { Icon, IconTile, PxDots } from "./ui";
import { Spot } from "./Scenery";

type Hit = { type: string; id: string; title: string; sub?: string | null; link: string; icon?: string };
const KIND: Record<string, [string, string, string]> = {
  page: ["Pages", "arrow", "sage"], student: ["People", "users", "peach"], person: ["People", "users", "peach"], class: ["Classes", "school", "sky"], course: ["Courses", "book", "sage"],
  assignment: ["Homework", "clipboard", "peach"], material: ["Materials", "folder", "sky"], activity: ["Practice", "gamepad", "lilac"], key: ["Answer keys", "answer", "butter"],
};

export function SearchButton({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  return (
    <button onClick={onOpen} aria-label={t("Search")} aria-keyshortcuts="Control+K"
      className="flex h-10 items-center gap-2.5 rounded-full border border-edge bg-surface px-3 text-sm text-muted transition-colors hover:border-edge-strong md:w-64 xl:w-80">
      <Icon name="search" size={15} /><span className="hidden flex-1 truncate text-left md:block">{t("Search or jump to…")}</span>
      <kbd className="hidden rounded-md bg-sunken px-1.5 py-0.5 font-sans text-xs md:block">{mac ? "⌘ K" : "Ctrl K"}</kbd>
    </button>
  );
}

export function CommandPalette({ open, onClose, pages, role }: { open: boolean; onClose: () => void; pages: { to: string; label: string; icon: string }[]; role: string }) {
  const t = useT(); const nav = useNavigate();
  const [text, setText] = useState(""); const [q, setQ] = useState(""); const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null); const list = useRef<HTMLUListElement>(null);
  useEffect(() => { if (open) { setText(""); setQ(""); setAt(0); const prev = document.activeElement as HTMLElement | null; setTimeout(() => input.current?.focus(), 20); return () => prev?.focus?.(); } }, [open]);
  useEffect(() => { const h = window.setTimeout(() => setQ(text.trim()), 180); return () => window.clearTimeout(h); }, [text]);
  const res = useQuery({ queryKey: ["search", role, q], queryFn: () => api.get<Hit[]>(`/search${qs({ q })}`), enabled: open && q.length >= 2, staleTime: 20_000 });
  const hits = useMemo<Hit[]>(() => {
    const k = text.trim().toLowerCase();
    const p = pages.filter((x) => !k || x.label.toLowerCase().includes(k) || t(x.label).toLowerCase().includes(k)).slice(0, k ? 5 : 30).map((x) => ({ type: "page", id: x.to, title: t(x.label), link: x.to, icon: x.icon }));
    return [...p, ...(k.length >= 2 && q ? res.data ?? [] : [])];
  }, [text, q, res.data, pages, t]);
  useEffect(() => setAt(0), [text, res.data]);
  useEffect(() => { list.current?.querySelector(`[data-i="${at}"]`)?.scrollIntoView({ block: "nearest" }); }, [at]);
  if (!open) return null;
  const go = (h?: Hit) => { if (!h) return; onClose(); nav(h.link); };
  const waiting = text.trim().length >= 2 && (q !== text.trim() || res.isFetching);
  let last = "";
  return createPortal(
    <div className="fade-in fixed inset-0 z-50 flex items-start justify-center bg-plum/45 p-3 pt-[max(1rem,10vh)]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={t("Search")} className="px-card pop-in flex max-h-[76vh] w-full max-w-xl flex-col overflow-hidden"
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          else if (e.key === "ArrowDown") { e.preventDefault(); setAt((n) => Math.min(hits.length - 1, n + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((n) => Math.max(0, n - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); go(hits[at]); }
          else if (e.key === "Tab") e.preventDefault();
        }}>
        <div className="flex items-center gap-3 border-b border-line px-5">
          <span className="text-muted"><Icon name="search" size={18} /></span>
          <input ref={input} role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={hits[at] ? `sr-${at}` : undefined} aria-label={t("Search")}
            className="h-14 flex-1 bg-transparent text-lg outline-none placeholder:text-faint" placeholder={t(role === "student" ? "Homework, materials, courses…" : "Students, classes, homework, materials…")} value={text} onChange={(e) => setText(e.target.value)} />
          {waiting ? <PxDots /> : <kbd className="rounded-md bg-sunken px-1.5 py-0.5 font-sans text-xs text-muted">Esc</kbd>}
        </div>
        <ul ref={list} id="search-results" role="listbox" className="overflow-y-auto p-2">
          {hits.map((h, i) => {
            const [group, icon, tone] = KIND[h.type] ?? KIND.page;
            const head = group !== last; last = group;
            return (
              <React.Fragment key={h.type + h.id}>
                {head && <li role="presentation" className="px-3 pb-1 pt-2.5 text-[0.8125rem] font-semibold text-muted">{t(group)}</li>}
                <li id={`sr-${i}`} data-i={i} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => go(h)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ${i === at ? "bg-primary-soft" : ""}`}>
                  <IconTile name={h.icon ?? icon} tone={tone} size={32} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{h.title}</span>{h.sub && <span className="block truncate text-xs text-muted">{h.sub}</span>}</span>
                  {i === at && <span className="text-primary-ink"><Icon name="arrow" size={15} /></span>}
                </li>
              </React.Fragment>);
          })}
          {!hits.length && !waiting && <li className="flex flex-col items-center px-4 py-8 text-center"><Spot name="search" size={120} /><p className="mt-1 font-display font-extrabold">{t("Nothing matches “{q}”", { q: text })}</p><p className="text-sm text-muted">{t("Try a shorter word, or part of a title or name.")}</p></li>}
        </ul>
      </div>
    </div>, document.body);
}
