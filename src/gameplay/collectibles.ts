// Coleção de penas raras flutuantes (#27 / #31):
// Espalhadas em telhados, praças e céu baixo ao redor do jogador.
// O total coletado é persistido no localStorage.
import type { Collision } from '../world/collision';

interface FeatherItem {
  x: number;
  y: number;
  z: number;
  mesh: any;
  phase: number;
  collected: boolean;
}

const STORAGE_KEY = 'voo-livre:rare-feathers';
const FEATHER_COLORS = [0x38bdf8, 0xf472b6, 0xfacc15, 0x34d399, 0xa78bfa];

function createFeatherMesh(hex: number) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: hex, emissive: hex, emissiveIntensity: 0.65, roughness: 0.25, side: THREE.DoubleSide,
  });
  const vane = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.55, 6), mat);
  vane.scale.set(0.35, 1, 1);
  g.add(vane);
  const quill = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.06, 1.9, 6),
    new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.5 }),
  );
  quill.position.y = -0.25;
  g.add(quill);
  // Halo sutil ao redor para leitura de longe
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.15, 16),
    new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
  );
  g.add(halo);
  return g;
}

export class CollectibleSystem {
  group = new THREE.Group();
  totalCollected = 0;
  private items: FeatherItem[] = [];
  private builtKeys = new Set<string>();
  private lastScanX = 1e9;
  private lastScanZ = 1e9;

  constructor(private collision: Collision) {
    this.group.name = 'rare-feathers';
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY) || '0');
      if (Number.isFinite(saved) && saved > 0) this.totalCollected = Math.floor(saved);
    } catch { /* ignore */ }
  }

  private save() {
    try { localStorage.setItem(STORAGE_KEY, String(this.totalCollected)); } catch { /* ignore */ }
  }

  clear() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.items = [];
    this.builtKeys.clear();
    this.lastScanX = 1e9;
    this.lastScanZ = 1e9;
  }

  private scanAround(px: number, pz: number) {
    if (Math.hypot(px - this.lastScanX, pz - this.lastScanZ) < 42) return;
    this.lastScanX = px;
    this.lastScanZ = pz;

    const STEP = 78;
    const gx0 = Math.floor((px - 180) / STEP);
    const gx1 = Math.floor((px + 180) / STEP);
    const gz0 = Math.floor((pz - 180) / STEP);
    const gz1 = Math.floor((pz + 180) / STEP);

    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        if (this.builtKeys.has(key)) continue;
        this.builtKeys.add(key);
        const h = Math.abs((gx * 2654435761) ^ (gz * 1597334677));
        if (h % 3 !== 0) continue;
        const x = gx * STEP + ((h % 31) - 15);
        const z = gz * STEP + (((h >> 5) % 31) - 15);
        const gy = this.collision.terrainAt(x, z);
        const y = gy + 12 + (h % 18);
        const mesh = createFeatherMesh(FEATHER_COLORS[h % FEATHER_COLORS.length]);
        mesh.position.set(x, y, z);
        this.group.add(mesh);
        this.items.push({ x, y, z, mesh, phase: (h % 100) * 0.1, collected: false });
      }
    }
  }

  // Retorna o novo total quando uma pena rara é coletada; null caso contrário.
  update(t: number, px: number, py: number, pz: number): number | null {
    this.scanAround(px, pz);
    let collectedNow: number | null = null;

    for (const it of this.items) {
      if (it.collected) continue;
      const distXZ = Math.hypot(px - it.x, pz - it.z);
      it.mesh.visible = distXZ < 220;
      if (!it.mesh.visible) continue;

      it.mesh.position.y = it.y + Math.sin(t * 2.4 + it.phase) * 0.6;
      it.mesh.rotation.y = t * 1.6 + it.phase;

      if (distXZ < 4.5 && Math.abs(py - it.y) < 4.5) {
        it.collected = true;
        it.mesh.visible = false;
        this.totalCollected++;
        this.save();
        collectedNow = this.totalCollected;
      }
    }
    return collectedNow;
  }
}
