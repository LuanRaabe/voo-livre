// Física arcade do voo: matemática pura, testável sem navegador.
import type { Species } from './species';
// flap: envelope FÍSICO da batida (build 16) — 1 = botão segurado
// batendo sem parar, 0 = planeio (o ciclo automático sem botão é
// só animação e não entra aqui). Boolean antigo ainda aceito.
export interface FlightInput { turn: number; pitch: number; flap: boolean | number; dive: boolean; boost?: boolean; strafe?: number; brake?: number; throttle?: number; landing?: boolean; }
export interface FlightState {
  x: number; y: number; z: number;
  heading: number; pitch: number; bank: number; speed: number; vy: number;
}
export function newFlight(x: number, y: number, z: number, heading: number): FlightState {
  return { x, y, z, heading, pitch: 0, bank: 0, speed: 16, vy: 0 };
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
// Build 48 — bater asa é EMPUXO na direção do bico, não elevador:
// o empuxo rende conforme o pitch. Bico pra cima rende pouco (a
// energia vai pra ganhar altura e a gravidade cobra velocidade),
// bico reto rende o padrão, bico pra baixo rende muito (empuxo +
// gravidade a favor). Quem sobe é o pitch; asa em nível só acelera
// e segura a altitude (sink quase zerado batendo), sem subir junto.
export const FLAP_GRAVITY = 6.5; // componente da gravidade ao longo do voo
export function flapThrust(sp: Species, pitch: number, envelope: number): number {
  const factor = clamp(1 - 0.7 * Math.sin(pitch), 0.45, 1.9);
  return sp.flapPower * 0.42 * clamp(envelope, 0, 1.25) * factor;
}
// Interpolação angular pelo menor caminho (render entre passos
// fixos da simulação — build 15, anti-judder em telas 90/120 Hz).
export function lerpAngle(a: number, b: number, t: number): number {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
}
// input.pitch: +1 sobe (S), -1 mergulha (W). input.turn: +1 direita (D).
// Convenção de rumo: forward = (sin(heading), cos(heading)) e a direita da
// câmera é (-cos(heading), sin(heading)); logo virar pra DIREITA diminui o
// heading. bank positivo = inclina pra direita (asa esquerda sobe na tela),
// e heading += -bank*... faz a curva acompanhar a inclinação.
export function stepFlight(s: FlightState, input: FlightInput, sp: Species, dt: number, energy: number) {
  const targetBank = input.turn * 0.95;
  // Suavização exponencial independente de FPS (build 15): antes
  // era min(1, dt*k), que muda a resposta conforme o frame rate.
  const damp = (rate: number) => 1 - Math.exp(-rate * dt);
  s.bank += (targetBank - s.bank) * damp(5);
  s.heading += -s.bank * sp.turnRate * dt * clamp(s.speed / sp.cruise, 0.6, 1.4);
  const targetPitch = input.pitch * 0.55 + (input.dive ? -0.85 : 0);
  s.pitch += (clamp(targetPitch, -0.95, 0.62) - s.pitch) * damp(3.2);
  // Velocidade (build 48): empuxo da asa na direção do bico
  // (flapThrust) + gravidade ao longo do voo + arrasto. Subir sem
  // bater perde velocidade até o stall empurrar o bico pra baixo;
  // mergulhar sem bater ganha pela gravidade; mergulhar batendo
  // acelera muito. Envelope 1 segue sendo batida CONTÍNUA do
  // botão (build 16) e energia não zera a batida aqui — quem
  // decide a força (cansado = 45%) é o stepFlapGlide.
  void energy;
  const envelope = clamp(
    typeof input.flap === 'number' ? input.flap : input.flap ? 1 : 0, 0, 1.25);
  const flapping = envelope > 0.35;
  const gravityAccel = -Math.sin(s.pitch) * FLAP_GRAVITY;
  // Arrasto assimétrico: acima do cruzeiro freia pra valer; abaixo,
  // quase não empurra de volta (senão planar de bico pra cima
  // subiria sozinho, sem bater asa).
  const drag = (sp.cruise - s.speed) * (s.speed > sp.cruise ? 0.3 : 0.06);
  let accel = gravityAccel + drag + flapThrust(sp, s.pitch, envelope);
  if (input.dive) accel += 4;
  if (input.boost) accel += 8.5;
  const twinMode = input.throttle !== undefined;
  let latVel = 0;
  if (twinMode) {
    // Regra exata do analógico direito (twin-stick):
    // - Frente (rY > 0): aceleração proporcional a rY (mantém momentum ao soltar)
    // - Trás (rY < 0): freio proporcional a |rY| até velocidade zero (planeia)
    // - Se speed <= 0.05 (planando): trás voa de costas; esquerda/direita voa de lado
    // - Se speed > 0.05 (indo pra frente): esquerda/direita têm efeito ZERO
    const thr = clamp(input.throttle ?? 0, -1, 1);
    const maxSpd = sp.maxSpeed + (input.dive || thr > 0.7 ? 9 : 0);
    if (input.landing) {
      // Modo pouso: desacelera até parar, sem aceitar throttle.
      s.speed = Math.max(0, s.speed - 9 * dt);
    } else if (thr > 0.02) {
      accel = gravityAccel + thr * (sp.flapPower * 1.45 + 6.5);
      if (input.dive) accel += 4;
      s.speed = clamp(s.speed + accel * dt, -6.5, maxSpd);
    } else if (thr < -0.02) {
      if (s.speed > 0.05) {
        // Freio proporcional até chegar a zero
        s.speed = Math.max(0, s.speed + thr * 18.0 * dt);
      } else {
        // Planando em velocidade zero: segurar pra trás voa de costas
        const targetRev = thr * 6.5;
        s.speed += (targetRev - s.speed) * damp(4.2);
      }
    } else {
      // Soltou o analógico: preserva momentum real com arrasto suave
      if (s.speed > 0.05) {
        const gentleDrag = (0 - s.speed) * (s.speed > sp.cruise ? 0.22 : 0.08);
        s.speed = Math.max(0, s.speed + (gravityAccel * 0.4 + gentleDrag) * dt);
      } else {
        // Se estava de ré e soltou, desacelera suavemente para zero
        s.speed += (0 - s.speed) * damp(3.5);
      }
    }
    if (!input.landing && s.speed <= 0.05) {
      const sIn = clamp(input.strafe ?? 0, -1, 1);
      latVel = sIn * 5.0;
    } else {
      latVel = 0; // velocidade pra frente > 0: lateral tem efeito ZERO
    }
  } else {
    if (input.landing) {
      // Modo pouso: desacelera até parar (físico antigo perde o piso de 4 m/s).
      s.speed = Math.max(0, s.speed - 9 * dt);
    } else {
      const brake = !flapping ? clamp(input.brake ?? 0, 0, 1) : 0;
      if (brake > 0) accel -= 11.5 * brake;
      const minSpd = !flapping && brake > 0.15 ? -6.5 : 4;
      s.speed = clamp(s.speed + accel * dt, minSpd, sp.maxSpeed + (input.dive || input.boost ? 9 : 0));
    }
  }
  // Sustentação: no twin-stick, diminuir velocidade ou zerar NÃO faz o pássaro cair:
  // ele bate mais as asas para sustentar a altitude e entra em pairar quando speed <= 0.05.
  const isTwinHover = twinMode && s.speed <= 0.05;
  const twinFlapping = twinMode
    ? ((input.throttle ?? 0) > 0.02 || s.speed <= 0.05 || s.speed < sp.cruise * 0.85)
    : flapping;
  if (isTwinHover) {
    const hoverPitch = sp.id === 'morcego' ? 1.24 : sp.id === 'dragao' ? 1.08 : sp.id === 'galinha' ? 1.10 : sp.id === 'gaivota' ? 1.14 : sp.id === 'corvo' ? 1.16 : 1.18;
    const revTilt = s.speed < -0.05 ? clamp(-s.speed / 6.5, 0, 1) * 0.28 : 0;
    const strafeTilt = clamp(input.strafe ?? 0, -1, 1) * 0.45;
    s.pitch += (clamp(hoverPitch + revTilt, 0.7, 1.48) - s.pitch) * damp(5.5);
    s.bank += (clamp(input.turn * 0.35 + strafeTilt, -0.65, 0.65) - s.bank) * damp(6.5);
  }
  const stall = twinMode ? 0 : clamp((sp.minSpeed - s.speed) / sp.minSpeed, 0, 1);
  if (stall > 0) s.pitch -= stall * dt * 1.4;
  const sink = twinMode
    ? 0
    : sp.sink * (0.55 + stall * 2.4) * clamp(sp.cruise / Math.max(6, Math.abs(s.speed)), 0.6, 1.8) * (1 - 0.75 * Math.min(1, envelope));
  const targetVy = isTwinHover
    ? input.pitch * 3.2
    : Math.sin(s.pitch) * Math.max(0, s.speed) - sink;
  s.vy += (targetVy - s.vy) * damp(3.4);
  const horiz = isTwinHover ? s.speed : Math.cos(s.pitch) * s.speed;
  const rx = -Math.cos(s.heading), rz = Math.sin(s.heading);
  s.x += (Math.sin(s.heading) * horiz + rx * latVel) * dt;
  s.z += (Math.cos(s.heading) * horiz + rz * latVel) * dt;
  s.y += s.vy * dt;
  return twinFlapping;
}

// Modo de pairar (aprovado): sem stall, desliza devagar em ~3,5 m/s
// para alinhar sob varandas/toldos/guarda-sóis e inclina quase vertical.
export function stepHover(s: FlightState, input: FlightInput, sp: Species, dt: number): boolean {
  const damp = (rate: number) => 1 - Math.exp(-rate * dt);
  s.speed += (0 - s.speed) * damp(4.5);
  s.bank += (clamp(input.turn * 0.42, -0.65, 0.65) - s.bank) * damp(6.5);
  s.heading += -input.turn * sp.turnRate * 1.15 * dt;
  const hoverPitch = sp.id === 'morcego' ? 1.24 : sp.id === 'dragao' ? 1.08 : sp.id === 'galinha' ? 1.10 : sp.id === 'gaivota' ? 1.14 : sp.id === 'corvo' ? 1.16 : 1.18;
  const targetHoverPitch = clamp(hoverPitch + (input.dive ? -0.22 : 0), 0.7, 1.48);
  s.pitch += (targetHoverPitch - s.pitch) * damp(6);
  const targetVy = input.pitch * 3.2;
  s.vy += (targetVy - s.vy) * damp(6);
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  const rx = -Math.cos(s.heading), rz = Math.sin(s.heading);
  const strafe = input.turn * 1.5;
  const fwd = input.dive ? 3.2 : 0;
  s.x += (fx * fwd + rx * strafe) * dt;
  s.z += (fz * fwd + rz * strafe) * dt;
  s.y += s.vy * dt;
  return true;
}
