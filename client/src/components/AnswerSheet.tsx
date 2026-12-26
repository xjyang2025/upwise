// One attempt at an activity for the tutor: every question, what the student answered, and the right answer where it differs.
import { useT } from "../lib/i18n";
import { Icon } from "./ui";

export interface SheetRow { id: string; question: string; given: string | null; expected: string; correct: boolean; partly: boolean; open: boolean; review: boolean }
export function AnswerSheet({ rows }: { rows: SheetRow[] }) { const t = useT();
  const text = (s: string) => (["True", "False", "Knew it", "Still learning"].includes(s) ? t(s) : s);
  if (!rows.length) return <p className="py-2 text-sm text-muted">{t("The answers for this attempt weren't kept.")}</p>;
  return (
    <ol className="space-y-2 py-1 text-left">{rows.map((r, i) => (
      <li key={r.id} className={`card-flat border-l-4 p-3 text-sm ${r.open || r.review ? "!border-l-info" : r.correct ? "!border-l-success" : r.partly ? "!border-l-warn" : "!border-l-danger"}`}>
        <p className="font-semibold">{i + 1}. {r.question}</p>
        <p className="mt-1 flex items-start gap-1.5 whitespace-pre-wrap">{!r.open && !r.review && <span className={`mt-0.5 shrink-0 ${r.correct ? "text-success-ink" : "text-danger-ink"}`}><Icon name={r.correct ? "check" : "close"} size={12} label={t(r.correct ? "Right" : "Wrong")} /></span>}
          <span className="min-w-0 break-words">{r.given === null ? <span className="text-muted">{t("Left blank")}</span> : <><span className="text-muted">{t("Answered:")}</span> <b>{text(r.given)}</b></>}</span></p>
        {!r.correct && !r.open && r.expected && <p className="mt-0.5 break-words"><span className="text-muted">{t("Right answer:")}</span> {text(r.expected)}</p>}
        {r.review && <p className="mt-0.5 text-muted">{t("Upwise wasn't sure about this one.")}</p>}
      </li>))}</ol>
  );
}
