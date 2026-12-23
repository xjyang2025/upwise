// What a parent sees when a tutor shares a progress report. No account needed.
import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useLang } from "../../lib/i18n";
import { LangPicker } from "../../components/LangPicker";
import { Icon, Logo, Spinner, useToast } from "../../components/ui";
import { Spot } from "../../components/Scenery";
import { printSheet, ReportSheet, sheetToPdf } from "../../components/ReportSheet";

export default function SharedReport() {
  const { token } = useParams(); const { lang, setLang, t } = useLang();
  const q = useQuery({ queryKey: ["shared-report", token], queryFn: () => api.get<any>(`/shared/reports/${token}`), retry: false, refetchOnWindowFocus: false, staleTime: Infinity });
  const ref = useRef<HTMLDivElement>(null), toast = useToast(); const [busy, setBusy] = useState(false);
  // Opens in the language the tutor wrote it in; the switch changes the headings.
  useEffect(() => { if (q.data) setLang(q.data.lang); }, [q.data?.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (q.data) document.title = `${q.data.title} · ${q.data.student_name}`; }, [q.data]);
  const save = async () => { setBusy(true); try { await sheetToPdf(ref.current!, `${q.data.student_name} ${q.data.period_from} ${q.data.period_to}.pdf`); } catch { toast.err("The PDF couldn't be made. Try Print, then Save as PDF."); } finally { setBusy(false); } };
  return (
    <div className="min-h-screen px-3 pb-12 sm:px-6">
      <header className="mx-auto flex max-w-[50rem] flex-wrap items-center gap-2 py-4"><span className="flex-1"><Logo size={30} /></span><LangPicker />
        {q.data && <><button className="btn btn-soft btn-sm" onClick={printSheet}><Icon name="print" size={14} />{t("Print")}</button><button className="btn btn-primary btn-sm" disabled={busy} onClick={save}><Icon name="download" size={14} />{t(busy ? "Preparing…" : "Download PDF")}</button></>}</header>
      <main>{q.isLoading ? <div className="mx-auto max-w-[50rem]"><Spinner /></div> : q.data ? <ReportSheet r={q.data} lang={lang} sheetRef={ref} />
        : <div className="card mx-auto mt-10 flex max-w-lg flex-col items-center px-6 py-10 text-center"><Spot name="mail" size={150} /><h1 className="h2 mt-3 text-xl">{t("This report isn't available")}</h1><p className="mt-1 text-muted">{t("The link may have ended. Ask the tutor for a new one.")}</p></div>}</main>
    </div>
  );
}
