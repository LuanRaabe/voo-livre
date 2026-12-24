// Pedestres perto do jogador (pool + despawn por distância). A rota
// é o grafo da grid v2 (pedestrianRoutes.ts): calçada S, parque P,
// areia A, píer I, especial E e travessia só sobre X.
// Modelo gerado (build 14, Hunyuan3D simplificado/pintado em
// propModels.ts): 1,73 m, variantes por repintura de classes
// (camiseta/bermuda/pele/cabelo/chinelo). Build 23: no jogo ele
// anda com o rig/clips do afk.ai (Walk/Walk_Female/Jog/Idle_A,
// src/afk/, pisada corrigida na build 25) sobre o modelo
// ORIGINAL completo; o balanço por
// código (pedestrianWalkPose) ficou só pra comparação no debug
// e pro pulinho do "levou cocô".
import { CONFIG } from '../config';
import type { Collision } from '../world/collision';
import { propMesh, shade } from '../world/propModels';
import { PedestrianWalker, CrossingPosition } from './pedestrianRoutes';
import { createAfkPedestrian, type AfkModel } from '../afk/afkModel';
export const PEDESTRIAN_HEIGHT = 1.73;
export const PEDESTRIAN_RADIUS = 0.38;
// Combos fechados de repintura (cache de geometria limitado).
// O primeiro é a referência: camiseta verde com emblema, bermuda azul.
export const PEDESTRIAN_VARIANTS: { shirt: number; shorts: number; skin: number; hair: number; flipflop: number }[] = [
  { shirt: 0x2ea84f, shorts: 0x2470c8, skin: 0xe0a878, hair: 0x3a2618, flipflop: 0x1f6fd0 },
  { shirt: 0xd95f4b, shorts: 0x3a465e, skin: 0xf1c27d, hair: 0x111111, flipflop: 0xd95f4b },
  { shirt: 0x5b7fa6, shorts: 0xe8e2d4, skin: 0x8d5524, hair: 0x111111, flipflop: 0x5b7fa6 },
  { shirt: 0xe3b34c, shorts: 0x3f8f83, skin: 0xc68642, hair: 0x4a3220, flipflop: 0xe3b34c },
  { shirt: 0x3f8f83, shorts: 0x5a4a3a, skin: 0xffdbac, hair: 0x8a6844, flipflop: 0x3f8f83 },
  { shirt: 0xe08a4c, shorts: 0x2470c8, skin: 0xe0ac69, hair: 0x2b2118, flipflop: 0xe08a4c },
  { shirt: 0x8a7bb8, shorts: 0x3a465e, skin: 0xf1c27d, hair: 0xd9d9d9, flipflop: 0x8a7bb8 },
  { shirt: 0xc96f8a, shorts: 0x707880, skin: 0xc68642, hair: 0x111111, flipflop: 0xc96f8a },
  { shirt: 0x2ea84f, shorts: 0xe3b34c, skin: 0x8d5524, hair: 0x111111, flipflop: 0x2ea84f },
  { shirt: 0xf2f0e8, shorts: 0xd95f4b, skin: 0xe0a878, hair: 0x4a3220, flipflop: 0xd95f4b },
  { shirt: 0x4aa88f, shorts: 0x3a465e, skin: 0xffdbac, hair: 0x2b2118, flipflop: 0x4aa88f },
  { shirt: 0xdd7a52, shorts: 0x3f8f83, skin: 0x8d5524, hair: 0x111111, flipflop: 0xdd7a52 },
];
// Repintura da variante como overrides de classe (o modelo
// estático do debug e o pedestre AFK do jogo pintam igual).
export function pedestrianOverrides(variantIndex: number):
    Record<string, number> {
  const v = PEDESTRIAN_VARIANTS[((variantIndex % PEDESTRIAN_VARIANTS.length) +
    PEDESTRIAN_VARIANTS.length) % PEDESTRIAN_VARIANTS.length];
  const green = v.shirt === 0x2ea84f;
  return {
    shirt: v.shirt, shirtDark: shade(v.shirt, 0.82),
    shorts: v.shorts, shortsDark: shade(v.shorts, 0.82),
    skin: v.skin, skinDark: shade(v.skin, 0.85),
    hair: v.hair, flipflop: v.flipflop,
    // Emblema losango/círculo só na camiseta verde da referência;
    // nas outras vira estampa clara da própria cor.
    emblem: green ? 0xf7d117 : shade(v.shirt, 1.35),
    emblemCore: green ? 0x2456a6 : 0xf7f3e8,
  };
}
// Modelo estático repintado (comparação no debug; no jogo quem
// anda é o AFK, ver Pedestrians).
export function createPedestrianModel(variantIndex: number): any {
  const mesh = propMesh('pedestre', pedestrianOverrides(variantIndex));
  const g = new THREE.Group(); g.add(mesh);
  g.rotation.order = 'YXZ'; // yaw, depois inclinação/balanço locais
  return g;
}

export type PedestrianAnimMode = 'walk' | 'scared' | 'splat' | 'idle';
// Balanço de andar por código (modelo estático): rola pro lado do
// pé no chão, inclina pra frente e gira um tico a cada passo;
// assustado exagera; com cocô para e pula balançando (squash).
// Lógica pura: jogo e menu de debug tocam a mesma pose.
export function pedestrianWalkPose(t: number, phase: number, mode: PedestrianAnimMode) {
  if (mode === 'idle') return { y: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1 };
  if (mode === 'splat') {
    const squash = 1 - Math.abs(Math.sin(t * 9)) * 0.12;
    return {
      y: Math.abs(Math.sin(t * 9)) * 0.35,
      rx: 0, ry: Math.sin(t * 9) * 0.4, rz: Math.sin(t * 9) * 0.18,
      sx: 1 + (1 - squash), sy: squash,
    };
  }
  const scared = mode === 'scared';
  const freq = scared ? 11 : 6.2;
  const step = t * freq + phase;
  return {
    y: Math.abs(Math.sin(step)) * (scared ? 0.20 : 0.055),
    rx: scared ? 0.16 : 0.05 + Math.sin(step * 2) * 0.02,
    ry: Math.sin(step) * (scared ? 0.14 : 0.06),
    rz: Math.sin(step) * (scared ? 0.20 : 0.11),
    sx: 1, sy: 1,
  };
}

interface Ped {
  group: any; walker: PedestrianWalker; phase: number;
  afk: AfkModel; walkClip: string; mode: string; animAcc: number;
}
const clamp = (v: number, a: number, b: number) =>
  Math.max(a, Math.min(b, v));
export class Pedestrians {
  peds: Ped[] = [];
  group = new THREE.Group();
  constructor(private collision: Collision, private count = 22) {}
  private makePed(walker: PedestrianWalker): Ped {
    const variant = Math.floor(Math.random() * PEDESTRIAN_VARIANTS.length);
    const afk = createAfkPedestrian(pedestrianOverrides(variant));
    // Metade anda de Walk, metade de Walk_Female (clips do AFK).
    const walkClip = Math.random() < 0.5 ? 'Walk' : 'Walk_Female';
    afk.player.setClip(walkClip, 0);
    afk.player.seek(Math.random() * afk.player.duration);
    return {
      group: afk.group, walker, phase: Math.random() * 6,
      afk, walkClip, mode: 'walk', animAcc: Math.random() * 0.1,
    };
  }
  // tier = qualidade automática (core/quality.ts): tier alto
  // encurta a distância de animação plena/sombra.
  update(dt: number, t: number, px: number, pz: number, tier = 1) {
    // Spawn só em célula andável da grid (S/P/A/I/E), perto do jogador.
    let tries = 0;
    while (this.peds.length < this.count && tries++ < 6) {
      const walker = new PedestrianWalker(this.collision.street);
      if (!walker.spawnNear(px, pz, 45, 155)) break;
      const ped = this.makePed(walker);
      this.group.add(ped.group);
      this.peds.push(ped);
    }
    const fullDist = tier >= 4 ? 42 : tier >= 2 ? 60 : 85;
    for (const p of [...this.peds]) {
      const w = p.walker;
      const dist = Math.hypot(w.x - px, w.z - pz);
      if (dist > CONFIG.npcRadius) {
        this.group.remove(p.group); this.peds = this.peds.filter(o => o !== p); continue;
      }
      const result = w.step(dt, t);
      const deckY = this.collision.cellAt(w.x, w.z) === 'I' ? 1.2 : 0;
      const mode = result === 'splat' ? 'splat'
        : t < w.scareUntil ? 'scared' : 'walk';
      if (mode !== p.mode) {
        p.mode = mode;
        p.afk.player.setClip(
          mode === 'splat' ? 'Idle_A'
            : mode === 'scared' ? 'Jog' : p.walkClip, 0.22);
      }
      // Cadência casada com a velocidade da rota (perna curta =
      // passo curto; sem isto o pé desliza demais ou vira
      // corrida de desenho animado).
      p.afk.player.rate = mode === 'scared'
        ? clamp(w.speed * 3 / 1.6, 1.4, 2.8)
        : mode === 'walk'
          ? clamp(w.speed * (w.crossing ? 1.25 : 1) / 0.8, 1.2, 2.4)
          : 1;
      // LOD de animação: perto todo frame, longe em passos
      // acumulados (pose pula um tico, mas ninguém vê a 100 m).
      p.animAcc += dt;
      const interval = dist < fullDist ? 0 : dist < 130 ? 1 / 20 : 1 / 8;
      if (p.animAcc >= interval) {
        p.afk.player.update(p.animAcc);
        p.animAcc = 0;
      }
      // Sombra só de perto: são 22 malhas de 10 mil triângulos.
      p.afk.mesh.castShadow = dist < fullDist + 25;
      // Levou cocô: idle do AFK + pulinho/squash do grupo.
      const pose = mode === 'splat'
        ? pedestrianWalkPose(t, p.phase, 'splat')
        : { y: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1 };
      p.group.position.set(w.x, deckY + pose.y, w.z);
      p.group.rotation.set(pose.rx, w.heading + pose.ry, pose.rz);
      p.group.scale.set(pose.sx, pose.sy, 1);
    }
  }
  // Quem está sobre a zebra agora (pro carro frear).
  crossingPositions(): CrossingPosition[] {
    const out: CrossingPosition[] = [];
    for (const p of this.peds) {
      const pos = p.walker.crossingPosition();
      if (pos && this.collision.cellAt(pos.x, pos.z) === 'X') out.push(pos);
    }
    return out;
  }
  // Corpos dinâmicos: cilindro que empurra o pássaro (na cabeça não
  // pousa) e se assusta pulando pro lado, sem entrar na pista.
  bodies(t: number) {
    return this.peds.map(p => ({
      kind: 'ped' as const, x: p.walker.x, z: p.walker.z,
      r: PEDESTRIAN_RADIUS, h: PEDESTRIAN_HEIGHT,
      scare: (fromX: number, fromZ: number) => p.walker.scare(fromX, fromZ, t),
    }));
  }
  targets(t: number) {
    return this.peds.map(p => ({
      x: p.walker.x, y: PEDESTRIAN_HEIGHT, z: p.walker.z, r: 1.1, points: 50, label: 'pedestre',
      onHit: () => p.walker.splat(t),
    }));
  }
  clear() { this.peds.forEach(p => this.group.remove(p.group)); this.peds = []; }
}
