// Service worker mínimo do Voo Livre (build 50).
// Sem cache nenhum, de propósito: o histórico do jogo é bundle em
// cache no aparelho, então aqui nada é guardado — toda requisição
// vai pra rede, igual sem SW. Ele existe só pro critério de
// instalável (PWA) e pra limpar caches de qualquer SW anterior.
// Atualização: skipWaiting + clients.claim, sem esperar fechar aba.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  // Passthrough puro: rede sempre, cache nunca.
  event.respondWith(fetch(event.request));
});
