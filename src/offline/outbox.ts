// Changes made without a network. They wait in localStorage, outside the offline copy:
// an expired session deletes the copy but must not lose the user's work.

import { ApiError, auth, lastUser, netApi, type Doc } from "../api";
import { idb } from "./db";
import { invalidateOfflineCache } from "./emulate";

export type Fields = Pick<Doc, "title" | "created" | "correspondent" | "document_type" | "tags" | "custom_fields">;
type Name = keyof Fields;
export const FIELDS: Name[] = ["title", "created", "correspondent", "document_type", "tags", "custom_fields"];

export interface Pending {
  id: number;
  title: string; // to name the document in messages
  user: string;
  base: Partial<Fields>; // values before the change
  changes: Partial<Fields>;
  /** Values found on the server when someone else changed the same fields. */
  conflicts?: Partial<Fields>;
}

const KEY = "outbox";
const listeners = new Set<() => void>();

function load(): Pending[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
let list = load();

function store(next: Pending[]) {
  // Throws when the storage is full or refused: the caller must tell the user.
  if (next.length) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  list = next;
  listeners.forEach((l) => l());
}

window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  list = load();
  listeners.forEach((l) => l());
});

export const outbox = {
  get: () => list,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  clear: () => store([]),
};

const pick = (d: Fields): Fields => ({
  title: d.title,
  created: d.created.slice(0, 10),
  correspondent: d.correspondent,
  document_type: d.document_type,
  tags: d.tags,
  custom_fields: d.custom_fields ?? [],
});

const byId = (v: Fields["custom_fields"]) => new Map(v.map((f) => [f.field, JSON.stringify(f.value ?? null)]));

function same(name: Name, a: unknown, b: unknown) {
  if (name === "tags") return JSON.stringify([...(a as number[])].sort()) === JSON.stringify([...(b as number[])].sort());
  if (name === "custom_fields") {
    const x = byId(a as Fields["custom_fields"]);
    const y = byId(b as Fields["custom_fields"]);
    return x.size === y.size && [...x].every(([k, v]) => y.get(k) === v);
  }
  return a === b;
}

/** Keeps the changes for later and applies them to the offline copy. */
export async function queueChange(doc: Doc, form: Fields) {
  const before = pick(doc);
  const old = list.find((p) => p.id === doc.id);
  const base: Record<string, unknown> = { ...old?.base };
  const changes: Record<string, unknown> = { ...old?.changes };
  for (const name of FIELDS) {
    if (same(name, before[name], form[name])) continue;
    if (!(name in base)) base[name] = before[name];
    changes[name] = form[name];
    if (same(name, base[name], form[name])) {
      delete base[name];
      delete changes[name];
    }
  }
  const rest = list.filter((p) => p.id !== doc.id);
  const entry = { id: doc.id, title: form.title, user: lastUser(), base, changes } as Pending;
  store(Object.keys(changes).length ? [...rest, entry] : rest);
  const local = await idb.get<Doc>("docs", doc.id).catch(() => undefined);
  if (local) await idb.put("docs", doc.id, { ...local, ...form }).catch(() => {});
  invalidateOfflineCache();
}

/** Compares the three versions. What only one side changed is kept; tags are combined. */
export function mergeChanges({ base, changes }: Pick<Pending, "base" | "changes">, server: Fields) {
  const patch: Record<string, unknown> = {};
  const conflicts: Record<string, unknown> = {};
  for (const name of Object.keys(changes) as Name[]) {
    const mine = changes[name]!;
    if (same(name, server[name], mine)) continue;
    if (name === "tags") {
      const [b, m] = [base.tags!, changes.tags!];
      const next = [...new Set([...server.tags.filter((x) => !b.includes(x) || m.includes(x)), ...m.filter((x) => !b.includes(x))])];
      if (!same("tags", next, server.tags)) patch.tags = next;
    } else if (same(name, server[name], base[name])) patch[name] = changes[name];
    else if (name === "custom_fields") {
      const [b, m, s] = [byId(base.custom_fields!), byId(changes.custom_fields!), byId(server.custom_fields)];
      const touched = [...new Set([...b.keys(), ...m.keys()])].filter((k) => b.get(k) !== m.get(k));
      if (touched.some((k) => s.get(k) !== b.get(k) && s.get(k) !== m.get(k))) conflicts.custom_fields = server.custom_fields;
      else
        patch.custom_fields = [
          ...server.custom_fields.filter((f) => !touched.includes(f.field)),
          ...changes.custom_fields!.filter((f) => touched.includes(f.field)),
        ];
    } else conflicts[name] = server[name];
  }
  return { patch: patch as Partial<Fields>, conflicts: conflicts as Partial<Fields> };
}

export interface FlushResult {
  sent: number;
  /** Changes Paperless refused for good. */
  refused: { title: string; message: string }[];
}

let running: Promise<FlushResult> | null = null;
export const flushOutbox = () => (running ??= flush().finally(() => (running = null)));

async function flush(): Promise<FlushResult> {
  const out: FlushResult = { sent: 0, refused: [] };
  if (!auth.token || !navigator.onLine) return out;
  // Another person signed in on this device.
  if (list.some((p) => p.user !== lastUser())) store(list.filter((p) => p.user === lastUser()));
  for (const entry of [...list]) {
    if (entry.conflicts) continue;
    // Leaves the entry alone if the user changed the document again in the meantime.
    const replace = (next: Pending | null) => list.includes(entry) && store(list.flatMap((p) => (p !== entry ? [p] : next ? [next] : [])));
    try {
      const server = pick(await netApi<Doc>(`/api/documents/${entry.id}/`));
      const { patch, conflicts } = mergeChanges(entry, server);
      if (Object.keys(patch).length) await netApi(`/api/documents/${entry.id}/`, { method: "PATCH", body: JSON.stringify(patch) });
      const left = Object.keys(conflicts) as Name[];
      if (left.length) {
        const keep = (v: Partial<Fields>) => Object.fromEntries(left.map((n) => [n, v[n]])) as Partial<Fields>;
        replace({ ...entry, base: keep(entry.base), changes: keep(entry.changes), conflicts });
      } else {
        replace(null);
        out.sent++;
      }
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 401 || status === 429 || status < 400 || status >= 500) break; // try again later
      replace(null);
      out.refused.push({ title: entry.title, message: (e as Error).message });
    }
  }
  return out;
}

export function resolveConflict(entry: Pending, keepMine: boolean) {
  store(
    list.flatMap((p) => {
      if (p.id !== entry.id) return [p];
      // The server values become the new starting point, so the change applies at the next attempt.
      return keepMine && p.conflicts ? [{ ...p, base: p.conflicts, conflicts: undefined }] : [];
    }),
  );
}
