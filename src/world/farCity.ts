// Cidade distante em silhueta cinza (build 43): além do raio de chunks
// 3D, o resto do mapa vira massa cinza (prédios em caixa + placa de
// chão achatada) dentro da névoa. O "recorte" do streaming some e a
// troca pro 3D acontece longe, sem o mapa terminar no ar.
// Tudo sai dos dados da cidade (manifest + chunks): nada é sorteado
// em tempo de jogo e o custo é 1 malha instanciada + 1 plano.
import { CONFIG, WORLD_SIZE } from '../config';
import type { ChunkData, CityManifest } from './cityTypes';

// Cores do chão distante (sem textura de célula, só a mancha do tipo de
// quadra): cinzas neutros, sem verde de grama nem areia berrante, pra
// fora do raio 3D ler como massa cinza dentro da névoa (build 44).
export const FAR_GROUND_COLORS: Record<string, string> = {
  C: '#8f979d', V: '#878e94', S: '#9aa0a5', X: '#a3a8ac',
  P: '#929896', A: '#a09e99', I: '#97928d', M: '#8a949b', E: '#9b9893',
};

// Cinza da silhueta: cor da névoa puxada um pouco pro cinza escuro,
// pra ler como contorno na névoa e sumir de forma contínua com a
// distância (o material usa fog, como o resto da cena).
export function silhouetteColor(fogHex: string): string {
  const hex = /^#?[0-9a-fA-F]{6}$/.test(fogHex || '') ? fogHex.replace('#', '') : 'bfe6f7';
  const c = parseInt(hex, 16);
  const fr = (c >> 16) & 255, fg = (c >> 8) & 255, fb = c & 255;
  const tr = 0x3a, tg = 0x42, tb = 0x4a;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * 0.7);
  const to2 = (v: number) => v.toString(16).padStart(2, '0');
  return '#' + to2(mix(fr, tr)) + to2(mix(fg, tg)) + to2(mix(fb, tb));
}

export interface FarBox { x: number; z: number; w: number; d: number; h: number; }

// Caixas de silhueta de um chunk: mesma pegada e altura do prédio real
// (mesmo recuo de 1,2 m da footprint do chunkBuilder), em coordenadas
// de mundo (cidade centrada na origem).
export function farBoxes(chunk: ChunkData): FarBox[] {
  const CS = CONFIG.cellSize, N = CONFIG.cityCells, CH = CONFIG.chunkCells;
  const ox = (chunk.chunk[0] * CH - N / 2) * CS;
  const oz = (chunk.chunk[1] * CH - N / 2) * CS;
  const out: FarBox[] = [];
  for (const b of chunk.buildings) {
    out.push({
      x: ox + (b.x + b.w / 2) * CS,
      z: oz + (b.z + b.d / 2) * CS,
      w: Math.max(1, b.w * CS - 2.4),
      d: Math.max(1, b.d * CS - 2.4),
      h: Math.max(1, b.h),
    });
  }
  return out;
}

export class FarCity {
  private group: any = null;
  private mesh: any = null;
  private boxes = new Map<string, FarBox[]>();
  private range = new Map<string, number>();
  private built = new Set<string>();
  private fogHex = '#bfe6f7';
  private count = 0;

  constructor(private scene: any) {}

  get boxCount() { return this.count; }
  get builtChunks() { return this.built.size; }

  // Chão distante (a partir do grid do manifest) + estado limpo. Pode
  // ser chamado antes dos chunks chegarem: a silhueta dos prédios entra
  // depois em setChunks().
  setManifest(manifest: CityManifest): void {
    this.dispose();
    this.fogHex = manifest.fog;
    const N = manifest.size;
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d')!;
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      g.fillStyle = FAR_GROUND_COLORS[manifest.cells[z * N + x]] || '#90979c';
      g.fillRect(x, z, 1, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE),
      new THREE.MeshBasicMaterial({ map: tex, fog: true }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, -0.08, 0);
    plane.name = 'chao-distante';
    this.group = new THREE.Group();
    this.group.name = 'cidade-distante';
    this.group.add(plane);
    this.scene.add(this.group);
  }

  // Monta a malha única de caixas cinza com todos os prédios da cidade.
  // Chunk já construído em 3D nasce com as caixas escondidas.
  setChunks(chunks: ChunkData[]): void {
    if (!this.group) return;
    this.clearSilhouette();
    const boxes = new Map<string, FarBox[]>();
    const range = new Map<string, number>();
    let total = 0;
    for (const ch of chunks) {
      const list = farBoxes(ch);
      if (!list.length) continue;
      const key = ch.chunk[0] + ',' + ch.chunk[1];
      boxes.set(key, list); range.set(key, total);
      total += list.length;
    }
    this.boxes = boxes; this.range = range; this.count = total;
    if (!total) return;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(silhouetteColor(this.fogHex)), fog: true });
    const mesh = new THREE.InstancedMesh(geo, mat, total);
    mesh.name = 'cidade-silhueta';
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    const d = new THREE.Object3D();
    for (const key of boxes.keys()) {
      this.writeChunk(mesh, key, this.built.has(key), d);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.mesh = mesh;
    this.group.add(mesh);
  }

  // O 3D do chunk entrou na cena (true) ou saiu do raio (false):
  // esconde/restaura as caixas cinza do chunk correspondente.
  setChunkBuilt(cx: number, cz: number, built: boolean): void {
    const key = cx + ',' + cz;
    if (built === this.built.has(key)) return;
    if (built) this.built.add(key); else this.built.delete(key);
    if (!this.mesh || !this.range.has(key)) return;
    this.writeChunk(this.mesh, key, built, new THREE.Object3D());
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private writeChunk(mesh: any, key: string, built: boolean, d: any): void {
    const list = this.boxes.get(key); const start = this.range.get(key);
    if (!list || start === undefined) return;
    let i = start;
    for (const b of list) {
      if (built) {
        d.position.set(0, 0, 0); d.scale.set(0, 0, 0);
      } else {
        d.position.set(b.x, 0, b.z); d.scale.set(b.w, b.h, b.d);
      }
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      mesh.setMatrixAt(i++, d.matrix);
    }
  }

  private clearSilhouette(): void {
    if (this.mesh) {
      if (this.group) this.group.remove(this.mesh);
      if (this.mesh.geometry) this.mesh.geometry.dispose();
      if (this.mesh.material) this.mesh.material.dispose();
      this.mesh = null;
    }
    this.boxes.clear(); this.range.clear(); this.count = 0;
  }

  dispose(): void {
    this.clearSilhouette();
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
      this.group = null;
    }
    this.built.clear();
  }
}
