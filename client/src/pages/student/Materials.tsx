import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { Chip, Empty, Icon, IconTile, PageHeader, Query, SearchBox } from "../../components/ui";

export default function Materials() {
  const q = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials") });
  const [search, setSearch] = useState("");
  return (
    <div>
      <PageHeader icon="file" tone="sky" title="Materials" sub="Notes, worksheets and resources from your lessons." actions={<SearchBox value={search} onChange={setSearch} label="Search materials" />} />
      <Query q={q}>{(list: any[]) => {
        const rows = list.filter((m) => !search || `${m.title} ${m.topic_title ?? ""} ${m.course_name}`.toLowerCase().includes(search.toLowerCase()));
        if (!rows.length) return <Empty title={search ? "No matches" : "No materials yet"} icon="file" />;
        const groups = Array.from(new Set(rows.map((m) => m.course_name)));
        return <div className="space-y-5" data-tour="mat-list">{groups.map((g) => (
          <section key={g}><h2 className="h2 mb-3 flex items-center gap-2"><Icon name="book" size={18} className="text-sage-ink" />{g}</h2>
            <ul className="grid gap-2 md:grid-cols-2">{rows.filter((m) => m.course_name === g).map((m) => (
              <li key={m.id}><Link to={`/materials/${m.id}`} className="card lift flex items-center gap-3 p-3">
                <IconTile name={/png|jpe?g|webp/.test(m.ext ?? "") ? "image" : /pptx?/.test(m.ext ?? "") ? "screen" : "file"} tone="sky" size={40} />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{m.title}</span><span className="text-xs text-muted">{m.topic_title ?? "General"} · {fmtDate(m.created_at)}{m.ext ? ` · ${m.ext.toUpperCase()}` : ""}</span></span>
                {!m.viewed && <Chip tone="pink">New</Chip>}{m.activities > 0 && <Chip tone="success">{m.activities} game{m.activities > 1 ? "s" : ""}</Chip>}
              </Link></li>))}</ul>
          </section>))}</div>;
      }}</Query>
    </div>
  );
}
