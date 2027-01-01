// Build local reproduzível: empacota src/main.ts + runtime THREE
// (core + GLTFLoader + SkeletonUtils do pacote npm three) e copia
// os JSONs das cidades e os GLBs para dist-space/ (index.html + assets/).
//
// Cache-busting: bundle, three e GLBs levam hash de conteúdo no nome
// (bundle.<hash8>.js, three.<hash8>.min.js, <nome>.<hash8>.glb).
// Publicação externa é opcional: passe --publish ou defina SPACE_DIR.
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, existsSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';
import { ensureAssets } from './restore-assets';
import { assertJsBundleBudget } from './bundleBudget';

const hash8 = (data: string | Buffer | Uint8Array) =>
  createHash('sha256').update(data).digest('hex').slice(0, 8);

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

// Confere os GLBs versionados em assets/ (sem referencias/).
ensureAssets();

// Runtime THREE próprio, empacotado do pacote npm 'three' (sem arquivo externo).
const threeBuild = await Bun.build({
  entrypoints: ['tools/three-entry.js'],
  target: 'browser',
  format: 'iife',
  minify: true,
});
if (!threeBuild.success) { console.error(threeBuild.logs); process.exit(1); }
const threeBytes = new Uint8Array(await threeBuild.outputs[0].arrayBuffer());
const threeFile = `three.${hash8(threeBytes)}.min.js`;

const assetFiles: Record<string, string> = {};
const assetBytes = new Map<string, Buffer>();
let assetsHash = '';
if (existsSync('assets')) for (const f of readdirSync('assets').sort()) {
  if (!f.endsWith('.glb')) continue;
  const name = f.replace(/\.glb$/, '');
  const bytes = readFileSync(`assets/${f}`);
  assetBytes.set(name, bytes);
  assetFiles[name] = `${name}.${hash8(bytes)}.glb`;
  assetsHash += name + hash8(bytes);
}
const buildHash = hash8(hashSources('src') + hashSources('pwa') + hash8(assetsHash) + hash8(threeBytes));
const bundleFile = `bundle.${buildHash}.js`;

rmSync('dist-space', { recursive: true, force: true });
mkdirSync('dist-space/assets', { recursive: true });

const workerBuild = await Bun.build({
  entrypoints: ['src/world/generatorWorker.ts'],
  outdir: 'dist-space/assets',
  format: 'esm',
  naming: `generator.worker.${buildHash}.js`,
  target: 'browser',
  minify: true,
});
if (!workerBuild.success) { console.error(workerBuild.logs); process.exit(1); }
const workerFile = `generator.worker.${buildHash}.js`;

const result = await Bun.build({
  entrypoints: ['src/main.ts'],
  outdir: 'dist-space/assets',
  format: 'esm',
  splitting: true,
  naming: {
    entry: bundleFile,
    chunk: 'chunk.[hash].js',
  },
  target: 'browser',
  minify: true,
  define: {
    __BUILD_HASH__: JSON.stringify(buildHash),
    __ASSET_FILES__: JSON.stringify(assetFiles),
    __GENERATOR_WORKER_FILE__: JSON.stringify(workerFile),
  },
});
if (!result.success) { console.error(result.logs); process.exit(1); }
const outputBytes = await Promise.all(
  [...result.outputs, ...workerBuild.outputs].map(async output => (await output.arrayBuffer()).byteLength),
);
assertJsBundleBudget(threeBytes.byteLength + outputBytes.reduce((total, size) => total + size, 0));

cpSync('data/cities', 'dist-space/assets/cities', { recursive: true });
for (const [name, bytes] of assetBytes)
  writeFileSync(`dist-space/assets/${assetFiles[name]}`, bytes);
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

// PWA (build 50): manifesto + service worker sem cache na raiz e
// ícones decodificados de pwa/icons/*.png.b64 (binário não entra
// no snapshot do GitHub; mesmo padrão dos GLBs em .b64).
cpSync('pwa/manifest.webmanifest', 'dist-space/manifest.webmanifest');
cpSync('pwa/sw.js', 'dist-space/sw.js');
mkdirSync('dist-space/icons', { recursive: true });
for (const f of readdirSync('pwa/icons').sort()) {
  if (!f.endsWith('.png.b64')) continue;
  const png = Buffer.from(readFileSync(`pwa/icons/${f}`, 'utf8'), 'base64');
  if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    console.error(`ícone PWA inválido: pwa/icons/${f}`); process.exit(1);
  }
  writeFileSync(`dist-space/icons/${f.replace(/\.b64$/, '')}`, png);
}

const publish = process.argv.includes('--publish') || Boolean(process.env.SPACE_DIR);
if (publish) {
  const spaceDir = process.env.SPACE_DIR || `${process.env.HOME}/workspace/ts-spaces/voo-livre`;
  mkdirSync(`${spaceDir}/assets`, { recursive: true });
  for (const f of readdirSync(`${spaceDir}/assets`)) {
    if (/^bundle(\.[0-9a-f]{8})?\.js$/.test(f) || /^chunk\.[0-9a-zA-Z_-]+\.js$/.test(f) || /^generator\.worker(\.[0-9a-f]{8})?\.js$/.test(f) || /^three(\.[0-9a-f]{8})?\.min\.js$/.test(f) ||
        /\.[0-9a-f]{8}\.glb$/.test(f) || /^pigeon\.glb$/.test(f) ||
        /^carro-piloto\.glb$/.test(f))
      rmSync(`${spaceDir}/assets/${f}`);
  }
  cpSync('dist-space/index.html', `${spaceDir}/index.html`);
  cpSync('dist-space/assets', `${spaceDir}/assets`, { recursive: true });
  cpSync('dist-space/manifest.webmanifest', `${spaceDir}/manifest.webmanifest`);
  cpSync('dist-space/sw.js', `${spaceDir}/sw.js`);
  cpSync('dist-space/icons', `${spaceDir}/icons`, { recursive: true });
  console.log(`build ok (${bundleFile}, ${threeFile}, ${assetBytes.size} GLBs) -> dist-space/ e ${spaceDir}`);
} else {
  console.log(`build ok (${bundleFile}, ${threeFile}, ${assetBytes.size} GLBs) -> dist-space/`);
}
