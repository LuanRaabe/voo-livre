// Build 80: alfinete no mapa completo (PR #35 do Freebuff,
// renumerada de build 69/v1.31.0) — toque/toque longo cria o
// marcador, com distância e rumo no HUD e no minimapa; categoria
// 'pins' nos chips de filtro da build 73; contraste escuro dos
// marcadores e seta de comida do radar sempre opaca.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import {
  mapProject, mapUnproject, pinDistance, pinRelativeBearing,
  minimapPinPoint, minimapProject, PIN_COLOR,
  addMapPin, pickMapPin, removeMapPin, nextMapPinIndex, MAX_MAP_PINS,
} from '../src/world/minimap';
import {
  filtersForMode, defaultMapFilters, toggleMapFilter, formatMapDistance,
  MAP_FILTER_LABELS, MAP_FILTER_ORDER,
} from '../src/world/mapFilters';

const src = (path: string) => readProjectSource(path);

describe('alfinete no mapa completo (build 80)', () => {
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
      const right = (d: number) => ({ x: 15 - Math.cos(h) * d, z: -8 + Math.sin(h) * d });
      expect(pinRelativeBearing(player, fwd(100))).toBeCloseTo(0, 6);
      expect(pinRelativeBearing(player, right(100))).toBeCloseTo(Math.PI / 2, 6);
      expect(pinRelativeBearing(player, right(-100))).toBeCloseTo(-Math.PI / 2, 6);
      expect(Math.abs(pinRelativeBearing(player, fwd(-100)))).toBeCloseTo(Math.PI, 6);
    }
  });

  test('no minimapa o alfinete acompanha o rumo e fica preso na borda', () => {
    const player = { x: 0, z: 0, heading: 0 };
    const p = minimapPinPoint(player, { x: 0, z: 60 }, 1, 100, 8);
    expect(p.outside).toBe(false);
    expect(p.x).toBeCloseTo(100, 6);
    expect(p.y).toBeCloseTo(40, 6);
    expect(minimapPinPoint(player, { x: -30, z: 20 }, 1, 100)).toMatchObject(
      minimapProject(0, 0, 0, -30, 20, 1, 100));
    const far = minimapPinPoint(player, { x: 0, z: 300 }, 1, 100, 8);
    expect(far.outside).toBe(true);
    expect(far.x).toBeCloseTo(100, 6);
    expect(far.y).toBeCloseTo(8, 6);
    expect(Math.hypot(far.x - 100, far.y - 100)).toBeCloseTo(92, 6);
  });

  test('vários alfinetes: limite, escolha pelo toque, ciclo e remoção', () => {
    expect(MAX_MAP_PINS).toBe(8);
    let pins: { x: number; z: number }[] = [];
    for (let i = 0; i < MAX_MAP_PINS; i++) {
      const next = addMapPin(pins, { x: i * 100, z: 0 });
      expect(next).not.toBeNull();
      pins = next!;
    }
    expect(addMapPin(pins, { x: 999, z: 999 })).toBeNull();
    expect(addMapPin([{ x: 1, z: 2 }], { x: 3, z: 4 }))
      .toEqual([{ x: 1, z: 2 }, { x: 3, z: 4 }]);

    const three = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 0, z: -100 }];
    const p0 = mapProject(0, 0, 1, 800, 600, 0, 0);
    const p1 = mapProject(0, 0, 1, 800, 600, 100, 0);
    expect(pickMapPin(three, 0, 0, 1, 800, 600, p0.x, p0.y)).toBe(0);
    expect(pickMapPin(three, 0, 0, 1, 800, 600, p1.x + 10, p1.y)).toBe(1);
    expect(pickMapPin(three, 0, 0, 1, 800, 600, p0.x + 200, p0.y + 200)).toBe(-1);

    expect(nextMapPinIndex(-1, 3)).toBe(0);
    expect(nextMapPinIndex(0, 3)).toBe(1);
    expect(nextMapPinIndex(2, 3)).toBe(0);
    expect(nextMapPinIndex(0, 0)).toBe(-1);

    const base = [{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 20, z: 0 }];
    expect(removeMapPin(base, 1, 1)).toEqual({ pins: [{ x: 0, z: 0 }, { x: 20, z: 0 }], active: 1 });
    expect(removeMapPin(base, 2, 0)).toEqual({ pins: [{ x: 10, z: 0 }, { x: 20, z: 0 }], active: 1 });
    expect(removeMapPin(base, 0, 2)).toEqual({ pins: [{ x: 0, z: 0 }, { x: 10, z: 0 }], active: 0 });
    expect(removeMapPin(base, -1, 0)).toEqual({ pins: [{ x: 10, z: 0 }, { x: 20, z: 0 }], active: -1 });
    expect(removeMapPin([{ x: 5, z: 5 }], 0, 0)).toEqual({ pins: [], active: -1 });
    expect(removeMapPin(base, 1, 9).pins.length).toBe(3);
  });

  test('categoria pins nos chips dos dois modos, padrão ligado', () => {
    expect(MAP_FILTER_ORDER).toContain('pins');
    expect(MAP_FILTER_LABELS.pins).toBe('Alfinetes');
    expect(filtersForMode('livre')).toEqual(['food', 'poi', 'pins']);
    expect(filtersForMode('historia')).toEqual(
      ['mission', 'places', 'partner', 'poi', 'pins']);
    const base = defaultMapFilters();
    expect(base.pins).toBe(true);
    expect(toggleMapFilter(base, 'pins').pins).toBe(false);
    expect(base.pins).toBe(true);
  });

  test('mapa, HUD, minimapa e dica usam os alfinetes', () => {
    const mapView = src('src/ui/mapView.ts');
    expect(mapView).toContain('const PIN_LONG_PRESS_MS = 450;');
    expect(mapView).toContain('const PIN_DRAG_PX = 7;');
    expect(mapView).toContain('const PIN_DOUBLE_TAP_MS = 350;');
    expect(mapView).toContain('setPins(pins: readonly MapPin[], active = -1)');
    expect(mapView).toContain('if (!this.filters.pins) return;');
    expect(mapView).toContain('const hit = pickMapPin(this.pins, this.centerX, this.centerZ, this.scale(), this.w, this.h, sx, sy);');
    expect(mapView).toContain('const r = removeMapPin(this.pins, this.activePin, hit);');
    expect(mapView).toContain('this.placePinAt(press.x, press.y, true);');
    expect(mapView).toContain('now - this.lastPinTap.time <= PIN_DOUBLE_TAP_MS');
    expect(mapView).toContain('this.pins.forEach((pin, i) => { if (i !== this.activePin) drawPin(pin, false); });');

    const hud = src('src/ui/hud.ts');
    expect(hud).toContain('id="hud-pin"');
    expect(hud).toContain('setPin(text: string | null, arrowDeg = 0)');
    expect(hud).toContain("if (onPinCycle) this.pinEl.addEventListener('click', onPinCycle);");

    const minimap = src('src/world/minimap.ts');
    expect(minimap).toContain(`export const PIN_COLOR = '${PIN_COLOR}';`);
    expect(minimap).toContain('export function drawMinimapPin(canvas: HTMLCanvasElement, player: MapPlayer, pin: MapPin)');

    const mapController = src('src/ui/gameMapController.ts');
    const renderer = src('src/gameplay/gameRenderer.ts');
    const probe = src('src/debug/registerGameProbe.ts');
    expect(mapController).toContain('let mapPins: MapPin[] = [];');
    expect(mapController).toContain('mapView.setPins(mapPins, options.session.activePin);');
    expect(renderer).toContain('const activePinPoint = context.mapFilters.pins && context.session.activePin >= 0 ? context.mapPins[context.session.activePin] : null;');
    expect(renderer).toContain('if (activePinPoint) context.drawMinimapPin(context.minimapEl, { x: rx, z: rz, heading: rHeading }, activePinPoint);');
    expect(renderer).toContain("const label = context.mapPins.length > 1 ? `Alfinete ${context.session.activePin + 1}/${context.mapPins.length}` : 'Alfinete';");
    expect(mapController).toContain('function clearMapPins()');
    expect(mapController).toContain('function cycleMapPin()');
    expect(probe).toContain('selectPin: (index: number) => { context.selectMapPin(index); return context.session.activePin; },');

    const html = src('src/ui/index.template.html');
    expect(html).toContain('toque ou segure para fixar um alfinete');
    expect(html).toContain('toque duas vezes para removê-lo');
    const css = src('src/ui/styles.css');
    expect(css).toContain('#hud-pin.show { display: flex; }');
  });

  test('contraste: marcadores com contorno escuro, radar opaco', () => {
    const minimap = src('src/world/minimap.ts');
    // Preview: todos os POIs com contorno escuro, não só reservados.
    expect(minimap).toContain("g.lineWidth = 1.2; g.strokeStyle = '#173042'; g.stroke();");
    expect(minimap).not.toContain("if (reserved) { g.lineWidth = 1.2;");
    // Minimapa sem marcadores: contorno escuro em vez de branco.
    expect(minimap).toContain("g.strokeStyle = '#173042';\n    g.lineWidth = 1.5;");
    const radar = src('src/gameplay/radar.ts');
    expect(radar).toContain("el.style.opacity = '1';");
    expect(radar).not.toContain("'0.55'");
    const css = src('src/ui/styles.css');
    expect(css).toContain('text-shadow: -1px -1px 0 #173042, 1px -1px 0 #173042, -1px 1px 0 #173042, 1px 1px 0 #173042,');
  });

  test('versão build 80 / v1.37.0', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.1'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.37.0] - 2026-12-29');
    expect(changelog).toContain('| 80 | minor | v1.37.0 |');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.51.1...HEAD');
  });
});
