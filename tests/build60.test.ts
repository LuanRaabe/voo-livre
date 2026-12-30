// Build 60: caixa-d'água sempre redonda em prédio largo (nó próprio
// no GLB com escala uniforme) e casinha de acesso ao teto com colisão
// igual ao telhado (sólida e pousável, casada com o topo do kit).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity } from '../src/world/generator';
import { buildingLayout, roofAccessBoxes, roofTankPlacements } from '../src/world/props';
import { Collision, ROOF_SLAB_TOP } from '../src/world/collision';
import type { ChunkData } from '../src/world/cityTypes';

const src = (f: string) => readFileSync(f, 'utf8');
const CS = 4;

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  return { gltf };
}

describe('caixa-d água redonda (build 60)', () => {
  test('escala é sempre uniforme, inclusive em prédio largo', () => {
    let wide = 0;
    for (const [pattern, seed] of [['orla', 'fortaleza-01'],
                                   ['centro', 'centro-01']] as const) {
      const { chunks } = generateCity(pattern, seed);
      for (const chunk of chunks) for (const b of chunk.buildings) {
        const lay = buildingLayout(b);
        const sx = lay.tileW / 8.34, sz = lay.depth / 8.34;
        const cx = (chunk.chunk[0] * 32 - 192) * CS + (b.x + b.w / 2) * CS;
        const cz = (chunk.chunk[1] * 32 - 192) * CS + (b.z + b.d / 2) * CS;
        const places = roofTankPlacements(b, cx, cz);
        expect(places.length).toBe(lay.nx);
        for (const p of places) {
          expect(p.s).toBeCloseTo(Math.min(sx, sz), 6);
          // A caixa fica no mesmo ponto do tile do topo, só que com
          // escala uniforme: o centro do tanque bate com o de antes.
          const cos = Math.cos(lay.ry), sin = Math.sin(lay.ry);
          const off = places.indexOf(p) - (lay.nx - 1) / 2;
          const offX = off * lay.tileW;
          const tx = cx + offX * cos, tz = cz - offX * sin;
          const lx = -2.2 * sx, lz = -1.6 * sz;
          const expX = tx + lx * cos + lz * sin;
          const expZ = tz - lx * sin + lz * cos;
          const gotX = p.x + (-2.2 * p.s) * cos + (-1.6 * p.s) * sin;
          const gotZ = p.z - (-2.2 * p.s) * sin + (-1.6 * p.s) * cos;
          expect(gotX).toBeCloseTo(expX, 5);
          expect(gotZ).toBeCloseTo(expZ, 5);
          expect(p.y).toBeCloseTo(b.h - 0.145, 6);
        }
        if (Math.abs(sx - sz) > 0.25) wide++;
      }
    }
    expect(wide).toBeGreaterThan(10);
  });

  test('GLB do prédio tem o nó caixa-dagua e ele é redondo', () => {
    for (const name of ['predio', 'predio-lod']) {
      const { gltf } = parseGlb(name);
      const node = gltf.nodes.find((n: any) => n.name === 'caixa-dagua');
      expect(node, name).toBeDefined();
      expect(gltf.nodes.some((n: any) => n.name === 'topo')).toBe(true);
      const mesh = gltf.meshes[node.mesh];
      // Largura em X e Z do cilindro/cone (decágono regular): iguais
      // dentro da diferença de orientação do polígono, nunca oval.
      const acc = gltf.accessors[mesh.primitives[0].attributes.POSITION];
      const wx = acc.max[0] - acc.min[0], wz = acc.max[2] - acc.min[2];
      expect(Math.abs(wx - wz)).toBeLessThan(0.06 * Math.max(wx, wz));
    }
  });
});

describe('acesso ao teto com colisão (build 60)', () => {
  const manifest: any = {
    schemaVersion: 2, legend: {}, id: 'teste', pattern: 'centro',
    name: 'Teste', seed: 'teste', cellSize: 4, size: 384, chunkCells: 32,
    spawn: { x: 0, y: 40, z: 0, heading: 0 },
    cells: 'S'.repeat(384 * 384), pois: [],
    sky: '', fog: '', sun: '', ground: '',
  };

  test('casinha é sólida, barra quem anda na laje e dá pra pousar em cima', () => {
    const b = { x: 10, z: 10, w: 5, d: 3, h: 30, type: 'predio', palette: 0, roof: 'laje' };
    const lay = buildingLayout(b);
    const cx = (b.x + b.w / 2) * CS, cz = (b.z + b.d / 2) * CS;
    const boxes = roofAccessBoxes(b, cx, cz);
    expect(boxes.length).toBe(lay.nx);
    for (const box of boxes) {
      expect(box.kind).toBe('acesso-teto');
      expect(box.baseY).toBeCloseTo(b.h + ROOF_SLAB_TOP, 6);
      expect(box.surfaceY).toBeCloseTo(b.h + 1.725, 6);
      expect(box.h).toBeCloseTo(b.h + 1.725, 6);
    }
    // Colisão de verdade com um chunk só do prédio (célula 6,6 = origem 0).
    const chunk: ChunkData = {
      chunk: [6, 6], cells: 'S'.repeat(1024),
      buildings: [b], props: [], food: [], perches: [],
    };
    const collision = new Collision(manifest);
    collision.rebuild(new Map([['6,6', chunk]]));
    const box = boxes[0];
    const bx = (box.minX + box.maxX) / 2, bz = (box.minZ + box.maxZ) / 2;
    // Vindo de cima: a superfície é o topo da casinha, não a laje.
    expect(collision.surfaceAt(bx, bz, 60)).toBeCloseTo(30 + 1.725, 5);
    // Andando na laje (altura do telhado): empurra pra fora, é parede.
    const p = { x: bx, y: 30.3, z: bz };
    expect(collision.resolve(p, 0.34)).toBe(true);
    const outside = p.x < box.minX || p.x > box.maxX ||
      p.z < box.minZ || p.z > box.maxZ;
    expect(outside).toBe(true);
    // Ponto fora da casinha na laje não foi afetado (é o telhado normal).
    const q = { x: cx, y: 30.3, z: cz };
    collision.resolve(q, 0.34);
    expect(collision.surfaceAt(cx, cz, 31)).toBeCloseTo(30 + ROOF_SLAB_TOP, 5);
  });

  test('todo prédio das cidades oficiais tem a caixa de acesso casada com o topo', () => {
    for (const [pattern, seed] of [['orla', 'fortaleza-01'],
                                   ['centro', 'centro-01']] as const) {
      const { chunks } = generateCity(pattern, seed);
      let buildings = 0, boxes = 0;
      for (const chunk of chunks) for (const b of chunk.buildings) {
        const lay = buildingLayout(b);
        const cx = (chunk.chunk[0] * 32 - 192) * CS + (b.x + b.w / 2) * CS;
        const cz = (chunk.chunk[1] * 32 - 192) * CS + (b.z + b.d / 2) * CS;
        const boxes2 = roofAccessBoxes(b, cx, cz);
        expect(boxes2.length).toBe(lay.nx);
        for (const box of boxes2) {
          expect(box.surfaceY).toBeCloseTo(b.h + 1.725, 6);
          expect(box.baseY).toBeGreaterThan(b.h);
          // Fica dentro da footprint do prédio (não invade a rua).
          const cos = Math.cos(lay.ry), sin = Math.sin(lay.ry);
          const halfX = Math.abs(lay.width / 2 * cos) + Math.abs(lay.depth / 2 * sin);
          const halfZ = Math.abs(lay.width / 2 * sin) + Math.abs(lay.depth / 2 * cos);
          expect(box.minX).toBeGreaterThan(cx - halfX - 0.01);
          expect(box.maxX).toBeLessThan(cx + halfX + 0.01);
          expect(box.minZ).toBeGreaterThan(cz - halfZ - 0.01);
          expect(box.maxZ).toBeLessThan(cz + halfZ + 0.01);
        }
        buildings++;
        boxes += boxes2.length;
      }
      // Ilha do Modo Livre (PR #46): ~449/263 prédios nas seeds oficiais.
      expect(buildings).toBeGreaterThan(200);
      expect(boxes).toBeGreaterThanOrEqual(buildings);
    }
  });
});

describe('código e versão (build 60)', () => {
  test('chunkBuilder desenha a caixa com escala uniforme e a colisão usa a casinha', () => {
    const cb = src('src/world/chunkBuilder.ts');
    expect(cb).toContain('roofTankPlacements(b, f.cx, f.cz)');
    expect(cb).toContain("addAsset(asset, caixa, false, 'caixa-dagua')");
    expect(cb).toContain('sx: p.s, sy: 1, sz: p.s');
    const col = src('src/world/collision.ts');
    expect(col).toContain('roofAccessBoxes(b, cx, cz)');
    const props = src('src/world/props.ts');
    expect(props).toContain('export function roofTankPlacements(');
    expect(props).toContain('export function roofAccessBoxes(');
    const py = src('tools/assets-pipeline/props.py');
    expect(py).toContain("meshes['caixa-dagua'] = m");
    expect(src('tools/assets-pipeline/build_assets.py')).toContain("('caixa-dagua', 0)");
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.44.3'");
    expect(version).toContain('BUILD_NUMBER = 94');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.3');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.25.0] - 2026-12-28');
    expect(changelog).toContain("| 60 | minor | v1.25.0 | Caixa-d'água sempre redonda e acesso ao teto com colisão |");
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(changelog).toContain('[1.25.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.25.0');
  });
});
