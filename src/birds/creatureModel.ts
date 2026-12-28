// Criaturas jogáveis (build 58): galinha rechonchuda de
// asinhas curtas e dragãozinho quadrúpede de asas bem largas,
// na escolha de personagens junto das aves. Modelos refeitos
// do começo a partir dos GLBs base do Hunyuan3D pelo método
// das aves (remesh volumétrico SDF + QEM, superfície lisa sem
// pontas seguindo o base à risca; tools/assets-pipeline/
// criaturas.py), textura pintada nítida por texel embutida no
// GLB. Galinha: skin própria de 9 ossos como as aves. Dragão:
// de volta ao rig ORIGINAL de 11 ossos (builds 52-54) e à asa
// em tamanho normal — o rig AFK de 99 ossos e a asa dobrada
// das builds 55-57 saíram do jogo a pedido do Luan (o AFK
// original fica em referencias/afk/). Os dois animam por
// código: asa do dragão fecha junto ao corpo no chão como as
// aves e bate no plano horizontal (ponta sobe/desce, membrana
// deitada, sem espinho). O adaptador createCreatureBird
// traduz a BirdPose do jogo (mesma das aves) pras animações
// de cada criatura.
import {
  cloneAsset, applyVariantUV, assetMesh,
} from '../assets/glbAssets';
import type { Species } from './species';
import type { BirdPose } from './animation';
import { blinkAmount } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { STAND_HEIGHT } from './ground';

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
    { id: 'idle', name: 'Idle (asas fechadas)', duration: 3.2,
      description: 'Respira fundo, asas fechadas junto ao corpo como as aves, rabo balançando.' },
    { id: 'andar', name: 'Andar (quadrúpede)', duration: 2.4,
      description: 'Marcha de quatro patas em diagonal, asas fechadas quicando nas costas.' },
    { id: 'bater-asas', name: 'Bater asas largas', duration: 2.6,
      description: 'Batida lenta e poderosa no plano horizontal: a ponta sobe e desce com a membrana deitada, sem espinho.' },
    { id: 'planar', name: 'Planar', duration: 3.6,
      description: 'Asas bem largas abertas em V leve (~1,95 m de envergadura), planando com balanço suave.' },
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

export const CREATURE_BONES: Record<CreatureId, string[]> = {
  galinha: ['body', 'head', 'wingRInner', 'wingROuter',
            'wingLInner', 'wingLOuter', 'tail', 'legR', 'legL'],
  dragao: ['body', 'head', 'wingRInner', 'wingROuter',
           'wingLInner', 'wingLOuter', 'tail',
           'legFR', 'legFL', 'legBR', 'legBL'],
};
export const GALINHA_BONES = CREATURE_BONES.galinha;
export const DRAGAO_BONES = CREATURE_BONES.dragao;

// Pose pura das criaturas (testável sem navegador):
// rotações/deslocamentos por osso a partir da pose de repouso
// do GLB (+z frente, pés no chão; galinha com asinha dobrada
// no flanco, dragão com asa aberta na horizontal). Asa direita
// levanta com rz positivo, esquerda com rz negativo — a batida
// é no plano horizontal (ponta sobe/desce em arco lateral, sem
// cruzar o corpo nem virar espinho); varrer a asa pra trás
// (fechar junto ao corpo) é ry com sinal por lado. Cabeça
// ciscando é rx positivo (bico pra baixo).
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

export function creaturePose(id: CreatureId, animId: string,
                             t: number,
                             flapAmount = 1): CreaturePose {
  const bones: Record<string, BonePose> = {};
  for (const name of CREATURE_BONES[id]) bones[name] = bone();
  const b = bones.body, head = bones.head, tail = bones.tail;
  const wR = bones.wingRInner, wRO = bones.wingROuter;
  const wL = bones.wingLInner, wLO = bones.wingLOuter;
  const wings = (inner: number, outer: number, sweep = 0,
                 outerSweep = 0) => {
    wR.rz = inner; wL.rz = -inner;
    wRO.rz = outer; wLO.rz = -outer;
    // varredura pra trás (fechar a asa junto ao corpo)
    wR.ry = sweep; wL.ry = -sweep;
    wRO.ry = outerSweep; wLO.ry = -outerSweep;
  };
  let y = 0, groundSpeed = 0;
  const TAU = Math.PI * 2;

  if (id === 'galinha') {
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
        // flapAmount (build 56, jogo): 1 = batida frenética da
        // asinha curta; 0 = planeio esforçado, asinhas abertas
        // em V tremendo — galinha plana mal até na pose.
        const env = Math.max(0, Math.min(1.25, flapAmount));
        const ph = t * TAU * 8.5; // frenético: asinha curta
        const flap = Math.sin(ph);
        const glideInner = 0.38 + 0.05 * Math.sin(t * 13);
        wings(
          glideInner + env * (0.55 + 0.75 * flap - glideInner),
          0.18 + env * (0.12 + 0.60 * Math.sin(ph - 0.7)));
        b.rx = -0.18 + 0.06 * flap * env;
        b.rz = 0.05 * Math.sin(ph * 2) * env; // tremida do esforço
        head.rx = -0.15;
        legR.rx = legL.rx = 0.35 + 0.15 * Math.sin(ph + 1) * env;
        tail.rx = 0.25;
        y = env * (0.06 + 0.09 * (0.5 + 0.5 * Math.sin(ph - Math.PI / 2)));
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
  } else {
    const legFR = bones.legFR, legFL = bones.legFL;
    const legBR = bones.legBR, legBL = bones.legBL;
    const tuck = (rx: number) => {
      legFR.rx = legFL.rx = legBR.rx = legBL.rx = rx;
    };
    // Asa fechada como as aves: abaixa (rz negativo), dobra o
    // segmento externo de volta e varre pra trás junto ao
    // corpo — medido no GLB (build 58): span fechado ~1,17 m
    // contra ~1,97 m aberto, ponta acima da sola, sem espinho
    // pra cima. Varredura forte (45°/70°) é o que fecha sem
    // arrastar: só baixar o braço deixava span 1,31 m e a
    // ponta abaixo do chão.
    const folded = (bounce: number) =>
      wings(-0.87 + bounce, 0.35, 0.79, 1.22);
    switch (animId) {
      case 'andar': {
        const ph = t * TAU * 1.7;
        // marcha quadrúpede: pares diagonais juntos
        legFR.rx = legBL.rx = 0.55 * Math.sin(ph);
        legFL.rx = legBR.rx = 0.55 * Math.sin(ph + Math.PI);
        b.rz = 0.045 * Math.sin(ph);
        head.rx = 0.07 * Math.sin(ph * 2);
        head.dy = 0.015 * Math.sin(ph * 2);
        folded(0.05 * Math.sin(ph * 2));
        tail.ry = 0.28 * Math.sin(ph);
        y = 0.02 * Math.abs(Math.sin(ph));
        groundSpeed = 1.15;
        break;
      }
      case 'bater-asas': {
        // flapAmount: 1 = batida cheia; 0 = planeio em V leve
        // (mesmo envelope da galinha, pro ciclo bater/planar).
        const env = Math.max(0, Math.min(1.25, flapAmount));
        const ph = t * TAU * 2.3; // lenta e poderosa: asa larga
        const flap = Math.sin(ph);
        const glideInner = 0.14 + 0.04 * Math.sin(t * 1.3);
        wings(
          glideInner + env * (0.16 + 0.52 * flap - glideInner),
          0.18 + env * (0.38 * Math.sin(ph - 0.65)),
          0.04 * (1 - env), 0.06 * (1 - env));
        b.rx = -0.08 + 0.05 * flap * env;
        head.rx = -0.08;
        tuck(0.5);
        tail.rx = -0.12 + 0.08 * Math.sin(ph - 1);
        y = env * (0.30 + 0.11 * Math.sin(ph - 0.9));
        groundSpeed = 1.6;
        break;
      }
      case 'planar': {
        wings(0.14 + 0.05 * Math.sin(t * 1.3),
              0.20 + 0.07 * Math.sin(t * 1.3 - 0.5), 0.04, 0.06);
        b.rz = 0.10 * Math.sin(t * 0.9);
        b.rx = 0.04;
        head.rx = -0.05;
        head.ry = 0.12 * Math.sin(t * 0.9);
        tuck(0.65);
        tail.ry = 0.15 * Math.sin(t * 1.1);
        tail.rx = -0.06;
        y = 0.50 + 0.05 * Math.sin(t * 1.3 + 0.6);
        groundSpeed = 2.4;
        break;
      }
      default: { // idle, asas fechadas junto ao corpo
        b.scale = 1 + 0.018 * Math.sin(t * 1.8);
        folded(0.03 * Math.sin(t * 1.1));
        head.ry = 0.25 * Math.sin(t * 0.6);
        head.rx = 0.05 * Math.sin(t * 0.9);
        tail.ry = 0.22 * Math.sin(t * 1.4);
        tail.rx = 0.05 * Math.sin(t * 1.4 + 1);
      }
    }
  }
  return { bones, y, groundSpeed };
}

export interface CreatureModel {
  group: any;
  kind: string;
  bones: Record<string, any>;
  animate: (t: number, animId: string, dt?: number,
            rate?: number, flapAmount?: number) =>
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

  const rest: Record<string, any> = {};
  for (const [name, boneObj] of Object.entries(bonesByName))
    rest[name] = boneObj.position.clone();
  const animate = (t: number, animId: string, _dt = 1 / 60,
                   _rate = 1, flapAmount = 1) => {
    const pose = creaturePose(id, animId, t, flapAmount);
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
  return { group, kind: id, bones: bonesByName, animate };
}

// ------------------------------------------------------------------
// Olhos de calota: mesmo olhos.glb das aves (íris laranja,
// variante 0), preso no osso da cabeça por cima do olho
// pintado — é parte da definição que o Luan pediu. Ossos sem
// rotação de repouso: a posição mundial do bind converte
// direto pro referencial do osso head.
// ------------------------------------------------------------------
const EYE_PLACEMENT: Record<CreatureId, {
  r: number; world: [number, number, number];
  dir: [number, number, number];
}> = {
  // centro do olho no GLB final (marco normalizado × escala
  // do pipeline), raio grande e fofo
  galinha: { r: 0.047, world: [0.106, 0.587, 0.227],
             dir: [0.52, 0.16, 0.84] },
  dragao: { r: 0.042, world: [0.127, 0.661, 0.681],
            dir: [0.46, 0.10, 0.88] },
};

function addCreatureEyes(creature: CreatureModel, id: CreatureId) {
  const head = creature.bones.head;
  const eyes: any[] = [];
  if (!head) return eyes;
  const place = EYE_PLACEMENT[id];
  creature.group.updateMatrixWorld(true);
  const headWorldQ = new THREE.Quaternion();
  head.getWorldQuaternion(headWorldQ);
  const headWorldS = new THREE.Vector3();
  head.getWorldScale(headWorldS);
  for (const side of [1, -1]) {
    const eye = new THREE.Group();
    const worldPos = new THREE.Vector3(
      side * place.world[0], place.world[1], place.world[2]);
    eye.position.copy(head.worldToLocal(worldPos.clone()));
    const dir = new THREE.Vector3(
      side * place.dir[0], place.dir[1], place.dir[2]).normalize();
    const worldQ = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1), dir);
    eye.quaternion.copy(
      headWorldQ.clone().invert().multiply(worldQ));
    const mesh = assetMesh('olhos', 0);
    mesh.name = 'olhos';
    // compensa a escala mundial do osso pra calota sair no
    // raio declarado no espaço do GLB
    mesh.scale.setScalar(place.r / Math.max(0.001, headWorldS.x));
    mesh.traverse((o: any) => { if (o.isMesh) o.castShadow = false; });
    eye.add(mesh);
    head.add(eye);
    eyes.push(eye);
  }
  return eyes;
}

// ------------------------------------------------------------------
// Adaptador jogável: traduz a BirdPose do jogo (a mesma que
// pombo/corvo/gaivota consomem) pras animações de cada
// criatura, com os overlays de corpo (bank, squash,
// agachamento, sono) que as aves fazem no modelo gerado.
// Os dois por poses de código sincronizadas com walkPhase:
// galinha rebolando/ciscando/batendo asinhas com envelope;
// dragão andando de quatro com asa fechada no chão, batendo
// no plano horizontal e planando em V leve no ar.
// ------------------------------------------------------------------
export function createCreatureBird(
  sp: Species, opts: BirdModelOptions = {},
): BirdModel {
  const id = sp.id as CreatureId;
  const creature = createCreatureModel(id, 0, !!opts.lod);
  if (opts.shadow === false)
    creature.group.traverse((o: any) => {
      if (o.isMesh) o.castShadow = false;
    });
  const eyes = addCreatureEyes(creature, id);
  const group = new THREE.Group();
  const inner = new THREE.Group();
  inner.scale.setScalar(sp.scale);
  // Pés em -STAND_HEIGHT: pousado, o pé encosta na superfície
  // igual às aves (flight.y = superfície + STAND_HEIGHT).
  inner.position.y = -STAND_HEIGHT;
  inner.add(creature.group);
  group.add(inner);

  const seed = Math.random() * 100;
  let animId = 'idle';
  let peckClock = 0;
  const sm = { fold: 0, flap: 0, walk: 0, squash: 0, bank: 0,
               crouch: 0, sleep: 0, hop: 0 };
  const approach = (cur: number, target: number, rate: number,
                    dt: number) =>
    cur + (target - cur) * (1 - Math.exp(-rate * dt));

  const animate = (t: number, pose: BirdPose, dt = 1 / 60) => {
    const step = Math.max(0, Math.min(dt, 0.05));
    sm.fold = approach(sm.fold, pose.fold, 8, step);
    sm.flap = approach(sm.flap, pose.flapAmount, 14, step);
    sm.walk = approach(sm.walk, pose.walkAmount, 9, step);
    sm.squash = approach(sm.squash, pose.squash, 20, step);
    sm.bank = approach(sm.bank, pose.bank, 10, step);
    sm.crouch = approach(sm.crouch, pose.crouch, 22, step);
    sm.sleep = approach(sm.sleep, pose.sleep, 2.2, step);
    sm.hop = approach(sm.hop, pose.hop, 26, step);
    const landed = sm.fold > 0.5;
    const pecking = landed && pose.peck > 0.04;
    if (pecking) peckClock += step; else peckClock = 0;

    // Escolha da animação com histerese na batida (o envelope
    // do ciclo bater/planar já vem suavizado do main).
    let next = animId;
    if (landed) {
      if (pecking && id === 'galinha') next = 'ciscar';
      else if (sm.walk > 0.14) next = 'andar';
      else next = 'idle';
    } else if (pose.flapRate > 1.4 || pose.flapAmount > 1.05) {
      // flare/decolagem/susto/bonk já vêm dobrados no envelope
      // e na frequência da pose (playerPose)
      next = 'bater-asas';
    } else if (sm.flap > 0.45) next = 'bater-asas';
    else if (sm.flap < 0.25)
      next = id === 'dragao' ? 'planar' : 'bater-asas';
    animId = next;

    {
      // Andar sincronizado com a distância (walkPhase do main:
      // passada completa a cada 0,85 m; galinha rebola a
      // 2,1 Hz, dragão marcha a 1,7 Hz).
      const walkHz = id === 'galinha' ? 2.1 : 1.7;
      const animT = animId === 'andar'
        ? pose.walkPhase / (Math.PI * 2 * walkHz)
        : animId === 'ciscar' ? peckClock : t;
      creature.animate(animT, animId, step, 1,
        landed ? 1 : Math.max(0.12, sm.flap));
      // Gesto idle/sono por cima da pose (cabeça olhando,
      // coçando, dormindo encolhida).
      const head = creature.bones.head;
      if (head && landed && animId === 'idle') {
        head.rotation.y += pose.headYaw * 0.8;
        head.rotation.z += pose.headTilt;
        head.rotation.x += pose.headDrop * 0.9
          + sm.sleep * 0.55 + pose.headLook * 0.4;
      }
    }

    // Corpo: galinha voa com o corpo horizontal (no chão é um
    // ovo em pé); dragão quadrúpede já nasce horizontal e só
    // empina no flare/susto. Bank/squash/crouch/sono/hop como
    // nas aves.
    const flightPitch = id === 'galinha' ? 0.52 : 0.04;
    inner.rotation.x = flightPitch * (1 - sm.fold)
      - pose.bodyPitch * 0.45 * (1 - sm.fold)
      + sm.crouch * 0.18
      + (pecking && id === 'dragao' ? pose.peck * 0.38 : 0)
      + sm.sleep * 0.10;
    inner.rotation.z = sm.bank * 0.55 + pose.bodyRoll
      + pose.shake * 0.07;
    inner.rotation.y = pose.shake * 0.05;
    const fluff = pose.fluff;
    inner.scale.set(
      sp.scale * (1 + sm.squash * 0.14 + fluff * 0.08),
      sp.scale * (1 - sm.squash * 0.22 - sm.sleep * 0.10
        - sm.crouch * 0.16 + fluff * 0.05),
      sp.scale * (1 + sm.squash * 0.10 + fluff * 0.06));
    inner.position.y = -STAND_HEIGHT
      + pose.bodyBob * 0.04 * sm.walk
      + sm.hop * 0.30 - sm.sleep * 0.05 - sm.crouch * 0.05
      + (pose.swim > 0.05 ? Math.sin(t * 1.9 + seed) * 0.03 : 0);
    // Piscar + olho fechando no sono, como as aves.
    const blink = landed || sm.flap < 0.4
      ? blinkAmount(t, seed) : 0;
    const eyeClose = Math.max(pose.eyeClose, blink * (1 - sm.sleep),
                              sm.sleep);
    for (const eye of eyes) {
      eye.scale.y = 1 - eyeClose * 0.9;
      eye.scale.x = eye.scale.z = 1 - eyeClose * 0.12;
    }
    void seed;
  };
  animate(0, {
    flapAmount: 0, flapRate: 1, bank: 0, fold: 1, bodyPitch: 0,
    legs: 1, tailSpread: 0.4, crouch: 0, squash: 0, headRecoil: 0,
    headLook: 0, legStep: 0, peck: 0, headYaw: 0, headTilt: 0,
    headDrop: 0, headReach: 0, wingLiftL: 0, wingLiftR: 0,
    walkAmount: 0, walkPhase: 0, bodyRoll: 0, bodyBob: 0,
    tailWag: 0, fluff: 0, shake: 0, hop: 0, sleep: 0,
    eyeClose: 0, swim: 0, sweep: 0,
  } as BirdPose, 0);
  return {
    group,
    wingL: creature.bones.wingLInner,
    wingR: creature.bones.wingRInner,
    head: creature.bones.head,
    body: inner,
    animate,
    kind: id + '-hunyuan',
  };
}
