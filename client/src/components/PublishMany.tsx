// Publish several activities in one go, with one alert per student. Used by the quest map and the activity library.
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Chip, Icon, Modal, useToast } from "./ui";
import { useT } from "../lib/i18n";

export interface PublishItem { id: string; title: string; course_id: string; label?: string; status?: string; topic_id?: string | null; topic_title?: string | null; questions?: number }

/** `items` come ticked, unless `choose` is set: then the tutor picks from them. Without `classId` the tutor picks the classes too. */
export function PublishMany({ open, onClose, items, classId, choose, onDone }: { open: boolean; onClose: () => void; items: PublishItem[]; classId?: string; choose?: boolean; onDone?: () => void }) {
  const t = useT(), toast = useToast(), qc = useQueryClient();
  const [on, setOn] = useState<Set<string>>(new Set()), [cls, setCls] = useState<string[]>([]), [tell, setTell] = useState(true), [busy, setBusy] = useState(false);
  const course = items[0]?.course_id, mixed = items.some((x) => x.course_id !== course), ready = (x: PublishItem) => x.questions !== 0 && ["draft", "published"].includes(x.status ?? "draft");
  const classes = useQuery<any[]>({ queryKey: ["classes"], queryFn: () => api.get("/classes"), enabled: open && !classId });
  const mine = (classes.data ?? []).filter((k) => k.course_id === course && !k.archived);
  useEffect(() => { if (open) { setOn(new Set(choose ? [] : items.filter(ready).map((x) => x.id))); setCls(classId ? [classId] : []); setTell(true); } }, [open]);
  useEffect(() => { if (open && !classId && mine.length === 1) setCls([mine[0].id]); }, [open, mine.length]);
  const groups = useMemo(() => { const m = new Map<string, { title: string | null; items: PublishItem[] }>(); for (const x of items) { const k = x.topic_id ?? ""; if (!m.has(k)) m.set(k, { title: x.topic_title ?? null, items: [] }); m.get(k)!.items.push(x); } return [...m.entries()]; }, [items]);
  const flip = (ids: string[], to: boolean) => setOn((s) => { const n = new Set(s); ids.forEach((id) => (to ? n.add(id) : n.delete(id))); return n; });
  const chosen = items.filter((x) => on.has(x.id)), drafts = chosen.filter((x) => x.status === "draft").length;
  const go = async () => {
    setBusy(true);
    try {
      await api.post("/activities/publish", { ids: chosen.map((x) => x.id), classes: cls.map((class_id) => ({ class_id })), notify: tell });
      toast.ok(t(chosen.length === 1 ? "1 activity published." : "{n} activities published.", { n: chosen.length }));
      ["t-activities", "t-activity", "quest-map", "classes"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onDone?.(); onClose();
    } catch (e) { toast.err(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title={choose ? "Add games to the map" : "Publish activities"} footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || mixed || !chosen.length || !cls.length} onClick={go}><Icon name="rocket" size={15} />{chosen.length ? t(chosen.length === 1 ? "Publish 1 activity" : "Publish {n} activities", { n: chosen.length }) : t("Publish")}</button></>}>
      {mixed ? <p>{t("Publish activities from one course at a time.")}</p> : <div className="space-y-4">
        <div className="space-y-3">{groups.map(([key, g]) => { const can = g.items.filter(ready).map((x) => x.id), n = can.filter((id) => on.has(id)).length; return (
          <fieldset key={key}><legend className="w-full"><label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 rounded-lg bg-sunken px-3 font-semibold"><input type="checkbox" checked={n > 0 && n === can.length} disabled={!can.length} ref={(el) => { if (el) el.indeterminate = n > 0 && n < can.length; }} onChange={(e) => flip(can, e.target.checked)} /><span className="min-w-0 flex-1 break-words">{g.title ?? t("Other games")}</span><span className="num text-sm font-normal text-muted">{n}/{g.items.length}</span></label></legend>
            <ul>{g.items.map((x) => <li key={x.id}><label className={`flex min-h-[2.75rem] items-center gap-3 px-3 py-1.5 ${ready(x) ? "cursor-pointer" : "text-muted"}`}><input type="checkbox" checked={on.has(x.id)} disabled={!ready(x)} onChange={(e) => flip([x.id], e.target.checked)} /><span className="min-w-0 flex-1"><span className="block break-words">{x.title}</span><span className="block text-sm text-muted">{[x.label && t(x.label), x.questions === 0 && t("No questions yet")].filter(Boolean).join(" · ")}</span></span>{x.status === "draft" && <Chip>{t("Draft")}</Chip>}</label></li>)}</ul></fieldset>); })}</div>
        {!classId && <fieldset><legend className="label">{t("Publish to classes")}</legend>{classes.data && !mine.length ? <p className="text-muted">{t("You don't teach any classes in this course.")}</p> : mine.map((k) => <label key={k.id} className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 font-semibold"><input type="checkbox" checked={cls.includes(k.id)} onChange={(e) => setCls(e.target.checked ? [...cls, k.id] : cls.filter((id) => id !== k.id))} />{k.name}</label>)}</fieldset>}
        <div><label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 font-semibold"><input type="checkbox" className="switch" checked={tell} onChange={(e) => setTell(e.target.checked)} />{t("Tell students, with one alert for all of them")}</label>
          {drafts > 0 && <p className="text-sm text-muted">{t(drafts === 1 ? "1 of these is a draft. Publishing confirms you've checked it." : "{n} of these are drafts. Publishing confirms you've checked them.", { n: drafts })}</p>}</div>
      </div>}
    </Modal>
  );
}
