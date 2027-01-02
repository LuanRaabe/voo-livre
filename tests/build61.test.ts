// Build 61: bots determinísticos pela seed — bots.ts não usa mais
// Math.random(); os sorteios do bot de chão vêm de um Rng com seed
// (mesmo de src/core/rng.ts), com padrão determinístico e reseed pela
// cidade no main.ts.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { Rng } from '../src/core/rng';
import { BOT_DEFAULT_SEED, groundBotSpot } from '../src/birds/bots';

const src = (path: string) => readProjectSource(path);
const rngOf = (seed: string | number) => {
  const r = new Rng(seed);
  return () => r.next();
};

describe('groundBotSpot (build 61)', () => {
  test('é determinístico pela seed', () => {
    const a = groundBotSpot(rngOf('centro:centro-01'), 100, -40);
    const b = groundBotSpot(rngOf('centro:centro-01'), 100, -40);
    expect(a).toEqual(b);
    // Sequência de vários ressorts também bate com a mesma seed.
    const seq = (seed: string) => {
      const rng = rngOf(seed);
      return Array.from({ length: 10 }, () => groundBotSpot(rng, 0, 0));
    };
    expect(seq('orla:fortaleza-01')).toEqual(seq('orla:fortaleza-01'));
    expect(seq('orla:fortaleza-01')).not.toEqual(seq('centro:centro-01'));
  });

  test('fica perto do jogador (9 a 21 m) e respeita rumo/pausa', () => {
    for (let i = 0; i < 200; i++) {
      const rng = rngOf(i);
      const px = (i % 7) * 30 - 90, pz = (i % 5) * 40 - 80;
      const s = groundBotSpot(rng, px, pz);
      const d = Math.hypot(s.gx - px, s.gz - pz);
      expect(d).toBeGreaterThanOrEqual(9 - 1e-9);
      expect(d).toBeLessThanOrEqual(21 + 1e-9);
      expect(s.heading).toBeGreaterThanOrEqual(0);
      expect(s.heading).toBeLessThan(Math.PI * 2);
      expect(s.cycleT).toBeGreaterThanOrEqual(25);
      expect(s.cycleT).toBeLessThanOrEqual(80);
    }
  });

  test('cobre a faixa toda: ângulos, distâncias e pausas variam', () => {
    const rng = rngOf('orla:fortaleza-01');
    let minD = Infinity, maxD = -Infinity, minT = Infinity, maxT = -Infinity;
    const quadrants = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const s = groundBotSpot(rng, 0, 0);
      const d = Math.hypot(s.gx, s.gz);
      minD = Math.min(minD, d); maxD = Math.max(maxD, d);
      minT = Math.min(minT, s.cycleT); maxT = Math.max(maxT, s.cycleT);
      quadrants.add((Math.atan2(s.gz, s.gx) + Math.PI * 2) % (Math.PI * 2) < Math.PI ? 1 : 2);
      quadrants.add((Math.atan2(s.gz, s.gx) + Math.PI * 2) % Math.PI < Math.PI / 2 ? 3 : 4);
    }
    expect(maxD - minD).toBeGreaterThan(10);
    expect(maxT - minT).toBeGreaterThan(45);
    expect(quadrants.size).toBe(4);
    // Começa perto do mínimo? Não precisa: só a cobertura dos extremos.
    expect(minD).toBeLessThan(10.5);
    expect(maxD).toBeGreaterThan(19.5);
  });

  test('seed padrão é estável e documentada', () => {
    expect(BOT_DEFAULT_SEED).toBe('voo-livre:bots');
    expect(BOT_DEFAULT_SEED.length).toBeGreaterThan(0);
  });
});

describe('código dos bots (build 61)', () => {
  test('bots.ts não usa Math.random e usa o Rng', () => {
    const bots = src('src/birds/bots.ts');
    expect(bots).not.toContain('Math.random');
    expect(bots).toContain("import { Rng } from '../core/rng';");
    expect(bots).toContain('export function groundBotSpot(');
    expect(bots).toContain('reseed(seed: string | number)');
    expect(bots).toContain('createIdleState(this.rng)');
    expect(bots).toContain('groundBotSpot(this.rng, px, pz)');
    expect(bots.indexOf('this.rng = this.makeRng(seed);'))
      .toBeLessThan(bots.indexOf('for (let i = 0; i < count; i++)'));
  });

  test('main.ts passa a seed da cidade para os bots', () => {
    const session = src('src/gameplay/gameSession.ts');
    expect(session).toContain("context.bots?.reseed(manifest.pattern + ':' + manifest.seed)");
    expect(session.indexOf('context.bots?.reseed('))
      .toBeGreaterThan(session.indexOf('context.currentManifest = manifest'));
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.1'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.25.1] - 2026-12-28');
    expect(changelog).toContain('| 61 | patch | v1.25.1 | Bots determinísticos pela seed');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.51.1...HEAD');
    expect(changelog).toContain('[1.25.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.25.1');
  });
});
