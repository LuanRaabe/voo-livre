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
import { levelToHeight, HEIGHT_FLAT_LEVEL } from './terrain';
import {
  planRelief, computeFreeHeights, computeReliefHeights, risePerCell,
  HISTORIA_MESAS, HISTORIA_PINS, HISTORIA_MOUNTAIN_BOX,
  type ReliefLot,
} from './relief';
import { ORLA } from '../../tools/patterns/orla';
import { HISTORIA } from '../../tools/patterns/historia';

export interface CityPattern {
  id: string; name: string; officialSeed: string; description: string;
  sky: string; fog: string; sun: string; ground: string;
  pitch: number; parkChance: number; buildingChance: number;
  palette: number[]; foods: string[];
  size?: number; // células por lado (padrão 384; História 2.304)
}
// Cidade do Modo Livre: uma só, a Orla (ilha de praia; seed nova
// quando quiser). A escolha Centro/Orla saiu — sem segundo padrão.
export const PATTERNS: Record<string, CityPattern> = { orla: ORLA };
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
  // Padrão desconhecido (ex.: 'centro' de save antigo) cai na
  // cidade única do Livre, a Orla, com a seed pedida.
  if (!ALL_PATTERNS[patternId]) patternId = 'orla';
  const pat = ALL_PATTERNS[patternId];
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
  // Build 74: a História não tem mais faixas retas de orla ao
  // norte — a Cidade Grande vira uma ilha gordinha de costa
  // irregular (máscara de ruído aplicada depois das ruas, seção
  // "ilha da História" abaixo), com praia em volta de tudo.
  // Modo Livre unificado como ilha cercada de mar em 360° (máscara BFS aplicada abaixo,
  // junto das 1–3 ilhotas satélites e do píer aleatório pela seed).
  const beach = null as { sea: number; sand: number; avenue: number; verticalFrom: number; restFrom: number; wideFrom: number; pierX: number } | null;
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
    : HISTORIA_POI_RECTS;

  // Linhas da grade: todas as bandas viram rua. Na Orla, a
  // beira-mar é a avenida e uma rua horizontal longe dos POIs vira
  // avenida larga; na História, a cada 4 bandas a linha vira
  // avenida, que pode ser larga (seção 9) por sorteio da seed.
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
    // A Orla mantém a grade de ruas de sempre.
    vRoads = makeLines(0, 0, 0.5);
    const rest = makeLines(beach.restFrom, 0, 0.5);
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

  // ---------- ilha da História (build 74) ----------
  // Contorno aprovado pelo Luan (proposta v5, 2026-12-28): ilha
  // principal gordinha e assimétrica — um lado pesado a oeste/
  // sudoeste (Parque do Ninho), ombro industrial a nordeste,
  // baía funda a leste e orla/píer ao sul — mais três ilhas
  // adjacentes maiores a leste/sul: Descanso, Ninho (final) e
  // Farol. O mar é a fronteira natural: fora da máscara é M,
  // a costa ganha anel de praia A (12 células = 48 m, build 96) e calçadão
  // S logo atrás, então nenhuma pista encosta na areia e rua
  // que chegaria ao mar termina no calçadão. Gerado aqui, fora
  // do runtime: o jogo só carrega o grid JSON por chunks, como
  // sempre. Distritos (historiaDistrictAt) mandam em altura,
  // densidade e parque; as ilhas adjacentes são parque puro,
  // sem rua nem prédio — voo sobre o mar pra chegar.
  // Limpeza pós-máscara de ilha (build 74, reusada na ilha do
  // Modo Livre da PR #46): pista isolada pela costa vira
  // calçada e zebra cujo braço a costa cortou volta a pista.
  const cleanupCoastRoads = () => {
  // Pista que a costa cortou e ficou isolada do resto vira
  // calçada: carro não nasce em beco sem saída no mar.
  const seenRoad = new Uint8Array(N * N);
  let mainRoad: number[] = [];
  const roadComps: number[][] = [];
  for (let start = 0; start < N * N; start++) {
    if (!'VX'.includes(cells[start]) || seenRoad[start]) continue;
    const comp: number[] = [];
    const stack = [start];
    seenRoad[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      comp.push(i);
      const x = i % N, z = Math.floor(i / N);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = nz * N + nx;
        if (!seenRoad[ni] && 'VX'.includes(cells[ni])) { seenRoad[ni] = 1; stack.push(ni); }
      }
    }
    roadComps.push(comp);
    if (comp.length > mainRoad.length) mainRoad = comp;
  }
  for (const comp of roadComps)
    if (comp !== mainRoad) for (const i of comp) cells[i] = 'S';
  // Zebra de cruzamento cujo braço a costa cortou não liga
  // calçada a calçada: volta a ser pista. O critério é o do
  // StreetNetwork: componente de X, eixo pelo lado maior da
  // caixa, pontas logo fora da caixa têm que ser andáveis.
  // Repete até estabilizar (converter uma pode quebrar a
  // vizinha que encostava nela).
  for (let pass = 0; pass < 12; pass++) {
    const seenX = new Uint8Array(N * N);
    let changed = 0;
    for (let start = 0; start < N * N; start++) {
      if (cells[start] !== 'X' || seenX[start]) continue;
      const comp: number[] = [];
      const stack = [start];
      seenX[start] = 1;
      let minX = N, maxX = -1, minZ = N, maxZ = -1;
      while (stack.length) {
        const i = stack.pop()!;
        comp.push(i);
        const x = i % N, z = Math.floor(i / N);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
          const ni = nz * N + nx;
          if (!seenX[ni] && cells[ni] === 'X') { seenX[ni] = 1; stack.push(ni); }
        }
      }
      const midX = Math.floor((minX + maxX) / 2);
      const midZ = Math.floor((minZ + maxZ) / 2);
      const ends: [number, number][] = (maxX - minX) >= (maxZ - minZ)
        ? [[minX - 1, midZ], [maxX + 1, midZ]]
        : [[midX, minZ - 1], [midX, maxZ + 1]];
      const ok = ends.every(([x, z]) =>
        x >= 0 && z >= 0 && x < N && z < N && 'SPAEI'.includes(cells[idx(x, z)]));
      if (!ok) for (const i of comp) { cells[i] = 'V'; changed++; continue; }
      // Componente só de refúgio (X encostado no verde do
      // parque dos dois lados, sem listra sobre pista): vira
      // caminho, senão a zebra nasce sem trecho de pista.
      const axisZ = (maxX - minX) >= (maxZ - minZ);
      const allRefuge = comp.every(i => {
        const x = i % N, z = Math.floor(i / N);
        return axisZ
          ? cells[idx(x, z - 1)] === 'P' || cells[idx(x, z + 1)] === 'P'
          : cells[idx(x - 1, z)] === 'P' || cells[idx(x + 1, z)] === 'P';
      });
      if (allRefuge) for (const i of comp) { cells[i] = 'S'; changed++; }
    }
    if (!changed) break;
  }
  };
  let islandDist: Int32Array | null = null; // distância ao mar, em células
  if (patternId === 'historia') {
    const land = new Uint8Array(N * N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++)
      if (historiaLandAt(x, z)) land[idx(x, z)] = 1;
    // Limpeza: ilhota de ruído some, lagoa de ruído vira terra.
    const cleanComponents = (want: number, minSize: number, borderExempt: boolean) => {
      const seen = new Uint8Array(N * N);
      for (let start = 0; start < N * N; start++) {
        if (land[start] !== want || seen[start]) continue;
        const comp: number[] = [];
        const stack = [start];
        seen[start] = 1;
        let touchesBorder = false;
        while (stack.length) {
          const i = stack.pop()!;
          comp.push(i);
          const x = i % N, z = Math.floor(i / N);
          if (x === 0 || z === 0 || x === N - 1 || z === N - 1) touchesBorder = true;
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx, nz = z + dz;
            if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
            const ni = nz * N + nx;
            if (!seen[ni] && land[ni] === want) { seen[ni] = 1; stack.push(ni); }
          }
        }
        if (comp.length < minSize && !(borderExempt && touchesBorder))
          for (const i of comp) land[i] = want === 1 ? 0 : 1;
      }
    };
    cleanComponents(1, 600, false); // ilhotas de ruído
    cleanComponents(0, 2000, true); // lagoas de ruído (mar de verdade toca a borda)
    // Distância de cada célula de terra ao mar (BFS da costa).
    islandDist = new Int32Array(N * N).fill(-1);
    const queue: number[] = [];
    for (let i = 0; i < N * N; i++) if (!land[i]) { islandDist[i] = 0; queue.push(i); }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      const x = i % N, z = Math.floor(i / N);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = nz * N + nx;
        if (islandDist[ni] === -1) { islandDist[ni] = islandDist[i] + 1; queue.push(ni); }
      }
    }
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const i = idx(x, z);
      const d = islandDist[i];
      if (!land[i]) { cells[i] = 'M'; continue; }
      if (d <= 12) { cells[i] = 'A'; continue; }       // praia larga em volta da ilha (48 m, build 96)
      if (d === 13) { cells[i] = 'S'; continue; }      // calçadão da costa
      const district = historiaDistrictAt(x, z);
      // Parque do Ninho e ilhas adjacentes: verde puro entre as
      // ruas (quarteirão vira parque; rua que cruza continua).
      if ((district === 'parque' || district === 'ilha') && cells[i] === 'C')
        cells[i] = 'P';
      // Parque não tem pista: rua que cruzaria o Parque do
      // Ninho vira verde e a zebra vira caminho — sobram as
      // calçadas como trilhas e o calçadão da costa. Carro
      // contorna o parque pelos distritos vizinhos.
      if (district === 'parque' && cells[i] === 'V') cells[i] = 'P';
      if (district === 'parque' && cells[i] === 'X') cells[i] = 'S';
      // Ilha adjacente não tem rua: pista/calçada viram parque
      // (o calçadão da costa, d === 13, fica pra pousar e andar).
      if (district === 'ilha' && 'VXS'.includes(cells[i])) cells[i] = 'P';
    }
    // Caminhos em cruz pelo meio de cada ilha adjacente.
    for (const [cx, cz] of HISTORIA_ISLAND_CENTERS) {
      for (let x = cx - 260; x <= cx + 260; x++)
        for (const z of [cz, cz + 1])
          if (x >= 0 && x < N && islandDist[idx(x, z)] > 13) cells[idx(x, z)] = 'S';
      for (let z = cz - 240; z <= cz + 240; z++)
        for (const x of [cx, cx + 1])
          if (z >= 0 && z < N && islandDist[idx(x, z)] > 13) cells[idx(x, z)] = 'S';
    }
    cleanupCoastRoads();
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
    // Cidade Grande-ilha (build 74): lugares autorais por
    // distrito, na mesma escala de cidade grande de antes — do
    // ninho ao píer são ~3,4 km de voo, do bairro residencial à
    // Ilha do Ninho ~5,8 km cruzando o mar. Os historia-* são
    // os pontos reservados das próximas etapas (ninho final,
    // farol, descanso, galpões do gato) — marcados, sem
    // mecânica ainda. A fatia jogável (ninho, correio, Dona
    // Cida, neto) fica no sudoeste/norte do parque, voo curto.
    // Píer da orla: deck I da costa sul pro mar, ponta alargada.
    // A costa é irregular, então a ponta da terra na coluna do
    // píer é achada na máscara, não chutada.
    const pierX = 1300;
    let coastZ = 0;
    for (let z = N - 1; z >= 0; z--)
      if (islandDist && islandDist[idx(pierX, z)] > 0) { coastZ = z; break; }
    for (let z = coastZ - 8; z <= coastZ + 88; z++)
      for (let x = pierX - 1; x <= pierX + 1; x++) cells[idx(x, z)] = 'I';
    for (let z = coastZ + 62; z <= coastZ + 92; z++)
      for (let x = pierX - 4; x <= pierX + 4; x++) cells[idx(x, z)] = 'I';
    // Vizinho do deck não pode ser pista/quarteirão (regra de
    // vizinhança do schema): vira calçada de acesso ao píer.
    for (let z = coastZ - 9; z <= coastZ + 93; z++)
      for (let x = pierX - 5; x <= pierX + 5; x++) {
        const i = idx(x, z);
        if ('VXC'.includes(cells[i])) cells[i] = 'S';
      }
    pois.push({ kind: 'pier', name: 'Píer da Cidade Grande', x: cellToWorld(pierX), z: cellToWorld(coastZ + 76) });
    stamp(1160, 1660, 40, 28, 'E', { kind: 'feira', name: 'Feira da orla', x: cellToWorld(1180), z: cellToWorld(1674) });
    stamp(1260, 1060, 40, 20, 'E', { kind: 'mercado', name: 'Mercado de peixe', x: cellToWorld(1280), z: cellToWorld(1070) });
    stamp(1120, 1220, 44, 32, 'E', { kind: 'mercado', name: 'Mercadão', x: cellToWorld(1142), z: cellToWorld(1236) });
    pois.push({ kind: 'historia-missao', name: 'Missões do Mercadão (reservado)', x: cellToWorld(1176), z: cellToWorld(1252) });
    stamp(1020, 860, 40, 40, 'E', { kind: 'praca-alimentacao', name: 'Praça de alimentação central', x: cellToWorld(1040), z: cellToWorld(880) });
    pois.push({ kind: 'historia-missao', name: 'Quadro de missões (reservado)', x: cellToWorld(1072), z: cellToWorld(912) });
    stamp(400, 760, 36, 24, 'E', { kind: 'feira', name: 'Feira do bairro', x: cellToWorld(418), z: cellToWorld(772) });
    pois.push({ kind: 'historia-missao', name: 'Missões da feira do bairro (reservado)', x: cellToWorld(442), z: cellToWorld(784) });
    stamp(1330, 500, 40, 28, 'E', { kind: 'mercado', name: 'Mercado industrial', x: cellToWorld(1350), z: cellToWorld(514) });
    // O gato mora nos galpões do industrial, na ilha principal:
    // ilha isolada deixaria ele sem caçar e voltar (Luan).
    pois.push({ kind: 'historia-missao', name: 'Galpões do gato (reservado)', x: cellToWorld(1430), z: cellToWorld(650) });
    stampPark(620, 500, 64, 56, { kind: 'parque', name: 'Parque do bairro', x: cellToWorld(652), z: cellToWorld(528) });
    stampPark(280, 1020, 40, 40, { kind: 'praca', name: 'Praça do oeste', x: cellToWorld(300), z: cellToWorld(1040) });
    // Parque do Ninho: o distrito verde enorme do sudoeste. O
    // ninho e o correio ficam na borda norte dele, perto do
    // bairro residencial onde mora a Dona Cida.
    pois.push({ kind: 'parque', name: 'Parque do Ninho', x: cellToWorld(560), z: cellToWorld(1650) });
    pois.push({ kind: 'historia-ninho', name: 'Ninho (reservado)', x: cellToWorld(560), z: cellToWorld(1360) });
    pois.push({ kind: 'historia-parceiro', name: 'Parceiro (reservado)', x: cellToWorld(680), z: cellToWorld(1340) });
    // Ilhas adjacentes: parque puro com praia em volta.
    pois.push({ kind: 'parque', name: 'Ilha do Descanso', x: cellToWorld(2010), z: cellToWorld(950) });
    pois.push({ kind: 'historia-missao', name: 'Ilha do Descanso (reservado)', x: cellToWorld(2010), z: cellToWorld(990) });
    pois.push({ kind: 'parque', name: 'Ilha do Ninho', x: cellToWorld(2020), z: cellToWorld(1580) });
    pois.push({ kind: 'historia-ninho', name: 'Ninho final (reservado)', x: cellToWorld(2020), z: cellToWorld(1540) });
    pois.push({ kind: 'historia-missao', name: 'Farol', x: cellToWorld(1620), z: cellToWorld(2090) });
  } else if (patternId === 'orla') {
    // Píer agora é posicionado aleatoriamente na costa da ilha pela seed (ver bloco da ilha abaixo).
    stamp(164, 72, 20, 8, 'E', { kind: 'mercado', name: 'Mercado de peixe', x: cellToWorld(174), z: cellToWorld(76) });
    stampPark(68, 100, 16, 16, { kind: 'praca', name: 'Praça do bairro', x: cellToWorld(76), z: cellToWorld(108) });
    stamp(224, 72, 20, 12, 'E', { kind: 'feira', name: 'Feirinha da orla', x: cellToWorld(234), z: cellToWorld(78) });
    stampPark(196, 164, 24, 24, { kind: 'parque', name: 'Parque', x: cellToWorld(208), z: cellToWorld(176) });
  }

  // ---------- ilha única do Modo Livre + ilhotas satélites + píer aleatório ----------
  if (patternId !== 'historia') {
    const islRng = new Rng('island:' + patternId + ':' + seed);
    const a1 = islRng.range(0, Math.PI * 2);
    const a2 = islRng.range(0, Math.PI * 2);
    const a3 = islRng.range(0, Math.PI * 2);
    const rx = N * islRng.range(0.30, 0.34);
    const rz = N * islRng.range(0.29, 0.33);
    const cx0 = N / 2, cz0 = N / 2;

    const land = new Uint8Array(N * N);
    const isMain = new Uint8Array(N * N);
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const dx = (x - cx0) / rx, dz = (z - cz0) / rz;
      const ang = Math.atan2(dz, dx);
      const wobble = 0.12 * Math.sin(ang * 2 + a1) + 0.08 * Math.cos(ang * 3 + a2) + 0.04 * Math.sin(ang * 5 + a3);
      if (x > 8 && x < N - 9 && z > 8 && z < N - 9 && Math.hypot(dx, dz) < 0.92 + wobble) {
        const i = idx(x, z);
        land[i] = 1;
        isMain[i] = 1;
      }
    }

    // 1 a 3 ilhotas satélites de parque dentro do mapa limitado (mesmo esquema da História)
    const isletCount = 1 + Math.floor(islRng.next() * 3);
    const baseAngle = islRng.range(0, Math.PI * 2);
    const islets: { ix: number; iz: number; ir: number }[] = [];
    for (let k = 0; k < isletCount; k++) {
      const ang = baseAngle + k * ((Math.PI * 2) / isletCount) + islRng.range(-0.28, 0.28);
      const rPlace = N * islRng.range(0.39, 0.43);
      const ix = Math.round(cx0 + Math.cos(ang) * rPlace);
      const iz = Math.round(cz0 + Math.sin(ang) * rPlace);
      const ir = N * islRng.range(0.055, 0.082);
      if (ix < 10 || ix >= N - 10 || iz < 10 || iz >= N - 10) continue;
      const phase = islRng.range(0, Math.PI * 2);
      islets.push({ ix, iz, ir });
      for (let z = Math.max(4, Math.floor(iz - ir - 6)); z <= Math.min(N - 5, Math.ceil(iz + ir + 6)); z++) {
        for (let x = Math.max(4, Math.floor(ix - ir - 6)); x <= Math.min(N - 5, Math.ceil(ix + ir + 6)); x++) {
          const d = Math.hypot(x - ix, z - iz);
          const w = ir * 0.14 * Math.sin(Math.atan2(z - iz, x - ix) * 3 + phase);
          const i = idx(x, z);
          if (d < ir + w && !isMain[i]) {
            const dMain = Math.hypot((x - cx0) / rx, (z - cz0) / rz);
            if (dMain > 1.18) land[i] = 1;
          }
        }
      }
    }

    // BFS único a partir do mar para praia (A) e calçadão (S) em volta de TODAS as ilhas
    islandDist = new Int32Array(N * N).fill(-1);
    const q: number[] = [];
    for (let i = 0; i < N * N; i++) if (!land[i]) { islandDist[i] = 0; q.push(i); }
    let head = 0;
    while (head < q.length) {
      const i = q[head++];
      const x = i % N, z = (i / N) | 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = nz * N + nx;
        if (islandDist[ni] === -1) { islandDist[ni] = islandDist[i] + 1; q.push(ni); }
      }
    }

    for (let i = 0; i < N * N; i++) {
      const d = islandDist[i];
      if (d === 0) { cells[i] = 'M'; continue; }
      if (d <= 12) { cells[i] = 'A'; continue; } // areia larga 48 m (build 96)
      if (isMain[i] && d === 13) { cells[i] = 'S'; continue; }
      if (!isMain[i]) cells[i] = 'P';
    }

    // Caminhos em cruz nas ilhotas (igual à História)
    for (const isl of islets) {
      const span = Math.max(4, Math.floor(isl.ir * 0.8));
      for (let d = -span; d <= span; d++) {
        const x = isl.ix + d, z = isl.iz + d;
        if (x >= 0 && x < N && islandDist[idx(x, isl.iz)] > 12) cells[idx(x, isl.iz)] = 'S';
        if (z >= 0 && z < N && islandDist[idx(isl.ix, z)] > 12) cells[idx(isl.ix, z)] = 'S';
      }
      pois.push({ kind: 'parque', name: 'Ilhota', x: cellToWorld(isl.ix), z: cellToWorld(isl.iz) });
    }

    // Píer aleatório em N, S, L ou O partindo da costa real da ilha principal.
    // A raiz entra 14 células terra adentro (atravessa a areia
    // larga da build 96 até o calçadão): só carimba onde não
    // encosta em rua/lote (vizinhança proibida I-V/I-C do
    // validador) — a ponta sobre o mar nunca esbarra nisso.
    const pierCellOk = (x: number, z: number) => {
      for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        if ('VXC'.includes(cells[idx(nx, nz)])) return false;
      }
      return true;
    };
    const sides = ['N', 'S', 'L', 'O'] as const;
    const side = sides[Math.floor(islRng.next() * sides.length)];
    const pierLen = 28;
    const jitter = Math.round(islRng.range(-N * 0.14, N * 0.14));
    let px = Math.round(cx0), pz = Math.round(cz0);
    if (side === 'N' || side === 'S') {
      px = Math.max(16, Math.min(N - 17, Math.round(cx0 + jitter)));
      const step = side === 'S' ? -1 : 1;
      let startZ = side === 'S' ? N - 1 : 0;
      while (startZ >= 0 && startZ < N && !isMain[idx(px, startZ)]) startZ += step;
      for (let k = -14; k < pierLen; k++) {
        const z = startZ - step * k;
        if (z < 0 || z >= N) break;
        const halfW = k >= pierLen - 8 ? 3 : 1;
        for (let x = px - halfW; x <= px + halfW; x++) {
          if (x >= 0 && x < N && pierCellOk(x, z)) cells[idx(x, z)] = 'I';
        }
      }
      pz = Math.max(2, Math.min(N - 3, startZ - step * (pierLen - 6)));
    } else {
      pz = Math.max(16, Math.min(N - 17, Math.round(cz0 + jitter)));
      const step = side === 'L' ? -1 : 1;
      let startX = side === 'L' ? N - 1 : 0;
      while (startX >= 0 && startX < N && !isMain[idx(startX, pz)]) startX += step;
      for (let k = -14; k < pierLen; k++) {
        const x = startX - step * k;
        if (x < 0 || x >= N) break;
        const halfW = k >= pierLen - 8 ? 3 : 1;
        for (let z = pz - halfW; z <= pz + halfW; z++) {
          if (z >= 0 && z < N && pierCellOk(x, z)) cells[idx(x, z)] = 'I';
        }
      }
      px = Math.max(2, Math.min(N - 3, startX - step * (pierLen - 6)));
    }
    pois.push({ kind: 'pier', name: 'Píer', x: cellToWorld(px), z: cellToWorld(pz) });
    // Mesma limpeza da História: a máscara cortou rua/zebra
    // na costa nova (zebra V/S e pista isolada no mar).
    cleanupCoastRoads();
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
    // Na ilha, rotatória só no miolo: o anel não pode comer a
    // praia nem o calçadão da costa.
    if (islandDist && islandDist[idx(vx, hz)] < 22) continue;
    // Parque e ilha adjacente não têm pista, logo não têm
    // rotatória (o anel reintroduziria V no verde).
    if (patternId === 'historia' &&
        ['parque', 'ilha'].includes(historiaDistrictAt(vx, hz))) continue;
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
  // Rotatória cujo cruzamento a costa cortou nasce isolada
  // (anel de 80 células sem rua chegando): mesma limpeza.
  if (patternId !== 'historia') cleanupCoastRoads();

  // Pocket parks em lotes encostados na calçada (acesso garantido).
  for (let lz = 0; lz < N; lz += 6) for (let lx = 0; lx < N; lx += 6) {
    // Na ilha, o bairro residencial é o verde entre as casas;
    // comercial/industrial são densos (parque já é o distrito).
    const parkChance = patternId === 'historia'
      ? { residencial: 0.16, comercial: 0.05, industrial: 0.02, orla: 0.08, parque: 0, ilha: 0 }[historiaDistrictAt(lx + 3, lz + 3)]
      : pat.parkChance;
    if (!rng.chance(parkChance)) continue;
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
  let freeDistrictSeed = 0; for (let i = 0; i < seed.length; i++) freeDistrictSeed = (freeDistrictSeed * 31 + seed.charCodeAt(i)) >>> 0; freeDistrictSeed %= 97;
  const freeDistrictAt = (x: number, z: number): HistoriaDistrict => {
    const nx = x / Math.max(1, N);
    const nz = z / Math.max(1, N);
    const wobble = (fbm(x / 64 + freeDistrictSeed, z / 64, 71) - 0.5) * 0.16;
    if (nz < 0.24 + wobble * 0.4) return 'orla';
    const zone = fbm(x / 96 + freeDistrictSeed * 1.3, z / 96 + freeDistrictSeed * 0.7, 83);
    if (zone > 0.62) return 'industrial';
    if (zone < 0.36 || (nz < 0.42 + wobble && Math.abs(nx - 0.5) < 0.26)) return 'comercial';
    return 'residencial';
  };
  const heightAt = (x: number, z: number) => {
    let base: number;
    if (patternId === 'historia') {
      // Altura lê o distrito de longe (build 74): comercial
      // alto no centro-leste, orla média de frente pro mar,
      // residencial baixo, galpão industrial baixinho e largo.
      const district = historiaDistrictAt(Math.round(x), Math.round(z));
      if (district === 'comercial')
        base = Math.max(26, 92 - Math.hypot(x - 1240, z - 1240) * 0.09);
      else if (district === 'orla') base = 36;
      else if (district === 'industrial') base = 15;
      else base = 20; // residencial (parque/ilha não têm prédio)
    } else {
      const district = freeDistrictAt(Math.round(x), Math.round(z));
      if (district === 'comercial') base = 44;
      else if (district === 'orla') base = Math.max(24, 60 - Math.max(0, z - 72) * 0.22);
      else if (district === 'industrial') base = 14;
      else base = 16;
    }
    return Math.round(base * rng.range(0.55, 1.25));
  };
  for (let lz = 0; lz < N; lz += 6) for (let lx = 0; lx < N; lx += 6) {
    const district = patternId === 'historia'
      ? historiaDistrictAt(lx + 3, lz + 3)
      : freeDistrictAt(lx + 3, lz + 3);
    const buildingChance = district
      ? { residencial: 0.82, comercial: 0.92, industrial: 0.95, orla: 0.88, parque: 0, ilha: 0 }[district]
      : pat.buildingChance;
    if (!rng.chance(buildingChance)) continue;
    // Construções por distrito (build 75): o tipo manda no
    // modelo GLB, na footprint e na altura — residencial é casa/
    // sobrado baixo de telha, comercial mistura loja/mercado no
    // térreo com torre do kit de prédio, industrial é galpão/
    // fábrica largo. Orla segue o kit de prédio (é o kit dela) e
    // o Modo Livre não muda. palette vira a variante do atlas
    // (0-5: parede + telhado + detalhe) nas construções.
    let kind: { type: string; w: [number, number];
      d: [number, number]; h: [number, number]; roof: string } | null = null;
    if (district === 'residencial') {
      kind = rng.chance(0.55)
        ? { type: 'casa', w: [3, 4], d: [3, 4], h: [5.2, 6.8], roof: 'telhado' }
        : { type: 'sobrado', w: [3, 4], d: [3, 4], h: [8.4, 10.4], roof: 'telhado' };
    } else if (district === 'comercial') {
      const r = rng.next();
      if (r < 0.48)
        kind = { type: 'loja', w: [3, 4], d: [3, 4], h: [6.8, 8.6], roof: 'laje' };
      else if (r < 0.62)
        kind = { type: 'mercado', w: [4, 5], d: [4, 5], h: [8.5, 10.5], roof: 'telhado' };
      // resto: torre do kit de prédio (skyline do comercial)
    } else if (district === 'industrial') {
      kind = rng.chance(0.68)
        ? { type: 'galpao', w: [4, 5], d: [4, 5], h: [8.5, 11], roof: 'telhado' }
        : { type: 'fabrica', w: [4, 5], d: [4, 5], h: [14, 18], roof: 'telhado' };
    }
    // Galpão/fábrica/mercado ocupam o lote quase inteiro.
    const w = kind ? rng.int(kind.w[0], kind.w[1])
      : district === 'industrial' ? rng.int(4, 5) : rng.int(3, 5);
    const d = kind ? rng.int(kind.d[0], kind.d[1])
      : district === 'industrial' ? rng.int(4, 5) : rng.int(3, 5);
    const bx = lx + rng.int(0, 6 - w), bz = lz + rng.int(0, 6 - d);
    // Prédio inteiro dentro de um chunk (streaming/colisão simples).
    if (Math.floor(bx / CH) !== Math.floor((bx + w - 1) / CH) ||
        Math.floor(bz / CH) !== Math.floor((bz + d - 1) / CH)) continue;
    let allC = true;
    for (let z = bz; z < bz + d && allC; z++)
      for (let x = bx; x < bx + w; x++)
        if (cells[idx(x, z)] !== 'C') { allC = false; break; }
    if (!allC) continue;
    const h = kind
      ? Math.round(rng.range(kind.h[0], kind.h[1]) * 10) / 10
      : heightAt(bx + w / 2, bz + d / 2);
    buildings.push({
      x: bx, z: bz, w, d, h,
      type: kind ? kind.type
        : h > 45 ? 'torre' : h > 22 ? 'residencial' : 'baixo',
      palette: kind ? rng.int(0, 5)
        : district === 'industrial'
          ? rng.int(pat.palette.length - 3, pat.palette.length - 1)
          : rng.int(0, pat.palette.length - 1),
      roof: kind ? kind.roof
        : rng.pick(['caixa-dagua', 'laje', 'laje', 'antena']),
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
  const prop = (kind: string, gx: number, gz: number, seed = rng.int(0, 999)) => {
    // Build 96: árvore/palmeira nunca nasce dentro da água nem
    // na areia molhada (prints do Luan: fileira de árvore no
    // mar). O jitter/companheira do bosque podia empurrar a
    // candidata pra célula vizinha M/A; a guarda lê a célula
    // FINAL do prop. Palmeira na areia só na parte seca, perto
    // do calçadão (vizinho S ou dist > 8 da água).
    if (kind === 'arvore' || kind === 'palmeira') {
      const cx = Math.floor(gx), cz = Math.floor(gz);
      const cell = charAt(cx, cz);
      if (kind === 'arvore' && !'SPE'.includes(cell)) return;
      if (kind === 'palmeira' && !'SPA'.includes(cell)) return;
      if (cell === 'A') {
        const dry = charAt(cx, cz + 1) === 'S' ||
          charAt(cx, cz - 1) === 'S' || charAt(cx + 1, cz) === 'S' ||
          charAt(cx - 1, cz) === 'S' ||
          (islandDist ? islandDist[idx(cx, cz)] > 8 : false);
        if (!dry) return;
      }
    }
    props.push({ kind, gx, gz, seed });
  };
  const food = (kind: string, gx: number, gz: number, y = 0.4) =>
    foods.push({ kind, gx, gz, y });

  for (let cz = 0; cz < N; cz++) for (let cx = 0; cx < N; cx++) {
    const char = cells[idx(cx, cz)];
    // Clareiras dos lugares da fatia jogável: nenhuma árvore
    // nasce dentro do correio, do ninho ou em cima dos
    // personagens (células dos POIs da build 74).
    if (patternId === 'historia' && HISTORIA_CLEARINGS.some(
      ([px, pz, r]) => Math.hypot(cx - px, cz - pz) < r)) continue;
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
        // Floresta (build 86): grade regular de 16 m com jitter
        // mínimo lia maquete (fileiras de árvore espaçada, print
        // do Luan). Agora a candidata nasce a cada 3 células com
        // jitter de quase meia célula, e um campo de bosques
        // (fbm determinístico) decide onde adensa e onde abre
        // clareira: trecho denso ganha árvore companheira
        // deslocada, clareira fica rala. Árvore longe da calçada
        // (a de rua já ocupa a gola vizinha).
        const treeStep = 3;
        if (cx % treeStep === 0 && cz % treeStep === 0 &&
            n !== 'S' && s !== 'S' && w !== 'S' && e !== 'S') {
          const grove = fbm(cx / 55, cz / 55, 91);
          const keep = patternId === 'historia'
            ? 0.30 + 0.70 * grove
            : 0.65 + 0.35 * grove;
          if (hash2(cx, cz, 92) < keep) {
            prop('arvore',
              gx + (hash2(cx, cz, 93) - 0.5) * 0.9,
              gz + (hash2(cx, cz, 94) - 0.5) * 0.9);
            // Companheira no bosque denso, fora da grade.
            if (grove > 0.62 && hash2(cx, cz, 95) < 0.55 &&
                charAt(cx + 1, cz + 1) === 'P')
              prop('arvore',
                gx + 1.1 + (hash2(cx, cz, 96) - 0.5) * 0.7,
                gz + 1.1 + (hash2(cx, cz, 97) - 0.5) * 0.7);
          }
        }
        // Banco só em célula livre de árvore (nem colado numa): a copa
        // da árvore ocupa quase uma célula inteira.
        let nearTree = false;
        for (let dz = -1; dz <= 1 && !nearTree; dz++)
          for (let dx = -1; dx <= 1; dx++)
            if ((cx + dx) % treeStep === 0 && (cz + dz) % treeStep === 0) { nearTree = true; break; }
        if (!nearTree && (n === 'S' || s === 'S' || w === 'S' || e === 'S') &&
            (cx + cz) % 8 === 4)
          prop('banco', gx, gz, rng.int(0, 3));
        if (rng.chance(patternId === 'historia' ? 0.0012 : 0.004))
          food(rng.pick(pat.foods), gx, gz);
      }
    } else if (char === 'A') {
      // Guarda-sol só na areia seca (build 96), longe da água.
      const drySand = islandDist ? islandDist[idx(cx, cz)] > 3 : true;
      if (drySand && cx % 4 === 2 && cz % 4 === 2)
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

  // Relevo (build 84; urbanização por bairro na 86): UM motor
  // angular pros dois modos (world/relief.ts) e o resultado
  // entra no JSON do mapa (heights no manifest) junto com o
  // grid — não é pós-processamento. Livre sorteia as mesas
  // pela seed; História usa as mesas autorais. Calculado
  // antes dos chunks pra comida e poleiro nascerem na altura.
  const reliefPlan = patternId === 'historia'
    ? null : planRelief(patternId, seed);
  // Build 86: casa/sobrado planifica o lote inteiro (quintal
  // junto); prédio/construção grande, só a footprint.
  const reliefLots: ReliefLot[] = buildings.map(b => ({
    x: b.x, z: b.z, w: b.w, d: b.d,
    yard: b.type === 'casa' || b.type === 'sobrado' ? 2 : 0,
  }));
  const freeRelief = reliefPlan
    ? computeFreeHeights(cells, N, patternId, reliefPlan, reliefLots, rbRects) : null;
  const heights = patternId === 'historia' && islandDist
    ? computeHistoriaHeights(cells, islandDist, N, reliefLots, rbRects)
    : freeRelief?.heights;
  const terrainYAtCell = (gx: number, gz: number) => heights
    ? levelToHeight(heights[
        Math.max(0, Math.min(N - 1, Math.floor(gz))) * N +
        Math.max(0, Math.min(N - 1, Math.floor(gx)))])
    : 0;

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
      x: f.gx - chunk.chunk[0] * CH, z: f.gz - chunk.chunk[1] * CH,
      // y é altura absoluta no mundo: soma o terreno (comida de
      // telhado sobe junto com o prédio, a de chão com o morro).
      // Praia/mar/píer ficam no perfil deles (terreno <= 0,2 m).
      y: f.y + Math.max(0, terrainYAtCell(f.gx, f.gz)),
    });
  }
  for (const p of perches) {
    const chunk = chunkOf(p.x, p.z);
    chunk.perches.push({
      x: p.x - chunk.chunk[0] * CH, z: p.z - chunk.chunk[1] * CH,
      y: p.y + Math.max(0, terrainYAtCell(p.x, p.z)),
    });
  }

  const spawn = patternId === 'historia'
    ? { x: cellToWorld(560), y: 64, z: cellToWorld(1360), heading: Math.PI } // ninho no Parque do Ninho; o main acorda pousado nele
    : { x: cellToWorld(190), y: 56, z: cellToWorld(32), heading: 0 }; // sobre o mar, rumo ao píer e à cidade (build 83: morro atrás da orla)
  const manifest: CityManifest = {
    schemaVersion: CITY_SCHEMA_VERSION,
    legend: { ...CELL_LEGEND },
    id: patternId, pattern: patternId, name: pat.name, seed,
    cellSize: CS, size: N, chunkCells: CH, spawn,
    cells: grid, heights,
    relief: reliefPlan && freeRelief ? {
      type: reliefPlan.type.id, label: reliefPlan.type.label,
      maxHeight: freeRelief.maxHeight,
    } : undefined,
    pois,
    sky: pat.sky, fog: pat.fog, sun: pat.sun, ground: pat.ground,
  };
  setCityCells(prevCells);
  return { manifest, chunks };
}

// Retângulos dos lugares autorais da Cidade Grande (células):
// rotatória sorteada não pode cair em cima deles.
const HISTORIA_POI_RECTS: [number, number, number, number][] = [
  [1288, 1680, 24, 320], [1160, 1660, 40, 28], [1260, 1060, 40, 20],
  [1120, 1220, 44, 32], [1020, 860, 40, 40], [400, 760, 36, 24],
  [1330, 500, 40, 28], [620, 500, 64, 56], [280, 1020, 40, 40],
  [0, 1100, 1150, 1100], // Parque do Ninho inteiro
];

// Clareiras sem prop nos lugares autorais (células):
// correio, ninho, Dona Cida, neto e farol (build 75).
const HISTORIA_CLEARINGS: [number, number, number][] = [
  [639, 1292, 5], [560, 1360, 4], [750, 1091, 3], [951, 990, 3],
  [1620, 2090, 6], // farol da Ilha do Farol (build 75)
];

// ---------- forma da ilha (build 74) ----------
// Ruído de valor determinístico (hash inteiro, sem seed do
// jogador): o contorno é autoral e fixo, igual pra todo mundo.
// Lóbulos elípticos unidos + deslocamento por fbm dão a costa
// gordinha e irregular; os cortes cavam a baía do leste e o
// recorte do noroeste. Coordenadas em células (2.304 = 9,2 km).
function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) +
    Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) & 0xffff) / 65535;
}
function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, seed: number): number {
  return valueNoise(x, y, seed) * 0.55 +
    valueNoise(x * 2.1, y * 2.1, seed + 1) * 0.3 +
    valueNoise(x * 4.3, y * 4.3, seed + 2) * 0.15;
}
// [cx, cz, rx, rz, seed do ruído, amplitude do deslocamento]
const HISTORIA_LOBES: [number, number, number, number, number, number][] = [
  [880, 1150, 700, 800, 7, 0.17],   // miolo da ilha principal
  [480, 860, 400, 470, 11, 0.18],   // ombro oeste (residencial)
  [580, 1600, 480, 520, 13, 0.17],  // sudoeste pesado (Parque do Ninho)
  [1290, 580, 460, 390, 17, 0.16],  // ombro nordeste (industrial)
  [1240, 1240, 480, 580, 19, 0.16], // centro-leste (comercial/orla)
  [2010, 950, 225, 205, 23, 0.19],  // Ilha do Descanso
  [2020, 1580, 270, 240, 29, 0.18], // Ilha do Ninho (final)
  [1620, 2090, 205, 155, 31, 0.19], // Ilha do Farol
];
const HISTORIA_CARVES: [number, number, number, number, number, number][] = [
  [1640, 1010, 270, 250, 37, 0.15], // baía funda do leste
  [300, 300, 360, 300, 41, 0.15],   // recorte do noroeste
];
export const HISTORIA_ISLAND_CENTERS: [number, number][] = [
  [2010, 950], [2020, 1580], [1620, 2090],
];
function lobeContains(
  lobe: [number, number, number, number, number, number], x: number, z: number,
): boolean {
  const [cx, cz, rx, rz, seed, amp] = lobe;
  if (Math.abs(x - cx) > rx * 1.4 || Math.abs(z - cz) > rz * 1.4) return false;
  const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
  if (d > 1.35) return false;
  const n = (fbm(x / 260, z / 260, seed) - 0.5) * 2 * amp +
    (fbm(x / 70, z / 70, seed + 3) - 0.5) * 2 * amp * 0.45;
  return d < 1 + n;
}
export function historiaLandAt(x: number, z: number): boolean {
  if (!HISTORIA_LOBES.some(lobe => lobeContains(lobe, x, z))) return false;
  return !HISTORIA_CARVES.some(lobe => lobeContains(lobe, x, z));
}

export type HistoriaDistrict =
  'parque' | 'residencial' | 'comercial' | 'industrial' | 'orla' | 'ilha';
// Distritos da proposta v5, com fronteira ondulada por ruído
// (bairro de verdade não termina em régua). Fora da ilha
// principal o distrito é 'ilha' (adjacentes) ou o que a
// posição disser — quem chama só usa em célula de terra.
export function historiaDistrictAt(x: number, z: number): HistoriaDistrict {
  for (const [cx, cz] of HISTORIA_ISLAND_CENTERS)
    // Perto do centro da adjacente MAS fora da ilha principal:
    // a costa leste principal passa a menos de 330 células da
    // Ilha do Descanso e continua sendo cidade, não ilha.
    if (Math.hypot(x - cx, z - cz) < 330 &&
        !HISTORIA_LOBES.slice(0, 5).some(lobe => lobeContains(lobe, x, z)))
      return 'ilha';
  const w = (fbm(x / 300, z / 300, 53) - 0.5) * 260;
  const parkD = ((x - 560) / 540) ** 2 + ((z - 1650) / 500) ** 2;
  if (parkD < 1 + (fbm(x / 220, z / 220, 59) - 0.5) * 0.4) return 'parque';
  if (x > 1060 + w && z < 800 + w * 0.5) return 'industrial';
  if (z > 1680 + w * 0.5 && x > 880) return 'orla';
  if (x > 900 + w && z >= 700) return 'comercial';
  return 'residencial';
}


// ---------- relevo da História (build 84; bairro na 86) ----------
// Mesmas mesas/patamares do Modo Livre, só que autorais
// (HISTORIA_MESAS em world/relief.ts): distrito urbanizado em
// patamar por bairro (transição a 10°, industrial/periferia
// a 20°), orla baixa, Parque do Ninho como praça da cidade,
// Ilha do Farol em terraços e a Ilha do Ninho como montanha
// de terraços a 45°/60° até ~58 m. O teto
// da costa é um plano reto: a altura permitida sobe a 20°
// conforme a célula se afasta do mar (60° na ilha montanhosa),
// então perto da praia é baixo e longe é montanhoso, sem
// easing. Lote de prédio vira patamar (terraço de 90°), píer
// fica em 0 e ninho/correio/farol assentam em platô autoral.
export function computeHistoriaHeights(
  cells: string[], islandDist: Int32Array, N: number,
  lots: ReliefLot[] = [], roundabouts: [number, number, number, number][] = [],
): Uint8Array {
  return computeReliefHeights(cells, N, HISTORIA_MESAS, {
    lots, roundabouts,
    pins: HISTORIA_PINS,
    // Build 86: mesmo motor, mesma urbanização — bairro de
    // 96 células em patamar, transição a 10° entre bairros e
    // a 20° encostando na periferia (industrial nordeste e
    // anel de fora da cidade). Ilha/montanha/parque sem
    // urbanização não são planificados.
    urban: {
      blockCells: 96,
      transitionCells: 8,
      angle: 10,
      peripheryAngle: 20,
      isUrban: cell => 'CVXSE'.includes(cell),
      isPeriphery: (cx, cz) =>
        (cx > 1100 && cz < 850) ||
        Math.hypot(cx - 1152, cz - 1152) > 950,
      // Ilha adjacente não é bairro: Descanso, Farol e a
      // montanha do Ninho mantêm os terraços autorais.
      urbanBlockAt: (cx, cz) =>
        cx < 1700 && !(cx > 1400 && cz > 1900),
    },
    capAt: (x, z) => {
      const dist = islandDist[z * N + x];
      const box = HISTORIA_MOUNTAIN_BOX;
      const mountain = x >= box.x0 && x < box.x1 &&
        z >= box.z0 && z < box.z1;
      // Build 96: perto da praia é tudo nível do mar — areia
      // (12 células), calçadão e mais ~110 m planos em 0
      // (dist <= 40); só depois o teto sobe a 10°. A ilha
      // montanhosa mantém terraço perto da praia, mas também
      // ganha respiro plano atrás da areia (dist <= 20).
      return mountain
        ? Math.max(0, dist - 20) * risePerCell(60)
        : Math.max(0, dist - 40) * risePerCell(10);
    },
    pinnedAt: (cell, x, z) => {
      if (cell === 'I') return 0; // píer: deck em altura absoluta
      if (cell === 'A')
        // Areia plana no nível do mar (build 96): 0,25 m na
        // faixa larga inteira; dist <= 2 é areia molhada em 0.
        return islandDist[z * N + x] <= 2 ? 0 : 0.25;
      if (cell === 'M') return -1.5; // fundo do mar
      return null;
    },
  }).heights;
}

// Prop sólido só no tipo permitido; nada sólido em V/X/M/C.
const PROP_CELLS: Record<string, string> = {
  'arvore': 'SPE', // build 96: nunca M/A (água/areia molhada)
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
  // Relevo angular (build 84), mesma regra pros dois modos:
  // altura por célula no manifest, píer em 0, rua nunca passa
  // de 20° entre células vizinhas (carro sobe ladeira forte,
  // não parede), terra nunca passa de 60° (face de montanha;
  // degrau de terraço de lote fica abaixo disso) e teto de
  // 60 m (topo da montanha da Ilha do Ninho a 58 m).
  if (manifest.heights) {
    if (manifest.heights.length !== N * N)
      errors.push('heights com tamanho errado');
    else {
      let flatErrors = 0, slopeErrors = 0, maxLevel = 0;
      for (let i = 0; i < N * N; i++) {
        const level = manifest.heights[i];
        if (level > maxLevel) maxLevel = level;
        if (manifest.cells[i] === 'I' &&
            level !== HEIGHT_FLAT_LEVEL && flatErrors++ < 8)
          errors.push(`píer fora do nível 0 em ${i % N},${Math.floor(i / N)}`);
        const x = i % N, z = Math.floor(i / N);
        for (const j of [x + 1 < N ? i + 1 : -1, z + 1 < N ? i + N : -1]) {
          if (j < 0) continue;
          // Costa (mar/areia) e píer têm perfil próprio.
          if ('MAI'.includes(manifest.cells[i]) ||
              'MAI'.includes(manifest.cells[j])) continue;
          const street = 'VX'.includes(manifest.cells[i]) &&
            'VX'.includes(manifest.cells[j]);
          // Níveis de 0,25 m por célula de 4 m: 20° = 5,8
          // níveis, 60° = 27,7 (folga pra quantização). Lote
          // (C) é o terraço de 90° da paleta: o degrau contra a
          // rua em ladeira é a base/muro de arrimo do prédio
          // (build 85, patamar no ponto alto do lote), então o
          // teto é bem maior — só barra absurdo de geração.
          const lot = manifest.cells[i] === 'C' ||
            manifest.cells[j] === 'C';
          const slopeCap = street ? 7 : lot ? 80 : 30;
          if (Math.abs(level - manifest.heights[j]) > slopeCap &&
              slopeErrors++ < 8)
            errors.push(
              `declive fora da paleta em ${x},${z}: ` +
              `${level} -> ${manifest.heights[j]}`);
        }
      }
      if (maxLevel > HEIGHT_FLAT_LEVEL + 240) // teto 60 m
        errors.push(`morro alto demais: nível ${maxLevel}`);
    }
  }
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
    // Maior componente (a primeira célula pode cair numa ilhota).
    const seenAll = new Uint8Array(N * N);
    let largest = 0, total = 0;
    for (let start = 0; start < N * N; start++) {
      if (!types.includes(cells[start])) continue;
      total++;
      if (seenAll[start]) continue;
      let size = 0;
      const queue = [start];
      seenAll[start] = 1;
      while (queue.length) {
        const i = queue.pop()!;
        size++;
        const x = i % N, z = Math.floor(i / N);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
          const ni = nz * N + nx;
          if (!seenAll[ni] && types.includes(cells[ni])) {
            seenAll[ni] = 1; queue.push(ni);
          }
        }
      }
      if (size > largest) largest = size;
    }
    if (!total) { errors.push(`sem células ${label}`); return; }
    if (largest < total * minRatio)
      errors.push(`${label} desconectada: ${largest}/${total}`);
  };
  connectivity('VX', 'pista', 0.99);
  // Ilha principal + ilhotas separadas pelo mar de propósito
  // (chega voando), na História e no Modo Livre (PR #46): a
  // calçada da ilha principal é o componente grande, o resto
  // é ilhota.
  connectivity('SPAIEX', 'calçada', 0.6);
  return errors;
}
