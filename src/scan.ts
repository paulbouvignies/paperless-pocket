// Image processing for the scanner: page detection, perspective correction, shadow removal.
// Pure functions on pixel arrays, without any library.

export interface Point {
  x: number;
  y: number;
}
/** Corners of the page: top left, top right, bottom right, bottom left. From 0 to 1. */
export type Quad = [Point, Point, Point, Point];

export const FULL: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
export const isConvex = (q: Quad) => q.every((p, i) => cross(p, q[(i + 1) % 4], q[(i + 2) % 4]) > 0);
const area = (q: Quad) => Math.abs(q.reduce((s, p, i) => s + p.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * p.y, 0)) / 2;

/** Threshold that best separates dark from light (Otsu). */
function otsu(gray: Uint8Array) {
  const hist = new Float64Array(256);
  for (const v of gray) hist[v]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let below = 0;
  let sumBelow = 0;
  let best = -1;
  let threshold = 127;
  let gap = 0;
  for (let i = 0; i < 256; i++) {
    below += hist[i];
    const above = gray.length - below;
    if (!below || !above) continue;
    sumBelow += i * hist[i];
    const d = (sum - sumBelow) / above - sumBelow / below;
    const score = below * above * d * d;
    if (score > best) {
      best = score;
      threshold = i;
      gap = d;
    }
  }
  return { threshold, gap };
}

/**
 * Finds a light page on a darker background. Returns null when unsure: a wrong crop
 * would lose content, the whole photo never does.
 */
export function detectPage(px: Uint8ClampedArray, w: number, h: number): Quad | null {
  const raw = new Uint8Array(w * h);
  for (let i = 0; i < raw.length; i++) raw[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 151 + px[i * 4 + 2] * 28) >> 8;
  // 3 × 3 blur against noise.
  const gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          s += raw[Y * w + X];
          n++;
        }
      gray[y * w + x] = s / n;
    }
  const { threshold, gap } = otsu(gray);
  if (gap < 35) return null; // page and background look the same

  // Largest light area.
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let best: Int32Array | null = null;
  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] <= threshold) continue;
    let top = 0;
    let read = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (read < top) {
      const i = stack[read++];
      const x = i % w;
      const push = (j: number) => {
        if (!seen[j] && gray[j] > threshold) {
          seen[j] = 1;
          stack[top++] = j;
        }
      };
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < w * (h - 1)) push(i + w);
    }
    if (!best || top > best.length) best = stack.slice(0, top);
  }
  if (!best || best.length < w * h * 0.15) return null;

  const at = (score: (x: number, y: number) => number): Point => {
    let max = -Infinity;
    let hit = 0;
    for (const i of best!) {
      const s = score(i % w, (i / w) | 0);
      if (s > max) {
        max = s;
        hit = i;
      }
    }
    return { x: hit % w, y: (hit / w) | 0 };
  };
  const q: Quad = [at((x, y) => -x - y), at((x, y) => x - y), at((x, y) => x + y), at((x, y) => y - x)];
  const size = area(q);
  if (!isConvex(q) || size < w * h * 0.2) return null;
  if (size > w * h * 0.96) return null; // the page already fills the photo

  // The area must really be a quadrilateral: almost nothing outside, mostly full inside.
  let inside = 0;
  for (const i of best) {
    const p = { x: i % w, y: (i / w) | 0 };
    if (q.every((a, k) => cross(a, q[(k + 1) % 4], p) >= -2 * Math.hypot(q[(k + 1) % 4].x - a.x, q[(k + 1) % 4].y - a.y))) inside++;
  }
  if (inside / best.length < 0.97 || inside / size < 0.6) return null;
  return q.map((p) => ({ x: p.x / (w - 1), y: p.y / (h - 1) })) as Quad;
}

/** Coefficients that map the target rectangle (0..1) to the corners. */
function homography(q: Quad) {
  const [a, b, c, d] = q;
  const sx = a.x - b.x + c.x - d.x;
  const sy = a.y - b.y + c.y - d.y;
  const dx1 = b.x - c.x;
  const dx2 = d.x - c.x;
  const dy1 = b.y - c.y;
  const dy2 = d.y - c.y;
  const det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det;
  const h = (dx1 * sy - sx * dy1) / det;
  return [b.x - a.x + g * b.x, d.x - a.x + h * d.x, a.x, b.y - a.y + g * b.y, d.y - a.y + h * d.y, a.y, g, h];
}

/** Size of the straightened page, at most maxSide. */
export function outputSize(q: Quad, w: number, h: number, maxSide: number) {
  const len = (a: Point, b: Point) => Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
  const W = Math.max(len(q[0], q[1]), len(q[3], q[2]));
  const H = Math.max(len(q[0], q[3]), len(q[1], q[2]));
  const k = Math.min(1, maxSide / Math.max(W, H));
  return { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)) };
}

/** Straightens the quadrilateral into a rectangle. */
export function warp(src: ImageData, q: Quad, out: ImageData) {
  const { data: s, width: w, height: h } = src;
  const { data: o, width: W, height: H } = out;
  const [a, b, c, d, e, f, g, k] = homography(q.map((p) => ({ x: p.x * (w - 1), y: p.y * (h - 1) })) as Quad);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const z = g * u + k * v + 1;
      const X = Math.min(w - 1.001, Math.max(0, (a * u + b * v + c) / z));
      const Y = Math.min(h - 1.001, Math.max(0, (d * u + e * v + f) / z));
      const x0 = X | 0;
      const y0 = Y | 0;
      const fx = X - x0;
      const fy = Y - y0;
      const i = (y0 * w + x0) * 4;
      const j = (y * W + x) * 4;
      for (let n = 0; n < 3; n++)
        o[j + n] =
          (s[i + n] * (1 - fx) + s[i + 4 + n] * fx) * (1 - fy) + (s[i + w * 4 + n] * (1 - fx) + s[i + w * 4 + 4 + n] * fx) * fy;
      o[j + 3] = 255;
    }
  }
}

/** Grey levels with an even white paper: shadows and uneven light are divided out. */
export function cleanPaper(px: Uint8ClampedArray, w: number, h: number) {
  const step = Math.max(16, Math.round(Math.max(w, h) / 40));
  const cols = Math.ceil(w / step);
  const rows = Math.ceil(h / step);
  const hist = new Uint32Array(cols * rows * 256);
  const all = new Uint32Array(256);
  for (let y = 0, i = 0; y < h; y++) {
    const row = ((y / step) | 0) * cols;
    for (let x = 0; x < w; x++, i += 4) {
      const g = (px[i] * 77 + px[i + 1] * 151 + px[i + 2] * 28) >> 8;
      px[i] = g;
      hist[(row + ((x / step) | 0)) * 256 + g]++;
      all[g]++;
    }
  }
  const percentile = (a: Uint32Array, from: number, part: number) => {
    let total = 0;
    for (let v = 0; v < 256; v++) total += a[from + v];
    let acc = 0;
    for (let v = 0; v < 256; v++) if ((acc += a[from + v]) >= total * part) return v;
    return 255;
  };
  // Paper brightness in each block. Dark pictures must not be mistaken for shadows.
  const floor = percentile(all, 0, 0.85) * 0.5;
  const raw = Float32Array.from({ length: cols * rows }, (_, b) => Math.max(floor, percentile(hist, b * 256, 0.85), 1));
  const paper = raw.map((_, b) => {
    const cx = b % cols;
    const cy = (b / cols) | 0;
    let s = 0;
    let n = 0;
    for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++)
      for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) {
        s += raw[y * cols + x];
        n++;
      }
    return s / n;
  });
  const LOW = 0.28; // below: black. Above HIGH: white.
  const HIGH = 0.9;
  for (let y = 0, i = 0; y < h; y++) {
    const gy = Math.min(rows - 1, Math.max(0, (y + 0.5) / step - 0.5));
    const y0 = gy | 0;
    const y1 = Math.min(rows - 1, y0 + 1);
    const fy = gy - y0;
    for (let x = 0; x < w; x++, i += 4) {
      const gx = Math.min(cols - 1, Math.max(0, (x + 0.5) / step - 0.5));
      const x0 = gx | 0;
      const x1 = Math.min(cols - 1, x0 + 1);
      const fx = gx - x0;
      const p =
        (paper[y0 * cols + x0] * (1 - fx) + paper[y0 * cols + x1] * fx) * (1 - fy) +
        (paper[y1 * cols + x0] * (1 - fx) + paper[y1 * cols + x1] * fx) * fy;
      px[i] = px[i + 1] = px[i + 2] = ((px[i] / p - LOW) / (HIGH - LOW)) * 255;
    }
  }
}
