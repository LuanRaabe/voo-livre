// Garante assets/<nome>.glb a partir dos arquivos versionados em
// referencias/*.glb.gz.b64 (ou *.glb.b64, inclusive partes .001/.002).
// Os binários de assets/ ficam fora do Git (.gitignore); tanto o build
// quanto os testes chamam ensureAssets() automaticamente no clone limpo.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { join } from 'path';
import { ASSET_NAMES } from '../src/assets/glbAssets';

const B64_RE = /^(.*\.b64)(?:\.(\d+))?$/;

function decodeB64Groups(dir: string): Map<string, Buffer> {
  const groups = new Map<string, { part: number; file: string }[]>();
  for (const name of readdirSync(dir)) {
    const m = B64_RE.exec(name);
    if (!m) continue;
    const key = join(dir, m[1]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push({ part: Number(m[2] || 0), file: join(dir, name) });
  }
  const out = new Map<string, Buffer>();
  for (const [key, chunks] of groups) {
    chunks.sort((a, b) => a.part - b.part);
    const raw = Buffer.concat(chunks.map(c => readFileSync(c.file)));
    let data = Buffer.from(raw.toString('ascii').replace(/\s+/g, ''), 'base64');
    if (key.endsWith('.gz.b64')) data = gunzipSync(data);
    out.set(key, data);
  }
  return out;
}

export function ensureAssets(options: { force?: boolean } = {}): void {
  mkdirSync('assets', { recursive: true });
  const wanted = new Set<string>(ASSET_NAMES.map(name => `${name}.glb`));
  const missing = [...wanted].filter(name => options.force || !existsSync(join('assets', name)));
  if (!missing.length) return;

  const decoded = decodeB64Groups('referencias');
  const restored: string[] = [];
  for (const [key, data] of decoded) {
    const fileName = key.endsWith('.gz.b64')
      ? key.slice('referencias/'.length, -'.gz.b64'.length)
      : key.endsWith('.b64')
        ? key.slice('referencias/'.length, -'.b64'.length)
        : '';
    if (!wanted.has(fileName)) continue;
    const target = join('assets', fileName);
    if (!options.force && existsSync(target)) continue;
    writeFileSync(target, data);
    restored.push(fileName);
  }
  const stillMissing = [...wanted].filter(name => !existsSync(join('assets', name)));
  if (stillMissing.length) {
    throw new Error(`GLBs ausentes em referencias/ (.b64): ${stillMissing.join(', ')}`);
  }
  if (restored.length) console.log(`assets restaurados de referencias/: ${restored.length} GLBs`);
}

if (import.meta.main) ensureAssets({ force: process.argv.includes('--force') });
