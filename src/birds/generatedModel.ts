// Aves geradas (Hunyuan3D) — pombo, corvo e gaivota pelo MESMO
// código de animação (build 15 unificou o pombo, que tinha uma
// cópia própria em pigeonModel.ts; agora lá só mora a config).
// Build 16 reconstruiu as três do GLB original (veredito do Luan:
// o ajuste da build 15 ficou "bem porco"). Build 22 (pedido dele:
// "fique pesado o que for, troque os modelos pros originais... sem
// reduzir os polígonos"): malha ORIGINAL completa (~10.000 tri,
// sem decimação/remesh; só soldar/despike/Taubin leve), mantendo
// asa/perna espelhadas, pintura por vértice em gradiente,
// sombreamento SUAVE, segmentação com sobreposição e tampas
// (zero arestas de borda), cabeça endireitada, asas em dois
// segmentos (ombro + ponta) e a skin das builds 20/21.
//
// Build 15 (feedback do Luan no aparelho: penas espetando, olhos
// fora do corpo, pescoço torto, voo flickando):
// - Plano da asa em voo estava VERTICAL (normal apontando pra
//   frente, ao longo da coluna): de cima a asa era um palito, de
//   lado uma barbatana. Normal agora é dorsal — asa deitada.
// - Olhos embutidos na cabeça (centros recuados pra dentro da
//   malha, raio menor), simétricos e na mesma altura.
// - Cabeça com roll de compensação por espécie (a referência 3/4
//   veio com a cabeça inclinada) e pitch de voo menos caído.
// - Saias das juntas (pescoço/raiz da asa) recolhidas pra dentro
//   do corpo ao montar a geometria: sem gola espetada e sem
//   z-fighting com a superfície do corpo (flicker).
// - Batida por envelope contínuo do ciclo bater/planar
//   (animation.ts): fase sempre na frequência da espécie,
//   amplitude via envelope — planeio assenta no V sem tremida.
// - Todos os campos da pose suavizados (bank/squash/peck/legStep
//   entravam crus e davam tranco).
import type { Species } from './species';
import type { BirdPose } from './animation';
import { foldCurves, blinkAmount, wingFlapAngles } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { mergeParts, Part } from '../world/mergeGeo';
import { CROW_VERTS_B64, CROW_COLORS_B64, CROW_VERT_SCALE, CROW_PARTS } from './crowData';
import { GULL_VERTS_B64, GULL_COLORS_B64, GULL_VERT_SCALE, GULL_PARTS } from './gullData';

export interface GeneratedPartData {
  pivot: [number, number, number]; tris: number;
  indexB64: string;
}
export interface GeneratedBirdConfig {
  kind: string;
  vertsB64: string; colorsB64: string; vertScale: number;
  parts: Record<string, GeneratedPartData>;
  meshScale: number;
  meshOffset: [number, number, number];
  headPivot: [number, number, number];
  headStraighten: number; // gira a cabeça virada da referência p/ frente
  headBaseX: number;      // recentra cabeça/bico/olhos no eixo do corpo
  headRoll: number;       // compensa a inclinação da cabeça da referência
  headAxisX: number;      // eixo do pescoço no referencial da cabeça (saia)
  legPivotY: number;
  legTuck: number; // recolhimento extra das pernas em voo (pés grandes)
  wingRestU: [number, number, number]; // envergadura na pose da referência (V)
  eyes: { center: [number, number, number]; dir: [number, number, number] }[];
  eyeR: number; eyeColor: number;
  eyeDepth?: number; // profundidade do centro do olho sob a superfície (×r)
  roughness: number; metalness: number;
  openSpan: number; // envergadura aberta em unidades da malha
}

// Olhos no referencial da cabeça virada (relativos ao pivô do
// pescoço), simétricos em volta do bico depois de endireitar e
// EMBUTIDOS na malha (build 15: centros recuados ~1/3 do caminho
// até o centro da cabeça e raio menor — antes a esfera inteira
// ficava pra fora da silhueta, "olho fora do corpo").
export const CROW_CONFIG: GeneratedBirdConfig = {
  kind: 'corvo-hunyuan',
  vertsB64: CROW_VERTS_B64, colorsB64: CROW_COLORS_B64,
  vertScale: CROW_VERT_SCALE, parts: CROW_PARTS,
  // Envergadura final ~1,12 m (sp.scale 0,57); offset sobe a malha
  // p/ os pés encostarem na superfície com STAND_HEIGHT fixo.
  meshScale: 0.76, meshOffset: [0, 0.157, -0.05],
  headPivot: [0, 0.20, 0.44], headStraighten: 0.68, headBaseX: 0.066,
  headRoll: 0.16, headAxisX: -0.13,
  legPivotY: -0.60, legTuck: 0.58, wingRestU: [0.62, 0.78, 0.02],
  eyes: [
    { center: [-0.094, 0.284, 0.295], dir: [-0.019, 0.108, 0.994] },
    { center: [-0.321, 0.318, 0.109], dir: [-0.946, 0.217, 0.241] },
  ],
  eyeR: 0.086, eyeColor: 0x14100c, eyeDepth: 0.27, // bico estreito: olho distante vazava da silhueta
  roughness: 0.62, metalness: 0.18, // brilho azul/roxo do corvo
  openSpan: 2.58,
};
export const GULL_CONFIG: GeneratedBirdConfig = {
  kind: 'gaivota-hunyuan',
  vertsB64: GULL_VERTS_B64, colorsB64: GULL_COLORS_B64,
  vertScale: GULL_VERT_SCALE, parts: GULL_PARTS,
  // Envergadura final ~1,34 m (sp.scale 0,64): asas mais longas
  // que as do corvo/pombo, corpo esguio mas fofo.
  meshScale: 0.82, meshOffset: [0, 0.221, -0.04],
  headPivot: [0, 0.16, 0.42], headStraighten: 0.88, headBaseX: 0.025,
  headRoll: -0.04, headAxisX: -0.11,
  legPivotY: -0.55, legTuck: 0.75, wingRestU: [0.60, 0.80, 0.02],
  eyes: [
    { center: [-0.149, 0.295, 0.247], dir: [-0.237, 0.093, 0.967] },
    { center: [-0.317, 0.285, 0.043], dir: [-0.999, 0.012, 0.044] },
  ],
  eyeR: 0.082, eyeColor: 0x241611,
  roughness: 0.8, metalness: 0.02,
  openSpan: 2.56,
};
export const GENERATED_CONFIGS: Record<string, GeneratedBirdConfig> = {
  corvo: CROW_CONFIG, gaivota: GULL_CONFIG,
};

function decodeB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth01 = (v: number) => { const x = clamp01(v); return x * x * (3 - 2 * x); };

// ---------- Skinning (build 20, etapa 2) ----------
// Antes: cada parte era malha rígida girando em pivô — a cabeça
// "arrancava" do pescoço ao virar/avançar, abrindo vão. Agora a
// ave é UMA malha contínua (SkinnedMesh) com 9 ossos nos mesmos
// pivôs de antes e peso por vértice: nas zonas de transição
// (pescoço, raiz das asas, cotovelo, rabo, pernas) o peso mistura
// os ossos vizinhos e a superfície estica/torce como pele.
//
// Pesos: distância geodésica (Dijkstra sobre as arestas da malha)
// até a região EXCLUSIVA de cada parte (vértices que só aquela
// parte usa); w = exp(-(d/sigma)^2) normalizado, top-4. A
// sobreposição de 1-2 anéis da segmentação vira banda de blend
// suave em volta de cada junta, sem costura dura.
export const SKIN_BONES = ['body', 'head', 'wingRInner', 'wingROuter',
  'wingLInner', 'wingLOuter', 'tail', 'legR', 'legL'];
const SKIN_SIGMA = 0.12; // largura da banda de blend (unid. da malha)

export interface SkinData {
  boneOrder: string[];
  weights: Float32Array; // por vértice original: [boneIdx, peso] x4
  weightIdx: Uint8Array;
}
export function computeSkinWeights(cfg: GeneratedBirdConfig,
                                   verts: Float32Array): SkinData {
  const nv = verts.length / 3;
  const member: Set<string>[] = Array.from({ length: nv }, () => new Set());
  const adj: Map<number, number>[] = Array.from({ length: nv }, () => new Map());
  const partIdx: Record<string, Uint16Array> = {};
  for (const name of SKIN_BONES) {
    const raw = decodeB64(cfg.parts[name].indexB64);
    const idx = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
    partIdx[name] = idx;
    for (const v of idx) member[v].add(name);
    for (let i = 0; i + 2 < idx.length; i += 3)
      for (const [a, b] of [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]]) {
        if (a === b) continue;
        const d = Math.hypot(verts[a * 3] - verts[b * 3],
          verts[a * 3 + 1] - verts[b * 3 + 1], verts[a * 3 + 2] - verts[b * 3 + 2]);
        if (!adj[a].has(b) || d < adj[a].get(b)!) { adj[a].set(b, d); adj[b].set(a, d); }
      }
  }
  // Dijkstra multi-fonte por osso a partir dos vértices exclusivos.
  const dist: Float32Array[] = SKIN_BONES.map(name => {
    const d = new Float32Array(nv).fill(Infinity);
    const heap: [number, number][] = [];
    const push = (distV: number, v: number) => {
      heap.push([distV, v]);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    for (let v = 0; v < nv; v++)
      if (member[v].size === 1 && member[v].has(name)) { d[v] = 0; push(0, v); }
    while (heap.length) {
      const [dv, v] = heap[0];
      const last = heap.pop()!;
      if (heap.length) { heap[0] = last; let i = 0;
        for (;;) { let m = i; const l = 2 * i + 1, r = l + 1;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
      if (dv > d[v]) continue;
      for (const [to, w] of adj[v]) {
        const nd = dv + w;
        if (nd < d[to]) { d[to] = nd; push(nd, to); }
      }
    }
    return d;
  });
  // Peso cheio por osso + difusão laplaciana sobre a malha: sem
  // isto o peso vira de um osso pro outro numa aresta só onde as
  // regiões exclusivas se encostam (costura dura = pele rasgando
  // no mesmo lugar de antes, só que menor).
  const nb = SKIN_BONES.length;
  // Grade espacial dos vértices-semente por osso (build 22): na
  // malha original densa, varrer todas as sementes por vértice
  // era ~25M distâncias por espécie no carregamento. Célula de
  // 0,36 (= 3 sigma): além disso o peso euclidiano é < e^-9 e a
  // distância geodésica manda — resultado idêntico na prática.
  const SEED_CELL = 0.36;
  const seedGrids: Map<string, number[]>[] = SKIN_BONES.map(name => {
    const grid = new Map<string, number[]>();
    for (let v = 0; v < nv; v++) {
      if (!(member[v].size === 1 && member[v].has(name))) continue;
      const key = Math.floor(verts[v * 3] / SEED_CELL) + ','
        + Math.floor(verts[v * 3 + 1] / SEED_CELL) + ','
        + Math.floor(verts[v * 3 + 2] / SEED_CELL);
      const cell = grid.get(key);
      if (cell) cell.push(v); else grid.set(key, [v]);
    }
    return grid;
  });
  const seedNear = (bi: number, v: number): number => {
    const grid = seedGrids[bi];
    const cx = Math.floor(verts[v * 3] / SEED_CELL);
    const cy = Math.floor(verts[v * 3 + 1] / SEED_CELL);
    const cz = Math.floor(verts[v * 3 + 2] / SEED_CELL);
    let best = Infinity;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
      for (let dz = -1; dz <= 1; dz++) {
        const cell = grid.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz));
        if (!cell) continue;
        for (const sv of cell) {
          const ddx = verts[v * 3] - verts[sv * 3];
          const ddy = verts[v * 3 + 1] - verts[sv * 3 + 1];
          const ddz = verts[v * 3 + 2] - verts[sv * 3 + 2];
          const ed = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
          if (ed < best) best = ed;
        }
      }
    return best;
  };
  let full = new Float32Array(nv * nb);
  for (let v = 0; v < nv; v++) {
    if (member[v].size === 0) { full[v * nb] = 1; continue; }
    let sum = 0;
    for (let bi = 0; bi < nb; bi++) {
      // Asa é casca separada sobre o flanco: distância só pelo
      // grafo não mistura raiz da asa com corpo (o caminho pela
      // malha é longo). Distância euclidiana até a região
      // exclusiva do osso entra como teto — perto no espaço,
      // mistura no peso. SÓ onde asa está envolvida (build 21):
      // aplicada a todos os ossos, a distância "pelo ar" através
      // do pescoço dava peso de corpo fundo dentro da cabeça, e
      // ao girar/avançar a cabeça achatava (blend linear perde
      // volume). Cabeça/pescoço/rabo/pernas: só geodésica.
      let d = dist[bi][v];
      const wingInvolved = SKIN_BONES[bi].startsWith('wing')
        || [...member[v]].some(n => n.startsWith('wing'));
      if (wingInvolved && d > 0.02) {
        const ed = seedNear(bi, v);
        if (ed < d) d = ed;
      }
      const w = Number.isFinite(d) ? Math.exp(-((d / SKIN_SIGMA) ** 2)) : 0;
      full[v * nb + bi] = w; sum += w;
    }
    if (sum <= 0) full[v * nb] = 1;
    else for (let bi = 0; bi < nb; bi++) full[v * nb + bi] /= sum;
  }
  // Build 21: 16 iterações espalhavam o blend longe demais
  // (cabeça com peso de corpo até o topo = achatamento). 10
  // suavizam a costura sem invadir a região exclusiva vizinha.
  for (let iter = 0; iter < 10; iter++) {
    const next = new Float32Array(full);
    for (let v = 0; v < nv; v++) {
      if (member[v].size === 0 || adj[v].size === 0) continue;
      for (let bi = 0; bi < nb; bi++) {
        let acc = 0;
        for (const to of adj[v].keys()) acc += full[to * nb + bi];
        next[v * nb + bi] = full[v * nb + bi] * 0.5
          + (acc / adj[v].size) * 0.5;
      }
    }
    full = next;
  }
  // Seção circular do pescoço (build 20, pedido do Luan): a
  // transição cabeça/corpo segue o PLANO do pescoço (normal =
  // eixo da coluna), não a distância difusa — corte reto de
  // seção circular separando cabeça e costas, sem partição oval
  // na frente. Só mexe onde cabeça+corpo dominam o peso.
  {
    const headBi = SKIN_BONES.indexOf('head');
    const bodyBi = 0;
    const n = [0, 0.85, 0.53];
    const nl = Math.hypot(n[0], n[1], n[2]);
    const [nx, ny, nz] = [n[0] / nl, n[1] / nl, n[2] / nl];
    const [cx, cy, cz] = cfg.headPivot;
    for (let v = 0; v < nv; v++) {
      const dx = verts[v * 3] - cx, dy = verts[v * 3 + 1] - cy, dz = verts[v * 3 + 2] - cz;
      const hd = dx * nx + dy * ny + dz * nz;
      if (Math.abs(hd) > 0.30) continue;
      const rx = dx - hd * nx, ry = dy - hd * ny, rz = dz - hd * nz;
      const radial = Math.hypot(rx, ry, rz);
      if (radial > 0.65) continue;
      const pair = full[v * nb + headBi] + full[v * nb + bodyBi];
      if (pair < 0.3) continue;
      // Entrada/saída suaves do override (sem degrau de peso na
      // borda radial nem onde outro osso passa a dominar).
      const k = smooth01((0.65 - radial) / 0.25) * smooth01((pair - 0.3) / 0.4)
        * smooth01((0.30 - Math.abs(hd)) / 0.12);
      if (k <= 0) continue;
      // Build 21: banda estreita (±0,11, era ±0,16; mais estreita
      // que o espaçamento dos vértices atrás do pescoço vira degrau) — a transição
      // mora no pescoço, não invade a cabeça; acima da banda a
      // cabeça é RÍGIDA e mantém o volume ao girar/avançar
      // (antes o blend largo achatava a cabeça do pombo).
      const target = smooth01((hd + 0.11) / 0.22);
      full[v * nb + headBi] += (pair * target - full[v * nb + headBi]) * k;
      full[v * nb + bodyBi] = pair - full[v * nb + headBi];
    }
    // Limpeza rígida fora da banda: resíduo de difusão/euclidiana
    // não pode deixar peso de corpo na cabeça (nem de cabeça no
    // peito). Contínuo porque na borda da banda o target já é
    // 0/1 — aqui só zera o resíduo que o k parcial deixou.
    for (let v = 0; v < nv; v++) {
      const dx = verts[v * 3] - cx, dy = verts[v * 3 + 1] - cy, dz = verts[v * 3 + 2] - cz;
      const hd = dx * nx + dy * ny + dz * nz;
      const rx = dx - hd * nx, ry = dy - hd * ny, rz = dz - hd * nz;
      if (Math.hypot(rx, ry, rz) > 0.65) continue;
      // Transferência GRADUAL fora da banda (limiar duro criava
      // degrau de peso numa aresta = vinco na pele).
      const t = smooth01((Math.abs(hd) - 0.11) / 0.16);
      if (t <= 0) continue;
      if (hd > 0 && full[v * nb + headBi] > full[v * nb + bodyBi]) {
        const move = full[v * nb + bodyBi] * t;
        full[v * nb + headBi] += move;
        full[v * nb + bodyBi] -= move;
      } else if (hd < 0 && full[v * nb + bodyBi] > full[v * nb + headBi]) {
        const move = full[v * nb + headBi] * t;
        full[v * nb + bodyBi] += move;
        full[v * nb + headBi] -= move;
      }
    }
  }
  // Suavização final dos pesos (build 21): arestas longas atrás/
  // na frente do pescoço cruzam a banda inteira num passo só —
  // sem isto o peso salta ~0,65 numa aresta (vinco). Difusão
  // curta com a cabeça rígida e o peito fixados: espalha o
  // degrau pelos vizinhos sem invadir a cabeça.
  {
    const headBi = SKIN_BONES.indexOf('head');
    const n = [0, 0.85, 0.53];
    const nl = Math.hypot(n[0], n[1], n[2]);
    const [nx, ny, nz] = n.map(x => x / nl);
    const [cx, cy, cz] = cfg.headPivot;
    const pinned = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) {
      const dx = verts[v * 3] - cx, dy = verts[v * 3 + 1] - cy, dz = verts[v * 3 + 2] - cz;
      const hd = dx * nx + dy * ny + dz * nz;
      const radial = Math.hypot(dx - hd * nx, dy - hd * ny, dz - hd * nz);
      if (radial > 0.65) continue;
      if ((hd > 0.16 && full[v * nb + headBi] > 0.9)
        || (hd < -0.18 && full[v * nb] > 0.9)) pinned[v] = 1;
    }
    for (let iter = 0; iter < 5; iter++) {
      const next = new Float32Array(full);
      for (let v = 0; v < nv; v++) {
        if (pinned[v] || member[v].size === 0 || adj[v].size === 0) continue;
        for (let bi = 0; bi < nb; bi++) {
          let acc = 0;
          for (const to of adj[v].keys()) acc += full[to * nb + bi];
          next[v * nb + bi] = full[v * nb + bi] * 0.55
            + (acc / adj[v].size) * 0.45;
        }
      }
      full = next;
    }
  }
  const weights = new Float32Array(nv * 4);
  const weightIdx = new Uint8Array(nv * 4);
  for (let v = 0; v < nv; v++) {
    const scored = SKIN_BONES.map((_, bi) => ({ bi, w: full[v * nb + bi] }))
      .filter(s => s.w > 1e-4).sort((a, b) => b.w - a.w).slice(0, 4);
    if (!scored.length) { weightIdx[v * 4] = 0; weights[v * 4] = 1; continue; }
    const sum = scored.reduce((a, s) => a + s.w, 0) || 1;
    scored.forEach((s, k) => {
      weightIdx[v * 4 + k] = s.bi;
      weights[v * 4 + k] = s.w / sum;
    });
  }
  return { boneOrder: [...SKIN_BONES], weights, weightIdx };
}

// União dos triângulos de todas as partes SEM duplicados
// (build 21, "tem divisórias"): a segmentação sobrepõe 1-2 anéis
// em cada junta, e a build 20 renderizava as duas cópias
// coincidentes (~1.260 tri, 16% da ave) — z-fighting desenhava
// linhas de divisória em pescoço, raiz da asa, rabo e pernas, e
// a saia recolhida da asa divergia da cópia do corpo, criando
// linha de interseção no flanco. Agora é uma superfície só:
// cada triângulo entra uma vez, sem tuck (o blend de pesos faz
// o papel da saia), normais suaves sobre a união.
export function unionTriangles(cfg: GeneratedBirdConfig): Uint16Array {
  const seen = new Set<string>();
  const out: number[] = [];
  for (const name of SKIN_BONES) {
    const raw = decodeB64(cfg.parts[name].indexB64);
    const idx = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
    for (let c = 0; c + 2 < idx.length; c += 3) {
      const [a, b, d] = [idx[c], idx[c + 1], idx[c + 2]];
      if (a === b || b === d || a === d) continue;
      const key = [a, b, d].sort((x, y) => x - y).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(a, b, d);
    }
  }
  return new Uint16Array(out);
}
export function decodeVerts(cfg: GeneratedBirdConfig): Float32Array {
  const raw = decodeB64(cfg.vertsB64);
  const q = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const verts = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) verts[i] = q[i] / cfg.vertScale;
  return verts;
}
// Normais suaves ponderadas por ângulo sobre a superfície única:
// sem cópias duplicadas pesando o dobro nas juntas e sem degrau
// de sombreamento nas fronteiras de parte (build 21).
export function smoothNormals(verts: Float32Array, tris: Uint16Array): Float32Array {
  const acc = new Float32Array(verts.length);
  const corner = (v: number, p: number, q: number,
                  nx: number, ny: number, nz: number) => {
    const ux = verts[p * 3] - verts[v * 3], uy = verts[p * 3 + 1] - verts[v * 3 + 1],
      uz = verts[p * 3 + 2] - verts[v * 3 + 2];
    const vx = verts[q * 3] - verts[v * 3], vy = verts[q * 3 + 1] - verts[v * 3 + 1],
      vz = verts[q * 3 + 2] - verts[v * 3 + 2];
    const lu = Math.hypot(ux, uy, uz) || 1, lv = Math.hypot(vx, vy, vz) || 1;
    const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (lu * lv)));
    const ang = Math.acos(cos);
    acc[v * 3] += nx * ang; acc[v * 3 + 1] += ny * ang; acc[v * 3 + 2] += nz * ang;
  };
  for (let c = 0; c + 2 < tris.length; c += 3) {
    const [a, b, d] = [tris[c], tris[c + 1], tris[c + 2]];
    const ux = verts[b * 3] - verts[a * 3], uy = verts[b * 3 + 1] - verts[a * 3 + 1],
      uz = verts[b * 3 + 2] - verts[a * 3 + 2];
    const vx = verts[d * 3] - verts[a * 3], vy = verts[d * 3 + 1] - verts[a * 3 + 1],
      vz = verts[d * 3 + 2] - verts[a * 3 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    nx /= l; ny /= l; nz /= l;
    corner(a, b, d, nx, ny, nz);
    corner(b, d, a, nx, ny, nz);
    corner(d, a, b, nx, ny, nz);
  }
  for (let v = 0; v < verts.length; v += 3) {
    const l = Math.hypot(acc[v], acc[v + 1], acc[v + 2]) || 1;
    acc[v] /= l; acc[v + 1] /= l; acc[v + 2] /= l;
  }
  return acc;
}

// Geometria única compartilhada entre jogador e bots (clone
// barato: cada instância cria ossos próprios sobre a mesma malha).
const geoCache = new Map<string, any>();
const matCache = new Map<string, any>();
function skinGeometry(cfg: GeneratedBirdConfig): any {
  const cached = geoCache.get(cfg.kind);
  if (cached) return cached;
  const raw = decodeB64(cfg.vertsB64);
  const q = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const verts = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) verts[i] = q[i] / cfg.vertScale;
  const srgb = new THREE.Color();
  const vertCols = decodeB64(cfg.colorsB64);
  const linCols = new Float32Array(verts.length);
  for (let v = 0; v < verts.length / 3; v++) {
    srgb.setRGB(vertCols[v * 3] / 255, vertCols[v * 3 + 1] / 255,
      vertCols[v * 3 + 2] / 255, THREE.SRGBColorSpace);
    linCols[v * 3] = srgb.r; linCols[v * 3 + 1] = srgb.g; linCols[v * 3 + 2] = srgb.b;
  }
  const skin = computeSkinWeights(cfg, verts);
  const tris = unionTriangles(cfg);
  const acc = smoothNormals(verts, tris);
  // Cor por vértice suavizada sobre as arestas da superfície
  // (build 21): a pintura por limiar desenhava degrau em
  // zigue-zague nas fronteiras de marcação (faixa do pescoço) —
  // uma difusão leve vira gradiente, sem apagar as marcações.
  {
    const adj: Set<number>[] = Array.from({ length: verts.length / 3 }, () => new Set());
    for (let c = 0; c + 2 < tris.length; c += 3)
      for (const [a, b] of [[tris[c], tris[c + 1]], [tris[c + 1], tris[c + 2]], [tris[c + 2], tris[c]]]) {
        adj[a].add(b); adj[b].add(a);
      }
    for (let iter = 0; iter < 2; iter++) {
      const next = new Float32Array(linCols);
      for (let v = 0; v < adj.length; v++) {
        if (!adj[v].size) continue;
        for (let ch = 0; ch < 3; ch++) {
          let sum = 0;
          for (const to of adj[v]) sum += linCols[to * 3 + ch];
          next[v * 3 + ch] = linCols[v * 3 + ch] * 0.62
            + (sum / adj[v].size) * 0.38;
        }
      }
      linCols.set(next);
    }
  }
  // Geometria INDEXADA (build 22): atributos por vértice original
  // (~6k) e índice da união, em vez de expandir cada canto (~32k).
  // Renderização idêntica, ~5x menos vértice pra GPU processar —
  // importa agora que a malha é a original completa e há 11 aves.
  const pos = new Float32Array(verts);
  const nor = new Float32Array(acc);
  const col = new Float32Array(linCols);
  const sIdx = new Uint8Array(skin.weightIdx);
  const sW = new Float32Array(skin.weights);
  const geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(tris, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  geo.userData.shared = true;
  geoCache.set(cfg.kind, geo);
  return geo;
}
function generatedMaterial(cfg: GeneratedBirdConfig): any {
  let mat = matCache.get(cfg.kind);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: false,
      roughness: cfg.roughness, metalness: cfg.metalness,
      transparent: false, opacity: 1, depthWrite: true, side: THREE.FrontSide,
    });
    matCache.set(cfg.kind, mat);
  }
  return mat;
}

// Orientação da asa por base: u = envergadura, v = corda (borda de
// ataque), n = normal da asa. Repouso é a pose da referência (V
// levantado). Referencial da malha: +y cima, +z frente; coluna
// ~(0, 0,72, 0,69), dorsal ~(0, 0,69, -0,72). Voo: envergadura
// horizontal e normal DORSAL (asa deitada — build 15; antes a
// normal era a coluna e a asa voava em pé, como uma barbatana).
// Dobra: ponta pra trás junto ao flanco, normal pra fora.
function wingQuat(side: number, restU: number[], uT: number[], nT: number[],
                  mirrored = false): any {
  const mir = (v: number[]) => new THREE.Vector3(side * v[0], v[1], v[2]);
  const u0 = mir(restU).normalize();
  const n0 = mir([0, 0, 1]);
  const v0 = new THREE.Vector3().crossVectors(n0, u0).normalize();
  // Asa espelhada no pipeline (build 16: direita é espelho da
  // esquerda nas 3 aves): a corda do repouso vem invertida; sem
  // refletir a base, o painel dobra pro lado errado (leque no
  // flanco e envergadura torta no planeio).
  if (mirrored) v0.negate();
  const nn0 = new THREE.Vector3().crossVectors(u0, v0).normalize();
  const u = mir(uT).normalize();
  // Build 19 (asa fora de eixo): espelhar só a base de repouso não
  // basta — a geometria espelhada tem quiralidade invertida, então
  // a base-alvo também precisa inverter corda e normal. Sem isto a
  // envergadura apontava certo, mas o painel direito voava com a
  // corda de cabeça pra baixo (normal ventral, bordo de ataque
  // trocado): centroide da asa direita ~8-16 cm atrás da esquerda
  // e ponta mais baixa no planeio, nas 3 espécies. Com a normal
  // negada, qR = M·qL·M exato (pose espelhada de verdade).
  const nEff = mirrored ? mir(nT).multiplyScalar(-1) : mir(nT);
  const v = new THREE.Vector3().crossVectors(nEff.normalize(), u).normalize();
  const n = new THREE.Vector3().crossVectors(u, v).normalize();
  const target = new THREE.Matrix4().makeBasis(u, v, n);
  const restInv = new THREE.Matrix4().makeBasis(u0, v0, nn0).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(target.multiply(restInv));
}

// Distância com sinal do centro medido do olho até a superfície
// da cabeça ao longo do dir (raycast nos triângulos da cabeça;
// negativo = centro já fora da malha). Build 21.
const eyePlaceCache = new Map<string, number[][]>();
export function eyeSurfaceT(cfg: GeneratedBirdConfig,
                            centers?: number[][]): number[] {
  const verts = decodeVerts(cfg);
  const raw = decodeB64(cfg.parts.head.indexB64);
  const idx = new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const cast = (o: number[], d: number[]): number => {
    let best = Infinity;
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const A = [verts[idx[i] * 3], verts[idx[i] * 3 + 1], verts[idx[i] * 3 + 2]];
      const B = [verts[idx[i + 1] * 3], verts[idx[i + 1] * 3 + 1], verts[idx[i + 1] * 3 + 2]];
      const C = [verts[idx[i + 2] * 3], verts[idx[i + 2] * 3 + 1], verts[idx[i + 2] * 3 + 2]];
      const e1 = B.map((x, k) => x - A[k]), e2 = C.map((x, k) => x - A[k]);
      const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2],
        d[0] * e2[1] - d[1] * e2[0]];
      const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
      if (Math.abs(det) < 1e-12) continue;
      const tv = o.map((x, k) => x - A[k]);
      const u = (tv[0] * p[0] + tv[1] * p[1] + tv[2] * p[2]) / det;
      if (u < 0 || u > 1) continue;
      const qq = [tv[1] * e1[2] - tv[2] * e1[1], tv[2] * e1[0] - tv[0] * e1[2],
        tv[0] * e1[1] - tv[1] * e1[0]];
      const v = (d[0] * qq[0] + d[1] * qq[1] + d[2] * qq[2]) / det;
      if (v < 0 || u + v > 1) continue;
      const t = (e2[0] * qq[0] + e2[1] * qq[1] + e2[2] * qq[2]) / det;
      if (t > 0.001 && t < best) best = t;
    }
    return best;
  };
  return cfg.eyes.map((e, ei) => {
    const c = centers ? centers[ei] : e.center;
    const o = [c[0] + cfg.headPivot[0], c[1] + cfg.headPivot[1],
      c[2] + cfg.headPivot[2]];
    const dl = Math.hypot(e.dir[0], e.dir[1], e.dir[2]);
    const d = e.dir.map(x => x / dl);
    const fwd = cast(o, d);
    if (Number.isFinite(fwd)) return fwd;
    const back = cast(o, d.map(x => -x));
    return Number.isFinite(back) ? -back : 0;
  });
}
// Centros finais dos olhos no referencial da cabeça (build 21):
// rente à superfície E simétricos no mundo depois de endireitar.
// Só avançar cada olho até a superfície quebrava a simetria
// (corvo Δz 0,083 — um olho bem mais à frente), porque a
// superfície da referência virada é assimétrica. Então: (1)
// avanço até a superfície, (2) simetriza as posições no mundo
// da pose pousada, (3) corrige a profundidade de novo por
// raycast a partir do centro simetrizado (correção pequena).
export function eyePlacements(cfg: GeneratedBirdConfig): number[][] {
  let placed = eyePlaceCache.get(cfg.kind);
  if (placed) return placed;
  const depth = cfg.eyeR * (cfg.eyeDepth ?? 0.20);
  const dirs = cfg.eyes.map(e => {
    const dl = Math.hypot(e.dir[0], e.dir[1], e.dir[2]);
    return e.dir.map(x => x / dl);
  });
  const flush = cfg.eyes.map((e, i) => {
    const adv = eyeSurfaceT(cfg)[i] - depth;
    return e.center.map((v, k) => v + dirs[i][k] * adv);
  });
  // Rotação da cabeça na pose pousada (YXZ: endireitar/roll/pitch).
  const yaw = cfg.headStraighten, roll = cfg.headRoll, pitch = 0.02;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const cz = Math.cos(roll), sz = Math.sin(roll);
  const R = [
    [cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx],
    [cx * sz, cx * cz, -sx],
    [-sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx]];
  const origin = [cfg.headBaseX, cfg.headPivot[1], cfg.headPivot[2]];
  const world = flush.map(c => R.map((row, i) =>
    origin[i] + row[0] * c[0] + row[1] * c[1] + row[2] * c[2]));
  const xSym = (world[0][0] - world[1][0]) / 2;
  const yAvg = (world[0][1] + world[1][1]) / 2;
  const zAvg = (world[0][2] + world[1][2]) / 2;
  const targets = [[xSym, yAvg, zAvg], [-xSym, yAvg, zAvg]];
  const symLocal = targets.map(t => {
    const d = t.map((v, i) => v - origin[i]);
    return [0, 1, 2].map(k => R[0][k] * d[0] + R[1][k] * d[1] + R[2][k] * d[2]);
  });
  const surf = eyeSurfaceT(cfg, symLocal);
  // Correção de profundidade parcial (65%): a superfície da
  // referência é assimétrica, então rente+simétrico ao mesmo
  // tempo é impossível — correção cheia devolve a assimetria
  // inteira (Δz 0,083 no corvo), nenhuma enterra/salta um olho.
  // Repartee o erro entre assimetria e profundidade.
  placed = symLocal.map((c, i) =>
    c.map((v, k) => v + dirs[i][k] * (surf[i] - depth) * 0.65));
  eyePlaceCache.set(cfg.kind, placed);
  return placed;
}

export function createGeneratedBird(sp: Species, cfg: GeneratedBirdConfig,
                                    opts: BirdModelOptions = {}): BirdModel {
  const shadow = opts.shadow !== false;
  const geo = skinGeometry(cfg);
  const mat = generatedMaterial(cfg);
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);
  // pitchGroup inclina a malha (em pé -> voo horizontal) em torno do
  // centro do corpo; meshScale aplica a escala e o offset do pivô.
  const pitchGroup = new THREE.Group();
  pitchGroup.position.set(0, 0.04, 0);
  body.add(pitchGroup);
  const meshScale = new THREE.Group();
  meshScale.scale.setScalar(cfg.meshScale);
  meshScale.position.set(cfg.meshOffset[0], cfg.meshOffset[1], cfg.meshOffset[2]);
  pitchGroup.add(meshScale);

  // Ossos nos mesmos pivôs das partes rígidas de antes; a malha
  // única deforma pelos pesos (build 20). Hierarquia: corpo é a
  // raiz; cabeça/rabo/pernas/ombros filhos; ponta filha do ombro.
  const mkBone = (name: string, parent: any = null) => {
    const bone = new THREE.Bone();
    bone.name = name;
    const [px, py, pz] = cfg.parts[name].pivot;
    if (!parent) bone.position.set(px, py, pz);
    if (parent) parent.add(bone);
    return bone;
  };
  const rootBone = mkBone('body');
  const head = mkBone('head', rootBone);
  head.position.set(...cfg.parts.head.pivot);
  const tail = mkBone('tail', rootBone);
  tail.position.set(...cfg.parts.tail.pivot);
  const legR = mkBone('legR', rootBone);
  legR.position.set(...cfg.parts.legR.pivot);
  const legL = mkBone('legL', rootBone);
  legL.position.set(...cfg.parts.legL.pivot);
  const mkWing = (sideName: 'R' | 'L') => {
    const inner = mkBone(`wing${sideName}Inner`, rootBone);
    inner.position.set(...cfg.parts[`wing${sideName}Inner`].pivot);
    const outer = mkBone(`wing${sideName}Outer`, inner);
    const ip = cfg.parts[`wing${sideName}Inner`].pivot;
    const op = cfg.parts[`wing${sideName}Outer`].pivot;
    outer.position.set(op[0] - ip[0], op[1] - ip[1], op[2] - ip[2]);
    return { inner, outer, base: inner.position.clone() };
  };
  const wingR = mkWing('R');
  const wingL = mkWing('L');
  const bonesByName: Record<string, any> = {
    body: rootBone, head, tail, legR, legL,
    wingRInner: wingR.inner, wingROuter: wingR.outer,
    wingLInner: wingL.inner, wingLOuter: wingL.outer,
  };
  const skinMesh = new THREE.SkinnedMesh(geo, mat);
  skinMesh.name = 'skin';
  skinMesh.castShadow = shadow;
  skinMesh.frustumCulled = false; // asa dobrada/batendo sai do bbox de repouso
  skinMesh.add(rootBone);
  meshScale.add(skinMesh);
  meshScale.updateMatrixWorld(true);
  skinMesh.bind(new THREE.Skeleton(SKIN_BONES.map(n => bonesByName[n])));

  // Olhos embutidos na silhueta (build 21, "olhos pra fora"): o
  // avanço fixo de 0,45r da build 16 não servia — medido por
  // raycast, o centro do olho direito já nasce FORA da malha
  // (~0,4r além da superfície, cabeça virada na referência) e o
  // esquerdo dentro (~0,4-0,85r): um flutuava fora da silhueta,
  // o outro saltava. Agora cada olho é posicionado pela
  // superfície real: centro 0,20r para dentro, calota achatada
  // (0,30r de profundidade) saltando só ~0,10r — rente à cabeça,
  // sem lasca do olho distante fora da silhueta de perfil.
  // Com a cabeça rígida (pesos build 21) o olho acompanha a
  // superfície sem flutuar nem afundar ao animar.
  const ball = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);
  const eyeGroups: any[] = [];
  const placements = eyePlacements(cfg);
  cfg.eyes.forEach((e, ei) => {
    const eye = new THREE.Group();
    const d = new THREE.Vector3(e.dir[0], e.dir[1], e.dir[2]).normalize();
    const r = cfg.eyeR;
    eye.position.set(placements[ei][0], placements[ei][1], placements[ei][2]);
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    const parts: Part[] = [
      { geo: ball(14, 10), color: cfg.eyeColor, s: [r * 0.94, r * 1.02, r * 0.30] },
      { geo: ball(10, 8), color: 0x14161c,
        p: [0, 0, r * 0.13], s: [r * 0.5, r * 0.56, r * 0.18] },
      { geo: ball(7, 5), color: 0xffffff,
        p: [r * 0.3, r * 0.38, r * 0.24], s: [r * 0.17, r * 0.17, r * 0.09] },
    ];
    const mesh = new THREE.Mesh(mergeParts(parts), mat);
    mesh.name = 'olhos';
    mesh.castShadow = false;
    eye.add(mesh);
    head.add(eye);
    eyeGroups.push(eye);
  });

  // Orientações-alvo dos segmentos (referencial da malha).
  const DORSAL = [0, 0.69, -0.72];
  const qFlightR = wingQuat(1, cfg.wingRestU, [1, 0.02, -0.05], DORSAL, true);
  const qFlightL = wingQuat(-1, cfg.wingRestU, [1, 0.02, -0.05], DORSAL);
  // Dobra colada no flanco (build 15: ponta mais pra baixo/trás e
  // menos cruzada sobre o rabo — antes abria como saia espetada).
  const qFoldInnerR = wingQuat(1, cfg.wingRestU, [0.12, -0.50, -0.85], [0.93, -0.29, 0.30], true);
  const qFoldInnerL = wingQuat(-1, cfg.wingRestU, [0.12, -0.50, -0.85], [0.93, -0.29, 0.30]);
  const qFoldOuterR = wingQuat(1, cfg.wingRestU, [0.02, -0.40, -0.92], [1.0, 0.0, 0.05], true);
  const qFoldOuterL = wingQuat(-1, cfg.wingRestU, [0.02, -0.40, -0.92], [1.0, 0.0, 0.05]);
  const qUpR = wingQuat(1, cfg.wingRestU, [0.40, 0.88, 0.10], [0.10, 0.30, 0.95], true);
  const qUpL = wingQuat(-1, cfg.wingRestU, [0.40, 0.88, 0.10], [0.10, 0.30, 0.95]);
  const qUpOuterR = wingQuat(1, cfg.wingRestU, [0.26, 0.93, 0.02], [0.08, 0.30, 0.95], true);
  const qUpOuterL = wingQuat(-1, cfg.wingRestU, [0.26, 0.93, 0.02], [0.08, 0.30, 0.95]);
  const spineAxis = new THREE.Vector3(0, 0.72, 0.69).normalize();
  const dorsalAxis = new THREE.Vector3(0, 0.69, -0.72).normalize();
  const qTmp = new THREE.Quaternion(), qTmp2 = new THREE.Quaternion();
  const qFlap = new THREE.Quaternion(), qInnerInv = new THREE.Quaternion();

  group.scale.setScalar(sp.scale);
  const seed = Math.random() * 100;
  let flapPhase = Math.random() * 6;
  // Estado suavizado de TODOS os campos da pose (build 15).
  const sm = {
    flap: 0, rate: 1, fold: 0, spread: 0.3, pitch: 0,
    legs: 0, crouch: 0, recoil: 0, look: 0, swim: 0, sleep: 0,
    liftL: 0, liftR: 0, walk: 0, sweep: 0, eye: 0,
    headYaw: 0, headTilt: 0, headDrop: 0, headReach: 0,
    tailWag: 0, fluff: 0, hop: 0, shake: 0, roll: 0, bob: 0,
    bank: 0, squash: 0, peck: 0, legStep: 0,
  };
  const approach = (cur: number, target: number, rate: number, dt: number) =>
    cur + (target - cur) * (1 - Math.exp(-rate * dt));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const step = Math.max(0, Math.min(dt, 0.05));
    sm.flap = approach(sm.flap, pose.flapAmount, 14, step); // botão responde já
    sm.rate = approach(sm.rate, pose.flapRate, 7, step);
    sm.fold = approach(sm.fold, pose.fold, 8, step);
    sm.spread = approach(sm.spread, pose.tailSpread, 6, step);
    sm.pitch = approach(sm.pitch, pose.bodyPitch, 8, step);
    sm.legs = approach(sm.legs, pose.legs, 11, step);
    sm.crouch = approach(sm.crouch, pose.crouch, 22, step);
    sm.recoil = approach(sm.recoil, pose.headRecoil, 18, step);
    sm.look = approach(sm.look, pose.headLook, 12, step);
    sm.swim = approach(sm.swim, pose.swim, 5, step);
    sm.sleep = approach(sm.sleep, pose.sleep, 2.2, step);
    sm.liftL = approach(sm.liftL, pose.wingLiftL, 8, step);
    sm.liftR = approach(sm.liftR, pose.wingLiftR, 8, step);
    sm.walk = approach(sm.walk, pose.walkAmount, 9, step);
    sm.sweep = approach(sm.sweep, pose.sweep, 4, step);
    sm.eye = approach(sm.eye, pose.eyeClose, 6, step);
    sm.headYaw = approach(sm.headYaw, pose.headYaw, 13, step);
    sm.headTilt = approach(sm.headTilt, pose.headTilt, 11, step);
    sm.headDrop = approach(sm.headDrop, pose.headDrop, 11, step);
    sm.headReach = approach(sm.headReach, pose.headReach, 11, step);
    sm.tailWag = approach(sm.tailWag, pose.tailWag, 14, step);
    sm.fluff = approach(sm.fluff, pose.fluff, 7, step);
    sm.hop = approach(sm.hop, pose.hop, 26, step);
    sm.shake = approach(sm.shake, pose.shake, 30, step);
    sm.roll = approach(sm.roll, pose.bodyRoll, 10, step);
    sm.bob = approach(sm.bob, pose.bodyBob, 12, step);
    sm.bank = approach(sm.bank, pose.bank, 10, step);
    sm.squash = approach(sm.squash, pose.squash, 20, step);
    sm.peck = approach(sm.peck, pose.peck, 16, step);
    sm.legStep = approach(sm.legStep, pose.legStep, 18, step);

    const fold = sm.fold;
    const { shoulder, elbow } = foldCurves(fold);
    // Batida (build 15): fase sempre na frequência da espécie ×
    // flapRate; amplitude pelo envelope do ciclo bater/planar.
    // No planeio a asa assenta no V leve (correçãozinha de rumo
    // aplicada uma vez só — antes entrava dobrada).
    flapPhase += step * Math.PI * 2 * sp.flapHz * sm.rate;
    const env = sm.flap * (1 - fold);
    const envBlend = smooth01(env);
    const glide = (1 - fold) * clamp01(1.15 - sm.flap * 1.7);
    const correction = Math.sin(t * 1.9 + seed) * 0.03 * glide;
    const angles = wingFlapAngles(flapPhase, env, 0.16 + correction);
    const flapAngle = angles.inner;
    const flexAngle = angles.outer - angles.inner;

    const setWing = (w: { inner: any; outer: any; base: any }, side: number, lift: number,
                     qFlight: any, qFoldInner: any, qFoldOuter: any,
                     qUp: any, qUpOuter: any) => {
      const liftK = lift * (0.35 + 0.65 * fold); // coçar levanta de verdade
      // Dobra recolhe o ombro pra dentro do flanco (build 15).
      const tuck = shoulder * (1 - liftK);
      w.inner.position.set(
        w.base.x - side * 0.13 * tuck,
        w.base.y - 0.02 * tuck,
        w.base.z - 0.03 * tuck);
      // Ombro: voo -> dobra (primeiro tempo) ou levanta pra coçar.
      qTmp.copy(qFlight).slerp(qFoldInner, shoulder * (1 - liftK * 0.94));
      if (liftK > 0.01) qTmp.slerp(qUp, liftK);
      qFlap.setFromAxisAngle(spineAxis, side * flapAngle * (1 - liftK * 0.85));
      w.inner.quaternion.copy(qFlap).multiply(qTmp);
      // Varredura pra trás no planeio rápido (referencial do corpo).
      qFlap.setFromAxisAngle(dorsalAxis, side * sm.sweep * (1 - fold) * 0.55);
      w.inner.quaternion.premultiply(qFlap);
      // Ponta: orientação-alvo no corpo (dobra no segundo tempo,
      // batida atrasada), convertida pro referencial do ombro.
      qTmp2.copy(qFlight).slerp(qFoldOuter, elbow * (1 - liftK * 0.9));
      if (liftK > 0.01) qTmp2.slerp(qUpOuter, liftK);
      qFlap.setFromAxisAngle(spineAxis,
        side * (flapAngle + flexAngle) * (1 - liftK * 0.85));
      qTmp2.premultiply(qFlap);
      qFlap.setFromAxisAngle(dorsalAxis, side * sm.sweep * (1 - fold) * 0.55);
      qTmp2.premultiply(qFlap);
      qInnerInv.copy(w.inner.quaternion).invert();
      w.outer.quaternion.copy(qInnerInv).multiply(qTmp2);
      // Dobra encolhe um pouco os segmentos: primárias não espetam
      // pra fora da silhueta do flanco (build 15).
      const innerScale = 1 - 0.06 * shoulder * (1 - liftK);
      w.inner.scale.setScalar(innerScale);
      w.outer.scale.setScalar(1 - 0.10 * elbow * (1 - liftK));
    };
    setWing(wingR, 1, sm.liftR, qFlightR, qFoldInnerR, qFoldOuterR, qUpR, qUpOuterR);
    setWing(wingL, -1, sm.liftL, qFlightL, qFoldInnerL, qFoldOuterL, qUpL, qUpOuterL);

    // Corpo: em pé pousado, horizontal voando/nadando; flare e susto
    // empinam, agachamento da decolagem inclina pra frente. O
    // sobe-e-desce acompanha a batida só na rajada (envelope).
    const meshPitch = lerp(0.78, 0.10, fold)
      - sm.pitch * 0.55 * (1 - fold)
      + sm.crouch * 0.24 + sm.sleep * 0.10 + sm.swim * 0.55 * fold;
    pitchGroup.rotation.x = meshPitch
      + Math.sin(flapPhase - 0.5) * 0.035 * envBlend;
    const breatheRate = sm.sleep > 0.5 ? 1.5 : 2.7;
    const breathe = fold > 0.55
      ? Math.sin(t * breatheRate + seed) * (0.011 + sm.sleep * 0.018) : 0;
    const stretch = Math.cos(flapPhase - 0.4) * 0.025 * envBlend;
    const squash = sm.squash;
    body.rotation.z = sm.bank * 0.55 + sm.roll + sm.shake * 0.07
      + Math.sin(t * 1.4 + seed) * 0.02 * glide;
    body.scale.set(
      1 + squash * 0.14 + sm.fluff * 0.1 + breathe - stretch * 0.7,
      1 - squash * 0.22 - sm.sleep * 0.09 + sm.fluff * 0.06 + stretch,
      1 + squash * 0.1 + sm.fluff * 0.07 + breathe * 0.6 - stretch * 0.5);
    const waveBob = sm.swim > 0.05
      ? Math.sin(t * 1.9 + pose.walkPhase * 0.4) * 0.045 * sm.swim : 0;
    body.position.y = Math.sin(flapPhase - 0.7) * 0.045 * envBlend
      - sm.swim * 0.13 - sm.sleep * 0.1 - sm.crouch * 0.14 - squash * 0.06
      + Math.abs(sm.legStep) * 0.03 + sm.bob * 0.05 * sm.walk
      + sm.hop * 0.38 + waveBob;
    body.position.z = -sm.recoil * 0.07 + sm.shake * 0.02;
    body.position.x = sm.shake * 0.025;

    // Cabeça: endireitada (yaw + roll de compensação) + vai-e-vem
    // andando, gestos do idle (olhar, coçar, ciscar), susto/bonk e
    // sono. Voando, cabeça erguida olhando pra frente (build 15:
    // antes caía -0,34 e o pescoço parecia torto/quebrado).
    const walking = sm.walk > 0.05 && fold > 0.5;
    const headThrust = walking
      ? Math.max(0, Math.sin(pose.walkPhase * 2 + 0.6)) * 0.17 * sm.walk
      : fold > 0.5 && sm.peck < 0.05 && pose.sleep < 0.3 && Math.abs(sm.headYaw) < 0.05
        ? Math.max(0, Math.sin(t * 5.2 + seed)) * 0.04 : 0;
    const peck = sm.peck;
    head.position.set(
      cfg.headBaseX + Math.sin(sm.headYaw) * 0.05,
      cfg.headPivot[1] - peck * 0.27 - sm.headDrop * 0.58 + sm.recoil * 0.06
        - sm.sleep * 0.05
        + (walking ? Math.abs(Math.sin(pose.walkPhase * 2)) * 0.035 * sm.walk : 0)
        - Math.sin(flapPhase - 0.9) * 0.025 * envBlend,
      cfg.headPivot[2] + headThrust - sm.recoil * 0.20 - peck * 0.04 + sm.headReach * 0.82);
    head.rotation.order = 'YXZ';
    head.rotation.y = cfg.headStraighten + sm.headYaw * 0.88;
    head.rotation.z = cfg.headRoll + sm.headTilt + sm.shake * 0.16;
    head.rotation.x = lerp(-0.16, 0.02, fold)
      + headThrust * 1.0 + sm.look * 0.55 + peck * 0.52
      - sm.recoil * 0.35 + sm.sleep * 0.30;
    const blink = fold > 0.4 || sm.flap < 0.4 ? blinkAmount(t, seed) : 0;
    const eyeClose = Math.max(sm.eye, blink * (1 - sm.sleep));
    for (const eye of eyeGroups) {
      eye.scale.y = 1 - eyeClose * 0.9;
      eye.scale.x = eye.scale.z = 1 - eyeClose * 0.12;
    }

    // Rabo em leque: abre no planeio/flare, abana andando/idle.
    const spread = Math.max(sm.spread, glide * 0.75);
    tail.scale.x = 0.62 + spread * 0.38;
    tail.rotation.x = lerp(-0.14, 0.04, fold) + spread * 0.22
      + Math.sin(flapPhase - 1.1) * 0.045 * envBlend
      + sm.swim * 0.2 - sm.sleep * 0.1 + sm.crouch * 0.12;
    tail.rotation.y = sm.tailWag * 0.4 + sm.shake * 0.14
      + Math.sin(t * 1.6 + seed) * 0.03 * glide;
    tail.rotation.z = sm.tailWag * 0.15 - sm.bank * 0.12 * (1 - fold);

    // Pernas do modelo: sempre presentes (sem pop de visibilidade);
    // recolhidas voando (build 15: tuck extra só com perna
    // recolhida — no flare elas estendem igual a antes), prontas
    // no flare, passo alternado andando, pulinho no idle.
    const setLeg = (leg: any, phaseOff: number, stepSign: number) => {
      const ph = pose.walkPhase + phaseOff;
      const swing = Math.sin(ph) * 0.62 * sm.walk;
      const lift = Math.max(0, Math.cos(ph)) * sm.walk;
      leg.rotation.x = (1 - fold) * (1.45 + cfg.legTuck * (1 - sm.legs) - 2.05 * sm.legs)
        - swing + sm.legStep * 0.5 * stepSign
        - lift * 0.5 - sm.hop * 0.4 + sm.crouch * 0.25 + sm.swim * 0.9;
      leg.position.y = cfg.legPivotY + lift * 0.09 + sm.hop * 0.04
        + (1 - fold) * (1 - sm.legs) * 0.17; // recolhe pra dentro da barriga
      leg.scale.setScalar(1 - (1 - fold) * (1 - sm.legs) * 0.28);
    };
    setLeg(legR, 0, 1);
    setLeg(legL, Math.PI, -1);
  };
  return {
    group, wingL: wingL.inner, wingR: wingR.inner, head, body,
    animate, kind: cfg.kind,
  };
}
