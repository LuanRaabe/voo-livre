// seed + padrão -> data/cities/<padrão>/ (manifest + chunks JSON)
// Uso: bun tools/generate-city.ts [orla|centro|historia] [seed]
// Sem argumento gera só as cidades do Modo Livre; a Cidade Grande
// (historia, build 59) é mapa fixo e só regenera pedindo pelo nome.
import { generateCity, ALL_PATTERNS, PATTERNS, validateCity } from '../src/world/generator';
import { encodeManifest } from '../src/world/cityTypes';
import { mkdirSync, writeFileSync } from 'fs';
const only = process.argv[2];
for (const id of Object.keys(ALL_PATTERNS)) {
  if (only ? only !== id : !(id in PATTERNS)) continue;
  const seed = process.argv[3] || ALL_PATTERNS[id].officialSeed;
  const { manifest, chunks } = generateCity(id, seed);
  const errors = validateCity(manifest, chunks);
  if (errors.length) { console.error(id, 'INVÁLIDA:', errors); process.exit(1); }
  const dir = `data/cities/${id}`;
  mkdirSync(`${dir}/chunks`, { recursive: true });
  writeFileSync(`${dir}/manifest.json`, JSON.stringify(encodeManifest(manifest)));
  for (const ch of chunks) {
    const name = `chunk_${String(ch.chunk[0]).padStart(2, '0')}_${String(ch.chunk[1]).padStart(2, '0')}.json`;
    writeFileSync(`${dir}/chunks/${name}`, JSON.stringify(ch));
  }
  const food = chunks.reduce((a, c) => a + c.food.length, 0);
  console.log(`${id} seed=${seed}: ${chunks.length} chunks, ${food} comidas, válida`);
}
