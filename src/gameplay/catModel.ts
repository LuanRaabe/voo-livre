// Gato dos Telhados procedural do Procedural (build 94): o HTML
// que o Luan colou (referencias/gato-procedural-original.html)
// portado sem retoque — geometria, cores, tempos e poses são
// os do createGato dele, estado a estado: sleep (loaf com
// Zzz e um olho abrindo a cada ~6,2 s), idle (sentado), walk,
// run, jump, stretch (patas travadas no chão pelo solver FK
// dele), look, roar (miar) e startle (susto com puffs).
// O jogo só diz o estado (setAnimation) e chama update(dt).
//
// Escala: as unidades do Canvas põem o ombro a ~0,40; no
// mundo (pombo 0,91 m de envergadura, pedestre 1,73 m) o
// gato entra a 0,65 — ombro ~0,26 m, como o "~25 cm" do
// meta dele. Debug e História usam a mesma fábrica/escala.

function mkMat(opts: any): any {
  const m = new THREE.MeshStandardMaterial(Object.assign({ flatShading: true }, opts));
  return m;
}

function hash3(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function jitterGeo(geo: any, amount: number, seed: number): any {
  const pos = geo.attributes.position;
  const seen = new Map<string, number[]>();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${Math.round(x * 1000)}_${Math.round(y * 1000)}_${Math.round(z * 1000)}`;
    if (!seen.has(key)) {
      seen.set(key, [
        x + (hash3(x + seed, y, z) - 0.5) * amount,
        y + (hash3(x, y + seed, z) - 0.5) * amount,
        z + (hash3(x, y, z + seed) - 0.5) * amount
      ]);
    }
    const p = seen.get(key)!;
    pos.setXYZ(i, p[0], p[1], p[2]);
  }
  pos.needsUpdate = true;
  return geo;
}

function applyPerFaceColors(geo: any, colorFn: (c: any, i?: number) => any, jitter = 0.03): any {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const center = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    vA.fromBufferAttribute(pos, i);
    vB.fromBufferAttribute(pos, i + 1);
    vC.fromBufferAttribute(pos, i + 2);
    center.copy(vA).add(vB).add(vC).multiplyScalar(1 / 3);
    col.copy(colorFn(center, i / 3));
    const j = (hash3(center.x, center.y, center.z) - 0.5) * 2 * jitter;
    col.offsetHSL(j * 0.06, j * 0.08, j);
    for (let k = 0; k < 3; k++) {
      const idx = (i + k) * 3;
      colors[idx] = col.r;
      colors[idx + 1] = col.g;
      colors[idx + 2] = col.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function solidGeo(geo: any, hex: string, jitter = 0.028): any {
  const c = new THREE.Color(hex);
  return applyPerFaceColors(geo, () => c, jitter);
}

function createTextSprite(text: string, color: string, fontSize = 96): any {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeText(text, 64, 68);
  ctx.fillStyle = color;
  ctx.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  return new THREE.Sprite(mat);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;

// Escala no mundo/debug (unidades do Canvas -> metros).
export const CAT_SCALE = 0.65;
// Velocidade de rolagem do chão no Canvas dele (unidades/s),
// pro palco do debug andar junto com walk/run/jump.
export const CAT_GROUND_SCROLL: Partial<Record<CatAnim, number>> = {
  walk: 0.55, run: 1.95, jump: 0.75,
};

export const CAT_ANIMATIONS = ['sleep', 'idle', 'walk', 'run', 'jump', 'stretch', 'look', 'roar', 'startle'] as const;
export type CatAnim = typeof CAT_ANIMATIONS[number];

export interface CatModel {
  group: any; bodyPivot: any;
  setAnimation(name: CatAnim): boolean;
  update(dt?: number): void;
  getAnimation(): CatAnim;
  getAnimations(): CatAnim[];
  meta: string;
}
export function createCatProcedural(
  options: { scale?: number; initialAnimation?: CatAnim } = {},
): CatModel {
  const group = new THREE.Group();
  const root = new THREE.Group();
  root.scale.setScalar(options.scale || CAT_SCALE);
  group.add(root);

  const matVSoft = mkMat({ vertexColors: true, roughness: 0.85, metalness: 0.02 });
  const matGlint = mkMat({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.6 });
  const matPupil = mkMat({ color: '#111419', roughness: 0.16, metalness: 0.12 });

  const matOrange = mkMat({ color: '#e88b3a', roughness: 0.82 });
  const matPink = mkMat({ color: '#ec8fa2', roughness: 0.70 });
  const matMouth = mkMat({ color: '#9c3142', roughness: 0.72 });
  const matTongue = mkMat({ color: '#eb7485', roughness: 0.58 });
  const matEyeGreen = mkMat({ color: '#39a85f', roughness: 0.25 });

  // Leg segment constants shared between geometry and exact FK ground solver
  const HIP_Y = -0.09;
  const HIP_Z_FRONT = 0.22;
  const HIP_Z_BACK = -0.21;
  const L1 = 0.145;
  const L2 = 0.135;
  const PAW_Z_OFF = 0.022;
  const FOOT_Y = 0.004;
  const FOOT_Z = 0.012;
  const FOOT_RY = 0.052 * 0.56;
  const PAW_BOT = -(FOOT_Y - FOOT_RY); // 0.02512

  // Neutral resting height: |HIP_Y| + L1 + L2 + PAW_BOT = 0.395
  const standY = Math.abs(HIP_Y) + L1 + L2 + PAW_BOT;

  function rotX2D(y: number, z: number, a: number): [number, number] {
    const c = Math.cos(a), s = Math.sin(a);
    return [y * c - z * s, y * s + z * c];
  }

  function legLowestLocalY(bPitch: number, hipZ: number, hRot: number, jRot: number, pRot: number): number {
    let minY = Infinity;
    // Guard elbow/knee cap bottom (radius ~0.056)
    let [jy, jz] = rotX2D(-L1, 0, hRot);
    jy += HIP_Y; jz += hipZ;
    [jy] = rotX2D(jy, jz, bPitch);
    if (jy - 0.056 < minY) minY = jy - 0.056;
    // Guard heel, center, and toe of cream paw
    const fy = FOOT_Y - FOOT_RY;
    for (const fz of [FOOT_Z - 0.036, FOOT_Z, FOOT_Z + 0.036]) {
      let [y, z] = rotX2D(fy, fz, pRot);
      y -= L2; z += PAW_Z_OFF;
      [y, z] = rotX2D(y, z, jRot);
      y -= L1;
      [y, z] = rotX2D(y, z, hRot);
      y += HIP_Y; z += hipZ;
      [y] = rotX2D(y, z, bPitch);
      if (y < minY) minY = y;
    }
    return minY;
  }

  function solveGroundY(bPitch: number, flH: number, flJ: number, flP: number, blH: number, blJ: number, blP: number): number {
    const fMin = legLowestLocalY(bPitch, HIP_Z_FRONT, flH, flJ, flP);
    const bMin = legLowestLocalY(bPitch, HIP_Z_BACK, blH, blJ, blP);
    return -Math.min(fMin, bMin);
  }

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, standY, 0);
  root.add(bodyPivot);

  // 1) Sleek arched orange tabby torso with cream chest/belly & slim waist
  const tGeo = jitterGeo(new THREE.IcosahedronGeometry(0.28, 3), 0.008, 6.2);
  tGeo.scale(0.76, 0.72, 1.56);
  const tPos = tGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    let x = tPos.getX(i), y = tPos.getY(i), z = tPos.getZ(i);
    const waist = Math.exp(-Math.pow((z + 0.09) / 0.26, 2));
    y += waist * 0.022;
    x *= 1 - waist * 0.10;
    if (z > 0.16) y += (z - 0.16) * 0.07;
    if (z < -0.22) {
      const k = 1 - Math.min(0.28, (-z - 0.22) * 0.52);
      x *= k;
      y *= k;
    }
    tPos.setXYZ(i, x, y, z);
  }
  tGeo.computeVertexNormals();
  const torsoMesh = new THREE.Mesh(
    applyPerFaceColors(tGeo, (c) => {
      const isChest = c.z > 0.16 && Math.abs(c.x) < 0.14 && c.y < 0.14;
      const isBelly = c.y < -0.055 && Math.abs(c.x) < 0.14 && c.z > -0.34;
      if (isChest || isBelly) return new THREE.Color('#f7e4cb');
      const stripe = Math.sin(c.z * 26) > 0.42 && c.y > -0.03;
      return new THREE.Color(stripe ? '#bf5f1b' : '#eb8f3e');
    }, 0.03),
    matVSoft
  );
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  bodyPivot.add(torsoMesh);

  // 2) Deep-seated seamless neck with rounded blend sphere + head
  const neckBasePos = new THREE.Vector3(0, 0.08, 0.29);
  const neckPivot = new THREE.Group();
  neckPivot.position.copy(neckBasePos);
  bodyPivot.add(neckPivot);

  const neckBall = new THREE.Mesh(
    applyPerFaceColors(
      new THREE.IcosahedronGeometry(0.145, 2),
      (c) => new THREE.Color(c.z > 0.04 && c.y < 0.06 ? '#f7e4cb' : '#e88b3a'),
      0.028
    ),
    matVSoft
  );
  neckBall.scale.set(0.96, 0.90, 1.05);
  neckPivot.add(neckBall);

  const neckGeo = new THREE.CylinderGeometry(0.115, 0.155, 0.22, 8);
  const neck = new THREE.Mesh(
    applyPerFaceColors(
      neckGeo,
      (c) => new THREE.Color(c.z > 0.03 && Math.abs(c.x) < 0.09 ? '#f7e4cb' : '#e88b3a'),
      0.028
    ),
    matVSoft
  );
  neck.position.set(0, 0.08, 0.04);
  neck.rotation.x = 0.26;
  neck.castShadow = true;
  neckPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.16, 0.08);
  neckPivot.add(headPivot);

  const head = new THREE.Mesh(
    applyPerFaceColors(
      jitterGeo(new THREE.IcosahedronGeometry(0.205, 2), 0.007, 7.1),
      (c) => new THREE.Color(
        c.y < -0.055 && c.z > 0.06
          ? '#f7e4cb'
          : (c.y > 0.105 && Math.abs(c.x) < 0.06 ? '#bf5f1b' : '#eb8f3e')
      ),
      0.03
    ),
    matVSoft
  );
  head.scale.set(1.06, 0.95, 1.02);
  head.castShadow = true;
  headPivot.add(head);

  [-1, 1].forEach((s) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.148, 4), matOrange);
    ear.position.set(s * 0.132, 0.182, 0.015);
    ear.rotation.z = s * -0.24;
    ear.castShadow = true;
    headPivot.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.096, 3), matPink);
    inner.position.set(s * 0.132, 0.172, 0.050);
    inner.rotation.z = s * -0.24;
    headPivot.add(inner);
  });

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.028, 3), matPink);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.012, 0.205);
  headPivot.add(nose);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.068, 0.135);
  jawPivot.visible = false;
  headPivot.add(jawPivot);

  const mouthCavity = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.046, 0.065), matMouth);
  mouthCavity.position.set(0, -0.008, 0.038);
  jawPivot.add(mouthCavity);

  const tongue = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), matTongue);
  tongue.scale.set(1.15, 0.42, 1.0);
  tongue.position.set(0, -0.022, 0.055);
  jawPivot.add(tongue);

  // Eyes (individual L/R open + closed dark arc so sleep never z-fights or flickers!)
  const matEyeClosed = mkMat({ color: '#1b2028', roughness: 0.45 });
  const eyeL = new THREE.Group(), eyeR = new THREE.Group();
  const eyeLClosed = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 6, 10, Math.PI), matEyeClosed);
  const eyeRClosed = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 6, 10, Math.PI), matEyeClosed);
  ([[eyeL, eyeLClosed, 1], [eyeR, eyeRClosed, -1]] as [any, any, number][]).forEach(([openG, closedArc, s]) => {
    const eg = new THREE.Group();
    eg.position.set(s * 0.092, 0.045, 0.175);
    eg.rotation.y = s * 0.40;
    openG.add(new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), matEyeGreen));
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.023, 8, 8), matPupil);
    p.scale.set(0.76, 1.05, 0.85);
    p.position.z = 0.021;
    openG.add(p);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), matGlint);
    gl.position.set(s * 0.009, 0.011, 0.037);
    openG.add(gl);
    eg.add(openG);

    closedArc.position.set(0, -0.005, 0.034);
    closedArc.rotation.z = s * -0.10;
    closedArc.visible = false;
    eg.add(closedArc);
    headPivot.add(eg);
  });

  // 3) Cauda listrada contínua e lisa (4 segmentos sem degraus)
  const matTailSmooth = new THREE.MeshStandardMaterial({
    vertexColors: true, flatShading: false, roughness: 0.86,
  });
  const tailSegs: any[] = [];
  const tailSpecs = [
    { rFront: 0.055, rBack: 0.048, len: 0.21, yOff: 0.04, zOff: -0.355, basePitch: 0.28, color: '#e88b3a' },
    { rFront: 0.048, rBack: 0.042, len: 0.20, yOff: 0.0,  zOff: -0.195, basePitch: 0.26, color: '#b95a18' },
    { rFront: 0.042, rBack: 0.035, len: 0.19, yOff: 0.0,  zOff: -0.186, basePitch: 0.24, color: '#e88b3a' },
    { rFront: 0.035, rBack: 0.024, len: 0.18, yOff: 0.0,  zOff: -0.176, basePitch: 0.20, color: '#b95a18' }
  ];
  let parentTail = bodyPivot;
  tailSpecs.forEach((sp) => {
    const piv = new THREE.Group();
    piv.position.set(0, sp.yOff, sp.zOff);
    piv.rotation.x = sp.basePitch;
    parentTail.add(piv);

    const cap = new THREE.Mesh(solidGeo(new THREE.SphereGeometry(sp.rFront, 12, 10), sp.color, 0.008), matTailSmooth);
    piv.add(cap);

    const g = new THREE.CylinderGeometry(sp.rBack, sp.rFront, sp.len, 16, 1);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, -sp.len / 2);
    const mesh = new THREE.Mesh(solidGeo(g, sp.color, 0.01), matTailSmooth);
    mesh.castShadow = true;
    piv.add(mesh);

    piv.userData.basePitch = sp.basePitch;
    tailSegs.push(piv);
    parentTail = piv;
  });
  const tipCap = new THREE.Mesh(solidGeo(new THREE.SphereGeometry(0.024, 12, 10), '#b95a18', 0.008), matTailSmooth);
  tipCap.position.set(0, 0, -0.175);
  parentTail.add(tipCap);

  // 4) 4 articulated quadruped legs with rounded hip/shoulder ball caps
  function makeCatLeg(x: number, z: number, isFront: boolean) {
    const hip = new THREE.Group();
    hip.position.set(x, HIP_Y, z);
    bodyPivot.add(hip);

    const upperRTop = isFront ? 0.068 : 0.080;
    const upperRBot = isFront ? 0.056 : 0.062;

    const hipCap = new THREE.Mesh(
      solidGeo(new THREE.IcosahedronGeometry(upperRTop * 1.05, 1), '#e88b3a', 0.022),
      matVSoft
    );
    hipCap.castShadow = true;
    hip.add(hipCap);

    const upper = new THREE.Mesh(
      solidGeo(new THREE.CylinderGeometry(upperRTop, upperRBot, 0.175, 6), '#e88b3a', 0.028),
      matVSoft
    );
    upper.position.y = -0.075;
    upper.castShadow = true;
    hip.add(upper);

    const joint = new THREE.Group();
    joint.position.set(0, -L1, 0);
    hip.add(joint);

    const jCap = new THREE.Mesh(
      solidGeo(new THREE.IcosahedronGeometry(upperRBot * 0.94, 1), '#eb9548', 0.02),
      matVSoft
    );
    joint.add(jCap);

    const lower = new THREE.Mesh(
      solidGeo(new THREE.CylinderGeometry(upperRBot * 0.95, 0.050, 0.16, 6), '#e88b3a', 0.028),
      matVSoft
    );
    lower.position.y = -0.068;
    lower.castShadow = true;
    joint.add(lower);

    const paw = new THREE.Group();
    paw.position.set(0, -L2, PAW_Z_OFF);
    joint.add(paw);

    const foot = new THREE.Mesh(
      solidGeo(new THREE.IcosahedronGeometry(0.052, 1), '#f7e4cb', 0.022),
      matVSoft
    );
    foot.scale.set(1.05, 0.56, 1.28);
    foot.position.set(0, FOOT_Y, FOOT_Z);
    foot.castShadow = true;
    paw.add(foot);

    return { hip, joint, paw, isFront };
  }
  const fl = makeCatLeg(0.115, HIP_Z_FRONT, true), fr = makeCatLeg(-0.115, HIP_Z_FRONT, true);
  const bl = makeCatLeg(0.122, HIP_Z_BACK, false), br = makeCatLeg(-0.122, HIP_Z_BACK, false);

  function poseLeg(leg: any, hipX: number, jointX: number, pawX = 0) {
    leg.hip.rotation.x = hipX;
    leg.joint.rotation.x = jointX;
    leg.paw.rotation.x = pawX;
  }

  // 5) Floating Zzz sprites for 'sleep'
  const zzzGroup = new THREE.Group();
  zzzGroup.visible = false;
  root.add(zzzGroup);
  const zzzSprites = [
    { glyph: 'z', color: '#c25e18', phase: 0.0, size: 0.15, xOff: 0.14 },
    { glyph: 'Z', color: '#b45309', phase: 0.33, size: 0.20, xOff: 0.22 },
    { glyph: 'Z', color: '#92400e', phase: 0.66, size: 0.25, xOff: 0.30 }
  ].map((d) => {
    const sp = createTextSprite(d.glyph, d.color, 92);
    sp.scale.set(d.size, d.size, 1);
    sp.userData = d;
    zzzGroup.add(sp);
    return sp;
  });

  // Fur puff bits for 'startle'
  const puffGroup = new THREE.Group();
  puffGroup.visible = false;
  root.add(puffGroup);
  const puffColors = ['#eb8f3e', '#f7e4cb', '#bf5f1b'];
  const puffGeo = new THREE.OctahedronGeometry(0.036, 0);
  const puffBits: any[] = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: puffColors[i % puffColors.length],
      flatShading: true,
      transparent: true,
      opacity: 0.92
    });
    const m = new THREE.Mesh(puffGeo, mat);
    m.userData = {
      angle: (i / 12) * Math.PI * 2,
      elev: ((i % 3) - 0.8) * 0.25,
      speed: 0.55 + (i % 3) * 0.2,
      delay: (i % 4) * 0.02
    };
    puffGroup.add(m);
    puffBits.push(m);
  }

  // Contact shadow
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#7a5e42', transparent: true, opacity: 0.20, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const shadowBlob = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), shadowMat);
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = 0.008;
  group.add(shadowBlob);

  let anim: CatAnim = options.initialAnimation || 'stretch';
  let t = 0, sT = 0;

  function setAnimation(name: CatAnim): boolean {
    if (!(CAT_ANIMATIONS as readonly string[]).includes(name)) return false;
    anim = name;
    sT = 0;
    return true;
  }

  function update(dt = 0.016): void {
    t += dt; sT += dt;
    let y = standY, bPitch = 0, bRoll = 0, bYaw = 0;
    let nX = 0, hX = 0, hY = 0, hZ = 0, jawOpen = 0;
    let torsoScaleX = 1.0, torsoScaleY = 1.0, torsoScaleZ = 1.0;
    let tailWaveAmp = 0.24, tailWaveFreq = 2.0, tailPitchBase = 0.25, tailYawBase = 0;
    let eL = 1, eR = 1;

    let flH = -0.08, flJ = 0.14, flP = -0.06;
    let frH = -0.08, frJ = 0.14, frP = -0.06;
    let blH =  0.12, blJ = -0.20, blP = 0.08;
    let brH =  0.12, brJ = -0.20, brP = 0.08;

    zzzGroup.visible = (anim === 'sleep');
    puffGroup.visible = (anim === 'startle');

    if (anim === 'sleep') {
      bPitch = 0.02;
      nX = 0.22; hY = 0.62; hX = 0.20;
      tailPitchBase = -0.04;
      tailYawBase = 0.62;
      tailWaveAmp = 0.03;
      // Cozy cat-loaf tuck: paws flat ON y = 0, never sinking!
      flH = -1.42; flJ = 2.35; flP = -(bPitch + flH + flJ);
      frH = flH; frJ = flJ; frP = flP;
      blH =  1.35; blJ = -2.25; blP = -(bPitch + blH + blJ);
      brH = blH; brJ = blJ; brP = blP;
      y = Math.max(0.22, solveGroundY(bPitch, flH, flJ, flP, blH, blJ, blP)) + Math.max(0, Math.sin(t * 1.4)) * 0.004;
      const peek = t % 6.2;
      eL = 0.08;
      eR = (peek > 4.4 && peek < 5.3) ? 0.95 : 0.08;

      zzzSprites.forEach((sp: any) => {
        const d = sp.userData;
        const u = (t * 0.45 + d.phase) % 1;
        sp.position.set(d.xOff + Math.sin(u * Math.PI * 2) * 0.05 + u * 0.13, 0.62 + u * 0.56, 0.28);
        const fade = u < 0.2 ? u / 0.2 : u > 0.72 ? (1 - u) / 0.28 : 1;
        const sc = d.size * (0.75 + u * 0.42);
        sp.scale.set(sc, sc, 1);
        sp.material.opacity = fade * 0.92;
      });

    } else if (anim === 'idle') {
      y = 0.345;
      bPitch = -0.34;
      nX = 0.18;
      hX = 0.16; hY = Math.sin(t * 1.0) * 0.30;
      flH = 0.28; flJ = 0.06; flP = -0.02;
      frH = 0.28; frJ = 0.06; frP = -0.02;
      blH = -1.08; blJ = 0.92; blP = 0.16;
      brH = -1.08; brJ = 0.92; brP = 0.16;
      y = solveGroundY(bPitch, flH, flJ, flP, blH, blJ, blP);
      tailPitchBase = -0.05;
      tailYawBase = 0.15;
      tailWaveAmp = 0.30; tailWaveFreq = 2.1;

    } else if (anim === 'walk') {
      const p = sT * 4.4;
      const sA = Math.sin(p), cA = Math.max(0, Math.cos(p));
      const sB = Math.sin(p + Math.PI), cB = Math.max(0, Math.cos(p + Math.PI));
      y = standY + Math.abs(Math.sin(p)) * 0.018;
      bPitch = Math.sin(p * 2) * 0.025;
      nX = 0.04 + Math.sin(p * 2) * 0.03;
      flH = -sA * 0.36 - 0.06; flJ = 0.14 + cA * 0.54; flP = -flH - flJ;
      brH = -sA * 0.34 + 0.10; brJ = -0.20 - cA * 0.50; brP = -brH - brJ;
      frH = -sB * 0.36 - 0.06; frJ = 0.14 + cB * 0.54; frP = -frH - frJ;
      blH = -sB * 0.34 + 0.10; blJ = -0.20 - cB * 0.50; blP = -blH - blJ;
      tailPitchBase = 0.24;
      tailWaveAmp = 0.34; tailWaveFreq = 3.2;

    } else if (anim === 'run') {
      const p = sT * 11.4;
      const air = Math.max(0, Math.cos(p));
      y = standY + air * 0.12 - Math.max(0, -Math.cos(p)) * 0.04;
      bPitch = Math.sin(p - 0.5) * 0.18;
      nX = 0.12 - Math.sin(p - 0.3) * 0.10;
      hX = -0.10;
      const flP0 = Math.sin(p), frP0 = Math.sin(p + 0.24);
      const blP0 = Math.sin(p + Math.PI), brP0 = Math.sin(p + Math.PI + 0.24);
      flH = -flP0 * 0.60 - 0.08; flJ = 0.22 + Math.max(0, Math.cos(p)) * 0.72; flP = -flH - flJ;
      frH = -frP0 * 0.60 - 0.08; frJ = 0.22 + Math.max(0, Math.cos(p + 0.24)) * 0.72; frP = -frH - frJ;
      blH = -blP0 * 0.62 + 0.10; blJ = -0.20 - Math.max(0, Math.cos(p + Math.PI)) * 0.68; blP = -blH - blJ;
      brH = -brP0 * 0.62 + 0.10; brJ = -0.20 - Math.max(0, Math.cos(p + Math.PI + 0.24)) * 0.68; brP = -brH - brJ;
      tailPitchBase = -0.12;
      tailWaveAmp = 0.32; tailWaveFreq = 8.8;

    } else if (anim === 'jump') {
      const cycle = 1.55;
      const u = (sT % cycle) / cycle;
      if (u < 0.22) {
        const c = easeInOutSine(u / 0.22);
        y = standY - c * 0.10;
        bPitch = 0.18 * c;
        nX = 0.10 * c;
        flH = -0.42 * c; flJ = 0.80 * c; flP = -0.38 * c;
        frH = flH; frJ = flJ; frP = flP;
        blH = 0.48 * c; blJ = -0.86 * c; blP = 0.38 * c;
        brH = blH; brJ = blJ; brP = blP;
      } else if (u < 0.78) {
        const lu = (u - 0.22) / 0.56;
        const arc = Math.sin(lu * Math.PI);
        y = standY + arc * 1.05;
        bPitch = lerp(-0.46, 0.38, lu);
        nX = lerp(-0.14, 0.16, lu);
        hX = -bPitch * 0.52;
        const reach = Math.sin(lu * Math.PI);
        flH = lerp(-0.96, -0.62, lu); flJ = lerp(0.14, 0.32, reach); flP = 0.18;
        frH = flH; frJ = flJ; frP = flP;
        blH = lerp(0.96, -0.36, lu); blJ = lerp(-0.16, -0.28, reach); blP = 0.22;
        brH = blH; brJ = blJ; brP = blP;
        tailPitchBase = -0.18 * arc;
      } else {
        const rec = easeOutCubic((u - 0.78) / 0.22);
        const squish = Math.sin(rec * Math.PI);
        y = standY - squish * 0.08;
        bPitch = squish * 0.12;
        flH = -squish * 0.32; flJ = squish * 0.64; flP = -squish * 0.32;
        frH = flH; frJ = flJ; frP = flP;
        blH = squish * 0.38; blJ = -squish * 0.72; blP = squish * 0.34;
        brH = blH; brJ = blJ; brP = blP;
      }

    } else if (anim === 'stretch') {
      // Classic deep cat stretch with EXACT FK ground locking:
      // All 4 paws stay completely flat ON y = 0 at every point of the cycle!
      const u = easeInOutSine(Math.sin(sT * 1.35) * 0.5 + 0.5);
      bPitch = lerp(0, 0.46, u);
      nX = lerp(0, -0.20, u);
      hX = lerp(0, -0.28, u);
      flH = lerp(-0.08, -1.66, u);
      flJ = lerp(0.14, 0.08, u);
      flP = -(bPitch + flH + flJ);
      frH = flH; frJ = flJ; frP = flP;

      blH = lerp(0.12, -0.34, u);
      blJ = lerp(-0.20, -0.10, u);
      blP = -(bPitch + blH + blJ);
      brH = blH; brJ = blJ; brP = blP;

      y = solveGroundY(bPitch, flH, flJ, flP, blH, blJ, blP);
      tailPitchBase = lerp(0.25, 0.56, u);
      tailWaveAmp = 0.07;

    } else if (anim === 'look') {
      const step = Math.floor(t / 1.15) % 5;
      y = standY;
      nX = -0.05;
      if (step === 0) { hY = 0.74; hX = -0.04; hZ = -0.14; }
      else if (step === 1) { hY = 0.32; hX = -0.40; hZ = -0.16; }
      else if (step === 2) { hY = -0.74; hX = -0.08; hZ = 0.14; }
      else if (step === 3) { hY = -0.26; hX = -0.46; hZ = 0.12; }
      else { hY = 0.0; hX = -0.18; hZ = 0.06; }
      tailWaveAmp = 0.22; tailWaveFreq = 2.6;

    } else if (anim === 'roar') {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.0);
      y = standY + 0.006;
      bPitch = -0.05 - pulse * 0.03;
      torsoScaleX = 1 + pulse * 0.04;
      torsoScaleY = 1 + pulse * 0.04;
      nX = -0.24 - pulse * 0.14;
      hX = -0.22 - pulse * 0.15;
      jawOpen = 0.26 + pulse * 0.26;
      tailPitchBase = 0.36;
      tailWaveAmp = 0.30; tailWaveFreq = 3.8;

    } else if (anim === 'startle') {
      const u = (sT % 1.85) / 1.85;
      const recoil = u < 0.42 ? Math.sin((u / 0.42) * Math.PI * 0.9) : Math.max(0, 1 - (u - 0.42) / 0.58);
      const hop = u < 0.36 ? Math.sin((u / 0.36) * Math.PI) * 0.26 : 0;
      bPitch = -0.06 * recoil;
      bRoll = Math.sin(t * 30) * 0.08 * recoil;
      bYaw = Math.sin(t * 22) * 0.06 * recoil;
      torsoScaleX = 1 + recoil * 0.18;
      torsoScaleY = 1 + recoil * 0.26;
      torsoScaleZ = 1 - recoil * 0.10;
      nX = -0.14 * recoil;
      hX = -0.10 * recoil;
      jawOpen = recoil * 0.38;
      flH = -0.34 * recoil; flJ = 0.12; flP = 0.22 * recoil;
      frH = flH; frJ = flJ; frP = flP;
      blH = 0.32 * recoil; blJ = -0.10; blP = -0.22 * recoil;
      brH = blH; brJ = blJ; brP = blP;
      y = solveGroundY(bPitch, flH, flJ, flP, blH, blJ, blP) + hop;
      tailPitchBase = 0.58;
      tailWaveAmp = 0.05;

      puffBits.forEach((fm: any) => {
        const d = fm.userData;
        const fu = clamp((u - d.delay) / (0.88 - d.delay), 0, 1);
        if (fu <= 0) { fm.visible = false; return; }
        fm.visible = true;
        const spread = easeOutCubic(Math.min(1, fu * 1.4)) * (0.28 + d.speed * 0.48);
        fm.position.set(
          Math.cos(d.angle) * spread,
          Math.max(0.04, standY + 0.16 + Math.sin(Math.min(1, fu * 2) * Math.PI * 0.5) * (0.26 + d.elev * 0.3) - fu * fu * 0.55),
          Math.sin(d.angle) * spread
        );
        fm.rotation.set(fu * 5, fu * 4, fu * 3);
        const fade = fu > 0.65 ? 1 - (fu - 0.65) / 0.35 : 1;
        fm.scale.setScalar(Math.max(0.01, fade));
        fm.material.opacity = fade * 0.9;
      });
    }

    if (anim !== 'sleep') {
      const bk = t % 4.6;
      const b = bk > 4.44 ? Math.sin(((bk - 4.44) / 0.16) * Math.PI) : 0;
      const openY = Math.max(0.08, 1 - b * 0.92);
      eL = openY;
      eR = openY;
    }

    const smooth = 1 - Math.exp(-11 * Math.min(dt, 0.05));
    // During stretch, snap position.y directly to the exact FK result so zero lag ever dips a paw below y = 0!
    if (anim === 'stretch' || anim === 'sleep') {
      bodyPivot.position.y = y;
      bodyPivot.rotation.x = bPitch;
    } else {
      bodyPivot.position.y = lerp(bodyPivot.position.y, y, smooth);
      bodyPivot.rotation.x = lerp(bodyPivot.rotation.x, bPitch, smooth);
    }
    bodyPivot.rotation.z = lerp(bodyPivot.rotation.z, bRoll, smooth);
    bodyPivot.rotation.y = lerp(bodyPivot.rotation.y, bYaw, smooth);
    torsoMesh.scale.set(
      lerp(torsoMesh.scale.x, torsoScaleX, smooth),
      lerp(torsoMesh.scale.y, torsoScaleY, smooth),
      lerp(torsoMesh.scale.z, torsoScaleZ, smooth)
    );

    neckPivot.rotation.x = lerp(neckPivot.rotation.x, nX, smooth);
    headPivot.rotation.set(
      lerp(headPivot.rotation.x, hX, smooth),
      lerp(headPivot.rotation.y, hY, smooth),
      lerp(headPivot.rotation.z, hZ, smooth)
    );

    jawPivot.visible = jawOpen > 0.04;
    jawPivot.rotation.x = lerp(jawPivot.rotation.x, jawOpen, smooth);

    tailSegs.forEach((seg: any, idx: number) => {
      const wave = Math.sin(t * tailWaveFreq - idx * 0.72) * tailWaveAmp;
      const pitchT = seg.userData.basePitch + (idx === 0 ? tailPitchBase - 0.25 : 0);
      seg.rotation.x = lerp(seg.rotation.x, pitchT, smooth);
      seg.rotation.y = lerp(seg.rotation.y, tailYawBase * (idx === 0 ? 1 : 0.42) + wave, smooth);
    });

    poseLeg(fl, flH, flJ, flP);
    poseLeg(fr, frH, frJ, frP);
    poseLeg(bl, blH, blJ, blP);
    poseLeg(br, brH, brJ, brP);

    const lClosed = eL < 0.25;
    const rClosed = eR < 0.25;
    eyeL.visible = !lClosed;
    eyeLClosed.visible = lClosed;
    eyeR.visible = !rClosed;
    eyeRClosed.visible = rClosed;
    if (!lClosed) eyeL.scale.y = lerp(eyeL.scale.y, eL, 0.30);
    if (!rClosed) eyeR.scale.y = lerp(eyeR.scale.y, eR, 0.30);

    // Scale contact shadow softly based on height above ground
    const hAbove = Math.max(0, bodyPivot.position.y - standY);
    const sScale = clamp(1 - hAbove * 0.42, 0.48, 1.15);
    shadowBlob.scale.set(sScale, sScale, 1);
    shadowMat.opacity = clamp(0.22 - hAbove * 0.12, 0.07, 0.24);
  }

  return {
    group,
    bodyPivot,
    setAnimation,
    update,
    getAnimation: () => anim,
    getAnimations: () => [...CAT_ANIMATIONS],
    meta: 'Gato dos Telhados (~25 cm ombro) — cotovelos, joelhos, cauda de 4 segmentos e patas com trava FK no chão'
  };
}
