// Service worker du site LSPD : permet d'installer le site sur l'écran d'accueil
// et d'afficher les notifications envoyées par GitHub Actions (Firebase Cloud Messaging).
const CACHE = "lspd-v1";
self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(["offline.html", "assets/icons/icon-192.png"])).catch(() => {}));
});
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

// pages : toujours la version en ligne (jamais de vieille version en cache) ; sans réseau, une page d'attente
self.addEventListener("fetch", e => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match("offline.html")) || Response.error()));
});

self.addEventListener("push", e => {
  let j = {};
  try { j = e.data ? e.data.json() : {}; } catch (_) { j = { notification: { body: e.data ? e.data.text() : "" } }; }
  const n = j.notification || {}, d = j.data || {};
  const title = n.title || d.title || "LSPD — Centre de commandement";
  const body = n.body || d.body || "Nouvelle notification";
  const link = d.link || (j.fcmOptions && j.fcmOptions.link) || "./";
  e.waitUntil(self.registration.showNotification(title, {
    body, icon: "assets/icons/icon-192.png", badge: "assets/icons/badge-96.png",
    tag: d.tag || undefined, renotify: false, data: { link }
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.link) || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope)) { await c.focus(); try { await c.navigate(url); } catch (_) {} return; }
    }
    await self.clients.openWindow(url);
  })());
});
