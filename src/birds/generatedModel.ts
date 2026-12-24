// Aves geradas (Hunyuan3D) — pombo, corvo e gaivota pelo MESMO
// código de animação (build 15 unificou o pombo, que tinha uma
// cópia própria em pigeonModel.ts; agora lá só mora a config).
// Build 16 reconstruiu as três do GLB original (veredito do Luan:
// o ajuste da build 15 ficou "bem porco"): ~6.000 tri com peso de
// importância por região, Taubin, asa/perna espelhadas, pintura
// por vértice em gradiente e sombreamento SUAVE (flat shading era
// metade do visual estilhaçado). Segmentação com sobreposição
// mínima e tampas em todas as juntas (zero arestas de borda),
// cabeça endireitada, asas em dois segmentos (ombro + ponta).
//
// Build 15 (feedback do Luan no aparelho: penas espetando, olhos
// fora do corpo, pescoço torto, voo flickando):
// - Plano da asa em voo estava VERTICAL (normal apontando pra
//   frente, ao longo da coluna): de cima a asa era um palito, de
//   lado uma barbatana. Normal agora é dorsal — asa deitada.
// - Olhos embutidos na cabeça (centros recuados pra dentro da
//   malha, raio menor), simétricos e na mesma altura.
// - Cabeça com roll de compensação por espécie (a referência 3/4
//   veio com a cabeça inclinada) e pitch de voo menos caído.
// - Saias das juntas (pescoço/raiz da asa) recolhidas pra dentro
//   do corpo ao montar a geometria: sem gola espetada e sem
//   z-fighting com a superfície do corpo (flicker).
// - Batida por envelope contínuo do ciclo bater/planar
//   (animation.ts): fase sempre na frequência da espécie,
//   amplitude via envelope — planeio assenta no V sem tremida.
// - Todos os campos da pose suavizados (bank/squash/peck/legStep
//   entravam crus e davam tranco).
import type { Species } from './species';
import type { BirdPose } from './animation';
import { foldCurves, blinkAmount, wingFlapAngles } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { Rng } from '../core/rng';
import { mergeParts, Part } from '../world/mergeGeo';
import { CROW_VERTS_B64, CROW_COLORS_B64, CROW_VERT_SCALE, CROW_PARTS } from './crowData';
import { GULL_VERTS_B64, GULL_COLORS_B64, GULL_VERT_SCALE, GULL_PARTS } from './gullData';

export interface GeneratedPartData {
  pivot: [number, number, number]; tris: number;
  indexB64: string;
}
export interface GeneratedBirdConfig {
  kind: string;
  vertsB64: string; colorsB64: string; vertScale: number;
  parts: Record<string, GeneratedPartData>;
  meshScale: number;
  meshOffset: [number, number, number];
  headPivot: [number, number, number];
  headStraighten: number; // gira a cabeça virada da referência p/ frente
  headBaseX: number;      // recentra cabeça/bico/olhos no eixo do corpo
  headRoll: number;       // compensa a inclinação da cabeça da referência
  headAxisX: number;      // eixo do pescoço no referencial da cabeça (saia)
  legPivotY: number;
  legTuck: number; // recolhimento extra das pernas em voo (pés grandes)
  wingRestU: [number, number, number]; // envergadura na pose da referência (V)
  eyes: { center: [number, number, number]; dir: [number, number, number] }[];
  eyeR: number; eyeColor: number;
  roughness: number; metalness: number;
  openSpan: number; // envergadura aberta em unidades da malha
}

// Olhos no referencial da cabeça virada (relativos ao pivô do
// pescoço), simétricos em volta do bico depois de endireitar e
// EMBUTIDOS na malha (build 15: centros recuados ~1/3 do caminho
// até o centro da cabeça e raio menor — antes a esfera inteira
// ficava pra fora da silhueta, "olho fora do corpo").
export const CROW_CONFIG: GeneratedBirdConfig = {
  kind: 'corvo-hunyuan',
  vertsB64: CROW_VERTS_B64, colorsB64: CROW_COLORS_B64,
  vertScale: CROW_VERT_SCALE, parts: CROW_PARTS,
  // Envergadura final ~1,12 m (sp.scale 0,57); offset sobe a malha
  // p/ os pés encostarem na superfície com STAND_HEIGHT fixo.
  meshScale: 0.76, meshOffset: [0, 0.15, -0.05],
  headPivot: [0, 0.20, 0.44], headStraighten: 0.68, headBaseX: 0.066,
  headRoll: 0.16, headAxisX: -0.13,
  legPivotY: -0.60, legTuck: 0.58, wingRestU: [0.62, 0.78, 0.02],
  eyes: [
    { center: [-0.082, 0.302, 0.190], dir: [0.408, 0.099, 0.908] },
    { center: [-0.314, 0.315, 0.040], dir: [-0.971, 0.099, -0.218] },
  ],
  eyeR: 0.082, eyeColor: 0x3a2415,
  roughness: 0.62, metalness: 0.18, // brilho azul/roxo do corvo
  openSpan: 2.58,
};
export const GULL_CONFIG: GeneratedBirdConfig = {
  kind: 'gaivota-hunyuan',
  vertsB64: GULL_VERTS_B64, colorsB64: GULL_COLORS_B64,
  vertScale: GULL_VERT_SCALE, parts: GULL_PARTS,
  // Envergadura final ~1,34 m (sp.scale 0,64): asas mais longas
  // que as do corvo/pombo, corpo esguio mas fofo.
  meshScale: 0.82, meshOffset: [0, 0.21, -0.04],
  headPivot: [0, 0.16, 0.42], headStraighten: 0.88, headBaseX: 0.025,
  headRoll: -0.04, headAxisX: -0.11,
  legPivotY: -0.55, legTuck: 0.75, wingRestU: [0.60, 0.80, 0.02],
  eyes: [
    { center: [-0.095, 0.302, 0.193], dir: [0.219, 0.099, 0.971] },
    { center: [-0.269, 0.302, 0.004], dir: [-0.908, 0.099, -0.407] },
  ],
  eyeR: 0.082, eyeColor: 0x241611,
  roughness: 0.8, metalness: 0.02,
  openSpan: 2.56,
};
export const GENERATED_CONFIGS: Record<string, GeneratedBirdConfig> = {
  corvo: CROW_CONFIG, gaivota: GULL_CONFIG,
};

function decodeB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth01 = (v: number) => { const x = clamp01(v); return x * x * (3 - 2 * x); };

// Recolhe as saias de sobreposição pra dentro do corpo (build 15).
// A saia é superfície duplicada do corpo colada na parte móvel:
// ao girar, ela espetava pra fora da silhueta (gola do pescoço,
// raiz da asa) e, parada, brigava no z-buffer com o corpo
// (flicker). Recolher a parte baixa da cabeça em direção ao eixo
// do pescoço e a raiz da asa em direção ao pivô esconde a saia
// dentro do corpo sem abrir buraco (a tampa continua fechando).
function tuckSkirt(cfg: GeneratedBirdConfig, name: string, pos: Float32Array) {
  if (name === 'head') {
    for (let i = 0; i < pos.length; i += 3) {
      const t = smooth01((0.08 - pos[i + 1]) / 0.34);
      if (t <= 0) continue;
      const k = 1 - 0.55 * t;
      pos[i] = cfg.headAxisX + (pos[i] - cfg.headAxisX) * k;
      pos[i + 2] *= k;
    }
  } else if (name.startsWith('wing')) {
    const side = name.includes('R') ? 1 : -1;
    const outer = name.includes('Outer');
    const u = [side * cfg.wingRestU[0], cfg.wingRestU[1], cfg.wingRestU[2]];
    const ul = Math.hypot(u[0], u[1], u[2]);
    const thresh = outer ? 0.05 : 0.24;
    const amount = outer ? 0.3 : 0.52;
    for (let i = 0; i < pos.length; i += 3) {
      const s = (pos[i] * u[0] + pos[i + 1] * u[1] + pos[i + 2] * u[2]) / ul;
      const t = smooth01((thresh - s) / 0.4);
      if (t <= 0) continue;
      const k = 1 - amount * t;
      pos[i] *= k; pos[i + 1] *= k; pos[i + 2] *= k;
    }
  }
}

// Geometrias e material compartilhados entre jogador e bots (clone
// barato: cada instância só cria Groups/Meshes sobre a mesma malha).
const geoCache = new Map<string, Record<string, any>>();
const matCache = new Map<string, any>();
function partGeometries(cfg: GeneratedBirdConfig): Record<string, any> {
  const cached = geoCache.get(cfg.kind);
  if (cached) return cached;
  const raw = decodeB64(cfg.vertsB64);
  const q = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const verts = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) verts[i] = q[i] / cfg.vertScale;
  const geos: Record<string, any> = {};
  const srgb = new THREE.Color();
  const vertCols = decodeB64(cfg.colorsB64);
  // Cor por vértice convertida uma vez (sRGB -> linear).
  const linCols = new Float32Array((verts.length / 3) * 3);
  for (let v = 0; v < verts.length / 3; v++) {
    srgb.setRGB(vertCols[v * 3] / 255, vertCols[v * 3 + 1] / 255,
      vertCols[v * 3 + 2] / 255, THREE.SRGBColorSpace);
    linCols[v * 3] = srgb.r; linCols[v * 3 + 1] = srgb.g; linCols[v * 3 + 2] = srgb.b;
  }
  for (const [name, part] of Object.entries(cfg.parts)) {
    const iraw = decodeB64(part.indexB64);
    const idx = new Uint16Array(iraw.buffer, iraw.byteOffset, iraw.byteLength / 2);
    const pos = new Float32Array(idx.length * 3);
    const col = new Float32Array(idx.length * 3);
    const [px, py, pz] = part.pivot;
    for (let c = 0; c < idx.length; c++) {
      const v = idx[c] * 3;
      pos[c * 3] = verts[v] - px;
      pos[c * 3 + 1] = verts[v + 1] - py;
      pos[c * 3 + 2] = verts[v + 2] - pz;
      col[c * 3] = linCols[v]; col[c * 3 + 1] = linCols[v + 1]; col[c * 3 + 2] = linCols[v + 2];
    }
    // Build 16: a malha nova já vem com sobreposição mínima e
    // tampas recuadas; o recolhimento da build 15 deformava a raiz
    // da asa e a base da cabeça a cada frame (modelo "quebrado").
    // tuckSkirt(cfg, name, pos);
    // Normais SUAVES (build 16): acumuladas por vértice da malha
    // indexada antes de expandir — a superfície lê como pelúcia
    // facetada leve, não como vidro quebrado do flat shading.
    const acc = new Float32Array(verts.length);
    for (let c = 0; c + 2 < idx.length; c += 3) {
      const a = c * 3, b = (c + 1) * 3, d = (c + 2) * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [c, c + 1, c + 2]) {
        const v = idx[k] * 3;
        acc[v] += nx; acc[v + 1] += ny; acc[v + 2] += nz;
      }
    }
    const nor = new Float32Array(idx.length * 3);
    for (let c = 0; c < idx.length; c++) {
      const v = idx[c] * 3;
      const l = Math.hypot(acc[v], acc[v + 1], acc[v + 2]) || 1;
      nor[c * 3] = acc[v] / l; nor[c * 3 + 1] = acc[v + 1] / l; nor[c * 3 + 2] = acc[v + 2] / l;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.userData.shared = true; // cache entre jogador/bots/debug
    geos[name] = geo;
  }
  geoCache.set(cfg.kind, geos);
  return geos;
}
function generatedMaterial(cfg: GeneratedBirdConfig): any {
  let mat = matCache.get(cfg.kind);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: false,
      roughness: cfg.roughness, metalness: cfg.metalness,
      transparent: false, opacity: 1, depthWrite: true,
      // As asas são lâminas abertas (sem tampa, build 16): com
      // FrontSide o verso sumia e virava "buraco" ao bater/planejar
      // inclinado; DoubleSide mostra a face de baixo.
      side: THREE.DoubleSide,
    });
    matCache.set(cfg.kind, mat);
  }
  return mat;
}

// Orientação da asa por base: u = envergadura, v = corda (borda de
// ataque), n = normal da asa. Repouso é a pose da referência (V
// levantado). Referencial da malha: +y cima, +z frente; coluna
// ~(0, 0,72, 0,69), dorsal ~(0, 0,69, -0,72). Voo: envergadura
// horizontal e normal DORSAL (asa deitada — build 15; antes a
// normal era a coluna e a asa voava em pé, como uma barbatana).
// Dobra: ponta pra trás junto ao flanco, normal pra fora.
function wingQuat(side: number, restU: number[], uT: number[], nT: number[],
                  mirrored = false): any {
  const mir = (v: number[]) => new THREE.Vector3(side * v[0], v[1], v[2]);
  const u0 = mir(restU).normalize();
  const n0 = mir([0, 0, 1]);
  const v0 = new THREE.Vector3().crossVectors(n0, u0).normalize();
  // Asa espelhada no pipeline (build 16: direita é espelho da
  // esquerda nas 3 aves): a corda do repouso vem invertida; sem
  // refletir a base, o painel dobra pro lado errado (leque no
  // flanco e envergadura torta no planeio).
  if (mirrored) v0.negate();
  const nn0 = new THREE.Vector3().crossVectors(u0, v0).normalize();
  const u = mir(uT).normalize();
  const v = new THREE.Vector3().crossVectors(mir(nT).normalize(), u).normalize();
  const n = new THREE.Vector3().crossVectors(u, v).normalize();
  const target = new THREE.Matrix4().makeBasis(u, v, n);
  const restInv = new THREE.Matrix4().makeBasis(u0, v0, nn0).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(target.multiply(restInv));
}

export function createGeneratedBird(sp: Species, cfg: GeneratedBirdConfig,
                                    opts: BirdModelOptions = {}): BirdModel {
  const shadow = opts.shadow !== false;
  const geos = partGeometries(cfg);
  const mat = generatedMaterial(cfg);
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);
  // pitchGroup inclina a malha (em pé -> voo horizontal) em torno do
  // centro do corpo; meshScale aplica a escala e o offset do pivô.
  const pitchGroup = new THREE.Group();
  pitchGroup.position.set(0, 0.04, 0);
  body.add(pitchGroup);
  const meshScale = new THREE.Group();
  meshScale.scale.setScalar(cfg.meshScale);
  meshScale.position.set(cfg.meshOffset[0], cfg.meshOffset[1], cfg.meshOffset[2]);
  pitchGroup.add(meshScale);

  const mkPart = (name: string, parent: any = meshScale) => {
    const pivot = new THREE.Group();
    const [px, py, pz] = cfg.parts[name].pivot;
    if (parent === meshScale) pivot.position.set(px, py, pz);
    const mesh = new THREE.Mesh(geos[name], mat);
    mesh.name = name; // parte segmentada (menu de debug destaca)
    mesh.castShadow = shadow;
    pivot.add(mesh);
    parent.add(pivot);
    return pivot;
  };
  mkPart('body');
  const head = mkPart('head');
  const tail = mkPart('tail');
  const legR = mkPart('legR');
  const legL = mkPart('legL');
  // Asa em dois segmentos: ombro (inner) + ponta (outer) filha do
  // ombro, com pivô no cotovelo. A sobreposição entre os segmentos
  // e as tampas fecham a junta em qualquer pose.
  const mkWing = (sideName: 'R' | 'L') => {
    const inner = mkPart(`wing${sideName}Inner`);
    const outer = mkPart(`wing${sideName}Outer`, inner);
    const ip = cfg.parts[`wing${sideName}Inner`].pivot;
    const op = cfg.parts[`wing${sideName}Outer`].pivot;
    outer.position.set(op[0] - ip[0], op[1] - ip[1], op[2] - ip[2]);
    return { inner, outer, base: inner.position.clone() };
  };
  const wingR = mkWing('R');
  const wingL = mkWing('L');

  // Olhos achatados e embutidos (build 16): calota sobre a
  // superfície da cabeça, não esfera colada pra fora da silhueta
  // (o "olho fora do corpo" das builds 14/15). O grupo é orientado
  // pela direção do olhar; pupila e brilho são calotas menores na
  // frente. Piscar/dormir achata em Y sem deslocar o olho.
  const ball = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);
  const eyeGroups: any[] = [];
  for (const e of cfg.eyes) {
    const eye = new THREE.Group();
    const d = new THREE.Vector3(e.dir[0], e.dir[1], e.dir[2]).normalize();
    const r = cfg.eyeR;
    // Centro medido na malha fica ~0,5r dentro da superfície;
    // avançar 0,45r põe a calota rente à cabeça, sem enterrar
    // (build 16, medido na malha nova) nem saltar pra fora.
    eye.position.set(
      e.center[0] + d.x * r * 0.45,
      e.center[1] + d.y * r * 0.45,
      e.center[2] + d.z * r * 0.45);
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    const parts: Part[] = [
      { geo: ball(14, 10), color: cfg.eyeColor, s: [r, r * 1.08, r * 0.52] },
      { geo: ball(10, 8), color: 0x14161c,
        p: [0, 0, r * 0.34], s: [r * 0.5, r * 0.56, r * 0.3] },
      { geo: ball(7, 5), color: 0xffffff,
        p: [r * 0.3, r * 0.38, r * 0.5], s: [r * 0.17, r * 0.17, r * 0.12] },
    ];
    const mesh = new THREE.Mesh(mergeParts(parts), mat);
    mesh.name = 'olhos';
    mesh.castShadow = false;
    eye.add(mesh);
    head.add(eye);
    eyeGroups.push(eye);
  }

  // Orientações-alvo dos segmentos (referencial da malha).
  const DORSAL = [0, 0.69, -0.72];
  const qFlightR = wingQuat(1, cfg.wingRestU, [1, 0.02, -0.05], DORSAL, true);
  const qFlightL = wingQuat(-1, cfg.wingRestU, [1, 0.02, -0.05], DORSAL);
  // Dobra colada no flanco (build 15: ponta mais pra baixo/trás e
  // menos cruzada sobre o rabo — antes abria como saia espetada).
  const qFoldInnerR = wingQuat(1, cfg.wingRestU, [0.12, -0.50, -0.85], [0.93, -0.29, 0.30], true);
  const qFoldInnerL = wingQuat(-1, cfg.wingRestU, [0.12, -0.50, -0.85], [0.93, -0.29, 0.30]);
  const qFoldOuterR = wingQuat(1, cfg.wingRestU, [0.02, -0.40, -0.92], [1.0, 0.0, 0.05], true);
  const qFoldOuterL = wingQuat(-1, cfg.wingRestU, [0.02, -0.40, -0.92], [1.0, 0.0, 0.05]);
  const qUpR = wingQuat(1, cfg.wingRestU, [0.40, 0.88, 0.10], [0.10, 0.30, 0.95], true);
  const qUpL = wingQuat(-1, cfg.wingRestU, [0.40, 0.88, 0.10], [0.10, 0.30, 0.95]);
  const qUpOuterR = wingQuat(1, cfg.wingRestU, [0.26, 0.93, 0.02], [0.08, 0.30, 0.95], true);
  const qUpOuterL = wingQuat(-1, cfg.wingRestU, [0.26, 0.93, 0.02], [0.08, 0.30, 0.95]);
  const spineAxis = new THREE.Vector3(0, 0.72, 0.69).normalize();
  const dorsalAxis = new THREE.Vector3(0, 0.69, -0.72).normalize();
  const qTmp = new THREE.Quaternion(), qTmp2 = new THREE.Quaternion();
  const qFlap = new THREE.Quaternion(), qInnerInv = new THREE.Quaternion();

  group.scale.setScalar(sp.scale);
  // RNG com seed da ave: mesma distribuição do Math.random, mas
  // reproduzível. Cada ave recebe uma seed única (opts.rng), então
  // a fase de batida e as micro-oscilações seguem diferentes entre
  // aves — sem sincronizar o bando.
  const rng = opts.rng ?? new Rng('bird:' + cfg.kind);
  const seed = rng.next() * 100;
  let flapPhase = rng.next() * 6;
  // Estado suavizado de TODOS os campos da pose (build 15).
  const sm = {
    flap: 0, rate: 1, fold: 0, spread: 0.3, pitch: 0,
    legs: 0, crouch: 0, recoil: 0, look: 0, swim: 0, sleep: 0,
    liftL: 0, liftR: 0, walk: 0, sweep: 0, eye: 0,
    headYaw: 0, headTilt: 0, headDrop: 0, headReach: 0,
    tailWag: 0, fluff: 0, hop: 0, shake: 0, roll: 0, bob: 0,
    bank: 0, squash: 0, peck: 0, legStep: 0,
  };
  const approach = (cur: number, target: number, rate: number, dt: number) =>
    cur + (target - cur) * (1 - Math.exp(-rate * dt));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const step = Math.max(0, Math.min(dt, 0.05));
    sm.flap = approach(sm.flap, pose.flapAmount, 14, step); // botão responde já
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

    const fold = sm.fold;
    const { shoulder, elbow } = foldCurves(fold);
    // Batida (build 15): fase sempre na frequência da espécie ×
    // flapRate; amplitude pelo envelope do ciclo bater/planar.
    // No planeio a asa assenta no V leve (correçãozinha de rumo
    // aplicada uma vez só — antes entrava dobrada).
    flapPhase += step * Math.PI * 2 * sp.flapHz * sm.rate;
    const env = sm.flap * (1 - fold);
    const envBlend = smooth01(env);
    const glide = (1 - fold) * clamp01(1.15 - sm.flap * 1.7);
    const correction = Math.sin(t * 1.9 + seed) * 0.03 * glide;
    const angles = wingFlapAngles(flapPhase, env, 0.16 + correction);
    const flapAngle = angles.inner;
    const flexAngle = angles.outer - angles.inner;

    const setWing = (w: { inner: any; outer: any; base: any }, side: number, lift: number,
                     qFlight: any, qFoldInner: any, qFoldOuter: any,
                     qUp: any, qUpOuter: any) => {
      const liftK = lift * (0.35 + 0.65 * fold); // coçar levanta de verdade
      // Dobra recolhe o ombro pra dentro do flanco (build 15).
      const tuck = shoulder * (1 - liftK);
      w.inner.position.set(
        w.base.x - side * 0.13 * tuck,
        w.base.y - 0.02 * tuck,
        w.base.z - 0.03 * tuck);
      // Ombro: voo -> dobra (primeiro tempo) ou levanta pra coçar.
      qTmp.copy(qFlight).slerp(qFoldInner, shoulder * (1 - liftK * 0.94));
      if (liftK > 0.01) qTmp.slerp(qUp, liftK);
      qFlap.setFromAxisAngle(spineAxis, side * flapAngle * (1 - liftK * 0.85));
      w.inner.quaternion.copy(qFlap).multiply(qTmp);
      // Varredura pra trás no planeio rápido (referencial do corpo).
      qFlap.setFromAxisAngle(dorsalAxis, side * sm.sweep * (1 - fold) * 0.55);
      w.inner.quaternion.premultiply(qFlap);
      // Ponta: orientação-alvo no corpo (dobra no segundo tempo,
      // batida atrasada), convertida pro referencial do ombro.
      qTmp2.copy(qFlight).slerp(qFoldOuter, elbow * (1 - liftK * 0.9));
      if (liftK > 0.01) qTmp2.slerp(qUpOuter, liftK);
      qFlap.setFromAxisAngle(spineAxis,
        side * (flapAngle + flexAngle) * (1 - liftK * 0.85));
      qTmp2.premultiply(qFlap);
      qFlap.setFromAxisAngle(dorsalAxis, side * sm.sweep * (1 - fold) * 0.55);
      qTmp2.premultiply(qFlap);
      qInnerInv.copy(w.inner.quaternion).invert();
      w.outer.quaternion.copy(qInnerInv).multiply(qTmp2);
      // Dobra encolhe um pouco os segmentos: primárias não espetam
      // pra fora da silhueta do flanco (build 15).
      const innerScale = 1 - 0.06 * shoulder * (1 - liftK);
      w.inner.scale.setScalar(innerScale);
      w.outer.scale.setScalar(1 - 0.10 * elbow * (1 - liftK));
    };
    setWing(wingR, 1, sm.liftR, qFlightR, qFoldInnerR, qFoldOuterR, qUpR, qUpOuterR);
    setWing(wingL, -1, sm.liftL, qFlightL, qFoldInnerL, qFoldOuterL, qUpL, qUpOuterL);

    // Corpo: em pé pousado, horizontal voando/nadando; flare e susto
    // empinam, agachamento da decolagem inclina pra frente. O
    // sobe-e-desce acompanha a batida só na rajada (envelope).
    const meshPitch = lerp(0.78, 0.10, fold)
      - sm.pitch * 0.55 * (1 - fold)
      + sm.crouch * 0.24 + sm.sleep * 0.10 + sm.swim * 0.55 * fold;
    pitchGroup.rotation.x = meshPitch
      + Math.sin(flapPhase - 0.5) * 0.035 * envBlend;
    const breatheRate = sm.sleep > 0.5 ? 1.5 : 2.7;
    const breathe = fold > 0.55
      ? Math.sin(t * breatheRate + seed) * (0.011 + sm.sleep * 0.018) : 0;
    const stretch = Math.cos(flapPhase - 0.4) * 0.025 * envBlend;
    const squash = sm.squash;
    body.rotation.z = sm.bank * 0.55 + sm.roll + sm.shake * 0.07
      + Math.sin(t * 1.4 + seed) * 0.02 * glide;
    body.scale.set(
      1 + squash * 0.14 + sm.fluff * 0.1 + breathe - stretch * 0.7,
      1 - squash * 0.22 - sm.sleep * 0.09 + sm.fluff * 0.06 + stretch,
      1 + squash * 0.1 + sm.fluff * 0.07 + breathe * 0.6 - stretch * 0.5);
    const waveBob = sm.swim > 0.05
      ? Math.sin(t * 1.9 + pose.walkPhase * 0.4) * 0.045 * sm.swim : 0;
    body.position.y = Math.sin(flapPhase - 0.7) * 0.045 * envBlend
      - sm.swim * 0.13 - sm.sleep * 0.1 - sm.crouch * 0.14 - squash * 0.06
      + Math.abs(sm.legStep) * 0.03 + sm.bob * 0.05 * sm.walk
      + sm.hop * 0.38 + waveBob;
    body.position.z = -sm.recoil * 0.07 + sm.shake * 0.02;
    body.position.x = sm.shake * 0.025;

    // Cabeça: endireitada (yaw + roll de compensação) + vai-e-vem
    // andando, gestos do idle (olhar, coçar, ciscar), susto/bonk e
    // sono. Voando, cabeça erguida olhando pra frente (build 15:
    // antes caía -0,34 e o pescoço parecia torto/quebrado).
    const walking = sm.walk > 0.05 && fold > 0.5;
    const headThrust = walking
      ? Math.max(0, Math.sin(pose.walkPhase * 2 + 0.6)) * 0.17 * sm.walk
      : fold > 0.5 && sm.peck < 0.05 && pose.sleep < 0.3 && Math.abs(sm.headYaw) < 0.05
        ? Math.max(0, Math.sin(t * 5.2 + seed)) * 0.04 : 0;
    const peck = sm.peck;
    head.position.set(
      cfg.headBaseX + Math.sin(sm.headYaw) * 0.05,
      cfg.headPivot[1] - peck * 0.27 - sm.headDrop * 0.58 + sm.recoil * 0.06
        - sm.sleep * 0.05
        + (walking ? Math.abs(Math.sin(pose.walkPhase * 2)) * 0.035 * sm.walk : 0)
        - Math.sin(flapPhase - 0.9) * 0.025 * envBlend,
      cfg.headPivot[2] + headThrust - sm.recoil * 0.20 - peck * 0.04 + sm.headReach * 0.82);
    head.rotation.order = 'YXZ';
    head.rotation.y = cfg.headStraighten + sm.headYaw * 0.88;
    head.rotation.z = cfg.headRoll + sm.headTilt + sm.shake * 0.16;
    head.rotation.x = lerp(-0.16, 0.02, fold)
      + headThrust * 1.0 + sm.look * 0.55 + peck * 0.52
      - sm.recoil * 0.35 + sm.sleep * 0.30;
    const blink = fold > 0.4 || sm.flap < 0.4 ? blinkAmount(t, seed) : 0;
    const eyeClose = Math.max(sm.eye, blink * (1 - sm.sleep));
    for (const eye of eyeGroups) {
      eye.scale.y = 1 - eyeClose * 0.9;
      eye.scale.x = eye.scale.z = 1 - eyeClose * 0.12;
    }

    // Rabo em leque: abre no planeio/flare, abana andando/idle.
    const spread = Math.max(sm.spread, glide * 0.75);
    tail.scale.x = 0.62 + spread * 0.38;
    tail.rotation.x = lerp(-0.14, 0.04, fold) + spread * 0.22
      + Math.sin(flapPhase - 1.1) * 0.045 * envBlend
      + sm.swim * 0.2 - sm.sleep * 0.1 + sm.crouch * 0.12;
    tail.rotation.y = sm.tailWag * 0.4 + sm.shake * 0.14
      + Math.sin(t * 1.6 + seed) * 0.03 * glide;
    tail.rotation.z = sm.tailWag * 0.15 - sm.bank * 0.12 * (1 - fold);

    // Pernas do modelo: sempre presentes (sem pop de visibilidade);
    // recolhidas voando (build 15: tuck extra só com perna
    // recolhida — no flare elas estendem igual a antes), prontas
    // no flare, passo alternado andando, pulinho no idle.
    const setLeg = (leg: any, phaseOff: number, stepSign: number) => {
      const ph = pose.walkPhase + phaseOff;
      const swing = Math.sin(ph) * 0.62 * sm.walk;
      const lift = Math.max(0, Math.cos(ph)) * sm.walk;
      leg.rotation.x = (1 - fold) * (1.45 + cfg.legTuck * (1 - sm.legs) - 2.05 * sm.legs)
        - swing + sm.legStep * 0.5 * stepSign
        - lift * 0.5 - sm.hop * 0.4 + sm.crouch * 0.25 + sm.swim * 0.9;
      leg.position.y = cfg.legPivotY + lift * 0.09 + sm.hop * 0.04
        + (1 - fold) * (1 - sm.legs) * 0.17; // recolhe pra dentro da barriga
      leg.scale.setScalar(1 - (1 - fold) * (1 - sm.legs) * 0.28);
    };
    setLeg(legR, 0, 1);
    setLeg(legL, Math.PI, -1);
  };
  return {
    group, wingL: wingL.inner, wingR: wingR.inner, head, body,
    animate, kind: cfg.kind,
  };
}
