// Aves procedurais do Gemini (builds 87-91): pombo, corvo e
// gaivota gerados por código a partir do HTML que o Luan colou
// no chat (original em referencias/aves-gemini-animacoes-
// original.html). Geometria E animação são as dele: o rig é o
// createBirdRig do Canvas (corpo facetado com cor por face, asa
// articulada em 3 segmentos ombro/cotovelo/pulso com primárias/
// secundárias/coberturas, cauda em leque de 11 penas, pernas com
// dedos e membrana na gaivota, cera do pombo, cerdas nasais do
// corvo, mancha vermelha no bico da gaivota) e a pose vem do
// updateBird dele, portado em geminiAnimations.ts.
//
// Build 91, diagnóstico do Luan: "vc não pegou as animações
// dele, vc está usando as antigas". A build 87 tinha trazido só
// a geometria e dirigido pela BirdPose antiga do jogo; a 89
// mapeou as 7 novas por cima dela. Agora não: o jogo só diz o
// estado (pose.animState/animAmount/animProgress) e a pose,
// os tempos, a suavização (smooth = 1-exp(-11dt)) e a batida
// (14,5/11,2/9,2 rad/s = 2,3/1,8/1,5 Hz) são os do Canvas,
// sem ler campo nenhum da pose antiga. Asa direita espelhada
// como no original (posições e ângulos por lado, wingAngle) —
// o grupo com scale.x=-1 da build 87 fazia a asa direita se
// debater, porque as rotações de cotovelo/pulso eram aplicadas
// dentro do espelho com o sinal do lado de novo.
//
// Escala: o HTML usa escala real entre espécies (1,00/1,39/
// 1,82); aqui cada ave é normalizada pra envergadura que o jogo
// já usa (species.wingspan × species.scale), pra câmera,
// colisão e STAND_HEIGHT seguirem iguais. Os GLBs do Hunyuan
// seguem no debug pra comparar (birdModel.ts).
//
// Draw calls: peças rígidas de cada segmento fundidas
// (coberturas, bico+cera, dedos+unhas, olho) e geometria
// cacheada por espécie/LOD — jogador ~63, bot LOD ~40.
import type { Species } from './species';
import type { BirdPose, GeminiAnimState } from './animation';
import {
  geminiFrame, blendGeminiFrames, geminiBlink, geminiFlapRate,
  geminiWalkFreq, GEMINI_FLAP_FREQ, GEMINI_PHASE_OFFSET,
  DROPLET_DEFS, FEATHER_DEFS, NOTE_DEFS, ZZZ_DEFS,
  type GeminiFrame, type WingStroke,
} from './geminiAnimations';
export { computeAvianStroke } from './geminiAnimations';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { STAND_HEIGHT } from './ground';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---- utilidades facetadas do Gemini ----
export function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

// Cor por face (flat) com jitter determinístico — o visual
// facetado low-poly do original.
export function applyPerFaceColors(geometry: any, colorFn: (c: any) => any,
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

export function jitterGeo(geo: any, amount: number, seed: number): any {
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
export function mergeColored(parts: { geo: any; matrix?: any }[]): any {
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
export const mat4 = (px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0,
              sx = 1, sy = 1, sz = 1): any => new THREE.Matrix4().compose(
  new THREE.Vector3(px, py, pz),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
  new THREE.Vector3(sx, sy, sz));
export const solidGeo = (geo: any, hex: string): any =>
  applyPerFaceColors(geo, () => new THREE.Color(hex), 0);

// Materiais compartilhados (vertexColors em tudo que é fundido).
let MATS: any = null;
export function geminiMaterials(): any {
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
export function noteTexture(glyph: string, color: string): any {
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

// ---- construção da geometria (cacheada por espécie + LOD) ----
interface WingGeos {
  humerus: any; arm: any; wristCap: any;
  // Coberturas fundidas por lado (ângulos espelhados, wingAngle
  // do Canvas); primárias/secundárias são individuais e giram
  // na abertura da asa, como no original.
  armCoverts: Record<number, any>; wristCoverts: Record<number, any>;
  secondaries: { geo: any; theta: number; t: number; x: number; y: number; z: number }[];
  primaries: { geo: any; theta: number; y: number; x: number; z: number }[];
}
interface BirdGeos {
  torso: any; neck: any; head: any; beak: any; lowerBeak: any;
  eye: Record<number, any>; tailFeather: any;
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

  // Olho aberto fundido (íris + pupila + brilhos), origem no
  // centro, um por lado com os offsets espelhados do Canvas.
  const buildEye = (side: number): any => {
    const parts: { geo: any; matrix?: any }[] = [
      { geo: solidGeo(new THREE.SphereGeometry(0.044, lod ? 10 : 16, lod ? 8 : 14), cfg.colors.iris) },
      {
        geo: solidGeo(new THREE.SphereGeometry(0.031, 14, 12), '#0f1216'),
        matrix: mat4(side * 0.004, 0, 0.02),
      },
    ];
    if (!lod) {
      parts.push({
        geo: solidGeo(new THREE.SphereGeometry(0.011, 8, 8), '#ffffff'),
        matrix: mat4(side * 0.011, 0.014, 0.042),
      }, {
        geo: solidGeo(new THREE.SphereGeometry(0.005, 6, 6), '#ffffff'),
        matrix: mat4(side * -0.008, -0.01, 0.044),
      });
    }
    return mergeColored(parts);
  };
  const eye: Record<number, any> = { 1: buildEye(1), [-1]: buildEye(-1) };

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

  // Asa esquerda (side=+1) como referência de geometria; a
  // direita é construída espelhada no rig (posições x e
  // ângulos por lado), igual ao createWing(-1) do Canvas.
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
  // Coberturas fundidas no segmento, por lado: posição x e
  // ângulo espelhados (wingAngle: theta na esquerda, pi-theta
  // na direita), igual ao createWing do Canvas.
  const wingAngle = (side: number, theta: number) =>
    side > 0 ? theta : Math.PI - theta;
  const buildArmCoverts = (side: number): any => {
    const parts: { geo: any; matrix?: any }[] = [];
    const count = lod ? 3 : 6;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      parts.push({
        geo: featherBlade(0.30 + t * 0.05, 0.145, col.wingBar, col.light,
          pigeonBar ? 0.68 : undefined, pigeonBar ? 0.95 : undefined),
        matrix: mat4(side * (-0.06 + t * 0.30) * span, 0.022 - i * 0.0015,
          0.04 - t * 0.01, 0, wingAngle(side, 1.38 - t * 0.5), 0),
      });
    }
    return mergeColored(parts);
  };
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
  const buildWristCoverts = (side: number): any => {
    const parts: { geo: any; matrix?: any }[] = [];
    const count = lod ? 2 : 5;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      parts.push({
        geo: featherBlade(0.36 - t * 0.04, 0.132, col.primaryMid, col.light),
        matrix: mat4(side * (0.02 + (1 - t) * 0.03), 0.024 - i * 0.0018,
          0.025 - t * 0.025, 0, wingAngle(side, 0.14 + t * 0.68), 0),
      });
    }
    return mergeColored(parts);
  };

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
      humerus, arm, wristCap,
      armCoverts: { 1: buildArmCoverts(1), [-1]: buildArmCoverts(-1) },
      wristCoverts: { 1: buildWristCoverts(1), [-1]: buildWristCoverts(-1) },
      secondaries, primaries,
    },
  };
  GEO_CACHE.set(cacheKey, geos);
  return geos;
}

// ---- rig do Canvas + pose do updateBird dele (build 91) ----
export function createGeminiBird(sp: Species,
                                 opts: BirdModelOptions = {}): BirdModel {
  const cfg = GEMINI_CONFIGS[sp.id] ?? GEMINI_CONFIGS.pombo;
  const lod = !!opts.lod;
  const geos = buildGeos(cfg, lod);
  const mats = geminiMaterials();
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
  const body = new THREE.Group();
  body.position.y = -STAND_HEIGHT / scale; // pés em -STAND_HEIGHT pousado
  group.add(body);
  const standingY = 0.335 + cfg.legLen;
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, standingY, 0);
  body.add(bodyPivot);
  const torsoMesh = mesh(geos.torso);
  bodyPivot.add(torsoMesh);

  // Pescoço e cabeça (pivôs do createBirdRig).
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
    const open = mesh(geos.eye[side], mats.eye);
    open.castShadow = false;
    anchor.add(open);
    openEyes.push(open);
  }

  // Cauda em leque radial.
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

  // Asa de 3 segmentos por lado, espelhada como no Canvas:
  // posições x com o sinal do lado e ângulo das penas por
  // wingAngle (theta na esquerda, pi-theta na direita). Nada de
  // grupo com scale.x=-1 — era isso que fazia a asa direita se
  // debater (build 90/91).
  const span = cfg.wingSpanMul;
  const wingAngle = (side: number, theta: number) =>
    side > 0 ? theta : Math.PI - theta;
  const createWing = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.185, 0.08, 0.21);
    bodyPivot.add(shoulder);
    const spreadGroup = new THREE.Group();
    shoulder.add(spreadGroup);
    const humerus = mesh(geos.wing.humerus);
    humerus.position.set(side * 0.09 * span, 0.015, 0);
    spreadGroup.add(humerus);
    const elbow = new THREE.Group();
    elbow.position.set(side * 0.18 * span, 0, 0.01);
    spreadGroup.add(elbow);
    const armMesh = mesh(geos.wing.arm);
    armMesh.position.set(side * 0.12 * span, 0.02, 0);
    elbow.add(armMesh);
    const secondaries = geos.wing.secondaries.map((s) => {
      const m = mesh(s.geo);
      m.position.set(side * s.x, s.y, s.z);
      m.rotation.y = wingAngle(side, s.theta);
      elbow.add(m);
      return { mesh: m, theta: s.theta, t: s.t };
    });
    elbow.add(mesh(geos.wing.armCoverts[side]));
    const wrist = new THREE.Group();
    wrist.position.set(side * 0.25 * span, 0.014, 0.03);
    elbow.add(wrist);
    const cap = mesh(geos.wing.wristCap);
    cap.scale.set(1.25, 0.42, 0.78);
    cap.position.set(side * 0.04, 0.012, 0.01);
    wrist.add(cap);
    const primaries = geos.wing.primaries.map((p, idx) => {
      const m = mesh(p.geo);
      m.position.set(side * p.x, p.y, p.z);
      m.rotation.y = wingAngle(side, p.theta);
      wrist.add(m);
      return { mesh: m, theta: p.theta, idx };
    });
    wrist.add(mesh(geos.wing.wristCoverts[side]));
    return { shoulder, elbow, wrist, spreadGroup, secondaries, primaries, side };
  };
  const wingL = createWing(1);
  const wingR = createWing(-1);
  const wings = [wingL, wingR];

  // Pernas (quadril/joelho/tornozelo do Canvas).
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

  // Partículas do Canvas presas ao corpo: respingos do banho,
  // penas do susto, notinhas do canto, Zzz do sono e a gotinha
  // do cocô. Posições vêm do frame (geminiAnimations.ts).
  const splashGroup = new THREE.Group();
  splashGroup.visible = false;
  body.add(splashGroup);
  const dropMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc, roughness: 0.25, metalness: 0.05,
    transparent: true, opacity: 0.85, flatShading: true,
  });
  // Maior que o HTML (0,036): na escala do jogo a gota original some.
  const dropGeo = new THREE.IcosahedronGeometry(0.062, 0);
  const droplets = DROPLET_DEFS.map(() => {
    const m = new THREE.Mesh(dropGeo, dropMat);
    splashGroup.add(m);
    return m;
  });
  const featherGroup = new THREE.Group();
  featherGroup.visible = false;
  body.add(featherGroup);
  const featherPalette = cfg.key === 'crow'
    ? [cfg.colors.mid, cfg.colors.head, cfg.colors.light]
    : cfg.key === 'gull'
      ? [cfg.colors.belly, cfg.colors.light, cfg.colors.primaryDark]
      : [cfg.colors.light, cfg.colors.mid, cfg.colors.primaryDark,
         cfg.colors.neckBot];
  const fShape = new THREE.Shape();
  fShape.moveTo(0, 0);
  fShape.quadraticCurveTo(0.045, 0.08, 0.0, 0.20);
  fShape.quadraticCurveTo(-0.045, 0.08, 0, 0);
  const fGeo = new THREE.ExtrudeGeometry(fShape, { depth: 0.008, bevelEnabled: false });
  fGeo.center();
  const featherMeshes = FEATHER_DEFS.map((_, i) => {
    const m = new THREE.Mesh(fGeo, new THREE.MeshStandardMaterial({
      color: featherPalette[i % featherPalette.length],
      roughness: 0.72, metalness: 0, flatShading: true,
      transparent: true, opacity: 0.96, side: THREE.DoubleSide,
    }));
    featherGroup.add(m);
    return m;
  });
  const textSprite = (glyph: string, color: string) =>
    new THREE.Sprite(new THREE.SpriteMaterial({
      map: noteTexture(glyph, color), transparent: true, depthTest: false,
    }));
  const musicGroup = new THREE.Group();
  musicGroup.visible = false;
  body.add(musicGroup);
  const musicNotes = NOTE_DEFS.map((d) => {
    const sp = textSprite(d.glyph, d.color);
    musicGroup.add(sp);
    return sp;
  });
  const zzzGroup = new THREE.Group();
  zzzGroup.visible = false;
  body.add(zzzGroup);
  const zzzSprites = ZZZ_DEFS.map((d) => {
    const sp = textSprite(d.glyph, d.color);
    zzzGroup.add(sp);
    return sp;
  });
  const poopDropMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.032, 0),
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9, roughness: 0.7, metalness: 0,
      transparent: true, opacity: 0.92, flatShading: true,
    }));
  poopDropMesh.scale.set(0.85, 1.35, 0.85);
  poopDropMesh.visible = false;
  body.add(poopDropMesh);

  // applyWingOpenness / setWingFlap / setTailFan / setLegPose
  // do Canvas, transcritos. (As coberturas são fundidas por
  // segmento, então não giram pena a pena como no HTML; as
  // primárias e secundárias giram igual.)
  const applyWingOpenness = (openness: number) => {
    const o = clamp(openness, 0, 1);
    for (const w of wings) {
      w.spreadGroup.visible = true;
      w.spreadGroup.scale.set(lerp(0.62, 1.0, o), lerp(0.96, 1.0, o),
        lerp(0.80, 1.0, o));
      w.primaries.forEach((p, idx) => {
        const t = idx / Math.max(1, w.primaries.length - 1);
        const closedTheta = 0.02 + t * 0.10;
        p.mesh.rotation.y = wingAngle(w.side, lerp(closedTheta, p.theta, o));
        p.mesh.position.y = -idx * lerp(0.005, 0.0028, o);
      });
      w.secondaries.forEach((sec) => {
        sec.mesh.rotation.y = wingAngle(w.side,
          lerp(0.06 + (1 - sec.t) * 0.12, sec.theta, o));
      });
    }
  };
  const setWingFlap = (stroke: WingStroke, openness: number) => {
    const o = clamp(openness, 0, 1);
    for (const w of wings) {
      const s = w.side;
      w.shoulder.position.set(
        s * lerp(0.20, 0.185, o), lerp(0.105, 0.08, o), lerp(0.27, 0.21, o));
      w.shoulder.rotation.order = 'YXZ';
      w.shoulder.rotation.y = s * lerp(1.58, stroke.shoulderSweep, o);
      w.shoulder.rotation.z = s * lerp(0.0, stroke.shoulderFlap, o);
      w.shoulder.rotation.x = lerp(Math.PI / 2, stroke.shoulderTwist, o);
      w.elbow.rotation.order = 'YXZ';
      w.elbow.rotation.y = s * lerp(0.02, stroke.elbowFlex, o);
      w.elbow.rotation.z = 0;
      w.elbow.rotation.x = 0;
      w.wrist.rotation.order = 'YXZ';
      w.wrist.rotation.y = s * lerp(0.02, stroke.wristSweep, o);
      w.wrist.rotation.z = s * lerp(0.0, stroke.wristFlap, o);
      w.wrist.rotation.x = lerp(0.0, stroke.wristTwist, o);
    }
  };
  const setTailFan = (fanAmount: number, pitch: number) => {
    tailPivot.rotation.x = pitch;
    for (const f of tailFeathers) {
      const norm = f.userData.norm;
      const maxAngle = 0.08 + fanAmount * 0.72;
      f.rotation.y = norm * maxAngle;
      f.position.x = norm * (0.006 + fanAmount * 0.022);
    }
  };

  // Relógios da ave: estado atual + tempo nele, fase contínua
  // da batida e do passo (frequências do Canvas, sem salto ao
  // trocar de estado). phaseOffset: o da espécie no jogador/
  // parceiro/menu/debug; bots LOD dessincronizam com semente.
  const phaseOffset = (GEMINI_PHASE_OFFSET[cfg.key] ?? 0)
    + (lod ? Math.random() * Math.PI * 2 : 0);
  const flapFreq = GEMINI_FLAP_FREQ[cfg.key] ?? 14.5;
  let curState: GeminiAnimState = 'idle';
  let stateTime = 0;
  let flapPhase = phaseOffset;
  let walkPhase = phaseOffset;
  let wingOpenFactor = 0;
  let swimSm = 0;

  const AIRBORNE: GeminiAnimState[] = [
    'fly', 'bank', 'dive', 'flare', 'startle', 'poopFly', 'land',
  ];
  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const rawDt = Math.max(0, Math.min(dt, 0.05));
    const state = pose.animState ?? 'idle';
    if (state !== curState) { curState = state; stateTime = 0; }
    stateTime += rawDt;
    // A fase avança na frequência do Canvas, com o multiplicador
    // do estado (decolagem 1,48x, freada 1,55x, susto 1,85x...).
    flapPhase += rawDt * flapFreq * geminiFlapRate(state);
    if (state === 'walk') walkPhase += rawDt * geminiWalkFreq(cfg.key);

    const opts = {
      progress: pose.animProgress >= 0 ? pose.animProgress : undefined,
      // Botão/envelope do jogo manda no planeio (build 16):
      // envelope cheio = batendo, sem o ciclo do Canvas planar.
      glideBlend: clamp(1 - pose.flapAmount, 0, 1),
      bankWave: clamp(pose.bank, -1, 1),
      flapPhase, walkPhase, phaseOffset,
    };
    let frame: GeminiFrame = geminiFrame(cfg, state, stateTime, t, opts);
    const amount = clamp(pose.animAmount ?? 1, 0, 1);
    if (amount < 1) {
      const baseState: GeminiAnimState =
        AIRBORNE.includes(state) || state === 'takeoff' ? 'fly' : 'idle';
      if (baseState !== state) {
        const base = geminiFrame(cfg, baseState, stateTime, t, opts);
        frame = blendGeminiFrames(base, frame, amount);
      }
    }

    // Suavização do Canvas: smooth = 1-exp(-11*dt) em tudo,
    // asa abrindo a 1,35x, bico a 1,8x, torso a 1,4x.
    const smooth = 1 - Math.exp(-11 * Math.min(rawDt, 0.05));
    swimSm = lerp(swimSm, pose.swim, smooth);
    bodyPivot.position.y = lerp(bodyPivot.position.y,
      standingY + (frame.targetY - frame.refY) - swimSm * 0.17, smooth);
    bodyPivot.rotation.x = lerp(bodyPivot.rotation.x, frame.bodyPitch, smooth);
    bodyPivot.rotation.z = lerp(bodyPivot.rotation.z, frame.bodyRoll, smooth);
    bodyPivot.rotation.y = lerp(bodyPivot.rotation.y, frame.bodyYaw, smooth);
    neckPivot.position.z = lerp(neckPivot.position.z, 0.31 + frame.neckZ, smooth);
    neckPivot.position.y = lerp(neckPivot.position.y, 0.13 + frame.neckY, smooth);
    neckPivot.rotation.x = lerp(neckPivot.rotation.x, frame.neckRotX, smooth);
    headPivot.rotation.x = lerp(headPivot.rotation.x, frame.headX, smooth);
    headPivot.rotation.y = lerp(headPivot.rotation.y, frame.headY, smooth);
    headPivot.rotation.z = lerp(headPivot.rotation.z, frame.headZ, smooth);
    lowerBeakPivot.rotation.x = lerp(lowerBeakPivot.rotation.x,
      frame.beakOpen, Math.min(1, smooth * 1.8));
    torsoMesh.scale.set(
      lerp(torsoMesh.scale.x, frame.torsoScaleX, Math.min(1, smooth * 1.4)),
      lerp(torsoMesh.scale.y, frame.torsoScaleY, Math.min(1, smooth * 1.4)),
      lerp(torsoMesh.scale.z, frame.torsoScaleZ, Math.min(1, smooth * 1.4)));
    wingOpenFactor = lerp(wingOpenFactor, frame.wingOpen,
      Math.min(1, smooth * 1.35));
    applyWingOpenness(wingOpenFactor);
    setWingFlap(frame.stroke, wingOpenFactor);
    if (Math.abs(frame.wingBankTilt) > 0.001) {
      wingL.shoulder.rotation.z += frame.wingBankTilt;
      wingR.shoulder.rotation.z += frame.wingBankTilt;
    }
    setTailFan(frame.tailFan, frame.tailPitch);
    legL.hip.scale.setScalar(lerp(legL.hip.scale.x, frame.legScale, smooth));
    legR.hip.scale.setScalar(lerp(legR.hip.scale.x, frame.legScale, smooth));
    legL.hip.rotation.x = frame.lHip;
    legL.knee.rotation.x = frame.lKnee;
    legL.ankle.rotation.x = frame.lAnkle;
    legR.hip.rotation.x = frame.rHip;
    legR.knee.rotation.x = frame.rKnee;
    legR.ankle.rotation.x = frame.rAnkle;

    // Olhos: dormindo vira o arco feliz; piscar no ciclo de
    // 4,3 s do Canvas.
    const sleeping = frame.sleeping;
    for (const arc of happyEyes) arc.visible = sleeping;
    const blink = sleeping ? 0 : geminiBlink(t, phaseOffset);
    for (const eye of openEyes) {
      eye.visible = !sleeping;
      eye.scale.y = Math.max(0.08, 1 - blink * 0.92);
    }

    // Partículas nas posições do frame. Notas/Zzz ampliados
    // (na escala do jogo o tamanho do Canvas some); penas e
    // gotinha trazidas do referencial de cruzeiro pro corpo.
    splashGroup.visible = frame.droplets.some(d => d.visible);
    if (splashGroup.visible) frame.droplets.forEach((d, i) => {
      const m = droplets[i];
      m.visible = d.visible;
      m.position.set(d.x, d.y, d.z);
      m.rotation.set(d.rx, d.ry, d.rz);
      m.scale.setScalar(Math.max(0.01, d.scale));
    });
    featherGroup.visible = frame.feathers.some(f => f.visible);
    if (featherGroup.visible) frame.feathers.forEach((f, i) => {
      const m = featherMeshes[i];
      m.visible = f.visible;
      m.position.set(f.x, f.y - 1.7 + standingY, f.z);
      m.rotation.set(f.rx, f.ry, f.rz);
      m.scale.setScalar(Math.max(0.01, f.scale));
      m.material.opacity = f.opacity;
    });
    musicGroup.visible = frame.notes.some(n => n.visible);
    if (musicGroup.visible) frame.notes.forEach((n, i) => {
      const sp = musicNotes[i];
      sp.visible = n.visible;
      sp.position.set(n.x, n.y, n.z);
      const sc = n.scale * 2.2;
      sp.scale.set(sc, sc, 1);
      sp.material.opacity = n.opacity;
    });
    zzzGroup.visible = frame.zzz.some(z => z.visible);
    if (zzzGroup.visible) frame.zzz.forEach((z, i) => {
      const sp = zzzSprites[i];
      sp.visible = z.visible;
      sp.position.set(z.x, z.y, z.z);
      const sc = z.scale * 2;
      sp.scale.set(sc, sc, 1);
      sp.material.opacity = z.opacity;
    });
    poopDropMesh.visible = frame.poopDrop.visible;
    if (frame.poopDrop.visible) {
      const d = frame.poopDrop;
      poopDropMesh.position.set(d.x,
        state === 'poopFly' ? d.y - 2.0 + standingY : d.y, d.z);
      poopDropMesh.scale.set(d.sx, d.sy, d.sz);
      poopDropMesh.material.opacity = d.opacity;
    }
  };

  // Pose inicial parada, como o Canvas abre.
  animate(0, {
    animState: 'idle', animAmount: 1, animProgress: -1,
    flapAmount: 0, bank: 0, swim: 0,
  } as BirdPose, 0);

  return {
    group, wingL: wingL.shoulder, wingR: wingR.shoulder,
    head: headPivot, body, animate, kind: cfg.key === 'pigeon'
      ? 'pombo-gemini' : cfg.key === 'crow' ? 'corvo-gemini' : 'gaivota-gemini',
  };
}
