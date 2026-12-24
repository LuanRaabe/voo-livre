// Aves geradas (Hunyuan3D) reconstruídas na build 16 do GLB
// original: ~6.000 tri com importância por região, asa/perna
// espelhadas, pintura por vértice em gradiente, olhos achatados
// embutidos e simétricos, escala coerente com o mundo. Corpo,
// cabeça, rabo e pernas fechados (zero arestas de borda); asa sem
// tampa de propósito (raiz/cotovelo internos — a tampa em leque
// virava membrana visível no flanco).
import { describe, expect, test } from 'bun:test';
import { speciesById } from '../src/birds/species';
import { blinkAmount, touchdownSettle } from '../src/birds/animation';
import { birdModelKindForSpecies } from '../src/birds/birdModel';
import { PIGEON_PARTS, PIGEON_TOTAL_TRIS, PIGEON_VERTS_B64, PIGEON_COLORS_B64 } from '../src/birds/pigeonData';
import { PIGEON_EYES, HEAD_STRAIGHTEN, HEAD_BASE_X } from '../src/birds/pigeonModel';
import { CROW_PARTS, CROW_TOTAL_TRIS, CROW_VERTS_B64, CROW_COLORS_B64 } from '../src/birds/crowData';
import { GULL_PARTS, GULL_TOTAL_TRIS, GULL_VERTS_B64, GULL_COLORS_B64 } from '../src/birds/gullData';
import { CROW_CONFIG, GULL_CONFIG, GENERATED_CONFIGS } from '../src/birds/generatedModel';

const PART_NAMES = ['body', 'head', 'wingRInner', 'wingROuter',
  'wingLInner', 'wingLOuter', 'tail', 'legR', 'legL'];

function decodeIdx(b64: string): Uint16Array {
  const bin = atob(b64);
  const idx = new Uint16Array(bin.length / 2);
  for (let i = 0; i < idx.length; i++)
    idx[i] = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
  return idx;
}
function decodeColors(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function boundaryEdges(parts: Record<string, { indexB64: string }>): number {
  let total = 0;
  for (const [name, part] of Object.entries(parts)) {
    if (name.startsWith('wing')) continue; // asa sem tampa (build 16)
    const idx = decodeIdx(part.indexB64);
    const edges = new Map<string, number>();
    for (let i = 0; i < idx.length; i += 3)
      for (const [a, b] of [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]]) {
        const key = a < b ? a + ',' + b : b + ',' + a;
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    total += [...edges.values()].filter(n => n === 1).length;
  }
  return total;
}
function paintedVerts(colorsB64: string,
                      pred: (r: number, g: number, b: number) => boolean): number {
  const cols = decodeColors(colorsB64);
  let n = 0;
  for (let i = 0; i < cols.length; i += 3)
    if (pred(cols[i], cols[i + 1], cols[i + 2])) n++;
  return n;
}

describe('escala e marcações das espécies', () => {
  test('envergadura final na escala do mundo (build 6/13)', () => {
    const span = (id: string) => {
      const sp = speciesById(id);
      return sp.wingspan * sp.scale;
    };
    expect(span('pombo')).toBeGreaterThan(0.85);
    expect(span('pombo')).toBeLessThan(1.0);
    expect(span('corvo')).toBeGreaterThan(span('pombo'));   // maior/robusto
    expect(span('gaivota')).toBeGreaterThan(span('corvo')); // asas mais longas
    expect(span('gaivota')).toBeLessThan(1.5);
    // A envergadura declarada casa com a do modelo gerado.
    for (const [id, cfg] of Object.entries(GENERATED_CONFIGS)) {
      const sp = speciesById(id);
      const visual = cfg.openSpan * cfg.meshScale * sp.scale;
      expect(Math.abs(visual - span(id))).toBeLessThan(0.03);
    }
  });

  test('marcações por espécie nas cores (menu/penas)', () => {
    const pombo = speciesById('pombo'), corvo = speciesById('corvo'), gaivota = speciesById('gaivota');
    expect(pombo.colors.leg).toBe(0xd64550);          // pés vermelhos
    expect(pombo.colors.eye).toBe(0xe86a2a);          // olho laranja
    expect(corvo.colors.body).toBeLessThan(0x303040); // preto-azulado
    expect(corvo.colors.accent).toBeGreaterThan(corvo.colors.body); // brilho roxo
    expect(gaivota.colors.body).toBeGreaterThan(0xe8e8e8); // branca
    expect(gaivota.colors.primary).toBeLessThan(0x404050); // pontas pretas
    expect(gaivota.colors.beak).toBe(0xf2b134);       // bico amarelo
    expect(gaivota.colors.accent).toBe(0xd64550);     // mancha vermelha
    expect(gaivota.colors.leg).toBe(0xe8a0a8);        // pés rosas
    expect(gaivota.waterLanding).toBe(true);          // só ela nada
    expect(corvo.waterLanding).toBe(false);
  });
});

describe('piscar e overshoot do pouso', () => {
  test('blink fecha por instantes e fica aberto no resto do ciclo', () => {
    let max = 0, open = 0;
    for (let t = 0; t < 30; t += 1 / 60) {
      const b = blinkAmount(t, 42);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
      max = Math.max(max, b);
      if (b === 0) open++;
    }
    expect(max).toBeGreaterThan(0.9);        // fecha de verdade
    expect(open).toBeGreaterThan(30 * 55);   // quase sempre aberto
  });

  test('sementes diferentes piscam em tempos diferentes', () => {
    let differ = false;
    for (let t = 0; t < 12; t += 1 / 60)
      if (Math.abs(blinkAmount(t, 1) - blinkAmount(t, 7)) > 0.5) differ = true;
    expect(differ).toBe(true);
  });

  test('toque: squash, depois overshoot leve, e zera no fim', () => {
    const mid = touchdownSettle(0.42 * 0.6, 0.42, 9, 1);
    const late = touchdownSettle(0.42 * 0.18, 0.42, 9, 1);
    expect(mid.squash).toBeGreaterThan(0.3);
    expect(late.squash).toBeLessThan(0); // estica ao recuperar
    expect(touchdownSettle(0, 0.42, 9, 1).squash).toBe(0);
  });
});

describe('pombo reconstruído (build 16)', () => {
  test('segmentação com cotovelo: ombro + ponta por asa, ~6.000 tri base', () => {
    expect(PIGEON_TOTAL_TRIS).toBeGreaterThan(6000);
    expect(PIGEON_TOTAL_TRIS).toBeLessThan(9000);
    for (const part of PART_NAMES)
      expect(PIGEON_PARTS[part].tris).toBeGreaterThan(50);
    const sum = Object.values(PIGEON_PARTS).reduce((a, p) => a + p.tris, 0);
    expect(sum).toBe(PIGEON_TOTAL_TRIS);
    expect(PIGEON_VERTS_B64.length).toBeGreaterThan(1000);
  });

  test('corpo/cabeça/rabo/pernas fechados (sem rosto/junta vazados)', () => {
    expect(boundaryEdges(PIGEON_PARTS)).toBe(0);
  });

  test('olhos simétricos e na mesma altura depois de endireitar a cabeça', () => {
    const yaw = HEAD_STRAIGHTEN, c = Math.cos(yaw), s = Math.sin(yaw);
    const placed = PIGEON_EYES.map(e => {
      const [x, y, z] = e.center;
      return { x: HEAD_BASE_X + x * c + z * s, y, z: -x * s + z * c };
    });
    expect(Math.abs(placed[0].y - placed[1].y)).toBeLessThan(0.015);
    expect(Math.abs(placed[0].z - placed[1].z)).toBeLessThan(0.05);
    // Build 15: olho esquerdo um pouco mais pra fora por causa da
    // crista da malha (senão enterra de frente); simetria visual
    // conferida em render, centro a <2 cm do eixo.
    expect(Math.abs((placed[0].x + placed[1].x) / 2)).toBeLessThan(0.02);
    expect(Math.abs(Math.abs(placed[0].x) - Math.abs(placed[1].x))).toBeLessThan(0.04);
  });
});

describe('corvo e gaivota reconstruídos (build 16)', () => {
  const birds = [
    { name: 'corvo', parts: CROW_PARTS, total: CROW_TOTAL_TRIS,
      verts: CROW_VERTS_B64, colors: CROW_COLORS_B64, cfg: CROW_CONFIG },
    { name: 'gaivota', parts: GULL_PARTS, total: GULL_TOTAL_TRIS,
      verts: GULL_VERTS_B64, colors: GULL_COLORS_B64, cfg: GULL_CONFIG },
  ];

  test('base simplificada ~6.000 tri, segmentação com cotovelo nas duas', () => {
    for (const b of birds) {
      // Total renderizado = núcleo 6.000 + sobreposições de junta.
      expect(b.total, b.name).toBeGreaterThan(6000);
      expect(b.total, b.name).toBeLessThan(9000);
      for (const part of PART_NAMES)
        expect(b.parts[part].tris, `${b.name}/${part}`).toBeGreaterThan(50);
      const sum = Object.values(b.parts).reduce((a, p) => a + p.tris, 0);
      expect(sum).toBe(b.total);
      expect(b.verts.length).toBeGreaterThan(1000);
      // Índices batem com a contagem de triângulos de cada parte.
      for (const part of Object.values(b.parts))
        expect(decodeIdx(part.indexB64).length).toBe(part.tris * 3);
    }
  });

  test('corpo/cabeça/rabo/pernas fechados: nada de rosto transparente (bug da build 11)', () => {
    for (const b of birds) expect(boundaryEdges(b.parts), b.name).toBe(0);
  });

  test('olhos simétricos e na mesma altura depois de endireitar a cabeça', () => {
    for (const b of birds) {
      const { headStraighten: yaw, headBaseX, eyes } = b.cfg;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const placed = eyes.map(e => {
        const [x, y, z] = e.center;
        return { x: headBaseX + x * c + z * s, y, z: -x * s + z * c };
      });
      // Tolerância p/ compensar a crista da malha sobre um dos olhos.
      expect(Math.abs(placed[0].y - placed[1].y), b.name).toBeLessThan(0.02);
      expect(Math.abs(placed[0].z - placed[1].z), b.name).toBeLessThan(0.05);
      expect(Math.abs((placed[0].x + placed[1].x) / 2), b.name).toBeLessThan(0.02);
      expect(Math.abs(Math.abs(placed[0].x) - Math.abs(placed[1].x)), b.name)
        .toBeLessThan(0.04); // crista da malha (build 15)
      // Olhos grandes e escuros, como nas referências.
      expect(b.cfg.eyeR).toBeGreaterThan(0.07); // calota achatada (build 16)
      expect(b.cfg.eyeColor).toBeLessThan(0x403020);
    }
  });

  test('pintura nas cores da referência (por vértice, gradiente)', () => {
    // Corvo: preto-azulado dominante, brilho roxo na garganta/penas.
    const crowDark = paintedVerts(CROW_COLORS_B64, (r, g, b) => b > r + 12 && b < 145);
    const crowPurple = paintedVerts(CROW_COLORS_B64, (r, g, b) => b > 90 && r > 45 && g < 70);
    expect(crowDark).toBeGreaterThan(1400); // preto-azulado dominante
    expect(crowPurple).toBeGreaterThan(8);
    // Gaivota: branca, asas cinza de pontas pretas, bico amarelo com
    // mancha vermelha, pés rosas.
    const gullWhite = paintedVerts(GULL_COLORS_B64, (r, g, b) => r > 225 && g > 225 && b > 225);
    const gullTip = paintedVerts(GULL_COLORS_B64, (r, g, b) => r < 60 && g < 60 && b < 70);
    const gullBeak = paintedVerts(GULL_COLORS_B64, (r, g, b) => r > 220 && g > 140 && g < 210 && b < 60);
    const gullRed = paintedVerts(GULL_COLORS_B64, (r, g, b) => r > 190 && g < 90 && b < 80);
    const gullFeet = paintedVerts(GULL_COLORS_B64, (r, g, b) => r > 200 && g > 90 && g < 150 && b > 90 && b < 150);
    expect(gullWhite).toBeGreaterThan(700); // branca dominante
    expect(gullTip).toBeGreaterThan(5);
    expect(gullBeak).toBeGreaterThan(3);
    expect(gullRed).toBeGreaterThan(0);
    expect(gullFeet).toBeGreaterThan(15);
  });

  test('as três espécies são modelos gerados; procedural removido', () => {
    expect(birdModelKindForSpecies('pombo')).toBe('pombo-hunyuan');
    expect(birdModelKindForSpecies('corvo')).toBe('corvo-hunyuan');
    expect(birdModelKindForSpecies('gaivota')).toBe('gaivota-hunyuan');
  });
});
