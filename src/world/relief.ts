// Relevo do Modo Livre (builds 82-83): a seed sorteia um TIPO
// de relevo e os parâmetros dele; o gerador transforma isso num
// campo de altura por célula (X/Z do grid + Y quantizado de
// 0,25 m, mesmo formato do piloto da História em terrain.ts).
// Plano completo e parâmetros em docs/RELEVO-LIVRE.md.
//
// Regras que mantêm a cidade jogável em 3 eixos:
// - morro de verdade (build 83): amplitude de 30-40 m nos tipos
//   de morro, rua em ladeira visível (declive típico de 10-20%,
//   teto de ~21% por célula no limitador de declive) e bairro
//   inteiro no topo — distrito construído não é plano em 0: rua
//   e calçada acompanham o campo base e cada lote de prédio vira
//   um platô (terraço) na altura média dele, com o entorno
//   rampando até a calçada, então prédio não flutua nem enterra;
// - parque/praça (P) ganha bônus de morro por cima do campo
//   base, com máscara borrada larga pra encosta descer pelo
//   bairro sem virar degrau (parque é pequeno, morro é do bairro);
// - costa (Orla) tem perfil próprio: fundo do mar desce, areia
//   sobe da linha da água e a avenida beira-mar fica baixa;
// - píer (I) fica em 0: deck é altura absoluta sobre a água.
// Tudo determinístico por seed, em RNG próprio (':relevo'), pra
// não deslocar nenhum sorteio existente da cidade.
import { Rng } from '../core/rng';
import { heightToLevel } from './terrain';

export type ReliefTypeId =
  'plano-costeiro' | 'colinas-suaves' | 'morro-parque' | 'encosta' | 'vale';

export interface ReliefType {
  id: ReliefTypeId;
  label: string;
  description: string;
  // Amplitude do campo base (m) e comprimento de onda (células
  // de 4 m): amplitude/onda manda no declive máximo da rua.
  amplitude: number;
  wavelength: number;
  // Bônus de morro em parque/praça (m), por cima do campo base,
  // e raio (células) da máscara borrada que espalha esse morro
  // pelo bairro: parque tem até ~48 m de lado, morro de 30 m
  // dentro dele seria penhasco — o morro é do bairro, o parque
  // é o topo.
  parkBonus: number;
  parkRadius: number;
}

export const RELIEF_TYPES: Record<ReliefTypeId, ReliefType> = {
  'plano-costeiro': {
    id: 'plano-costeiro', label: 'Plano costeiro',
    description: 'Cidade baixa e quase plana, subindo devagar pra dentro; o relevo mora na praia.',
    amplitude: 6, wavelength: 200, parkBonus: 4, parkRadius: 12,
  },
  'colinas-suaves': {
    id: 'colinas-suaves', label: 'Colinas',
    description: 'Morros de 30 m de bairro pra bairro, rua em ladeira subindo e descendo.',
    amplitude: 42, wavelength: 180, parkBonus: 10, parkRadius: 12,
  },
  'morro-parque': {
    id: 'morro-parque', label: 'Morro no parque',
    description: 'O bairro sobe pro parque no topo do morro, a 30-40 m, pra pousar lá em cima.',
    amplitude: 34, wavelength: 165, parkBonus: 64, parkRadius: 16,
  },
  'encosta': {
    id: 'encosta', label: 'Encosta',
    description: 'Um lado da cidade no alto (bairro no topo, ~40 m), o outro embaixo: ladeira atravessando os bairros.',
    amplitude: 38, wavelength: 200, parkBonus: 8, parkRadius: 12,
  },
  'vale': {
    id: 'vale', label: 'Vale fundo',
    description: 'Um vale fundo corta a cidade e os bairros sobem 30 m ou mais dos dois lados dele.',
    amplitude: 38, wavelength: 180, parkBonus: 8, parkRadius: 12,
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
  phase: number;   // fase do ruído (células)
}

// Seed -> plano de relevo. RNG próprio: ligar o relevo não pode
// mudar rua, prédio nem prop de uma seed que o jogador já tem.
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

// Ruído de valor determinístico (mesma família do contorno da
// ilha da História): hash inteiro + interpolação suave.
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
  // Oitavas altas fracas (build 83): com amplitude de morro, a
  // oitava fina viraria lombada em toda rua; quem manda no
  // declive é a onda larga.
  return valueNoise(x, y, seed) * 0.7 +
    valueNoise(x * 2.2, y * 2.2, seed + 1) * 0.21 +
    valueNoise(x * 4.6, y * 4.6, seed + 2) * 0.09;
}
const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

// Borra separável com janela deslizante, O(N²) por passada.
function boxBlur(src: Float32Array, n: number, radius: number): Float32Array {
  const tmp = new Float32Array(n * n);
  const out = new Float32Array(n * n);
  for (let z = 0; z < n; z++) {
    let acc = 0;
    for (let x = -radius; x <= radius; x++)
      acc += src[z * n + Math.max(0, Math.min(n - 1, x))];
    for (let x = 0; x < n; x++) {
      tmp[z * n + x] = acc / (2 * radius + 1);
      acc += src[z * n + Math.min(n - 1, x + radius + 1)] -
        src[z * n + Math.max(0, x - radius)];
    }
  }
  for (let x = 0; x < n; x++) {
    let acc = 0;
    for (let z = -radius; z <= radius; z++)
      acc += tmp[Math.max(0, Math.min(n - 1, z)) * n + x];
    for (let z = 0; z < n; z++) {
      out[z * n + x] = acc / (2 * radius + 1);
      acc += tmp[Math.min(n - 1, z + radius + 1) * n + x] -
        tmp[Math.max(0, z - radius) * n + x];
    }
  }
  return out;
}

// Campo base (metros) numa célula, antes de costa/parque.
function baseHeight(plan: ReliefPlan, patternId: string,
                    x: number, z: number, n: number): number {
  const { type } = plan;
  const noise = fbm((x + plan.phase) / type.wavelength,
    (z + plan.phase * 0.7) / type.wavelength, plan.noiseSeed);
  const cx = x - n / 2, cz = z - n / 2;
  const along = cx * Math.cos(plan.angle) + cz * Math.sin(plan.angle);
  let h: number;
  switch (type.id) {
    case 'encosta':
      // Rampa concentrada na direção sorteada (ladeira de
      // verdade no meio, platô no topo) + ondulação por cima.
      h = type.amplitude * smooth(along / (n * 0.6) + 0.5) +
        type.amplitude * 0.14 * noise;
      break;
    case 'vale': {
      // Fundo do vale perto do eixo, bairros subindo pros lados.
      const dist = Math.abs(along - plan.offset);
      h = type.amplitude * Math.pow(smooth(dist / (n * 0.42)), 1.3) +
        type.amplitude * 0.12 * noise;
      break;
    }
    default:
      h = type.amplitude * noise;
  }
  if (patternId === 'orla') {
    // Beira-mar baixa sempre: o campo só entra pra dentro da
    // avenida (z >= 64 é a avenida; cidade de verdade z > 72).
    // Rampa larga (150 células): com morro de 35 m atrás, rampa
    // curta viraria paredão logo depois do calçadão.
    h *= smooth((z - 60) / 150);
    if (type.id === 'plano-costeiro')
      h += 3 * smooth((z - 72) / (n - 72)); // sobe devagar pra dentro
  }
  // Borda do mapa desce pra perto de 0: sem penhasco no limite
  // do mundo (o chão base fora da cidade é plano).
  const edge = Math.min(x, z, n - 1 - x, n - 1 - z);
  h *= 0.2 + 0.8 * smooth(edge / 64);
  return h;
}

// Lote de prédio (células) que vira platô: o gerador passa os
// prédios colocados e cada footprint achata na altura média.
export interface ReliefLot { x: number; z: number; w: number; d: number }

// Teto de declive entre células vizinhas (m por célula de 4 m):
// ~18% de grade, ladeira forte de bairro de morro sem virar
// penhasco. O limitador abaixo garante o teto em qualquer seed;
// a validação (validateCity) cobra o mesmo em níveis.
export const MAX_SLOPE_PER_CELL = 0.85;

// Limitador de declive: relaxação que aproxima vizinhos acima
// do teto (sobe o vale, desce o pico, meio a meio), com células
// fixas (costa, píer e platô de lote) imóveis — o entorno rampa
// até elas. Varreduras alternando o sentido propagam o ajuste;
// para quando nenhum par passa do teto.
function limitSlope(field: Float32Array, pinned: Uint8Array, n: number) {
  for (let sweep = 0; sweep < 100; sweep++) {
    let worst = 0;
    const fwd = sweep % 2 === 0;
    for (let zi = 0; zi < n; zi++) {
      const z = fwd ? zi : n - 1 - zi;
      for (let xi = 0; xi < n; xi++) {
        const x = fwd ? xi : n - 1 - xi;
        const i = z * n + x;
        for (const j of [x + 1 < n ? i + 1 : -1, z + 1 < n ? i + n : -1]) {
          if (j < 0) continue;
          const diff = field[i] - field[j];
          const excess = Math.abs(diff) - MAX_SLOPE_PER_CELL;
          if (excess <= 0) continue;
          if (excess > worst) worst = excess;
          const move = excess / 2 * Math.sign(diff);
          if (!pinned[i] && !pinned[j]) {
            field[i] -= move; field[j] += move;
          } else if (!pinned[i]) field[i] -= move * 2;
          else if (!pinned[j]) field[j] += move * 2;
        }
      }
    }
    if (worst <= 0.001) break;
  }
}

// Altura por célula do Modo Livre: campo base + morro de parque
// + perfil de costa + platô por lote, com declive limitado,
// quantizado no nível de 0,25 m do manifest.
export function computeFreeHeights(
  cells: string[], n: number, patternId: string, plan: ReliefPlan,
  lots: ReliefLot[] = [],
): { heights: Uint8Array; maxHeight: number } {
  // Máscara de parque borrada no raio do tipo: o morro nasce no
  // parque e a encosta desce pelo bairro até a calçada.
  const parkMask = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++)
    parkMask[i] = cells[i] === 'P' ? 1 : 0;
  const parkBlur = boxBlur(boxBlur(parkMask, n, plan.type.parkRadius),
    n, plan.type.parkRadius);

  const field = new Float32Array(n * n);
  const pinned = new Uint8Array(n * n);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x;
    const cell = cells[i];
    let h = baseHeight(plan, patternId, x, z, n);
    if (cell === 'M') {
      // Fundo do mar: desce a partir da linha da água (z=48).
      h = Math.max(-2, -0.35 - Math.max(0, 47 - z) * 0.055);
      pinned[i] = 1;
    } else if (cell === 'A') {
      // Areia: sobe da água (z=48) pro calçadão (z=63).
      h = -0.2 + Math.max(0, z - 47) * 0.085;
      pinned[i] = 1;
    } else if (cell === 'I') {
      h = 0; // píer: deck em altura absoluta
      pinned[i] = 1;
    } else {
      h += plan.type.parkBonus * parkBlur[i] *
        (patternId === 'orla' ? smooth((z - 56) / 60) : 1);
    }
    field[i] = h;
  }
  // Borra leve (raio 1): tira degrau de quantização sem achatar
  // o morro. Costa/píer reaplicados depois pra praia não herdar
  // altura da avenida.
  const soft = boxBlur(field, n, 1);
  for (let i = 0; i < n * n; i++)
    if (!pinned[i]) field[i] = soft[i];

  // Platô por lote (terraço, build 83): footprint do prédio
  // achata na altura média do campo e fica fixo; rua/calçada
  // seguem a ladeira e o limitador rampa o entorno até o platô.
  // Prédio inteiro (tiles, colisão, silhueta) assenta num Y só.
  const plateauOf = lots.map(lot => {
    let sum = 0, count = 0;
    for (let z = lot.z; z < lot.z + lot.d; z++)
      for (let x = lot.x; x < lot.x + lot.w; x++) {
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        sum += field[z * n + x]; count++;
      }
    return count ? sum / count : 0;
  });
  // Platôs vizinhos não podem diferir demais: entre dois lotes
  // encostados o degrau viraria paredão; relaxa as alturas dos
  // platôs vizinhos (encostado: até 1,1 m de talude; com uma
  // célula no meio, ela rampa pros dois lados: até 1,7 m).
  const lotAt = new Int32Array(n * n).fill(-1);
  lots.forEach((lot, li) => {
    for (let z = lot.z; z < lot.z + lot.d; z++)
      for (let x = lot.x; x < lot.x + lot.w; x++)
        if (x >= 0 && z >= 0 && x < n && z < n) lotAt[z * n + x] = li;
  });
  const lotPairs = new Map<string, number>();
  // Pares de lotes a até 6 células um do outro: o teto entre
  // platôs é o declive máximo vezes a distância (mais uma
  // folga de talude), senão as células vazias entre eles não
  // têm como rampar e o degrau vira paredão.
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const a = lotAt[z * n + x];
    if (a < 0) continue;
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
      if (!dx && !dz) continue;
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      const b = lotAt[nz * n + nx];
      if (b < 0 || b === a) continue;
      const cap = MAX_SLOPE_PER_CELL * (Math.abs(dx) + Math.abs(dz));
      const key = Math.min(a, b) + ':' + Math.max(a, b);
      lotPairs.set(key, Math.min(lotPairs.get(key) ?? cap, cap));
    }
  }
  const pairs = [...lotPairs].map(([k, cap]) => {
    const [a, b] = k.split(':').map(Number);
    return { a, b, cap };
  });
  for (let iter = 0; iter < 80; iter++) {
    let worst = 0;
    for (const { a, b, cap } of pairs) {
      const diff = plateauOf[a] - plateauOf[b];
      const excess = Math.abs(diff) - cap;
      if (excess <= 0) continue;
      worst = Math.max(worst, excess);
      const move = excess / 2 * Math.sign(diff);
      plateauOf[a] -= move; plateauOf[b] += move;
    }
    if (worst <= 0.001) break;
  }
  lots.forEach((lot, li) => {
    for (let z = lot.z; z < lot.z + lot.d; z++)
      for (let x = lot.x; x < lot.x + lot.w; x++) {
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        field[z * n + x] = plateauOf[li];
        pinned[z * n + x] = 1;
      }
  });

  limitSlope(field, pinned, n);

  const heights = new Uint8Array(n * n);
  let maxHeight = 0;
  for (let i = 0; i < n * n; i++) {
    heights[i] = heightToLevel(field[i]);
    if (field[i] > maxHeight) maxHeight = field[i];
  }
  return { heights, maxHeight: Math.round(maxHeight * 10) / 10 };
}
