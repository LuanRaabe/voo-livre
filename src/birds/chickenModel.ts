// Galinha procedural do Procedural (alinhada ao visualizador
// galinha_voo_livre.html). Corpo em ovo facetado alongado e
// inclinado pra frente, pescoço articulado (neckPivot) com esfera
// de junção (neckJoint) integrada ao peito, crista vermelha em
// 3 lóbulos, barbelas, bico amarelo com mandíbula articulada,
// olhos âmbar expressivos (arco escuro ao piscar/dormir), cauda
// em leque de 7 penas empinada, asas curtas e patas laranja com
// 3 dedos apoiadas no chão por trava FK.
//
// Animações: idle, peck (inclina o corpo inteiro + move pescoço
// mantendo pés e peito acima de y = 0), walk, takeoff, fly (voo
// curto e esforçado com rajadas), land, sleep, look e startle.
import type { Species } from './species';
import type { BirdPose, ProceduralAnimState } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { STAND_HEIGHT } from './ground';
import { applyPerFaceColors, jitterGeo, solidGeo } from './proceduralModel';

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
  // O estado vem do tipo ProceduralAnimState; a comparação em string
  // aceita também os nomes do visualizador (run/glide/call/preen/hop)
  // sem quebrar o typecheck quando o jogo ainda não os emite.
  const st = pose.animState as ProceduralAnimState | undefined;
  if (st) {
    const s: string = st;
    if (s === 'sleep') return 'sleep';
    if (s === 'peck') return 'peck';
    if (s === 'walk' || s === 'run') return 'walk';
    if (s === 'takeoff') return 'takeoff';
    if (s === 'fly' || s === 'glide' || s === 'bank' || s === 'dive') return 'fly';
    if (s === 'land' || s === 'flare') return 'land';
    if (s === 'look' || s === 'call' || s === 'preen' || s === 'sing' || s === 'bath') return 'look';
    if (s === 'startle' || s === 'hop') return 'startle';
    return 'idle';
  }
  if ((pose.sleep || 0) > 0.25) return 'sleep';
  if ((pose.peck || 0) > 0.25) return 'peck';
  if ((pose.headRecoil || 0) > 0.25) return 'startle';
  if ((pose.flapAmount || 0) > 0.25) return 'fly';
  if ((pose.walkAmount || 0) > 0.15) return 'walk';
  return 'idle';
}

export function createChickenProcedural(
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
  const matEyeClosed = std({ color: '#261b18', roughness: 0.5 });
  const matLeg = std({ color: '#f08219', roughness: 0.6 });

  const group = new THREE.Group();
  const root = new THREE.Group();
  // Normaliza para o porte da espécie no jogo (~0.45–0.55 m de altura).
  const scale = Math.max(0.42, (sp.wingspan * sp.scale) / 1.15) * 0.95;
  root.scale.setScalar(scale);
  group.add(root);

  const standY = 0.46;
  const body = new THREE.Group();
  body.position.y = -STAND_HEIGHT / scale;
  root.add(body);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, standY, 0);
  body.add(bodyPivot);

  // Corpo em ovo inclinado pra frente (peito cheio, dorso mais longo, traseira elevada).
  const bGeo = jitterGeo(new THREE.IcosahedronGeometry(0.33, 2), 0.013, 1.2);
  const bp = bGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    let x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
    const zn = z / 0.33;
    x *= 0.88 - Math.abs(zn) * 0.10;
    y *= 0.92;
    z *= 1.24;
    y -= zn * 0.06;
    if (zn > 0.25) y -= (zn - 0.25) * 0.05;
    bp.setXYZ(i, x, y, z);
  }
  bGeo.computeVertexNormals();
  const torso = new THREE.Mesh(
    applyPerFaceColors(
      bGeo,
      (c: any) => new THREE.Color(c.y > 0.14 ? '#f6f9fc' : '#e2e9f0'),
      0.025,
    ),
    matV,
  );
  torso.castShadow = shadow;
  torso.receiveShadow = shadow;
  bodyPivot.add(torso);

  // Pescoço articulado integrado ao peito (esfera de junção elimina a borda solta).
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.08, 0.20);
  bodyPivot.add(neckPivot);

  const neckJoint = new THREE.Mesh(
    solidGeo(new THREE.IcosahedronGeometry(0.185, 2), '#f2f6fa', 0.022),
    matV,
  );
  neckJoint.scale.set(0.95, 0.92, 1.02);
  neckJoint.castShadow = shadow;
  neckJoint.receiveShadow = shadow;
  neckPivot.add(neckJoint);

  const neckBase = new THREE.Mesh(
    solidGeo(new THREE.CylinderGeometry(0.132, 0.172, 0.30, 8), '#f0f4f8', 0.02),
    matV,
  );
  neckBase.position.set(0, 0.14, 0.045);
  neckBase.rotation.x = 0.24;
  neckBase.castShadow = shadow;
  neckBase.receiveShadow = shadow;
  neckPivot.add(neckBase);

  // Cabeça posicionada à frente no topo do pescoço.
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.28, 0.095);
  neckPivot.add(headPivot);

  const head = new THREE.Mesh(
    solidGeo(jitterGeo(new THREE.IcosahedronGeometry(0.185, 2), 0.008, 3.1), '#f4f7fa', 0.022),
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

  // Bico amarelo curto (mandíbula inferior articulada).
  const upperBeakGeo = new THREE.ConeGeometry(0.062, 0.13, 5);
  upperBeakGeo.rotateX(Math.PI / 2 + 0.18);
  const upperBeak = new THREE.Mesh(upperBeakGeo, matBeak);
  upperBeak.position.set(0, -0.015, 0.205);
  upperBeak.castShadow = shadow;
  headPivot.add(upperBeak);

  const lowerBeakPivot = new THREE.Group();
  lowerBeakPivot.position.set(0, -0.046, 0.13);
  headPivot.add(lowerBeakPivot);
  const lowerBeakGeo = new THREE.ConeGeometry(0.048, 0.095, 5);
  lowerBeakGeo.rotateX(Math.PI / 2 + 0.05);
  const lowerBeak = new THREE.Mesh(lowerBeakGeo, matBeak);
  lowerBeak.position.set(0, -0.006, 0.05);
  lowerBeakPivot.add(lowerBeak);

  // Barbelas vermelhas sob o bico.
  for (const wx of [-0.028, 0.028]) {
    const w = new THREE.Mesh(new THREE.IcosahedronGeometry(0.036, 1), matComb);
    w.scale.set(0.75, 1.2, 0.7);
    w.position.set(wx, -0.095, 0.165);
    headPivot.add(w);
  }

  // Olhos âmbar expressivos + arco escuro quando pisca/dorme (sem z-fighting).
  const eyeOpenGroups: any[] = [];
  const eyeClosedArcs: any[] = [];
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
    eyeOpenGroups.push(eg);

    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.046, 0.009, 6, 14, Math.PI),
      matEyeClosed,
    );
    arc.position.set(s * 0.145, 0.032, 0.132);
    arc.rotation.set(0.15, s * 0.58, Math.PI);
    arc.visible = false;
    headPivot.add(arc);
    eyeClosedArcs.push(arc);
  }

  // Cauda em leque de 7 penas bem para trás e empinada.
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.11, -0.37);
  tailPivot.rotation.x = 0.28;
  bodyPivot.add(tailPivot);
  for (let i = 0; i < 7; i++) {
    const n = (i / 6) * 2 - 1;
    const tfGeo = new THREE.ConeGeometry(0.078, 0.33, 5);
    tfGeo.rotateX(-Math.PI / 2 - 0.48);
    const tf = new THREE.Mesh(
      solidGeo(tfGeo, i % 2 === 0 ? '#aeb9c7' : '#cad4df', 0.03),
      matV,
    );
    tf.position.set(n * 0.085, Math.abs(n) * -0.03 + 0.07, -0.13);
    tf.rotation.y = n * 0.42;
    tf.scale.set(0.95, 0.50, 1.0);
    tf.castShadow = shadow;
    tailPivot.add(tf);
  }

  // Asas curtas e rechonchudas (3 penas por lado).
  const makeWing = (s: number) => {
    const wp = new THREE.Group();
    wp.position.set(s * 0.27, 0.06, -0.02);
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

  // Patas laranja com 3 dedos apoiadas no chão (y=0).
  const makeLeg = (s: number) => {
    const hip = new THREE.Group();
    hip.position.set(s * 0.125, -0.26, -0.02);
    bodyPivot.add(hip);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.21, 6), matLeg);
    shin.position.y = -0.105;
    shin.castShadow = shadow;
    hip.add(shin);
    const foot = new THREE.Group();
    foot.position.y = -0.20;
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

  const tmpV = new THREE.Vector3();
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
    const smooth = dt > 0 ? 1 - Math.exp(-12 * dt) : 1;

    let y = standY;
    let bPitch = 0.10;
    let bRoll = (pose.bank || 0) * -0.45;
    let nX = 0.04;
    let hX = -0.06;
    let hY = 0;
    let hZ = 0;
    let wFlap = 0.2;
    let legLRot = 0;
    let legRRot = 0;
    let legS = 1;
    let jawOpen = 0;
    let eyesClosed = false;

    if (anim === 'idle') {
      y = standY + Math.sin(pt * 2.4) * 0.01;
      bPitch = 0.11 + Math.sin(pt * 2.4) * 0.015;
      legLRot = -bPitch;
      legRRot = -bPitch;
      nX = 0.05 + Math.sin(pt * 1.6) * 0.03;
      hX = -0.06;
      hY = Math.sin(pt * 1.1) * 0.42;
      hZ = Math.sin(pt * 0.8) * 0.08;
      wFlap = 0.18 + Math.sin(pt * 2.2) * 0.03;
      if (pt % 3.8 > 3.65) eyesClosed = true;
    } else if (anim === 'look') {
      y = standY + Math.sin(pt * 2.6) * 0.012;
      bPitch = 0.08;
      legLRot = -bPitch;
      legRRot = -bPitch;
      nX = -0.08 + Math.sin(pt * 1.9) * 0.06;
      hX = -0.02;
      hY = Math.sin(pt * 1.9) * 0.72;
      hZ = Math.sin(pt * 1.3) * 0.16;
      wFlap = 0.22 + Math.sin(pt * 2.4) * 0.04;
      jawOpen = Math.max(0, Math.sin(pt * 3.1)) * 0.14;
    } else if (anim === 'peck') {
      // Inclina o corpo inteiro pra frente e articula pescoço + cabeça;
      // pernas contra-rotacionam para manter os pés firmes no chão.
      const tap = Math.pow(Math.max(0, Math.sin(stateTime * 7.8)), 1.4);
      const scan = Math.sin(stateTime * 1.7);
      bPitch = 0.42 + tap * 0.16;
      nX = 0.38 + tap * 0.32;
      hX = 0.14 + tap * 0.20;
      hY = scan * 0.22;
      legLRot = -bPitch;
      legRRot = -bPitch;
      y = standY;
      wFlap = 0.22 + tap * 0.06;
      jawOpen = tap * 0.28;
    } else if (anim === 'walk') {
      const p = pt * 8.2;
      y = standY + Math.abs(Math.sin(p)) * 0.032;
      bPitch = 0.16 + Math.sin(p * 2) * 0.03;
      bRoll += Math.sin(p) * 0.10;
      nX = 0.10 + Math.sin(p * 2) * 0.12;
      hX = -0.08 + Math.sin(p * 2) * 0.08;
      legLRot = Math.sin(p) * 0.55;
      legRRot = -Math.sin(p) * 0.55;
      wFlap = 0.24 + Math.abs(Math.sin(p)) * 0.06;
    } else if (anim === 'startle') {
      const u = clamp(stateTime / 0.55, 0, 1);
      y = standY + Math.sin(u * Math.PI) * 0.28;
      bPitch = -0.25 * Math.sin(u * Math.PI);
      wFlap = 0.5 + Math.sin(pt * 32) * 0.95;
      legLRot = 0.48;
      legRRot = -0.35;
      jawOpen = 0.42;
    } else if (anim === 'takeoff') {
      const u = pose.animProgress >= 0 ? clamp(pose.animProgress, 0, 1) : clamp(stateTime / 0.8, 0, 1);
      y = standY + easeOutCubic(u) * 0.12 + Math.sin(pt * 26) * 0.04;
      bPitch = -0.34 * (1 - u);
      wFlap = 0.55 + Math.sin(pt * 28) * 0.98;
      legLRot = 0.6;
      legRRot = 0.6;
      jawOpen = 0.22;
    } else if (anim === 'fly') {
      const burst = Math.sin(pt * 2.2);
      const isTired = burst < -0.15;
      y = standY + burst * 0.06 + Math.sin(pt * 26) * (isTired ? 0.015 : 0.03);
      bPitch = isTired ? 0.22 : -0.18;
      wFlap = isTired
        ? 0.55 + Math.sin(pt * 6) * 0.12
        : 0.5 + Math.sin(pt * 28) * 0.95;
      legLRot = 0.85;
      legRRot = 0.85;
    } else if (anim === 'land') {
      const u = pose.animProgress >= 0 ? clamp(pose.animProgress, 0, 1) : clamp(stateTime / 0.75, 0, 1);
      y = lerp(standY + 0.12, standY, easeOutCubic(u));
      bPitch = -0.28 * (1 - u);
      wFlap = lerp(0.8 + Math.sin(pt * 24) * 0.65, 0.18, u);
      legLRot = lerp(-0.5, 0, u);
      legRRot = legLRot;
    } else if (anim === 'sleep') {
      y = 0.27 + Math.sin(pt * 1.4) * 0.008;
      bPitch = 0.02;
      nX = 0.16;
      hY = 0.45;
      hX = 0.14;
      wFlap = 0.05;
      legS = 0.08;
      eyesClosed = true;
    }

    bodyPivot.position.y = lerp(bodyPivot.position.y, y, smooth);
    bodyPivot.rotation.x = lerp(bodyPivot.rotation.x, bPitch, smooth);
    bodyPivot.rotation.z = lerp(bodyPivot.rotation.z, bRoll, smooth);
    neckPivot.rotation.x = lerp(neckPivot.rotation.x, nX, smooth);
    headPivot.rotation.set(
      lerp(headPivot.rotation.x, hX, smooth),
      lerp(headPivot.rotation.y, hY, smooth),
      lerp(headPivot.rotation.z, hZ, smooth),
    );
    lowerBeakPivot.rotation.x = lerp(lowerBeakPivot.rotation.x, jawOpen, smooth);
    wingL.rotation.z = wFlap;
    wingR.rotation.z = -wFlap;
    tailPivot.rotation.x = 0.28 + Math.sin(pt * (anim === 'walk' ? 8.2 : 2.1)) * 0.06;
    legL.hip.rotation.x = legLRot;
    legR.hip.rotation.x = legRRot;
    const ns = lerp(legL.hip.scale.x, legS, smooth);
    legL.hip.scale.setScalar(ns);
    legR.hip.scale.setScalar(ns);
    for (const g of eyeOpenGroups) g.visible = !eyesClosed;
    for (const a of eyeClosedArcs) a.visible = eyesClosed;

    // Trava de chão (FK local ao grupo da galinha): impede patas e peito de afundarem abaixo de y = 0.
    if (anim === 'idle' || anim === 'peck' || anim === 'walk' || anim === 'look') {
      body.updateMatrixWorld(true);
      let minLocalY = Infinity;
      const footPts: [any, number, number, number][] = [
        [legL.foot, 0, -0.008, 0.0],
        [legL.foot, 0, -0.008, 0.10],
        [legR.foot, 0, -0.008, 0.0],
        [legR.foot, 0, -0.008, 0.10],
      ];
      for (const [node, px, py, pz] of footPts) {
        tmpV.set(px, py, pz);
        node.localToWorld(tmpV);
        body.worldToLocal(tmpV);
        if (tmpV.y < minLocalY) minLocalY = tmpV.y;
      }
      const bellyPts: [number, number, number][] = [
        [0, -0.27, 0.22],
        [0, -0.29, 0.05],
        [0, -0.27, -0.15],
      ];
      for (const [bx, by, bz] of bellyPts) {
        tmpV.set(bx, by, bz);
        bodyPivot.localToWorld(tmpV);
        body.worldToLocal(tmpV);
        if (tmpV.y < minLocalY) minLocalY = tmpV.y;
      }
      if (minLocalY < 0) bodyPivot.position.y -= minLocalY;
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
