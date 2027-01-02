// Build 54: progresso por cidade no menu.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import {
  Save, SAVE_STORAGE_KEY, StorageLike, cityProgressSummary, citiesWithProgress,
  defaultSaveData, type ModeSave,
} from '../src/core/save';

const src = (path: string) => readProjectSource(path);

class MemoryStorage implements StorageLike {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
}

describe('cityProgressSummary (build 54)', () => {
  test('sem progresso ou zerado devolve "Sem voos ainda"', () => {
    expect(cityProgressSummary(undefined)).toBe('Sem voos ainda');
    expect(cityProgressSummary(null)).toBe('Sem voos ainda');
    expect(cityProgressSummary({ bestScore: 0, meals: 0, poopHits: 0, flights: 0 })).toBe('Sem voos ainda');
  });

  test('mostra recorde, refeições, acertos e voos no singular e no plural', () => {
    expect(cityProgressSummary({ bestScore: 35, meals: 1, poopHits: 1, flights: 1 }))
      .toBe('Recorde 35 · 1 refeição · 1 acerto · 1 voo');
    expect(cityProgressSummary({ bestScore: 120, meals: 4, poopHits: 3, flights: 2 }))
      .toBe('Recorde 120 · 4 refeições · 3 acertos · 2 voos');
  });

  test('só voos ainda mostra o resumo, não o texto vazio', () => {
    expect(cityProgressSummary({ bestScore: 0, meals: 0, poopHits: 0, flights: 1 }))
      .toBe('Recorde 0 · 0 refeições · 0 acertos · 1 voo');
  });

  test('valores inválidos contam como zero', () => {
    expect(cityProgressSummary({ bestScore: -3, meals: NaN, poopHits: 0.5, flights: Infinity } as any))
      .toBe('Sem voos ainda');
  });
});

describe('citiesWithProgress (build 54)', () => {
  const progress = (bestScore: number, flights = 1) => ({ bestScore, meals: 0, poopHits: 0, flights });

  test('lista só cidades com algum progresso, em ordem de recorde', () => {
    const data: ModeSave = {
      birdId: 'pombo', cityKey: 'orla:fortaleza-01',
      progress: {
        'orla:fortaleza-01': progress(20),
        'centro:centro-01': progress(90),
        'orla:vazia': { bestScore: 0, meals: 0, poopHits: 0, flights: 0 },
        'orla:so-voos': progress(0, 3),
      },
    };
    const rows = citiesWithProgress(data);
    expect(rows.map(r => r.cityKey)).toEqual(['centro:centro-01', 'orla:fortaleza-01', 'orla:so-voos']);
    expect(rows[0].progress.bestScore).toBe(90);
  });

  test('empate de recorde ordena pela chave e não altera o save', () => {
    const data: ModeSave = {
      birdId: 'pombo', cityKey: 'orla:a',
      progress: { 'orla:b': progress(10), 'orla:a': progress(10) },
    };
    const before = JSON.stringify(data);
    expect(citiesWithProgress(data).map(r => r.cityKey)).toEqual(['orla:a', 'orla:b']);
    expect(JSON.stringify(data)).toBe(before);
  });

  test('save vazio devolve lista vazia', () => {
    expect(citiesWithProgress(defaultSaveData().livre)).toEqual([]);
  });

  test('ignora entradas nulas ou com campos inválidos', () => {
    const data = {
      birdId: 'pombo', cityKey: 'orla:a',
      progress: { 'orla:x': null, 'orla:y': { bestScore: '9', meals: -1, poopHits: NaN, flights: 2 } },
    } as unknown as ModeSave;
    const rows = citiesWithProgress(data);
    expect(rows).toEqual([{ cityKey: 'orla:y', progress: { bestScore: 0, meals: 0, poopHits: 0, flights: 2 } }]);
  });

  test('lê o progresso gravado pelo Save no armazenamento', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.progressFor('orla:fortaleza-01').bestScore = 42;
    save.progressFor('orla:fortaleza-01').flights = 2;
    save.persist();
    const reloaded = new Save(storage);
    const rows = citiesWithProgress(reloaded.data.livre);
    expect(rows).toHaveLength(1);
    expect(rows[0].cityKey).toBe('orla:fortaleza-01');
    expect(cityProgressSummary(rows[0].progress)).toBe('Recorde 42 · 0 refeições · 0 acertos · 2 voos');
    expect(storage.getItem(SAVE_STORAGE_KEY)).toContain('fortaleza-01');
  });
});

describe('menu e main (build 54)', () => {
  const menu = src('src/ui/menu.ts');
  const menuController = src('src/ui/gameMenuController.ts');

  test('tela inicial tem a seção "Seu progresso"', () => {
    // Build 88: sem cabeçalho nem texto de vazio — chips compactos
    // com nome da cidade e recorde/voos, detalhe no title.
    expect(menu).toContain('id="home-progress" aria-label="Seu progresso"');
    expect(menu).toContain('renderHomeProgress()');
    expect(menu).toContain('compactProgress(progress.bestScore, progress.flights)');
  });

  test('cartão de cidade mostra o resumo do progresso da seed exibida', () => {
    expect(menu).toContain('city-progress');
    expect(menu).toContain('title="${cityProgressSummary(this.getSaveData().livre.progress[pat.id');
  });

  test('menu lê o save atual e atualiza ao abrir a tela inicial e importar', () => {
    expect(menu).toContain('private getSaveData: () => SaveData');
    expect(menu).toContain('citiesWithProgress(data[mode])');
    const home = menu.slice(menu.indexOf('  showHome() {'), menu.indexOf('  showSelect() {'));
    expect(home).toContain('this.renderHomeProgress()');
    const importHandler = menu.slice(menu.indexOf("importInput.addEventListener('change'"), menu.indexOf("('#btn-new-city') as HTMLElement"));
    expect(importHandler).toContain('this.renderHomeProgress()');
  });

  test('nomes de cidade vêm de PATTERNS e o texto usa textContent', () => {
    expect(menu).toContain('PATTERNS[patternId]?.name ?? patternId');
    expect(menu).toContain('title.textContent =');
    expect(menu).toContain('detail.textContent = compactProgress(progress.bestScore, progress.flights)');
    expect(menu).toContain('cityProgressSummary(progress)}`');
  });

  test('main passa o save atual ao menu', () => {
    expect(menuController).toContain('() => options.save.data');
  });

  test('estilos do progresso no menu existem', () => {
    const css = src('src/ui/styles.css');
    expect(css).toContain('/* build 54: progresso por cidade no menu */');
    expect(css).toContain('.city-progress {');
    expect(css).toContain('#home-progress {');
    expect(css).toContain('.progress-row {');
  });
});

describe('build 54', () => {
  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.0'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.22.0] - 2026-12-27');
    expect(changelog).toContain('| 52 | minor | v1.19.0 |');
    expect(changelog).toContain('| 53 | patch | v1.19.1 |');
    expect(changelog).toContain('| 54 | minor | v1.20.0 | Progresso por cidade no menu');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(changelog).toContain('[1.22.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.22.0');
  });
});
