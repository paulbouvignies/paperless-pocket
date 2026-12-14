// Scanner multipage : photos prises une par une (ou choisies dans la galerie),
// recadrées et redressées, réordonnées, tournées, éventuellement passées en noir & blanc, puis assemblées
// en un seul PDF côté navigateur et envoyées à Paperless comme un seul document.

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, Crop, ImagePlus, RotateCw, Send, Trash2, X } from "lucide-react";
import { cleanPaper, detectPage, outputSize, refineQuad, warp, type Quad } from "../scan";
import { CropEditor } from "./CropEditor";
import { hasLiveCamera, LiveCamera } from "./LiveCamera";
import { Spinner, useToast } from "./ui";
import { useOffline } from "./Offline";
import { locale, t } from "../i18n";

interface ScanPage {
  id: number;
  blob: Blob; // JPEG déjà redimensionné et tourné
  url: string;
  width: number;
  height: number;
}

type Mode = "color" | "bw";

const MAX_SIDE = 2200; // ~250 dpi sur un A4 : net pour l'OCR, fichier raisonnable
const QUALITY = 0.82;

function loadImage(src: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(src);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(t("Unreadable image")));
    };
    img.src = url;
  });
}

const SOURCE_SIDE = 3000; // iOS limite la surface des canvas

function draw(img: HTMLImageElement, maxSide: number) {
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height); // l'orientation EXIF est appliquée par le navigateur
  return { canvas, ctx, data: () => ctx.getImageData(0, 0, canvas.width, canvas.height) };
}

/** Cherche la feuille sur une version réduite, puis ajuste ses bords sur une version plus grande. */
async function findPage(src: Blob, hint: Quad | null = null) {
  const img = await loadImage(src);
  const small = draw(img, 320).data();
  const quad = detectPage(small.data, small.width, small.height)?.quad ?? hint;
  if (!quad) return null;
  const large = draw(img, 1200).data();
  return refineQuad(large.data, large.width, large.height, quad);
}

/** Recadre et redresse, tourne (quarts de tour) et filtre une image, renvoie un JPEG. */
async function processImage(src: Blob, rotate: number, mode: Mode, quad: Quad | null) {
  const img = await loadImage(src);
  const page = draw(img, quad ? SOURCE_SIDE : MAX_SIDE);
  if (quad) {
    const from = page.data();
    const { width, height } = outputSize(quad, from.width, from.height, MAX_SIDE);
    const out = new ImageData(width, height);
    warp(from, quad, out);
    page.canvas.width = width;
    page.canvas.height = height;
    page.ctx.putImageData(out, 0, 0);
  }
  if (mode === "bw") {
    const px = page.data();
    cleanPaper(px.data, px.width, px.height);
    page.ctx.putImageData(px, 0, 0);
  }
  const quarter = ((rotate % 4) + 4) % 4;
  let canvas = page.canvas;
  if (quarter) {
    const { width: w, height: h } = page.canvas;
    canvas = document.createElement("canvas");
    canvas.width = quarter % 2 ? h : w;
    canvas.height = quarter % 2 ? w : h;
    const ctx = canvas.getContext("2d")!;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((quarter * Math.PI) / 2);
    ctx.drawImage(page.canvas, -w / 2, -h / 2);
  }
  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error(t("Could not encode the image")))), "image/jpeg", QUALITY),
  );
  return { blob, width: canvas.width, height: canvas.height };
}

async function buildPdf(pages: ScanPage[]) {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const A4_WIDTH = 595.28; // points
  for (const p of pages) {
    const jpg = await pdf.embedJpg(new Uint8Array(await p.blob.arrayBuffer()));
    const w = A4_WIDTH;
    const h = (p.height / p.width) * w;
    pdf.addPage([w, h]).drawImage(jpg, { x: 0, y: 0, width: w, height: h });
  }
  pdf.setCreator("paperless-pocket");
  return new Blob([await pdf.save()], { type: "application/pdf" });
}

const fileSize = (bytes: number) =>
  bytes < 1024 * 1024
    ? t("{n} KB", { n: Math.max(1, Math.round(bytes / 1024)) })
    : t("{n} MB", { n: (bytes / 1024 / 1024).toLocaleString(locale(), { maximumFractionDigits: 1 }) });

let nextId = 1;

export function Scanner({ onClose, onUpload }: { onClose: () => void; onUpload: (file: File, title?: string) => Promise<void> }) {
  const toast = useToast();
  const offline = useOffline();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  // Originaux conservés pour pouvoir changer de mode ou tourner sans perte.
  const originals = useRef(new Map<number, { src: Blob; rotate: number; quad: Quad | null }>());
  const [pages, setPages] = useState<ScanPage[]>([]);
  const [mode, setMode] = useState<Mode>("bw");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [cropping, setCropping] = useState<number | null>(null);
  const [preview, setPreview] = useState<ScanPage | null>(null);
  const [live, setLive] = useState(hasLiveCamera);

  // Libère les images à la fermeture.
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  useEffect(() => () => pagesRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  async function render(id: number, m: Mode): Promise<ScanPage> {
    const o = originals.current.get(id)!;
    const { blob, width, height } = await processImage(o.src, o.rotate, m, o.quad);
    return { id, blob, url: URL.createObjectURL(blob), width, height };
  }

  async function add(files: ArrayLike<Blob> | null, hint: Quad | null = null) {
    if (!files?.length) return;
    setBusy(t("Preparing pages…"));
    try {
      const added: ScanPage[] = [];
      for (const f of Array.from(files)) {
        if (!f.type.startsWith("image/")) continue;
        const id = nextId++;
        originals.current.set(id, { src: f, rotate: 0, quad: await findPage(f, hint) });
        added.push(await render(id, mode));
      }
      setPages((p) => [...p, ...added]);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  async function rerender(ids: number[], m: Mode) {
    setBusy(t("Updating…"));
    try {
      const fresh = new Map<number, ScanPage>();
      for (const id of ids) fresh.set(id, await render(id, m));
      setPages((list) =>
        list.map((p) => {
          const f = fresh.get(p.id);
          if (!f) return p;
          URL.revokeObjectURL(p.url);
          return f;
        }),
      );
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  const crop = (id: number, quad: Quad | null) => {
    originals.current.get(id)!.quad = quad;
    setCropping(null);
    rerender([id], mode);
  };
  const rotate = (id: number) => {
    const o = originals.current.get(id)!;
    o.rotate = (o.rotate + 1) % 4;
    rerender([id], mode);
  };
  const changeMode = (m: Mode) => {
    if (m === mode) return;
    setMode(m);
    rerender(
      pages.map((p) => p.id),
      m,
    );
  };
  const move = (i: number, d: -1 | 1) =>
    setPages((list) => {
      const j = i + d;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const remove = (id: number) =>
    setPages((list) => {
      const p = list.find((x) => x.id === id);
      if (p) URL.revokeObjectURL(p.url);
      originals.current.delete(id);
      return list.filter((x) => x.id !== id);
    });

  async function send() {
    if (!pages.length) return;
    setBusy(t("Creating the PDF…"));
    try {
      const pdf = await buildPdf(pages);
      const d = new Date();
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}h${String(d.getMinutes()).padStart(2, "0")}`;
      const name = `${(title.trim() || `Scan ${stamp}`).replace(/[\\/:*?"<>|]/g, "-")}.pdf`;
      setBusy(t("Sending…"));
      await onUpload(new File([pdf], name, { type: "application/pdf" }), title.trim() || undefined);
      onClose();
    } catch (e) {
      toast(t("Failed: {message}", { message: (e as Error).message }), "err");
      setBusy(null);
    }
  }

  const size = pages.reduce((s, p) => s + p.blob.size, 0);

  return (
    <div className="scanner" role="dialog" aria-label={t("Scan a document")}>
      <header className="scanner-head">
        <button className="icon-btn" onClick={() => (pages.length && !confirm(t("Discard this scan?")) ? null : onClose())} aria-label={t("Close")}>
          <X size={18} />
        </button>
        <div className="scanner-title">
          <strong>{t("Scanner")}</strong>
          <span className="muted small">
            {pages.length ? `${t("{n} page|{n} pages", { n: pages.length })} · ${fileSize(size)}` : t("One photo per page")}
          </span>
        </div>
        <div className="seg seg-sm">
          <button className={mode === "bw" ? "on" : ""} onClick={() => changeMode("bw")}>
            {t("Document")}
          </button>
          <button className={mode === "color" ? "on" : ""} onClick={() => changeMode("color")}>
            {t("Color")}
          </button>
        </div>
      </header>

      <div className="scanner-body">
        <div className="scan-grid">
          {pages.map((p, i) => (
            <div key={p.id} className="scan-page">
              <button className="scan-thumb" onClick={() => setPreview(p)} aria-label={t("View page {n}", { n: i + 1 })}>
                <img src={p.url} alt="" />
                <span className="scan-num">{i + 1}</span>
              </button>
              <div className="scan-tools">
                <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("Move page back")}>
                  <ArrowLeft size={15} />
                </button>
                <button className="icon-btn" onClick={() => rotate(p.id)} aria-label={t("Rotate page")}>
                  <RotateCw size={15} />
                </button>
                <button className="icon-btn" disabled={!!busy} onClick={() => setCropping(p.id)} aria-label={t("Adjust corners")} title={t("Adjust corners")}>
                  <Crop size={15} />
                </button>
                <button className="icon-btn bulk-del" onClick={() => remove(p.id)} aria-label={t("Delete page")}>
                  <Trash2 size={15} />
                </button>
                <button className="icon-btn" disabled={i === pages.length - 1} onClick={() => move(i, 1)} aria-label={t("Move page forward")}>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          ))}
          <button className="scan-add" onClick={() => (hasLiveCamera() ? setLive(true) : camera.current?.click())} disabled={!!busy}>
            <Camera size={26} />
            <span>{pages.length ? t("Next page") : t("Take the first page")}</span>
          </button>
        </div>
        <button className="link scan-gallery" onClick={() => gallery.current?.click()} disabled={!!busy}>
          <ImagePlus size={15} /> {t("Add from gallery")}
        </button>
      </div>

      <footer className="scanner-foot">
        <input
          className="scan-name"
          placeholder={t("Title (optional)")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className="btn btn-primary" disabled={!pages.length || !!busy || offline} onClick={send}>
          {busy ? <Spinner size={15} /> : <Send size={15} />}
          {busy ?? (offline ? t("Offline") : pages.length > 1 ? t("Send ({n} page)|Send ({n} pages)", { n: pages.length }) : t("Send"))}
        </button>
      </footer>

      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { setLive(false); add(e.target.files && Array.from(e.target.files)); e.target.value = ""; }} />
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => { setLive(false); add(e.target.files && Array.from(e.target.files)); e.target.value = ""; }} />

      {live && (
        <LiveCamera
          count={pages.length}
          last={pages[pages.length - 1]?.url}
          busy={!!busy}
          onPhoto={(photo, quad) => add([photo], quad)}
          onGallery={() => gallery.current?.click()}
          onNative={() => camera.current?.click()}
          onClose={() => setLive(false)}
        />
      )}

      {cropping !== null && (
        <CropEditor
          src={originals.current.get(cropping)!.src}
          quad={originals.current.get(cropping)!.quad}
          detect={() => findPage(originals.current.get(cropping)!.src)}
          onApply={(q) => crop(cropping, q)}
          onClose={() => setCropping(null)}
        />
      )}

      {preview && (
        <div className="scan-preview" onClick={() => setPreview(null)}>
          <img src={preview.url} alt="" />
        </div>
      )}
    </div>
  );
}
