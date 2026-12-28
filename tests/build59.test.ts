// Build 59: dois modos — Livre (jogo atual intacto) × História
// (mapa fixo gigante, Cidade Grande), save separado por modo,
// lugares reservados marcados e pré-leitura em janela no mapa
// grande. Separação e fundação; missões/ninho/parceiro depois.
import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'fs';
import { generateCity, validateCity, PATTERNS, ALL_PATTERNS } from '../src/world/generator';
import { manifestSchemaError } from '../src/world/cityTypes';
import { parseCityKey, ensureGeneratedCity } from '../src/world/cityLoader';
import { MODE_INFO, STORY_MAP, STORY_CITY_KEY, isStoryReservedKind } from '../src/core/modes';
import { Save, saveBestScore, type StorageLike } from '../src/core/save';
import { storyMarkers, nearestStoryMarker } from '../src/gameplay/storyMarkers';
import { ChunkStreamer } from '../src/world/chunkStreamer';
import { setCityCells, CONFIG } from '../src/config';

const src = (f: string) => readFileSync(f, 'utf8');

// Gera uma vez pra suíte inteira (mapa grande, ~1,5 s).
const historia = generateCity('historia', STORY_MAP.seed);

class MemoryStorage implements StorageLike {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
}

describe('dois modos (build 59)', () => {
  test('dimensões declaradas: História 4.608 m/1.296 chunks, 9x o Livre', () => {
    expect(STORY_MAP.cells).toBe(1152);
    expect(STORY_MAP.sizeMeters).toBe(4608);
    expect(STORY_MAP.chunksPerSide).toBe(36);
    expect(STORY_MAP.chunks).toBe(1296);
    expect(STORY_MAP.chunks as number).toBe(144 * 9);
    expect(STORY_CITY_KEY).toBe('historia:historia-01');
    expect(MODE_INFO.livre.name).toBe('Modo Livre');
    expect(MODE_INFO.historia.name).toBe('Modo História');
  });

  test('Cidade Grande não entra na escolha de cidade do Livre', () => {
    expect(Object.keys(PATTERNS).sort()).toEqual(['centro', 'orla']);
    expect(ALL_PATTERNS.historia.name).toBe('Cidade Grande');
    expect(ensureGeneratedCity('historia', 'outra-seed')).toBeNull();
  });

  test('chave da História só aceita a seed oficial (mapa fixo)', () => {
    expect(parseCityKey('historia:historia-01'))
      .toEqual({ patternId: 'historia', seed: 'historia-01', generated: false });
    expect(parseCityKey('historia:brisa-42')).toBeNull();
    expect(parseCityKey('orla:brisa-42')!.generated).toBe(true);
  });

  test('schema aceita 384 e 1.152, recusa outro tamanho', () => {
    const base = { schemaVersion: 2, cellSize: 4, chunkCells: 32, legend: {} };
    expect(manifestSchemaError({ ...base, size: 384, cells: 'C'.repeat(384 * 384) })).toBeNull();
    expect(manifestSchemaError({ ...base, size: 1152, cells: 'C'.repeat(1152 * 1152) })).toBeNull();
    expect(manifestSchemaError({ ...base, size: 512, cells: 'C'.repeat(512 * 512) })).toContain('geometria');
  });
});

describe('Cidade Grande gerada (build 59)', () => {
  test('manifest e chunks no tamanho declarado, cidade válida', () => {
    const { manifest, chunks } = historia;
    expect(manifest.pattern).toBe('historia');
    expect(manifest.name).toBe('Cidade Grande');
    expect(manifest.size).toBe(1152);
    expect(manifest.cells.length).toBe(1152 * 1152);
    expect(chunks.length).toBe(1296);
    expect(validateCity(manifest, chunks)).toEqual([]);
    // Spawn ao sul, rumo ao centro/orla (heading PI = -z).
    expect(manifest.spawn.heading).toBe(Math.PI);
    expect(manifest.spawn.z).toBeGreaterThan(1000);
  });

  test('lugares reservados marcados: ninho, parceiro e missões', () => {
    const reserved = historia.manifest.pois.filter(p => isStoryReservedKind(p.kind));
    expect(reserved.filter(p => p.kind === 'historia-ninho')).toHaveLength(1);
    expect(reserved.filter(p => p.kind === 'historia-parceiro')).toHaveLength(1);
    expect(reserved.filter(p => p.kind === 'historia-missao').length).toBeGreaterThanOrEqual(3);
    for (const poi of reserved) {
      expect(Math.abs(poi.x)).toBeLessThan(STORY_MAP.sizeMeters / 2);
      expect(Math.abs(poi.z)).toBeLessThan(STORY_MAP.sizeMeters / 2);
    }
    // Ninho dentro do Parque do Ninho (célula de parque).
    const ninho = reserved.find(p => p.kind === 'historia-ninho')!;
    const cx = Math.floor(ninho.x / 4 + 576), cz = Math.floor(ninho.z / 4 + 576);
    expect(historia.manifest.cells[cz * 1152 + cx]).toBe('P');
  });

  test('JSON fixo em disco é o mapa gerado (manifest + 1.296 chunks)', () => {
    const onDisk = JSON.parse(src('data/cities/historia/manifest.json'));
    expect(onDisk.cells).toBe(historia.manifest.cells);
    expect(onDisk.pois).toEqual(historia.manifest.pois);
    expect(onDisk.spawn).toEqual(historia.manifest.spawn);
    expect(readdirSync('data/cities/historia/chunks')).toHaveLength(1296);
  });

  test('gerar não vaza o tamanho pro CONFIG (Livre continua 384)', () => {
    expect(CONFIG.cityCells).toBe(384);
    const orla = generateCity('orla', 'fortaleza-01');
    expect(orla.manifest.size).toBe(384);
    expect(CONFIG.cityCells).toBe(384);
  });

  test('Orla e Centro geram iguais aos JSONs oficiais (Livre intacto)', () => {
    for (const [id, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { manifest, chunks } = generateCity(id, seed);
      const official = JSON.parse(src(`data/cities/${id}/manifest.json`));
      expect(JSON.stringify(manifest)).toBe(JSON.stringify(official));
      expect(chunks).toHaveLength(144);
    }
  });
});

describe('save separado por modo (build 59)', () => {
  test('recorde de um modo não aparece no outro', () => {
    const save = new Save(new MemoryStorage());
    save.setMode('historia');
    save.modeData().cityKey = STORY_CITY_KEY;
    expect(saveBestScore(save, 40)).toBe(true);
    expect(save.data.historia.progress[STORY_CITY_KEY].bestScore).toBe(40);
    expect(save.data.livre.progress[STORY_CITY_KEY]).toBeUndefined();
    save.setMode('livre');
    expect(saveBestScore(save, 15)).toBe(true);
    expect(save.data.livre.progress['orla:fortaleza-01'].bestScore).toBe(15);
    expect(save.data.historia.progress['orla:fortaleza-01']).toBeUndefined();
  });
});

describe('marcadores reservados (build 59)', () => {
  test('extrai só os historia-* e acha o mais perto no raio', () => {
    const markers = storyMarkers(historia.manifest);
    expect(markers.length).toBeGreaterThanOrEqual(5);
    expect(markers.every(m => isStoryReservedKind(m.kind))).toBe(true);
    const ninho = markers.find(m => m.kind === 'historia-ninho')!;
    expect(nearestStoryMarker(markers, ninho.x + 5, ninho.z, 42)?.kind).toBe('historia-ninho');
    expect(nearestStoryMarker(markers, 0, 0, 10)).toBeNull();
    const orla = generateCity('orla', 'fortaleza-01').manifest;
    expect(storyMarkers(orla)).toEqual([]);
  });
});

describe('pré-leitura em janela no mapa grande (build 59)', () => {
  const fakeCity = (loaded: string[]) => ({
    manifest: historia.manifest,
    source: 'json' as const,
    loadChunk: async (cx: number, cz: number) => {
      loaded.push(cx + ',' + cz);
      return { chunk: [cx, cz] as [number, number], cells: '', buildings: [], props: [], food: [], perches: [] };
    },
  });
  const fakeScene = { add() {}, remove() {} };
  const fakeBuilder = { build: () => ({ group: {} }), dispose() {} };
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

  test('janela baixa só ao redor do jogador, nunca os 1.296', async () => {
    setCityCells(1152);
    try {
      const loaded: string[] = [];
      const streamer = new ChunkStreamer(fakeScene, fakeCity(loaded) as any, fakeBuilder as any);
      streamer.prefetchWindowChunks = CONFIG.prefetchWindowChunks; // 8
      const sp = historia.manifest.spawn;
      streamer.prefetchAll(sp.x, sp.z, sp.heading);
      await sleep(120);
      // Janela 17x17 = 289 no máximo, bem longe dos 1.296.
      expect(loaded.length).toBeGreaterThan(0);
      expect(loaded.length).toBeLessThanOrEqual(289);
      expect(loaded.length).toBeLessThan(1296 / 4);
      streamer.disposeAll();
    } finally {
      setCityCells(384);
    }
  });

  test('sem janela (Livre), pré-lê o mapa inteiro como antes', async () => {
    const loaded: string[] = [];
    const orla = generateCity('orla', 'fortaleza-01').manifest;
    const city = { ...fakeCity(loaded), manifest: orla };
    const streamer = new ChunkStreamer(fakeScene, city as any, fakeBuilder as any);
    let all = 0;
    streamer.onAllChunks = chunks => { all = chunks.length; };
    streamer.prefetchAll(orla.spawn.x, orla.spawn.z, orla.spawn.heading);
    await sleep(120);
    expect(loaded).toHaveLength(144);
    expect(all).toBe(144);
    streamer.disposeAll();
  });
});

describe('ligação menu/main (build 59)', () => {
  test('menu escolhe modo, História sem cidade/seed nova', () => {
    const menu = src('src/ui/menu.ts');
    expect(menu).toContain('id="btn-mode-livre"');
    expect(menu).toContain('id="btn-mode-historia"');
    expect(menu).toContain('chooseMode(mode: GameMode)');
    expect(menu).toContain('id="story-section"');
    expect(menu).toContain('id="story-map"');
    expect(menu).toContain("newCity.style.display = historia ? 'none' : 'block'");
    expect(menu).not.toContain('id="btn-play"');
  });

  test('main troca o tamanho do mundo e o save pelo modo', () => {
    const main = src('src/main.ts');
    expect(main).toContain('setCityCells(manifest.size)');
    expect(main).toContain('save.setMode(sel.mode)');
    expect(main).toContain("streamer.prefetchWindowChunks = sel.mode === 'historia' ? CONFIG.prefetchWindowChunks : 0");
    expect(main).toContain('storyMarkers.setManifest(manifest');
    expect(main).toContain('startMode:');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.24.0'");
    expect(version).toContain('BUILD_NUMBER = 59');
    expect(JSON.parse(src('package.json')).version).toBe('1.24.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('Build 59 — dois modos');
    expect(changelog).toContain('| 59 | minor | v1.24.0 |');
  });
});
