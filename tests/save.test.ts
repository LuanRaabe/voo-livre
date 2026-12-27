import { describe, expect, test } from 'bun:test';
import { Save, parseSaveData, exportSaveJson, SAVE_STORAGE_KEY, defaultSaveData, StorageLike } from '../src/core/save';

class MemoryStorage implements StorageLike {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
}

describe('Save no navegador', () => {
  test('sem dado salvo, começa no padrão', () => {
    const save = new Save(new MemoryStorage());
    expect(save.data).toEqual(defaultSaveData());
  });

  test('grava e recarrega recorde, refeições, acertos e último pássaro/cidade', () => {
    const storage = new MemoryStorage();
    const a = new Save(storage);
    a.data.birdId = 'andorinha';
    a.data.cityKey = 'centro:maré-42';
    const prog = a.progressFor(a.data.cityKey);
    prog.bestScore = 125; prog.meals = 4; prog.poopHits = 7; prog.flights = 2;
    expect(a.persist()).toBe(true);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toContain('maré-42');

    const b = new Save(storage);
    expect(b.data.birdId).toBe('andorinha');
    expect(b.data.cityKey).toBe('centro:maré-42');
    expect(b.data.progress['centro:maré-42']).toEqual({ bestScore: 125, meals: 4, poopHits: 7, flights: 2 });
  });

  test('progresso é por cidade e não se mistura', () => {
    const save = new Save(new MemoryStorage());
    save.progressFor('orla:a').bestScore = 10;
    save.progressFor('orla:b').meals = 3;
    expect(save.data.progress['orla:a'].meals).toBe(0);
    expect(save.data.progress['orla:b'].bestScore).toBe(0);
  });

  test('JSON corrompido ou versão desconhecida cai no padrão', () => {
    expect(parseSaveData('{quebrado')).toEqual(defaultSaveData());
    expect(parseSaveData(JSON.stringify({ version: 9, birdId: 'x' }))).toEqual(defaultSaveData());
    expect(parseSaveData(null)).toEqual(defaultSaveData());
  });

  test('campos inválidos são saneados sem perder o resto', () => {
    const raw = JSON.stringify({
      version: 1, birdId: 'pombo', cityKey: 'orla:s1',
      progress: {
        'orla:s1': { bestScore: 50, meals: -3, poopHits: 'x', flights: 1.9 },
        'orla:s2': 'lixo',
      },
    });
    const data = parseSaveData(raw);
    expect(data.progress['orla:s1']).toEqual({ bestScore: 50, meals: 0, poopHits: 0, flights: 1 });
    expect(data.progress['orla:s2']).toBeUndefined();
  });

  test('exporta JSON legível com todos os dados e volta pelo parse', () => {
    const save = new Save(new MemoryStorage());
    save.data.birdId = 'sabiá';
    save.data.cityKey = 'centro:asa-31';
    const prog = save.progressFor(save.data.cityKey);
    prog.bestScore = 210; prog.meals = 6; prog.poopHits = 9; prog.flights = 3;
    const json = exportSaveJson(save.data);
    expect(json).toContain('\n  "birdId": "sabiá"');
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(1);
    expect(parsed.birdId).toBe('sabiá');
    expect(parsed.cityKey).toBe('centro:asa-31');
    expect(parsed.progress['centro:asa-31']).toEqual({ bestScore: 210, meals: 6, poopHits: 9, flights: 3 });
    expect(parseSaveData(json)).toEqual(save.data);
  });

  test('armazenamento indisponível ou com erro não quebra o jogo', () => {
    const none = new Save(null);
    expect(none.persist()).toBe(false);
    expect(none.progressFor('orla:x').bestScore).toBe(0);

    const broken: StorageLike = {
      getItem() { throw new Error('bloqueado'); },
      setItem() { throw new Error('cota'); },
    };
    const save = new Save(broken);
    expect(save.data).toEqual(defaultSaveData());
    expect(save.persist()).toBe(false);
  });
});
