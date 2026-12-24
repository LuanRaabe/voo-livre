// Estruturas geradas (build 14; originais na 22): barraca,
// palmeira, carro (+roda), pedestre e guarda-sol do Hunyuan3D na
// malha completa sem redução, pintados — contagem original,
// escala coerente com a colisão, zero
// arestas de borda e classes de cor das referências presentes.
import { describe, expect, test } from 'bun:test';
import { PROP_MODELS } from '../src/world/propModelData';
import { propBoxesForChunk } from '../src/world/props';
import type { ChunkData } from '../src/world/cityTypes';

function decodeU16(b64: string): Uint16Array {
  const bin = atob(b64);
  const out = new Uint16Array(bin.length / 2);
  for (let i = 0; i < out.length; i++)
    out[i] = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
  return out;
}
function decodeU8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < out.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function boundaryEdges(name: string): number {
  const idx = decodeU16(PROP_MODELS[name].indexB64);
  const edges = new Map<string, number>();
  for (let i = 0; i < idx.length; i += 3)
    for (const [a, b] of [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]]) {
      const key = a < b ? a + ',' + b : b + ',' + a;
      edges.set(key, (edges.get(key) || 0) + 1);
    }
  return [...edges.values()].filter(n => n === 1).length;
}
function classFaces(name: string, cls: string): number {
  const data = PROP_MODELS[name];
  const ci = data.palette.findIndex(p => p.name === cls);
  expect(ci).toBeGreaterThanOrEqual(0);
  return [...decodeU8(data.classB64)].filter(c => c === ci).length;
}
const size = (name: string) => {
  const { min, max } = PROP_MODELS[name].bbox;
  return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
};

describe('estruturas geradas originais (build 22)', () => {
  test('malha original completa: ~10.000 tri por modelo, sem redução', () => {
    expect(PROP_MODELS['barraca'].tris).toBeGreaterThanOrEqual(10000); // + subdivisão conforme build 24
    expect(PROP_MODELS['palmeira'].tris).toBeGreaterThanOrEqual(10000);
    expect(PROP_MODELS['guarda-sol'].tris).toBeGreaterThanOrEqual(10000);
    // Carro: corpo com tampas da caixa de roda + 4 rodas segmentadas
    // (a roda é uma das 4 do original, instanciada girando).
    const carTotal = PROP_MODELS['carro'].tris + 4 * PROP_MODELS['carro-roda'].tris;
    expect(carTotal).toBeGreaterThan(9500);
    expect(carTotal).toBeLessThan(11500);
    // Pedestre: original + olhos/sobrancelhas como geometria extra.
    expect(PROP_MODELS['pedestre'].tris).toBeGreaterThanOrEqual(10000);
    expect(PROP_MODELS['pedestre'].tris).toBeLessThan(10100);
    for (const data of Object.values(PROP_MODELS))
      expect(decodeU16(data.indexB64).length).toBe(data.tris * 3);
  });

  test('zero arestas de borda: nenhum buraco nas malhas', () => {
    for (const name of Object.keys(PROP_MODELS))
      expect(boundaryEdges(name)).toBe(0);
  });

  test('escala coerente com o mundo e com a colisão', () => {
    const ped = size('pedestre');
    expect(ped[1]).toBeCloseTo(1.73, 2);            // pedestre 1,73 m
    const car = size('carro');
    expect(car[2]).toBeCloseTo(4.3, 1);             // comprimento 4,30 m
    expect(car[0]).toBeLessThan(2.1);               // largura c/ retrovisores
    expect(car[1]).toBeLessThan(1.7);               // teto 1,55 + antena
    const stall = size('barraca');
    expect(stall[0]).toBeLessThan(4.3);             // dentro da caixa de colisão
    expect(stall[2]).toBeLessThan(3.7);
    expect(stall[1]).toBeLessThan(3.5);
    expect(size('palmeira')[1]).toBeCloseTo(6.19, 1); // build 24: proporção da referência
    expect(size('guarda-sol')[1]).toBeCloseTo(3.11, 1);
    // Origem no chão pra todos (roda: origem no centro do eixo).
    for (const name of ['barraca', 'palmeira', 'carro', 'pedestre', 'guarda-sol'])
      expect(Math.abs(PROP_MODELS[name].bbox.min[1])).toBeLessThan(0.02);
  });

  test('pintura nas cores das referências (classes presentes)', () => {
    for (const cls of ['stripe', 'stripeWhite', 'wood', 'coconut', 'stoolSeat'])
      expect(classFaces('barraca', cls)).toBeGreaterThan(0);
    for (const cls of ['trunk', 'leaf', 'leafLight', 'coconut'])
      expect(classFaces('palmeira', cls)).toBeGreaterThan(0);
    for (const cls of ['body', 'glass', 'headlight', 'taillight', 'well'])
      expect(classFaces('carro', cls)).toBeGreaterThan(0);
    for (const cls of ['tire', 'hub'])
      expect(classFaces('carro-roda', cls)).toBeGreaterThan(0);
    for (const cls of ['skin', 'hair', 'shirt', 'emblem', 'emblemCore', 'shorts', 'flipflop'])
      expect(classFaces('pedestre', cls)).toBeGreaterThan(0);
    for (const cls of ['stripe', 'stripeWhite', 'wood', 'sand'])
      expect(classFaces('guarda-sol', cls)).toBeGreaterThan(0);
    const colorOf = (name: string, cls: string) =>
      PROP_MODELS[name].palette.find(p => p.name === cls)!.color;
    expect(colorOf('barraca', 'stripe')).toBe(0x25a79b);   // toldo verde-azulado
    expect(colorOf('guarda-sol', 'stripe')).toBe(0xf27059); // coral
    expect(colorOf('carro', 'body')).toBe(0xe83224);        // hatch vermelho
    expect(colorOf('pedestre', 'shirt')).toBe(0x1fae4a);    // camiseta verde
    expect(colorOf('pedestre', 'shorts')).toBe(0x1663d9);   // bermuda azul
  });

  test('caixas de colisão casam com os modelos novos', () => {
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
    expect(byKind('palmeira-copa')[0].surfaceY).toBeCloseTo(6.25, 5);
    expect(byKind('palmeira-tronco').length).toBe(2); // segue a curva
  });
});
