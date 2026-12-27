// Criaturas novas (build 55): galinha rechonchuda de asinhas
// curtas e dragãozinho quadrúpede de asas bem largas. GLBs do
// Hunyuan3D decimados no pipeline das aves (tools/assets-
// pipeline/criaturas.py) com textura contínua embutida.
// Galinha: skin própria de 9 ossos como as aves, animação por
// código. Dragão: rig do afk.ai tipo `dragon` (último rig
// grátis, autorizado pelo Luan) — 99 ossos e clips embutidos
// no GLB (Idle/Walk/Fly Flap/Fly Glide fecham e abrem a asa no
// sentido certo, sem espinho), tocados com crossfade. Por
// enquanto só existem no menu de debug, pra aprovação visual:
// não são espécies jogáveis (species.ts intacto).
import {
  cloneAsset, applyVariantUV, assetAnimations,
} from '../assets/glbAssets';

export type CreatureId = 'galinha' | 'dragao';

export interface CreatureAnimDef {
  id: string; name: string; duration: number; description: string;
}
export const CREATURE_ANIMS: Record<CreatureId, CreatureAnimDef[]> = {
  galinha: [
    { id: 'idle', name: 'Idle (curiosa)', duration: 3,
      description: 'Respira, olha pros lados e abana o rabo empinado.' },
    { id: 'andar', name: 'Andar (rebolando)', duration: 2.4,
      description: 'Passinhos curtos com rebolado e vai-e-vem de cabeça.' },
    { id: 'bater-asas', name: 'Bater asinhas (esforço!)', duration: 2,
      description: 'Asinhas curtas batendo frenéticas pra sair do chão — esforço cômico.' },
    { id: 'ciscar', name: 'Ciscar', duration: 3.2,
      description: 'Bicadas no chão com rabo empinado e arranhada pra trás.' },
  ],
  dragao: [
    { id: 'idle', name: 'Idle (asas fechadas)', duration: 2,
      description: 'Clip Idle do rig AFK: asas fechadas junto ao corpo, respiração e rabo balançando.' },
    { id: 'andar', name: 'Andar (quadrúpede)', duration: 1.33,
      description: 'Clip Walk do rig AFK: marcha de quatro patas com as asas fechadas no flanco.' },
    { id: 'bater-asas', name: 'Bater asas largas', duration: 1.36,
      description: 'Clip Fly Flap do rig AFK (desacelerado): batida ampla pra cima e pra baixo, sem espinho.' },
    { id: 'planar', name: 'Planar', duration: 2,
      description: 'Clip Fly Glide do rig AFK: asas bem largas abertas em V leve, planando.' },
  ],
};

export const CREATURE_VARIANTS: Record<CreatureId,
  { name: string; color: number }[]> = {
  galinha: [
    { name: 'Branca', color: 0xf6f1e7 },
    { name: 'Caramelo', color: 0xd99a55 },
    { name: 'Cinza-azulada', color: 0x9fb0c0 },
  ],
  dragao: [
    { name: 'Verde', color: 0x4da862 },
    { name: 'Azul', color: 0x5486cf },
    { name: 'Coral', color: 0xdd6353 },
  ],
};

export const GALINHA_BONES = ['body', 'head', 'wingRInner',
  'wingROuter', 'wingLInner', 'wingLOuter', 'tail', 'legR',
  'legL'];

// Dragão: animação do debug -> clip AFK embutido no GLB.
// rate desacelera o Fly Flap (0,75 s cru é rápido demais pra
// asa larga); lift tira a sola do chão nos clips de voo.
export const DRAGAO_CLIPS: Record<string, {
  clip: string; rate: number; groundSpeed: number; lift: number;
}> = {
  idle: { clip: 'Idle', rate: 1, groundSpeed: 0, lift: 0 },
  andar: { clip: 'Walk', rate: 0.9, groundSpeed: 1.15, lift: 0 },
  'bater-asas': { clip: 'Fly Flap', rate: 0.55,
                  groundSpeed: 1.6, lift: 0.12 },
  planar: { clip: 'Fly Glide', rate: 1, groundSpeed: 2.4,
            lift: 0.12 },
};
export const DRAGAO_BONE_COUNT = 99;

// Pose pura da galinha (testável sem navegador):
// rotações/deslocamentos por osso a partir da pose de repouso
// do GLB (+z frente, pés no chão). Asa direita levanta com rz
// positivo, esquerda com rz negativo; cabeça ciscando é rx
// positivo (bico pra baixo). O dragão não tem pose por código:
// quem manda são os clips AFK embutidos no GLB.
export interface BonePose {
  rx: number; ry: number; rz: number;
  dx: number; dy: number; dz: number; scale: number;
}
export interface CreaturePose {
  bones: Record<string, BonePose>;
  y: number;           // altura extra sobre o chão do palco
  groundSpeed: number; // esteira do chão (m/s)
}

const bone = (): BonePose => ({
  rx: 0, ry: 0, rz: 0, dx: 0, dy: 0, dz: 0, scale: 1,
});

export function creaturePose(animId: string,
                             t: number): CreaturePose {
  const bones: Record<string, BonePose> = {};
  for (const name of GALINHA_BONES) bones[name] = bone();
  const b = bones.body, head = bones.head, tail = bones.tail;
  const wR = bones.wingRInner, wRO = bones.wingROuter;
  const wL = bones.wingLInner, wLO = bones.wingLOuter;
  const wings = (inner: number, outer: number) => {
    wR.rz = inner; wL.rz = -inner;
    wRO.rz = outer; wLO.rz = -outer;
  };
  let y = 0, groundSpeed = 0;
  const TAU = Math.PI * 2;

  {
    const legR = bones.legR, legL = bones.legL;
    switch (animId) {
      case 'andar': {
        const ph = t * TAU * 2.1;
        legR.rx = 0.75 * Math.sin(ph);
        legL.rx = 0.75 * Math.sin(ph + Math.PI);
        b.rz = 0.09 * Math.sin(ph);
        b.rx = 0.05;
        head.dz = 0.03 * Math.max(0, Math.sin(ph * 2));
        head.rx = 0.12 + 0.08 * Math.sin(ph * 2);
        tail.ry = 0.25 * Math.sin(ph);
        wings(0.12 + 0.08 * Math.sin(ph), 0.08);
        y = 0.018 * Math.abs(Math.sin(ph));
        groundSpeed = 0.85;
        break;
      }
      case 'bater-asas': {
        const ph = t * TAU * 8.5; // frenético: asinha curta
        const flap = Math.sin(ph);
        wings(0.55 + 0.75 * flap, 0.30 + 0.60 * Math.sin(ph - 0.7));
        b.rx = -0.18 + 0.06 * flap;
        b.rz = 0.05 * Math.sin(ph * 2); // tremidinha do esforço
        head.rx = -0.15;
        legR.rx = legL.rx = 0.35 + 0.15 * Math.sin(ph + 1);
        tail.rx = 0.25;
        y = 0.06 + 0.09 * (0.5 + 0.5 * Math.sin(ph - Math.PI / 2));
        groundSpeed = 0.35;
        break;
      }
      case 'ciscar': {
        const cycle = t % 1.6;
        const peck = cycle < 1.1
          ? Math.pow(Math.max(0, Math.sin(cycle / 1.1 * Math.PI * 3)), 3)
          : 0;
        head.rx = 0.95 * peck;
        head.dy = -0.10 * peck;
        head.dz = 0.04 * peck;
        b.rx = 0.22 * peck;
        tail.rx = 0.32 * peck; // rabo empina mais ao ciscar
        wings(0.06, 0.04);
        if (cycle >= 1.1) // arranhada pra trás entre as bicadas
          legR.rx = 0.9 * Math.sin((cycle - 1.1) / 0.5 * Math.PI);
        groundSpeed = 0.08;
        break;
      }
      default: { // idle
        b.scale = 1 + 0.015 * Math.sin(t * 2.4);
        head.ry = 0.45 * Math.sin(t * 0.7);
        head.rz = 0.08 * Math.sin(t * 1.3);
        tail.ry = 0.18 * Math.sin(t * 2.1);
        wings(0.05 * Math.sin(t * 2.4), 0.03);
        y = 0.004 * Math.sin(t * 2.4);
      }
    }
  }
  return { bones, y, groundSpeed };
}

export interface CreatureModel {
  group: any;
  kind: string;
  animate: (t: number, animId: string, dt?: number) =>
    { y: number; groundSpeed: number };
}

export function createCreatureModel(id: CreatureId, variant = 0,
                                    lod = false): CreatureModel {
  const asset = id + (lod ? '-lod' : '');
  const scene = cloneAsset(asset);
  applyVariantUV(scene, asset, variant);
  const group = new THREE.Group();
  group.add(scene);
  const bonesByName: Record<string, any> = {};
  scene.traverse((o: any) => {
    if (o.isBone) bonesByName[o.name] = o;
    if (o.isSkinnedMesh) {
      o.name = id;
      o.castShadow = true;
      o.frustumCulled = false; // asa batendo sai do bbox
    }
  });

  if (id === 'dragao') {
    // Clips AFK embutidos no GLB, com crossfade entre eles: a
    // transição idle/andar (asa fechada) <-> bater/planar (asa
    // aberta) é a mistura suave dos clips, como o pedestre.
    const mixer = new THREE.AnimationMixer(scene);
    const actions: Record<string, any> = {};
    for (const clip of assetAnimations(asset)) {
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      actions[clip.name] = action;
    }
    let current: any = null;
    let currentId = '';
    const animate = (_t: number, animId: string, dt = 1 / 60) => {
      const def = DRAGAO_CLIPS[animId] || DRAGAO_CLIPS.idle;
      if (animId !== currentId && actions[def.clip]) {
        const next = actions[def.clip];
        next.reset();
        next.enabled = true;
        next.setEffectiveWeight(1);
        next.setEffectiveTimeScale(def.rate);
        next.play();
        if (current) current.crossFadeTo(next, 0.35, false);
        current = next;
        currentId = animId;
      }
      mixer.update(dt);
      return { y: def.lift, groundSpeed: def.groundSpeed };
    };
    animate(0, 'idle', 0);
    return { group, kind: id, animate };
  }

  const rest: Record<string, any> = {};
  for (const [name, boneObj] of Object.entries(bonesByName))
    rest[name] = boneObj.position.clone();
  const animate = (t: number, animId: string) => {
    const pose = creaturePose(animId, t);
    for (const [name, p] of Object.entries(pose.bones)) {
      const boneObj = bonesByName[name];
      if (!boneObj) continue;
      boneObj.rotation.set(p.rx, p.ry, p.rz);
      const r = rest[name];
      boneObj.position.set(r.x + p.dx, r.y + p.dy, r.z + p.dz);
      boneObj.scale.setScalar(p.scale);
    }
    return { y: pose.y, groundSpeed: pose.groundSpeed };
  };
  animate(0, CREATURE_ANIMS[id][0].id);
  return { group, kind: id, animate };
}
