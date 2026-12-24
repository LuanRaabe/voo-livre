// seed + padrão -> data/cities/<padrão>/ (manifest + chunks JSON)
// Uso: bun tools/generate-city.ts [orla|centro] [seed]
import { generateCity, PATTERNS, validateCity } from '../src/world/generator';
import { mkdirSync, writeFileSync } from 'fs';
const only = process.argv[2];
for (const id of Object.keys(PATTERNS)) {
  if (only && only !== id) continue;
  const seed = process.argv[3] || PATTERNS[id].officialSeed;
  const { manifest, chunks } = generateCity(id, seed);
  const errors = validateCity(manifest, chunks);
  if (errors.length) { console.error(id, 'INVÁLIDA:', errors); process.exit(1); }
  const dir = `data/cities/${id}`;
  mkdirSync(`${dir}/chunks`, { recursive: true });
  writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest));
  for (const ch of chunks) {
    const name = `chunk_${String(ch.chunk[0]).padStart(2, '0')}_${String(ch.chunk[1]).padStart(2, '0')}.json`;
    writeFileSync(`${dir}/chunks/${name}`, JSON.stringify(ch));
  }
  const food = chunks.reduce((a, c) => a + c.food.length, 0);
  console.log(`${id} seed=${seed}: ${chunks.length} chunks, ${food} comidas, válida`);
}
