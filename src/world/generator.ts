// Gerador de cidade schema v2: padrão + seed -> manifest + chunks
// (grid JSON de células de 4 m com tipo explícito). Roda fora do jogo
// (tools/) pras cidades oficiais e no navegador só quando o jogador
// pede "nova cidade". Determinístico: mesma seed, mesmos arquivos.
//
// Seções pintadas na grid:
//   rua comum  S V V S        (calçada, pista, pista, calçada)
//   avenida    S V V P V V S  (canteiro central verde)
// Cruzamento: as seções se cruzam, esquinas S e fileira X nas bocas.
import { Rng } from '../core/rng';
import { CONFIG } from '../config';
import {
  CITY_SCHEMA_VERSION, CELL_LEGEND,
  type ChunkData, type CityManifest, type PoiData,
} from './cityTypes';
import { StreetNetwork } from './street';
import { ORLA } from '../../tools/patterns/orla';
import { CENTRO } from '../../tools/patterns/centro';

export const PATTERNS: Record<string, typeof ORLA> = { orla: ORLA, centro: CENTRO };
const N = CONFIG.cityCells, CS = CONFIG.cellSize, CH = CONFIG.chunkCells;
export const cellToWorld = (c: number) => (c - N / 2 + 0.5) * CS;

const STREET_SECTION = ['S', 'V', 'V', 'S'];
const AVENUE_SECTION = ['S', 'V', 'V', 'P', 'V', 'V', 'S'];
const AVENUE_WIDE_SECTION = ['S', 'V', 'V', 'V', 'P', 'V', 'V', 'V', 'S']; // 3 faixas por sentido
const BEACH_AVENUE_SECTION = ['S', 'S', 'V', 'V', 'P', 'V', 'V', 'S']; // calçadão largo

// Ruas em níveis (etapa 1): as posições continuam na grade de pitch
// (alinhadas aos chunks), mas cada linha pode ser avenida, rua comum
// ou omitida. Linha omitida junta dois quarteirões (superquadra 1x2,
// 2x2, 3x3). Linha comum que termina numa avenida vira T.
// Etapa 2 (sorteada pela seed): avenida mais larga (3 faixas por
// sentido), avenida em S (curva suave que volta ao eixo), ruas em V
// (duas diagonais abrindo de um cruzamento) e rotatórias.
interface RoadLine {
  start: number; kind: 'avenue' | 'street';
  wide?: boolean; // avenida com 3 faixas por sentido (seção 9)
  curve?: { amp: number; from: number; len: number }; // deslocamento lateral suave
}
const lineWidth = (k: RoadLine['kind'], wide = false) =>
  k === 'avenue' ? (wide ? AVENUE_WIDE_SECTION.length : AVENUE_SECTION.length) : STREET_SECTION.length;
const blockRanges = (roads: RoadLine[], lo: number): [number, number][] => {
  const out: [number, number][] = [];
  let cur = lo;
  for (const r of roads) {
    if (r.start > cur) out.push([cur, r.start]);
    cur = Math.max(cur, r.start + lineWidth(r.kind, r.wide));
  }
  if (cur < N) out.push([cur, N]);
  return out;
};
// Perfil do S: senoide de um período (0 -> +amp -> 0 -> -amp -> 0) ao
// longo de `len` células, arredondada para célula. Inclinação máxima
// ~amp*2*PI/len: com amp 5 e len 192 é 0,16 célula/célula, que o
// carro acompanha com o alinhamento de faixa.
const curveShift = (curve: RoadLine['curve'], along: number): number => {
  if (!curve) return 0;
  const t = (along - curve.from) / curve.len;
  if (t <= 0 || t >= 1) return 0;
  return Math.round(curve.amp * Math.sin(2 * Math.PI * t));
};

// Ruído de valor suave (2 oitavas) preso só à seed da cidade: a costa
// ondula em enseadas de ~50 células (200 m) e nunca fica reta.
function coastNoise(seedText: string): (x: number) => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i++) h = Math.imul(h ^ seedText.charCodeAt(i), 16777619);
  const seed = h >>> 0;
  const lat = (i: number) => {
    let v = Math.imul(i ^ seed, 0x27d4eb2d) >>> 0;
    v = Math.imul(v ^ (v >>> 15), 0x85ebca6b) >>> 0;
    v = (v ^ (v >>> 13)) >>> 0;
    return (v / 4294967296) * 2 - 1;
  };
  const smooth = (scale: number, x: number) => {
    const p = x / scale, i = Math.floor(p), t = p - i;
    const s = t * t * (3 - 2 * t);
    return lat(i) * (1 - s) + lat(i + 1) * s;
  };
  return (x: number) => Math.max(-1, Math.min(1, smooth(52, x) * 0.75 + smooth(19, x + 7) * 0.35));
}

export function generateCity(patternId: string, seed: string): { manifest: CityManifest; chunks: ChunkData[] } {
  const pat = PATTERNS[patternId] || ORLA;
  const rng = new Rng(patternId + ':' + seed);
  const cells: string[] = new Array(N * N).fill('C');
  const idx = (x: number, z: number) => z * N + x;
  const pois: PoiData[] = [];
  const pitch = pat.pitch;

  // Costa orgânica da Orla: mar -> areia (10 a 22 células de largura)
  // -> calçadão/avenida beira-mar, que continua reta para o trânsito.
  if (patternId === 'orla') {
    const noise = coastNoise(seed);
    for (let x = 0; x < N; x++) {
      const shore = Math.round(48 + noise(x) * 6); // 42..54
      for (let z = 0; z < N; z++) {
        if (z < shore) cells[idx(x, z)] = 'M';
        else if (z < 64) cells[idx(x, z)] = 'A';
      }
    }
  }

  // Seções de rua verticais/horizontais pintadas em camadas e
  // resolvidas no cruzamento (esquina S, boca X, miolo V).
  const vType: (string | null)[] = new Array(N * N).fill(null);
  const hType: (string | null)[] = new Array(N * N).fill(null);
  const paintVertical = (startX: number, section: string[], z0: number, z1: number) => {
    section.forEach((type, i) => {
      const x = startX + i;
      if (x < 0 || x >= N) return;
      for (let z = Math.max(0, z0); z <= Math.min(N - 1, z1); z++) vType[idx(x, z)] = type;
    });
  };
  const paintHorizontal = (startZ: number, section: string[], x0: number, x1: number) => {
    section.forEach((type, i) => {
      const z = startZ + i;
      if (z < 0 || z >= N) return;
      for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) hType[idx(x, z)] = type;
    });
  };

    // Escolhe cada linha da grade: avenida a cada `avenueEvery`
  // quarteirões; rua comum pode ser omitida (skipChance) para juntar
  // quarteirões. Linhas `keep` nunca são omitidas. Avenidas podem ser
  // largas (wideChance) ou em S (curveChance), sorteio pela seed.
  const makeLines = (lo: number, avenueEvery: number, skipChance: number,
    keep: (k: number) => boolean,
    opts: { wideChance?: number; curveChance?: number } = {}): RoadLine[] => {
    const roads: RoadLine[] = [];
    let curved = false;
    for (let k = 0; ; k++) {
      const start = pitch - 4 + k * pitch;
      if (start >= N) break;
      if (start < lo) continue;
      if (avenueEvery > 0 && k % avenueEvery === 0) {
        // k=0 fica sempre avenida padrão (seção 5): referência de
        // largura e de seção S V V P V V S na cidade.
        const wide = k > 0 && rng.chance(opts.wideChance ?? 0);
        const road: RoadLine = { start, kind: 'avenue', wide };
        // No máximo uma avenida em S por eixo: o cruzamento de duas
        // avenidas em S fica desalinhado e prende carro.
        if (!curved && k > 0 && rng.chance(opts.curveChance ?? 0)) {
          const len = 200;
          road.curve = { amp: rng.chance(0.5) ? 5 : -5, from: rng.int(0, N - len), len };
          curved = true;
        }
        roads.push(road);
      }
      else if (keep(k)) roads.push({ start, kind: 'street' });
      else if (!rng.chance(skipChance)) roads.push({ start, kind: 'street' });
    }
    return roads;
  };
  const wideChance = patternId === 'centro' ? 0.55 : 0;
  const curveChance = patternId === 'centro' ? 0.6 : 0;
  const curveAxis = patternId === 'centro' ? (rng.chance(0.5) ? 'v' : 'h') : 'h';
  // Retângulos fixos dos POIs (em células): rotatórias, ruas em V e a
  // avenida nova da Orla não podem cair em cima deles.
  const poiRects: [number, number, number, number][] = patternId === 'orla'
    ? [[164, 72, 20, 8], [68, 100, 16, 16], [224, 72, 20, 12], [196, 164, 24, 24]]
    : [[168, 168, 16, 16], [52, 52, 16, 16], [264, 264, 20, 16], [264, 72, 24, 20], [96, 288, 16, 12]];

  const skipChance = pat.streetSkip;
  // Orla: beira-mar é avenida certa; as ruas verticais nascem nela (T)
  // e a rua do píer (k=5) fica sempre. Uma rua horizontal sorteada
  // (longe de POIs e da praia) vira avenida larga e/ou em S.
  // Centro: avenidas k%4 e as ruas em k%4==3 (alinhadas às bordas de
  // chunk) nunca são omitidas; avenidas podem ser largas ou em S.
  const vRoads = patternId === 'orla'
    ? makeLines(0, 0, skipChance, k => k === 5)
    : makeLines(0, 4, skipChance, k => k % 4 === 3,
      { wideChance, curveChance: curveAxis === 'v' ? curveChance : 0 });
  let hRoads: RoadLine[];
  if (patternId === 'orla') {
    const rest = makeLines(72, 0, skipChance, () => false);
    const cand = rest.filter(r => r.start >= 136 &&
      !poiRects.some(([, pz, , pd]) => r.start - 5 < pz + pd && r.start + 14 > pz));
    if (cand.length) {
      const pick = rng.pick(cand);
      const idxR = rest.indexOf(pick);
      rest[idxR] = {
        ...pick, kind: 'avenue',
        wide: rng.chance(0.6),
        curve: rng.chance(0.5) ? { amp: rng.chance(0.5) ? 4 : -4, from: rng.int(0, N - 200), len: 200 } : undefined,
      };
    }
    hRoads = [{ start: 64, kind: 'avenue' as const }, ...rest];
  } else {
    hRoads = makeLines(0, 4, skipChance, k => k % 4 === 3,
      { wideChance, curveChance: curveAxis === 'h' ? curveChance : 0 });
  }
  const blocksX = blockRanges(vRoads, 0);
  const blocksZ = blockRanges(hRoads, patternId === 'orla' ? 72 : 0);

  // Curva da avenida em S, congelada na faixa das ruas transversais:
  // dentro de uma rua que cruza, o deslocamento é constante, então o
  // cruzamento e as zebras ficam alinhados; o desvio acontece nos
  // quarteirões.
  const curveArrays = new Map<RoadLine, number[]>();
  const freezeFor = (r: RoadLine, cross: RoadLine[], ownStart: number): ((along: number) => number) => {
    const curve = r.curve;
    const arr = new Array<number>(N).fill(0);
    if (curve) {
      for (let i = 0; i < N; i++) arr[i] = curveShift(curve, i);
      // Congela o deslocamento na faixa de cada rua transversal (com
      // ponto fixo quando a transversal também é curva): o cruzamento
      // e as zebras ficam alinhados; o degrau só acontece no bloco.
      for (const c of cross) {
        const w = lineWidth(c.kind, c.wide);
        let shOwn = curveShift(curve, c.start);
        let shCross = 0;
        if (c.curve) {
          shCross = curveShift(c.curve, ownStart);
          for (let it = 0; it < 4; it++) {
            shOwn = curveShift(curve, c.start + shCross);
            shCross = curveShift(c.curve, ownStart + shOwn);
          }
        }
        const off = Math.max(0, Math.min(N - 1, c.start + shCross));
        const s = curveShift(curve, off);
        for (let i = Math.max(0, off); i < Math.min(N, off + w); i++) arr[i] = s;
      }
    }
    curveArrays.set(r, arr);
    return (i: number) => arr[Math.max(0, Math.min(N - 1, i))];
  };
  const paintLine = (r: RoadLine, vertical: boolean) => {
    const isBeach = !vertical && r.start === 64;
    const section = isBeach ? BEACH_AVENUE_SECTION
      : r.kind === 'avenue' ? (r.wide ? AVENUE_WIDE_SECTION : AVENUE_SECTION) : STREET_SECTION;
    if (vertical) {
      const sh = freezeFor(r, hRoads, r.start);
      for (let z = patternId === 'orla' ? 71 : 0; z < N; z++) {
        const startX = r.start + sh(z);
        section.forEach((type, i) => {
          const x = startX + i;
          if (x >= 0 && x < N) vType[idx(x, z)] = type;
        });
      }
    } else {
      const sh = freezeFor(r, vRoads, r.start);
      for (let x = 0; x < N; x++) {
        const startZ = r.start + sh(x);
        section.forEach((type, i) => {
          const z = startZ + i;
          if (z >= 0 && z < N) hType[idx(x, z)] = type;
        });
      }
    }
  };
  if (patternId === 'orla') {
    // Avenida beira-mar com calçadão; ruas verticais nascem nela (T) e
    // ruas horizontais só ao sul dela.
    for (const r of hRoads) paintLine(r, false);
    for (const r of vRoads) paintLine(r, true);
  } else {
    for (const r of vRoads) paintLine(r, true);
    for (const r of hRoads) paintLine(r, false);
  }

  const resolve = (v: string | null, h: string | null): string | null => {
    if (!v) return h;
    if (!h) return v;
    if (v === 'V' && h === 'V') return 'V';
    if (v === 'S' && h === 'S') return 'S';
    if ((v === 'V' && h === 'S') || (v === 'S' && h === 'V')) return 'X';
    if (v === 'P' && h === 'P') return 'P'; // ilha central do cruzamento de avenidas
    if (v === 'P' || h === 'P') {
      const other = v === 'P' ? h : v;
      return other === 'V' ? 'V' : 'X'; // canteiro interrompido / refúgio da zebra
    }
    return v;
  };
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const type = resolve(vType[idx(x, z)], hType[idx(x, z)]);
    if (type) cells[idx(x, z)] = type;
  }

  // Pontes de calçada nos degraus da avenida em S: de uma linha para a
  // outra a calçada anda 1 célula; uma célula S na quina mantém a
  // calçada contínua (senão o degrau quebra a calçada em pedaços).
  const sectionLen = (r: RoadLine, vertical: boolean) => {
    if (!vertical && r.start === 64) return BEACH_AVENUE_SECTION.length;
    if (r.kind === 'avenue') return (r.wide ? AVENUE_WIDE_SECTION : AVENUE_SECTION).length;
    return STREET_SECTION.length;
  };
  for (const r of [...vRoads, ...hRoads]) {
    const arr = curveArrays.get(r);
    if (!arr || !r.curve) continue;
    const vertical = vRoads.includes(r);
    const W = sectionLen(r, vertical);
    const from = vertical ? (patternId === 'orla' ? 71 : 0) : 0;
    const setS = (along: number, lat: number) => {
      const x = vertical ? lat : along, z = vertical ? along : lat;
      if (x < 0 || z < 0 || x >= N || z >= N) return;
      if (cells[idx(x, z)] === 'C') cells[idx(x, z)] = 'S';
    };
    for (let i = from + 1; i < N; i++) {
      const s0 = arr[i - 1], s1 = arr[i];
      const ds = s1 - s0;
      if (ds !== 1 && ds !== -1) continue;
      if (ds === 1) {
        setS(i, r.start + s0);
        setS(i - 1, r.start + s1 + W - 1);
      } else {
        setS(i - 1, r.start + s0 - 1);
        setS(i, r.start + s1 + W - 1);
      }
    }
  }

  // ---------- rotatórias e ruas em V (sorteadas pela seed) ----------
  const inPoi = (cx: number, cz: number, pad = 2) =>
    poiRects.some(([px, pz, pw, pd]) =>
      cx >= px - pad && cx < px + pw + pad && cz >= pz - pad && cz < pz + pd + pad);

  // Rotatória: anel de pista V de 2 células em volta de uma ilha
  // central P/S (8x8), com aro de calçada S por fora. O anel é um
  // quadrado de 12x12 centrado no cruzamento de duas ruas comuns. As
  // 4 bocas são interseções 2x2 com as ruas: o carro entra, contorna
  // as esquinas e sai numa boca pelas regras de virada existentes.
  const rbRects: [number, number, number, number][] = [];
  const rbCenters: [number, number][] = [];
  const diagLines: [number, number, number, number][] = [];
  const paintRoundabout = (vx: number, hz: number) => {
    for (let z = hz - 5; z <= hz + 6; z++) for (let x = vx - 5; x <= vx + 6; x++) {
      if (x < 0 || z < 0 || x >= N || z >= N) continue;
      const i = idx(x, z);
      const border = x < vx - 3 || x > vx + 4 || z < hz - 3 || z > hz + 4;
      if (border) cells[i] = 'V';
      else {
        const d = Math.hypot(x + 0.5 - (vx + 1), z + 0.5 - (hz + 1));
        cells[i] = d <= 3.6 ? 'P' : 'S';
      }
    }
    for (let z = hz - 6; z <= hz + 7; z++) for (let x = vx - 6; x <= vx + 7; x++) {
      if (x < 0 || z < 0 || x >= N || z >= N) continue;
      if (x >= vx - 5 && x <= vx + 6 && z >= hz - 5 && z <= hz + 6) continue;
      const i = idx(x, z);
      if ('VXMAI'.includes(cells[i])) continue; // pista que chega, mar, areia, píer
      cells[i] = 'S';
    }
    rbRects.push([vx - 6, hz - 6, 14, 14]);
    rbCenters.push([vx + 1, hz + 1]);
  };
  const rbCands: { vx: number; hz: number }[] = [];
  for (const v of vRoads) for (const h of hRoads) {
    if (v.kind !== 'street' || h.kind !== 'street') continue;
    const vx = v.start + 1, hz = h.start + 1;
    if (vx - 6 < 2 || hz - 6 < 2 || vx + 7 > N - 3 || hz + 7 > N - 3) continue;
    if (patternId === 'orla' && hz < 95) continue; // longe da beira-mar e do píer
    const rect: [number, number, number, number] = [vx - 7, hz - 7, 16, 16];
    if (poiRects.some(([px, pz, pw, pd]) =>
      rect[0] < px + pw + 2 && rect[0] + rect[2] > px - 2 &&
      rect[1] < pz + pd + 2 && rect[1] + rect[3] > pz - 2)) continue;
    rbCands.push({ vx, hz });
  }
  const rbCount = Math.min(rng.int(1, 2), rbCands.length);
  for (let i = 0; i < rbCount; i++) {
    const free = rbCands.filter(p => !rbRects.some(([rx, rz, rw, rh]) =>
      Math.abs((rx + rw / 2) - (p.vx + 1)) < 44 && Math.abs((rz + rh / 2) - (p.hz + 1)) < 44));
    if (!free.length) break;
    const pick = rng.pick(free);
    paintRoundabout(pick.vx, pick.hz);
    rbCands.splice(rbCands.indexOf(pick), 1);
  }

  // Rua em V: duas retas diagonais que abrem em V a partir do centro
  // de um cruzamento. Pista V de ~2,3 células (9 m) e calçada S em
  // volta; a calçada cobre o contorno, então V nunca encosta em C/E.
  const paintRoadSegment = (x0: number, z0: number, x1: number, z1: number) => {
    const dx = x1 - x0, dz = z1 - z0, len2 = dx * dx + dz * dz;
    if (len2 < 1) return;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1) - 3));
    const maxX = Math.min(N - 1, Math.ceil(Math.max(x0, x1) + 3));
    const minZ = Math.max(0, Math.floor(Math.min(z0, z1) - 3));
    const maxZ = Math.min(N - 1, Math.ceil(Math.max(z0, z1) + 3));
    const marks: [number, number, boolean][] = [];
    for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5 - x0, pz = z + 0.5 - z0;
      const t = Math.max(0, Math.min(1, (px * dx + pz * dz) / len2));
      const d = Math.hypot(px - dx * t, pz - dz * t);
      if (d <= 2.4) marks.push([x, z, d <= 1.15]);
    }
    for (const [x, z, isRoad] of marks) {
      if (isRoad) continue;
      const i = idx(x, z);
      if ('CPSE'.includes(cells[i])) cells[i] = 'S';
    }
    for (const [x, z, isRoad] of marks) {
      if (!isRoad) continue;
      const i = idx(x, z);
      if ('CPSE'.includes(cells[i])) cells[i] = 'V';
    }
  };
  // Primeira célula V de uma rua a partir de uma borda, andando na
  // direção da rua; exige que a pista continue depois (não é beco).
  const roadFirstV = (x: number, z: number, dx: number, dz: number): [number, number] | null => {
    for (let k = 0; k < 14; k++) {
      const cx = x + dx * k, cz = z + dz * k;
      if (cx < 0 || cz < 0 || cx >= N || cz >= N) return null;
      const c = cells[idx(cx, cz)];
      if (c === 'M') return null;
      if (c === 'V') {
        const nx = cx + dx, nz = cz + dz;
        const n = nx >= 0 && nz >= 0 && nx < N && nz < N ? cells[idx(nx, nz)] : '';
        if (n === 'V' || n === 'P') return [cx, cz];
        return null;
      }
    }
    return null;
  };
  const addV = (): boolean => {
    const bx = blocksX.filter(([a, b]) => b - a >= 20);
    const bz = blocksZ.filter(([a, b]) => b - a >= 20);
    if (!bx.length || !bz.length) return false;
    for (let attempt = 0; attempt < 40; attempt++) {
      const [x0b, x1b] = rng.pick(bx), [z0b, z1b] = rng.pick(bz);
      if (poiRects.some(([px, pz, pw, pd]) =>
        x0b < px + pw + 3 && x1b > px - 3 && z0b < pz + pd + 3 && z1b > pz - 3)) continue;
      if (rbRects.some(([rx, rz, rw, rh]) =>
        x0b < rx + rw + 3 && x1b > rx - 3 && z0b < rz + rh + 3 && z1b > rz - 3)) continue;
      if (patternId === 'orla' && z0b < 84) continue;
      const side = rng.pick(['north', 'south', 'west', 'east'] as const);
      const alongX = side === 'north' || side === 'south'; // base ao longo de x
      const lo = (alongX ? x0b : z0b) + 4, hi = (alongX ? x1b : z1b) - 5;
      if (hi - lo < 5) continue;
      const span = hi - lo;
      const sep = Math.max(5, rng.range(0.45, 0.8) * span);
      const mid = rng.range(lo + sep / 2, lo + span - sep / 2);
      // Perna perto de 45 graus: perna quase paralela a um eixo vira
      // "rua comprida" na grid (corrida >= 6) e confunde carro/zebra.
      const depth0 = alongX ? z1b - z0b : x1b - x0b;
      const ratio = (sep / 2) / Math.max(1, 0.55 * depth0);
      if (ratio < 0.55 || ratio > 1.8) continue;
      const dirX = side === 'west' ? -1 : side === 'east' ? 1 : 0;
      const dirZ = side === 'north' ? 1 : side === 'south' ? -1 : 0;
      const land = (t: number): [number, number] | null => {
        const cs = Math.round(t);
        return alongX
          ? roadFirstV(cs, side === 'north' ? z1b : z0b - 1, 0, dirZ)
          : roadFirstV(side === 'west' ? x0b - 1 : x1b, cs, dirX, 0);
      };
      const a = land(mid - sep / 2), b = land(mid + sep / 2);
      if (!a || !b || (a[0] === b[0] && a[1] === b[1])) continue;
      // Ápice dentro do bloco, mais raso: perna ~45 graus.
      const depth = alongX ? z1b - z0b : x1b - x0b;
      const prof = Math.min(40, rng.range(0.3, 0.6) * depth);
      if ((sep / 2) / Math.max(1, prof) < 0.55 || (sep / 2) / Math.max(1, prof) > 1.8) continue;
      let ax: number, az: number;
      if (alongX) {
        ax = Math.max(x0b + 3, Math.min(x1b - 4, Math.round(mid)));
        az = side === 'north' ? Math.round(z1b - prof) : Math.round(z0b + prof);
      } else {
        az = Math.max(z0b + 3, Math.min(z1b - 4, Math.round(mid)));
        ax = side === 'west' ? Math.round(x0b + prof) : Math.round(x1b - prof);
      }
      if (ax < x0b + 2 || ax > x1b - 3 || az < z0b + 2 || az > z1b - 3) continue;
      const apex: [number, number] = [ax + 0.5, az + 0.5];
      const ends: [number, number][] = [[a[0] + 0.5, a[1] + 0.5], [b[0] + 0.5, b[1] + 0.5]];
      let ok = true;
      for (const [ex, ez] of ends) {
        for (let t = 0; t <= 1 && ok; t += 1 / 10) {
          const x = apex[0] + (ex - apex[0]) * t, z = apex[1] + (ez - apex[1]) * t;
          if (inPoi(Math.floor(x), Math.floor(z), 2)) { ok = false; break; }
          if (patternId === 'orla' && z < 80) { ok = false; break; }
          for (const [rx, rz, rw, rh] of rbRects)
            if (x >= rx - 1 && x < rx + rw + 1 && z >= rz - 1 && z < rz + rh + 1) { ok = false; break; }
          if (!ok) break;
        }
        if (!ok) break;
      }
      if (!ok) continue;
      for (const [ex, ez] of ends) {
        paintRoadSegment(apex[0], apex[1], ex, ez);
        diagLines.push([apex[0], apex[1], ex, ez]);
      }
      return true;
    }
    return false;
  };
  const vCount = rng.int(1, 2);
  for (let i = 0; i < vCount; i++) addV();

  // Nenhum V encostado em C/E (a calçada diagonal cobre o contorno).
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    if (cells[idx(x, z)] !== 'V') continue;
    for (const [dx2, dz2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx2, nz = z + dz2;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      if ('CE'.includes(cells[idx(nx, nz)])) cells[idx(nx, nz)] = 'S';
    }
  }

  // T da Orla: boca da rua vertical na avenida beira-mar — zebra
  // atravessando a avenida alinhada com as calçadas da rua e zebra
  // atravessando a rua alinhada com a calçada sul da avenida.
  if (patternId === 'orla') {
    // Boca T das ruas verticais na avenida beira-mar.
    for (const r of vRoads) {
      if (r.kind !== 'street') continue;
      const start = r.start;
      for (const x of [start, start + 3])
        for (let z = 66; z <= 70; z++) cells[idx(x, z)] = 'X';
      for (const x of [start + 1, start + 2]) {
        for (let z = 66; z <= 70; z++) cells[idx(x, z)] = 'V';
        cells[idx(x, 71)] = 'X';
      }
    }
    // Acesso à praia no meio do quarteirão, entre os T.
    for (let x = 14; x < N; x += pitch) {
      if (Math.abs(x - 190) < 6) continue; // píer já tem o T dele
      for (let z = 66; z <= 70; z++) cells[idx(x, z)] = 'X';
    }
  }

  // Pontos de interesse sobre os quarteirões (nunca sobre a rua).
  // O retângulo pedido é encaixado dentro do quarteirão real: com
  // quarteirões de tamanhos diferentes, o POI não pode cair na rua.
  const clampToBlock = (blocks: [number, number][], c: number, len: number): [number, number] | null => {
    const blk = blocks.find(([a, b]) => c >= a && c < b);
    if (!blk) return null;
    const a = Math.max(c, blk[0]), b = Math.min(c + len, blk[1]);
    return b - a >= 6 ? [a, b] : null;
  };
  const stamp = (cx: number, cz: number, w: number, d: number, ch: string, poi?: PoiData) => {
    const bx = clampToBlock(blocksX, cx, w), bz = clampToBlock(blocksZ, cz, d);
    if (!bx || !bz) return;
    for (let z = bz[0]; z < bz[1]; z++) for (let x = bx[0]; x < bx[1]; x++)
      if (cells[idx(x, z)] === 'C') cells[idx(x, z)] = ch;
    if (poi) pois.push({ ...poi, x: cellToWorld((bx[0] + bx[1]) / 2), z: cellToWorld((bz[0] + bz[1]) / 2) });
  };
  const stampPark = (cx: number, cz: number, w: number, d: number, poi: PoiData) => {
    const bx = clampToBlock(blocksX, cx, w), bz = clampToBlock(blocksZ, cz, d);
    if (!bx || !bz) return;
    stamp(bx[0], bz[0], bx[1] - bx[0], bz[1] - bz[0], 'P', poi);
    // Caminho de calçada em cruz pelo parque.
    const midX = Math.floor((bx[0] + bx[1]) / 2), midZ = Math.floor((bz[0] + bz[1]) / 2);
    for (let x = bx[0]; x < bx[1]; x++) if (cells[idx(x, midZ)] === 'P') cells[idx(x, midZ)] = 'S';
    for (let z = bz[0]; z < bz[1]; z++) if (cells[idx(midX, z)] === 'P') cells[idx(midX, z)] = 'S';
    // Estende o caminho em cruz até a calçada da rua nas bordas do
    // quarteirão: o parque sempre encosta na calçada, mesmo quando o
    // quarteirão é maior que o retângulo do POI.
    const blkX = blocksX.find(([a, b]) => midX >= a && midX < b);
    const blkZ = blocksZ.find(([a, b]) => midZ >= a && midZ < b);
    if (blkX) for (let x = blkX[0]; x < blkX[1]; x++)
      if (cells[idx(x, midZ)] === 'C') cells[idx(x, midZ)] = 'S';
    if (blkZ) for (let z = blkZ[0]; z < blkZ[1]; z++)
      if (cells[idx(midX, z)] === 'C') cells[idx(midX, z)] = 'S';
  };
  if (patternId === 'orla') {
    // Píer: deck I sobre mar e areia, ponta alargada, ligando no calçadão.
    for (let z = 20; z < 64; z++) for (let x = 189; x <= 191; x++) cells[idx(x, z)] = 'I';
    for (let z = 16; z < 24; z++) for (let x = 188; x <= 192; x++) cells[idx(x, z)] = 'I';
    pois.push({ kind: 'pier', name: 'Píer', x: cellToWorld(190), z: cellToWorld(22) });
    stamp(164, 72, 20, 8, 'E', { kind: 'mercado', name: 'Mercado de peixe', x: cellToWorld(174), z: cellToWorld(76) });
    stampPark(68, 100, 16, 16, { kind: 'praca', name: 'Praça do bairro', x: cellToWorld(76), z: cellToWorld(108) });
    stamp(224, 72, 20, 12, 'E', { kind: 'feira', name: 'Feirinha da orla', x: cellToWorld(234), z: cellToWorld(78) });
    stampPark(196, 164, 24, 24, { kind: 'parque', name: 'Parque', x: cellToWorld(208), z: cellToWorld(176) });
  } else {
    stamp(168, 168, 16, 16, 'E', { kind: 'praca-alimentacao', name: 'Praça de alimentação', x: cellToWorld(176), z: cellToWorld(176) });
    stampPark(52, 52, 16, 16, { kind: 'praca', name: 'Praça central', x: cellToWorld(60), z: cellToWorld(60) });
    stamp(264, 264, 20, 16, 'E', { kind: 'mercado', name: 'Mercadão', x: cellToWorld(274), z: cellToWorld(272) });
    stampPark(264, 72, 24, 20, { kind: 'parque', name: 'Parque do centro', x: cellToWorld(276), z: cellToWorld(82) });
    stamp(96, 288, 16, 12, 'E', { kind: 'feira', name: 'Feira livre', x: cellToWorld(104), z: cellToWorld(294) });
  }

  // Pocket parks em lotes encostados na calçada (acesso garantido).
  for (let lz = 0; lz < N; lz += 6) for (let lx = 0; lx < N; lx += 6) {
    if (!rng.chance(pat.parkChance)) continue;
    let allC = true, touchesSidewalk = false;
    for (let z = lz; z < Math.min(N, lz + 6) && allC; z++)
      for (let x = lx; x < Math.min(N, lx + 6); x++) {
        if (cells[idx(x, z)] !== 'C') { allC = false; break; }
        const isSidewalk = (nx: number, nz: number) =>
          nx >= 0 && nz >= 0 && nx < N && nz < N && cells[idx(nx, nz)] === 'S';
        if (isSidewalk(x - 1, z) || isSidewalk(x + 1, z) ||
            isSidewalk(x, z - 1) || isSidewalk(x, z + 1))
          touchesSidewalk = true;
      }
    if (!allC || !touchesSidewalk) continue;
    for (let z = lz; z < Math.min(N, lz + 6); z++)
      for (let x = lx; x < Math.min(N, lx + 6); x++) cells[idx(x, z)] = 'P';
  }

  // Faixa de meio de quarteirão em frente a parque/especial: converte
  // o par V em X alinhado com as calçadas, longe do cruzamento.
  const charAt = (x: number, z: number) =>
    x < 0 || z < 0 || x >= N || z >= N ? '' : cells[idx(x, z)];
  const placedCrossings: { axis: string; line: number; along: number }[] = [];
  const crossingTooClose = (axis: string, line: number, along: number) =>
    placedCrossings.some(p => p.axis === axis && p.line === line && Math.abs(p.along - along) < 12);
  const nearExistingCrosswalk = (x: number, z: number) => {
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++)
      if (charAt(x + dx, z + dz) === 'X') return true;
    return false;
  };
  for (let z = 2; z < N - 2; z++) for (let x = 2; x < N - 2; x++) {
    // Rotatória e ruas em V não recebem zebra de meio de quarteirão.
    if (rbRects.some(([rx, rz, rw, rh]) => x >= rx && x < rx + rw && z >= rz && z < rz + rh)) continue;
    // Rua vertical: S V V S em x-1..x+2, destino além da calçada.
    if (charAt(x, z) === 'V' && charAt(x + 1, z) === 'V' &&
        charAt(x - 1, z) === 'S' && charAt(x + 2, z) === 'S' &&
        ('PE'.includes(charAt(x - 2, z)) || 'PE'.includes(charAt(x + 3, z))) &&
        charAt(x, z - 3) === 'V' && charAt(x, z + 3) === 'V' &&
        !nearExistingCrosswalk(x, z) &&
        rng.chance(0.5) && !crossingTooClose('z', x, z)) {
      cells[idx(x, z)] = 'X'; cells[idx(x + 1, z)] = 'X';
      placedCrossings.push({ axis: 'z', line: x, along: z });
    }
    // Rua horizontal: S V V S em z-1..z+2.
    if (charAt(x, z) === 'V' && charAt(x, z + 1) === 'V' &&
        charAt(x, z - 1) === 'S' && charAt(x, z + 2) === 'S' &&
        ('PE'.includes(charAt(x, z - 2)) || 'PE'.includes(charAt(x, z + 3))) &&
        charAt(x - 3, z) === 'V' && charAt(x + 3, z) === 'V' &&
        !nearExistingCrosswalk(x, z) &&
        rng.chance(0.5) && !crossingTooClose('x', z, x)) {
      cells[idx(x, z)] = 'X'; cells[idx(x, z + 1)] = 'X';
      placedCrossings.push({ axis: 'x', line: z, along: x });
    }
  }

  const grid = cells.join('');
  const net = new StreetNetwork(grid, patternId, false);

  // ---------- prédios em lotes de células C ----------
  interface PlacedBuilding { x: number; z: number; w: number; d: number; h: number; type: string; palette: number; roof: string; }
  const buildings: PlacedBuilding[] = [];
  const perches: { x: number; z: number; y: number }[] = [];
  const heightAt = (x: number, z: number) => {
    let base: number;
    if (patternId === 'orla') base = Math.max(9, 62 - Math.max(0, z - 72) * 0.22);
    else { const d = Math.hypot(x - N / 2, z - N / 2); base = Math.max(14, 78 - d * 0.27); }
    return Math.round(base * rng.range(0.55, 1.25));
  };
  for (let lz = 0; lz < N; lz += 6) for (let lx = 0; lx < N; lx += 6) {
    if (!rng.chance(pat.buildingChance)) continue;
    const w = rng.int(3, 5), d = rng.int(3, 5);
    const bx = lx + rng.int(0, 6 - w), bz = lz + rng.int(0, 6 - d);
    // Prédio inteiro dentro de um chunk (streaming/colisão simples).
    if (Math.floor(bx / CH) !== Math.floor((bx + w - 1) / CH) ||
        Math.floor(bz / CH) !== Math.floor((bz + d - 1) / CH)) continue;
    let allC = true;
    for (let z = bz; z < bz + d && allC; z++)
      for (let x = bx; x < bx + w; x++)
        if (cells[idx(x, z)] !== 'C') { allC = false; break; }
    if (!allC) continue;
    const h = heightAt(bx + w / 2, bz + d / 2);
    buildings.push({
      x: bx, z: bz, w, d, h,
      type: h > 45 ? 'torre' : h > 22 ? 'residencial' : 'baixo',
      palette: rng.int(0, pat.palette.length - 1),
      roof: rng.pick(['caixa-dagua', 'laje', 'laje', 'antena']),
    });
    if (rng.chance(0.3)) perches.push({ x: bx + w / 2, z: bz + d / 2, y: h });
  }

  // ---------- props e comida por tipo de célula ----------
  interface PlacedProp { kind: string; gx: number; gz: number; seed: number; }
  interface PlacedFood { kind: string; gx: number; gz: number; y: number; }
  const props: PlacedProp[] = [];
  const foods: PlacedFood[] = [];
  const prop = (kind: string, gx: number, gz: number, seed = rng.int(0, 999)) =>
    props.push({ kind, gx, gz, seed });
  const food = (kind: string, gx: number, gz: number, y = 0.4) =>
    foods.push({ kind, gx, gz, y });

  for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
    const char = cells[idx(cx, cz)];
    const n = charAt(cx, cz - 1), s = charAt(cx, cz + 1);
    const w = charAt(cx - 1, cz), e = charAt(cx + 1, cz);
    const nearX = n === 'X' || s === 'X' || w === 'X' || e === 'X';
    const gx = cx + 0.5, gz = cz + 0.5; // centro da célula (unidades de célula)
    if (char === 'S') {
      const curbDirs: [number, number][] = [];
      if (e === 'V') curbDirs.push([1, 0]);
      if (w === 'V') curbDirs.push([-1, 0]);
      if (s === 'V') curbDirs.push([0, 1]);
      if (n === 'V') curbDirs.push([0, -1]);
      const promenade = net.isPromenadeCell(cx, cz);
      if (promenade && n === 'A') {
        // Fileira do calçadão: barracas alinhadas e palmeiras.
        if (net.isStallCell(cx, cz)) prop('barraca', gx, gz, 0);
        else if (cx % 4 === 0) prop('palmeira', gx, gz + 0.1);
      } else if (curbDirs.length === 1 && !nearX) {
        const [dx, dz] = curbDirs[0];
        const along = dx !== 0 ? cz : cx;
        // Árvore de rua na gola junto ao lote, espaçamento regular.
        if (along % 4 === 0 && !promenade)
          prop('arvore', gx - dx * 0.3, gz - dz * 0.3);
        // Poste junto ao meio-fio.
        if (along % 6 === 3)
          prop('poste', gx + dx * 0.36, gz + dz * 0.36);
        // Banco/lixeira perto de parque, praça ou calçadão.
        const nearPlace = 'PEA'.includes(n) || 'PEA'.includes(s) ||
          'PEA'.includes(w) || 'PEA'.includes(e) || promenade;
        if (nearPlace && along % 8 === 4)
          prop('banco', gx - dx * 0.28, gz - dz * 0.28,
            dx === 1 ? 1 : dx === -1 ? 3 : dz === 1 ? 0 : 2);
        if (nearPlace && along % 8 === 6)
          prop('lixeira', gx - dx * 0.34, gz - dz * 0.34);
        if (along % 8 === 2 && rng.chance(0.12))
          food(rng.pick(pat.foods), gx - dx * 0.2, gz - dz * 0.2);
      }
    } else if (char === 'P') {
      if (net.isMedianCell(cx, cz)) {
        // Palmeira no canteiro, longe de zebra/cruzamento.
        const verticalMedian = 'VX'.includes(w) && 'VX'.includes(e);
        const along = verticalMedian ? cz : cx;
        if (along % 4 === 0 && !nearX) prop('palmeira', gx, gz);
      } else {
        if (cx % 3 === 0 && cz % 3 === 0)
          prop('arvore', gx + rng.range(-0.2, 0.2), gz + rng.range(-0.2, 0.2));
        if ((n === 'S' || s === 'S' || w === 'S' || e === 'S') && (cx + cz) % 8 === 4)
          prop('banco', gx, gz, rng.int(0, 3));
        if (rng.chance(0.004)) food(rng.pick(pat.foods), gx, gz);
      }
    } else if (char === 'A') {
      if (cx % 4 === 2 && cz % 4 === 2)
        prop('guarda-sol', gx + rng.range(-0.15, 0.15), gz + rng.range(-0.15, 0.15));
      if (s === 'S' && cx % 8 === 4) prop('palmeira', gx, gz - 0.1);
      if (rng.chance(0.004)) food(rng.pick(['resto', 'fritas', 'fruta']), gx, gz);
    } else if (char === 'E') {
      if (net.isStallCell(cx, cz)) {
        const interior = n === 'E' && s === 'E' && w === 'E' && e === 'E';
        if (interior) prop('barraca', gx, gz, 0);
      } else {
        if (rng.chance(0.02)) food(rng.pick(pat.foods), gx, gz, 0.6);
        if ((n === 'S' || s === 'S' || w === 'S' || e === 'S') && (cx + cz) % 8 === 4)
          prop('banco', gx, gz, rng.int(0, 3));
        if (cx % 6 === 0 && cz % 6 === 0) prop('arvore', gx, gz);
      }
    } else if (char === 'I') {
      // Guarda-corpo nas bordas do deck e postes ao longo do píer.
      const edgeDirs: [number, number][] = [];
      if (w === 'M' || w === 'A') edgeDirs.push([-1, 0]);
      if (e === 'M' || e === 'A') edgeDirs.push([1, 0]);
      if (n === 'M') edgeDirs.push([0, -1]);
      for (const [dx, dz] of edgeDirs)
        prop('guarda-corpo', gx + dx * 0.42, gz + dz * 0.42, dx !== 0 ? 1 : 0);
      if (w === 'I' && e === 'I' && cz % 8 === 0) prop('poste', gx, gz);
      if (rng.chance(0.004)) food(rng.pick(['peixe', 'fritas', 'resto']), gx, gz, 1.6);
    }
  }

  // ---------- monta os chunks ----------
  const chunks: ChunkData[] = [];
  for (let cz = 0; cz < N / CH; cz++) for (let cx = 0; cx < N / CH; cx++) {
    let chunkCells = '';
    for (let lz = 0; lz < CH; lz++)
      chunkCells += grid.slice((cz * CH + lz) * N + cx * CH, (cz * CH + lz) * N + (cx + 1) * CH);
    chunks.push({ chunk: [cx, cz], cells: chunkCells, buildings: [], props: [], food: [], perches: [] });
  }
  const chunkOf = (gx: number, gz: number) =>
    chunks[Math.floor(gz / CH) * (N / CH) + Math.floor(gx / CH)];
  for (const b of buildings) {
    const chunk = chunkOf(b.x, b.z);
    chunk.buildings.push({
      x: b.x - chunk.chunk[0] * CH, z: b.z - chunk.chunk[1] * CH,
      w: b.w, d: b.d, h: b.h, type: b.type, palette: b.palette, roof: b.roof,
    });
  }
  for (const p of props) {
    const chunk = chunkOf(p.gx, p.gz);
    chunk.props.push({
      kind: p.kind,
      x: p.gx - chunk.chunk[0] * CH, z: p.gz - chunk.chunk[1] * CH, seed: p.seed,
    });
  }
  for (const f of foods) {
    const chunk = chunkOf(f.gx, f.gz);
    chunk.food.push({
      kind: f.kind,
      x: f.gx - chunk.chunk[0] * CH, z: f.gz - chunk.chunk[1] * CH, y: f.y,
    });
  }
  for (const p of perches) {
    const chunk = chunkOf(p.x, p.z);
    chunk.perches.push({ x: p.x - chunk.chunk[0] * CH, z: p.z - chunk.chunk[1] * CH, y: p.y });
  }

  const spawn = patternId === 'orla'
    ? { x: cellToWorld(190), y: 44, z: cellToWorld(32), heading: 0 } // sobre o mar, rumo ao píer e à cidade
    : { x: cellToWorld(190), y: 58, z: cellToWorld(240), heading: Math.PI };
  const manifest: CityManifest = {
    schemaVersion: CITY_SCHEMA_VERSION,
    legend: { ...CELL_LEGEND },
    id: patternId, pattern: patternId, name: pat.name, seed,
    cellSize: CS, size: N, chunkCells: CH, spawn,
    cells: grid, pois,
    features: { diagonals: diagLines, roundabouts: rbCenters },
    sky: pat.sky, fog: pat.fog, sun: pat.sun, ground: pat.ground,
  };
  return { manifest, chunks };
}

// Prop sólido só no tipo permitido; nada sólido em V/X/M/C.
const PROP_CELLS: Record<string, string> = {
  'arvore': 'SPE',
  'palmeira': 'SPA',
  'poste': 'SI',
  'banco': 'SPE',
  'lixeira': 'SE',
  'barraca': 'ES',
  'guarda-sol': 'A',
  'guarda-corpo': 'I',
};

export function validateCity(manifest: CityManifest, chunks: ChunkData[]): string[] {
  const errors: string[] = [];
  if (manifest.schemaVersion !== CITY_SCHEMA_VERSION)
    errors.push(`schemaVersion ${manifest.schemaVersion} != ${CITY_SCHEMA_VERSION}`);
  if (manifest.cells.length !== N * N) errors.push('grid com tamanho errado');
  if (chunks.length !== (N / CH) * (N / CH)) errors.push('número de chunks errado: ' + chunks.length);
  const cells = manifest.cells;
  const charAt = (x: number, z: number) =>
    x < 0 || z < 0 || x >= N || z >= N ? '' : cells[z * N + x];

  // Tipos válidos e regras de vizinhança.
  const valid = new Set(Object.keys(CELL_LEGEND));
  let neighborErrors = 0;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const c = cells[z * N + x];
    if (!valid.has(c)) { errors.push(`tipo inválido '${c}' em ${x},${z}`); continue; }
    for (const [dx, dz] of [[1, 0], [0, 1]]) {
      const nb = charAt(x + dx, z + dz);
      if (!nb) continue;
      const pair = c + nb;
      const bad =
        (c === 'V' && 'CAEIM'.includes(nb)) || (nb === 'V' && 'CAEIM'.includes(c)) ||
        (c === 'C' && 'VX'.includes(nb)) || (nb === 'C' && 'VX'.includes(c)) ||
        (c === 'I' && 'VXC'.includes(nb)) || (nb === 'I' && 'VXC'.includes(c)) ||
        (c === 'M' && 'VXSCE'.includes(nb)) || (nb === 'M' && 'VXSCE'.includes(c)) ||
        (c === 'E' && 'VXM'.includes(nb)) || (nb === 'E' && 'VXM'.includes(c));
      if (bad && neighborErrors++ < 8)
        errors.push(`vizinhança proibida ${pair} em ${x},${z}`);
    }
  }

  // Zebra liga calçada a calçada atravessando a pista.
  const net = new StreetNetwork(cells, manifest.pattern, false);
  for (const cw of net.crosswalks) {
    const ends = cw.endpoints.map(p =>
      charAt(Math.floor(p.x / CS + N / 2), Math.floor(p.z / CS + N / 2)));
    if (!ends.every(c => 'SPAEI'.includes(c)))
      errors.push(`zebra ${cw.id} não liga áreas andáveis (${ends.join('/')})`);
    if (!cw.segments.length) errors.push(`zebra ${cw.id} sem trecho de pista`);
  }

  // Prédios só sobre C, props/comida só no tipo permitido.
  let food = 0;
  for (const ch of chunks) {
    if (ch.cells.length !== CH * CH) errors.push(`chunk ${ch.chunk} com cells errado`);
    food += ch.food.length;
    const ox = ch.chunk[0] * CH, oz = ch.chunk[1] * CH;
    for (const b of ch.buildings)
      for (let z = b.z; z < b.z + b.d; z++) for (let x = b.x; x < b.x + b.w; x++)
        if (charAt(ox + x, oz + z) !== 'C')
          errors.push(`prédio sobre célula não-C no chunk ${ch.chunk}`);
    for (const p of ch.props) {
      const cell = charAt(ox + Math.floor(p.x), oz + Math.floor(p.z));
      const allowed = PROP_CELLS[p.kind];
      if (!allowed) errors.push(`prop desconhecido ${p.kind}`);
      else if (!allowed.includes(cell))
        errors.push(`prop ${p.kind} sobre '${cell}' no chunk ${ch.chunk}`);
    }
    for (const f of ch.food) {
      const cell = charAt(ox + Math.floor(f.x), oz + Math.floor(f.z));
      if (!'SPAEI'.includes(cell))
        errors.push(`comida sobre '${cell}' no chunk ${ch.chunk}`);
    }
  }
  if (food < 60) errors.push('comida pouca: ' + food);

  // Pista conectada (carro atravessa a cidade) e calçada conectada.
  const connectivity = (types: string, label: string, minRatio: number) => {
    const start = [...cells].findIndex(c => types.includes(c));
    if (start < 0) { errors.push(`sem células ${label}`); return; }
    const seen = new Set<number>([start]);
    const queue = [start];
    while (queue.length) {
      const i = queue.pop()!;
      const x = i % N, z = Math.floor(i / N);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = nz * N + nx;
        if (!seen.has(ni) && types.includes(cells[ni])) { seen.add(ni); queue.push(ni); }
      }
    }
    const total = [...cells].filter(c => types.includes(c)).length;
    if (seen.size < total * minRatio)
      errors.push(`${label} desconectada: ${seen.size}/${total}`);
  };
  connectivity('VX', 'pista', 0.99);
  connectivity('SPAIEX', 'calçada', 0.95);
  return errors;
}
