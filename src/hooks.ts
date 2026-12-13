import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, apiBlob, auth, connectivity, type CustomField, type Named, type Paged, type SavedView, type Stats, type Tag, type Task } from "./api";
import { dateFormat } from "./i18n";

export function useToken() {
  const [token, setToken] = useState(auth.token);
  useEffect(() => {
    const on = () => setToken(auth.token);
    window.addEventListener("auth-change", on);
    return () => window.removeEventListener("auth-change", on);
  }, []);
  return token;
}

function useLookup<T extends { id: number }>(key: string, path: string) {
  const q = useQuery({
    queryKey: [key],
    queryFn: () => api<Paged<T>>(`${path}?page_size=1000&ordering=name`),
    staleTime: 60_000,
  });
  const byId = useMemo(() => new Map((q.data?.results ?? []).map((x) => [x.id, x])), [q.data]);
  return { list: q.data?.results ?? [], byId };
}

export const useTags = () => useLookup<Tag>("tags", "/api/tags/");
export const useCorrespondents = () => useLookup<Named>("correspondents", "/api/correspondents/");
export const useTypes = () => useLookup<Named>("types", "/api/document_types/");

export const useStoragePaths = () => useLookup<Named>("storage_paths", "/api/storage_paths/");
export const useCustomFields = () => useLookup<CustomField>("custom_fields", "/api/custom_fields/");
export const useSavedViews = () => useLookup<SavedView>("saved_views", "/api/saved_views/");

export const useStats = () =>
  useQuery({ queryKey: ["stats"], queryFn: () => api<Stats>("/api/statistics/") });

// Les miniatures et aperçus exigent l'en-tête d'auth : on les charge en blob.
export function useBlobQuery(path: string | null) {
  return useQuery({
    queryKey: ["blob", path],
    queryFn: async () => URL.createObjectURL(await apiBlob(path!)),
    enabled: !!path,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  });
}

/** Fichier brut (pour le lecteur PDF), copie locale d'abord. */
export function useBlob(path: string | null) {
  return useQuery({
    queryKey: ["raw-blob", path],
    queryFn: () => apiBlob(path!),
    enabled: !!path,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    retry: false,
  });
}

export function useBlobUrl(path: string | null) {
  return useBlobQuery(path).data ?? null;
}

const isActive = (t: Task) => t.status === "PENDING" || t.status === "STARTED" || t.status === "RETRY";

/** Imports récents, rafraîchis toutes les 3 s tant qu'un traitement est en cours. */
export function useImports(watch = false) {
  const offline = useSyncExternalStore(connectivity.subscribe, connectivity.get);
  const q = useQuery({
    queryKey: ["tasks"],
    queryFn: () => api<Task[]>("/api/tasks/?task_name=consume_file&acknowledged=false"),
    enabled: !offline,
    staleTime: 30_000,
    retry: false,
    refetchInterval: (query) => (query.state.data?.some(isActive) ? 3000 : watch ? 15_000 : false),
  });
  const list = q.data ?? [];
  return {
    ...q,
    active: list.filter(isActive),
    failed: list.filter((t) => t.status === "FAILURE" || t.status === "REVOKED"),
    done: list.filter((t) => t.status === "SUCCESS"),
  };
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function formatDate(d: string | null | undefined) {
  if (!d) return "";
  const date = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  return isNaN(date.getTime()) ? d : dateFormat({ day: "numeric", month: "short", year: "numeric" }).format(date);
}
