// Build 69: trilha de voo recente no mapa completo — amostra por
// distância mínima, teto de pontos, recomeço em salto grande e desenho
// no mapa completo.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  createFlightTrail, pushFlightTrail, resetFlightTrail,
  TRAIL_MAX_POINTS, TRAIL_MIN_STEP, TRAIL_RESET_JUMP,
} from '../src/world/flightTrail';

const src = (f: string) => readFileSync(f, 'utf8');

describe('trilha de voo no mapa completo (build 69)', () => {
  test('guarda a primeira posição e só amostra depois do passo mínimo', () => {
    const trail = createFlightTrail();
    expect(trail.points).toEqual([]);
    expect(pushFlightTrail(trail, 10, 20)).toBe(true);
    expect(trail.points).toEqual([{ x: 10, z: 20 }]);
    // Parado ou andando menos que o passo mínimo não adiciona ponto.
    expect(pushFlightTrail(trail, 10, 20)).toBe(false);
    expect(pushFlightTrail(trail, 10 + TRAIL_MIN_STEP - 0.5, 20)).toBe(false);
    expect(pushFlightTrail(trail, 10 + TRAIL_MIN_STEP, 20)).toBe(true);
    expect(trail.points.length).toBe(2);
    expect(trail.points[1].x).toBeCloseTo(16, 6);
  });

  test('descarta posições inválidas (NaN/infinito)', () => {
    const trail = createFlightTrail();
    expect(pushFlightTrail(trail, NaN, 0)).toBe(false);
    expect(pushFlightTrail(trail, 0, Infinity)).toBe(false);
    expect(trail.points.length).toBe(0);
  });

  test('guarda só os últimos pontos e mantém o mais recente', () => {
    const trail = createFlightTrail();
    for (let i = 0; i < TRAIL_MAX_POINTS + 25; i++) pushFlightTrail(trail, i * 10, 0);
    expect(trail.points.length).toBe(TRAIL_MAX_POINTS);
    expect(trail.points[0]).toEqual({ x: 250, z: 0 });
    expect(trail.points[trail.points.length - 1]).toEqual({ x: (TRAIL_MAX_POINTS - 1 + 25) * 10, z: 0 });
  });

  test('salto maior que o limite recomeça a trilha no ponto novo', () => {
    const trail = createFlightTrail();
    pushFlightTrail(trail, 0, 0);
    pushFlightTrail(trail, 10, 0);
    expect(trail.points.length).toBe(2);
    expect(pushFlightTrail(trail, 10 + TRAIL_RESET_JUMP + 1, 0)).toBe(true);
    expect(trail.points).toEqual([{ x: 10 + TRAIL_RESET_JUMP + 1, z: 0 }]);
  });

  test('reset limpa a trilha', () => {
    const trail = createFlightTrail();
    pushFlightTrail(trail, 0, 0);
    pushFlightTrail(trail, 20, 0);
    resetFlightTrail(trail);
    expect(trail.points).toEqual([]);
  });

  test('mapa, main e estado usam a trilha', () => {
    const mapView = src('src/ui/mapView.ts');
    expect(mapView).toContain('private trail: MapPin[] = [];');
    expect(mapView).toContain('setTrail(points: readonly MapPin[])');
    expect(mapView).toContain('this.trail = points.map(p => ({ x: p.x, z: p.z }));');
    expect(mapView).toContain("g.lineWidth = 2.4; g.strokeStyle = '#fff3bf'; g.stroke();");
    expect(mapView).toContain('foodCount: this.foods.length, trailCount: this.trail.length,');
    // A linha antiga do minimapa (build 67) e a assinatura de open continuam iguais.
    expect(mapView).toContain('open(manifest: CityManifest, player: MapPlayer, foods: readonly MapFood[] = [])');

    const main = src('src/main.ts');
    expect(main).toContain("import { createFlightTrail, pushFlightTrail, resetFlightTrail } from './world/flightTrail';");
    expect(main).toContain('const flightTrail = createFlightTrail();');
    expect(main).toContain('mapView.setTrail(flightTrail.points);');
    expect(main).toContain('pushFlightTrail(flightTrail, flight.x, flight.z);');
    expect(main).toContain('resetFlightTrail(flightTrail); mapView.setTrail(flightTrail.points);');
    expect(main).toContain('trail: () => flightTrail.points.map(p => ({ ...p })),');
    expect(main).toContain('drawPlayerMinimap(minimapEl, currentManifest, { x: rx, z: rz, heading: rHeading }, radarFoods);');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.31.0'");
    expect(version).toContain('BUILD_NUMBER = 69');
    expect(JSON.parse(src('package.json')).version).toBe('1.31.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.31.0] - 2026-12-28');
    expect(changelog).toContain('| 69 | minor | v1.31.0 | Trilha de voo recente no mapa completo |');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.31.0...HEAD');
    expect(changelog).toContain('[1.31.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.31.0');
  });
});
