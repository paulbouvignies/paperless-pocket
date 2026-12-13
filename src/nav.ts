// Mémorise la dernière liste de documents affichée, pour naviguer
// précédent / suivant depuis la fiche d'un document.

const KEY = "doc-list";

export function rememberList(ids: number[], from: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ids, from }));
  } catch {
    /* stockage indisponible */
  }
}

export function listContext(id: number) {
  try {
    const { ids, from } = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { ids: number[]; from: string };
    const index = ids.indexOf(id);
    if (index < 0) return null;
    return { prev: ids[index - 1] ?? null, next: ids[index + 1] ?? null, index, total: ids.length, from, ids };
  } catch {
    return null;
  }
}
