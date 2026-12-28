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
import { CONFIG, setCityCells } from '../config';
import {
  CITY_SCHEMA_VERSION, CELL_LEGEND,
  type ChunkData, type CityManifest, type PoiData,
} from './cityTypes';
import { StreetNetwork } from './street';
import { ORLA } from '../../tools/patterns/orla';
import { CENTRO } from '../../tools/patterns/centro';
import { HISTORIA } from '../../tools/patterns/historia';

export interface CityPattern {
  id: string; name: string; officialSeed: string; description: string;
  sky: string; fog: string; sun: string; ground: string;
  pitch: number; parkChance: number; buildingChance: number;
  palette: number[]; foods: string[];
  size?: number; // células por lado (padrão 384; História 2.304)
}
// Cidades do Modo Livre (escolha no menu, seed nova quando quiser).
export const PATTERNS: Record<string, CityPattern> = { orla: ORLA, centro: CENTRO };
// Todos os padrões geráveis, incluindo o mapa fixo da História
// (build 59), que NÃO entra na escolha de cidade do Livre.
export const ALL_PATTERNS: Record<string, CityPattern> = { ...PATTERNS, historia: HISTORIA };
const CS = CONFIG.cellSize, CH = CONFIG.chunkCells;
export const cellToWorld = (c: number) => (c - CONFIG.cityCells / 2 + 0.5) * CS;

// Build 64: comida por área do mapa.
// Telhados: comida processada é mais comum. Barracas: comida densa em
// volta delas. Praia: mais fruta e comida leve, sem fritura.
export const PROCESSED_FOODS = ['pizza', 'fritas', 'pipoca'];
export const BEACH_FOOD_WEIGHTS: Record<string, number> = { fruta: 6, peixe: 2, resto: 1 };
export const ROOF_FOOD_CHANCE = 0.12;
export const ROOF_PROCESSED_CHANCE = 0.75;
export const STALL_FOOD_CHANCE = 0.3;
export const BEACH_FOOD_CHANCE = 0.015;
function pickWeighted(rng: Rng, weights: Record<string, number>): string {
  let total = 0;
  for (const w of Object.values(weights)) total += w;
  let r = rng.next() * total;
  for (const [kind, w] of Object.entries(weights)) {
    r -= w;
    if (r < 0) return kind;
  }
  return Object.keys(weights)[0];
}
export function beachFoodKind(rng: Rng): string {
  return pickWeighted(rng, BEACH_FOOD_WEIGHTS);
}
export function roofFoodKind(rng: Rng, foods: readonly string[]): string {
  if (!foods.length) return 'resto';
  const processed = foods.filter(f => PROCESSED_FOODS.includes(f));
  const light = foods.filter(f => !PROCESSED_FOODS.includes(f));
  if (!processed.length) return rng.pick([...foods]);
  if (light.length && rng.chance(1 - ROOF_PROCESSED_CHANCE)) return rng.pick(light);
  return rng.pick(processed);
}

const STREET_SECTION = ['S', 'V', 'V', 'S'];
const AVENUE_SECTION = ['S', 'V', 'V', 'P', 'V', 'V', 'S'];
const AVENUE_WIDE_SECTION = ['S', 'V', 'V', 'V', 'P', 'V', 'V', 'V', 'S']; // 3 faixas por sentido
const BEACH_AVENUE_SECTION = ['S', 'S', 'V', 'V', 'P', 'V', 'V', 'S']; // calçadão largo

interface RoadLine {
  start: number; kind: 'avenue' | 'street';
  wide?: boolean; // avenida com 3 faixas por sentido (seção 9)
}

export function generateCity(patternId: string, seed: string): { manifest: CityManifest; chunks: ChunkData[] } {
  const pat = ALL_PATTERNS[patternId] || ORLA;
  const N = pat.size ?? 384;
  const cellToWorld = (c: number) => (c - N / 2 + 0.5) * CS;
  // StreetNetwork lê o tamanho de CONFIG: gera no tamanho do
  // padrão e devolve o CONFIG como estava (gerar cidade do Livre
  // depois de voar na História não pode herdar 2.304).
  const prevCells = CONFIG.cityCells;
  setCityCells(N);
  const rng = new Rng(patternId + ':' + seed);
  // Build 64: RNGs próprios pra comida nova (telhado, barraca, praia) pra
  // não deslocar a sequência de sorteios dos props existentes.
  const roofFoodRng = new Rng(patternId + ':' + seed + ':roof-food');
  const stallFoodRng = new Rng(patternId + ':' + seed + ':stall-food');
  const beachFoodRng = new Rng(patternId + ':' + seed + ':beach-food');
  const cells: string[] = new Array(N * N).fill('C');
  const idx = (x: number, z: number) => z * N + x;
  const pois: PoiData[] = [];
  const pitch = pat.pitch;

  // Faixas de praia (Orla e Cidade Grande): mar -> areia ->
  // calçadão/avenida beira-mar -> cidade. Os números da Orla são
  // os de sempre; a História só estica as faixas.
  const beach = patternId === 'orla'
    ? { sea: 48, sand: 64, avenue: 64, verticalFrom: 71, restFrom: 72, wideFrom: 136, pierX: 190 }
    : patternId === 'historia'
      // Build 60 (mapa dobrado): faixas da orla crescem 1,5x, não
      // 2x — praia de 192 m de areia comeria a cidade; o resto do
      // crescimento vai pros bairros ao sul.
      ? { sea: 120, sand: 156, avenue: 156, verticalFrom: 163, restFrom: 164, wideFrom: 440, pierX: 1152 }
      : null;
  if (beach) {
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      if (z < beach.sea) cells[idx(x, z)] = 'M';
      else if (z < beach.sand) cells[idx(x, z)] = 'A';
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

  // Retângulos fixos dos POIs (em células): rotatória e avenida larga
  // nova da Orla não podem cair em cima deles.
  const poiRects: [number, number, number, number][] = patternId === 'orla'
    ? [[164, 72, 20, 8], [68, 100, 16, 16], [224, 72, 20, 12], [196, 164, 24, 24]]
    : patternId === 'historia'
      ? HISTORIA_POI_RECTS
      : [[168, 168, 16, 16], [52, 52, 16, 16], [264, 264, 20, 16], [264, 72, 24, 20], [96, 288, 16, 12]];

  // Linhas da grade: todas as bandas viram rua; no Centro, a cada 4
  // bandas a linha vira avenida, que pode ser larga (seção 9) por
  // sorteio da seed. Na Orla, a beira-mar é a avenida e uma rua
  // horizontal longe dos POIs vira avenida larga.
  const makeLines = (lo: number, avenueEvery: number, wideChance: number): RoadLine[] => {
    const roads: RoadLine[] = [];
    for (let k = 0; ; k++) {
      const start = pitch - 4 + k * pitch;
      if (start >= N) break;
      if (start < lo) continue;
      if (avenueEvery > 0 && k % avenueEvery === 0)
        roads.push({ start, kind: 'avenue', wide: k > 0 && rng.chance(wideChance) });
      else roads.push({ start, kind: 'street' });
    }
    return roads;
  };
  let vRoads: RoadLine[];
  let hRoads: RoadLine[];
  if (beach) {
    // Cidade Grande ganha avenidas a cada 4 bandas nos dois eixos
    // (cidade grande sem avenida vira labirinto de rua comum); a
    // Orla mantém a grade de ruas de sempre.
    const avenueEvery = patternId === 'historia' ? 4 : 0;
    vRoads = makeLines(0, avenueEvery, 0.5);
    const rest = makeLines(beach.restFrom, avenueEvery, 0.5);
    const cand = rest.filter(r => r.start >= beach.wideFrom &&
      r.start + AVENUE_WIDE_SECTION.length <= N &&
      !poiRects.some(([, pz, , pd]) => r.start - 5 < pz + pd && r.start + 14 > pz));
    if (cand.length) {
      const pick = rng.pick(cand);
      rest[rest.indexOf(pick)] = { ...pick, kind: 'avenue', wide: true };
    }
    hRoads = [{ start: beach.avenue, kind: 'avenue' as const }, ...rest];
  } else {
    vRoads = makeLines(0, 4, 0.55);
    hRoads = makeLines(0, 4, 0.55);
  }
  const paintLine = (r: RoadLine, vertical: boolean) => {
    const section = !vertical && beach && r.start === beach.avenue ? BEACH_AVENUE_SECTION
      : r.kind === 'avenue' ? (r.wide ? AVENUE_WIDE_SECTION : AVENUE_SECTION) : STREET_SECTION;
    if (vertical) paintVertical(r.start, section, beach ? beach.verticalFrom : 0, N - 1);
    else paintHorizontal(r.start, section, 0, N - 1);
  };
  if (beach) {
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
    if (v === 'P' && h === 'P') return 'V'; // miolo do cruzamento é só asfalto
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

  // T da beira-mar: boca da rua vertical na avenida — zebra
  // atravessando a avenida alinhada com as calçadas da rua e zebra
  // atravessando a rua alinhada com a calçada sul da avenida.
  if (beach) {
    for (const road of vRoads) {
      const start = road.start;
      const width = road.kind === 'avenue'
        ? (road.wide ? AVENUE_WIDE_SECTION.length : AVENUE_SECTION.length)
        : STREET_SECTION.length;
      for (const x of [start, start + width - 1])
        for (let z = beach.avenue + 2; z <= beach.avenue + 6; z++)
          if (x < N) cells[idx(x, z)] = 'X';
      for (let x = start + 1; x < start + width - 1; x++) {
        if (x >= N) continue;
        for (let z = beach.avenue + 2; z <= beach.avenue + 6; z++) cells[idx(x, z)] = 'V';
        cells[idx(x, beach.verticalFrom)] = 'X';
      }
    }
    // Acesso à praia no meio do quarteirão, entre os T.
    for (let x = 14; x < N; x += pitch) {
      if (Math.abs(x - beach.pierX) < 6) continue; // píer já tem o T dele
      for (let z = beach.avenue + 2; z <= beach.avenue + 6; z++) cells[idx(x, z)] = 'X';
    }
  }

  // Pontos de interesse sobre os quarteirões (nunca sobre a rua).
  const stamp = (cx: number, cz: number, w: number, d: number, ch: string, poi?: PoiData) => {
    for (let z = cz; z < cz + d; z++) for (let x = cx; x < cx + w; x++)
      if (x >= 0 && z >= 0 && x < N && z < N && cells[idx(x, z)] === 'C')
        cells[idx(x, z)] = ch;
    if (poi) pois.push(poi);
  };
  const stampPark = (cx: number, cz: number, w: number, d: number, poi: PoiData) => {
    stamp(cx, cz, w, d, 'P', poi);
    // Caminho de calçada em cruz pelo parque.
    const midX = cx + Math.floor(w / 2), midZ = cz + Math.floor(d / 2);
    for (let x = cx; x < cx + w; x++) if (cells[idx(x, midZ)] === 'P') cells[idx(x, midZ)] = 'S';
    for (let z = cz; z < cz + d; z++) if (cells[idx(midX, z)] === 'P') cells[idx(midX, z)] = 'S';
  };
  if (patternId === 'historia') {
    // Cidade Grande (build 59, mapa dobrado na build 60): lugares
    // autorais do mapa fixo, reposicionados pro lado de 2.304
    // células com distâncias de cidade grande de verdade — do
    // ninho ao píer são ~6,8 km de voo, do Mercadão à feira do
    // sul ~6,7 km. Os historia-* são os pontos reservados pras
    // próximas etapas (ninho, parceiro, missões) — marcados, sem
    // mecânica ainda.
    // Píer central: deck I sobre mar e areia, ponta alargada.
    for (let z = 42; z < 156; z++) for (let x = 1151; x <= 1153; x++) cells[idx(x, z)] = 'I';
    for (let z = 30; z < 48; z++) for (let x = 1148; x <= 1156; x++) cells[idx(x, z)] = 'I';
    pois.push({ kind: 'pier', name: 'Píer da Cidade Grande', x: cellToWorld(1152), z: cellToWorld(44) });
    stamp(896, 180, 40, 20, 'E', { kind: 'mercado', name: 'Mercado de peixe', x: cellToWorld(916), z: cellToWorld(190) });
    stamp(1408, 180, 36, 24, 'E', { kind: 'feira', name: 'Feira da orla', x: cellToWorld(1426), z: cellToWorld(192) });
    stamp(1620, 560, 36, 24, 'E', { kind: 'mercado', name: 'Mercado do nordeste', x: cellToWorld(1638), z: cellToWorld(572) });
    stamp(392, 960, 40, 32, 'E', { kind: 'mercado', name: 'Mercadão', x: cellToWorld(412), z: cellToWorld(976) });
    pois.push({ kind: 'historia-missao', name: 'Missões do Mercadão (reservado)', x: cellToWorld(424), z: cellToWorld(984) });
    stamp(1064, 1064, 40, 40, 'E', { kind: 'praca-alimentacao', name: 'Praça de alimentação central', x: cellToWorld(1084), z: cellToWorld(1084) });
    pois.push({ kind: 'historia-missao', name: 'Quadro de missões (reservado)', x: cellToWorld(1096), z: cellToWorld(1096) });
    stamp(360, 1560, 36, 24, 'E', { kind: 'feira', name: 'Feira do oeste', x: cellToWorld(378), z: cellToWorld(1572) });
    pois.push({ kind: 'historia-missao', name: 'Missões da feira do oeste (reservado)', x: cellToWorld(390), z: cellToWorld(1580) });
    stamp(1752, 1960, 40, 28, 'E', { kind: 'feira', name: 'Feira do sul', x: cellToWorld(1772), z: cellToWorld(1974) });
    pois.push({ kind: 'historia-missao', name: 'Missões da feira (reservado)', x: cellToWorld(1784), z: cellToWorld(1982) });
    stampPark(1864, 440, 64, 56, { kind: 'parque', name: 'Parque do leste', x: cellToWorld(1896), z: cellToWorld(468) });
    stampPark(280, 1280, 36, 36, { kind: 'praca', name: 'Praça do oeste', x: cellToWorld(298), z: cellToWorld(1298) });
    stampPark(448, 1864, 56, 56, { kind: 'parque', name: 'Parque do sudoeste', x: cellToWorld(476), z: cellToWorld(1892) });
    stampPark(1780, 1560, 56, 48, { kind: 'parque', name: 'Parque do sudeste', x: cellToWorld(1808), z: cellToWorld(1584) });
    // Parque do Ninho: o parque enorme do sul (112x112 células =
    // 448 m de lado), casa futura do ninho e do parceiro. As ruas
    // cruzam o parque (quadrantes); o ninho fica no noroeste.
    stampPark(1032, 1704, 112, 112, { kind: 'parque', name: 'Parque do Ninho', x: cellToWorld(1088), z: cellToWorld(1760) });
    pois.push({ kind: 'historia-ninho', name: 'Ninho (reservado)', x: cellToWorld(1072), z: cellToWorld(1744) });
    pois.push({ kind: 'historia-parceiro', name: 'Parceiro (reservado)', x: cellToWorld(1140), z: cellToWorld(1716) });
    pois.push({ kind: 'historia-missao', name: 'Farol (reservado)', x: cellToWorld(2180), z: cellToWorld(144) });
  } else if (patternId === 'orla') {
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

  // ---------- rotatórias (sorteadas pela seed) ----------
  // Rotatória: anel de pista V de 2 células em volta de uma ilha
  // central P/S (8x8), com aro de calçada S por fora. O anel é um
  // quadrado de 12x12 centrado no cruzamento de duas ruas comuns. As
  // 4 bocas são interseções 2x2 com as ruas: o carro entra, contorna
  // as esquinas e sai numa boca pelas regras de virada existentes.
  const rbRects: [number, number, number, number][] = [];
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
  };
  const rbCands: { vx: number; hz: number }[] = [];
  for (const v of vRoads) for (const h of hRoads) {
    if (v.kind !== 'street' || h.kind !== 'street') continue;
    const vx = v.start + 1, hz = h.start + 1;
    if (vx - 6 < 2 || hz - 6 < 2 || vx + 7 > N - 3 || hz + 7 > N - 3) continue;
    if (beach && hz < beach.avenue + 31) continue; // longe da beira-mar e do píer
    const rect: [number, number, number, number] = [vx - 7, hz - 7, 16, 16];
    if (poiRects.some(([px, pz, pw, pd]) =>
      rect[0] < px + pw + 2 && rect[0] + rect[2] > px - 2 &&
      rect[1] < pz + pd + 2 && rect[1] + rect[3] > pz - 2)) continue;
    rbCands.push({ vx, hz });
  }
  const rbCount = Math.min(patternId === 'historia' ? rng.int(16, 24) : rng.int(1, 2), rbCands.length);
  for (let i = 0; i < rbCount; i++) {
    const free = rbCands.filter(p => !rbRects.some(([rx, rz, rw, rh]) =>
      Math.abs((rx + rw / 2) - (p.vx + 1)) < 44 && Math.abs((rz + rh / 2) - (p.hz + 1)) < 44));
    if (!free.length) break;
    const pick = rng.pick(free);
    paintRoundabout(pick.vx, pick.hz);
    rbCands.splice(rbCands.indexOf(pick), 1);
  }

  // Pocket parks em lotes encostados na calçada (acesso garantido).
  for (let lz = 0; lz < N; lz += 6) for (let lx = 0; lx < N; lx += 6) {
    if (!rng.chance(pat.parkChance)) continue;
    let allC = true, touchesSidewalk = false;
    for (let z = lz; z < Math.min(N, lz + 6) && allC; z++)
      for (let x = lx; x < Math.min(N, lx + 6); x++) {
        if (cells[idx(x, z)] !== 'C') { allC = false; break; }
        if (cells[idx(x - 1, z)] === 'S' || cells[idx(x + 1, z)] === 'S' ||
            cells[idx(x, z - 1)] === 'S' || cells[idx(x, z + 1)] === 'S')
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
    // Rotatória não recebe zebra de meio de quarteirão.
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
    else if (patternId === 'historia') {
      // Centro alto no meio, frente de praia alta ao norte e
      // bairros baixos nas bordas: dá pra ler a cidade de longe.
      // Build 60: centro e raios escalados pro mapa dobrado (a
      // inclinação cai pela metade, a altura máxima é a mesma).
      const dCenter = Math.hypot(x - 1152, z - 1120);
      const downtown = Math.max(14, 88 - dCenter * 0.055);
      const beachfront = z >= 164 && z < 460 ? Math.max(16, 58 - (z - 164) * 0.125) : 0;
      base = Math.max(downtown, beachfront, 13);
    }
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
  // Célula com barraca de verdade (mesma regra do prop 'barraca'):
  // fileira do calçadão e interior das áreas E.
  const isRealStall = (cx: number, cz: number): boolean => {
    const char = charAt(cx, cz);
    if (char === 'S')
      return net.isPromenadeCell(cx, cz) && charAt(cx, cz - 1) === 'A' && net.isStallCell(cx, cz);
    if (char === 'E')
      return net.isStallCell(cx, cz) && charAt(cx - 1, cz) === 'E' && charAt(cx + 1, cz) === 'E' &&
        charAt(cx, cz - 1) === 'E' && charAt(cx, cz + 1) === 'E';
    return false;
  };
  const stallCells = new Set<number>();
  for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++)
    if (isRealStall(cx, cz)) stallCells.add(idx(cx, cz));
  const nextToStall = (cx: number, cz: number): boolean =>
    stallCells.has(idx(cx - 1, cz)) || stallCells.has(idx(cx + 1, cz)) ||
    stallCells.has(idx(cx, cz - 1)) || stallCells.has(idx(cx, cz + 1));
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
        // Calçada vizinha do calçadão já tem a fileira de palmeiras:
        // não planta árvore de rua colada nela.
        const besidePromenade = net.isPromenadeCell(cx - dx, cz - dz);
        // Árvore de rua na gola junto ao lote, espaçamento regular.
        if (along % 4 === 0 && !promenade && !besidePromenade)
          prop('arvore', gx - dx * 0.3, gz - dz * 0.3);
        // Poste junto ao meio-fio.
        if (along % 6 === 3)
          prop('poste', gx + dx * 0.36, gz + dz * 0.36);
        // Banco/lixeira perto de parque, praça ou calçadão. Fases
        // ímpares em relação às árvores (% 4 === 0) pra não nascerem
        // um em cima do outro.
        const nearPlace = 'PEA'.includes(n) || 'PEA'.includes(s) ||
          'PEA'.includes(w) || 'PEA'.includes(e) || promenade;
        if (nearPlace && along % 8 === 2)
          prop('banco', gx - dx * 0.28, gz - dz * 0.28,
            dx === 1 ? 1 : dx === -1 ? 3 : dz === 1 ? 0 : 2);
        if (nearPlace && along % 8 === 6)
          prop('lixeira', gx - dx * 0.34, gz - dz * 0.34);
        if (along % 8 === 1 && rng.chance(0.12))
          food(rng.pick(pat.foods), gx - dx * 0.2, gz - dz * 0.2);
      }
      // Barracas: mais comida por metro quadrado em volta delas.
      if (!stallCells.has(idx(cx, cz)) && nextToStall(cx, cz) && stallFoodRng.chance(STALL_FOOD_CHANCE))
        food(stallFoodRng.pick(pat.foods), gx, gz);
    } else if (char === 'P') {
      if (net.isMedianCell(cx, cz)) {
        // Palmeira no canteiro, longe de zebra/cruzamento.
        const verticalMedian = 'VX'.includes(w) && 'VX'.includes(e);
        const along = verticalMedian ? cz : cx;
        if (along % 4 === 0 && !nearX) prop('palmeira', gx, gz);
      } else {
        // Árvore do parque longe da calçada: a árvore de rua já ocupa
        // a gola da calçada vizinha e as copas se sobreporiam.
        if (cx % 3 === 0 && cz % 3 === 0 &&
            n !== 'S' && s !== 'S' && w !== 'S' && e !== 'S')
          prop('arvore', gx + rng.range(-0.2, 0.2), gz + rng.range(-0.2, 0.2));
        // Banco só em célula livre de árvore (nem colado numa): a copa
        // da árvore ocupa quase uma célula inteira.
        let nearTree = false;
        for (let dz = -1; dz <= 1 && !nearTree; dz++)
          for (let dx = -1; dx <= 1; dx++)
            if ((cx + dx) % 3 === 0 && (cz + dz) % 3 === 0) { nearTree = true; break; }
        if (!nearTree && (n === 'S' || s === 'S' || w === 'S' || e === 'S') &&
            (cx + cz) % 8 === 4)
          prop('banco', gx, gz, rng.int(0, 3));
        if (rng.chance(0.004)) food(rng.pick(pat.foods), gx, gz);
      }
    } else if (char === 'A') {
      if (cx % 4 === 2 && cz % 4 === 2)
        prop('guarda-sol', gx + rng.range(-0.15, 0.15), gz + rng.range(-0.15, 0.15));
      if (s === 'S' && cx % 8 === 4) prop('palmeira', gx, gz - 0.1);
      // Praia: mais fruta e comida leve (sem fritura).
      if (beachFoodRng.chance(BEACH_FOOD_CHANCE)) food(beachFoodKind(beachFoodRng), gx, gz);
    } else if (char === 'E') {
      if (net.isStallCell(cx, cz)) {
        const interior = n === 'E' && s === 'E' && w === 'E' && e === 'E';
        if (interior) prop('barraca', gx, gz, 0);
      } else {
        if (rng.chance(0.02)) food(rng.pick(pat.foods), gx, gz, 0.6);
        // Barracas: mais comida por metro quadrado em volta delas.
        if (nextToStall(cx, cz) && stallFoodRng.chance(STALL_FOOD_CHANCE))
          food(stallFoodRng.pick(pat.foods), gx, gz, 0.6);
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

  // Telhados: comida processada é mais comum (build 64).
  for (const b of buildings) {
    if (!roofFoodRng.chance(ROOF_FOOD_CHANCE)) continue;
    food(roofFoodKind(roofFoodRng, pat.foods), b.x + b.w / 2, b.z + b.d / 2, b.h + 0.4);
  }

  // ---------- orientação dos bancos ----------
  // Banco só existe em calçada (S) e praça (P). De frente pra pista na
  // calçada, e pra calçada/praça no parque; nunca de frente pra uma
  // árvore/palmeira. Fora dessas células ou sem direção livre, sai.
  const dirs: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // q * PI/2
  // Árvores em grade espacial de 2 células (build 60): varrer
  // todas as árvores por banco era O(bancos x árvores) — no mapa
  // de 2.304 células isso dominava a geração (e o fallback em
  // memória no aparelho). O teste de bloqueio só olha 1,4 célula
  // à frente, então vizinhos da grade bastam e o resultado é o
  // mesmo, banco a banco.
  const treeGrid = new Map<string, PlacedProp[]>();
  for (const p of props) {
    if (p.kind !== 'arvore' && p.kind !== 'palmeira') continue;
    const key = Math.floor(p.gx / 2) + ',' + Math.floor(p.gz / 2);
    const list = treeGrid.get(key);
    if (list) list.push(p); else treeGrid.set(key, [p]);
  }
  const treesNear = (gx: number, gz: number): PlacedProp[] => {
    const out: PlacedProp[] = [];
    const bx = Math.floor(gx / 2), bz = Math.floor(gz / 2);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const list = treeGrid.get((bx + dx) + ',' + (bz + dz));
      if (list) out.push(...list);
    }
    return out;
  };
  for (let bi = props.length - 1; bi >= 0; bi--) {
    const b = props[bi];
    if (b.kind !== 'banco') continue;
    const bx = Math.floor(b.gx), bz = Math.floor(b.gz);
    const cell = charAt(bx, bz);
    const cand: number[] = [];
    if (cell === 'S') {
      for (let q = 0; q < 4; q++) {
        const [dx, dz] = dirs[q];
        if ('VX'.includes(charAt(bx + dx, bz + dz))) cand.push(q);
      }
    } else if (cell === 'P') {
      for (let q = 0; q < 4; q++) {
        const [dx, dz] = dirs[q];
        if (charAt(bx + dx, bz + dz) === 'S') cand.push(q);
      }
    }
    if (!cand.length) { props.splice(bi, 1); continue; }
    const nearTrees = treesNear(b.gx, b.gz);
    const blocked = (q: number) => {
      const [fx, fz] = dirs[q];
      return nearTrees.some(t => {
        const dx = t.gx - b.gx, dz = t.gz - b.gz;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > 1.4) return false;
        return Math.abs(dx * -fz + dz * fx) < 0.45;
      });
    };
    const q = cand.find(d => !blocked(d)) ??
      [0, 1, 2, 3].find(d => !blocked(d));
    if (q === undefined) { props.splice(bi, 1); continue; }
    b.seed = q;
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
    : patternId === 'historia'
      ? { x: cellToWorld(1152), y: 64, z: cellToWorld(1960), heading: Math.PI } // sul do Parque do Ninho, rumo ao centro e à orla
      : { x: cellToWorld(190), y: 58, z: cellToWorld(240), heading: Math.PI };
  const manifest: CityManifest = {
    schemaVersion: CITY_SCHEMA_VERSION,
    legend: { ...CELL_LEGEND },
    id: patternId, pattern: patternId, name: pat.name, seed,
    cellSize: CS, size: N, chunkCells: CH, spawn,
    cells: grid, pois,
    sky: pat.sky, fog: pat.fog, sun: pat.sun, ground: pat.ground,
  };
  setCityCells(prevCells);
  return { manifest, chunks };
}

// Retângulos dos lugares autorais da Cidade Grande (células):
// rotatória sorteada não pode cair em cima deles.
const HISTORIA_POI_RECTS: [number, number, number, number][] = [
  [1144, 24, 18, 140], [896, 180, 40, 20], [1408, 180, 36, 24],
  [1620, 560, 36, 24], [392, 960, 40, 32], [1064, 1064, 40, 40],
  [360, 1560, 36, 24], [1752, 1960, 40, 28], [1864, 440, 64, 56],
  [280, 1280, 36, 36], [448, 1864, 56, 56], [1780, 1560, 56, 48],
  [1032, 1704, 112, 112],
];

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
  const N = manifest.size;
  const prevCells = CONFIG.cityCells;
  setCityCells(N);
  try {
    return validateCityInner(manifest, chunks, N);
  } finally {
    setCityCells(prevCells);
  }
}

function validateCityInner(manifest: CityManifest, chunks: ChunkData[], N: number): string[] {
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
      if ('SPAIE'.includes(cell)) continue;
      // Build 64: comida no telhado (célula C) precisa estar na altura
      // de um prédio do chunk.
      const roof = cell === 'C' && f.y > 2 &&
        ch.buildings.some(b => f.x >= b.x && f.x < b.x + b.w &&
          f.z >= b.z && f.z < b.z + b.d && f.y >= b.h - 0.5);
      if (!roof) errors.push(`comida sobre '${cell}' no chunk ${ch.chunk}`);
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
