// Revisão do mundo miúdo (build 6): escala coerente, carros só na
// rua, props sólidos e colisão dinâmica sem teleporte.
import { describe, expect, test } from 'bun:test';
import { generateCity } from '../src/world/generator';
import { Collision } from '../src/world/collision';
import { benchPlacements } from '../src/world/props';
import { speciesById } from '../src/birds/species';
import { newFlight } from '../src/birds/flight';
import { stepGround, classifySurfaceContact, STAND_HEIGHT } from '../src/birds/ground';
import { PEDESTRIAN_HEIGHT, PEDESTRIAN_RADIUS } from '../src/gameplay/pedestrians';
import { CAR_LENGTH, CAR_HEIGHT, spawnCar, stepCar, carBrakeScale, carBlinkerSide, footprintOnRoad, TURN_SPEED } from '../src/gameplay/carTraffic';
import { resolveCircleBody, resolveAabbBody, resolveBirdBody } from '../src/gameplay/dynamicCollision';
import { detectStartleThreat } from '../src/birds/animation';
import type { ChunkData } from '../src/world/cityTypes';

describe('escala coerente', () => {
  test('pássaro < pessoa < carro, envergaduras arcade legíveis', () => {
    const pombo = speciesById('pombo'), corvo = speciesById('corvo'), gaivota = speciesById('gaivota');
    const span = (sp: typeof pombo) => sp.wingspan * sp.scale;
    expect(span(pombo)).toBeLessThan(1);            // pombo < 1 m
    expect(span(corvo)).toBeGreaterThan(span(pombo));
    expect(span(gaivota)).toBeGreaterThan(1.3);
    expect(span(gaivota)).toBeLessThan(1.6);
    expect(PEDESTRIAN_HEIGHT).toBeGreaterThan(1.6);
    expect(PEDESTRIAN_HEIGHT).toBeLessThan(1.85);
    expect(CAR_LENGTH).toBeCloseTo(4.3, 5);
    expect(span(pombo)).toBeLessThan(PEDESTRIAN_HEIGHT);
    expect(PEDESTRIAN_HEIGHT).toBeLessThan(CAR_LENGTH);
    expect(CAR_HEIGHT).toBeLessThan(PEDESTRIAN_HEIGHT); // teto do carro abaixo da cabeça
  });
});

describe('carros só na rua', () => {
  test('spawn alinha na faixa da mão direita conforme a orientação', () => {
    // Seção S V V S: pista x em [0,8]; rumo +Z -> faixa oeste x=2.
    const vertical = { cellAt: (x: number) => (x >= 0 && x < 8 ? 'V' : 'S') };
    const v = spawnCar(vertical, 5, 3, 1, 10)!;
    expect(v.axis).toBe('z');
    expect(v.x).toBeCloseTo(2, 5);
    // Pista horizontal z em [0,8]; rumo +X -> faixa sul z=6.
    const horizontal = { cellAt: (_x: number, z: number) => (z >= 0 && z < 8 ? 'V' : 'S') };
    const h = spawnCar(horizontal, 3, 5, 1, 10)!;
    expect(h.axis).toBe('x');
    expect(h.z).toBeCloseTo(6, 5);
    expect(spawnCar(vertical, 40, 3, 1, 10)).toBeNull(); // fora da rua não spawna
  });

  test('simulação longa nas duas seeds: pegada só sobre V/X', () => {
    for (const citySeed of ['fortaleza-01', 'centro-01']) {
      const { manifest } = generateCity('orla', citySeed);
      const grid = new Collision(manifest);
      let seed = 12345;
      const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const cars = [];
      let attempts = 0;
      while (cars.length < 24 && attempts++ < 4000) {
        const x = (rng() - 0.5) * 1300, z = (rng() - 0.5) * 1300;
        const car = spawnCar(grid, x, z, rng() < 0.5 ? 1 : -1, 8 + rng() * 6,
          rng() < 0.5 ? 'x' : 'z');
        if (car) cars.push({ car, dist: 0, px: car.x, pz: car.z });
      }
      expect(cars.length).toBe(24);
      let despawns = 0;
      const dt = 1 / 30;
      for (let step = 0; step < 90 / dt; step++) {
        for (const entry of [...cars]) {
          const result = stepCar(grid, entry.car, dt, rng);
          if (result === 'despawn') {
            despawns++;
            cars.splice(cars.indexOf(entry), 1);
            continue;
          }
          entry.dist += Math.hypot(entry.car.x - entry.px, entry.car.z - entry.pz);
          entry.px = entry.car.x; entry.pz = entry.car.z;
          expect(footprintOnRoad(grid, entry.car.x, entry.car.z, entry.car.axis)).toBe(true);
        }
      }
      // Andaram de verdade (não ficaram travados) e quase nunca despawnam.
      const moved = cars.filter(e => e.dist > 150).length;
      // Ilha menor (PR #46): mais carro nasce perto da costa
      // e despawna/encurta o trajeto.
      expect(moved).toBeGreaterThan(12);
      expect(despawns).toBeLessThan(12); // ilha: costa corta o trajeto
    }
  }, 30000);
});

describe('carros: rampa de velocidade, virada em curva e seta', () => {
  test('acelera devagar depois de parar e freia forte', () => {
    const road = { cellAt: (x: number) => (x >= 0 && x < 8 ? 'V' : 'S') };
    const car = spawnCar(road, 3, 0, 1, 10, 'z')!;
    car.curSpeed = 0;
    stepCar(road, car, 1 / 30, () => 0, 1);
    expect(car.curSpeed).toBeGreaterThan(0);
    expect(car.curSpeed).toBeLessThan(1); // não sai na velocidade máxima
    for (let i = 0; i < 30; i++) stepCar(road, car, 1 / 30, () => 0, 1);
    expect(car.curSpeed).toBeGreaterThan(2);
    expect(car.curSpeed).toBeLessThan(10);
    for (let i = 0; i < 150; i++) stepCar(road, car, 1 / 30, () => 0, 1);
    expect(car.curSpeed).toBeCloseTo(10, 1);
    stepCar(road, car, 1 / 30, () => 0, 0); // freio total
    expect(car.curSpeed).toBeLessThan(10);
    expect(car.curSpeed).toBeGreaterThan(7); // freia forte, mas não trava o carro na hora
  });

  test('virada em curva: heading muda aos poucos, freia antes e seta certa', () => {
    const grid = { cellAt: (x: number, z: number) => (x >= 0 && x < 8) || (z >= 0 && z < 8) ? 'V' : 'S' };
    const car = spawnCar(grid, 2, -6, 1, 10, 'z')!;
    expect(carBlinkerSide(car)).toBeNull();
    // Plano de virada à direita (-x) na faixa z=2.
    car.pendingAxis = 'x'; car.pendingDir = -1; car.pendingAt = 2;
    expect(carBlinkerSide(car)).toBe('right');
    const rng = () => 0.99; // não planeja outra virada
    const headings: number[] = [];
    let turnFrames = 0;
    for (let i = 0; i < 300; i++) {
      stepCar(grid, car, 1 / 30, rng, 1);
      expect(footprintOnRoad(grid, car.x, car.z, car.axis)).toBe(true);
      headings.push(car.heading);
      if (car.turnT > 0) {
        turnFrames++;
        expect(car.curSpeed).toBeLessThanOrEqual(TURN_SPEED + 1e-6);
        expect(carBlinkerSide(car)).toBe('right');
      }
      if (turnFrames > 0 && car.turnT === 0) break;
    }
    expect(turnFrames).toBeGreaterThan(20); // virada dura vários frames, não 1
    // Nenhum salto grande de heading entre frames.
    for (let i = 1; i < headings.length; i++) {
      let d = Math.abs(headings[i] - headings[i - 1]);
      if (d > Math.PI) d = Math.PI * 2 - d;
      expect(d).toBeLessThan(0.5);
    }
    expect(car.axis).toBe('x');
    expect(car.dir).toBe(-1);
    expect(car.heading).toBeCloseTo(-Math.PI / 2, 3);
    expect(carBlinkerSide(car)).toBeNull();
  });
});

describe('carros não se atravessam', () => {
  test('carro freia e para com folga atrás de outro na mesma faixa', () => {
    const road = { cellAt: (x: number) => (x >= 0 && x < 8 ? 'V' : 'S') };
    const front = spawnCar(road, 3, 0, 1, 10, 'z')!;
    const back = spawnCar(road, 3, -8, 1, 12, 'z')!;
    const rng = () => 0; // sempre reto
    expect(carBrakeScale(back, [front, back])).toBeLessThan(1);
    // O da frente não pode frear pelo de trás.
    expect(carBrakeScale(front, [front, back])).toBe(1);
    // Anda junto: o de trás segue o da frente sem encostar.
    for (let i = 0; i < 150; i++) {
      const scaleF = carBrakeScale(front, [front, back]);
      const scaleB = carBrakeScale(back, [front, back]);
      stepCar(road, front, 1 / 30, rng, scaleF);
      stepCar(road, back, 1 / 30, rng, scaleB);
      expect(front.z - back.z).toBeGreaterThan(CAR_LENGTH);
    }
    expect(front.z).toBeGreaterThan(10); // o da frente andou
    // Agora o da frente para de vez: o de trás para com folga.
    let stopped = false;
    for (let i = 0; i < 600; i++) {
      const scaleB = carBrakeScale(back, [front, back]);
      if (scaleB === 0) { stopped = true; break; }
      stepCar(road, back, 1 / 30, rng, scaleB);
    }
    expect(stopped).toBe(true);
    expect(front.z - back.z).toBeGreaterThan(CAR_LENGTH + 0.5);
    // Carro em outra faixa (sentido oposto) não freia.
    const oncoming = spawnCar(road, 5, -2, -1, 10, 'z')!;
    expect(carBrakeScale(oncoming, [front, back, oncoming])).toBe(1);
  });

  test('impasse em cruzamento: um cede e o outro passa', () => {
    const road = { cellAt: (x: number) => (x >= 0 && x < 8 ? 'V' : 'S') };
    const hroad = { cellAt: (_x: number, z: number) => (z >= 0 && z < 8 ? 'V' : 'S') };
    const ns = spawnCar(road, 3, 0, 1, 10, 'z')!;      // rumo +Z, para em z=0
    const ew = spawnCar(hroad, 0, 3, 1, 10, 'x')!;      // rumo +X, parado em x=0
    ew.z = 3.0; // quase colado na frente do ns (z=0)
    // Ainda não parados há tempo: cada um freia pelo outro.
    expect(carBrakeScale(ns, [ns, ew])).toBe(0);
    expect(carBrakeScale(ew, [ns, ew])).toBe(0);
    // Depois de 1,5 s parados, só o de menor id ignora o outro.
    ns.blockedT = 2; ew.blockedT = 2;
    const [a, b] = ns.id < ew.id ? [ns, ew] : [ew, ns];
    expect(carBrakeScale(a, [ns, ew])).toBeGreaterThan(0);
    expect(carBrakeScale(b, [ns, ew])).toBe(0);
  });
});

describe('props sólidos', () => {
  // Geometria do prop em si: manifest sem alturas (plano), pra
  // altura absoluta do teste não somar o relevo da build 82.
  const { manifest: withRelief } = generateCity('orla', 'fortaleza-01');
  const manifest = { ...withRelief, heights: undefined, relief: undefined };
  const chunk: ChunkData = {
    chunk: [6, 6], cells: 'P'.repeat(1024), buildings: [],
    props: [
      { kind: 'barraca', x: 4, z: 4, seed: 0 },       // mundo (16,16)
      { kind: 'guarda-sol', x: 12, z: 4, seed: 1 },   // mundo (48,16)
      { kind: 'arvore', x: 20, z: 4, seed: 3 },       // mundo (80,16)
      { kind: 'poste', x: 4, z: 16, seed: 2 },        // mundo (16,64)
      { kind: 'banco', x: 8, z: 8, seed: 0 },         // mundo (32,32)
      { kind: 'palmeira', x: 20, z: 16, seed: 0 },   // mundo (80,64), inclina pra -x
    ],
    food: [], perches: [],
  };
  const collision = new Collision(manifest);
  collision.rebuild(new Map([['6,6', chunk]]));

  test('barraca é superfície de pouso e parede lateral', () => {
    expect(collision.surfaceAt(16, 16, 10)).toBeCloseTo(3.5, 5);
    expect(classifySurfaceContact(4.1, 3.6, collision.surfaceAt(16, 16, 4.1))).toBe('land');
    const s = newFlight(13.7, 2, 16, Math.PI / 2); // voando pra lateral da barraca
    expect(collision.resolve(s, 0.34)).toBe(true);
    expect(s.x).toBeLessThan(13.7); // empurrado pra fora, sem entrar
    expect(s.y).toBe(2);            // sem snap vertical
  });
  test('andando, barraca bloqueia (não atravessa nem teleporta pro teto)', () => {
    const s = newFlight(10, STAND_HEIGHT, 16, Math.PI / 2);
    let mode: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 240; i++) mode = stepGround(s, mode, 0, 1, collision, 1 / 60);
    expect(mode).toBe('landed');
    expect(s.x).toBeLessThan(13.7);
    expect(s.y).toBeCloseTo(STAND_HEIGHT, 5);
  });
  test('guarda-sol gerado: anda por baixo, bate na copa, pousa no topo e na borda', () => {
    // Modelo build 14: copa Ø~3,2 m, borda ~1,6 m, topo 3,11 m,
    // haste inclinada e cadeira ao lado (seed 1 gira os offsets).
    expect(collision.surfaceAt(46.8, 16, 0)).toBe(0);         // por baixo da copa: chão
    expect(collision.surfaceAt(48, 16, 4)).toBeCloseTo(3.11, 5); // centro: topo da copa
    expect(collision.surfaceAt(49.5, 16, 4)).toBeCloseTo(2.15, 5); // borda: degrau baixo
    const under = newFlight(46.8, STAND_HEIGHT, 16, 0);       // sob a copa, fora da haste
    expect(collision.resolve(under, 0.34)).toBe(false);
    const canopy = newFlight(46.2, 1.9, 16, Math.PI / 2);     // voando na altura da borda
    expect(collision.resolve(canopy, 0.34)).toBe(true);
    expect(canopy.x).toBeLessThan(46.0);
    const chair = newFlight(49.35, STAND_HEIGHT, 15.26, 0);   // cadeira bloqueia andando
    expect(collision.resolve(chair, 0.34)).toBe(true);
  });
  test('palmeira gerada: tronco curvo sólido, copa sem colisão (build 49)', () => {
    // Seed 0 inclina pra -x: base em (80,64), meio do tronco ~79,58.
    const base = newFlight(79.4, 1.5, 64, Math.PI / 2);
    expect(collision.resolve(base, 0.34)).toBe(true);
    const mid = newFlight(79.58, 4, 64, Math.PI / 2);
    expect(collision.resolve(mid, 0.34)).toBe(true);
    // Copa atravessável: superfície é o topo do tronco, não 6,25.
    expect(collision.surfaceAt(79.75, 64, 9)).toBeLessThan(6.25);
    const inCanopy = newFlight(81.5, 5.5, 64, Math.PI / 2);   // dentro das folhas
    expect(collision.resolve(inCanopy, 0.34)).toBe(false);
    const under = newFlight(81.5, STAND_HEIGHT, 64, 0);       // sob a copa, longe do tronco
    expect(collision.resolve(under, 0.34)).toBe(false);
  });
  test('árvore e poste têm tronco sólido; copa da árvore não colide (build 49)', () => {
    const trunk = newFlight(79.4, 1.5, 16, Math.PI / 2);
    expect(collision.resolve(trunk, 0.34)).toBe(true);
    const inCanopy = newFlight(81.2, 5.2, 16, Math.PI / 2);   // dentro da copa
    expect(collision.resolve(inCanopy, 0.34)).toBe(false);
    expect(collision.surfaceAt(80, 16, 9)).toBeCloseTo(3.8, 5); // topo do tronco
    const pole = newFlight(15.5, 3, 64, Math.PI / 2);
    expect(collision.resolve(pole, 0.34)).toBe(true);
    expect(collision.surfaceAt(32, 32, 3)).toBeCloseTo(1.05, 5); // banco do JSON
    for (const bench of benchPlacements(chunk))
      expect(collision.surfaceAt(bench.x, bench.z, 3)).toBeGreaterThanOrEqual(1.05);
  });
  test('susto não dispara pra prop: só prédio entra na detecção', () => {
    expect(collision.buildingBoxes.length).toBe(0);
    expect(collision.propBoxes.length).toBeGreaterThan(0);
    const s = newFlight(4, 2, 16, Math.PI / 2); s.speed = 20; // de frente pra barraca
    expect(detectStartleThreat(s, collision.buildingBoxes, 'flying')).toBeNull();
  });
});

describe('colisão dinâmica sem teleporte', () => {
  test('pedestre empurra na horizontal, limitado por frame, y intacto', () => {
    const s = newFlight(0.2, 1.2, 0, 0);
    const body = { x: 0, z: 0, r: PEDESTRIAN_RADIUS, h: PEDESTRIAN_HEIGHT };
    const dt = 1 / 60;
    const hit = resolveCircleBody(s, body, 0.34, dt);
    expect(hit.hit).toBe(true);
    expect(Math.abs(s.x - 0.2)).toBeLessThanOrEqual(11 * dt + 1e-9);
    expect(s.y).toBe(1.2);
    for (let i = 0; i < 30; i++) resolveCircleBody(s, body, 0.34, dt);
    expect(Math.hypot(s.x, s.z)).toBeGreaterThanOrEqual(PEDESTRIAN_RADIUS + 0.34 - 0.01);
    const above = newFlight(0, PEDESTRIAN_HEIGHT + 0.5, 0, 0);
    expect(resolveCircleBody(above, body, 0.34, dt).hit).toBe(false);
  });
  test('carro empurra pela lateral; acima do teto não empurra (pouso)', () => {
    const body = { x: 0, z: 0, halfX: 0.95, halfZ: 2.15, h: CAR_HEIGHT };
    const side = newFlight(1.1, 0.8, 0, 0);
    const hit = resolveAabbBody(side, body, 0.34, 1 / 60);
    expect(hit.hit).toBe(true);
    expect(side.x).toBeGreaterThan(1.1);
    expect(side.y).toBe(0.8);
    const roof = newFlight(0, CAR_HEIGHT + STAND_HEIGHT, 0, 0);
    expect(resolveAabbBody(roof, body, 0.34, 1 / 60).hit).toBe(false);
  });
  test('outro pássaro: empurrão suave em 3D', () => {
    const s = newFlight(0.3, 40, 0, 0);
    const hit = resolveBirdBody(s, { x: 0, y: 40.2, z: 0 }, 0.95, 1 / 60);
    expect(hit.hit).toBe(true);
    expect(s.x).toBeGreaterThan(0.3);
    expect(s.y).toBe(40);
    const far = newFlight(5, 40, 0, 0);
    expect(resolveBirdBody(far, { x: 0, y: 40, z: 0 }, 0.95, 1 / 60).hit).toBe(false);
  });
});

describe('pouso em telhado (build 12)', () => {
  // Regressão da build 11: a colisão lateral rodava antes do teste
  // de pouso e expulsava o pássaro da footprint ao descer sobre o
  // telhado. Agora resolveFlightSurface classifica o contato antes.
  const manifest: any = {
    schemaVersion: 2, legend: {}, id: 'teste', pattern: 'orla',
    name: 'Teste', seed: 'teste', cellSize: 4, size: 384, chunkCells: 32,
    spawn: { x: 0, y: 40, z: 0, heading: 0 },
    cells: 'S'.repeat(384 * 384), pois: [],
    sky: '', fog: '', sun: '', ground: '',
  };
  const chunk: ChunkData = {
    chunk: [6, 6], cells: 'S'.repeat(1024),
    // Prédio 24x24 m, h 30, centrado em (52, 52); laje em 30,055 e parapeito do kit em 30,665 (build 32).
    buildings: [{ x: 10, z: 10, w: 6, d: 6, h: 30, type: 'predio', palette: 0, roof: 'laje' }],
    // Barraca (poleiro) centrada em (16, 16), topo em 3,5.
    props: [{ kind: 'barraca', x: 4, z: 4, seed: 0 }],
    food: [], perches: [],
  };
  const collision = new Collision(manifest);
  collision.rebuild(new Map([['6,6', chunk]]));

  // Desce em passos de 1/60 como o loop do jogo, sem mover no plano.
  const descend = (x: number, z: number, y0: number) => {
    const p = { x, y: y0, z };
    let contact = 'none', surface = 0, hit = false;
    for (let i = 0; i < 60 * 20 && contact !== 'land'; i++) {
      const prevY = p.y;
      p.y -= 2.2 / 60; // descida do flare
      ({ contact, surface, hit } = collision.resolveFlightSurface(p, prevY, 0.55));
    }
    return { p, contact, surface, hit };
  };

  test('descendo sobre o centro do telhado pousa, sem empurrão lateral nem snap', () => {
    const { p, contact, surface, hit } = descend(52, 52, 38);
    expect(contact).toBe('land');
    expect(surface).toBeCloseTo(30.055, 5);
    expect(hit).toBe(false);
    expect(p.x).toBe(52); // não foi expulso da footprint
    expect(p.z).toBe(52);
    expect(p.y).toBeLessThanOrEqual(surface + STAND_HEIGHT);
    expect(p.y).toBeGreaterThan(surface); // encostou descendo, sem teleporte
  });

  test('pousado no telhado, anda sobre ele sem cair nem atravessar', () => {
    const s = newFlight(52, 30.055 + STAND_HEIGHT, 52, Math.PI / 2);
    let mode: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 120; i++) {
      mode = stepGround(s, mode, 0, 1, collision, 1 / 60);
      if (mode === 'falling') collision.resolve(s, 0.34); // como no main
    }
    expect(mode).toBe('landed');
    expect(s.x).toBeGreaterThan(53); // andou
    expect(s.y).toBeCloseTo(30.055 + STAND_HEIGHT, 5); // continua na laje, sem flutuar
  });

  test('parapeito barra andando na laje, aceita pouso em cima e desce pra laje (builds 19/32)', () => {
    // Andando da laje em direção à borda leste (parapeito em x≈62,8):
    // para antes dele, não sobe andando nem cai pra fora.
    const s = newFlight(58, 30.055 + STAND_HEIGHT, 52, Math.PI / 2);
    let mode: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 60 * 6; i++) mode = stepGround(s, mode, 0, 1, collision, 1 / 60);
    expect(mode).toBe('landed');
    expect(s.x).toBeGreaterThan(60);       // andou até perto da borda
    expect(s.x).toBeLessThan(62.64);       // parou no parapeito
    expect(s.y).toBeCloseTo(30.055 + STAND_HEIGHT, 5);
    // Descendo do voo sobre o parapeito: pousa no topo dele.
    const top = descend(62.8, 52, 38);
    expect(top.contact).toBe('land');
    expect(top.surface).toBeCloseTo(30.665, 5);
    // Do topo do parapeito andando pra dentro: desce pra laje.
    const t = newFlight(62.8, 30.665 + STAND_HEIGHT, 52, -Math.PI / 2);
    let m2: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 60 * 3; i++) m2 = stepGround(t, m2, 0, 1, collision, 1 / 60);
    expect(m2).toBe('landed');
    expect(t.x).toBeLessThan(61);
    expect(t.y).toBeCloseTo(30.055 + STAND_HEIGHT, 5);
  });

  test('chão e topo de prop (barraca) também pousam descendo de cima', () => {
    const ground = descend(-40, -40, 6);
    expect(ground.contact).toBe('land');
    expect(ground.surface).toBe(0);
    expect(ground.p.x).toBe(-40);
    const stall = descend(16, 16, 9);
    expect(stall.contact).toBe('land');
    expect(stall.surface).toBeCloseTo(3.5, 5);
    expect(stall.p.x).toBe(16);
    expect(stall.hit).toBe(false);
  });

  test('entrando pela lateral abaixo do telhado é parede, não pouso', () => {
    const p = { x: 41.6, y: 20, z: 52 }; // dentro da footprint, abaixo do topo
    const r = collision.resolveFlightSurface(p, 20, 0.55);
    expect(r.contact).toBe('wall');
    expect(r.hit).toBe(true);
    expect(p.x).toBeLessThan(41.6); // empurrado pra fora, sem subir pro telhado
    expect(p.y).toBe(20);
  });

  test('pouso por espécie (build 13): telhado, chão e prop p/ as três aves', () => {
    // A classificação de superfície é a mesma p/ qualquer espécie
    // (STAND_HEIGHT fixo); o teste roda a descida completa por
    // espécie p/ travar regressão se a escala/pouso divergir.
    for (const id of ['pombo', 'corvo', 'gaivota']) {
      const sp = speciesById(id);
      expect(sp.scale, id).toBeGreaterThan(0);
      const roof = descend(52, 52, 38);
      expect(roof.contact, id).toBe('land');
      expect(roof.surface, id).toBeCloseTo(30.055, 5);
      expect(roof.p.x, id).toBe(52);
      const ground = descend(-40, -40, 6);
      expect(ground.contact, id).toBe('land');
      expect(ground.surface, id).toBe(0);
      const stall = descend(16, 16, 9);
      expect(stall.contact, id).toBe('land');
      expect(stall.surface, id).toBeCloseTo(3.5, 5);
      // Caminhada no telhado sem cair, por espécie.
      const s = newFlight(52, 30.055 + STAND_HEIGHT, 52, Math.PI / 2);
      let mode: 'landed' | 'falling' = 'landed';
      for (let i = 0; i < 120; i++) {
        mode = stepGround(s, mode, 0, 1, collision, 1 / 60);
        if (mode === 'falling') collision.resolve(s, 0.34);
      }
      expect(mode, id).toBe('landed');
      expect(s.y, id).toBeCloseTo(30.055 + STAND_HEIGHT, 5);
    }
  });

  test('gaivota pousa na água (superfície do mar), as outras não têm waterLanding', () => {
    const seaManifest: any = { ...manifest, pattern: 'orla', cells: 'M'.repeat(384 * 384) };
    const sea = new Collision(seaManifest);
    sea.rebuild(new Map([['6,6', { ...chunk, buildings: [], props: [] }]]));
    const p = { x: 52, y: 4, z: 52 };
    let contact = 'none', surface = 0;
    for (let i = 0; i < 60 * 10 && contact !== 'land'; i++) {
      const prevY = p.y;
      p.y -= 2.2 / 60;
      ({ contact, surface } = sea.resolveFlightSurface(p, prevY, 0.55));
    }
    expect(contact).toBe('land');
    expect(surface).toBeCloseTo(-0.12, 5); // superfície de nado (build 96: metade do corpo fora)
    expect(speciesById('gaivota').waterLanding).toBe(true);
    expect(speciesById('corvo').waterLanding).toBe(false);
    expect(speciesById('pombo').waterLanding).toBe(false);
  });
});
