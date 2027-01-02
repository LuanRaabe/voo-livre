// Coordenador de missões livres, corrida aérea, colecionáveis e ninho (Fase 3).
// Encapsula o ciclo de vida (attach/dispose/update) e emite eventos no EventBus
// sem conhecer detalhes de HUD, som ou cena de alto nível.
import type { EventBus } from '../core/eventBus';
import type { GameSystem } from '../core/gameSystem';
import type { Collision } from '../world/collision';
import { DeliveryMission } from './deliveryMission';
import { AirRaceSystem } from './airRace';
import { CollectibleSystem } from './collectibles';
import { NestSite } from '../world/nest';

export interface DeliveryPin {
  x: number;
  z: number;
  label: string;
}

export interface MissionUpdateInput {
  simTime: number;
  x: number;
  y: number;
  z: number;
  landed: boolean;
  isFreeMode: boolean;
  onDeliveryPinChanged: (pin: DeliveryPin) => void;
}

export class MissionCoordinator implements GameSystem<MissionUpdateInput> {
  readonly name = 'missions';
  delivery: DeliveryMission | null = null;
  airRace: AirRaceSystem | null = null;
  collectibles: CollectibleSystem | null = null;
  nestSite: NestSite | null = null;
  deliveryPin: DeliveryPin | null = null;
  private scene: any | null = null;

  constructor(private readonly events: EventBus) {}

  attach(
    scene: any,
    collision: Collision,
    spawnX: number,
    spawnZ: number,
  ): void {
    this.dispose();
    this.scene = scene;
    this.delivery = new DeliveryMission(collision);
    scene.add(this.delivery.group);
    this.airRace = new AirRaceSystem(collision);
    scene.add(this.airRace.group);
    this.collectibles = new CollectibleSystem(collision);
    scene.add(this.collectibles.group);
    this.nestSite = new NestSite(collision, spawnX, spawnZ);
    scene.add(this.nestSite.group);
  }

  dispose(): void {
    const scene = this.scene;
    if (this.delivery) {
      this.delivery.clear();
      scene?.remove(this.delivery.group);
      this.delivery = null;
    }
    if (this.airRace) {
      this.airRace.stop();
      scene?.remove(this.airRace.group);
      this.airRace = null;
    }
    if (this.collectibles) {
      this.collectibles.clear();
      scene?.remove(this.collectibles.group);
      this.collectibles = null;
    }
    if (this.nestSite) {
      scene?.remove(this.nestSite.group);
      this.nestSite = null;
    }
    this.deliveryPin = null;
    this.scene = null;
  }

  reset(): void {
    this.dispose();
  }

  isRaceActive(): boolean {
    return !!this.airRace?.active;
  }

  stopRace(): boolean {
    if (!this.airRace?.active) return false;
    this.airRace.stop();
    return true;
  }

  startRace(x: number, y: number, z: number, heading: number): boolean {
    if (!this.airRace || this.airRace.active) return false;
    this.airRace.start(x, y, z, heading);
    return true;
  }

  update(dt: number, input: MissionUpdateInput): void {
    const { simTime, x, y, z, landed, isFreeMode } = input;
    if (this.delivery && isFreeMode) {
      const dev = this.delivery.update(simTime, x, y, z);
      if (dev === 'picked') {
        this.events.emit('delivery:picked', { x, z });
      } else if (dev === 'delivered') {
        this.events.emit('delivery:completed', {
          count: this.delivery.completedCount,
          points: 50,
        });
      }
      const tgt = this.delivery.activeTarget();
      const lbl = this.delivery.phase === 'pickup' ? 'Carta (A)' : 'Entregar (B)';
      const changed =
        !this.deliveryPin ||
        this.deliveryPin.x !== tgt.x ||
        this.deliveryPin.z !== tgt.z ||
        this.deliveryPin.label !== lbl;
      this.deliveryPin = { x: tgt.x, z: tgt.z, label: lbl };
      if (changed) input.onDeliveryPinChanged(this.deliveryPin);
    } else {
      this.deliveryPin = null;
    }

    if (this.collectibles) {
      const total = this.collectibles.update(simTime, x, y, z);
      if (total !== null) {
        this.events.emit('collectible:picked', { total, points: 35 });
      }
    }

    if (this.nestSite && landed && this.nestSite.checkRest(simTime, x, y, z)) {
      this.events.emit('nest:rested', {});
    }

    if (this.airRace && this.airRace.active) {
      const raceEv = this.airRace.update(dt, simTime, x, y, z);
      if (raceEv?.event === 'ring') {
        this.events.emit('race:ring', {
          ringIdx: this.airRace.playerRingIdx,
          totalRings: 5,
          placement: this.airRace.placement(),
        });
      } else if (raceEv?.event === 'finish') {
        const place = raceEv.place ?? 4;
        const bonus = place === 1 ? 120 : place === 2 ? 70 : place === 3 ? 40 : 20;
        this.events.emit('race:finished', { placement: place, points: bonus });
      }
    }
  }
}
