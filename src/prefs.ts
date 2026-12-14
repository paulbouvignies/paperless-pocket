// Display settings (language, theme, main colour…), kept on this device in localStorage.

import { useSyncExternalStore } from "react";
import { applyFavicon } from "./logo";
import { applyAccent, isHex } from "./accent";

export type Theme = "system" | "light" | "dark";
export const HOME_SECTIONS = ["figures", "inbox", "views", "recent", "correspondents"] as const;
export type HomeSection = (typeof HOME_SECTIONS)[number];

export interface Prefs {
  /** "auto" follows the browser; otherwise a code from LANGS (src/i18n). */
  lang: string;
  theme: Theme;
  /** Hex colour, or null for the default green. */
  accent: string | null;
  /** Empty: "Documents" in the current language. */
  appName: string;
  docsView: "grid" | "list";
  homeHidden: HomeSection[];
  /** Download every document for offline reading. */
  offline: boolean;
  /** The scanner takes the photo by itself once the page is still. */
  scanAuto: boolean;
}

const DEFAULTS: Prefs = { lang: "auto", theme: "system", accent: null, appName: "", docsView: "grid", homeHidden: [], offline: true, scanAuto: true };
const KEY = "prefs";

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    // Before this file existed, the theme and the layout had their own keys.
    const p: Partial<Prefs> = raw
      ? JSON.parse(raw)
      : { theme: localStorage.getItem("theme") as Theme, docsView: localStorage.getItem("docs-view") as Prefs["docsView"] };
    return {
      lang: typeof p.lang === "string" ? p.lang : DEFAULTS.lang,
      theme: p.theme === "light" || p.theme === "dark" ? p.theme : "system",
      accent: isHex(p.accent) ? p.accent : null,
      appName: typeof p.appName === "string" ? p.appName : "",
      docsView: p.docsView === "list" ? "list" : "grid",
      homeHidden: Array.isArray(p.homeHidden) ? p.homeHidden.filter((s) => HOME_SECTIONS.includes(s)) : [],
      offline: p.offline !== false,
      scanAuto: p.scanAuto !== false,
    };
  } catch {
    return DEFAULTS;
  }
}

let prefs = load();
const listeners = new Set<() => void>();

export const getPrefs = () => prefs;

export function applyPrefs() {
  const root = document.documentElement;
  if (prefs.theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", prefs.theme);
  applyAccent(prefs.accent);
  applyFavicon(prefs.accent);
}

function update(next: Prefs) {
  prefs = next;
  applyPrefs();
  listeners.forEach((l) => l());
}

export function setPrefs(patch: Partial<Prefs>) {
  update({ ...prefs, ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable: the setting lasts until the page is closed */
  }
}

// The offline choice is kept: a reset must not start downloading documents.
export const resetPrefs = () => setPrefs({ ...DEFAULTS, offline: prefs.offline });

// Another tab changed the settings.
window.addEventListener("storage", (e) => {
  if (e.key === KEY) update(load());
});

export function usePrefs() {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getPrefs);
}
