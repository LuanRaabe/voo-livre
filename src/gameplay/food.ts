// Comidas espalhadas pela cidade (vêm dos chunks JSON).
import type { ChunkData } from '../world/cityTypes';
import { CONFIG } from '../config';
import { mergeParts, vertexMat, Part } from '../world/mergeGeo';
import { assetMesh, assetLoaded } from '../assets/glbAssets';
const CS = CONFIG.cellSize, CH = CONFIG.chunkCells, N = CONFIG.cityCells;
export const FOOD_LABEL: Record<string, string> = {
  pizza: 'pizza', fritas: 'batata frita', fruta: 'fruta', peixe: 'peixe', resto: 'resto de praia', pipoca: 'pipoca',
};
export const FOOD_COLOR: Record<string, number> = {
  pizza: 0xe3b34c, fritas: 0xf0c75e, fruta: 0xc94f42, peixe: 0x8ecae6, resto: 0xe08a4c, pipoca: 0xfff3d6,
};
export function createFoodModel(kind: string): any {
  const g = new THREE.Group();
  // Build 30: pizza e comida de praia (fritas + peixe) são GLBs
  // limpos do pipeline; as outras seguem procedurais.
  const glbName = kind === 'pizza' ? 'pizza'
    : kind === 'fritas' ? 'comida-praia' : null;
  if (glbName && assetLoaded(glbName)) {
    const mesh = assetMesh(glbName);
    mesh.name = 'comida';
    mesh.scale.setScalar(kind === 'pizza' ? 0.95 : 0.82);
    mesh.position.y = kind === 'pizza' ? 0.05 : 0.28;
    g.add(mesh);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.45, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
    ring.name = 'anel';
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.25; g.add(ring);
    g.scale.setScalar(0.95);
    return g;
  }
  const parts: Part[] = [];
  if (kind === 'pizza') {
    parts.push({ geo: new THREE.CylinderGeometry(0.85, 0.85, 0.14, 14), color: 0xf4c95d });
    parts.push({ geo: new THREE.CylinderGeometry(0.7, 0.7, 0.17, 14), color: 0xd64550, p: [0, 0.02, 0] });
    for (let i = 0; i < 5; i++)
      parts.push({ geo: new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8), color: 0xa63a32,
        p: [Math.sin(i * 2.5) * 0.42, 0.04, Math.cos(i * 2.5) * 0.42] });
    for (let i = 0; i < 6; i++) // manjericão
      parts.push({ geo: new THREE.SphereGeometry(0.07, 6, 5), color: 0x4e8f52,
        p: [Math.sin(i * 1.7 + 1) * 0.5, 0.13, Math.cos(i * 1.7 + 1) * 0.5], s: [1, 0.45, 1] });
  } else if (kind === 'peixe') {
    parts.push({ geo: new THREE.SphereGeometry(0.55, 11, 8), color: 0x8ecae6, s: [0.45, 0.5, 1.3] });
    parts.push({ geo: new THREE.ConeGeometry(0.34, 0.6, 4), color: 0x5aa9cf, p: [0, 0, -0.95], r: [-Math.PI / 2, 0, 0], s: [1, 1, 0.4] });
    parts.push({ geo: new THREE.SphereGeometry(0.07, 7, 6), color: 0x14202b, p: [0.16, 0.12, 0.5] });
    parts.push({ geo: new THREE.SphereGeometry(0.07, 7, 6), color: 0x14202b, p: [-0.16, 0.12, 0.5] });
    parts.push({ geo: new THREE.ConeGeometry(0.2, 0.42, 4), color: 0x5aa9cf, // barbatana dorsal
      p: [0, 0.34, -0.1], s: [0.3, 1, 1] });
    for (const side of [-1, 1]) // listras
      parts.push({ geo: new THREE.BoxGeometry(0.04, 0.3, 0.12), color: 0x5aa9cf,
        p: [side * 0.23, 0.02, 0.05], r: [0.3, 0, 0] });
  } else if (kind === 'fruta') {
    parts.push({ geo: new THREE.SphereGeometry(0.5, 11, 9), color: 0xe63946 });
    parts.push({ geo: new THREE.ConeGeometry(0.22, 0.4, 5), color: 0x3e9e5f, p: [0.08, 0.55, 0], r: [0, 0, -0.4] });
    parts.push({ geo: new THREE.CylinderGeometry(0.04, 0.05, 0.3, 5), color: 0x7a5a3d, p: [0, 0.52, 0] });
  } else if (kind === 'fritas') {
    parts.push({ geo: new THREE.BoxGeometry(0.8, 0.7, 0.45), color: 0xc94f42 });
    parts.push({ geo: new THREE.BoxGeometry(0.84, 0.14, 0.49), color: 0xf2ead8, p: [0, 0.3, 0] }); // borda da caixinha
    for (let i = 0; i < 5; i++)
      parts.push({ geo: new THREE.BoxGeometry(0.13, 0.85, 0.13), color: 0xf0c75e,
        p: [-0.28 + i * 0.14, 0.55, 0], r: [0, 0, (i - 2) * 0.12] });
  } else if (kind === 'pipoca') { // baldinho listrado com pipoca transbordando
    parts.push({ geo: new THREE.CylinderGeometry(0.52, 0.38, 0.75, 10), color: 0xf2ead8, p: [0, -0.05, 0] });
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      parts.push({ geo: new THREE.BoxGeometry(0.16, 0.72, 0.06), color: 0xc94f42,
        p: [Math.sin(a) * 0.47, -0.05, Math.cos(a) * 0.47], r: [0, a, 0] });
    }
    for (let i = 0; i < 7; i++)
      parts.push({ geo: new THREE.SphereGeometry(0.21, 7, 6), color: 0xfff3d6,
        p: [Math.sin(i * 2.4) * 0.34, 0.42 + (i % 3) * 0.14, Math.cos(i * 2.4) * 0.34] });
  } else { // resto de praia: coco aberto com canudo
    parts.push({ geo: new THREE.SphereGeometry(0.52, 10, 8), color: 0x5da75f, s: [1, 0.92, 1] });
    parts.push({ geo: new THREE.CylinderGeometry(0.3, 0.3, 0.1, 9), color: 0xf7f3e8, p: [0, 0.44, 0] });
    parts.push({ geo: new THREE.CylinderGeometry(0.045, 0.045, 0.7, 6), color: 0xd95f4b,
      p: [0.16, 0.72, 0], r: [0, 0, -0.35] });
  }
  const mesh = new THREE.Mesh(mergeParts(parts), vertexMat({ flatShading: true, roughness: 0.7 }));
  mesh.name = 'comida';
  mesh.castShadow = true;
  g.add(mesh);
  // Anel de destaque pra enxergar de longe
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.45, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
  ring.name = 'anel';
  ring.rotation.x = -Math.PI / 2; ring.position.y = -0.25; g.add(ring);
  g.scale.setScalar(0.95); // proporcional ao pássaro novo, ainda visível de longe
  return g;
}
// Animação da comida no mundo: flutua e gira devagar (jogo e
// menu de debug usam a mesma conta).
export function foodAnimTransform(t: number, seedX: number, seedZ: number) {
  return { yOff: Math.sin(t * 2.4 + seedX) * 0.22, rotY: t * 0.9 + seedZ };
}
export interface FoodItem { kind: string; x: number; y: number; z: number; mesh: any; eaten: boolean; respawnAt: number; }
export class FoodSystem {
  items: FoodItem[] = [];
  group = new THREE.Group();
  private builtFor = new Set<string>();
  sync(chunks: Map<string, ChunkData>) {
    for (const [key, data] of chunks) {
      if (this.builtFor.has(key)) continue;
      this.builtFor.add(key);
      const ox = (data.chunk[0] * CH - N / 2) * CS, oz = (data.chunk[1] * CH - N / 2) * CS;
      for (const f of data.food) {
        const mesh = createFoodModel(f.kind);
        const x = ox + f.x * CS, z = oz + f.z * CS;
        mesh.position.set(x, f.y + 0.5, z);
        this.group.add(mesh);
        this.items.push({ kind: f.kind, x, y: f.y + 0.5, z, mesh, eaten: false, respawnAt: 0 });
      }
    }
    // Remove comida de chunk que saiu do streaming
    for (const key of [...this.builtFor]) if (!chunks.has(key)) this.builtFor.delete(key);
    this.items = this.items.filter(it => {
      const cx = Math.floor(it.x / (CS * CH) + 6), cz = Math.floor(it.z / (CS * CH) + 6);
      const keep = chunks.has(cx + ',' + cz);
      if (!keep) this.group.remove(it.mesh);
      return keep;
    });
  }
  // Build 32: comida longe não desenha (antes eram ~2 draw calls
  // por item em todos os 25 chunks). O radar continua apontando
  // pra ela; o anel de destaque some um pouco antes do modelo.
  update(t: number, px = 0, pz = 0) {
    for (const it of this.items) {
      if (it.eaten) {
        if (t > it.respawnAt) { it.eaten = false; it.mesh.visible = true; }
        continue;
      }
      const dist = Math.hypot(it.x - px, it.z - pz);
      it.mesh.visible = dist < 175;
      if (!it.mesh.visible) continue;
      const ring = it.mesh.getObjectByName('anel');
      if (ring) ring.visible = dist < 115;
      const tr = foodAnimTransform(t, it.x, it.z);
      it.mesh.position.y = it.y + tr.yOff;
      it.mesh.rotation.y = tr.rotY;
    }
  }
  nearest(x: number, z: number, max: number, count: number): FoodItem[] {
    return this.items.filter(i => !i.eaten)
      .map(i => ({ i, d: Math.hypot(i.x - x, i.z - z) }))
      .filter(o => o.d < max).sort((a, b) => a.d - b.d).slice(0, count).map(o => o.i);
  }
  clear() { this.items.forEach(i => this.group.remove(i.mesh)); this.items = []; this.builtFor.clear(); }
}
