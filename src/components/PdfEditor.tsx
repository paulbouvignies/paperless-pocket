// Page editor: rotate, reorder, remove pages, split into several documents.
// Paperless can also edit a file in place, but then the removed pages are lost for good.
// Here the result is always a new document and the original goes to the trash.

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, RotateCw, Scissors, Trash2, Undo2, X } from "lucide-react";
import { bulkEdit, netBlob, type Doc, type PdfOperation } from "../api";
import { t } from "../i18n";
import { loadPdf } from "./PdfViewer";
import { Spinner, useToast } from "./ui";

interface PageState {
  n: number; // page number in the original file, from 1
  url: string;
  rotate: number; // degrees, added to the rotation of the original page
  removed: boolean;
  cut: boolean; // a new document starts after this page
}

const THUMB = 300;

export function toOperations(pages: Omit<PageState, "url">[]): PdfOperation[] {
  const out: PdfOperation[] = [];
  let doc = 0;
  let cut = false;
  for (const p of pages) {
    if (!p.removed) {
      if (cut && out.length) doc++;
      cut = false;
      out.push({ page: p.n, rotate: p.rotate, doc });
    }
    cut = cut || p.cut;
  }
  return out;
}

export function PdfEditor({ doc, onClose, onDone }: { doc: Doc; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [pages, setPages] = useState<PageState[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      // The operations apply to the original file, not to the archived version shown in the viewer.
      const pdf = await loadPdf(await netBlob(`/api/documents/${doc.id}/preview/?original=true`));
      try {
        for (let n = 1; n <= pdf.numPages && !cancelled; n++) {
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: THUMB / Math.max(base.width, base.height) });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
          const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.8));
          page.cleanup();
          if (cancelled || !blob) continue;
          const url = URL.createObjectURL(blob);
          urls.push(url);
          setPages((list) => [...list, { n, url, rotate: 0, removed: false, cut: false }]);
        }
        if (!cancelled) setReady(true);
      } finally {
        pdf.destroy();
      }
    })().catch((e) => !cancelled && setError((e as Error).message || t("Unreadable PDF")));
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
      setPages([]);
      setReady(false);
    };
  }, [doc.id]);

  const patch = (i: number, p: Partial<PageState>) => setPages((list) => list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) =>
    setPages((list) => {
      const next = [...list];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });

  const operations = toOperations(pages);
  const count = operations.length ? operations[operations.length - 1].doc + 1 : 0;
  const changed =
    ready && (count > 1 || operations.length !== pages.length || operations.some((o, i) => o.page !== i + 1 || o.rotate !== 0));
  const lost = [doc.notes.length > 0 && t("notes"), doc.archive_serial_number && t("archive number")].filter(Boolean).join(", ");

  async function apply() {
    setBusy(true);
    try {
      await bulkEdit([doc.id], { method: "edit_pdf", parameters: { operations, update_document: false, delete_original: true, include_metadata: true } });
      toast(t("Processing pages… Follow it on the Imports page."), "info");
      qc.invalidateQueries({ queryKey: ["tasks"] });
      onDone();
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(false);
    }
  }

  return (
    <div className="scanner" role="dialog" aria-label={t("Edit pages")}>
      <header className="scanner-head">
        <button className="icon-btn" onClick={() => (!changed || confirm(t("Unsaved changes. Continue anyway?"))) && onClose()} aria-label={t("Close")}>
          <X size={18} />
        </button>
        <div className="scanner-title">
          <strong>{t("Edit pages")}</strong>
          <span className="muted small ellipsis">{doc.title}</span>
        </div>
        {!ready && !error && <Spinner size={18} />}
      </header>
      <div className="scanner-body">
        {error && <div className="empty">{error}</div>}
        <div className="scan-grid">
          {pages.map((p, i) => (
            <div key={p.n} className={`scan-page ${p.removed ? "pdf-removed" : ""} ${p.cut && i < pages.length - 1 ? "pdf-cut" : ""}`}>
              <div className="scan-thumb pdf-thumb">
                <img src={p.url} alt={t("Page {n}", { n: p.n })} style={{ transform: `rotate(${p.rotate}deg)` }} />
                <span className="scan-num">{p.n}</span>
              </div>
              <div className="scan-tools">
                <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("Move page back")} title={t("Move page back")}>
                  <ArrowLeft size={15} />
                </button>
                <button className="icon-btn" disabled={p.removed} onClick={() => patch(i, { rotate: (p.rotate + 90) % 360 })} aria-label={t("Rotate page")} title={t("Rotate page")}>
                  <RotateCw size={15} />
                </button>
                <button
                  className={`icon-btn ${p.removed ? "" : "bulk-del"}`}
                  onClick={() => patch(i, { removed: !p.removed })}
                  aria-label={p.removed ? t("Keep page") : t("Delete page")}
                  title={p.removed ? t("Keep page") : t("Delete page")}
                >
                  {p.removed ? <Undo2 size={15} /> : <Trash2 size={15} />}
                </button>
                <button
                  className={`icon-btn ${p.cut ? "icon-on" : ""}`}
                  disabled={i === pages.length - 1}
                  aria-pressed={p.cut}
                  onClick={() => patch(i, { cut: !p.cut })}
                  aria-label={t("Split after this page")}
                  title={t("Split after this page")}
                >
                  <Scissors size={15} />
                </button>
                <button className="icon-btn" disabled={i === pages.length - 1} onClick={() => move(i, 1)} aria-label={t("Move page forward")} title={t("Move page forward")}>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <footer className="scanner-foot pdf-foot">
        <div className="small muted">
          {ready && !operations.length
            ? t("Keep at least one page.")
            : t("Creates {n} new document. The original goes to the trash.|Creates {n} new documents. The original goes to the trash.", { n: Math.max(1, count) })}
          {lost && ` ${t("Not copied: {list}.", { list: lost })}`}
        </div>
        <button className="btn btn-primary" disabled={!changed || !operations.length || busy} onClick={apply}>
          {busy ? <Spinner size={15} /> : <Check size={15} />} {t("Apply")}
        </button>
      </footer>
    </div>
  );
}
