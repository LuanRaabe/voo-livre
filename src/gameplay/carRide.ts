// Controle de carona no teto de carros e ônibus (Fase 3 + Fase 4 OBB compartilhado).
// Mantém o pássaro ancorado ao referencial local do veículo (offset + yaw +
// inclinação de rampa) e verifica limites na caixa rotacionada (OBB).
import { isLocalInsideOBB, rotate2D, worldOffsetToLocalOBB, wrapAngle } from './obb2d';

export interface RideableVehicle {
  id: number;
  x: number;
  z: number;
  h: number;
  heading: number;
  halfL: number;
  halfW: number;
  slopeF: number;
}

export interface RiderState {
  x: number;
  y: number;
  z: number;
  heading: number;
}

export class CarRideController {
  private carId: number | null = null;
  private lastX = 0;
  private lastZ = 0;
  private lastHeading = 0;

  get activeCarId(): number | null {
    return this.carId;
  }

  attach(body: RideableVehicle): void {
    this.carId = body.id;
    this.lastX = body.x;
    this.lastZ = body.z;
    this.lastHeading = body.heading;
  }

  reset(): void {
    this.carId = null;
    this.lastX = 0;
    this.lastZ = 0;
    this.lastHeading = 0;
  }

  /**
   * Atualiza posição, altura e heading do jogador enquanto está de carona.
   * Retorna `true` se continua sobre o veículo; `false` se desacoplou.
   */
  update(rider: RiderState, bodies: RideableVehicle[], standHeight: number): boolean {
    if (this.carId === null) return false;
    const rc = bodies.find(b => b.id === this.carId);
    if (!rc) {
      this.reset();
      return false;
    }

    const dYaw = wrapAngle(rc.heading - this.lastHeading);
    const rotated = rotate2D(rider.x - this.lastX, rider.z - this.lastZ, dYaw);
    const local = worldOffsetToLocalOBB(rotated.x, rotated.z, rc.heading);

    if (!isLocalInsideOBB(local.x, local.z, rc.halfW, rc.halfL, 0.45)) {
      this.reset();
      return false;
    }

    rider.x = rc.x + rotated.x;
    rider.z = rc.z + rotated.z;
    rider.heading += dYaw;
    rider.y = rc.h + standHeight - local.z * rc.slopeF;
    this.lastX = rc.x;
    this.lastZ = rc.z;
    this.lastHeading = rc.heading;
    return true;
  }
}
