/* Shows alerts when AllChat is closed. It keeps no pages, so everybody always sees the newest version. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* an empty push */ }
  e.waitUntil(self.registration.showNotification(d.title || "New message", { body: d.body || "", tag: d.tag || "message", renotify: true, icon: "/api/app-icon?size=192", badge: "/app-icons/alert-96.png", data: { url: d.url || "/chat" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/chat", self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const tab = open.find((c) => new URL(c.url).pathname.startsWith("/chat")) || open[0];
    if (tab) { await tab.focus(); if ("navigate" in tab) await tab.navigate(url.href).catch(() => self.clients.openWindow(url.href)); }
    else await self.clients.openWindow(url.href);
  })());
});
