// Testes de invariante do mundo (Fase 1): garantem que entregas, térmicas
// e sinalização de rua nunca nasçam em células inválidas (mar, areia, prédio).
import { describe, expect, test } from 'bun:test';
import type { CellChar } from '../src/world/cityTypes';
import type { WorldQuery } from '../src/world/worldQuery';

function mockThree() {
  (globalThis as any).document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        fillRect() {}, strokeRect() {}, fillText() {},
      }),
    }),
  };
  class FakeObj {
    position = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
    rotation = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
    scale = { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
    children: any[] = [];
    name = '';
    visible = true;
    add(c: any) { this.children.push(c); }
    remove(c: any) { this.children = this.children.filter(x => x !== c); }
  }
  class FakeMat {
    color = { setHex() {} };
    userData: Record<string, unknown> = {};
    constructor(_o?: any) {}
  }
  (globalThis as any).THREE = {
    Group: FakeObj,
    Mesh: class extends FakeObj {
      material: any;
      constructor(_g?: any, m?: any) { super(); this.material = m ?? { color: { setHex() {} } }; }
    },
    CylinderGeometry: class {},
    RingGeometry: class {},
    PlaneGeometry: class {},
    BoxGeometry: class {},
    OctahedronGeometry: class {},
    IcosahedronGeometry: class {},
    MeshBasicMaterial: FakeMat,
    MeshStandardMaterial: FakeMat,
    DoubleSide: 2,
    CanvasTexture: class {},
  };
}

function makeBeachWorld(): WorldQuery {
  // x < 0: cidade ('V' nas linhas z múltiplos de 12, 'S' ao redor)
  // 0 <= x < 80: areia ('A')
  // x >= 80: mar ('M')
  return {
    cellSize: 4,
    cellAt(x: number, z: number): CellChar {
      if (x >= 80) return 'M';
      if (x >= 0) return 'A';
      if (Math.abs(x) < 16 && Math.abs(z) < 16) return 'C';
      const gx = Math.floor(x / 4);
      const gz = Math.floor(z / 4);
      if (Math.abs(gx) % 6 === 0 || Math.abs(gz) % 6 === 0) return 'V';
      return 'S';
    },
    terrainAt: () => 0,
    surfaceAt: () => 0,
  };
}

describe('World invariants (Fase 1)', () => {
  test('DeliveryMission nunca sorteia ponto A ou B no mar (M)', async () => {
    mockThree();
    const { DeliveryMission } = await import('../src/gameplay/deliveryMission');
    const world = makeBeachWorld();
    const m = new DeliveryMission(world);
    for (let i = 0; i < 10; i++) {
      // Começa em cima do mar para forçar o fallback em espiral
      m.startNew(110, i * 10);
      expect(world.cellAt(m.pointA.x, m.pointA.z)).not.toBe('M');
      expect(world.cellAt(m.pointB.x, m.pointB.z)).not.toBe('M');
    }
  });

  test('ThermalSystem nunca cria térmica sobre mar (M) ou prédio (C)', async () => {
    mockThree();
    const { ThermalSystem } = await import('../src/world/thermals');
    const world = makeBeachWorld();
    const ts = new ThermalSystem(world);
    ts.update(1, { simTime: 1, x: 20, y: 30, z: 0, activeChunkKeys: new Set(['6,6']) });
    expect(ts.group.children.length).toBe(1);
    for (const g of ts.group.children) {
      const c = world.cellAt(g.position.x, g.position.z);
      expect(c).not.toBe('M');
      expect(c).not.toBe('C');
    }
    ts.update(1, { simTime: 2, x: 20, y: 30, z: 0, activeChunkKeys: new Set() });
    expect(ts.group.children.length).toBe(0);
  });

  test('StreetPropsManager nunca coloca sinalização sobre areia (A) ou mar (M)', async () => {
    mockThree();
    const { StreetPropsManager } = await import('../src/world/streetProps');
    const world = makeBeachWorld();
    const sp = new StreetPropsManager(world);
    const activeKeys = new Set([
      '5,5', '5,6', '5,7',
      '6,5', '6,6', '6,7',
      '7,5', '7,6', '7,7',
    ]);
    sp.update(1, { simTime: 1, x: 0, z: 0, activeChunkKeys: activeKeys });
    expect(sp.group.children.length).toBeGreaterThan(0);
    for (const cg of sp.group.children) {
      for (const g of cg.children) {
        const c = world.cellAt(g.position.x, g.position.z);
        expect(c).not.toBe('A');
        expect(c).not.toBe('M');
      }
    }
    sp.update(1, { simTime: 2, x: 0, z: 0, activeChunkKeys: new Set() });
    expect(sp.group.children.length).toBe(0);
  });
});

describe('OBB 2D & CarRideController (Fase 4)', () => {
  test('isPointInsideOBB respeita rotação do veículo', async () => {
    const { isPointInsideOBB } = await import('../src/gameplay/obb2d');
    const car = { x: 10, z: 20, heading: Math.PI / 2, halfW: 1.0, halfL: 2.5 };
    // Após girar 90°, o eixo longo está ao longo de X
    expect(isPointInsideOBB(12.2, 20, car)).toBe(true);
    expect(isPointInsideOBB(10, 22.2, car)).toBe(false);
  });

  test('resolveObbBody empurra pela face rotacionada do veículo', async () => {
    const { resolveObbBody } = await import('../src/gameplay/dynamicCollision');
    const { newFlight } = await import('../src/birds/flight');
    const bird = newFlight(0, 0, 1.1, 0);
    const car = { x: 0, z: 0, heading: Math.PI / 2, halfW: 1, halfL: 2.5, h: 2 };

    const hit = resolveObbBody(bird, car, 0.3, 1);
    expect(hit.hit).toBe(true);
    expect(Math.abs(hit.nx)).toBeLessThan(1e-8);
    expect(hit.nz).toBeGreaterThan(0);
    expect(bird.z).toBeGreaterThan(1.1);
  });

  test('CarRideController acompanha curva e rampa e solta fora do teto', async () => {
    const { CarRideController } = await import('../src/gameplay/carRide');
    const ctrl = new CarRideController();
    const car = { id: 1, x: 0, z: 0, h: 1.6, heading: 0, halfW: 1.0, halfL: 2.2, slopeF: 0.1 };
    const rider = { x: 0, y: 2.0, z: 1.0, heading: 0 };
    ctrl.attach(car);

    // Move e gira 90° em rampa
    car.x = 5;
    car.z = 2;
    car.heading = Math.PI / 2;
    const stillOn = ctrl.update(rider, [car], 0.4);
    expect(stillOn).toBe(true);
    expect(rider.heading).toBeCloseTo(Math.PI / 2, 5);
    expect(rider.y).toBeLessThan(2.0); // subiu/desceu pela inclinação

    // Empurra o pássaro bem para fora do teto
    rider.x = 20;
    expect(ctrl.update(rider, [car], 0.4)).toBe(false);
    expect(ctrl.activeCarId).toBeNull();
  });
});
