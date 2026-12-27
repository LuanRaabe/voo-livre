// PWA (build 50): registra o service worker mínimo (pwa/sw.js).
// Estratégia anti-cache-velho: o SW NÃO guarda nada em cache —
// só repassa a rede (fetch passthrough) e apaga caches antigos ao
// ativar. Bundle/GLBs já têm hash no nome e o index é no-cache,
// então build nova nunca fica presa atrás de SW. O SW existe só
// pra satisfazer o critério de instalável dos navegadores.
export function registerServiceWorker(
  nav: { serviceWorker?: { register: (url: string) => Promise<unknown> } } | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined,
  protocol: string = typeof location !== 'undefined' ? location.protocol : '',
  hostname: string = typeof location !== 'undefined' ? location.hostname : '',
): void {
  if (!nav?.serviceWorker) return;
  // SW exige contexto seguro: https ou localhost. Embutido num
  // iframe sem sw.js ao lado, o register falha e é ignorado.
  if (protocol !== 'https:' && hostname !== 'localhost' && hostname !== '127.0.0.1') return;
  const register = () => {
    nav.serviceWorker!.register('sw.js').catch(() => { /* sem SW, jogo igual */ });
  };
  if (typeof window !== 'undefined' && document.readyState !== 'complete')
    window.addEventListener('load', register, { once: true });
  else
    register();
}
