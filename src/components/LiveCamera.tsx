import { useEffect, useRef, useState } from "react";
import { Camera, Check, ImagePlus, X, Zap, ZapOff } from "lucide-react";
import { detectPage, quadArea, quadDistance, touchesBorder, type Quad } from "../scan";
import { setPrefs, usePrefs } from "../prefs";
import { t, type Key } from "../i18n";
import { Spinner } from "./ui";

/** Phones and tablets only: a webcam is a poor scanner, computers keep the file picker. */
export const hasLiveCamera = () => !!navigator.mediaDevices?.getUserMedia && matchMedia("(pointer: coarse)").matches;

const DETECT_SIDE = 320;
const HOLD = 900; // ms without moving before the automatic photo
const STILL = 0.014; // largest corner movement that counts as "not moving"
const LOST = 450; // ms without a page before the outline disappears

type Torch = MediaTrackCapabilities & { torch?: boolean };
interface PhotoCapture {
  takePhoto(): Promise<Blob>;
}

const HINTS = {
  search: "Place the page in the frame",
  closer: "Move closer",
  whole: "Show the whole page",
  hold: "Hold still…",
  ready: "Page found",
  next: "Next page, or done",
} satisfies Record<string, Key>;

/** Camera view that outlines the page as it moves, and takes the photo by itself once it is still. */
export function LiveCamera({
  count,
  last,
  busy,
  onPhoto,
  onGallery,
  onNative,
  onClose,
}: {
  count: number;
  last?: string;
  busy: boolean;
  onPhoto: (photo: Blob, quad: Quad | null) => void;
  onGallery: () => void;
  onNative: () => void;
  onClose: () => void;
}) {
  const auto = usePrefs().scanAuto;
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState({ w: 3, h: 4 });
  const [quad, setQuad] = useState<Quad | null>(null);
  const [hint, setHint] = useState<keyof typeof HINTS>("search");
  const [progress, setProgress] = useState(0);
  const [torch, setTorch] = useState<boolean | null>(null); // null: this camera has no light
  const [flash, setFlash] = useState(0);
  const shooting = useRef(false);
  const live = useRef<Quad | null>(null);
  /** Page already taken: the next automatic photo waits until it leaves or moves away. */
  const taken = useRef<Quad | null>(null);
  const props = useRef({ auto, busy, onPhoto });
  props.current = { auto, busy, onPhoto };

  // Camera stream. The system stops it in the background: start again on return.
  useEffect(() => {
    let closed = false;
    let starting = false;
    const stop = () => {
      track.current?.stop();
      track.current = null;
    };
    const start = async () => {
      if (starting || track.current?.readyState === "live") return;
      starting = true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        });
        track.current = stream.getVideoTracks()[0];
        if (closed || !video.current) return stop();
        video.current.srcObject = stream;
        await video.current.play().catch(() => {});
        setTorch((track.current?.getCapabilities?.() as Torch | undefined)?.torch ? false : null);
        setFailed(false);
      } catch {
        if (!closed) setFailed(true);
      } finally {
        starting = false;
      }
    };
    const visible = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };
    start();
    document.addEventListener("visibilitychange", visible);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", visible);
      stop();
    };
  }, []);

  async function shoot() {
    const v = video.current;
    if (!v?.videoWidth || shooting.current || props.current.busy) return;
    shooting.current = true;
    const outline = live.current;
    setFlash((n) => n + 1);
    navigator.vibrate?.(30);
    try {
      const photo = await grab(v, track.current);
      taken.current = outline;
      props.current.onPhoto(photo, outline);
    } finally {
      shooting.current = false;
    }
  }
  const shootRef = useRef(shoot);
  shootRef.current = shoot;

  // Detection loop. It leaves the processor at least half of the time for the interface.
  useEffect(() => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = "high";
    let timer = 0;
    let seen = 0;
    let anchor: { quad: Quad; since: number } | null = null;
    const step = () => {
      const begin = performance.now();
      const v = video.current;
      if (v?.videoWidth && !props.current.busy && !shooting.current) {
        const k = DETECT_SIDE / Math.max(v.videoWidth, v.videoHeight);
        const w = Math.round(v.videoWidth * k);
        const h = Math.round(v.videoHeight * k);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
          ctx.imageSmoothingQuality = "high";
        }
        ctx.drawImage(v, 0, 0, w, h);
        look(detectPage(ctx.getImageData(0, 0, w, h).data, w, h), begin);
      } else anchor = null;
      timer = window.setTimeout(step, Math.max(60, performance.now() - begin));
    };
    const look = (found: ReturnType<typeof detectPage>, now: number) => {
      if (!found) {
        anchor = null;
        setProgress(0);
        if (now - seen > LOST) {
          live.current = null;
          taken.current = null;
          setQuad(null);
          setHint("search");
        }
        return;
      }
      seen = now;
      const q = found.quad;
      // Small movements are smoothed, large ones followed at once.
      const old = live.current;
      const shown = old && quadDistance(old, q) < 0.04 ? (q.map((p, i) => ({ x: (p.x + old[i].x) / 2, y: (p.y + old[i].y) / 2 })) as Quad) : q;
      live.current = shown;
      setQuad(shown);
      if (!anchor || quadDistance(anchor.quad, q) > STILL) anchor = { quad: q, since: now };

      if (taken.current && quadDistance(taken.current, q) > 0.15) taken.current = null;
      const cut = touchesBorder(q);
      const small = quadArea(q) < 0.2;
      const good = !cut && !small && !taken.current && found.score > 0.64;
      const held = good && props.current.auto ? Math.min(1, (now - anchor.since) / HOLD) : 0;
      setProgress(held);
      setHint(taken.current ? "next" : cut ? "whole" : small ? "closer" : props.current.auto ? "hold" : "ready");
      if (held >= 1) {
        anchor = null;
        setProgress(0);
        shootRef.current();
      }
    };
    step();
    return () => clearTimeout(timer);
  }, []);

  const light = async () => {
    const on = !torch;
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
      setTorch(on);
    } catch {
      setTorch(null);
    }
  };

  return (
    <div className="live" role="dialog" aria-label={t("Camera")}>
      <div className="live-head">
        <button className="live-btn" onClick={onClose} aria-label={t("Close the camera")}>
          <X size={20} />
        </button>
        {!failed && (
          <button className={`live-pill${auto ? " on" : ""}`} aria-pressed={auto} onClick={() => setPrefs({ scanAuto: !auto })}>
            {auto ? t("Automatic") : t("Manual")}
          </button>
        )}
        {torch === null ? (
          <span className="live-btn" aria-hidden="true" />
        ) : (
          <button className="live-btn" aria-pressed={torch} onClick={light} aria-label={t("Torch")}>
            {torch ? <Zap size={20} /> : <ZapOff size={20} />}
          </button>
        )}
      </div>

      <div className="live-view">
        {failed ? (
          <div className="live-failed">
            <p>{t("The camera is not available. Allow it in the browser settings, or use the camera app.")}</p>
            <button className="btn btn-primary" onClick={onNative}>
              <Camera size={15} /> {t("Use the camera app")}
            </button>
          </div>
        ) : (
          <>
            <video
              ref={video}
              muted
              playsInline
              autoPlay
              onResize={(e) => setSize({ w: e.currentTarget.videoWidth || 3, h: e.currentTarget.videoHeight || 4 })}
              onLoadedMetadata={(e) => setSize({ w: e.currentTarget.videoWidth || 3, h: e.currentTarget.videoHeight || 4 })}
            />
            {/* Same size and "contain" fit as the video, so both always line up. */}
            <svg viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
              {quad && <polygon className="live-quad" points={quad.map((p) => `${p.x * size.w},${p.y * size.h}`).join(" ")} />}
            </svg>
            <p className="live-hint" role="status">
              {busy ? t("Preparing pages…") : t(HINTS[hint])}
            </p>
            {flash > 0 && <div key={flash} className="live-flash" />}
          </>
        )}
      </div>

      <div className="live-foot">
        <button className="live-btn" onClick={onGallery} aria-label={t("Add from gallery")}>
          <ImagePlus size={20} />
        </button>
        <button className="live-shutter" style={{ "--p": progress } as React.CSSProperties} onClick={shoot} disabled={failed || busy} aria-label={t("Take the photo")}>
          {busy && <Spinner size={22} />}
        </button>
        {count ? (
          <button className="live-done" onClick={onClose} aria-label={t("Done ({n} page)|Done ({n} pages)", { n: count })}>
            {last && <img src={last} alt="" />}
            <span>{count}</span>
            <Check size={16} />
          </button>
        ) : (
          <span className="live-btn" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

/** Full-size picture. A low-resolution video is replaced by a real photo where the browser can take one. */
async function grab(v: HTMLVideoElement, track: MediaStreamTrack | null): Promise<Blob> {
  const Capture = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => PhotoCapture }).ImageCapture;
  if (Capture && track && Math.min(v.videoWidth, v.videoHeight) < 1400) {
    const photo = await Promise.race([
      new Capture(track).takePhoto().catch(() => null),
      new Promise<null>((r) => setTimeout(() => r(null), 3000)),
    ]);
    if (photo) return photo;
  }
  const canvas = document.createElement("canvas");
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  canvas.getContext("2d")!.drawImage(v, 0, 0);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error(t("Could not encode the image")))), "image/jpeg", 0.93));
}
