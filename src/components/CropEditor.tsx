import { useEffect, useRef, useState } from "react";
import { Check, Maximize, ScanSearch, X } from "lucide-react";
import { FULL, isConvex, type Point, type Quad } from "../scan";
import { t, type Key } from "../i18n";

const NAMES: Key[] = ["Top left corner", "Top right corner", "Bottom right corner", "Bottom left corner"];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Photo with its four page corners, to drag or to move with the arrow keys. */
export function CropEditor({ src, quad, detect, onApply, onClose }: { src: Blob; quad: Quad | null; detect: () => Promise<Quad | null>; onApply: (q: Quad | null) => void; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [q, setQ] = useState<Quad>(quad ?? FULL);
  const [active, setActive] = useState<number | null>(null);
  const [missed, setMissed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const u = URL.createObjectURL(src);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [src]);

  const place = (i: number, to: (p: Point) => Point) =>
    setQ((old) => {
      const next = old.map((p, j) => (j === i ? to(p) : p)) as Quad;
      return isConvex(next) ? next : old;
    });
  const drag = (i: number) => (e: React.PointerEvent) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = box.current!.getBoundingClientRect();
    place(i, () => ({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }));
  };
  const key = (i: number) => (e: React.KeyboardEvent) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    place(i, (p) => ({ x: clamp(p.x + d[0] * 0.01), y: clamp(p.y + d[1] * 0.01) }));
  };
  const find = async () => {
    const found = await detect().catch(() => null);
    setMissed(!found);
    if (found) setQ(found);
  };
  const full = q.every((p, i) => p.x === FULL[i].x && p.y === FULL[i].y);

  return (
    <div className="crop" role="dialog" aria-label={t("Adjust corners")}>
      <div className="crop-stage">
        <div className="crop-box" ref={box}>
          {url && <img src={url} alt="" draggable={false} />}
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            <path d={`M0 0H1V1H0Z M${q.map((p) => `${p.x} ${p.y}`).join("L")}Z`} fillRule="evenodd" className="crop-shade" />
            <polygon points={q.map((p) => `${p.x},${p.y}`).join(" ")} className="crop-line" />
          </svg>
          {q.map((p, i) => (
            <button
              key={i}
              className="crop-handle"
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              aria-label={t(NAMES[i])}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setActive(i);
              }}
              onLostPointerCapture={() => setActive(null)}
              onPointerMove={drag(i)}
              onKeyDown={key(i)}
            />
          ))}
          {active !== null && url && <Loupe url={url} at={q[active]} box={box.current!} />}
        </div>
      </div>
      {missed && (
        <p className="crop-note" role="status">
          {t("No page found. Place the corners by hand.")}
        </p>
      )}
      <div className="crop-foot">
        <button className="btn" onClick={find}>
          <ScanSearch size={15} /> {t("Detect")}
        </button>
        <button className="btn" onClick={onClose}>
          <X size={15} /> {t("Cancel")}
        </button>
        <button className="btn" onClick={() => setQ(FULL)} disabled={full}>
          <Maximize size={15} /> {t("Whole photo")}
        </button>
        <button className="btn btn-primary" onClick={() => onApply(full ? null : q)}>
          <Check size={15} /> {t("Apply")}
        </button>
      </div>
    </div>
  );
}

const LOUPE = 120;
const ZOOM = 3;

/** Enlarged view of the corner, which the finger hides. It stays on the other side of the photo. */
function Loupe({ url, at, box }: { url: string; at: Point; box: HTMLElement }) {
  const { width, height } = box.getBoundingClientRect();
  return (
    <div
      className="crop-loupe"
      aria-hidden="true"
      style={{
        [at.x < 0.5 ? "right" : "left"]: 8,
        top: 8,
        backgroundImage: `url(${url})`,
        backgroundSize: `${width * ZOOM}px ${height * ZOOM}px`,
        backgroundPosition: `${LOUPE / 2 - at.x * width * ZOOM}px ${LOUPE / 2 - at.y * height * ZOOM}px`,
      }}
    />
  );
}
