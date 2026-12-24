// Física arcade do voo: matemática pura, testável sem navegador.
import type { Species } from './species';
// flap: envelope FÍSICO da batida (build 16) — 1 = botão segurado
// batendo sem parar, 0 = planeio (o ciclo automático sem botão é
// só animação e não entra aqui). Boolean antigo ainda aceito.
export interface FlightInput { turn: number; pitch: number; flap: boolean | number; dive: boolean; }
export interface FlightState {
  x: number; y: number; z: number;
  heading: number; pitch: number; bank: number; speed: number; vy: number;
}
export function newFlight(x: number, y: number, z: number, heading: number): FlightState {
  return { x, y, z, heading, pitch: 0, bank: 0, speed: 16, vy: 0 };
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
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
  const targetPitch = input.pitch * 0.62 + (input.dive ? -0.85 : 0);
  s.pitch += (clamp(targetPitch, -0.95, 0.7) - s.pitch) * damp(3.2);
  // Velocidade: mergulho acelera, subida freia, asa batendo empurra.
  // Build 16: envelope 1 é batida CONTÍNUA do botão (antes era a
  // rajada que compensava o planeio do ciclo, por isso os ganhos
  // eram ~2,5× maiores). Segurando em nível ele sobe de leve e
  // ganha velocidade sem estourar; soltando, plana perdendo altura
  // devagar. Energia não zera mais a batida aqui — quem decide a
  // força (cansado = 45%) é o stepFlapGlide.
  void energy;
  const envelope = clamp(
    typeof input.flap === 'number' ? input.flap : input.flap ? 1 : 0, 0, 1.25);
  const flapping = envelope > 0.35;
  const gravityAccel = -Math.sin(s.pitch) * 13;
  let accel = gravityAccel + (sp.cruise - s.speed) * 0.35;
  accel += sp.flapPower * 0.34 * envelope;
  if (input.dive) accel += 9;
  s.speed = clamp(s.speed + accel * dt, 4, sp.maxSpeed + (input.dive ? 9 : 0));
  // Sustentação: planar perde altura devagar; stall suave se devagar demais.
  const stall = clamp((sp.minSpeed - s.speed) / sp.minSpeed, 0, 1);
  if (stall > 0) s.pitch -= stall * dt * 1.4;
  const lift = sp.flapPower * 0.36 * envelope;
  const sink = sp.sink * (0.55 + stall * 2.4) * clamp(sp.cruise / Math.max(6, s.speed), 0.6, 1.8);
  // vy suavizado (build 15): antes era atribuído direto e cada
  // troca rajada/planeio (ou de pitch) dava um tranco vertical.
  const targetVy = Math.sin(s.pitch) * s.speed + lift - sink;
  s.vy += (targetVy - s.vy) * damp(3.4);
  const horiz = Math.cos(s.pitch) * s.speed;
  s.x += Math.sin(s.heading) * horiz * dt;
  s.z += Math.cos(s.heading) * horiz * dt;
  s.y += s.vy * dt;
  return flapping;
}
