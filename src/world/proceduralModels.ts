// Modelos procedurais do mundo (árvore, banco, poste, prédio,
// píer...): no jogo eles são geometrias compartilhadas instanciadas
// pelo chunkBuilder; aqui as mesmas geometrias/materiais/dimensões
// são montadas como grupo avulso pro menu de debug (build 17)
// inspecionar um de cada vez. As paletas moram aqui e o
// chunkBuilder importa daqui — uma fonte só pras cores.
import type { Archetypes } from './archetypes';
import type { Materials } from './materials';

export const LEAF_COLORS = [0x4e8f52, 0x5da05e, 0x3f7f4c, 0x6fae63, 0x7fae57, 0x35704a];
export const PALM_TINTS = [0xffffff, 0xe6f2dc, 0xfff0d8, 0xdceee6];
export const STALL_COLORS = [0xd95f4b, 0xe3b34c, 0x3f8f83, 0xdd7a52, 0x8a7bb8, 0x4aa88f];
export const ROOF_COLORS = [0xb08968, 0x9c8a7a, 0xc4a484, 0x8a8d93, 0xa3a380, 0xb5654d];
export const SHOP_TINTS = [0xf6d8c3, 0xcfe3dd, 0xf3e5b8, 0xd8e2f0, 0xf6cdd3, 0xe2d8f0];
export const BENCH_COLORS = [0x9c6644, 0x3f8f83, 0xdd7a52, 0x5b7fa6];
// Paleta de fachadas da Orla (tools/patterns/orla.ts).
export const BUILDING_PALETTE = [0xf2e8cf, 0xe8dcc3, 0xf7f3e8, 0xdfe9ec, 0xf3d9c8,
  0xcfe3dd, 0xf6e3e0, 0xe4ecd8, 0xdde8f2, 0xf6ead2];

function tinted(mat: any, color: number): any {
  const m = mat.clone();
  m.color.setHex(color);
  m.userData.debugClone = true;
  return m;
}
function add(group: any, geo: any, mat: any, name: string,
             x: number, y: number, z: number,
             sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0): any {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// Árvore de rua/parque: tronco + 4 copas facetadas (mesmos
// transforms do chunkBuilder; seed muda tamanho e verde).
export function buildTreeModel(arch: Archetypes, mats: Materials, seed: number): any {
  const g = new THREE.Group();
  const s = 2.0 + (seed % 10) / 7;
  add(g, arch.trunk, mats.trunk, 'tronco', 0, 0, 0, 1.15, 3.6, 1.15, 0, seed, 0);
  const leaf = (i: number) => tinted(mats.leaf, LEAF_COLORS[(seed + i) % LEAF_COLORS.length]);
  add(g, arch.canopy, leaf(0), 'copa', 0, 4.9, 0, s, s * 0.88, s, 0, seed, 0);
  add(g, arch.canopy, leaf(2), 'copa', s * 0.55, 4.1, s * 0.3,
    s * 0.62, s * 0.55, s * 0.62, 0, seed * 2, 0);
  add(g, arch.canopy, leaf(4), 'copa', -s * 0.5, 5.6, -s * 0.35,
    s * 0.5, s * 0.45, s * 0.5, 0, seed * 3, 0);
  add(g, arch.canopy, leaf(1), 'copa', s * 0.15, 3.7, -s * 0.55,
    s * 0.48, s * 0.42, s * 0.48, 0, seed * 5, 0);
  return g;
}

export function buildBushModel(arch: Archetypes, mats: Materials, colorIndex: number): any {
  const g = new THREE.Group();
  const s = 1.05;
  add(g, arch.canopy, tinted(mats.bush, LEAF_COLORS[colorIndex % LEAF_COLORS.length]),
    'arbusto', 0, s * 0.55, 0, s, s * 0.7, s, 0, colorIndex * 1.7, 0);
  return g;
}

export function buildBenchModel(arch: Archetypes, mats: Materials, colorIndex: number): any {
  const g = new THREE.Group();
  add(g, arch.bench, tinted(mats.bench, BENCH_COLORS[colorIndex % BENCH_COLORS.length]),
    'banco', 0, 0, 0, 1.15, 1.15, 1.15);
  return g;
}

// Poste com braço e luminária (no píer ele nasce sobre o deck).
export function buildLampModel(arch: Archetypes, mats: Materials, dirIndex: number): any {
  const g = new THREE.Group();
  const a = (dirIndex % 4) * Math.PI / 2;
  add(g, arch.pole, mats.lamp, 'poste', 0, 0, 0, 1.3, 6.2, 1.3);
  add(g, arch.box, mats.lamp, 'braço',
    Math.sin(a) * 0.75, 6.15, Math.cos(a) * 0.75, 0.14, 0.14, 1.6, 0, a, 0);
  const head = add(g, arch.lampHead, mats.lampHead, 'luminária',
    Math.sin(a) * 1.5, 6.1, Math.cos(a) * 1.5, 1, 0.8, 1);
  head.castShadow = false;
  return g;
}

export function buildTrashModel(arch: Archetypes, mats: Materials): any {
  const g = new THREE.Group();
  add(g, arch.box, mats.trash, 'lixeira', 0, 0, 0, 0.7, 0.9, 0.7);
  add(g, arch.box, mats.lamp, 'tampa', 0, 0.9, 0, 0.8, 0.12, 0.8);
  return g;
}

// Trecho de guarda-corpo do píer (4 m, dois trilhos + montantes).
export function buildRailModel(arch: Archetypes, mats: Materials): any {
  const g = new THREE.Group();
  add(g, arch.box, mats.rail, 'trilho', 0, 0.98, 0, 4.0, 0.14, 0.16);
  add(g, arch.box, mats.rail, 'trilho', 0, 0.52, 0, 4.0, 0.1, 0.1);
  for (let k = -1.5; k <= 1.5; k += 1)
    add(g, arch.box, mats.rail, 'montante', k, 0, 0, 0.13, 1.05, 0.13);
  return g;
}

export interface BuildingVariant {
  h: number; facadeVariant: number; palette: number;
  roof: 'caixa-dagua' | 'antena' | 'laje';
}
export const BUILDING_VARIANTS: Record<string, BuildingVariant> = {
  'baixo-caixa': { h: 14, facadeVariant: 0, palette: 0, roof: 'caixa-dagua' },
  'medio-antena': { h: 30, facadeVariant: 1, palette: 2, roof: 'antena' },
  'alto': { h: 56, facadeVariant: 0, palette: 4, roof: 'caixa-dagua' },
  'alto-fachada-b': { h: 44, facadeVariant: 1, palette: 1, roof: 'antena' },
};

// Prédio representativo (lote 4×3 células, recuo de 1,2 m):
// fachada texturizada por classe de altura, térreo comercial,
// laje com parapeito, varandas/AC/toldo instanciados no jogo e
// caixa-d'água ou antena no topo.
export function buildBuildingModel(arch: Archetypes, mats: Materials, variantId: string): any {
  const v = BUILDING_VARIANTS[variantId] || BUILDING_VARIANTS['medio-antena'];
  const g = new THREE.Group();
  const w = 4 * 4 - 2.4, d = 3 * 4 - 2.4, h = v.h;
  const cls = h > 42 ? 2 : h > 20 ? 1 : 0;
  const tint = BUILDING_PALETTE[v.palette % BUILDING_PALETTE.length];
  add(g, arch.box, tinted(mats.building[cls][v.facadeVariant], tint),
    'fachada', 0, 0, 0, w, h, d);
  const shopH = Math.min(3.6, h * 0.4);
  add(g, arch.box, tinted(mats.shop[v.facadeVariant],
    SHOP_TINTS[v.palette % SHOP_TINTS.length]),
    'térreo comercial', 0, 0, 0, w + 0.35, shopH, d + 0.35);
  add(g, arch.box, tinted(mats.roof, ROOF_COLORS[v.palette % ROOF_COLORS.length]),
    'laje', 0, h - 0.12, 0, w + 0.3, 0.35, d + 0.3);
  const trimMat = tinted(mats.trim,
    new THREE.Color(tint).multiplyScalar(0.92).getHex());
  add(g, arch.box, trimMat, 'marquise', 0, shopH, 0, w + 0.65, 0.28, d + 0.65);
  add(g, arch.box, trimMat, 'parapeito', 0, h + 0.1, -d / 2, w + 0.3, 0.65, 0.32);
  add(g, arch.box, trimMat, 'parapeito', 0, h + 0.1, d / 2, w + 0.3, 0.65, 0.32);
  add(g, arch.box, trimMat, 'parapeito', -w / 2, h + 0.1, 0, 0.32, 0.65, d + 0.3);
  add(g, arch.box, trimMat, 'parapeito', w / 2, h + 0.1, 0, 0.32, 0.65, d + 0.3);
  if (v.roof === 'caixa-dagua')
    add(g, arch.tank, mats.waterTank, "caixa-d'água", w * 0.22, h + 0.2, 0, 2.7, 2.3, 2.7);
  if (v.roof === 'antena')
    add(g, arch.pole, mats.lamp, 'antena', -w * 0.25, h, -d * 0.2, 1.4, 5.5, 1.4);
  // Varandas na face principal (+z) e ACs na face oposta, como o
  // detalhe instanciado do chunkBuilder.
  for (let y = 6.4; y < h - 2.4; y += 6.4) {
    for (let ci = 0; ci < 3; ci++) {
      const off = (ci - 1) * (w / 3) * 0.82;
      add(g, arch.box, trimMat, 'varanda', off, y, d / 2 + 0.48, 2.5, 0.18, 0.98);
      add(g, arch.box, tinted(mats.trim, 0x5a6a78), 'guarda-corpo da varanda',
        off, y + 0.18, d / 2 + 0.92, 2.5, 0.62, 0.08);
    }
    add(g, arch.box, tinted(mats.trim, 0xdfe5ea), 'ar-condicionado',
      (y % 12.8 < 6.4 ? -1 : 1) * w * 0.28, y + 2.2, -d / 2 - 0.2, 0.85, 0.62, 0.4);
  }
  // Toldo da loja inclinado na face principal.
  add(g, arch.box, tinted(mats.stallRoof, STALL_COLORS[v.palette % STALL_COLORS.length]),
    'toldo', 0, 3.55, d / 2 + 0.85, w * 0.74, 0.12, 1.8, 0.4, 0, 0);
  return g;
}

// Trecho do píer: deck de tábuas elevado (1,2 m sobre a água no
// jogo), estacas e guarda-corpo dos dois lados.
export function buildPierModel(arch: Archetypes, mats: Materials, wide: boolean): any {
  const g = new THREE.Group();
  const cols = wide ? 3 : 2, rows = 3;
  for (let ix = 0; ix < cols; ix++) for (let iz = 0; iz < rows; iz++) {
    const x = (ix - (cols - 1) / 2) * 4, z = (iz - (rows - 1) / 2) * 4;
    add(g, arch.box, mats.deck, 'deck', x, 0, z, 4, 1.2, 4);
    add(g, arch.pole, mats.deck, 'estaca', x, -0.5, z, 3.2, 1.8, 3.2);
  }
  const halfW = cols * 2 - 0.2;
  for (const side of [-1, 1]) {
    const rail = buildRailModel(arch, mats);
    rail.position.set(side * halfW, 1.2, 0);
    rail.rotation.y = Math.PI / 2;
    rail.scale.set(3, 1, 1); // trecho de 12 m ao longo do deck
    g.add(rail);
  }
  return g;
}

// Nuvem low-poly: grupo de 3 puffs facetados (no jogo são 64
// grupos instanciados derivando, base de 20–50 m; aqui um grupo
// em escala de palco, mesmas proporções).
export function buildCloudModel(): any {
  const g = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(1, 1);
  geo.userData.shared = false;
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff, flatShading: true,
    emissive: 0xcfe2ee, transparent: true, opacity: 0.94,
  });
  mat.userData.debugClone = true;
  const base = 3.2;
  const puffs: [number, number, number, number, number, number][] = [
    [-base * 0.85, 0, 0, base * 0.8, base * 0.34, base * 0.62],
    [0, base * 0.22, 0, base * 1.15, base * 0.34, base * 0.62],
    [base * 0.85, 0, base * 0.2, base * 0.8, base * 0.34, base * 0.62],
  ];
  for (const [x, y, z, sx, sy, sz] of puffs) {
    const mesh = add(g, geo, mat, 'puff', x, y, z, sx, sy, sz, 0, x, 0);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  }
  return g;
}
