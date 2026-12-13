import { useEffect, useRef, useState } from "react";
import { Check, Maximize, X } from "lucide-react";
import { FULL, isConvex, type Point, type Quad } from "../scan";
import { t, type Key } from "../i18n";

const NAMES: Key[] = ["Top left corner", "Top right corner", "Bottom right corner", "Bottom left corner"];
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Photo with its four page corners, to drag or to move with the arrow keys. */
export function CropEditor({ src, quad, onApply, onClose }: { src: Blob; quad: Quad | null; onApply: (q: Quad | null) => void; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [q, setQ] = useState<Quad>(quad ?? FULL);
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
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={drag(i)}
              onKeyDown={key(i)}
            />
          ))}
        </div>
      </div>
      <div className="crop-foot">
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
