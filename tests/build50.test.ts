// Build 50: tela cheia (menu + pausa, trava em paisagem), PWA
// instalável (manifesto + ícones + SW sem cache) e tutorial fora
// do analógico esquerdo.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import {
  fullscreenSupported, fullscreenButtonLabel, isStandaloneDisplay,
  toggleFullscreen, wireFullscreenButtons,
  type FullscreenDocumentLike, type OrientationLike,
} from '../src/ui/fullscreen';
import { registerServiceWorker } from '../src/ui/pwa';

const src = (path: string) => readProjectSource(path);

function fakeDoc(opts: { supported?: boolean; active?: boolean; failOptions?: boolean; failAll?: boolean } = {}) {
  const calls: string[] = [];
  const doc: FullscreenDocumentLike & { calls: string[] } = {
    calls,
    fullscreenElement: opts.active ? {} : null,
    fullscreenEnabled: true,
    documentElement: opts.supported === false ? {} : {
      requestFullscreen: async (options?: { navigationUI?: string }) => {
        calls.push(options ? `request:${options.navigationUI}` : 'request');
        if (opts.failAll || (opts.failOptions && options)) throw new Error('nope');
        doc.fullscreenElement = {};
      },
    },
    exitFullscreen: async () => { calls.push('exit'); doc.fullscreenElement = null; },
  };
  return doc;
}
function fakeOrientation(opts: { failLock?: boolean } = {}) {
  const calls: string[] = [];
  const orientation: OrientationLike & { calls: string[] } = {
    calls,
    lock: async (o: string) => { calls.push(`lock:${o}`); if (opts.failLock) throw new Error('no lock'); },
    unlock: () => { calls.push('unlock'); },
  };
  return orientation;
}

describe('tela cheia (build 50)', () => {
  test('entrar pede fullscreen na raiz e trava em paisagem', async () => {
    const doc = fakeDoc(); const orientation = fakeOrientation();
    expect(await toggleFullscreen(doc, orientation)).toBe('entered');
    expect(doc.calls).toEqual(['request:hide']);
    expect(orientation.calls).toEqual(['lock:landscape']);
  });
  test('opção navigationUI recusada cai pra chamada simples', async () => {
    const doc = fakeDoc({ failOptions: true }); const orientation = fakeOrientation();
    expect(await toggleFullscreen(doc, orientation)).toBe('entered');
    expect(doc.calls).toEqual(['request:hide', 'request']);
  });
  test('trava de orientação falhando não desfaz a tela cheia', async () => {
    const doc = fakeDoc(); const orientation = fakeOrientation({ failLock: true });
    expect(await toggleFullscreen(doc, orientation)).toBe('entered');
  });
  test('sair destrava a orientação e sai do fullscreen', async () => {
    const doc = fakeDoc({ active: true }); const orientation = fakeOrientation();
    expect(await toggleFullscreen(doc, orientation)).toBe('exited');
    expect(orientation.calls).toEqual(['unlock']);
    expect(doc.calls).toEqual(['exit']);
  });
  test('sem suporte (iPhone Safari): unsupported, sem chamar nada', async () => {
    const doc = fakeDoc({ supported: false }); const orientation = fakeOrientation();
    expect(fullscreenSupported(doc)).toBe(false);
    expect(await toggleFullscreen(doc, orientation)).toBe('unsupported');
    expect(orientation.calls).toEqual([]);
  });
  test('fullscreen recusado vira failed, não exceção', async () => {
    const doc = fakeDoc({ failAll: true });
    expect(await toggleFullscreen(doc, fakeOrientation())).toBe('failed');
  });
  test('rótulo e detecção de app instalado', () => {
    expect(fullscreenButtonLabel(false)).toBe('⛶ Tela cheia');
    expect(fullscreenButtonLabel(true)).toBe('⛶ Sair da tela cheia');
    const mm = (q: string) => ({ matches: q.includes('standalone') });
    expect(isStandaloneDisplay(mm, undefined)).toBe(true);
    expect(isStandaloneDisplay(() => ({ matches: false }), true)).toBe(true);
    expect(isStandaloneDisplay(() => ({ matches: false }), undefined)).toBe(false);
    expect(isStandaloneDisplay(undefined, undefined)).toBe(false);
  });
  test('botões somem sem suporte ou já instalado; rótulo acompanha', () => {
    const mkBtn = () => ({
      textContent: '', style: { display: '' }, attrs: {} as Record<string, string>,
      setAttribute(n: string, v: string) { this.attrs[n] = v; },
      addEventListener() {},
    });
    const btn = mkBtn();
    wireFullscreenButtons([btn], { doc: fakeDoc({ supported: false }), standalone: false });
    expect(btn.style.display).toBe('none');
    const btn2 = mkBtn();
    wireFullscreenButtons([btn2], { doc: fakeDoc(), standalone: true });
    expect(btn2.style.display).toBe('none');
    const btn3 = mkBtn();
    wireFullscreenButtons([btn3], { doc: fakeDoc({ active: true }), standalone: false });
    expect(btn3.style.display).toBe('');
    expect(btn3.textContent).toBe('⛶ Sair da tela cheia');
    expect(btn3.attrs['aria-pressed']).toBe('true');
  });
  test('botão no menu inicial e na pausa, ligados no main', () => {
    expect(src('src/ui/menu.ts')).toContain('id="btn-fullscreen-menu"');
    expect(src('src/ui/menu.ts')).toContain('aria-label="Tela cheia"'); // build 88: só ícone
    const html = src('src/ui/index.template.html');
    expect(html).toContain('id="btn-fullscreen-pause"');
    const menuController = src('src/ui/gameMenuController.ts');
    expect(menuController).toContain("querySelectorAll<HTMLElement>('.btn-fullscreen')");
    expect(menuController).toContain('wireFullscreenButtons');
    expect(menuController).toContain('requestAnimationFrame(options.resize)');
    const fs = src('src/ui/fullscreen.ts');
    expect(fs).toContain("lock?.('landscape')");
    expect(fs).toContain('fullscreenchange');
    expect(src('src/ui/styles.css')).toContain('html:fullscreen');
  });
});

describe('PWA (build 50)', () => {
  test('manifesto: nome, fullscreen/paisagem, cores e ícones', () => {
    const manifest = JSON.parse(src('pwa/manifest.webmanifest'));
    expect(manifest.name).toBe('Voo Livre');
    expect(manifest.short_name).toBe('Voo Livre');
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.display_override).toContain('standalone');
    expect(manifest.orientation).toBe('landscape');
    expect(manifest.start_url).toBe('.');
    expect(manifest.scope).toBe('.');
    expect(manifest.theme_color).toBe('#173042');
    expect(manifest.background_color).toBe('#8fd3f4');
    const sizes = manifest.icons.map((i: any) => `${i.sizes}:${i.purpose}`);
    expect(sizes).toContain('192x192:any');
    expect(sizes).toContain('512x512:any');
    expect(sizes).toContain('512x512:maskable');
  });
  test('ícones .b64 decodificam pra PNG do tamanho declarado', () => {
    const expected: Record<string, number> = {
      'icon-192': 192, 'icon-512': 512,
      'icon-maskable-512': 512, 'apple-touch-icon': 180,
    };
    for (const [name, size] of Object.entries(expected)) {
      const png = Buffer.from(src(`pwa/icons/${name}.png.b64`), 'base64');
      expect(png.subarray(0, 8).toString('hex'), name).toBe('89504e470d0a1a0a');
      expect(png.readUInt32BE(16), name).toBe(size); // IHDR width
      expect(png.readUInt32BE(20), name).toBe(size); // IHDR height
    }
  });
  test('index linka manifesto, ícones e metas de app', () => {
    const html = src('src/ui/index.template.html');
    expect(html).toContain('rel="manifest" href="manifest.webmanifest"');
    expect(html).toContain('icons/icon-192.png');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('apple-mobile-web-app-capable');
    expect(html).toContain('name="theme-color"');
  });
  test('service worker sem cache: passthrough e limpa caches antigos', () => {
    const sw = src('pwa/sw.js');
    expect(sw).toContain('skipWaiting');
    expect(sw).toContain('clients.claim');
    expect(sw).toContain('caches.delete');
    expect(sw).toContain('fetch(event.request)');
    expect(sw).not.toContain('caches.open');
    expect(sw).not.toContain('cache.put');
    expect(sw).not.toContain('addAll');
  });
  test('registro do SW só em contexto seguro e com falha ignorada', async () => {
    const registered: string[] = [];
    const nav = { serviceWorker: { register: async (url: string) => { registered.push(url); } } };
    registerServiceWorker(nav, 'https:', 'voo-livre.vercel.app');
    registerServiceWorker(nav, 'http:', 'example.com');
    registerServiceWorker(undefined, 'https:', 'voo-livre.vercel.app');
    await Promise.resolve();
    expect(registered).toEqual(['sw.js']);
    expect(src('src/ui/gameMenuController.ts')).toContain('registerServiceWorker()');
  });
  test('build copia manifesto, SW e ícones pra raiz do dist', () => {
    const build = src('tools/build.ts');
    expect(build).toContain("cpSync('pwa/manifest.webmanifest', 'dist-space/manifest.webmanifest')");
    expect(build).toContain("cpSync('pwa/sw.js', 'dist-space/sw.js')");
    expect(build).toContain('dist-space/icons/');
    expect(build).toContain("hashSources('pwa')");
  });
});

describe('tutorial fora do analógico (build 50)', () => {
  test('cartão no topo centro, em paisagem e retrato', () => {
    const css = src('src/ui/styles.css');
    const build50 = css.slice(css.indexOf('build 50'));
    expect(build50).toContain('#tutorial { top:');
    expect(build50).toContain('bottom: auto');
    expect(build50).toContain('width: min(460px, 46vw)'); // paisagem
    expect(build50).toContain('padding-right: 104px'); // retrato: fora do minimapa
    // Causa raiz: abrir como block encostava o cartão à esquerda.
    expect(src('src/ui/tutorial.ts')).toContain("this.el.style.display = 'flex'");
  });
  test('build 63', () => {
    expect(src('src/core/version.ts')).toContain('BUILD_NUMBER = 110');
    expect(src('src/core/version.ts')).toContain("VERSION = '1.51.0'");
  });
});
