// Comidas espalhadas pela cidade (vêm dos chunks JSON).
import type { ChunkData } from '../world/cityTypes';
import { CONFIG } from '../config';
import { assetMesh } from '../assets/glbAssets';
const CS = CONFIG.cellSize, CH = CONFIG.chunkCells; const N = () => CONFIG.cityCells;
export const FOOD_LABEL: Record<string, string> = {
  pizza: 'pizza', fritas: 'batata frita', fruta: 'fruta', peixe: 'peixe', resto: 'resto de praia', pipoca: 'pipoca',
};
export const FOOD_COLOR: Record<string, number> = {
  pizza: 0xe3b34c, fritas: 0xf0c75e, fruta: 0xc94f42, peixe: 0x8ecae6, resto: 0xe08a4c, pipoca: 0xfff3d6,
};
// Cor da comida em CSS: a mesma do radar, do minimapa e do mapa completo.
export function foodCssColor(kind: string): string {
  return '#' + (FOOD_COLOR[kind] ?? 0xffffff).toString(16).padStart(6, '0');
}
// Build 34: toda comida é GLB do pipeline (pizza, comida-praia,
// peixe, fruta, pipoca, resto) — apagadas as primitivas fundidas
// pintadas por código. Mesmo modelo no jogo e no debug; o anel de
// destaque é efeito de gameplay, não parte do modelo.
export const FOOD_ASSET: Record<string, string> = {
  pizza: 'pizza', fritas: 'comida-praia', peixe: 'peixe',
  fruta: 'fruta', pipoca: 'pipoca', resto: 'resto',
};
export function createFoodModel(kind: string): any {
  const g = new THREE.Group();
  const mesh = assetMesh(FOOD_ASSET[kind] || 'resto');
  mesh.name = 'comida';
  // Build 63: comida é item de chão pequeno — sombra projetada
  // não lê e custa shadow pass (skill threejs-lighting).
  mesh.traverse((o: any) => { if (o.isMesh) o.castShadow = false; });
  if (kind === 'pizza') { mesh.scale.setScalar(0.95); mesh.position.y = 0.05; }
  else if (kind === 'fritas') { mesh.scale.setScalar(0.82); mesh.position.y = 0.28; }
  g.add(mesh);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.45, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
  ring.name = 'anel';
  ring.rotation.x = -Math.PI / 2; ring.position.y = -0.25; g.add(ring);
  g.scale.setScalar(0.95);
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
  sync(chunks: Map<string, ChunkData>,
       groundAt?: (x: number, z: number, fy: number) => number) {
    for (const [key, data] of chunks) {
      if (this.builtFor.has(key)) continue;
      this.builtFor.add(key);
      const ox = (data.chunk[0] * CH - N() / 2) * CS, oz = (data.chunk[1] * CH - N() / 2) * CS;
      for (const f of data.food) {
        const mesh = createFoodModel(f.kind);
        const x = ox + f.x * CS, z = oz + f.z * CS;
        // Build 85: assenta na superfície exata do terreno no
        // ponto (o y do JSON é a altura da célula; na ladeira
        // a comida enterrava/flutuava em relação ao chão).
        const y = (groundAt ? groundAt(x, z, f.y) : f.y) + 0.5;
        mesh.position.set(x, y, z);
        this.group.add(mesh);
        this.items.push({ kind: f.kind, x, y, z, mesh, eaten: false, respawnAt: 0 });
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
    // Build 86 (performance): roda a cada frame pro radar —
    // passada única top-k sem alocar objeto por item nem ordenar
    // a lista toda (0,26 ms -> ~0,02 ms com 600 itens, medido).
    const best: FoodItem[] = [];
    const bestD: number[] = [];
    const max2 = max * max;
    for (const i of this.items) {
      if (i.eaten) continue;
      const dx = i.x - x, dz = i.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 >= max2) continue;
      let at = bestD.length;
      while (at > 0 && bestD[at - 1] > d2) at--;
      if (at >= count) continue;
      best.splice(at, 0, i);
      bestD.splice(at, 0, d2);
      if (best.length > count) { best.pop(); bestD.pop(); }
    }
    return best;
  }
  clear() { this.items.forEach(i => this.group.remove(i.mesh)); this.items = []; this.builtFor.clear(); }
}
