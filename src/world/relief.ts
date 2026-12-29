// Relevo do Modo Livre (build 82, MVP): a seed sorteia um TIPO
// de relevo e os parâmetros dele; o gerador transforma isso num
// campo de altura por célula (X/Z do grid + Y quantizado de
// 0,25 m, mesmo formato do piloto da História em terrain.ts).
// Plano completo e parâmetros em docs/RELEVO-LIVRE.md.
//
// Regras que mantêm a cidade jogável em 3 eixos:
// - distrito construído não é plano em 0: rua, calçada e lote
//   acompanham um campo base SUAVE (comprimento de onda de
//   centenas de metros, declive de rua limitado), então o
//   bairro inteiro sobe/desce junto e prédio não flutua;
// - parque/praça (P) ganha bônus de morro por cima do campo
//   base, com máscara borrada pra encosta não virar degrau;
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
  // Bônus de morro em parque/praça (m), por cima do campo base.
  parkBonus: number;
}

export const RELIEF_TYPES: Record<ReliefTypeId, ReliefType> = {
  'plano-costeiro': {
    id: 'plano-costeiro', label: 'Plano costeiro',
    description: 'Cidade baixa e quase plana, subindo devagar pra dentro; o relevo mora na praia.',
    amplitude: 2.5, wavelength: 190, parkBonus: 1.5,
  },
  'colinas-suaves': {
    id: 'colinas-suaves', label: 'Colinas suaves',
    description: 'Ondulação larga de bairro pra bairro, rua subindo e descendo sem pressa.',
    amplitude: 7, wavelength: 150, parkBonus: 3,
  },
  'morro-parque': {
    id: 'morro-parque', label: 'Morro no parque',
    description: 'Cidade mansa e o parque vira morro de verdade, pra pousar lá em cima.',
    amplitude: 4, wavelength: 170, parkBonus: 10,
  },
  'encosta': {
    id: 'encosta', label: 'Encosta',
    description: 'Um lado da cidade no alto, o outro embaixo: voo de descida atravessando os bairros.',
    amplitude: 12, wavelength: 210, parkBonus: 3,
  },
  'vale': {
    id: 'vale', label: 'Vale',
    description: 'Um vale corta a cidade e os bairros sobem dos dois lados dele.',
    amplitude: 10, wavelength: 170, parkBonus: 3,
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
  return valueNoise(x, y, seed) * 0.6 +
    valueNoise(x * 2.3, y * 2.3, seed + 1) * 0.28 +
    valueNoise(x * 5.1, y * 5.1, seed + 2) * 0.12;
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
      // Rampa larga na direção sorteada + ondulação por cima.
      h = type.amplitude * smooth(along / (n * 0.72) + 0.5) +
        type.amplitude * 0.22 * noise;
      break;
    case 'vale': {
      // Fundo do vale perto do eixo, bairros subindo pros lados.
      const dist = Math.abs(along - plan.offset);
      h = type.amplitude * Math.pow(smooth(dist / (n * 0.46)), 1.35) +
        type.amplitude * 0.18 * noise;
      break;
    }
    default:
      h = type.amplitude * noise;
  }
  if (patternId === 'orla') {
    // Beira-mar baixa sempre: o campo só entra pra dentro da
    // avenida (z >= 64 é a avenida; cidade de verdade z > 72).
    h *= smooth((z - 66) / 90);
    if (type.id === 'plano-costeiro')
      h += 1.6 * smooth((z - 72) / (n - 72)); // sobe devagar pra dentro
  }
  // Borda do mapa desce pra perto de 0: sem penhasco no limite
  // do mundo (o chão base fora da cidade é plano).
  const edge = Math.min(x, z, n - 1 - x, n - 1 - z);
  h *= 0.25 + 0.75 * smooth(edge / 26);
  return h;
}

// Altura por célula do Modo Livre: campo base + morro de parque
// + perfil de costa, quantizado no nível de 0,25 m do manifest.
export function computeFreeHeights(
  cells: string[], n: number, patternId: string, plan: ReliefPlan,
): { heights: Uint8Array; maxHeight: number } {
  // Máscara de parque borrada (raio 7 células = 28 m): o morro
  // nasce dentro do parque e a encosta desce até a calçada.
  const parkMask = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++)
    parkMask[i] = cells[i] === 'P' ? 1 : 0;
  const parkBlur = boxBlur(boxBlur(parkMask, n, 7), n, 7);

  const field = new Float32Array(n * n);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x;
    const cell = cells[i];
    let h = baseHeight(plan, patternId, x, z, n);
    if (cell === 'M') {
      // Fundo do mar: desce a partir da linha da água (z=48).
      h = Math.max(-2, -0.35 - Math.max(0, 47 - z) * 0.055);
    } else if (cell === 'A') {
      // Areia: sobe da água (z=48) pro calçadão (z=63).
      h = -0.2 + Math.max(0, z - 47) * 0.085;
    } else if (cell === 'I') {
      h = 0; // píer: deck em altura absoluta
    } else {
      h += plan.type.parkBonus * parkBlur[i] *
        (patternId === 'orla' ? smooth((z - 60) / 40) : 1);
    }
    field[i] = h;
  }
  // Borra leve final (raio 2): tira degrau de quantização sem
  // achatar o morro. Costa/píer reaplicados depois pra praia
  // não herdar altura da avenida.
  const soft = boxBlur(field, n, 2);
  const heights = new Uint8Array(n * n);
  let maxHeight = 0;
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const i = z * n + x;
    const cell = cells[i];
    const h = cell === 'M' || cell === 'A' || cell === 'I'
      ? field[i] : soft[i];
    heights[i] = heightToLevel(h);
    if (h > maxHeight) maxHeight = h;
  }
  return { heights, maxHeight: Math.round(maxHeight * 10) / 10 };
}
