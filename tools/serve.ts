// Servidor estático local sem dependências externas para dist-space/.
// Uso: bun tools/serve.ts (PORT=8080 opcional, padrão 3000).
import { existsSync, statSync } from 'fs';
import { extname, join, normalize } from 'path';

const ROOT = process.env.DIST_DIR || 'dist-space';
const PORT = Number(process.env.PORT || 3000);
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error(`${ROOT}/index.html não encontrado — rode bun run build antes.`);
  process.exit(1);
}

Bun.serve({
  port: PORT,
  fetch(req) {
    const urlPath = decodeURIComponent(new URL(req.url).pathname);
    const rel = normalize(urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, ''));
    const filePath = join(ROOT, rel);
    if (!filePath.startsWith(normalize(ROOT)) || !existsSync(filePath) || !statSync(filePath).isFile())
      return new Response('Not found', { status: 404 });
    const ext = extname(filePath);
    return new Response(Bun.file(filePath), {
      headers: {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      },
    });
  },
});
console.log(`Voo Livre servido em http://localhost:${PORT} (de ${ROOT}/)`);
