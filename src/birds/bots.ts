// Outros pássaros (bots locais, singleplayer sempre). A maioria
// voa em bando; três pousam/nadam perto do jogador e usam a mesma
// máquina de idle/sono do jogador (build 8) — gesto sorteado,
// asas fechadas, soneca com o tempo. Custo por frame desprezível.
import type { BirdModel } from './birdModel';
import { createBirdModel } from './birdModel';
import { flightPose, playerPose, createFlapGlide, stepFlapGlide, FlapGlideState } from './animation';
import { createIdleState, stepIdle, IdleState } from './idle';
import { SPECIES } from './species';
import { Rng } from '../core/rng';

// Build 61: aleatório dos bots pela seed (mesmo Rng do gerador), sem
// sorteio solto. Dois mundos com a mesma seed têm os mesmos bots de
// chão nos mesmos lugares e horários.
export const BOT_DEFAULT_SEED = 'voo-livre:bots';
export interface GroundBotSpot { gx: number; gz: number; heading: number; cycleT: number; }
// Novo ponto do bot de chão: perto do jogador (9–21 m), rumo e
// pausa até o próximo pulinho. Determinístico pelo rng passado.
export function groundBotSpot(rng: () => number, px: number, pz: number): GroundBotSpot {
  const a = rng() * Math.PI * 2;
  return {
    gx: px + Math.cos(a) * (9 + rng() * 12),
    gz: pz + Math.sin(a) * (9 + rng() * 12),
    heading: rng() * Math.PI * 2,
    cycleT: 25 + rng() * 55,
  };
}
interface Bot {
  model: BirdModel; cx: number; cz: number; r: number; h: number;
  a: number; speed: number; dir: number;
  ox: number; oy: number; oz: number; // desvio de colisão, decai
  ground: boolean;                    // pousa/nada perto do jogador
  gx: number; gz: number; heading: number;
  idle: IdleState; cycleT: number;    // relógio pousa<->voa
  swimming: boolean;
  flapCycle: FlapGlideState;          // ciclo bater/planar (build 15)
  spIndex: number;
  yOff: number; yVel: number;         // sobe na rajada, desce no planeio
  animAccum: number;                  // throttle de animação para bots distantes
}
export interface BotGround {
  surfaceAt(x: number, z: number, refY?: number): number;
  cellAt(x: number, z: number): string;
}
export class Bots {
  bots: Bot[] = [];
  group = new THREE.Group();
  private rng: () => number;
  private makeRng(seed: string | number) {
    const r = new Rng(seed);
    return () => r.next();
  }
  // Troca a seed (cidade nova): os sorteios seguintes seguem o Rng
  // novo, sem recriar os modelos.
  reseed(seed: string | number) { this.rng = this.makeRng(seed); }
  constructor(count = 10, seed: string | number = BOT_DEFAULT_SEED) {
    this.rng = this.makeRng(seed);
    for (let i = 0; i < count; i++) {
      const sp = SPECIES[i % SPECIES.length];
      // Build 92: bots usam o modelo principal, igual ao jogador
      // (sem LOD); só a fase da batida dessincroniza e os que voam
      // longe não projetam sombra (draw calls).
      const model = createBirdModel(sp, {
        shadow: i >= count - 3, phaseOffset: i * 1.37,
      });
      this.group.add(model.group);
      this.bots.push({
        model, cx: 0, cz: 0, r: 40 + (i % 5) * 26, h: 34 + (i % 4) * 13,
        a: (i / count) * Math.PI * 2, speed: 0.16 + (i % 3) * 0.035, dir: i % 2 ? 1 : -1,
        ox: 0, oy: 0, oz: 0,
        ground: i >= count - 3, gx: 0, gz: 0, heading: i * 2.1,
        idle: createIdleState(this.rng), cycleT: 14 + i * 9, swimming: false,
        flapCycle: createFlapGlide(i * 13 + 3), spIndex: i % SPECIES.length,
        yOff: 0, yVel: 0,
        animAccum: 0,
      });
    }
  }
  // O bando acompanha a região do jogador, circulando em térmicas.
  // ground (opcional): superfície/célula pra bots pousados/nadando.
  update(dt: number, t: number, px: number, pz: number, ground?: BotGround) {
    for (const b of this.bots) {
      const decay = Math.exp(-2.2 * dt);
      b.ox *= decay; b.oy *= decay; b.oz *= decay;
      if (b.ground && ground) { this.updateGroundBot(b, dt, t, px, pz, ground); continue; }
      const damp = 1 - Math.exp(-0.05 * dt);
      b.cx += (px - b.cx) * damp; b.cz += (pz - b.cz) * damp;
      b.a += b.speed * b.dir * dt;
      // Ciclo automático só visual (build 16): bot não tem botão,
      // então vive no alternar bater/planar de vida — rajada sobe
      // um pouco, planeio desce, bounding flight no bando.
      const sp = SPECIES[b.spIndex];
      const cycle = stepFlapGlide(b.flapCycle, sp, {
        wantFlap: false, diving: false, forced: false,
        speed: sp.cruise, cruise: sp.cruise, minSpeed: sp.minSpeed, energy: 100,
      }, dt);
      b.yVel += ((cycle.envelope - 0.45) * 2.6 - b.yVel * 1.6 - b.yOff * 0.55) * dt;
      b.yOff += b.yVel * dt;
      const x = b.cx + Math.cos(b.a) * b.r + b.ox, z = b.cz + Math.sin(b.a) * b.r + b.oz;
      const y = b.h + Math.sin(t * 0.5 + b.a * 3) * 4 + b.oy + b.yOff;
      b.model.group.position.set(x, y, z);
      const heading = Math.atan2(-Math.sin(b.a) * b.dir, Math.cos(b.a) * b.dir);
      b.model.group.rotation.set(0, heading, 0);
      const distXZ = Math.hypot(x - px, z - pz);
      const stepMin = distXZ > 60 ? 0.1 : distXZ > 28 ? 0.05 : 0;
      b.animAccum += dt;
      if (b.animAccum >= stepMin) {
        b.model.animate(t, flightPose(cycle.envelope, -0.35 * b.dir), b.animAccum);
        b.animAccum = 0;
      }
    }
  }
  private updateGroundBot(b: Bot, dt: number, t: number, px: number, pz: number, ground: BotGround) {
    b.cycleT -= dt;
    // Âncora perto do jogador; se ele foi longe, o bot "voa" pra
    // perto de novo (reposiciona fora do foco, sem teleporte visível
    // no meio da cena: só quando >70 m).
    if (Math.hypot(b.gx - px, b.gz - pz) > 70 || (b.gx === 0 && b.gz === 0)) {
      const a = b.heading * 3.7;
      b.gx = px + Math.cos(a) * 14; b.gz = pz + Math.sin(a) * 14;
      b.idle = createIdleState(this.rng);
      b.cycleT = 25 + this.rng() * 40;
    }
    if (b.cycleT <= 0) { // troca de lugar: pulinho e novo ponto perto
      const spot = groundBotSpot(this.rng, px, pz);
      b.gx = spot.gx; b.gz = spot.gz;
      b.heading = spot.heading;
      b.cycleT = spot.cycleT;
      b.idle.idleTime = 0; b.idle.sleeping = false; b.idle.wakeHop = 1;
    }
    const surf = ground.surfaceAt(b.gx, b.gz, 2);
    b.swimming = ground.cellAt(b.gx, b.gz) === 'M';
    const y = surf + 0.24 + b.oy;
    b.model.group.position.set(b.gx + b.ox, y, b.gz + b.oz);
    const step = stepIdle(b.idle, dt, {
      active: true, swimming: b.swimming, hasInput: false, canSleep: true,
    });
    b.heading -= step.turnRate * dt;
    b.model.group.rotation.set(0, b.heading, 0);
    const distXZ = Math.hypot(b.gx - px, b.gz - pz);
    const stepMin = distXZ > 60 ? 0.1 : distXZ > 28 ? 0.05 : 0;
    b.animAccum += dt;
    if (b.animAccum >= stepMin) {
      b.model.animate(t, playerPose({
        mode: 'landed', flapping: false, bank: 0, flare: 0, crouch: 0,
        burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0,
        peck: 0, swimming: b.swimming, idlePose: step.pose,
      }), b.animAccum);
      b.animAccum = 0;
    }
  }
  positions() { return this.bots.map(b => b.model.group.position); }
  // Corpos pra colisão suave; push desvia o bot pro lado oposto.
  bodies() {
    return this.bots.map(b => {
      const p = b.model.group.position;
      return {
        x: p.x, y: p.y, z: p.z,
        push: (dx: number, dz: number) => { b.ox += dx; b.oz += dz; b.oy += 0.35; },
      };
    });
  }
}
