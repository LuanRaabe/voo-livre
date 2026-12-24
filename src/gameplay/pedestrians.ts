// Pedestres perto do jogador (pool + despawn por distância). A rota
// é o grafo da grid v2 (pedestrianRoutes.ts): calçada S, parque P,
// areia A, píer I, especial E e travessia só sobre X.
import { CONFIG } from '../config';
import type { Collision } from '../world/collision';
import { mergeParts, vertexMat, Part } from '../world/mergeGeo';
import { PedestrianWalker, CrossingPosition } from './pedestrianRoutes';
const SHIRTS = [0xd95f4b, 0x5b7fa6, 0xe3b34c, 0x3f8f83, 0xe08a4c, 0x8a7bb8, 0xc96f8a, 0x4aa88f];
const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
export const PEDESTRIAN_HEIGHT = 1.73; // modelo ~2,04 m * escala 0,85
export const PEDESTRIAN_RADIUS = 0.38;
interface Ped { group: any; walker: PedestrianWalker; phase: number; }
export class Pedestrians {
  peds: Ped[] = [];
  group = new THREE.Group();
  constructor(private collision: Collision, private count = 22) {}
  private makePed(): any {
    const shirt = SHIRTS[Math.floor(Math.random() * SHIRTS.length)];
    const skin = SKIN[Math.floor(Math.random() * SKIN.length)];
    const pants = [0x3a465e, 0x5a4a3a, 0x3f8f83, 0x707880][Math.floor(Math.random() * 4)];
    const hair = [0x2b2118, 0x4a3220, 0x111111, 0x8a6844, 0xd9d9d9][Math.floor(Math.random() * 5)];
    const hat = Math.random() < 0.35;
    const bag = Math.random() < 0.4;
    const parts: Part[] = [
      { geo: new THREE.CylinderGeometry(0.26, 0.33, 0.95, 8), color: shirt, p: [0, 1.05, 0] },
      { geo: new THREE.CylinderGeometry(0.34, 0.36, 0.16, 8), color: pants, p: [0, 0.62, 0] }, // quadril
      { geo: new THREE.SphereGeometry(0.24, 10, 8), color: skin, p: [0, 1.78, 0] },
      { geo: new THREE.SphereGeometry(0.045, 6, 5), color: skin, p: [0, 1.74, 0.24] }, // nariz
      { geo: new THREE.SphereGeometry(0.25, 10, 6), color: hair, p: [0, 1.86, -0.03], s: [1, 0.72, 1] },
      { geo: new THREE.BoxGeometry(0.2, 0.62, 0.26), color: pants, p: [-0.13, 0.32, 0] },
      { geo: new THREE.BoxGeometry(0.2, 0.62, 0.26), color: pants, p: [0.13, 0.32, 0] },
      { geo: new THREE.BoxGeometry(0.2, 0.1, 0.34), color: 0xf2f0e8, p: [-0.13, 0.05, 0.05] }, // tênis
      { geo: new THREE.BoxGeometry(0.2, 0.1, 0.34), color: 0xf2f0e8, p: [0.13, 0.05, 0.05] },
    ];
    for (const side of [-1, 1]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.1, 0.09, 0.42, 6), color: shirt,
        p: [side * 0.38, 1.22, 0], r: [0, 0, -side * 0.16] }); // manga
      parts.push({ geo: new THREE.CylinderGeometry(0.075, 0.07, 0.4, 6), color: skin,
        p: [side * 0.45, 0.86, 0], r: [0, 0, -side * 0.1] }); // antebraço
      parts.push({ geo: new THREE.SphereGeometry(0.085, 7, 6), color: skin,
        p: [side * 0.47, 0.64, 0] }); // mão
    }
    if (hat) { // boné
      parts.push({ geo: new THREE.CylinderGeometry(0.26, 0.27, 0.14, 9), color: shirt, p: [0, 1.95, 0] });
      parts.push({ geo: new THREE.BoxGeometry(0.34, 0.04, 0.26), color: shirt, p: [0, 1.9, 0.3] });
    }
    if (bag) // bolsa/mochila de lado
      parts.push({ geo: new THREE.BoxGeometry(0.16, 0.42, 0.34),
        color: [0x9c6644, 0x3a465e, 0xc96f8a][Math.floor(Math.random() * 3)],
        p: [0.42, 0.95, -0.05], r: [0, 0, -0.08] });
    const mesh = new THREE.Mesh(mergeParts(parts), vertexMat({ flatShading: true }));
    mesh.castShadow = true;
    const g = new THREE.Group(); g.add(mesh);
    g.scale.setScalar(0.85); // ~1,73 m de altura (build 6)
    return g;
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
      if (result === 'splat') { // levou cocô: para e pula balançando
        p.group.position.set(w.x, deckY + Math.abs(Math.sin(t * 9)) * 0.35, w.z);
        p.group.rotation.y = w.heading + Math.sin(t * 9) * 0.4;
        continue;
      }
      const scared = t < w.scareUntil;
      p.group.position.set(w.x,
        deckY + Math.abs(Math.sin(t * (scared ? 11 : 6) + p.phase)) * (scared ? 0.22 : 0.07), w.z);
      p.group.rotation.y = w.heading;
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
