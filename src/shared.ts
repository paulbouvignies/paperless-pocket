// Files shared from another app (Android and desktop Chrome). The service worker receives
// them and keeps them in this cache until the user confirms the upload.
const CACHE = "shared-files"; // same name in public/sw.js

export async function readShared(): Promise<File[]> {
  if (!("caches" in window) || !(await caches.has(CACHE))) return [];
  const cache = await caches.open(CACHE);
  const out: File[] = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    if (!res) continue;
    const blob = await res.blob();
    out.push(new File([blob], decodeURIComponent(res.headers.get("X-File-Name") ?? "document"), { type: blob.type }));
  }
  return out;
}

export const clearShared = async () => {
  if ("caches" in window) await caches.delete(CACHE);
};
