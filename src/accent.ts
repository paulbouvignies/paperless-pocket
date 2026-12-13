// Main colour chosen in the settings. It is used both as a background under white text
// and as a text colour on the page, so its lightness is adjusted for each theme.

/** null is the default green, defined in styles.css. */
export const ACCENTS = [
  { value: null, label: "Green", swatch: "#24453a" },
  { value: "#2a5a9c", label: "Blue", swatch: "#2a5a9c" },
  { value: "#1c6b75", label: "Teal", swatch: "#1c6b75" },
  { value: "#6d4383", label: "Plum", swatch: "#6d4383" },
  { value: "#a3432b", label: "Terracotta", swatch: "#a3432b" },
  { value: "#87600f", label: "Ocher", swatch: "#87600f" },
  { value: "#a33360", label: "Raspberry", swatch: "#a33360" },
  { value: "#44474e", label: "Graphite", swatch: "#44474e" },
] as const;

// 4.5:1 against white. The same value gives about 3.7:1 on dark surfaces, like the default green.
const MID = 1.05 / 4.5 - 0.05;

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const toHex = (rgb: Rgb) => "#" + rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");

function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [x, y] = [luminance(toRgb(a)), luminance(toRgb(b))].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

function toHsl([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}

function fromHsl([h, s, l]: Rgb): Rgb {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** Same hue and saturation, with the lightness that gives the wanted luminance. */
function withLuminance(hex: string, target: number, margin = 0.004) {
  const [h, s] = toHsl(toRgb(hex));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (luminance(fromHsl([h, s, mid])) < target) lo = mid;
    else hi = mid;
  }
  // Stay clear of rounding to 8-bit channels.
  return toHex(fromHsl([h, s, Math.max(0, lo - margin)]));
}

const lighten = (hex: string, by: number) => {
  const [h, s, l] = toHsl(toRgb(hex));
  return toHex(fromHsl([h, s, Math.min(0.95, l + by)]));
};

export function accentShades(hex: string) {
  const lum = luminance(toRgb(hex));
  const light = lum > MID ? withLuminance(hex, MID) : hex;
  // Dark theme: at least as bright as MID. Brighter colours keep their shade and get dark text.
  const dark = lum < MID ? withLuminance(hex, MID) : hex;
  const darkText = contrast(dark, "#ffffff") >= contrast(dark, "#111113") ? "#ffffff" : "#111113";
  return {
    light,
    lightHover: luminance(toRgb(light)) < 0.12 ? lighten(light, 0.05) : lighten(light, -0.05),
    dark,
    darkHover: lighten(dark, 0.06),
    darkText,
  };
}

export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

export function applyAccent(hex: string | null) {
  const style = document.documentElement.style;
  const s = hex ? accentShades(hex) : null;
  const vars: Record<string, string | undefined> = {
    "--accent-light": s?.light,
    "--accent-light-hover": s?.lightHover,
    "--accent-dark": s?.dark,
    "--accent-dark-hover": s?.darkHover,
    "--accent-dark-text": s?.darkText,
  };
  for (const [name, value] of Object.entries(vars)) {
    if (value) style.setProperty(name, value);
    else style.removeProperty(name);
  }
}
