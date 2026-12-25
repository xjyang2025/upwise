import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { fmtDate, relTime } from "../../lib/format";
import { Chip, Empty, Icon, PageHeader, Query, Section } from "../../components/ui";
import { downloadUrl, FileLink } from "../../components/FileViewer";
import { VideoPlayer } from "../../components/VideoPlayer";
import { videoOf } from "../../lib/video";
import { useT } from "../../lib/i18n";

/** Phones and tablets show nothing, or only page 1, when a PDF is put inside a page. */
const TOUCH = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export function FilePreview({ fileId, fallbackText }: { fileId?: string | null; fallbackText?: string | null }) { const t = useT();
  const q = useQuery({ queryKey: ["preview", fileId], queryFn: () => api.get(`/files/${fileId}/preview`), enabled: !!fileId, staleTime: 600_000 });
  if (!fileId) return fallbackText ? <pre className="whitespace-pre-wrap font-sans text-[0.9375rem] leading-relaxed">{fallbackText}</pre> : <Empty title="No content" />;
  return (
    <Query q={q} label="Opening the file…">{(p: any) => (
      <div>
        {p.kind === "html" && <div className="prose-essay" dangerouslySetInnerHTML={{ __html: p.html }} />}
        {p.kind === "text" && <pre className="whitespace-pre-wrap font-sans text-[0.9375rem] leading-relaxed">{p.text || t("This file has no readable text.")}</pre>}
        {p.kind === "pdf" && <>
          <iframe title={p.name} src={p.url} className={`hidden h-[75vh] w-full pxc border border-edge bg-white ${TOUCH ? "" : "md:block"}`} />
          <div className={`rounded-2xl bg-sunken p-4 text-sm ${TOUCH ? "" : "md:hidden"}`}><FileLink fileId={fileId} name={p.name} kind="pdf" className="btn btn-primary"><Icon name="file" size={14} /> {t("Open the PDF")}</FileLink></div>
        </>}
        {p.kind === "image" && <img src={p.url} alt={p.name} className="max-h-[75vh] max-w-full pxc border border-edge" />}
        <div className="mt-3 flex flex-wrap gap-2">
          {(p.kind === "pdf" || p.kind === "image") && <FileLink fileId={fileId} name={p.name} kind={p.kind} className={`btn btn-soft btn-sm ${p.kind === "pdf" ? `hidden ${TOUCH ? "" : "md:inline-flex"}` : ""}`}><Icon name="eye" size={14} /> {t("Full screen")}</FileLink>}
          <a className="btn btn-soft btn-sm" href={downloadUrl(fileId)} download={p.name}><Icon name="file" size={14} /> {t("Download {name}", { name: p.name })}</a>
        </div>
      </div>
    )}</Query>
  );
}

const site = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

export default function MaterialView() { const t = useT();
  const { id } = useParams();
  const { user } = useAuth();
  const staff = user?.role !== "student";
  const q = useQuery({ queryKey: ["material", id], queryFn: () => api.get(`/materials/${id}`) });
  return (
    <Query q={q}>{(m: any) => { const aside = staff || m.activities?.length > 0; return (
      <div>
        <PageHeader icon="book" tone="sky" back={staff ? "/teach/materials" : "/materials"} title={m.title} sub={<span className="flex flex-wrap items-center gap-2"><Chip tone="info">{m.course_name}</Chip>{m.topic_title && <Chip>{m.topic_title}</Chip>}<span>{t("Added {when}", { when: fmtDate(m.created_at) })}</span>{staff && !m.visible && <Chip tone="warn">{t("Hidden from students")}</Chip>}</span>} />
        <div className="row g-4 items-start">
          <div className={aside ? "col-lg-8 col-xl-9" : "col-12"}><Section>{m.description && <p className="mb-3 text-muted">{m.description}</p>}{m.link_url && videoOf(m.link_url) ? <div className="mb-4 max-w-4xl"><VideoPlayer url={m.link_url} title={m.title} /></div> : m.link_url && <a className="btn btn-primary mb-4 max-w-full" href={m.link_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={15} /><span className="truncate">{t("Open {site}", { site: site(m.link_url) })}</span></a>}{(m.file_id || m.body_text || !m.link_url) && <FilePreview fileId={m.file_id} fallbackText={m.body_text} />}</Section></div>
          {aside && <div className="col-lg-4 col-xl-3 side-pane"><div className="space-y-4">
            <Section title="Practise this" icon="puzzle" tone="lilac">
              {m.activities?.length ? (
                <ul className="space-y-2">{m.activities.map((a: any) => (
                  <li key={a.id}><Link className="flex items-center justify-between gap-2 pxc border border-edge p-2 hover:bg-sunken" to={staff ? `/teach/activities/${a.id}` : `/play/${a.id}`}>
                    <span className="font-semibold text-sm">{a.title}</span>{staff ? <Chip tone={a.status === "published" ? "success" : "warn"}>{t(a.status)}</Chip> : <Icon name="play" size={14} />}
                  </Link></li>))}</ul>
              ) : <p className="text-sm text-muted">{staff ? t("No activities made from this material yet.") : t("No practice activities for this material yet.")}</p>}
              {staff && <Link to={`/teach/activities?material=${m.id}`} className="btn btn-primary btn-sm mt-3 w-full"><Icon name="sparkle" size={14} /> {t("Make an activity")}</Link>}
            </Section>
            {staff && m.analysis && (
              <Section title="What we found in it" icon="search" tone="sky">
                <p className="text-xs text-muted mb-2">{t("Everything below comes straight from the material — nothing is added.")}</p>
                <ul className="text-sm space-y-1">
                  <li><b>{m.analysis.definitions?.length ?? 0}</b> {t("terms with definitions")}</li>
                  <li><b>{m.analysis.sequences?.length ?? 0}</b> {t("step-by-step processes")}</li>
                  <li><b>{m.analysis.categories?.length ?? 0}</b> {t("groupings")}</li>
                  <li><b>{m.analysis.facts?.length ?? 0}</b> {t("facts ·")} <b>{m.analysis.formulas?.length ?? 0}</b> {t("formulas")}</li>
                  <li><b>{m.analysis.wordCount ?? 0}</b> {t("words")}</li>
                </ul>
                {m.analysis.warnings?.map((w: string) => <p key={w} className="mt-2 pxc bg-warn-soft p-2 text-xs font-semibold">{w}</p>)}
              </Section>
            )}
            {staff && <Section title="Who has opened it" icon="eye" tone="sage">{m.views?.length ? <ul className="text-sm space-y-1">{m.views.map((v: any) => <li key={v.name} className="flex justify-between"><span>{v.name}</span><span className="text-muted">{v.count}× · {relTime(v.last_at)}</span></li>)}</ul> : <p className="text-sm text-muted">{t("No students have opened this yet.")}</p>}</Section>}
          </div></div>}
        </div>
      </div>
    ); }}</Query>
  );
}
