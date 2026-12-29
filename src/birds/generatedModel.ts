// Aves geradas (Hunyuan3D) — pombo, corvo e gaivota pelo MESMO
// código de animação (build 15 unificou o pombo, que tinha uma
// cópia própria em pigeonModel.ts; agora lá só mora a config).
// Build 16 reconstruiu as três do GLB original (veredito do Luan:
// o ajuste da build 15 ficou "bem porco"). Build 22 (pedido dele:
// "fique pesado o que for, troque os modelos pros originais... sem
// reduzir os polígonos"): malha ORIGINAL completa (~10.000 tri,
// sem decimação/remesh; só soldar/despike/Taubin leve), mantendo
// asa/perna espelhadas, pintura por vértice em gradiente,
// sombreamento SUAVE, segmentação com sobreposição e tampas
// (zero arestas de borda), cabeça endireitada, asas em dois
// segmentos (ombro + ponta) e a skin das builds 20/21.
//
// Build 30: a malha saiu do bundle — GLB decimado do original
// (~10,5k -> ~2,8k tri, LOD ~900 pros bots) com skin de 9 ossos,
// pesos e pintura (atlas de paleta) assados pelo pipeline em
// tools/assets-pipeline/. Animação por código intacta.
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
import { foldCurves, blinkAmount, wingCycleAngles } from './animation';
import { PoseMixer, PoseChannels } from './poseClips';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { cloneAsset, assetMesh } from '../assets/glbAssets';

export interface GeneratedBirdConfig {
  kind: string;
  asset: string; // GLB em assets/ (build 30: decimado do original,
  // skin de 9 ossos e atlas de paleta; LOD = asset + '-lod')
  pivots: Record<string, [number, number, number]>;
  eyePlacements: [number, number, number][]; // assados da build 21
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
  // Build 87: dobra própria por espécie (u = envergadura dobrada,
  // n = normal). Sem isso vale a dobra genérica do corvo/gaivota.
  foldInnerU?: [number, number, number]; foldInnerN?: [number, number, number];
  foldOuterU?: [number, number, number]; foldOuterN?: [number, number, number];
  // Build 88: cinemática de pombo (leque/torção/varredura da
  // batida, balanço de cabeça segurar-impulsionar, ciscada funda,
  // sono recolhido). Só pombo/parceiro; corvo/gaivota intactos.
  pigeonAnim?: boolean;
  eyes: { center: [number, number, number]; dir: [number, number, number] }[];
  bakedEyes?: boolean; // build 81: olhos já são geometria da malha (sem olhos.glb)
  eyeR: number; eyeColor: number; eyeVariant: number; // coluna do atlas de olhos.glb
  eyeDepth?: number; // profundidade do centro do olho sob a superfície (×r)
  roughness: number; metalness: number;
  openSpan: number; // envergadura aberta em unidades da malha
}

// Olhos no referencial da cabeça virada (relativos ao pivô do
// pescoço), simétricos em volta do bico depois de endireitar e
// EMBUTIDOS na malha (build 15: centros recuados ~1/3 do caminho
// até o centro da cabeça e raio menor — antes a esfera inteira
// ficava pra fora da silhueta, "olho fora do corpo").
export const CROW_CONFIG: GeneratedBirdConfig = {
  kind: 'corvo-hunyuan', asset: 'corvo',
  pivots: { body: [0, 0, 0], head: [0, 0.2, 0.44], wingRInner: [0.3, 0.02, 0.28], wingROuter: [0.624, 0.427, 0.29], wingLInner: [-0.3, 0.02, 0.28], wingLOuter: [-0.624, 0.427, 0.29], tail: [0, -0.5, -0.24], legR: [0.13, -0.6, 0.14], legL: [-0.13, -0.6, 0.14] },
  eyePlacements: [[-0.0927, 0.2788, 0.2456], [-0.3307, 0.3188, 0.1117]],
  // Envergadura final ~1,12 m (sp.scale 0,57); offset sobe a malha
  // p/ os pés encostarem na superfície com STAND_HEIGHT fixo.
  meshScale: 0.76, meshOffset: [0, 0.157, -0.05],
  headPivot: [0, 0.20, 0.44], headStraighten: 0.68, headBaseX: 0.066,
  headRoll: 0.16, headAxisX: -0.13,
  legPivotY: -0.60, legTuck: 0.58, wingRestU: [0.62, 0.78, 0.02],
  eyes: [
    { center: [-0.094, 0.284, 0.295], dir: [-0.019, 0.108, 0.994] },
    { center: [-0.321, 0.318, 0.109], dir: [-0.946, 0.217, 0.241] },
  ],
  eyeR: 0.086, eyeColor: 0x14100c, eyeVariant: 1, eyeDepth: 0.27, // bico estreito: olho distante vazava da silhueta
  roughness: 0.62, metalness: 0.18, // brilho azul/roxo do corvo
  openSpan: 2.58,
};
export const GULL_CONFIG: GeneratedBirdConfig = {
  kind: 'gaivota-hunyuan', asset: 'gaivota',
  pivots: { body: [0, 0, 0], head: [0, 0.16, 0.42], wingRInner: [0.28, 0, 0.28], wingROuter: [0.61, 0.44, 0.291], wingLInner: [-0.28, 0, 0.28], wingLOuter: [-0.61, 0.44, 0.291], tail: [0, -0.44, -0.22], legR: [0.12, -0.55, 0.14], legL: [-0.12, -0.55, 0.14] },
  eyePlacements: [[-0.1443, 0.2935, 0.2267], [-0.3119, 0.2841, 0.0425]],
  // Envergadura final ~1,34 m (sp.scale 0,64): asas mais longas
  // que as do corvo/pombo, corpo esguio mas fofo.
  meshScale: 0.82, meshOffset: [0, 0.221, -0.04],
  headPivot: [0, 0.16, 0.42], headStraighten: 0.88, headBaseX: 0.025,
  headRoll: -0.04, headAxisX: -0.11,
  legPivotY: -0.55, legTuck: 0.75, wingRestU: [0.60, 0.80, 0.02],
  eyes: [
    { center: [-0.149, 0.295, 0.247], dir: [-0.237, 0.093, 0.967] },
    { center: [-0.317, 0.285, 0.043], dir: [-0.999, 0.012, 0.044] },
  ],
  eyeR: 0.082, eyeColor: 0x241611, eyeVariant: 2,
  roughness: 0.8, metalness: 0.02,
  openSpan: 2.56,
};
export const GENERATED_CONFIGS: Record<string, GeneratedBirdConfig> = {
  corvo: CROW_CONFIG, gaivota: GULL_CONFIG,
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export const SKIN_BONES = ['body', 'head', 'wingRInner', 'wingROuter',
  'wingLInner', 'wingLOuter', 'tail', 'legR', 'legL'];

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
  // Build 19 (asa fora de eixo): espelhar só a base de repouso não
  // basta — a geometria espelhada tem quiralidade invertida, então
  // a base-alvo também precisa inverter corda e normal. Sem isto a
  // envergadura apontava certo, mas o painel direito voava com a
  // corda de cabeça pra baixo (normal ventral, bordo de ataque
  // trocado): centroide da asa direita ~8-16 cm atrás da esquerda
  // e ponta mais baixa no planeio, nas 3 espécies. Com a normal
  // negada, qR = M·qL·M exato (pose espelhada de verdade).
  const nEff = mirrored ? mir(nT).multiplyScalar(-1) : mir(nT);
  const v = new THREE.Vector3().crossVectors(nEff.normalize(), u).normalize();
  const n = new THREE.Vector3().crossVectors(u, v).normalize();
  const target = new THREE.Matrix4().makeBasis(u, v, n);
  const restInv = new THREE.Matrix4().makeBasis(u0, v0, nn0).transpose();
  return new THREE.Quaternion().setFromRotationMatrix(target.multiply(restInv));
}

export function createGeneratedBird(sp: Species, cfg: GeneratedBirdConfig,
                                    opts: BirdModelOptions = {}): BirdModel {
  const shadow = opts.shadow !== false;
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

  // Build 30: malha única com skin vem do GLB (decimada do original
  // ~10,5k -> ~2,8k tri; LOD ~900 pros bots), com os mesmos 9 ossos
  // e pesos das builds 20/21 assados no arquivo. A animação por
  // código abaixo é a mesma de sempre — só muda a fonte da malha.
  const scene = cloneAsset(opts.lod ? cfg.asset + '-lod' : cfg.asset);
  let skinMesh: any = null;
  const bonesByName: Record<string, any> = {};
  scene.traverse((o: any) => {
    if (o.isSkinnedMesh) skinMesh = o;
    if (o.isBone) bonesByName[o.name] = o;
  });
  if (!skinMesh) { // GLB falhou: placeholder do cloneAsset
    meshScale.add(scene);
    skinMesh = scene.children[0];
    for (const name of SKIN_BONES) {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(...cfg.pivots[name]);
      bonesByName[name] = bone;
    }
  } else {
    skinMesh.name = 'skin';
    skinMesh.castShadow = shadow;
    skinMesh.frustumCulled = false; // asa dobrada/batendo sai do bbox
    if (skinMesh.material) {
      skinMesh.material.roughness = cfg.roughness;
      skinMesh.material.metalness = cfg.metalness;
      if (cfg.bakedEyes) skinMesh.material.vertexColors = true;
    }
    meshScale.add(scene);
  }
  const head = bonesByName.head;
  const tail = bonesByName.tail;
  const legR = bonesByName.legR;
  const legL = bonesByName.legL;
  const mkWing = (sideName: 'R' | 'L') => {
    const inner = bonesByName[`wing${sideName}Inner`];
    const outer = bonesByName[`wing${sideName}Outer`];
    return { inner, outer, base: inner.position.clone() };
  };
  const wingR = mkWing('R');
  const wingL = mkWing('L');

  // Olhos embutidos na silhueta (build 21, "olhos pra fora"): o
  // avanço fixo de 0,45r da build 16 não servia — medido por
  // raycast, o centro do olho direito já nasce FORA da malha
  // (~0,4r além da superfície, cabeça virada na referência) e o
  // esquerdo dentro (~0,4-0,85r): um flutuava fora da silhueta,
  // o outro saltava. Agora cada olho é posicionado pela
  // superfície real: centro 0,20r para dentro, calota achatada
  // (0,30r de profundidade) saltando só ~0,10r — rente à cabeça,
  // sem lasca do olho distante fora da silhueta de perfil.
  // Com a cabeça rígida (pesos build 21) o olho acompanha a
  // superfície sem flutuar nem afundar ao animar.
  // Build 34: olho é o GLB olhos.glb (calota+pupila+brilho,
  // variante = cor da íris), escalado pelo eyeR — apagadas as
  // esferas fundidas com vertexColors. Mesmo asset no jogador,
  // nos bots (LOD) e no debug.
  // Build 81: o pombo procedural já traz olhos escuros e brilho por
  // vértice na própria malha; quando bakedEyes é true não monta o
  // olhos.glb (modelo fica sem nenhuma textura).
  const eyeGroups: any[] = [];
  const placements = cfg.eyePlacements;
  if (!cfg.bakedEyes) cfg.eyes.forEach((e, ei) => {
    const eye = new THREE.Group();
    const d = new THREE.Vector3(e.dir[0], e.dir[1], e.dir[2]).normalize();
    eye.position.set(placements[ei][0], placements[ei][1], placements[ei][2]);
    eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d);
    const mesh = assetMesh('olhos', cfg.eyeVariant);
    mesh.name = 'olhos';
    mesh.scale.setScalar(cfg.eyeR);
    mesh.traverse((o: any) => { if (o.isMesh) o.castShadow = false; });
    eye.add(mesh);
    head.add(eye);
    eyeGroups.push(eye);
  });

  // Orientações-alvo dos segmentos (referencial da malha).
  const DORSAL = [0, 0.69, -0.72];
  const qFlightR = wingQuat(1, cfg.wingRestU, [1, 0.02, -0.05], DORSAL, true);
  const qFlightL = wingQuat(-1, cfg.wingRestU, [1, 0.02, -0.05], DORSAL);
  // Dobra colada no flanco (build 15: ponta mais pra baixo/trás e
  // menos cruzada sobre o rabo — antes abria como saia espetada).
  const foldInnerU = cfg.foldInnerU ?? [0.12, -0.50, -0.85];
  const foldInnerN = cfg.foldInnerN ?? [0.93, -0.29, 0.30];
  const foldOuterU = cfg.foldOuterU ?? [0.02, -0.40, -0.92];
  const foldOuterN = cfg.foldOuterN ?? [1.0, 0.0, 0.05];
  const qFoldInnerR = wingQuat(1, cfg.wingRestU, foldInnerU, foldInnerN, true);
  const qFoldInnerL = wingQuat(-1, cfg.wingRestU, foldInnerU, foldInnerN);
  const qFoldOuterR = wingQuat(1, cfg.wingRestU, foldOuterU, foldOuterN, true);
  const qFoldOuterL = wingQuat(-1, cfg.wingRestU, foldOuterU, foldOuterN);
  const qUpR = wingQuat(1, cfg.wingRestU, [0.40, 0.88, 0.10], [0.10, 0.30, 0.95], true);
  const qUpL = wingQuat(-1, cfg.wingRestU, [0.40, 0.88, 0.10], [0.10, 0.30, 0.95]);
  const qUpOuterR = wingQuat(1, cfg.wingRestU, [0.26, 0.93, 0.02], [0.08, 0.30, 0.95], true);
  const qUpOuterL = wingQuat(-1, cfg.wingRestU, [0.26, 0.93, 0.02], [0.08, 0.30, 0.95]);
  const spineAxis = new THREE.Vector3(0, 0.72, 0.69).normalize();
  const dorsalAxis = new THREE.Vector3(0, 0.69, -0.72).normalize();
  const qTmp = new THREE.Quaternion(), qTmp2 = new THREE.Quaternion();
  const spanAxis = new THREE.Vector3(1, 0, 0);
  const qFlap = new THREE.Quaternion(), qInnerInv = new THREE.Quaternion();

  group.scale.setScalar(sp.scale);
  const seed = Math.random() * 100;
  // Build 89 (skill threejs-animation): pombo/parceiro animam por
  // AnimationMixer + clips + crossfade (poseClips.ts); corvo e
  // gaivota seguem na cinemática procedural anterior, intactos.
  const poseMixer = cfg.pigeonAnim ? new PoseMixer(sp.flapHz, seed) : null;
  let flapPhase = Math.random() * 6;
  // Estado suavizado de TODOS os campos da pose (build 15).
  const sm = {
    flap: 0, rate: 1, fold: 0, spread: 0.3, pitch: 0,
    legs: 0, crouch: 0, recoil: 0, look: 0, swim: 0, sleep: 0,
    liftL: 0, liftR: 0, walk: 0, sweep: 0, eye: 0,
    headYaw: 0, headTilt: 0, headDrop: 0, headReach: 0,
    tailWag: 0, fluff: 0, hop: 0, shake: 0, roll: 0, bob: 0,
    bank: 0, squash: 0, peck: 0, legStep: 0, fan: 0.55, tailPitch: 0,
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
    sm.fan = approach(sm.fan, pose.wingFan, 9, step);
    sm.tailPitch = approach(sm.tailPitch, pose.tailPitch, 9, step);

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
    // Build 88: pombo/parceiro voam com o ciclo completo (leque,
    // torção, varredura, V de planeio mais marcado); corvo e
    // gaivota seguem no ciclo anterior, sem leque/torção.
    const pigeon = !!cfg.pigeonAnim;
    // Build 89: no pombo/parceiro quem toca o ciclo é o mixer
    // (clips amostrados da mesma matemática da build 88); os
    // overrides contínuos abaixo entram DEPOIS do mixer.update,
    // como manda a skill. Corvo/gaivota: ciclo procedural igual.
    let ch: PoseChannels | null = null;
    let flapAngle: number, flexAngle: number;
    let fan = 0, twist = 0, cycleSweep = 0;
    if (poseMixer) {
      ch = poseMixer.update(step, {
        env, flapRate: sm.rate, fold,
        walkAmount: sm.walk, walkPhase: pose.walkPhase,
        sleep: pose.sleep,
      });
      // Rajada/susto (env > 1) amplifica além do clip, como a
      // amplitude antiga fazia; correção de rumo só no planeio.
      const amp = Math.max(1, Math.min(1.3, env));
      flapAngle = 0.23 + (ch.inner - 0.23) * amp
        + correction * (1 - envBlend);
      flexAngle = (ch.outer - ch.inner) * amp;
      fan = Math.max(ch.fan, sm.fan * (1 - fold)) * (1 - fold);
      twist = ch.twist * (1 - fold);
      cycleSweep = ch.sweep * (1 - fold);
    } else {
      const cycle = wingCycleAngles(flapPhase, env, 0.16 + correction);
      flapAngle = cycle.inner;
      flexAngle = cycle.outer - cycle.inner;
    }
    const sleepAmt = ch ? ch.sleepAmt : sm.sleep;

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
      // Torção (build 88): gira o painel em torno da envergadura —
      // pronação na descida, supinação na subida, washout no
      // planeio. Eixo = envergadura já batida, no referencial do corpo.
      if (twist !== 0) {
        spanAxis.set(side, 0, 0).applyAxisAngle(spineAxis,
          side * flapAngle * (1 - liftK * 0.85));
        qFlap.setFromAxisAngle(spanAxis, side * twist * (1 - liftK));
        qTmp.premultiply(qFlap);
      }
      qFlap.setFromAxisAngle(spineAxis, side * flapAngle * (1 - liftK * 0.85));
      w.inner.quaternion.copy(qFlap).multiply(qTmp);
      // Varredura pra trás no planeio rápido + varredura do ciclo
      // da batida (pra trás empurrando, pra frente recuperando).
      qFlap.setFromAxisAngle(dorsalAxis,
        side * (sm.sweep * 0.55 + cycleSweep) * (1 - fold) * (1 - liftK));
      w.inner.quaternion.premultiply(qFlap);
      // Ponta: orientação-alvo no corpo (dobra no segundo tempo,
      // batida atrasada), convertida pro referencial do ombro.
      qTmp2.copy(qFlight).slerp(qFoldOuter, elbow * (1 - liftK * 0.9));
      if (liftK > 0.01) qTmp2.slerp(qUpOuter, liftK);
      // Leque das primárias (build 88): a ponta gira em torno do
      // eixo dorsal — aberto, as primárias se espalham pra trás
      // como dedos; fechado, recolhem junto ao painel. A torção
      // da ponta é maior que a do ombro (washout/pronação distal).
      if (fan > 0 || twist !== 0) {
        qFlap.setFromAxisAngle(dorsalAxis,
          side * (fan - 0.45) * 0.22 * (1 - liftK));
        qTmp2.premultiply(qFlap);
        spanAxis.set(side, 0, 0).applyAxisAngle(spineAxis,
          side * (flapAngle + flexAngle) * (1 - liftK * 0.85));
        qFlap.setFromAxisAngle(spanAxis, side * twist * 1.35 * (1 - liftK));
        qTmp2.premultiply(qFlap);
      }
      qFlap.setFromAxisAngle(spineAxis,
        side * (flapAngle + flexAngle) * (1 - liftK * 0.85));
      qTmp2.premultiply(qFlap);
      qFlap.setFromAxisAngle(dorsalAxis,
        side * (sm.sweep * 0.55 + cycleSweep * 1.25) * (1 - fold) * (1 - liftK));
      qTmp2.premultiply(qFlap);
      qInnerInv.copy(w.inner.quaternion).invert();
      w.outer.quaternion.copy(qInnerInv).multiply(qTmp2);
      // Dobra encolhe um pouco os segmentos: primárias não espetam
      // pra fora da silhueta do flanco (build 15).
      const innerScale = 1 - 0.06 * shoulder * (1 - liftK);
      w.inner.scale.setScalar(innerScale);
      w.outer.scale.setScalar((1 - 0.10 * elbow * (1 - liftK))
        * (pigeon ? 1 - (1 - fold) * (0.10 - 0.13 * fan) : 1));
    };
    setWing(wingR, 1, sm.liftR, qFlightR, qFoldInnerR, qFoldOuterR, qUpR, qUpOuterR);
    setWing(wingL, -1, sm.liftL, qFlightL, qFoldInnerL, qFoldOuterL, qUpL, qUpOuterL);

    // Corpo: em pé pousado, horizontal voando/nadando; flare e susto
    // empinam, agachamento da decolagem inclina pra frente. O
    // sobe-e-desce acompanha a batida só na rajada (envelope).
    const meshPitch = lerp(0.78, 0.10, fold)
      - sm.pitch * 0.55 * (1 - fold)
      + sm.crouch * 0.24 + sleepAmt * 0.10 + sm.swim * 0.55 * fold;
    pitchGroup.rotation.x = meshPitch + (ch
      ? ch.pitchOsc * 0.035
      : Math.sin(flapPhase - 0.5) * 0.035 * envBlend);
    const breatheRate = sm.sleep > 0.5 ? 1.5 : 2.7;
    const breathe = fold <= 0.55 ? 0 : ch
      ? ch.breathe * 0.011 // clip pousado/dormir (build 89)
      : Math.sin(t * breatheRate + seed) * (0.011 + sm.sleep * 0.018);
    const stretch = ch ? ch.stretch * 0.025
      : Math.cos(flapPhase - 0.4) * 0.025 * envBlend;
    const squash = sm.squash;
    body.rotation.z = sm.bank * 0.55 + sm.roll + sm.shake * 0.07
      + Math.sin(t * 1.4 + seed) * 0.02 * glide;
    body.scale.set(
      1 + squash * 0.14 + sm.fluff * 0.1 + breathe - stretch * 0.7,
      1 - squash * 0.22 - sleepAmt * (pigeon ? 0.15 : 0.09) + sm.fluff * 0.06 + stretch,
      1 + squash * 0.1 + sm.fluff * 0.07 + breathe * 0.6 - stretch * 0.5);
    const waveBob = sm.swim > 0.05
      ? Math.sin(t * 1.9 + pose.walkPhase * 0.4) * 0.045 * sm.swim : 0;
    body.position.y = (ch ? ch.bob * 0.065
        : Math.sin(flapPhase - 0.7) * 0.045 * envBlend)
      - sm.swim * 0.13 - sleepAmt * (pigeon ? 0.17 : 0.1)
      - sm.crouch * 0.14 - squash * 0.06
      + Math.abs(sm.legStep) * 0.03 + sm.bob * 0.05 * sm.walk
      + sm.hop * 0.38 + waveBob;
    body.position.z = -sm.recoil * 0.07 + sm.shake * 0.02;
    body.position.x = sm.shake * 0.025;

    // Cabeça: endireitada (yaw + roll de compensação) + vai-e-vem
    // andando, gestos do idle (olhar, coçar, ciscar), susto/bonk e
    // sono. Voando, cabeça erguida olhando pra frente (build 15:
    // antes caía -0,34 e o pescoço parecia torto/quebrado).
    const walking = sm.walk > 0.05 && fold > 0.5;
    // Build 88/89: andando, o pombo segura a cabeça e impulsiona
    // (clip caminhada, amostrado do pigeonHeadBob); os outros
    // seguem no vai-e-vem antigo.
    const headThrust = walking
      ? (ch ? ch.headBob * 0.15 * sm.walk // clip caminhada (build 89)
        : Math.max(0, Math.sin(pose.walkPhase * 2 + 0.6)) * 0.17 * sm.walk)
      : fold > 0.5 && sm.peck < 0.05 && pose.sleep < 0.3 && Math.abs(sm.headYaw) < 0.05
        ? Math.max(0, Math.sin(t * 5.2 + seed)) * 0.04 : 0;
    const peck = sm.peck;
    head.position.set(
      cfg.headBaseX + Math.sin(sm.headYaw) * 0.05
        + (pigeon ? Math.sign(sm.headYaw) * sleepAmt * 0.07 : 0),
      cfg.headPivot[1] - peck * (pigeon ? 0.58 : 0.27)
        - sm.headDrop * 0.58 + sm.recoil * 0.06
        - sleepAmt * (pigeon ? 0.09 : 0.05)
        + (walking ? Math.abs(Math.sin(pose.walkPhase * 2)) * 0.035 * sm.walk : 0)
        - (ch ? ch.headOsc * 0.025 : Math.sin(flapPhase - 0.9) * 0.025 * envBlend),
      cfg.headPivot[2] + headThrust - sm.recoil * 0.20
        + peck * (pigeon ? 0.10 : -0.04) + sm.headReach * 0.82
        - (pigeon ? sleepAmt * 0.06 : 0));
    head.rotation.order = 'YXZ';
    head.rotation.y = cfg.headStraighten + sm.headYaw * 0.88;
    head.rotation.z = cfg.headRoll + sm.headTilt + sm.shake * 0.16;
    head.rotation.x = lerp(-0.16, 0.02, fold)
      + headThrust * (pigeon && walking ? 0.35 : 1.0)
      + sm.look * 0.55 + peck * (pigeon ? 0.95 : 0.52)
      - sm.recoil * 0.35 + sleepAmt * (pigeon ? 0.42 : 0.30);
    const blink = fold > 0.4 || sm.flap < 0.4 ? blinkAmount(t, seed) : 0;
    const eyeClose = Math.max(sm.eye, blink * (1 - sleepAmt));
    for (const eye of eyeGroups) {
      eye.scale.y = 1 - eyeClose * 0.9;
      eye.scale.x = eye.scale.z = 1 - eyeClose * 0.12;
    }

    // Rabo em leque: abre no planeio/flare, abana andando/idle.
    const spread = Math.max(sm.spread, glide * 0.75);
    tail.scale.x = pigeon ? 0.52 + spread * 0.58 : 0.62 + spread * 0.38;
    tail.rotation.x = lerp(-0.14, 0.04, fold) + spread * 0.22
      + (pigeon ? sm.tailPitch : 0)
      + (ch ? ch.tailOsc * 0.045
        : Math.sin(flapPhase - 1.1) * 0.045 * envBlend)
      + sm.swim * 0.2 - sleepAmt * 0.1 + sm.crouch * 0.12;
    tail.rotation.y = sm.tailWag * 0.4 + sm.shake * 0.14
      + Math.sin(t * 1.6 + seed) * 0.03 * glide;
    tail.rotation.z = sm.tailWag * 0.15 - sm.bank * 0.12 * (1 - fold);

    // Pernas do modelo: sempre presentes (sem pop de visibilidade);
    // recolhidas voando (build 15: tuck extra só com perna
    // recolhida — no flare elas estendem igual a antes), prontas
    // no flare, passo alternado andando, pulinho no idle.
    const setLeg = (leg: any, phaseOff: number, stepSign: number,
                    clipSwing?: number, clipLift?: number) => {
      const ph = pose.walkPhase + phaseOff;
      const swing = clipSwing !== undefined
        ? clipSwing * sm.walk : Math.sin(ph) * 0.62 * sm.walk;
      const lift = clipLift !== undefined
        ? clipLift * sm.walk : Math.max(0, Math.cos(ph)) * sm.walk;
      leg.rotation.x = (1 - fold) * (1.45 + cfg.legTuck * (1 - sm.legs) - 2.05 * sm.legs)
        - swing + sm.legStep * 0.5 * stepSign
        - lift * 0.5 - sm.hop * 0.4 + sm.crouch * 0.25 + sm.swim * 0.9;
      leg.position.y = cfg.legPivotY + lift * 0.09 + sm.hop * 0.04
        + (1 - fold) * (1 - sm.legs) * 0.17; // recolhe pra dentro da barriga
      leg.scale.setScalar(1 - (1 - fold) * (1 - sm.legs) * 0.28);
    };
    setLeg(legR, 0, 1, ch?.legSwingR, ch?.legLiftR);
    setLeg(legL, Math.PI, -1, ch?.legSwingL, ch?.legLiftL);
  };
  return {
    group, wingL: wingL.inner, wingR: wingR.inner, head, body,
    animate, kind: cfg.kind,
  };
}
