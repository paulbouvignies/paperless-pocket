// Répond aux appels GET de l'API Paperless à partir de la copie hors ligne,
// pour que toute l'interface fonctionne sans réseau (lecture seule).

import type { Doc, Named, SavedView, Tag } from "../api";
import { collapseQuery } from "../search";
import { idb } from "./db";

const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

let cache: { docs: Doc[]; at: number } | null = null;
async function allDocs() {
  // Petit cache mémoire : évite de relire IndexedDB à chaque page.
  if (!cache || Date.now() - cache.at > 30_000) cache = { docs: await idb.getAll<Doc>("docs"), at: Date.now() };
  return cache.docs;
}
export const invalidateOfflineCache = () => (cache = null);

async function lookup<T>(key: string): Promise<T[]> {
  return (await idb.get<T[]>("lookups", key)) ?? [];
}

const ids = (v: string | null) => (v ? v.split(",").map(Number) : []);

/* ---------- Recherche plein texte (approximation locale de Whoosh) ---------- */

function parseQuery(q: string) {
  const include: string[] = [];
  const exclude: string[] = [];
  const re = /(-?)"([^"]+)"|(-?)(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(q))) {
    const neg = m[1] || m[3];
    const term = norm(m[2] ?? m[4]).replace(/[*?]/g, "");
    if (!term || ["and", "or", "et", "ou"].includes(term)) continue;
    (neg ? exclude : include).push(term);
  }
  return { include, exclude };
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function highlight(content: string, terms: string[]) {
  if (!content || !terms.length) return "";
  const n = norm(content);
  const pos = Math.min(...terms.map((t) => n.indexOf(t)).filter((i) => i >= 0), Infinity);
  if (pos === Infinity) return "";
  const start = Math.max(0, pos - 60);
  const snippet = content.slice(start, start + 220).replace(/\s+/g, " ");
  const ns = norm(snippet);
  // Positions des termes dans l'extrait (la normalisation garde la longueur des caractères latins).
  const marks: [number, number][] = [];
  for (const t of terms) {
    let i = ns.indexOf(t);
    while (i >= 0) {
      marks.push([i, i + t.length]);
      i = ns.indexOf(t, i + t.length);
    }
  }
  marks.sort((a, b) => a[0] - b[0]);
  let out = start > 0 ? "…" : "";
  let last = 0;
  for (const [a, b] of marks) {
    if (a < last) continue;
    out += escapeHtml(snippet.slice(last, a)) + '<span class="match">' + escapeHtml(snippet.slice(a, b)) + "</span>";
    last = b;
  }
  return out + escapeHtml(snippet.slice(last)) + "…";
}

/* ---------- /api/documents/ ---------- */

async function listDocuments(p: URLSearchParams) {
  const docs = await allDocs();
  const [tags, corrs, types] = await Promise.all([
    lookup<Tag>("tags"), lookup<Named>("correspondents"), lookup<Named>("document_types"),
  ]);
  const tagName = new Map(tags.map((t) => [t.id, t.name]));
  const corrName = new Map(corrs.map((c) => [c.id, c.name]));
  const typeName = new Map(types.map((c) => [c.id, c.name]));
  const inbox = tags.filter((t) => t.is_inbox_tag).map((t) => t.id);

  const preds: ((d: Doc) => boolean)[] = [];
  const rel = (field: "correspondent" | "document_type" | "storage_path") => {
    const get = (d: Doc) => (d as unknown as Record<string, number | null>)[field];
    const in_ = p.get(`${field}__id__in`) ?? p.get(`${field}__id`);
    if (in_) preds.push((d) => ids(in_).includes(get(d) ?? -1));
    const none = p.get(`${field}__id__none`);
    if (none) preds.push((d) => !ids(none).includes(get(d) ?? -1));
    const isnull = p.get(`${field}__isnull`);
    if (isnull) preds.push((d) => (get(d) == null) === (isnull === "1" || isnull === "true"));
  };
  rel("correspondent");
  rel("document_type");
  rel("storage_path");

  const tAll = p.get("tags__id__all");
  if (tAll) preds.push((d) => ids(tAll).every((t) => d.tags.includes(t)));
  const tIn = p.get("tags__id__in") ?? p.get("tags__id");
  if (tIn) preds.push((d) => ids(tIn).some((t) => d.tags.includes(t)));
  const tNone = p.get("tags__id__none");
  if (tNone) preds.push((d) => !ids(tNone).some((t) => d.tags.includes(t)));
  const tagged = p.get("is_tagged");
  if (tagged) preds.push((d) => (d.tags.length > 0) === (tagged === "1" || tagged === "true"));
  const inInbox = p.get("is_in_inbox");
  if (inInbox) preds.push((d) => d.tags.some((t) => inbox.includes(t)) === (inInbox === "1" || inInbox === "true"));

  const text = (key: string, get: (d: Doc) => string) => {
    const v = p.get(key);
    if (v) preds.push((d) => norm(get(d)).includes(norm(v)));
  };
  text("title__icontains", (d) => d.title);
  text("content__icontains", (d) => d.content ?? "");
  text("title_content", (d) => `${d.title}\n${d.content ?? ""}`);
  text("custom_fields__icontains", (d) => (d.custom_fields ?? []).map((c) => String(c.value ?? "")).join(" "));
  const asn = p.get("archive_serial_number");
  if (asn) preds.push((d) => String(d.archive_serial_number ?? "") === asn);
  const idIn = p.get("id__in");
  if (idIn) preds.push((d) => ids(idIn).includes(d.id));

  const date = (key: string, get: (d: Doc) => string, op: (a: string, b: string) => boolean) => {
    const v = p.get(key);
    if (v) preds.push((d) => op(get(d).slice(0, 10), v));
  };
  for (const [field, get] of [["created", (d: Doc) => d.created], ["added", (d: Doc) => d.added], ["modified", (d: Doc) => d.modified]] as const) {
    date(`${field}__date__gte`, get, (a, b) => a >= b);
    date(`${field}__date__lte`, get, (a, b) => a <= b);
    date(`${field}__date__gt`, get, (a, b) => a > b);
    date(`${field}__date__lt`, get, (a, b) => a < b);
    const year = p.get(`${field}__year`);
    if (year) preds.push((d) => get(d).slice(0, 4) === year);
  }

  let results = docs.filter((d) => preds.every((f) => f(d)));
  const scores = new Map<number, number>();
  const hl = new Map<number, string>();

  const query = p.has("query") ? collapseQuery(p.get("query")!) : null;
  const more = p.get("more_like_id");
  if (query) {
    const { include, exclude } = parseQuery(query);
    results = results.filter((d) => {
      const hay = norm(
        [d.title, d.content ?? "", corrName.get(d.correspondent ?? -1) ?? "", typeName.get(d.document_type ?? -1) ?? "",
          ...d.tags.map((t) => tagName.get(t) ?? ""), ...d.notes.map((n) => n.note)].join("\n"),
      );
      if (exclude.some((t) => hay.includes(t)) || !include.every((t) => hay.includes(t))) return false;
      const title = norm(d.title);
      scores.set(d.id, include.reduce((s, t) => s + hay.split(t).length - 1 + (title.includes(t) ? 10 : 0), 0));
      hl.set(d.id, highlight(d.content ?? "", include));
      return true;
    });
    results.sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0));
  } else if (more) {
    const ref = docs.find((d) => d.id === Number(more));
    const words = new Set(norm(`${ref?.title ?? ""} ${ref?.content ?? ""}`).split(/\W+/).filter((w) => w.length > 4));
    results = results
      .filter((d) => d.id !== ref?.id)
      .map((d) => {
        const own = new Set(norm(`${d.title} ${d.content ?? ""}`).split(/\W+/));
        let s = 0;
        words.forEach((w) => own.has(w) && s++);
        if (ref && d.correspondent && d.correspondent === ref.correspondent) s += 20;
        scores.set(d.id, s);
        return d;
      })
      .filter((d) => (scores.get(d.id) ?? 0) > 5)
      .sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0));
  } else {
    const ordering = p.get("ordering") || "-created";
    const desc = ordering.startsWith("-");
    const field = ordering.replace(/^-/, "");
    const key = (d: Doc): string | number => {
      switch (field) {
        case "correspondent__name": return norm(corrName.get(d.correspondent ?? -1) ?? "");
        case "document_type__name": return norm(typeName.get(d.document_type ?? -1) ?? "");
        case "title": return norm(d.title);
        case "num_notes": return d.notes.length;
        case "page_count": return d.page_count ?? 0;
        case "archive_serial_number": return d.archive_serial_number ?? 0;
        case "id": return d.id;
        default: return String((d as unknown as Record<string, unknown>)[field] ?? "");
      }
    };
    results.sort((a, b) => {
      const ka = key(a), kb = key(b);
      const c = ka < kb ? -1 : ka > kb ? 1 : 0;
      return desc ? -c : c;
    });
  }

  const page = Number(p.get("page") ?? 1);
  const size = Number(p.get("page_size") ?? 25);
  const slice = results.slice((page - 1) * size, page * size).map((d) => {
    const out: Doc = { ...d };
    if (p.get("truncate_content")) out.content = (d.content ?? "").slice(0, 300);
    if (query) out.__search_hit__ = { score: scores.get(d.id) ?? 0, highlights: hl.get(d.id) ?? "", rank: 0 };
    return out;
  });
  return { count: results.length, next: page * size < results.length ? `page=${page + 1}` : null, previous: null, results: slice };
}

/* ---------- Point d'entrée ---------- */

const LOOKUP_PATHS: Record<string, string> = {
  "/api/tags/": "tags",
  "/api/correspondents/": "correspondents",
  "/api/document_types/": "document_types",
  "/api/storage_paths/": "storage_paths",
  "/api/custom_fields/": "custom_fields",
  "/api/saved_views/": "saved_views",
};

/** Renvoie la réponse simulée, ou undefined si l'appel n'est pas disponible hors ligne. */
export async function offlineApi(path: string): Promise<unknown> {
  const url = new URL(path, location.origin);
  const p = url.searchParams;
  const pathname = url.pathname;

  if (LOOKUP_PATHS[pathname]) {
    const results = await lookup(LOOKUP_PATHS[pathname]);
    return { count: results.length, next: null, previous: null, results };
  }
  if (pathname === "/api/documents/") return listDocuments(p);

  let m = pathname.match(/^\/api\/documents\/(\d+)\/$/);
  if (m) return idb.get<Doc>("docs", Number(m[1]));
  m = pathname.match(/^\/api\/documents\/(\d+)\/notes\/$/);
  if (m) return (await idb.get<Doc>("docs", Number(m[1])))?.notes ?? [];
  m = pathname.match(/^\/api\/documents\/(\d+)\/suggestions\/$/);
  if (m) return { correspondents: [], tags: [], document_types: [], storage_paths: [], dates: [] };

  if (pathname === "/api/statistics/") {
    const docs = await allDocs();
    const tags = await lookup<Tag>("tags");
    const inbox = tags.filter((t) => t.is_inbox_tag).map((t) => t.id);
    return {
      documents_total: docs.length,
      documents_inbox: docs.filter((d) => d.tags.some((t) => inbox.includes(t))).length,
      inbox_tag: inbox[0] ?? null,
      inbox_tags: inbox,
      character_count: docs.reduce((s, d) => s + (d.content?.length ?? 0), 0),
      tag_count: tags.length,
      correspondent_count: (await lookup("correspondents")).length,
      document_type_count: (await lookup("document_types")).length,
      storage_path_count: (await lookup("storage_paths")).length,
    };
  }
  if (pathname === "/api/search/") {
    const q = norm(p.get("query") ?? "");
    const match = <T extends { name: string }>(list: T[]) => list.filter((x) => norm(x.name).includes(q)).slice(0, 3);
    const docs = (await allDocs()).filter((d) => norm(d.title).includes(q)).slice(0, 3);
    return {
      total: 0,
      documents: docs,
      saved_views: match(await lookup<SavedView>("saved_views")),
      tags: match(await lookup<Tag>("tags")),
      correspondents: match(await lookup<Named>("correspondents")),
      document_types: match(await lookup<Named>("document_types")),
      storage_paths: match(await lookup<Named>("storage_paths")),
      custom_fields: [],
    };
  }
  if (pathname === "/api/tasks/") return [];
  return undefined;
}

/** Miniature, aperçu ou téléchargement depuis la copie locale. */
export async function offlineBlob(path: string): Promise<Blob | undefined> {
  const m = path.match(/^\/api\/documents\/(\d+)\/(thumb|preview|download)\//);
  if (!m) return undefined;
  const kind = m[2] === "thumb" ? "thumb" : "preview";
  return idb.get<Blob>("files", `${m[1]}:${kind}`);
}
