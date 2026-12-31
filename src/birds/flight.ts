// Física arcade do voo: matemática pura, testável sem navegador.
import type { Species } from './species';
// flap: envelope FÍSICO da batida (build 16) — 1 = botão segurado
// batendo sem parar, 0 = planeio (o ciclo automático sem botão é
// só animação e não entra aqui). Boolean antigo ainda aceito.
export interface FlightInput { turn: number; pitch: number; flap: boolean | number; dive: boolean; boost?: boolean; }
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
  s.speed = clamp(s.speed + accel * dt, 4, sp.maxSpeed + (input.dive || input.boost ? 9 : 0));
  // Sustentação: planar perde altura devagar; stall suave se
  // devagar demais. Batendo, o sink quase zera — asa em nível
  // mantém a altitude e só ganha velocidade, não sobe junto.
  const stall = clamp((sp.minSpeed - s.speed) / sp.minSpeed, 0, 1);
  if (stall > 0) s.pitch -= stall * dt * 1.4;
  const sink = sp.sink * (0.55 + stall * 2.4) *
    clamp(sp.cruise / Math.max(6, s.speed), 0.6, 1.8) * (1 - 0.75 * Math.min(1, envelope));
  // vy suavizado (build 15): antes era atribuído direto e cada
  // troca rajada/planeio (ou de pitch) dava um tranco vertical.
  const targetVy = Math.sin(s.pitch) * s.speed - sink;
  s.vy += (targetVy - s.vy) * damp(3.4);
  const horiz = Math.cos(s.pitch) * s.speed;
  s.x += Math.sin(s.heading) * horiz * dt;
  s.z += Math.cos(s.heading) * horiz * dt;
  s.y += s.vy * dt;
  return flapping;
}

// Modo de pairar (aprovado): sem stall, desliza devagar em ~3,5 m/s
// para alinhar sob varandas/toldos/guarda-sóis e inclina quase vertical.
export function stepHover(s: FlightState, input: FlightInput, sp: Species, dt: number): boolean {
  const damp = (rate: number) => 1 - Math.exp(-rate * dt);
  s.speed += (0 - s.speed) * damp(4.5);
  s.bank += (input.turn * 0.28 - s.bank) * damp(6);
  s.heading += -input.turn * sp.turnRate * 1.15 * dt;
  const hoverPitch = sp.id === 'morcego' ? 1.24 : sp.id === 'dragao' ? 1.08 : sp.id === 'galinha' ? 1.10 : sp.id === 'gaivota' ? 1.14 : sp.id === 'corvo' ? 1.16 : 1.18;
  s.pitch += (hoverPitch - s.pitch) * damp(6);
  const targetVy = input.pitch * 3.2;
  s.vy += (targetVy - s.vy) * damp(6);
  const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
  const rx = -Math.cos(s.heading), rz = Math.sin(s.heading);
  const strafe = input.turn * 2.4;
  const fwd = input.dive ? 3.2 : 0;
  s.x += (fx * fwd + rx * strafe) * dt;
  s.z += (fz * fwd + rz * strafe) * dt;
  s.y += s.vy * dt;
  return true;
}
