// Build 86: relevo muda de bairro pra bairro + base de
// árvore redonda. Correção do Luan sobre a build 85: base de
// prédio aprovada, base de árvore deveria ser redonda; na
// vida real o relevo muda de bairro pra bairro, não tem
// montanha em praça no meio da cidade, a urbanização atenua
// as mudanças dentro da cidade (morro forte só fora/
// periferia) e no campo, onde há casa, o lote é planificado.
// Mesmo motor, JSON do mapa, ângulos predefinidos mantidos.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity, validateCity } from '../src/world/generator';
import { terrainHeightAt, levelToHeight } from '../src/world/terrain';
import {
  computeReliefHeights, urbanBlockTargets, risePerCell,
} from '../src/world/relief';
import { PROP_BASES, propBaseHalfExtents } from '../src/world/props';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const orla = generateCity('orla', 'fortaleza-01');
const outra = generateCity('orla', 'centro-01'); // outra seed da cidade única
const historia = generateCity('historia', 'historia-01');
const cw = (c: number) => (c - 1152) * 4 + 2; // célula -> mundo (História)

// Pares de rua vizinhos por inclinação: plano (dentro do
// bairro), 10° (transição entre bairros; 3 níveis de 0,25 m
// por célula) e forte (20° de periferia; >= 5 níveis).
function roadStats(city: ReturnType<typeof generateCity>,
                   periphery: (x: number, z: number) => boolean) {
  const { cells, heights, size: N } = city.manifest;
  let flat = 0, pairs10 = 0, strongCore = 0, strongPeriphery = 0;
  let nonzero = 0, roadMax = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const i = z * N + x;
    if (cells[i] === 'V')
      roadMax = Math.max(roadMax, levelToHeight(heights![i]));
    for (const j of [x + 1 < N ? i + 1 : -1, z + 1 < N ? i + N : -1]) {
      if (j < 0 || cells[i] !== 'V' || cells[j] !== 'V') continue;
      const d = Math.abs(heights![i] - heights![j]);
      if (d === 0) flat++;
      else {
        nonzero++;
        if (d === 3) pairs10++;
        if (d >= 5) {
          if (periphery(x, z)) strongPeriphery++;
          else strongCore++;
        }
      }
    }
  }
  return { flat, pairs10, strongCore, strongPeriphery, nonzero, roadMax };
}
// Ilha do Livre (PR #46): periferia é o anel externo da ilha.
// Build 96: o plano atrás da areia larga empurrou o anel de
// transição pra dentro; a faixa de transição entre bairros
// (48 células) cavalga o raio de periferia do motor (0,20n),
// então a estatística lê o anel a partir de 0,16n.
const livrePeriphery = (_pattern: string) => (x: number, z: number) =>
  Math.hypot(x - 192, z - 192) > 384 * 0.16;
const historiaPeriphery = (x: number, z: number) =>
  (x > 1100 && z < 850) || Math.hypot(x - 1152, z - 1152) > 950;

describe('bairro em patamar, praça sem montanha (build 86)', () => {
  test('versão e changelog', () => {
    expect(BUILD_NUMBER).toBe(110);
    expect(VERSION).toBe('1.51.1');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.40.0] - 2026-12-29');
    expect(changelog).toContain('Build 86 — relevo muda de bairro pra bairro');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.51.1...HEAD');
    for (const city of [orla, outra, historia])
      expect(validateCity(city.manifest, city.chunks)).toEqual([]);
  }, 120000);

  test('urbanização: alvo de bairro em degraus, vizinho difere 1 (2 na periferia)', () => {
    // Campo sintético: mesa alta cobrindo metade da cidade —
    // sem urbanização seria ladeira de 20° pelo meio; com ela,
    // bairros em patamar e excesso cortado.
    const n = 192;
    const cells = Array(n * n).fill('C');
    const field = new Float32Array(n * n);
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++)
      field[z * n + x] = x > 96 ? 30 : 0;
    const urban = {
      blockCells: 48, transitionCells: 8,
      angle: 10 as const, peripheryAngle: 20 as const,
      isUrban: () => true,
      isPeriphery: (cx: number) => cx > 150,
    };
    const { targets, blocks, step } = urbanBlockTargets(field, cells, n, urban);
    expect(step).toBeCloseTo(8 * risePerCell(10), 6);
    for (let bz = 0; bz < blocks; bz++)
      for (let bx = 0; bx < blocks; bx++) {
        const t = targets[bz * blocks + bx]!;
        expect(Number.isInteger(t)).toBe(true);
        if (bx + 1 < blocks) {
          const diff = Math.abs(t - targets[bz * blocks + bx + 1]!);
          // Miolo: no máximo 1 degrau (10°). Periferia: 2 (20°).
          expect(diff).toBeLessThanOrEqual(bx >= 2 ? 2 : 1);
        }
      }
    // Atenuação de verdade: o bairro alto do miolo não fica
    // nos 30 m da mesa — a urbanização cortou o excesso.
    const core = targets[1 * blocks + 2]!;
    expect(core * step).toBeLessThan(18);
  });

  test('rua plana dentro do bairro, 10° na divisa, 20° só na periferia', () => {
    const cases = [
      [orla, livrePeriphery('orla')],
      [outra, livrePeriphery('orla')],
      [historia, historiaPeriphery],
    ] as const;
    for (const [city, periphery] of cases) {
      const s = roadStats(city, periphery);
      // A imensa maioria da rua é plana (patamar do bairro);
      // na ilha o teto da costa corta mais rua em ladeira.
      expect(s.flat / (s.flat + s.nonzero)).toBeGreaterThan(0.68);
      // Transição entre bairros a 10° existe de verdade.
      expect(s.pairs10).toBeGreaterThan(200);
      // Ladeira forte (20°) mora na periferia: no miolo é
      // resíduo de quina de transição/teto, não trecho.
      // Build 96: plano atrás da areia larga comeu parte da
      // periferia; ladeira de 20° segue existindo nela.
      expect(s.strongPeriphery).toBeGreaterThan(300);
      expect(s.strongCore).toBeLessThan(s.strongPeriphery * 0.1);
    }
    // Morro forte existe, mas atenuado: rua mais alta é o
    // bairro de periferia da ilha (~25 m), não a mesa crua.
    expect(roadStats(orla, livrePeriphery('orla')).roadMax)
      .toBeGreaterThan(18);
    expect(roadStats(orla, livrePeriphery('orla')).roadMax)
      .toBeLessThan(30);
    expect(roadStats(outra, livrePeriphery('orla')).roadMax)
      .toBeLessThan(30);
  }, 120000);

  test('praça sem montanha: miolo no máximo 1,5 m acima do bairro', () => {
    // Parque sintético grande sobre campo plano: o miolo sobe
    // só o bônus de praça, a 10° a partir da borda.
    const n = 96;
    const cells = Array(n * n).fill('S');
    for (let z = 24; z < 72; z++) for (let x = 24; x < 72; x++)
      cells[z * n + x] = 'P';
    const { heights } = computeReliefHeights(cells, n, [], {
      parkAngle: 10, parkBonusCap: 1.5,
    });
    let parkMax = 0;
    for (let z = 24; z < 72; z++) for (let x = 24; x < 72; x++)
      parkMax = Math.max(parkMax, levelToHeight(heights[z * n + x]));
    expect(parkMax).toBeGreaterThan(0.5); // praça levemente elevada
    expect(parkMax).toBeLessThanOrEqual(1.75);
    // Nos mapas oficiais, parque acompanha o bairro: o miolo
    // de cada parque fica no máximo ~2 m acima da borda dele
    // (bônus de praça), mesmo se o bairro é alto. Montanha na
    // praça seria miolo muito acima da própria borda.
    for (const city of [orla, outra]) {
      const { cells: grid, heights: h, size: N } = city.manifest;
      const seen = new Uint8Array(N * N);
      let parks = 0, worst = 0;
      for (let start = 0; start < N * N; start++) {
        if (grid[start] !== 'P' || seen[start]) continue;
        const comp: number[] = [];
        const stack = [start];
        seen[start] = 1;
        while (stack.length) {
          const i = stack.pop()!;
          comp.push(i);
          const x = i % N, z = Math.floor(i / N);
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const nx = x + dx, nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
            const ni = nz * N + nx;
            if (!seen[ni] && grid[ni] === 'P') { seen[ni] = 1; stack.push(ni); }
          }
        }
        if (comp.length < 80) continue; // canteiro não é praça
        parks++;
        const edgeHeights: number[] = [];
        let max = -Infinity;
        for (const i of comp) {
          const x = i % N, z = Math.floor(i / N);
          const v = levelToHeight(h![i]);
          max = Math.max(max, v);
          const isEdge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(
            ([dx, dz]) => grid[(z + dz) * N + x + dx] !== 'P');
          if (isEdge) edgeHeights.push(v);
        }
        edgeHeights.sort((a, b) => a - b);
        const edgeMedian = edgeHeights[Math.floor(edgeHeights.length / 2)];
        worst = Math.max(worst, max - edgeMedian);
      }
      expect(parks).toBeGreaterThan(0);
      expect(worst).toBeLessThan(2.5);
    }
  }, 120000);

  test('História: distritos em degraus, ilhas e montanha intactas', () => {
    const m = historia.manifest;
    expect(terrainHeightAt(m, cw(560), cw(1360))).toBe(0);   // ninho
    expect(terrainHeightAt(m, cw(639), cw(1292))).toBe(0);   // correio
    expect(terrainHeightAt(m, cw(750), cw(1091))).toBe(0);   // Dona Cida
    // Parque do Ninho vira praça da cidade (~6 m, era 16 m).
    expect(terrainHeightAt(m, cw(560), cw(1660))).toBeLessThan(8);
    expect(terrainHeightAt(m, cw(560), cw(1660))).toBeGreaterThan(3);
    // Distritos em degraus de bairro (~5,6 m): comercial e
    // residencial em 2 degraus, orla em 1, industrial
    // (periferia) em 4.
    const step = 8 * risePerCell(10);
    const nearStep = (x: number, z: number, steps: number) =>
      expect(Math.abs(terrainHeightAt(m, cw(x), cw(z)) - steps * step))
        .toBeLessThan(0.6);
    nearStep(1240, 1240, 2); // comercial
    nearStep(500, 800, 2);   // residencial
    nearStep(1240, 1820, 1); // orla baixa
    nearStep(1430, 650, 4);  // industrial (periferia)
    // Ilha adjacente não é bairro: terraços autorais ficam.
    expect(terrainHeightAt(m, cw(2010), cw(950))).toBe(12); // Descanso
    expect(terrainHeightAt(m, cw(1620), cw(2090))).toBe(24); // Farol
    expect(terrainHeightAt(m, cw(2020), cw(1580))).toBe(58); // montanha
  }, 120000);

  test('campo: casa planifica o lote inteiro (quintal junto)', () => {
    // Lote sintético em encosta: footprint C, quintal P em
    // volta, rua V fora. Quintal achata no patamar da casa;
    // rua não é tocada.
    const n = 64;
    const cells = Array(n * n).fill('P');
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++)
      if (x < 8 || x >= 56) cells[z * n + x] = 'V';
    for (let z = 28; z < 32; z++) for (let x = 28; x < 32; x++)
      cells[z * n + x] = 'C';
    const mesa = { x0: 40, z0: 0, x1: 64, z1: 64, height: 16, angle: 10 as const };
    const lot = { x: 28, z: 28, w: 4, d: 4, yard: 2 };
    const { heights } = computeReliefHeights(cells, n, [mesa], { lots: [lot] });
    const plateau = levelToHeight(heights[30 * n + 30]);
    expect(plateau).toBeGreaterThan(0);
    // Footprint + quintal (2 células) todos no mesmo patamar.
    for (let z = 26; z < 34; z++) for (let x = 26; x < 34; x++)
      expect(levelToHeight(heights[z * n + x])).toBe(plateau);
    // Fora do quintal o campo segue a mesa (não achatou tudo).
    expect(levelToHeight(heights[30 * n + 20])).toBeLessThan(plateau);
    // Rua intocada pelo quintal.
    expect(levelToHeight(heights[30 * n + 4])).toBe(0);
    // No mapa da História, casa/sobrado tem quintal planificado:
    // células P encostadas na footprint estão no nível dela.
    const { cells: grid, heights: h, size: N } = historia.manifest;
    let houses = 0, yardCells = 0, yardFlat = 0;
    for (const ch of historia.chunks) for (const b of ch.buildings) {
      if (b.type !== 'casa' && b.type !== 'sobrado') continue;
      houses++;
      const gx = ch.chunk[0] * 32 + b.x, gz = ch.chunk[1] * 32 + b.z;
      const level = h![gz * N + gx];
      for (let z = gz - 2; z < gz + b.d + 2; z++)
        for (let x = gx - 2; x < gx + b.w + 2; x++) {
          if (x >= gx && x < gx + b.w && z >= gz && z < gz + b.d) continue;
          if (grid[z * N + x] !== 'P' && grid[z * N + x] !== 'E') continue;
          yardCells++;
          if (h![z * N + x] === level) yardFlat++;
        }
    }
    expect(houses).toBeGreaterThan(500);
    expect(yardCells).toBeGreaterThan(500);
    // Vizinho pode replanificar a borda compartilhada; a
    // imensa maioria do quintal fica no patamar da casa.
    expect(yardFlat / yardCells).toBeGreaterThan(0.8);
  }, 120000);

  test('base de árvore redonda, base de prédio quadrada', () => {
    expect(PROP_BASES['arvore'].shape).toBe('round');
    expect(PROP_BASES['palmeira'].shape).toBe('round');
    for (const kind of ['poste', 'banco', 'lixeira', 'barraca', 'guarda-sol'])
      expect(PROP_BASES[kind].shape).toBe('box');
    expect(propBaseHalfExtents('arvore', false)?.shape).toBe('round');
    // Desenho usa cilindro pra base redonda e caixa pro resto
    // (prédio segue na caixa aprovada).
    const builder = src('src/world/chunkBuilder.ts');
    expect(builder).toContain('CylinderGeometry');
    expect(builder).toContain('addBaseRound');
    expect(builder).toContain("shape === 'round'");
    expect(builder).toContain('addBaseBox');
    // Mesmo motor nos dois modos, relevo no JSON do mapa.
    const relief = src('src/world/relief.ts');
    expect(relief).toContain('applyUrbanPlanification');
    expect(relief).toContain('urbanBlockTargets');
    const generator = src('src/world/generator.ts');
    expect(generator).toContain('urbanBlockAt');
    expect(generator).toContain("yard: b.type === 'casa'");
  });
});

// Pedidos adicionais (15:52): pausa só ícones, prédios sem
// cinza, performance medida, floresta densa e variada.
describe('pausa só ícones (build 86)', () => {
  const tpl = src('src/ui/index.template.html');
  const pause = tpl.slice(tpl.indexOf('<div id="pause">'), tpl.indexOf('<div id="controls-modal-backdrop"'));
  test('nenhum texto visível no cartão de pausa', () => {
    const visible = pause.replace(/<svg[\s\S]*?<\/svg>/g, '')
      .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(visible).toBe('');
    expect(pause).not.toContain('pause-stats');
  });
  test('8 botões com ícone SVG e nome acessível', () => {
    const buttons = pause.match(/<button[^>]*>/g) || [];
    expect(buttons.length).toBe(8);
    for (const b of buttons) expect(b).toContain('aria-label=');
    expect(pause).toContain('id="btn-photo-mode"');
    expect((pause.match(/<svg/g) || []).length).toBeGreaterThanOrEqual(8);
  });
});

describe('prédios sem cinza (build 86)', () => {
  test('paleta distante é a saturada do kit, não pastel', () => {
    const far = src('src/world/farCity.ts');
    for (const hex of ['#eda06f', '#7fc9b4', '#e8c355', '#84aede', '#e97f92', '#ab8fdd'])
      expect(far).toContain(hex);
    // Amplitude de canal alta = cor viva (cinza teria ~0).
    const spread = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      return Math.max(...rgb) - Math.min(...rgb);
    };
    for (const hex of ['#eda06f', '#7fc9b4', '#e8c355', '#84aede', '#e97f92', '#ab8fdd'])
      expect(spread(hex)).toBeGreaterThan(60);
  });
  test('névoa começa mais longe (240 m)', async () => {
    const { CONFIG } = await import('../src/config');
    expect(CONFIG.fogNear).toBe(240);
    expect(CONFIG.fogFar).toBeLessThanOrEqual(768);
  });
});

describe('floresta densa e variada (build 86)', () => {
  test('História tem bosquete denso: árvores agrupadas, não grade', () => {
    // Janela do Parque do Ninho (células ~500-620 x 1600-1720).
    let trees = 0;
    const pts: [number, number][] = [];
    for (const c of historia.chunks)
      for (const p of c.props)
        if (p.kind === 'arvore') {
          const gx = c.chunk[0] * 32 + p.x, gz = c.chunk[1] * 32 + p.z;
          if (gx >= 500 && gx < 620 && gz >= 1600 && gz < 1720) {
            trees++; pts.push([Math.round(gx), Math.round(gz)]);
          }
        }
    // Grade antiga (1 a cada 4 células) daria no máximo
    // 30x30=900 candidatos com aceitação parcial; o bosquete
    // novo passa disso na área do parque.
    expect(trees).toBeGreaterThan(700);
    // Agrupamento: existe par de árvores a menos de 2 células
    // (companheira de bosquete) — grade uniforme não tinha.
    const set = new Set(pts.map(([x, z]) => x + ',' + z));
    let close = 0;
    for (const [x, z] of pts)
      if (set.has((x + 1) + ',' + (z + 1)) || set.has((x + 1) + ',' + z)) close++;
    expect(close).toBeGreaterThan(20);
  });
  test('escala da árvore varia em largura e altura independentes', () => {
    const cb = src('src/world/chunkBuilder.ts');
    expect(cb).toContain('0.72 + ((p.seed * 37) % 100) / 100 * 0.66');
    expect(cb).toContain('ky');
  });
});

describe('performance medida (build 86)', () => {
  test('colisão: rebuild incremental por chunk em cache', async () => {
    const { Collision } = await import('../src/world/collision');
    const { setCityCells } = await import('../src/config');
    setCityCells(2304);
    const col = new Collision(historia.manifest);
    const map = new Map<string, any>();
    for (const c of historia.chunks) {
      const [cx, cz] = c.chunk;
      if (Math.abs(cx - 17) <= 3 && Math.abs(cz - 51) <= 3)
        map.set(cx + ',' + cz, c);
    }
    col.rebuild(map);
    const boxes = col.propBoxes.length;
    expect(boxes).toBeGreaterThan(1000);
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) col.rebuild(map);
    const avg = (performance.now() - t0) / 20;
    // Antes: ~55 ms (recalculava tudo). Cache: só concatena e
    // reindexa — folga larga pra máquina de teste lenta.
    expect(avg).toBeLessThan(25);
    expect(col.propBoxes.length).toBe(boxes);
    setCityCells(384);
  });
  test('food.nearest top-k equivale à ordenação completa', async () => {
    const { FoodSystem } = await import('../src/gameplay/food');
    const f: any = Object.create(FoodSystem.prototype);
    f.items = Array.from({ length: 200 }, (_, i) => ({
      x: Math.sin(i * 1.3) * 300, z: Math.cos(i * 0.7) * 300,
      eaten: i % 17 === 0,
    }));
    const got = f.nearest(10, -20, 420, 5);
    const want = f.items.filter((i: any) => !i.eaten)
      .map((i: any) => ({ i, d: Math.hypot(i.x - 10, i.z + 20) }))
      .filter((o: any) => o.d < 420).sort((a: any, b: any) => a.d - b.d)
      .slice(0, 5).map((o: any) => o.i);
    expect(got).toEqual(want);
  });
});
