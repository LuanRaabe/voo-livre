// Pedestre cartunesco procedural do Procedural (portado do visualizador
// aprovado humano_voo_livre.html). Suporta Adulto, Idoso (baixinho,
// corcunda, óculos redondos e bengala) e Criança (cabeça maior,
// passos rápidos), sexo Masc./Fem. com regras estritas de combinações
// válidas, 4 roupas (Camiseta, Regata com braço inteiro em matSkin,
// Moletom, Vestido), 8 estilos de cabelo (incluindo Longo, Tranças e
// Rabo de cavalo ampliado), pele, cor de cabelo, olhos e cores de roupa.
//
// Implementa a mesma interface PedestrianModel de pedestrianModel.ts
// para troca direta sem quebrar rotas, colisão, debug ou testes.
import type { PedestrianModel } from './pedestrianModel';

export type PedAge = 'adult' | 'elder' | 'child';
export type PedSex = 'm' | 'f';
export type PedOutfit = 'tshirt' | 'tank' | 'hoodie' | 'dress';
export type PedHair =
  | 'short'
  | 'spiky'
  | 'puff'
  | 'pony'
  | 'bun'
  | 'long'
  | 'braids'
  | 'bald';

const SKIN_PAL = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#9d6233', '#6b3e22'];
const EYE_PAL = ['#4a2d1b', '#2563eb', '#16a34a', '#d97706', '#64748b'];
const TOP_PAL = ['#2ea84f', '#e15b4b', '#3b82f6', '#eab308', '#8b5cf6', '#ec4899', '#f8fafc'];
const BOT_PAL = ['#2470c8', '#334155', '#e8e2d4', '#3f8f83', '#5a4a3a', '#be123c'];

export const ALLOWED_OUTFITS: Record<string, PedOutfit[]> = {
  'adult:m': ['tshirt', 'tank', 'hoodie'],
  'adult:f': ['tshirt', 'tank', 'hoodie', 'dress'],
  'elder:m': ['tshirt', 'tank', 'hoodie'],
  'elder:f': ['tshirt', 'hoodie', 'dress'],
  'child:m': ['tshirt', 'tank', 'hoodie'],
  'child:f': ['tshirt', 'tank', 'hoodie', 'dress'],
};
export const ALLOWED_HAIR: Record<string, PedHair[]> = {
  'adult:m': ['short', 'spiky', 'puff', 'bald'],
  'adult:f': ['short', 'puff', 'pony', 'bun', 'long', 'braids'],
  'elder:m': ['short', 'bald'],
  'elder:f': ['short', 'puff', 'bun', 'long', 'braids'],
  'child:m': ['short', 'spiky', 'puff'],
  'child:f': ['short', 'puff', 'pony', 'bun', 'long', 'braids'],
};
export const ALLOWED_HAIR_COLORS: Record<PedAge, string[]> = {
  elder: ['#cbd5e1', '#f8fafc', '#94a3b8'],
  adult: ['#18181b', '#3b2517', '#8a5a32', '#d4a348', '#b8432b'],
  child: ['#18181b', '#3b2517', '#8a5a32', '#d4a348', '#b8432b'],
};

const CLIP_DURATIONS: Record<string, number> = {
  Walk: 1.08,
  Walk_Female: 1.0,
  Jog: 0.72,
  Idle_A: 3.2,
  Idle_Subtle: 2.6,
  Idle_TalkingPhone: 2.9,
  Sitting_Idle: 2.1,
  Splat: 0.85,
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return s - Math.floor(s);
}

function hashInt(seed: number, salt: number): number {
  let x = (seed * 374761393 + salt * 668265263) | 0;
  x = ((x ^ (x >>> 13)) * 1274126177) | 0;
  return ((x ^ (x >>> 16)) >>> 0);
}

function jitterGeo(geo: any, amount: number, seed: number): any {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = (hash3(x + seed, y - seed, z * 1.3 + seed) - 0.5) * 2 * amount;
    const len = Math.hypot(x, y, z) || 1;
    pos.setXYZ(i, x + (x / len) * n, y + (y / len) * n, z + (z / len) * n);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface PedVariantSpec {
  age: PedAge;
  sex: PedSex;
  outfit: PedOutfit;
  hair: PedHair;
  skin: string;
  hairColor: string;
  eyeColor: string;
  topColor: string;
  botColor: string;
}

// Gera uma combinação determinística e sempre válida a partir do índice.
export function pedestrianSpecForVariant(variant: number): PedVariantSpec {
  const v = ((Math.floor(variant) % 1000) + 1000) % 1000;
  // ~60% adultos, ~20% idosos, ~20% crianças
  const ageRoll = hashInt(v, 1) % 10;
  const age: PedAge = ageRoll < 6 ? 'adult' : ageRoll < 8 ? 'elder' : 'child';
  const sex: PedSex = (hashInt(v, 2) % 2) === 0 ? 'm' : 'f';
  const key = `${age}:${sex}`;
  const outfits = ALLOWED_OUTFITS[key];
  const hairs = ALLOWED_HAIR[key];
  const hColors = ALLOWED_HAIR_COLORS[age];
  return {
    age,
    sex,
    outfit: outfits[hashInt(v, 3) % outfits.length],
    hair: hairs[hashInt(v, 4) % hairs.length],
    skin: SKIN_PAL[hashInt(v, 5) % SKIN_PAL.length],
    hairColor: hColors[hashInt(v, 6) % hColors.length],
    eyeColor: EYE_PAL[hashInt(v, 7) % EYE_PAL.length],
    topColor: TOP_PAL[hashInt(v, 8) % TOP_PAL.length],
    botColor: BOT_PAL[hashInt(v, 9) % BOT_PAL.length],
  };
}

export function createPedestrianProcedural(variant: number): PedestrianModel {
  const cfg = pedestrianSpecForVariant(variant);
  const std = (o: any) => new THREE.MeshStandardMaterial({ flatShading: true, ...o });

  const matTop = std({ color: cfg.topColor, roughness: 0.78 });
  const matBot = std({ color: cfg.botColor, roughness: 0.80 });
  const matSkin = std({ color: cfg.skin, roughness: 0.70 });
  const matHair = std({ color: cfg.hairColor, roughness: 0.80 });
  const matIris = std({ color: cfg.eyeColor, roughness: 0.25 });
  const matSclera = std({ color: '#ffffff', roughness: 0.25 });
  const matPupil = std({ color: '#0f172a', roughness: 0.16 });
  const matGlint = std({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.75 });
  const matBlush = std({ color: '#f29cb0', roughness: 0.9, transparent: true, opacity: 0.55 });
  const matGlasses = std({ color: '#334155', roughness: 0.4, metalness: 0.3 });
  const matWood = std({ color: '#9c6b47', roughness: 0.85 });
  const matPhone = std({ color: '#1e293b', roughness: 0.35, metalness: 0.2 });
  const matScreen = std({ color: '#7dd3fc', emissive: '#38bdf8', emissiveIntensity: 0.65 });
  const matSplat = std({ color: '#f1f5f9', roughness: 0.45 });

  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  const root = new THREE.Group();
  group.add(root);

  const standY = 0.82;
  const pelvis = new THREE.Group();
  pelvis.position.set(0, standY, 0);
  root.add(pelvis);

  const hipsMesh = new THREE.Mesh(
    jitterGeo(new THREE.CylinderGeometry(0.17, 0.185, 0.16, 8), 0.008, 1.4),
    matBot,
  );
  hipsMesh.scale.set(1.06, 1, 0.85);
  hipsMesh.position.y = 0.02;
  hipsMesh.castShadow = true;
  pelvis.add(hipsMesh);

  if (cfg.outfit === 'dress') {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.31, 0.40, 10), matTop);
    skirt.position.set(0, -0.10, 0);
    skirt.castShadow = true;
    pelvis.add(skirt);
  }

  const spine = new THREE.Group();
  spine.position.set(0, 0.10, 0);
  pelvis.add(spine);

  const torso = new THREE.Mesh(
    jitterGeo(new THREE.CylinderGeometry(0.20, 0.168, 0.42, 8), 0.011, 2.7),
    matTop,
  );
  torso.scale.set(cfg.sex === 'f' ? 0.94 : 1.12, 1, 0.82);
  torso.position.y = 0.21;
  torso.castShadow = true;
  spine.add(torso);

  if (cfg.age === 'elder') {
    const hunch = new THREE.Mesh(
      jitterGeo(new THREE.IcosahedronGeometry(0.165, 1), 0.01, 6.1),
      matTop,
    );
    hunch.scale.set(1.05, 0.88, 0.82);
    hunch.position.set(0, 0.34, -0.11);
    hunch.castShadow = true;
    spine.add(hunch);
  }

  if (cfg.outfit === 'hoodie') {
    const hood = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.045, 6, 12), matTop);
    hood.rotation.x = Math.PI / 2;
    hood.position.set(0, 0.41, -0.04);
    spine.add(hood);
  }

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.44, 0.015);
  headPivot.scale.setScalar(cfg.age === 'child' ? 1.38 : cfg.age === 'elder' ? 1.16 : 1.10);
  spine.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.078, 0.11, 7), matSkin);
  neck.position.y = 0.02;
  headPivot.add(neck);

  const head = new THREE.Mesh(
    jitterGeo(new THREE.IcosahedronGeometry(0.205, 2), 0.008, 4.1),
    matSkin,
  );
  head.scale.set(0.98, 1.0, 0.96);
  head.position.y = 0.21;
  head.castShadow = true;
  headPivot.add(head);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.IcosahedronGeometry(0.048, 1), matSkin);
    ear.position.set(s * 0.20, 0.20, -0.01);
    ear.scale.set(0.55, 0.95, 0.8);
    headPivot.add(ear);
  }

  const nose = new THREE.Mesh(new THREE.IcosahedronGeometry(0.036, 1), matSkin);
  nose.position.set(0, 0.18, 0.20);
  headPivot.add(nose);

  for (const s of [-1, 1]) {
    const bl = new THREE.Mesh(new THREE.CircleGeometry(0.034, 10), matBlush);
    bl.position.set(s * 0.115, 0.155, 0.178);
    bl.rotation.y = s * 0.45;
    headPivot.add(bl);
  }

  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.007, 5, 10, Math.PI), matPupil);
  smile.position.set(0, 0.135, 0.184);
  smile.rotation.z = Math.PI;
  headPivot.add(smile);

  const eyeOpen: any[] = [];
  const eyeClosed: any[] = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(s * 0.072, 0.225, 0.172);
    eg.rotation.y = s * 0.22;
    eg.add(new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), matSclera));
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.029, 10, 8), matIris);
    iris.position.set(0, 0, 0.022);
    eg.add(iris);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 8), matPupil);
    pupil.position.set(0, 0, 0.036);
    eg.add(pupil);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), matGlint);
    glint.position.set(s * 0.008, 0.010, 0.046);
    eg.add(glint);
    if (cfg.sex === 'f') {
      const lash = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.009, 0.008), matPupil);
      lash.position.set(s * 0.016, 0.038, 0.028);
      lash.rotation.z = s * -0.35;
      eg.add(lash);
    }
    headPivot.add(eg);
    eyeOpen.push(eg);

    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.030, 0.007, 5, 10, Math.PI), matPupil);
    arc.position.set(s * 0.072, 0.225, 0.194);
    arc.rotation.set(0, s * 0.22, Math.PI);
    arc.visible = false;
    headPivot.add(arc);
    eyeClosed.push(arc);
  }

  if (cfg.age === 'elder') {
    for (const s of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 6, 14), matGlasses);
      rim.position.set(s * 0.072, 0.225, 0.212);
      headPivot.add(rim);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.008, 0.008), matGlasses);
    bridge.position.set(0, 0.228, 0.214);
    headPivot.add(bridge);
  }

  // Cabelo conforme cfg.hair
  const makeCap = () => {
    const cap = new THREE.Mesh(
      jitterGeo(new THREE.IcosahedronGeometry(0.215, 2), 0.010, 7.2),
      matHair,
    );
    cap.scale.set(0.99, 0.72, 1.0);
    cap.position.set(0, 0.275, -0.02);
    cap.castShadow = true;
    return cap;
  };
  if (cfg.hair === 'short') {
    headPivot.add(makeCap());
  } else if (cfg.hair === 'spiky') {
    headPivot.add(makeCap());
    for (let i = 0; i < 6; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.14, 4), matHair);
      const a = (i / 6) * Math.PI * 1.1 - 0.55;
      spike.position.set(Math.sin(a) * 0.13, 0.40 - Math.abs(i - 2.5) * 0.018, 0.06 - i * 0.02);
      spike.rotation.z = -a * 0.55;
      spike.rotation.x = 0.25;
      headPivot.add(spike);
    }
  } else if (cfg.hair === 'puff') {
    const pMain = new THREE.Mesh(
      jitterGeo(new THREE.IcosahedronGeometry(0.235, 2), 0.022, 9.1),
      matHair,
    );
    pMain.scale.set(1.06, 0.88, 1.04);
    pMain.position.set(0, 0.295, -0.025);
    pMain.castShadow = true;
    headPivot.add(pMain);
  } else if (cfg.hair === 'pony') {
    headPivot.add(makeCap());
    const ponyTie = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.014, 6, 12), matTop);
    ponyTie.position.set(0, 0.27, -0.205);
    ponyTie.rotation.x = 0.4;
    headPivot.add(ponyTie);
    const ponyGeo = new THREE.ConeGeometry(0.112, 0.42, 7);
    ponyGeo.rotateX(-2.45);
    const pony = new THREE.Mesh(ponyGeo, matHair);
    pony.position.set(0, 0.14, -0.28);
    pony.castShadow = true;
    headPivot.add(pony);
  } else if (cfg.hair === 'bun') {
    headPivot.add(makeCap());
    const bun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.095, 1), matHair);
    bun.position.set(0, 0.36, -0.17);
    bun.castShadow = true;
    headPivot.add(bun);
  } else if (cfg.hair === 'long') {
    headPivot.add(makeCap());
    const backSheet = new THREE.Mesh(
      jitterGeo(new THREE.BoxGeometry(0.36, 0.44, 0.12), 0.012, 11.4),
      matHair,
    );
    backSheet.position.set(0, 0.08, -0.16);
    backSheet.rotation.x = 0.08;
    backSheet.castShadow = true;
    headPivot.add(backSheet);
    for (const side of [-1, 1]) {
      const lock = new THREE.Mesh(
        jitterGeo(new THREE.CylinderGeometry(0.055, 0.068, 0.36, 6), 0.008, side + 14),
        matHair,
      );
      lock.position.set(side * 0.18, 0.09, -0.02);
      lock.rotation.z = side * -0.08;
      lock.castShadow = true;
      headPivot.add(lock);
    }
  } else if (cfg.hair === 'braids') {
    headPivot.add(makeCap());
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bead = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052 - i * 0.004, 1), matHair);
        bead.position.set(side * (0.195 + i * 0.006), 0.16 - i * 0.088, 0.02 - i * 0.012);
        bead.scale.set(0.95, 1.18, 0.95);
        bead.castShadow = true;
        headPivot.add(bead);
      }
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.010, 5, 10), matTop);
      tie.position.set(side * 0.215, -0.14, -0.02);
      tie.rotation.x = Math.PI / 2;
      headPivot.add(tie);
    }
  } else if (cfg.hair === 'bald') {
    for (const s of [-1, 1]) {
      const sideT = new THREE.Mesh(
        jitterGeo(new THREE.IcosahedronGeometry(0.095, 1), 0.01, s + 3),
        matHair,
      );
      sideT.scale.set(0.65, 0.85, 1.25);
      sideT.position.set(s * 0.17, 0.24, -0.04);
      headPivot.add(sideT);
    }
    const backT = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), matHair);
    backT.scale.set(1.3, 0.65, 0.65);
    backT.position.set(0, 0.21, -0.17);
    headPivot.add(backT);
  }

  const splatMesh = new THREE.Mesh(
    jitterGeo(new THREE.IcosahedronGeometry(0.072, 1), 0.012, 5.5),
    matSplat,
  );
  splatMesh.scale.set(1.25, 0.48, 1.15);
  splatMesh.position.set(0.03, 0.41, 0.02);
  splatMesh.visible = false;
  headPivot.add(splatMesh);

  // Braços (regata usa matSkin no ombro e parte superior — braço nunca desaparece!)
  const armMat = cfg.outfit === 'tank' ? matSkin : matTop;
  const shoulderX = cfg.sex === 'f' ? 0.21 : 0.245;
  const makeArm = (s: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(s * shoulderX, 0.38, 0);
    spine.add(shoulder);
    const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.074, 1), armMat);
    cap.castShadow = true;
    shoulder.add(cap);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.058, 0.15, 7), armMat);
    sleeve.position.y = -0.07;
    sleeve.castShadow = true;
    shoulder.add(sleeve);
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.043, 0.18, 6), matSkin);
    upperArm.position.y = -0.19;
    upperArm.castShadow = true;
    shoulder.add(upperArm);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    shoulder.add(elbow);
    elbow.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 1), matSkin));
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.035, 0.23, 6), matSkin);
    fore.position.y = -0.115;
    fore.castShadow = true;
    elbow.add(fore);
    const hand = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 1), matSkin);
    hand.position.y = -0.245;
    hand.castShadow = true;
    elbow.add(hand);
    return { shoulder, elbow, hand };
  };
  const armL = makeArm(1);
  const armR = makeArm(-1);

  const phone = new THREE.Group();
  phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.014), matPhone));
  const pScr = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.004), matScreen);
  pScr.position.z = 0.008;
  phone.add(pScr);
  phone.position.set(0, -0.26, 0.04);
  phone.rotation.x = -0.4;
  phone.visible = false;
  armR.elbow.add(phone);

  const cane = new THREE.Group();
  if (cfg.age === 'elder') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.013, 0.78, 6), matWood);
    shaft.position.y = -0.37;
    shaft.castShadow = true;
    cane.add(shaft);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.030, 0.13), matWood);
    grip.position.set(0, 0.015, 0.04);
    cane.add(grip);
    cane.position.set(0.01, -0.24, 0.05);
    cane.rotation.x = 0.22;
    armR.elbow.add(cane);
  }

  const makeLeg = (s: number) => {
    const hip = new THREE.Group();
    hip.position.set(s * 0.108, -0.04, 0);
    pelvis.add(hip);
    const thighShort = new THREE.Mesh(new THREE.CylinderGeometry(0.090, 0.080, 0.24, 7), matBot);
    thighShort.position.y = -0.12;
    thighShort.castShadow = true;
    hip.add(thighShort);
    const thighSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.15, 6), matSkin);
    thighSkin.position.y = -0.30;
    thighSkin.castShadow = true;
    hip.add(thighSkin);
    const knee = new THREE.Group();
    knee.position.set(0, -0.38, 0);
    hip.add(knee);
    knee.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.056, 1), matSkin));
    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.053, 0.042, 0.35, 6), matSkin);
    calf.position.y = -0.175;
    calf.castShadow = true;
    knee.add(calf);
    const foot = new THREE.Group();
    foot.position.set(0, -0.36, 0.045);
    knee.add(foot);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.036, 0.23), matBot);
    sole.position.set(0, -0.025, 0.02);
    sole.castShadow = true;
    foot.add(sole);
    const skinFoot = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.044, 0.185), matSkin);
    skinFoot.position.set(0, 0.010, 0.015);
    skinFoot.castShadow = true;
    foot.add(skinFoot);
    return { hip, knee, foot };
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  const scAge = cfg.age === 'child' ? 0.64 : cfg.age === 'elder' ? 0.78 : 1.0;
  const paceMult = cfg.age === 'elder' ? 0.65 : cfg.age === 'child' ? 1.28 : 1.0;
  root.scale.setScalar(scAge);

  const tmpV = new THREE.Vector3();
  let clipName = 'Walk';
  let clipTime = 0;

  const applyPose = (dt: number) => {
    const smooth = dt > 0 ? 1 - Math.exp(-12 * dt) : 1;
    const simT = clipTime * paceMult;

    let py = standY, pRy = 0, pRz = 0;
    let spRx = 0.02, spRz = 0, hRx = 0, hRy = 0;
    let aLx = 0, aRx = 0, aLz = 0.14, aRz = -0.14, eLx = -0.22, eRx = -0.22;
    let lLx = 0, lRx = 0, kLx = 0.04, kRx = 0.04;
    let sx = 1, sy = 1;
    let blink = (simT % 4.0) > 3.86;

    phone.visible = clipName === 'Idle_TalkingPhone';
    splatMesh.visible = clipName === 'Splat';
    cane.visible = cfg.age === 'elder' && clipName !== 'Idle_TalkingPhone' && clipName !== 'Splat';

    if (clipName === 'Walk') {
      const p = simT * 5.8;
      py = standY + Math.abs(Math.sin(p)) * 0.045;
      pRy = Math.sin(p) * 0.08; pRz = Math.sin(p) * 0.05;
      spRx = 0.05;
      lLx = Math.sin(p) * 0.48; lRx = -Math.sin(p) * 0.48;
      kLx = Math.max(0, -Math.sin(p + 0.4)) * 0.58 + 0.04;
      kRx = Math.max(0, Math.sin(p + 0.4)) * 0.58 + 0.04;
      aLx = -Math.sin(p) * 0.44; aRx = Math.sin(p) * 0.44;
      eLx = -0.32; eRx = -0.32;
    } else if (clipName === 'Walk_Female') {
      const p = simT * 6.2;
      py = standY + Math.abs(Math.sin(p)) * 0.048;
      pRy = Math.sin(p) * 0.14; pRz = Math.sin(p) * 0.10;
      spRz = -Math.sin(p) * 0.08;
      lLx = Math.sin(p) * 0.44; lRx = -Math.sin(p) * 0.44;
      kLx = Math.max(0, -Math.sin(p + 0.35)) * 0.54 + 0.05;
      kRx = Math.max(0, Math.sin(p + 0.35)) * 0.54 + 0.05;
      aLx = -Math.sin(p) * 0.34; aRx = Math.sin(p) * 0.34;
      aLz = 0.22; aRz = -0.22; eLx = -0.45; eRx = -0.45;
    } else if (clipName === 'Jog') {
      const p = simT * 9.0;
      py = standY + Math.abs(Math.sin(p)) * 0.11;
      spRx = 0.20; pRy = Math.sin(p) * 0.12;
      lLx = Math.sin(p) * 0.78; lRx = -Math.sin(p) * 0.78;
      kLx = Math.max(0, -Math.sin(p + 0.5)) * 1.05 + 0.12;
      kRx = Math.max(0, Math.sin(p + 0.5)) * 1.05 + 0.12;
      aLx = -Math.sin(p) * 0.85; aRx = Math.sin(p) * 0.85;
      eLx = -1.25; eRx = -1.25;
    } else if (clipName === 'Idle_TalkingPhone') {
      py = standY + Math.sin(simT * 2.0) * 0.012;
      hRy = -0.12 + Math.sin(simT * 1.4) * 0.12;
      aRx = -0.82; aRz = -0.22; eRx = -1.48;
      aLx = 0.12; aLz = 0.18; eLx = -0.30;
    } else if (clipName === 'Sitting_Idle') {
      py = 0.52 + Math.sin(simT * 1.6) * 0.008;
      spRx = -0.04;
      lLx = -1.45; lRx = -1.45;
      kLx = 1.45; kRx = 1.45;
      aLx = -0.45; aRx = -0.45; eLx = -0.75; eRx = -0.75;
      hRy = Math.sin(simT * 0.7) * 0.22;
    } else if (clipName === 'Splat') {
      const p = simT * 9.0;
      py = standY + Math.abs(Math.sin(p)) * 0.28;
      const squash = 1 - Math.abs(Math.sin(p)) * 0.10;
      sx = 1 + (1 - squash); sy = squash;
      pRy = Math.sin(p) * 0.35; pRz = Math.sin(p) * 0.12;
      hRx = 0.22;
      aLx = -1.8 + Math.sin(p * 1.2) * 0.35;
      aRx = -1.8 - Math.sin(p * 1.2) * 0.35;
      aLz = 0.65; aRz = -0.65; eLx = -0.5; eRx = -0.5;
      blink = false;
    } else {
      // Idle_A / Idle_Subtle
      py = standY + Math.sin(simT * 1.9) * 0.012;
      hRy = Math.sin(simT * 0.8) * 0.28;
      aLz = 0.16; aRz = -0.16;
    }

    if (cfg.age === 'elder') {
      spRx += 0.38;
      hRx -= 0.28;
      if (cane.visible && clipName !== 'Sitting_Idle') {
        aRx = -0.42; eRx = -0.18; aRz = -0.16;
      }
    }

    root.scale.set(
      lerp(root.scale.x, scAge * sx, smooth),
      lerp(root.scale.y, scAge * sy, smooth),
      lerp(root.scale.z, scAge * sx, smooth),
    );
    pelvis.position.y = lerp(pelvis.position.y, py, smooth);
    pelvis.rotation.set(0, lerp(pelvis.rotation.y, pRy, smooth), lerp(pelvis.rotation.z, pRz, smooth));
    spine.rotation.set(lerp(spine.rotation.x, spRx, smooth), 0, lerp(spine.rotation.z, spRz, smooth));
    headPivot.rotation.set(lerp(headPivot.rotation.x, hRx, smooth), lerp(headPivot.rotation.y, hRy, smooth), 0);
    armL.shoulder.rotation.set(lerp(armL.shoulder.rotation.x, aLx, smooth), 0, lerp(armL.shoulder.rotation.z, aLz, smooth));
    armR.shoulder.rotation.set(lerp(armR.shoulder.rotation.x, aRx, smooth), 0, lerp(armR.shoulder.rotation.z, aRz, smooth));
    armL.elbow.rotation.x = lerp(armL.elbow.rotation.x, eLx, smooth);
    armR.elbow.rotation.x = lerp(armR.elbow.rotation.x, eRx, smooth);
    legL.hip.rotation.x = lerp(legL.hip.rotation.x, lLx, smooth);
    legR.hip.rotation.x = lerp(legR.hip.rotation.x, lRx, smooth);
    legL.knee.rotation.x = lerp(legL.knee.rotation.x, kLx, smooth);
    legR.knee.rotation.x = lerp(legR.knee.rotation.x, kRx, smooth);
    for (const e of eyeOpen) e.visible = !blink;
    for (const e of eyeClosed) e.visible = blink;

    // Trava de chão FK em espaço local ao group do pedestre.
    if (clipName !== 'Splat' && clipName !== 'Jog') {
      group.updateMatrixWorld(true);
      let minLocalY = Infinity;
      for (const f of [legL.foot, legR.foot]) {
        tmpV.set(0, -0.043, 0.02);
        f.localToWorld(tmpV);
        group.worldToLocal(tmpV);
        if (tmpV.y < minLocalY) minLocalY = tmpV.y;
      }
      if (minLocalY < 0) root.position.y -= minLocalY;
      else root.position.y = lerp(root.position.y, 0, 0.25);
    } else {
      root.position.y = lerp(root.position.y, 0, 0.25);
    }
  };

  const player = {
    rate: 1,
    get clipName() { return clipName; },
    get duration() { return CLIP_DURATIONS[clipName] || 1; },
    get time() { return clipTime; },
    setClip(name: string, _fade = 0.22) {
      if (CLIP_DURATIONS[name]) clipName = name;
    },
    seek(t: number) {
      const dur = CLIP_DURATIONS[clipName] || 1;
      clipTime = ((t % dur) + dur) % dur;
      applyPose(0);
    },
    update(dt: number) {
      clipTime += dt * player.rate;
      applyPose(dt);
    },
  };

  applyPose(0);
  return {
    group,
    mesh: torso,
    bones: [pelvis, spine, headPivot, armL.shoulder, armR.shoulder, legL.hip, legR.hip],
    player,
  };
}
