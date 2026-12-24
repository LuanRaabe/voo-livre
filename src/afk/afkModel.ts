// Modelos rigados pelo afk.ai (build 23, comparação): esqueleto
// + clips tocados por um player próprio (sem GLTFLoader — os
// dados vêm embutidos de afkData.ts, gerado por
// tools/afk-model/). Pedestre AFK anda no jogo; as aves AFK só
// vivem no menu de debug até o veredito do Luan (o jogador e os
// bots seguem com as animações por código).
//
// Pombo AFK tem duas variantes de peso: 'original' (como veio —
// os ossos de asa têm peso ZERO e a asa não mexe no Flap) e
// 'reparado' (pesos por região nossos + painel da asa
// reposicionado pra linha da cadeia de ossos, porque o
// esqueleto AFK assume asa horizontal e o modelo tem asa
// levantada em V). Corvo/gaivota são transferência do mesmo
// rig pras malhas atuais do jogo, sempre com pesos reparados.
import {
  AFK_BIRD_BONES, AFK_BIRD_CLIPS, AFK_BIRD_CLIP_TIMES_B64,
  AFK_BIRD_CLIP_QUATS_B64, AFK_BIRD_CLIP_TRANS_B64,
  AFK_PED_BONES, AFK_PED_CLIPS, AFK_PED_CLIP_TIMES_B64,
  AFK_PED_CLIP_QUATS_B64, AFK_PED_CLIP_TRANS_B64,
  AFK_PIGEON_VERTS_B64, AFK_PIGEON_COLORS_B64, AFK_PIGEON_INDEX_B64,
  AFK_PIGEON_JOINTS_ORIG_B64, AFK_PIGEON_WEIGHTS_ORIG_B64,
  AFK_PIGEON_JOINTS_REP_B64, AFK_PIGEON_WEIGHTS_REP_B64,
  AFK_PIGEON_OWNER_B64, AFK_CROW_JOINTS_B64, AFK_CROW_WEIGHTS_B64,
  AFK_GULL_JOINTS_B64, AFK_GULL_WEIGHTS_B64,
  AFK_PED_VERTS_B64, AFK_PED_INDEX_B64, AFK_PED_CLASS_B64,
  AFK_PED_JOINTS_B64, AFK_PED_WEIGHTS_B64, AFK_PED_PALETTE,
  AFK_PIGEON_EYES, AFK_CROW_EYES, AFK_GULL_EYES,
  AFK_PED_EYES, AFK_PED_BROWS,
  type AfkBone, type AfkClipMeta,
} from './afkData';
import { speciesById } from '../birds/species';
import {
  GENERATED_CONFIGS, decodeVerts, unionTriangles, smoothNormals,
  type GeneratedBirdConfig,
} from '../birds/generatedModel';
import { PIGEON_CONFIG } from '../birds/pigeonModel';
import { mergeParts, type Part } from '../world/mergeGeo';

function decodeB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const decodeI16 = (b64: string) => {
  const raw = decodeB64(b64);
  return new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
};
const decodeU16 = (b64: string) => {
  const raw = decodeB64(b64);
  return new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
};

// ---------- player de clips ----------
interface ClipSet {
  meta: AfkClipMeta[]; times: Uint16Array;
  quats: Int16Array; trans: Int16Array;
}
const clipSetCache = new Map<string, ClipSet>();
function clipSet(kind: 'bird' | 'ped'): ClipSet {
  let set = clipSetCache.get(kind);
  if (!set) {
    set = kind === 'bird'
      ? { meta: AFK_BIRD_CLIPS, times: decodeU16(AFK_BIRD_CLIP_TIMES_B64),
          quats: decodeI16(AFK_BIRD_CLIP_QUATS_B64),
          trans: decodeI16(AFK_BIRD_CLIP_TRANS_B64) }
      : { meta: AFK_PED_CLIPS, times: decodeU16(AFK_PED_CLIP_TIMES_B64),
          quats: decodeI16(AFK_PED_CLIP_QUATS_B64),
          trans: decodeI16(AFK_PED_CLIP_TRANS_B64) };
    clipSetCache.set(kind, set);
  }
  return set;
}
export const afkClipMeta = (kind: 'bird' | 'ped') => clipSet(kind).meta;

function slerpInto(out: Float32Array, oo: number,
                   a: ArrayLike<number>, ao: number,
                   b: ArrayLike<number>, bo: number, u: number) {
  let bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3];
  let d = ax * bx + ay * by + az * bz + aw * bw;
  if (d < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; d = -d; }
  let s0: number, s1: number;
  if (d > 0.9995) { s0 = 1 - u; s1 = u; }
  else {
    const th = Math.acos(Math.min(1, d));
    const sin = Math.sin(th);
    s0 = Math.sin((1 - u) * th) / sin;
    s1 = Math.sin(u * th) / sin;
  }
  const x = ax * s0 + bx * s1, y = ay * s0 + by * s1;
  const z = az * s0 + bz * s1, w = aw * s0 + bw * s1;
  const l = Math.hypot(x, y, z, w) || 1;
  out[oo] = x / l; out[oo + 1] = y / l; out[oo + 2] = z / l; out[oo + 3] = w / l;
}

export interface AfkPoseInfo {
  clip: string; time: number; duration: number;
  prevClip: string | null; prevTime: number; prevDuration: number;
  blend: number; // 0 = clip anterior, 1 = clip atual (suavizado)
}

export class AfkPlayer {
  time = 0;
  rate = 1;
  clipName = '';
  // Ajuste pós-pose opcional (build 25: pisada do pedestre).
  // Roda depois que os ossos recebem a pose amostrada/blendada,
  // então pode corrigir quaternions/posições sem sujar os clips.
  postPose: ((info: AfkPoseInfo) => void) | null = null;
  private clip: AfkClipMeta;
  private prevClip: AfkClipMeta | null = null;
  private prevTime = 0;
  private blendT = 1;
  private blendDur = 0.001;
  private restQ: Float32Array;
  private restT: Float32Array;
  private poseQ: Float32Array;
  private poseT: Float32Array;
  private prevQ: Float32Array;
  private prevT: Float32Array;
  private keyQ = new Float32Array(8); // duas chaves decodificadas

  constructor(private bones: any[], private set: ClipSet,
              bonesTable: AfkBone[], firstClip: string) {
    const nb = bones.length;
    this.restQ = new Float32Array(nb * 4);
    this.restT = new Float32Array(nb * 3);
    bonesTable.forEach((b, i) => {
      this.restT.set([b[2], b[3], b[4]], i * 3);
      this.restQ.set([b[5], b[6], b[7], b[8]], i * 4);
    });
    this.poseQ = new Float32Array(nb * 4);
    this.poseT = new Float32Array(nb * 3);
    this.prevQ = new Float32Array(nb * 4);
    this.prevT = new Float32Array(nb * 3);
    this.clip = set.meta.find(c => c.name === firstClip) || set.meta[0];
    this.clipName = this.clip.name;
    this.applyPose();
  }
  get duration() { return this.clip.duration; }
  setClip(name: string, fade = 0.22) {
    const next = this.set.meta.find(c => c.name === name);
    if (!next) return;
    if (next === this.clip && fade > 0) return;
    if (fade > 0 && next !== this.clip) {
      this.prevClip = this.clip;
      this.prevTime = this.time;
      this.blendT = 0;
      this.blendDur = fade;
    } else {
      this.prevClip = null;
      this.blendT = 1;
    }
    this.clip = next;
    this.clipName = next.name;
    this.time = 0;
    this.applyPose();
  }
  seek(time: number) {
    this.time = time;
    this.prevClip = null;
    this.blendT = 1;
    this.applyPose();
  }
  update(dt: number) {
    this.time += dt * this.rate;
    if (this.prevClip) {
      this.prevTime += dt * this.rate;
      this.blendT += dt / this.blendDur;
      if (this.blendT >= 1) { this.prevClip = null; this.blendT = 1; }
    }
    this.applyPose();
  }
  private sample(clip: AfkClipMeta, time: number,
                 outQ: Float32Array, outT: Float32Array) {
    outQ.set(this.restQ);
    outT.set(this.restT);
    const { times, quats, trans } = this.set;
    const t = clip.duration > 0
      ? ((time % clip.duration) + clip.duration) % clip.duration : 0;
    const tms = t * 1000;
    for (const [bone, tStart, qStart, count] of clip.rot) {
      let k = 0;
      if (tms >= times[tStart + count - 1]) k = count - 1;
      else {
        let lo = 0, hi = count - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (times[tStart + mid] <= tms) lo = mid; else hi = mid - 1;
        }
        k = lo;
      }
      const qo = (qStart + k) * 4;
      for (let c = 0; c < 4; c++) this.keyQ[c] = quats[qo + c] / 32767;
      if (k < count - 1 && tms > times[tStart + k]) {
        const t0 = times[tStart + k], t1 = times[tStart + k + 1];
        const u = t1 > t0 ? (tms - t0) / (t1 - t0) : 0;
        for (let c = 0; c < 4; c++)
          this.keyQ[4 + c] = quats[qo + 4 + c] / 32767;
        slerpInto(outQ, bone * 4, this.keyQ, 0, this.keyQ, 4, u);
      } else {
        const l = Math.hypot(this.keyQ[0], this.keyQ[1],
                             this.keyQ[2], this.keyQ[3]) || 1;
        for (let c = 0; c < 4; c++) outQ[bone * 4 + c] = this.keyQ[c] / l;
      }
    }
    if (clip.trans) {
      const [bone, tStart, vStart, count] = clip.trans;
      let k = 0;
      if (tms >= times[tStart + count - 1]) k = count - 1;
      else {
        let lo = 0, hi = count - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (times[tStart + mid] <= tms) lo = mid; else hi = mid - 1;
        }
        k = lo;
      }
      const vo = (vStart + k) * 3;
      if (k < count - 1 && tms > times[tStart + k]) {
        const t0 = times[tStart + k], t1 = times[tStart + k + 1];
        const u = t1 > t0 ? (tms - t0) / (t1 - t0) : 0;
        for (let c = 0; c < 3; c++)
          outT[bone * 3 + c] = (trans[vo + c] * (1 - u) +
                                trans[vo + 3 + c] * u) / 1000;
      } else {
        for (let c = 0; c < 3; c++) outT[bone * 3 + c] = trans[vo + c] / 1000;
      }
    }
  }
  private applyPose() {
    this.sample(this.clip, this.time, this.poseQ, this.poseT);
    let blend = 1;
    if (this.prevClip && this.blendT < 1) {
      this.sample(this.prevClip, this.prevTime, this.prevQ, this.prevT);
      const u = this.blendT * this.blendT * (3 - 2 * this.blendT);
      blend = u;
      for (let b = 0; b < this.bones.length; b++) {
        slerpInto(this.poseQ, b * 4, this.prevQ, b * 4, this.poseQ, b * 4, u);
        for (let c = 0; c < 3; c++)
          this.poseT[b * 3 + c] = this.prevT[b * 3 + c] * (1 - u) +
            this.poseT[b * 3 + c] * u;
      }
    }
    for (let b = 0; b < this.bones.length; b++) {
      const bone = this.bones[b];
      bone.quaternion.set(this.poseQ[b * 4], this.poseQ[b * 4 + 1],
                          this.poseQ[b * 4 + 2], this.poseQ[b * 4 + 3]);
      bone.position.set(this.poseT[b * 3], this.poseT[b * 3 + 1],
                        this.poseT[b * 3 + 2]);
    }
    if (this.postPose) this.postPose({
      clip: this.clip.name, time: this.time,
      duration: this.clip.duration,
      prevClip: this.prevClip && blend < 1 ? this.prevClip.name : null,
      prevTime: this.prevTime,
      prevDuration: this.prevClip ? this.prevClip.duration : 0,
      blend,
    });
  }
}

export function createAfkPlayer(kind: 'bird' | 'ped', bones: any[],
                                firstClip: string): AfkPlayer {
  return new AfkPlayer(bones, clipSet(kind),
    kind === 'bird' ? AFK_BIRD_BONES : AFK_PED_BONES, firstClip);
}

// ---------- esqueleto / montagem ----------
function buildBones(table: AfkBone[]): any[] {
  const bones = table.map(([name, , tx, ty, tz, qx, qy, qz, qw]) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(tx, ty, tz);
    bone.quaternion.set(qx, qy, qz, qw);
    return bone;
  });
  table.forEach(([, parent], i) => {
    if (parent >= 0) bones[parent].add(bones[i]);
  });
  return bones;
}

export interface AfkModel {
  group: any; player: AfkPlayer; mesh: any; bones: any[];
}
function assemble(table: AfkBone[], geometry: any, material: any,
                  kind: 'bird' | 'ped', firstClip: string,
                  scale: number, yOffset: number,
                  decorate?: (bones: any[]) => void): AfkModel {
  const bones = buildBones(table);
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = 'pele-afk';
  mesh.castShadow = true;
  const inner = new THREE.Group();
  inner.add(bones[0]);
  inner.add(mesh);
  if (decorate) decorate(bones);
  // Bind com o wrapper em identidade: as inversas saem da pose
  // de repouso exata (conferido contra o GLB no pipeline).
  inner.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();
  mesh.bind(skeleton);
  inner.scale.setScalar(scale);
  inner.position.y = yOffset;
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  group.add(inner);
  const player = createAfkPlayer(kind, bones, firstClip);
  return { group, player, mesh, bones };
}

// Olhos achatados embutidos (mesma receita das aves do jogo),
// presos ao osso da cabeça pelo transformada local do pipeline.
function addBirdEyes(bones: any[], table: AfkBone[], eyes: number[][],
                     eyeR: number, eyeColor: number, material: any) {
  const head = bones[table.findIndex(b => b[0] === 'head')];
  const ball = (w = 14, h = 10) => new THREE.SphereGeometry(1, w, h);
  for (const e of eyes) {
    const eye = new THREE.Group();
    eye.position.set(e[0], e[1], e[2]);
    eye.quaternion.set(e[3], e[4], e[5], e[6]);
    const r = eyeR;
    const parts: Part[] = [
      { geo: ball(14, 10), color: eyeColor, s: [r * 0.94, r * 1.02, r * 0.30] },
      { geo: ball(10, 8), color: 0x14161c,
        p: [0, 0, r * 0.13], s: [r * 0.5, r * 0.56, r * 0.18] },
      { geo: ball(7, 5), color: 0xffffff,
        p: [r * 0.3, r * 0.38, r * 0.24], s: [r * 0.17, r * 0.17, r * 0.09] },
    ];
    const mesh = new THREE.Mesh(mergeParts(parts), material);
    mesh.name = 'olhos';
    eye.add(mesh);
    head.add(eye);
  }
}

// ---------- geometrias ----------
const geoCache = new Map<string, any>();
const OWNER_ORDER = ['body', 'head', 'wingRInner', 'wingROuter',
  'wingLInner', 'wingLOuter', 'tail', 'legR', 'legL'];

// Reposiciona o painel da asa (levantado em V no modelo) pra
// linha ombro->ponta da cadeia de ossos AFK, com blend na raiz.
// Sem isto a dobra vira lâmina atravessando a cara (medido).
let wingTips: Record<string, any> | null = null;
function reposeWings(verts: Float32Array, owner: ArrayLike<number>,
                     cfg: GeneratedBirdConfig) {
  if (!wingTips) {
    const bones = buildBones(AFK_BIRD_BONES);
    const root = new THREE.Group();
    root.add(bones[0]);
    root.updateMatrixWorld(true);
    wingTips = {};
    for (const name of ['wing_tip_L', 'wing_tip_R']) {
      const bone = bones[AFK_BIRD_BONES.findIndex(b => b[0] === name)];
      wingTips[name] = new THREE.Vector3()
        .setFromMatrixPosition(bone.matrixWorld);
    }
  }
  const out = new Float32Array(verts);
  const v = new THREE.Vector3();
  for (const [side, innerName, outerName, tipName] of [
    [1, 'wingRInner', 'wingROuter', 'wing_tip_R'],
    [-1, 'wingLInner', 'wingLOuter', 'wing_tip_L'],
  ] as const) {
    const shoulder = new THREE.Vector3(...cfg.parts[innerName].pivot);
    const u = new THREE.Vector3(side * cfg.wingRestU[0], cfg.wingRestU[1],
                                cfg.wingRestU[2]).normalize();
    const target = wingTips[tipName].clone().sub(shoulder).normalize();
    const axis = new THREE.Vector3().crossVectors(u, target);
    const angle = Math.acos(Math.max(-1, Math.min(1, u.dot(target))));
    if (axis.lengthSq() < 1e-9) continue;
    axis.normalize();
    const innerIdx = OWNER_ORDER.indexOf(innerName);
    const outerIdx = OWNER_ORDER.indexOf(outerName);
    for (let i = 0; i < owner.length; i++) {
      if (owner[i] !== innerIdx && owner[i] !== outerIdx) continue;
      v.set(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]);
      const s = v.clone().sub(shoulder).dot(u);
      let k = Math.max(0, Math.min(1, (s - 0.05) / 0.30));
      k = k * k * (3 - 2 * k);
      if (k <= 0) continue;
      v.sub(shoulder).applyAxisAngle(axis, angle * k).add(shoulder);
      out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
    }
  }
  return out;
}

function skinAttributes(jointsB64: string, weightsB64: string) {
  const joints = decodeB64(jointsB64);
  const rawW = decodeB64(weightsB64);
  const weights = new Float32Array(rawW.length);
  for (let v = 0; v < rawW.length; v += 4) {
    const sum = rawW[v] + rawW[v + 1] + rawW[v + 2] + rawW[v + 3] || 255;
    for (let c = 0; c < 4; c++) weights[v + c] = rawW[v + c] / sum;
  }
  return { joints, weights };
}
function birdGeometry(key: string, verts: Float32Array, colors: Float32Array,
                      tris: Uint16Array, jointsB64: string,
                      weightsB64: string): any {
  let geo = geoCache.get(key);
  if (geo) return geo;
  const { joints, weights } = skinAttributes(jointsB64, weightsB64);
  geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(tris, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('normal',
    new THREE.BufferAttribute(smoothNormals(verts, tris), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.2);
  geo.userData.shared = true;
  geoCache.set(key, geo);
  return geo;
}
function srgbColors(raw: Uint8Array): Float32Array {
  const out = new Float32Array(raw.length);
  const c = new THREE.Color();
  for (let v = 0; v < raw.length / 3; v++) {
    c.setRGB(raw[v * 3] / 255, raw[v * 3 + 1] / 255, raw[v * 3 + 2] / 255,
             THREE.SRGBColorSpace);
    out[v * 3] = c.r; out[v * 3 + 1] = c.g; out[v * 3 + 2] = c.b;
  }
  return out;
}
const birdMaterials = new Map<string, any>();
function birdMaterial(cfg: GeneratedBirdConfig): any {
  let mat = birdMaterials.get(cfg.kind);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      vertexColors: true, flatShading: false,
      roughness: cfg.roughness, metalness: cfg.metalness,
      side: THREE.FrontSide,
    });
    birdMaterials.set(cfg.kind, mat);
  }
  return mat;
}

// Pombo AFK (debug): variante 'original' ou 'reparado'.
export function createAfkPigeon(variant: 'original' | 'reparado'): AfkModel {
  const cfg = PIGEON_CONFIG;
  const q = decodeI16(AFK_PIGEON_VERTS_B64);
  let verts = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) verts[i] = q[i] / 4000;
  if (variant === 'reparado')
    verts = reposeWings(verts, decodeB64(AFK_PIGEON_OWNER_B64), cfg);
  const geo = birdGeometry('pombo-afk-' + variant, verts,
    srgbColors(decodeB64(AFK_PIGEON_COLORS_B64)),
    decodeU16(AFK_PIGEON_INDEX_B64),
    variant === 'original' ? AFK_PIGEON_JOINTS_ORIG_B64
                           : AFK_PIGEON_JOINTS_REP_B64,
    variant === 'original' ? AFK_PIGEON_WEIGHTS_ORIG_B64
                           : AFK_PIGEON_WEIGHTS_REP_B64);
  const sp = speciesById('pombo');
  const scale = cfg.meshScale * sp.scale;
  const model = assemble(AFK_BIRD_BONES, geo, birdMaterial(cfg), 'bird',
    'Flap', scale, 0.914 * scale + 0.02,
    bones => addBirdEyes(bones, AFK_BIRD_BONES, AFK_PIGEON_EYES,
                         cfg.eyeR, cfg.eyeColor, birdMaterial(cfg)));
  model.mesh.frustumCulled = false;
  return model;
}

// Corvo/gaivota com o rig do pombo AFK transferido pra malha
// atual do jogo (debug): pesos reparados do pipeline.
export function createAfkTransferBird(speciesId: string): AfkModel {
  const cfg = GENERATED_CONFIGS[speciesId];
  const sp = speciesById(speciesId);
  const rawVerts = decodeVerts(cfg);
  const tris = unionTriangles(cfg);
  const owner = new Uint8Array(rawVerts.length / 3);
  const priority = ['legR', 'legL', 'tail', 'head', 'wingRInner',
    'wingLInner', 'wingROuter', 'wingLOuter'];
  for (const name of priority) {
    const raw = decodeB64(cfg.parts[name].indexB64);
    const idx = new Uint16Array(raw.buffer, raw.byteOffset,
                                raw.byteLength / 2);
    const oi = OWNER_ORDER.indexOf(name);
    for (const v of idx) owner[v] = oi;
  }
  const verts = reposeWings(rawVerts, owner, cfg);
  const geo = birdGeometry(speciesId + '-afk', verts,
    srgbColors(decodeB64(cfg.colorsB64)), tris,
    speciesId === 'corvo' ? AFK_CROW_JOINTS_B64 : AFK_GULL_JOINTS_B64,
    speciesId === 'corvo' ? AFK_CROW_WEIGHTS_B64 : AFK_GULL_WEIGHTS_B64);
  const scale = cfg.meshScale * sp.scale;
  let minY = Infinity;
  for (let i = 1; i < rawVerts.length; i += 3)
    minY = Math.min(minY, rawVerts[i]);
  const eyes = speciesId === 'corvo' ? AFK_CROW_EYES : AFK_GULL_EYES;
  const model = assemble(AFK_BIRD_BONES, geo, birdMaterial(cfg), 'bird',
    'Flap', scale, -minY * scale + 0.02,
    bones => addBirdEyes(bones, AFK_BIRD_BONES, eyes,
                         cfg.eyeR, cfg.eyeColor, birdMaterial(cfg)));
  model.mesh.frustumCulled = false;
  return model;
}

// ---------- pedestre AFK ----------
let pedBase: {
  pos: any; nor: any; skinIndex: any; skinWeight: any; index: any;
  cornerClass: Uint8Array;
} | null = null;
function pedBaseAttributes() {
  if (pedBase) return pedBase;
  const q = decodeI16(AFK_PED_VERTS_B64);
  const verts = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) verts[i] = q[i] / 4000;
  const tris = decodeU16(AFK_PED_INDEX_B64);
  const classes = decodeB64(AFK_PED_CLASS_B64);
  const normals = smoothNormals(verts, tris);
  const { joints, weights } = skinAttributes(AFK_PED_JOINTS_B64,
                                             AFK_PED_WEIGHTS_B64);
  // Cantos deduplicados por (vértice, classe): a pintura por
  // face vira cor por canto sem expandir os 30k cantos.
  const pos: number[] = [], nor: number[] = [], cornerClass: number[] = [];
  const sIdx: number[] = [], sW: number[] = [], index: number[] = [];
  const cornerMap = new Map<string, number>();
  for (let t = 0; t < tris.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = tris[t * 3 + k];
      const key = vi + '|' + classes[t];
      let ci = cornerMap.get(key);
      if (ci === undefined) {
        ci = pos.length / 3;
        cornerMap.set(key, ci);
        pos.push(verts[vi * 3], verts[vi * 3 + 1], verts[vi * 3 + 2]);
        nor.push(normals[vi * 3], normals[vi * 3 + 1], normals[vi * 3 + 2]);
        cornerClass.push(classes[t]);
        for (let c = 0; c < 4; c++) {
          sIdx.push(joints[vi * 4 + c]);
          sW.push(weights[vi * 4 + c]);
        }
      }
      index.push(ci);
    }
  }
  pedBase = {
    pos: new THREE.Float32BufferAttribute(pos, 3),
    nor: new THREE.Float32BufferAttribute(nor, 3),
    skinIndex: new THREE.BufferAttribute(new Uint8Array(sIdx), 4),
    skinWeight: new THREE.Float32BufferAttribute(sW, 4),
    index: new THREE.BufferAttribute(new Uint16Array(index), 1),
    cornerClass: new Uint8Array(cornerClass),
  };
  return pedBase;
}
let pedMaterialShared: any = null;

// ---------- pisada do pedestre (build 25) ----------
// Diagnóstico medido na malha skinada (calcanhar/ponta vs chão,
// 240 fases/clip): o retarget AFK assume perna de adulto, mas o
// modelo é chibi — a pelvis fica alta demais pra perna curta e o
// tornozelo compensa em flexão plantar. Resultado: no Walk a
// sola mais baixa flutuava até 5,1 cm (mediana 1,7 cm) e no
// Walk_Female o calcanhar esquerdo nunca descia abaixo de
// 6,1 cm — andando na ponta do pé. Baixar o modelo inteiro não
// resolve (a ponta afunda nas fases de contato).
// Correção em duas partes, igual no debug e no jogo:
// 1) dorsiflexão constante de 12° nos dois tornozelos
//    (foot_l/foot_r, eixo X local = eixo anatômico), que traz
//    o calcanhar pra baixo e levanta a ponta;
// 2) grounding por fase: curva de deslocamento vertical (m,
//    32 amostras/ciclo, suavizada) medida da sola mais baixa
//    já com a dorsiflexão, pra sola de apoio tocar o chão sem
//    flutuar nem afundar. No Jog a curva tem teto (-2 cm) pra
//    preservar a fase aérea e sobe até +4 cm no contato, onde
//    o clip afundava ~4,7 cm. Sitting_Idle fica sem grounding
//    (sentado sem cadeira, pés abaixo do chão de propósito).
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

export function createAfkPedestrian(
    overrides: Record<string, number>): AfkModel {
  const base = pedBaseAttributes();
  const key = 'ped-afk|' + Object.entries(overrides).sort()
    .map(([k, v]) => k + '=' + v).join(',');
  let geo = geoCache.get(key);
  if (!geo) {
    const palette = AFK_PED_PALETTE.map(p => overrides[p.name] ?? p.color);
    const col = new Float32Array(base.cornerClass.length * 3);
    const c = new THREE.Color();
    for (let i = 0; i < base.cornerClass.length; i++) {
      c.setHex(palette[base.cornerClass[i]] ?? 0xffffff);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo = new THREE.BufferGeometry();
    geo.setIndex(base.index);
    geo.setAttribute('position', base.pos);
    geo.setAttribute('normal', base.nor);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('skinIndex', base.skinIndex);
    geo.setAttribute('skinWeight', base.skinWeight);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1.7);
    geo.userData.shared = true;
    geoCache.set(key, geo);
  }
  if (!pedMaterialShared) pedMaterialShared = new THREE.MeshLambertMaterial({
    vertexColors: true, flatShading: false, side: THREE.DoubleSide,
  });
  // Escala/altura casadas com o pedestre do jogo (1,73 m). O
  // lift base compensa o afundamento bruto do clip; a pisada
  // fina (calcanhar/ponta no chão) é a correção da build 25
  // logo abaixo (dorsiflexão + grounding por fase).
  const s = 1.73 / 1.987 * 0.95;
  const yOffset = 0.998 * s + 0.105;
  const hair = overrides.hair ?? 0x3a2618;
  const model = assemble(AFK_PED_BONES, geo, pedMaterialShared, 'ped',
    'Walk', s, yOffset, bones => {
      const head = bones[AFK_PED_BONES.findIndex(b => b[0] === 'head')];
      const eyeParts: Part[] = [];
      for (const e of AFK_PED_EYES)
        eyeParts.push({ geo: new THREE.SphereGeometry(1, 10, 8),
          color: 0x2b2118, p: [0, 0, 0], s: [0.046, 0.064, 0.028] });
      AFK_PED_EYES.forEach((e, i) => {
        const eye = new THREE.Group();
        eye.position.set(e[0], e[1], e[2]);
        eye.quaternion.set(e[3], e[4], e[5], e[6]);
        const mesh = new THREE.Mesh(mergeParts([eyeParts[i]]),
                                    pedMaterialShared);
        mesh.name = 'olhos';
        eye.add(mesh);
        head.add(eye);
      });
      AFK_PED_BROWS.forEach(e => {
        const brow = new THREE.Group();
        brow.position.set(e[0], e[1], e[2]);
        brow.quaternion.set(e[3], e[4], e[5], e[6]);
        const mesh = new THREE.Mesh(mergeParts([{
          geo: new THREE.BoxGeometry(1, 1, 1), color: hair,
          s: [0.109, 0.018, 0.021],
        }]), pedMaterialShared);
        mesh.name = 'olhos';
        brow.add(mesh);
        head.add(brow);
      });
    });
  model.mesh.receiveShadow = true;
  // Pisada (build 25): dorsiflexão nos tornozelos + grounding
  // por fase, com blend da curva no crossfade entre clips.
  // O shift é em metros de mundo; o osso root vive dentro do
  // wrapper escalado, então divide pela escala.
  const footL = model.bones[AFK_PED_BONES.findIndex(b => b[0] === 'foot_l')];
  const footR = model.bones[AFK_PED_BONES.findIndex(b => b[0] === 'foot_r')];
  const dorsiflex = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    PED_FOOT_DORSIFLEX_DEG * Math.PI / 180);
  model.player.postPose = info => {
    footL.quaternion.multiply(dorsiflex);
    footR.quaternion.multiply(dorsiflex);
    let shift = pedestrianGroundShift(
      info.clip, info.duration > 0 ? info.time / info.duration : 0);
    if (info.prevClip && info.blend < 1) {
      const prev = pedestrianGroundShift(info.prevClip,
        info.prevDuration > 0 ? info.prevTime / info.prevDuration : 0);
      shift = prev * (1 - info.blend) + shift * info.blend;
    }
    model.bones[0].position.y += shift / s;
  };
  model.player.seek(0); // reaplica a pose já com a correção
  return model;
}
