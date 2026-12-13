// Synchronisation de la copie hors ligne : tout Paperless en lecture seule
// (métadonnées, texte OCR, miniatures, PDF). Incrémentale : seuls les
// documents dont « modified » a changé sont retéléchargés.

import { auth, netApi, netBlob, type Doc, type Paged } from "../api";
import { getPrefs } from "../prefs";
import { idb } from "./db";
import { invalidateOfflineCache } from "./emulate";
import { outbox } from "./outbox";
import { t } from "../i18n";

export const LOOKUPS = {
  tags: "/api/tags/",
  correspondents: "/api/correspondents/",
  document_types: "/api/document_types/",
  storage_paths: "/api/storage_paths/",
  custom_fields: "/api/custom_fields/",
  saved_views: "/api/saved_views/",
} as const;

export interface SyncState {
  running: boolean;
  phase: string;
  done: number;
  total: number;
  lastSync: string | null;
  docCount: number;
  bytes: number;
  error: string | null;
  /** Fichiers que la dernière synchro n'a pas pu garder. */
  failed: number;
}

let state: SyncState = {
  running: false, phase: "", done: 0, total: 0, lastSync: null, docCount: 0, bytes: 0, error: null, failed: 0,
};
const listeners = new Set<() => void>();
const emit = (patch: Partial<SyncState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const syncStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

type Versions = Record<string, string>;

async function usage() {
  try {
    return (await navigator.storage?.estimate())?.usage ?? 0;
  } catch {
    return 0;
  }
}

export async function loadSyncInfo() {
  const meta = await idb.get<{ lastSync: string; docCount: number }>("meta", "info").catch(() => undefined);
  emit({ lastSync: meta?.lastSync ?? null, docCount: meta?.docCount ?? 0, bytes: await usage() });
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

/** Faux après une déconnexion ou quand la copie est désactivée dans les paramètres. */
const allowed = () => !!auth.token && getPrefs().offline;
// Augmente à chaque effacement : une synchro commencée avant doit s'arrêter.
let epoch = 0;

export async function runSync() {
  if (state.running || !allowed() || !navigator.onLine) return;
  const started = epoch;
  const stopped = () => epoch !== started || !allowed();
  emit({ running: true, error: null, phase: t("Preparing"), done: 0, total: 0 });
  try {
    // Demande au navigateur de ne pas effacer ces données sous pression d'espace.
    await navigator.storage?.persist?.().catch(() => false);

    emit({ phase: t("Tags and correspondents") });
    for (const [key, path] of Object.entries(LOOKUPS)) {
      const page = await netApi<Paged<unknown>>(`${path}?page_size=100000`);
      await idb.put("lookups", key, page.results);
    }

    emit({ phase: t("Document list") });
    const index = await netApi<Paged<{ id: number; modified: string }>>(
      "/api/documents/?page_size=100000&fields=id,modified",
    );
    const remote = new Map(index.results.map((d) => [d.id, d.modified]));
    const localDocs = await idb.getAll<Doc>("docs");
    const local = new Map(localDocs.map((d) => [d.id, d.modified]));

    const removed = [...local.keys()].filter((id) => !remote.has(id));
    await idb.delete("docs", removed);
    await idb.delete("files", removed.flatMap((id) => [`${id}:thumb`, `${id}:preview`]));

    // Les documents modifiés hors ligne gardent leur version locale jusqu'à l'envoi.
    const waiting = new Set(outbox.get().map((p) => p.id));
    const changed = [...remote].filter(([id, m]) => local.get(id) !== m && !waiting.has(id)).map(([id]) => id);
    emit({ phase: t("Metadata and text"), done: 0, total: changed.length });
    for (let i = 0; i < changed.length; i += 50) {
      if (stopped()) throw new Error(t("Signed out"));
      const batch = changed.slice(i, i + 50);
      const page = await netApi<Paged<Doc>>(`/api/documents/?id__in=${batch.join(",")}&page_size=50`);
      await idb.putMany("docs", page.results.map((d) => [d.id, d]));
      emit({ done: Math.min(i + 50, changed.length) });
    }

    const versions = (await idb.get<Versions>("meta", "fileVersions")) ?? {};
    for (const id of removed) {
      delete versions[`${id}:thumb`];
      delete versions[`${id}:preview`];
    }
    const todo: { key: string; url: string; modified: string }[] = [];
    for (const [id, modified] of remote) {
      for (const kind of ["thumb", "preview"] as const) {
        const key = `${id}:${kind}`;
        if (versions[key] !== modified) todo.push({ key, url: `/api/documents/${id}/${kind}/`, modified });
      }
    }
    emit({ phase: t("Files"), done: 0, total: todo.length });
    let n = 0;
    let failed = 0;
    await pool(todo, 3, async (f) => {
      if (stopped()) throw new Error(t("Signed out"));
      try {
        const blob = await netBlob(f.url);
        if (stopped()) return;
        await idb.put("files", f.key, blob);
        versions[f.key] = f.modified;
      } catch {
        failed++; // fichier indisponible ou stockage refusé : on réessaiera à la prochaine synchro
      }
      n++;
      if (n % 10 === 0) await idb.put("meta", "fileVersions", versions);
      emit({ done: n });
    });
    if (stopped()) throw new Error(t("Signed out"));
    await idb.put("meta", "fileVersions", versions);

    invalidateOfflineCache();
    const info = { lastSync: new Date().toISOString(), docCount: remote.size };
    await idb.put("meta", "info", info);
    emit({ ...info, running: false, phase: "", bytes: await usage(), failed });
  } catch (e) {
    if (stopped()) {
      // Une écriture a pu se terminer après l'effacement : on efface de nouveau.
      await idb.wipe().catch(() => {});
      invalidateOfflineCache();
      emit({ running: false, phase: "", error: null });
      // Reconnexion ou réactivation entre-temps : on repart de zéro.
      runSync();
    } else emit({ running: false, phase: "", error: (e as Error).message });
  }
}

let timer: ReturnType<typeof setInterval> | null = null;

/** Synchro au démarrage, toutes les 15 min et au retour du réseau. */
export function startAutoSync() {
  if (timer) return;
  loadSyncInfo();
  setTimeout(runSync, 3000);
  timer = setInterval(runSync, 15 * 60_000);
  window.addEventListener("online", runSync);
}

export async function wipeOffline() {
  epoch++;
  if (timer) clearInterval(timer);
  timer = null;
  window.removeEventListener("online", runSync);
  await idb.wipe();
  invalidateOfflineCache();
  emit({ lastSync: null, docCount: 0, bytes: await usage(), failed: 0, error: null });
}
