// Build 73: filtrar tudo no mapa — chips por categoria no mapa
// completo, minimapa com o essencial do filtro ativo e a missão
// atual sempre (nome + distância no mapa completo). Base do
// Freebuff: categorias da PR #35 e comida no mapa da PR #31,
// adaptadas pra História (missão atual, correio, parceiro ao vivo).
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import {
  MAP_FILTER_LABELS, defaultMapFilters, filtersForMode, formatMapDistance,
  poiFilterId, toggleMapFilter, visibleMarkers, type MapMarker,
} from '../src/world/mapFilters';
import { clampToMinimapCircle } from '../src/world/minimap';

const src = (path: string) => readProjectSource(path);

describe('filtros do mapa (build 73)', () => {
  test('cada modo mostra só os filtros que fazem sentido', () => {
    // História sem fome: nada de comida; tem missão/ninho/parceiro.
    expect(filtersForMode('historia')).toEqual(
      ['mission', 'places', 'partner', 'poi', 'pins']);
    expect(filtersForMode('livre')).toEqual(['food', 'poi', 'pins']);
    for (const id of filtersForMode('historia'))
      expect(MAP_FILTER_LABELS[id].length).toBeGreaterThan(0);
  });

  test('padrão tudo ligado; toggle não muta o original', () => {
    const f = defaultMapFilters();
    expect(Object.values(f).every(Boolean)).toBe(true);
    const g = toggleMapFilter(f, 'poi');
    expect(g.poi).toBe(false);
    expect(f.poi).toBe(true);
    expect(toggleMapFilter(g, 'poi').poi).toBe(true);
  });

  test('POI cai na categoria certa', () => {
    expect(poiFilterId('historia-missao')).toBe('mission');
    expect(poiFilterId('historia-ninho')).toBe('places');
    expect(poiFilterId('historia-parceiro')).toBe('places');
    expect(poiFilterId('mercado')).toBe('poi');
    expect(poiFilterId('parque')).toBe('poi');
  });

  test('missão atual passa mesmo com filtro de missões desligado no minimapa', () => {
    const markers: MapMarker[] = [
      { x: 0, z: 0, category: 'mission', name: 'Correio', current: true },
      { x: 10, z: 0, category: 'mission', name: 'Missões da feira' },
      { x: 20, z: 0, category: 'poi', name: 'Mercado' },
      { x: 30, z: 0, category: 'food', name: 'pizza' },
    ];
    const off = { ...defaultMapFilters(), mission: false, food: false };
    // Mapa completo respeita o filtro à risca.
    expect(visibleMarkers(markers, off).map(m => m.name)).toEqual(['Mercado']);
    // Minimapa: missão atual sempre, resto pelo filtro.
    expect(visibleMarkers(markers, off, { missionAlways: true })
      .map(m => m.name)).toEqual(['Correio', 'Mercado']);
  });

  test('missão fora do círculo prende na borda, na direção certa', () => {
    const inside = clampToMinimapCircle(120, 90, 96, 88);
    expect(inside).toEqual({ x: 120, y: 90, clamped: false });
    const far = clampToMinimapCircle(96, -400, 96, 88); // bem à frente
    expect(far.clamped).toBe(true);
    expect(far.x).toBeCloseTo(96);
    expect(far.y).toBeCloseTo(96 - 88);
    const diag = clampToMinimapCircle(496, 496, 96, 88);
    expect(Math.hypot(diag.x - 96, diag.y - 96)).toBeCloseTo(88);
  });

  test('distância legível em m e km', () => {
    expect(formatMapDistance(0)).toBe('0 m');
    expect(formatMapDistance(342.6)).toBe('343 m');
    expect(formatMapDistance(999)).toBe('999 m');
    expect(formatMapDistance(1234)).toBe('1,2 km');
    expect(formatMapDistance(9216)).toBe('9,2 km');
  });

  test('mapa completo tem chips e missão com nome/distância; minimapa filtra', () => {
    const mapView = src('src/ui/mapView.ts');
    expect(mapView).toContain('renderFilterMenu');
    expect(mapView).toContain('formatMapDistance');
    expect(src('src/ui/index.template.html')).toContain('id="map-filters"');
    expect(src('src/ui/styles.css')).toContain('.map-filter.off');
    const mapController = src('src/ui/gameMapController.ts');
    const renderer = src('src/gameplay/gameRenderer.ts');
    expect(mapController).toContain('buildMapMarkers');
    expect(renderer).toContain('missionAlways: true');
    // Comida só no Livre; parceiro e objetivo só na História.
    expect(mapController).toContain("category: 'partner'");
    expect(mapController).toContain('current: true');
  });

  test('versão build 73 / v1.31.0', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.33.0] - 2026-12-28');
    expect(changelog).toContain('Build 75');
  });
});
