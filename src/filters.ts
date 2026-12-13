// État des filtres de la page Documents : lu depuis l'URL, traduit en
// paramètres de l'API, et convertible en règles de vue enregistrée.

import { RULES } from "./api";
import { t, type Key } from "./i18n";

export type TextMode = "title_content" | "title" | "query" | "asn" | "custom";
export type TagMode = "all" | "any" | "none";
export type RelMode = "in" | "none";

export const TEXT_MODES: { value: TextMode; label: Key; hint: Key }[] = [
  { value: "query", label: "Full text", hint: "Smart search in all content, with highlights" },
  { value: "title_content", label: "Title & content", hint: "Contains exactly this text" },
  { value: "title", label: "Title", hint: "The title contains this text" },
  { value: "asn", label: "ASN", hint: "Archive serial number" },
  { value: "custom", label: "Custom fields", hint: "Value of a custom field" },
];

// 0 = valeur spéciale « Aucun » (pas de tag, pas de correspondant…)
export const NONE = 0;

export interface Filters {
  q: string;
  qm: TextMode;
  tags: number[];
  tm: TagMode;
  correspondent: number[];
  cm: RelMode;
  type: number[];
  ym: RelMode;
  path: number[];
  pm: RelMode;
  cfrom: string;
  cto: string;
  afrom: string;
  ato: string;
  more: string;
  sort: string;
}

const ids = (v: string | null) => (v ? v.split(",").map(Number).filter((n) => !isNaN(n)) : []);

export function readFilters(p: URLSearchParams): Filters {
  return {
    q: p.get("q") ?? "",
    qm: (p.get("qm") as TextMode) || "query",
    tags: ids(p.get("tags")),
    tm: (p.get("tm") as TagMode) || "all",
    correspondent: ids(p.get("correspondent")),
    cm: (p.get("cm") as RelMode) || "in",
    type: ids(p.get("type")),
    ym: (p.get("ym") as RelMode) || "in",
    path: ids(p.get("path")),
    pm: (p.get("pm") as RelMode) || "in",
    cfrom: p.get("cfrom") ?? "",
    cto: p.get("cto") ?? "",
    afrom: p.get("afrom") ?? "",
    ato: p.get("ato") ?? "",
    more: p.get("more") ?? "",
    sort: p.get("sort") ?? "",
  };
}

export const FILTER_KEYS = [
  "q", "qm", "tags", "tm", "correspondent", "cm", "type", "ym", "path", "pm",
  "cfrom", "cto", "afrom", "ato", "more",
] as const;

export function activeCount(f: Filters) {
  return [
    f.q, f.tags.length, f.correspondent.length, f.type.length, f.path.length,
    f.cfrom || f.cto, f.afrom || f.ato, f.more,
  ].filter(Boolean).length;
}

function relation(out: Record<string, string>, field: string, values: number[], mode: RelMode) {
  if (!values.length) return;
  if (values.includes(NONE)) {
    out[`${field}__isnull`] = "1";
    return;
  }
  out[`${field}__id__${mode}`] = values.join(",");
}

/** Filtres de l'URL → paramètres de /api/documents/ */
export function toApiParams(f: Filters): Record<string, string> {
  const out: Record<string, string> = {};
  const q = f.q.trim();
  if (q) {
    if (f.qm === "query") out.query = q;
    else if (f.qm === "title") out.title__icontains = q;
    else if (f.qm === "asn") out.archive_serial_number = q;
    else if (f.qm === "custom") out.custom_fields__icontains = q;
    else out.title_content = q;
  }
  if (f.tags.includes(NONE)) out.is_tagged = "0";
  else if (f.tags.length) out[`tags__id__${f.tm === "any" ? "in" : f.tm}`] = f.tags.join(",");
  relation(out, "correspondent", f.correspondent, f.cm);
  relation(out, "document_type", f.type, f.ym);
  relation(out, "storage_path", f.path, f.pm);
  if (f.cfrom) out.created__date__gte = f.cfrom;
  if (f.cto) out.created__date__lte = f.cto;
  if (f.afrom) out.added__date__gte = f.afrom;
  if (f.ato) out.added__date__lte = f.ato;
  if (f.more) out.more_like_id = f.more;
  if (f.sort && !out.query && !out.more_like_id) out.ordering = f.sort;
  return out;
}

/** Paramètres de l'API → règles d'une vue enregistrée Paperless. */
export function toRules(params: Record<string, string>) {
  const rules: { rule_type: number; value: string | null }[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (key === "ordering") continue;
    const nullRule = Object.entries(RULES).find(([, r]) => r[2] === key);
    if (nullRule) {
      rules.push({ rule_type: Number(nullRule[0]), value: null });
      continue;
    }
    const rule = Object.entries(RULES).find(([, r]) => r[0] === key);
    if (!rule) continue;
    const [, [, multi]] = rule;
    const val = value === "1" && /is_|has_|isnull/.test(key) ? "true" : value === "0" && /is_|has_/.test(key) ? "false" : value;
    if (multi) val.split(",").forEach((v) => rules.push({ rule_type: Number(rule[0]), value: v }));
    else rules.push({ rule_type: Number(rule[0]), value: val });
  }
  return rules;
}

/* ---------- Raccourcis de dates ---------- */

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function datePresets(): { label: string; from: string; to: string }[] {
  const now = new Date();
  const y = now.getFullYear();
  const ago = (days: number) => iso(new Date(now.getTime() - days * 86_400_000));
  return [
    { label: t("Last 7 days"), from: ago(7), to: "" },
    { label: t("Last 30 days"), from: ago(30), to: "" },
    { label: t("Last 12 months"), from: ago(365), to: "" },
    { label: t("This year"), from: `${y}-01-01`, to: "" },
    { label: t("Last year"), from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
  ];
}
