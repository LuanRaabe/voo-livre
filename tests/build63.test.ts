// Build 63: comida próxima no minimapa e no mapa completo, casando
// com as setas do radar (mesma lista, mesmo limite e mesmas cores).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { FOOD_COLOR, foodCssColor } from '../src/gameplay/food';
import { FOOD_RADAR_COUNT } from '../src/gameplay/radar';
import { mapProject, minimapFoodPoints } from '../src/world/minimap';

const src = (f: string) => readFileSync(f, 'utf8');

describe('comida no mapa (build 63)', () => {
  test('a cor CSS da comida é a mesma do radar', () => {
    for (const kind of Object.keys(FOOD_COLOR)) {
      expect(foodCssColor(kind)).toBe('#' + FOOD_COLOR[kind].toString(16).padStart(6, '0'));
    }
    expect(foodCssColor('desconhecida')).toBe('#ffffff');
  });

  test('o radar aponta 5 comidas e o mapa usa o mesmo limite', () => {
    expect(FOOD_RADAR_COUNT).toBe(5);
    const main = src('src/main.ts');
    expect(main).toContain('import { Radar, FOOD_RADAR_COUNT }');
    expect(main).toContain('food.nearest(flight.x, flight.z, CONFIG.foodRadarRange, FOOD_RADAR_COUNT)');
    // O radar e o minimapa recebem a mesma lista do frame.
    expect(main).toContain('radar.update(radarFoods, camera, flight.x, flight.z);');
    expect(main).toContain('drawPlayerMinimap(minimapEl, currentManifest, { x: rx, z: rz, heading: rHeading }, radarFoods);');
  });

  test('no minimapa girado a comida à frente fica pra cima e a de trás pra baixo', () => {
    const player = { x: 0, z: 0, heading: 0 };
    const ps = minimapFoodPoints(player, [
      { kind: 'pizza', x: 0, z: 50 },
      { kind: 'fruta', x: -50, z: 0 },
      { kind: 'peixe', x: 0, z: -50 },
    ], 1, 100);
    const pizza = ps.find(p => p.kind === 'pizza')!;
    const fruta = ps.find(p => p.kind === 'fruta')!;
    const peixe = ps.find(p => p.kind === 'peixe')!;
    expect(pizza.x).toBeCloseTo(100, 6);
    expect(pizza.y).toBeCloseTo(50, 6);
    // direita da câmera = (-cos h, sin h): em h=0 é -x do mundo.
    expect(fruta.x).toBeCloseTo(150, 6);
    expect(fruta.y).toBeCloseTo(100, 6);
    expect(peixe.x).toBeCloseTo(100, 6);
    expect(peixe.y).toBeCloseTo(150, 6);
  });

  test('no minimapa a comida fora do círculo visível não entra', () => {
    const player = { x: 0, z: 0, heading: 0.9 };
    const inside = { kind: 'pizza', x: 90, z: 30 };
    const outside = { kind: 'peixe', x: -300, z: 200 };
    const ps = minimapFoodPoints(player, [inside, outside], 0.6, 96);
    expect(ps.map(p => p.kind)).toEqual(['pizza']);
  });

  test('no mapa completo a projeção é norte pra cima e escala com o zoom', () => {
    const center = mapProject(10, -20, 0.5, 800, 600, 10, -20);
    expect(center).toEqual({ x: 400, y: 300 });
    const east = mapProject(10, -20, 0.5, 800, 600, 110, -20);
    expect(east.x).toBeCloseTo(450, 6);
    expect(east.y).toBeCloseTo(300, 6);
    // +z (sul) fica pra baixo na tela.
    const south = mapProject(10, -20, 0.5, 800, 600, 10, 80);
    expect(south.x).toBeCloseTo(400, 6);
    expect(south.y).toBeCloseTo(350, 6);
    const zoomed = mapProject(10, -20, 1, 800, 600, 110, -20);
    expect(zoomed.x - 400).toBeCloseTo(100, 6);
  });

  test('minimapa, mapa completo e radar desenham/usam a mesma cor e a mesma lista', () => {
    const minimap = src('src/world/minimap.ts');
    expect(minimap).toContain("import { foodCssColor } from '../gameplay/food';");
    expect(minimap).toContain('minimapFoodPoints(player, foods, scale, half)');
    expect(minimap).toContain('g.fillStyle = foodCssColor(f.kind);');
    const mapView = src('src/ui/mapView.ts');
    expect(mapView).toContain("import { foodCssColor } from '../gameplay/food';");
    expect(mapView).toContain('open(manifest: CityManifest, player: MapPlayer, foods: readonly MapFood[] = [])');
    expect(mapView).toContain('mapProject(this.centerX, this.centerZ, scale, this.w, this.h, f.x, f.z)');
    expect(mapView).toContain('g.fillStyle = foodCssColor(f.kind);');
    const radar = src('src/gameplay/radar.ts');
    expect(radar).toContain('tri.style.color = foodCssColor(f.kind);');
    const main = src('src/main.ts');
    expect(main).toContain('mapView.open(currentManifest, { x: flight.x, z: flight.z, heading: flight.heading },\n    food.nearest(flight.x, flight.z, CONFIG.foodRadarRange, FOOD_RADAR_COUNT));');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.27.0'");
    expect(version).toContain('BUILD_NUMBER = 63');
    expect(JSON.parse(src('package.json')).version).toBe('1.27.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.27.0] - 2026-12-28');
    expect(changelog).toContain('| 63 | minor | v1.27.0 | Comida próxima no minimapa e no mapa completo |');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.27.0...HEAD');
    expect(changelog).toContain('[1.27.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.27.0');
  });
});
