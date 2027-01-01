// Tráfego de carros como lógica pura: faixa da mão direita sobre o
// asfalto desenhado (world/street.ts), pegada inteira checada contra a
// superfície antes de avançar, virada planejada antes do cruzamento
// pra sair já alinhado na faixa nova, retorno só em rua simples (nunca
// por cima do canteiro) e freio pra pedestre na zebra.
// Testável sem navegador.
import { CONFIG } from '../config';
import { StreetNetwork, Crosswalk, cellLeft, cellTop, worldToCell } from '../world/street';

const CS = CONFIG.cellSize; const N = () => CONFIG.cityCells;
export const CAR_LENGTH = 4.3;
export function carLen(c?: Pick<CarState, 'length'>): number { return c?.length ?? CAR_LENGTH; }
export const CAR_WIDTH = 1.9;
export const CAR_HEIGHT = 1.55;

export interface RoadGrid {
  cellAt(x: number, z: number): string;
  street?: StreetNetwork;
}
export type CarAxis = 'x' | 'z';
export interface CarState {
  x: number; z: number;          // centro do carro (já na faixa)
  axis: CarAxis; dir: 1 | -1;
  speed: number;
  heading: number;               // rotation.y do modelo
  uturnT: number;                // >0 fazendo retorno
  uturnFrom: number; uturnTo: number; uturnDir: 1 | -1;
  uturnHeadingFrom: number;
  // Virada planejada: ao alcançar pendingAt no eixo atual, troca pro
  // eixo/sentido novos já na faixa de saída.
  pendingAxis: CarAxis | null;
  pendingDir: 1 | -1;
  pendingAt: number;
  decidedCluster: number;        // cruzamento já avaliado (não sorteia de novo)
  id: number;                    // identidade estável (desempata cruzamento)
  blockedT: number;              // tempo parado (quebra impasse no cruzamento)
  curSpeed: number;              // velocidade atual (m/s), com rampa
  // Virada em arco: progresso, centro do círculo, ângulo inicial e sentido.
  turnT: number; turnDur: number;
  turnOx: number; turnOz: number;   // centro do arco
  turnA0: number; turnSweep: number; // ângulo inicial e giro total (±π/2)
  turnR: number;                     // raio do arco
  turnEndX: number; turnEndZ: number; // onde termina a curva
  turnAxis: CarAxis; turnDir: 1 | -1;
  turnSide: 'left' | 'right' | null; // seta durante a curva
  stopGap: number;                   // folga própria ao parar atrás de outro carro (build 59)
  length?: number;                   // comprimento real do veículo (m): ônibus 9m, mini caminhão 5.3m, carros ~4-4.5m
}
let nextCarId = 0;
const ACCEL = 4, DECEL = 16;          // rampa de velocidade (m/s²)
// Build 59: cada carro tem uma folga própria de parada entre 1,25 e 1,95 m
// (média 1,6 m). A variação tira o efeito de trem na fila.
export const STOP_GAP_MIN = 1.25;
export const STOP_GAP_MAX = 1.95;
export const STOP_GAP_BASE = 1.6;
const STOP_GAP_TRIGGER = 0.4;          // o freio começa STOP_GAP_TRIGGER antes de parar
// Folga de parada do carro, determinística pelo id (1 cm de resolução).
export function queueStopGap(id: number): number {
  const h = Math.imul((id | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  const t = (h % 1001) / 1000;
  return Math.round((STOP_GAP_MIN + t * (STOP_GAP_MAX - STOP_GAP_MIN)) * 100) / 100;
}
export const TURN_SPEED = 4.2;         // velocidade na curva (m/s)
const TURN_R = 3.0;                    // raio do arco da virada (m)
const TURN_T = TURN_R;                 // começa/termina R antes/depois do cruzamento das faixas
export const TURN_DUR = 1.12;          // duração da virada (s), ~ TURN_SPEED no arco

const cellIndex = (c: number) => Math.floor(c / CS + N() / 2);
const cellCenter = (i: number) => (i - N() / 2 + 0.5) * CS;
const headingFor = (axis: CarAxis, dir: number) =>
  axis === 'z' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);

// Pontos da pegada do carro (cantos + bordas + centro).
export function carFootprintPoints(x: number, z: number, axis: CarAxis): [number, number][] {
  const hl = CAR_LENGTH / 2 + 0.12, hw = CAR_WIDTH / 2 + 0.12;
  const pts: [number, number][] = [[x, z]];
  for (const along of [-hl, -hl / 2, 0, hl / 2, hl])
    for (const side of [-hw, hw])
      pts.push(axis === 'z' ? [x + side, z + along] : [x + along, z + side]);
  return pts;
}
// Pegada inteira sobre pista/faixa de pedestre (células V/X da grid).
export function footprintOnRoad(grid: RoadGrid, x: number, z: number, axis: CarAxis): boolean {
  const pts = carFootprintPoints(x, z, axis);
  if (grid.street) return pts.every(([px, pz]) => grid.street!.isDrivable(px, pz));
  return pts.every(([px, pz]) => 'VX'.includes(grid.cellAt(px, pz)));
}

// Continuidade da rua nos dois eixos a partir da célula atual.
function continuity(grid: RoadGrid, x: number, z: number, axis: CarAxis): number {
  const cx = cellIndex(x), cz = cellIndex(z);
  let n = 0;
  for (const s of [1, -1])
    for (let k = 1; k <= 3; k++) {
      const px = axis === 'x' ? cellCenter(cx + s * k) : x;
      const pz = axis === 'z' ? cellCenter(cz + s * k) : z;
      if (!'VX'.includes(grid.cellAt(px, pz))) break;
      n++;
    }
  return n;
}
// Orientação da rua no ponto: eixo com mais continuidade. null se
// não é rua ou é célula isolada sem saída.
export function roadAxisAt(grid: RoadGrid, x: number, z: number): CarAxis | null {
  if (!'VX'.includes(grid.cellAt(x, z))) return null;
  if (grid.street) {
    const info = grid.street.infoAtCell(worldToCell(x), worldToCell(z));
    if (info) {
      if (info.vertical && !info.horizontal) return 'z';
      if (info.horizontal && !info.vertical) return 'x';
      if (info.intersection) return continuity(grid, x, z, 'z') >= continuity(grid, x, z, 'x') ? 'z' : 'x';
    }
  }
  const vx = continuity(grid, x, z, 'x'), vz = continuity(grid, x, z, 'z');
  if (vx === 0 && vz === 0) return null;
  return vz >= vx ? 'z' : 'x';
}

// Coordenada lateral do centro da faixa da mão direita — a mesma
// geometria do asfalto desenhado (street.ts). Mão direita: rumo +Z ->
// faixa em -X; rumo +X -> faixa em +Z. Avenida: pista do lado direito,
// faixa externa dela.
export function laneLateralFor(grid: RoadGrid, x: number, z: number, axis: CarAxis, dir: number): number {
  if (grid.street) return grid.street.laneLateralAtWorld(x, z, axis, dir);
  // Grade falsa dos testes unitários: seção S V V S em células de 4 m.
  const lateral = axis === 'z' ? x : z;
  const idx = cellIndex(lateral);
  let lo = idx, hi = idx;
  const isRoad = (i: number) => axis === 'z'
    ? 'VX'.includes(grid.cellAt(cellCenter(i), z))
    : 'VX'.includes(grid.cellAt(x, cellCenter(i)));
  while (lo > 0 && isRoad(lo - 1)) lo--;
  while (hi < N() - 1 && isRoad(hi + 1)) hi++;
  if (hi - lo >= 3) { // avenida: faixa externa da pista da mão direita
    if (axis === 'z') return dir > 0 ? cellCenter(lo) : cellCenter(hi);
    return dir > 0 ? cellCenter(hi) : cellCenter(lo);
  }
  const center = (cellCenter(lo) + cellCenter(hi)) / 2;
  return center + (axis === 'z' ? -2 * dir : 2 * dir);
}

function isDivided(grid: RoadGrid, c: CarState): boolean {
  if (!grid.street) return false;
  return grid.street.roadGroupSpan(worldToCell(c.x), worldToCell(c.z), c.axis).length >= 4;
}

export function spawnCar(grid: RoadGrid, x: number, z: number,
  dir: 1 | -1, speed: number, preferredAxis?: CarAxis): CarState | null {
  if (!'VX'.includes(grid.cellAt(x, z))) return null;
  let axis: CarAxis | null;
  if (grid.street) {
    // Orientação real da via: avenida horizontal não aceita carro
    // nascendo atravessado só porque tem 2 células de largura.
    const info = grid.street.infoAtCell(worldToCell(x), worldToCell(z));
    if (!info) return null;
    if (info.intersection) axis = preferredAxis || 'z';
    else if (info.vertical) axis = 'z';
    else if (info.horizontal) axis = 'x';
    else return null;
  } else {
    axis = preferredAxis && continuity(grid, x, z, preferredAxis) > 0
      ? preferredAxis : roadAxisAt(grid, x, z);
  }
  if (!axis) return null;
  const lateral = laneLateralFor(grid, x, z, axis, dir);
  let cx = axis === 'z' ? lateral : x;
  let cz = axis === 'z' ? z : lateral;
  if (!footprintOnRoad(grid, cx, cz, axis)) {
    // Tenta o centro da célula no eixo longitudinal.
    if (axis === 'z') cz = cellCenter(cellIndex(z)); else cx = cellCenter(cellIndex(x));
    if (!footprintOnRoad(grid, cx, cz, axis)) return null;
  }
  const id = nextCarId++;
  return {
    x: cx, z: cz, axis, dir, speed, heading: headingFor(axis, dir),
    uturnT: 0, uturnFrom: 0, uturnTo: 0, uturnDir: dir, uturnHeadingFrom: 0,
    pendingAxis: null, pendingDir: dir, pendingAt: 0, decidedCluster: -1,
    id, blockedT: 0, curSpeed: speed, stopGap: queueStopGap(id),
    turnT: 0, turnDur: TURN_DUR,
    turnOx: 0, turnOz: 0, turnA0: 0, turnSweep: 0, turnR: TURN_R, turnEndX: 0, turnEndZ: 0,
    turnAxis: axis, turnDir: dir, turnSide: null,
  };
}

// Planeja a virada no cruzamento à frente: escolhe o sentido de saída
// e o ponto exato de virar (a linha da faixa de saída), pra sair do
// cruzamento já alinhado sem cortar calçada/canteiro.
function planTurn(grid: RoadGrid, c: CarState, rng: () => number) {
  if (!grid.street || c.pendingAxis) return;
  const ahead = grid.street.intersectionAhead(c.x, c.z, c.axis, c.dir, 26);
  if (!ahead || ahead.entryDist > 22 || ahead.cluster.id === c.decidedCluster) return;
  const cl = ahead.cluster;
  c.decidedCluster = cl.id;
  const straightLeg = c.axis === 'z'
    ? (c.dir > 0 ? cl.legs.south : cl.legs.north)
    : (c.dir > 0 ? cl.legs.east : cl.legs.west);
  const mustTurn = straightLeg.length === 0;
  if (!mustTurn && rng() >= 0.38) return;
  const turnAxis: CarAxis = c.axis === 'z' ? 'x' : 'z';
  const dirs: (1 | -1)[] = rng() < 0.5 ? [1, -1] : [-1, 1];
  const longitudinal = c.axis === 'z' ? c.z : c.x;
  for (const dir of dirs) {
    const leg = turnAxis === 'x'
      ? (dir > 0 ? cl.legs.east : cl.legs.west)
      : (dir > 0 ? cl.legs.south : cl.legs.north);
    if (!leg.length) continue;
    // Faixa de saída medida na perna de destino.
    const legCell = leg[Math.floor(leg.length / 2)];
    const lane = grid.street.laneLateralAtCell(legCell.x, legCell.z, turnAxis, dir);
    const distToTurn = (lane - longitudinal) * c.dir;
    if (distToTurn < CAR_LENGTH / 2 + 0.6 + TURN_T) continue; // tarde demais pra essa saída
    // Pegada virada no ponto de virada precisa caber no asfalto.
    const tx = c.axis === 'z' ? c.x : lane;
    const tz = c.axis === 'z' ? lane : c.z;
    if (!footprintOnRoad(grid, tx, tz, turnAxis)) continue;
    // A pegada na aproximação também precisa caber (T da orla: virar
    // pra pista distante encostaria o para-choque no calçadão).
    if (!footprintOnRoad(grid, tx, tz, c.axis)) continue;
    c.pendingAxis = turnAxis;
    c.pendingDir = dir;
    c.pendingAt = lane;
    return;
  }
}

// Virada imediata (entroncamento onde o plano não coube / grade falsa):
// só se a pegada virada e o avanço seguinte couberem no asfalto.
function tryTurn(grid: RoadGrid, c: CarState, rng: () => number): boolean {
  // Com rede urbana, virada imediata só dentro de cruzamento: rua
  // interrompida por praça/mercado faz retorno na faixa, não vira
  // pra cima do lote.
  if (grid.street) {
    const info = grid.street.infoAtCell(worldToCell(c.x), worldToCell(c.z));
    if (!info || !info.intersection) return false;
  }
  const axis: CarAxis = c.axis === 'z' ? 'x' : 'z';
  const dirs: (1 | -1)[] = rng() < 0.5 ? [1, -1] : [-1, 1];
  for (const dir of dirs) {
    if (!footprintOnRoad(grid, c.x, c.z, axis)) continue;
    // Não vira pra pista de mão contrária da avenida.
    if (grid.street) {
      const lane = laneLateralFor(grid, c.x, c.z, axis, dir);
      const lateral = axis === 'z' ? c.x : c.z;
      if (Math.abs(lane - lateral) > 4.5) continue;
    }
    const ax = c.x + (axis === 'x' ? dir * 1.6 : 0);
    const az = c.z + (axis === 'z' ? dir * 1.6 : 0);
    if (!footprintOnRoad(grid, ax, az, axis)) continue;
    c.axis = axis; c.dir = dir; c.heading = headingFor(axis, dir);
    c.pendingAxis = null;
    return true;
  }
  return false;
}

// Carro já dentro da caixa do cruzamento (sobre a zebra ou no miolo):
// a partir daí ele sai, não para mais em cima por causa do tráfego
// transversal (a vez dele de ceder é antes da linha de retenção).
export function inCrossingBox(grid: RoadGrid, c: CarState): boolean {
  if (!grid.street) return false;
  const half = carLen(c) / 2;
  for (const off of [-half, 0, half]) {
    const x = c.axis === 'z' ? c.x : c.x + off;
    const z = c.axis === 'z' ? c.z + off : c.z;
    const info = grid.street.infoAtCell(worldToCell(x), worldToCell(z));
    if (info && (info.char === 'X' || info.intersection)) return true;
  }
  return false;
}

// Freio para carro à frente: trata cada outro carro como caixa (próprio
// eixo ou atravessado na virada) e desacelera para parar com folga antes
// do para-choque dele. Sem carro à frente, 1 (sem freio). Com a grid,
// quem já está na caixa do cruzamento ignora o carro atravessado.
export function carBrakeScale(c: CarState, others: CarState[], grid?: RoadGrid): number {
  if (c.uturnT > 0) return 1;
  const fx = c.axis === 'x' ? c.dir : 0, fz = c.axis === 'z' ? c.dir : 0;
  let scale = 1;
  const stopGap = c.stopGap ?? STOP_GAP_BASE;
  const releaseGap = stopGap - STOP_GAP_TRIGGER;
  const LOOK = 20;
  const committed = grid ? inCrossingBox(grid, c) : false;
  for (const o of others) {
    if (o === c) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const ahead = dx * fx + dz * fz;
    if (ahead <= 0) continue; // atrás ou lado: nunca freia por ele
    if (committed && o.axis !== c.axis) continue; // já na caixa: sai dela
    const side = Math.abs(dx * fz - dz * fx);
    // Impasse no cruzamento: carros em eixos diferentes parados um
    // esperando o outro. Depois de 1,5 s parado, o de menor id passa
    // e o outro continua esperando.
    if (o.axis !== c.axis && c.id < o.id && c.blockedT >= 1.5 && o.blockedT >= 1.5) continue;
    const myLen = carLen(c), otherLen = carLen(o);
    const halfAlong = (o.axis === c.axis ? otherLen : CAR_WIDTH) / 2;
    const halfLat = (o.axis === c.axis ? CAR_WIDTH : otherLen) / 2;
    if (side > CAR_WIDTH / 2 + halfLat + 0.25) continue;
    const gap = ahead - myLen / 2 - halfAlong;
    if (gap > LOOK) continue;
    if (gap <= stopGap) return 0;
    scale = Math.min(scale, (gap - releaseGap) / 8);
  }
  return Math.max(0, scale);
}

export interface CrossingPedestrian { x: number; z: number; crosswalkId: number; }

// Folga do para-choque antes da linha de retenção: o carro para com
// o para-choque antes da faixa branca, não em cima dela.
const XLINE_GAP = 0.75;
const BOX_MARGIN = 0.4;
// Rampa de frenagem até o ponto de parada (d = distância até ele).
const rampToStop = (d: number) =>
  d <= 0.35 ? 0 : Math.min(1, (d - 0.1) / 9);

// Coordenada longitudinal do CENTRO do carro parado antes da linha
// de retenção que vale para o sentido dele (ou antes da própria zebra
// quando aquele lado não tem linha).
function crosswalkStopCoord(cw: Crosswalk, axis: CarAxis, dir: 1 | -1, len = CAR_LENGTH): number {
  const line = cw.stopLines.find(l => l.dir === dir);
  let outer: number;
  if (axis === 'z') {
    if (line) outer = dir > 0 ? line.rect.minZ : line.rect.maxZ;
    else outer = dir > 0 ? cw.rect.minZ - 1.65 : cw.rect.maxZ + 1.65;
  } else {
    if (line) outer = dir > 0 ? line.rect.minX : line.rect.maxX;
    else outer = dir > 0 ? cw.rect.minX - 1.65 : cw.rect.maxX + 1.65;
  }
  return dir > 0 ? outer - XLINE_GAP - len / 2 : outer + XLINE_GAP + len / 2;
}

interface CrossingZone {
  clusterId: number;   // cruzamento da zona (-1 em zebra de meio de quadra)
  stopCoord: number;   // centro do carro parado antes da linha
  exitDist: number;    // distância (a partir do centro) até sair inteiro da zona
  dStop: number;       // distância (com sinal) até stopCoord
  committed: boolean;  // para-choque já passou da borda da zebra
}
// Cruzamento (cluster) de onde o carro está agora: miolo ou zebra
// colada nele. -1 se está fora de cruzamento.
function clusterOfCar(grid: RoadGrid, c: CarState): number {
  if (!grid.street) return -1;
  const half = carLen(c) / 2;
  for (const off of [-half, 0, half]) {
    const x = c.axis === 'z' ? c.x : c.x + off;
    const z = c.axis === 'z' ? c.z + off : c.z;
    const cx = worldToCell(x), cz = worldToCell(z);
    const info = grid.street.infoAtCell(cx, cz);
    if (!info) continue;
    if (info.intersection) return info.clusterId;
    if (info.char === 'X') {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nb = grid.street.infoAtCell(cx + dx, cz + dz);
        if (nb && nb.intersection) return nb.clusterId;
      }
    }
  }
  return -1;
}
// Próxima zona de travessia/cruzamento em que o carro vai entrar (a
// zebra de entrada, que tem linha de retenção no sentido dele). Null
// quando a próxima zebra é de saída ou não há zebra à frente.
function crossingZoneAhead(grid: RoadGrid, c: CarState): CrossingZone | null {
  if (!grid.street) return null;
  const lateral = c.axis === 'z' ? c.x : c.z;
  const longitudinal = c.axis === 'z' ? c.z : c.x;
  let best: CrossingZone | null = null;
  // Build 60: só zebras do entorno (índice espacial), com teto de
  // 160 m à frente. Zona mais longe que isso nunca freia
  // (rampToStop satura em ~9 m) e ceder pra ela também não muda
  // a escala — devolver null dá o mesmo resultado sem varrer as
  // ~25 mil zebras do mapa de 9,2 km a cada carro, a cada passo.
  for (const cw of grid.street.crosswalksNear(c.x, c.z, 192)) {
    if (cw.roadAxis !== c.axis || !cw.stopLines.some(l => l.dir === c.dir)) continue;
    const latMin = c.axis === 'z' ? cw.rect.minX : cw.rect.minZ;
    const latMax = c.axis === 'z' ? cw.rect.maxX : cw.rect.maxZ;
    if (lateral < latMin - 0.6 || lateral > latMax + 0.6) continue;
    const myLen = carLen(c);
    const stopCoord = crosswalkStopCoord(cw, c.axis, c.dir, myLen);
    const dStop = (stopCoord - longitudinal) * c.dir;
    if (dStop < -(myLen + XLINE_GAP + 1.5) || dStop > 160) continue; // já passou / longe demais pra importar
    if (best && dStop >= best.dStop) continue;
    const nearEdge = c.axis === 'z'
      ? (c.dir > 0 ? cw.rect.minZ : cw.rect.maxZ)
      : (c.dir > 0 ? cw.rect.minX : cw.rect.maxX);
    let farEdge = c.axis === 'z'
      ? (c.dir > 0 ? cw.rect.maxZ : cw.rect.minZ)
      : (c.dir > 0 ? cw.rect.maxX : cw.rect.minX);
    let clusterId = -1;
    if (cw.kind === 'intersection' && cw.cells.length) {
      // Cluster do cruzamento do outro lado da zebra de entrada.
      const c0 = cw.cells[0];
      const ex = c.axis === 'z' ? c0.x : c0.x + c.dir;
      const ez = c.axis === 'z' ? c0.z + c.dir : c0.z;
      const info = grid.street.infoAtCell(ex, ez) ?? grid.street.infoAtCell(c0.x, c0.z);
      const cl = info && info.clusterId >= 0 ? grid.street.clusters[info.clusterId] : null;
      if (cl) {
        clusterId = cl.id;
        // Sai inteiro do miolo e também da zebra do outro lado.
        const clFar = c.axis === 'z'
          ? (c.dir > 0 ? cellTop(cl.maxZ + 1) : cellTop(cl.minZ))
          : (c.dir > 0 ? cellLeft(cl.maxX + 1) : cellLeft(cl.minX));
        farEdge = clFar + c.dir * CS;
      }
    }
    const exitCoord = farEdge + c.dir * (BOX_MARGIN + CAR_LENGTH / 2);
    const exitDist = (exitCoord - longitudinal) * c.dir;
    const front = longitudinal + c.dir * CAR_LENGTH / 2;
    const committed = (front - nearEdge) * c.dir > 0;
    best = { clusterId, stopCoord, exitDist, dStop, committed };
  }
  return best;
}

// Regra da caixa do cruzamento: cede ao tráfego transversal antes da
// linha de retenção (nunca no miolo/em cima da zebra) e só entra se
// couber inteiro depois da zona (não amontoa no cruzamento).
// Prioridade no cruzamento (vale para carro parado ou em movimento):
// passa primeiro quem está mais perto da linha de retenção, ou seja,
// quem chegou antes; empate desempata pelo id do carro. Assim só um
// carro por vez entra em cada conflito e o cruzamento não trava.
// Devolve 0..1 (mesma escala de speedScale do stepCar).
export function boxBrakeScale(grid: RoadGrid, c: CarState, others: CarState[]): number {
  if (!grid.street || c.turnT > 0 || c.uturnT > 0) return 1;
  const zone = crossingZoneAhead(grid, c);
  if (!zone || zone.committed) return 1; // já entrou: sai da zona
  const fx = c.axis === 'x' ? c.dir : 0, fz = c.axis === 'z' ? c.dir : 0;
  let yieldCross = false, yieldQueue = false;
  for (const o of others) {
    if (o === c) continue;
    const dx = o.x - c.x, dz = o.z - c.z;
    const ahead = dx * fx + dz * fz;
    const side = Math.abs(dx * fz - dz * fx);
    if (o.axis !== c.axis) {
      // Só há conflito transversal em cruzamento (zebra de meio de
      // quadra não recebe carro atravessado).
      if (zone.clusterId < 0) continue;
      // Já ocupando o miolo/zebra deste cruzamento: eu cedo.
      if (clusterOfCar(grid, o) === zone.clusterId) { yieldCross = true; continue; }
      const oz = crossingZoneAhead(grid, o);
      if (!oz || oz.clusterId !== zone.clusterId) continue; // outro cruzamento
      if (oz.committed) { yieldCross = true; continue; }
      // Quem está mais perto da linha passa primeiro; empate pelo id.
      if (oz.dStop < zone.dStop - 0.02 ||
          (Math.abs(oz.dStop - zone.dStop) <= 0.02 && o.id < c.id)) yieldCross = true;
    } else if (o.dir === c.dir) {
      // Fila na mesma faixa: só entra se o carro à frente deixa
      // espaço para parar inteiro depois da zona.
      if (ahead <= 0 || side > CAR_WIDTH + 0.35) continue;
      if (ahead < zone.exitDist + carLen(c) + 1.7) yieldQueue = true;
    }
  }
  return yieldCross || yieldQueue ? rampToStop(zone.dStop) : 1;
}

// Freio pra pedestre atravessando na zebra à frente: desacelera e para
// antes da linha de retenção; quem já está sobre a zebra sai dela
// devagar em vez de parar em cima. Sem pedestre, 1 (sem freio).
export function crosswalkBrakeScale(grid: RoadGrid, c: CarState,
  peds: CrossingPedestrian[]): number {
  if (!grid.street || !peds.length) return 1;
  const lateral = c.axis === 'z' ? c.x : c.z;
  const longitudinal = c.axis === 'z' ? c.z : c.x;
  // Distância até o ponto de parada antes da linha de retenção.
  const myLen = carLen(c);
  const distTo = (cw: Crosswalk) =>
    (crosswalkStopCoord(cw, c.axis, c.dir, myLen) - longitudinal) * c.dir;
  const across = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
    const latMin = c.axis === 'z' ? r.minX : r.minZ;
    const latMax = c.axis === 'z' ? r.maxX : r.maxZ;
    return lateral >= latMin - 0.6 && lateral <= latMax + 0.6;
  };
  // Primeira zebra que o carro encontra à frente (a de entrada do
  // cruzamento): é nela que ele para, mesmo que o pedestre esteja
  // na zebra do outro lado do cruzamento. Assim não para no meio.
  let firstDist = Infinity;
  // Build 60: entorno apenas (índice espacial). Zebra a mais de
  // 80 m não freia (rampToStop satura em ~9 m); sem zebra no
  // entorno, firstDist infinito devolve 1, igual ao cálculo
  // varrendo o mapa inteiro.
  for (const cw of grid.street.crosswalksNear(c.x, c.z, 80)) {
    if (cw.roadAxis !== c.axis || !across(cw.rect)) continue;
    const d = distTo(cw);
    if (d < -myLen) continue; // já passou da zebra
    if (d < firstDist) firstDist = d;
  }
  if (!Number.isFinite(firstDist)) return 1;
  // Algum pedestre em zebra à frente (até 16 m)?
  let pedAhead = false;
  for (const ped of peds) {
    const cw = grid.street.crosswalks[ped.crosswalkId];
    if (!cw || cw.roadAxis !== c.axis || !across(cw.rect)) continue;
    const r = cw.rect;
    if (ped.x < r.minX - 0.4 || ped.x > r.maxX + 0.4 ||
        ped.z < r.minZ - 0.4 || ped.z > r.maxZ + 0.4) continue;
    const d = distTo(cw);
    if (d < -myLen) continue;
    // Zebra do mesmo cruzamento (par a até 24 m: entrada e saída) ou
    // a própria primeira zebra. Zebra de outro cruzamento fica de fora.
    if (d <= firstDist + 28) { pedAhead = true; break; }
  }
  if (!pedAhead) return 1;
  if (firstDist < 0) return 0.35; // sobre a zebra: sai devagar
  return rampToStop(firstDist);
}

export type CarStepResult = 'drive' | 'uturn' | 'despawn';
// Lado da seta: 'right'/'left' quando há virada planejada ou em curso.
export function carBlinkerSide(c: CarState): 'left' | 'right' | null {
  if (c.turnT > 0) return c.turnSide;
  const turnAxis = c.pendingAxis, turnDir = c.pendingDir;
  if (!turnAxis || turnAxis === c.axis) return null;
  const fx = c.axis === 'x' ? c.dir : 0, fz = c.axis === 'z' ? c.dir : 0;
  const nx = turnAxis === 'x' ? turnDir : 0, nz = turnAxis === 'z' ? turnDir : 0;
  // direita do carro = (-fz, fx)
  const dot = nx * -fz + nz * fx;
  return dot > 0.5 ? 'right' : dot < -0.5 ? 'left' : null;
}

// Começa a virada em arco circular: tangente à faixa atual no início e
// à faixa de saída no fim, com o carro andando em volta do centro.
function startTurn(grid: RoadGrid, c: CarState, turnAxis: CarAxis, turnDir: 1 | -1): boolean {
  const fx = c.axis === 'x' ? c.dir : 0, fz = c.axis === 'z' ? c.dir : 0;
  const nx = turnAxis === 'x' ? turnDir : 0, nz = turnAxis === 'z' ? turnDir : 0;
  const Cx = c.axis === 'z' ? c.x : c.pendingAt;
  const Cz = c.axis === 'z' ? c.pendingAt : c.z;
  const R = TURN_R;
  const P0x = Cx - fx * R, P0z = Cz - fz * R;
  const P3x = Cx + nx * R, P3z = Cz + nz * R;
  // A curva só começa se a pegada caber no asfalto no início (eixo
  // antigo) e no fim (eixo novo).
  if (!footprintOnRoad(grid, P0x, P0z, c.axis)) return false;
  if (!footprintOnRoad(grid, P3x, P3z, turnAxis)) return false;
  // Direita do carro = (-fz, fx). O centro fica do lado da curva.
  const rvx = -fz, rvz = fx;
  const side = nx * rvx + nz * rvz > 0 ? 1 : -1; // +1 direita, -1 esquerda
  const Ox = Cx - fx * R + rvx * side * R;
  const Oz = Cz - fz * R + rvz * side * R;
  c.turnOx = Ox; c.turnOz = Oz; c.turnR = R;
  c.turnA0 = Math.atan2(P0z - Oz, P0x - Ox);
  c.turnSweep = side * Math.PI / 2;
  c.turnEndX = P3x; c.turnEndZ = P3z;
  c.x = P0x; c.z = P0z;
  c.turnSide = carBlinkerSide({ ...c, turnT: 0, pendingAxis: turnAxis, pendingDir: turnDir });
  c.turnT = c.turnDur = TURN_DUR;
  c.turnAxis = turnAxis; c.turnDir = turnDir;
  c.curSpeed = Math.min(c.curSpeed, TURN_SPEED);
  c.pendingAxis = null;
  return true;
}

// Avança um passo. speedScale <1 é freio (cocô, pássaro, zebra).
// rng decide viradas em cruzamento (injetável pros testes).
export function stepCar(grid: RoadGrid, c: CarState, dt: number,
  rng: () => number = Math.random, speedScale = 1): CarStepResult {
  if (c.turnT > 0) {
    c.turnT = Math.max(0, c.turnT - dt);
    const u = 1 - c.turnT / c.turnDur;
    const th = c.turnA0 + c.turnSweep * u;
    c.x = c.turnOx + c.turnR * Math.cos(th);
    c.z = c.turnOz + c.turnR * Math.sin(th);
    // Tangente do círculo: o heading acompanha o arco.
    const dirS = Math.sign(c.turnSweep);
    c.heading = Math.atan2(-Math.sin(th) * dirS, Math.cos(th) * dirS);
    c.curSpeed = Math.min(c.curSpeed, TURN_SPEED);
    // Na metade da curva o eixo já é o novo (caixa/pegada alinhadas
    // com a faixa de saída).
    if (u >= 0.5 && c.axis !== c.turnAxis) { c.axis = c.turnAxis; c.dir = c.turnDir; }
    if (c.turnT === 0) {
      c.x = c.turnEndX; c.z = c.turnEndZ;
      c.axis = c.turnAxis; c.dir = c.turnDir;
      c.heading = headingFor(c.axis, c.dir);
      c.turnSide = null;
    }
    return 'drive';
  }
  if (c.uturnT > 0) {
    c.uturnT = Math.max(0, c.uturnT - dt);
    const p = 1 - c.uturnT / 0.85;
    const eased = p * p * (3 - 2 * p);
    const lateral = c.uturnFrom + (c.uturnTo - c.uturnFrom) * eased;
    if (c.axis === 'z') c.x = lateral; else c.z = lateral;
    c.heading = c.uturnHeadingFrom + Math.PI * eased;
    c.curSpeed = Math.min(c.curSpeed, TURN_SPEED);
    if (c.uturnT === 0) { c.dir = c.uturnDir; c.heading = headingFor(c.axis, c.dir); }
    return 'uturn';
  }
  // Rampa de velocidade: acelera devagar depois de parar e freia forte.
  let target = c.speed * speedScale;
  if (c.pendingAxis) {
    const distToTurn = (c.pendingAt - (c.axis === 'z' ? c.z : c.x)) * c.dir;
    if (distToTurn < 9) target = Math.min(target, TURN_SPEED); // freia antes de virar
  }
  if (c.curSpeed < target) c.curSpeed = Math.min(target, c.curSpeed + ACCEL * dt);
  else c.curSpeed = Math.max(target, c.curSpeed - DECEL * dt);
  let advance = c.curSpeed * dt;
  if (advance > 0) planTurn(grid, c, rng);

  // Avanço em segmentos: pode virar no meio do passo, no ponto
  // planejado, e continuar já no eixo novo.
  let guard = 0;
  while (advance > 0 && guard++ < 3) {
    const longitudinal = c.axis === 'z' ? c.z : c.x;
    let segment = advance;
    let willTurn = false;
    if (c.pendingAxis) {
      // A curva começa TURN_T metros antes do cruzamento das faixas.
      const trigger = c.pendingAt - c.dir * TURN_T;
      const distToTurn = (trigger - longitudinal) * c.dir;
      if (distToTurn <= advance) {
        segment = Math.max(0, distToTurn);
        willTurn = true;
      }
    }
    const laneTarget = laneLateralFor(grid, c.x, c.z, c.axis, c.dir);
    const lateral = c.axis === 'z' ? c.x : c.z;
    const align = Math.max(-3.2 * dt, Math.min(3.2 * dt, laneTarget - lateral));
    const candidates: [number, number][] = [
      c.axis === 'z' ? [c.x + align, c.z + c.dir * segment] : [c.x + c.dir * segment, c.z + align],
      c.axis === 'z' ? [c.x, c.z + c.dir * segment] : [c.x + c.dir * segment, c.z],
    ];
    let moved = false;
    for (const [nx, nz] of candidates) {
      if (footprintOnRoad(grid, nx, nz, c.axis)) { c.x = nx; c.z = nz; moved = true; break; }
    }
    if (!moved) break;
    advance -= segment;
    if (willTurn && c.pendingAxis) {
      const turnAxis = c.pendingAxis, turnDir = c.pendingDir;
      if (startTurn(grid, c, turnAxis, turnDir)) return 'drive';
      c.pendingAxis = null; // não coube: segue reto / resolve abaixo
      break;
    }
    break;
  }
  if (advance <= 0.0001) return 'drive';
  // Bloqueado: tenta virar (entroncamento) antes de retornar.
  if (tryTurn(grid, c, rng)) return 'drive';
  // Fim da rua simples: retorno girando pra faixa oposta. Em avenida
  // com canteiro não há retorno por cima do canteiro.
  if (!isDivided(grid, c)) {
    const newDir = (c.dir * -1) as 1 | -1;
    const target = laneLateralFor(grid, c.x, c.z, c.axis, newDir);
    const lateral = c.axis === 'z' ? c.x : c.z;
    const tx = c.axis === 'z' ? target : c.x;
    const tz = c.axis === 'z' ? c.z : target;
    if (footprintOnRoad(grid, tx, tz, c.axis)) {
      c.uturnT = 0.85;
      c.uturnFrom = lateral; c.uturnTo = target;
      c.uturnDir = newDir; c.uturnHeadingFrom = c.heading;
      c.pendingAxis = null;
      return 'uturn';
    }
  }
  return 'despawn'; // sem saída nenhuma: quem chama remove longe do jogador
}
