// Carros andando pelas ruas perto do jogador (pool/despawn).
// A lógica de tráfego (faixa, virada, retorno) é pura em
// carTraffic.ts; aqui só modelo, spawn/despawn e freio pro pássaro.
// Modelo gerado (build 14): hatch 4,30 m, teto 1,55 m, variantes
// por repintura e rodas segmentadas girando instanciadas.
import { CONFIG } from '../config';
import type { Collision } from '../world/collision';
import { propMesh, propGeometry, propMaterial, shade } from '../world/propModels';
import { CarState, spawnCar, stepCar, CAR_HEIGHT, crosswalkBrakeScale, CrossingPedestrian } from './carTraffic';
export { CAR_LENGTH, CAR_WIDTH, CAR_HEIGHT } from './carTraffic';
export const CAR_COLORS = [0xc24b42, 0xe8e4da, 0x4a6fa5, 0xd9a441, 0x3f8f83, 0x707880, 0x2b2e33, 0xc97b4a];
interface Car {
  group: any; state: CarState; splatUntil: number; brakeUntil: number;
  spin: number; px: number; pz: number; // giro acumulado das rodas
}
// Rodas do modelo gerado: centros locais e raio (build 14).
// Build 17 (menu de debug expôs): a 0,80 a roda ficava toda
// escondida atrás da lateral da carroceria (máx. 0,948 embaixo);
// 0,95 deixa a face externa ~0,10 pra fora, visível de lado.
export const WHEEL_X = 0.95, WHEEL_Y = 0.37, WHEEL_Z = 1.34, WHEEL_R = 0.34;

// Modelo do carro (corpo gerado repintado + rodas segmentadas
// opcionais). No jogo as rodas são instanciadas à parte (1 draw
// call pra todos); no menu de debug entram como meshes girando
// pela mesma conta (spin = distância / raio).
export function createCarModel(color: number, opts: { wheels?: boolean } = {}): any {
  const mesh = propMesh('carro', {
    body: color, bodyDark: shade(color, 0.82), mirror: color,
  });
  mesh.name = 'carroceria';
  const g = new THREE.Group(); g.add(mesh);
  if (opts.wheels) {
    for (const ox of [-WHEEL_X, WHEEL_X]) for (const oz of [-WHEEL_Z, WHEEL_Z]) {
      const pivot = new THREE.Group();
      pivot.position.set(ox, WHEEL_Y, oz);
      pivot.rotation.order = 'YXZ';
      if (ox < 0) pivot.rotation.y = Math.PI; // esquerda espelhada
      pivot.userData.wheelSide = ox > 0 ? 1 : -1;
      // Geometria clonada: a compartilhada vive no InstancedMesh
      // do jogo e a roda avulsa não renderizava no palco de debug.
      const wheel = new THREE.Mesh(propGeometry('carro-roda').clone(), propMaterial());
      wheel.name = 'roda';
      wheel.castShadow = true;
      wheel.frustumCulled = false;
      pivot.add(wheel);
      g.add(pivot);
    }
  }
  return g;
}
// Giro das rodas do modelo avulso (debug): esquerda espelhada gira
// ao contrário no referencial dela, igual às instanciadas do jogo.
export function spinCarWheels(group: any, spin: number) {
  for (const child of group.children) {
    if (!child.userData || !child.userData.wheelSide) continue;
    const side = child.userData.wheelSide;
    child.rotation.set(side > 0 ? spin : -spin, side > 0 ? 0 : Math.PI, 0);
  }
}
export interface BirdNear { x: number; y: number; z: number; landed: boolean; }
export class Cars {
  cars: Car[] = [];
  group = new THREE.Group();
  private wheels: any;
  private dummy = new THREE.Object3D();
  constructor(private collision: Collision, private count = 13) {
    // Todas as rodas de todos os carros numa InstancedMesh só
    // (1 draw call): matriz por roda a cada frame, giro pela
    // distância percorrida.
    this.wheels = new THREE.InstancedMesh(
      propGeometry('carro-roda'), propMaterial(), count * 4);
    this.wheels.castShadow = true;
    this.wheels.frustumCulled = false;
    this.wheels.count = 0;
    this.dummy.rotation.order = 'YXZ';
    this.group.add(this.wheels);
  }
  private makeCar(): any {
    // Corpo gerado (build 14) repintado por variante; rodas são
    // instanciadas à parte e giram (ver update).
    const color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
    return createCarModel(color);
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
      this.cars.push({ group, state, splatUntil: 0, brakeUntil: 0, spin: 0, px: state.x, pz: state.z });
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
      c.spin += Math.hypot(s.x - c.px, s.z - c.pz) / WHEEL_R;
      c.px = s.x; c.pz = s.z;
    }
    // Matrizes das rodas (esquerda espelhada gira ao contrário no
    // referencial dela pra rolar pra frente dos dois lados).
    let wi = 0;
    for (const c of this.cars) {
      const s = c.state, cos = Math.cos(s.heading), sin = Math.sin(s.heading);
      for (const ox of [-WHEEL_X, WHEEL_X]) for (const oz of [-WHEEL_Z, WHEEL_Z]) {
        this.dummy.position.set(
          s.x + ox * cos + oz * sin, WHEEL_Y, s.z - ox * sin + oz * cos);
        this.dummy.rotation.set(ox > 0 ? c.spin : -c.spin,
          s.heading + (ox > 0 ? 0 : Math.PI), 0);
        this.dummy.updateMatrix();
        this.wheels.setMatrixAt(wi++, this.dummy.matrix);
      }
    }
    this.wheels.count = wi;
    this.wheels.instanceMatrix.needsUpdate = true;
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
  clear() { this.cars.forEach(c => this.group.remove(c.group)); this.cars = []; this.wheels.count = 0; }
}
