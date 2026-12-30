// Galinha procedural do Gemini (portada de createGalinha() em
// personagens_voo_livre.html). Corpo facetado em formato de ovo
// com cor por face, crista vermelha em 3 lóbulos, barbelas, bico
// amarelo, olhos âmbar expressivos, cauda em leque de 7 penas,
// asas curtas e patas laranja com 3 dedos.
//
// Animações: idle, peck (ciscar/bicar), walk, takeoff, fly (voo
// curto e esforçado com rajadas), land, sleep, look e startle.
import type { Species } from './species';
import type { BirdPose, GeminiAnimState } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { STAND_HEIGHT } from './ground';
import { applyPerFaceColors, jitterGeo, solidGeo } from './geminiModel';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

// Altura de referência do modelo original (unidades do Canvas).
export const CHICKEN_HEIGHT_UNITS = 1.05;

type ChickenAnim =
  | 'idle'
  | 'peck'
  | 'walk'
  | 'takeoff'
  | 'fly'
  | 'land'
  | 'sleep'
  | 'look'
  | 'startle';

function mapChickenState(pose: BirdPose): ChickenAnim {
  const st = pose.animState as GeminiAnimState | undefined;
  if (st) {
    if (st === 'sleep') return 'sleep';
    if (st === 'peck') return 'peck';
    if (st === 'walk' || st === 'run') return 'walk';
    if (st === 'takeoff') return 'takeoff';
    if (st === 'fly' || st === 'glide' || st === 'bank' || st === 'dive') return 'fly';
    if (st === 'land' || st === 'flare') return 'land';
    if (st === 'look' || st === 'call' || st === 'preen') return 'look';
    if (st === 'startle' || st === 'hop') return 'startle';
    return 'idle';
  }
  if (pose.sleeping) return 'sleep';
  if ((pose.peck || 0) > 0.25) return 'peck';
  if ((pose.startle || 0) > 0.25) return 'startle';
  if ((pose.flapAmount || 0) > 0.25) return 'fly';
  if ((pose.walkAmount || 0) > 0.15) return 'walk';
  return 'idle';
}

export function createChickenGemini(
  sp: Species,
  opts: BirdModelOptions = {},
): BirdModel {
  const shadow = opts.shadow !== false;
  const phase = opts.phaseOffset || 0;

  const std = (o: any) => new THREE.MeshStandardMaterial({ flatShading: true, ...o });
  const matV = std({ vertexColors: true, roughness: 0.72, metalness: 0.04 });
  const matComb = std({ color: '#df2730', roughness: 0.55 });
  const matBeak = std({ color: '#f5a51c', roughness: 0.48 });
  const matOrange = std({ color: '#f07c13', roughness: 0.32 });
  const matPupil = std({ color: '#0f1216', roughness: 0.16 });
  const matGlint = std({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.6 });
  const matLeg = std({ color: '#f08219', roughness: 0.6 });

  const group = new THREE.Group();
  const root = new THREE.Group();
  // Normaliza para o porte da espécie no jogo (~0.45–0.55 m de altura).
  const scale = Math.max(0.42, (sp.wingspan * sp.scale) / 1.15) * 0.95;
  root.scale.setScalar(scale);
  group.add(root);

  const standY = 0.44;
  const body = new THREE.Group();
  body.position.y = -STAND_HEIGHT / scale;
  root.add(body);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, standY, 0);
  body.add(bodyPivot);

  // Corpo rechonchudo em formato de ovo/pera.
  const bGeo = jitterGeo(new THREE.IcosahedronGeometry(0.36, 2), 0.014, 1.2);
  const bp = bGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    let x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
    const yn = y / 0.36;
    x *= 0.96 - yn * 0.14;
    y *= 1.18;
    z *= 1.02 - yn * 0.12;
    bp.setXYZ(i, x, y, z);
  }
  bGeo.computeVertexNormals();
  const torso = new THREE.Mesh(
    applyPerFaceColors(
      bGeo,
      (c: any) => new THREE.Color(c.y > 0.18 ? '#f4f7fa' : '#e2e9f0'),
      0.025,
    ),
    matV,
  );
  torso.castShadow = shadow;
  torso.receiveShadow = shadow;
  bodyPivot.add(torso);

  // Cabeça encaixada no topo do corpo.
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.42, 0.09);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(
    solidGeo(jitterGeo(new THREE.IcosahedronGeometry(0.185, 2), 0.008, 3.1), '#f2f6fa', 0.022),
    matV,
  );
  head.scale.set(0.96, 1.04, 1.0);
  head.castShadow = shadow;
  head.receiveShadow = shadow;
  headPivot.add(head);

  // Crista vermelha com 3 lóbulos.
  const combDefs: [number, number, number, number, number][] = [
    [0, 0.22, -0.02, 0.055, 1.25],
    [0, 0.19, 0.06, 0.048, 1.1],
    [0, 0.18, -0.09, 0.044, 1.05],
  ];
  for (const [x, y, z, r, sy] of combDefs) {
    const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), matComb);
    lobe.position.set(x, y, z);
    lobe.scale.set(0.62, sy, 1.0);
    lobe.castShadow = shadow;
    headPivot.add(lobe);
  }

  // Bico amarelo curto (superior e inferior).
  const upperBeakGeo = new THREE.ConeGeometry(0.062, 0.13, 5);
  upperBeakGeo.rotateX(Math.PI / 2 + 0.18);
  const upperBeak = new THREE.Mesh(upperBeakGeo, matBeak);
  upperBeak.position.set(0, -0.015, 0.205);
  upperBeak.castShadow = shadow;
  headPivot.add(upperBeak);

  const lowerBeakGeo = new THREE.ConeGeometry(0.048, 0.095, 5);
  lowerBeakGeo.rotateX(Math.PI / 2 + 0.05);
  const lowerBeak = new THREE.Mesh(lowerBeakGeo, matBeak);
  lowerBeak.position.set(0, -0.052, 0.18);
  headPivot.add(lowerBeak);

  // Barbelas vermelhas sob o bico.
  for (const wx of [-0.028, 0.028]) {
    const w = new THREE.Mesh(new THREE.IcosahedronGeometry(0.036, 1), matComb);
    w.scale.set(0.75, 1.2, 0.7);
    w.position.set(wx, -0.095, 0.165);
    headPivot.add(w);
  }

  // Olhos âmbar expressivos com pupila e brilho.
  const eyeGroups: any[] = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(s * 0.128, 0.035, 0.122);
    eg.rotation.y = s * 0.56;
    eg.add(new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), matOrange));
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), matPupil);
    p.position.set(s * 0.004, 0, 0.034);
    eg.add(p);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), matGlint);
    gl.position.set(s * 0.015, 0.018, 0.068);
    eg.add(gl);
    headPivot.add(eg);
    eyeGroups.push(eg);
  }

  // Cauda em leque de 7 penas cinza-brancas.
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.02, -0.34);
  bodyPivot.add(tailPivot);
  for (let i = 0; i < 7; i++) {
    const n = (i / 6) * 2 - 1;
    const tfGeo = new THREE.ConeGeometry(0.075, 0.28, 5);
    tfGeo.rotateX(-Math.PI / 2 - 0.35);
    const tf = new THREE.Mesh(
      solidGeo(tfGeo, i % 2 === 0 ? '#aeb9c7' : '#cad4df', 0.03),
      matV,
    );
    tf.position.set(n * 0.08, Math.abs(n) * -0.03 + 0.04, -0.10);
    tf.rotation.y = n * 0.42;
    tf.scale.set(0.95, 0.48, 1.0);
    tf.castShadow = shadow;
    tailPivot.add(tf);
  }

  // Asas curtas e rechonchudas (3 penas por lado).
  const makeWing = (s: number) => {
    const wp = new THREE.Group();
    wp.position.set(s * 0.31, 0.08, 0.0);
    const base = new THREE.Mesh(
      solidGeo(
        jitterGeo(new THREE.IcosahedronGeometry(0.16, 2), 0.008, s > 0 ? 5 : 8),
        '#e6ecf2',
        0.028,
      ),
      matV,
    );
    base.scale.set(0.55, 0.85, 1.35);
    base.position.set(s * 0.06, -0.06, -0.05);
    base.castShadow = shadow;
    wp.add(base);
    for (let i = 0; i < 3; i++) {
      const fGeo = new THREE.ConeGeometry(0.052, 0.22, 4);
      fGeo.rotateZ(s * -1.1);
      const f = new THREE.Mesh(solidGeo(fGeo, '#cbd5e1', 0.025), matV);
      f.position.set(s * (0.11 + i * 0.025), -0.12 + i * 0.025, -0.06 - i * 0.055);
      f.scale.set(0.9, 1.0, 0.6);
      wp.add(f);
    }
    bodyPivot.add(wp);
    return wp;
  };
  const wingL = makeWing(1);
  const wingR = makeWing(-1);

  // Patas laranja curtas com 3 dedos.
  const makeLeg = (s: number) => {
    const hip = new THREE.Group();
    hip.position.set(s * 0.13, -0.29, 0.01);
    bodyPivot.add(hip);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.16, 6), matLeg);
    shin.position.y = -0.08;
    shin.castShadow = shadow;
    hip.add(shin);
    const foot = new THREE.Group();
    foot.position.y = -0.15;
    hip.add(foot);
    for (const a of [-0.45, 0, 0.45]) {
      const toe = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.012, 0.12, 5), matLeg);
      toe.rotation.x = Math.PI / 2;
      toe.rotation.z = -a;
      toe.position.set(Math.sin(a) * 0.055, 0.01, Math.cos(a) * 0.055);
      foot.add(toe);
    }
    return { hip, foot };
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  let lastAnim: ChickenAnim = 'idle';
  let stateTime = 0;

  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const pt = t + phase;
    const anim = mapChickenState(pose);
    if (anim !== lastAnim) {
      lastAnim = anim;
      stateTime = 0;
    } else {
      stateTime += Math.max(0, dt);
    }
    const smooth = dt > 0 ? 1 - Math.exp(-11 * dt) : 1;

    let y = standY;
    let bPitch = 0;
    let bRoll = (pose.bank || 0) * -0.45;
    let hX = 0;
    let hY = 0;
    let hZ = 0;
    let wFlap = 0.2;
    let legLRot = 0;
    let legRRot = 0;
    let eyeScaleY = 1;
    let legS = 1;

    if (anim === 'idle') {
      y = standY + Math.sin(pt * 2.4) * 0.01;
      hY = Math.sin(pt * 1.1) * 0.45;
      hZ = Math.sin(pt * 0.8) * 0.08;
      wFlap = 0.18 + Math.sin(pt * 2.2) * 0.03;
      const blink = pt % 3.8;
      if (blink > 3.65) eyeScaleY = 0.12;
    } else if (anim === 'look') {
      y = standY + Math.sin(pt * 2.8) * 0.012;
      hY = Math.sin(pt * 2.1) * 0.72;
      hZ = Math.sin(pt * 1.4) * 0.14;
      wFlap = 0.2 + Math.sin(pt * 2.4) * 0.04;
    } else if (anim === 'peck') {
      const tap = Math.max(0, Math.sin(stateTime * 8.5));
      bPitch = 0.22 + tap * 0.1;
      hX = 0.65 + tap * 0.35;
      hY = Math.sin(stateTime * 1.8) * 0.16;
      y = standY - 0.03;
    } else if (anim === 'walk') {
      const p = pt * 8.2;
      y = standY + Math.abs(Math.sin(p)) * 0.03;
      bRoll += Math.sin(p) * 0.11;
      hX = Math.sin(p * 2) * 0.16;
      legLRot = Math.sin(p) * 0.55;
      legRRot = -Math.sin(p) * 0.55;
      wFlap = 0.24 + Math.abs(Math.sin(p)) * 0.06;
    } else if (anim === 'startle') {
      const u = clamp(stateTime / 0.55, 0, 1);
      y = standY + Math.sin(u * Math.PI) * 0.28;
      bPitch = -0.25 * Math.sin(u * Math.PI);
      wFlap = 0.45 + Math.sin(pt * 32) * 0.9;
      legLRot = 0.45;
      legRRot = -0.35;
    } else if (anim === 'takeoff') {
      const u = pose.animProgress >= 0 ? clamp(pose.animProgress, 0, 1) : clamp(stateTime / 0.8, 0, 1);
      y = standY + easeOutCubic(u) * 0.12 + Math.sin(pt * 26) * 0.04;
      bPitch = -0.35 * (1 - u);
      wFlap = 0.5 + Math.sin(pt * 28) * 0.95;
      legLRot = 0.6;
      legRRot = 0.6;
    } else if (anim === 'fly') {
      // Voo curto e esforçado: rajadas rápidas seguidas de leve queda.
      const burst = Math.sin(pt * 2.2);
      const isTired = burst < -0.15;
      y = standY + burst * 0.06 + Math.sin(pt * 26) * (isTired ? 0.015 : 0.03);
      bPitch = isTired ? 0.22 : -0.18;
      wFlap = isTired
        ? 0.55 + Math.sin(pt * 6) * 0.1
        : 0.5 + Math.sin(pt * 28) * 0.95;
      legLRot = 0.85;
      legRRot = 0.85;
    } else if (anim === 'land') {
      const u = pose.animProgress >= 0 ? clamp(pose.animProgress, 0, 1) : clamp(stateTime / 0.75, 0, 1);
      y = lerp(standY + 0.12, standY, easeOutCubic(u));
      bPitch = -0.3 * (1 - u);
      wFlap = lerp(0.8 + Math.sin(pt * 24) * 0.7, 0.18, u);
      legLRot = lerp(-0.5, 0, u);
      legRRot = legLRot;
    } else if (anim === 'sleep') {
      y = 0.24 + Math.sin(pt * 1.4) * 0.008;
      hY = 0.45;
      hX = 0.22;
      wFlap = 0.05;
      eyeScaleY = 0.1;
      legS = 0.08;
    }

    bodyPivot.position.y = lerp(bodyPivot.position.y, y, smooth);
    bodyPivot.rotation.x = lerp(bodyPivot.rotation.x, bPitch, smooth);
    bodyPivot.rotation.z = lerp(bodyPivot.rotation.z, bRoll, smooth);
    headPivot.rotation.set(
      lerp(headPivot.rotation.x, hX, smooth),
      lerp(headPivot.rotation.y, hY, smooth),
      lerp(headPivot.rotation.z, hZ, smooth),
    );
    wingL.rotation.z = wFlap;
    wingR.rotation.z = -wFlap;
    tailPivot.rotation.x = Math.sin(pt * (anim === 'walk' ? 8.2 : 2.1)) * 0.06;
    legL.hip.rotation.x = legLRot;
    legR.hip.rotation.x = legRRot;
    const ns = lerp(legL.hip.scale.x, legS, smooth);
    legL.hip.scale.setScalar(ns);
    legR.hip.scale.setScalar(ns);
    for (const e of eyeGroups) {
      e.scale.y = lerp(e.scale.y, eyeScaleY, 0.35);
    }
  };

  animate(0, {
    animState: 'idle', animAmount: 1, animProgress: -1,
    flapAmount: 0, bank: 0, walkAmount: 0,
  } as BirdPose, 0);

  return {
    group,
    wingL,
    wingR,
    head: headPivot,
    body,
    animate,
    kind: 'galinha',
  };
}
