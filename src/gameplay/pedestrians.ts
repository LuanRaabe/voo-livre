// Pedestres perto do jogador (pool + despawn por distância). A rota
// é o grafo da grid v2 (pedestrianRoutes.ts): calçada S, parque P,
// areia A, píer I, especial E e travessia só sobre X.
// Modelo gerado (build 14, Hunyuan3D simplificado/pintado em
// propModels.ts): 1,73 m, variantes por repintura de classes
// (camiseta/bermuda/pele/cabelo/chinelo). É estático, então anda
// por código: balanço lateral + quique + inclinação sincronizados
// (segmentar braços/pernas custaria +88 draw calls no pool).
import { CONFIG } from '../config';
import type { Collision } from '../world/collision';
import { propMesh, shade } from '../world/propModels';
import { PedestrianWalker, CrossingPosition } from './pedestrianRoutes';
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
// Modelo do pedestre repintado pela variante (jogo e debug usam
// o mesmo; a animação é por código, ver pedestrianWalkPose).
export function createPedestrianModel(variantIndex: number): any {
  const v = PEDESTRIAN_VARIANTS[((variantIndex % PEDESTRIAN_VARIANTS.length) +
    PEDESTRIAN_VARIANTS.length) % PEDESTRIAN_VARIANTS.length];
  const green = v.shirt === 0x2ea84f;
  const mesh = propMesh('pedestre', {
    shirt: v.shirt, shirtDark: shade(v.shirt, 0.82),
    shorts: v.shorts, shortsDark: shade(v.shorts, 0.82),
    skin: v.skin, skinDark: shade(v.skin, 0.85),
    hair: v.hair, flipflop: v.flipflop,
    // Emblema losango/círculo só na camiseta verde da referência;
    // nas outras vira estampa clara da própria cor.
    emblem: green ? 0xf7d117 : shade(v.shirt, 1.35),
    emblemCore: green ? 0x2456a6 : 0xf7f3e8,
  });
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

interface Ped { group: any; walker: PedestrianWalker; phase: number; }
export class Pedestrians {
  peds: Ped[] = [];
  group = new THREE.Group();
  constructor(private collision: Collision, private count = 22) {}
  private makePed(): any {
    return createPedestrianModel(
      Math.floor(Math.random() * PEDESTRIAN_VARIANTS.length));
  }
  update(dt: number, t: number, px: number, pz: number) {
    // Spawn só em célula andável da grid (S/P/A/I/E), perto do jogador.
    let tries = 0;
    while (this.peds.length < this.count && tries++ < 6) {
      const walker = new PedestrianWalker(this.collision.street);
      if (!walker.spawnNear(px, pz, 45, 155)) break;
      const group = this.makePed();
      this.group.add(group);
      this.peds.push({ group, walker, phase: Math.random() * 6 });
    }
    for (const p of [...this.peds]) {
      const w = p.walker;
      if (Math.hypot(w.x - px, w.z - pz) > CONFIG.npcRadius) {
        this.group.remove(p.group); this.peds = this.peds.filter(o => o !== p); continue;
      }
      const result = w.step(dt, t);
      const deckY = this.collision.cellAt(w.x, w.z) === 'I' ? 1.2 : 0;
      const pose = pedestrianWalkPose(t, p.phase,
        result === 'splat' ? 'splat' : t < w.scareUntil ? 'scared' : 'walk');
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
