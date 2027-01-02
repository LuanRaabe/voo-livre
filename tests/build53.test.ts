// Build 53: recorde salvo ao pousar, pausar e fechar a aba.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { Save, saveBestScore, SAVE_STORAGE_KEY, StorageLike } from '../src/core/save';

const src = (path: string) => readProjectSource(path);

class MemoryStorage implements StorageLike {
  items = new Map<string, string>();
  writes = 0;
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.writes++; this.items.set(key, value); }
}

describe('saveBestScore (build 53)', () => {
  test('sobe o recorde da cidade atual e grava no armazenamento', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.data.livre.cityKey = 'orla:fortaleza-01';
    save.progressFor('orla:fortaleza-01').meals = 2;
    expect(saveBestScore(save, 35)).toBe(true);
    expect(save.data.livre.progress['orla:fortaleza-01'].bestScore).toBe(35);
    const reloaded = new Save(storage);
    expect(reloaded.data.livre.progress['orla:fortaleza-01'].bestScore).toBe(35);
    expect(reloaded.data.livre.progress['orla:fortaleza-01'].meals).toBe(2);
    expect(storage.writes).toBe(1);
  });

  test('placar menor não desce o recorde', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.progressFor(save.data.livre.cityKey).bestScore = 80;
    expect(saveBestScore(save, 20)).toBe(true);
    expect(save.data.livre.progress[save.data.livre.cityKey].bestScore).toBe(80);
  });

  test('não mistura cidade e preserva os outros contadores', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.progressFor('orla:a').meals = 7;
    save.progressFor('orla:a').poopHits = 3;
    save.progressFor('orla:a').flights = 4;
    save.data.livre.cityKey = 'orla:a';
    expect(saveBestScore(save, 12)).toBe(true);
    expect(save.data.livre.progress['orla:a']).toEqual({ bestScore: 12, meals: 7, poopHits: 3, flights: 4 });
    expect(save.data.livre.progress['orla:b']).toBeUndefined();
  });

  test('placar inválido não grava nem cria progresso', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    for (const bad of [-5, NaN, Infinity]) {
      expect(saveBestScore(save, bad)).toBe(false);
    }
    expect(storage.writes).toBe(0);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    expect(Object.keys(save.data.livre.progress)).toEqual([]);
  });

  test('armazenamento indisponível devolve false sem quebrar', () => {
    const save = new Save(null);
    // O recorde fica na memória da sessão, mas a gravação falha sem exceção.
    expect(saveBestScore(save, 50)).toBe(false);
    expect(save.data.livre.progress[save.data.livre.cityKey].bestScore).toBe(50);
  });
});

describe('ganchos no jogo (build 53)', () => {
  const main = src('src/main.ts');

  test('main usa saveBestScore pelo saveCurrentBest', () => {
    expect(src('src/core/save.ts')).toContain('export function saveBestScore');
    expect(main).toContain('saveBestScore(save, session.score)');
    expect(main).toContain('function saveCurrentBest()');
  });

  test('pausa grava o recorde', () => {
    const pause = src('src/ui/gamePauseController.ts');
    expect(pause).toContain('options.saveCurrentBest()');
  });

  test('pouso no chão/telhado/poleiro/água grava o recorde depois do +5', () => {
    const simulation = src('src/gameplay/gameSimulation.ts');
    const land = simulation.slice(simulation.indexOf("if (contact === 'land')"), simulation.indexOf('Mundo miúdo dinâmico'));
    const plus = land.indexOf('context.session.score += 5;');
    expect(plus).toBeGreaterThan(-1);
    expect(land.indexOf('context.saveCurrentBest()', plus)).toBeGreaterThan(plus);
  });

  test('pouso no teto do carro grava o recorde depois do +5', () => {
    // Zip 43-45: a carona emite 'car:landed' no EventBus; o handler
    // soma os pontos, dá o toast e grava o recorde.
    const simulation = src('src/gameplay/gameSimulation.ts');
    const progression = src('src/gameplay/gameProgression.ts');
    expect(simulation).toContain('context.carRide.attach(b)');
    expect(simulation).toContain("context.gameEvents.emit('car:landed', { carId: b.id, points: 5 })");
    const handlerStart = progression.indexOf("options.events.on('car:landed'");
    expect(handlerStart).toBeGreaterThan(-1);
    const handler = progression.slice(handlerStart, progression.indexOf('});', handlerStart));
    expect(handler).toContain('options.session.score += points');
    expect(handler).toContain('Carona no teto do carro');
    expect(handler).toContain('options.saveCurrentBest()');
    expect(handler.indexOf('options.saveCurrentBest()')).toBeGreaterThan(handler.indexOf('options.session.score += points'));
  });

  test('fechar a aba, trocar de aba e sair pelo histórico gravam o recorde', () => {
    expect(main).toContain("addEventListener('pagehide'");
    expect(main).toContain("addEventListener('beforeunload'");
    expect(main).toContain("addEventListener('visibilitychange'");
    expect(main).toContain("document.visibilityState === 'hidden'");
    expect(main.indexOf("addEventListener('pagehide'")).toBeLessThan(main.indexOf('new Loop(CONFIG.fixedStep'));
  });
});

describe('build 53', () => {
  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.1'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.22.0] - 2026-12-27');
    expect(changelog).toContain('| 53 | patch | v1.19.1 | Recorde salvo ao pousar, pausar e fechar a aba');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.51.1...HEAD');
    expect(changelog).toContain('[1.22.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.22.0');
  });
});
