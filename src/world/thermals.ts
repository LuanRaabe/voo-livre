// Térmicas visíveis (#22): correntes ascendentes de ar quente marcadas
// por anéis suaves de folhas/poeira girando em espiral. Quando o pássaro
// (não gato) voa dentro da coluna, ganha altitude e recupera energia leve.
import type { Collision } from './collision';

interface Thermal {
  x: number;
  z: number;
  baseY: number;
  height: number;
  radius: number;
  phase: number;
  group: any;
  rings: any[];
  particles: any[];
}

export class ThermalSystem {
  group = new THREE.Group();
  private thermals: Thermal[] = [];
  private builtKeys = new Set<string>();
  private lastScanX = 1e9;
  private lastScanZ = 1e9;

  private ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false,
  });
  private leafMat = new THREE.MeshBasicMaterial({
    color: 0xd9f99d, transparent: true, opacity: 0.72, side: THREE.DoubleSide,
  });

  constructor(private collision: Collision) {
    this.group.name = 'thermals-system';
  }

  clear() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.thermals = [];
    this.builtKeys.clear();
    this.lastScanX = 1e9;
    this.lastScanZ = 1e9;
  }

  private spawnThermal(x: number, z: number, phase: number) {
    const baseY = this.collision.terrainAt(x, z) + 2;
    const height = 52;
    const radius = 9.5;
    const g = new THREE.Group();
    g.position.set(x, baseY, z);

    const rings: any[] = [];
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(
        new THREE.RingGeometry(radius * 0.58, radius * 0.68, 22),
        this.ringMat,
      );
      r.rotation.x = -Math.PI / 2;
      g.add(r);
      rings.push(r);
    }

    const particles: any[] = [];
    const leafGeo = new THREE.PlaneGeometry(0.75, 0.42);
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Mesh(leafGeo, this.leafMat);
      g.add(p);
      particles.push(p);
    }

    this.group.add(g);
    this.thermals.push({ x, z, baseY, height, radius, phase, group: g, rings, particles });
  }

  private scanAround(px: number, pz: number) {
    if (Math.hypot(px - this.lastScanX, pz - this.lastScanZ) < 40) return;
    this.lastScanX = px;
    this.lastScanZ = pz;

    const STEP = 96;
    const gx0 = Math.floor((px - 180) / STEP);
    const gx1 = Math.floor((px + 180) / STEP);
    const gz0 = Math.floor((pz - 180) / STEP);
    const gz1 = Math.floor((pz + 180) / STEP);

    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        if (this.builtKeys.has(key)) continue;
        this.builtKeys.add(key);
        const h = Math.abs((gx * 73856093) ^ (gz * 19349663));
        if (h % 2 !== 0) continue; // ~50% das células têm térmica
        const ox = ((h % 37) - 18) * 1.4;
        const oz = (((h >> 5) % 37) - 18) * 1.4;
        this.spawnThermal(gx * STEP + ox, gz * STEP + oz, (h % 100) * 0.1);
      }
    }
  }

  // Atualiza animação e retorna a força de sustentação vertical (m/s)
  // caso o jogador esteja voando dentro de uma térmica.
  update(t: number, px: number, py: number, pz: number): number {
    this.scanAround(px, pz);
    let lift = 0;

    for (const th of this.thermals) {
      const dist = Math.hypot(px - th.x, pz - th.z);
      const visible = dist < 240;
      th.group.visible = visible;
      if (!visible) continue;

      for (let i = 0; i < th.rings.length; i++) {
        const u = ((t * 0.24 + i / th.rings.length + th.phase) % 1);
        const r = th.rings[i];
        r.position.y = u * th.height;
        const s = 0.72 + Math.sin(u * Math.PI) * 0.42;
        r.scale.set(s, s, 1);
      }
      for (let i = 0; i < th.particles.length; i++) {
        const u = ((t * 0.28 + i / th.particles.length + th.phase * 0.5) % 1);
        const ang = u * Math.PI * 5 + i * 0.9;
        const rad = th.radius * (0.45 + Math.sin(u * Math.PI) * 0.35);
        const p = th.particles[i];
        p.position.set(Math.cos(ang) * rad, u * th.height, Math.sin(ang) * rad);
        p.rotation.set(t * 2.2 + i, ang, Math.sin(t + i) * 0.6);
      }

      if (dist < th.radius && py > th.baseY && py < th.baseY + th.height + 6) {
        const centerBonus = 1 - dist / th.radius;
        lift = Math.max(lift, 3.8 + centerBonus * 4.2);
      }
    }
    return lift;
  }
}
