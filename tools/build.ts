// Build: empacota src/main.ts num JS só e copia os JSONs da cidade
// pra dist-space/ (index.html + assets/), depois publica no espaço.
//
// Cache-busting: bundle e three saem com hash de conteúdo no nome
// (bundle.<hash8>.js, three.<hash8>.min.js) e o index.html referencia
// esses nomes. Republicar com código diferente muda a URL, então o
// aparelho nunca executa um bundle antigo guardado em cache — foi o que
// aconteceu na correção de 23/12 (URL fixa assets/bundle.js).
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';

const SPACE_DIR = process.env.SPACE_DIR || `${process.env.HOME}/workspace/ts-spaces/voo-livre`;
const hash8 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex').slice(0, 8);

// Hash do fonte inteiro (src/**): qualquer mudança de código/CSS/template
// muda o nome do bundle e a etiqueta de versão exibida no menu.
function hashSources(dir: string): string {
  const h = createHash('sha256');
  const walk = (d: string) => {
    for (const name of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, name.name);
      if (name.isDirectory()) walk(p);
      else { h.update(p); h.update(readFileSync(p)); }
    }
  };
  walk(dir);
  return h.digest('hex').slice(0, 8);
}
// Build 30: todos os modelos são GLB próprios com hash no nome,
// fora do bundle, carregados via GLTFLoader (src/assets/glbAssets).
// Os bytes de todos entram no hash do build (etiqueta muda junto).
const assetFiles: Record<string, string> = {};
const assetBytes = new Map<string, Buffer>();
let assetsHash = '';
for (const f of readdirSync('assets').sort()) {
  if (!f.endsWith('.glb')) continue;
  const name = f.replace(/\.glb$/, '');
  const bytes = readFileSync(`assets/${f}`);
  assetBytes.set(name, bytes);
  assetFiles[name] = `${name}.${hash8(bytes)}.glb`;
  assetsHash += name + hash8(bytes);
}
const buildHash = hash8(hashSources('src') + hash8(assetsHash));
const bundleFile = `bundle.${buildHash}.js`;

rmSync('dist-space', { recursive: true, force: true });
mkdirSync('dist-space/assets', { recursive: true });

const result = await Bun.build({
  entrypoints: ['src/main.ts'],
  outdir: 'dist-space/assets',
  naming: bundleFile,
  target: 'browser',
  minify: true,
  define: {
    __BUILD_HASH__: JSON.stringify(buildHash),
    __ASSET_FILES__: JSON.stringify(assetFiles),
  },
});
if (!result.success) { console.error(result.logs); process.exit(1); }

cpSync('data/cities', 'dist-space/assets/cities', { recursive: true });
for (const [name, bytes] of assetBytes)
  writeFileSync(`dist-space/assets/${assetFiles[name]}`, bytes);
const threeSrc = '/opt/hatch-image/three/three.min.js';
let threeBytes: Buffer;
if (existsSync(threeSrc)) threeBytes = readFileSync(threeSrc);
else if (existsSync(`${SPACE_DIR}/assets/three.min.js`)) threeBytes = readFileSync(`${SPACE_DIR}/assets/three.min.js`);
else {
  // three versionado de um build anterior no espaço
  const prev = existsSync(`${SPACE_DIR}/assets`)
    ? readdirSync(`${SPACE_DIR}/assets`).find(f => /^three\.[0-9a-f]{8}\.min\.js$/.test(f))
    : undefined;
  if (!prev) { console.error('three.min.js não encontrado'); process.exit(1); }
  threeBytes = readFileSync(`${SPACE_DIR}/assets/${prev}`);
}
const threeFile = `three.${hash8(threeBytes)}.min.js`;
writeFileSync(`dist-space/assets/${threeFile}`, threeBytes);

const css = readFileSync('src/ui/styles.css', 'utf8');
const html = readFileSync('src/ui/index.template.html', 'utf8')
  .replace('/*__CSS__*/', css)
  .replace('__THREE_FILE__', threeFile)
  .replace('__BUNDLE_FILE__', bundleFile);
if (html.includes('__THREE_FILE__') || html.includes('__BUNDLE_FILE__')) {
  console.error('placeholder de script não substituído no template'); process.exit(1);
}
writeFileSync('dist-space/index.html', html);

// Publica no espaço (index.html + assets/), removendo bundles antigos
// (inclusive o bundle.js sem hash) pra não sobrar URL velha servível.
mkdirSync(`${SPACE_DIR}/assets`, { recursive: true });
// (o padrão pigeon.*.glb limpa o modelo externo removido na build 10)
for (const f of readdirSync(`${SPACE_DIR}/assets`)) {
  if (/^bundle(\.[0-9a-f]{8})?\.js$/.test(f) || /^three(\.[0-9a-f]{8})?\.min\.js$/.test(f) ||
      /\.[0-9a-f]{8}\.glb$/.test(f) || /^pigeon\.glb$/.test(f) ||
      /^carro-piloto\.glb$/.test(f))
    rmSync(`${SPACE_DIR}/assets/${f}`);
}
cpSync('dist-space/index.html', `${SPACE_DIR}/index.html`);
cpSync('dist-space/assets', `${SPACE_DIR}/assets`, { recursive: true });
console.log(`build ok (${bundleFile}, ${threeFile}, ${assetBytes.size} GLBs) -> dist-space/ e`, SPACE_DIR);
