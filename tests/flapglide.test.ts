// Build 15: ciclo bater/planar, suavidade do voo (anti-flicker),
// susto ponta a ponta em cruzeiro, bonk de impacto e alinhamento
// cabeça/pescoço medido na malha.
import { describe, expect, test } from 'bun:test';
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

describe('ciclo bater/planar (flap-and-glide)', () => {
  test('em cruzeiro segurando Espaço, rajada e planeio alternam nas 3 espécies', () => {
    for (const sp of SPECIES) {
      const st = createFlapGlide(42);
      const phases = new Set<string>();
      let bursts = 0, glides = 0, prev = st.phase;
      let burstTime = 0, glideTime = 0;
      for (let i = 0; i < 60 * 30; i++) {
        const r = stepFlapGlide(st, sp, cruiseCtx(sp), 1 / 60);
        phases.add(r.phase);
        if (r.phase !== prev) {
          if (r.phase === 'burst') bursts++; else glides++;
          prev = r.phase;
        }
        if (r.phase === 'burst') burstTime += 1 / 60; else glideTime += 1 / 60;
        expect(r.envelope).toBeGreaterThanOrEqual(0);
        expect(r.envelope).toBeLessThanOrEqual(1);
      }
      expect(phases.size, sp.id).toBe(2);
      expect(bursts, sp.id).toBeGreaterThan(4);
      expect(glides, sp.id).toBeGreaterThan(4);
      // Nenhuma fase domina tudo: é alternância de verdade.
      expect(burstTime, sp.id).toBeGreaterThan(6);
      expect(glideTime, sp.id).toBeGreaterThan(6);
    }
  });

  test('gaivota plana mais que o pombo; pombo bate mais rápido', () => {
    const glideShare = (id: string) => {
      const sp = speciesById(id);
      const st = createFlapGlide(7);
      let glide = 0;
      for (let i = 0; i < 60 * 40; i++)
        if (stepFlapGlide(st, sp, cruiseCtx(sp), 1 / 60).phase === 'glide') glide++;
      return glide / (60 * 40);
    };
    expect(glideShare('gaivota')).toBeGreaterThan(glideShare('pombo') + 0.08);
    expect(speciesById('pombo').flapHz).toBeGreaterThan(speciesById('corvo').flapHz);
    expect(speciesById('corvo').flapHz).toBeGreaterThan(speciesById('gaivota').flapHz);
  });

  test('subida exige batida contínua; soltar ou mergulhar plana', () => {
    const sp = speciesById('pombo');
    const climbing = createFlapGlide(3);
    for (let i = 0; i < 60 * 6; i++) {
      const r = stepFlapGlide(climbing, sp, cruiseCtx(sp, { climbing: true }), 1 / 60);
      if (i > 60) expect(r.envelope).toBeGreaterThan(0.9);
    }
    const released = createFlapGlide(3);
    for (let i = 0; i < 60 * 3; i++)
      stepFlapGlide(released, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60);
    expect(released.envelope).toBeLessThan(0.05);
    const diving = createFlapGlide(3);
    for (let i = 0; i < 60 * 3; i++)
      stepFlapGlide(diving, sp, cruiseCtx(sp, { diving: true, speed: 30 }), 1 / 60);
    expect(diving.envelope).toBeLessThan(0.05);
  });

  test('forçado (decolagem/flare/susto) entra em rajada já; stall resgata', () => {
    const sp = speciesById('pombo');
    const st = createFlapGlide(5);
    for (let i = 0; i < 120; i++)
      stepFlapGlide(st, sp, cruiseCtx(sp, { wantFlap: false }), 1 / 60);
    expect(st.envelope).toBeLessThan(0.05);
    let r = stepFlapGlide(st, sp, cruiseCtx(sp, { forced: true }), 1 / 60);
    expect(r.phase).toBe('burst');
    expect(r.justStartedBurst).toBe(true);
    for (let i = 0; i < 40; i++)
      r = stepFlapGlide(st, sp, cruiseCtx(sp, { forced: true }), 1 / 60);
    expect(r.envelope).toBeGreaterThan(0.9);
    // Sem Espaço mas devagar demais: bate pra não cair.
    const stall = createFlapGlide(5);
    for (let i = 0; i < 60 * 4; i++)
      stepFlapGlide(stall, sp, cruiseCtx(sp, { wantFlap: false, speed: sp.minSpeed * 0.9 }), 1 / 60);
    expect(stall.phase).toBe('burst');
  });

  test('bounding flight: segurando Espaço sobe na rajada, desce no planeio, sem despencar', () => {
    const sp = speciesById('pombo');
    const s = newFlight(0, 60, 0, 0); s.speed = sp.cruise;
    const cycle = createFlapGlide(11);
    let vySignChanges = 0, prevSign = 0, minY = s.y, maxY = s.y;
    for (let i = 0; i < 60 * 24; i++) {
      const r = stepFlapGlide(cycle, sp, cruiseCtx(sp, { speed: s.speed }), 1 / 60);
      stepFlight(s, { turn: 0, pitch: 0, flap: r.envelope, dive: false }, sp, 1 / 60, 100);
      const sign = Math.sign(s.vy);
      if (prevSign !== 0 && sign !== 0 && sign !== prevSign) vySignChanges++;
      if (sign !== 0) prevSign = sign;
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
    expect(vySignChanges).toBeGreaterThan(6); // sobe-e-desce do ciclo
    expect(s.y).toBeGreaterThan(52);          // não despenca em cruzeiro
    expect(maxY - minY).toBeGreaterThan(1.5); // ondulação visível
    expect(s.speed).toBeGreaterThan(sp.minSpeed);
    expect(s.speed).toBeLessThanOrEqual(sp.maxSpeed);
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
      expect(maxEnvJump, `${fps}fps`).toBeLessThan(0.22);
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

describe('cabeça/pescoço alinhados (medido na malha)', () => {
  // Ponta do bico = vértice da cabeça mais distante do centro dela
  // no plano xz; depois de endireitar+recentrar, tem que cair no
  // eixo do corpo (x≈0) — era o "pescoço torto" do aparelho.
  const configs = [
    { name: 'pombo', cfg: PIGEON_CONFIG, center: [-0.065, 0.43, 0.43] },
    { name: 'corvo', cfg: CROW_CONFIG, center: [-0.13, 0.46, 0.50] },
    { name: 'gaivota', cfg: GULL_CONFIG, center: [-0.11, 0.42, 0.48] },
  ];
  for (const { name, cfg, center } of configs) {
    test(`${name}: bico centrado no eixo depois de endireitar`, () => {
      const raw = Buffer.from(cfg.vertsB64, 'base64');
      const q = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength / 2);
      const idxRaw = Buffer.from(cfg.parts.head.indexB64, 'base64');
      const idx = new Uint16Array(idxRaw.buffer, idxRaw.byteOffset, idxRaw.byteLength / 2);
      let tip = [0, 0, 0], best = -1;
      for (const i of new Set(idx)) {
        const x = q[i * 3] / cfg.vertScale, y = q[i * 3 + 1] / cfg.vertScale,
          z = q[i * 3 + 2] / cfg.vertScale;
        const d = Math.hypot(x - center[0], z - center[2]);
        if (d > best && y > center[1] - 0.25) { best = d; tip = [x, y, z]; }
      }
      const [px, , pz] = cfg.headPivot;
      const lx = tip[0] - px, lz = tip[2] - pz;
      const yaw = cfg.headStraighten;
      const placedX = cfg.headBaseX + lx * Math.cos(yaw) + lz * Math.sin(yaw);
      const placedZ = -lx * Math.sin(yaw) + lz * Math.cos(yaw);
      expect(Math.abs(placedX), name).toBeLessThan(0.03);
      expect(placedZ, name).toBeGreaterThan(0.25); // bico pra frente
    });
  }
});
