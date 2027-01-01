// Build 56: resumo de fim de voo.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { buildFlightSummary, formatFlightSummaryLines, type FlightSummaryInput } from '../src/core/flightSummary';

const src = (path: string) => readProjectSource(path);
const base: FlightSummaryInput = {
  birdName: 'Pombo', cityName: 'Orla', score: 40, meals: 2, poopHits: 1, previousBest: 30,
};

describe('buildFlightSummary (build 56)', () => {
  test('placar maior sobe o recorde e marca novo recorde', () => {
    const s = buildFlightSummary(base);
    expect(s).toEqual({
      birdName: 'Pombo', cityName: 'Orla', score: 40, meals: 2, poopHits: 1,
      bestScore: 40, newRecord: true,
    });
  });

  test('placar menor ou igual mantém o recorde e não marca novo recorde', () => {
    expect(buildFlightSummary({ ...base, score: 20 }).bestScore).toBe(30);
    expect(buildFlightSummary({ ...base, score: 20 }).newRecord).toBe(false);
    expect(buildFlightSummary({ ...base, score: 30 }).bestScore).toBe(30);
    expect(buildFlightSummary({ ...base, score: 30 }).newRecord).toBe(false);
  });

  test('placar zero não vira novo recorde mesmo sem recorde anterior', () => {
    const s = buildFlightSummary({ ...base, score: 0, meals: 0, poopHits: 0, previousBest: 0 });
    expect(s.bestScore).toBe(0);
    expect(s.newRecord).toBe(false);
  });

  test('sanitiza valores inválidos e nomes vazios', () => {
    const s = buildFlightSummary({
      birdName: '', cityName: '', score: NaN, meals: -2, poopHits: Infinity, previousBest: -5,
    });
    expect(s).toEqual({
      birdName: 'Pássaro', cityName: 'Cidade', score: 0, meals: 0, poopHits: 0,
      bestScore: 0, newRecord: false,
    });
    expect(buildFlightSummary({ ...base, score: 45.9 }).score).toBe(45);
  });

  test('não altera o objeto de entrada', () => {
    const input = { ...base };
    buildFlightSummary(input);
    expect(input).toEqual(base);
  });
});

describe('formatFlightSummaryLines (build 56)', () => {
  test('linhas com ave, cidade, placar, refeições, acertos e recorde', () => {
    const lines = formatFlightSummaryLines(buildFlightSummary({ ...base, score: 80, previousBest: 30 }));
    expect(lines).toEqual([
      'Pombo · Orla',
      'Placar: 80 pts',
      '2 refeições · 1 acerto',
      'Recorde da cidade: 80 pts',
      'Novo recorde!',
    ]);
  });

  test('singular e plural corretos, sem aviso quando não é recorde', () => {
    const lines = formatFlightSummaryLines(buildFlightSummary({
      ...base, score: 0, meals: 1, poopHits: 0, previousBest: 50,
    }));
    expect(lines).toEqual([
      'Pombo · Orla',
      'Placar: 0 pts',
      '1 refeição · 0 acertos',
      'Recorde da cidade: 50 pts',
    ]);
  });
});

describe('menu e main (build 56)', () => {
  const menu = src('src/ui/menu.ts');
  const main = src('src/main.ts');

  test('menu tem a caixa de resumo oculta por padrão', () => {
    expect(menu).toContain('id="flight-summary"');
    expect(menu).toContain('style="display:none"');
    expect(menu).toContain('id="flight-summary-title"');
    expect(menu).toContain('id="flight-summary-lines"');
    expect(menu).toContain('aria-label="Resumo do último voo"'); // build 88: sem o título "Fim de voo"
  });

  test('menu mostra o resumo com textContent e esconde ao voar', () => {
    expect(menu).toContain('showFlightSummary(summary: FlightSummary)');
    expect(menu).toContain('formatFlightSummaryLines(summary)');
    expect(menu).toContain('title.textContent =');
    expect(menu).toContain('li.textContent = line');
    expect(menu).toContain('hideFlightSummary()');
    const fly = menu.slice(menu.indexOf("btn-fly') as HTMLElement"), menu.indexOf("btn-export-save') as HTMLElement"));
    expect(fly).toContain('this.hideFlightSummary()');
    expect(fly.indexOf('this.hideFlightSummary()')).toBeLessThan(fly.indexOf('this.onFly('));
  });

  test('main grava o recorde e mostra o resumo ao sair para o menu', () => {
    expect(main).toContain("import { buildFlightSummary } from './core/flightSummary'");
    expect(main).toContain('function finishFlightSummary()');
    expect(main).toContain('buildFlightSummary({');
    expect(main).toContain('previousBest: prog.bestScore,');
    expect(main).toContain('prog.bestScore = summary.bestScore;');
    expect(main).toContain('save.persist();');
    expect(main).toContain('menu.showFlightSummary(summary);');
    const handler = main.slice(main.indexOf("$('btn-menu').addEventListener('click'"), main.indexOf('async function startGame'));
    expect(handler).toContain('finishFlightSummary();');
  });

  test('resumo não roda sem voo iniciado', () => {
    const fn = main.slice(main.indexOf('function finishFlightSummary()'), main.indexOf("$('btn-menu')"));
    expect(fn).toContain('if (!currentSel) return;');
  });

  test('estilos do resumo existem', () => {
    const css = src('src/ui/styles.css');
    expect(css).toContain('/* build 56: resumo de fim de voo no menu */');
    expect(css).toContain('#flight-summary {');
    expect(css).toContain('#flight-summary-lines {');
  });
});

describe('build 56', () => {
  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.22.0] - 2026-12-27');
    expect(changelog).toContain('| 52 | minor | v1.19.0 |');
    expect(changelog).toContain('| 53 | patch | v1.19.1 |');
    expect(changelog).toContain('| 54 | minor | v1.20.0 |');
    expect(changelog).toContain('| 55 | minor | v1.21.0 |');
    expect(changelog).toContain('| 56 | minor | v1.22.0 | Resumo de fim de voo no menu |');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(changelog).toContain('[1.22.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.22.0');
  });
});
