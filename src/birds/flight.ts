// Física arcade do voo: matemática pura, testável sem navegador.
import type { Species } from './species';
export interface FlightInput { turn: number; pitch: number; flap: boolean; dive: boolean; }
export interface FlightState {
  x: number; y: number; z: number;
  heading: number; pitch: number; bank: number; speed: number; vy: number;
}
export function newFlight(x: number, y: number, z: number, heading: number): FlightState {
  return { x, y, z, heading, pitch: 0, bank: 0, speed: 16, vy: 0 };
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
// input.pitch: +1 sobe (S), -1 mergulha (W). input.turn: +1 direita (D).
// Convenção de rumo: forward = (sin(heading), cos(heading)) e a direita da
// câmera é (-cos(heading), sin(heading)); logo virar pra DIREITA diminui o
// heading. bank positivo = inclina pra direita (asa esquerda sobe na tela),
// e heading += -bank*... faz a curva acompanhar a inclinação.
export function stepFlight(s: FlightState, input: FlightInput, sp: Species, dt: number, energy: number) {
  const targetBank = input.turn * 0.95;
  s.bank += (targetBank - s.bank) * Math.min(1, dt * 5);
  s.heading += -s.bank * sp.turnRate * dt * clamp(s.speed / sp.cruise, 0.6, 1.4);
  const targetPitch = input.pitch * 0.62 + (input.dive ? -0.85 : 0);
  s.pitch += (clamp(targetPitch, -0.95, 0.7) - s.pitch) * Math.min(1, dt * 3.2);
  // Velocidade: mergulho acelera, subida freia, asa batendo empurra.
  const gravityAccel = -Math.sin(s.pitch) * 13;
  let accel = gravityAccel + (sp.cruise - s.speed) * 0.35;
  const flapping = input.flap && energy > 0;
  if (flapping) accel += sp.flapPower * 0.85;
  if (input.dive) accel += 9;
  s.speed = clamp(s.speed + accel * dt, 4, sp.maxSpeed + (input.dive ? 9 : 0));
  // Sustentação: planar perde altura devagar; stall suave se devagar demais.
  const stall = clamp((sp.minSpeed - s.speed) / sp.minSpeed, 0, 1);
  if (stall > 0) s.pitch -= stall * dt * 1.4;
  const lift = flapping ? sp.flapPower * 0.72 : 0;
  const sink = sp.sink * (0.55 + stall * 2.4) * clamp(sp.cruise / Math.max(6, s.speed), 0.6, 1.8);
  s.vy = Math.sin(s.pitch) * s.speed + lift - sink;
  const horiz = Math.cos(s.pitch) * s.speed;
  s.x += Math.sin(s.heading) * horiz * dt;
  s.z += Math.cos(s.heading) * horiz * dt;
  s.y += s.vy * dt;
  return flapping;
}
