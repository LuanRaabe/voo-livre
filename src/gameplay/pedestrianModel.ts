// Pedestre GLB (build 30): malha decimada do original
// (10.000 -> ~2,3k tri) com rig/clips do afk.ai assados no arquivo
// (Walk/Walk_Female/Jog/Idle_A + 4 de debug), 12 roupas por coluna
// do atlas e a pisada corrigida da build 25 (dorsiflexão de 12° +
// grounding por fase — antes ele andava na ponta do pé, calcanhar
// até 6 cm do chão). Player via THREE.AnimationMixer com crossfade.
import { cloneAsset, applyVariantUV, assetAnimations } from '../assets/glbAssets';

export const PED_CLIPS = [
  { name: 'Walk', duration: 1.6667 },
  { name: 'Walk_Female', duration: 1.375 },
  { name: 'Jog', duration: 1.1667 },
  { name: 'Idle_A', duration: 3.125 },
  { name: 'Idle_Subtle', duration: 2.5833 },
  { name: 'Idle_TalkingPhone', duration: 2.9167 },
  { name: 'Sitting_Idle', duration: 2.0833 },
  { name: 'Rest Pose', duration: 0.4167 },
];

export const PED_FOOT_DORSIFLEX_DEG = -12;
const PED_GROUND_SHIFT: Record<string, number[]> = {
  Walk: [-0.003, -0.003, -0.008, -0.017, -0.024, -0.030, -0.036, -0.042,
    -0.048, -0.055, -0.059, -0.061, -0.059, -0.052, -0.039, -0.024,
    -0.014, -0.010, -0.009, -0.009, -0.011, -0.013, -0.017, -0.021,
    -0.024, -0.026, -0.026, -0.025, -0.023, -0.021, -0.016, -0.009],
  Walk_Female: [-0.029, -0.029, -0.029, -0.030, -0.031, -0.031, -0.031, -0.029,
    -0.027, -0.025, -0.023, -0.022, -0.022, -0.020, -0.016, -0.011,
    -0.008, -0.010, -0.019, -0.030, -0.040, -0.047, -0.049, -0.049,
    -0.047, -0.044, -0.041, -0.037, -0.033, -0.031, -0.029, -0.028],
  Jog: [-0.012, -0.001, 0.010, 0.016, 0.012, 0.000, -0.012, -0.019,
    -0.020, -0.020, -0.020, -0.020, -0.020, -0.020, -0.020, -0.019,
    -0.012, 0.002, 0.021, 0.036, 0.040, 0.030, 0.009, -0.010,
    -0.018, -0.020, -0.020, -0.020, -0.020, -0.020, -0.020, -0.018],
  Idle_A: [-0.011, -0.010, -0.010, -0.009, -0.009, -0.009, -0.009, -0.008,
    -0.008, -0.008, -0.009, -0.009, -0.009, -0.009, -0.010, -0.010,
    -0.010, -0.010, -0.010, -0.010, -0.010, -0.009, -0.009, -0.009,
    -0.009, -0.009, -0.009, -0.009, -0.010, -0.010, -0.010, -0.010],
  Idle_Subtle: [-0.025, -0.025, -0.025, -0.024, -0.024, -0.024, -0.024, -0.024,
    -0.023, -0.023, -0.023, -0.023, -0.022, -0.022, -0.021, -0.021,
    -0.022, -0.022, -0.022, -0.023, -0.023, -0.023, -0.023, -0.023,
    -0.023, -0.023, -0.023, -0.023, -0.024, -0.024, -0.024, -0.025],
  Idle_TalkingPhone: [-0.010, -0.010, -0.009, -0.009, -0.009, -0.008, -0.008, -0.008,
    -0.008, -0.008, -0.009, -0.009, -0.009, -0.009, -0.009, -0.010,
    -0.010, -0.010, -0.010, -0.010, -0.010, -0.009, -0.009, -0.008,
    -0.008, -0.008, -0.009, -0.009, -0.009, -0.010, -0.010, -0.010],
  'Rest Pose': [-0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029,
    -0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029,
    -0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029,
    -0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029, -0.029],
};
// Deslocamento vertical de grounding (m) pra um clip numa fase
// do ciclo (0..1, circular, interpolado).
export function pedestrianGroundShift(clip: string, phase: number): number {
  const curve = PED_GROUND_SHIFT[clip];
  if (!curve) return 0;
  const n = curve.length;
  const p = ((phase % 1) + 1) % 1;
  const x = p * n;
  const i = Math.floor(x) % n;
  const u = x - Math.floor(x);
  return curve[i] * (1 - u) + curve[(i + 1) % n] * u;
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

// Escala/altura casadas com o pedestre do jogo (1,73 m), iguais
// às da build 23-29.
const PED_SCALE = 1.73 / 1.987 * 0.95;
const PED_Y_OFFSET = 0.998 * PED_SCALE + 0.105;

export function createPedestrianGlb(variant: number): PedestrianModel {
  const scene = cloneAsset('pedestre');
  applyVariantUV(scene, 'pedestre', ((variant % 12) + 12) % 12);
  let mesh: any = null;
  const bones: any[] = [];
  const boneByName: Record<string, any> = {};
  scene.traverse((o: any) => {
    if (o.isSkinnedMesh) { mesh = o; o.frustumCulled = false; }
    if (o.isBone) { bones.push(o); boneByName[o.name] = o; }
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
  let prevName = '';
  let blendT = 1;
  let blendDur = 0.001;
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
      prevName = player.clipName;
      blendT = 0;
      blendDur = Math.max(fade, 0.001);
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
      applyFootCorrection();
    },
    update(dt: number) {
      blendT = Math.min(1, blendT + dt / blendDur);
      mixer.update(dt * player.rate);
      applyFootCorrection();
    },
  };
  // Pisada (build 25): dorsiflexão nos tornozelos + grounding por
  // fase, aplicados depois do mixer (não suja os clips). O shift é
  // em metros de mundo; o osso root vive no wrapper escalado.
  const footL = boneByName['foot_l'];
  const footR = boneByName['foot_r'];
  const root = bones[0];
  const dorsiflex = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    PED_FOOT_DORSIFLEX_DEG * Math.PI / 180);
  const rootBaseY = root ? root.position.y : 0;
  function applyFootCorrection() {
    if (!footL || !footR || !root) return;
    footL.quaternion.multiply(dorsiflex);
    footR.quaternion.multiply(dorsiflex);
    const dur = player.duration || 1;
    let shift = pedestrianGroundShift(player.clipName, player.time / dur);
    if (prevName && blendT < 1) {
      const prev = pedestrianGroundShift(prevName, player.time / dur);
      shift = prev * (1 - blendT) + shift * blendT;
    }
    root.position.y = rootBaseY + shift / PED_SCALE;
  }
  player.setClip('Walk', 0);
  player.seek(0);
  return { group, mesh: mesh || scene, bones, player };
}
