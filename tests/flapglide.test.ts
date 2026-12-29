// Build 16: botão manda na asa (segurar = bater sempre; ciclo
// automático sem botão é só animação), suavidade do voo, susto
// ponta a ponta, bonk e alinhamento cabeça/pescoço na malha.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { speciesById, SPECIES } from '../src/birds/species';
import { newFlight, stepFlight, lerpAngle } from '../src/birds/flight';
import {
  createFlapGlide, stepFlapGlide, wingFlapAngles,
  createStartleState, startleReady, detectStartleThreat,
  triggerStartle, stepStartle,
  createBonkState, triggerBonk, stepBonk, WallBox,
} from '../src/birds/animation';
import { PIGEON_CONFIG } from '../src/birds/pigeonModel';
import { CROW_CONFIG, GULL_CONFIG } from '../src/birds/generatedModel';

const cruiseCtx = (sp: any, over: any = {}) => ({
  wantFlap: true, climbing: false, diving: false, forced: false,
  speed: sp.cruise, cruise: sp.cruise, minSpeed: sp.minSpeed,
  energy: 100, ...over,
});

describe('botão manda na asa (build 16)', () => {
  test('segurar o botão em cruzeiro bate SEMPRE, sem planeio forçado (3 espécies)', () => {
    for (const sp of SPECIES) {
      const st = createFlapGlide(42);
      for (let i = 0; i < 60 * 12; i++) {
        const r = stepFlapGlide(st, sp, cruiseCtx(sp), 1 / 60);
        expect(r.phase, sp.id).toBe('burst'); // nunca interrompe pra planar
        if (i > 60) {
          expect(r.envelope, sp.id).toBeGreaterThan(0.95);
          expect(r.physicsEnvelope, sp.id).toBeGreaterThan(0.95);
        }
      }
    }
  });

  test('botão segurado bate em qualquer atitude: subindo, mergulhando, devagar', () => {
    const sp = speciesById('pombo');
    for (const over of [{ climbing: true }, { diving: true, speed: 32 },
                        { speed: sp.minSpeed * 0.8 }, { speed: 30 }]) {
      const st = createFlapGlide(3);
      for (let i = 0; i < 60 * 4; i++) {
        const r = stepFlapGlide(st, sp, cruiseCtx(sp, over), 1 / 60);
        expect(r.phase).toBe('burst');
        if (i > 60) expect(r.physicsEnvelope).toBeGreaterThan(0.95);
      }
    }
  });

  test('sem botão, o ciclo bater/planar é só animação: física plana sempre', () => {
    for (const sp of SPECIES) {
      const st = createFlapGlide(7);
      const phases = new Set<string>();
      let burstTime = 0, glideTime = 0;
      for (let i = 0; i < 60 * 30; i++) {
        const r = stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60);
        phases.add(r.phase);
        expect(r.physicsEnvelope, sp.id).toBe(0); // animação não comanda física
        if (r.phase === 'burst') burstTime += 1 / 60; else glideTime += 1 / 60;
      }
      expect(phases.size, sp.id).toBe(2); // alterna: parece vivo sozinho
      expect(burstTime, sp.id).toBeGreaterThan(3);
      expect(glideTime, sp.id).toBeGreaterThan(5);
    }
  });

  test('gaivota plana mais que o pombo no ciclo automático; pombo bate mais rápido', () => {
    const glideShare = (id: string) => {
      const sp = speciesById(id);
      const st = createFlapGlide(7);
      let glide = 0;
      for (let i = 0; i < 60 * 40; i++)
        if (stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60).phase === 'glide') glide++;
      return glide / (60 * 40);
    };
    expect(glideShare('gaivota')).toBeGreaterThan(glideShare('pombo') + 0.08);
    expect(speciesById('pombo').flapHz).toBeGreaterThan(speciesById('corvo').flapHz);
    expect(speciesById('corvo').flapHz).toBeGreaterThan(speciesById('gaivota').flapHz);
  });

  test('soltar plana na hora; apertar no meio do planeio retoma já', () => {
    const sp = speciesById('pombo');
    const st = createFlapGlide(5);
    for (let i = 0; i < 60 * 3; i++) stepFlapGlide(st, sp, cruiseCtx(sp), 1 / 60);
    expect(st.envelope).toBeGreaterThan(0.95);
    // Soltou: física zera no mesmo passo e o visual entra em planeio.
    let r = stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60);
    expect(r.physicsEnvelope).toBe(0);
    expect(r.phase).toBe('glide');
    for (let i = 0; i < 30; i++)
      r = stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60);
    expect(r.envelope).toBeLessThan(0.15);
    // Espera estar em planeio automático e aperta no meio dele.
    for (let i = 0; i < 60 * 6 && st.phase !== 'glide'; i++)
      stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60);
    expect(st.phase).toBe('glide');
    r = stepFlapGlide(st, sp, cruiseCtx(sp), 1 / 60);
    expect(r.phase).toBe('burst');
    expect(r.justStartedBurst).toBe(true);
    for (let i = 0; i < 24; i++) // 0,4 s
      r = stepFlapGlide(st, sp, cruiseCtx(sp), 1 / 60);
    expect(r.physicsEnvelope).toBeGreaterThan(0.9);
  });

  test('forçado (decolagem/flare/susto) entra em rajada já, com física', () => {
    const sp = speciesById('pombo');
    const st = createFlapGlide(5);
    for (let i = 0; i < 60 * 6 && st.phase !== 'glide'; i++)
      stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60);
    expect(st.phase).toBe('glide');
    const r = stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false, forced: true }), 1 / 60);
    expect(r.phase).toBe('burst');
    expect(r.justStartedBurst).toBe(true);
    let last = r;
    for (let i = 0; i < 40; i++)
      last = stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false, forced: true }), 1 / 60);
    expect(last.physicsEnvelope).toBeGreaterThan(0.9);
  });

  test('sem energia o botão continua batendo (visual cheio, força reduzida)', () => {
    const sp = speciesById('pombo');
    const st = createFlapGlide(9);
    let r: any;
    for (let i = 0; i < 60 * 3; i++)
      r = stepFlapGlide(st, sp, cruiseCtx(sp, { energy: 0 }), 1 / 60);
    expect(r.phase).toBe('burst');
    expect(r.envelope).toBeGreaterThan(0.95);       // bate sempre
    expect(r.physicsEnvelope).toBeGreaterThan(0.35); // cansado, não parado
    expect(r.physicsEnvelope).toBeLessThan(0.6);
  });

  test('integração (build 48): segurar em nível acelera sem subir; bico pra cima sobe; soltar plana', () => {
    const sp = speciesById('pombo');
    const s = newFlight(0, 60, 0, 0); s.speed = sp.cruise;
    const cycle = createFlapGlide(11);
    const fly = (pitch: number, wantFlap: boolean, secs: number) => {
      for (let i = 0; i < 60 * secs; i++) {
        const r = stepFlapGlide(cycle, sp,
          cruiseCtx(sp, { wantFlap, speed: s.speed }), 1 / 60);
        stepFlight(s, { turn: 0, pitch, flap: r.physicsEnvelope, dive: false }, sp, 1 / 60, 100);
      }
    };
    fly(0, true, 8);
    expect(Math.abs(s.y - 60)).toBeLessThan(2.5); // asa em nível não sobe junto
    expect(s.speed).toBeGreaterThan(sp.cruise + 5); // só empurra pra frente
    expect(s.speed).toBeLessThanOrEqual(sp.maxSpeed);
    const yLevel = s.y;
    fly(0.55, true, 6); // bico pra cima batendo: sobe
    expect(s.y).toBeGreaterThan(yLevel + 12);
    const yRelease = s.y;
    fly(0, false, 12); // soltou: plana, troca velocidade por altura e desce devagar
    expect(s.y).toBeLessThan(yRelease - 3);
    expect(s.y).toBeGreaterThan(yRelease - 16);
    expect(s.speed).toBeGreaterThan(sp.minSpeed);
  });
});

describe('suavidade do voo (anti-flicker)', () => {
  test('ângulo da asa nunca salta entre frames (30/60/120 fps)', () => {
    const sp = speciesById('pombo');
    for (const fps of [30, 60, 120]) {
      const dt = 1 / fps;
      const cycle = createFlapGlide(9);
      let phase = 0, prevInner = 0, prevEnv = 1, maxJump = 0, maxEnvJump = 0;
      for (let i = 0; i < fps * 20; i++) {
        // Alterna segurar/soltar pra forçar transições rajada<->planeio.
        const want = Math.floor(i / (fps * 2.5)) % 2 === 0;
        const r = stepFlapGlide(cycle, sp, cruiseCtx(sp, { wantFlap: want }), dt);
        phase += dt * Math.PI * 2 * sp.flapHz;
        const { inner } = wingFlapAngles(phase, r.envelope);
        if (i > 0) {
          maxJump = Math.max(maxJump, Math.abs(inner - prevInner));
          maxEnvJump = Math.max(maxEnvJump, Math.abs(r.envelope - prevEnv));
        }
        prevInner = inner; prevEnv = r.envelope;
      }
      // Limiar por segundo: a asa pode varrer rápido batendo, mas
      // sem descontinuidade (salto seria > 1 rad num frame só).
      expect(maxJump / dt, `${fps}fps`).toBeLessThan(34);
      expect(maxEnvJump, `${fps}fps`).toBeLessThan(0.32); // ataque rápido do botão
    }
  });

  test('planeio assenta no V leve, sem tremida residual', () => {
    let phase = 0;
    const angles: number[] = [];
    for (let i = 0; i < 180; i++) {
      phase += (1 / 60) * Math.PI * 2 * 5.4;
      angles.push(wingFlapAngles(phase, 0).inner);
    }
    const spread = Math.max(...angles) - Math.min(...angles);
    expect(spread).toBeLessThan(0.001);
    expect(angles[0]).toBeCloseTo(0.16, 3); // V leve
  });

  test('interpolação angular pelo menor caminho (render 90/120 Hz)', () => {
    expect(lerpAngle(3.1, -3.1, 0.5)).toBeCloseTo(Math.PI, 2);
    expect(lerpAngle(0, 1, 0.25)).toBeCloseTo(0.25, 6);
    expect(lerpAngle(1, 1, 0.7)).toBeCloseTo(1, 6);
  });
});

describe('susto e bonk (build 15)', () => {
  const wall: WallBox = { minX: -12, maxX: 12, minZ: 30, maxZ: 54, h: 34 };

  test('ponta a ponta: cruzeiro de frente dispara susto e recua antes da parede', () => {
    const sp = speciesById('pombo');
    const s = newFlight(0, 14, 0, 0); s.speed = sp.cruise; // 16 m/s
    const st = createStartleState();
    let triggeredAt = -1, peakFactor = 0, minDistToWall = Infinity, speedAtTrigger = 0;
    for (let i = 0; i < 60 * 4; i++) {
      const dt = 1 / 60;
      const step = stepStartle(st, dt);
      peakFactor = Math.max(peakFactor, step.factor);
      if (triggeredAt < 0 && startleReady(st)) {
        const threat = detectStartleThreat(s, [wall], 'flying');
        if (threat) { triggerStartle(st, threat, s); triggeredAt = i / 60; speedAtTrigger = s.speed; }
      }
      stepFlight(s, { turn: 0, pitch: 0, flap: 1, dive: false }, sp, dt, 100);
      if (st.active > 0) { s.x += st.recoilX * dt; s.z += st.recoilZ * dt; }
      minDistToWall = Math.min(minDistToWall, wall.minZ - s.z);
      if (triggeredAt > 0 && i / 60 > triggeredAt + 1.2) break;
    }
    expect(triggeredAt).toBeGreaterThan(0);     // disparou
    expect(minDistToWall).toBeGreaterThan(1.5); // nunca encostou
    expect(peakFactor).toBeGreaterThan(0.8);    // reação legível
    expect(speedAtTrigger).toBeLessThan(sp.cruise * 0.65); // freiou forte
  });

  test('bonk: impacto de frente sem susto prévio reage proporcional e recupera', () => {
    const s = newFlight(0, 14, 28.5, 0); s.speed = 19;
    const bonk = createBonkState();
    // Normal da parede apontando pro pássaro (-Z), impacto 19 m/s.
    const strength = triggerBonk(bonk, 19, 0, -1, s);
    expect(triggerBonk(bonk, 19, 0, -1, s)).toBe(0); // cooldown: não repete deslizando
    expect(strength).toBeGreaterThan(0.7);
    expect(s.speed).toBeLessThan(19 * 0.55); // perda grande de velocidade
    expect(s.pitch).toBeGreaterThan(0.25);   // empinou no baque
    expect(bonk.recoilZ).toBeLessThan(-8);   // recuo pra longe da parede
    let peak = 0, controlEarly = 1, controlLate = 0;
    for (let i = 0; i < 60; i++) {
      const step = stepBonk(bonk, 1 / 60);
      peak = Math.max(peak, step.factor);
      if (i === 3) controlEarly = step.controlScale;
      controlLate = step.controlScale;
    }
    expect(peak).toBeGreaterThan(0.6);       // cabeça recua/amassa (pose)
    expect(controlEarly).toBeLessThan(0.6);  // breve perda de controle
    expect(controlLate).toBe(1);             // recuperou
    // Raspão leve não vira bonk.
    expect(triggerBonk(createBonkState(), 4, 0, -1, s)).toBe(0);
  });

  test('bonk sem teleporte: posição anda contínua durante o recuo', () => {
    const sp = speciesById('pombo');
    const s = newFlight(0, 14, 29.4, 0); s.speed = 20;
    const bonk = createBonkState();
    triggerBonk(bonk, 20, 0, -1, s);
    let prev = { x: s.x, z: s.z }, maxStep = 0, minZ = s.z;
    for (let i = 0; i < 48; i++) {
      const dt = 1 / 60;
      stepBonk(bonk, dt);
      stepFlight(s, { turn: 0, pitch: 0.2, flap: 1, dive: false }, sp, dt, 100);
      if (bonk.active > 0) { s.x += bonk.recoilX * dt; s.z += bonk.recoilZ * dt; }
      maxStep = Math.max(maxStep, Math.hypot(s.x - prev.x, s.z - prev.z));
      prev = { x: s.x, z: s.z };
      minZ = Math.min(minZ, s.z);
    }
    expect(maxStep).toBeLessThan(0.6); // < 36 m/s num frame: contínuo
    expect(minZ).toBeLessThan(29.4 - 1); // recuou pra longe da parede
  });
});

describe('cabeça/pescoço alinhados (medido na malha GLB)', () => {
  // Ponta do bico = vértice do osso head mais distante do centro
  // da cabeça no plano xz; depois de endireitar+recentrar, tem que
  // cair no eixo do corpo (x≈0) — era o "pescoço torto" do aparelho.
  // Build 30: a malha vem do GLB decimado (float, skin por vértice).
  const configs = [
    // Build 81: cabeça redonda do pombo procedural, centrada em
    // (0, 0.46, 0.33) — o bico continua sendo o vértice mais distante.
    { name: 'pombo', cfg: PIGEON_CONFIG, center: [0, 0.46, 0.33] },
    { name: 'corvo', cfg: CROW_CONFIG, center: [-0.13, 0.46, 0.50] },
    { name: 'gaivota', cfg: GULL_CONFIG, center: [-0.11, 0.42, 0.48] },
  ];
  function glbHeadVerts(name: string): number[][] {
    const buf = readFileSync(`assets/${name}.glb`);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
    const binOff = 20 + jsonLen + 8;
    const headJoint = gltf.skins[0].joints.findIndex(
      (j: number) => gltf.nodes[j].name === 'head');
    const prim = gltf.meshes[0].primitives[0];
    const read = (accIdx: number, itemSize: number, Type: any) => {
      const acc = gltf.accessors[accIdx];
      const view = gltf.bufferViews[acc.bufferView];
      const off = binOff + (view.byteOffset || 0) + (acc.byteOffset || 0);
      return new Type(buf.buffer, buf.byteOffset + off,
        acc.count * itemSize);
    };
    const pos = read(prim.attributes.POSITION, 3, Float32Array);
    const joints = read(prim.attributes.JOINTS_0, 4, Uint8Array);
    const weights = read(prim.attributes.WEIGHTS_0, 4, Uint8Array); // normalizado
    const out: number[][] = [];
    for (let i = 0; i < pos.length / 3; i++) {
      let headW = 0;
      for (let k = 0; k < 4; k++)
        if (joints[i * 4 + k] === headJoint) headW += weights[i * 4 + k] / 255;
      if (headW > 0.9) out.push([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    }
    return out;
  }
  for (const { name, cfg, center } of configs) {
    test(`${name}: bico centrado no eixo depois de endireitar`, () => {
      let tip = [0, 0, 0], best = -1;
      for (const [x, y, z] of glbHeadVerts(name)) {
        const d = Math.hypot(x - center[0], z - center[2]);
        if (d > best && y > center[1] - 0.25 && x < 0.1) { best = d; tip = [x, y, z]; }
      }
      expect(best, name).toBeGreaterThan(0.1);
      const [px, , pz] = cfg.headPivot;
      const lx = tip[0] - px, lz = tip[2] - pz;
      const yaw = cfg.headStraighten;
      const placedX = cfg.headBaseX + lx * Math.cos(yaw) + lz * Math.sin(yaw);
      const placedZ = -lx * Math.sin(yaw) + lz * Math.cos(yaw);
      expect(Math.abs(placedX), name).toBeLessThan(0.05);
      expect(placedZ, name).toBeGreaterThan(0.2); // bico pra frente
    });
  }
});
