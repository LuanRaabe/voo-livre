// Pombo Hunyuan corrigido (build 12).
//
// A build 11 segmentava a malha com cortes secos: pedaço da cabeça
// ficava preso no corpo e na asa esquerda, a raiz da asa ficava no
// corpo (parecia o modelo antigo aparecendo durante a animação) e
// cada parte era uma casca aberta — ao girar cabeça/asa, o corte
// abria e dava pra ver através (rosto "transparente"). Os olhos
// também estavam posicionados no referencial do corpo, não no da
// cabeça virada da referência, e piscar achatava a malha dos olhos
// em volta do pivô do pescoço (eles escorregavam pelo rosto).
//
// Build 12: mesma malha gerada, re-segmentada com sobreposição
// (saia) em todas as juntas e tampas fechando cada parte
// (pigeonData.ts); cabeça inteira num pivô só; asas em dois
// segmentos (ombro + ponta) pra batida com atraso de ponta e dobra
// em dois tempos; sem esferas de cobertura procedurais; olhos
// grandes simétricos no referencial da cabeça, cada um com pivô
// próprio pra piscar/dormir sem sair do lugar. Só este modelo
// existe no caminho do pombo (jogador e bots) em todos os estados.
import type { Species } from './species';
import type { BirdPose } from './animation';
import { foldCurves, blinkAmount } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { mergeParts, Part } from '../world/mergeGeo';
import { PIGEON_VERTS_B64, PIGEON_VERT_SCALE, PIGEON_PARTS } from './pigeonData';

const MESH_SCALE = 0.68; // envergadura final ~0,95 m com sp.scale 0,52
// A referência tem a cabeça virada ~35° pra esquerda do corpo
// (bico em x=-0,31); endireitar gira a cabeça inteira no pivô do
// pescoço e o deslocamento em x recentra cabeça/bico/olhos.
export const HEAD_STRAIGHTEN = 0.70;
export const HEAD_BASE_X = 0.05;

// Olhos simétricos no referencial da cabeça virada: centro da
// cabeça (-0,065, 0,43, 0,43), frente (-0,573, 0, 0,819) e lado
// (0,819, 0, 0,573); centro do olho = centro + frente*0,175 ±
// lado*0,145 + cima*0,075, relativo ao pivô da cabeça (0, 0,23,
// 0,46). Depois de endireitar, os dois olhos ficam à mesma altura,
// equidistantes do bico — conferido em render frontal e 3/4.
export const PIGEON_EYES = [
  { center: [-0.052, 0.275, 0.208], dir: [0.06, 0.08, 0.99] },
  // Esquerdo um pouco à frente/acima: a malha tem uma crista sobre
  // esse olho e, no centro simétrico exato, ela o cobria de frente.
  { center: [-0.290, 0.285, 0.048], dir: [-0.95, 0.08, 0.28] },
] as const;

function decodeB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// Geometrias e material compartilhados entre jogador e bots (clone
// barato: cada instância só cria Groups/Meshes sobre a mesma malha).
let geoCache: Record<string, any> | null = null;
let matCache: any = null;
function partGeometries(): Record<string, any> {
  if (geoCache) return geoCache;
  const raw = decodeB64(PIGEON_VERTS_B64);
  const q = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
  const verts = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) verts[i] = q[i] / PIGEON_VERT_SCALE;
  geoCache = {};
  const srgb = new THREE.Color();
  for (const [name, part] of Object.entries(PIGEON_PARTS)) {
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
      // Cor da malha é sRGB; sem converter, o renderer trata como
      // linear e o pombo sai escuro/lavado (build 11).
      srgb.setRGB(cols[f] / 255, cols[f + 1] / 255, cols[f + 2] / 255,
        THREE.SRGBColorSpace);
      col[c * 3] = srgb.r; col[c * 3 + 1] = srgb.g; col[c * 3 + 2] = srgb.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    geoCache[name] = geo;
  }
  return geoCache;
}
function pigeonMaterial(): any {
  if (!matCache) matCache = new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.72, metalness: 0.02,
    transparent: false, opacity: 1, depthWrite: true, side: THREE.FrontSide,
  });
  return matCache;
}

// Orientação da asa por base: u = envergadura, v = borda de ataque,
// n = normal da asa. Repouso é a pose da referência (V levantado);
// voo deita a envergadura na horizontal; dobra aponta a ponta pra
// trás junto ao flanco/costas, normal pra fora.
function wingQuat(side: number, uT: number[], nT: number[]): any {
  const mir = (v: number[]) => new THREE.Vector3(side * v[0], v[1], v[2]);
  const u0 = mir([0.62, 0.78, 0.02]).normalize();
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

export function createPigeon(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  const shadow = opts.shadow !== false;
  const geos = partGeometries();
  const mat = pigeonMaterial();
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);
  // pitchGroup inclina a malha (em pé -> voo horizontal) em torno do
  // centro do corpo; meshScale aplica a escala e o offset do pivô.
  const pitchGroup = new THREE.Group();
  pitchGroup.position.set(0, 0.04, 0);
  body.add(pitchGroup);
  const meshScale = new THREE.Group();
  meshScale.scale.setScalar(MESH_SCALE);
  meshScale.position.set(0, 0.068, -0.068);
  pitchGroup.add(meshScale);

  const mkPart = (name: string, parent: any = meshScale) => {
    const pivot = new THREE.Group();
    const [px, py, pz] = PIGEON_PARTS[name].pivot;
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
    const ip = PIGEON_PARTS[`wing${sideName}Inner`].pivot;
    const op = PIGEON_PARTS[`wing${sideName}Outer`].pivot;
    outer.position.set(op[0] - ip[0], op[1] - ip[1], op[2] - ip[2]);
    return { inner, outer };
  };
  const wingR = mkWing('R');
  const wingL = mkWing('L');

  // Olhos grandes laranja com pupila e brilho, um pivô por olho no
  // centro dele: piscar/dormir achata em Y sem deslocar o olho.
  const ball = (w = 12, h = 9) => new THREE.SphereGeometry(1, w, h);
  const eyeGroups: any[] = [];
  for (const e of PIGEON_EYES) {
    const eye = new THREE.Group();
    eye.position.set(e.center[0], e.center[1], e.center[2]);
    const d = new THREE.Vector3(e.dir[0], e.dir[1], e.dir[2]).normalize();
    const parts: Part[] = [
      { geo: ball(12, 9), color: 0xf06a12, s: [0.088, 0.094, 0.088] },
      { geo: ball(9, 7), color: 0x14161c,
        p: [d.x * 0.055, d.y * 0.055, d.z * 0.055], s: [0.046, 0.051, 0.046] },
      { geo: ball(7, 5), color: 0xffffff,
        p: [d.x * 0.078, 0.032, d.z * 0.078], s: [0.020, 0.020, 0.020] },
    ];
    const mesh = new THREE.Mesh(mergeParts(parts), mat);
    mesh.castShadow = false;
    eye.add(mesh);
    head.add(eye);
    eyeGroups.push(eye);
  }

  // Orientações-alvo dos segmentos (referencial do corpo).
  const qFlightR = wingQuat(1, [1, 0.02, -0.05], [0, 0.72, 0.69]);
  const qFlightL = wingQuat(-1, [1, 0.02, -0.05], [0, 0.72, 0.69]);
  const qFoldInnerR = wingQuat(1, [0.14, -0.38, -0.92], [0.94, 0.02, -0.30]);
  const qFoldInnerL = wingQuat(-1, [0.14, -0.38, -0.92], [0.94, 0.02, -0.30]);
  // Ponta dobrada cruza pra trás sobre o rabo (cotovelo fecha depois).
  const qFoldOuterR = wingQuat(1, [-0.20, -0.16, -0.97], [0.90, 0.10, -0.38]);
  const qFoldOuterL = wingQuat(-1, [-0.20, -0.16, -0.97], [0.90, 0.10, -0.38]);
  const qUpR = wingQuat(1, [0.42, 0.90, 0.02], [0, 0.15, 0.99]);
  const qUpL = wingQuat(-1, [0.42, 0.90, 0.02], [0, 0.15, 0.99]);
  const qUpOuterR = wingQuat(1, [0.30, 0.95, -0.05], [0, 0.15, 0.99]);
  const qUpOuterL = wingQuat(-1, [0.30, 0.95, -0.05], [0, 0.15, 0.99]);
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

    // Cabeça: endireitada + vai-e-vem de pombo andando, gestos do
    // idle (olhar, coçar barriga/costas/embaixo da asa, ciscar),
    // susto e sono. Voando compensa a inclinação do corpo.
    const walking = sm.walk > 0.05 && fold > 0.5;
    const headThrust = walking
      ? Math.max(0, Math.sin(pose.walkPhase * 2 + 0.6)) * 0.17 * sm.walk
      : fold > 0.5 && pose.peck === 0 && pose.sleep < 0.3 && pose.headYaw === 0
        ? Math.max(0, Math.sin(t * 5.2 + seed)) * 0.04 : 0;
    const peck = pose.peck;
    head.position.set(
      HEAD_BASE_X + Math.sin(sm.headYaw) * 0.07,
      0.23 - peck * 0.27 - sm.headDrop * 0.58 + sm.recoil * 0.06
        - sm.sleep * 0.05
        + (walking ? Math.abs(Math.sin(pose.walkPhase * 2)) * 0.035 * sm.walk : 0)
        - Math.sin(flapPhase - 0.9) * 0.03 * sm.flap * (1 - fold),
      0.46 + headThrust - sm.recoil * 0.20 - peck * 0.04 + sm.headReach * 0.82);
    head.rotation.order = 'YXZ';
    head.rotation.y = HEAD_STRAIGHTEN + sm.headYaw * 0.88;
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
      leg.rotation.x = (1 - fold) * (1.25 - 1.85 * sm.legs)
        - swing + pose.legStep * 0.5 * stepSign
        - lift * 0.5 - sm.hop * 0.4 + sm.crouch * 0.25 + sm.swim * 0.9;
      leg.position.y = -0.62 + lift * 0.09 + sm.hop * 0.04;
    };
    setLeg(legR, 0, 1);
    setLeg(legL, Math.PI, -1);
  };
  return {
    group, wingL: wingL.inner, wingR: wingR.inner, head, body,
    animate, kind: 'pombo-hunyuan',
  };
}
