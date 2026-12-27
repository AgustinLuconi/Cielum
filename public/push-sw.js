// Recibe los avisos aunque la app esté cerrada. Se suma al service worker que genera vite-plugin-pwa.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch { /* sin contenido: se muestra uno general */ }
  const at = (path) => new URL(path, self.registration.scope).href;
  event.waitUntil(self.registration.showNotification(data.title || 'Cielum', {
    body: data.body || 'Hay un aviso del clima. Abrí la app para verlo.',
    tag: data.tag, icon: at('icons/icon-192.png'), lang: 'es-AR',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => c.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow(self.registration.scope);
  })());
});
