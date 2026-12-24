// Estruturas geradas (build 14; malha original completa na 22):
// decodifica propModelData.ts e monta
// geometria com cor por face e normais suaves com quina (build 19:
// o flat shading denunciava cada faceta como espinho mesmo com a
// malha limpa; agora a luz desliza nas curvas e só quebra em quina
// viva > ~52°, onde a cor por face também já muda), cacheada por variante
// de repintura. Uma geometria compartilhada por modelo/variante —
// chunks instanciam, carros/pedestres reusam entre spawns, e o
// dispose do chunk não mata geometria compartilhada (userData.shared).
import { PROP_MODELS } from './propModelData';

function decodeI16(b64: string): Int16Array {
  const bin = atob(b64);
  const out = new Int16Array(bin.length / 2);
  for (let i = 0; i < out.length; i++) {
    const v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
    out[i] = v > 32767 ? v - 65536 : v;
  }
  return out;
}
function decodeU16(b64: string): Uint16Array {
  const bin = atob(b64);
  const out = new Uint16Array(bin.length / 2);
  for (let i = 0; i < out.length; i++)
    out[i] = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
  return out;
}
function decodeU8(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < out.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Escurece/clareia um hex pra classe-sombra da variante (bodyDark etc).
export function shade(hex: number, f: number): number {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * f));
  const b = Math.min(255, Math.round((hex & 255) * f));
  return (r << 16) | (g << 8) | b;
}

const geoCache = new Map<string, any>();
export function propGeometry(name: string, overrides: Record<string, number> = {}): any {
  const key = name + '|' + Object.entries(overrides).sort().map(([k, v]) => k + '=' + v).join(',');
  const cached = geoCache.get(key);
  if (cached) return cached;
  const data = PROP_MODELS[name];
  if (!data) throw new Error('modelo de prop desconhecido: ' + name);
  const verts = decodeI16(data.vertsB64);
  const index = decodeU16(data.indexB64);
  const classes = decodeU8(data.classB64);
  const palette = data.palette.map(p => overrides[p.name] ?? p.color);
  const tris = index.length / 3;
  // Cantos deduplicados + índice (build 22): a malha original tem
  // 10k tri; expandir cada canto seriam 30k vértices por instância
  // pra GPU. Canto idêntico (vértice+classe+normal) compartilha —
  // renderização idêntica, bem menos vértice processado.
  const posArr: number[] = [], norArr: number[] = [], colArr: number[] = [];
  const idxArr: number[] = [];
  const cornerMap = new Map<string, number>();
  const c = new THREE.Color();
  const pt = (vi: number) => [verts[vi * 3] / 1000, verts[vi * 3 + 1] / 1000,
    verts[vi * 3 + 2] / 1000];
  // Normais de face (pesadas por área) + faces incidentes por vértice.
  const fn = new Float32Array(tris * 3);
  const vertFaces: number[][] = Array.from({ length: verts.length / 3 }, () => []);
  for (let t = 0; t < tris; t++) {
    const [a, b, d] = [pt(index[t * 3]), pt(index[t * 3 + 1]), pt(index[t * 3 + 2])];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    fn[t * 3] = uy * vz - uz * vy;
    fn[t * 3 + 1] = uz * vx - ux * vz;
    fn[t * 3 + 2] = ux * vy - uy * vx;
    for (let k = 0; k < 3; k++) vertFaces[index[t * 3 + k]].push(t);
  }
  const CREASE_COS = Math.cos(52 * Math.PI / 180);
  for (let t = 0; t < tris; t++) {
    const fl = Math.hypot(fn[t * 3], fn[t * 3 + 1], fn[t * 3 + 2]) || 1;
    const fx = fn[t * 3] / fl, fy = fn[t * 3 + 1] / fl, fz = fn[t * 3 + 2] / fl;
    c.setHex(palette[classes[t]] ?? 0xffffff);
    for (let k = 0; k < 3; k++) {
      const vi = index[t * 3 + k];
      const p = pt(vi);
      // Normal do canto: média das faces incidentes do mesmo lado
      // da quina (dot com a face atual acima do limiar).
      let nx = 0, ny = 0, nz = 0;
      for (const t2 of vertFaces[vi]) {
        const gx = fn[t2 * 3], gy = fn[t2 * 3 + 1], gz = fn[t2 * 3 + 2];
        const gl = Math.hypot(gx, gy, gz) || 1;
        if ((gx * fx + gy * fy + gz * fz) / gl > CREASE_COS) {
          nx += gx; ny += gy; nz += gz;
        }
      }
      const ln = Math.hypot(nx, ny, nz) || 1;
      const nnx = nx / ln, nny = ny / ln, nnz = nz / ln;
      const key = vi + '|' + classes[t] + '|' + nnx + ',' + nny + ',' + nnz;
      let ci = cornerMap.get(key);
      if (ci === undefined) {
        ci = posArr.length / 3;
        cornerMap.set(key, ci);
        posArr.push(p[0], p[1], p[2]);
        norArr.push(nnx, nny, nnz);
        colArr.push(c.r, c.g, c.b);
      }
      idxArr.push(ci);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(idxArr);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norArr, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  geo.userData.shared = true;
  geoCache.set(key, geo);
  return geo;
}

let material: any = null;
export function propMaterial(): any {
  // DoubleSide: interior da barraca e tecido da cadeira/copa são
  // superfícies finas do modelo gerado; custo pequeno nos counts atuais.
  if (!material) material = new THREE.MeshLambertMaterial({
    vertexColors: true, flatShading: false, side: THREE.DoubleSide,
  });
  return material;
}

export function propMesh(name: string, overrides: Record<string, number> = {}): any {
  const mesh = new THREE.Mesh(propGeometry(name, overrides), propMaterial());
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// Faces por classe de cor (menu de debug: lista de "partes" dos
// props de malha única — toldo, madeira, vidro, camiseta...).
export function propClassFaceCounts(name: string): { name: string; color: number; faces: number }[] {
  const data = PROP_MODELS[name];
  if (!data) throw new Error('modelo de prop desconhecido: ' + name);
  const classes = decodeU8(data.classB64);
  const counts = new Array(data.palette.length).fill(0);
  for (const c of classes) if (c < counts.length) counts[c]++;
  return data.palette
    .map((p, i) => ({ name: p.name, color: p.color, faces: counts[i] }))
    .filter(p => p.faces > 0);
}

// Geometria só das faces de uma classe, pra destacar a parte no
// menu de debug (overlay amarelo por cima da malha real).
export function propClassGeometry(name: string, className: string,
                                  overrides: Record<string, number> = {}): any {
  const data = PROP_MODELS[name];
  if (!data) throw new Error('modelo de prop desconhecido: ' + name);
  const ci = data.palette.findIndex(p => p.name === className);
  if (ci < 0) throw new Error('classe desconhecida: ' + name + '/' + className);
  const verts = decodeI16(data.vertsB64);
  const index = decodeU16(data.indexB64);
  const classes = decodeU8(data.classB64);
  const palette = data.palette.map(p => overrides[p.name] ?? p.color);
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const c = new THREE.Color();
  for (let t = 0; t < classes.length; t++) {
    if (classes[t] !== ci) continue;
    const pts: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const vi = index[t * 3 + k] * 3;
      pts.push([verts[vi] / 1000, verts[vi + 1] / 1000, verts[vi + 2] / 1000]);
    }
    const [a, b, d] = pts;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ln = Math.hypot(nx, ny, nz) || 1;
    nx /= ln; ny /= ln; nz /= ln;
    c.setHex(palette[ci]);
    for (const p of pts) {
      pos.push(p[0], p[1], p[2]);
      nor.push(nx, ny, nz);
      col.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

// Variantes de listra (repintura da classe 'stripe'): a referência é
// a primeira (barraca verde-azulada, guarda-sol coral); as outras
// quebram a fileira idêntica sem custo de geometria nova por chunk
// além do cache por variante.
export const BARRACA_STRIPE_VARIANTS = [0x25a79b, 0xd95f4b, 0xe3b34c, 0x5b7fa6];
export const GUARDA_SOL_STRIPE_VARIANTS = [0xf27059, 0x25a79b, 0xe3b34c, 0xc96f8a];
export function stripeOverrides(color: number): Record<string, number> {
  return { stripe: color, stripeShade: shade(color, 0.85), stoolSeat: color };
}
