// What students and tutors have told the administrator. Nobody else can open this page, the words or the pictures.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, relTime } from "../../lib/format";
import { useT } from "../../lib/i18n";
import { Avatar, Chip, Empty, Icon, Modal, PageHeader, Query, Tabs, useToast } from "../../components/ui";
import { KINDS } from "../common/Feedback";

const kindOf = (k: string) => KINDS.find((x) => x[0] === k) ?? KINDS[3];
export default function AdminFeedback() { const t = useT(); const toast = useToast(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin-feedback"], queryFn: () => api.get<any>("/admin/feedback"), refetchInterval: 60_000 });
  const [view, setView] = useState<"open" | "done">("open"); const [id, setId] = useState<string | null>(null);
  const mark = async (f: any, status: string) => { try { await api.patch(`/admin/feedback/${f.id}`, { status }); await qc.invalidateQueries({ queryKey: ["admin-feedback"] }); } catch (e) { toast.err(e); } };
  const open = (f: any) => { setId(f.id); if (f.status === "new") void mark(f, "read"); };
  return <div className="max-w-5xl"><PageHeader title="Feedback" sub="From your students and tutors. Only administrators can see it." />
    <Query q={q}>{(d: any) => { const done = d.rows.filter((f: any) => f.status === "done"), rows = view === "done" ? done : d.rows.filter((f: any) => f.status !== "done"), f = d.rows.find((x: any) => x.id === id);
      return !d.rows.length ? <Empty title="No feedback yet" icon="chat">{t("Students and tutors can write to you from Send feedback in their menu.")}</Empty> : <section className="panel">
        <div className="p-4"><Tabs tabs={[["open", t("To look at ({n})", { n: d.rows.length - done.length })], ["done", t("Sorted ({n})", { n: done.length })]]} value={view} onChange={setView} /></div>
        {!rows.length ? <Empty compact icon="check" title={view === "open" ? "Nothing left to look at" : "Nothing sorted yet"} /> : <ul className="rows px-4 pb-3">{rows.map((x: any) => <li key={x.id}><button className="row-item w-full text-left" onClick={() => open(x)}>
          <Avatar name={x.sender_name} size={40} /><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2"><b className={x.status === "new" ? "font-bold" : "font-semibold"}>{x.sender_name}</b><span className="text-sm text-muted">{t(x.sender_role)} · {relTime(x.created_at)}</span>{!!x.sample && <Chip>{t("Sample")}</Chip>}</span><span className={`line-clamp-2 break-words ${x.status === "new" ? "" : "text-muted"}`}>{x.message}</span></span>
          {x.has_image && <Icon name="image" size={17} className="text-muted" />}{x.status === "new" && <Chip tone="primary">{t("New")}</Chip>}</button></li>)}</ul>}
        {f && <Modal open wide onClose={() => setId(null)} title={t("From {name}", { name: f.sender_name })} footer={<>{f.user_id && <Link className="btn btn-ghost mr-auto" to={`/messages?to=${f.user_id}`}><Icon name="chat" size={15} />{t("Reply")}</Link>}<button className="btn btn-primary" onClick={async () => { await mark(f, f.status === "done" ? "read" : "done"); setId(null); }}>{t(f.status === "done" ? "Open again" : "Mark as sorted")}</button></>}>
          <div className="space-y-4"><p className="flex flex-wrap items-center gap-2 text-muted"><Chip tone="sky"><Icon name={kindOf(f.kind)[2]} size={13} />{t(kindOf(f.kind)[1])}</Chip>{t(f.sender_role)} · {fmtDateTime(f.created_at)}{f.page && <span className="break-all">· {f.page}</span>}{!!f.sample && <Chip>{t("Sample")}</Chip>}</p>
            <p className="whitespace-pre-wrap break-words text-lg">{f.message}</p>
            {f.has_image && <a href={`/api/admin/feedback/${f.id}/image`} target="_blank" rel="noreferrer"><img src={`/api/admin/feedback/${f.id}/image`} alt={t("Picture from {name}", { name: f.sender_name })} className="max-h-[26rem] rounded-2xl border border-line" /></a>}
            {f.status === "done" && f.handled_by_name && <p className="text-sm text-muted">{t("Sorted by {name}, {when}", { name: f.handled_by_name, when: relTime(f.handled_at) })}</p>}</div></Modal>}
      </section>; }}</Query></div>;
}
