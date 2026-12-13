// Lecteur de documents : toutes les pages d'un PDF rendues avec pdf.js, à la largeur
// du conteneur (plus de PDF coupé ni de première page seule sur iPhone).
// Les images s'affichent telles quelles. Fonctionne hors ligne (blob de la copie locale).

import { useEffect, useRef, useState } from "react";
import { Download, Maximize2, Minimize2, Minus, Plus } from "lucide-react";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.min.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Spinner } from "./ui";
import { t } from "../i18n";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export { workerUrl };

export const loadPdf = async (blob: Blob): Promise<PDFDocumentProxy> =>
  pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;

// Limites mémoire (iOS plafonne la surface des canvas).
const MAX_DPR = 2;
const MAX_CANVAS_PIXELS = 12_000_000;

function Page({ pdf, index, width }: { pdf: PDFDocumentProxy; index: number; width: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const [visible, setVisible] = useState(index < 2);

  useEffect(() => {
    let cancelled = false;
    pdf.getPage(index + 1).then((p) => {
      const vp = p.getViewport({ scale: 1 });
      if (!cancelled) setRatio(vp.height / vp.width);
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, index]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !width || !canvas.current) return;
    let task: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | null = null;
    let cancelled = false;
    (async () => {
      const page = await pdf.getPage(index + 1);
      if (cancelled || !canvas.current) return;
      const base = page.getViewport({ scale: 1 });
      let dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const cssScale = width / base.width;
      if (base.width * cssScale * dpr * base.height * cssScale * dpr > MAX_CANVAS_PIXELS)
        dpr = Math.sqrt(MAX_CANVAS_PIXELS / (base.width * base.height)) / cssScale;
      const vp = page.getViewport({ scale: cssScale * dpr });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      task = page.render({ canvasContext: c.getContext("2d")!, viewport: vp });
      await task.promise.catch(() => {});
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, index, width, visible]);

  return (
    <div ref={wrap} className="pdf-page" style={{ width, height: width * ratio }}>
      {visible ? <canvas ref={canvas} /> : null}
      <span className="pdf-page-num">{index + 1}</span>
    </div>
  );
}

export function DocViewer({ blob, title, onDownload }: { blob: Blob; title: string; onDownload: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fitWidth, setFitWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const [current, setCurrent] = useState(1);
  const isPdf = blob.type === "application/pdf" || blob.type === "";
  const isImage = blob.type.startsWith("image/");
  const [imgUrl, setImgUrl] = useState<string | null>(null);

  // Chargement du document
  useEffect(() => {
    setPdf(null);
    setError(null);
    if (isImage) {
      const u = URL.createObjectURL(blob);
      setImgUrl(u);
      return () => URL.revokeObjectURL(u);
    }
    if (!isPdf) return;
    let doc: PDFDocumentProxy | null = null;
    let cancelled = false;
    loadPdf(blob)
      .then((d) => {
        doc = d;
        if (cancelled) d.destroy();
        else setPdf(d);
      })
      .catch((e) => !cancelled && setError((e as Error).message || t("Unreadable PDF")));
    return () => {
      cancelled = true;
      doc?.destroy();
    };
  }, [blob, isPdf, isImage]);

  // Largeur disponible : mesurée sur le cadre du lecteur (pas sur le contenu zoomé),
  // et seulement quand elle change vraiment.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const next = Math.max(200, Math.floor(el.clientWidth) - 26);
        setFitWidth((prev) => (Math.abs(prev - next) > 2 ? next : prev));
      }, 80);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(timer);
    };
  }, []);

  // Page courante
  useEffect(() => {
    const el = box.current;
    if (!el || !pdf) return;
    const onScroll = () => {
      const pages = el.querySelectorAll<HTMLElement>(".pdf-page");
      const mid = el.scrollTop + el.clientHeight / 3;
      let n = 1;
      pages.forEach((p, i) => {
        if (p.offsetTop <= mid) n = i + 1;
      });
      setCurrent(n);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [pdf]);

  // Échap quitte le plein écran ; le défilement de la page est bloqué pendant ce temps.
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setFull(false);
      }
    };
    window.addEventListener("keydown", onKey, true);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = "";
    };
  }, [full]);

  const width = Math.round(fitWidth * zoom);
  const setZ = (z: number) => setZoom(Math.min(4, Math.max(0.5, Math.round(z * 100) / 100)));

  return (
    <div ref={frame} className={`viewer ${full ? "viewer-full" : ""}`}>
      <div className="viewer-bar">
        <span className="viewer-info">
          {pdf ? t("Page {page} / {total}", { page: current, total: pdf.numPages }) : isImage ? t("Image") : ""}
        </span>
        <div className="viewer-tools">
          <button className="icon-btn" onClick={() => setZ(zoom - 0.25)} aria-label={t("Zoom out")} title={t("Zoom out")}>
            <Minus size={15} />
          </button>
          <button className="viewer-zoom" onClick={() => setZoom(1)} title={t("Fit to width")}>
            {Math.round(zoom * 100)} %
          </button>
          <button className="icon-btn" onClick={() => setZ(zoom + 0.25)} aria-label={t("Zoom in")} title={t("Zoom in")}>
            <Plus size={15} />
          </button>
          <button
            className="icon-btn"
            onClick={() => setFull(!full)}
            aria-label={full ? t("Exit full screen") : t("Full screen")}
            title={full ? t("Exit full screen") : t("Full screen")}
          >
            {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </div>
      <div ref={box} className="viewer-scroll" aria-label={title}>
        {error ? (
          <div className="preview-error center-pad">
            <div>{t("Cannot display this PDF: {message}", { message: error })}</div>
            <button className="btn btn-sm" onClick={onDownload}>
              <Download size={14} /> {t("Download")}
            </button>
          </div>
        ) : isImage ? (
          imgUrl && <img className="viewer-img" src={imgUrl} alt={title} style={{ width: width || undefined }} />
        ) : !isPdf ? (
          <div className="preview-error center-pad">
            <div>{t("No preview for this type of file.")}</div>
            <button className="btn btn-sm" onClick={onDownload}>
              <Download size={14} /> {t("Download")}
            </button>
          </div>
        ) : !pdf || !fitWidth ? (
          <div className="center-pad">
            <Spinner size={24} />
          </div>
        ) : (
          Array.from({ length: pdf.numPages }, (_, i) => <Page key={i} pdf={pdf} index={i} width={width} />)
        )}
      </div>
    </div>
  );
}
