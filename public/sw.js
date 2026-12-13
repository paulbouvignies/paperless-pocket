// Service worker minimal : met en cache l'interface (HTML, JS, CSS, icônes)
// pour un démarrage instantané. Les appels /api et /share ne sont JAMAIS mis en cache :
// les documents restent toujours ceux du serveur Paperless.
const CACHE = "documents-v2";
const SHELL = ["/", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

// Fichiers partagés depuis une autre app, en attente de confirmation (voir src/shared.ts).
const SHARED = "shared-files";

async function receiveShared(request) {
  try {
    const files = (await request.formData()).getAll("files").filter((f) => f instanceof File && f.size);
    await caches.delete(SHARED);
    const cache = await caches.open(SHARED);
    await Promise.all(
      files.map((f, i) =>
        cache.put(`/shared-file/${i}`, new Response(f, { headers: { "Content-Type": f.type || "application/octet-stream", "X-File-Name": encodeURIComponent(f.name) } })),
      ),
    );
  } catch {
    /* l'app s'ouvre sans fichier */
  }
  return Response.redirect("/", 303);
}

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== SHARED).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === "POST" && url.origin === location.origin && url.pathname === "/share-target") {
    e.respondWith(receiveShared(e.request));
    return;
  }
  if (e.request.method !== "GET" || url.origin !== location.origin || /^\/(api|share)\//.test(url.pathname)) return;

  // Pages : réseau d'abord, cache si hors ligne.
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          // Ni page d'erreur du proxy, ni autre chose que l'interface dans le cache.
          if (res.ok && res.headers.get("Content-Type")?.startsWith("text/html")) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  // Fichiers statiques (noms hachés par Vite) : cache d'abord.
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        }),
    ),
  );
});
