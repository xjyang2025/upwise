// Audit log plus system status: AI provider, email, background jobs, AI usage.
import { auditDetails, auditText } from "../../lib/audit-text";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, relTime } from "../../lib/format";
import { Chip, PageHeader, Query, Section, Tabs, Window } from "../../components/ui";
import { useT } from "../../lib/i18n";

export default function Audit() {
  const [tab, setTab] = useState<"audit" | "system">("audit");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader icon="shield" tone="muted" title="Audit & system" sub="Who changed what, and how the centre's services are running." actions={<Tabs tabs={[["audit", "Audit log"], ["system", "System status"]]} value={tab} onChange={setTab} />} />
      <div className="fit-body flex flex-col">{tab === "audit" ? <AuditLog /> : <System />}</div>
    </div>
  );
}

function AuditLog() { const t = useT();
  const [action, setAction] = useState(""); const [show, setShow] = useState(15);
  const q = useQuery({ queryKey: ["audit", action], queryFn: () => api.get(`/admin/audit${action ? `?action=${encodeURIComponent(action)}` : ""}`) });
  return (
    <Window title="Recent changes" icon="archive" bar="lilac-soft" fill className="lg:flex-1 lg:min-h-0" bodyClass="p-0 !overflow-auto" actions={<select className="input h-8 w-auto" value={action} onChange={(e) => setAction(e.target.value)} aria-label={t("Filter")}><option value="">{t("All actions")}</option>{["user", "grade", "submission", "assignment", "answer_key", "settings", "export", "fee", "course", "class", "auth"].map((a) => <option key={a} value={a}>{t(a.replace("_", " "))}</option>)}</select>}>
      <Query q={q}>{(rows: any[]) => !rows.length ? <p className="p-4 text-muted">{t("Nothing logged.")}</p> : (
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("When")}</th><th>{t("Who")}</th><th>{t("What they did")}</th><th className="w-1/3">{t("Details")}</th></tr></thead><tbody>
          {rows.slice(0, show).map((r) => <tr key={r.id}><td className="whitespace-nowrap text-sm">{fmtDateTime(r.created_at)}</td><td className="text-sm">{r.actor_name ?? t("System")}</td><td title={`${r.action}${r.entity_id ? ` · ${r.entity_id}` : ""}`}>{auditText(r.action)}</td>
            <td className="text-sm text-muted [overflow-wrap:anywhere]">{auditDetails(r.details)}</td></tr>)}
        </tbody></table>{rows.length > show && <div className="p-3 text-center"><button className="btn btn-soft btn-sm" onClick={() => setShow(show + 30)}>{t("Show more")}</button></div>}</div>)}</Query>
    </Window>
  );
}

function System() { const t = useT();
  const q = useQuery({ queryKey: ["system"], queryFn: () => api.get("/admin/system"), refetchInterval: 15000 });
  return <Query q={q}>{(s: any) => (
    <div className="space-y-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
      <div className="row g-4">
        <div className="col-lg-6"><Section title="AI provider" icon="sparkle" tone="lilac">{s.ai.configured ? <p><Chip tone="success">{t("On")}</Chip> {s.ai.provider} · <code>{s.ai.model}</code></p> : <><p><Chip tone="muted">{t("Off")}</Chip> {t(s.ai.reason)}</p><p className="mt-2 text-sm text-muted">{t("Without a key: typed answers are marked by the built-in engine, unclear handwriting goes to teacher review, activities are built from the text, and essays are marked by teachers. Add")} <code>ANTHROPIC_API_KEY</code> {t("(or an OpenAI-compatible key) to")} <code>.env</code> {t("to enable handwriting reading, AI-suggested marks and the assistant.")}</p></>}</Section></div>
        <div className="col-lg-6"><Section title="Email" icon="mail" tone="pink">{s.email ? <p><Chip tone="success">{t("SMTP configured")}</Chip></p> : <p className="text-sm"><Chip tone="muted">{t("Not configured")}</Chip> {t("Guardian emails are saved here but not sent. Set")} <code>SMTP_HOST</code> {t("(and user/password) in")} <code>.env</code>.</p>}</Section></div>
      </div>
      <Section title="AI usage (30 days)" icon="chart" tone="sky">{!s.ai_calls.length ? <p className="text-muted">{t("No AI calls.")}</p> : <table className="tbl"><thead><tr><th>{t("Purpose")}</th><th>{t("Provider")}</th><th>{t("Status")}</th><th>{t("Calls")}</th><th>{t("Tokens in/out")}</th></tr></thead><tbody>{s.ai_calls.map((c: any, i: number) => <tr key={i}><td>{t(c.purpose)}</td><td>{c.provider}</td><td>{t(c.status)}</td><td>{c.n}</td><td>{c.input_tokens ?? 0} / {c.output_tokens ?? 0}</td></tr>)}</tbody></table>}</Section>
      <Section title="Background jobs" icon="gear" tone="sage">{!s.jobs.length ? <p className="text-muted">{t("No jobs.")}</p> : <table className="tbl"><thead><tr><th>{t("Type")}</th><th>{t("Status")}</th><th>{t("Attempts")}</th><th>{t("Updated")}</th><th>{t("Error")}</th></tr></thead><tbody>{s.jobs.map((j: any) => <tr key={j.id}><td><code className="text-xs">{t(j.type)}</code></td><td><Chip tone={j.status === "done" ? "success" : j.status === "failed" ? "danger" : "info"}>{t(j.status)}</Chip></td><td>{j.attempts}</td><td className="text-sm">{relTime(j.updated_at)}</td><td className="max-w-xs truncate text-xs text-danger" title={j.last_error ?? ""}>{j.last_error}</td></tr>)}</tbody></table>}</Section>
      <Section title="Outgoing email" icon="send" tone="peach">{!s.emails.length ? <p className="text-muted">{t("None.")}</p> : <table className="tbl"><thead><tr><th>{t("When")}</th><th>{t("To")}</th><th>{t("Subject")}</th><th>{t("Status")}</th></tr></thead><tbody>{s.emails.map((e: any) => <tr key={e.id}><td className="text-sm">{fmtDateTime(e.created_at)}</td><td className="text-sm">{e.to_email}</td><td className="text-sm">{e.subject}</td><td><Chip tone={e.status === "sent" ? "success" : e.status === "failed" ? "danger" : "muted"}>{e.status.replace("_", " ")}</Chip></td></tr>)}</tbody></table>}</Section>
    </div>)}</Query>;
}
