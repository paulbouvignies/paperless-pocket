// Interface translations. The English text is the key, so components stay readable:
//   t("Save"), t("Added on {date}", { date }), t("{n} page|{n} pages", { n })
// To add a language: copy de.ts, translate it, then register it in LANGS and dicts below.

import { getPrefs } from "../prefs";
import { de } from "./de";
import { es } from "./es";
import { fr, type Key } from "./fr";

export type { Key };

export const LANGS = { en: "English", fr: "Français", de: "Deutsch", es: "Español" } as const;
export type Lang = keyof typeof LANGS;

const dicts: Record<Exclude<Lang, "en">, Record<Key, string>> = { fr, de, es };

/** First browser language that the interface supports, English otherwise. */
export function browserLang(): Lang {
  for (const l of navigator.languages ?? [navigator.language]) {
    const base = l.slice(0, 2).toLowerCase();
    if (base in LANGS) return base as Lang;
  }
  return "en";
}

export function lang(): Lang {
  const p = getPrefs().lang;
  return p in LANGS ? (p as Lang) : browserLang();
}

/** Locale for dates and numbers: keeps the browser's region (en-GB, fr-CH…) when it matches. */
export function locale(): string {
  const l = lang();
  return navigator.languages?.find((x) => x.slice(0, 2).toLowerCase() === l) ?? l;
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  const l = lang();
  let s: string = l === "en" ? key : dicts[l][key];
  if (s.includes("|")) {
    const [one, other] = s.split("|");
    s = new Intl.PluralRules(l).select(Number(vars?.n ?? 0)) === "one" ? one : other;
  }
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
export function dateFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const id = locale() + JSON.stringify(options);
  let f = formatters.get(id);
  if (!f) formatters.set(id, (f = new Intl.DateTimeFormat(locale(), options)));
  return f;
}
