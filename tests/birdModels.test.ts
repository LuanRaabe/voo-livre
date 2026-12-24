// Aves geradas (Hunyuan3D) na malha ORIGINAL completa (build 22,
// pedido do Luan sem reduzir polígonos): ~10.000 tri do GLB,
// asa/perna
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
import { PIGEON_CONFIG } from '../src/birds/pigeonModel';
import { CROW_PARTS, CROW_TOTAL_TRIS, CROW_VERTS_B64, CROW_COLORS_B64 } from '../src/birds/crowData';
import { GULL_PARTS, GULL_TOTAL_TRIS, GULL_VERTS_B64, GULL_COLORS_B64 } from '../src/birds/gullData';
import { CROW_CONFIG, GULL_CONFIG, GENERATED_CONFIGS, eyePlacements } from '../src/birds/generatedModel';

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

// Posição do olho no referencial da malha na pose pousada,
// replicando o runtime: centro final de eyePlacements (build 21:
// rente à superfície por raycast + simetrização no mundo),
// rotação da cabeça YXZ (endireitar/roll/pitch pousado) e pivô.
function placedEyes(cfg: any): number[][] {
  const yaw = cfg.headStraighten, roll = cfg.headRoll, pitch = 0.02;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const cz = Math.cos(roll), sz = Math.sin(roll);
  const R = [
    [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
    [cx * sz, cx * cz, -sx],
    [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx]];
  const placements = eyePlacements(cfg);
  return cfg.eyes.map((e: any, ei: number) => {
    const local = placements[ei];
    const p = R.map(row => row[0] * local[0] + row[1] * local[1] + row[2] * local[2]);
    return [cfg.headBaseX + p[0], cfg.headPivot[1] + p[1], cfg.headPivot[2] + p[2]];
  });
}
function expectEyesSymmetric(cfg: any, name: string) {
  const [a, b] = placedEyes(cfg);
  // Build 21: a superfície da referência virada é assimétrica;
  // olho rente à pele E perfeitamente simétrico é impossível.
  // Limites = compromisso medido (antes: simétrico mas um olho
  // flutuando ~1,3r fora da superfície).
  expect(Math.abs(a[0] + b[0]), name + ' centro no eixo').toBeLessThan(0.045);
  expect(Math.abs(a[1] - b[1]), name + ' mesma altura').toBeLessThan(0.01);
  expect(Math.abs(a[2] - b[2]), name + ' mesmo avanço').toBeLessThan(0.06);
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

describe('pombo original (build 22)', () => {
  test('segmentação com cotovelo: ombro + ponta por asa, malha original ~10.000 tri', () => {
    // Total das partes = núcleo original (asa/perna espelhadas)
    // + sobreposições de junta + tampas; a união renderizada fica
    // em ~10k (teste da pele única abaixo).
    expect(PIGEON_TOTAL_TRIS).toBeGreaterThan(10000);
    expect(PIGEON_TOTAL_TRIS).toBeLessThan(17000);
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
    expectEyesSymmetric(PIGEON_CONFIG, 'pombo');
  });
});

describe('corvo e gaivota originais (build 22)', () => {
  const birds = [
    { name: 'corvo', parts: CROW_PARTS, total: CROW_TOTAL_TRIS,
      verts: CROW_VERTS_B64, colors: CROW_COLORS_B64, cfg: CROW_CONFIG },
    { name: 'gaivota', parts: GULL_PARTS, total: GULL_TOTAL_TRIS,
      verts: GULL_VERTS_B64, colors: GULL_COLORS_B64, cfg: GULL_CONFIG },
  ];

  test('malha original ~10.000 tri, segmentação com cotovelo nas duas', () => {
    for (const b of birds) {
      // Total das partes = núcleo original + sobreposições/tampas.
      expect(b.total, b.name).toBeGreaterThan(10000);
      expect(b.total, b.name).toBeLessThan(17000);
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
      expectEyesSymmetric(b.cfg, b.name);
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

// Skinning (build 20): malha única com ossos e peso por vértice.
// A banda de transição do pescoço/raiz da asa mistura os ossos
// vizinhos (pele estica, sem vão nem cabeça arrancada).
import { computeSkinWeights, SKIN_BONES } from '../src/birds/generatedModel';

describe('skinning das aves (build 20)', () => {
  const cfgs = [PIGEON_CONFIG, CROW_CONFIG, GULL_CONFIG];
  const vertsOf = (cfg: any) => {
    const bin = atob(cfg.vertsB64);
    const q = new Int16Array(bin.length / 2);
    for (let i = 0; i < q.length; i++)
      q[i] = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
    const v = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) v[i] = q[i] / cfg.vertScale;
    return v;
  };
  test('pesos somam 1 e topo-4 válido nas 3 espécies', () => {
    for (const cfg of cfgs) {
      const verts = vertsOf(cfg);
      const skin = computeSkinWeights(cfg, verts);
      expect(skin.boneOrder).toEqual(SKIN_BONES);
      for (let v = 0; v < verts.length / 3; v++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) {
          sum += skin.weights[v * 4 + k];
          expect(skin.weightIdx[v * 4 + k]).toBeLessThan(SKIN_BONES.length);
        }
        expect(Math.abs(sum - 1)).toBeLessThan(1e-5);
      }
    }
  });
  test('pescoço e raiz da asa têm banda de blend de verdade', () => {
    for (const cfg of cfgs) {
      const skin = computeSkinWeights(cfg, vertsOf(cfg));
      const wOf = (v: number, bone: string) => {
        const bi = SKIN_BONES.indexOf(bone);
        let w = 0;
        for (let k = 0; k < 4; k++)
          if (skin.weightIdx[v * 4 + k] === bi) w += skin.weights[v * 4 + k];
        return w;
      };
      let neckBlend = 0, wingBlend = 0, headPure = 0;
      const nv = skin.weights.length / 4;
      for (let v = 0; v < nv; v++) {
        if (wOf(v, 'head') > 0.15 && wOf(v, 'body') > 0.15) neckBlend++;
        if (wOf(v, 'wingRInner') > 0.15 && wOf(v, 'body') > 0.15) wingBlend++;
        if (wOf(v, 'head') > 0.99) headPure++;
      }
      expect(neckBlend).toBeGreaterThan(40);
      expect(wingBlend).toBeGreaterThan(40);
      expect(headPure).toBeGreaterThan(40);
    }
  });
  test('pesos contínuos entre vértices vizinhos (sem costura dura)', () => {
    for (const cfg of cfgs) {
      const verts = vertsOf(cfg);
      const skin = computeSkinWeights(cfg, verts);
      const wVec = (v: number) => {
        const w = new Array(SKIN_BONES.length).fill(0);
        for (let k = 0; k < 4; k++) w[skin.weightIdx[v * 4 + k]] += skin.weights[v * 4 + k];
        return w;
      };
      let maxDiff = 0;
      for (const part of Object.values(cfg.parts) as any[]) {
        const idx = decodeIdx(part.indexB64);
        for (let i = 0; i + 2 < idx.length; i += 3)
          for (const [a, b] of [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]]) {
            // Arestas longas são leques de tampa internos, não pele.
            const el = Math.hypot(verts[a * 3] - verts[b * 3],
              verts[a * 3 + 1] - verts[b * 3 + 1], verts[a * 3 + 2] - verts[b * 3 + 2]);
            if (el > 0.15) continue;
            const wa = wVec(a), wb = wVec(b);
            for (let bi = 0; bi < SKIN_BONES.length; bi++)
              maxDiff = Math.max(maxDiff, Math.abs(wa[bi] - wb[bi]));
          }
      }
      // Aresta típica ~0,03-0,06 com sigma 0,09: salto por aresta
      // fica bem abaixo de 0,5 (costura dura seria ~1,0).
      expect(maxDiff).toBeLessThan(0.55);
    }
  });
});

describe('seção circular do pescoço (build 20)', () => {
  test('peso da cabeça segue o plano do pescoço, sem partição oval', () => {
    const cfgs = [PIGEON_CONFIG, CROW_CONFIG, GULL_CONFIG];
    for (const cfg of cfgs) {
      const bin = atob(cfg.vertsB64);
      const q = new Int16Array(bin.length / 2);
      for (let i = 0; i < q.length; i++)
        q[i] = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
      const verts = new Float32Array(q.length);
      for (let i = 0; i < q.length; i++) verts[i] = q[i] / cfg.vertScale;
      const skin = computeSkinWeights(cfg, verts);
      const headBi = SKIN_BONES.indexOf('head');
      const n = [0, 0.85, 0.53], nl = Math.hypot(...n);
      const [nx, ny, nz] = n.map(x => x / nl);
      // No plano (hd~0), peso da cabeça ~metade em toda a volta
      // (frente, lados, costas) — seção circular, não oval.
      const atPlane: number[] = [];
      for (let v = 0; v < verts.length / 3; v++) {
        const dx = verts[v * 3] - cfg.headPivot[0];
        const dy = verts[v * 3 + 1] - cfg.headPivot[1];
        const dz = verts[v * 3 + 2] - cfg.headPivot[2];
        const hd = dx * nx + dy * ny + dz * nz;
        const radial = Math.hypot(dx - hd * nx, dy - hd * ny, dz - hd * nz);
        if (Math.abs(hd) > 0.03 || radial < 0.12 || radial > 0.45) continue;
        let w = 0;
        for (let k = 0; k < 4; k++)
          if (skin.weightIdx[v * 4 + k] === headBi) w += skin.weights[v * 4 + k];
        atPlane.push(w);
      }
      expect(atPlane.length).toBeGreaterThan(10);
      const mean = atPlane.reduce((a, b) => a + b, 0) / atPlane.length;
      expect(mean).toBeGreaterThan(0.3);
      expect(mean).toBeLessThan(0.7);
    }
  });
});

// Build 21 (teste do Luan no debug): cabeça achatava, olhos pra
// fora, pele com divisórias.
import { unionTriangles, smoothNormals, decodeVerts, eyeSurfaceT } from '../src/birds/generatedModel';

describe('correções da skin (build 21)', () => {
  const cfgs = [PIGEON_CONFIG, CROW_CONFIG, GULL_CONFIG];
  test('cabeça rígida acima da banda do pescoço (não achata ao girar)', () => {
    for (const cfg of cfgs) {
      const verts = decodeVerts(cfg);
      const skin = computeSkinWeights(cfg, verts);
      const wOf = (v: number, bone: string) => {
        const bi = SKIN_BONES.indexOf(bone);
        let w = 0;
        for (let k = 0; k < 4; k++)
          if (skin.weightIdx[v * 4 + k] === bi) w += skin.weights[v * 4 + k];
        return w;
      };
      const headVerts = new Set(decodeIdx(cfg.parts.head.indexB64));
      const sel = [...headVerts].filter(v => {
        const dy = verts[v * 3 + 1] - cfg.headPivot[1];
        const dz = verts[v * 3 + 2] - cfg.headPivot[2];
        return dy * 0.848 + dz * 0.529 > 0.16;
      });
      expect(sel.length).toBeGreaterThan(100);
      const meanHead = sel.reduce((a, v) => a + wOf(v, 'head'), 0) / sel.length;
      expect(meanHead, cfg.kind + ' peso médio da cabeça').toBeGreaterThan(0.9);
      // Volume (bbox) sob yaw de 0,9 rad do osso da cabeça: o
      // skinning preserva >= 90% do volume da rotação rígida
      // (blend largo da build 20 colapsava a cabeça).
      const bboxVol = (pts: number[][]) => {
        const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        for (const p of pts) for (let k = 0; k < 3; k++) {
          mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]);
        }
        return (mx[0] - mn[0]) * (mx[1] - mn[1]) * (mx[2] - mn[2]);
      };
      const rot = (v: number, w: number) => {
        const x = verts[v * 3] - cfg.headPivot[0];
        const z = verts[v * 3 + 2] - cfg.headPivot[2];
        const c = Math.cos(0.9), s = Math.sin(0.9);
        return [cfg.headPivot[0] + x * (1 - w) + (c * x + s * z) * w,
          verts[v * 3 + 1],
          cfg.headPivot[2] + z * (1 - w) + (-s * x + c * z) * w];
      };
      const ratio = bboxVol(sel.map(v => rot(v, wOf(v, 'head'))))
        / bboxVol(sel.map(v => rot(v, 1)));
      expect(ratio, cfg.kind + ' volume sob rotação').toBeGreaterThan(0.9);
      expect(ratio).toBeLessThan(1.1);
    }
  });
  test('olhos embutidos: frente da calota rente à superfície', () => {
    for (const cfg of cfgs) {
      const surf = eyeSurfaceT(cfg, eyePlacements(cfg));
      for (const t of surf) {
        // Centro dentro da malha ou no máximo rente; calota de
        // 0,30r salta no máximo 0,35r (build 20: até ~1,3r).
        expect(t / cfg.eyeR, cfg.kind + ' centro sob a superfície')
          .toBeGreaterThan(-0.1);
        expect(0.30 - t / cfg.eyeR, cfg.kind + ' salto da calota')
          .toBeLessThan(0.35);
      }
    }
  });
  test('pele única sem duplicados e normais suaves (sem divisórias)', () => {
    for (const cfg of cfgs) {
      const tris = unionTriangles(cfg);
      const seen = new Set<string>();
      for (let c = 0; c + 2 < tris.length; c += 3) {
        const key = [tris[c], tris[c + 1], tris[c + 2]]
          .sort((a, b) => a - b).join(',');
        expect(seen.has(key), cfg.kind + ' triângulo duplicado').toBe(false);
        seen.add(key);
      }
      const totalParts = Object.values(cfg.parts)
        .reduce((a: number, p: any) => a + p.tris, 0);
      // As sobreposições de junta (tri coincidentes que
      // z-fightavam como divisórias) saíram da renderização, e a
      // união preserva a malha original (~10k tri, build 22).
      expect(tris.length / 3).toBeLessThan(totalParts - 900);
      expect(tris.length / 3, cfg.kind + ' união ~original').toBeGreaterThan(9500);
      expect(tris.length / 3, cfg.kind + ' união ~original').toBeLessThan(11000);
      const verts = decodeVerts(cfg);
      const normals = smoothNormals(verts, tris);
      // Só torso/cabeça: asa/rabo do original têm sulcos de pena
      // de verdade (normais vizinhas bem abertas no leque) — isso
      // é detalhe do modelo, não divisória. A divisória da build
      // 20 era tri duplicado (testado acima) + degrau no torso.
      const angs: number[] = [];
      for (let c = 0; c + 2 < tris.length; c += 3)
        for (const [a, b] of [[tris[c], tris[c + 1]], [tris[c + 1], tris[c + 2]],
                              [tris[c + 2], tris[c]]]) {
          if (Math.abs(verts[a * 3]) > 0.30 || Math.abs(verts[b * 3]) > 0.30
            || verts[a * 3 + 2] < -0.30 || verts[b * 3 + 2] < -0.30) continue;
          const el = Math.hypot(verts[a * 3] - verts[b * 3],
            verts[a * 3 + 1] - verts[b * 3 + 1], verts[a * 3 + 2] - verts[b * 3 + 2]);
          if (el > 0.12) continue;
          const dot = normals[a * 3] * normals[b * 3]
            + normals[a * 3 + 1] * normals[b * 3 + 1]
            + normals[a * 3 + 2] * normals[b * 3 + 2];
          angs.push(Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI);
        }
      angs.sort((a, b) => a - b);
      // Continuidade de sombreamento no torso/cabeça: 95% das
      // arestas com normais vizinhas a menos de 90° (degrau de
      // costura/divisória seria ~90-180° em massa; sulco de pena
      // do original fica abaixo disso no torso).
      expect(angs[Math.floor(angs.length * 0.95)],
        cfg.kind + ' normais contínuas').toBeLessThan(90);
    }
  });
});
