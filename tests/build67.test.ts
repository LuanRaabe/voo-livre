// Build 67: comida próxima no minimapa e no mapa completo, casando
// com as setas do radar (mesma lista e mesmas cores). No merge da
// pilha da História (builds 69–78) os pontos de comida passaram a
// entrar como marcadores filtráveis (world/mapFilters.ts, build 75):
// o teste acompanha a API nova sem perder a intenção original.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { FOOD_COLOR, foodCssColor } from '../src/gameplay/food';
import { minimapProject } from '../src/world/minimap';
import { visibleMarkers, defaultMapFilters } from '../src/world/mapFilters';

const src = (path: string) => readProjectSource(path);

describe('comida no mapa (build 67)', () => {
  test('a cor CSS da comida é a mesma do radar', () => {
    for (const kind of Object.keys(FOOD_COLOR)) {
      expect(foodCssColor(kind)).toBe('#' + FOOD_COLOR[kind].toString(16).padStart(6, '0'));
    }
    expect(foodCssColor('desconhecida')).toBe('#ffffff');
  });

  test('o radar aponta 5 comidas e o mapa usa a mesma lista do frame', () => {
    const renderer = src('src/gameplay/gameRenderer.ts');
    const mapController = src('src/ui/gameMapController.ts');
    expect(renderer).toContain('context.food.nearest(context.flight.x, context.flight.z, context.CONFIG.foodRadarRange, 5)');
    expect(mapController).toContain('buildMapMarkers(40)');
    expect(mapController).toContain("category: 'food'");
    expect(mapController).toContain("color: '#' + options.foodColor[item.kind].toString(16).padStart(6, '0')");
  });

  test('no minimapa girado a comida à frente fica pra cima e a de trás pra baixo', () => {
    // heading 0: avanço = +z pra cima da tela; direita da câmera = -x.
    const pizza = minimapProject(0, 0, 0, 0, 50, 1, 100);
    const fruta = minimapProject(0, 0, 0, -50, 0, 1, 100);
    const peixe = minimapProject(0, 0, 0, 0, -50, 1, 100);
    expect(pizza.x).toBeCloseTo(100, 6);
    expect(pizza.y).toBeCloseTo(50, 6);
    expect(fruta.x).toBeCloseTo(150, 6);
    expect(fruta.y).toBeCloseTo(100, 6);
    expect(peixe.x).toBeCloseTo(100, 6);
    expect(peixe.y).toBeCloseTo(150, 6);
  });

  test('filtro de comida desligado esconde os marcadores de comida', () => {
    const markers = [
      { x: 10, z: 0, category: 'food' as const, name: 'pizza' },
      { x: 20, z: 0, category: 'poi' as const, name: 'Píer' },
    ];
    expect(visibleMarkers(markers, defaultMapFilters()).length).toBe(2);
    const off = { ...defaultMapFilters(), food: false };
    expect(visibleMarkers(markers, off).map(m => m.name)).toEqual(['Píer']);
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.1'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.29.0] - 2026-12-28');
    expect(changelog).toContain('| 67 | minor | v1.29.0 | Comida próxima no minimapa e no mapa completo');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.51.1...HEAD');
    expect(changelog).toContain('[1.29.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.29.0');
  });
});
