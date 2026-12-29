// Parceiro do Modo História (build 67): o pombo que te conhece
// de antes. Guia até o correio na abertura, depois voa junto
// (segue atrás/do lado), pousa perto quando tu pousa e dorme
// junto quando tu dorme. Modelo próprio marrom/caramelo (build
// 84, mesmo gerador procedural do pombo), com pose de
// voo/pouso/idle dos bots — sem física própria de colisão
// (ele conhece a cidade de cor: voa por cima dos telhados).
import type { BirdModel } from '../birds/birdModel';
import { createBirdModel } from '../birds/birdModel';
import { speciesById } from '../birds/species';
import { flightPose, playerPose, createFlapGlide, stepFlapGlide } from '../birds/animation';
import { createIdleState, stepIdle } from '../birds/idle';

export interface PartnerTarget {
  x: number; y: number; z: number;
  landed: boolean;   // objetivo é pousar aqui
  sleeping: boolean; // jogador dormindo: dorme junto
}

const CRUISE = 15;      // m/s, um pouco acima do pombo pra acompanhar
const TURN = 1.5;       // rad/s
const STAND = 0.24;

export class Partner {
  model: BirdModel;
  x = 0; y = 0; z = 0; heading = 0; speed = 0;
  landed = true;
  private flapCycle = createFlapGlide(31);
  private idle = createIdleState();
  private sleepBlend = 0;

  constructor(private scene: any) {
    this.model = createBirdModel(speciesById('pombo'), { shadow: true, parceiro: true });
    this.model.group.name = 'parceiro';
    this.model.group.visible = false;
    scene.add(this.model.group);
  }

  place(x: number, y: number, z: number, heading: number) {
    this.x = x; this.y = y; this.z = z; this.heading = heading;
    this.speed = 0; this.landed = true;
    this.model.group.visible = true;
    this.sync(0);
  }
  hide() { this.model.group.visible = false; }
  get visible() { return this.model.group.visible; }

  // Um passo: voa até o alvo (guiando ou seguindo) ou pousa/dorme
  // perto. surfaceY resolve o chão do ponto de pouso.
  update(dt: number, t: number, target: PartnerTarget,
         surfaceY: (x: number, z: number) => number) {
    if (!this.visible || dt <= 0) return;
    const dx = target.x - this.x, dz = target.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (target.landed && dist < 7) {
      // Chegou: pousa (ou já está pousado) e fica de idle/sono.
      const gy = surfaceY(this.x, this.z) + STAND;
      this.y += (gy - this.y) * Math.min(1, dt * 3);
      this.speed = Math.max(0, this.speed - 18 * dt);
      this.landed = Math.abs(this.y - gy) < 0.35;
      if (target.sleeping) this.idle.idleTime = Math.max(this.idle.idleTime, 999);
      const step = stepIdle(this.idle, dt, {
        active: this.landed, swimming: false, hasInput: false,
        canSleep: target.sleeping,
      });
      this.sleepBlend += ((this.idle.sleeping ? 1 : 0) - this.sleepBlend) *
        Math.min(1, dt * 1.6);
      this.heading -= step.turnRate * dt;
      this.model.animate(t, playerPose({
        mode: 'landed', flapping: false, bank: 0, flare: 0, crouch: 0,
        burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0,
        peck: 0, swimming: false, idlePose: step.pose,
      }), dt);
      this.sync(0);
      return;
    }
    this.idle.sleeping = false; this.idle.idleTime = 0;
    this.sleepBlend = Math.max(0, this.sleepBlend - dt * 2);
    this.landed = false;
    // Rumo pro alvo com curva suave; altitude persegue a do alvo
    // (guiando, voa alto o bastante pra não raspar telhado).
    const want = Math.atan2(dx, dz);
    let diff = want - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = Math.max(-TURN * dt, Math.min(TURN * dt, diff));
    this.heading += turn;
    const wantSpeed = dist < 26 ? Math.max(6, CRUISE * dist / 26) : CRUISE;
    this.speed += (wantSpeed - this.speed) * Math.min(1, dt * 1.8);
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    const ground = surfaceY(this.x, this.z);
    const wantY = Math.max(target.y, ground + 9);
    this.y += (wantY - this.y) * Math.min(1, dt * 1.4);
    const sp = speciesById('pombo');
    const cycle = stepFlapGlide(this.flapCycle, sp, {
      wantFlap: this.speed > 8, diving: false, forced: false,
      speed: this.speed, cruise: sp.cruise, minSpeed: sp.minSpeed,
      energy: 100,
    }, dt);
    const bank = Math.max(-0.7, Math.min(0.7, -turn / Math.max(dt, 0.001) * 0.32));
    this.model.animate(t, flightPose(cycle.envelope, bank), dt);
    this.sync(bank);
  }

  private sync(bank: number) {
    this.model.group.position.set(this.x, this.y, this.z);
    this.model.group.rotation.set(0, this.heading, bank, 'YXZ');
  }
}
