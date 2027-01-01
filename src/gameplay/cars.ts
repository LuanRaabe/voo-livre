// Carros andando pelas ruas perto do jogador (pool/despawn).
// Agora usando a frota 3D procedural no padrão procedural (carProceduralModel.ts):
// hatch, sedan, suv, van, mini caminhão e ônibus urbano — com janelas
// laterais individuais, portas livres das rodas, setas piscando nas curvas,
// luz de freio forte e lógica reforçada anti-colisão / anti-sobreposição
// que respeita o comprimento real de cada veículo.
import { CONFIG } from '../config';
import type { Collision } from '../world/collision';
import { assetGeometry } from '../assets/glbAssets';
import {
  CarState, spawnCar, stepCar, carBrakeScale, carBlinkerSide,
  CAR_HEIGHT, CAR_LENGTH, crosswalkBrakeScale, boxBrakeScale, CrossingPedestrian,
} from './carTraffic';
import {
  createCarFleetModel, updateCarVisuals,
  CAR_BODY_LENGTHS, CAR_BODY_WHEEL_R, type CarBodyType,
} from './carModels';
import type { RideableVehicle } from './carRide';

export { CAR_LENGTH, CAR_WIDTH, CAR_HEIGHT } from './carTraffic';

// Mesma ordem de cores aprovada (vermelho vivo primeiro).
export const CAR_COLORS = [0xe83224, 0xe8e4da, 0x4a6fa5, 0xd9a441, 0x3f8f83, 0x707880, 0x2b2e33, 0xc97b4a];

// Mistura ponderada de veículos na cidade: maioria carros, com van, mini caminhão e ônibus.
const BODY_POOL: CarBodyType[] = [
  'hatch', 'hatch', 'hatch',
  'sedan', 'sedan', 'sedan',
  'suv', 'suv',
  'van',
  'truck',
  'bus',
];

interface Car {
  id: number;
  group: any;
  state: CarState;
  splatUntil: number;
  brakeUntil: number;
  spin: number;
  px: number;
  pz: number;
  variant: number;
  bodyType: CarBodyType;
  gy: number;
  slopeF: number;
  slopeS: number;
  prevHeading: number;
  turnRoll: number;
}

export const WHEEL_X = 0.86, WHEEL_Y = 0.355, WHEEL_Z = 1.34, WHEEL_R = 0.34;

export function applyCarColor(group: any, variant: number) {
  const hex = CAR_COLORS[((variant % CAR_COLORS.length) + CAR_COLORS.length) % CAR_COLORS.length];
  if (group?.userData?.isFleetCar && group.userData.paintMat) {
    group.userData.paintMat.color.setHex(hex);
    group.userData.carVariant = variant;
  }
}

export function createCarModel(
  colorOrVariant: number,
  opts: { wheels?: boolean; bodyType?: CarBodyType } = {},
): any {
  const variant = colorOrVariant < CAR_COLORS.length
    ? colorOrVariant
    : Math.max(0, CAR_COLORS.indexOf(colorOrVariant));
  const hex = CAR_COLORS[variant] ?? CAR_COLORS[0];
  const bodyType = opts.bodyType ?? 'hatch';
  const g = createCarFleetModel(bodyType, hex);
  g.userData.carVariant = variant;
  return g;
}

export function spinCarWheels(group: any, spin: number) {
  if (group?.userData?.isFleetCar) {
    for (const w of group.userData.wheels) w.rotation.x = spin;
  }
}

export interface BirdNear { x: number; y: number; z: number; landed: boolean; }

export class Cars {
  cars: Car[] = [];
  group = new THREE.Group();
  private nextCarId = 1;

  constructor(private collision: Collision, private count = 13) {}

  private makeCar(): { group: any; variant: number; bodyType: CarBodyType } {
    const variant = Math.floor(Math.random() * CAR_COLORS.length);
    const bodyType = BODY_POOL[Math.floor(Math.random() * BODY_POOL.length)];
    return { group: createCarModel(variant, { bodyType }), variant, bodyType };
  }

  // Checagem extra anti-colisão / anti-sobreposição usando o comprimento real
  // de cada veículo (crucial para ônibus e mini caminhão não entrarem em carros).
  private antiOverlapScale(c: Car): number {
    const s = c.state;
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    const myHalfL = CAR_BODY_LENGTHS[c.bodyType] * 0.5;
    let best = 1;
    for (const other of this.cars) {
      if (other === c) continue;
      const dx = other.state.x - s.x;
      const dz = other.state.z - s.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0) continue; // só considera quem está à frente
      const side = Math.abs(dx * fz - dz * fx);
      if (side > 2.35) continue; // fora da faixa
      const otherHalfL = CAR_BODY_LENGTHS[other.bodyType] * 0.5;
      const bumperGap = ahead - myHalfL - otherHalfL;
      if (bumperGap < 2.2) return 0; // parada total antes de encostar
      if (bumperGap < 7.5) {
        best = Math.min(best, Math.max(0, (bumperGap - 2.2) / 5.3));
      }
    }
    return best;
  }

  update(
    dt: number,
    t: number,
    px: number,
    pz: number,
    bird?: BirdNear,
    crossingPeds: CrossingPedestrian[] = [],
    signalBrake?: (s: CarState) => number,
    nightFactor = 0,
  ) {
    let tries = 0;
    while (this.cars.length < this.count && tries++ < 10) {
      const a = Math.random() * Math.PI * 2, r = 60 + Math.random() * 110;
      const x = px + Math.cos(a) * r, z = pz + Math.sin(a) * r;
      const state = spawnCar(
        this.collision, x, z,
        Math.random() < 0.5 ? 1 : -1, 8 + Math.random() * 6,
        Math.random() < 0.5 ? 'x' : 'z',
      );
      if (!state) continue;
      const { group, variant, bodyType } = this.makeCar();
      state.length = CAR_BODY_LENGTHS[bodyType];
      const myHalfL = CAR_BODY_LENGTHS[bodyType] * 0.5;
      // Não nasce em cima nem colado em outro veículo.
      const tooClose = this.cars.some(o => {
        const minD = myHalfL + CAR_BODY_LENGTHS[o.bodyType] * 0.5 + 3.2;
        return Math.hypot(o.state.x - state.x, o.state.z - state.z) < minD;
      });
      if (tooClose) continue;
      this.group.add(group);
      group.rotation.order = 'YXZ';
      group.position.set(state.x, this.collision.terrainAt(state.x, state.z), state.z);
      group.rotation.y = state.heading;
      this.cars.push({
        id: this.nextCarId++, group, state, splatUntil: 0, brakeUntil: 0, spin: 0,
        px: state.x, pz: state.z, variant, bodyType,
        gy: 0, slopeF: 0, slopeS: 0,
        prevHeading: state.heading, turnRoll: 0,
      });
    }

    const states = this.cars.map(c => c.state);
    const followScale = new Map<Car, number>();
    for (const c of this.cars) followScale.set(c, carBrakeScale(c.state, states, this.collision));

    for (const c of [...this.cars]) {
      const s = c.state;
      if (Math.hypot(s.x - px, s.z - pz) > CONFIG.npcRadius + 30) {
        this.group.remove(c.group);
        this.cars = this.cars.filter(o => o !== c);
        continue;
      }
      let speedScale = t < c.splatUntil || t < c.brakeUntil ? 0.22 : 1;
      speedScale = Math.min(speedScale, crosswalkBrakeScale(this.collision, s, crossingPeds));
      speedScale = Math.min(speedScale, boxBrakeScale(this.collision, s, states));
      speedScale = Math.min(speedScale, followScale.get(c) ?? 1);
      if (signalBrake) speedScale = Math.min(speedScale, signalBrake(s));
      speedScale = Math.min(speedScale, this.antiOverlapScale(c));

      if (bird) {
        const dx = bird.x - s.x, dz = bird.z - s.z;
        const fwdX = s.axis === 'x' ? s.dir : 0, fwdZ = s.axis === 'z' ? s.dir : 0;
        const ahead = dx * fwdX + dz * fwdZ;
        const side = Math.abs(dx * fwdZ - dz * fwdX);
        const onRoof = bird.landed && bird.y > this.collision.terrainAt(s.x, s.z) + 1.1 && Math.hypot(dx, dz) < 2.6;
        if (onRoof) speedScale = 0;
        else if (bird.y < this.collision.terrainAt(s.x, s.z) + 3 && ahead > 0 && ahead < 10 && side < 2.4) {
          speedScale = Math.min(speedScale, 0.15);
        }
      }

      const result = stepCar(this.collision, s, dt, Math.random, speedScale);
      if (result === 'despawn') {
        this.group.remove(c.group);
        this.cars = this.cars.filter(o => o !== c);
        continue;
      }

      const gy = this.collision.terrainAt(s.x, s.z);
      const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
      const rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
      const slopeF = (this.collision.terrainAt(s.x + fx * WHEEL_Z, s.z + fz * WHEEL_Z) -
        this.collision.terrainAt(s.x - fx * WHEEL_Z, s.z - fz * WHEEL_Z)) / (2 * WHEEL_Z);
      const slopeS = (this.collision.terrainAt(s.x + rx * WHEEL_X, s.z + rz * WHEEL_X) -
        this.collision.terrainAt(s.x - rx * WHEEL_X, s.z - rz * WHEEL_X)) / (2 * WHEEL_X);
      c.gy = gy; c.slopeF = slopeF; c.slopeS = slopeS;

      // Suave inclinação lateral (roll) durante curvas
      let dHeading = s.heading - c.prevHeading;
      while (dHeading > Math.PI) dHeading -= Math.PI * 2;
      while (dHeading < -Math.PI) dHeading += Math.PI * 2;
      c.prevHeading = s.heading;
      const targetRoll = Math.max(-0.075, Math.min(0.075, (dHeading / Math.max(dt, 1e-3)) * 0.045));
      c.turnRoll += (targetRoll - c.turnRoll) * Math.min(1, dt * 8);

      const moved = Math.hypot(s.x - c.px, s.z - c.pz);
      const wheelR = CAR_BODY_WHEEL_R[c.bodyType];
      c.spin += moved / wheelR;
      s.blockedT = moved > 1e-4 ? 0 : s.blockedT + dt;
      c.px = s.x; c.pz = s.z;

      const bob = moved > 0.002 ? Math.sin(t * 14 + c.variant) * 0.012 : 0;
      c.group.position.set(s.x, gy + bob, s.z);
      c.group.rotation.set(-Math.atan(slopeF), s.heading, Math.atan(slopeS) + c.turnRoll);

      const braking = speedScale < 0.72 || moved < 0.003;
      const blinker = carBlinkerSide(s);
      updateCarVisuals(c.group, c.spin, braking, blinker, t, nightFactor);
    }
  }

  snapshot() {
    return this.cars.map(c => ({
      x: c.state.x, z: c.state.z, heading: c.state.heading,
      speed: c.state.speed, spin: c.spin, variant: c.variant,
      bodyType: c.bodyType, gy: c.gy, slopeF: c.slopeF, slopeS: c.slopeS,
    }));
  }

  bodies(t: number) {
    return this.cars.map((c): RideableVehicle & { brake: () => void } => {
      const s = c.state;
      const halfL = CAR_BODY_LENGTHS[c.bodyType] * 0.5;
      const hOff = c.bodyType === 'bus' ? 2.95 : c.bodyType === 'truck' ? 2.45 : CAR_HEIGHT;
      return {
        id: c.id,
        x: s.x, z: s.z,
        heading: s.heading,
        halfL, halfW: 1.0,
        slopeF: c.slopeF,
        h: this.collision.terrainAt(s.x, s.z) + hOff,
        brake: () => { c.brakeUntil = t + 1.6; },
      };
    });
  }

  targets(t: number) {
    return this.cars.map(c => {
      const hOff = c.bodyType === 'bus' ? 2.95 : c.bodyType === 'truck' ? 2.45 : CAR_HEIGHT;
      return {
        x: c.state.x, y: this.collision.terrainAt(c.state.x, c.state.z) + hOff, z: c.state.z,
        r: c.bodyType === 'bus' ? 3.8 : 2.4, points: 30, label: c.bodyType === 'bus' ? 'ônibus' : 'carro',
        onHit: () => { c.splatUntil = t + 2.5; },
      };
    });
  }

  clear() {
    this.cars.forEach(c => this.group.remove(c.group));
    this.cars = [];
    this.nextCarId = 1;
  }
}
