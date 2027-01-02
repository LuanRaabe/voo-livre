// Build 63: dois modos — Livre (jogo atual intacto) × História
// (mapa fixo gigante, Cidade Grande), save separado por modo,
// lugares reservados marcados e pré-leitura em janela no mapa
// grande; junto, prédios com cor de verdade na sombra e varandas
// encostadas. Na branch dos modos correu como builds 60/61
// (v1.25.0/v1.25.1); renumerado no merge pra build 63 (v1.27.0),
// porque a main já tinha builds 60–62. A separação nasceu na
// preview da build 59; o mapa dobrou de lado (4,6 km -> 9,2 km,
// pedido do Luan: "ainda me parece pequeno, FAÇA MAIOR") com
// despejo de cache/silhueta, índice espacial de zebras e grafo de
// pedestres compacto pra abertura e o voo não travarem.
// Missões/ninho/parceiro depois.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync, readdirSync } from 'fs';
import { generateCity, validateCity, PATTERNS, ALL_PATTERNS } from '../src/world/generator';
import { manifestSchemaError, encodeManifest, decodeManifest } from '../src/world/cityTypes';
import { parseCityKey, ensureGeneratedCity } from '../src/world/cityLoader';
import { MODE_INFO, STORY_MAP, STORY_CITY_KEY, isStoryReservedKind } from '../src/core/modes';
import { Save, saveBestScore, type StorageLike } from '../src/core/save';
import { storyMarkers, nearestStoryMarker } from '../src/gameplay/storyMarkers';
import { ChunkStreamer } from '../src/world/chunkStreamer';
import { StreetNetwork } from '../src/world/street';
import { setCityCells, CONFIG } from '../src/config';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

const src = (path: string) => readProjectSource(path);

// Gera uma vez pra suíte inteira (mapa grande, ~5 s).
const historia = generateCity('historia', STORY_MAP.seed);

class MemoryStorage implements StorageLike {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
}

describe('dois modos (build 63)', () => {
  test('dimensões declaradas: História 9.216 m/5.184 chunks, 36x o Livre', () => {
    expect(STORY_MAP.cells).toBe(2304);
    expect(STORY_MAP.sizeMeters).toBe(9216);
    expect(STORY_MAP.chunksPerSide).toBe(72);
    expect(STORY_MAP.chunks).toBe(5184);
    expect(STORY_MAP.chunks as number).toBe(144 * 36);
    // Dobro do lado e 4x a área da primeira Cidade Grande.
    expect(STORY_MAP.sizeMeters as number).toBe(4608 * 2);
    expect(STORY_MAP.chunks as number).toBe(1296 * 4);
    expect(STORY_CITY_KEY).toBe('historia:historia-01');
    expect(MODE_INFO.livre.name).toBe('Modo Livre');
    expect(MODE_INFO.historia.name).toBe('Modo História');
  });

  test('Cidade Grande não entra na escolha de cidade do Livre', () => {
    // Cidade única no Livre: só a Orla (Centro saiu).
    expect(Object.keys(PATTERNS)).toEqual(['orla']);
    expect(ALL_PATTERNS.historia.name).toBe('Cidade Grande');
    expect(ensureGeneratedCity('historia', 'outra-seed')).toBeNull();
  });

  test('chave da História só aceita a seed oficial (mapa fixo)', () => {
    expect(parseCityKey('historia:historia-01'))
      .toEqual({ patternId: 'historia', seed: 'historia-01', generated: false });
    expect(parseCityKey('historia:brisa-42')).toBeNull();
    expect(parseCityKey('orla:brisa-42')!.generated).toBe(true);
  });

  test('schema aceita 384 e 2.304, recusa outro tamanho (incl. o mapa antigo)', () => {
    const base = { schemaVersion: 2, cellSize: 4, chunkCells: 32, legend: {} };
    expect(manifestSchemaError({ ...base, size: 384, cells: 'C'.repeat(384 * 384) })).toBeNull();
    expect(manifestSchemaError({ ...base, size: 2304, cells: 'C'.repeat(2304 * 2304) })).toBeNull();
    expect(manifestSchemaError({ ...base, size: 1152, cells: 'C'.repeat(1152 * 1152) })).toContain('geometria');
    expect(manifestSchemaError({ ...base, size: 512, cells: 'C'.repeat(512 * 512) })).toContain('geometria');
    // Forma compacta em disco (rows-rle-v1) valida e expande igual.
    const encoded = encodeManifest(historia.manifest);
    expect(manifestSchemaError(encoded)).toBeNull();
    expect(decodeManifest(encoded)!.cells).toBe(historia.manifest.cells);
    expect(decodeManifest({ ...encoded, rowIndex: [99999] })).toBeNull();
  });
});

describe('Cidade Grande gerada (build 63)', () => {
  test('manifest e chunks no tamanho declarado, cidade válida', () => {
    const { manifest, chunks } = historia;
    expect(manifest.pattern).toBe('historia');
    expect(manifest.name).toBe('Cidade Grande');
    expect(manifest.size).toBe(2304);
    expect(manifest.cells.length).toBe(2304 * 2304);
    expect(chunks.length).toBe(5184);
    expect(validateCity(manifest, chunks)).toEqual([]);
    // Spawn no ninho do Parque do Ninho (build 74: ilha),
    // rumo ao norte (heading PI = -z).
    expect(manifest.spawn.heading).toBe(Math.PI);
    expect(manifest.spawn.z).toBeGreaterThan(0);
    expect(manifest.spawn.z).toBeLessThan(1500);
    // Validar 5.184 chunks passa dos 5 s padrão em máquina lenta
    // (build 61: timeout explícito, a validação em si é a mesma).
  }, 30000);

  test('lugares reservados marcados: ninho, parceiro e missões', () => {
    const reserved = historia.manifest.pois.filter(p => isStoryReservedKind(p.kind));
    // Build 74: ninho do parque + ninho final na ilha adjacente.
    expect(reserved.filter(p => p.kind === 'historia-ninho')).toHaveLength(2);
    expect(reserved.filter(p => p.kind === 'historia-parceiro')).toHaveLength(1);
    expect(reserved.filter(p => p.kind === 'historia-missao').length).toBeGreaterThanOrEqual(3);
    for (const poi of reserved) {
      expect(Math.abs(poi.x)).toBeLessThan(STORY_MAP.sizeMeters / 2);
      expect(Math.abs(poi.z)).toBeLessThan(STORY_MAP.sizeMeters / 2);
    }
    // Ninho dentro do Parque do Ninho (célula de parque).
    const ninho = reserved.find(p => p.kind === 'historia-ninho')!;
    const cx = Math.floor(ninho.x / 4 + 1152), cz = Math.floor(ninho.z / 4 + 1152);
    expect(historia.manifest.cells[cz * 2304 + cx]).toBe('P');
    // Distâncias de cidade grande (build 74: ilha): ninho
    // longe do píer, do outro lado do parque e do comercial.
    const pier = historia.manifest.pois.find(p => p.kind === 'pier')!;
    expect(Math.hypot(ninho.x - pier.x, ninho.z - pier.z)).toBeGreaterThan(3000);
  });

  test('JSON fixo em disco é o mapa gerado (manifest + 5.184 chunks)', () => {
    const raw = JSON.parse(src('data/cities/historia/manifest.json'));
    // Em disco a grade vai compactada (build 63): manifest bem
    // menor que os 5,3 MB da grade crua, e expande idêntico.
    // Build 79: as alturas do relevo (RLE) somam ~0,2 MB.
    expect(raw.cells).toBeUndefined();
    expect(JSON.stringify(raw).length).toBeLessThan(1536 * 1024);
    const onDisk = decodeManifest(raw)!;
    expect(onDisk.cells).toBe(historia.manifest.cells);
    expect(encodeManifest(historia.manifest)).toEqual(raw);
    expect(onDisk.pois).toEqual(historia.manifest.pois);
    expect(onDisk.spawn).toEqual(historia.manifest.spawn);
    expect(readdirSync('data/cities/historia/chunks')).toHaveLength(5184);
  });

  test('gerar não vaza o tamanho pro CONFIG (Livre continua 384)', () => {
    expect(CONFIG.cityCells).toBe(384);
    const orla = generateCity('orla', 'fortaleza-01');
    expect(orla.manifest.size).toBe(384);
    expect(CONFIG.cityCells).toBe(384);
  });

  test('Orla do Livre usa distritos procedurais (zip 33) e é determinística', () => {
    // Build 105 (zip 33): o Modo Livre ganhou distritos procedurais
    // (comercial, orla, industrial, residencial), então a orla deixou de
    // ser idêntica ao manifest oficial antigo em data/cities/orla.
    const a = generateCity('orla', 'fortaleza-01');
    const b = generateCity('orla', 'fortaleza-01');
    expect(a.manifest.size).toBe(384);
    expect(a.chunks).toHaveLength(144);
    expect(a.chunks.reduce((n, c) => n + c.buildings.length, 0)).toBeGreaterThan(0);
    expect(encodeManifest(a.manifest)).toEqual(encodeManifest(b.manifest));
  });
});

describe('save separado por modo (build 63)', () => {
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

describe('marcadores reservados (build 63)', () => {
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

describe('pré-leitura em janela no mapa grande (build 63)', () => {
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

  test('janela baixa só ao redor do jogador, nunca os 5.184', async () => {
    setCityCells(2304);
    try {
      const loaded: string[] = [];
      const streamer = new ChunkStreamer(fakeScene, fakeCity(loaded) as any, fakeBuilder as any);
      streamer.prefetchWindowChunks = CONFIG.prefetchWindowChunks; // 8
      const sp = historia.manifest.spawn;
      streamer.prefetchAll(sp.x, sp.z, sp.heading);
      await sleep(120);
      // Janela 17x17 = 289 no máximo, bem longe dos 5.184.
      expect(loaded.length).toBeGreaterThan(0);
      expect(loaded.length).toBeLessThanOrEqual(289);
      expect(loaded.length).toBeLessThan(5184 / 10);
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
    streamer.prefetchWindowChunks = 0; // o main liga 0 no Modo Livre (build 97: padrão 5)
    let all = 0;
    streamer.onAllChunks = chunks => { all = chunks.length; };
    streamer.prefetchAll(orla.spawn.x, orla.spawn.z, orla.spawn.heading);
    await sleep(120);
    expect(loaded).toHaveLength(144);
    expect(all).toBe(144);
    streamer.disposeAll();
  });
});

describe('ligação menu/main (build 63)', () => {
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
    const session = src('src/gameplay/gameSession.ts');
    expect(session).toContain('context.setCityCells(manifest.size)');
    expect(session).toContain('context.save.setMode(sel.mode)');
    expect(session).toContain("context.streamer.prefetchWindowChunks = sel.mode === 'historia' ? context.CONFIG.prefetchWindowChunks : 0");
    expect(session).toContain('context.storyMarkers.setManifest(manifest');
    expect(session).toContain("context.state.set('flying')");
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('Build 63 — dois modos');
    expect(changelog).toContain('| 63 | minor | v1.27.0 |');
  });
});

describe('mapa maior sem travar (build 63)', () => {
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

  test('voar o mapa inteiro não acumula cache: despejo limita a janela+margem', async () => {
    setCityCells(2304);
    try {
      let loadedTotal = 0;
      const city = {
        manifest: historia.manifest, source: 'json' as const,
        loadChunk: async (cx: number, cz: number) => {
          loadedTotal++;
          return { chunk: [cx, cz] as [number, number], cells: '', buildings: [], props: [], food: [], perches: [] };
        },
      };
      const streamer = new ChunkStreamer(
        { add() {}, remove() {} } as any, city as any,
        { build: () => ({ group: {} }), dispose() {} } as any);
      streamer.prefetchWindowChunks = CONFIG.prefetchWindowChunks;
      let evictedTotal = 0;
      streamer.onChunksEvicted = list => { evictedTotal += list.length; };
      const bound = (2 * (CONFIG.prefetchWindowChunks + CONFIG.prefetchEvictMarginChunks) + 1) ** 2;
      // Travessia sul -> norte em passos de 512 m (4 chunks).
      for (let z = 4000; z >= -4000; z -= 512) {
        streamer.prefetchAll(0, z, Math.PI);
        await sleep(30);
        expect(streamer.readyCount).toBeLessThanOrEqual(bound);
      }
      // Leu muito mais que o teto (a janela andou) e despejou o
      // que ficou pra trás: memória acompanha a janela.
      expect(loadedTotal).toBeGreaterThan(bound);
      expect(evictedTotal).toBeGreaterThan(0);
      expect(streamer.readyCount).toBeLessThan(5184 / 5);
      streamer.disposeAll();
    } finally {
      setCityCells(384);
    }
  });

  test('índice de zebras: entorno contém toda zebra perto e é fração do total', () => {
    setCityCells(2304);
    try {
      const net = new StreetNetwork(historia.manifest.cells, 'historia', false);
      // Build 74: ilha tem menos rua que o quadrado antigo.
      expect(net.crosswalks.length).toBeGreaterThan(7000);
      for (const [x, z] of [[0, 0], [-3000, 2000], [2500, -2500], [0, 3234]] as const) {
        const near = net.crosswalksNear(x, z, 192);
        expect(near.length).toBeLessThan(net.crosswalks.length / 20);
        const nearIds = new Set(near.map(cw => cw.id));
        // Nenhuma zebra com centro a até 150 m pode faltar.
        for (const cw of net.crosswalks) {
          if (Math.hypot(cw.center.x - x, cw.center.z - z) <= 150)
            expect(nearIds.has(cw.id)).toBe(true);
        }
      }
    } finally {
      setCityCells(384);
    }
  });

  test('grafo de pedestres compacto: nós/arestas/adjacência coerentes', () => {
    setCityCells(2304);
    try {
      const net = new StreetNetwork(historia.manifest.cells, 'historia', true);
      expect(net.pedNodeCount).toBeGreaterThan(800000);
      expect(net.pedEdgeCount).toBeGreaterThan(1000000);
      // Amostra espalhada: adjacência aponta pra arestas que
      // ligam de volta, grau bate com a lista materializada.
      for (let id = 0; id < net.pedNodeCount; id += 9973) {
        const node = net.pedNodeAt(id);
        expect(node.id).toBe(id);
        expect('SPAIEX').toContain(node.char);
        const adj = net.pedAdjOf(id);
        expect(adj.length).toBe(net.pedDegree(id));
        for (const { edge, to } of adj) {
          const e = net.pedEdgeAt(edge);
          expect(e.a === id || e.b === id).toBe(true);
          expect(e.a === to || e.b === to).toBe(true);
          if (e.kind === 'crossing') expect(e.crosswalkId).toBeGreaterThanOrEqual(0);
        }
      }
      const near = net.pedNodesNear(0, 3234, 155);
      expect(near.length).toBeGreaterThan(0);
      for (const node of near)
        expect(Math.hypot(node.x - 0, node.z - 3234)).toBeLessThanOrEqual(155);
    } finally {
      setCityCells(384);
    }
  });

  test('silhueta remove chunks despejados e compacta sem perder os restantes', async () => {
    const { FarCity } = await import('../src/world/farCity');
    const prevThree = (globalThis as any).THREE;
    const prevDoc = (globalThis as any).document;
    class Obj3D {
      position = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
      scale = { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
      rotation = { set() {} };
      matrix = new Float32Array(16);
      updateMatrix() {
        this.matrix.fill(0);
        this.matrix[0] = this.scale.x; this.matrix[5] = this.scale.y; this.matrix[10] = this.scale.z;
        this.matrix[12] = this.position.x; this.matrix[13] = this.position.y; this.matrix[14] = this.position.z;
      }
    }
    class InstancedMesh {
      count: number; name = ''; frustumCulled = true;
      castShadow = false; receiveShadow = false;
      instanceMatrix: any;
      constructor(public geometry: any, public material: any, capacity: number) {
        this.count = capacity;
        this.instanceMatrix = {
          array: new Float32Array(capacity * 16), needsUpdate: false,
          addUpdateRange() {},
        };
      }
      setMatrixAt(i: number, m: Float32Array) { this.instanceMatrix.array.set(m, i * 16); }
      // Cor por instância da silhueta (build 81).
      instanceColor: any = null;
      setColorAt(i: number, _c: any) {
        if (!this.instanceColor)
          this.instanceColor = { array: new Float32Array(4096 * 3), needsUpdate: false };
        this.instanceColor.array.set([1, 1, 1], i * 3);
      }
    }
    class Group {
      children: any[] = []; name = '';
      add(o: any) { this.children.push(o); }
      remove(o: any) { this.children = this.children.filter(c => c !== o); }
      traverse(fn: (o: any) => void) { this.children.forEach(fn); }
    }
    (globalThis as any).THREE = {
      CanvasTexture: class { colorSpace = ''; magFilter = 0; minFilter = 0; generateMipmaps = true; dispose() {} },
      SRGBColorSpace: 'srgb', LinearFilter: 1,
      PlaneGeometry: class {
        attributes = { position: { count: 0, getX: () => 0, getZ: () => 0, setY() {} } };
        rotateX() {} dispose() {}
      },
      BoxGeometry: class { translate() {} dispose() {} },
      MeshBasicMaterial: class { map: any; constructor(o: any) { this.map = o?.map; } dispose() {} },
      Color: class { constructor(public hex: string) {} },
      Mesh: class {
        rotation = { x: 0 }; position = { set() {} }; name = '';
        constructor(public geometry: any, public material: any) {}
      },
      Group, InstancedMesh, Object3D: Obj3D,
    };
    (globalThis as any).document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => ({
        createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData() {},
      }) }),
    };
    try {
      setCityCells(2304);
      const far = new FarCity({ add() {}, remove() {} } as any);
      far.setManifest(historia.manifest);
      const byKey = new Map(historia.chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c]));
      for (let cz = 60; cz < 66; cz++) for (let cx = 33; cx < 39; cx++)
        far.addChunk(byKey.get(cx + ',' + cz)!);
      const before = far.boxCount;
      expect(before).toBeGreaterThan(0);
      far.removeChunks([[33, 60], [34, 60], [35, 60]]);
      expect(far.boxCount).toBeLessThan(before);
      expect((far as any).mesh.count).toBe(far.boxCount);
      // Remover de novo é no-op; chunk removido pode voltar.
      const after = far.boxCount;
      far.removeChunks([[33, 60]]);
      expect(far.boxCount).toBe(after);
      far.addChunk(byKey.get('33,60')!);
      expect(far.boxCount).toBeGreaterThan(after);
    } finally {
      setCityCells(384);
      (globalThis as any).THREE = prevThree;
      (globalThis as any).document = prevDoc;
    }
  });
});

describe('cor do prédio e varanda encostada (build 63)', () => {
  test('paleta de fachada saturada e vidro/guarda-corpo escuros no pipeline', () => {
    const props = src('tools/assets-pipeline/props.py');
    for (const hex of ['0xeda06f', '0x7fc9b4', '0xe8c355',
                       '0x84aede', '0xe97f92', '0xab8fdd'])
      expect(props).toContain(hex);
    expect(props).toContain("('glass', 0x2e7fa8)");
    expect(props).toContain("('rail', 0x63b6c4)");
    // A paleta pastel lavada da build 33 saiu.
    expect(props).not.toContain('0xbbcfeb');
  });

  test('varanda: laje embutida, laterais no LOD e mãos-francesas', () => {
    const props = src('tools/assets-pipeline/props.py');
    // Laje 0,18 de espessura, centro z=4,42 e profundidade 1,16:
    // entra 0,16 na parede (face em z=4,0) e o topo segue em 0,69.
    expect(props).toContain('m.box((x, 0.60, 4.42), (2.1, 0.18, 1.16)');
    // Laterais do guarda-corpo sem exceção pro LOD (o padrão
    // "() if lod" segue existindo em outros props, não aqui).
    const balcony = props.slice(props.indexOf('varandas só na frente'));
    expect(balcony.slice(0, 1400)).not.toContain('if lod');
    expect(props).toContain('m.box((x + sx * 1.02, 1.12, 4.48), (0.08, 0.85, 1.0)');
    // Mãos-francesas sob a laje.
    expect(props).toContain('rot=rot_matrix(rx=42)');
  });

  test('kit regenerado dentro do orçamento', () => {
    expect(ASSET_METRICS['predio'].tris).toBeLessThanOrEqual(2400);
    expect(ASSET_METRICS['predio-lod'].tris).toBeLessThanOrEqual(1100);
    expect(ASSET_METRICS['predio'].tris).toBe(2237);
    expect(ASSET_METRICS['predio-lod'].tris).toBe(802);
  });

  test('luz de sombra menos azulada, jogo e debug em paridade', () => {
    const env = src('src/world/environment.ts');
    const dbg = src('src/debug/modelViewer.ts');
    for (const s of [env, dbg]) {
      expect(s).toContain('HemisphereLight(0xe8f2f7, 0xb59a72, 1.0)');
      expect(s).toContain('DirectionalLight(0xd6e6ee,');
      // Os hex antigos só podem aparecer em comentário histórico.
      expect(s).not.toContain('HemisphereLight(0xd8f0ff');
      expect(s).not.toContain('DirectionalLight(0xbfe0f5');
    }
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('prédios com cor de verdade na sombra e varandas');
    expect(changelog).toContain('| 63 | minor | v1.27.0 |');
  });
});
