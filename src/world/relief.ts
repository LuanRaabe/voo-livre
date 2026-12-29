// Motor de relevo angular (build 84): UM motor pros dois modos,
// e o resultado faz parte do JSON do mapa (altura por célula no
// manifest, nível de 0,25 m — terrain.ts/cityTypes.ts), gerado
// junto com a cidade em world/generator.ts. Nada de
// pós-processamento de build nem de campo suave: o jogo tem
// estética de ângulos retos, então o relevo também.
//
// A peça básica é a MESA: um patamar retangular plano no topo e
// rampas retas descendo nos quatro lados num ângulo PREDEFINIDO
// da paleta do Luan — 10, 20, 30, 45, 60 ou 90 graus. Sem
// smoothstep, sem easing, sem borra: a altura fora do patamar é
// H - distância × tan(ângulo), uma reta até o chão, com quina
// viva onde a rampa encontra o patamar e onde duas mesas se
// cruzam (o campo é o máximo das mesas, nunca a soma — somar
// rampas criaria ângulo fora da paleta).
//
// Onde cada ângulo mora:
// - 10° rua em morro comum; 20° ladeira forte (carro sobe e
//   desce inclinado, ver gameplay/cars.ts);
// - 30° encosta de parque (o miolo do parque sobe a 30° a
//   partir da borda, sem encostar na rua);
// - 45°/60° face de montanha (terraços da Ilha do Ninho);
// - 90° degrau de terraço: patamar de lote de prédio contra a
//   rua em ladeira, com muro de arrimo desenhado
//   (world/chunkBuilder.ts) — rua nunca é 90°.
//
// Longe da praia é mais montanhoso: na Orla um teto reto de
// 10° a partir da avenida beira-mar limita a altura perto da
// areia; na História o teto sobe a 20° conforme a célula se
// afasta da costa (distância ao mar do gerador). Teto é outro
// plano reto cortando as mesas (mínimo de planos), então a
// quina continua viva e nenhum ângulo novo aparece.
//
// Modo Livre: a seed sorteia o tipo e as mesas (retângulos,
// alturas e ângulos da paleta). História: mesas autorais
// (HISTORIA_MESAS abaixo) — distritos do interior em morro com
// rua em ladeira, orla baixa, Parque do Ninho em patamares,
// Ilha do Farol em terraços e a Ilha do Ninho como montanha
// de terraços até ~58 m. Mesmo computeReliefHeights pros dois.
import { Rng } from '../core/rng';
import { heightToLevel } from './terrain';

// Paleta fechada de ângulos do relevo (graus). Qualquer rampa
// do jogo nasce de um destes; teste em tests/build84.test.ts
// confere que as inclinações geradas caem neles.
export const RELIEF_ANGLES = [10, 20, 30, 45, 60, 90] as const;
export type ReliefAngle = typeof RELIEF_ANGLES[number];

export function slopeForAngle(angle: ReliefAngle): number {
  return angle === 90 ? Infinity : Math.tan(angle * Math.PI / 180);
}
// Subida por célula de 4 m numa rampa do ângulo dado.
export function risePerCell(angle: ReliefAngle): number {
  return 4 * slopeForAngle(angle);
}

// Mesa: patamar retangular [x0,x1) × [z0,z1) em células, na
// altura `height`, com rampa reta de `angle` graus descendo
// pra fora do retângulo (distância de Chebyshev: a rampa tem a
// mesma inclinação nos quatro lados e quina diagonal no canto,
// como um tronco de pirâmide de base quadrada).
export interface Mesa {
  x0: number; z0: number; x1: number; z1: number;
  height: number; angle: ReliefAngle;
}

export function mesaHeightAt(mesa: Mesa, x: number, z: number): number {
  const dx = Math.max(mesa.x0 - x, 0, x - (mesa.x1 - 1));
  const dz = Math.max(mesa.z0 - z, 0, z - (mesa.z1 - 1));
  const dist = Math.max(dx, dz);
  if (dist === 0) return mesa.height;
  return Math.max(0, mesa.height - dist * risePerCell(mesa.angle));
}

// Lote de prédio que vira patamar (terraço de 90° contra a
// rua): o gerador passa os prédios colocados e cada footprint
// achata na altura do ponto mais alto do lote (build 85).
export interface ReliefLot { x: number; z: number; w: number; d: number }

// Platô autoral redondo (ninho, correio, farol): dentro do
// raio a altura é a do centro, com borda seca — sem blend.
export interface ReliefPin { x: number; z: number; r: number }

export interface ReliefEngineOptions {
  lots?: ReliefLot[];
  // Teto reto de altura por célula (costa/borda): o campo é
  // cortado por esse plano, quina viva.
  capAt?: (x: number, z: number) => number;
  // Altura fixa por célula (mar, areia, píer); null = campo.
  pinnedAt?: (cell: string, x: number, z: number) => number | null;
  // Miolo de parque sobe neste ângulo a partir da borda do
  // parque (0 = desligado). Rua não participa: a borda do
  // parque casa com a calçada e o morro nasce pra dentro.
  parkAngle?: ReliefAngle | 0;
  parkBonusCap?: number;
  pins?: ReliefPin[];
}

// O motor: mesas -> teto -> morro de parque -> células fixas
// -> patamar de lote -> platôs autorais -> quantização de
// 0,25 m do manifest. Nenhuma etapa suaviza: cada uma é máximo,
// mínimo ou corte seco entre planos retos.
export function computeReliefHeights(
  cells: string[], n: number, mesas: Mesa[],
  options: ReliefEngineOptions = {},
): { heights: Uint8Array; maxHeight: number } {
  const field = new Float32Array(n * n);
  // Caixa de influência de cada mesa (patamar + rampa até o
  // chão): fora dela a mesa vale 0 e nem entra na conta — na
  // História são 5,3M células e dezenas de mesas autorais.
  const boxes = mesas.map(m => {
    const run = Math.ceil(m.height / risePerCell(m.angle)) + 1;
    return {
      m,
      x0: Math.max(0, m.x0 - run), z0: Math.max(0, m.z0 - run),
      x1: Math.min(n, m.x1 + run), z1: Math.min(n, m.z1 + run),
    };
  });
  for (const { m, x0, z0, x1, z1 } of boxes)
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) {
      const i = z * n + x;
      const h = mesaHeightAt(m, x, z);
      if (h > field[i]) field[i] = h;
    }
  if (options.capAt)
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * n + x;
      const cap = options.capAt(x, z);
      if (field[i] > cap) field[i] = cap;
    }
  // Morro de parque: distância (BFS) de cada célula P até a
  // borda do parque; o miolo sobe em rampa reta do ângulo
  // dado. Canteiro de avenida (P entre pistas) não é parque:
  // fica fora, senão nasce lombada no meio da avenida.
  if (options.parkAngle) {
    const rise = risePerCell(options.parkAngle);
    const cap = options.parkBonusCap ?? 14;
    const dist = new Int32Array(n * n).fill(-1);
    const queue: number[] = [];
    const isPark = (x: number, z: number) => {
      if (cells[z * n + x] !== 'P') return false;
      const w = x > 0 ? cells[z * n + x - 1] : '';
      const e = x + 1 < n ? cells[z * n + x + 1] : '';
      const nn = z > 0 ? cells[(z - 1) * n + x] : '';
      const ss = z + 1 < n ? cells[(z + 1) * n + x] : '';
      const median = ('VX'.includes(w) && 'VX'.includes(e)) ||
        ('VX'.includes(nn) && 'VX'.includes(ss));
      return !median;
    };
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      if (!isPark(x, z)) continue;
      const edge = !isPark(x - 1, z) || !isPark(x + 1, z) ||
        !isPark(x, z - 1) || !isPark(x, z + 1);
      if (edge) { dist[z * n + x] = 1; queue.push(z * n + x); }
    }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      const x = i % n, z = Math.floor(i / n);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const ni = nz * n + nx;
        if (dist[ni] !== -1 || !isPark(nx, nz)) continue;
        dist[ni] = dist[i] + 1;
        queue.push(ni);
      }
    }
    for (let i = 0; i < n * n; i++)
      if (dist[i] > 1)
        field[i] += Math.min(cap, (dist[i] - 1) * rise);
  }
  // Células fixas (mar/areia/píer) por cima de tudo.
  const pinned = new Uint8Array(n * n);
  if (options.pinnedAt)
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const h = options.pinnedAt(cells[z * n + x], x, z);
      if (h !== null) { field[z * n + x] = h; pinned[z * n + x] = 1; }
    }
  // Patamar de lote: footprint plano na altura do ponto MAIS
  // ALTO do lote (build 85; antes era a média e a ladeira do
  // lado de cima entrava metros pelo térreo). O degrau contra
  // a rua em ladeira é o terraço de 90°: a base do prédio
  // (fundação/muro de arrimo desenhada no chunk) fecha o lado
  // de baixo, e o piso assenta acima do chão em volta.
  for (const lot of options.lots ?? []) {
    let peak = -Infinity, count = 0;
    for (let z = lot.z; z < lot.z + lot.d; z++)
      for (let x = lot.x; x < lot.x + lot.w; x++) {
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        peak = Math.max(peak, field[z * n + x]); count++;
      }
    if (!count) continue;
    const plateau = Math.ceil(peak / 0.25) * 0.25;
    for (let z = lot.z; z < lot.z + lot.d; z++)
      for (let x = lot.x; x < lot.x + lot.w; x++) {
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        if (!pinned[z * n + x]) field[z * n + x] = plateau;
      }
  }
  // Platôs autorais: altura do centro na clareira inteira.
  for (const pin of options.pins ?? []) {
    const centerH = field[pin.z * n + pin.x];
    for (let z = Math.max(0, pin.z - pin.r); z < Math.min(n, pin.z + pin.r); z++)
      for (let x = Math.max(0, pin.x - pin.r); x < Math.min(n, pin.x + pin.r); x++)
        if (Math.hypot(x - pin.x, z - pin.z) <= pin.r &&
            !pinned[z * n + x])
          field[z * n + x] = centerH;
  }
  const heights = new Uint8Array(n * n);
  let maxHeight = 0;
  for (let i = 0; i < n * n; i++) {
    heights[i] = heightToLevel(field[i]);
    if (field[i] > maxHeight) maxHeight = field[i];
  }
  return { heights, maxHeight: Math.round(maxHeight * 10) / 10 };
}

// ---------- Modo Livre: tipo sorteado + mesas da seed ----------

export type ReliefTypeId =
  'plano-costeiro' | 'colinas-suaves' | 'morro-parque' | 'encosta' | 'vale';

export interface ReliefType {
  id: ReliefTypeId;
  label: string;
  description: string;
  // Altura máxima das mesas do tipo (m) e ângulos de rampa que
  // ele usa na rua (sempre da paleta; parque é 30° pra todos).
  maxHeight: number;
  streetAngles: ReliefAngle[];
}

export const RELIEF_TYPES: Record<ReliefTypeId, ReliefType> = {
  'plano-costeiro': {
    id: 'plano-costeiro', label: 'Plano costeiro',
    description: 'Cidade baixa de patamares rasos a 10°, subindo devagar pra dentro; o relevo mora na praia.',
    maxHeight: 8, streetAngles: [10],
  },
  'colinas-suaves': {
    id: 'colinas-suaves', label: 'Colinas',
    description: 'Mesas de bairro a 10° e 20°: rua sobe reta pro patamar, atravessa o topo e desce do outro lado.',
    maxHeight: 36, streetAngles: [10, 20],
  },
  'morro-parque': {
    id: 'morro-parque', label: 'Morro no parque',
    description: 'O bairro sobe em rampa reta de 20° pro parque no patamar, e o miolo do parque ainda sobe a 30°.',
    maxHeight: 34, streetAngles: [20, 10],
  },
  'encosta': {
    id: 'encosta', label: 'Encosta',
    description: 'Metade da cidade num patamar alto, metade embaixo: uma ladeira reta de 20° atravessando os bairros.',
    maxHeight: 38, streetAngles: [20, 10],
  },
  'vale': {
    id: 'vale', label: 'Vale fundo',
    description: 'Um vale plano corta a cidade e os bairros sobem em rampas retas dos dois lados dele.',
    maxHeight: 34, streetAngles: [20, 10],
  },
};

// Tipos que cada padrão sorteia: Orla é cidade de praia (sem
// vale cortando a areia), Centro é cidade de interior.
const CANDIDATES: Record<string, ReliefTypeId[]> = {
  orla: ['plano-costeiro', 'colinas-suaves', 'encosta', 'morro-parque'],
  centro: ['colinas-suaves', 'vale', 'encosta', 'morro-parque'],
};

export interface ReliefPlan {
  type: ReliefType;
  noiseSeed: number;
  angle: number;   // direção da encosta / eixo do vale (rad)
  offset: number;  // deslocamento do eixo do vale (células)
  phase: number;   // fase do sorteio das mesas (células)
}

// Seed -> plano de relevo. RNG próprio: ligar o relevo não pode
// mudar rua, prédio nem prop de uma seed que o jogador já tem.
// A ordem dos sorteios é a das builds 82-83 (mesma seed, mesmo
// tipo de sempre); as mesas sorteiam depois, em RNG derivado.
export function planRelief(patternId: string, seed: string): ReliefPlan {
  const rng = new Rng(patternId + ':' + seed + ':relevo');
  const candidates = CANDIDATES[patternId] ?? CANDIDATES.centro;
  return {
    type: RELIEF_TYPES[rng.pick(candidates)],
    noiseSeed: rng.int(1, 100000),
    angle: rng.range(0, Math.PI * 2),
    offset: rng.range(-70, 70),
    phase: rng.range(0, 500),
  };
}

// Maior parque da cidade (componente de P sem canteiro):
// centro e caixa dele, pro morro-no-parque mirar no parque de
// verdade e não num canteiro de avenida.
function largestPark(cells: string[], n: number):
  { cx: number; cz: number; x0: number; z0: number; x1: number; z1: number } | null {
  const seen = new Uint8Array(n * n);
  let best: ReturnType<typeof largestPark> = null;
  let bestSize = 0;
  for (let start = 0; start < n * n; start++) {
    if (cells[start] !== 'P' || seen[start]) continue;
    const comp: number[] = [];
    const stack = [start];
    seen[start] = 1;
    let x0 = n, z0 = n, x1 = 0, z1 = 0, sx = 0, sz = 0;
    while (stack.length) {
      const i = stack.pop()!;
      comp.push(i);
      const x = i % n, z = Math.floor(i / n);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z + 1);
      sx += x; sz += z;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const ni = nz * n + nx;
        if (!seen[ni] && cells[ni] === 'P') { seen[ni] = 1; stack.push(ni); }
      }
    }
    // Canteiro de avenida é uma faixa comprida e fina: parque
    // de verdade tem área e largura dos dois lados.
    if (comp.length > bestSize && x1 - x0 >= 6 && z1 - z0 >= 6) {
      bestSize = comp.length;
      best = {
        cx: Math.round(sx / comp.length), cz: Math.round(sz / comp.length),
        x0, z0, x1, z1,
      };
    }
  }
  return best;
}

// Mesas do Modo Livre pra um plano: retângulos alinhados à
// grade (ângulo reto também no desenho), alturas e ângulos da
// paleta. Na Orla, mesa perto da praia nasce baixa e a de
// dentro nasce alta — mais montanhoso longe da praia também
// no sorteio, não só no teto da costa.
export function buildFreeMesas(
  cells: string[], n: number, patternId: string, plan: ReliefPlan,
): Mesa[] {
  const rng = new Rng('mesas:' + plan.noiseSeed + ':' + plan.type.id);
  const mesas: Mesa[] = [];
  const inland = (cz: number) =>
    patternId === 'orla' ? 0.3 + 0.7 * Math.max(0, (cz - 64) / (n - 64)) : 1;
  const mesa = (cx: number, cz: number, w: number, d: number,
                height: number, angle: ReliefAngle) => {
    mesas.push({
      x0: Math.round(cx - w / 2), z0: Math.round(cz - d / 2),
      x1: Math.round(cx + w / 2), z1: Math.round(cz + d / 2),
      height: Math.round(height * inland(cz) * 2) / 2, angle,
    });
  };
  const scatter = (count: number, hMin: number, hMax: number,
                   angles: ReliefAngle[]) => {
    for (let i = 0; i < count; i++) {
      const cz = patternId === 'orla'
        ? rng.range(110, n - 40) : rng.range(50, n - 50);
      mesa(rng.range(50, n - 50), cz,
        rng.range(30, 72), rng.range(26, 60),
        rng.range(hMin, hMax), angles[i % angles.length]);
    }
  };
  // Direção cardinal da encosta/vale: o ângulo sorteado vira
  // um dos quatro lados da grade — rampa reta alinhada à rua,
  // não diagonal dinâmica atravessando quarteirão.
  const dir = ((Math.round(plan.angle / (Math.PI / 2)) % 4) + 4) % 4;
  switch (plan.type.id) {
    case 'plano-costeiro':
      scatter(3, 4, 8, [10]);
      break;
    case 'colinas-suaves':
      scatter(6, 18, 36, [10, 20, 10, 20, 10, 20]);
      break;
    case 'morro-parque': {
      const park = largestPark(cells, n);
      if (park)
        mesa(park.cx, park.cz,
          (park.x1 - park.x0) + 36, (park.z1 - park.z0) + 36, 34, 20);
      scatter(3, 16, 28, [10, 20, 10]);
      break;
    }
    case 'encosta': {
      // Patamar alto cobrindo metade da cidade; a rampa de 20°
      // desce pelo meio e a outra metade fica no plano baixo.
      // Na Orla o alto é sempre pra dentro (longe da praia).
      const high = patternId === 'orla' ? 0 : dir;
      const half = n / 2;
      const rects: [number, number, number, number][] = [
        [0, half, n, n],       // alto ao sul (pra dentro da Orla)
        [half, 0, n, n],       // alto a leste
        [0, 0, n, half],       // alto ao norte
        [0, 0, half, n],       // alto a oeste
      ];
      const [x0, z0, x1, z1] = rects[high];
      mesas.push({ x0, z0, x1, z1, height: 34, angle: 20 });
      scatter(2, 36, 38, [10, 10]);
      break;
    }
    case 'vale': {
      // Dois patamares altos com o vale plano no meio; o eixo
      // (vertical/horizontal) e o deslocamento vêm da seed.
      const vertical = dir % 2 === 0;
      const mid = n / 2 + Math.round(plan.offset / 2);
      const gap = 38; // meia-largura do fundo do vale (células)
      if (vertical) {
        mesas.push({ x0: 0, z0: 0, x1: mid - gap, z1: n, height: 32, angle: 20 });
        mesas.push({ x0: mid + gap, z0: 0, x1: n, z1: n, height: 28, angle: 10 });
      } else {
        mesas.push({ x0: 0, z0: 0, x1: n, z1: mid - gap, height: 32, angle: 20 });
        mesas.push({ x0: 0, z0: mid + gap, x1: n, z1: n, height: 28, angle: 10 });
      }
      scatter(2, 30, 34, [10, 20]);
      break;
    }
  }
  // Orla: uma mesa alta garantida bem pra dentro, longe da
  // praia — o fundo da cidade é o trecho montanhoso, com rua
  // em ladeira de 20° subindo pro patamar.
  if (patternId === 'orla' &&
      (plan.type.id === 'colinas-suaves' || plan.type.id === 'morro-parque'))
    mesa(rng.range(80, n - 80), rng.range(290, 330), 60, 46, 36, 20);
  return mesas;
}

// Altura por célula do Modo Livre, pelo motor único: mesas da
// seed + teto reto da costa/borda + morro de parque a 30° +
// costa/píer fixos + patamar de lote.
export function computeFreeHeights(
  cells: string[], n: number, patternId: string, plan: ReliefPlan,
  lots: ReliefLot[] = [],
): { heights: Uint8Array; maxHeight: number } {
  return computeReliefHeights(cells, n, buildFreeMesas(cells, n, patternId, plan), {
    lots,
    parkAngle: 30,
    parkBonusCap: 14,
    capAt: (x, z) => {
      // Borda do mapa desce em rampa reta de 20° (sem penhasco
      // no limite do mundo, onde o chão de fora é plano).
      const edge = Math.min(x, z, n - 1 - x, n - 1 - z);
      let cap = edge * risePerCell(20);
      if (patternId === 'orla')
        // Beira-mar baixa sempre: teto de 10° a partir da
        // avenida (z=71); quanto mais longe da praia, mais
        // alto o bairro pode estar.
        cap = Math.min(cap, Math.max(0, (z - 71)) * risePerCell(10));
      return cap;
    },
    pinnedAt: (cell, _x, z) => {
      if (cell === 'M')
        // Fundo do mar: desce em reta a partir da linha da
        // água (z=48), sem easing.
        return Math.max(-2, -0.35 - Math.max(0, 47 - z) * 0.055);
      if (cell === 'A')
        // Areia: sobe em reta da água (z=48) pro calçadão.
        return -0.2 + Math.max(0, z - 47) * 0.085;
      if (cell === 'I') return 0; // píer: deck em altura absoluta
      return null;
    },
  });
}

// ---------- História: mesas autorais, mesmo motor ----------
//
// Coordenadas em células do grid de 2.304 (9,2 km). Distrito
// do interior (longe da praia) em morro com rua em ladeira,
// orla baixa, Parque do Ninho em patamares com o ninho e o
// correio no plano baixo do norte, e as ilhas adjacentes:
// Descanso baixa, Farol em terraços e o Ninho final como
// montanha de terraços (patamar largo, riser a 45°/60°).
export const HISTORIA_MESAS: Mesa[] = [
  // Residencial noroeste: patamar de bairro a 20 m, rampa de
  // 10° — a casa da Dona Cida (750,1091) fica no plano ao sul.
  { x0: 250, z0: 620, x1: 760, z1: 980, height: 20, angle: 10 },
  // Comercial centro-leste: patamar a 18 m, rampa de 10°.
  { x0: 1050, z0: 980, x1: 1420, z1: 1320, height: 18, angle: 10 },
  // Industrial nordeste: patamar a 28 m com ladeira forte de
  // 20° — galpões do gato no topo, carro subindo pra entregar.
  { x0: 1180, z0: 360, x1: 1520, z1: 720, height: 28, angle: 20 },
  // Orla sul: patamar raso a 6 m (perto da praia é baixo).
  { x0: 1050, z0: 1720, x1: 1500, z1: 1950, height: 6, angle: 10 },
  // Parque do Ninho: dois patamares aninhados (8 m a 10°,
  // 16 m a 20° no miolo sul); ninho/correio no norte plano.
  { x0: 180, z0: 1480, x1: 920, z1: 2050, height: 8, angle: 10 },
  { x0: 300, z0: 1560, x1: 820, z1: 1960, height: 16, angle: 20 },
  // Ilha do Descanso: morro baixo de descanso, 12 m a 20°.
  { x0: 1930, z0: 880, x1: 2090, z1: 1020, height: 6, angle: 10 },
  { x0: 1970, z0: 910, x1: 2050, z1: 990, height: 12, angle: 20 },
  // Ilha do Farol: terraços 8/16/24 m (10°/20°/30°), farol
  // no patamar do topo.
  { x0: 1470, z0: 1960, x1: 1770, z1: 2220, height: 8, angle: 10 },
  { x0: 1530, z0: 2010, x1: 1710, z1: 2170, height: 16, angle: 20 },
  { x0: 1570, z0: 2050, x1: 1670, z1: 2130, height: 24, angle: 30 },
  // Ilha do Ninho (final): MONTANHA de terraços — patamares
  // largos de 12 em 12 m com riser reto a 45° embaixo e 60°
  // em cima, topo plano a 58 m pro ninho final. Retângulos
  // levemente deslocados pra não ler como pirâmide perfeita.
  { x0: 1905, z0: 1480, x1: 2135, z1: 1680, height: 12, angle: 45 },
  { x0: 1932, z0: 1504, x1: 2108, z1: 1656, height: 24, angle: 45 },
  { x0: 1956, z0: 1526, x1: 2084, z1: 1634, height: 36, angle: 60 },
  { x0: 1976, z0: 1544, x1: 2064, z1: 1616, height: 48, angle: 60 },
  { x0: 1992, z0: 1558, x1: 2048, z1: 1602, height: 58, angle: 60 },
];

// Platôs autorais da História (ninho, correio, farol).
export const HISTORIA_PINS: ReliefPin[] = [
  { x: 560, z: 1360, r: 16 },  // ninho
  { x: 639, z: 1292, r: 14 },  // correio
  { x: 1620, z: 2090, r: 13 }, // farol + casinha
];

// Caixa da ilha montanhosa (Ilha do Ninho): dentro dela o
// teto da costa sobe a 60° em vez de 20° — montanha pode
// nascer perto da praia, bairro não.
export const HISTORIA_MOUNTAIN_BOX = { x0: 1750, z0: 1300, x1: 2304, z1: 1860 };
