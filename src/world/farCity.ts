// Cidade distante em silhueta cinza (build 43): além do raio de chunks
// 3D, o resto do mapa vira massa cinza (prédios em caixa + placa de
// chão achatada) dentro da névoa. O "recorte" do streaming some e a
// troca pro 3D acontece longe, sem o mapa terminar no ar.
// Tudo sai dos dados da cidade (manifest + chunks): nada é sorteado
// em tempo de jogo e o custo é 1 malha instanciada + 1 plano.
// Build 45: a silhueta monta incremental, chunk a chunk conforme a
// pré-leitura avança (sem esperar os 144), e esconder/restaurar um
// chunk sobe pra GPU só o trecho de matrizes dele (updateRange).
import { CONFIG } from '../config';
import type { ChunkData, CityManifest } from './cityTypes';
import { paintCellGrid } from './minimap';
import { farGroundHeightAt } from './terrain';
import { seatFloor, BUILDING_BASE_MARGIN, BUILDING_BASE_LIP } from './props';

// Cores do chão distante (sem textura de célula, só a mancha do
// tipo de quadra). Build 44 era cinza neutro pra ler como massa
// na névoa, mas no aparelho a silhueta começa a ~300 m com a
// névoa ainda fina: lia como placa cinza sem cor no meio do
// bairro (build 81, print do Luan). Agora é a cor do solo
// dessaturada — grama esverdeada, areia, asfalto — e a névoa
// continua fechando a distância.
export const FAR_GROUND_COLORS: Record<string, string> = {
  // Build 86: cor do solo com saturação de verdade (a versão
  // dessaturada lia placa cinza a 200-400 m; a névoa dessatura).
  C: '#b3a284', V: '#565d63', S: '#cbbc9e', X: '#5f666d',
  P: '#5da75f', A: '#eed9a4', I: '#9c6b47', M: '#3596bd', E: '#dfae7c',
};

// Cor da caixa distante por tipo de construção (build 81;
// saturação na 86): a massa além do raio 3D ganha a cor REAL
// da fachada (mesma paleta do kit GLB e das construções,
// variante pela palette). A versão dessaturada da build 81
// ainda lia cinza no aparelho (print do Luan): pastel +
// MeshBasic + ACES + névoa apagava o matiz a 200-400 m, que é
// onde a silhueta aparece. Quem dessatura com a distância é
// a névoa, não a cor base.
const FAR_BOX_PALETTES: Record<string, string[]> = {
  casa: ['#f6e3c0', '#dff0e8', '#fdeec9', '#e8f0fa', '#fbe3e8', '#eaf3d8'],
  sobrado: ['#5b9bd5', '#f2c14e', '#f0a6b8', '#7fc9b4', '#f6e3c0', '#b8a6dd'],
  loja: ['#f2c14e', '#f6e3c0', '#dff0e8', '#fbe3e8', '#eaf3d8', '#fdeec9'],
  mercado: ['#e8a33d', '#3f8f83', '#d95f4b', '#2a7ab8', '#f2c14e', '#4e9e57'],
  galpao: ['#7fa8b8', '#c48a4e', '#5b9bd5', '#e87434', '#128291', '#d9a441'],
  fabrica: ['#c96f4a', '#a86a4e', '#d98a5f', '#8a5a3b', '#c4532e', '#b87a52'],
};
// Mesmas fachadas do kit de prédio (tools/assets-pipeline/props.py).
const FAR_PREDIO_PALETTE = ['#eda06f', '#7fc9b4', '#e8c355', '#84aede', '#e97f92', '#ab8fdd'];
export function farBoxColor(type: string, palette: number): string {
  const pal = FAR_BOX_PALETTES[type] || FAR_PREDIO_PALETTE;
  return pal[Math.abs(palette | 0) % pal.length];
}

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

export interface FarBox {
  x: number; y: number; z: number; w: number; d: number; h: number;
  color: string; // cor dessaturada do tipo (build 81)
}

// Caixas de silhueta de um chunk: mesma pegada e altura do prédio real
// (mesmo recuo de 1,2 m da footprint do chunkBuilder), em coordenadas
// de mundo (cidade centrada na origem).
export function farBoxes(chunk: ChunkData, manifest?: CityManifest): FarBox[] {
  const CS = CONFIG.cellSize, N = CONFIG.cityCells, CH = CONFIG.chunkCells;
  const ox = (chunk.chunk[0] * CH - N / 2) * CS;
  const oz = (chunk.chunk[1] * CH - N / 2) * CS;
  const out: FarBox[] = [];
  for (const b of chunk.buildings) {
    const bx = ox + (b.x + b.w / 2) * CS;
    const bz = oz + (b.z + b.d / 2) * CS;
    const w = Math.max(1, b.w * CS - 2.4);
    const d = Math.max(1, b.d * CS - 2.4);
    // Base (build 85): a silhueta assenta igual ao prédio 3D —
    // topo no piso da base + h, caixa descendo até abaixo do
    // chão mais baixo da pegada. Sem isto o bairro em ladeira
    // flutuava morro abaixo e enterrava morro acima de longe.
    const seat = seatFloor(manifest, bx, bz,
      w / 2 + BUILDING_BASE_MARGIN, d / 2 + BUILDING_BASE_MARGIN,
      BUILDING_BASE_LIP);
    const y = seat.hasBase ? seat.bottomY : 0;
    out.push({
      x: bx,
      y,
      z: bz,
      w,
      d,
      h: Math.max(1, seat.floorY + b.h - y),
      color: farBoxColor(b.type, b.palette),
    });
  }
  return out;
}

export class FarCity {
  private static scratchColor: any = null;
  private group: any = null;
  private mesh: any = null;
  private boxes = new Map<string, FarBox[]>();
  private range = new Map<string, number>();
  private built = new Set<string>();
  private fogHex = '#bfe6f7';
  private manifest: CityManifest | null = null;
  private count = 0;
  private capacity = 0;

  constructor(private scene: any) {}

  get boxCount() { return this.count; }
  get builtChunks() { return this.built.size; }

  // Chão distante (a partir do grid do manifest) + estado limpo. Pode
  // ser chamado antes dos chunks chegarem: a silhueta dos prédios entra
  // depois, chunk a chunk, em addChunk().
  setManifest(manifest: CityManifest): void {
    this.dispose();
    this.manifest = manifest;
    this.fogHex = manifest.fog;
    const N = manifest.size;
    const c = document.createElement('canvas');
    // Teto de 1.152 px (build 60): o chão distante é massa cinza
    // dentro da névoa; textura cheia de 2.304 px só gastaria GPU.
    paintCellGrid(c, manifest, FAR_GROUND_COLORS, '#90979c', 1152);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    // Relevo (build 79, corrigido na 81): chão distante seguindo
    // o morro pra silhueta do Parque do Ninho/Farol ler de longe;
    // sem alturas segue plano. A build 79 usava vértice a cada
    // 72 m amostrado no ponto e a corda atravessava o morro —
    // placas triangulares por cima do parque. Agora o vértice é
    // a cada 32 m e a altura é o MÍNIMO do terreno na vizinhança
    // (farGroundHeightAt): o plano distante nunca fica acima do
    // chão de verdade, então some embaixo dos chunks 3D. Build
    // 84: o raio do mínimo é o passo inteiro do vértice — com
    // meio passo a corda cortava o pé do terraço da montanha
    // (riser de 60°) e a placa voltava a aparecer.
    const segs = manifest.heights ? 288 : 1;
    const planeGeo = new THREE.PlaneGeometry(
      N * CONFIG.cellSize, N * CONFIG.cellSize, segs, segs);
    planeGeo.rotateX(-Math.PI / 2);
    if (manifest.heights) {
      const pos = planeGeo.attributes.position;
      const radius = (N * CONFIG.cellSize) / segs;
      for (let i = 0; i < pos.count; i++)
        pos.setY(i, farGroundHeightAt(
          manifest, pos.getX(i), pos.getZ(i), radius));
    }
    const plane = new THREE.Mesh(planeGeo,
      new THREE.MeshBasicMaterial({ map: tex, fog: true }));
    plane.position.set(0, -0.08, 0);
    plane.name = 'chao-distante';
    this.group = new THREE.Group();
    this.group.name = 'cidade-distante';
    this.group.add(plane);
    this.scene.add(this.group);
  }

  // Silhueta de um chunk, assim que o dado dele chega (pré-leitura ou
  // fetch do raio): a massa cinza nasce perto e cresce pra longe, sem
  // esperar o mapa inteiro. Chunk já construído em 3D entra escondido.
  // Repetir o mesmo chunk é no-op (a pré-leitura e o fetch dividem o
  // mesmo cache no streamer, mas a guarda aqui é barata).
  addChunk(chunk: ChunkData): void {
    if (!this.group) return;
    const key = chunk.chunk[0] + ',' + chunk.chunk[1];
    if (this.boxes.has(key)) return;
    const list = farBoxes(chunk, this.manifest ?? undefined);
    this.boxes.set(key, list);
    this.range.set(key, this.count);
    if (!list.length) return;
    this.ensureCapacity(this.count + list.length);
    const start = this.count;
    this.count += list.length;
    this.writeChunk(this.mesh, key, this.built.has(key), new THREE.Object3D());
    this.mesh.count = this.count;
    this.markRange(start, list.length);
  }

  // Remove as caixas dos chunks despejados do cache de
  // pré-leitura (build 60) e compacta o buffer de instâncias:
  // a silhueta acompanha a janela ao redor do jogador, não o
  // caminho percorrido nos 9,2 km. Chunk removido que voltar
  // entra de novo via addChunk (onChunkData dispara na releitura).
  removeChunks(list: [number, number][]): void {
    let removed = false;
    for (const [cx, cz] of list) {
      const key = cx + ',' + cz;
      if (this.boxes.delete(key)) { this.range.delete(key); removed = true; }
    }
    if (!removed || !this.mesh) return;
    // Compactação: reescreve as matrizes dos chunks restantes em
    // sequência (são no máximo os da janela, ~289 chunks) e
    // sobe o buffer inteiro uma vez — despejo acontece ao cruzar
    // fronteira de chunk, não por frame.
    const d = new THREE.Object3D();
    this.count = 0;
    for (const key of this.boxes.keys()) {
      this.range.set(key, this.count);
      this.writeChunk(this.mesh, key, this.built.has(key), d);
      this.count += this.boxes.get(key)!.length;
    }
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  // Monta a silhueta inteira de uma vez (compat: testes e qualquer
  // chamador que já tenha todos os chunks na mão).
  setChunks(chunks: ChunkData[]): void {
    if (!this.group) return;
    this.clearSilhouette();
    for (const ch of chunks) this.addChunk(ch);
  }

  // Buffer de instâncias cresce dobrando (começa em 1024 caixas: a
  // cidade inteira tem ~1,3–1,7 mil), copiando as matrizes já escritas.
  // Recriar a malha só acontece nessas dobras — no máximo 1–2 vezes
  // por cidade — e o upload cheio dela é o buffer novo nascendo.
  private ensureCapacity(needed: number): void {
    if (this.mesh && this.capacity >= needed) return;
    const capacity = Math.max(1024, this.capacity * 2, needed);
    let geo = this.mesh?.geometry;
    let mat = this.mesh?.material;
    if (!geo) {
      geo = new THREE.BoxGeometry(1, 1, 1);
      geo.translate(0, 0.5, 0);
      // Branco: a cor vem por instância (farBoxColor, build 81);
      // a névoa dessatura com a distância como antes.
      mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true });
    }
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.name = 'cidade-silhueta';
    // Sem frustum culling de propósito: são ~1,3–1,7 mil caixas numa
    // malha só (1 draw call, ~20 mil triângulos) e a esfera envolvente
    // é a cidade inteira (1,5 km) — a câmera está dentro dela quase
    // sempre, então o culling nunca dispararia; separar por chunk
    // trocaria 1 draw call por até 144.
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    if (this.mesh) {
      mesh.instanceMatrix.array.set(
        this.mesh.instanceMatrix.array.subarray(0, this.count * 16));
      if (this.mesh.instanceColor) {
        // Nasce o buffer de cor da malha nova copiando o antigo.
        mesh.setColorAt(0, new THREE.Color(0xffffff));
        mesh.instanceColor.array.set(
          this.mesh.instanceColor.array.subarray(0, this.count * 3));
      }
      this.group.remove(this.mesh);
    }
    mesh.count = this.count;
    this.mesh = mesh;
    this.capacity = capacity;
    this.group.add(mesh);
  }

  // Upload parcial: só o trecho de matrizes do chunk que mudou
  // (16 floats por caixa), em vez do buffer inteiro (~100 KB) a cada
  // fronteira de chunk cruzada.
  private markRange(start: number, length: number, withColor = true): void {
    const attr = this.mesh.instanceMatrix;
    if (attr.addUpdateRange) attr.addUpdateRange(start * 16, length * 16);
    attr.needsUpdate = true;
    if (withColor && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  // O 3D do chunk entrou na cena (true) ou saiu do raio (false):
  // esconde/restaura as caixas cinza do chunk correspondente.
  setChunkBuilt(cx: number, cz: number, built: boolean): void {
    const key = cx + ',' + cz;
    if (built === this.built.has(key)) return;
    if (built) this.built.add(key); else this.built.delete(key);
    if (!this.mesh || !this.range.has(key)) return;
    // Build 86 (performance): liga/desliga só reescreve matriz —
    // a cor da caixa não muda e não precisa realocar Color nem
    // reenviar o buffer de cores a cada fronteira de chunk.
    this.writeChunk(this.mesh, key, built, new THREE.Object3D(), false);
    this.markRange(this.range.get(key)!, this.boxes.get(key)!.length, false);
  }

  private writeChunk(mesh: any, key: string, built: boolean, d: any, withColor = true): void {
    const list = this.boxes.get(key); const start = this.range.get(key);
    if (!list || start === undefined) return;
    if (withColor && !FarCity.scratchColor) FarCity.scratchColor = new THREE.Color();
    let i = start;
    for (const b of list) {
      if (built) {
        d.position.set(0, 0, 0); d.scale.set(0, 0, 0);
      } else {
        d.position.set(b.x, b.y, b.z); d.scale.set(b.w, b.h, b.d);
      }
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      if (withColor) {
        const c = FarCity.scratchColor;
        if (c.set) c.set(b.color);
        else {
          const n = parseInt(b.color.slice(1), 16);
          c.r = ((n >> 16) & 255) / 255; c.g = ((n >> 8) & 255) / 255; c.b = (n & 255) / 255;
        }
        mesh.setColorAt(i, c);
      }
      i++;
    }
  }

  private clearSilhouette(): void {
    if (this.mesh) {
      if (this.group) this.group.remove(this.mesh);
      if (this.mesh.geometry) this.mesh.geometry.dispose();
      if (this.mesh.material) this.mesh.material.dispose();
      this.mesh = null;
    }
    this.boxes.clear(); this.range.clear(); this.count = 0; this.capacity = 0;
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
