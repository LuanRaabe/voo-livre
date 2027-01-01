// Missão de entrega Ponto A -> Ponto B (#35):
// Colunas de luz e anéis pulsantes visíveis de longe no mundo 3D,
// além de coordenadas expostas para o minimapa/mapa completo.
import type { WorldQuery } from '../world/worldQuery';
import type { CellChar } from '../world/cityTypes';

export type DeliveryPhase = 'pickup' | 'dropoff';

export interface DeliveryPoint {
  x: number;
  y: number;
  z: number;
}

export class DeliveryMission {
  group = new THREE.Group();
  phase: DeliveryPhase = 'pickup';
  pointA: DeliveryPoint = { x: 0, y: 0, z: 0 };
  pointB: DeliveryPoint = { x: 0, y: 0, z: 0 };
  completedCount = 0;

  private beaconGroup: any;
  private beamMat: any;
  private ringMesh: any;
  private envelopeMesh: any;
  private active = false;

  constructor(private collision: WorldQuery) {
    this.group.name = 'delivery-mission';
    this.beaconGroup = new THREE.Group();

    // Coluna vertical translúcida para leitura à distância
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.2, 68, 12, 1, true), this.beamMat);
    beam.position.y = 34;
    this.beaconGroup.add(beam);

    // Anel pulsante na base
    this.ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.6, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    this.ringMesh.rotation.x = -Math.PI / 2;
    this.ringMesh.position.y = 0.25;
    this.beaconGroup.add(this.ringMesh);

    // Envelope flutuante estilizado
    const env = new THREE.Group();
    const paper = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 1.15, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfacc15, emissiveIntensity: 0.45, roughness: 0.4 }),
    );
    env.add(paper);
    const seal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.26, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }),
    );
    seal.rotation.x = Math.PI / 2;
    env.add(seal);
    env.position.y = 2.8;
    this.envelopeMesh = env;
    this.beaconGroup.add(env);

    this.group.add(this.beaconGroup);
  }

  private isSafeLand(cell: CellChar): boolean {
    return cell === 'S' || cell === 'P' || cell === 'E' || cell === 'A' || cell === 'I';
  }

  private pickPointNear(cx: number, cz: number, minR: number, maxR: number): DeliveryPoint {
    const cellAt = (x: number, z: number): CellChar => this.collision.cellAt(x, z);
    // 1) Tenta 64 posições aleatórias em áreas seguras e secas (calçada, praça, especial, areia, píer)
    for (let i = 0; i < 64; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = minR + Math.random() * (maxR - minR);
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (!this.isSafeLand(cellAt(x, z))) continue;
      const y = this.collision.terrainAt(x, z);
      return { x, y, z };
    }
    // 2) Fallback em espiral procurando a célula seca mais próxima (nunca mar!)
    for (let r = 16; r <= 320; r += 12) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (this.isSafeLand(cellAt(x, z))) {
          return { x, y: this.collision.terrainAt(x, z), z };
        }
      }
    }
    // 3) Último recurso: posição de origem do jogador
    return { x: cx, y: this.collision.terrainAt(cx, cz), z: cz };
  }

  startNew(px: number, pz: number) {
    this.pointA = this.pickPointNear(px, pz, 55, 130);
    this.pointB = this.pickPointNear(this.pointA.x, this.pointA.z, 110, 210);
    this.phase = 'pickup';
    this.active = true;
    this.syncBeacon();
  }

  private syncBeacon() {
    const target = this.activeTarget();
    this.beaconGroup.visible = this.active;
    this.beaconGroup.position.set(target.x, target.y, target.z);
    const col = this.phase === 'pickup' ? 0xfacc15 : 0x22c55e;
    this.beamMat.color.setHex(col);
    this.ringMesh.material.color.setHex(col);
  }

  activeTarget(): DeliveryPoint {
    return this.phase === 'pickup' ? this.pointA : this.pointB;
  }

  update(t: number, px: number, py: number, pz: number): 'picked' | 'delivered' | null {
    if (!this.active) {
      this.startNew(px, pz);
      return null;
    }
    const target = this.activeTarget();
    this.envelopeMesh.position.y = 2.8 + Math.sin(t * 2.8) * 0.45;
    this.envelopeMesh.rotation.y = t * 1.4;
    const pulse = 1 + Math.sin(t * 4.0) * 0.14;
    this.ringMesh.scale.set(pulse, pulse, 1);

    const distXZ = Math.hypot(px - target.x, pz - target.z);
    const distY = Math.abs(py - target.y);
    if (distXZ < 7.5 && distY < 16) {
      if (this.phase === 'pickup') {
        this.phase = 'dropoff';
        this.syncBeacon();
        return 'picked';
      } else {
        this.completedCount++;
        this.startNew(px, pz);
        return 'delivered';
      }
    }
    return null;
  }

  clear() {
    this.active = false;
    this.beaconGroup.visible = false;
  }
}
