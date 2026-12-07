// Service worker du site LSPD : permet d'installer le site sur l'écran d'accueil
// et d'afficher les notifications envoyées par GitHub Actions (Firebase Cloud Messaging).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("push", e => {
  let j = {};
  try { j = e.data ? e.data.json() : {}; } catch (_) { j = { notification: { body: e.data ? e.data.text() : "" } }; }
  const n = j.notification || {}, d = j.data || {};
  const title = n.title || d.title || "LSPD — Centre de commandement";
  const body = n.body || d.body || "Nouvelle notification";
  const link = d.link || (j.fcmOptions && j.fcmOptions.link) || "./";
  e.waitUntil(self.registration.showNotification(title, {
    body, icon: "icons/icon-192.png", badge: "icons/badge-96.png",
    tag: d.tag || undefined, renotify: !!d.tag, data: { link }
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
