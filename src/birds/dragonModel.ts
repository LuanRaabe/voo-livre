// Dragãozinho procedural do Procedural (build 90, refeito na 91
// porque a fonte da 90 nunca subiu pro GitHub — só o bundle
// publicado tinha o dragão; o HTML original está em
// referencias/dragao-procedural-original.html).
//
// Geometria e animações são as do Canvas dele (corpo facetado
// com cor por face, cabeça larga de gato, orelhas varridas pra
// trás, cauda de lagarto em 4 segmentos, pernas quadrúpedes
// com cotovelo/joelho, estados idle/walk/run/jump/look/roar/
// takeoff/fly/glide/bank/dive/flare/startle/land/sleep com os
// tempos dele). O jogo só diz o estado (pose.animState).
//
// Asa em 3 segmentos articulados dobrando em Z, como o Luan
// desenhou: a primeira versão do HTML tinha 2 dobras e a nossa
// adaptação dividiu a parte azul (builds 90–92); na build 93 o
// Luan trouxe o HTML novo do Procedural já com as 3 juntas dele —
// segmento 1 estreito (0,36), segmento 2 alargando (0,52) e a
// ponta amarela recortada (1,12) — e a asa passou a ser a dele
// sem adaptação: aberta, a ponta dobra +15° extras no ponto
// mais baixo da batida e 0° no mais alto; fechada, dobra em Z
// sanfona (ombro varre pra trás, cotovelo −2,18, ponta +2,52).
// O HTML antigo ficou em referencias/dragao-procedural-2segmentos-
// original.html; o resto do modelo/animações não mudou.
import type { Species } from './species';
import type { BirdPose, ProceduralAnimState } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { STAND_HEIGHT } from './ground';
import {
  applyPerFaceColors, jitterGeo, solidGeo, noteTexture,
} from './proceduralModel';
import {
  computeAvianStroke, zeroStroke, type WingStroke,
} from './proceduralAnimations';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

// Envergadura da asa: 3 segmentos por lado (unidades do Canvas).
export const DRAGON_WING_SEGMENTS = [0.36, 0.52, 1.12];
export const DRAGON_SPAN_UNITS =
  2 * (0.16 + DRAGON_WING_SEGMENTS[0] + DRAGON_WING_SEGMENTS[1]
    + DRAGON_WING_SEGMENTS[2]);

type DragonAnim = 'idle' | 'walk' | 'run' | 'jump' | 'look' | 'roar'
  | 'takeoff' | 'fly' | 'glide' | 'bank' | 'dive' | 'flare'
  | 'startle' | 'land' | 'sleep' | 'swim';
// Frequência da batida por estado (rad/s, do Canvas do dragão).
const FLAP_FREQ: Partial<Record<DragonAnim, number>> = {
  takeoff: 11.2, fly: 8.6, bank: 7.8, flare: 12.2,
  startle: 14.5, land: 10.6,
};

interface DragonFrame {
  y: number; refY: number;
  bPitch: number; bRoll: number; bYaw: number;
  nX: number; hX: number; hY: number; hZ: number; jawOpen: number;
  wingOpen: number; bankTilt: number; torsoScale: number;
  tailWaveAmp: number; tailWaveFreq: number; tailCurlBoost: number;
  stroke: WingStroke;
  legs: [number, number, number][]; // FL, FR, BL, BR (hip, joint, paw)
  sleeping: boolean;
  burstU: number; // -1 sem burst; senão progresso do susto
  roarT: number;  // -1 sem brasas
}

export function createDragonProcedural(sp: Species,
                                   opts: BirdModelOptions = {}): BirdModel {
  const shadow = opts.shadow !== false;
  const std = (o: any) => new THREE.MeshStandardMaterial(
    { flatShading: true, ...o });
  const matV = std({ vertexColors: true, roughness: 0.72, metalness: 0.04 });
  const matGreenDark = std({ color: '#1b7f3a', roughness: 0.76 });
  const matCream = std({ color: '#f2e5bd', roughness: 0.80 });
  const matWingMem = std({
    color: '#24994a', roughness: 0.62, side: THREE.DoubleSide,
  });
  const matMouth = std({ color: '#a83645', roughness: 0.72 });
  const matTongue = std({ color: '#e56f7e', roughness: 0.60 });
  const matTooth = std({ color: '#fbf7eb', roughness: 0.45 });
  const matOrange = std({ color: '#f08219', roughness: 0.28 });
  const matPupil = std({ color: '#0f1216', roughness: 0.16 });
  const matGlint = std({
    color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.6,
  });
  const matEyeClosed = std({ color: '#1b2028', roughness: 0.4 });
  const mesh = (geo: any, mat: any = matV): any => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    return m;
  };

  const group = new THREE.Group();
  const scale = (sp.wingspan * sp.scale) / DRAGON_SPAN_UNITS;
  group.scale.setScalar(scale);
  const body = new THREE.Group();
  body.position.y = -STAND_HEIGHT / scale;
  group.add(body);
  const standY = 0.48;
  const cruiseH = 2.0;
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, standY, 0);
  body.add(bodyPivot);

  // Torso esmeralda com peito/barriga creme contínuos.
  const tGeo = jitterGeo(new THREE.IcosahedronGeometry(0.41, 3), 0.011, 2.3);
  tGeo.scale(0.69, 0.65, 1.44);
  const tPos = tGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    let x = tPos.getX(i), y = tPos.getY(i), z = tPos.getZ(i);
    const waist = Math.exp(-Math.pow((z + 0.12) / 0.34, 2));
    y += waist * 0.025;
    x *= 1 - waist * 0.08;
    if (z > 0.22) y += (z - 0.22) * 0.08;
    if (z < -0.28) {
      const k = 1 - Math.min(0.32, (-z - 0.28) * 0.52);
      x *= k; y *= k;
    }
    tPos.setXYZ(i, x, y, z);
  }
  tGeo.computeVertexNormals();
  const torsoMesh = mesh(applyPerFaceColors(tGeo, (c: any) => {
    const isChest = c.z > 0.22 && Math.abs(c.x) < 0.19 && c.y < 0.20;
    const isBelly = c.y < -0.05 && Math.abs(c.x) < 0.19 && c.z > -0.44;
    if (isChest || isBelly) return new THREE.Color('#f2e5bd');
    return new THREE.Color(c.y > 0.14 ? '#2fc15a' : c.y > 0 ? '#26a84d' : '#1f8e40');
  }, 0.034));
  bodyPivot.add(torsoMesh);
  for (let i = 0; i < 4; i++) {
    const bump = mesh(new THREE.ConeGeometry(0.030, 0.072, 4), matCream);
    bump.position.set(0, 0.27 - i * 0.018, 0.24 - i * 0.18);
    bump.rotation.x = -0.35;
    bodyPivot.add(bump);
  }

  // Pescoço e cabeça larga de gato.
  const neckBasePos = { y: 0.09, z: 0.37 };
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, neckBasePos.y, neckBasePos.z);
  bodyPivot.add(neckPivot);
  const neckBall = mesh(applyPerFaceColors(
    new THREE.IcosahedronGeometry(0.23, 2),
    (c: any) => new THREE.Color(c.z > 0.06 && c.y < 0.08 ? '#f2e5bd' : '#26a84d'),
    0.03));
  neckBall.scale.set(0.95, 0.88, 1.05);
  neckPivot.add(neckBall);
  const neck = mesh(applyPerFaceColors(
    new THREE.CylinderGeometry(0.175, 0.245, 0.38, 8),
    (c: any) => new THREE.Color(c.z > 0.06 && Math.abs(c.x) < 0.14 ? '#f2e5bd' : '#26a84d'),
    0.03));
  neck.position.set(0, 0.14, 0.05);
  neck.rotation.x = 0.26;
  neckPivot.add(neck);
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.31, 0.11);
  neckPivot.add(headPivot);
  const hGeo = jitterGeo(new THREE.IcosahedronGeometry(0.285, 2), 0.010, 4.4);
  hGeo.scale(1.26, 0.78, 1.08);
  headPivot.add(mesh(applyPerFaceColors(hGeo, (c: any) =>
    new THREE.Color(c.y > 0.10 ? '#34c960' : c.y < -0.10 ? '#229644' : '#29b352'),
  0.032)));
  const snoutGeo = jitterGeo(new THREE.IcosahedronGeometry(0.165, 2), 0.005, 6.2);
  snoutGeo.scale(1.22, 0.56, 0.96);
  const snout = mesh(solidGeo(snoutGeo, '#30bf5a'));
  snout.position.set(0, -0.048, 0.215);
  headPivot.add(snout);
  for (const s of [-1, 1]) {
    const nostril = mesh(new THREE.SphereGeometry(0.016, 6, 6), matGreenDark);
    nostril.position.set(s * 0.068, -0.012, 0.345);
    nostril.scale.set(0.95, 0.68, 1.1);
    headPivot.add(nostril);
  }
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.105, 0.16);
  headPivot.add(jawPivot);
  const mouthCavity = mesh(new THREE.BoxGeometry(0.19, 0.062, 0.095), matMouth);
  mouthCavity.position.set(0, -0.008, 0.05);
  jawPivot.add(mouthCavity);
  const tongue = mesh(new THREE.SphereGeometry(0.054, 8, 6), matTongue);
  tongue.scale.set(1.18, 0.42, 1.0);
  tongue.position.set(0, -0.028, 0.08);
  jawPivot.add(tongue);
  for (const fx of [-0.064, 0.064]) {
    const fang = mesh(new THREE.ConeGeometry(0.012, 0.028, 4), matTooth);
    fang.rotation.x = Math.PI;
    fang.position.set(fx, -0.092, 0.26);
    headPivot.add(fang);
  }
  const openEyes: any[] = [], closedEyes: any[] = [];
  for (const s of [-1, 1]) {
    const earMain = mesh(new THREE.ConeGeometry(0.062, 0.36, 5), matGreenDark);
    earMain.scale.set(1.0, 1.0, 0.55);
    earMain.position.set(s * 0.22, 0.16, -0.18);
    earMain.rotation.set(-1.12, s * -0.22, s * -0.44);
    headPivot.add(earMain);
    const earSide = mesh(new THREE.ConeGeometry(0.044, 0.22, 4), matGreenDark);
    earSide.scale.set(1.0, 1.0, 0.52);
    earSide.position.set(s * 0.30, 0.05, -0.14);
    earSide.rotation.set(-0.98, s * -0.18, s * -1.08);
    headPivot.add(earSide);
    const browNub = mesh(new THREE.ConeGeometry(0.026, 0.095, 4), matCream);
    browNub.position.set(s * 0.13, 0.20, -0.06);
    browNub.rotation.set(-0.78, 0, s * -0.28);
    headPivot.add(browNub);
    const eg = new THREE.Group();
    eg.position.set(s * 0.205, 0.042, 0.178);
    eg.rotation.y = s * 0.48;
    headPivot.add(eg);
    const openG = new THREE.Group();
    const iris = mesh(new THREE.SphereGeometry(0.088, 16, 14), matOrange);
    iris.scale.set(1.04, 0.94, 0.85);
    iris.castShadow = false;
    openG.add(iris);
    const pupil = mesh(new THREE.SphereGeometry(0.058, 12, 10), matPupil);
    pupil.scale.set(0.86, 1.05, 0.85);
    pupil.position.set(s * 0.005, 0, 0.036);
    pupil.castShadow = false;
    openG.add(pupil);
    const gl1 = mesh(new THREE.SphereGeometry(0.024, 8, 8), matGlint);
    gl1.position.set(s * 0.018, 0.026, 0.072);
    gl1.castShadow = false;
    openG.add(gl1);
    const gl2 = mesh(new THREE.SphereGeometry(0.010, 6, 6), matGlint);
    gl2.position.set(s * -0.016, -0.018, 0.070);
    gl2.castShadow = false;
    openG.add(gl2);
    eg.add(openG);
    openEyes.push(openG);
    const arc = mesh(new THREE.TorusGeometry(0.062, 0.013, 6, 10, Math.PI),
      matEyeClosed);
    arc.position.set(0, -0.01, 0.045);
    arc.rotation.z = s * -0.15;
    arc.visible = false;
    eg.add(arc);
    closedEyes.push(arc);
  }

  // Cauda de lagarto em 4 segmentos, subindo pra trás.
  const tailSegs: any[] = [];
  const segSpecs = [
    { rFront: 0.180, rBack: 0.138, len: 0.30, yOff: -0.02, zOff: -0.46, basePitch: 0.12, hasBump: true },
    { rFront: 0.165, rBack: 0.122, len: 0.30, yOff: 0.02, zOff: -0.28, basePitch: 0.24, hasBump: true },
    { rFront: 0.122, rBack: 0.082, len: 0.29, yOff: 0.02, zOff: -0.28, basePitch: 0.30, hasBump: true },
    { rFront: 0.082, rBack: 0.048, len: 0.28, yOff: 0.015, zOff: -0.27, basePitch: 0.28, hasBump: false },
  ];
  let parentTail: any = bodyPivot;
  segSpecs.forEach((spec, idx) => {
    const piv = new THREE.Group();
    piv.position.set(0, spec.yOff, spec.zOff);
    piv.rotation.x = spec.basePitch;
    parentTail.add(piv);
    const g = new THREE.CylinderGeometry(spec.rBack, spec.rFront, spec.len, 7, 1);
    g.rotateX(Math.PI / 2);
    g.scale(1.12, 0.88, 1.0);
    g.translate(0, 0, -spec.len / 2 + 0.02);
    piv.add(mesh(applyPerFaceColors(g, (c: any) => new THREE.Color(
      c.y < -spec.rBack * 0.35 ? '#f2e5bd'
        : idx % 2 === 0 ? '#249b46' : '#29b352'), 0.032)));
    if (spec.hasBump) {
      const tb = mesh(new THREE.ConeGeometry(
        0.030 - idx * 0.004, 0.072 - idx * 0.01, 4), matCream);
      tb.position.set(0, (spec.rFront + spec.rBack) * 0.44, -spec.len * 0.48);
      tb.rotation.x = -0.32;
      piv.add(tb);
    }
    piv.userData.basePitch = spec.basePitch;
    tailSegs.push(piv);
    parentTail = piv;
  });
  const spade = mesh(
    new THREE.ConeGeometry(0.115, 0.24, 4).rotateX(-Math.PI / 2), matGreenDark);
  spade.scale.set(1.22, 0.38, 1.0);
  spade.position.set(0, 0, -0.32);
  parentTail.add(spade);
  const tipBump = mesh(new THREE.ConeGeometry(0.022, 0.055, 4), matCream);
  tipBump.position.set(0, 0.032, -0.22);
  tipBump.rotation.x = -0.25;
  parentTail.add(tipBump);

  // Asa de membrana em 3 juntas (HTML novo do Procedural, build 93).
  // Shape: x = envergadura pra fora, y = z (0 borda de ataque,
  // negativo borda de fuga); rotation.x = pi/2 deita no plano.
  const bone = (a: any, b: any, r0: number, r1: number,
                seg = 6): any => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const m = mesh(new THREE.CylinderGeometry(r1, r0, dir.length(), seg),
      matGreenDark);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), dir.normalize());
    return m;
  };
  const membrane = (shape: any, depth: number, y: number): any => {
    const m = mesh(new THREE.ExtrudeGeometry(shape,
      { depth, bevelEnabled: false }), matWingMem);
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    return m;
  };
  const [SEG1, SEG2] = DRAGON_WING_SEGMENTS;
  const makeDragonWing = (s: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * 0.16, 0.15, 0.16);
    bodyPivot.add(shoulder);
    // Junta 1 (ombro): segmento 1 estreito, colado no torso.
    const shape1 = new THREE.Shape();
    shape1.moveTo(0, 0.02);
    shape1.lineTo(s * SEG1, 0.02);
    shape1.lineTo(s * SEG1, -0.28);
    shape1.quadraticCurveTo(s * (SEG1 * 0.5), -0.30, 0, -0.34);
    shape1.closePath();
    shoulder.add(membrane(shape1, 0.010, 0.005));
    shoulder.add(bone(new THREE.Vector3(0, 0, 0.02),
      new THREE.Vector3(s * SEG1, 0, 0.02), 0.046, 0.036));
    // Junta 2 (cotovelo): segmento 2 alargando até a dobradiça.
    const elbow = new THREE.Group();
    elbow.position.set(s * SEG1, 0, 0);
    shoulder.add(elbow);
    const elbowSpar = mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.30, 5)
      .rotateX(Math.PI / 2), matGreenDark);
    elbowSpar.position.set(0, 0, -0.13);
    elbow.add(elbowSpar);
    const shape2 = new THREE.Shape();
    shape2.moveTo(s * 0.01, 0.012);
    shape2.quadraticCurveTo(s * (SEG2 * 0.45), 0.032, s * (SEG2 - 0.01), 0.088);
    shape2.lineTo(s * (SEG2 - 0.01), -0.76);
    shape2.quadraticCurveTo(s * (SEG2 * 0.52), -0.43, s * 0.01, -0.27);
    shape2.closePath();
    elbow.add(membrane(shape2, 0.010, 0.004));
    elbow.add(bone(new THREE.Vector3(0, 0, 0.02),
      new THREE.Vector3(s * SEG2, 0, 0.10), 0.036, 0.030));
    const hingeSpar = mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.88, 5)
      .rotateX(Math.PI / 2), matGreenDark);
    hingeSpar.position.set(s * SEG2, 0, -0.34);
    elbow.add(hingeSpar);
    const thumbClaw = mesh(new THREE.ConeGeometry(0.024, 0.09, 4), matCream);
    thumbClaw.rotation.x = Math.PI / 2 - 0.35;
    thumbClaw.position.set(s * SEG2, 0.02, 0.14);
    elbow.add(thumbClaw);
    // Junta 3 (ponta): segmento 3 amarelo recortado de morcego.
    const outerPivot = new THREE.Group();
    outerPivot.position.set(s * SEG2, 0, 0);
    elbow.add(outerPivot);
    const shape3 = new THREE.Shape();
    shape3.moveTo(s * 0.008, 0.088);
    shape3.quadraticCurveTo(s * 0.55, 0.01, s * 1.09, -0.45);
    shape3.quadraticCurveTo(s * 0.82, -0.67, s * 0.61, -0.90);
    shape3.quadraticCurveTo(s * 0.30, -0.77, s * 0.008, -0.76);
    shape3.closePath();
    outerPivot.add(membrane(shape3, 0.009, 0.003));
    outerPivot.add(bone(new THREE.Vector3(0, 0, 0.10),
      new THREE.Vector3(s * 0.62, 0, -0.92), 0.026, 0.016, 5));
    outerPivot.add(bone(new THREE.Vector3(0, 0, 0.10),
      new THREE.Vector3(s * 1.12, 0, -0.46), 0.028, 0.014, 5));
    return { shoulder, elbow, outerPivot, side: s };
  };
  const wingL = makeDragonWing(1);
  const wingR = makeDragonWing(-1);
  const wings = [wingL, wingR];

  const EXTRA_LOW_DEG = 15 * Math.PI / 180;
  const applyDragonWing = (wingOpen: number, stroke: WingStroke,
                           bankTilt = 0) => {
    const o = clamp(wingOpen, 0, 1);
    // 0 no ponto mais alto da batida, 1 no mais baixo: a ponta
    // dobra +15° extras em relação à parte interna.
    const lowMask = clamp((-stroke.shoulderFlap + 0.14) / 0.86, 0, 1);
    const yellowExtra = EXTRA_LOW_DEG * lowMask;
    for (const w of wings) {
      const s = w.side;
      // Dobra em Z sanfona mantendo a orientação de planeio.
      // Junta 1 (ombro): varre pra trás no plano do Z.
      w.shoulder.position.set(
        s * lerp(0.18, 0.16, o), 0.15, lerp(0.18, 0.16, o));
      w.shoulder.rotation.order = 'YXZ';
      w.shoulder.rotation.y = s * lerp(1.28, stroke.shoulderSweep, o);
      w.shoulder.rotation.z = s * lerp(0.24, stroke.shoulderFlap, o)
        + bankTilt;
      w.shoulder.rotation.x = lerp(-0.20, stroke.shoulderTwist, o);
      w.shoulder.scale.set(lerp(0.80, 1.0, o), 1.0, lerp(0.68, 1.0, o));
      // Junta 2 (cotovelo): 1ª dobra do Z, puxa a dobradiça pro corpo.
      w.elbow.rotation.order = 'YXZ';
      w.elbow.rotation.y = s * lerp(-2.18, stroke.elbowFlex * 0.45, o);
      w.elbow.rotation.z = 0;
      w.elbow.rotation.x = 0;
      // Junta 3 (ponta): 2ª dobra do Z, recolhe a ponta junto à cauda.
      w.outerPivot.position.set(s * SEG2, lerp(0.018, 0, o), 0);
      w.outerPivot.rotation.order = 'YXZ';
      w.outerPivot.rotation.y = s * lerp(2.52, 0, o);
      w.outerPivot.rotation.z = s * lerp(0, yellowExtra, o);
      w.outerPivot.rotation.x = 0;
      w.outerPivot.scale.set(lerp(0.74, 1.0, o), 1.0, lerp(0.64, 1.0, o));
    }
  };

  // Pernas quadrúpedes com cotovelo/joelho de verdade.
  const makeDragLeg = (x: number, z: number, isFront: boolean) => {
    const hip = new THREE.Group();
    hip.position.set(x, -0.10, z);
    bodyPivot.add(hip);
    const upperRTop = isFront ? 0.108 : 0.128;
    const upperRBot = isFront ? 0.090 : 0.100;
    hip.add(mesh(solidGeo(
      new THREE.IcosahedronGeometry(upperRTop * 1.05, 1), '#249b46')));
    const upper = mesh(solidGeo(new THREE.CylinderGeometry(
      upperRTop, upperRBot, 0.25, 6), '#229644'));
    upper.position.y = -0.105;
    hip.add(upper);
    const joint = new THREE.Group();
    joint.position.set(0, -0.18, 0);
    hip.add(joint);
    joint.add(mesh(solidGeo(
      new THREE.IcosahedronGeometry(upperRBot * 0.92, 1), '#27a94e')));
    const lower = mesh(solidGeo(new THREE.CylinderGeometry(
      upperRBot * 0.96, 0.088, 0.20, 6), '#249b46'));
    lower.position.y = -0.085;
    joint.add(lower);
    const paw = new THREE.Group();
    paw.position.set(0, -0.17, 0.03);
    joint.add(paw);
    const foot = mesh(solidGeo(
      new THREE.IcosahedronGeometry(0.088, 1), '#1f8e40'));
    foot.scale.set(1.08, 0.55, 1.32);
    foot.position.set(0, 0.005, 0.015);
    paw.add(foot);
    for (const cx of [-0.048, 0, 0.048]) {
      const claw = mesh(new THREE.ConeGeometry(0.022, 0.068, 4)
        .rotateX(Math.PI / 2), matCream);
      claw.position.set(cx, -0.008, 0.11);
      paw.add(claw);
    }
    return { hip, joint, paw, isFront };
  };
  const legs = [
    makeDragLeg(0.16, 0.29, true), makeDragLeg(-0.16, 0.29, true),
    makeDragLeg(0.17, -0.27, false), makeDragLeg(-0.17, -0.27, false),
  ];

  // Efeitos: escamas do susto, brasas do rugido, Zzz do sono.
  const burstGroup = new THREE.Group();
  burstGroup.visible = false;
  body.add(burstGroup);
  const burstColors = ['#2fc15a', '#f2e5bd', '#24994a', '#1b7f3a'];
  const burstGeo = new THREE.OctahedronGeometry(0.055, 0);
  const burstDefs = Array.from({ length: 16 }, (_, i) => ({
    angle: (i / 16) * Math.PI * 2,
    elev: ((i % 4) - 1.2) * 0.35,
    speed: 0.85 + (i % 4) * 0.25,
    delay: (i % 5) * 0.025,
  }));
  const burstBits = burstDefs.map((_, i) => {
    const m = new THREE.Mesh(burstGeo, new THREE.MeshStandardMaterial({
      color: burstColors[i % burstColors.length], flatShading: true,
      transparent: true, opacity: 0.95,
    }));
    burstGroup.add(m);
    return m;
  });
  const emberGroup = new THREE.Group();
  emberGroup.visible = false;
  body.add(emberGroup);
  const emberDefs = Array.from({ length: 10 }, (_, i) => ({
    phase: i * 0.1,
    side: (i % 2 === 0 ? 1 : -1) * (0.04 + (i % 3) * 0.03),
  }));
  const embers = emberDefs.map((_, i) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.048, 0),
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? '#ff922b' : '#ffd43b',
        transparent: true, opacity: 0.95,
      }));
    emberGroup.add(m);
    return m;
  });
  const zzzGroup = new THREE.Group();
  zzzGroup.visible = false;
  body.add(zzzGroup);
  const zzzDefs = [
    { glyph: 'z', color: '#1b7f3a', phase: 0.0, size: 0.18, xOff: 0.18 },
    { glyph: 'Z', color: '#166534', phase: 0.33, size: 0.24, xOff: 0.28 },
    { glyph: 'Z', color: '#14532d', phase: 0.66, size: 0.30, xOff: 0.38 },
  ];
  const zzzSprites = zzzDefs.map((d) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: noteTexture(d.glyph, d.color), transparent: true, depthTest: false,
    }));
    zzzGroup.add(sp);
    return sp;
  });

  // Frame do update() do Canvas do dragão, transcrito.
  const dragonFrame = (
    anim: DragonAnim, sT: number, t: number,
    opts: { progress?: number; glideBlend?: number; bankWave?: number;
            flapPhase: number },
  ): DragonFrame => {
    const f: DragonFrame = {
      y: standY, refY: standY, bPitch: 0, bRoll: 0, bYaw: 0,
      nX: 0, hX: 0, hY: 0, hZ: 0, jawOpen: 0,
      wingOpen: 0, bankTilt: 0, torsoScale: 1,
      tailWaveAmp: 0.22, tailWaveFreq: 2.0, tailCurlBoost: 0,
      stroke: zeroStroke(),
      legs: [[-0.10, 0.18, -0.08], [-0.10, 0.18, -0.08],
             [0.14, -0.24, 0.10], [0.14, -0.24, 0.10]],
      sleeping: anim === 'sleep', burstU: -1, roarT: -1,
    };
    const [fl, fr, bl, br] = f.legs;
    if (anim === 'idle') {
      f.y = standY + Math.sin(t * 2.0) * 0.012;
      f.hY = Math.sin(t * 0.9) * 0.26;
      f.hX = Math.sin(t * 1.4) * 0.04;
      f.wingOpen = 0.06;
    } else if (anim === 'walk' || anim === 'run') {
      const run = anim === 'run';
      const p = sT * (run ? 11.2 : 5.2);
      if (!run) {
        const sA = Math.sin(p), cA = Math.max(0, Math.cos(p));
        const sB = Math.sin(p + Math.PI), cB = Math.max(0, Math.cos(p + Math.PI));
        f.y = standY + Math.abs(Math.sin(p)) * 0.028;
        f.bPitch = Math.sin(p * 2) * 0.03;
        f.nX = 0.05 + Math.sin(p * 2) * 0.04;
        fl[0] = -sA * 0.36 - 0.08; fl[1] = 0.18 + cA * 0.56; fl[2] = -fl[0] - fl[1];
        br[0] = -sA * 0.34 + 0.12; br[1] = -0.24 - cA * 0.52; br[2] = -br[0] - br[1];
        fr[0] = -sB * 0.36 - 0.08; fr[1] = 0.18 + cB * 0.56; fr[2] = -fr[0] - fr[1];
        bl[0] = -sB * 0.34 + 0.12; bl[1] = -0.24 - cB * 0.52; bl[2] = -bl[0] - bl[1];
        f.wingOpen = 0.05;
        f.tailWaveAmp = 0.28; f.tailWaveFreq = 4.6;
      } else {
        const air = Math.max(0, Math.cos(p));
        f.y = standY + air * 0.14 - Math.max(0, -Math.cos(p)) * 0.05;
        f.bPitch = Math.sin(p - 0.5) * 0.18;
        f.nX = 0.14 - Math.sin(p - 0.3) * 0.10;
        f.hX = -0.10;
        const flP0 = Math.sin(p), frP0 = Math.sin(p + 0.26);
        const blP0 = Math.sin(p + Math.PI), brP0 = Math.sin(p + Math.PI + 0.26);
        fl[0] = -flP0 * 0.62 - 0.10; fl[1] = 0.24 + Math.max(0, Math.cos(p)) * 0.72; fl[2] = -fl[0] - fl[1];
        fr[0] = -frP0 * 0.62 - 0.10; fr[1] = 0.24 + Math.max(0, Math.cos(p + 0.26)) * 0.72; fr[2] = -fr[0] - fr[1];
        bl[0] = -blP0 * 0.64 + 0.12; bl[1] = -0.22 - Math.max(0, Math.cos(p + Math.PI)) * 0.68; bl[2] = -bl[0] - bl[1];
        br[0] = -brP0 * 0.64 + 0.12; br[1] = -0.22 - Math.max(0, Math.cos(p + Math.PI + 0.26)) * 0.68; br[2] = -br[0] - br[1];
        f.wingOpen = 0.0;
        f.tailCurlBoost = -0.26;
        f.tailWaveAmp = 0.34; f.tailWaveFreq = 9.0;
      }
    } else if (anim === 'jump') {
      const cycle = 1.65;
      const u = (sT % cycle) / cycle;
      if (u < 0.22) {
        const c = easeInOutSine(u / 0.22);
        f.y = standY - c * 0.12;
        f.bPitch = 0.18 * c;
        f.nX = 0.12 * c;
        fl[0] = -0.45 * c; fl[1] = 0.85 * c; fl[2] = -0.40 * c;
        fr[0] = fl[0]; fr[1] = fl[1]; fr[2] = fl[2];
        bl[0] = 0.52 * c; bl[1] = -0.92 * c; bl[2] = 0.40 * c;
        br[0] = bl[0]; br[1] = bl[1]; br[2] = bl[2];
        f.wingOpen = 0.0;
      } else if (u < 0.76) {
        const lu = (u - 0.22) / 0.54;
        const arc = Math.sin(lu * Math.PI);
        f.y = standY + arc * 0.92;
        f.refY = f.y;
        f.bPitch = lerp(-0.42, 0.34, lu);
        f.nX = lerp(-0.12, 0.18, lu);
        f.hX = -f.bPitch * 0.55;
        f.wingOpen = arc * 0.55;
        f.stroke.shoulderFlap = 0.28 * arc;
        const reach = Math.sin(lu * Math.PI);
        fl[0] = lerp(-0.92, -0.62, lu); fl[1] = lerp(0.18, 0.36, reach); fl[2] = 0.16;
        fr[0] = fl[0]; fr[1] = fl[1]; fr[2] = fl[2];
        bl[0] = lerp(0.94, -0.38, lu); bl[1] = lerp(-0.18, -0.32, reach); bl[2] = 0.20;
        br[0] = bl[0]; br[1] = bl[1]; br[2] = bl[2];
        f.tailCurlBoost = -0.18 * arc;
      } else {
        const rec = easeOutCubic((u - 0.76) / 0.24);
        const squish = Math.sin(rec * Math.PI);
        f.y = standY - squish * 0.10;
        f.bPitch = squish * 0.14;
        f.wingOpen = lerp(0.18, 0.0, rec);
        fl[0] = -squish * 0.36; fl[1] = squish * 0.72; fl[2] = -squish * 0.36;
        fr[0] = fl[0]; fr[1] = fl[1]; fr[2] = fl[2];
        bl[0] = squish * 0.42; bl[1] = -squish * 0.78; bl[2] = squish * 0.36;
        br[0] = bl[0]; br[1] = bl[1]; br[2] = bl[2];
      }
    } else if (anim === 'look') {
      const step = Math.floor(t / 1.15) % 5;
      f.y = standY;
      f.nX = -0.05;
      f.wingOpen = 0.02;
      if (step === 0) { f.hY = 0.72; f.hX = -0.05; f.hZ = -0.14; }
      else if (step === 1) { f.hY = 0.30; f.hX = -0.40; f.hZ = -0.16; }
      else if (step === 2) { f.hY = -0.72; f.hX = -0.08; f.hZ = 0.14; }
      else if (step === 3) { f.hY = -0.24; f.hX = -0.46; f.hZ = 0.12; }
      else { f.hY = 0.0; f.hX = -0.18; f.hZ = 0.06; }
    } else if (anim === 'roar') {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
      f.y = standY + 0.008;
      f.bPitch = -0.06 - pulse * 0.03;
      f.torsoScale = 1 + pulse * 0.06;
      f.nX = -0.26 - pulse * 0.14;
      f.hX = -0.24 - pulse * 0.16;
      f.jawOpen = 0.28 + pulse * 0.28;
      f.wingOpen = 0.28 + pulse * 0.14;
      f.stroke.shoulderFlap = 0.24;
      f.roarT = t;
    } else if (anim === 'takeoff') {
      const u = clamp(opts.progress ?? sT / 1.5, 0, 1);
      if (u < 0.24) {
        const c = easeInOutSine(u / 0.24);
        f.y = lerp(standY, standY - 0.14, c);
        f.bPitch = lerp(0, -0.32, c);
        f.wingOpen = lerp(0.05, 0.90, c);
        f.stroke.shoulderFlap = lerp(0, 0.72, c);
        fl[0] = -0.32 * c; fl[1] = 0.52 * c;
        fr[0] = fl[0]; fr[1] = fl[1];
        bl[0] = 0.32 * c; bl[1] = -0.58 * c;
        br[0] = bl[0]; br[1] = bl[1];
      } else {
        const climb = easeOutCubic((u - 0.24) / 0.76);
        f.stroke = computeAvianStroke(opts.flapPhase, -0.78, 0.86, 0.9, true);
        f.refY = lerp(standY - 0.14, cruiseH, climb);
        f.y = f.refY + f.stroke.bodyHeave * 1.4;
        f.bPitch = lerp(-0.42, 0.06, climb);
        f.wingOpen = 1.0;
        f.nX = 0.86 * climb; f.hX = -0.78 * climb;
        fl[0] = lerp(-0.1, 0.68, climb); fl[1] = lerp(0.2, 1.12, climb);
        fr[0] = fl[0]; fr[1] = fl[1];
        bl[0] = lerp(0.15, 0.92, climb); bl[1] = lerp(-0.2, -0.38, climb);
        br[0] = bl[0]; br[1] = bl[1];
        f.tailCurlBoost = -0.20 * climb;
      }
    } else if (anim === 'fly' || anim === 'glide') {
      let glideBlend = anim === 'glide' ? 1 : 0;
      if (anim === 'fly') {
        const cycleDur = 4.6;
        const u = (sT % cycleDur) / cycleDur;
        const trans = 0.09;
        if (u >= 0.48 && u < 0.48 + trans)
          glideBlend = easeInOutSine((u - 0.48) / trans);
        else if (u >= 0.48 + trans && u < 1 - trans) glideBlend = 1;
        else if (u >= 1 - trans)
          glideBlend = 1 - easeInOutSine((u - (1 - trans)) / trans);
        if (opts.glideBlend !== undefined)
          glideBlend = clamp(opts.glideBlend, 0, 1);
        const active = computeAvianStroke(opts.flapPhase, -0.24, 0.86, 0.96, true);
        const glideDihedral = 0.20 + Math.sin(t * 1.8) * 0.03;
        f.stroke = {
          shoulderFlap: lerp(active.shoulderFlap, glideDihedral, glideBlend),
          shoulderSweep: lerp(active.shoulderSweep, -0.04, glideBlend),
          shoulderTwist: lerp(active.shoulderTwist, 0.04, glideBlend),
          elbowFlex: lerp(active.elbowFlex, 0.02, glideBlend),
          wristFlap: lerp(active.wristFlap,
            -0.02 + Math.sin(t * 2.1) * 0.025, glideBlend),
          wristSweep: lerp(active.wristSweep, 0, glideBlend),
          wristTwist: lerp(active.wristTwist, 0, glideBlend),
          bodyHeave: lerp(active.bodyHeave, Math.sin(t * 1.4) * 0.015, glideBlend),
        };
        f.refY = cruiseH + Math.sin(u * Math.PI) * 0.18 * (1 - glideBlend * 0.3);
        f.y = f.refY + f.stroke.bodyHeave * 1.3;
        f.bPitch = lerp(0.06, 0.03, glideBlend);
        f.bRoll = Math.sin(t * 1.05) * lerp(0.06, 0.14, glideBlend);
        f.tailWaveAmp = 0.16; f.tailWaveFreq = 3.0;
      } else {
        f.refY = cruiseH + 0.1 + Math.sin(t * 1.4) * 0.12;
        f.y = f.refY;
        f.bPitch = 0.03;
        f.bRoll = Math.sin(t * 0.9) * 0.12;
        f.stroke.shoulderFlap = 0.22 + Math.sin(t * 1.7) * 0.03;
        f.tailWaveAmp = 0.12; f.tailWaveFreq = 1.6;
      }
      if (opts.bankWave !== undefined) f.bRoll += opts.bankWave * 0.6;
      f.wingOpen = 1.0;
      f.nX = 0.88; f.hX = -0.82;
      fl[0] = 0.68; fl[1] = 1.12; fl[2] = 0.32;
      fr[0] = 0.68; fr[1] = 1.12; fr[2] = 0.32;
      bl[0] = 0.92; bl[1] = -0.38; bl[2] = 0.42;
      br[0] = 0.92; br[1] = -0.38; br[2] = 0.42;
      f.tailCurlBoost = -0.22;
    } else if (anim === 'bank') {
      const bankWave = opts.bankWave ?? Math.sin(t * 1.15);
      f.stroke = computeAvianStroke(opts.flapPhase, -0.18, 0.30, 0.68, true);
      f.bankTilt = bankWave * 0.22;
      f.refY = cruiseH + Math.sin(t * 2.3) * 0.14;
      f.y = f.refY + f.stroke.bodyHeave * 0.8;
      f.bRoll = bankWave * 0.60;
      f.bYaw = bankWave * 0.24;
      f.bPitch = 0.06;
      f.wingOpen = 1.0;
      f.nX = 0.88; f.hX = -0.82;
      f.hY = bankWave * 0.24; f.hZ = -bankWave * 0.22;
      fl[0] = 0.70; fl[1] = 1.10; fr[0] = 0.70; fr[1] = 1.10;
      bl[0] = 0.94; bl[1] = -0.36; br[0] = 0.94; br[1] = -0.36;
      f.tailCurlBoost = -0.20;
    } else if (anim === 'dive') {
      f.refY = cruiseH + 0.18 + Math.sin(t * 2.2) * 0.08;
      f.y = f.refY;
      f.bPitch = 0.92 + Math.sin(t * 14) * 0.02;
      f.bRoll = Math.sin(t * 6.5) * 0.04;
      f.wingOpen = 0.0;
      f.nX = 0.94; f.hX = -0.90;
      fl[0] = 0.82; fl[1] = 1.18; fr[0] = 0.82; fr[1] = 1.18;
      bl[0] = 1.05; bl[1] = -0.26; br[0] = 1.05; br[1] = -0.26;
      f.tailCurlBoost = -0.28;
      f.tailWaveAmp = 0.08;
    } else if (anim === 'flare') {
      const u = clamp(opts.progress ?? (sT % 2.05) / 2.05, 0, 1);
      if (u < 0.78) {
        const d = easeOutCubic(u / 0.78);
        f.stroke = computeAvianStroke(opts.flapPhase, 0.68, 0.94, 0.78, false);
        f.refY = lerp(cruiseH * 1.02, standY + 0.02, d);
        f.y = f.refY + f.stroke.bodyHeave * (1 - d) * 0.6;
        f.bPitch = lerp(-0.16, -0.78,
          Math.sin(clamp(d * 1.05, 0, 1) * Math.PI * 0.72));
        f.wingOpen = 1.0;
        const reach = easeOutCubic(clamp(u / 0.48, 0, 1));
        fl[0] = lerp(0.55, -0.75, reach); fl[1] = lerp(0.8, 0.22, reach); fl[2] = 0.35;
        fr[0] = fl[0]; fr[1] = fl[1]; fr[2] = fl[2];
        bl[0] = lerp(0.75, -0.62, reach); bl[1] = lerp(-0.35, -0.18, reach); bl[2] = 0.35;
        br[0] = bl[0]; br[1] = bl[1]; br[2] = bl[2];
      } else {
        const rec = easeInOutSine((u - 0.78) / 0.22);
        f.y = lerp(standY - 0.06, standY, rec);
        f.bPitch = lerp(-0.38, 0, rec);
        f.wingOpen = lerp(0.75, 0.06, rec);
        f.stroke.shoulderFlap = lerp(0.32, 0, rec);
      }
    } else if (anim === 'startle') {
      const u = clamp(opts.progress ?? (sT % 2.15) / 2.15, 0, 1);
      const recoil = u < 0.45
        ? Math.sin((u / 0.45) * Math.PI * 0.85)
        : Math.max(0, 1 - (u - 0.45) / 0.55);
      f.stroke = computeAvianStroke(opts.flapPhase, 0.74, 1.02, 0.86, false);
      f.refY = cruiseH * 0.88 - recoil * 0.24;
      f.y = f.refY + f.stroke.bodyHeave * 0.7;
      f.bPitch = -0.32 - recoil * 0.56;
      f.bRoll = Math.sin(t * 28) * 0.18 * recoil;
      f.bYaw = Math.sin(t * 20) * 0.12 * recoil;
      f.wingOpen = 1.0;
      f.jawOpen = recoil * 0.48;
      fl[0] = lerp(0.5, -0.78, recoil); fl[1] = 0.28;
      fr[0] = fl[0]; fr[1] = fl[1];
      bl[0] = lerp(0.6, -0.65, recoil); bl[1] = -0.22;
      br[0] = bl[0]; br[1] = bl[1];
      f.burstU = u;
    } else if (anim === 'land') {
      const u = clamp(opts.progress ?? sT / 1.55, 0, 1);
      if (u < 0.72) {
        const d = easeInOutSine(u / 0.72);
        f.stroke = computeAvianStroke(opts.flapPhase, 0.34,
          lerp(0.84, 0.52, d), 0.72, true);
        f.refY = lerp(cruiseH, standY, d);
        f.y = f.refY + f.stroke.bodyHeave * (1 - d);
        f.bPitch = lerp(0.04, -0.46, Math.sin(d * Math.PI * 0.85));
        f.wingOpen = 1.0;
        const reach = clamp((d - 0.15) / 0.65, 0, 1);
        fl[0] = lerp(0.68, -0.52, reach); fl[1] = lerp(1.1, 0.24, reach);
        fr[0] = fl[0]; fr[1] = fl[1];
        bl[0] = lerp(0.92, -0.42, reach); bl[1] = lerp(-0.36, -0.20, reach);
        br[0] = bl[0]; br[1] = bl[1];
      } else {
        const rec = easeOutCubic((u - 0.72) / 0.28);
        f.y = standY - Math.sin(rec * Math.PI) * 0.06;
        f.bPitch = lerp(-0.24, 0, rec);
        f.wingOpen = lerp(0.80, 0.06, rec);
        f.stroke.shoulderFlap = lerp(0.32, 0, rec);
      }
    } else if (anim === 'swim') {
      // Nado overpower de peixe/jacaré: asas fechadas na dobra Z,
      // pernas coladas para trás e cauda ondulando rápido!
      // Metade do corpo fora da água (build 96): a superfície
      // de nado subiu pra -0,12, então o corpo desce em relação
      // ao 0,40 da PR pra não flutuar sobre a linha d'água.
      f.y = 0.28 + Math.sin(t * 3.2) * 0.018;
      f.refY = standY;
      f.bPitch = 0.04;
      f.bYaw = Math.sin(t * 6.8) * 0.14;
      f.bRoll = Math.sin(t * 6.8 + 0.6) * 0.06;
      f.nX = 0.48;
      f.hX = -0.44;
      f.hY = -Math.sin(t * 6.8) * 0.10;
      f.wingOpen = 0.0;
      fl[0] = 0.95; fl[1] = 0.55; fl[2] = 0.25;
      fr[0] = 0.95; fr[1] = 0.55; fr[2] = 0.25;
      bl[0] = 1.15; bl[1] = -0.25; bl[2] = 0.28;
      br[0] = 1.15; br[1] = -0.25; br[2] = 0.28;
      f.tailCurlBoost = -0.24;
      f.tailWaveAmp = 0.52;
      f.tailWaveFreq = 9.5;
    } else if (anim === 'sleep') {
      f.y = 0.31 + Math.sin(t * 1.3) * 0.008;
      f.refY = standY;
      f.nX = 0.26; f.hY = 0.48; f.hX = 0.28;
      f.wingOpen = 0.0;
      fl[0] = -1.10; fl[1] = 1.35; fl[2] = -0.25;
      fr[0] = -1.10; fr[1] = 1.35; fr[2] = -0.25;
      bl[0] = 1.12; bl[1] = -1.28; bl[2] = 0.16;
      br[0] = 1.12; br[1] = -1.28; br[2] = 0.16;
      f.tailWaveAmp = 0.04;
    }
    return f;
  };
  const blendFrames = (a: DragonFrame, b: DragonFrame, k: number) => {
    if (k >= 1) return b;
    if (k <= 0) return a;
    const n = (x: number, y: number) => lerp(x, y, k);
    return {
      ...b,
      y: n(a.y, b.y), refY: n(a.refY, b.refY),
      bPitch: n(a.bPitch, b.bPitch), bRoll: n(a.bRoll, b.bRoll),
      bYaw: n(a.bYaw, b.bYaw), nX: n(a.nX, b.nX),
      hX: n(a.hX, b.hX), hY: n(a.hY, b.hY), hZ: n(a.hZ, b.hZ),
      jawOpen: n(a.jawOpen, b.jawOpen),
      wingOpen: n(a.wingOpen, b.wingOpen),
      bankTilt: n(a.bankTilt, b.bankTilt),
      torsoScale: n(a.torsoScale, b.torsoScale),
      tailWaveAmp: n(a.tailWaveAmp, b.tailWaveAmp),
      tailWaveFreq: n(a.tailWaveFreq, b.tailWaveFreq),
      tailCurlBoost: n(a.tailCurlBoost, b.tailCurlBoost),
      stroke: {
        shoulderFlap: n(a.stroke.shoulderFlap, b.stroke.shoulderFlap),
        shoulderSweep: n(a.stroke.shoulderSweep, b.stroke.shoulderSweep),
        shoulderTwist: n(a.stroke.shoulderTwist, b.stroke.shoulderTwist),
        elbowFlex: n(a.stroke.elbowFlex, b.stroke.elbowFlex),
        wristFlap: n(a.stroke.wristFlap, b.stroke.wristFlap),
        wristSweep: n(a.stroke.wristSweep, b.stroke.wristSweep),
        wristTwist: n(a.stroke.wristTwist, b.stroke.wristTwist),
        bodyHeave: n(a.stroke.bodyHeave, b.stroke.bodyHeave),
      },
      legs: b.legs.map((leg, i) =>
        leg.map((v, j) => n(a.legs[i][j], v)) as [number, number, number]),
    };
  };

  // Estado do jogo -> estado do Canvas do dragão.
  const mapState = (pose: BirdPose): DragonAnim => {
    if (pose.swim > 0.5) return 'swim';
    const s: ProceduralAnimState = pose.animState ?? 'idle';
    switch (s) {
      case 'walk': return pose.walkAmount > 0.85 ? 'run' : 'walk';
      case 'peck': case 'look': return 'look';
      case 'sing': return 'roar';
      case 'bath': return 'jump';
      case 'poop': return 'look';
      case 'poopFly': return 'fly';
      default: return s;
    }
  };

  let curAnim: DragonAnim = 'idle';
  let stateTime = 0;
  let flapPhase = 0;
  let wingOpenFactor = 0;
  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const rawDt = Math.max(0, Math.min(dt, 0.05));
    const anim = mapState(pose);
    if (anim !== curAnim) { curAnim = anim; stateTime = 0; }
    stateTime += rawDt;
    flapPhase += rawDt * (FLAP_FREQ[anim] ?? 8.6);
    const frameOpts = {
      progress: pose.animProgress >= 0 ? pose.animProgress : undefined,
      glideBlend: clamp(1 - pose.flapAmount, 0, 1),
      bankWave: clamp(pose.bank, -1, 1),
      flapPhase,
    };
    let frame = dragonFrame(anim, stateTime, t, frameOpts);
    const amount = clamp(pose.animAmount ?? 1, 0, 1);
    if (amount < 1) {
      const airborne = ['fly', 'glide', 'bank', 'dive', 'flare',
        'startle', 'land', 'takeoff'].includes(anim);
      const base = dragonFrame(airborne ? 'fly' : 'idle',
        stateTime, t, frameOpts);
      frame = blendFrames(base, frame, amount);
    }

    const smooth = 1 - Math.exp(-11 * Math.min(rawDt, 0.05));
    bodyPivot.position.y = lerp(bodyPivot.position.y,
      standY + (frame.y - frame.refY), smooth);
    bodyPivot.rotation.x = lerp(bodyPivot.rotation.x, frame.bPitch, smooth);
    bodyPivot.rotation.z = lerp(bodyPivot.rotation.z, frame.bRoll, smooth);
    bodyPivot.rotation.y = lerp(bodyPivot.rotation.y, frame.bYaw, smooth);
    torsoMesh.scale.setScalar(lerp(torsoMesh.scale.x, frame.torsoScale, smooth));
    const flightFwd = ['fly', 'glide', 'bank', 'dive', 'takeoff', 'swim']
      .includes(anim) ? 1 : 0;
    neckPivot.position.set(0,
      lerp(neckPivot.position.y, neckBasePos.y - flightFwd * 0.04, smooth),
      lerp(neckPivot.position.z, neckBasePos.z + flightFwd * 0.08, smooth));
    neckPivot.rotation.x = lerp(neckPivot.rotation.x, frame.nX, smooth);
    headPivot.rotation.set(
      lerp(headPivot.rotation.x, frame.hX, smooth),
      lerp(headPivot.rotation.y, frame.hY, smooth),
      lerp(headPivot.rotation.z, frame.hZ, smooth));
    jawPivot.rotation.x = lerp(jawPivot.rotation.x, frame.jawOpen,
      Math.min(1, smooth * 1.5));
    wingOpenFactor = lerp(wingOpenFactor, frame.wingOpen,
      Math.min(1, smooth * 1.35));
    applyDragonWing(wingOpenFactor, frame.stroke, frame.bankTilt);
    tailSegs.forEach((seg, idx) => {
      const targetYaw = frame.sleeping
        ? 0.34 + idx * 0.10
        : Math.sin(t * frame.tailWaveFreq - idx * 0.75)
          * frame.tailWaveAmp * (0.7 + idx * 0.18);
      seg.rotation.y = lerp(seg.rotation.y, targetYaw, smooth);
      seg.rotation.x = lerp(seg.rotation.x,
        seg.userData.basePitch + frame.tailCurlBoost, smooth);
    });
    legs.forEach((leg, i) => {
      leg.hip.rotation.x = frame.legs[i][0];
      leg.joint.rotation.x = frame.legs[i][1];
      leg.paw.rotation.x = frame.legs[i][2];
    });

    const sleeping = frame.sleeping;
    for (const arc of closedEyes) arc.visible = sleeping;
    const bk = t % 4.4;
    const blink = !sleeping && bk > 4.22
      ? Math.sin(((bk - 4.22) / 0.18) * Math.PI) : 0;
    for (const eye of openEyes) {
      eye.visible = !sleeping;
      eye.scale.y = Math.max(0.08, 1 - blink * 0.92);
    }

    burstGroup.visible = frame.burstU >= 0;
    if (burstGroup.visible) {
      const u = frame.burstU;
      burstDefs.forEach((d, i) => {
        const m = burstBits[i];
        const fu = clamp((u - d.delay) / (0.95 - d.delay), 0, 1);
        m.visible = fu > 0;
        if (fu <= 0) return;
        const spread = easeOutCubic(Math.min(1, fu * 1.45))
          * (0.45 + d.speed * 0.95);
        m.position.set(Math.cos(d.angle) * spread,
          Math.max(0.05, standY
            + Math.sin(Math.min(1, fu * 2) * Math.PI * 0.5)
              * (0.35 + d.elev * 0.5) - fu * fu * 1.3),
          Math.sin(d.angle) * spread);
        m.rotation.set(fu * 6, fu * 5, fu * 4);
        const fade = fu > 0.7 ? 1 - (fu - 0.7) / 0.3 : 1;
        m.scale.setScalar(Math.max(0.01, fade * 1.15));
        m.material.opacity = fade * 0.95;
      });
    }
    emberGroup.visible = frame.roarT >= 0;
    if (emberGroup.visible) {
      emberDefs.forEach((d, i) => {
        const m = embers[i];
        const u = (t * 0.95 + d.phase) % 1;
        m.position.set(d.side + Math.sin(u * 10) * 0.06,
          standY + 0.42 + u * 0.32, 0.88 + u * 0.52);
        const sc = Math.sin(u * Math.PI) * (0.7 + u * 0.5);
        m.scale.setScalar(Math.max(0.01, sc));
        m.material.opacity = Math.sin(u * Math.PI) * 0.95;
      });
    }
    zzzGroup.visible = sleeping;
    if (sleeping) {
      zzzDefs.forEach((d, i) => {
        const sp = zzzSprites[i];
        const u = (t * 0.45 + d.phase) % 1;
        sp.position.set(d.xOff + Math.sin(u * Math.PI * 2) * 0.06 + u * 0.16,
          0.78 + u * 0.65, 0.36);
        const fade = u < 0.2 ? u / 0.2 : u > 0.72 ? (1 - u) / 0.28 : 1;
        const sc = d.size * (0.75 + u * 0.45) * 1.6;
        sp.scale.set(sc, sc, 1);
        sp.material.opacity = fade * 0.92;
      });
    }
  };
  animate(0, {
    animState: 'idle', animAmount: 1, animProgress: -1,
    flapAmount: 0, bank: 0, walkAmount: 0,
  } as BirdPose, 0);

  return {
    group, wingL: wingL.shoulder, wingR: wingR.shoulder,
    head: headPivot, body, animate, kind: 'dragao-procedural',
  };
}
