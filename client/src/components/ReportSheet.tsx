// The progress report itself: the same sheet in the tutor's preview, on the parent's link, on paper and in the PDF.
import React from "react";
import { trIn, type Lang } from "../lib/i18n";
import { TrendChart } from "./Charts";
import { Icon, Logo } from "./ui";

export interface ReportContent { summary: string; strengths: string[]; improve: string[]; next_steps: string[]; message: string; show: Record<string, boolean> }
export const reportDay = (d: string, lang: Lang, o: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString(lang === "zh" ? "zh-CN" : "en-GB", o);
const TONE: Record<string, string> = { present: "bg-success", late: "bg-warn", absent: "bg-danger", excused: "bg-info" };

export function ReportSheet({ r, lang, sheetRef }: { r: { title: string; period_from: string; period_to: string; author_name: string; student_name: string; data: any; content: ReportContent }; lang: Lang; sheetRef?: React.Ref<HTMLDivElement> }) {
  const d = r.data, c = r.content, s = c.show, t = (x: string, v?: Record<string, string | number>) => trIn(lang, x, v);
  const short = (x: string) => reportDay(x, lang, { day: "numeric", month: "short" });
  const change = d.average !== null && d.previous_average !== null ? d.average - d.previous_average : null;
  const figures = [
    s.results && d.average !== null && { k: "Average mark", v: `${d.average}%`, n: change === null ? t(d.results.length === 1 ? "1 marked piece" : "{n} marked pieces", { n: d.results.length }) : change === 0 ? t("Same as the period before") : t(change > 0 ? "Up {n} points on the period before" : "Down {n} points on the period before", { n: Math.abs(change) }) },
    s.attendance && d.attendance.total > 0 && { k: "Attendance", v: `${d.attendance.rate}%`, n: t("{n} of {total} lessons", { n: d.attendance.present + d.attendance.late, total: d.attendance.total }) },
    s.homework && d.homework.set > 0 && { k: "Homework handed in", v: `${d.homework.handed_in}/${d.homework.set}`, n: t("{n} on time", { n: d.homework.on_time }) },
    d.effort !== null && s.lessons && { k: "Effort in lessons", v: `${d.effort}/5`, n: t("Tutor's rating") },
    s.practice && d.practice.sessions > 0 && { k: "Own practice", v: String(d.practice.sessions), n: d.practice.average !== null ? t("{n}% on average", { n: d.practice.average }) : t("sessions") },
  ].filter(Boolean).slice(0, 4) as { k: string; v: string; n: string }[];
  const recaps = d.lessons.filter((l: any) => l.recap || l.went_well || l.next_step).slice(-6).reverse();
  const list = (items: string[], icon: string, tone: string) => <ul className="mt-2 space-y-2">{items.filter((x) => x.trim()).map((x, i) => <li key={i} className="flex gap-2.5"><span className={`mt-0.5 ${tone}`}><Icon name={icon} size={15} /></span><span className="min-w-0 break-words">{x}</span></li>)}</ul>;
  return (
    <div ref={sheetRef} lang={lang === "zh" ? "zh-Hans" : "en"} className="sheet day-paper overflow-hidden rounded-2xl border border-line">
      <div data-block className="bg-grove px-6 py-7 text-grove-ink sm:px-9">
        <div className="flex items-start justify-between gap-4"><Logo size={28} light /><span className="text-right text-sm text-grove-muted">{d.centre}</span></div>
        <p className="mt-7 text-sm font-semibold text-grove-muted">{r.title}</p>
        <p className="font-display text-[2rem] font-extrabold leading-tight">{r.student_name}</p>
        <p className="mt-1 text-grove-ink/90">{reportDay(r.period_from, lang)} – {reportDay(r.period_to, lang)}</p>
        <p className="mt-3 text-sm text-grove-muted">{[d.student.year_level, ...d.classes.map((k: any) => k.course).filter((x: string, i: number, a: string[]) => a.indexOf(x) === i)].filter(Boolean).join(" · ")} · {t("Tutor")}: {r.author_name}</p>
      </div>
      <div className="space-y-7 px-6 py-7 sm:px-9">
        {figures.length > 0 && <dl data-block className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">{figures.map((f) => <div key={f.k} className="border-t-2 border-primary pt-2.5"><dt className="text-sm text-muted">{t(f.k)}</dt><dd className="num text-[1.75rem] leading-tight">{f.v}</dd><dd className="text-[0.8125rem] leading-snug text-muted">{f.n}</dd></div>)}</dl>}
        {c.summary.trim() && <section data-block><h3>{t("Summary")}</h3><p className="mt-1.5 max-w-[42rem] whitespace-pre-wrap text-base">{c.summary}</p></section>}
        {(c.strengths.some((x) => x.trim()) || c.improve.some((x) => x.trim())) && <div data-block className="grid gap-6 sm:grid-cols-2">
          {c.strengths.some((x) => x.trim()) && <section><h3>{t("Strengths")}</h3>{list(c.strengths, "check", "text-success-ink")}</section>}
          {c.improve.some((x) => x.trim()) && <section><h3>{t("To work on")}</h3>{list(c.improve, "target", "text-warn-ink")}</section>}
        </div>}
        {c.next_steps.some((x) => x.trim()) && <section data-block className="rounded-xl bg-primary-soft px-5 py-4"><h3>{t("Next steps")}</h3>{list(c.next_steps, "arrow", "text-primary-ink")}</section>}
        {s.results && d.results.length > 0 && <>
          {d.results.length > 2 && <section data-block><h3 className="mb-2">{t("Marks over time")}</h3><TrendChart height={190} label={t("Marks over time")} points={d.results.map((x: any) => ({ label: x.title, value: x.pct, detail: short(x.date), note: short(x.date) }))} /></section>}
          <section data-block><h3>{t("Marked work")}</h3>
            <table className="mt-1.5 w-full"><tbody>{d.results.slice(-10).map((x: any, i: number) => <tr key={i} className="border-b border-line last:border-0"><td className="w-16 whitespace-nowrap py-2 pr-3 text-sm text-muted">{short(x.date)}</td><td className="py-2 pr-3">{x.title}</td><td className="num whitespace-nowrap py-2 text-right text-sm text-muted">{x.score}/{x.max}</td><td className="num w-14 py-2 text-right">{x.pct}%</td></tr>)}</tbody></table>
            {d.results.length > 10 && <p className="mt-1.5 text-sm text-muted">{t("The 10 most recent of {n}.", { n: d.results.length })}</p>}</section>
        </>}
        {s.topics && d.topics.length > 0 && <section data-block><h3>{t("Topics")}</h3><ul className="mt-2.5 grid gap-x-8 gap-y-3 sm:grid-cols-2">{d.topics.slice(0, 12).map((x: any) => <li key={x.id}><div className="mb-1 flex justify-between gap-3"><span className="min-w-0">{x.title}</span><b className="num">{x.pct}%</b></div><div className="h-2 overflow-hidden rounded-full bg-plum/10"><span className="block h-full rounded-full bg-primary" style={{ width: `${x.pct}%` }} /></div></li>)}</ul></section>}
        {s.attendance && d.attendance.total > 0 && <section data-block><h3>{t("Attendance")}</h3>
          <div className="mt-2 flex flex-wrap gap-1.5">{d.lessons.filter((l: any) => l.status).map((l: any) => <i key={l.id} title={`${short(l.date)} · ${t(STATUS_WORD[l.status])}`} className={`block h-4 w-4 rounded ${TONE[l.status]}`} />)}</div>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{(["present", "late", "excused", "absent"] as const).filter((k) => d.attendance[k] > 0).map((k) => <span key={k} className="inline-flex items-center gap-1.5"><i className={`block h-2.5 w-2.5 rounded-sm ${TONE[k]}`} />{t(STATUS_WORD[k])} <b className="num text-ink">{d.attendance[k]}</b></span>)}</p></section>}
        {s.homework && d.homework.missing.length > 0 && <section data-block><h3>{t("Homework not handed in")}</h3><ul className="mt-1.5">{d.homework.missing.slice(0, 8).map((m: any, i: number) => <li key={i} className="flex justify-between gap-3 border-b border-line py-1.5 last:border-0"><span>{m.title}</span><span className="whitespace-nowrap text-sm text-muted">{t("due {when}", { when: short(m.due) })}</span></li>)}</ul></section>}
        {s.lessons && recaps.length > 0 && <><h3 data-block>{t("From recent lessons")}</h3><div className="!mt-2 divide-y divide-line">{recaps.map((l: any) => <div data-block key={l.id} className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[5rem_1fr]"><span className="text-sm text-muted">{short(l.date)}</span><div className="space-y-1"><p className="font-semibold">{l.title}</p>{l.recap && <p>{l.recap}</p>}{l.went_well && <p><b className="font-semibold">{t("Went well:")}</b> {l.went_well}</p>}{l.next_step && <p><b className="font-semibold">{t("Next:")}</b> {l.next_step}</p>}</div></div>)}</div></>}
        {c.message.trim() && <section data-block className="border-t border-line pt-5"><h3>{t("A note from {name}", { name: r.author_name })}</h3><p className="mt-1.5 max-w-[42rem] whitespace-pre-wrap text-base">{c.message}</p></section>}
      </div>
    </div>
  );
}
const STATUS_WORD: Record<string, string> = { present: "Present", late: "Late", absent: "Absent", excused: "Excused" };

/** A4 PDF made from the sheet, block by block, so a table row or paragraph is never cut between two pages. */
export async function sheetToPdf(el: HTMLElement, fileName: string) {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import("jspdf"), import("html2canvas-pro")]);
  await document.fonts.ready;
  // Drawn from a copy at one fixed width, so a phone makes the same document as a laptop.
  const host = document.createElement("div"); host.style.cssText = "position:fixed;left:-10000px;top:0;width:800px;font-size:16px"; host.className = "day-paper";
  const copy = el.cloneNode(true) as HTMLElement; copy.classList.add("sheet-wide"); host.append(copy); document.body.append(host);
  try {
    const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true }), W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), scale = W / 800, gap = 18, margin = 34;
    let y = 0;
    for (const b of Array.from(copy.querySelectorAll<HTMLElement>("[data-block]"))) {
      const x = (b.getBoundingClientRect().left - copy.getBoundingClientRect().left) * scale, full = b === copy.firstElementChild;
      const c = await html2canvas(b, { scale: 2, backgroundColor: full ? null : "#ffffff", logging: false });
      let w = b.offsetWidth * scale, h = (c.height / c.width) * w;
      if (h > H - margin * 2) { w *= (H - margin * 2) / h; h = H - margin * 2; }
      if (y + h > H - margin) { pdf.addPage(); y = margin; }
      pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", full ? 0 : x, y, w, h);
      y += h + gap;
    }
    pdf.save(fileName);
  } finally { host.remove(); }
}
/** The browser's own print window, showing only the sheet. */
export function printSheet() { document.body.classList.add("print-sheet"); window.addEventListener("afterprint", () => document.body.classList.remove("print-sheet"), { once: true }); window.print(); }
