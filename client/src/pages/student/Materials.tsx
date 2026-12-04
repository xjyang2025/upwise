import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { Chip, Empty, Icon, PageHeader, Query } from "../../components/ui";

export default function Materials() {
  const q = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials") });
  const [search, setSearch] = useState("");
  return (
    <div>
      <PageHeader title="Materials" sub="Notes, worksheets and resources from your lessons." actions={<input className="input w-56" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search materials" />} />
      <Query q={q}>{(list: any[]) => {
        const rows = list.filter((m) => !search || `${m.title} ${m.topic_title ?? ""} ${m.course_name}`.toLowerCase().includes(search.toLowerCase()));
        if (!rows.length) return <Empty title={search ? "No matches" : "No materials yet"} icon="file" />;
        const groups = Array.from(new Set(rows.map((m) => m.course_name)));
        return <div className="space-y-5">{groups.map((g) => (
          <section key={g}><h2 className="h2 mb-2">{g}</h2>
            <ul className="grid gap-2 md:grid-cols-2">{rows.filter((m) => m.course_name === g).map((m) => (
              <li key={m.id}><Link to={`/materials/${m.id}`} className="card flex items-center gap-3 p-3 hover:bg-sunken">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] bg-sunken"><Icon name="file" size={20} /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-extrabold">{m.title}</span><span className="text-xs text-muted">{m.topic_title ?? "General"} · {fmtDate(m.created_at)}{m.ext ? ` · ${m.ext.toUpperCase()}` : ""}</span></span>
                {!m.viewed && <Chip tone="primary">New</Chip>}{m.activities > 0 && <Chip tone="success">{m.activities} game{m.activities > 1 ? "s" : ""}</Chip>}
              </Link></li>))}</ul>
          </section>))}</div>;
      }}</Query>
    </div>
  );
}
