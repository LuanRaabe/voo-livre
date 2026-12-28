// Valida os JSONs salvos: ruas conectadas, comida distribuída, nada sobre rua.
import { validateCity } from '../src/world/generator';
import { decodeManifest } from '../src/world/cityTypes';
import { readFileSync, readdirSync } from 'fs';
let bad = 0;
for (const id of ['orla', 'centro', 'historia']) {
  const manifest = decodeManifest(JSON.parse(readFileSync(`data/cities/${id}/manifest.json`, 'utf8')))!;
  const chunks = readdirSync(`data/cities/${id}/chunks`).sort().map(f => JSON.parse(readFileSync(`data/cities/${id}/chunks/${f}`, 'utf8')));
  const errors = validateCity(manifest, chunks);
  console.log(id, errors.length ? 'ERROS: ' + errors.join('; ') : `ok (${chunks.length} chunks)`);
  if (errors.length) bad = 1;
}
process.exit(bad);
