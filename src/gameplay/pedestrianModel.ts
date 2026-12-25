// Pedestre refeito do zero (build 39, ossos build 40), a partir do base original
// do Hunyuan (10.000 tri, braços abaixados): malha decimada
// ~2,2k tri, UV cilíndrico por parte do corpo e textura PINTADA
// sobre a superfície (rosto, cabelo, camisa com emblema, bermuda,
// chinelo — fronteira é curva na textura, não polígono pintado),
// esqueleto próprio de 19 ossos com pesos por região (cabeça
// rígida, barriga no tronco, sola inteira em foot/toe) e clips
// autorais de marcha humana: sola plana em contato
// (calcanhar→ponta), tronco ereto, grounding assado na pelvis.
// Pipeline: tools/assets-pipeline/pedestre.py. 12 roupas = 12
// tiles 512² da textura (grade 4×3, applyVariantUV). Runtime só
// toca o clip na cadência da velocidade da rua.
import { cloneAsset, applyVariantUV, assetAnimations } from '../assets/glbAssets';

export const PED_CLIPS = [
  { name: 'Walk', duration: 1.08 },
  { name: 'Walk_Female', duration: 1.0 },
  { name: 'Jog', duration: 0.72 },
  { name: 'Idle_A', duration: 3.2 },
  { name: 'Idle_Subtle', duration: 2.6 },
  { name: 'Idle_TalkingPhone', duration: 2.9 },
  { name: 'Sitting_Idle', duration: 2.1 },
  { name: 'Rest Pose', duration: 0.4167 },
];

// Velocidade natural de cada clip de marcha (m/s a rate 1),
// medida no pipeline pela velocidade do pé em contato. A
// cadência do jogo é velocidade da rua / velocidade natural,
// então o pé em contato anda pra trás na mesma velocidade que
// o corpo anda pra frente — sem patinar. Rua: 0,85–1,30 m/s.
export const PED_CLIP_SPEED: Record<string, number> = {
  Walk: 0.784,
  Walk_Female: 0.672,
  Jog: 1.773,
};
export function pedestrianClipRate(clip: string, speed: number): number {
  const natural = PED_CLIP_SPEED[clip];
  if (!natural) return 1;
  return Math.max(0.6, Math.min(3.2, speed / natural));
}

export interface PedestrianModel {
  group: any; mesh: any; bones: any[];
  player: {
    setClip: (name: string, fade?: number) => void;
    seek: (t: number) => void;
    update: (dt: number) => void;
    duration: number; time: number; rate: number; clipName: string;
  };
}

// Escala do pedestre do jogo (1,73 m nominais). O grounding dos
// clips foi assado no modelo (sola em y=-0,998), então o offset
// só levanta a sola pro chão — sem o +0,105 que compensava o
// grounding da build 38.
const PED_SCALE = 1.73 / 1.987 * 0.95;
const PED_Y_OFFSET = 0.998 * PED_SCALE;

export function createPedestrianGlb(variant: number): PedestrianModel {
  const scene = cloneAsset('pedestre');
  applyVariantUV(scene, 'pedestre', ((variant % 12) + 12) % 12);
  let mesh: any = null;
  const bones: any[] = [];
  scene.traverse((o: any) => {
    if (o.isSkinnedMesh) { mesh = o; o.frustumCulled = false; }
    if (o.isBone) bones.push(o);
  });
  if (mesh) { mesh.name = 'pedestre'; mesh.castShadow = true; }
  const inner = new THREE.Group();
  inner.add(scene);
  inner.scale.setScalar(PED_SCALE);
  inner.position.y = PED_Y_OFFSET;
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  group.add(inner);

  const mixer = new THREE.AnimationMixer(scene);
  const actions: Record<string, any> = {};
  for (const clip of assetAnimations('pedestre')) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    actions[clip.name] = action;
  }
  let current: any = null;
  const player = {
    rate: 1,
    clipName: '',
    get duration() {
      return current ? current.getClip().duration : 1;
    },
    get time() {
      return current ? current.time : 0;
    },
    setClip(name: string, fade = 0.22) {
      const next = actions[name];
      if (!next || next === current) return;
      next.reset();
      next.enabled = true;
      next.setEffectiveWeight(1);
      next.play();
      if (current && fade > 0) current.crossFadeTo(next, fade, false);
      else if (current) current.stop();
      current = next;
      player.clipName = name;
    },
    seek(t: number) {
      if (!current) return;
      current.time = t % current.getClip().duration;
      mixer.update(0);
    },
    update(dt: number) {
      mixer.update(dt * player.rate);
    },
  };
  player.setClip('Walk', 0);
  player.seek(0);
  return { group, mesh: mesh || scene, bones, player };
}
