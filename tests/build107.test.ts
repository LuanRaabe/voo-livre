// Build 107 (v1.49.2): zip 37 do Luan — setas do alfinete/radar em SVG,
// toast mais alto, entrega só em terra seca e props de rua na grade real.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (path: string) => readProjectSource(path);

describe('versão (build 107)', () => {
  test('versão e build batem com package.json e CHANGELOG', () => {
    expect(BUILD_NUMBER).toBe(110);
    expect(VERSION).toBe('1.51.1');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    expect(src('CHANGELOG.md')).toContain('Build 107');
  });
});

describe('setas e toast (build 107)', () => {
  test('alfinete do HUD e radar usam seta SVG', () => {
    expect(src('src/ui/hud.ts')).toContain('<span id="hud-pin-arrow"><svg viewBox="0 0 24 24"');
    expect(src('src/ui/hud.ts')).not.toContain('<span id="hud-pin-arrow">▲</span>');
    expect(src('src/gameplay/radar.ts')).toContain('<span class="ra-tri"><svg viewBox="0 0 24 24"');
    expect(src('src/gameplay/radar.ts')).not.toContain('<span class="ra-tri">▲</span>');
  });

  test('toast sobe e fica acima da cena', () => {
    const css = src('src/ui/styles.css');
    expect(css).toContain('#toast { position: absolute; top: clamp(148px, 38%, 220px);');
    expect(css).toContain('z-index: 12;');
    expect(css).toContain('#hud-pin-arrow { display: inline-flex;');
    expect(css).toContain('.ra-tri { width: 22px; height: 22px;');
  });

  test('HUD ainda esconde o placar no modo História', () => {
    expect(src('src/ui/hud.ts')).toContain('setStatsVisible(v: boolean)');
    expect(src('src/gameplay/gameSession.ts')).toContain("context.hud.setStatsVisible(sel.mode !== 'historia');");
  });
});

describe('entrega em terra seca (build 107)', () => {
  test('ponto só cai em célula segura, com espiral e reserva', () => {
    const dm = src('src/gameplay/deliveryMission.ts');
    expect(dm).toContain('private isSafeLand(cell: CellChar): boolean');
    expect(dm).toContain("return cell === 'S' || cell === 'P' || cell === 'E' || cell === 'A' || cell === 'I';");
    expect(dm).toContain('for (let i = 0; i < 64; i++)');
    expect(dm).toContain('for (let r = 16; r <= 320; r += 12)');
    expect(dm).toContain('if (!this.isSafeLand(cellAt(x, z))) continue;');
  });
});

describe('props de rua na grade real (build 107)', () => {
  test('varre a cada 12 m, só em pista e cruzamentos reais', () => {
    const props = src('src/world/streetProps.ts');
    expect(props).toContain('const cellSize = c.cellSize;');
    expect(props).toContain('const step = 3;');
    expect(props).toContain('gx += step');
    expect(props).toContain('gz += step');
    expect(props).toContain("if (cell !== 'V') continue;");
    expect(props).toContain("const isRoad = (v: CellChar) => v === 'V' || v === 'X';");
    expect(props).toContain("if (cell === 'V' && isRoad(rN) && isRoad(rS) && isRoad(rE) && isRoad(rW) && hash % 11 === 0)");
  });
});
