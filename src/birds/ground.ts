// Física de chão: andar, parede de prédio e queda com gravidade.
// Matemática pura, testável sem navegador. Nada de snap de altura:
// degrau pequeno (<= STEP_UP) sobe/desce suave; parede bloqueia/desliza;
// sair da borda entra em queda progressiva até pousar na nova superfície.
// Se uma superfície alta "aparecer" em volta do pássaro (chunk de colisão
// carregando com ele já dentro da footprint, entrada lateral abaixo do
// telhado), ele é empurrado pra fora na horizontal — nunca teleporta
// pra cima nem pousa num telhado que estava acima dele.
import type { FlightState } from './flight';

export interface GroundSurface {
  surfaceAt(x: number, z: number, refY?: number): number;
  // Parede baixa que barra andando mas aceita pouso em cima
  // (parapeito do telhado, build 19). Opcional: superfícies de
  // teste/simples não precisam.
  blockedAt?(x: number, z: number, feet: number): boolean;
}
export type GroundMode = 'landed' | 'falling';

export const STAND_HEIGHT = 0.24; // altura do corpo acima da superfície (pássaro ~0,5 de escala)
export const STEP_UP = 0.6;       // degrau máximo que ele sobe andando
const WALK_SPEED = 3.4; // padrão das aves; espécie pode declarar o seu
const GRAVITY = 22;
const MAX_FALL = 30;
const BODY_RADIUS = 0.22; // margem do corpo contra a parede
const PUSH_SPEED = 16;    // empurrão horizontal pra sair de dentro de parede
// Água visual em y=0,07 (chunkBuilder/environment). A superfície
// de nado fica abaixo dela de propósito (build 96): pés a -0,12
// põem a linha d'água no meio do torso — metade do corpo fora,
// cabeça/asa secas. Antes era -0,35 e o bicho nadava submerso.
export const WATER_Y = 0.07;
export const SWIM_SURFACE_Y = -0.12;
const MIN_FEET = SWIM_SURFACE_Y; // piso absoluto dos pés (nado)

// Contato voo->superfície: só é pouso se no frame anterior os pés já
// estavam na altura da superfície ou acima dela (veio de cima, descendo
// sobre o telhado/chão). Se entrou pela lateral abaixo do telhado (ou o
// chunk carregou com ele dentro), é parede: empurra pra fora, sem snap.
export type SurfaceContact = 'none' | 'land' | 'wall';
export function classifySurfaceContact(prevY: number, y: number, surface: number): SurfaceContact {
  if (y > surface + STAND_HEIGHT) return 'none';
  return prevY - STAND_HEIGHT >= surface - STEP_UP ? 'land' : 'wall';
}

// Dentro de uma parede (superfície muito acima dos pés): acha a saída
// horizontal mais próxima amostrando direções/raios e anda pra lá com
// velocidade limitada, frame a frame — sem teleporte em nenhum eixo.
function pushOutOfWall(s: FlightState, feet: number, surf: GroundSurface, dt: number) {
  let best: { x: number; z: number } | null = null;
  for (const r of [0.5, 1, 2, 4, 8, 16, 32]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const cx = s.x + Math.cos(a) * r, cz = s.z + Math.sin(a) * r;
      if (surf.surfaceAt(cx, cz, feet) <= feet + STEP_UP) { best = { x: cx, z: cz }; break; }
    }
    if (best) break;
  }
  if (!best) return; // cercado por >32 m de prédio: fica, sem snap
  const dx = best.x - s.x, dz = best.z - s.z;
  const dist = Math.hypot(dx, dz) || 1;
  const step = Math.min(dist, PUSH_SPEED * dt);
  s.x += (dx / dist) * step;
  s.z += (dz / dist) * step;
}

// turn: +1 direita. walk: +1 pra frente, -1 ré (ver core/input walkAxis).
// walkSpeed: velocidade da espécie (build 56: galinha rebola a
// 2,3 m/s, dragão quadrúpede a 3,0; aves no padrão 3,4).
export function stepGround(
  s: FlightState, mode: GroundMode, turn: number, walk: number,
  surf: GroundSurface, dt: number, walkSpeed: number = WALK_SPEED,
): GroundMode {
  // Virar pra direita diminui o heading (mesma convenção do voo).
  s.heading -= turn * 1.7 * dt;
  const speed = walk > 0.12 ? walkSpeed * walk
    : walk < -0.12 ? (walkSpeed / 2) * walk : 0;
  const dirX = Math.sin(s.heading) * Math.sign(speed);
  const dirZ = Math.cos(s.heading) * Math.sign(speed);
  const dx = Math.sin(s.heading) * speed * dt;
  const dz = Math.cos(s.heading) * speed * dt;
  const feet = s.y - STAND_HEIGHT;

  // Parede: superfície na posição proposta (e um corpo à frente) muito
  // acima dos pés bloqueia; tenta deslizar por eixo antes de parar.
  const free = (nx: number, nz: number, ax: number, az: number) =>
    surf.surfaceAt(nx, nz, feet) <= feet + STEP_UP &&
    surf.surfaceAt(nx + ax * BODY_RADIUS, nz + az * BODY_RADIUS, feet) <= feet + STEP_UP &&
    !(surf.blockedAt && (surf.blockedAt(nx, nz, feet) ||
      surf.blockedAt(nx + ax * BODY_RADIUS, nz + az * BODY_RADIUS, feet)));
  if (speed !== 0) {
    if (free(s.x + dx, s.z + dz, dirX, dirZ)) { s.x += dx; s.z += dz; }
    else if (dx !== 0 && free(s.x + dx, s.z, Math.sign(dx), 0)) s.x += dx;
    else if (dz !== 0 && free(s.x, s.z + dz, 0, Math.sign(dz))) s.z += dz;
  }

  const below = surf.surfaceAt(s.x, s.z, feet);
  if (below > feet + STEP_UP) {
    // Superfície apareceu acima dos pés (chunk carregou / entrou pela
    // lateral): parede, não degrau. Empurra pra fora mantendo a altura;
    // caindo, continua caindo enquanto sai.
    pushOutOfWall(s, feet, surf, dt);
    if (mode === 'landed') { s.vy = 0; return 'landed'; }
    s.vy = Math.max(-MAX_FALL, s.vy - GRAVITY * dt);
    s.y = Math.max(MIN_FEET + STAND_HEIGHT, s.y + s.vy * dt);
    return 'falling';
  }
  if (mode === 'landed') {
    if (below < feet - STEP_UP) { s.vy = 0; return 'falling'; } // saiu da borda: cai
    const target = below + STAND_HEIGHT;
    // Build 85: subindo ladeira ele acompanha a superfície na
    // hora — o lerp antigo (dt*12) atrasava ~0,1–0,16 m na
    // subida a 20°/30° e o pássaro entrava no chão. Descendo,
    // desce suave mas rápido, sem flutuar acima da rampa.
    if (target >= s.y) s.y = target;
    else {
      s.y += (target - s.y) * Math.min(1, dt * 18);
      if (Math.abs(target - s.y) < 0.01) s.y = target;
    }
    s.vy = 0;
    return 'landed';
  }
  // Caindo: gravidade integra a velocidade, pousa ao alcançar a superfície
  // (que aqui está no máximo um degrau acima dos pés — veio de cima dela).
  s.vy = Math.max(-MAX_FALL, s.vy - GRAVITY * dt);
  s.y += s.vy * dt;
  if (s.y <= below + STAND_HEIGHT) {
    s.y = below + STAND_HEIGHT;
    s.vy = 0;
    return 'landed';
  }
  return 'falling';
}
