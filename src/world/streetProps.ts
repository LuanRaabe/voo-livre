const streetSignMatCache = new Map<string, any>();
// Props urbanos procedurais no padrão procedural:
// - Semáforos animados (verde -> amarelo -> vermelho)
// - Placas de PARE / trânsito
// - Faixas de pedestre (zebras) nos cruzamentos
// - Rotatória estilizada com meio-fio e ilha verde
import type { WorldQuery } from './worldQuery';
import { CHUNK_SIZE } from '../config';
import type { CellChar } from './cityTypes';
import type { GameSystem } from '../core/gameSystem';
import { chunkKeyAtWorld } from './chunkKey';

function createTrafficLightMesh() {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.35 });
  const boxMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0x450a0a, emissive: 0xef4444, emissiveIntensity: 0 });
  const yelMat = new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const grnMat = new THREE.MeshStandardMaterial({ color: 0x052e16, emissive: 0x22c55e, emissiveIntensity: 0 });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.6, 8), poleMat);
  pole.position.y = 2.3;
  pole.castShadow = true;
  g.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.10, 0.10), poleMat);
  arm.position.set(0.7, 4.35, 0);
  g.add(arm);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.12, 0.34), boxMat);
  housing.position.set(1.25, 3.85, 0);
  housing.castShadow = true;
  g.add(housing);

  const mkLamp = (y: number, mat: any) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(1.25, y, 0.17);
    g.add(m);
  };
  mkLamp(4.17, redMat);
  mkLamp(3.85, yelMat);
  mkLamp(3.53, grnMat);

  g.userData = { redMat, yelMat, grnMat };
  return g;
}

function createStopSignMesh() {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.4 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.75, 8), poleMat);
  pole.position.y = 1.375;
  pole.castShadow = true;
  g.add(pole);

  const oct = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 8), redMat);
  oct.rotation.x = Math.PI / 2;
  oct.rotation.z = Math.PI / 8;
  oct.position.set(0, 2.65, 0.03);
  oct.castShadow = true;
  g.add(oct);

  const border = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 8), whiteMat);
  border.rotation.x = Math.PI / 2;
  border.rotation.z = Math.PI / 8;
  border.position.set(0, 2.65, 0.032);
  g.add(border);

  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.07, 8), redMat);
  inner.rotation.x = Math.PI / 2;
  inner.rotation.z = Math.PI / 8;
  inner.position.set(0, 2.65, 0.034);
  g.add(inner);

  return g;
}


const STREET_NAMES = [
  'Av. Beira-Mar', 'Rua das Flores', 'Av. Central', 'Rua do Sol',
  'Rua da Praia', 'Av. das Palmeiras', 'Rua São José', 'Rua do Porto',
  'Av. Brasil', 'Rua do Vento', 'Rua das Árvores', 'Av. Horizonte',
];

function createStreetNameSign(name: string) {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65, metalness: 0.35 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 3.05, 8), poleMat);
  pole.position.y = 1.525;
  pole.castShadow = true;
  g.add(pole);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 248, 56);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 128, 33);
  }
  let plateMat = streetSignMatCache.get(name);
  if (!plateMat) {
    const tex = new THREE.CanvasTexture(canvas);
    plateMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    plateMat.userData.shared = true;
    streetSignMatCache.set(name, plateMat);
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.36, 0.05), plateMat);
  plate.position.set(0.62, 2.86, 0);
  plate.castShadow = true;
  g.add(plate);
  return g;
}

function createCrosswalkMesh(width = 7.6) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  const count = 6;
  const step = width / count;
  for (let i = 0; i < count; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(step * 0.54, 2.6), mat);
    stripe.rotation.x = -Math.PI / 2;
    stripe.position.set(-width * 0.5 + step * (i + 0.5), 0.03, 0);
    g.add(stripe);
  }
  return g;
}

function createRoundaboutIsland(radius = 3.2) {
  const g = new THREE.Group();
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 });
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.92 });
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.88 });

  const curb = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.15, 0.28, 24), curbMat);
  curb.position.y = 0.14;
  curb.receiveShadow = true;
  g.add(curb);

  const grass = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.3, radius - 0.3, 0.32, 24), grassMat);
  grass.position.y = 0.16;
  grass.receiveShadow = true;
  g.add(grass);

  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(radius * 0.42, 1), bushMat);
  bush.position.y = 0.72;
  bush.scale.set(1, 0.75, 1);
  bush.castShadow = true;
  g.add(bush);
  return g;
}

export interface StreetPropsUpdateContext {
  simTime: number;
  x: number;
  z: number;
  activeChunkKeys: ReadonlySet<string>;
}

export class StreetPropsManager implements GameSystem<StreetPropsUpdateContext> {
  group = new THREE.Group();
  private lights: { mesh: any; phase: number; x: number; z: number; cellSize: number; chunkKey: string }[] = [];
  private chunkGroups = new Map<string, { group: any; cx: number; cz: number }>();
  private builtKeys = new Map<string, string>();
  private activeChunkKeys: ReadonlySet<string> = new Set();
  private lastScanX = 1e9;
  private lastScanZ = 1e9;

  constructor(private collision: WorldQuery) {
    this.group.name = 'street-props';
  }

  clear(): void {
    for (const child of [...this.group.children]) {
      this.disposeTree(child);
      this.group.remove(child);
    }
    this.lights = [];
    this.chunkGroups.clear();
    this.builtKeys.clear();
    this.activeChunkKeys = new Set();
    this.lastScanX = 1e9;
    this.lastScanZ = 1e9;
  }

  reset(): void {
    this.clear();
  }

  dispose(): void {
    this.clear();
  }

  private disposeTree(root: any): void {
    const visit = (node: any) => {
      if (node.geometry && !node.geometry.userData?.shared) node.geometry.dispose?.();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (material && !material.userData?.shared) {
          material.map?.dispose?.();
          material.dispose?.();
        }
      }
      for (const child of node.children ?? []) visit(child);
    };
    visit(root);
  }

  private retainActiveChunks(active: ReadonlySet<string>): void {
    this.activeChunkKeys = active;
    for (const [key, entry] of this.chunkGroups) {
      if (active.has(key)) continue;
      this.disposeTree(entry.group);
      this.group.remove(entry.group);
      this.chunkGroups.delete(key);
      this.lights = this.lights.filter(light => light.chunkKey !== key);
      for (const [cellKey, chunkKey] of this.builtKeys)
        if (chunkKey === key) this.builtKeys.delete(cellKey);
    }
  }

  private getChunkGroup(wx: number, wz: number): { key: string; group: any } {
    const key = chunkKeyAtWorld(wx, wz);
    const [cx, cz] = key.split(',').map(Number);
    let entry = this.chunkGroups.get(key);
    if (!entry) {
      const group = new THREE.Group();
      group.name = `street-props-chunk-${key}`;
      this.group.add(group);
      entry = { group, cx, cz };
      this.chunkGroups.set(key, entry);
    }
    return { key, group: entry.group };
  }

  // Varre o entorno do jogador em passos de 12m para colocar semáforos,
  // placas PARE e faixas de pedestre nos cruzamentos reais da cidade.
  private scanAround(px: number, pz: number) {
    if (Math.hypot(px - this.lastScanX, pz - this.lastScanZ) < 28) return;
    this.lastScanX = px;
    this.lastScanZ = pz;

    const c = this.collision;
    const cellSize = c.cellSize; // grade real: V=pista, X=faixa, A=areia, M=mar
    const step = 3; // amostra a cada 12 m (3 células)
    const gx0 = Math.floor((px - 96) / cellSize);
    const gx1 = Math.floor((px + 96) / cellSize);
    const gz0 = Math.floor((pz - 96) / cellSize);
    const gz1 = Math.floor((pz + 96) / cellSize);

    let added = 0;
    for (let gx = gx0; gx <= gx1 && added < 24; gx += step) {
      for (let gz = gz0; gz <= gz1 && added < 24; gz += step) {
        const key = `${gx},${gz}`;
        if (this.builtKeys.has(key)) continue;
        const wx = (gx + 0.5) * cellSize;
        const wz = (gz + 0.5) * cellSize;
        const chunkKey = chunkKeyAtWorld(wx, wz);
        if (!this.activeChunkKeys.has(chunkKey)) continue;
        const cell = c.cellAt(wx, wz);
        // Só pista real ('V'); nunca areia ('A'), mar ('M'), calçada ('S') ou prédio ('C')
        if (cell !== 'V') continue;

        const rN = c.cellAt?.(wx, wz - cellSize * 2);
        const rS = c.cellAt?.(wx, wz + cellSize * 2);
        const rE = c.cellAt?.(wx + cellSize * 2, wz);
        const rW = c.cellAt?.(wx - cellSize * 2, wz);
        const isRoad = (v: CellChar) => v === 'V' || v === 'X';
        const isIntersection = (isRoad(rN) || isRoad(rS)) && (isRoad(rE) || isRoad(rW));
        if (!isIntersection) continue;

        this.builtKeys.set(key, chunkKey);
        const gy = this.collision.terrainAt(wx, wz);
        const { group: cg } = this.getChunkGroup(wx, wz);

        // Semáforo em cruzamentos mais largos (Avenida) e placa PARE nos locais
        const hash = Math.abs((gx * 73856093) ^ (gz * 19349663));
        if ((isRoad(rN) && isRoad(rS) && isRoad(rE) && isRoad(rW)) || hash % 3 === 0) {
          const tl = createTrafficLightMesh();
          tl.position.set(wx + cellSize * 0.42, gy, wz + cellSize * 0.42);
          cg.add(tl);
          this.lights.push({ mesh: tl, phase: (hash % 12), x: wx, z: wz, cellSize, chunkKey });
        } else {
          const st = createStopSignMesh();
          st.position.set(wx - cellSize * 0.42, gy, wz + cellSize * 0.42);
          cg.add(st);
        }

        // Placa de nome de rua (#4) no canto oposto ao semáforo/PARE
        const nameSign = createStreetNameSign(STREET_NAMES[hash % STREET_NAMES.length]);
        nameSign.position.set(wx + cellSize * 0.42, gy, wz - cellSize * 0.42);
        cg.add(nameSign);

        // Faixa de pedestre flush na entrada norte/leste do cruzamento
        if (isRoad(rN)) {
          const cw = createCrosswalkMesh(Math.min(7.8, cellSize * 0.7));
          cw.position.set(wx, gy + 0.02, wz - cellSize * 0.46);
          cg.add(cw);
        }
        if (isRoad(rE)) {
          const cw = createCrosswalkMesh(Math.min(7.8, cellSize * 0.7));
          cw.rotation.y = Math.PI / 2;
          cw.position.set(wx + cellSize * 0.46, gy + 0.02, wz);
          cg.add(cw);
        }

        // Rotatória estilizada em cruzamentos amplos de avenida (raros, só quando há espaço)
        if (cell === 'V' && isRoad(rN) && isRoad(rS) && isRoad(rE) && isRoad(rW) && hash % 11 === 0) {
          const rb = createRoundaboutIsland(2.8);
          rb.position.set(wx, gy, wz);
          cg.add(rb);
        }
        added++;
      }
    }
  }

  // Freio de semáforo (#1): carros no eixo Z param no vermelho (7..12 s)
  // e carros no eixo X param no verde/amarelo do eixo Z (0..7 s), usando o
  // comprimento real do veículo para parar antes da faixa de pedestre.
  streetNameAt(x: number, z: number): string {
    const cellSize = this.collision.cellSize;
    const gx = Math.floor(x / cellSize);
    const gz = Math.floor(z / cellSize);
    const hash = Math.abs((gx * 73856093) ^ (gz * 19349663));
    return STREET_NAMES[hash % STREET_NAMES.length];
  }

  signalBrakeScale(t: number, x: number, z: number, axis: 'x' | 'z', dir: 1 | -1, len: number): number {
    let scale = 1;
    for (const l of this.lights) {
      const dx = l.x - x, dz = l.z - z;
      const ahead = axis === 'z' ? dz * dir : dx * dir;
      const side = axis === 'z' ? Math.abs(dx) : Math.abs(dz);
      if (side > l.cellSize * 0.55) continue;
      const stopDist = ahead - l.cellSize * 0.55 - len * 0.5;
      if (stopDist < -1.0 || stopDist > 12) continue;
      const cyc = (t + l.phase) % 12;
      const isRed = axis === 'z' ? cyc >= 7.0 : cyc < 7.0;
      if (!isRed) continue;
      if (stopDist <= 0.25) return 0;
      scale = Math.min(scale, stopDist / 12);
    }
    return Math.max(0, scale);
  }

  update(_dt: number, context: StreetPropsUpdateContext): void {
    const { simTime: t, x: px, z: pz, activeChunkKeys } = context;
    this.retainActiveChunks(activeChunkKeys);
    this.scanAround(px, pz);
    // Visibilidade por chunk alinhada a CHUNK_SIZE (128 m)
    const maxChunkDist = CHUNK_SIZE * 2.2;
    for (const entry of this.chunkGroups.values()) {
      const cx = (entry.cx + 0.5) * CHUNK_SIZE;
      const cz = (entry.cz + 0.5) * CHUNK_SIZE;
      entry.group.visible = Math.hypot(px - cx, pz - cz) <= maxChunkDist;
    }
    // Ciclo realista de 12 s: verde (0..5.5s), amarelo (5.5..7s), vermelho (7..12s)
    // Só atualiza emissive dos semáforos próximos do jogador.
    for (const l of this.lights) {
      if (Math.hypot(px - l.x, pz - l.z) > 160) continue;
      const cyc = (t + l.phase) % 12;
      const u = l.mesh.userData;
      u.grnMat.emissiveIntensity = cyc < 5.5 ? 2.4 : 0;
      u.yelMat.emissiveIntensity = cyc >= 5.5 && cyc < 7.0 ? 2.4 : 0;
      u.redMat.emissiveIntensity = cyc >= 7.0 ? 2.6 : 0;
    }
  }
}
