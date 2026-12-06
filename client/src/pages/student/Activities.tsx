import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dueLabel } from "../../lib/format";
import { Chip, Empty, Icon, IconTile, PageHeader, Query, Tabs, TILE } from "../../components/ui";

const TYPE_ICON: Record<string, string> = { mcq: "target", truefalse: "check", fill: "edit", short: "note", flashcards: "book", matching: "link", ordering: "flag", categorise: "puzzle", crossword: "puzzle", wordsearch: "search", practice: "medal" };

export default function Activities() {
  const q = useQuery({ queryKey: ["activities"], queryFn: () => api.get("/activities") });
  const [course, setCourse] = useState("");
  return (
    <div>
      <PageHeader icon="puzzle" tone="lilac" title="Practice" sub="Games and quizzes your teachers made from your lesson materials." />
      <Query q={q}>{(list: any[]) => {
        const courses = Array.from(new Map(list.map((a) => [a.course_id, a.course_name])).entries());
        const rows = list.filter((a) => !course || a.course_id === course);
        return (<>
          {courses.length > 1 && <div className="mb-5"><Tabs tabs={[["", "All courses"], ...courses.map(([id, n]) => [id, n] as [string, string])]} value={course} onChange={setCourse} /></div>}
          {rows.length === 0 ? <Empty title="No activities yet" icon="puzzle">When your teacher publishes practice activities they'll appear here.</Empty> : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-tour="act-list">{rows.map((a) => (
              <Link key={a.id} to={`/play/${a.id}`} className="card lift group flex flex-col p-4">
                <div className="mb-3 flex items-center gap-2"><IconTile name={TYPE_ICON[a.type] ?? "puzzle"} tone={TILE[a.colour] ?? "lilac"} size={44} /><Chip tone="lilac">{a.label}</Chip>{a.attempts === 0 && <Chip tone="pink"><Icon name="sparkle" size={11} />New</Chip>}</div>
                <h3 className="font-semibold leading-snug">{a.title}</h3>
                <p className="text-sm text-muted">{a.course_name}{a.topic_title ? ` · ${a.topic_title}` : ""}</p>
                <div className="mt-auto flex items-center justify-between pt-4 text-xs font-medium text-muted">
                  <span>{a.due_at ? dueLabel(a.due_at) : a.attempts ? `Played ${a.attempts}×` : "Not played yet"}</span>
                  {a.best !== null && a.max ? <span className="font-pixel text-lg text-primary-ink">Best {Math.round((a.best / a.max) * 100)}%</span> : <span className="btn btn-primary btn-sm">Play<Icon name="play" size={12} /></span>}
                </div>
              </Link>))}</div>)}
        </>);
      }}</Query>
    </div>
  );
}
