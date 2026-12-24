// Corvo e gaivota gerados (Hunyuan3D) integrados na build 13,
// pelo mesmo caminho corrigido do pombo na build 12: malha
// simplificada p/ 2.500 tri, segmentada com saias de sobreposição
// e tampas em todas as juntas (zero arestas de borda — nada de
// rosto/corpo vazado), cabeça inteira endireitada com olhos
// simétricos, asas em dois segmentos (ombro + ponta: batida com
// atraso, dobra em dois tempos) e pernas sempre presentes.
// Pipeline em tools/bird-model/; dados em crowData.ts/gullData.ts.
// A animação é a mesma do pombo (pigeonModel.ts), parametrizada
// por espécie aqui — nenhum pedaço do modelo procedural antigo
// (removido) aparece em estado ou transição alguma, bots inclusos.
import type { Species } from './species';
import type { BirdPose } from './animation';
import { foldCurves, blinkAmount } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { mergeParts, Part } from '../world/mergeGeo';
import { CROW_VERTS_B64, CROW_VERT_SCALE, CROW_PARTS } from './crowData';
import { GULL_VERTS_B64, GULL_VERT_SCALE, GULL_PARTS } from './gullData';

export interface GeneratedPartData {
  pivot: [number, number, number]; tris: number;
  indexB64: string; colorB64: string;
}
export interface GeneratedBirdConfig {
  kind: string;
  vertsB64: string; vertScale: number;
  parts: Record<string, GeneratedPartData>;
  meshScale: number;
  meshOffset: [number, number, number];
  headPivot: [number, number, number];
  headStraighten: number; // gira a cabeça virada da referência p/ frente
  headBaseX: number;      // recentra cabeça/bico/olhos no eixo do corpo
  legPivotY: number;
  legTuck: number; // recolhimento extra das pernas em voo (pés grandes)
  wingRestU: [number, number, number]; // envergadura na pose da referência (V)
  eyes: { center: [number, number, number]; dir: [number, number, number] }[];
  eyeR: number; eyeColor: number;
  roughness: number; metalness: number;
  openSpan: number; // envergadura aberta em unidades da malha
}

// Olhos no referencial da cabeça virada (relativos ao pivô do
// pescoço), calculados do centro da cabeça + frente do bico e
// conferidos em render frente/3-4 dos dois lados: depois de
// endireitar, mesma altura e simétricos em volta do bico. O olho
// esquerdo do corvo vai um pouco pra fora/cima — a malha tem uma
// crista sobre ele que o cobria de frente (mesmo ajuste do pombo).
export const CROW_CONFIG: GeneratedBirdConfig = {
  kind: 'corvo-hunyuan',
  vertsB64: CROW_VERTS_B64, vertScale: CROW_VERT_SCALE, parts: CROW_PARTS,
  // Envergadura final ~1,12 m (sp.scale 0,57); offset sobe a malha
  // p/ os pés encostarem na superfície com STAND_HEIGHT fixo.
  meshScale: 0.76, meshOffset: [0, 0.15, -0.05],
  headPivot: [0, 0.20, 0.44], headStraighten: 0.72, headBaseX: 0.053,
  legPivotY: -0.60, legTuck: 0.1, wingRestU: [0.62, 0.78, 0.02],
  eyes: [
    { center: [-0.073, 0.305, 0.235], dir: [0.408, 0.099, 0.908] },
    { center: [-0.335, 0.317, 0.047], dir: [-0.971, 0.099, -0.218] },
  ],
  eyeR: 0.092, eyeColor: 0x2b1a12,
  roughness: 0.62, metalness: 0.18, // brilho azul/roxo do corvo
  openSpan: 2.58,
};
export const GULL_CONFIG: GeneratedBirdConfig = {
  kind: 'gaivota-hunyuan',
  vertsB64: GULL_VERTS_B64, vertScale: GULL_VERT_SCALE, parts: GULL_PARTS,
  // Envergadura final ~1,34 m (sp.scale 0,64): asas mais longas
  // que as do corvo/pombo, corpo esguio mas fofo.
  meshScale: 0.82, meshOffset: [0, 0.21, -0.04],
  headPivot: [0, 0.16, 0.42], headStraighten: 0.92, headBaseX: 0.014,
  legPivotY: -0.55, legTuck: 0.4, wingRestU: [0.60, 0.80, 0.02],
  eyes: [
    { center: [-0.092, 0.305, 0.239], dir: [0.219, 0.099, 0.971] },
    { center: [-0.282, 0.305, 0.007], dir: [-0.908, 0.099, -0.407] },
  ],
  eyeR: 0.09, eyeColor: 0x241611,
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
  for (const [name, part] of Object.entries(cfg.parts)) {
    const iraw = decodeB64(part.indexB64);
    const idx = new Uint16Array(iraw.buffer, iraw.byteOffset, iraw.byteLength / 2);
    const cols = decodeB64(part.colorB64);
    const pos = new Float32Array(idx.length * 3);
    const col = new Float32Array(idx.length * 3);
    const [px, py, pz] = part.pivot;
    for (let c = 0; c < idx.length; c++) {
      const v = idx[c] * 3;
      pos[c * 3] = verts[v] - px;
      pos[c * 3 + 1] = verts[v + 1] - py;
      pos[c * 3 + 2] = verts[v + 2] - pz;
      const f = Math.floor(c / 3) * 3;
      // Cor da malha é sRGB; converter p/ linear (senão sai lavado).
      srgb.setRGB(cols[f] / 255, cols[f + 1] / 255, cols[f + 2] / 255,
        THREE.SRGBColorSpace);
      col[c * 3] = srgb.r; col[c * 3 + 1] = srgb.g; col[c * 3 + 2] = srgb.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geos[name] = geo;
  }
  geoCache.set(cfg.kind, geos);
  return geos;
}
function generatedMaterial(cfg: GeneratedBirdConfig): any {
  let mat = matCache.get(cfg.kind);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: true,
      roughness: cfg.roughness, metalness: cfg.metalness,
      transparent: false, opacity: 1, depthWrite: true, side: THREE.FrontSide,
    });
    matCache.set(cfg.kind, mat);
  }
  return mat;
}

// Orientação da asa por base: u = envergadura, v = borda de ataque,
// n = normal da asa. Repouso é a pose da referência (V levantado);
// voo deita a envergadura na horizontal; dobra aponta a ponta pra
// trás junto ao flanco/costas, normal pra fora.
function wingQuat(side: number, restU: number[], uT: number[], nT: number[]): any {
  const mir = (v: number[]) => new THREE.Vector3(side * v[0], v[1], v[2]);
  const u0 = mir(restU).normalize();
  const n0 = mir([0, 0, 1]);
  const v0 = new THREE.Vector3().crossVectors(n0, u0).normalize();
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
    return { inner, outer };
  };
  const wingR = mkWing('R');
  const wingL = mkWing('L');

  // Olhos grandes escuros com pupila e brilho, um pivô por olho no
  // centro dele: piscar/dormir achata em Y sem deslocar o olho.
  const ball = (w = 12, h = 9) => new THREE.SphereGeometry(1, w, h);
  const eyeGroups: any[] = [];
  for (const e of cfg.eyes) {
    const eye = new THREE.Group();
    eye.position.set(e.center[0], e.center[1], e.center[2]);
    const d = new THREE.Vector3(e.dir[0], e.dir[1], e.dir[2]).normalize();
    const parts: Part[] = [
      { geo: ball(12, 9), color: cfg.eyeColor, s: [cfg.eyeR, cfg.eyeR * 1.07, cfg.eyeR] },
      { geo: ball(9, 7), color: 0x14161c,
        p: [d.x * cfg.eyeR * 0.62, d.y * cfg.eyeR * 0.62, d.z * cfg.eyeR * 0.62], s: [cfg.eyeR * 0.52, cfg.eyeR * 0.58, cfg.eyeR * 0.52] },
      { geo: ball(7, 5), color: 0xffffff,
        p: [d.x * cfg.eyeR * 0.88, cfg.eyeR * 0.36, d.z * cfg.eyeR * 0.88],
        s: [cfg.eyeR * 0.23, cfg.eyeR * 0.23, cfg.eyeR * 0.23] },
    ];
    const mesh = new THREE.Mesh(mergeParts(parts), mat);
    mesh.castShadow = false;
    eye.add(mesh);
    head.add(eye);
    eyeGroups.push(eye);
  }

  // Orientações-alvo dos segmentos (referencial do corpo).
  const qFlightR = wingQuat(1, cfg.wingRestU, [1, 0.02, -0.05], [0, 0.72, 0.69]);
  const qFlightL = wingQuat(-1, cfg.wingRestU, [1, 0.02, -0.05], [0, 0.72, 0.69]);
  const qFoldInnerR = wingQuat(1, cfg.wingRestU, [0.14, -0.38, -0.92], [0.94, 0.02, -0.30]);
  const qFoldInnerL = wingQuat(-1, cfg.wingRestU, [0.14, -0.38, -0.92], [0.94, 0.02, -0.30]);
  // Ponta dobrada cruza pra trás sobre o rabo (cotovelo fecha depois).
  const qFoldOuterR = wingQuat(1, cfg.wingRestU, [-0.20, -0.16, -0.97], [0.90, 0.10, -0.38]);
  const qFoldOuterL = wingQuat(-1, cfg.wingRestU, [-0.20, -0.16, -0.97], [0.90, 0.10, -0.38]);
  const qUpR = wingQuat(1, cfg.wingRestU, [0.42, 0.90, 0.02], [0, 0.15, 0.99]);
  const qUpL = wingQuat(-1, cfg.wingRestU, [0.42, 0.90, 0.02], [0, 0.15, 0.99]);
  const qUpOuterR = wingQuat(1, cfg.wingRestU, [0.30, 0.95, -0.05], [0, 0.15, 0.99]);
  const qUpOuterL = wingQuat(-1, cfg.wingRestU, [0.30, 0.95, -0.05], [0, 0.15, 0.99]);
  const spineAxis = new THREE.Vector3(0, 0.72, 0.69).normalize();
  const dorsalAxis = new THREE.Vector3(0, 0.69, -0.72).normalize();
  const qTmp = new THREE.Quaternion(), qTmp2 = new THREE.Quaternion();
  const qFlap = new THREE.Quaternion(), qInnerInv = new THREE.Quaternion();

  group.scale.setScalar(sp.scale);
  const seed = Math.random() * 100;
  let flapPhase = Math.random() * 6;
  const sm = {
    flap: 0, rate: 1, fold: 0, spread: 0.3, pitch: 0,
    legs: 0, crouch: 0, recoil: 0, look: 0, swim: 0, sleep: 0,
    liftL: 0, liftR: 0, walk: 0, sweep: 0, eye: 0,
    headYaw: 0, headTilt: 0, headDrop: 0, headReach: 0,
    tailWag: 0, fluff: 0, hop: 0, shake: 0, roll: 0, bob: 0,
  };
  const approach = (cur: number, target: number, rate: number, dt: number) =>
    cur + (target - cur) * (1 - Math.exp(-rate * dt));
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const step = Math.min(dt, 0.05);
    sm.flap = approach(sm.flap, pose.flapAmount, 7, step);
    sm.rate = approach(sm.rate, pose.flapRate, 9, step);
    sm.fold = approach(sm.fold, pose.fold, 9.5, step);
    sm.spread = approach(sm.spread, pose.tailSpread, 6, step);
    sm.pitch = approach(sm.pitch, pose.bodyPitch, 8, step);
    sm.legs = approach(sm.legs, pose.legs, 11, step);
    sm.crouch = approach(sm.crouch, pose.crouch, 22, step);
    sm.recoil = approach(sm.recoil, pose.headRecoil, 16, step);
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

    const fold = sm.fold;
    const { shoulder, elbow } = foldCurves(fold);
    // Batida com descida mais forte que a subida (build 10); a ponta
    // atrasa ~0,85 rad em relação ao ombro (flexão do cotovelo).
    flapPhase += step * (3 + Math.min(sm.flap, 1) * 30) * sm.rate;
    const wave = Math.sin(flapPhase) + 0.16 * Math.sin(flapPhase * 2 - 0.6);
    const waveLag = Math.sin(flapPhase - 0.85)
      + 0.12 * Math.sin(flapPhase * 2 - 1.4);
    const glide = (1 - fold) * clamp01(1.15 - sm.flap * 1.7);
    const correction = Math.sin(t * 2.1 + seed) * 0.05 * glide;
    const flapAngle = wave * (0.06 + sm.flap * 0.74) * (1 - fold)
      + (0.17 + correction) * glide; // planeio em V leve
    const flexAngle = waveLag * (0.04 + sm.flap * 0.42) * (1 - fold)
      + 0.10 * glide;

    const setWing = (w: { inner: any; outer: any }, side: number, lift: number,
                     qFlight: any, qFoldInner: any, qFoldOuter: any,
                     qUp: any, qUpOuter: any) => {
      const liftK = lift * (0.35 + 0.65 * fold); // coçar levanta de verdade
      // Ombro: voo -> dobra (primeiro tempo) ou levanta pra coçar.
      qTmp.copy(qFlight).slerp(qFoldInner, shoulder * (1 - liftK * 0.94));
      if (liftK > 0.01) qTmp.slerp(qUp, liftK);
      qFlap.setFromAxisAngle(spineAxis,
        side * flapAngle * (1 - liftK * 0.8) + side * correction);
      w.inner.quaternion.copy(qFlap).multiply(qTmp);
      // Varredura pra trás no planeio rápido (referencial do corpo).
      qFlap.setFromAxisAngle(dorsalAxis, side * sm.sweep * (1 - fold) * 0.55);
      w.inner.quaternion.premultiply(qFlap);
      // Ponta: orientação-alvo no corpo (dobra no segundo tempo,
      // batida atrasada), convertida pro referencial do ombro.
      qTmp2.copy(qFlight).slerp(qFoldOuter, elbow * (1 - liftK * 0.9));
      if (liftK > 0.01) qTmp2.slerp(qUpOuter, liftK);
      qFlap.setFromAxisAngle(spineAxis,
        side * (flapAngle + flexAngle) * (1 - liftK * 0.8) + side * correction);
      qTmp2.premultiply(qFlap);
      qFlap.setFromAxisAngle(dorsalAxis, side * sm.sweep * (1 - fold) * 0.55);
      qTmp2.premultiply(qFlap);
      qInnerInv.copy(w.inner.quaternion).invert();
      w.outer.quaternion.copy(qInnerInv).multiply(qTmp2);
    };
    setWing(wingR, 1, sm.liftR, qFlightR, qFoldInnerR, qFoldOuterR, qUpR, qUpOuterR);
    setWing(wingL, -1, sm.liftL, qFlightL, qFoldInnerL, qFoldOuterL, qUpL, qUpOuterL);

    // Corpo: em pé pousado, horizontal voando/nadando; flare e susto
    // empinam, agachamento da decolagem inclina pra frente.
    const meshPitch = lerp(0.78, 0.10, fold)
      - sm.pitch * 0.55 * (1 - fold)
      + sm.crouch * 0.24 + sm.sleep * 0.10 + sm.swim * 0.55 * fold;
    pitchGroup.rotation.x = meshPitch
      + Math.sin(flapPhase - 0.5) * 0.04 * sm.flap * (1 - fold);
    const breatheRate = sm.sleep > 0.5 ? 1.5 : 2.7;
    const breathe = fold > 0.55
      ? Math.sin(t * breatheRate + seed) * (0.011 + sm.sleep * 0.018) : 0;
    const stretch = Math.cos(flapPhase - 0.4) * 0.03 * sm.flap * (1 - fold);
    const squash = pose.squash; // squash + overshoot vêm da pose
    body.rotation.z = pose.bank * 0.55 + sm.roll + sm.shake * 0.07
      + Math.sin(t * 1.55 + seed) * 0.028 * glide;
    body.scale.set(
      1 + squash * 0.14 + sm.fluff * 0.1 + breathe - stretch * 0.7,
      1 - squash * 0.22 - sm.sleep * 0.09 + sm.fluff * 0.06 + stretch,
      1 + squash * 0.1 + sm.fluff * 0.07 + breathe * 0.6 - stretch * 0.5);
    const waveBob = sm.swim > 0.05
      ? Math.sin(t * 1.9 + pose.walkPhase * 0.4) * 0.045 * sm.swim : 0;
    body.position.y = Math.sin(flapPhase - 0.7) * 0.05 * sm.flap * (1 - fold)
      - sm.swim * 0.13 - sm.sleep * 0.1 - sm.crouch * 0.14 - squash * 0.06
      + Math.abs(pose.legStep) * 0.03 + sm.bob * 0.05 * sm.walk
      + sm.hop * 0.38 + waveBob;
    body.position.z = -sm.recoil * 0.07 + sm.shake * 0.02;
    body.position.x = sm.shake * 0.025;

    // Cabeça: endireitada + vai-e-vem andando, gestos do
    // idle (olhar, coçar barriga/costas/embaixo da asa, ciscar),
    // susto e sono. Voando compensa a inclinação do corpo.
    const walking = sm.walk > 0.05 && fold > 0.5;
    const headThrust = walking
      ? Math.max(0, Math.sin(pose.walkPhase * 2 + 0.6)) * 0.17 * sm.walk
      : fold > 0.5 && pose.peck === 0 && pose.sleep < 0.3 && pose.headYaw === 0
        ? Math.max(0, Math.sin(t * 5.2 + seed)) * 0.04 : 0;
    const peck = pose.peck;
    head.position.set(
      cfg.headBaseX + Math.sin(sm.headYaw) * 0.07,
      cfg.headPivot[1] - peck * 0.27 - sm.headDrop * 0.58 + sm.recoil * 0.06
        - sm.sleep * 0.05
        + (walking ? Math.abs(Math.sin(pose.walkPhase * 2)) * 0.035 * sm.walk : 0)
        - Math.sin(flapPhase - 0.9) * 0.03 * sm.flap * (1 - fold),
      cfg.headPivot[2] + headThrust - sm.recoil * 0.20 - peck * 0.04 + sm.headReach * 0.82);
    head.rotation.order = 'YXZ';
    head.rotation.y = cfg.headStraighten + sm.headYaw * 0.88;
    head.rotation.z = sm.headTilt + sm.shake * 0.16;
    head.rotation.x = lerp(-0.34, 0.02, fold)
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
    tail.scale.x = 0.72 + spread * 0.5;
    tail.rotation.x = lerp(-0.14, 0.04, fold) + spread * 0.22
      + Math.sin(flapPhase - 1.1) * 0.05 * sm.flap * (1 - fold)
      + sm.swim * 0.2 - sm.sleep * 0.1 + sm.crouch * 0.12;
    tail.rotation.y = sm.tailWag * 0.4 + sm.shake * 0.14
      + Math.sin(t * 1.7 + seed) * 0.04 * glide;
    tail.rotation.z = sm.tailWag * 0.15 - pose.bank * 0.12 * (1 - fold);

    // Pernas do modelo: sempre presentes (sem pop de visibilidade);
    // recolhidas voando, prontas no flare, passo alternado andando,
    // pulinho no idle/decolagem. Nadando recolhem sob o corpo.
    const setLeg = (leg: any, phaseOff: number, stepSign: number) => {
      const ph = pose.walkPhase + phaseOff;
      const swing = Math.sin(ph) * 0.62 * sm.walk;
      const lift = Math.max(0, Math.cos(ph)) * sm.walk;
      leg.rotation.x = (1 - fold) * (1.25 + cfg.legTuck - 1.85 * sm.legs)
        - swing + pose.legStep * 0.5 * stepSign
        - lift * 0.5 - sm.hop * 0.4 + sm.crouch * 0.25 + sm.swim * 0.9;
      leg.position.y = cfg.legPivotY + lift * 0.09 + sm.hop * 0.04;
    };
    setLeg(legR, 0, 1);
    setLeg(legL, Math.PI, -1);
  };
  return {
    group, wingL: wingL.inner, wingR: wingR.inner, head, body,
    animate, kind: cfg.kind,
  };
}
