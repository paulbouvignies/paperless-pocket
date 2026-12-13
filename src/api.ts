// Client minimal pour l'API REST Paperless-ngx (version 9).

import { locale, t } from "./i18n";
import { getPrefs } from "./prefs";
import { expandQuery } from "./search";
import { offlineApi, offlineBlob } from "./offline/emulate";

export interface Paged<T> {
  count: number;
  next: string | null;
  results: T[];
}

export interface Tag {
  id: number;
  name: string;
  color: string;
  text_color: string;
  is_inbox_tag: boolean;
  document_count: number;
}

export interface Named {
  id: number;
  name: string;
  document_count: number;
}

export interface Note {
  id: number;
  note: string;
  created: string;
  user: { id: number; username: string; first_name?: string } | number;
}

export interface Doc {
  id: number;
  title: string;
  content?: string;
  created: string; // YYYY-MM-DD
  added: string;
  modified: string;
  correspondent: number | null;
  document_type: number | null;
  tags: number[];
  notes: Note[];
  page_count: number | null;
  original_file_name: string;
  archived_file_name?: string | null;
  archive_serial_number: number | null;
  mime_type?: string;
  custom_fields: { field: number; value: unknown }[];
  __search_hit__?: { score: number; highlights: string; note_highlights?: string; rank: number };
}

export interface SavedView {
  id: number;
  name: string;
  show_on_dashboard: boolean;
  show_in_sidebar: boolean;
  sort_field: string | null;
  sort_reverse: boolean;
  filter_rules: { rule_type: number; value: string | null }[];
}

export type FieldType =
  | "string" | "longtext" | "url" | "date" | "boolean" | "integer"
  | "float" | "monetary" | "documentlink" | "select";

export interface CustomField {
  id: number;
  name: string;
  data_type: FieldType;
  extra_data: { select_options?: ({ id: string; label: string } | string)[]; default_currency?: string };
}

export interface Stats {
  documents_total: number;
  documents_inbox: number | null;
  inbox_tag: number | null;
  inbox_tags?: number[];
  character_count: number;
  tag_count: number;
  correspondent_count: number;
  document_type_count: number;
}

export interface Task {
  id: number;
  task_id: string;
  status: "PENDING" | "STARTED" | "RETRY" | "SUCCESS" | "FAILURE" | "REVOKED";
  date_created: string | null;
  date_done: string | null;
  result: string | null;
  related_document: string | null;
  task_file_name: string | null;
}

const TOKEN_KEY = "paperless-token";

export const auth = {
  get token(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(token: string | null) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* stockage indisponible */
    }
    window.dispatchEvent(new Event("auth-change"));
  },
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/* ---------- État de connexion (en ligne / hors ligne) ---------- */

let offline = typeof navigator !== "undefined" && !navigator.onLine;
const offlineListeners = new Set<() => void>();
function setOffline(v: boolean) {
  if (v === offline) return;
  offline = v;
  offlineListeners.forEach((l) => l());
}
export const connectivity = {
  get: () => offline,
  subscribe: (l: () => void) => {
    offlineListeners.add(l);
    return () => offlineListeners.delete(l);
  },
};
if (typeof window !== "undefined") {
  window.addEventListener("offline", () => setOffline(true));
  window.addEventListener("online", () => setOffline(false));
}

// Serveur injoignable (réseau coupé, Paperless arrêté, proxy en erreur).
// Le proxy de Vite répond 500 (corps vide, text/plain) quand Paperless est arrêté ;
// nginx/Traefik répondent 502/503/504.
const isUnreachable = (e: unknown) =>
  !(e instanceof ApiError) || [0, 500, 502, 503, 504].includes(e.status);

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json; version=9");
  // Messages d'erreur de Paperless dans la langue de l'interface.
  headers.set("Accept-Language", locale());
  if (auth.token) headers.set("Authorization", `Token ${auth.token}`);
  if (init.body && typeof init.body === "string") headers.set("Content-Type", "application/json");
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError(0, t("Server unreachable"));
  }
  if (res.status === 401) {
    auth.set(null);
    throw new ApiError(401, t("Session expired"));
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = await res.json();
      msg = typeof body === "object" ? Object.values(body).flat().join(" ") : String(body);
    } catch {
      /* corps non JSON */
    }
    throw new ApiError(res.status, msg || t("Error {status}", { status: res.status }));
  }
  return res;
}

/** Appel réseau direct, sans repli hors ligne (utilisé par la synchro). */
export async function netApi<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await request(path, init);
  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function netBlob(path: string): Promise<Blob> {
  return (await request(path)).blob();
}

/** Appel API avec repli sur la copie hors ligne (lecture seule) si le serveur est injoignable. */
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  // Lecture : on n'attend pas indéfiniment un réseau qui ne répond pas (iPhone avec un
  // Wi-Fi sans internet, réseau mobile faible) ; au-delà, on bascule sur la copie locale.
  const ctrl = method === "GET" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), offline ? 3000 : 8000) : null;
  try {
    if (!navigator.onLine) throw new ApiError(0, t("Offline"));
    const out = await netApi<T>(path, ctrl ? { ...init, signal: ctrl.signal } : init);
    setOffline(false);
    return out;
  } catch (e) {
    if (!isUnreachable(e)) throw e;
    setOffline(true);
    if (!getPrefs().offline) throw new ApiError(0, t("Server unreachable"));
    if (method !== "GET") throw new ApiError(0, t("Offline: read-only, changes are not possible"));
    let local: unknown;
    try {
      local = await offlineApi(path);
    } catch (err) {
      throw new ApiError(0, t("Offline copy unreadable: {message}", { message: (err as Error).message }));
    }
    if (local === undefined) throw new ApiError(0, t("Offline: content not available"));
    return local as T;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Miniatures et PDF : copie locale d'abord (instantané), réseau sinon. */
export async function apiBlob(path: string): Promise<Blob> {
  const local = await offlineBlob(path).catch(() => undefined);
  if (local) return local;
  try {
    return await netBlob(path);
  } catch (e) {
    if (isUnreachable(e)) {
      setOffline(true);
      throw new ApiError(0, t("Offline: file not synced yet"));
    }
    throw e;
  }
}

const LAST_USER = "last-username";
/** Dernier compte connecté sur cet appareil : prérempli à la connexion. */
export function lastUser() {
  try {
    return localStorage.getItem(LAST_USER) ?? "";
  } catch {
    return "";
  }
}

/** Le mot de passe est bon, mais le compte demande un code à usage unique. */
export class CodeError extends Error {}
export class WrongPassword extends Error {}

export async function login(username: string, password: string, code?: string) {
  let res: Response;
  try {
    res = await fetch("/api/token/", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ username, password, ...(code && { code }) }),
    });
  } catch {
    throw new Error(t("Server unreachable. Check your connection."));
  }
  if (res.status === 400 || res.status === 401) {
    // Paperless ne traduit pas ces deux messages : « MFA code is required » et « Invalid MFA code ».
    const body = await res.json().catch(() => null);
    const messages: unknown[] = Array.isArray(body?.non_field_errors) ? body.non_field_errors : [];
    if (messages.some((m) => String(m).includes("MFA code")))
      throw new CodeError(code ? t("Wrong or already used code. Wait for the next one, then try again.") : "");
    throw new WrongPassword(t("Wrong username or password."));
  }
  if (!res.ok) throw new Error(t("Server unreachable. Check your connection."));
  const { token } = await res.json();
  try {
    localStorage.setItem(LAST_USER, username);
  } catch {
    /* stockage indisponible */
  }
  auth.set(token);
}

// Règles de filtre des vues enregistrées → paramètres de l'API.
// Correspondance extraite du frontend Paperless 2.20 (filter-rule-type.ts).
export const RULES: Record<number, [string, boolean, string?]> = {
  0: ["title__icontains", false], 1: ["content__icontains", false], 2: ["archive_serial_number", false],
  3: ["correspondent__id", false, "correspondent__isnull"], 26: ["correspondent__id__in", true],
  27: ["correspondent__id__none", true], 25: ["storage_path__id", false, "storage_path__isnull"],
  30: ["storage_path__id__in", true], 31: ["storage_path__id__none", true],
  4: ["document_type__id", false, "document_type__isnull"], 28: ["document_type__id__in", true],
  29: ["document_type__id__none", true], 5: ["is_in_inbox", false], 6: ["tags__id__all", true],
  22: ["tags__id__in", true], 17: ["tags__id__none", true], 7: ["is_tagged", false],
  8: ["created__date__lt", false], 9: ["created__date__gt", false], 43: ["created__date__lte", false],
  44: ["created__date__gte", false], 10: ["created__year", false], 11: ["created__month", false],
  12: ["created__day", false], 13: ["added__date__lt", false], 14: ["added__date__gt", false],
  45: ["added__date__lte", false], 46: ["added__date__gte", false], 15: ["modified__date__lt", false],
  16: ["modified__date__gt", false], 18: ["archive_serial_number__isnull", false],
  23: ["archive_serial_number__gt", false], 24: ["archive_serial_number__lt", false],
  19: ["title_content", false], 20: ["query", false], 21: ["more_like_id", false],
  32: ["owner__id", false], 33: ["owner__id__in", true], 34: ["owner__isnull", false],
  35: ["owner__id__none", true], 37: ["shared_by__id", true], 36: ["custom_fields__icontains", false],
  38: ["custom_fields__id__all", true], 39: ["custom_fields__id__in", true],
  40: ["custom_fields__id__none", true], 41: ["has_custom_fields", false],
  42: ["custom_field_query", false], 47: ["mime_type", false],
};

export function viewParams(v: SavedView): Record<string, string> {
  const out: Record<string, string[]> = {};
  for (const r of v.filter_rules) {
    const rule = RULES[r.rule_type];
    if (!rule) continue;
    const [key, multi, isnull] = rule;
    if (r.value === null && isnull) {
      out[isnull] = ["1"];
      continue;
    }
    if (r.value === null) continue;
    const val = r.value === "true" ? "1" : r.value === "false" ? "0" : r.value;
    out[key] = multi ? [...(out[key] ?? []), val] : [val];
  }
  const params = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join(",")]));
  if (v.sort_field && !params.query) params.ordering = `${v.sort_reverse ? "-" : ""}${v.sort_field}`;
  return params;
}

export function documentsUrl(params: Record<string, string>, page: number, pageSize = 40) {
  const p = new URLSearchParams({
    ...params,
    ...(params.query && { query: expandQuery(params.query) }),
    page: String(page),
    page_size: String(pageSize),
    truncate_content: "true",
  });
  if (!p.has("ordering") && !p.has("query") && !p.has("more_like_id")) p.set("ordering", "-created");
  return `/api/documents/?${p}`;
}

export interface SearchResult {
  total: number;
  documents: Doc[];
  saved_views: SavedView[];
  tags: Tag[];
  correspondents: Named[];
  document_types: Named[];
  storage_paths: Named[];
  custom_fields: CustomField[];
}

export async function uploadDocument(file: File, title?: string): Promise<string> {
  const body = new FormData();
  body.append("document", file);
  if (title) body.append("title", title);
  return api<string>("/api/documents/post_document/", { method: "POST", body });
}

export type BulkMethod =
  | { method: "modify_tags"; parameters: { add_tags: number[]; remove_tags: number[] } }
  | { method: "set_correspondent"; parameters: { correspondent: number | null } }
  | { method: "set_document_type"; parameters: { document_type: number | null } }
  | { method: "delete"; parameters: Record<string, never> }
  | { method: "merge"; parameters: { metadata_document_id: number; delete_originals: boolean; archive_fallback: boolean } }
  | { method: "edit_pdf"; parameters: { operations: PdfOperation[]; update_document: boolean; delete_original: boolean; include_metadata: boolean } };

/** Une page du résultat : numéro d'origine, rotation ajoutée, document de sortie. */
export interface PdfOperation {
  page: number;
  rotate: number;
  doc: number;
}

export function bulkEdit(documents: number[], op: BulkMethod) {
  return api("/api/documents/bulk_edit/", { method: "POST", body: JSON.stringify({ documents, ...op }) });
}

/** Crée un tag / correspondant / type et renvoie son id. */
export async function createObject(path: string, body: Record<string, unknown>) {
  const obj = await api<{ id: number }>(path, { method: "POST", body: JSON.stringify(body) });
  return obj.id;
}

export interface Suggestions {
  correspondents: number[];
  tags: number[];
  document_types: number[];
  storage_paths: number[];
  dates: string[];
}
