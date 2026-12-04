import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { dueLabel } from "../../lib/format";
import { COLOUR_BG, Chip, Empty, Icon, PageHeader, Query } from "../../components/ui";

const TYPE_ICON: Record<string, string> = { mcq: "target", truefalse: "check", fill: "edit", short: "note", flashcards: "book", matching: "link", ordering: "flag", categorise: "puzzle", crossword: "puzzle", wordsearch: "search", practice: "medal" };

export default function Activities() {
  const q = useQuery({ queryKey: ["activities"], queryFn: () => api.get("/activities") });
  const [course, setCourse] = useState("");
  return (
    <div>
      <PageHeader title="Practice" sub="Games and quizzes your teachers made from your lesson materials." />
      <Query q={q}>{(list: any[]) => {
        const courses = Array.from(new Map(list.map((a) => [a.course_id, a.course_name])).entries());
        const rows = list.filter((a) => !course || a.course_id === course);
        return (<>
          {courses.length > 1 && <div className="mb-4 flex flex-wrap gap-1.5"><button className={`btn btn-sm ${!course ? "btn-primary" : "btn-soft"}`} onClick={() => setCourse("")}>All</button>{courses.map(([id, n]) => <button key={id} className={`btn btn-sm ${course === id ? "btn-primary" : "btn-soft"}`} onClick={() => setCourse(id)}>{n}</button>)}</div>}
          {rows.length === 0 ? <Empty title="No activities yet" icon="puzzle">When your teacher publishes practice activities they'll appear here.</Empty> : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map((a) => (
              <Link key={a.id} to={`/play/${a.id}`} className="px-card flex flex-col p-4 hover:brightness-[1.02]">
                <div className="mb-2 flex items-center gap-2"><span className={`grid h-9 w-9 place-items-center rounded-[8px] border-2 border-plum text-white ${COLOUR_BG[a.colour] ?? "bg-primary"}`}><Icon name={TYPE_ICON[a.type] ?? "puzzle"} size={18} /></span><Chip>{a.label}</Chip>{a.attempts === 0 && <Chip tone="primary">New</Chip>}</div>
                <h3 className="font-black leading-snug">{a.title}</h3>
                <p className="text-sm text-muted">{a.course_name}{a.topic_title ? ` · ${a.topic_title}` : ""}</p>
                <div className="mt-auto flex items-center justify-between pt-3 text-xs font-bold text-muted">
                  <span>{a.due_at ? dueLabel(a.due_at) : a.attempts ? `Played ${a.attempts}×` : "Not played yet"}</span>
                  {a.best !== null && a.max ? <span className="pixel text-base text-ink">Best {Math.round((a.best / a.max) * 100)}%</span> : <Icon name="play" size={16} />}
                </div>
              </Link>))}</div>)}
        </>);
      }}</Query>
    </div>
  );
}
