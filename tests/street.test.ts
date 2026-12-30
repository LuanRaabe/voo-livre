import { describe, expect, test } from 'bun:test';
import { generateCity, validateCity } from '../src/world/generator';
import { manifestSchemaError, CELL_LEGEND } from '../src/world/cityTypes';
import { Collision } from '../src/world/collision';
import { centerlineDashAt, crosswalkStripes, worldToCell } from '../src/world/street';
import { PedestrianWalker } from '../src/gameplay/pedestrianRoutes';
import { CAR_LENGTH, boxBrakeScale, carBrakeScale, crosswalkBrakeScale, spawnCar, stepCar } from '../src/gameplay/carTraffic';

const cellAt = (manifest: { cells: string; size: number }, x: number, z: number) =>
  manifest.cells[z * manifest.size + x];

function rngFrom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('schema v2 da grid', () => {
  test('manifest declara schema, geometria e legenda completa', () => {
    const { manifest } = generateCity('orla', 'fortaleza-01');
    expect(manifest.schemaVersion).toBe(2);
    expect(manifest.cellSize).toBe(4);
    expect(manifest.size).toBe(384);
    expect(manifest.chunkCells).toBe(32);
    expect(manifest.legend).toEqual(CELL_LEGEND);
    expect(Object.keys(manifest.legend).sort()).toEqual(['A', 'C', 'E', 'I', 'M', 'P', 'S', 'V', 'X']);
    expect(manifestSchemaError(manifest)).toBeNull();
  });

  test('loader recusa manifest v1 com erro claro', () => {
    const { manifest } = generateCity('centro', 'centro-01');
    const v1 = { ...manifest, schemaVersion: 1, cellSize: 16, size: 96, chunkCells: 8 };
    expect(manifestSchemaError(v1)).toContain('schemaVersion');
  });

  test('determinístico por seed e válido em seeds novas', () => {
    const a = generateCity('orla', 'nova-seed');
    const b = generateCity('orla', 'nova-seed');
    expect(a.manifest.cells).toEqual(b.manifest.cells);
    expect(validateCity(a.manifest, a.chunks)).toEqual([]);
    const c = generateCity('centro', 'outra-seed');
    expect(validateCity(c.manifest, c.chunks)).toEqual([]);
  });

  test('seções S V V S e avenida S V V P V V S existem; C nunca encosta em V/X', () => {
    for (const pattern of ['orla', 'centro'] as const) {
      const { manifest } = generateCity(pattern, pattern === 'orla' ? 'fortaleza-01' : 'centro-01');
      const rows = Array.from({ length: manifest.size }, (_, z) =>
        manifest.cells.slice(z * manifest.size, (z + 1) * manifest.size)).join('\n');
      const cols = Array.from({ length: manifest.size }, (_, x) =>
        Array.from({ length: manifest.size }, (_, z) => cellAt(manifest, x, z)).join('')).join('\n');
      expect(rows + cols).toContain('SVVS');
      expect(rows + cols).toContain('SVVPVVS');
      for (let z = 0; z < manifest.size; z++)
        for (let x = 0; x < manifest.size; x++) {
          if (cellAt(manifest, x, z) !== 'C') continue;
          for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
            const n = nx >= 0 && nz >= 0 && nx < manifest.size && nz < manifest.size ? cellAt(manifest, nx, nz) : undefined;
            expect(n).not.toBe('V');
            expect(n).not.toBe('X');
          }
        }
    }
  });

  test('validador reprova grid quebrada de propósito', () => {
    const city = generateCity('centro', 'centro-01');
    const manifest = structuredClone(city.manifest);
    // Pinta construção encostada na pista.
    outer: for (let z = 1; z < manifest.size - 1; z++)
      for (let x = 1; x < manifest.size - 1; x++)
        if (cellAt(manifest, x, z) === 'S' && cellAt(manifest, x + 1, z) === 'V') {
          const i = z * manifest.size + x;
          manifest.cells = manifest.cells.slice(0, i) + 'C' + manifest.cells.slice(i + 1);
          break outer;
        }
    expect(validateCity(manifest, city.chunks).length).toBeGreaterThan(0);

    const chunks = structuredClone(city.chunks);
    const chunk = chunks.find((c) => c.cells.includes('V'))!;
    const i = chunk.cells.indexOf('V');
    chunk.props.push({ kind: 'arvore', x: i % 32 + 0.5, z: Math.floor(i / 32) + 0.5, seed: 0 });
    expect(validateCity(city.manifest, chunks).some((e) => e.includes('prop'))).toBe(true);
  });
});

describe('faixa de pedestre e píer', () => {
  test('toda zebra liga áreas andáveis e tem listras; há zebra encostada na borda de chunk', () => {
    for (const pattern of ['orla', 'centro'] as const) {
      const { manifest } = generateCity(pattern, pattern === 'orla' ? 'fortaleza-01' : 'centro-01');
      const grid = new Collision(manifest);
      expect(grid.street.crosswalks.length).toBeGreaterThan(100);
      for (const cw of grid.street.crosswalks) {
        expect(cw.endpoints.length).toBeGreaterThanOrEqual(2);
        for (const e of cw.endpoints)
          expect('SPAIE').toContain(grid.cellAt(e.x, e.z));
        expect(crosswalkStripes(cw).length).toBeGreaterThan(0);
      }
      const border = grid.street.crosswalks.some((cw) =>
        [cw.rect.minX, cw.rect.maxX, cw.rect.minZ, cw.rect.maxZ]
          .some((v) => (v + 768) % 128 === 0));
      expect(border).toBe(true);
    }
  });

  test('linha central é função da coordenada global (contínua entre chunks)', () => {
    for (let d = -800; d < 800; d += 0.7)
      expect(centerlineDashAt(d + 6)).toBe(centerlineDashAt(d));
  });

  test('píer é deck elevado conectado ao calçadão, cercado de mar/areia', () => {
    const { manifest } = generateCity('orla', 'fortaleza-01');
    const grid = new Collision(manifest);
    let pierCells = 0, touchesPromenade = false;
    for (let z = 0; z < manifest.size; z++)
      for (let x = 0; x < manifest.size; x++) {
        if (cellAt(manifest, x, z) !== 'I') continue;
        pierCells++;
        for (const [nx, nz] of [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]) {
          const n = nx >= 0 && nz >= 0 && nx < manifest.size && nz < manifest.size ? cellAt(manifest, nx, nz) : undefined;
          expect('MASI').toContain(n ?? '');
          if (n === 'S') touchesPromenade = true;
        }
      }
    expect(pierCells).toBeGreaterThan(100);
    expect(touchesPromenade).toBe(true);
    // Centro do píer (posição sorteada pela seed, PR #46):
    // superfície do deck a 1,2 m.
    const pier = manifest.pois.find(p => p.kind === 'pier')!;
    expect(grid.cellAt(pier.x, pier.z)).toBe('I');
    expect(grid.surfaceAt(pier.x, pier.z, 5)).toBeCloseTo(1.2, 5);
  });
});

describe('NPCs obedecem à grid', () => {
  test('pedestre nunca pisa em V/C/M; em X só atravessando', () => {
    for (const pattern of ['orla', 'centro'] as const) {
      const { manifest } = generateCity(pattern, pattern === 'orla' ? 'fortaleza-01' : 'centro-01');
      const grid = new Collision(manifest);
      const rng = rngFrom(999);
      const walkers: PedestrianWalker[] = [];
      for (let i = 0; i < 40; i++) {
        const w = new PedestrianWalker(grid.street, rng);
        const cz = pattern === 'orla' ? rng() * 900 - 500 : (rng() - 0.5) * 1000;
        if (w.spawnNear((rng() - 0.5) * 1000, cz, 0, 220)) walkers.push(w);
      }
      expect(walkers.length).toBeGreaterThan(30);
      for (let step = 0; step < 1800; step++) {
        const t = step * 0.1;
        for (const w of walkers) {
          if (step % 300 === 150 && rng() < 0.3) w.scare(w.x + 1, w.z, t);
          w.step(0.1, t);
          const cell = grid.cellAt(w.x, w.z);
          expect('VCM').not.toContain(cell);
          if (cell === 'X') expect(w.crossing).toBe(true);
        }
      }
      expect(walkers.reduce((a, w) => a + w.crossings, 0)).toBeGreaterThan(20);
    }
  });

  test('carro freia antes da linha de retenção e retoma sem pedestre', () => {
    const { manifest } = generateCity('centro', 'centro-01');
    const grid = new Collision(manifest);
    // Acha uma zebra de rua simples com espaço de aproximação livre.
    let cw = grid.street.crosswalks[0];
    let car = null as ReturnType<typeof spawnCar>;
    let centerZ = 0;
    for (const candidate of grid.street.crosswalks) {
      if (candidate.roadAxis !== 'z' || candidate.segments.length !== 1) continue;
      const seg = candidate.segments[0];
      if (seg.maxX - seg.minX !== 8) continue;
      const centerX = candidate.center.x;
      centerZ = candidate.center.z;
      car = spawnCar(grid, centerX - 2, centerZ - 34, 1, 10, 'z');
      if (car) { cw = candidate; break; }
    }
    expect(car).not.toBeNull();
    car = car!;
    const ped = { x: car.x, z: centerZ, crosswalkId: cw.id };
    expect(crosswalkBrakeScale(grid, car, [ped])).toBe(1); // longe: sem freio
    let stopped = false;
    for (let i = 0; i < 600; i++) {
      const scale = crosswalkBrakeScale(grid, car, [ped]);
      if (scale === 0) { stopped = true; break; }
      car.z += car.speed * scale * (1 / 30);
    }
    expect(stopped).toBe(true);
    const stopLine = cw.stopLines.find((l) => l.dir === 1)!;
    expect(car.z + 2.27).toBeLessThanOrEqual(stopLine.rect.maxZ + 0.01);
    expect(crosswalkBrakeScale(grid, car, [])).toBe(1); // pedestre saiu: retoma
  });

  test('pedestre na zebra do outro lado do cruzamento: carro para antes do cruzamento', () => {
    // Ilha do Livre (PR #46): procura o par de zebras nas duas
    // cidades oficiais, na largura de rua que existir.
    let grid: Collision | null = null;
    let near = null as any;
    let far = null as any;
    for (const [pattern, seed] of [['centro', 'centro-01'], ['orla', 'fortaleza-01']] as const) {
      const { manifest } = generateCity(pattern, seed);
      grid = new Collision(manifest);
      const cws = grid.street.crosswalks;
      for (const a of cws) {
      if (a.roadAxis !== 'z' || a.segments.length !== 1) continue;
      if (Math.hypot(a.center.x, a.center.z) > 300) continue;
      if (a.segments[0].maxX - a.segments[0].minX < 6) continue;
      // Zebra da mesma rua mais adiante (lado de saída do cruzamento).
      for (const b of cws) {
        if (b === a || b.roadAxis !== 'z' || b.segments.length !== 1) continue;
        if (Math.abs(b.center.x - a.center.x) > 0.01) continue;
        const dz = b.center.z - a.center.z;
        if (dz < 6 || dz > 30) continue;
        // a precisa ser a primeira zebra à frente (nenhuma no meio).
        const between = cws.some(o => o !== a && o !== b && o.roadAxis === 'z' &&
          Math.abs(o.center.x - a.center.x) < 0.01 &&
          o.center.z > a.center.z + 0.5 && o.center.z < b.center.z - 0.5);
        if (between) continue;
        near = a; far = b; break;
      }
      if (near) break;
      }
      if (near) break;
    }
    expect(near).not.toBeNull();
    expect(far).not.toBeNull();
    near = near!; far = far!;
    const laneX = grid!.street.laneLateralAtWorld(
      near.center.x, near.center.z - 34, 'z', 1);
    const car = spawnCar(grid!, laneX, near.center.z - 34, 1, 10, 'z');
    expect(car).not.toBeNull();
    const ped = { x: car!.x, z: far.center.z, crosswalkId: far.id };
    const nearStop = near.stopLines.find((l: any) => l.dir === 1)!;
    let stopped = false;
    for (let i = 0; i < 1200; i++) {
      const scale = crosswalkBrakeScale(grid!, car!, [ped]);
      if (scale === 0) { stopped = true; break; }
      car!.z += car!.speed * scale * (1 / 30);
    }
    expect(stopped).toBe(true);
    // Para antes da zebra de entrada, não na de saída (meio do cruzamento).
    expect(car!.z + 2.27).toBeLessThanOrEqual(nearStop.rect.maxZ + 0.01);
    expect(car!.z + 2.27).toBeLessThan(far.rect.minZ - 2);
  });

  // Zebra de boca de cruzamento simples (uma faixa de listras) com
  // linha de retenção no sentido pedido e o miolo do cruzamento do
  // outro lado. Devolve também o cluster para achar o cruzamento.
  function entryInfo(grid: Collision, cw: typeof grid.street.crosswalks[number], dir: 1 | -1) {
    if (cw.kind !== 'intersection' || cw.segments.length !== 1) return null;
    const line = cw.stopLines.find((l) => l.dir === dir);
    if (!line) return null;
    const axis = cw.roadAxis;
    const along = axis === 'z'
      ? (dir > 0 ? cw.rect.maxZ + 1 : cw.rect.minZ - 1)
      : (dir > 0 ? cw.rect.maxX + 1 : cw.rect.minX - 1);
    const cx = axis === 'z' ? worldToCell(cw.center.x) : worldToCell(along);
    const cz = axis === 'z' ? worldToCell(along) : worldToCell(cw.center.z);
    const info = grid.street.infoAtCell(cx, cz);
    if (!info || !info.intersection || info.clusterId < 0) return null;
    return { cw, line, cluster: grid.street.clusters[info.clusterId] };
  }
  function entryCrosswalk(grid: Collision, axis: 'z' | 'x', dir: 1 | -1) {
    for (const cw of grid.street.crosswalks) {
      if (cw.roadAxis !== axis) continue;
      const e = entryInfo(grid, cw, dir);
      if (e) return e;
    }
    return null;
  }

  test('carro não entra no cruzamento se não couber sair (fila para antes da linha)', () => {
    const { manifest } = generateCity('centro', 'centro-01');
    const grid = new Collision(manifest);
    // Ilha: o primeiro cruzamento pode encostar na costa e não
    // caber os dois carros — procura um com espaço dos dois lados.
    let pick: ReturnType<typeof entryCrosswalk> = null;
    let leader: ReturnType<typeof spawnCar> = null;
    let follower: ReturnType<typeof spawnCar> = null;
    for (const cand of grid.street.crosswalks) {
      if (cand.roadAxis !== 'z') continue;
      const e = entryInfo(grid, cand, 1);
      if (!e) continue;
      const x = grid.street.laneLateralAtWorld(e.cw.center.x, e.line.rect.minZ - 10, 'z', 1);
      const l = spawnCar(grid, x, e.cw.rect.maxZ + 2, 1, 10, 'z');
      const f = spawnCar(grid, x, e.line.rect.minZ - 30, 1, 10, 'z');
      if (l && f) { pick = e; leader = l; follower = f; break; }
    }
    expect(pick).not.toBeNull();
    const { cw, line } = pick!;
    expect(leader && follower).toBeTruthy();
    leader = leader!; follower = follower!;
    const rng = () => 0.99; // sempre reto
    let frontMax = -Infinity;
    for (let i = 0; i < 300; i++) {
      const scale = Math.min(
        carBrakeScale(follower, [leader, follower], grid),
        boxBrakeScale(grid, follower, [leader, follower]));
      stepCar(grid, follower, 1 / 30, rng, scale);
      frontMax = Math.max(frontMax, follower.z + CAR_LENGTH / 2);
    }
    // Parou antes da linha de retenção e nunca pisou na zebra.
    expect(frontMax).toBeLessThanOrEqual(line.rect.minZ - 0.2);
    expect(grid.cellAt(follower.x, follower.z + CAR_LENGTH / 2)).toBe('V');
    expect(follower.curSpeed).toBeLessThan(0.1);
    // Saída liberada: segue e atravessa.
    for (let i = 0; i < 300; i++) {
      const scale = Math.min(
        carBrakeScale(follower, [follower], grid),
        boxBrakeScale(grid, follower, [follower]));
      stepCar(grid, follower, 1 / 30, rng, scale);
    }
    expect(follower.z).toBeGreaterThan(cw.rect.maxZ + 6);
  });

  test('tráfego transversal: um cede antes da linha e o outro passa; ninguém para na caixa', () => {
    // Ilha: procura o par transversal nas duas cidades, com
    // espaço pros dois carros spawnarem.
    let grid = null as unknown as Collision;
    let pair: { a: NonNullable<ReturnType<typeof entryCrosswalk>>; b: NonNullable<ReturnType<typeof entryCrosswalk>> } | null = null;
    let A: ReturnType<typeof spawnCar> = null;
    let B: ReturnType<typeof spawnCar> = null;
    for (const [pattern, seed] of [['centro', 'centro-01'], ['orla', 'fortaleza-01']] as const) {
      const { manifest } = generateCity(pattern, seed);
      grid = new Collision(manifest);
      for (const cwa of grid.street.crosswalks) {
        if (cwa.roadAxis !== 'z') continue;
        const pa = entryInfo(grid, cwa, 1);
        if (!pa) continue;
        for (const cwb of grid.street.crosswalks) {
          if (cwb.roadAxis !== 'x') continue;
          const pb = entryInfo(grid, cwb, 1);
          if (!pb || pb.cluster.id !== pa.cluster.id) continue;
          const xA = grid.street.laneLateralAtWorld(pa.cw.center.x, pa.line.rect.minZ - 10, 'z', 1);
          const zB = grid.street.laneLateralAtWorld(pb.line.rect.minX - 10, pb.cw.center.z, 'x', 1);
          const ca = spawnCar(grid, xA, pa.line.rect.minZ - 10, 1, 10, 'z');
          const cb = spawnCar(grid, pb.line.rect.minX - 10, zB, 1, 10, 'x');
          if (ca && cb) { pair = { a: pa, b: pb }; A = ca; B = cb; break; }
        }
        if (pair) break;
      }
      if (pair) break;
    }
    expect(pair).not.toBeNull();
    const { a, b } = pair!;
    expect(A && B).toBeTruthy();
    A = A!; B = B!;
    // Mesma distância da linha: exatamente um cede (o outro segue).
    const brakeA = Math.min(carBrakeScale(A, [A, B], grid), boxBrakeScale(grid, A, [A, B]));
    const brakeB = Math.min(carBrakeScale(B, [A, B], grid), boxBrakeScale(grid, B, [A, B]));
    expect(brakeA < 1).not.toBe(brakeB < 1);
    const cars = [A, B];
    const rng = () => 0.99;
    let stoppedInBox = 0;
    for (let f = 0; f < 240; f++) {
      for (const c of cars) {
        const scale = Math.min(
          carBrakeScale(c, cars, grid),
          boxBrakeScale(grid, c, cars),
          crosswalkBrakeScale(grid, c, []));
        stepCar(grid, c, 1 / 30, rng, scale);
        const info = grid.street.infoAtCell(worldToCell(c.x), worldToCell(c.z));
        const onZebra = grid.cellAt(c.x + (c.axis === 'x' ? c.dir * 2.15 : 0), c.z + (c.axis === 'z' ? c.dir * 2.15 : 0)) === 'X';
        if (c.curSpeed < 0.2 && c.turnT === 0 && (info?.intersection || onZebra)) stoppedInBox++;
      }
    }
    // Os dois atravessam e nenhum fica parado no miolo/em cima da zebra.
    expect(stoppedInBox).toBe(0);
    expect(A.z).toBeGreaterThan(a.cw.rect.maxZ + 10);
    expect(B.x).toBeGreaterThan(b.cw.rect.maxX + 10);
  });

  test('cruzamento de 4 pernas: prioridade por quem chega primeiro; todos passam sem travar', () => {
    const { manifest } = generateCity('centro', 'centro-01');
    const grid = new Collision(manifest);
    type Entry = NonNullable<ReturnType<typeof entryCrosswalk>>;
    const dirs: ['z' | 'x', 1 | -1][] = [['z', 1], ['z', -1], ['x', 1], ['x', -1]];
    let pick: Entry[] | null = null;
    for (const cw of grid.street.crosswalks) {
      if (cw.roadAxis !== 'z') continue;
      const e = entryInfo(grid, cw, 1);
      if (!e) continue;
      const found: Entry[] = [];
      for (const [axis, dir] of dirs) {
        let f: Entry | null = null;
        for (const c2 of grid.street.crosswalks) {
          if (c2.roadAxis !== axis) continue;
          const e2 = entryInfo(grid, c2, dir);
          if (e2 && e2.cluster.id === e.cluster.id) { f = e2; break; }
        }
        if (!f) break;
        // Ilha: perna que morre na costa não atravessa — exige
        // pista 14 m além da zebra de saída.
        const beyond = axis === 'z'
          ? grid.cellAt(f.cw.center.x, dir > 0 ? f.cw.rect.maxZ + 14 : f.cw.rect.minZ - 14)
          : grid.cellAt(dir > 0 ? f.cw.rect.maxX + 14 : f.cw.rect.minX - 14, f.cw.center.z);
        if (!'VX'.includes(beyond)) break;
        found.push(f);
      }
      // Miolo da ilha: cruzamento perto da costa tem perna
      // curta e o carro não atravessa no tempo do teste.
      if (found.length === 4 &&
          Math.hypot(cw.center.x, cw.center.z) < 250) { pick = found; break; }
    }
    expect(pick).not.toBeNull();
    const entries = pick!;
    const cars = entries.map((e) => {
      const axis = e.cw.roadAxis, dir = e.line.dir;
      const along = axis === 'z'
        ? (dir > 0 ? e.line.rect.minZ - 8 : e.line.rect.maxZ + 8)
        : (dir > 0 ? e.line.rect.minX - 8 : e.line.rect.maxX + 8);
      const cx = axis === 'z' ? e.cw.center.x : along;
      const cz = axis === 'z' ? along : e.cw.center.z;
      const lat = grid.street.laneLateralAtWorld(cx, cz, axis, dir);
      const c = spawnCar(grid, axis === 'z' ? lat : cx, axis === 'z' ? cz : lat, dir, 10, axis);
      expect(c).toBeTruthy();
      return c!;
    });
    const rng = () => 0.99; // sempre reto
    const center = entries[0].cw.center;
    let stoppedInBox = 0, stoppedAtLine = 0;
    for (let f = 0; f < 450; f++) { // 15 s
      for (const c of cars) {
        const scale = Math.min(
          carBrakeScale(c, cars, grid),
          boxBrakeScale(grid, c, cars),
          crosswalkBrakeScale(grid, c, []));
        stepCar(grid, c, 1 / 30, rng, scale);
        const near = Math.hypot(c.x - center.x, c.z - center.z) < 24;
        const info = grid.street.infoAtCell(worldToCell(c.x), worldToCell(c.z));
        const onZebra = grid.cellAt(c.x + (c.axis === 'x' ? c.dir * 2.15 : 0), c.z + (c.axis === 'z' ? c.dir * 2.15 : 0)) === 'X';
        if (c.curSpeed < 0.2 && c.turnT === 0 && near) {
          if (info?.intersection || onZebra) stoppedInBox++;
          else stoppedAtLine++;
        }
      }
    }
    // Alguém esperou a vez na linha, ninguém parou no miolo/zebra e os
    // quatro atravessaram (o cruzamento não vira parada morta).
    expect(stoppedAtLine).toBeGreaterThan(0);
    expect(stoppedInBox).toBe(0);
    entries.forEach((e, i) => {
      const c = cars[i], axis = e.cw.roadAxis, dir = e.line.dir;
      const coord = axis === 'z' ? c.z : c.x;
      const past = axis === 'z'
        ? (dir > 0 ? e.cw.rect.maxZ + 10 : e.cw.rect.minZ - 10)
        : (dir > 0 ? e.cw.rect.maxX + 10 : e.cw.rect.minX - 10);
      expect(dir > 0 ? coord > past : coord < past).toBe(true);
    });
  });

  test('nenhum prop sólido ou comida em V/X/M nas cidades oficiais e seeds novas', () => {
    for (const [pattern, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01'],
      ['orla', 'seed-nova'], ['centro', 'seed-nova']] as const) {
      const { manifest, chunks } = generateCity(pattern, seed);
      for (const chunk of chunks) {
        for (const prop of chunk.props) {
          if (prop.kind === 'guarda-corpo') continue;
          const gx = chunk.chunk[0] * 32 + Math.floor(prop.x);
          const gz = chunk.chunk[1] * 32 + Math.floor(prop.z);
          expect('VXM').not.toContain(cellAt(manifest, gx, gz));
        }
        for (const food of chunk.food) {
          const gx = chunk.chunk[0] * 32 + Math.floor(food.x);
          const gz = chunk.chunk[1] * 32 + Math.floor(food.z);
          const cell = cellAt(manifest, gx, gz);
          if (cell === 'C') {
            // Build 64: comida no telhado fica na altura do prédio.
            expect(food.y).toBeGreaterThan(2);
            expect(chunk.buildings.some(b =>
              food.x >= b.x && food.x < b.x + b.w &&
              food.z >= b.z && food.z < b.z + b.d && food.y >= b.h - 0.5)).toBe(true);
          } else {
            expect('SPAIE').toContain(cell);
          }
        }
      }
      expect(worldToCell(0)).toBe(192);
    }
  });

  test('linha de retenção da zebra de cruzamento não cai dentro do cruzamento', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { manifest } = generateCity(p, seed);
      const grid = new Collision(manifest);
      let checked = 0;
      for (const cw of grid.street.crosswalks) {
        if (cw.kind === 'intersection') expect(cw.stopLines.length).toBe(1);
        for (const s of cw.stopLines) {
          const cx = worldToCell((s.rect.minX + s.rect.maxX) / 2);
          const cz = worldToCell((s.rect.minZ + s.rect.maxZ) / 2);
          const info = grid.street.infoAtCell(cx, cz);
          expect(info && info.intersection).toBeFalsy();
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(100);
    }
  });

  test('linha de retenção e listras não invadem canteiro/grama; cruzamento não tem ilha de grama', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { manifest } = generateCity(p, seed);
      const grid = new Collision(manifest);
      for (const cw of grid.street.crosswalks) {
        for (const s of cw.stopLines) {
          for (const f of [0.05, 0.5, 0.95]) {
            const x = s.rect.minX + (s.rect.maxX - s.rect.minX) * f;
            const z = s.rect.minZ + (s.rect.maxZ - s.rect.minZ) * f;
            const cx = worldToCell(x), cz = worldToCell(z);
            if (cx < 0 || cz < 0 || cx >= manifest.size || cz >= manifest.size) continue;
            expect(cellAt(manifest, cx, cz)).not.toBe('P');
          }
        }
        for (const r of crosswalkStripes(cw)) {
          const x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2;
          expect(cellAt(manifest, worldToCell(x), worldToCell(z))).not.toBe('P');
        }
      }
      const S = manifest.size;
      for (let z = 1; z < S - 1; z++) for (let x = 1; x < S - 1; x++) {
        if (cellAt(manifest, x, z) !== 'P') continue;
        const road = (cx: number, cz: number) => 'VX'.includes(cellAt(manifest, cx, cz));
        expect(road(x + 1, z) && road(x - 1, z) && road(x, z + 1) && road(x, z - 1)).toBe(false);
      }
    }
  });

  test('todo miolo de cruzamento é marcado como interseção (inclusive a coluna do canteiro no encontro com rua)', () => {
    for (const [p, seed] of [['orla', 'fortaleza-01'], ['centro', 'centro-01']] as const) {
      const { manifest } = generateCity(p, seed);
      const grid = new Collision(manifest);
      for (const c of grid.street.clusters) {
        for (let z = c.minZ; z <= c.maxZ; z++) for (let x = c.minX; x <= c.maxX; x++) {
          const info = grid.street.infoAtCell(x, z)!;
          if (info.char !== 'V') continue;
          expect(info.intersection).toBe(true);
        }
      }
      // Existe encontro de avenida com rua na cidade: o canteiro é interrompido.
      expect(grid.street.clusters.some((c) => {
        const w = c.maxX - c.minX + 1, h = c.maxZ - c.minZ + 1;
        return (w >= 5 && h === 2) || (w === 2 && h >= 5);
      })).toBe(true);
    }
  });
});
