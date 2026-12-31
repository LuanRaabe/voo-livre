// Motor de relevo angular (build 84; urbanização na build 86):
// UM motor pros dois modos, e o resultado faz parte do JSON do
// mapa (altura por célula no manifest, nível de 0,25 m —
// terrain.ts/cityTypes.ts), gerado junto com a cidade em
// world/generator.ts. Nada de pós-processamento de build nem
// de campo suave: o jogo tem estética de ângulos retos, então
// o relevo também.
//
// Build 86 (prints do Luan): na vida real o relevo muda de
// BAIRRO pra bairro — não tem montanha numa praça no meio da
// cidade. A urbanização atenua: dentro da cidade cada bairro
// vira um patamar plano (planificado) e a mudança de altura
// acontece na transição reta entre bairros vizinhos, a 10°;
// morro forte (transição a 20°, patamar alto) só na periferia,
// fora do miolo urbanizado. Parque/praça acompanha o bairro
// (miolo no máximo 1,5 m acima, a 10° — praça, não montanha)
// e no campo, onde há casa, o lote inteiro (casa + quintal)
// é planificado. As mesas continuam sendo a matéria-prima
// (onde a terra quer subir); a etapa de urbanização decide
// quanto disso sobrevive dentro da cidade.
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
// - 10° transição entre bairros da cidade (a ladeira mora na
//   divisa, rua dentro do bairro é plana) e miolo de praça;
// - 20° transição encostando na periferia (morro forte só fora
//   do miolo; carro sobe e desce inclinado, gameplay/cars.ts);
// - 30° terraço alto da Ilha do Farol (campo, sem urbanização);
// - 45°/60° face de montanha (terraços da Ilha do Ninho);
// - 90° degrau de terraço: patamar de lote contra a rua, com
//   muro de arrimo desenhado (world/chunkBuilder.ts) — rua
//   nunca é 90°.
//
// Longe da praia é mais montanhoso: na Orla um teto reto de
// 10° a partir da avenida beira-mar limita a altura perto da
// areia; na História o teto sobe a 10° conforme a célula se
// afasta da costa (distância ao mar do gerador; 60° só na
// caixa da montanha). Teto é outro plano reto cortando os
// patamares (mínimo de planos), então a quina continua viva
// e nenhum ângulo novo aparece.
//
// Modo Livre: a seed sorteia o tipo e as mesas (retângulos,
// alturas e ângulos da paleta). História: mesas autorais
// (HISTORIA_MESAS abaixo) — distritos em degraus de bairro,
// orla baixa, Parque do Ninho como praça da cidade,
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
// Build 86: casa/sobrado ganha `yard` — no campo, onde há
// casa, o lote inteiro é planificado: o quintal (células de
// grama/especial em volta da footprint) achata junto, sem
// encostar em rua, calçada nem no lote do vizinho.
export interface ReliefLot {
  x: number; z: number; w: number; d: number; yard?: number;
}

// Urbanização (build 86): a cidade é dividida em bairros
// (blocos de `blockCells` células) e cada bairro urbanizado
// vira um patamar plano na altura que a terra pedia ali
// (mediana das mesas nas células urbanizadas), quantizada em
// degraus de um nível: um degrau = a subida de uma transição
// de `transitionCells` células no ângulo da cidade (10°) —
// então bairro vizinho difere no máximo um degrau e a rampa
// da divisa é reta a 10° exatos, sem ângulo dinâmico. Bairro
// de periferia pode ficar dois degraus acima do vizinho
// (transição a 20°): morro forte só fora do miolo. Quando a
// terra pede mais que isso, a urbanização corta o excesso
// (atenua) em vez de levantar o bairro de baixo. Bloco sem
// urbanização (campo, ilha, mata) não é planificado: mantém
// o campo das mesas, e só a faixa de transição encostando
// num bairro acompanha a rampa da divisa.
export interface UrbanPlanification {
  blockCells: number;
  transitionCells: number;
  angle: ReliefAngle;
  peripheryAngle: ReliefAngle;
  isUrban: (cell: string, x: number, z: number) => boolean;
  isPeriphery?: (blockCx: number, blockCz: number) => boolean;
  // Quantil do campo que vira alvo do bairro (miolo/periferia).
  // Default 0,5/0,85 (História); a ilha pequena do Livre lê
  // mais alto pra o morro não achatar.
  quantileCore?: number;
  quantilePeriphery?: number;
  // Preenche bloco sem alvo com o alvo do bairro vizinho
  // (Livre-ilha: bloco costeiro com pouca rua mantinha o
  // campo cru das mesas e a divisa virava degrau na pista).
  fillGaps?: boolean;
  // Portão de bairro: bloco fora da cidade (ilha adjacente,
  // montanha) nunca é planificado, mesmo tendo calçada.
  urbanBlockAt?: (blockCx: number, blockCz: number) => boolean;
}

// Platô autoral redondo (ninho, correio, farol): dentro do
// raio a altura é a do centro, com borda seca — sem blend.
export interface ReliefPin { x: number; z: number; r: number }

export interface ReliefEngineOptions {
  lots?: ReliefLot[];
  // Pico do patamar do lote só da footprint (Livre-ilha: o
  // quintal P/E mantém o campo cru das mesas e puxava o lote
  // metros acima da rua). Default: lote+quintal (História).
  lotPeakFootprintOnly?: boolean;
  // Teto reto de altura por célula (costa/borda): o campo é
  // cortado por esse plano, quina viva.
  capAt?: (x: number, z: number) => number;
  // Altura fixa por célula (mar, areia, píer); null = campo.
  pinnedAt?: (cell: string, x: number, z: number) => number | null;
  // Urbanização por bairro (build 86): patamar por bairro,
  // transição reta na divisa. Sem ela, o campo das mesas vai
  // direto (campo/montanha não são planificados).
  urban?: UrbanPlanification;
  // Miolo de parque sobe neste ângulo a partir da borda do
  // parque (0 = desligado). Build 86: bônus pequeno (praça
  // levemente elevada sobre o bairro, nunca montanha).
  parkAngle?: ReliefAngle | 0;
  parkBonusCap?: number;
  pins?: ReliefPin[];
  // Retângulos [x, z, w, d] das rotatórias: niveladas 100% planas.
  roundabouts?: [number, number, number, number][];
}

// Etapa de urbanização (build 86): bairro em patamar plano,
// mudança de altura só na transição reta da divisa. Devolve
// os alvos por bairro (em degraus) pra teste conferir a
// regra sem depender do mapa inteiro.
export function urbanBlockTargets(
  field: Float32Array, cells: string[], n: number,
  urban: UrbanPlanification,
): { targets: (number | null)[]; blocks: number; step: number } {
  const B = urban.blockCells, T = urban.transitionCells;
  const blocks = Math.ceil(n / B);
  const step = T * risePerCell(urban.angle); // um degrau de bairro
  // Alvo de cada bairro: mediana do campo nas células
  // urbanizadas, quantizada em degraus. Bloco com pouca
  // urbanização (campo, ilha, mata) fica sem alvo: não é
  // planificado.
  const samples: number[][] = Array.from(
    { length: blocks * blocks }, () => []);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    if (!urban.isUrban(cells[z * n + x], x, z)) continue;
    const b = Math.floor(z / B) * blocks + Math.floor(x / B);
    samples[b].push(field[z * n + x]);
  }
  const targets: (number | null)[] = samples.map((list, i) => {
    const bx = i % blocks, bz = Math.floor(i / blocks);
    if (urban.urbanBlockAt &&
        !urban.urbanBlockAt((bx + 0.5) * B, (bz + 0.5) * B))
      return null;
    if (list.length < 60) return null;
    list.sort((a, b) => a - b);
    // Miolo lê o quartil alto (a urbanização atenua, mas a
    // ilha do Livre é pequena: mediana achatava o morro a
    // ~14 m); periferia lê o topo do bairro (morro forte).
    const q = urban.isPeriphery?.((bx + 0.5) * B, (bz + 0.5) * B)
      ? (urban.quantilePeriphery ?? 0.85)
      : (urban.quantileCore ?? 0.5);
    const value = list[Math.floor(list.length * q)];
    return Math.max(0, Math.round(value / step));
  });
  if (urban.fillGaps) {
    // Bloco sem alvo (costa com pouca rua, ilhota) herda o
    // alvo do bairro mais próximo; a atenuação abaixo suaviza
    // a divisa — sem isso o campo cru das mesas encostava no
    // patamar do bairro e a pista ganhava um degrau.
    const queue: number[] = [];
    for (let i = 0; i < targets.length; i++)
      if (targets[i] !== null) queue.push(i);
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      const bx = i % blocks, bz = Math.floor(i / blocks);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = bx + dx, nz = bz + dz;
        if (nx < 0 || nz < 0 || nx >= blocks || nz >= blocks) continue;
        const j = nz * blocks + nx;
        if (targets[j] === null) { targets[j] = targets[i]; queue.push(j); }
      }
    }
  }
  // Atenuação: vizinho de cidade difere no máximo um degrau
  // (transição a 10°); encostando na periferia, dois (20°).
  // O excesso é cortado do bairro alto — a urbanização
  // achatou o morro, não levantou o bairro de baixo.
  const periphery = (bx: number, bz: number) =>
    urban.isPeriphery?.((bx + 0.5) * B, (bz + 0.5) * B) ?? false;
  for (let pass = 0; pass < blocks * 2; pass++) {
    let changed = false;
    for (let bz = 0; bz < blocks; bz++)
      for (let bx = 0; bx < blocks; bx++) {
        const i = bz * blocks + bx;
        if (targets[i] === null) continue;
        for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
          const nx = bx + dx, nz = bz + dz;
          if (nx >= blocks || nz >= blocks) continue;
          const j = nz * blocks + nx;
          if (targets[j] === null) continue;
          const strong = periphery(bx, bz) || periphery(nx, nz);
          const maxDiff = strong &&
            urban.peripheryAngle > urban.angle ? 2 : 1;
          const diff = targets[i]! - targets[j]!;
          if (diff > maxDiff) { targets[i] = targets[j]! + maxDiff; changed = true; }
          else if (diff < -maxDiff) { targets[j] = targets[i]! + maxDiff; changed = true; }
        }
      }
    if (!changed) break;
  }
  return { targets, blocks, step };
}

function applyUrbanPlanification(
  field: Float32Array, cells: string[], n: number,
  urban: UrbanPlanification,
): void {
  const B = urban.blockCells, T = urban.transitionCells;
  const { targets, blocks, step } = urbanBlockTargets(field, cells, n, urban);
  const targetAt = (bx: number, bz: number): number | null => {
    const cx = Math.max(0, Math.min(blocks - 1, bx));
    const cz = Math.max(0, Math.min(blocks - 1, bz));
    return targets[cz * blocks + cx];
  };
  // Coordenada de bairro com patamar: dentro do bairro (fora
  // da faixa de transição) a coordenada trava no centro dele
  // (altura constante); na faixa, anda em reta até o centro
  // do vizinho — rampa reta, quina viva nas duas pontas.
  const halfBand = T / (2 * B);
  const plateauCoord = (pos: number) => {
    const s = (pos + 0.5) / B - 0.5; // centros de bairro em inteiros
    const k = Math.round(s);
    const d = s - k;
    const flat = 0.5 - halfBand;
    if (Math.abs(d) <= flat) return k;
    // Na faixa de transição (T células centradas na divisa) a
    // coordenada anda em reta do centro de um bairro ao do
    // vizinho: na divisa vale meio caminho (k ± 0,5).
    return k + Math.sign(d) * (Math.abs(d) - flat) / (2 * halfBand);
  };
  const axis = (pos: number) => {
    const s = plateauCoord(pos);
    const i0 = Math.floor(s);
    return { i0, f: s - i0 };
  };
  for (let z = 0; z < n; z++) {
    const az = axis(z);
    const bz = Math.floor(z / B);
    for (let x = 0; x < n; x++) {
      const bx = Math.floor(x / B);
      const own = targetAt(bx, bz);
      // Campo sem urbanização mantém o campo das mesas; só a
      // faixa encostando num bairro acompanha a divisa.
      if (own === null) {
        let nearUrban = false;
        for (let dz = -1; dz <= 1 && !nearUrban; dz++)
          for (let dx = -1; dx <= 1; dx++) {
            const nb = targetAt(bx + dx, bz + dz);
            if (nb === null) continue;
            const rx0 = (bx + dx) * B, rz0 = (bz + dz) * B;
            const ddx = Math.max(rx0 - x, 0, x - (rx0 + B - 1));
            const ddz = Math.max(rz0 - z, 0, z - (rz0 + B - 1));
            if (Math.max(ddx, ddz) <= T / 2) nearUrban = true;
          }
        if (!nearUrban) continue;
      }
      const ax = axis(x);
      // Bilinear entre alvos de bairro vizinhos; vizinho sem
      // alvo (campo) vale o alvo do próprio bairro (a rampa
      // não nasce pra dentro do campo).
      const pick = (ix: number, iz: number) =>
        targetAt(ix, iz) ?? own ?? 0;
      const t00 = pick(ax.i0, az.i0), t10 = pick(ax.i0 + 1, az.i0);
      const t01 = pick(ax.i0, az.i0 + 1), t11 = pick(ax.i0 + 1, az.i0 + 1);
      const top = t00 + (t10 - t00) * ax.f;
      const bottom = t01 + (t11 - t01) * ax.f;
      field[z * n + x] = (top + (bottom - top) * az.f) * step;
    }
  }
}

// O motor: mesas -> urbanização por bairro -> teto da costa
// -> miolo de praça -> células fixas -> patamar de lote
// (casa + quintal) -> platôs autorais -> quantização de
// 0,25 m do manifest. Nenhuma etapa suaviza: cada uma é
// patamar, rampa reta, máximo, mínimo ou corte seco.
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
  // Urbanização (build 86) antes do teto: o bairro vira
  // patamar e o teto da costa continua cortando por cima
  // (praia baixa mesmo se o bairro de trás é alto).
  if (options.urban)
    applyUrbanPlanification(field, cells, n, options.urban);
  if (options.capAt)
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * n + x;
      const cap = options.capAt(x, z);
      if (field[i] > cap) field[i] = cap;
    }
  // Miolo de praça: distância (BFS) de cada célula P até a
  // borda do parque; o miolo sobe em rampa reta do ângulo
  // dado, com teto pequeno (build 86: praça levemente
  // elevada sobre o bairro — montanha em praça, nunca mais).
  // Canteiro de avenida (P entre pistas) não é parque: fica
  // fora, senão nasce lombada no meio da avenida.
  if (options.parkAngle) {
    const rise = risePerCell(options.parkAngle);
    const cap = options.parkBonusCap ?? 1.5;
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
  // Rotatórias: sempre 100% planas (ilha central, anel de pista
  // e calçada ao redor na mesma altura, sem inclinação). Vem
  // antes do patamar de lote (não mexe em prédio) e do
  // nivelamento das ruas (limitador suaviza a emenda na pista).
  for (const [rx, rz, rw, rh] of options.roundabouts ?? []) {
    const x0 = Math.max(0, rx - 1), x1 = Math.min(n, rx + rw + 1);
    const z0 = Math.max(0, rz - 1), z1 = Math.min(n, rz + rh + 1);
    let sum = 0, cnt = 0;
    for (let z = Math.max(0, rz); z < Math.min(n, rz + rh); z++)
      for (let x = Math.max(0, rx); x < Math.min(n, rx + rw); x++) {
        const i = z * n + x;
        if (!pinned[i]) { sum += field[i]; cnt++; }
      }
    if (!cnt) continue;
    const flatH = Math.round((sum / cnt) / 0.25) * 0.25;
    for (let z = z0; z < z1; z++)
      for (let x = x0; x < x1; x++) {
        const i = z * n + x;
        if (!pinned[i]) field[i] = flatH;
      }
  }
  // Patamar de lote: footprint plano na altura do ponto MAIS
  // ALTO do lote (build 85; antes era a média e a ladeira do
  // lado de cima entrava metros pelo térreo). O degrau contra
  // a rua em ladeira é o terraço de 90°: a base do prédio
  // (fundação/muro de arrimo desenhada no chunk) fecha o lado
  // de baixo, e o piso assenta acima do chão em volta.
  // Build 86: casa/sobrado planifica o lote inteiro — o
  // quintal (`yard`, células P/E em volta) achata no mesmo
  // patamar, como no campo de verdade. Rua, calçada e a
  // footprint do vizinho (C) ficam fora do quintal.
  for (const lot of options.lots ?? []) {
    const yard = lot.yard ?? 0;
    const inLot = (x: number, z: number) => {
      if (x >= lot.x && x < lot.x + lot.w &&
          z >= lot.z && z < lot.z + lot.d) return true;
      if (!yard) return false;
      if (x < lot.x - yard || x >= lot.x + lot.w + yard ||
          z < lot.z - yard || z >= lot.z + lot.d + yard) return false;
      const cell = cells[z * n + x];
      return cell === 'P' || cell === 'E';
    };
    let peak = -Infinity, count = 0;
    const peakYard = options.lotPeakFootprintOnly ? 0 : yard;
    for (let z = lot.z - peakYard; z < lot.z + lot.d + peakYard; z++)
      for (let x = lot.x - peakYard; x < lot.x + lot.w + peakYard; x++) {
        if (x < 0 || z < 0 || x >= n || z >= n || !inLot(x, z)) continue;
        peak = Math.max(peak, field[z * n + x]); count++;
      }
    if (!count) continue;
    let plateau = Math.ceil(peak / 0.25) * 0.25;
    // Build 96: platô respeita o teto da costa sem perder o
    // plano — assume o menor teto do lote (o corte final por
    // célula fatiava a footprint na diagonal da costa).
    if (options.capAt)
      for (let z = lot.z - yard; z < lot.z + lot.d + yard; z++)
        for (let x = lot.x - yard; x < lot.x + lot.w + yard; x++) {
          if (x < 0 || z < 0 || x >= n || z >= n || !inLot(x, z)) continue;
          plateau = Math.min(plateau, options.capAt(x, z));
        }
    for (let z = lot.z - yard; z < lot.z + lot.d + yard; z++)
      for (let x = lot.x - yard; x < lot.x + lot.w + yard; x++) {
        if (x < 0 || z < 0 || x >= n || z >= n || !inLot(x, z)) continue;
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
  // Build 96: o teto da costa/borda é a palavra final — bônus
  // de praça e patamar de lote vinham depois dele e furavam o
  // plano perto da praia (praça a 0,75 m colada na areia).
  // Célula fixa (mar/areia/píer) fica fora, perfil próprio.
  const applyCapFinal = () => {
    if (!options.capAt) return;
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * n + x;
      if (pinned[i]) continue;
      const cap = options.capAt(x, z);
      if (field[i] > cap) field[i] = cap;
    }
  };
  applyCapFinal();
  // Estrada só com inclinação de subida/descida, sem
  // inclinação lateral (pedido do Luan): a seção transversal
  // da pista fica plana — cada corrida de V/X atravessando a
  // rua assume a altura média da corrida; cruzamento média
  // os dois eixos. O declive longitudinal continua o do
  // bairro/transição.
  {
    const flat = new Float32Array(field);
    const isRoad = (i: number) => cells[i] === 'V' || cells[i] === 'X';
    // Inclui canteiro central ('P' cercado por pista) pra
    // avenida larga não inclinar uma faixa contra a outra.
    const isRoadOrMedian = (x: number, z: number) => {
      if (x < 0 || z < 0 || x >= n || z >= n) return false;
      const i = z * n + x;
      if (isRoad(i)) return true;
      if (cells[i] === 'P') {
        const w = x > 0 && isRoad(z * n + x - 1);
        const e = x + 1 < n && isRoad(z * n + x + 1);
        const nn = z > 0 && isRoad((z - 1) * n + x);
        const ss = z + 1 < n && isRoad((z + 1) * n + x);
        return (w && e) || (nn && ss);
      }
      return false;
    };
    // Corridas por linha (rua vertical) e coluna (rua horizontal)
    // com largura até 11 células (cobre avenida larga + canteiro).
    const rowAvg = new Float32Array(n * n).fill(NaN);
    const colAvg = new Float32Array(n * n).fill(NaN);
    const rowRuns: [number, number, number][] = [];
    const colRuns: [number, number, number][] = [];
    for (let z = 0; z < n; z++) {
      let x = 0;
      while (x < n) {
        if (!isRoadOrMedian(x, z)) { x++; continue; }
        let x1 = x;
        while (x1 < n && isRoadOrMedian(x1, z)) x1++;
        if (x1 - x <= 11) {
          let sum = 0;
          for (let i = x; i < x1; i++) sum += field[z * n + i];
          const avg = sum / (x1 - x);
          for (let i = x; i < x1; i++) rowAvg[z * n + i] = avg;
          rowRuns.push([z, x, x1]);
        }
        x = x1;
      }
    }
    for (let x = 0; x < n; x++) {
      let z = 0;
      while (z < n) {
        if (!isRoadOrMedian(x, z)) { z++; continue; }
        let z1 = z;
        while (z1 < n && isRoadOrMedian(x, z1)) z1++;
        if (z1 - z <= 11) {
          let sum = 0;
          for (let i = z; i < z1; i++) sum += field[i * n + x];
          const avg = sum / (z1 - z);
          for (let i = z; i < z1; i++) colAvg[i * n + x] = avg;
          colRuns.push([x, z, z1]);
        }
        z = z1;
      }
    }
    const boxCells: number[] = [];
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * n + x;
      if (!isRoadOrMedian(x, z) || pinned[i]) continue;
      const r = rowAvg[i], c = colAvg[i];
      if (!Number.isNaN(r) && !Number.isNaN(c)) flat[i] = (r + c) / 2;
      else if (!Number.isNaN(r)) flat[i] = r;
      else if (!Number.isNaN(c)) flat[i] = c;
      else boxCells.push(i);
    }
    // Miolo do cruzamento relaxa pra média dos vizinhos de pista.
    for (let pass = 0; pass < 12 && boxCells.length; pass++) {
      const next = new Float32Array(flat);
      for (const i of boxCells) {
        const x = i % n;
        let sum = 0, count = 0;
        for (const j of [i - 1, i + 1, i - n, i + n]) {
          if (j < 0 || j >= n * n) continue;
          if (Math.abs((j % n) - x) > 1) continue;
          if (!isRoad(j)) continue;
          sum += flat[j]; count++;
        }
        if (count) next[i] = sum / count;
      }
      flat.set(next);
    }
    // Limitador de declive longitudinal (teto de 20° = 1,5 m/célula).
    const limitSlope = () => {
      for (let pass = 0; pass < 24; pass++) {
        let worst = 0;
        for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
          const i = z * n + x;
          if (!isRoadOrMedian(x, z)) continue;
          for (const [nx, nz] of [[x + 1, z], [x, z + 1]]) {
            if (nx >= n || nz >= n || !isRoadOrMedian(nx, nz)) continue;
            const j = nz * n + nx;
            const diff = flat[j] - flat[i];
            if (Math.abs(diff) <= 1.5) continue;
            const excess = (Math.abs(diff) - 1.5) / 2;
            worst = Math.max(worst, excess);
            const dir = Math.sign(diff);
            if (!pinned[i]) flat[i] += dir * excess;
            if (!pinned[j]) flat[j] -= dir * excess;
          }
        }
        if (worst < 0.01) break;
      }
    };
    limitSlope();
    // Re-nivela transversalmente e copia a altura da pista pra
    // calçada ('S') adjacente — assim o corner() do terreno
    // nunca inclina o asfalto pro lado de um morro vizinho.
    for (const [z, x0, x1] of rowRuns) {
      let sum = 0, cnt = 0;
      for (let x = x0; x < x1; x++) {
        const i = z * n + x;
        if (!pinned[i]) { sum += flat[i]; cnt++; }
      }
      if (!cnt) continue;
      const avg = sum / cnt;
      for (let x = x0; x < x1; x++) if (!pinned[z * n + x]) flat[z * n + x] = avg;
      if (x0 - 1 >= 0 && cells[z * n + x0 - 1] === 'S' && !pinned[z * n + x0 - 1])
        flat[z * n + x0 - 1] = avg;
      if (x1 < n && cells[z * n + x1] === 'S' && !pinned[z * n + x1])
        flat[z * n + x1] = avg;
    }
    for (const [x, z0, z1] of colRuns) {
      let sum = 0, cnt = 0;
      for (let z = z0; z < z1; z++) {
        const i = z * n + x;
        if (!pinned[i]) { sum += flat[i]; cnt++; }
      }
      if (!cnt) continue;
      const avg = sum / cnt;
      for (let z = z0; z < z1; z++) if (!pinned[z * n + x]) flat[z * n + x] = avg;
      if (z0 - 1 >= 0 && cells[(z0 - 1) * n + x] === 'S' && !pinned[(z0 - 1) * n + x])
        flat[(z0 - 1) * n + x] = avg;
      if (z1 < n && cells[z1 * n + x] === 'S' && !pinned[z1 * n + x])
        flat[z1 * n + x] = avg;
    }
    // O re-nivelamento pode deixar degrau entre duas ruas vizinhas
    // (15 -> 25 no cruzamento); o limitador roda de novo no final.
    limitSlope();
    field.set(flat);
  }
  // Média da seção da rua também não fura o teto da costa.
  applyCapFinal();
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

// Build 86: as mesas são a matéria-prima; quem manda na
// altura final dentro da cidade é a urbanização por bairro
// (patamar por bairro, transição a 10°, 20° só na periferia).
// Mesa do miolo nasce baixa e a 10°; mesa alta a 20° só na
// periferia (longe da praia e do centro).
export const RELIEF_TYPES: Record<ReliefTypeId, ReliefType> = {
  'plano-costeiro': {
    id: 'plano-costeiro', label: 'Plano costeiro',
    description: 'Cidade baixa de bairros em patamar raso, subindo um degrau de cada vez pra dentro; o relevo mora na praia.',
    maxHeight: 8, streetAngles: [10],
  },
  'colinas-suaves': {
    id: 'colinas-suaves', label: 'Colinas',
    description: 'Cada bairro num patamar plano; a rua sobe reta a 10° na divisa entre bairros e a 20° só na periferia, onde o morro é forte.',
    maxHeight: 24, streetAngles: [10, 20],
  },
  'morro-parque': {
    id: 'morro-parque', label: 'Morro no parque',
    description: 'O bairro do parque fica um degrau acima dos vizinhos e a praça acompanha o bairro, levemente elevada — sem montanha no meio da cidade.',
    maxHeight: 24, streetAngles: [10, 20],
  },
  'encosta': {
    id: 'encosta', label: 'Encosta',
    description: 'Metade da cidade em bairros altos, metade embaixo: a subida acontece degrau a degrau nas divisas entre bairros.',
    maxHeight: 20, streetAngles: [10],
  },
  'vale': {
    id: 'vale', label: 'Vale fundo',
    description: 'Um vale plano corta a cidade e os bairros sobem em degraus dos dois lados dele.',
    maxHeight: 18, streetAngles: [10],
  },
};

// Tipos que a cidade do Livre sorteia: a Orla é cidade de praia
// (sem vale cortando a areia).
const CANDIDATES: Record<string, ReliefTypeId[]> = {
  orla: ['plano-costeiro', 'colinas-suaves', 'encosta', 'morro-parque'],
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
  const candidates = CANDIDATES[patternId] ?? CANDIDATES.orla;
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
  // Modo Livre é ilha (PR #46): costa em 360°, então mesa nasce
  // dentro da terra — centro clampado num raio do miolo e o
  // teto da costa (computeFreeHeights) corta o resto. O antigo
  // fator "longe da praia da Orla" (inland por z) saiu junto.
  const clampIsland = (cx: number, cz: number, radius: number) => {
    const dx = cx - n / 2, dz = cz - n / 2;
    const d = Math.hypot(dx, dz);
    if (d <= radius || d === 0) return [cx, cz] as const;
    return [n / 2 + dx / d * radius, n / 2 + dz / d * radius] as const;
  };
  const mesa = (cx: number, cz: number, w: number, d: number,
                height: number, angle: ReliefAngle) => {
    mesas.push({
      x0: Math.round(cx - w / 2), z0: Math.round(cz - d / 2),
      x1: Math.round(cx + w / 2), z1: Math.round(cz + d / 2),
      height: Math.round(height * 2) / 2, angle,
    });
  };
  const scatter = (count: number, hMin: number, hMax: number,
                   angles: ReliefAngle[]) => {
    for (let i = 0; i < count; i++) {
      const [cx, cz] = clampIsland(
        rng.range(50, n - 50), rng.range(50, n - 50), n * 0.26);
      mesa(cx, cz,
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
      scatter(3, 3, 6, [10]);
      break;
    case 'colinas-suaves':
      // Miolo atenuado (build 86): mesa baixa a 10°; o morro
      // forte mora na mesa de periferia, abaixo.
      scatter(6, 16, 24, [10]);
      break;
    case 'morro-parque': {
      const park = largestPark(cells, n);
      if (park)
        mesa(park.cx, park.cz,
          (park.x1 - park.x0) + 36, (park.z1 - park.z0) + 36, 20, 10);
      scatter(3, 16, 22, [10]);
      break;
    }
    case 'encosta': {
      // Metade da cidade em bairros altos, metade embaixo; a
      // urbanização transforma a mesa em degraus de bairro.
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
      mesas.push({ x0, z0, x1, z1, height: 22, angle: 10 });
      scatter(2, 20, 24, [10, 10]);
      break;
    }
    case 'vale': {
      // Dois lados altos com o vale plano no meio; o eixo
      // (vertical/horizontal) e o deslocamento vêm da seed.
      const vertical = dir % 2 === 0;
      const mid = n / 2 + Math.round(plan.offset / 2);
      const gap = 38; // meia-largura do fundo do vale (células)
      if (vertical) {
        mesas.push({ x0: 0, z0: 0, x1: mid - gap, z1: n, height: 20, angle: 10 });
        mesas.push({ x0: mid + gap, z0: 0, x1: n, z1: n, height: 16, angle: 10 });
      } else {
        mesas.push({ x0: 0, z0: 0, x1: n, z1: mid - gap, height: 20, angle: 10 });
        mesas.push({ x0: 0, z0: mid + gap, x1: n, z1: n, height: 16, angle: 10 });
      }
      scatter(2, 16, 20, [10, 10]);
      break;
    }
  }
  // Periferia (build 86): uma mesa alta a 20° bem fora do
  // miolo — trecho de morro forte, com transição de bairro a
  // 20° e carro subindo inclinado. Na ilha ela fica a 0,22n
  // do centro na direção sorteada: longe do miolo, mas com
  // terra bastante atrás pra altura não morrer no teto da
  // costa (a borda do mapa agora é mar).
  if (plan.type.id === 'colinas-suaves' ||
      plan.type.id === 'morro-parque') {
    const along = rng.range(-n * 0.08, n * 0.08);
    const off = n * 0.22;
    const cx = n / 2 + (dir === 1 ? off : dir === 3 ? -off : along);
    const cz = n / 2 + (dir === 0 ? off : dir === 2 ? -off : along);
    // Build 96: com o plano atrás da areia larga, a mesa de
    // 48 m empurrava a rua da periferia a ~34 m; 36 m mantém
    // o morro forte atenuado (~25 m na rua, build 86).
    mesa(cx, cz, 84, 64, 36, 20);
  }
  return mesas;
}

// Altura por célula do Modo Livre, pelo motor único: mesas da
// seed + urbanização por bairro (build 86: patamar por bairro
// de 48 células, transição a 10°, 20° só na periferia) + teto
// reto da costa/borda + praça levemente elevada + costa/píer
// fixos + patamar de lote.
export function computeFreeHeights(
  cells: string[], n: number, patternId: string, plan: ReliefPlan,
  lots: ReliefLot[] = [], roundabouts: [number, number, number, number][] = [],
): { heights: Uint8Array; maxHeight: number } {
  // Distância à costa (BFS a partir do mar), igual à História:
  // na ilha do Modo Livre a praia cerca a cidade inteira, então
  // teto e pinos de areia/mar saem da distância, não do z.
  const coastDist = new Int32Array(n * n).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < n * n; i++)
    if (cells[i] === 'M') { coastDist[i] = 0; queue.push(i); }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % n, z = Math.floor(i / n);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      const ni = nz * n + nx;
      if (coastDist[ni] === -1) {
        coastDist[ni] = coastDist[i] + 1; queue.push(ni);
      }
    }
  }
  // Terra da ilha principal (BFS do centro sem cruzar mar):
  // ilhota satélite é parque baixo, mesa da cidade não vira
  // montanha nela (praça sem montanha, build 86).
  const mainLand = new Uint8Array(n * n);
  {
    let seedI = Math.floor(n / 2) * n + Math.floor(n / 2);
    if (cells[seedI] === 'M') {
      let best = Infinity;
      for (let i = 0; i < n * n; i++) {
        if (cells[i] === 'M') continue;
        const d = Math.hypot(i % n - n / 2, Math.floor(i / n) - n / 2);
        if (d < best) { best = d; seedI = i; }
      }
    }
    const stack = [seedI];
    mainLand[seedI] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % n, z = Math.floor(i / n);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const ni = nz * n + nx;
        if (!mainLand[ni] && cells[ni] !== 'M') {
          mainLand[ni] = 1; stack.push(ni);
        }
      }
    }
  }
  return computeReliefHeights(cells, n, buildFreeMesas(cells, n, patternId, plan), {
    lots, roundabouts,
    lotPeakFootprintOnly: true,
    urban: {
      blockCells: 48,
      // Degrau de bairro de 12 células de transição: passo de
      // ~8,5 m (a ilha pequena tem poucos bairros entre a
      // costa e o miolo pra atenuar em degraus de 5,6 m).
      transitionCells: 12,
      angle: 10,
      peripheryAngle: 20,
      quantileCore: 0.75,
      quantilePeriphery: 0.95,
      fillGaps: true,
      isUrban: cell => 'CVXSE'.includes(cell),
      // Periferia: anel externo da ilha (a cidade acaba em
      // ~0,32n do centro; o anel de fora é onde o morro forte
      // mora, com transição a 20°).
      isPeriphery: (cx, cz) =>
        Math.hypot(cx - n / 2, cz - n / 2) > n * 0.20,
    },
    parkAngle: 10,
    parkBonusCap: 1.5,
    capAt: (x, z) => {
      // Borda do mapa desce em rampa reta de 20° (sem penhasco
      // no limite do mundo, onde o chão de fora é plano).
      // Build 96: perto da praia é TUDO nível do mar — areia
      // larga (12 células), calçadão e os primeiros quarteirões
      // planos em 0 até dist 28 (~110 m da água); só depois o
      // teto sobe. Na ilha pequena o teto volta a 20° (senão o
      // morro da periferia morre e some a ladeira de 20° das
      // builds 84/86); quem segura o barranco é o plano atrás
      // da areia + a atenuação por bairro. Antes o bairro de
      // trás virava barranco colado na areia (prints do Luan).
      const edge = Math.min(x, z, n - 1 - x, n - 1 - z);
      const coast = Math.max(0, coastDist[z * n + x] - 28) *
        risePerCell(20);
      const cap = Math.min(edge * risePerCell(20), coast);
      // Ilhota: morrinho de parque de no máximo 0,5 m.
      return mainLand[z * n + x] ? cap : Math.min(cap, 0.5);
    },
    pinnedAt: (cell, x, z) => {
      if (cell === 'M') return -1.5; // fundo do mar
      if (cell === 'A')
        // Areia PLANA no nível do mar (build 96): faixa larga
        // de 48 m a 0,25 m (um nível acima da água visual),
        // sem rampa — as duas primeiras fileiras são areia
        // molhada em 0, onde a espuma bate.
        return coastDist[z * n + x] <= 2 ? 0 : 0.25;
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
  // Build 86: mesa de distrito é matéria-prima atenuada pela
  // urbanização por bairro (patamar por bairro, transição a
  // 10°; industrial é periferia e mantém transição a 20°).
  // Residencial noroeste: mesa a 12 m — bairros em degraus de
  // ~5,6 m; a casa da Dona Cida (750,1091) fica no plano ao sul.
  { x0: 250, z0: 620, x1: 760, z1: 980, height: 12, angle: 10 },
  // Comercial centro-leste: mesa a 10 m.
  { x0: 1050, z0: 980, x1: 1420, z1: 1320, height: 10, angle: 10 },
  // Industrial nordeste (periferia): mesa a 20 m — galpões do
  // gato no bairro alto, transição a 20° pra entregar.
  { x0: 1180, z0: 360, x1: 1520, z1: 720, height: 20, angle: 20 },
  // Orla sul: mesa rasa a 5 m (perto da praia é baixo).
  { x0: 1050, z0: 1720, x1: 1500, z1: 1950, height: 5, angle: 10 },
  // Parque do Ninho: mesa única e baixa (7 m a 10°) — praça
  // da cidade, sem montanha; ninho/correio no norte plano.
  { x0: 180, z0: 1480, x1: 920, z1: 2050, height: 7, angle: 10 },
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
