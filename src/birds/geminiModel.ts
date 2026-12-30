// Aves procedurais do Gemini (build 87): pombo, corvo e gaivota
// gerados por código a partir do HTML que o Luan colou no chat
// (original preservado em referencias/aves-gemini-original.html).
// A geometria é a do Gemini — SPECIES_CONFIG com proporções por
// espécie, corpo facetado com cor por face, asa articulada em 3
// segmentos (ombro/cotovelo/pulso) com primárias/secundárias/
// coberturas, cauda em leque de 11 penas, pernas com dedos (e
// membrana na gaivota), cera do pombo, cerdas nasais do corvo e
// mancha vermelha no bico da gaivota. O que muda é o motorista:
// em vez dos estados do HTML (idle/walk/peck/takeoff/fly/land/
// sleep) e das novas (bath/sing/poop/dive/flare/bank/look, build
// 89), quem manda é a BirdPose do jogo (animation.ts), a mesma
// que dirigia os GLBs do Hunyuan — batida pelo botão, planeio,
// flare, decolagem, susto, caminhada com balanço de cabeça,
// ciscar, idle/coçar, dormir, nadar. A batida usa o
// computeAvianStroke do Gemini (dobra em Z na subida, atraso do
// pulso), com a frequência da espécie no jogo (flapHz).
//
// Escala: o HTML usa escala real entre espécies (1,00/1,39/1,82);
// aqui cada ave é normalizada pra envergadura que o jogo já usa
// (species.wingspan × species.scale), pra câmera, colisão e
// STAND_HEIGHT seguirem iguais — as proporções internas de cada
// espécie (asa mais longa da gaivota etc.) são as do Gemini.
// Os GLBs do Hunyuan seguem no debug pra comparar (birdModel.ts).
//
// Draw calls: o HTML tem ~105 meshes por ave; aqui as peças
// rígidas de cada segmento são fundidas (coberturas, bico+cera,
// dedos+unhas, olho) e a geometria é cacheada por espécie/LOD,
// então o jogador fica em ~63 e o bot LOD em ~40.
import type { Species } from './species';
import type { BirdPose } from './animation';
import { blinkAmount } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { STAND_HEIGHT } from './ground';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---- utilidades facetadas do Gemini ----
function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Cor por face (flat) com jitter determinístico — o visual
// facetado low-poly do original.
function applyPerFaceColors(geometry: any, colorFn: (c: any) => any,
                            jitterAmount = 0.04): any {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(),
    vC = new THREE.Vector3(), center = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    vA.fromBufferAttribute(pos, i);
    vB.fromBufferAttribute(pos, i + 1);
    vC.fromBufferAttribute(pos, i + 2);
    center.copy(vA).add(vB).add(vC).multiplyScalar(1 / 3);
    col.copy(colorFn(center));
    const j = (hash3(center.x, center.y, center.z) - 0.5) * 2 * jitterAmount;
    col.offsetHSL(j * 0.08, j * 0.12, j);
    for (let k = 0; k < 3; k++) {
      const idx = (i + k) * 3;
      colors[idx] = col.r; colors[idx + 1] = col.g; colors[idx + 2] = col.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function jitterGeo(geo: any, amount: number, seed: number): any {
  const pos = geo.attributes.position;
  const seen = new Map<string, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${Math.round(x * 1000)}_${Math.round(y * 1000)}_${Math.round(z * 1000)}`;
    if (!seen.has(key)) seen.set(key, [
      x + (hash3(x + seed, y, z) - 0.5) * amount,
      y + (hash3(x, y + seed, z) - 0.5) * amount,
      z + (hash3(x, y, z + seed) - 0.5) * amount,
    ]);
    const p = seen.get(key)!;
    pos.setXYZ(i, p[0], p[1], p[2]);
  }
  pos.needsUpdate = true;
  return geo;
}

// Funde geometrias já coloridas por vértice aplicando a matriz de
// cada peça — peças rígidas do mesmo segmento viram 1 draw call.
function mergeColored(parts: { geo: any; matrix?: any }[]): any {
  let total = 0;
  const prepared = parts.map(({ geo, matrix }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.color) {
      const colors = new Float32Array(g.attributes.position.count * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    total += g.attributes.position.count;
    return g;
  });
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const color = new Float32Array(total * 3);
  let off = 0;
  for (const g of prepared) {
    position.set(g.attributes.position.array, off * 3);
    normal.set(g.attributes.normal.array, off * 3);
    color.set(g.attributes.color.array, off * 3);
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return out;
}
const mat4 = (px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0,
              sx = 1, sy = 1, sz = 1): any => new THREE.Matrix4().compose(
  new THREE.Vector3(px, py, pz),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
  new THREE.Vector3(sx, sy, sz));
const solidGeo = (geo: any, hex: string): any =>
  applyPerFaceColors(geo, () => new THREE.Color(hex), 0);

// Materiais compartilhados (vertexColors em tudo que é fundido).
let MATS: any = null;
function materials(): any {
  if (MATS) return MATS;
  const std = (opts: any) => new THREE.MeshStandardMaterial(
    { flatShading: true, ...opts });
  MATS = {
    facet: std({ vertexColors: true, roughness: 0.78, metalness: 0.04 }),
    gloss: std({ vertexColors: true, roughness: 0.44, metalness: 0.24 }),
    eye: std({ vertexColors: true, roughness: 0.25, metalness: 0.1 }),
    closed: std({ color: 0x1b2028, roughness: 0.4, metalness: 0.05 }),
  };
  return MATS;
}

// Notinhas do canto (build 89): sprite de texto como no HTML,
// textura cacheada por glifo+cor (uma por combinação, não por ave).
const NOTE_TEX = new Map<string, any>();
function noteTexture(glyph: string, color: string): any {
  const key = glyph + color;
  if (NOTE_TEX.has(key)) return NOTE_TEX.get(key);
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.font = '800 96px "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeText(glyph, 64, 68);
  ctx.fillStyle = color; ctx.fillText(glyph, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  NOTE_TEX.set(key, tex);
  return tex;
}

// ---- SPECIES_CONFIG do Gemini (proporções e cores) ----
export interface GeminiSpeciesConfig {
  key: string; name: string;
  realScale: number; // escala real do HTML (1,00/1,39/1,82)
  wingSpanMul: number;
  bodyWidth: number; bodyHeight: number; bodyLength: number;
  neckHeight: number; beakLen: number; beakThick: number; legLen: number;
  hasCere: boolean; hasRedSpot: boolean; hasWebbedFeet: boolean;
  hasWingTipsWhiteMirror: boolean;
  tailCount: number; tailLen: number; tailSquare: boolean;
  gloss: boolean; flapAmp: number; glideFactor: number;
  colors: Record<string, string>;
}
export const GEMINI_CONFIGS: Record<string, GeminiSpeciesConfig> = {
  pombo: {
    key: 'pigeon', name: 'Pombo', realScale: 1.0, wingSpanMul: 1.0,
    bodyWidth: 0.68, bodyHeight: 0.72, bodyLength: 1.44,
    neckHeight: 0.37, beakLen: 0.17, beakThick: 0.046, legLen: 0.16,
    hasCere: true, hasRedSpot: false, hasWebbedFeet: false,
    hasWingTipsWhiteMirror: false,
    tailCount: 11, tailLen: 0.62, tailSquare: false,
    gloss: false, flapAmp: 0.86, glideFactor: 0.0,
    colors: {
      light: '#95adc7', mid: '#728ca9', belly: '#5a738f', head: '#7d96b2',
      neckTop: '#2c8276', neckTopBright: '#439e90',
      neckBot: '#c44372', neckBotBright: '#d85d88',
      wingBar: '#263344', primaryDark: '#324256', primaryMid: '#566d88',
      tailBase: '#6a839e', tailTip: '#283647',
      beak: '#3b424d', cere: '#ede7e1', iris: '#e68422', leg: '#c8535d',
    },
  },
  corvo: {
    key: 'crow', name: 'Corvo', realScale: 1.39, wingSpanMul: 1.04,
    bodyWidth: 0.60, bodyHeight: 0.66, bodyLength: 1.50,
    neckHeight: 0.39, beakLen: 0.29, beakThick: 0.056, legLen: 0.22,
    hasCere: false, hasRedSpot: false, hasWebbedFeet: false,
    hasWingTipsWhiteMirror: false,
    tailCount: 11, tailLen: 0.72, tailSquare: true,
    gloss: true, flapAmp: 0.88, glideFactor: 0.12,
    colors: {
      light: '#242b38', mid: '#191f2a', belly: '#11151d', head: '#1c222e',
      neckTop: '#25314a', neckTopBright: '#374568',
      neckBot: '#222038', neckBotBright: '#322e52',
      wingBar: '#141922', primaryDark: '#0f131a', primaryMid: '#1f2633',
      tailBase: '#171c26', tailTip: '#0c0f15',
      beak: '#171a20', cere: '#1c2028', iris: '#3c2b1e', leg: '#1e222a',
    },
  },
  gaivota: {
    key: 'gull', name: 'Gaivota', realScale: 1.82, wingSpanMul: 1.19,
    bodyWidth: 0.58, bodyHeight: 0.64, bodyLength: 1.52,
    neckHeight: 0.38, beakLen: 0.27, beakThick: 0.048, legLen: 0.23,
    hasCere: false, hasRedSpot: true, hasWebbedFeet: true,
    hasWingTipsWhiteMirror: true,
    tailCount: 11, tailLen: 0.58, tailSquare: true,
    gloss: false, flapAmp: 0.78, glideFactor: 0.28,
    colors: {
      light: '#b6c4d4', mid: '#95a6ba', belly: '#e8edf2', head: '#eef2f6',
      neckTop: '#edf1f5', neckTopBright: '#f5f7fa',
      neckBot: '#e6ebf0', neckBotBright: '#eef2f6',
      wingBar: '#8e9fb3', primaryDark: '#1d242e', primaryMid: '#99aabd',
      tailBase: '#eef2f6', tailTip: '#e2e8ee',
      beak: '#ecc238', cere: '#e8edf2', iris: '#f0df73', leg: '#d99896',
    },
  },
};

// Envergadura aberta em unidades do modelo (ombro+cotovelo+pulso+
// primária mais longa, dos dois lados) — normaliza pra escala do jogo.
export function geminiSpanUnits(cfg: GeminiSpeciesConfig): number {
  const span = cfg.wingSpanMul;
  return 2 * (0.185 + 0.18 * span + 0.25 * span + 0.88 * span);
}

// Solver da batida do Gemini: ombro varre/gira, cotovelo dobra na
// subida (dobra em Z) e o pulso atrasa em relação ao ombro.
export function computeAvianStroke(phase: number, strokeTilt: number,
                                   amp: number, flexAmt: number) {
  const s = Math.sin(phase), c = Math.cos(phase);
  const sLag = Math.sin(phase - 0.62), cLag = Math.cos(phase - 0.62);
  const upstrokeMask = clamp(-c, 0, 1);
  return {
    shoulderFlap: s * amp + 0.16,
    shoulderSweep: -c * (0.28 + Math.abs(strokeTilt) * 0.22) + strokeTilt * s * 0.45,
    shoulderTwist: c * 0.26,
    elbowFlex: upstrokeMask * flexAmt * 0.48,
    wristFlap: (sLag - s) * amp * 0.42 - upstrokeMask * flexAmt * 0.22,
    wristSweep: upstrokeMask * flexAmt * 0.34,
    wristTwist: cLag * 0.36,
    bodyHeave: -s * 0.045 * amp,
  };
}

// ---- construção da geometria (cacheada por espécie + LOD) ----
interface WingGeos {
  humerus: any; arm: any; armCoverts: any; wristCap: any; wristCoverts: any;
  secondaries: { geo: any; theta: number; t: number; x: number; y: number; z: number }[];
  primaries: { geo: any; theta: number; y: number; x: number; z: number }[];
}
interface BirdGeos {
  torso: any; neck: any; head: any; beak: any; lowerBeak: any;
  eye: any; tailFeather: any;
  thigh: any; shin: any; foot: any; wing: WingGeos; // asa esquerda; direita espelha no mesh
}
const GEO_CACHE = new Map<string, BirdGeos>();

function buildGeos(cfg: GeminiSpeciesConfig, lod: boolean): BirdGeos {
  const cacheKey = cfg.key + (lod ? '-lod' : '');
  const cached = GEO_CACHE.get(cacheKey);
  if (cached) return cached;
  const col: Record<string, any> = {};
  for (const [k, v] of Object.entries(cfg.colors)) col[k] = new THREE.Color(v);
  const jitter = cfg.key === 'gull' ? 0.025 : 0.045;
  const span = cfg.wingSpanMul;

  // Torso: icosaedro deformado (peito cheio, cauda afinando).
  const rawTorso = new THREE.IcosahedronGeometry(0.39, lod ? 2 : 3);
  const tPos = rawTorso.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    let x = tPos.getX(i), y = tPos.getY(i), z = tPos.getZ(i);
    const zn = z / 0.39;
    const wS = zn < 0 ? cfg.bodyWidth * (1 + zn * 0.45)
      : cfg.bodyWidth + Math.sin(zn * Math.PI * 0.65) * 0.07;
    const hS = zn < 0 ? cfg.bodyHeight * (1 + zn * 0.4)
      : cfg.bodyHeight + Math.sin(zn * Math.PI * 0.6) * 0.07;
    x *= wS; y *= hS; z *= cfg.bodyLength;
    if (zn > 0.2 && y > -0.06) y += (zn - 0.2) * 0.12;
    if (zn < -0.15) y += (-zn - 0.15) * 0.06;
    tPos.setXYZ(i, x, y, z);
  }
  rawTorso.computeVertexNormals();
  jitterGeo(rawTorso, 0.012, cfg.key === 'crow' ? 2.1 : cfg.key === 'gull' ? 4.3 : 1.3);
  const torso = applyPerFaceColors(rawTorso, (c: any) => {
    const res = new THREE.Color();
    const front = clamp((c.z - 0.18) / 0.35, 0, 1);
    const bellyT = clamp((-c.y + 0.14) / 0.52, 0, 1);
    if (cfg.key === 'gull') {
      res.copy(c.y > 0.07 && c.z < 0.28 ? col.light : col.belly);
    } else {
      res.copy(col.light).lerp(col.belly, bellyT * 0.85);
      const bandY = 1 - Math.abs(c.y - 0.14) / 0.22;
      if (front > 0.1 && bandY > 0.15)
        res.lerp(c.y > 0.16 ? col.neckBotBright : col.neckBot,
          clamp(front * bandY * 1.05, 0, 0.9));
      const topRimY = 1 - Math.abs(c.y - 0.3) / 0.12;
      if (front > 0.15 && topRimY > 0.25)
        res.lerp(col.neckTop, clamp(front * topRimY * 0.85, 0, 0.82));
    }
    return res;
  }, jitter);

  // Pescoço: cilindro curvado com faixa iridescente.
  const rawNeck = new THREE.CylinderGeometry(0.132, 0.195, cfg.neckHeight,
    lod ? 10 : 16, lod ? 2 : 4);
  const nPos = rawNeck.attributes.position;
  for (let i = 0; i < nPos.count; i++) {
    let x = nPos.getX(i); const y = nPos.getY(i); let z = nPos.getZ(i);
    const h = (y + cfg.neckHeight / 2) / cfg.neckHeight;
    const curve = 1 + Math.sin(h * Math.PI) * 0.06;
    x *= curve * 0.94; z *= curve * 1.04;
    nPos.setXYZ(i, x, y, z);
  }
  jitterGeo(rawNeck, 0.008, 3.7);
  const neck = applyPerFaceColors(rawNeck, (c: any) => {
    const h = clamp((c.y + cfg.neckHeight / 2) / cfg.neckHeight, 0, 1);
    const res = new THREE.Color();
    if (h < 0.44) {
      const frontness = clamp((c.z + 0.14) / 0.34, 0, 1);
      res.copy(cfg.key === 'gull' ? col.head : col.mid)
        .lerp(c.x > 0 ? col.neckBotBright : col.neckBot, frontness * 0.9);
    } else if (h < 0.8) {
      const band = Math.sin(((h - 0.44) / 0.36) * Math.PI);
      res.copy(col.neckTop).lerp(col.neckTopBright, band * 0.65);
    } else {
      res.copy(col.neckTop).lerp(col.head, (h - 0.8) / 0.2);
    }
    return res;
  }, cfg.key === 'gull' ? 0.02 : 0.048);

  // Cabeça + bico/cera/olhos (peças rígidas fundidas).
  const rawHead = new THREE.IcosahedronGeometry(0.18, lod ? 1 : 2);
  const hPos = rawHead.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    let x = hPos.getX(i), y = hPos.getY(i), z = hPos.getZ(i);
    x *= 0.92;
    y *= cfg.key === 'crow' ? 0.92 : 0.97;
    z *= cfg.key === 'gull' ? 1.18 : 1.08;
    if (z > 0.08 && y < 0.04) x *= 0.92;
    hPos.setXYZ(i, x, y, z);
  }
  jitterGeo(rawHead, 0.008, 7.1);
  const head = applyPerFaceColors(rawHead, (c: any) => {
    const res = new THREE.Color().copy(col.head);
    if (c.y > 0.07) res.lerp(cfg.key === 'gull' ? col.head : col.light, 0.35);
    return res;
  }, cfg.key === 'gull' ? 0.02 : 0.036);

  const beakParts: { geo: any; matrix?: any }[] = [];
  const upperBeak = new THREE.ConeGeometry(cfg.beakThick, cfg.beakLen, 6);
  upperBeak.rotateX(Math.PI / 2 + (cfg.key === 'crow' ? 0.2 : 0.24));
  beakParts.push({
    geo: solidGeo(upperBeak, cfg.colors.beak),
    matrix: mat4(0, -0.022, 0.14 + cfg.beakLen * 0.45, 0, 0, 0,
      0.95, cfg.key === 'gull' ? 0.85 : 0.72, 1),
  });
  // Bico inferior separado (build 89): pivô próprio pra abrir no
  // canto/susto, como o lowerBeakPivot do HTML novo. Geometria já
  // relativa ao pivô (0, -0,036, 0,13) na cabeça.
  const lowerParts: { geo: any; matrix?: any }[] = [];
  const lowerBeakGeo = new THREE.ConeGeometry(cfg.beakThick * 0.78, cfg.beakLen * 0.82, 6);
  lowerBeakGeo.rotateX(Math.PI / 2 + 0.08);
  lowerParts.push({
    geo: solidGeo(lowerBeakGeo, cfg.colors.beak),
    matrix: mat4(0, -0.012, cfg.beakLen * 0.38, 0, 0, 0, 0.88, 0.65, 1),
  });
  if (cfg.hasCere) for (const side of [-1, 1]) {
    beakParts.push({
      geo: solidGeo(new THREE.IcosahedronGeometry(0.036, 1), cfg.colors.cere),
      matrix: mat4(side * 0.021, 0.012, 0.165, 0, 0, 0, 1.05, 0.78, 1.1),
    });
  }
  if (cfg.key === 'crow') { // cerdas nasais
    const bristle = new THREE.ConeGeometry(0.042, 0.085, 6);
    bristle.rotateX(Math.PI / 2 + 0.1);
    beakParts.push({
      geo: solidGeo(bristle, cfg.colors.beak),
      matrix: mat4(0, 0.012, 0.195, 0, 0, 0, 1.15, 0.65, 1),
    });
  }
  if (cfg.hasRedSpot) { // mancha vermelha da gaivota (no bico inferior)
    lowerParts.push({
      geo: solidGeo(new THREE.SphereGeometry(0.022, 8, 8), '#d93829'),
      matrix: mat4(0, -0.02, 0.155, 0, 0, 0, 0.75, 0.9, 1.1),
    });
  }
  const beak = mergeColored(beakParts);
  const lowerBeak = mergeColored(lowerParts);

  // Olho aberto fundido (íris + pupila + brilhos), origem no centro.
  const eyeParts: { geo: any; matrix?: any }[] = [
    { geo: solidGeo(new THREE.SphereGeometry(0.044, lod ? 10 : 16, lod ? 8 : 14), cfg.colors.iris) },
    {
      geo: solidGeo(new THREE.SphereGeometry(0.031, 14, 12), '#0f1216'),
      matrix: mat4(0.004, 0, 0.02),
    },
  ];
  if (!lod) {
    eyeParts.push({
      geo: solidGeo(new THREE.SphereGeometry(0.011, 8, 8), '#ffffff'),
      matrix: mat4(0.011, 0.014, 0.042),
    }, {
      geo: solidGeo(new THREE.SphereGeometry(0.005, 6, 6), '#ffffff'),
      matrix: mat4(-0.008, -0.01, 0.044),
    });
  }
  const eye = mergeColored(eyeParts);

  // Pena da cauda (leque radial de 11 no rig).
  const tL = cfg.tailLen;
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.028, 0);
  tailShape.lineTo(-0.072, -tL * 0.42);
  tailShape.lineTo(-0.088, -tL * 0.74);
  tailShape.lineTo(-0.062, -tL * 0.91);
  tailShape.lineTo(-0.026, -tL * 0.98);
  tailShape.lineTo(0, -tL);
  tailShape.lineTo(0.026, -tL * 0.98);
  tailShape.lineTo(0.062, -tL * 0.91);
  tailShape.lineTo(0.088, -tL * 0.74);
  tailShape.lineTo(0.072, -tL * 0.42);
  tailShape.lineTo(0.028, 0);
  tailShape.closePath();
  const tailExt = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.016, bevelEnabled: true, bevelThickness: 0.004,
    bevelSize: 0.003, bevelSegments: 1,
  });
  tailExt.rotateX(Math.PI / 2);
  const tailFeather = applyPerFaceColors(tailExt, (c: any) => {
    const r = Math.hypot(c.x, c.z);
    if (r > tL * 0.7) return col.tailTip;
    if (r > tL * 0.58) return cfg.key === 'gull' ? col.tailBase : col.primaryMid;
    return col.tailBase;
  }, cfg.key === 'gull' ? 0.02 : 0.04);

  // Lâmina de pena da asa.
  const featherBlade = (length: number, width: number, tipColor: any,
                        baseColor: any, barStart?: number, barEnd?: number,
                        whiteSpot = false): any => {
    const shape = new THREE.Shape();
    shape.moveTo(0, width * 0.34);
    shape.lineTo(length * 0.36, width * 0.5);
    shape.lineTo(length * 0.72, width * 0.42);
    shape.lineTo(length * 0.92, width * 0.2);
    shape.lineTo(length, 0);
    shape.lineTo(length * 0.91, -width * 0.22);
    shape.lineTo(length * 0.68, -width * 0.42);
    shape.lineTo(length * 0.34, -width * 0.46);
    shape.lineTo(0, -width * 0.32);
    shape.closePath();
    const ext = new THREE.ExtrudeGeometry(shape, {
      depth: 0.016, bevelEnabled: true, bevelThickness: 0.004,
      bevelSize: 0.003, bevelSegments: 1,
    });
    ext.rotateX(-Math.PI / 2);
    ext.translate(0, 0.008, 0);
    return applyPerFaceColors(ext, (c: any) => {
      const t = c.x / length;
      if (whiteSpot && t > 0.87) return new THREE.Color('#eef2f6');
      if (barStart !== undefined && t > barStart && t < (barEnd ?? 1)) return col.wingBar;
      return t > (cfg.key === 'gull' ? 0.52 : 0.62) ? tipColor : baseColor;
    }, cfg.key === 'gull' ? 0.025 : 0.04);
  };
  const pigeonBar = cfg.key === 'pigeon';

  // Asa esquerda (side=+1); a direita reusa as geometrias com
  // escala x=-1 no grupo do ombro (espelho exato, como no HTML
  // os ângulos eram espelhados por wingAngle).
  const rawHumerus = new THREE.IcosahedronGeometry(0.16, lod ? 1 : 2);
  rawHumerus.scale(1.0 * span, 0.34, 0.72);
  jitterGeo(rawHumerus, 0.006, 1.9);
  const humerus = applyPerFaceColors(rawHumerus, () => col.light, 0.03);
  const rawArm = new THREE.IcosahedronGeometry(0.22, lod ? 1 : 2);
  rawArm.scale(1.05 * span, 0.26, 0.65);
  jitterGeo(rawArm, 0.007, 2.2);
  const arm = applyPerFaceColors(rawArm,
    (c: any) => (c.z < -0.07 ? col.wingBar : col.light), 0.035);

  const secCount = lod ? 4 : 7;
  const secondaries: WingGeos['secondaries'] = [];
  for (let i = 0; i < secCount; i++) {
    const t = i / (secCount - 1);
    const len = (0.56 + t * 0.06) * (cfg.key === 'gull' ? 0.94 : 1.0);
    secondaries.push({
      geo: featherBlade(len, 0.165,
        cfg.key === 'gull' ? col.light : col.primaryMid, col.light,
        pigeonBar ? 0.44 : undefined, pigeonBar ? 0.62 : undefined),
      theta: 1.46 - t * 0.54, t,
      x: (-0.08 + t * 0.32) * span, y: -0.004 - i * 0.0025, z: 0.03 - t * 0.01,
    });
  }
  // Coberturas fundidas no segmento (ângulo aberto; a dobra é do ombro).
  const armCovParts: { geo: any; matrix?: any }[] = [];
  const armCovCount = lod ? 3 : 6;
  for (let i = 0; i < armCovCount; i++) {
    const t = i / (armCovCount - 1);
    armCovParts.push({
      geo: featherBlade(0.30 + t * 0.05, 0.145, col.wingBar, col.light,
        pigeonBar ? 0.68 : undefined, pigeonBar ? 0.95 : undefined),
      matrix: mat4((-0.06 + t * 0.30) * span, 0.022 - i * 0.0015,
        0.04 - t * 0.01, 0, 1.38 - t * 0.5, 0),
    });
  }
  const wristCap = applyPerFaceColors(
    new THREE.IcosahedronGeometry(0.115, 1), () => col.light, 0.03);
  const primLengthsAll = [0.80, 0.88, 0.86, 0.81, 0.74, 0.68, 0.62, 0.56];
  const primIdx = lod ? [0, 1, 3, 5, 7] : primLengthsAll.map((_, i) => i);
  const primaries: WingGeos['primaries'] = primIdx.map((pi) => {
    const t = pi / (primLengthsAll.length - 1);
    return {
      geo: featherBlade(primLengthsAll[pi] * span,
        (cfg.key === 'crow' ? 0.155 : 0.138) - t * 0.01,
        col.primaryDark, col.light,
        pigeonBar ? 0.44 : undefined, pigeonBar ? 0.58 : undefined,
        cfg.hasWingTipsWhiteMirror && pi < 3),
      theta: (cfg.key === 'gull' ? 0.06 : 0.08) + t * 0.82,
      x: 0.02 + (1 - t) * 0.04, y: -pi * 0.0028, z: 0.02 - t * 0.04,
    };
  });
  const wristCovParts: { geo: any; matrix?: any }[] = [];
  const wristCovCount = lod ? 2 : 5;
  for (let i = 0; i < wristCovCount; i++) {
    const t = i / (wristCovCount - 1);
    wristCovParts.push({
      geo: featherBlade(0.36 - t * 0.04, 0.132, col.primaryMid, col.light),
      matrix: mat4(0.02 + (1 - t) * 0.03, 0.024 - i * 0.0018,
        0.025 - t * 0.025, 0, 0.14 + t * 0.68, 0),
    });
  }

  // Perna: coxa, canela e pé fundido (dedos+unhas+membrana).
  const thigh = applyPerFaceColors(
    new THREE.ConeGeometry(0.10, 0.19, 8).rotateX(Math.PI),
    () => col.belly, 0.04);
  const shin = solidGeo(
    new THREE.CylinderGeometry(0.024, 0.02, cfg.legLen, 7), cfg.colors.leg);
  const footParts: { geo: any; matrix?: any }[] = [];
  [-0.48, 0, 0.48].forEach((ang, idx) => {
    const len = idx === 1 ? 0.135 : 0.11;
    const toe = new THREE.CylinderGeometry(0.014, 0.012, len, 6);
    toe.rotateX(Math.PI / 2);
    footParts.push({
      geo: solidGeo(toe, cfg.colors.leg),
      matrix: mat4(Math.sin(ang) * len * 0.48, 0.01,
        Math.cos(ang) * len * 0.48, 0, ang, 0),
    });
    if (!lod) {
      const claw = new THREE.ConeGeometry(0.011, 0.032, 5);
      claw.rotateX(Math.PI / 2 + 0.35);
      footParts.push({
        geo: solidGeo(claw, '#2b2526'),
        matrix: mat4(Math.sin(ang) * len * 0.96, 0.004,
          Math.cos(ang) * len * 0.96, 0, ang, 0),
      });
    }
  });
  if (cfg.hasWebbedFeet) {
    const web = new THREE.CircleGeometry(0.095, 3, Math.PI * 0.2, Math.PI * 0.6);
    web.rotateX(-Math.PI / 2);
    footParts.push({
      geo: solidGeo(web, cfg.colors.leg),
      matrix: mat4(0, 0.007, 0.035, 0, 0, 0, 1.3, 1, 1.1),
    });
  }
  const rearToe = new THREE.CylinderGeometry(0.013, 0.01, 0.08, 6);
  rearToe.rotateX(Math.PI / 2);
  footParts.push({
    geo: solidGeo(rearToe, cfg.colors.leg),
    matrix: mat4(0, 0.01, -0.042),
  });
  const foot = mergeColored(footParts);

  const geos: BirdGeos = {
    torso, neck, head, beak, lowerBeak, eye, tailFeather, thigh, shin, foot,
    wing: {
      humerus, arm, armCoverts: mergeColored(armCovParts), wristCap,
      wristCoverts: mergeColored(wristCovParts), secondaries, primaries,
    },
  };
  GEO_CACHE.set(cacheKey, geos);
  return geos;
}

// ---- rig + animação pela BirdPose do jogo ----
export function createGeminiBird(sp: Species,
                                 opts: BirdModelOptions = {}): BirdModel {
  const cfg = GEMINI_CONFIGS[sp.id] ?? GEMINI_CONFIGS.pombo;
  const lod = !!opts.lod;
  const geos = buildGeos(cfg, lod);
  const mats = materials();
  const bodyMat = cfg.gloss ? mats.gloss : mats.facet;
  const shadow = opts.shadow !== false;
  const mesh = (geo: any, mat: any = bodyMat): any => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    return m;
  };

  const group = new THREE.Group();
  const scale = (sp.wingspan * sp.scale) / geminiSpanUnits(cfg);
  group.scale.setScalar(scale);
  const body = new THREE.Group(); // bank/roll/escala (como generatedModel)
  body.position.y = -STAND_HEIGHT / scale; // pés em -STAND_HEIGHT pousado
  group.add(body);
  const standingY = 0.335 + cfg.legLen;
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, standingY, 0);
  body.add(bodyPivot);
  bodyPivot.add(mesh(geos.torso));

  // Pescoço e cabeça.
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.13, 0.31);
  bodyPivot.add(neckPivot);
  const neckMesh = mesh(geos.neck);
  neckMesh.position.set(0, 0.15, 0.02);
  neckMesh.rotation.x = 0.1;
  neckPivot.add(neckMesh);
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.32, 0.03);
  neckPivot.add(headPivot);
  headPivot.add(mesh(geos.head));
  headPivot.add(mesh(geos.beak));
  const lowerBeakPivot = new THREE.Group();
  lowerBeakPivot.position.set(0, -0.036, 0.13);
  lowerBeakPivot.add(mesh(geos.lowerBeak));
  headPivot.add(lowerBeakPivot);
  const openEyes: any[] = [], happyEyes: any[] = [];
  for (const side of [-1, 1]) {
    const anchor = new THREE.Group();
    anchor.position.set(side * 0.118, 0.038, 0.098);
    anchor.rotation.y = side * 0.58;
    headPivot.add(anchor);
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.038, 0.0085, 6, 10, Math.PI), mats.closed);
    arc.position.set(0, -0.01, 0.03);
    arc.rotation.z = side * -0.15;
    arc.visible = false;
    anchor.add(arc);
    happyEyes.push(arc);
    const open = mesh(geos.eye, mats.eye);
    open.castShadow = false;
    anchor.add(open);
    openEyes.push(open);
  }

  // Cauda em leque.
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.02, -0.37);
  bodyPivot.add(tailPivot);
  const tailCount = lod ? 5 : cfg.tailCount;
  const tailFeathers: any[] = [];
  for (let i = 0; i < tailCount; i++) {
    const norm = tailCount === 1 ? 0 : (i / (tailCount - 1)) * 2 - 1;
    const f = mesh(geos.tailFeather);
    f.userData.norm = norm;
    f.position.set(0, -Math.abs(norm) * 0.018 + (i % 2) * 0.0015, 0);
    const lenScale = cfg.tailSquare ? 1 - norm * norm * 0.05 : 1 - norm * norm * 0.14;
    f.scale.set(1.04, 1, lenScale);
    tailPivot.add(f);
    tailFeathers.push(f);
  }

  // Asas de 3 segmentos; direita é espelho (scale.x=-1 no ombro).
  const span = cfg.wingSpanMul;
  const createWing = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.185, 0.08, 0.21);
    bodyPivot.add(shoulder);
    const mirror = new THREE.Group();
    mirror.scale.x = side;
    shoulder.add(mirror);
    const spreadGroup = new THREE.Group();
    mirror.add(spreadGroup);
    const humerus = mesh(geos.wing.humerus);
    humerus.position.set(0.09 * span, 0.015, 0);
    spreadGroup.add(humerus);
    const elbow = new THREE.Group();
    elbow.position.set(0.18 * span, 0, 0.01);
    spreadGroup.add(elbow);
    const armMesh = mesh(geos.wing.arm);
    armMesh.position.set(0.12 * span, 0.02, 0);
    elbow.add(armMesh);
    const secondaries = geos.wing.secondaries.map((s) => {
      const m = mesh(s.geo);
      m.position.set(s.x, s.y, s.z);
      m.rotation.y = s.theta;
      elbow.add(m);
      return { mesh: m, theta: s.theta, t: s.t };
    });
    elbow.add(mesh(geos.wing.armCoverts));
    const wrist = new THREE.Group();
    wrist.position.set(0.25 * span, 0.014, 0.03);
    elbow.add(wrist);
    const cap = mesh(geos.wing.wristCap);
    cap.scale.set(1.25, 0.42, 0.78);
    cap.position.set(0.04, 0.012, 0.01);
    wrist.add(cap);
    const primaries = geos.wing.primaries.map((p, idx) => {
      const m = mesh(p.geo);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = p.theta;
      wrist.add(m);
      return { mesh: m, theta: p.theta, idx };
    });
    wrist.add(mesh(geos.wing.wristCoverts));
    return { shoulder, elbow, wrist, spreadGroup, secondaries, primaries, side };
  };
  const wingL = createWing(1);
  const wingR = createWing(-1);

  // Pernas.
  const createLeg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.095, -0.20, 0.02);
    bodyPivot.add(hip);
    const thigh = mesh(geos.thigh);
    thigh.position.set(0, -0.06, 0);
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.14, 0);
    hip.add(knee);
    const shin = mesh(geos.shin);
    shin.position.set(0, -cfg.legLen / 2, 0);
    knee.add(shin);
    const ankle = new THREE.Group();
    ankle.position.set(0, -cfg.legLen + 0.005, 0);
    knee.add(ankle);
    ankle.add(mesh(geos.foot));
    return { hip, knee, ankle, side };
  };
  const legL = createLeg(1);
  const legR = createLeg(-1);

  // Respingos do banho + notinhas do canto (build 89), presos ao
  // corpo como no HTML: seguem a ave em qualquer cena (jogador,
  // parceiro, bot, debug) e só aparecem no gesto.
  const splashGroup = new THREE.Group();
  splashGroup.visible = false;
  body.add(splashGroup);
  const dropMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc, roughness: 0.25, metalness: 0.05,
    transparent: true, opacity: 0.85, flatShading: true,
  });
  const dropGeo = new THREE.IcosahedronGeometry(0.062, 0); // maior que o HTML: na escala do jogo a gota original some
  const droplets: any[] = [];
  const dropCount = lod ? 7 : 14;
  for (let i = 0; i < dropCount; i++) {
    const m = new THREE.Mesh(dropGeo, dropMat);
    m.userData = {
      angle: (i / dropCount) * Math.PI * 2 + (i % 3) * 0.25,
      phase: (i * 0.23) % 1, speed: 0.85 + (i % 4) * 0.22,
      height: 0.34 + (i % 3) * 0.14,
    };
    splashGroup.add(m);
    droplets.push(m);
  }
  const musicGroup = new THREE.Group();
  musicGroup.visible = false;
  body.add(musicGroup);
  const musicNotes = [
    { glyph: '♪', color: '#f59e0b', phase: 0, side: -0.3, size: 0.52 },
    { glyph: '♫', color: '#ec4899', phase: 0.34, side: 0.28, size: 0.58 },
    { glyph: '♪', color: '#6366f1', phase: 0.67, side: 0.02, size: 0.48 },
  ].map((d) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: noteTexture(d.glyph, d.color), transparent: true, depthTest: false,
    }));
    sp.scale.set(d.size, d.size, 1);
    sp.userData = d;
    musicGroup.add(sp);
    return sp;
  });

  const seed = Math.random() * 100;
  let flapPhase = Math.random() * 6;
  // Suavização de todos os campos da pose (mesmos ritmos do
  // generatedModel, pra transição não dar tranco).
  const sm = {
    flap: 0, rate: 1, fold: 1, spread: 0.3, pitch: 0, legs: 1,
    crouch: 0, recoil: 0, look: 0, swim: 0, sleep: 0,
    liftL: 0, liftR: 0, walk: 0, sweep: 0, eye: 0,
    headYaw: 0, headTilt: 0, headDrop: 0, headReach: 0,
    tailWag: 0, fluff: 0, hop: 0, shake: 0, roll: 0, bob: 0,
    bank: 0, squash: 0, peck: 0, legStep: 0,
    dive: 0, poop: 0, beakOpen: 0, bath: 0, sing: 0, headUp: 0,
    tailLift: 0,
  };
  const approach = (cur: number, target: number, rate: number, dt: number) =>
    cur + (target - cur) * (1 - Math.exp(-rate * dt));

  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const step = Math.max(0, Math.min(dt, 0.05));
    sm.flap = approach(sm.flap, pose.flapAmount, 14, step);
    sm.rate = approach(sm.rate, pose.flapRate, 7, step);
    sm.fold = approach(sm.fold, pose.fold, 8, step);
    sm.spread = approach(sm.spread, pose.tailSpread, 6, step);
    sm.pitch = approach(sm.pitch, pose.bodyPitch, 8, step);
    sm.legs = approach(sm.legs, pose.legs, 11, step);
    sm.crouch = approach(sm.crouch, pose.crouch, 22, step);
    sm.recoil = approach(sm.recoil, pose.headRecoil, 18, step);
    sm.look = approach(sm.look, pose.headLook, 12, step);
    sm.swim = approach(sm.swim, pose.swim, 5, step);
    sm.sleep = approach(sm.sleep, pose.sleep, 2.2, step);
    sm.liftL = approach(sm.liftL, pose.wingLiftL, 8, step);
    sm.liftR = approach(sm.liftR, pose.wingLiftR, 8, step);
    sm.walk = approach(sm.walk, pose.walkAmount, 9, step);
    sm.sweep = approach(sm.sweep, pose.sweep, 4, step);
    sm.eye = approach(sm.eye, pose.eyeClose, 6, step);
    sm.headYaw = approach(sm.headYaw, pose.headYaw, 13, step);
    sm.headTilt = approach(sm.headTilt, pose.headTilt, 11, step);
    sm.headDrop = approach(sm.headDrop, pose.headDrop, 11, step);
    sm.headReach = approach(sm.headReach, pose.headReach, 11, step);
    sm.tailWag = approach(sm.tailWag, pose.tailWag, 14, step);
    sm.fluff = approach(sm.fluff, pose.fluff, 7, step);
    sm.hop = approach(sm.hop, pose.hop, 26, step);
    sm.shake = approach(sm.shake, pose.shake, 30, step);
    sm.roll = approach(sm.roll, pose.bodyRoll, 10, step);
    sm.bob = approach(sm.bob, pose.bodyBob, 12, step);
    sm.bank = approach(sm.bank, pose.bank, 10, step);
    sm.squash = approach(sm.squash, pose.squash, 20, step);
    sm.peck = approach(sm.peck, pose.peck, 16, step);
    sm.legStep = approach(sm.legStep, pose.legStep, 18, step);
    sm.dive = approach(sm.dive, pose.dive, 7, step);
    sm.poop = approach(sm.poop, pose.poop, 16, step);
    sm.beakOpen = approach(sm.beakOpen, pose.beakOpen, 22, step);
    sm.bath = approach(sm.bath, pose.bath, 9, step);
    sm.sing = approach(sm.sing, pose.sing, 7, step);
    sm.headUp = approach(sm.headUp, pose.headUp, 11, step);
    sm.tailLift = approach(sm.tailLift, pose.tailLift, 12, step);

    const fold = sm.fold;
    const openness = 1 - fold;
    // Batida: fase na frequência da espécie do jogo; amplitude pelo
    // envelope (botão segurado bate sempre — regra da build 16).
    flapPhase += step * Math.PI * 2 * sp.flapHz * sm.rate;
    const env = clamp(sm.flap, 0, 1.3) * openness;
    const envBlend = clamp(env, 0, 1);
    const glide = openness * clamp(1.15 - sm.flap * 1.7, 0, 1);
    // Tilt do solver: flare/susto varrem pra frente, planeio pra trás.
    const strokeTilt = -0.24 + sm.pitch * 0.7 - sm.sweep * 0.8;
    const stroke = computeAvianStroke(flapPhase, strokeTilt,
      cfg.flapAmp * env, 0.85);
    // No planeio a asa assenta no V leve do solver (+0,16) com
    // correçãozinha de rumo, sem depender de onde a fase parou.
    const correction = Math.sin(t * 1.9 + seed) * 0.03 * glide;

    const setWing = (w: ReturnType<typeof createWing>, lift: number) => {
      const s = w.side;
      const liftK = lift * (0.35 + 0.65 * fold); // coçar levanta a asa
      const o = clamp(openness + liftK * 0.9, 0, 1);
      w.spreadGroup.scale.set(lerp(0.62, 1, o), lerp(0.96, 1, o), lerp(0.8, 1, o));
      // Penas alinham ao fechar (dobra do Gemini), abrem em leque ao voar.
      w.primaries.forEach((p) => {
        const tt = p.idx / Math.max(1, w.primaries.length - 1);
        p.mesh.rotation.y = lerp(0.02 + tt * 0.10, p.theta, o);
      });
      w.secondaries.forEach((sec) => {
        sec.mesh.rotation.y = lerp(0.06 + (1 - sec.t) * 0.12, sec.theta, o);
      });
      w.shoulder.position.set(s * lerp(0.20, 0.185, o),
        lerp(0.105, 0.08, o), lerp(0.27, 0.21, o));
      w.shoulder.rotation.order = 'YXZ';
      w.shoulder.rotation.y = s * lerp(1.58,
        stroke.shoulderSweep + sm.sweep * 0.5, o) * (1 - liftK * 0.85);
      w.shoulder.rotation.z = s * (lerp(0, stroke.shoulderFlap + correction, o)
        + liftK * 0.95)
        // Curva inclinada do Gemini: as duas asas inclinam juntas
        // pro lado da curva (asa de dentro mais baixa que a de fora).
        + sm.bank * 0.24 * o;
      w.shoulder.rotation.x = lerp(Math.PI / 2, stroke.shoulderTwist, o)
        * (1 - liftK * 0.7);
      w.elbow.rotation.order = 'YXZ';
      w.elbow.rotation.y = s * lerp(0.02, stroke.elbowFlex, o) * (1 - liftK * 0.8);
      w.elbow.rotation.z = 0;
      w.elbow.rotation.x = 0;
      w.wrist.rotation.order = 'YXZ';
      w.wrist.rotation.y = s * lerp(0.02, stroke.wristSweep, o);
      w.wrist.rotation.z = s * lerp(0, stroke.wristFlap, o);
      w.wrist.rotation.x = lerp(0, stroke.wristTwist, o);
    };
    setWing(wingL, sm.liftL);
    setWing(wingR, sm.liftR);

    // Corpo: pitch da pose (flare/susto empinam, agachamento
    // inclina), bank/roll, squash/fluff, sobe-e-desce da batida.
    const breathe = fold > 0.55
      ? Math.sin(t * (sm.sleep > 0.5 ? 1.5 : 2.7) + seed)
        * (0.011 + sm.sleep * 0.018) : 0;
    bodyPivot.rotation.order = 'YXZ';
    bodyPivot.rotation.x = lerp(-0.05 - sm.pitch * 0.5, -0.02, sm.swim)
      + Math.sin(flapPhase - 0.5) * 0.035 * envBlend;
    bodyPivot.rotation.z = sm.bank * 0.62 + sm.roll + sm.shake * 0.07
      + Math.sin(t * 1.4 + seed) * 0.02 * glide
      + Math.sin(t * 6.5 + seed) * 0.04 * sm.dive;
    bodyPivot.rotation.x += Math.sin(t * 14 + seed) * 0.022 * sm.dive;
    bodyPivot.rotation.y = sm.shake * 0.05;
    const squash = sm.squash;
    bodyPivot.scale.set(
      1 + squash * 0.14 + sm.fluff * 0.1 + breathe,
      1 - squash * 0.22 - sm.sleep * 0.09 + sm.fluff * 0.06,
      1 + squash * 0.1 + sm.fluff * 0.07 + breathe * 0.6);
    bodyPivot.position.y = standingY
      + stroke.bodyHeave * envBlend * 1.4
      - sm.crouch * 0.16 - squash * 0.06 - sm.sleep * 0.21 - sm.swim * 0.17
      + Math.abs(sm.legStep) * 0.03 + sm.bob * 0.05 * sm.walk
      + sm.hop * 0.38
      + (sm.swim > 0.05 ? Math.sin(t * 1.9 + pose.walkPhase * 0.4) * 0.045 * sm.swim : 0);
    bodyPivot.position.z = -sm.recoil * 0.07 + sm.shake * 0.02;
    bodyPivot.position.x = sm.shake * 0.025;

    // Pescoço/cabeça: voando o pescoço deita pra frente (0,88 do
    // Gemini) e a cabeça compensa; no chão, balanço de caminhada,
    // ciscada, gestos idle, susto e sono vêm da pose do jogo.
    const walking = sm.walk > 0.05 && fold > 0.5;
    const bobAmp = cfg.key === 'pigeon' ? 0.24 : 0.11;
    const bob = walking ? Math.sin(pose.walkPhase * 2 - 0.4) : 0;
    const headThrust = walking
      ? Math.max(0, Math.sin(pose.walkPhase * 2 + 0.6)) * 0.05 * sm.walk
      : fold > 0.5 && sm.peck < 0.05 && pose.sleep < 0.3 && Math.abs(sm.headYaw) < 0.05
        ? Math.max(0, Math.sin(t * 5.2 + seed)) * 0.015 : 0;
    const neckRotX = openness * 0.88
      + Math.max(0, bob) * bobAmp * sm.walk
      + sm.peck * 0.72 + sm.look * 0.3 + sm.headDrop * 0.5
      - sm.sleep * 0.18 - sm.crouch * 0.1
      - sm.headUp * 0.42 * fold; // canto/olhar: pescoço ergue pra trás
    neckPivot.rotation.x = neckRotX;
    neckPivot.position.z = 0.31 + openness * 0.16 + headThrust
      + sm.headReach * 0.3 - sm.recoil * 0.08 - sm.peck * 0.02;
    neckPivot.position.y = 0.13 - openness * 0.09 - sm.peck * 0.06
      - sm.headDrop * 0.25 + sm.recoil * 0.03
      - stroke.bodyHeave * envBlend * 0.8
      + sm.headUp * 0.055 * fold;
    headPivot.rotation.order = 'YXZ';
    // Na curva a cabeça compensa: vira pra dentro e contra-inclina.
    headPivot.rotation.y = sm.headYaw * 0.88 + sm.sleep * 0.68
      + sm.bank * 0.26 * openness;
    headPivot.rotation.z = sm.headTilt + sm.shake * 0.16 - sm.sleep * 0.18
      - sm.bank * 0.28 * openness;
    headPivot.rotation.x = -openness * 0.84
      - bob * bobAmp * 0.58 * sm.walk
      + sm.peck * 0.3 + sm.look * 0.4 - sm.recoil * 0.35
      + sm.sleep * 0.28 + headThrust * 1.2
      - sm.headUp * 0.5 * fold; // bico apontando pra cima no canto/olhar
    lowerBeakPivot.rotation.x = sm.beakOpen * 0.42;

    // Olhos: piscar do jogo; dormindo vira o arco feliz do Gemini.
    const blink = fold > 0.4 || sm.flap < 0.4 ? blinkAmount(t, seed) : 0;
    const eyeClose = Math.max(sm.eye, blink * (1 - sm.sleep));
    const sleeping = sm.sleep > 0.5;
    for (const arc of happyEyes) arc.visible = sleeping;
    for (const eye of openEyes) {
      eye.visible = !sleeping;
      eye.scale.y = Math.max(0.08, 1 - eyeClose * 0.92);
    }

    // Cauda: leque pelo tailSpread, abano andando/idle.
    const fan = Math.max(sm.spread, glide * 0.75);
    tailPivot.rotation.x = lerp(0.04, -0.16, fold) + fan * 0.18
      + Math.sin(flapPhase - 1.1) * 0.045 * envBlend
      + sm.swim * 0.2 - sm.sleep * 0.08 + sm.crouch * 0.3
      + sm.tailLift * 0.55; // rabinho levantando (cocô/freada)
    tailPivot.rotation.y = sm.tailWag * 0.4 + sm.shake * 0.14
      + Math.sin(t * 1.6 + seed) * 0.03 * glide;
    tailPivot.rotation.z = sm.tailWag * 0.15 - sm.bank * 0.12 * openness;
    for (const f of tailFeathers) {
      const norm = f.userData.norm;
      f.rotation.y = norm * (0.08 + fan * 0.72);
      f.position.x = norm * (0.006 + fan * 0.022);
    }

    // Pernas: recolhidas voando (pose do Gemini), prontas no flare,
    // passo alternado andando, encolhidas dormindo.
    const legsEff = Math.max(sm.legs, fold);
    const setLeg = (leg: ReturnType<typeof createLeg>, phaseOff: number,
                    stepSign: number) => {
      const ph = pose.walkPhase + phaseOff;
      const swing = Math.sin(ph) * 0.46 * sm.walk * fold;
      const lift = Math.max(0, Math.cos(ph)) * sm.walk * fold;
      const hipX = lerp(1.52, 0, legsEff) - swing - lift * 0.24
        + sm.legStep * 0.5 * stepSign - sm.hop * 0.4
        + sm.crouch * 0.45 + sm.peck * -0.19 * fold;
      const kneeX = lerp(0.10, 0, legsEff) + lift * 0.68
        + sm.crouch * 0.85 + sm.peck * 0.08 * fold;
      const ankleX = lerp(1.08, 0, legsEff) + swing - lift * 0.44
        - sm.legStep * 0.5 * stepSign - sm.crouch * 0.4
        + sm.peck * 0.11 * fold;
      leg.hip.rotation.x = hipX;
      leg.knee.rotation.x = kneeX;
      leg.ankle.rotation.x = ankleX;
      const legScale = lerp(1, 0.1, sm.sleep);
      leg.hip.scale.setScalar(legScale);
    };
    setLeg(legR, 0, 1);
    setLeg(legL, Math.PI, -1);

    // Respingos do banho: gotas voando em arco ao redor do corpo.
    splashGroup.visible = sm.bath > 0.03;
    if (splashGroup.visible) {
      const burst = 0.55 + 0.45 * Math.sin(t * 2.4 + seed);
      for (const m of droplets) {
        const d = m.userData;
        const u = (t * d.speed + d.phase + seed * 0.03) % 1;
        const r = 0.26 + u * 0.92;
        const y = standingY + 0.05 + Math.sin(u * Math.PI) * d.height
          - u * u * 0.36;
        m.position.set(Math.cos(d.angle) * r, Math.max(0.03, y),
          Math.sin(d.angle) * r);
        m.rotation.set(t * 4 + d.phase * 5, t * 3, 0);
        const sc = Math.sin(u * Math.PI) * (0.7 + 0.6 * burst) * sm.bath;
        m.scale.setScalar(Math.max(0.01, sc));
      }
    }
    // Notinhas do canto subindo sobre a cabeça, com fade nas pontas.
    musicGroup.visible = sm.sing > 0.03;
    if (musicGroup.visible) {
      for (const sp of musicNotes) {
        const d = sp.userData;
        const u = (t * 0.72 + d.phase + seed * 0.02) % 1;
        sp.position.set(
          d.side + Math.sin(u * Math.PI * 2.2 + d.phase * 5) * 0.11,
          standingY + 0.66 + u * 0.68,
          0.32 + Math.cos(u * Math.PI * 2) * 0.04);
        const fade = u < 0.18 ? u / 0.18 : u > 0.72 ? (1 - u) / 0.28 : 1;
        const sc = d.size * (0.78 + Math.sin(u * Math.PI) * 0.34);
        sp.scale.set(sc, sc, 1);
        sp.material.opacity = fade * 0.96 * sm.sing;
      }
    }
  };

  return {
    group, wingL: wingL.shoulder, wingR: wingR.shoulder,
    head: headPivot, body, animate, kind: cfg.key === 'pigeon'
      ? 'pombo-gemini' : cfg.key === 'crow' ? 'corvo-gemini' : 'gaivota-gemini',
  };
}
