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

/** Running maximum (sign 1) or minimum (sign -1) along one axis. */
function extreme(src: Uint8Array, w: number, h: number, r: number, sign: 1 | -1) {
  const pass = (a: Uint8Array, step: number, size: number) => {
    const out = new Uint8Array(a.length);
    for (let i = 0; i < a.length; i++) {
      const pos = step === 1 ? i % w : (i / w) | 0;
      let v = a[i];
      for (let d = -Math.min(r, pos); d <= Math.min(r, size - 1 - pos); d++) {
        const c = a[i + d * step];
        if (sign > 0 ? c > v : c < v) v = c;
      }
      out[i] = v;
    }
    return out;
  };
  return pass(pass(src, 1, w), w, h);
}

/** Share of the photo that the page covers. */
export const quadArea = area;
/** Largest movement of a corner between two positions. */
export const quadDistance = (a: Quad, b: Quad) => Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));
/** True when the photo cuts the page. */
export const touchesBorder = (q: Quad) => q.some((p) => Math.min(p.x, p.y, 1 - p.x, 1 - p.y) < 0.006);

interface Edges {
  w: number;
  h: number;
  /** Unit gradient, towards the lighter side. Zero where there is no edge. */
  nx: Float32Array;
  ny: Float32Array;
  /** Positions of the thin edges, with their strength from 0 to 1. */
  points: Int32Array;
  weight: Float32Array;
}

function findEdges(px: Uint8ClampedArray, w: number, h: number): Edges {
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);
  const mag = new Float32Array(w * h);
  const r = Math.max(2, Math.round(Math.max(w, h) / 110));
  for (let c = 0; c < 3; c++) {
    let a: Uint8Array = new Uint8Array(w * h);
    for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + c];
    // Closing: text and thin printed lines disappear into the paper, page borders stay.
    a = extreme(extreme(a, w, h, r, 1), w, h, r, -1);
    const s = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1, i = y * w + 1; x < w - 1; x++, i++)
        s[i] =
          (4 * a[i] + 2 * (a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) + a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1]) / 16;
    for (let y = 2; y < h - 2; y++)
      for (let x = 2, i = y * w + 2; x < w - 2; x++, i++) {
        const X = (2 * (s[i + 1] - s[i - 1]) + s[i + 1 - w] - s[i - 1 - w] + s[i + 1 + w] - s[i - 1 + w]) / 4;
        const Y = (2 * (s[i + w] - s[i - w]) + s[i + w - 1] - s[i - w - 1] + s[i + w + 1] - s[i - w + 1]) / 4;
        const m = Math.hypot(X, Y);
        if (m > mag[i]) {
          mag[i] = m;
          gx[i] = X;
          gy[i] = Y;
        }
      }
  }
  // A white page on a white table gives very weak edges: the threshold follows the photo.
  const hist = new Uint32Array(512);
  for (const m of mag) hist[Math.min(511, (m * 4) | 0)]++;
  let acc = 0;
  let p = 511;
  while (p > 0 && (acc += hist[p]) < mag.length * 0.12) p--;
  const min = Math.min(14, Math.max(2.5, p / 4));

  const nx = new Float32Array(w * h);
  const ny = new Float32Array(w * h);
  const points: number[] = [];
  const weight: number[] = [];
  for (let y = 2; y < h - 2; y++)
    for (let x = 2, i = y * w + 2; x < w - 2; x++, i++) {
      const m = mag[i];
      if (m < min) continue;
      nx[i] = gx[i] / m;
      ny[i] = gy[i] / m;
      const step = Math.round(nx[i]) + Math.round(ny[i]) * w;
      if (m < mag[i + step] || m <= mag[i - step]) continue;
      points.push(i);
      weight.push(m / (m + 10));
    }
  return { w, h, nx, ny, points: Int32Array.from(points), weight: Float32Array.from(weight) };
}

/** Line x·nx + y·ny = d, with a unit normal. */
interface Line {
  nx: number;
  ny: number;
  d: number;
  /** Border of the photo, for a page that the photo cuts on one side. */
  frame?: boolean;
}

/** Weighted least-squares line. */
function fitLine(xs: number[], ys: number[], ws: number[]): Line | null {
  let n = 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < xs.length; i++) {
    n += ws[i];
    mx += ws[i] * xs[i];
    my += ws[i] * ys[i];
  }
  if (!n) return null;
  mx /= n;
  my /= n;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i] - mx;
    const y = ys[i] - my;
    xx += ws[i] * x * x;
    xy += ws[i] * x * y;
    yy += ws[i] * y * y;
  }
  const a = Math.atan2(2 * xy, xx - yy) / 2 + Math.PI / 2;
  const nx = Math.cos(a);
  const ny = Math.sin(a);
  return { nx, ny, d: mx * nx + my * ny };
}

const ANGLES = 180;
const COS = Float32Array.from({ length: ANGLES }, (_, a) => Math.cos((a * Math.PI) / ANGLES));
const SIN = Float32Array.from({ length: ANGLES }, (_, a) => Math.sin((a * Math.PI) / ANGLES));

/** Strongest straight lines (Hough transform). Each line takes its points away from the next ones. */
function findLines(e: Edges, max: number): Line[] {
  const { w, points, weight } = e;
  const reach = Math.ceil(Math.hypot(e.w, e.h));
  const size = reach * 2 + 1;
  const votes = new Float32Array(ANGLES * size);
  const cast = (k: number, sign: number) => {
    const i = points[k];
    const x = i % w;
    const y = (i / w) | 0;
    const a = Math.round((Math.atan2(e.ny[i], e.nx[i]) * ANGLES) / Math.PI);
    for (let d = -3; d <= 3; d++) {
      const b = (((a + d) % ANGLES) + ANGLES) % ANGLES;
      votes[b * size + Math.round(x * COS[b] + y * SIN[b]) + reach] += sign * weight[k];
    }
  };
  for (let k = 0; k < points.length; k++) cast(k, 1);

  const used = new Uint8Array(points.length);
  const lines: Line[] = [];
  const least = Math.min(e.w, e.h) * 0.05;
  for (let tries = 0; tries < max * 2 && lines.length < max; tries++) {
    let best = 0;
    let at = 0;
    for (let i = 1; i < votes.length - 1; i++) {
      const v = votes[i] + (votes[i - 1] + votes[i + 1]) / 2; // a line often falls between two cells
      if (v > best) {
        best = v;
        at = i;
      }
    }
    if (best < least) break;
    const b = (at / size) | 0;
    let line: Line = { nx: COS[b], ny: SIN[b], d: (at % size) - reach };
    let near: number[] = [];
    for (const tolerance of [3, 2]) {
      near = [];
      for (let k = 0; k < points.length; k++) {
        if (used[k]) continue;
        const i = points[k];
        if (Math.abs((i % w) * line.nx + ((i / w) | 0) * line.ny - line.d) > tolerance) continue;
        if (Math.abs(e.nx[i] * line.nx + e.ny[i] * line.ny) > 0.94) near.push(k);
      }
      line =
        fitLine(
          near.map((k) => points[k] % w),
          near.map((k) => (points[k] / w) | 0),
          near.map((k) => weight[k]),
        ) ?? line;
    }
    if (!near.length) {
      votes[at] = votes[at - 1] = votes[at + 1] = 0;
      continue;
    }
    for (const k of near) {
      used[k] = 1;
      cast(k, -1);
    }
    lines.push(line);
  }
  return lines;
}

const meet = (a: Line, b: Line): Point | null => {
  const det = a.nx * b.ny - a.ny * b.nx;
  return Math.abs(det) < 0.3 ? null : { x: (a.d * b.ny - b.d * a.ny) / det, y: (a.nx * b.d - b.nx * a.d) / det };
};

/** Orders four corners: clockwise, from the one nearest the top left. */
function order(points: Point[]): Quad {
  const cx = points.reduce((s, p) => s + p.x, 0) / 4;
  const cy = points.reduce((s, p) => s + p.y, 0) / 4;
  const q = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  let first = 0;
  q.forEach((p, i) => {
    if (p.x + p.y < q[first].x + q[first].y) first = i;
  });
  return [0, 1, 2, 3].map((i) => q[(first + i) % 4]) as Quad;
}

/** How well real edges follow one side, and whether the edge goes on after the corners. */
function follow(e: Edges, a: Point, b: Point) {
  const { w, h } = e;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const nx = -(b.y - a.y) / len; // towards the inside
  const ny = (b.x - a.x) / len;
  const hit = (f: number) => {
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;
    for (const d of [0, 1, -1, 2, -2]) {
      const X = Math.round(x + nx * d);
      const Y = Math.round(y + ny * d);
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const dot = e.nx[Y * w + X] * nx + e.ny[Y * w + X] * ny;
      if (Math.abs(dot) > 0.9) return Math.sign(dot);
    }
    return 0;
  };
  const N = 32;
  let light = 0;
  let dark = 0;
  const ends = [0, 0];
  for (let i = 0; i < N; i++) {
    const s = hit((i + 0.5) / N);
    if (s > 0) light++;
    else if (s < 0) dark++;
    if (s && i < 5) ends[0]++;
    if (s && i >= N - 5) ends[1]++;
  }
  const on = (fs: number[]) => fs.filter((f) => hit(f)).length / fs.length;
  return {
    // A coloured band on the page can be darker than the table: both directions count.
    support: (Math.max(light, dark) + 0.9 * Math.min(light, dark)) / N,
    light: light / Math.max(1, light + dark),
    /** Ends without any edge: the side probably stops before the corner. */
    loose: ends.filter((n) => n < 2).length,
    before: on([-0.035, -0.05, -0.065, -0.08]),
    after: on([1.035, 1.05, 1.065, 1.08]),
  };
}

const CUT: ReturnType<typeof follow> = { support: 0.7, light: 1, loose: 0, before: 0, after: 0 };
/** Below this score, the whole photo is kept: a wrong crop would lose content. */
const SURE = 0.58;

/**
 * Finds four straight borders that form a page, on any background. Returns null when unsure.
 * The score goes from 0.58 (just enough) to 1.
 */
export function detectPage(px: Uint8ClampedArray, w: number, h: number): { quad: Quad; score: number } | null {
  const e = findEdges(px, w, h);
  const lines = findLines(e, 22);
  if (lines.length < 3) return null;
  // Two families of sides, around the direction of the strongest line.
  const along = (l: Line) => Math.abs(l.nx * lines[0].nx + l.ny * lines[0].ny) > Math.SQRT1_2;
  lines.push(
    { nx: 1, ny: 0, d: 0, frame: true },
    { nx: 1, ny: 0, d: w - 1, frame: true },
    { nx: 0, ny: 1, d: 0, frame: true },
    { nx: 0, ny: 1, d: h - 1, frame: true },
  );
  const A = lines.filter(along);
  const B = lines.filter((l) => !along(l));
  const slack = Math.max(w, h) * 0.01;
  const limit = (p: Point | null) => p && p.x >= -slack && p.y >= -slack && p.x <= w - 1 + slack && p.y <= h - 1 + slack;
  const sides = new Map<string, ReturnType<typeof follow>>();
  let best: { quad: Quad; score: number } | null = null;
  for (let i = 0; i < A.length; i++)
    for (let j = i + 1; j < A.length; j++) {
      if (Math.abs(A[i].nx * A[j].nx + A[i].ny * A[j].ny) < 0.8 || (A[i].frame && A[j].frame)) continue;
      for (let k = 0; k < B.length; k++) {
        const p = meet(A[i], B[k]);
        const r = meet(A[j], B[k]);
        if (!limit(p) || !limit(r) || (B[k].frame && (A[i].frame || A[j].frame))) continue;
        for (let l = k + 1; l < B.length; l++) {
          if (Math.abs(B[k].nx * B[l].nx + B[k].ny * B[l].ny) < 0.8) continue;
          if (B[l].frame && (B[k].frame || A[i].frame || A[j].frame)) continue;
          const s = meet(A[j], B[l]);
          const u = meet(A[i], B[l]);
          if (!limit(s) || !limit(u)) continue;
          const q = order([p!, r!, s!, u!]);
          const size = area(q) / (w * h);
          if (size < 0.08 || !isConvex(q)) continue;
          const len = q.map((c, n) => Math.hypot(c.x - q[(n + 1) % 4].x, c.y - q[(n + 1) % 4].y));
          if (Math.min(...len) < Math.max(w, h) * 0.12) continue;
          if (Math.min(len[0], len[2]) < 0.55 * Math.max(len[0], len[2]) || Math.min(len[1], len[3]) < 0.55 * Math.max(len[1], len[3])) continue;
          const cut = [A[i], A[j], B[k], B[l]].find((x) => x.frame);
          const onCut = (c: Point) => !!cut && Math.abs(c.x * cut.nx + c.y * cut.ny - cut.d) < 0.5;
          let sum = 0;
          let low = 1;
          let light = 0;
          const f4: ReturnType<typeof follow>[] = [];
          for (let n = 0; n < 4 && low >= 0.4; n++) {
            const a = q[n];
            const b = q[(n + 1) % 4];
            const key = `${a.x | 0},${a.y | 0},${b.x | 0},${b.y | 0}`;
            let f = onCut(a) && onCut(b) ? CUT : sides.get(key);
            if (!f) sides.set(key, (f = follow(e, a, b)));
            sum += f.support;
            low = Math.min(low, f.support);
            light += f.light;
            f4.push(f);
          }
          if (low < 0.4) continue;
          // With three visible borders only, they must all be clear, and around light paper.
          if (cut && (f4.some((f) => f !== CUT && f.support < 0.75) || light < 2.6)) continue;
          // When both neighbours go on after a side, that side is a line inside the page
          // (or a joint between tiles), not its border.
          let crossed = 0;
          for (let n = 0; n < 4; n++) crossed += Math.min(f4[(n + 3) % 4].after, f4[(n + 1) % 4].before);
          const loose = f4.reduce((n, f) => n + f.loose, 0);
          const score =
            (0.45 * (sum / 4) + 0.55 * low) *
            (0.7 + 0.3 * Math.sqrt(size)) * // the page, not a picture printed on it
            (0.7 + 0.075 * light) * // paper is usually lighter than the table
            Math.max(0.4, 1 - 0.2 * crossed - 0.07 * loose);
          if (score > SURE && (!best || score > best.score)) best = { quad: q, score };
        }
      }
    }
  if (!best || area(best.quad) > w * h * 0.97) return null; // nothing to crop
  const unit = (v: number, max: number) => Math.min(1, Math.max(0, v / max));
  return { score: best.score, quad: best.quad.map((p) => ({ x: unit(p.x, w - 1), y: unit(p.y, h - 1) })) as Quad };
}

/** Moves each side onto the exact border, on a larger copy of the photo. */
export function refineQuad(px: Uint8ClampedArray, w: number, h: number, quad: Quad): Quad {
  const q = quad.map((p) => ({ x: p.x * (w - 1), y: p.y * (h - 1) })) as Quad;
  const range = Math.round(Math.max(w, h) * 0.012);
  const at = (x: number, y: number, c: number) => px[(Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))) * 4 + c];
  const lines = q.map((a, n): Line => {
    const b = q[(n + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const kept: Line = { nx, ny, d: a.x * nx + a.y * ny };
    // A side on the border of the photo is where the photo cuts the page: nothing to look for.
    const out = (p: Point) => p.x < 3 || p.y < 3 || p.x > w - 4 || p.y > h - 4;
    if (out(a) && out(b)) return kept;
    const hits: { x: number; y: number; s: number; m: number }[] = [];
    for (let i = 0; i < 80; i++) {
      const f = 0.04 + (0.92 * (i + 0.5)) / 80;
      const x = a.x + (b.x - a.x) * f;
      const y = a.y + (b.y - a.y) * f;
      let best = { d: 0, v: 0 };
      for (let d = -range; d <= range; d++)
        for (let c = 0; c < 3; c++) {
          let v = 0;
          for (let k = 1; k <= 3; k++) v += at(x + nx * (d + k), y + ny * (d + k), c) - at(x + nx * (d - k), y + ny * (d - k), c);
          if (Math.abs(v) > Math.abs(best.v)) best = { d, v };
        }
      if (Math.abs(best.v) > 12) hits.push({ x: x + nx * best.d, y: y + ny * best.d, s: Math.sign(best.v), m: Math.abs(best.v) });
    }
    const sign = hits.reduce((s, p) => s + p.s, 0) >= 0 ? 1 : -1;
    const same = hits.filter((p) => p.s === sign);
    // Best line through two of the points, then least squares on the points that agree.
    let inliers: typeof same = [];
    for (let i = 0; i < same.length; i += 2)
      for (let j = i + 8; j < same.length; j += 2) {
        const L = Math.hypot(same[j].x - same[i].x, same[j].y - same[i].y);
        if (L < len * 0.25) continue;
        const X = -(same[j].y - same[i].y) / L;
        const Y = (same[j].x - same[i].x) / L;
        const D = same[i].x * X + same[i].y * Y;
        const ok = same.filter((p) => Math.abs(p.x * X + p.y * Y - D) <= 1.5);
        if (ok.length > inliers.length) inliers = ok;
      }
    if (inliers.length < 28) return kept;
    return (
      fitLine(
        inliers.map((p) => p.x),
        inliers.map((p) => p.y),
        inliers.map(() => 1),
      ) ?? kept
    );
  });
  const corners = q.map((p, n) => {
    const c = meet(lines[(n + 3) % 4], lines[n]);
    return c && Math.hypot(c.x - p.x, c.y - p.y) < range * 2.5 ? c : p;
  });
  const refined = corners.map((p) => ({ x: Math.min(1, Math.max(0, p.x / (w - 1))), y: Math.min(1, Math.max(0, p.y / (h - 1))) })) as Quad;
  return isConvex(refined) ? refined : quad;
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
  // Perspective shortens one side a little: a page close to A4 gets exact A4 proportions.
  const long = Math.max(W, H);
  let short = Math.min(W, H);
  if (Math.abs(long / short / Math.SQRT2 - 1) < 0.06) short = long / Math.SQRT2;
  const k = Math.min(1, maxSide / long);
  const size = (v: number) => Math.max(1, Math.round(v * k));
  return W < H ? { width: size(short), height: size(long) } : { width: size(long), height: size(short) };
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
  const tint = new Float32Array(cols * rows);
  const count = new Uint32Array(cols * rows);
  for (let y = 0, i = 0; y < h; y++) {
    const row = ((y / step) | 0) * cols;
    for (let x = 0; x < w; x++, i += 4) {
      const g = (px[i] * 77 + px[i + 1] * 151 + px[i + 2] * 28) >> 8;
      const b = row + ((x / step) | 0);
      const max = Math.max(px[i], px[i + 1], px[i + 2]);
      if (max > 20) tint[b] += (max - Math.min(px[i], px[i + 1], px[i + 2])) / max;
      count[b]++;
      px[i] = g;
      hist[b * 256 + g]++;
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
  // A shadow keeps the tint of the paper, a printed colour does not. Coloured blocks take the
  // brightness of the paper around them, otherwise white text on a coloured band would vanish.
  const usual = tint.map((v, b) => v / count[b]).sort()[(tint.length * 0.4) | 0];
  let missing = [...raw.keys()].filter((b) => tint[b] / count[b] > usual + 0.2);
  if (missing.length < raw.length * 0.6) {
    for (const b of missing) raw[b] = 0;
    while (missing.length) {
      const found = missing.map((b) => {
        const near = [b % cols ? b - 1 : -1, (b + 1) % cols ? b + 1 : -1, b - cols, b + cols].filter((n) => raw[n] > 0);
        return near.length ? near.reduce((s, n) => s + raw[n], 0) / near.length : 0;
      });
      missing.forEach((b, i) => (raw[b] = found[i]));
      missing = missing.filter((b) => !raw[b]);
    }
  }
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
