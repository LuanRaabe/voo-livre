// Build 75: construções dos distritos da ilha — casas/sobrados
// do residencial, lojas/mercado do comercial, galpões/fábricas
// do industrial e o farol da Ilha do Farol, construídos por
// peças como o correio (atlas + AO, GLB, debug fonte única),
// substituindo o prédio genérico onde faz sentido, com colisão/
// pouso coerentes. Dragão segue placeholder como está.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  generateCity, validateCity, historiaDistrictAt,
} from '../src/world/generator';
import {
  CONSTRUCTION_DIMS, isConstruction, constructionLayout,
  constructionBoxes, constructionFace,
} from '../src/world/props';
import { FAROL, farolBoxes } from '../src/gameplay/storyAssets';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const historia = generateCity('historia', 'historia-01');
const N = historia.manifest.size;
const cellAt = (x: number, z: number) => historia.manifest.cells[z * N + x];

interface Placed { type: string; h: number; palette: number;
  district: string; w: number; d: number }
const placed: Placed[] = [];
for (const ch of historia.chunks)
  for (const b of ch.buildings) {
    const gx = ch.chunk[0] * 32 + b.x + b.w / 2;
    const gz = ch.chunk[1] * 32 + b.z + b.d / 2;
    placed.push({ type: b.type, h: b.h, palette: b.palette,
      w: b.w, d: b.d,
      district: historiaDistrictAt(Math.floor(gx), Math.floor(gz)) });
  }
const ofType = (t: string) => placed.filter(b => b.type === t);

describe('construções dos distritos (build 75)', () => {
  test('versão e cidade válida', () => {
    expect(BUILD_NUMBER).toBe(105);
    expect(VERSION).toBe('1.49.0');
    expect(validateCity(historia.manifest, historia.chunks)).toEqual([]);
  });

  test('residencial é casa/sobrado baixo de telha', () => {
    const res = placed.filter(b => b.district === 'residencial');
    expect(res.length).toBeGreaterThan(1000);
    // Fronteira ondulada: o tipo nasce do distrito do lote, o
    // centro pode cair no distrito vizinho em ~0,1% dos casos.
    const foreign = res.filter(b =>
      !['casa', 'sobrado'].includes(b.type)).length;
    expect(foreign / res.length).toBeLessThan(0.005);
    expect(ofType('casa').length).toBeGreaterThan(500);
    expect(ofType('sobrado').length).toBeGreaterThan(500);
    for (const b of ofType('casa')) {
      expect(b.h).toBeGreaterThanOrEqual(5.2);
      expect(b.h).toBeLessThanOrEqual(6.8);
    }
    for (const b of ofType('sobrado')) {
      expect(b.h).toBeGreaterThanOrEqual(8.4);
      expect(b.h).toBeLessThanOrEqual(10.4);
    }
  });

  test('comercial mistura loja/mercado com torre do kit', () => {
    const com = placed.filter(b => b.district === 'comercial');
    const lojas = com.filter(b => b.type === 'loja').length;
    const mercados = com.filter(b => b.type === 'mercado').length;
    const torres = com.filter(b => !isConstruction(b.type)).length;
    expect(lojas).toBeGreaterThan(1000);
    expect(mercados).toBeGreaterThan(300);
    expect(torres).toBeGreaterThan(1000); // skyline continua
    for (const b of ofType('loja')) {
      expect(b.h).toBeLessThanOrEqual(8.6);
      expect(b.w).toBeLessThanOrEqual(4);
    }
    for (const b of ofType('mercado')) expect(b.w).toBeGreaterThanOrEqual(4);
  });

  test('industrial é galpão/fábrica largo, orla segue o kit', () => {
    const ind = placed.filter(b => b.district === 'industrial');
    expect(ind.length).toBeGreaterThan(1000);
    const foreign = ind.filter(b =>
      !['galpao', 'fabrica'].includes(b.type)).length;
    expect(foreign / ind.length).toBeLessThan(0.005);
    for (const b of ind.filter(x =>
      ['galpao', 'fabrica'].includes(x.type))) {
      expect(b.w).toBeGreaterThanOrEqual(4);
      expect(b.d).toBeGreaterThanOrEqual(4);
    }
    expect(ofType('fabrica').length).toBeGreaterThan(300);
    for (const b of ofType('fabrica')) {
      expect(b.h).toBeGreaterThanOrEqual(14);
      expect(b.h).toBeLessThanOrEqual(18);
    }
    const orla = placed.filter(b => b.district === 'orla');
    expect(orla.length).toBeGreaterThan(100);
    // Fronteira ondulada + areia larga (build 96) deslocou
    // lotes: centro pode cair na orla em ~0,1% dos casos.
    const orlaConstr = orla.filter(b => isConstruction(b.type)).length;
    expect(orlaConstr / orla.length).toBeLessThan(0.005);
    // Parque e ilhas adjacentes seguem sem construção de lote.
    for (const b of placed)
      expect(['parque', 'ilha']).not.toContain(b.district);
  });

  test('variante do atlas 0-5 em toda construção', () => {
    for (const b of placed.filter(x => isConstruction(x.type))) {
      expect(b.palette).toBeGreaterThanOrEqual(0);
      expect(b.palette).toBeLessThanOrEqual(5);
    }
    const variants = new Set(ofType('casa').map(b => b.palette));
    expect(variants.size).toBe(6); // bairro colorido de verdade
  });

  test('Modo Livre usa construções por distrito (zip 33)', () => {
    // Build 105 (zip 33): o Livre ganhou distritos procedurais
    // (comercial, orla, industrial, residencial), então também recebe
    // construções por distrito.
    let districtBuildings = 0;
    for (const seed of ['fortaleza-01', 'centro-01']) {
      const city = generateCity('orla', seed);
      for (const ch of city.chunks)
        for (const b of ch.buildings)
          if (isConstruction(b.type)) districtBuildings++;
    }
    expect(districtBuildings).toBeGreaterThan(0);
  });

  test('frente virada pra calçada', () => {
    const b = { x: 0, z: 0, w: 3, d: 3 };
    // Calçada só ao sul (+z): frente +z (face 0).
    expect(constructionFace(b, 10, 10,
      (x, z) => z === 13 ? 'S' : 'C')).toBe(0);
    // Calçada só a leste (+x): face 1.
    expect(constructionFace(b, 10, 10,
      (x) => x === 13 ? 'S' : 'C')).toBe(1);
    // Calçada só ao norte (-z): face 2.
    expect(constructionFace(b, 10, 10,
      (x, z) => z === 9 ? 'S' : 'C')).toBe(2);
  });

  test('colisão: corpo no beiral, telhado em degraus até a cumeeira', () => {
    for (const type of Object.keys(CONSTRUCTION_DIMS)) {
      const dims = CONSTRUCTION_DIMS[type];
      const b = { x: 0, z: 0, w: 4, d: 4, h: dims.h, type, palette: 2 };
      const boxes = constructionBoxes(b, 0, 0, 100, 100, () => 'S');
      const lay = constructionLayout(b, 100, 100, () => 'S');
      // Corpo: footprint com recuo, pouso no beiral.
      expect(boxes[0].surfaceY).toBeCloseTo(lay.eaveY, 5);
      expect(boxes[0].maxX - boxes[0].minX).toBeCloseTo(4 * 4 - 2.4, 5);
      // Degraus sobem monotônicos, passo ≤ STEP_UP (0,6), topo
      // na cumeeira.
      const roof = boxes.filter(x => x.kind === type + '-telhado');
      expect(roof.length).toBeGreaterThanOrEqual(2);
      let prev = lay.eaveY;
      for (const step of roof) {
        expect(step.surfaceY).toBeGreaterThan(prev);
        expect(step.surfaceY - prev).toBeLessThanOrEqual(0.6);
        prev = step.surfaceY;
      }
      expect(prev).toBeCloseTo(lay.ridgeY, 5);
      // Varanda/toldo pousável onde o modelo tem.
      if (dims.perch)
        expect(boxes.some(x => x.kind === type + '-varanda')).toBe(true);
    }
    // Platibanda da loja barra andando (kind parapeito) e a
    // chaminé da fábrica fecha no topo h.
    const loja = constructionBoxes(
      { x: 0, z: 0, w: 4, d: 4, h: 8.2, type: 'loja', palette: 0 },
      0, 0, 100, 100, () => 'S');
    expect(loja.some(x => x.kind === 'parapeito' &&
      Math.abs(x.surfaceY - 8.2) < 1e-6)).toBe(true);
    const fab = constructionBoxes(
      { x: 0, z: 0, w: 5, d: 5, h: 16.8, type: 'fabrica', palette: 0 },
      0, 0, 100, 100, () => 'S');
    expect(fab.some(x => x.kind === 'fabrica-chamine' &&
      Math.abs(x.surfaceY - 16.8) < 1e-6)).toBe(true);
  });

  test('farol na Ilha do Farol, galeria pousável', () => {
    const poi = historia.manifest.pois.find(p => p.name === 'Farol')!;
    expect(poi).toBeDefined();
    expect(Math.abs(poi.x - FAROL.x)).toBeLessThan(4);
    expect(Math.abs(poi.z - FAROL.z)).toBeLessThan(4);
    const cx = Math.floor(FAROL.x / 4 + N / 2);
    const cz = Math.floor(FAROL.z / 4 + N / 2);
    expect(historiaDistrictAt(cx, cz)).toBe('ilha');
    expect('SP').toContain(cellAt(cx, cz)); // caminho/verde, sem rua
    const boxes = farolBoxes();
    const gallery = boxes.find(b => b.kind === 'farol-galeria')!;
    expect(gallery.surfaceY).toBe(FAROL.galleryY);
    expect(Math.max(...boxes.map(b => b.surfaceY))).toBe(FAROL.height);
  });

  test('GLBs casam com as medidas nominais do runtime', () => {
    for (const [type, dims] of Object.entries(CONSTRUCTION_DIMS)) {
      for (const name of [type, type + '-lod']) {
        const buf = readFileSync(`assets/${name}.glb`);
        const jsonLen = buf.readUInt32LE(12);
        const gltf = JSON.parse(
          buf.subarray(20, 20 + jsonLen).toString('utf8'));
        const prim = gltf.meshes[0].primitives[0];
        const acc = gltf.accessors[prim.attributes.POSITION];
        // Posição quantizada em mm: bbox nominal + protrusões
        // (beiral, toldo, antena, caixa-d'água, fumacinha).
        const w = (acc.max[0] - acc.min[0]) / 1000;
        const d = (acc.max[2] - acc.min[2]) / 1000;
        const h = (acc.max[1] - acc.min[1]) / 1000;
        expect(w, name).toBeLessThanOrEqual(dims.w + 0.95); // fumacinha
        expect(d, name).toBeLessThanOrEqual(dims.d + 0.6);
        expect(h, name).toBeGreaterThanOrEqual(dims.ridge - 0.1);
        expect(h, name).toBeLessThanOrEqual(dims.h + 2.3);
        expect(gltf.extras.variantBandRows, name).toBe(5);
      }
    }
  });

  test('só polígono: atlas de paleta, nada de textura pintada', () => {
    // Regra do Luan: forma e cor por geometria/atlas de paleta;
    // nenhum detalhe desenhado fingindo volume. O pipeline não
    // usa região pintada do atlas e cada célula do atlas dos
    // GLBs é uma cor sólida só.
    const pipeline = readFileSync(
      'tools/assets-pipeline/construcoes.py', 'utf8');
    expect(pipeline).not.toContain('.region(');
    for (const name of ['casa', 'sobrado', 'loja', 'mercado',
      'galpao', 'fabrica', 'farol']) {
      const buf = readFileSync(`assets/${name}.glb`);
      const jsonLen = buf.readUInt32LE(12);
      const gltf = JSON.parse(
        buf.subarray(20, 20 + jsonLen).toString('utf8'));
      const view = gltf.bufferViews[gltf.images[0].bufferView];
      const png = buf.subarray(20 + jsonLen + 8 + (view.byteOffset ?? 0),
        20 + jsonLen + 8 + (view.byteOffset ?? 0) + view.byteLength);
      // PNG 256² RGB sem filtro por linha inflaria; aqui basta o
      // tamanho: paleta sólida comprime pra poucos KB, textura
      // pintada com detalhe passaria disso fácil.
      expect(png.length, name).toBeLessThan(4096);
    }
  });

  test('debug: construções + farol + LODs no catálogo', () => {
    for (const id of ['casa', 'sobrado', 'loja', 'mercado',
      'galpao', 'fabrica']) {
      const m = DEBUG_MODELS.find(x => x.id === id)!;
      expect(m, id).toBeDefined();
      expect(m.group).toBe('Cidade e props');
      expect(m.variants.length).toBe(6);
      const lod = DEBUG_MODELS.find(x => x.id === id + '-lod')!;
      expect(lod.group).toBe('LODs');
      expect(lod.assetId).toBe(id + '-lod');
    }
    const farol = DEBUG_MODELS.find(x => x.id === 'farol')!;
    expect(farol.group).toBe('História');
    expect(farol.sourceId).toBe('farol');
  });
});
