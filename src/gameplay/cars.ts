// Carros andando pelas ruas perto do jogador (pool/despawn).
// A lógica de tráfego (faixa, virada, retorno) é pura em
// carTraffic.ts; aqui só modelo, spawn/despawn e freio pro pássaro.
import { CONFIG } from '../config';
import type { Collision } from '../world/collision';
import { mergeParts, vertexMat, Part } from '../world/mergeGeo';
import { CarState, spawnCar, stepCar, CAR_HEIGHT, crosswalkBrakeScale, CrossingPedestrian } from './carTraffic';
export { CAR_LENGTH, CAR_WIDTH, CAR_HEIGHT } from './carTraffic';
const COLORS = [0xc24b42, 0xe8e4da, 0x4a6fa5, 0xd9a441, 0x3f8f83, 0x707880, 0x2b2e33, 0xc97b4a];
interface Car { group: any; state: CarState; splatUntil: number; brakeUntil: number; }
export interface BirdNear { x: number; y: number; z: number; landed: boolean; }
export class Cars {
  cars: Car[] = [];
  group = new THREE.Group();
  constructor(private collision: Collision, private count = 13) {}
  private makeCar(): any {
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    const dark = 0x2b2e33;
    const parts: Part[] = [
      { geo: new THREE.BoxGeometry(1.9, 0.62, 4.3), color, p: [0, 0.62, 0] },
      { geo: new THREE.BoxGeometry(1.94, 0.22, 1.1), color, p: [0, 0.48, 1.85] }, // capô
      { geo: new THREE.BoxGeometry(1.7, 0.58, 2.1), color: 0x33485e, p: [0, 1.18, -0.15] }, // cabine/vidro
      { geo: new THREE.BoxGeometry(1.74, 0.1, 2.14), color, p: [0, 1.5, -0.15] }, // teto
      { geo: new THREE.BoxGeometry(0.62, 0.18, 0.08), color: 0xfff2c4, p: [-0.55, 0.68, 2.16] }, // farol esq
      { geo: new THREE.BoxGeometry(0.62, 0.18, 0.08), color: 0xfff2c4, p: [0.55, 0.68, 2.16] }, // farol dir
      { geo: new THREE.BoxGeometry(0.55, 0.16, 0.08), color: 0xc24b42, p: [-0.58, 0.72, -2.16] },
      { geo: new THREE.BoxGeometry(0.55, 0.16, 0.08), color: 0xc24b42, p: [0.58, 0.72, -2.16] },
      { geo: new THREE.BoxGeometry(0.9, 0.2, 0.07), color: dark, p: [0, 0.5, 2.16] }, // grade
      { geo: new THREE.BoxGeometry(0.52, 0.16, 0.05), color: 0xf2f0e8, p: [0, 0.42, -2.17] }, // placa
      { geo: new THREE.BoxGeometry(1.96, 0.2, 0.24), color: dark, p: [0, 0.34, 2.12] }, // para-choque
      { geo: new THREE.BoxGeometry(1.96, 0.2, 0.24), color: dark, p: [0, 0.34, -2.12] },
      { geo: new THREE.BoxGeometry(0.08, 0.1, 2.0), color: dark, p: [-0.72, 1.58, -0.15] }, // rack
      { geo: new THREE.BoxGeometry(0.08, 0.1, 2.0), color: dark, p: [0.72, 1.58, -0.15] },
    ];
    for (const side of [-1, 1]) {
      parts.push({ geo: new THREE.BoxGeometry(0.1, 0.16, 0.3), color, // retrovisor
        p: [side * 1.02, 1.12, 0.72] });
      parts.push({ geo: new THREE.BoxGeometry(0.06, 0.58, 0.12), color, // coluna B
        p: [side * 0.86, 1.18, -0.15] });
      parts.push({ geo: new THREE.BoxGeometry(0.05, 0.06, 0.34), color: dark, // maçanetas
        p: [side * 0.96, 0.88, 0.35] });
      parts.push({ geo: new THREE.BoxGeometry(0.05, 0.06, 0.34), color: dark,
        p: [side * 0.96, 0.88, -0.55] });
    }
    for (const [wx, wz] of [[-0.92, 1.45], [0.92, 1.45], [-0.92, -1.45], [0.92, -1.45]]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.36, 0.36, 0.28, 10), color: 0x1d1f24,
        p: [wx, 0.36, wz], r: [0, 0, Math.PI / 2] });
      parts.push({ geo: new THREE.CylinderGeometry(0.19, 0.19, 0.3, 8), color: 0xb9c0c7, // calota
        p: [wx, 0.36, wz], r: [0, 0, Math.PI / 2] });
    }
    const mesh = new THREE.Mesh(mergeParts(parts), vertexMat({ flatShading: true, roughness: 0.45, metalness: 0.15 }));
    mesh.castShadow = true;
    const g = new THREE.Group(); g.add(mesh);
    return g;
  }
  update(dt: number, t: number, px: number, pz: number, bird?: BirdNear, crossingPeds: CrossingPedestrian[] = []) {
    let tries = 0;
    while (this.cars.length < this.count && tries++ < 10) {
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 110;
      const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      const state = spawnCar(this.collision, x, z,
        Math.random() < 0.5 ? 1 : -1, 8 + Math.random() * 6,
        Math.random() < 0.5 ? 'x' : 'z');
      if (!state) continue;
      const group = this.makeCar(); this.group.add(group);
      group.position.set(state.x, 0, state.z);
      group.rotation.y = state.heading;
      this.cars.push({ group, state, splatUntil: 0, brakeUntil: 0 });
    }
    for (const c of [...this.cars]) {
      const s = c.state;
      if (Math.hypot(s.x - px, s.z - pz) > CONFIG.npcRadius + 30) {
        this.group.remove(c.group); this.cars = this.cars.filter(o => o !== c); continue;
      }
      // Freio: cocô no para-brisa, pássaro baixo na frente ou pousado
      // no teto (aí para de vez até ele sair).
      let speedScale = t < c.splatUntil || t < c.brakeUntil ? 0.22 : 1;
      // Pedestre atravessando na zebra à frente: freia antes da linha.
      speedScale = Math.min(speedScale, crosswalkBrakeScale(this.collision, s, crossingPeds));
      if (bird) {
        const dx = bird.x - s.x, dz = bird.z - s.z;
        const fwdX = s.axis === 'x' ? s.dir : 0, fwdZ = s.axis === 'z' ? s.dir : 0;
        const ahead = dx * fwdX + dz * fwdZ;
        const side = Math.abs(dx * fwdZ - dz * fwdX);
        const onRoof = bird.landed && bird.y > 1.1 && Math.hypot(dx, dz) < 2.6;
        if (onRoof) speedScale = 0;
        else if (bird.y < 3 && ahead > 0 && ahead < 10 && side < 2.4) speedScale = Math.min(speedScale, 0.15);
      }
      const result = stepCar(this.collision, s, dt, Math.random, speedScale);
      if (result === 'despawn') {
        this.group.remove(c.group); this.cars = this.cars.filter(o => o !== c); continue;
      }
      c.group.position.set(s.x, 0, s.z);
      c.group.rotation.y = s.heading;
    }
  }
  // Corpos dinâmicos pro pássaro bater / pousar no teto.
  bodies(t: number) {
    return this.cars.map(c => {
      const s = c.state;
      const alongX = s.axis === 'x';
      return {
        kind: 'car' as const, x: s.x, z: s.z, h: CAR_HEIGHT,
        halfX: alongX ? 2.15 : 0.95, halfZ: alongX ? 0.95 : 2.15,
        brake: () => { c.brakeUntil = t + 1.6; },
      };
    });
  }
  targets(t: number) {
    return this.cars.map(c => ({ x: c.state.x, y: CAR_HEIGHT, z: c.state.z, r: 2.4, points: 30, label: 'carro',
      onHit: () => { c.splatUntil = t + 2.5; } }));
  }
  clear() { this.cars.forEach(c => this.group.remove(c.group)); this.cars = []; }
}
