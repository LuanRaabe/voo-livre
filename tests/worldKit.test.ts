// Mundo usando os assets do debug (build 32): kit de prédio GLB
// empilhado sem distorcer, varanda/toldo pousáveis, LODs do anel
// externo no catálogo. Layout é puro (props.ts) e a colisão lê a
// mesma conta do desenho (chunkBuilder).
import { describe, expect, test } from 'bun:test';
import { generateCity } from '../src/world/generator';
import { buildingLayout, propBoxesForChunk } from '../src/world/props';
import { Collision } from '../src/world/collision';
import { DEBUG_MODELS } from '../src/debug/catalog';
import type { ChunkData } from '../src/world/cityTypes';

describe('layout do kit de prédio (build 32)', () => {
  test('todas as alturas/footprints das cidades oficiais fecham sem distorcer', () => {
    for (const [pattern, seed] of [['orla', 'fortaleza-01'],
                                   ['orla', 'centro-01']] as const) {
      const { chunks } = generateCity(pattern, seed);
      let buildings = 0;
      for (const chunk of chunks) for (const b of chunk.buildings) {
        buildings++;
        const lay = buildingLayout(b);
        // Tiles cobrem a largura exata, módulo sem esticar demais.
        expect(lay.nx * lay.tileW).toBeCloseTo(lay.width, 6);
        expect(lay.sx).toBeGreaterThan(0.7);
        expect(lay.sx).toBeLessThan(1.35);
        expect(lay.variant).toBeGreaterThanOrEqual(0);
        expect(lay.variant).toBeLessThan(6);
        // Altura fecha: térreo + andares + laje do topo = h.
        const top = lay.floors === 0
          ? 3.6 * lay.terreoSy
          : 3.6 + lay.floors * 3.2 * lay.andarSy;
        expect(top + 0.2).toBeCloseTo(b.h, 5);
        if (lay.floors > 0) {
          // Build 105 (zip 33): o Livre ganhou distritos procedurais, com
          // torres mais altas (base 44 m no comercial) e casas mais baixas
          // (base 16 m no residencial), então o andar estica um pouco
          // além de 0,72–1,4.
          expect(lay.andarSy).toBeGreaterThan(0.7);
          expect(lay.andarSy).toBeLessThan(1.45);
        }
        // Varanda/toldo protrudem pouco (pousável, não plataforma).
        expect(lay.balconyProtrude).toBeGreaterThan(0.3);
        expect(lay.balconyProtrude).toBeLessThan(1.6);
        expect(lay.awningProtrude).toBeGreaterThan(lay.balconyProtrude);
      }
      // Ilha do Modo Livre (PR #46): ~449/263 prédios nas seeds oficiais.
      expect(buildings).toBeGreaterThan(200);
    }
  });

  test('frente do kit é determinística e axis-aligned', () => {
    const b = { x: 10, z: 10, w: 4, d: 3, h: 30, palette: 7 };
    const a = buildingLayout(b), c = buildingLayout(b);
    expect(a).toEqual(c);
    expect(Math.abs(a.fx) + Math.abs(a.fz)).toBe(1);
    expect(a.variant).toBe(1); // palette 7 % 6
    // Largura acompanha a frente: face lateral troca w/d.
    const footW = 4 * 4 - 2.4, footD = 3 * 4 - 2.4;
    expect(a.width).toBeCloseTo(a.face % 2 === 0 ? footW : footD, 6);
    expect(a.depth).toBeCloseTo(a.face % 2 === 0 ? footD : footW, 6);
  });
});

describe('varanda e toldo do kit são pousáveis (build 32)', () => {
  const manifest: any = {
    schemaVersion: 2, legend: {}, id: 'teste', pattern: 'orla',
    name: 'Teste', seed: 'teste', cellSize: 4, size: 384, chunkCells: 32,
    spawn: { x: 0, y: 40, z: 0, heading: 0 },
    cells: 'S'.repeat(384 * 384), pois: [],
    sky: '', fog: '', sun: '', ground: '',
  };
  // Prédio centrado em (52,52), footprint 21,6×21,6, h 30.
  const building = { x: 10, z: 10, w: 6, d: 6, h: 30, type: 'predio', palette: 0, roof: 'laje' };
  const chunk: ChunkData = {
    chunk: [6, 6], cells: 'S'.repeat(1024),
    buildings: [building], props: [], food: [], perches: [],
  };
  const collision = new Collision(manifest);
  collision.rebuild(new Map([['6,6', chunk]]));
  const lay = buildingLayout(building);

  test('superfície na faixa da varanda é a laje dela, não o chão', () => {
    // Ponto logo fora da footprint, na frente do prédio.
    const px = 52 + lay.fx * (lay.depth / 2 + lay.balconyProtrude / 2);
    const pz = 52 + lay.fz * (lay.depth / 2 + lay.balconyProtrude / 2);
    const floorY = 3.6 + 2 * 3.2 * lay.andarSy; // 3º andar
    const slabTop = floorY + 0.69 * lay.andarSy;
    expect(collision.surfaceAt(px, pz, slabTop + 2)).toBeCloseTo(slabTop, 5);
    // Andando por baixo da varanda, a superfície segue o chão.
    expect(collision.surfaceAt(px, pz, 1)).toBe(0);
  });

  test('toldo da loja tem superfície própria', () => {
    const px = 52 + lay.fx * (lay.depth / 2 + lay.awningProtrude / 2);
    const pz = 52 + lay.fz * (lay.depth / 2 + lay.awningProtrude / 2);
    // refY abaixo da base da 1ª varanda: a superfície é o toldo.
    expect(collision.surfaceAt(px, pz, 3.2))
      .toBeCloseTo(3.18 * lay.terreoSy, 5);
  });
});

describe('LODs do mundo no catálogo (build 32)', () => {
  test('cada LOD aponta pro GLB certo e herda variantes do completo', () => {
    for (const base of ['barraca', 'palmeira', 'guarda-sol', 'arvore',
                        'banco', 'poste', 'predio']) {
      const full = DEBUG_MODELS.find(m => m.id === base)!;
      const lod = DEBUG_MODELS.find(m => m.id === base + '-lod')!;
      expect(lod, base).toBeDefined();
      expect(lod.assetId).toBe(base + '-lod');
      expect(lod.lod).toBe(true);
      expect(lod.variants).toEqual(full.variants);
    }
  });
});

describe('colisão de props do mundo (migrado de propModels.test.ts)', () => {
  test('caixas de colisão casam com os modelos atuais', () => {
    const chunk: ChunkData = {
      chunk: [6, 6], cells: 'P'.repeat(1024), buildings: [],
      props: [
        { kind: 'barraca', x: 4, z: 4, seed: 0 },
        { kind: 'guarda-sol', x: 12, z: 4, seed: 3 },
        { kind: 'palmeira', x: 20, z: 4, seed: 5 },
      ],
      food: [], perches: [],
    };
    const boxes = propBoxesForChunk(chunk);
    const byKind = (k: string) => boxes.filter(b => b.kind === k);
    expect(byKind('barraca')[0].h).toBeCloseTo(3.5, 5);
    expect(byKind('guarda-sol-topo')[0].surfaceY).toBeCloseTo(3.11, 5);
    expect(byKind('guarda-sol')[0].baseY).toBeGreaterThan(1); // anda por baixo
    expect(byKind('guarda-sol-cadeira').length).toBe(1);
    expect(byKind('palmeira-copa').length).toBe(0); // copa sem colisão (build 49)
    expect(byKind('palmeira-tronco').length).toBe(2); // segue a curva
  });
});

