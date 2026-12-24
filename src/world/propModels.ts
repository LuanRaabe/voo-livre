// Estruturas geradas (build 14): decodifica propModelData.ts e monta
// geometria com cor por face (flat shading), cacheada por variante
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
  const nv = verts.length / 3;
  const V = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) V[i] = verts[i] / 1000;
  // Build 16: a malha simplificada vinha com faces duplicadas
  // exatas (piscava/z-fighting) e normais por triângulo + flat
  // shading (visual de origami, "falhas" em todo modelo).
  // Remove duplicatas e acumula normais por vértice (área como
  // peso) para o sombreamento liso; a cor continua por face.
  const seen = new Set<string>();
  const keep: number[] = [];
  const acc = new Float32Array(nv * 3);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], d = index[t + 2];
    if (a === b || b === d || a === d) continue;
    const k = [a, b, d].sort((x, y) => x - y).join('_');
    if (seen.has(k)) continue;
    seen.add(k);
    keep.push(t);
    const ax = V[a * 3], ay = V[a * 3 + 1], az = V[a * 3 + 2];
    const ux = V[b * 3] - ax, uy = V[b * 3 + 1] - ay, uz = V[b * 3 + 2] - az;
    const vx = V[d * 3] - ax, vy = V[d * 3 + 1] - ay, vz = V[d * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, d]) { acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
  }
  const tris = keep.length;
  const pos = new Float32Array(tris * 9);
  const nor = new Float32Array(tris * 9);
  const col = new Float32Array(tris * 9);
  const c = new THREE.Color();
  for (let j = 0; j < tris; j++) {
    const t = keep[j];
    c.setHex(palette[classes[t / 3]] ?? 0xffffff);
    for (let k = 0; k < 3; k++) {
      const v = index[t + k];
      const o = j * 9 + k * 3;
      pos[o] = V[v * 3]; pos[o + 1] = V[v * 3 + 1]; pos[o + 2] = V[v * 3 + 2];
      let nx = acc[v * 3], ny = acc[v * 3 + 1], nz = acc[v * 3 + 2];
      const ln = Math.hypot(nx, ny, nz) || 1;
      nor[o] = nx / ln; nor[o + 1] = ny / ln; nor[o + 2] = nz / ln;
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.userData.shared = true;
  geoCache.set(key, geo);
  return geo;
}

let material: any = null;
export function propMaterial(): any {
  // DoubleSide: interior da barraca e tecido da cadeira/copa são
  // superfícies finas do modelo gerado; custo pequeno nos counts atuais.
  // Build 16: sombreamento liso (normais por vértice) e DoubleSide
  // para superfícies finas do modelo gerado (tecido/folha).
  if (!material) material = new THREE.MeshLambertMaterial({
    vertexColors: true, side: THREE.DoubleSide,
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
