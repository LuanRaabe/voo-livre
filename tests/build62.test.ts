// Build 62: combo de acertos — acertar cocô em sequência (dentro de
// 6 s) multiplica os pontos até 4×, com aviso "Combo xN" no HUD.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import {
  COMBO_MAX_MULTIPLIER, COMBO_WINDOW,
  comboActive, comboLabel, comboMultiplier, createComboState,
  registerPoopHit, resetCombo,
} from '../src/gameplay/combo';

const src = (path: string) => readProjectSource(path);

describe('combo de acertos (build 62)', () => {
  test('o primeiro acerto vale 1× e abre a sequência', () => {
    const s = createComboState();
    const hit = registerPoopHit(s, 50, 10);
    expect(hit).toEqual({ count: 1, multiplier: 1, points: 50, active: false });
    expect(comboActive(s, 10)).toBe(false);
    expect(comboLabel(s, 10)).toBeNull();
  });

  test('acertos seguidos dentro da janela multiplicam os pontos até 4×', () => {
    const s = createComboState();
    expect(registerPoopHit(s, 50, 10).points).toBe(50);
    const second = registerPoopHit(s, 50, 12);
    expect(second).toEqual({ count: 2, multiplier: 2, points: 100, active: true });
    expect(registerPoopHit(s, 50, 14).points).toBe(150);
    expect(registerPoopHit(s, 50, 16).points).toBe(200);
    // Acima do teto continua 4×.
    const fifth = registerPoopHit(s, 50, 18);
    expect(fifth.multiplier).toBe(COMBO_MAX_MULTIPLIER);
    expect(fifth.points).toBe(200);
    expect(fifth.count).toBe(5);
    const sixth = registerPoopHit(s, 100, 20);
    expect(sixth.multiplier).toBe(4);
    expect(sixth.points).toBe(400);
  });

  test('a janela é de 6 s e recomeça a cada acerto', () => {
    expect(COMBO_WINDOW).toBe(6);
    const s = createComboState();
    registerPoopHit(s, 10, 0);
    // Exatamente no limite: ainda mantém a sequência.
    expect(registerPoopHit(s, 10, 6).multiplier).toBe(2);
    // A janela recomeçou em 6: 6 s depois ainda vale.
    expect(registerPoopHit(s, 10, 12).multiplier).toBe(3);
    // Passou de 6 s desde o último acerto: volta ao 1×.
    const after = registerPoopHit(s, 10, 18.01);
    expect(after).toEqual({ count: 1, multiplier: 1, points: 10, active: false });
    // Tempo andando para trás também quebra a sequência.
    registerPoopHit(s, 10, 30);
    const back = registerPoopHit(s, 10, 29);
    expect(back.count).toBe(1);
  });

  test('comboActive e comboLabel seguem a janela e o teto', () => {
    const s = createComboState();
    registerPoopHit(s, 10, 0);
    registerPoopHit(s, 10, 1); // x2
    expect(comboActive(s, 1)).toBe(true);
    expect(comboLabel(s, 1)).toBe('Combo x2');
    expect(comboActive(s, 7)).toBe(true);
    expect(comboActive(s, 7.01)).toBe(false);
    expect(comboLabel(s, 7.01)).toBeNull();
    registerPoopHit(s, 10, 2);
    registerPoopHit(s, 10, 3);
    registerPoopHit(s, 10, 4); // 5º acerto: teto
    expect(comboLabel(s, 4)).toBe('Combo x4');
  });

  test('limites e entradas inválidas', () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(-3)).toBe(1);
    expect(comboMultiplier(2.9)).toBe(2);
    expect(comboMultiplier(99)).toBe(COMBO_MAX_MULTIPLIER);
    expect(comboMultiplier(NaN)).toBe(1);
    const s = createComboState();
    expect(registerPoopHit(s, -20, 0).points).toBe(0);
    resetCombo(s);
    expect(s.count).toBe(0);
    expect(registerPoopHit(s, 15, 100).count).toBe(1);
    expect(registerPoopHit(s, NaN, 101).points).toBe(0);
  });
});

describe('código e versão (build 62)', () => {
  test('main.ts usa o combo no acerto e no HUD', () => {
    const main = src('src/main.ts');
    const actions = src('src/gameplay/gameActions.ts');
    const session = src('src/gameplay/gameSession.ts');
    const renderer = src('src/gameplay/gameRenderer.ts');
    expect(main).toContain("from './gameplay/combo'");
    expect(main).toContain('let combo = createComboState();');
    expect(actions).toContain('context.registerPoopHit(context.combo, points, context.simTime)');
    expect(actions).toContain('context.session.score += hit.points;');
    expect(renderer).toContain('context.hud.setCombo(context.comboLabel(context.combo, context.simTime));');
    expect(actions).toContain('Combo x${hit.multiplier}! +${hit.points} cocô no ${label}!');
    // O combo zera ao começar uma partida nova.
    expect(session).toContain('context.combo = context.createComboState(); context.hud.setCombo(null);');
  });

  test('HUD tem o aviso de combo', () => {
    const hud = src('src/ui/hud.ts');
    expect(hud).toContain('<div id="hud-combo"></div>');
    expect(hud).toContain('setCombo(text: string | null)');
    expect(hud).toContain("this.comboEl.classList.toggle('show', !!text);");
    expect(src('src/ui/styles.css')).toContain('#hud-combo.show');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.26.0] - 2026-12-28');
    expect(changelog).toContain('| 62 | minor | v1.26.0 | Combo de acertos');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(changelog).toContain('[1.26.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.26.0');
  });
});
