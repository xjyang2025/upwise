import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDate } from "../../lib/format";
import { Chip, Cols, Empty, Icon, IconTile, PageHeader, Query, SearchBox, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Materials() { const t = useT();
  const q = useQuery({ queryKey: ["materials"], queryFn: () => api.get("/materials") });
  const [search, setSearch] = useState("");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="file" tone="sky" sticker="papers" title="Materials" sub="Notes, worksheets and resources from your lessons." actions={<SearchBox value={search} onChange={setSearch} label="Search materials" />} />
      <Query q={q}>{(list: any[]) => {
        const rows = list.filter((m) => !search || `${m.title} ${m.topic_title ?? ""} ${m.course_name}`.toLowerCase().includes(search.toLowerCase()));
        const groups = Array.from(new Set(rows.map((m) => m.course_name)));
        const unseen = list.filter((m) => !m.viewed).length;
        return <Window tour="mat-list" title="Resource library" icon="file" bar="sky-soft" fill  bodyClass="p-3 sm:p-4 space-y-5"
          actions={<span className="font-sans text-xs text-muted">{t("{n} files", { n: list.length })}{unseen ? ` · ${t("{n} new", { n: unseen })}` : ""}</span>}>
          {!rows.length ? <Empty title={search ? "No matches" : "No materials yet"} icon="file">{search ? t("Try a different word.") : t("Your teachers' notes and worksheets will appear here.")}</Empty> : groups.map((g) => (
          <section key={g}><h2 className="mb-2 flex items-center gap-2 font-display text-lg font-semibold"><Icon name="book" size={18} className="text-sage-ink" />{g}</h2>
            <Cols cols={{ xs: 1, md: 2, xxl: 3 }} g={2}>{rows.filter((m) => m.course_name === g).map((m) => (
              <Link key={m.id} to={`/materials/${m.id}`} className="card lift flex h-full items-center gap-3 p-3">
                <IconTile name={/png|jpe?g|webp/.test(m.ext ?? "") ? "image" : /pptx?/.test(m.ext ?? "") ? "screen" : "file"} tone="sky" size={40} />
                <span className="min-w-0 flex-1 basis-40"><span className="line-clamp-2 font-semibold leading-snug [overflow-wrap:anywhere]">{m.title}</span><span className="text-xs text-muted">{m.topic_title ?? t("General")} · {fmtDate(m.created_at)}{m.ext ? ` · ${m.ext.toUpperCase()}` : ""}</span></span>
                {!m.viewed && <Chip tone="pink">{t("New")}</Chip>}{m.activities > 0 && <Chip tone="success">{t(m.activities > 1 ? "{n} games" : "{n} game", { n: m.activities })}</Chip>}
              </Link>))}</Cols>
          </section>))}</Window>;

      }}</Query>
    </div>
  );
}
