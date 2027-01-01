// Comidas espalhadas pela cidade (vêm dos chunks JSON).
import type { ChunkData } from '../world/cityTypes';
import { CONFIG } from '../config';
// Comidas 100% procedurais (Fase 5 — zero GLB).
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
function buildProceduralFoodMesh(kind: string): any {
  const fg = new THREE.Group();
  const mat = (c: number, r = 0.78) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  if (kind === 'pizza') {
    const slice = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.95, 3), mat(0xf4b942));
    slice.rotation.x = Math.PI / 2;
    slice.scale.set(1, 1, 0.14);
    fg.add(slice);
    const crust = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.18), mat(0xc68642));
    crust.position.set(0, 0.02, -0.34);
    fg.add(crust);
    for (const [px, pz] of [[-0.14, -0.05], [0.16, -0.08], [0.02, 0.18]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 8), mat(0xb91c1c, 0.6));
      p.position.set(px, 0.07, pz);
      fg.add(p);
    }
  } else if (kind === 'fritas') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.34), mat(0xdc2626));
    box.position.y = 0.28;
    fg.add(box);
    for (let i = -2; i <= 2; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), mat(0xfacc15));
      f.position.set(i * 0.09, 0.62 + (Math.abs(i) % 2) * 0.06, 0);
      f.rotation.z = i * 0.08;
      fg.add(f);
    }
  } else if (kind === 'peixe') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(0x7dd3fc, 0.35));
    body.scale.set(1.65, 0.65, 0.42);
    body.position.y = 0.24;
    fg.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.36, 4), mat(0x38bdf8, 0.4));
    tail.rotation.z = Math.PI / 2;
    tail.position.set(-0.56, 0.24, 0);
    fg.add(tail);
  } else if (kind === 'fruta') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), mat(0xdc2626, 0.5));
    body.scale.set(1, 0.9, 1);
    body.position.y = 0.32;
    fg.add(body);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.16, 6), mat(0x713f12));
    stem.position.set(0, 0.64, 0);
    fg.add(stem);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, 0.09), mat(0x16a34a));
    leaf.position.set(0.1, 0.64, 0);
    leaf.rotation.z = 0.4;
    fg.add(leaf);
  } else if (kind === 'pipoca') {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.24, 0.62, 10), mat(0xfef3c7));
    cup.position.y = 0.31;
    fg.add(cup);
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.28, 0.18, 10), mat(0xdc2626));
    stripe.position.y = 0.34;
    fg.add(stripe);
    for (const [px, py, pz] of [[0, 0.66, 0], [0.14, 0.62, 0.08], [-0.14, 0.61, -0.06], [0.06, 0.6, -0.14]]) {
      const k = new THREE.Mesh(new THREE.DodecahedronGeometry(0.13, 0), mat(0xfffbeb));
      k.position.set(px, py, pz);
      fg.add(k);
    }
  } else {
    for (const [rx, rz, rs] of [[0, 0, 0.26], [0.24, 0.14, 0.16], [-0.22, -0.12, 0.18]]) {
      const c = new THREE.Mesh(new THREE.DodecahedronGeometry(rs, 0), mat(0xe08a4c));
      c.position.set(rx, rs * 0.85, rz);
      fg.add(c);
    }
  }
  return fg;
}

export function createFoodModel(kind: string): any {
  const g = new THREE.Group();
  const mesh = buildProceduralFoodMesh(kind);
  mesh.name = 'comida';
  mesh.traverse((o: any) => { if (o.isMesh) o.castShadow = false; });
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
