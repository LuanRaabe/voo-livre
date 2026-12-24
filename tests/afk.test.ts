// Build 23: rigs/clips do afk.ai (pombo + pedestre nos modelos
// originais). Aqui a integridade dos dados embutidos e do player
// (sem THREE: ossos falsos); o visual é conferido no probe.
import { describe, expect, test } from 'bun:test';
import { DEBUG_MODELS } from '../src/debug/catalog';
import {
  AFK_BIRD_BONES, AFK_BIRD_CLIPS, AFK_BIRD_CLIP_TIMES_B64,
  AFK_PED_BONES, AFK_PED_CLIPS, AFK_PED_CLIP_TIMES_B64,
  AFK_PIGEON_JOINTS_ORIG_B64, AFK_PIGEON_WEIGHTS_ORIG_B64,
  AFK_PIGEON_JOINTS_REP_B64, AFK_PIGEON_WEIGHTS_REP_B64,
  AFK_PIGEON_VERTS, AFK_PED_JOINTS_B64, AFK_PED_WEIGHTS_B64,
  AFK_PED_VERTS, AFK_CROW_VERTS, AFK_GULL_VERTS,
  type AfkBone, type AfkClipMeta,
} from '../src/afk/afkData';
import {
  createAfkPlayer, pedestrianGroundShift, PED_FOOT_DORSIFLEX_DEG,
} from '../src/afk/afkModel';
import {
  CROW_CONFIG, GULL_CONFIG, decodeVerts,
} from '../src/birds/generatedModel';
import { PEDESTRIAN_VARIANTS } from '../src/gameplay/pedestrians';

const decode = (b64: string) => {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const decodeU16 = (b64: string) => {
  const raw = decode(b64);
  return new Uint16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
};

function checkSkeleton(bones: AfkBone[]) {
  bones.forEach((b, i) => {
    expect(b[1], b[0]).toBeLessThan(i); // pai antes do filho
    const q = Math.hypot(b[5], b[6], b[7], b[8]);
    expect(Math.abs(q - 1), b[0]).toBeLessThan(0.01);
    for (const v of b.slice(2)) expect(Number.isFinite(v as number)).toBe(true);
  });
}
function checkClips(clips: AfkClipMeta[], timesB64: string, nb: number) {
  const times = decodeU16(timesB64);
  for (const clip of clips) {
    expect(clip.duration, clip.name).toBeGreaterThan(0);
    expect(clip.rot.length, clip.name).toBeGreaterThan(0);
    for (const [bone, tStart, , count] of clip.rot) {
      expect(bone, clip.name).toBeGreaterThanOrEqual(0);
      expect(bone, clip.name).toBeLessThan(nb);
      expect(count, clip.name).toBeGreaterThan(0);
      for (let k = 1; k < count; k++)
        expect(times[tStart + k], clip.name)
          .toBeGreaterThanOrEqual(times[tStart + k - 1]);
      expect(times[tStart + count - 1] / 1000, clip.name)
        .toBeLessThanOrEqual(clip.duration + 0.01);
    }
    if (clip.trans) {
      expect(clip.trans[0]).toBeGreaterThanOrEqual(0);
      expect(clip.trans[0]).toBeLessThan(nb);
    }
  }
}
function wingMass(jointsB64: string, weightsB64: string): number {
  const joints = decode(jointsB64), weights = decode(weightsB64);
  const wing = new Set(AFK_BIRD_BONES
    .map((b, i) => b[0].startsWith('wing') ? i : -1).filter(i => i >= 0));
  let mass = 0;
  for (let v = 0; v < joints.length; v++)
    if (wing.has(joints[v])) mass += weights[v] / 255;
  return mass;
}

describe('AFK no catálogo do debug (build 23)', () => {
  test('quatro entradas AFK ao lado das nossas', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    for (const id of ['pombo-afk', 'corvo-afk', 'gaivota-afk',
                      'pedestre-afk', 'ave-pombo', 'pedestre'])
      expect(ids).toContain(id);
    const pombo = DEBUG_MODELS.find(m => m.id === 'pombo-afk')!;
    expect(pombo.animations.length).toBe(19);
    expect(pombo.variants.map(v => v.id)).toEqual(['reparado', 'original']);
    for (const id of ['corvo-afk', 'gaivota-afk'])
      expect(DEBUG_MODELS.find(m => m.id === id)!.animations.length).toBe(19);
    const ped = DEBUG_MODELS.find(m => m.id === 'pedestre-afk')!;
    expect(ped.animations.map(a => a.id)).toEqual(
      ['Walk', 'Walk_Female', 'Jog', 'Idle_A', 'Idle_Subtle',
       'Idle_TalkingPhone', 'Sitting_Idle', 'Rest Pose']);
    expect(ped.variants.length).toBe(PEDESTRIAN_VARIANTS.length);
  });
});

describe('dados AFK embutidos', () => {
  test('esqueletos e clips íntegros', () => {
    expect(AFK_BIRD_BONES.length).toBe(55);
    expect(AFK_PED_BONES.length).toBe(66);
    checkSkeleton(AFK_BIRD_BONES);
    checkSkeleton(AFK_PED_BONES);
    expect(AFK_BIRD_CLIPS.length).toBe(19);
    expect(AFK_PED_CLIPS.length).toBe(8);
    checkClips(AFK_BIRD_CLIPS, AFK_BIRD_CLIP_TIMES_B64, 55);
    checkClips(AFK_PED_CLIPS, AFK_PED_CLIP_TIMES_B64, 66);
  });

  test('pesos: asa zerada como veio, reparada com massa', () => {
    // O defeito do AFK, documentado: nenhum peso nos ossos de asa.
    expect(wingMass(AFK_PIGEON_JOINTS_ORIG_B64,
                    AFK_PIGEON_WEIGHTS_ORIG_B64)).toBe(0);
    expect(wingMass(AFK_PIGEON_JOINTS_REP_B64,
                    AFK_PIGEON_WEIGHTS_REP_B64)).toBeGreaterThan(500);
    for (const [j, w, verts, nb] of [
      [AFK_PIGEON_JOINTS_REP_B64, AFK_PIGEON_WEIGHTS_REP_B64,
       AFK_PIGEON_VERTS, 55],
      [AFK_PED_JOINTS_B64, AFK_PED_WEIGHTS_B64, AFK_PED_VERTS, 66],
    ] as const) {
      const joints = decode(j), weights = decode(w);
      expect(joints.length).toBe(verts * 4);
      for (let v = 0; v < verts; v++) {
        let sum = 0;
        for (let c = 0; c < 4; c++) {
          expect(joints[v * 4 + c]).toBeLessThan(nb);
          sum += weights[v * 4 + c];
        }
        expect(Math.abs(sum - 255)).toBeLessThanOrEqual(2);
      }
    }
  });

  test('transferência casa com a malha atual do jogo', () => {
    expect(AFK_CROW_VERTS).toBe(decodeVerts(CROW_CONFIG).length / 3);
    expect(AFK_GULL_VERTS).toBe(decodeVerts(GULL_CONFIG).length / 3);
  });
});

describe('player de clips AFK', () => {
  const fakeBones = (table: AfkBone[]) => table.map(() => ({
    quaternion: { v: [0, 0, 0, 1],
      set(x: number, y: number, z: number, w: number) {
        this.v = [x, y, z, w];
      } },
    position: { v: [0, 0, 0],
      set(x: number, y: number, z: number) { this.v = [x, y, z]; } },
  }));

  test('todos os clips amostram pose finita e normalizada', () => {
    for (const [kind, table, clips] of [
      ['bird', AFK_BIRD_BONES, AFK_BIRD_CLIPS],
      ['ped', AFK_PED_BONES, AFK_PED_CLIPS],
    ] as const) {
      const bones = fakeBones(table);
      const player = createAfkPlayer(kind, bones, clips[0].name);
      for (const clip of clips) {
        player.setClip(clip.name, 0);
        const steps = Math.ceil(clip.duration * 60) + 30;
        for (let i = 0; i < steps; i++) player.update(1 / 60);
        for (const b of bones) {
          for (const v of [...b.quaternion.v, ...b.position.v])
            expect(Number.isFinite(v), `${kind}/${clip.name}`).toBe(true);
          expect(Math.abs(Math.hypot(...b.quaternion.v) - 1),
                 `${kind}/${clip.name}`).toBeLessThan(0.01);
        }
      }
      // Crossfade entre clips também fica finito.
      player.setClip(clips[1].name, 0.22);
      for (let i = 0; i < 60; i++) player.update(1 / 60);
      for (const b of bones)
        for (const v of b.quaternion.v) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('pisada do pedestre (build 25)', () => {
  // Curvas medidas da sola skinada: sem grounding a sola de
  // apoio flutuava até 5-6 cm no meio do passo (ponta do pé).
  const shifts = (clip: string) =>
    Array.from({ length: 64 }, (_, i) => pedestrianGroundShift(clip, i / 64));

  test('dorsiflexão de tornozelo aplicada', () => {
    expect(PED_FOOT_DORSIFLEX_DEG).toBe(-12);
  });

  test('Walk/Walk_Female: grounding baixa o corpo no meio do passo', () => {
    for (const clip of ['Walk', 'Walk_Female']) {
      const s = shifts(clip);
      expect(Math.min(...s), clip).toBeLessThan(-0.04);
      expect(Math.max(...s), clip).toBeLessThanOrEqual(0.01);
      expect(Math.min(...s), clip).toBeGreaterThanOrEqual(-0.065);
    }
  });

  test('Jog: sobe no contato (clip afundava) e preserva o voo', () => {
    const s = shifts('Jog');
    expect(Math.max(...s)).toBeGreaterThan(0.03);
    expect(Math.min(...s)).toBeGreaterThanOrEqual(-0.021);
  });

  test('idle/rest assentam; sitting sem grounding; curva contínua', () => {
    for (const clip of ['Idle_A', 'Idle_Subtle', 'Idle_TalkingPhone', 'Rest Pose']) {
      const s = shifts(clip);
      expect(Math.max(...s), clip).toBeLessThan(0);
      expect(Math.min(...s), clip).toBeGreaterThan(-0.04);
    }
    expect(pedestrianGroundShift('Sitting_Idle', 0.5)).toBe(0);
    for (const clip of ['Walk', 'Walk_Female', 'Jog']) {
      const s = shifts(clip);
      for (let i = 0; i < s.length; i++)
        expect(Math.abs(s[(i + 1) % s.length] - s[i]), clip)
          .toBeLessThan(0.02);
    }
  });
});
