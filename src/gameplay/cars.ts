// Carros andando pelas ruas perto do jogador (pool/despawn).
// A lógica de tráfego (faixa, virada, retorno) é pura em
// carTraffic.ts; aqui só modelo, spawn/despawn e freio pro pássaro.
// Build 30: o carro piloto aprovado pelo Luan ("Ficou perfeito")
// virou o carro oficial — GLB em loft arredondado + atlas de
// paleta (tools/car-pilot/), variante = coluna do atlas, rodas
// separadas girando instanciadas. O Hunyuan embutido saiu.
import { CONFIG } from '../config';
import type { Collision } from '../world/collision';
import { cloneAsset, assetMaterial, assetGeometry } from '../assets/glbAssets';
import { CarState, spawnCar, stepCar, carBrakeScale, carBlinkerSide, CAR_HEIGHT, CAR_LENGTH, crosswalkBrakeScale, boxBrakeScale, CrossingPedestrian } from './carTraffic';
export { CAR_LENGTH, CAR_WIDTH, CAR_HEIGHT } from './carTraffic';
// Mesma ordem das colunas do atlas do GLB (vermelho vivo primeiro).
export const CAR_COLORS = [0xe83224, 0xe8e4da, 0x4a6fa5, 0xd9a441, 0x3f8f83, 0x707880, 0x2b2e33, 0xc97b4a];
interface Car {
  group: any; state: CarState; splatUntil: number; brakeUntil: number;
  spin: number; px: number; pz: number; // giro acumulado das rodas
  variant: number;
  gy: number; slopeF: number; slopeS: number; // terreno/ladeira do frame
}
// Rodas do GLB: centros locais e raio (tools/car-pilot).
export const WHEEL_X = 0.86, WHEEL_Y = 0.355, WHEEL_Z = 1.34, WHEEL_R = 0.34;

// Variante de cor = trocar de coluna no atlas: desloca o U dos
// vértices de pintura (linhas 0-1 de uma grade de 8 colunas).
export function applyCarColor(group: any, variant: number) {
  const current = group.userData.carVariant || 0;
  if (variant === current) return;
  const shift = Math.round(variant * 65535 / 8) -
    Math.round(current * 65535 / 8);
  group.traverse((o: any) => {
    if (!o.isMesh || o.name !== 'carroceria') return;
    if (!o.userData.ownGeometry) {
      o.geometry = o.geometry.clone();
      o.geometry.userData.shared = false;
      o.userData.ownGeometry = true;
    }
    const uv = o.geometry.attributes.uv;
    const arr = uv.array as Uint16Array;
    for (let i = 0; i < uv.count; i++)
      if (arr[i * 2 + 1] < 16384) arr[i * 2] += shift; // linhas 0-1
    uv.needsUpdate = true;
  });
  group.userData.carVariant = variant;
}

// Modelo do carro (GLB oficial). No jogo as rodas são instanciadas
// à parte (1 draw call pra todos) e os nós de roda do clone são
// removidos; no debug elas ficam e giram pela mesma conta.
export function createCarModel(colorOrVariant: number,
                               opts: { wheels?: boolean } = {}): any {
  const variant = colorOrVariant < CAR_COLORS.length
    ? colorOrVariant
    : Math.max(0, CAR_COLORS.indexOf(colorOrVariant));
  const g = cloneAsset('carro');
  if (!opts.wheels) {
    const wheels: any[] = [];
    g.traverse((o: any) => {
      if (o.name && o.name.startsWith('roda-')) wheels.push(o);
    });
    for (const w of wheels) w.parent?.remove(w);
  } else {
    g.traverse((o: any) => {
      if (o.name && o.name.startsWith('roda-')) o.rotation.order = 'YXZ';
    });
  }
  applyCarColor(g, variant);
  return g;
}
// Giro das rodas do modelo avulso (debug): traverse porque as
// rodas são netas do grupo (cena -> nó raiz -> rodas); esquerda
// espelhada gira ao contrário no referencial dela.
export function spinCarWheels(group: any, spin: number) {
  group.traverse((child: any) => {
    if (!child.name || !child.name.startsWith('roda-')) return;
    const side = child.name.includes('-esq-') ? -1 : 1;
    child.rotation.set(side > 0 ? spin : -spin,
      side > 0 ? 0 : Math.PI, 0);
  });
}
// Geometria da roda pra InstancedMesh do jogo (escala do nó assada).
// Build 36 — causa raiz dos "carros sem roda": este era o último
// caminho que assava a escala 0,001 direto na geometria clonada,
// cuja posição é Int16 em mm (roda: ±348). scale() escreve de
// volta no MESMO typed array inteiro: 0,348 trunca pra 0 e todos
// os vértices colapsam num ponto — roda invisível no tráfego,
// perfeita no debug (clone preserva a escala do nó). Mesma
// família do píer (build 35); a correção é reusar assetGeometry,
// que desquantiza pra Float32 antes de assar escala/rotação do nó
// (sem translação: a instância posiciona cada roda).
export function carWheelGeometry(): any {
  return assetGeometry('carro', 0, 'roda-dir-frente');
}
export interface BirdNear { x: number; y: number; z: number; landed: boolean; }
export class Cars {
  cars: Car[] = [];
  group = new THREE.Group();
  private wheels: any;
  private blinkers: any;
  private dummy = new THREE.Object3D();
  constructor(private collision: Collision, private count = 13) {
    // Todas as rodas de todos os carros numa InstancedMesh só
    // (1 draw call): matriz por roda a cada frame, giro pela
    // distância percorrida.
    this.wheels = new THREE.InstancedMesh(
      carWheelGeometry(), assetMaterial('carro'), count * 4);
    this.wheels.name = 'carro:rodas'; // contável no probe
    this.wheels.castShadow = true;
    this.wheels.frustumCulled = false;
    this.wheels.count = 0;
    this.dummy.rotation.order = 'YXZ';
    this.group.add(this.wheels);
    // Setas: caixinhas laranja piscando na frente do carro.
    this.blinkers = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.28, 0.14, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xffa514 }), count * 2);
    this.blinkers.name = 'carro:setas';
    this.blinkers.frustumCulled = false;
    this.blinkers.count = 0;
    this.group.add(this.blinkers);
  }
  private makeCar(): { group: any; variant: number } {
    // GLB oficial por variante de atlas; rodas são
    // instanciadas à parte e giram (ver update).
    const variant = Math.floor(Math.random() * CAR_COLORS.length);
    return { group: createCarModel(variant), variant };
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
      // Não nasce em cima de outro carro.
      if (this.cars.some(o => Math.hypot(o.state.x - state.x, o.state.z - state.z) < CAR_LENGTH)) continue;
      const { group, variant } = this.makeCar(); this.group.add(group);
      group.rotation.order = 'YXZ';
      group.position.set(state.x, this.collision.terrainAt(state.x, state.z), state.z);
      group.rotation.y = state.heading;
      this.cars.push({ group, state, splatUntil: 0, brakeUntil: 0, spin: 0, px: state.x, pz: state.z, variant, gy: 0, slopeF: 0, slopeS: 0 });
    }
    // Freio para carro à frente, calculado com as posições do começo
    // do frame (ordem de atualização não muda o resultado).
    const states = this.cars.map(c => c.state);
    const followScale = new Map<Car, number>();
    for (const c of this.cars) followScale.set(c, carBrakeScale(c.state, states, this.collision));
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
      // Caixa do cruzamento: cede antes da linha e só entra se couber sair.
      speedScale = Math.min(speedScale, boxBrakeScale(this.collision, s, states));
      // Carro à frente: freia e para com folga antes do para-choque.
      speedScale = Math.min(speedScale, followScale.get(c) ?? 1);
      if (bird) {
        const dx = bird.x - s.x, dz = bird.z - s.z;
        const fwdX = s.axis === 'x' ? s.dir : 0, fwdZ = s.axis === 'z' ? s.dir : 0;
        const ahead = dx * fwdX + dz * fwdZ;
        const side = Math.abs(dx * fwdZ - dz * fwdX);
        const onRoof = bird.landed && bird.y > this.collision.terrainAt(s.x, s.z) + 1.1 && Math.hypot(dx, dz) < 2.6;
        if (onRoof) speedScale = 0;
        else if (bird.y < this.collision.terrainAt(s.x, s.z) + 3 && ahead > 0 && ahead < 10 && side < 2.4) speedScale = Math.min(speedScale, 0.15);
      }
      const result = stepCar(this.collision, s, dt, Math.random, speedScale);
      if (result === 'despawn') {
        this.group.remove(c.group); this.cars = this.cars.filter(o => o !== c); continue;
      }
      // Relevo (builds 82-83): carro assenta na rua e inclina
      // com a ladeira nos dois eixos — pitch na subida/descida e
      // roll no declive lateral da rua (amostra o terreno na
      // frente/atrás e dos lados, na distância das rodas).
      const gy = this.collision.terrainAt(s.x, s.z);
      const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
      const rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
      const slopeF = (this.collision.terrainAt(s.x + fx * WHEEL_Z, s.z + fz * WHEEL_Z) -
        this.collision.terrainAt(s.x - fx * WHEEL_Z, s.z - fz * WHEEL_Z)) / (2 * WHEEL_Z);
      const slopeS = (this.collision.terrainAt(s.x + rx * WHEEL_X, s.z + rz * WHEEL_X) -
        this.collision.terrainAt(s.x - rx * WHEEL_X, s.z - rz * WHEEL_X)) / (2 * WHEEL_X);
      c.gy = gy; c.slopeF = slopeF; c.slopeS = slopeS;
      c.group.position.set(s.x, gy, s.z);
      c.group.rotation.set(-Math.atan(slopeF), s.heading, Math.atan(slopeS));
      const moved = Math.hypot(s.x - c.px, s.z - c.pz);
      c.spin += moved / WHEEL_R;
      s.blockedT = moved > 1e-4 ? 0 : s.blockedT + dt;
      c.px = s.x; c.pz = s.z;
    }
    // Matrizes das rodas (esquerda espelhada gira ao contrário no
    // referencial dela pra rolar pra frente dos dois lados).
    let wi = 0;
    for (const c of this.cars) {
      const s = c.state, cos = Math.cos(s.heading), sin = Math.sin(s.heading);
      for (const ox of [-WHEEL_X, WHEEL_X]) for (const oz of [-WHEEL_Z, WHEEL_Z]) {
        // Roda acompanha a ladeira: Y sobe/desce com o declive
        // no ponto dela (sem isto a roda de cima enterra e a de
        // baixo flutua em rua de morro).
        this.dummy.position.set(
          s.x + ox * cos + oz * sin,
          c.gy + WHEEL_Y + c.slopeF * oz + c.slopeS * ox,
          s.z - ox * sin + oz * cos);
        this.dummy.rotation.set(ox > 0 ? c.spin : -c.spin,
          s.heading + (ox > 0 ? 0 : Math.PI), 0);
        this.dummy.updateMatrix();
        this.wheels.setMatrixAt(wi++, this.dummy.matrix);
      }
    }
    this.wheels.count = wi;
    this.wheels.instanceMatrix.needsUpdate = true;
    // Setas piscam (0,3 s acesas / 0,3 s apagadas).
    let bi = 0;
    if (t % 0.6 < 0.3) {
      for (const c of this.cars) {
        const side = carBlinkerSide(c.state);
        if (!side) continue;
        const s = c.state, cos = Math.cos(s.heading), sin = Math.sin(s.heading);
        const lx = side === 'left' ? 0.82 : -0.82, lz = CAR_LENGTH / 2 - 0.2;
        this.dummy.position.set(s.x + lx * cos + lz * sin,
          c.gy + 0.68 + c.slopeF * lz + c.slopeS * lx,
          s.z - lx * sin + lz * cos);
        this.dummy.rotation.set(0, s.heading, 0);
        this.dummy.updateMatrix();
        this.blinkers.setMatrixAt(bi++, this.dummy.matrix);
      }
    }
    this.blinkers.count = bi;
    this.blinkers.instanceMatrix.needsUpdate = true;
  }
  // Estado pra validação/probe: posição, variante e giro das rodas.
  snapshot() {
    return this.cars.map(c => ({
      x: c.state.x, z: c.state.z, heading: c.state.heading,
      speed: c.state.speed, spin: c.spin, variant: c.variant,
      gy: c.gy, slopeF: c.slopeF, slopeS: c.slopeS,
    }));
  }
  // Corpos dinâmicos pro pássaro bater / pousar no teto.
  bodies(t: number) {
    return this.cars.map(c => {
      const s = c.state;
      const alongX = s.axis === 'x';
      return {
        kind: 'car' as const, x: s.x, z: s.z,
        h: this.collision.terrainAt(s.x, s.z) + CAR_HEIGHT,
        halfX: alongX ? 2.15 : 0.95, halfZ: alongX ? 0.95 : 2.15,
        brake: () => { c.brakeUntil = t + 1.6; },
      };
    });
  }
  targets(t: number) {
    return this.cars.map(c => ({ x: c.state.x, y: this.collision.terrainAt(c.state.x, c.state.z) + CAR_HEIGHT, z: c.state.z, r: 2.4, points: 30, label: 'carro',
      onHit: () => { c.splatUntil = t + 2.5; } }));
  }
  clear() { this.cars.forEach(c => this.group.remove(c.group)); this.cars = []; this.wheels.count = 0; this.blinkers.count = 0; }
}
