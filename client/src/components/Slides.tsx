// The slides that belong to a lesson: the list people open, and the rows a tutor edits.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useT } from "../lib/i18n";
import { cleanSlides, MAX_SLIDES, pullLinks, slideName, type Slide } from "../lib/slides";
import { Icon, Modal, Section, useToast } from "./ui";
import { linkProblem } from "./Schedule";

export function SlideLinks({ slides }: { slides: Slide[] }) { const t = useT();
  return <ul className="space-y-2">{slides.map((s, i) => <li key={i}>
    <a className="btn btn-soft w-full !justify-start text-left" href={s.url} target="_blank" rel="noopener noreferrer" title={s.url}><Icon name="screen" size={15} /><span className="min-w-0 truncate">{slideName(s)}</span><span className="sr-only">{t("(opens in a new tab)")}</span></a></li>)}</ul>;
}

const rowProblem = (s: Slide) => (s.title.trim() && !s.url.trim() ? "Add the link, or remove this row." : linkProblem(s.url));
export const slidesProblem = (rows: Slide[]) => rows.some((s) => !!rowProblem(s));

/** Rows of name and link. Offers to bring over links that were typed into the objectives; nothing changes until the form is saved. */
export function SlideFields({ slides, objectives, onChange }: { slides: Slide[]; objectives: string; onChange: (p: { slides: Slide[]; objectives?: string }) => void }) { const t = useT();
  const set = (i: number, p: Partial<Slide>) => onChange({ slides: slides.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const found = pullLinks(objectives), used = cleanSlides(slides);
  const fresh = found.slides.filter((f) => !used.some((s) => s.url === f.url)), fits = used.length + fresh.length <= MAX_SLIDES;
  return (
    <fieldset className="min-w-0"><legend className="label">{t("Slides")}</legend>
      <p className="mb-2 text-xs text-muted">{t("Google Slides, Canva, PowerPoint or any other link. Students can open them from the lesson.")}</p>
      {slides.length > 0 && <ul className="mb-2 space-y-2">{slides.map((s, i) => { const problem = rowProblem(s); return (
        <li key={i} className="rounded-xl bg-sunken p-2.5"><div className="flex items-start gap-2">
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
            <input className="input" aria-label={t("Name of slides {n} (optional)", { n: i + 1 })} placeholder={t("Name (optional)")} maxLength={120} value={s.title} onChange={(e) => set(i, { title: e.target.value })} />
            <input className="input" type="url" inputMode="url" aria-label={t("Link to slides {n}", { n: i + 1 })} aria-invalid={!!problem} placeholder={t("https://")} maxLength={2000} value={s.url} onChange={(e) => set(i, { url: e.target.value })} />
          </div>
          <button type="button" className="btn btn-ghost btn-sm shrink-0" aria-label={t("Remove slides {n}", { n: i + 1 })} onClick={() => onChange({ slides: slides.filter((_, j) => j !== i) })}><Icon name="close" size={14} /></button></div>
          {problem && <p className="mt-1 text-xs font-semibold text-danger-ink">{t(problem)}</p>}</li>); })}</ul>}
      {slides.length < MAX_SLIDES && <button type="button" className="btn btn-soft btn-sm" onClick={() => onChange({ slides: [...slides, { title: "", url: "" }] })}><Icon name="plus" size={13} />{t("Add slides")}</button>}
      {found.slides.length > 0 && fits && <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-info-soft p-3 text-sm"><span className="min-w-[10rem] flex-1">{t(found.slides.length === 1 ? "There's a link in the objectives." : "There are {n} links in the objectives.", { n: found.slides.length })}</span>
        <button type="button" className="btn btn-soft btn-sm" onClick={() => onChange({ slides: [...used, ...fresh], objectives: found.rest })}>{t("Move to slides")}</button></div>}
    </fieldset>
  );
}

/** The Slides card on a lesson's page. */
export function SlidesCard({ l }: { l: any }) { const t = useT();
  const [edit, setEdit] = useState(false);
  const waiting = l.can_manage && !l.slides.length && pullLinks(l.objectives ?? "").slides.length > 0;
  return <Section icon="screen" tone="lilac" title="Slides" action={l.can_manage && <button className="btn btn-soft btn-sm" onClick={() => setEdit(true)}><Icon name={l.slides.length ? "edit" : "plus"} size={12} />{t(l.slides.length ? "Edit slides" : "Add slides")}</button>}>
    {l.slides.length ? <SlideLinks slides={l.slides} /> : <p className="text-sm text-muted">{t(waiting ? "There's a link in the objectives you can move here." : "No slides attached yet.")}</p>}
    {edit && <SlidesModal l={l} onClose={() => setEdit(false)} />}
  </Section>;
}

function SlidesModal({ l, onClose }: { l: any; onClose: () => void }) { const t = useT();
  const toast = useToast(); const qc = useQueryClient(); const [busy, setBusy] = useState(false);
  const old: string = l.objectives ?? "", links = pullLinks(old).slides.length > 0;
  const [f, setF] = useState<{ slides: Slide[]; objectives: string }>({ slides: l.slides.length || links ? l.slides : [{ title: "", url: "" }], objectives: old });
  const save = async () => { setBusy(true); try {
    await api.patch(`/lessons/${l.id}`, { slides: cleanSlides(f.slides), ...(f.objectives !== old ? { objectives: f.objectives } : {}) });
    toast.ok("Slides saved."); for (const k of ["lesson", "lessons"]) qc.invalidateQueries({ queryKey: [k] }); onClose();
  } catch (e) { toast.err(e); } finally { setBusy(false); } };
  return <Modal open onClose={onClose} title="Slides for this lesson" footer={<><button className="btn btn-ghost" onClick={onClose}>{t("Cancel")}</button><button className="btn btn-primary" disabled={busy || slidesProblem(f.slides)} onClick={save}>{t("Save")}</button></>}>
    <SlideFields slides={f.slides} objectives={f.objectives} onChange={(p) => setF((x) => ({ ...x, ...p }))} />
    {f.objectives !== old && <div className="mt-3 text-sm"><p className="label">{t("Objectives after moving the links")}</p><p className="whitespace-pre-wrap text-muted">{f.objectives || t("No objectives written.")}</p></div>}
  </Modal>;
}
