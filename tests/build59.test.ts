// Build 59: fila com espaçamento mais natural — cada carro tem uma
// folga própria de parada atrás do carro da frente (1,25 a 1,95 m,
// média 1,6 m), determinística pelo id, em vez da folga fixa de 1,6 m.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  CAR_LENGTH, STOP_GAP_BASE, STOP_GAP_MAX, STOP_GAP_MIN,
  carBrakeScale, queueStopGap, spawnCar, stepCar,
} from '../src/gameplay/carTraffic';

const src = (f: string) => readFileSync(f, 'utf8');
const road = { cellAt: (x: number) => (x >= 0 && x < 8 ? 'V' : 'S') };

describe('queueStopGap (build 59)', () => {
  test('respeita os limites e a resolução de 1 cm', () => {
    let sum = 0;
    for (let id = 0; id < 400; id++) {
      const g = queueStopGap(id);
      expect(g).toBeGreaterThanOrEqual(STOP_GAP_MIN);
      expect(g).toBeLessThanOrEqual(STOP_GAP_MAX);
      expect(Math.round(g * 100)).toBeCloseTo(g * 100, 6);
      sum += g;
    }
    const mean = sum / 400;
    expect(mean).toBeGreaterThan(STOP_GAP_BASE - 0.08);
    expect(mean).toBeLessThan(STOP_GAP_BASE + 0.08);
  });

  test('é determinística pelo id e varia entre carros', () => {
    expect(queueStopGap(7)).toBe(queueStopGap(7));
    const gaps = new Set<number>();
    for (let id = 0; id < 30; id++) gaps.add(queueStopGap(id));
    expect(gaps.size).toBeGreaterThan(10);
    // Não é uma rampa simples por id: ids vizinhos não saem em ordem.
    let inversions = 0;
    for (let id = 0; id < 30; id++) if (queueStopGap(id + 1) < queueStopGap(id)) inversions++;
    expect(inversions).toBeGreaterThan(3);
    expect(inversions).toBeLessThan(27);
  });

  test('faixa cobre os dois extremos da variação', () => {
    let min = Infinity, max = -Infinity;
    for (let id = 0; id < 500; id++) {
      const g = queueStopGap(id);
      min = Math.min(min, g); max = Math.max(max, g);
    }
    expect(min).toBeLessThan(STOP_GAP_MIN + 0.03);
    expect(max).toBeGreaterThan(STOP_GAP_MAX - 0.03);
  });
});

describe('spawnCar e freio da fila (build 59)', () => {
  test('carro nasce com a folga do seu id', () => {
    const a = spawnCar(road, 3, 0, 1, 10, 'z')!;
    const b = spawnCar(road, 3, -8, 1, 10, 'z')!;
    expect(a.stopGap).toBe(queueStopGap(a.id));
    expect(b.stopGap).toBe(queueStopGap(b.id));
    expect(a.stopGap).toBeGreaterThanOrEqual(STOP_GAP_MIN);
    expect(b.stopGap).toBeLessThanOrEqual(STOP_GAP_MAX);
  });

  test('folga maior para mais longe do carro da frente; folga menor para mais perto', () => {
    const stopDistance = (stopGap: number) => {
      const front = spawnCar(road, 3, 30, 1, 10, 'z')!;
      const back = spawnCar(road, 3, -4, 1, 12, 'z')!;
      back.stopGap = stopGap;
      const rng = () => 0;
      let hit = false;
      for (let i = 0; i < 6000; i++) {
        const scale = carBrakeScale(back, [front, back]);
        if (scale === 0) { hit = true; break; }
        stepCar(road, back, 1 / 120, rng, scale);
      }
      expect(hit).toBe(true);
      expect(front.z - back.z).toBeGreaterThan(CAR_LENGTH + stopGap - 0.15);
      return front.z - back.z - CAR_LENGTH;
    };
    const small = stopDistance(STOP_GAP_MIN);
    const base = stopDistance(STOP_GAP_BASE);
    const large = stopDistance(STOP_GAP_MAX);
    expect(large).toBeGreaterThan(base + 0.2);
    expect(base).toBeGreaterThan(small + 0.2);
    expect(Math.abs(small - STOP_GAP_MIN)).toBeLessThan(0.2);
    expect(Math.abs(large - STOP_GAP_MAX)).toBeLessThan(0.2);
  });

  test('o freio respeita a folga de cada carro e não freia à toa longe', () => {
    const front = spawnCar(road, 3, 0, 1, 10, 'z')!;
    const back = spawnCar(road, 3, -8, 1, 10, 'z')!;
    back.stopGap = 1.9;
    // gap = 8 - 4,3 = 3,7 m > folga: freia, mas não para.
    const s = carBrakeScale(back, [front, back]);
    expect(s).toBeGreaterThan(0);
    expect(s).toBeLessThan(1);
    // Perto da folga própria: para.
    back.z = -CAR_LENGTH - 1.85;
    expect(carBrakeScale(back, [front, back])).toBe(0);
    // O da frente nunca freia pelo de trás.
    back.z = -5;
    expect(carBrakeScale(front, [back, front])).toBe(1);
  });

  test('fila de seis carros para com folgas variadas e sem encostar', () => {
    const cars = Array.from({ length: 6 }, (_, i) =>
      spawnCar(road, 3, -i * 14, 1, 10, 'z')!);
    const leader = cars[0];
    const rng = () => 0;
    for (let f = 0; f < 2400; f++) {
      for (const c of cars) {
        if (c === leader) continue;
        const scale = carBrakeScale(c, cars);
        stepCar(road, c, 1 / 60, rng, scale);
      }
    }
    const gaps: number[] = [];
    for (let i = 1; i < cars.length; i++) {
      const gap = cars[i - 1].z - cars[i].z - CAR_LENGTH;
      expect(gap).toBeGreaterThanOrEqual(STOP_GAP_MIN - 0.15);
      gaps.push(gap);
    }
    // Pelo menos duas folgas claramente diferentes: não é mais trem.
    let spread = 0;
    for (let i = 0; i < gaps.length; i++)
      for (let j = i + 1; j < gaps.length; j++)
        spread = Math.max(spread, Math.abs(gaps[i] - gaps[j]));
    expect(spread).toBeGreaterThan(0.15);
  });
});

describe('código e versão (build 59)', () => {
  test('carBrakeScale usa a folga do carro, não a constante fixa', () => {
    const traffic = src('src/gameplay/carTraffic.ts');
    expect(traffic).toContain('export const STOP_GAP_MIN = 1.25;');
    expect(traffic).toContain('export const STOP_GAP_MAX = 1.95;');
    expect(traffic).toContain('stopGap: number;');
    expect(traffic).toContain('const stopGap = c.stopGap ?? STOP_GAP_BASE;');
    expect(traffic).toContain('if (gap <= stopGap) return 0;');
    expect(traffic).not.toContain('const STOP_GAP = 1.6');
    expect(traffic.indexOf('queueStopGap(id)')).toBeGreaterThan(0);
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.24.0] - 2026-12-28');
    expect(changelog).toContain('| 59 | minor | v1.24.0 | Fila com espaçamento mais natural');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(changelog).toContain('[1.24.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.24.0');
  });
});
