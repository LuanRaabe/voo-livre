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
import { heightToLevel, levelToHeight, HEIGHT_FLAT_LEVEL } from './terrain';
import { planRelief, computeFreeHeights } from './relief';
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
  // Build 74: a História não tem mais faixas retas de orla ao
  // norte — a Cidade Grande vira uma ilha gordinha de costa
  // irregular (máscara de ruído aplicada depois das ruas, seção
  // "ilha da História" abaixo), com praia em volta de tudo.
  const beach = patternId === 'orla'
    ? { sea: 48, sand: 64, avenue: 64, verticalFrom: 71, restFrom: 72, wideFrom: 136, pierX: 190 }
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
  // a costa ganha anel de praia A (5 células = 20 m) e calçadão
  // S logo atrás, então nenhuma pista encosta na areia e rua
  // que chegaria ao mar termina no calçadão. Gerado aqui, fora
  // do runtime: o jogo só carrega o grid JSON por chunks, como
  // sempre. Distritos (historiaDistrictAt) mandam em altura,
  // densidade e parque; as ilhas adjacentes são parque puro,
  // sem rua nem prédio — voo sobre o mar pra chegar.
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
      if (d <= 5) { cells[i] = 'A'; continue; }        // praia em volta da ilha
      if (d === 6) { cells[i] = 'S'; continue; }       // calçadão da costa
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
      // (o calçadão da costa, d === 6, fica pra pousar e andar).
      if (district === 'ilha' && 'VXS'.includes(cells[i])) cells[i] = 'P';
    }
    // Caminhos em cruz pelo meio de cada ilha adjacente.
    for (const [cx, cz] of HISTORIA_ISLAND_CENTERS) {
      for (let x = cx - 260; x <= cx + 260; x++)
        for (const z of [cz, cz + 1])
          if (x >= 0 && x < N && islandDist[idx(x, z)] > 6) cells[idx(x, z)] = 'S';
      for (let z = cz - 240; z <= cz + 240; z++)
        for (const x of [cx, cx + 1])
          if (z >= 0 && z < N && islandDist[idx(x, z)] > 6) cells[idx(x, z)] = 'S';
    }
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
    // Na ilha, rotatória só no miolo: o anel não pode comer a
    // praia nem o calçadão da costa.
    if (islandDist && islandDist[idx(vx, hz)] < 14) continue;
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
  const heightAt = (x: number, z: number) => {
    let base: number;
    if (patternId === 'orla') base = Math.max(9, 62 - Math.max(0, z - 72) * 0.22);
    else if (patternId === 'historia') {
      // Altura lê o distrito de longe (build 74): comercial
      // alto no centro-leste, orla média de frente pro mar,
      // residencial baixo, galpão industrial baixinho e largo.
      const district = historiaDistrictAt(Math.round(x), Math.round(z));
      if (district === 'comercial')
        base = Math.max(26, 92 - Math.hypot(x - 1240, z - 1240) * 0.09);
      else if (district === 'orla') base = 36;
      else if (district === 'industrial') base = 15;
      else base = 20; // residencial (parque/ilha não têm prédio)
    }
    else { const d = Math.hypot(x - N / 2, z - N / 2); base = Math.max(14, 78 - d * 0.27); }
    return Math.round(base * rng.range(0.55, 1.25));
  };
  for (let lz = 0; lz < N; lz += 6) for (let lx = 0; lx < N; lx += 6) {
    const district = patternId === 'historia' ? historiaDistrictAt(lx + 3, lz + 3) : null;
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
  const prop = (kind: string, gx: number, gz: number, seed = rng.int(0, 999)) =>
    props.push({ kind, gx, gz, seed });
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
        // Árvore do parque longe da calçada: a árvore de rua já ocupa
        // a gola da calçada vizinha e as copas se sobreporiam. Na
        // ilha o verde é enorme (Parque do Ninho + ilhas), então a
        // grade espaça pra não explodir prop/chunk.
        const treeStep = patternId === 'historia' ? 4 : 3;
        if (cx % treeStep === 0 && cz % treeStep === 0 &&
            n !== 'S' && s !== 'S' && w !== 'S' && e !== 'S')
          prop('arvore', gx + rng.range(-0.2, 0.2), gz + rng.range(-0.2, 0.2));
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

  // Relevo: História segue o piloto autoral (build 79); Modo
  // Livre sorteia o tipo pela seed (build 82, world/relief.ts e
  // docs/RELEVO-LIVRE.md). Calculado antes dos chunks pra comida
  // e poleiro nascerem já na altura do terreno/telhado.
  const reliefPlan = patternId === 'historia'
    ? null : planRelief(patternId, seed);
  const freeRelief = reliefPlan
    ? computeFreeHeights(cells, N, patternId, reliefPlan, buildings) : null;
  const heights = patternId === 'historia' && islandDist
    ? computeHistoriaHeights(cells, islandDist, N)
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

  const spawn = patternId === 'orla'
    ? { x: cellToWorld(190), y: 56, z: cellToWorld(32), heading: 0 } // sobre o mar, rumo ao píer e à cidade (build 83: morro atrás da orla)
    : patternId === 'historia'
      ? { x: cellToWorld(560), y: 64, z: cellToWorld(1360), heading: Math.PI } // ninho no Parque do Ninho; o main acorda pousado nele
      : { x: cellToWorld(190), y: 92, z: cellToWorld(240), heading: Math.PI }; // build 83: acima dos morros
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


// ---------- relevo piloto (build 79) ----------
// Altura por célula gerada fora do runtime, igual à ilha: o jogo
// só lê o nível do manifest. Piloto em dois lugares pro Luan
// julgar antes de espalhar: Parque do Ninho (morro largo de
// parque, ninho/correio na borda norte baixa) e Ilha do Farol
// (subida até o farol num platô). Distrito construído achata:
// pista/zebra/lote/especial/píer ficam em 0 e a máscara borrada
// faz a encosta descer suave até a rua, sem degrau. Trilha de
// calçada no parque/ilha acompanha o morro (pedestre lê o
// terreno). Costa do piloto: areia sobe da água pro calçadão e
// o fundo do mar desce, pra praia ler como praia.
const RELEVO_HILLS: [number, number, number, number, number, number][] = [
  // [cx, cz, rx, rz, amplitude m, seed do ruído] em células
  [560, 1660, 430, 400, 15, 71],  // Parque do Ninho (miolo sul)
  [360, 1480, 250, 230, 9, 73],   // ombro oeste do parque
  [1620, 2090, 195, 155, 21, 79], // Ilha do Farol
];
// Caixas do piloto (x0, z0, x1, z1): fora delas, plano.
const RELEVO_BOXES: [number, number, number, number][] = [
  [0, 1020, 1180, 2304],    // Parque do Ninho + costa sudoeste
  [1330, 1820, 1920, 2304], // Ilha do Farol + mar em volta
];
// Platôs achatados nos lugares autorais: [cx, cz, raio] — a
// altura do centro vale pra clareira inteira (ninho, correio,
// farol assentam planos, sem enterrar um lado).
const RELEVO_PLATEAUS: [number, number, number][] = [
  [560, 1360, 16],  // ninho
  [639, 1292, 14],  // correio
  [1620, 2090, 13], // farol + casinha
];

function boxBlurField(
  src: Float32Array, w: number, d: number, radius: number,
): Float32Array {
  // Borra separável com janela deslizante (O(w*d) por passada):
  // a caixa do piloto tem ~1,5M células e o gerador também roda
  // no navegador quando o manifest oficial falta.
  const tmp = new Float32Array(w * d);
  const out = new Float32Array(w * d);
  for (let z = 0; z < d; z++) {
    let acc = 0;
    for (let x = -radius; x <= radius; x++)
      acc += src[z * w + Math.max(0, Math.min(w - 1, x))];
    for (let x = 0; x < w; x++) {
      tmp[z * w + x] = acc / (2 * radius + 1);
      const xa = Math.max(0, Math.min(w - 1, x - radius));
      const xb = Math.max(0, Math.min(w - 1, x + radius + 1));
      acc += src[z * w + xb] - src[z * w + xa];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let z = -radius; z <= radius; z++)
      acc += tmp[Math.max(0, Math.min(d - 1, z)) * w + x];
    for (let z = 0; z < d; z++) {
      out[z * w + x] = acc / (2 * radius + 1);
      const za = Math.max(0, Math.min(d - 1, z - radius));
      const zb = Math.max(0, Math.min(d - 1, z + radius + 1));
      acc += tmp[zb * w + x] - tmp[za * w + x];
    }
  }
  return out;
}

export function computeHistoriaHeights(
  cells: string[], islandDist: Int32Array, N: number,
): Uint8Array {
  const levels = new Uint8Array(N * N).fill(HEIGHT_FLAT_LEVEL);
  for (const [bx0, bz0, bx1, bz1] of RELEVO_BOXES) {
    const x0 = Math.max(0, bx0), z0 = Math.max(0, bz0);
    const x1 = Math.min(N, bx1), z1 = Math.min(N, bz1);
    const w = x1 - x0, d = z1 - z0;
    const raw = new Float32Array(w * d);
    const mask = new Float32Array(w * d);
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const i = z * N + x, li = (z - z0) * w + (x - x0);
      const cell = cells[i];
      // Máscara do distrito achatado: construído/pista em 0,
      // verde/areia/trilha livres pra subir.
      mask[li] = 'VXCEI'.includes(cell) ? 0 : 1;
      let h = 0;
      for (const [cx, cz, rx, rz, amp, seed] of RELEVO_HILLS) {
        const dist = Math.hypot((x - cx) / rx, (z - cz) / rz);
        if (dist >= 1) continue;
        const fall = 1 - dist * dist * (3 - 2 * dist); // smoothstep invertido
        const rough = 0.72 + 0.5 * fbm(x / 85, z / 85, seed);
        h = Math.max(h, amp * fall * rough);
      }
      // Borda da caixa do piloto: fundo/praia desvanecem pra não
      // deixar linha de penhasco no mar onde o piloto termina.
      const edge = Math.min(x - x0, x1 - 1 - x, z - z0, z1 - 1 - z, 60) / 60;
      if (cell === 'A') {
        // Praia: sobe da linha da água (dist 1) pro calçadão
        // (dist 5), sem passar da encosta do morro.
        h = Math.max(h, (0.15 + islandDist[i] * 0.22) * edge);
      } else if (cell === 'M') {
        h = -1.75 * edge; // fundo do mar da costa do piloto
      }
      raw[li] = h;
    }
    // Encosta desce até a rua: máscara borrada (40 m) multiplica
    // o morro; depois o campo borra leve pra tirar o ruído fino.
    const maskBlur = boxBlurField(boxBlurField(mask, w, d, 10), w, d, 10);
    for (let li = 0; li < w * d; li++)
      if (raw[li] > 0) raw[li] *= maskBlur[li];
    let field = boxBlurField(boxBlurField(raw, w, d, 3), w, d, 3);
    // Platôs autorais: altura do centro, com borda suave.
    for (const [cx, cz, r] of RELEVO_PLATEAUS) {
      if (cx < x0 || cx >= x1 || cz < z0 || cz >= z1) continue;
      const centerH = field[(cz - z0) * w + (cx - x0)];
      for (let z = Math.max(z0, cz - r * 2); z < Math.min(z1, cz + r * 2); z++)
        for (let x = Math.max(x0, cx - r * 2); x < Math.min(x1, cx + r * 2); x++) {
          const dist = Math.hypot(x - cx, z - cz);
          if (dist >= r * 2) continue;
          const t = dist <= r ? 1 : 1 - (dist - r) / r;
          const li = (z - z0) * w + (x - x0);
          field[li] = field[li] + (centerH - field[li]) * t * t * (3 - 2 * t);
        }
    }
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const i = z * N + x;
      // Construído/pista exatamente em 0, sempre.
      const h = 'VXCEI'.includes(cells[i])
        ? 0 : field[(z - z0) * w + (x - x0)];
      levels[i] = heightToLevel(h);
    }
  }
  return levels;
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
  // Relevo: nível por célula e morro dentro do orçamento.
  // História (build 79): construído/pista exatamente em 0.
  // Livre (builds 82-83): bairro inteiro acompanha o campo base,
  // então a regra vira declive limitado entre células vizinhas
  // de terra (rua/prédio não podem virar penhasco) e píer em 0.
  if (manifest.heights) {
    if (manifest.heights.length !== N * N)
      errors.push('heights com tamanho errado');
    else {
      let flatErrors = 0, slopeErrors = 0, maxLevel = 0;
      for (let i = 0; i < N * N; i++) {
        const level = manifest.heights[i];
        if (level > maxLevel) maxLevel = level;
        if (manifest.pattern === 'historia' &&
            'VXCEI'.includes(manifest.cells[i]) &&
            level !== HEIGHT_FLAT_LEVEL && flatErrors++ < 8)
          errors.push(`relevo em célula construída/pista ${i % N},${Math.floor(i / N)}`);
        if (manifest.pattern !== 'historia') {
          if (manifest.cells[i] === 'I' &&
              level !== HEIGHT_FLAT_LEVEL && flatErrors++ < 8)
            errors.push(`píer fora do nível 0 em ${i % N},${Math.floor(i / N)}`);
          const x = i % N, z = Math.floor(i / N);
          for (const j of [x + 1 < N ? i + 1 : -1, z + 1 < N ? i + N : -1]) {
            if (j < 0) continue;
            // Costa (mar/areia) tem perfil próprio, fora da regra.
            if ('MA'.includes(manifest.cells[i]) ||
                'MA'.includes(manifest.cells[j])) continue;
            // Encostado em lote o degrau é talude de terraço
            // (build 83): teto maior, mas ainda sem paredão.
            const slopeCap = manifest.cells[i] === 'C' ||
              manifest.cells[j] === 'C' ? 8 : 6;
            if (Math.abs(level - manifest.heights[j]) > slopeCap &&
                slopeErrors++ < 8)
              errors.push(
                `declive forte demais em ${x},${z}: ` +
                `${level} -> ${manifest.heights[j]}`);
          }
        }
      }
      if (maxLevel > HEIGHT_FLAT_LEVEL + 190) // teto 47,5 m (build 83)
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
  // Na ilha da História as três ilhas adjacentes são separadas
  // pelo mar de propósito (chega voando): a calçada da ilha
  // principal é o componente grande, o resto é ilha.
  connectivity('SPAIEX', 'calçada', manifest.pattern === 'historia' ? 0.6 : 0.95);
  return errors;
}
