// Audit log plus system status: AI provider, email, background jobs, AI usage.
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { fmtDateTime, relTime } from "../../lib/format";
import { Chip, PageHeader, Query, Section, Tabs, Window } from "../../components/ui";

export default function Audit() {
  const [tab, setTab] = useState<"audit" | "system">("audit");
  return (
    <div className="fit flex flex-col gap-4">
      <PageHeader icon="shield" tone="muted" title="Audit & system" sub="Who changed what, and how the centre's services are running." actions={<Tabs tabs={[["audit", "Audit log"], ["system", "System status"]]} value={tab} onChange={setTab} />} />
      <div className="fit-body flex flex-col">{tab === "audit" ? <AuditLog /> : <System />}</div>
    </div>
  );
}

function AuditLog() {
  const [action, setAction] = useState("");
  const q = useQuery({ queryKey: ["audit", action], queryFn: () => api.get(`/admin/audit${action ? `?action=${encodeURIComponent(action)}` : ""}`) });
  return (
    <Window title="Recent changes" icon="archive" bar="lilac-soft" fill className="tall:flex-1 tall:min-h-0" bodyClass="p-0 !overflow-auto" actions={<select className="input h-8 w-auto" value={action} onChange={(e) => setAction(e.target.value)} aria-label="Filter"><option value="">All actions</option>{["user", "grade", "submission", "assignment", "answer_key", "settings", "export", "fee", "class", "auth"].map((a) => <option key={a} value={a}>{a.replace("_", " ")}</option>)}</select>}>
      <Query q={q}>{(rows: any[]) => !rows.length ? <p className="p-4 text-muted">Nothing logged.</p> : (
        <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Item</th><th>Details</th></tr></thead><tbody>
          {rows.map((r) => <tr key={r.id}><td className="whitespace-nowrap text-sm">{fmtDateTime(r.created_at)}</td><td className="text-sm">{r.actor_name ?? "System"}</td><td><code className="text-xs">{r.action}</code></td><td className="text-xs text-muted">{r.entity_type}{r.entity_id ? ` ${r.entity_id}` : ""}</td>
            <td className="max-w-md truncate text-xs text-muted" title={r.details ? JSON.stringify(r.details) : ""}>{r.details ? JSON.stringify(r.details) : ""}</td></tr>)}
        </tbody></table></div>)}</Query>
    </Window>
  );
}

function System() {
  const q = useQuery({ queryKey: ["system"], queryFn: () => api.get("/admin/system"), refetchInterval: 15000 });
  return <Query q={q}>{(s: any) => (
    <div className="space-y-4 tall:min-h-0 tall:flex-1 tall:overflow-y-auto tall:pr-1">
      <div className="row g-4">
        <div className="col-lg-6"><Section title="AI provider" icon="sparkle" tone="lilac">{s.ai.configured ? <p><Chip tone="success">On</Chip> {s.ai.provider} · <code>{s.ai.model}</code></p> : <><p><Chip tone="muted">Off</Chip> {s.ai.reason}</p><p className="mt-2 text-sm text-muted">Without a key: typed answers are marked by the built-in engine, unclear handwriting goes to teacher review, activities are built from the text, and essays are marked by teachers. Add <code>ANTHROPIC_API_KEY</code> (or an OpenAI-compatible key) to <code>.env</code> to enable handwriting reading, AI-suggested marks and the assistant.</p></>}</Section></div>
        <div className="col-lg-6"><Section title="Email" icon="mail" tone="pink">{s.email ? <p><Chip tone="success">SMTP configured</Chip></p> : <p className="text-sm"><Chip tone="muted">Not configured</Chip> Guardian emails are saved here but not sent. Set <code>SMTP_HOST</code> (and user/password) in <code>.env</code>.</p>}</Section></div>
      </div>
      <Section title="AI usage (30 days)" icon="chart" tone="sky">{!s.ai_calls.length ? <p className="text-muted">No AI calls.</p> : <table className="tbl"><thead><tr><th>Purpose</th><th>Provider</th><th>Status</th><th>Calls</th><th>Tokens in/out</th></tr></thead><tbody>{s.ai_calls.map((c: any, i: number) => <tr key={i}><td>{c.purpose}</td><td>{c.provider}</td><td>{c.status}</td><td>{c.n}</td><td>{c.input_tokens ?? 0} / {c.output_tokens ?? 0}</td></tr>)}</tbody></table>}</Section>
      <Section title="Background jobs" icon="gear" tone="sage">{!s.jobs.length ? <p className="text-muted">No jobs.</p> : <table className="tbl"><thead><tr><th>Type</th><th>Status</th><th>Attempts</th><th>Updated</th><th>Error</th></tr></thead><tbody>{s.jobs.map((j: any) => <tr key={j.id}><td><code className="text-xs">{j.type}</code></td><td><Chip tone={j.status === "done" ? "success" : j.status === "failed" ? "danger" : "info"}>{j.status}</Chip></td><td>{j.attempts}</td><td className="text-sm">{relTime(j.updated_at)}</td><td className="max-w-xs truncate text-xs text-danger" title={j.last_error ?? ""}>{j.last_error}</td></tr>)}</tbody></table>}</Section>
      <Section title="Outgoing email" icon="send" tone="peach">{!s.emails.length ? <p className="text-muted">None.</p> : <table className="tbl"><thead><tr><th>When</th><th>To</th><th>Subject</th><th>Status</th></tr></thead><tbody>{s.emails.map((e: any) => <tr key={e.id}><td className="text-sm">{fmtDateTime(e.created_at)}</td><td className="text-sm">{e.to_email}</td><td className="text-sm">{e.subject}</td><td><Chip tone={e.status === "sent" ? "success" : e.status === "failed" ? "danger" : "muted"}>{e.status.replace("_", " ")}</Chip></td></tr>)}</tbody></table>}</Section>
    </div>)}</Query>;
}
