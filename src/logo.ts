import { accentShades } from "./accent";
import svg from "../public/icon.svg?raw";

// The logo and the browser tab icon follow the main colour. public/icon.svg stays the only
// source: its green background is replaced here. Icons of installed apps come from the manifest
// and keep the default colour.
const DEFAULT_BACKGROUND = "#24453a";

export const logoUrl = (accent: string | null) =>
  accent
    ? `data:image/svg+xml,${encodeURIComponent(svg.replace(DEFAULT_BACKGROUND, accentShades(accent).light))}`
    : "/icon.svg";

let current: string | null = null;

export function applyFavicon(accent: string | null) {
  if (accent === current) return;
  current = accent;
  const url = logoUrl(accent);
  document.querySelector<HTMLLinkElement>("#favicon-svg")?.setAttribute("href", url);

  // Browsers that do not support SVG tab icons use the PNG.
  const png = document.querySelector<HTMLLinkElement>("#favicon-png");
  if (!png) return;
  if (!accent) {
    png.href = "/favicon-32.png";
    return;
  }
  const img = new Image(64, 64);
  img.onload = () => {
    if (accent !== current) return; // another colour was chosen meanwhile
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    canvas.getContext("2d")?.drawImage(img, 0, 0, 64, 64);
    png.href = canvas.toDataURL("image/png");
  };
  img.src = url;
}
