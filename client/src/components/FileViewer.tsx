// Full-screen viewer for PDFs and pictures, inside Upwise.
// Why not a new tab: installed on a phone, Upwise has no browser bar, so a file opened with target="_blank"
// had no way back and students had to restart the app. This always has a Close button, and Back/Escape close it too.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon, Spinner } from "./ui";
import { useT } from "../lib/i18n";

const ext = (name?: string | null) => name?.split(".").pop()?.toLowerCase() ?? "";
export const viewerKind = (name?: string | null): "pdf" | "image" | null =>
  ext(name) === "pdf" ? "pdf" : ["png", "jpg", "jpeg", "webp"].includes(ext(name)) ? "image" : null;
const fileUrl = (id: string) => `/api/files/${id}`;
/** `download=1` makes the server send it as an attachment, so it never replaces the app's own page. */
export const downloadUrl = (id: string) => `${fileUrl(id)}?download=1`;

/** Opens a stored file in the viewer. Files that can't be shown here (e.g. Word) are downloaded instead. */
export function FileLink({ fileId, name, kind, className, children, onOpen, label }: {
  fileId: string; name: string; kind?: "pdf" | "image"; className?: string; children: React.ReactNode; onOpen?: () => void; label?: string;
}) {
  const [open, setOpen] = useState(false);
  const k = kind ?? viewerKind(name);
  // The viewer gets its own history entry, so the phone's Back button closes it instead of leaving the homework.
  useEffect(() => {
    if (!open) return;
    const back = () => setOpen(false);
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [open]);
  const close = useCallback(() => { if (window.history.state?.fileViewer) window.history.back(); else setOpen(false); }, []);
  if (!k) return <a className={className} href={downloadUrl(fileId)} download={name} aria-label={label} onClick={onOpen}>{children}</a>;
  return <>
    <button type="button" className={className} aria-label={label} aria-haspopup="dialog"
      onClick={() => { onOpen?.(); window.history.pushState({ ...window.history.state, fileViewer: true }, ""); setOpen(true); }}>{children}</button>
    {open && <Viewer fileId={fileId} name={name} kind={k} onClose={close} />}
  </>;
}

const ZOOMS = [1, 1.5, 2, 3];
function Viewer({ fileId, name, kind, onClose }: { fileId: string; name: string; kind: "pdf" | "image"; onClose: () => void }) {
  const t = useT();
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [zoom, setZoom] = useState(0);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const root = document.getElementById("root");
    const overflow = document.body.style.overflow;
    root?.setAttribute("inert", ""); // keeps keyboard and screen readers in the viewer
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => { window.removeEventListener("keydown", key); root?.removeAttribute("inert"); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={name} className="fixed inset-0 z-[70] flex flex-col bg-sunken" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-2 border-b-2 border-edge bg-surface px-3 py-2"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.5rem)", paddingLeft: "calc(env(safe-area-inset-left) + 0.75rem)", paddingRight: "calc(env(safe-area-inset-right) + 0.75rem)" }}>
        <button ref={closeBtn} type="button" className="btn btn-primary min-h-[2.75rem]" onClick={onClose}><Icon name="close" size={14} /> {t("Close")}</button>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{name}</span>
        <button type="button" className="btn btn-soft btn-icon h-11 w-11 text-xl" disabled={zoom === 0} onClick={() => setZoom((z) => z - 1)} aria-label={t("Zoom out")}>−</button>
        <button type="button" className="btn btn-soft btn-icon h-11 w-11 text-xl" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => z + 1)} aria-label={t("Zoom in")}>+</button>
      </div>
      <div className="flex-1 overflow-auto overscroll-contain p-2 sm:p-4" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1rem)" }} tabIndex={0} aria-label={t("File contents")}>
        {kind === "image"
          ? <img src={fileUrl(fileId)} alt={name} className="mx-auto block h-auto max-w-none bg-white" style={{ width: `min(${ZOOMS[zoom] * 100}%, ${ZOOMS[zoom] * 60}rem)` }} />
          : <PdfPages fileId={fileId} name={name} zoom={ZOOMS[zoom]} />}
      </div>
    </div>, document.body);
}

function PdfPages({ fileId, name, zoom }: { fileId: string; name: string; zoom: number }) {
  const t = useT();
  const [doc, setDoc] = useState<any>(null);
  const [ratio, setRatio] = useState(1.414); // page height ÷ width, until each page reports its own
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false; let task: any;
    (async () => {
      try {
        // Loaded only when a PDF is opened. The "legacy" build also runs on older iPhones and Android phones.
        const [pdfjs, worker] = await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")]);
        if (gone) return;
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        task = pdfjs.getDocument({ url: fileUrl(fileId), cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, standardFontDataUrl: "/pdfjs/standard_fonts/", wasmUrl: "/pdfjs/wasm/" });
        const d = await task.promise;
        const v = (await d.getPage(1)).getViewport({ scale: 1 });
        if (!gone) { setRatio(v.height / v.width); setDoc(d); }
      } catch (e) { if (!gone) { console.error("[pdf]", e); setFailed(true); } }
    })();
    return () => { gone = true; void task?.destroy(); };
  }, [fileId]);
  if (failed) return <div role="alert" className="mx-auto max-w-md rounded-2xl bg-surface p-4 text-center">
    <p className="mb-3">{t("This PDF couldn't be shown here. You can download it instead.")}</p>
    <a className="btn btn-primary" href={downloadUrl(fileId)} download={name}><Icon name="file" size={14} /> {t("Download {name}", { name })}</a></div>;
  if (!doc) return <Spinner label="Opening the file…" />;
  return <div className="mx-auto space-y-3" style={{ width: `min(${zoom * 100}%, ${zoom * 60}rem)` }}>
    {Array.from({ length: doc.numPages }, (_, i) => <PdfPage key={i} doc={doc} n={i + 1} ratio={ratio} zoom={zoom} />)}
  </div>;
}

/** Draws a page only while it is near the screen, so a long book doesn't run a phone out of memory. */
function PdfPage({ doc, n, ratio, zoom }: { doc: any; n: number; ratio: number; zoom: number }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null); const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false); const [own, setOwn] = useState(ratio);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "800px 0px" });
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    io.observe(box.current!); ro.observe(box.current!);
    return () => { io.disconnect(); ro.disconnect(); };
  }, []);
  useEffect(() => {
    if (!near || !width) return;
    let gone = false; let job: any;
    const c = canvas.current!;
    (async () => {
      try {
        const page = await doc.getPage(n);
        if (gone) return;
        const base = page.getViewport({ scale: 1 });
        setOwn(base.height / base.width);
        // Sharp on phone screens, but capped: iPhones refuse very large canvases.
        const want = (width / base.width) * Math.min(window.devicePixelRatio || 1, 3);
        const scale = Math.min(want, Math.sqrt(12_000_000 / (base.width * base.height)));
        const viewport = page.getViewport({ scale });
        c.width = Math.floor(viewport.width); c.height = Math.floor(viewport.height);
        job = page.render({ canvas: c, viewport });
        await job.promise;
      } catch (e: any) { if (!gone && e?.name !== "RenderingCancelledException") console.error("[pdf page]", n, e); }
    })();
    return () => { gone = true; job?.cancel(); c.width = 0; c.height = 0; };
  }, [near, width, doc, n, zoom]);
  return <div ref={box} className="relative w-full bg-white shadow" style={{ aspectRatio: `1 / ${own}` }}>
    <canvas ref={canvas} role="img" aria-label={t("Page {n} of {total}", { n, total: doc.numPages })} className="absolute inset-0 h-full w-full" /></div>;
}
