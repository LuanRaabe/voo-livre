// Build 69: alfinete no mapa completo — toque/toque longo cria o
// marcador, com distância e rumo no HUD e no minimapa.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  mapProject, mapUnproject, pinDistance, pinRelativeBearing, formatMapDistance,
  minimapPinPoint, minimapProject, PIN_COLOR,
  addMapPin, pickMapPin, removeMapPin, nextMapPinIndex, MAX_MAP_PINS,
} from '../src/world/minimap';
import {
  filtersForMode, defaultMapFilters, toggleMapFilter, poiFilterId,
  MAP_FILTER_LABELS, MAP_FILTER_ORDER,
} from '../src/world/mapFilters';

const src = (f: string) => readFileSync(f, 'utf8');

describe('alfinete no mapa completo (build 69)', () => {
  test('o pixel do mapa vira ponto do mundo e volta pro mesmo pixel', () => {
    for (const [cx, cz, scale, sx, sy] of [
      [0, 0, 1, 400, 300],
      [10, -20, 0.5, 650, 180],
      [-300, 420, 2.4, 120, 610],
    ]) {
      const w = mapUnproject(cx, cz, scale, 800, 600, sx, sy);
      const p = mapProject(cx, cz, scale, 800, 600, w.x, w.z);
      expect(p.x).toBeCloseTo(sx, 6);
      expect(p.y).toBeCloseTo(sy, 6);
    }
    // O centro da tela é o centro do mapa; +x do mundo é a direita.
    expect(mapUnproject(10, 20, 1, 800, 600, 400, 300)).toEqual({ x: 10, z: 20 });
    const east = mapUnproject(0, 0, 2, 800, 600, 500, 300);
    expect(east.x).toBeCloseTo(50, 6);
    expect(east.z).toBeCloseTo(0, 6);
  });

  test('distância em metros e formato curto do HUD', () => {
    expect(pinDistance({ x: 0, z: 0 }, { x: 30, z: 40 })).toBeCloseTo(50, 6);
    expect(formatMapDistance(0)).toBe('0 m');
    expect(formatMapDistance(37.4)).toBe('37 m');
    expect(formatMapDistance(999.4)).toBe('999 m');
    expect(formatMapDistance(1000)).toBe('1,0 km');
    expect(formatMapDistance(2340)).toBe('2,3 km');
  });

  test('rumo relativo: frente 0, direita +π/2, esquerda -π/2, atrás ±π', () => {
    for (const h of [0, 0.7, Math.PI / 2, 2.3, -1.4]) {
      const player = { x: 15, z: -8, heading: h };
      const fwd = (d: number) => ({ x: 15 + Math.sin(h) * d, z: -8 + Math.cos(h) * d });
      // direita da câmera = (-cos h, sin h)
      const right = (d: number) => ({ x: 15 - Math.cos(h) * d, z: -8 + Math.sin(h) * d });
      expect(pinRelativeBearing(player, fwd(100))).toBeCloseTo(0, 6);
      expect(pinRelativeBearing(player, right(100))).toBeCloseTo(Math.PI / 2, 6);
      expect(pinRelativeBearing(player, right(-100))).toBeCloseTo(-Math.PI / 2, 6);
      expect(Math.abs(pinRelativeBearing(player, fwd(-100)))).toBeCloseTo(Math.PI, 6);
    }
  });

  test('no minimapa o alfinete acompanha o rumo e fica preso na borda se sair do círculo', () => {
    const player = { x: 0, z: 0, heading: 0 };
    const ahead = { x: 0, z: 60 };
    const p = minimapPinPoint(player, ahead, 1, 100, 8);
    expect(p.outside).toBe(false);
    expect(p.x).toBeCloseTo(100, 6);
    expect(p.y).toBeCloseTo(40, 6);
    // A mesma projeção do minimapa girado.
    expect(minimapPinPoint(player, { x: -30, z: 20 }, 1, 100)).toMatchObject(
      minimapProject(0, 0, 0, -30, 20, 1, 100));

    // Fora do círculo (300 m > raio visível 92 px): fica na borda, mesmo rumo.
    const far = minimapPinPoint(player, { x: 0, z: 300 }, 1, 100, 8);
    expect(far.outside).toBe(true);
    expect(far.x).toBeCloseTo(100, 6);
    expect(far.y).toBeCloseTo(8, 6);
    expect(Math.hypot(far.x - 100, far.y - 100)).toBeCloseTo(92, 6);
  });

  test('vários alfinetes: adiciona até o limite, escolhe pelo toque e cicla no HUD', () => {
    expect(MAX_MAP_PINS).toBe(8);
    let pins: { x: number; z: number }[] = [];
    for (let i = 0; i < MAX_MAP_PINS; i++) {
      const next = addMapPin(pins, { x: i * 100, z: 0 });
      expect(next).not.toBeNull();
      pins = next!;
    }
    expect(pins.length).toBe(MAX_MAP_PINS);
    expect(addMapPin(pins, { x: 999, z: 999 })).toBeNull();
    // Não altera a lista original.
    expect(addMapPin([{ x: 1, z: 2 }], { x: 3, z: 4 })).toEqual([{ x: 1, z: 2 }, { x: 3, z: 4 }]);

    // Escolha por toque: projeta e pega o alfinete mais próximo dentro do raio.
    const three = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 0, z: -100 }];
    const scale = 1, w = 800, h = 600, cx = 0, cz = 0;
    const p0 = mapProject(cx, cz, scale, w, h, 0, 0);
    const p1 = mapProject(cx, cz, scale, w, h, 100, 0);
    expect(pickMapPin(three, cx, cz, scale, w, h, p0.x, p0.y)).toBe(0);
    expect(pickMapPin(three, cx, cz, scale, w, h, p1.x + 10, p1.y)).toBe(1);
    expect(pickMapPin(three, cx, cz, scale, w, h, p0.x + 200, p0.y + 200)).toBe(-1);

    // Ciclo do chip do HUD: 0 -> 1 -> 2 -> 0 e -1 (nenhum) -> 0.
    expect(nextMapPinIndex(-1, 3)).toBe(0);
    expect(nextMapPinIndex(0, 3)).toBe(1);
    expect(nextMapPinIndex(2, 3)).toBe(0);
    expect(nextMapPinIndex(0, 0)).toBe(-1);

    // Remoção: tira só o índice pedido e ajusta o ativo.
    const base = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }];
    expect(removeMapPin(base, 1, 1)).toEqual({ pins: [{ x: 0, z: 0 }, { x: 20, z: 0 }], active: 1 });
    expect(removeMapPin(base, 2, 0)).toEqual({ pins: [{ x: 10, z: 0 }, { x: 20, z: 0 }], active: 1 });
    expect(removeMapPin(base, 0, 2)).toEqual({ pins: [{ x: 0, z: 0 }, { x: 10, z: 0 }], active: 0 });
    expect(removeMapPin(base, -1, 0)).toEqual({ pins: [{ x: 10, z: 0 }, { x: 20, z: 0 }], active: -1 });
    expect(removeMapPin([{ x: 5, z: 5 }], 0, 0)).toEqual({ pins: [], active: -1 });
    expect(removeMapPin(base, 1, 9).pins.length).toBe(3);
  });

  test('mapa, HUD, minimapa e dica usam os alfinetes', () => {
    const mapView = src('src/ui/mapView.ts');
    expect(mapView).toContain('mapUnproject(this.centerX, this.centerZ, this.scale(), this.w, this.h,');
    expect(mapView).toContain('const PIN_LONG_PRESS_MS = 450;');
    expect(mapView).toContain('const PIN_DRAG_PX = 7;');
    expect(mapView).toContain('setPins(pins: readonly MapPin[], active = -1)');
    expect(mapView).toContain('g.fillStyle = PIN_COLOR; g.fill();');
    expect(mapView).toContain('this.onPins?.(next.map(p => ({ ...p })), active);');
    expect(mapView).toContain('const hit = pickMapPin(this.pins, this.centerX, this.centerZ, this.scale(), this.w, this.h, sx, sy);');
    expect(mapView).toContain('this.pins.forEach((pin, i) => { if (i !== this.activePin) drawPin(pin, false); });');
    expect(mapView).toContain('const r = removeMapPin(this.pins, this.activePin, hit);');
    expect(mapView).toContain('this.placePinAt(press.x, press.y, true);');
    expect(mapView).toContain('const PIN_DOUBLE_TAP_MS = 350;');
    expect(mapView).toContain('now - this.lastPinTap.time <= PIN_DOUBLE_TAP_MS');

    const hud = src('src/ui/hud.ts');
    expect(hud).toContain('id="hud-pin"');
    expect(hud).toContain('setPin(text: string | null, arrowDeg = 0)');
    expect(hud).toContain('if (onPinCycle) this.pinEl.addEventListener(\'click\', onPinCycle);');
    expect(hud).toContain("this.pinArrowEl.style.transform = `rotate(${arrowDeg}deg)`;");

    const minimap = src('src/world/minimap.ts');
    expect(minimap).toContain(`export const PIN_COLOR = '${PIN_COLOR}';`);
    expect(minimap).toContain('export function drawMinimapPin(canvas: HTMLCanvasElement, player: MapPlayer, pin: MapPin)');
    expect(minimap).toContain('minimapPinPoint(player, pin, scale, half, Math.max(7, size * 0.055))');

    const main = src('src/main.ts');
    expect(main).toContain('let mapPins: MapPin[] = [];');
    expect(main).toContain('mapView.setPins(mapPins, activePin);');
    expect(main).toContain('if (activePinPoint) drawMinimapPin(minimapEl, { x: rx, z: rz, heading: rHeading }, activePinPoint);');
    expect(main).toContain("const label = mapPins.length > 1 ? `Alfinete ${activePin + 1}/${mapPins.length}` : 'Alfinete';");
    expect(main).toContain('hud.setPin(`${label} · ${formatMapDistance(pinDistance({ x: rx, z: rz }, activePinPoint))}`,');
    expect(main).toContain('pinRelativeBearing({ x: rx, z: rz, heading: rHeading }, activePinPoint) * 180 / Math.PI);');
    expect(main).toContain('function clearMapPins()');
    expect(main).toContain('clearMapPins();');
    expect(main).toContain('function cycleMapPin()');
    expect(main).toContain('selectPin: (index: number) => { selectMapPin(index); return activePin; },');
    // A linha antiga do minimapa (build 67) continua igual.
    expect(main).toContain('drawPlayerMinimap(minimapEl, currentManifest, { x: rx, z: rz, heading: rHeading }, radarFoods);');

    const html = src('src/ui/index.template.html');
    expect(html).toContain('toque ou segure para fixar um alfinete');
    expect(html).toContain('toque num alfinete para escolhê-lo no HUD');
    expect(html).toContain('toque duas vezes para removê-lo');
    expect(html).toContain('<div id="map-filters" role="group" aria-label="Filtros de marcadores"></div>');
    const css = src('src/ui/styles.css');
    expect(css).toContain('#hud-pin.show { display: flex; }');
    expect(css).toContain('pointer-events: auto; cursor: pointer; min-height: 0;');
  });

  test('marcadores do mapa usam contorno escuro para não sumir no fundo claro', () => {
    const mapView = src('src/ui/mapView.ts');
    // Comida e POIs do mapa completo: contorno escuro, sem contorno branco.
    expect(mapView).toContain("g.lineWidth = 2.2; g.strokeStyle = '#173042'; g.stroke();");
    expect(mapView).not.toContain("g.lineWidth = 1.6; g.strokeStyle = '#fff'; g.stroke();");
    expect(mapView).not.toContain("g.lineWidth = 2; g.strokeStyle = reserved ? '#173042' : '#fff'; g.stroke();");

    const minimap = src('src/world/minimap.ts');
    expect(minimap).toContain("g.strokeStyle = '#173042';\n  g.lineWidth = 1.5;");
    expect(minimap).toContain("g.strokeStyle = '#173042';\n  g.lineWidth = 1.8;");
    // O alfinete do minimapa trocou o contorno branco por escuro.
    expect(minimap).toContain("g.lineWidth = 1.8; g.strokeStyle = '#173042'; g.stroke();");
    // Preview do menu: todos os POIs com contorno escuro, não só os reservados.
    expect(minimap).toContain("g.lineWidth = 1.2; g.strokeStyle = '#173042'; g.stroke();");
    expect(minimap).not.toContain('if (reserved) { g.lineWidth = 1.2; g.strokeStyle = \'#173042\'; g.stroke(); }');
  });

  test('seta de comida do radar fica opaca e com contorno escuro mesmo na tela', () => {
    const radar = src('src/gameplay/radar.ts');
    expect(radar).toContain("el.style.opacity = '1';");
    expect(radar).not.toContain("'0.55'");
    const css = src('src/ui/styles.css');
    expect(css).toContain('text-shadow: -1px -1px 0 #173042, 1px -1px 0 #173042, -1px 1px 0 #173042, 1px 1px 0 #173042,');
  });

  test('filtros do mapa: cada modo mostra só os que fazem sentido', () => {
    expect(MAP_FILTER_ORDER).toEqual(['food', 'pins', 'poi', 'nest', 'goal']);
    expect(MAP_FILTER_LABELS).toEqual({
      food: 'Comida', pins: 'Marcadores personalizados', poi: 'Locais de interesse',
      nest: 'Ninho', goal: 'Objetivo',
    });
    expect(filtersForMode('livre')).toEqual(['food', 'pins', 'poi']);
    expect(filtersForMode('historia')).toEqual(['pins', 'poi', 'nest', 'goal']);
    expect(filtersForMode('livre')).not.toContain('nest');
    expect(filtersForMode('livre')).not.toContain('goal');
    expect(filtersForMode('historia')).not.toContain('food');

    const base = defaultMapFilters();
    expect(base).toEqual({ food: true, pins: true, poi: true, nest: true, goal: true });
    const off = toggleMapFilter(base, 'food');
    expect(off.food).toBe(false);
    expect(base.food).toBe(true); // não altera o objeto original
    expect(toggleMapFilter(off, 'food').food).toBe(true);

    expect(poiFilterId('historia-ninho')).toBe('nest');
    expect(poiFilterId('historia-missao')).toBe('goal');
    expect(poiFilterId('historia-parceiro')).toBe('goal');
    expect(poiFilterId('mercado')).toBe('poi');
    expect(poiFilterId('praca')).toBe('poi');

    const mapView = src('src/ui/mapView.ts');
    expect(mapView).toContain("import {\n  MAP_FILTER_LABELS, defaultMapFilters, filtersForMode, poiFilterId, toggleMapFilter,\n  type MapFilterId, type MapFilters,\n} from '../world/mapFilters';");
    expect(mapView).toContain('setMode(mode: GameMode)');
    expect(mapView).toContain('private renderFilterMenu()');
    expect(mapView).toContain("el.innerHTML = '';");
    expect(mapView).toContain('document.createElement(\'button\')');
    expect(mapView).toContain("b.setAttribute('aria-pressed', this.filters[id] ? 'true' : 'false');");
    expect(mapView).toContain('if (this.mode === \'livre\' && this.filters.food) for (const f of this.foods) {');
    expect(mapView).toContain('const fid = poiFilterId(poi.kind);\n      if (!visibleFilters.includes(fid) || !this.filters[fid]) continue;');
    expect(mapView).toContain('if (this.filters.pins) {\n      this.pins.forEach');
    expect(mapView).toContain('if (!this.filters.pins) return;');
    expect(mapView).toContain('this.renderFilterMenu();\n    this.lastPinTap = null;');

    const main = src('src/main.ts');
    expect(main).toContain("mapView.setMode(currentSel?.mode === 'historia' ? 'historia' : 'livre');");
    const css = src('src/ui/styles.css');
    expect(css).toContain('#map-filters { position: absolute; left: 12px;');
    expect(css).toContain('.map-filter.off {');
    expect(css).toContain('.dot-pins { background: #b56bff; }');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.31.0'");
    expect(version).toContain('BUILD_NUMBER = 69');
    expect(JSON.parse(src('package.json')).version).toBe('1.31.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.31.0] - 2026-12-28');
    expect(changelog).toContain('| 69 | minor | v1.31.0 | Alfinete no mapa completo (marcador com distância e rumo no HUD e no minimapa) |');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.31.0...HEAD');
    expect(changelog).toContain('[1.31.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.31.0');
  });
});
