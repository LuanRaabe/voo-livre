// Confere que assets/<nome>.glb existem: os GLBs finais são
// versionados direto em assets/ (os arquivos base antigos de
// referencias/ saíram do repo). Tanto o build quanto os testes
// chamam ensureAssets() pra falhar cedo, com nome, se faltar um.
import { existsSync } from 'fs';
import { join } from 'path';
import { ASSET_NAMES } from '../src/assets/glbAssets';

export function ensureAssets(): void {
  const missing = ASSET_NAMES
    .map(name => `${name}.glb`)
    .filter(name => !existsSync(join('assets', name)));
  if (missing.length) {
    throw new Error(`GLBs ausentes em assets/: ${missing.join(', ')}`);
  }
}

if (import.meta.main) {
  ensureAssets();
  console.log(`assets ok: ${ASSET_NAMES.length} GLBs em assets/`);
}
