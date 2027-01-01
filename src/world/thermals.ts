// Térmicas visíveis (#22): correntes ascendentes de ar quente que se formam
// sobre superfícies secas aquecidas pelo sol (asfalto, telhados, areia e praças).
// Nunca aparecem sobre o mar. Visual sutil com anéis translúcidos finos e
// partículas/folhas subindo em espiral com leve deriva do vento.
import type { WorldQuery } from './worldQuery';
import type { CellChar } from './cityTypes';
import { CHUNK_SIZE, chunksPerSide } from '../config';
import type { GameSystem } from '../core/gameSystem';

interface Thermal {
  x: number;
  z: number;
  baseY: number;
  height: number;
  radius: number;
  strength: number;
  phase: number;
  chunkKey: string;
  group: any;
  rings: any[];
  particles: any[];
}

export interface ThermalUpdateContext {
  simTime: number;
  x: number;
  y: number;
  z: number;
  activeChunkKeys: ReadonlySet<string>;
}

export class ThermalSystem implements GameSystem<ThermalUpdateContext, number> {
  group = new THREE.Group();
  private thermals: Thermal[] = [];
  private builtKeys = new Set<string>();

  private ringGeo = new THREE.RingGeometry(0.62, 0.67, 28);
  private leafGeo = new THREE.PlaneGeometry(0.55, 0.3);
  private ringMat = new THREE.MeshBasicMaterial({
    color: 0xfffbeb, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false,
  });
  private leafMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7, transparent: true, opacity: 0.62, side: THREE.DoubleSide,
  });
  private warmLeafMat = new THREE.MeshBasicMaterial({
    color: 0xbef264, transparent: true, opacity: 0.58, side: THREE.DoubleSide,
  });

  constructor(private collision: WorldQuery) {
    this.group.name = 'thermals-system';
  }

  clear(): void {
    for (const thermal of this.thermals) this.group.remove(thermal.group);
    this.thermals = [];
    this.builtKeys.clear();
  }

  reset(): void {
    this.clear();
  }

  dispose(): void {
    this.clear();
    this.ringGeo.dispose();
    this.leafGeo.dispose();
    this.ringMat.dispose();
    this.leafMat.dispose();
    this.warmLeafMat.dispose();
  }

  private surfaceStrength(cell: CellChar): number {
    // Superfícies escuras/secas geram correntes mais fortes
    if (cell === 'V') return 1.15; // asfalto quente
    if (cell === 'A') return 1.00; // areia da praia
    // Evita 'C' (construções) para os anéis nunca nascerem dentro de prédios
    if (cell === 'E' || cell === 'S') return 0.9; // calçada/praça
    if (cell === 'P') return 0.72; // parque
    return 0; // mar ('M'), píer ('I') ou indefinido não geram térmica
  }

  private spawnThermal(x: number, z: number, phase: number, strength: number, chunkKey: string) {
    const baseY = this.collision.terrainAt(x, z) + 2;
    const height = 56;
    const radius = 9.0 + strength * 1.5;
    const g = new THREE.Group();
    g.position.set(x, baseY, z);

    const rings: any[] = [];
    for (let i = 0; i < 4; i++) {
      const r = new THREE.Mesh(this.ringGeo, this.ringMat);
      r.rotation.x = -Math.PI / 2;
      g.add(r);
      rings.push(r);
    }

    const particles: any[] = [];
    for (let i = 0; i < 7; i++) {
      const p = new THREE.Mesh(this.leafGeo, i % 2 === 0 ? this.leafMat : this.warmLeafMat);
      g.add(p);
      particles.push(p);
    }

    this.group.add(g);
    this.thermals.push({ x, z, baseY, height, radius, strength, phase, chunkKey, group: g, rings, particles });
  }

  private pruneInactive(activeChunkKeys: ReadonlySet<string>) {
    for (let i = this.thermals.length - 1; i >= 0; i--) {
      const th = this.thermals[i];
      if (!activeChunkKeys.has(th.chunkKey)) {
        this.group.remove(th.group);
        this.thermals.splice(i, 1);
      }
    }
    for (const key of this.builtKeys)
      if (!activeChunkKeys.has(key)) this.builtKeys.delete(key);
  }

  private scanActiveChunks(activeChunkKeys: ReadonlySet<string>) {
    const STEP = CHUNK_SIZE;
    const half = chunksPerSide() / 2;
    const cellAt = (x: number, z: number): CellChar => this.collision.cellAt(x, z);
    for (const key of activeChunkKeys) {
      if (this.builtKeys.has(key)) continue;
      this.builtKeys.add(key);
      const [cx, cz] = key.split(',').map(Number);
      const gx = cx - half, gz = cz - half;
      const h = Math.abs((gx * 73856093) ^ (gz * 19349663));
      if (h % 3 !== 0) continue; // ~33% dos chunks ativos

      const wx = (gx + 0.5) * STEP + ((h % 41) - 20) * 1.8;
      const wz = (gz + 0.5) * STEP + (((h >> 5) % 41) - 20) * 1.8;
      const strength = this.surfaceStrength(cellAt(wx, wz));
      if (strength <= 0) continue; // nunca sobre o mar/água

      this.spawnThermal(wx, wz, (h % 100) * 0.1, strength, key);
    }
  }

  // Atualiza animação e retorna a força de sustentação vertical (m/s)
  // caso o jogador esteja voando dentro de uma térmica.
  update(_dt: number, context: ThermalUpdateContext): number {
    const { simTime: t, x: px, y: py, z: pz, activeChunkKeys } = context;
    this.pruneInactive(activeChunkKeys);
    this.scanActiveChunks(activeChunkKeys);
    let lift = 0;

    for (const th of this.thermals) {
      const dist = Math.hypot(px - th.x, pz - th.z);
      const visible = dist < 260;
      th.group.visible = visible;
      if (!visible) continue;

      for (let i = 0; i < th.rings.length; i++) {
        const u = (t * 0.2 + i / th.rings.length + th.phase) % 1;
        const r = th.rings[i];
        const driftX = u * 1.6;
        const driftZ = -u * 0.8;
        r.position.set(driftX, u * th.height, driftZ);
        const s = th.radius * (0.68 + Math.sin(u * Math.PI) * 0.36);
        r.scale.set(s, s, 1);
      }
      for (let i = 0; i < th.particles.length; i++) {
        const u = (t * 0.24 + i / th.particles.length + th.phase * 0.5) % 1;
        const ang = u * Math.PI * 5 + i * 0.9;
        const rad = th.radius * (0.42 + Math.sin(u * Math.PI) * 0.34);
        const p = th.particles[i];
        p.position.set(Math.cos(ang) * rad + u * 1.6, u * th.height, Math.sin(ang) * rad - u * 0.8);
        p.rotation.set(t * 1.8 + i, ang, Math.sin(t + i) * 0.5);
      }

      if (dist < th.radius && py > th.baseY && py < th.baseY + th.height + 6) {
        const centerBonus = 1 - dist / th.radius;
        lift = Math.max(lift, (3.6 + centerBonus * 4.4) * th.strength);
      }
    }
    return lift;
  }
}
