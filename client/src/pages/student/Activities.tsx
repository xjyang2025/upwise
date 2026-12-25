import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dueLabel } from "../../lib/format";
import { Chip, Cols, Empty, Icon, IconTile, PageHeader, Query, Tabs, TILE, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

const TYPE_ICON: Record<string, string> = { mcq: "target", truefalse: "check", fill: "edit", short: "note", flashcards: "book", matching: "link", ordering: "flag", categorise: "puzzle", crossword: "puzzle", wordsearch: "search", practice: "medal" };

export default function Activities() { const t = useT();
  const q = useQuery({ queryKey: ["activities"], queryFn: () => api.get("/activities") });
  const [course, setCourse] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="puzzle" tone="lilac" sticker="bulb" title="Practice" sub="Games and quizzes your teachers made from your lesson materials." />
      <Query q={q}>{(list: any[]) => {
        const courses = Array.from(new Map(list.map((a) => [a.course_id, a.course_name])).entries());
        const rows = list.filter((a) => !course || a.course_id === course);
        const fresh = list.filter((a) => a.attempts === 0).length;
        return (
          <Window tour="act-list" title="Game shelf" icon="puzzle" bar="lilac-soft" fill  bodyClass="p-3 sm:p-4 space-y-4"
            actions={<span className="font-sans text-xs text-muted">{t("{n} games", { n: list.length })}{fresh ? ` · ${t("{n} new", { n: fresh })}` : ""}</span>}>
          {courses.length > 1 && <Tabs tabs={[["", "All courses"], ...courses.map(([id, n]) => [id, n] as [string, string])]} value={course} onChange={setCourse} />}
          {rows.length === 0 ? <Empty title="No activities yet" icon="puzzle">{t("When your teacher publishes practice activities they'll appear here.")}</Empty> : (
            <Cols cols={{ xs: 1, sm: 2, lg: 3, xxl: 4 }}>{rows.map((a) => (
              <Link key={a.id} to={`/play/${a.id}`} className="card lift group flex h-full flex-col p-4">
                <div className="mb-3 flex items-center gap-2"><IconTile name={a.video ? "video" : TYPE_ICON[a.type] ?? "puzzle"} tone={TILE[a.colour] ?? "lilac"} size={44} /><Chip tone="lilac">{t(a.label)}</Chip>{a.attempts === 0 && <Chip tone="pink"><Icon name="sparkle" size={11} />{t("New")}</Chip>}</div>
                <h3 className="font-semibold leading-snug">{a.title}</h3>
                <p className="text-sm text-muted">{a.course_name}{a.topic_title ? ` · ${a.topic_title}` : ""}</p>
                <div className="mt-auto flex items-center justify-between pt-4 text-xs font-medium text-muted">
                  <span>{a.due_at ? dueLabel(a.due_at) : a.attempts ? t("Played {n}×", { n: a.attempts }) : t("Not played yet")}</span>
                  {a.best !== null && a.max ? <span className="num text-lg text-primary-ink">{t("Best")} {Math.round((a.best / a.max) * 100)}%</span> : <span className="btn btn-primary btn-sm">{t("Play")}<Icon name="play" size={12} /></span>}
                </div>
              </Link>))}</Cols>)}
          </Window>);

      }}</Query>
    </div>
  );
}
