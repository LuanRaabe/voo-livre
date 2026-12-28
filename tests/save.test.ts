import { describe, expect, test } from 'bun:test';
import { Save, parseSaveData, exportSaveJson, importSaveJson, SAVE_STORAGE_KEY, defaultSaveData, StorageLike } from '../src/core/save';

class MemoryStorage implements StorageLike {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
}

describe('Save no navegador (v2, separado por modo)', () => {
  test('sem dado salvo, começa no padrão dos dois modos', () => {
    const save = new Save(new MemoryStorage());
    expect(save.data).toEqual(defaultSaveData());
    expect(save.data.version).toBe(2);
    expect(save.data.mode).toBe('livre');
    expect(save.data.historia.cityKey).toBe('historia:historia-01');
  });

  test('grava e recarrega recorde, refeições, acertos e último pássaro/cidade', () => {
    const storage = new MemoryStorage();
    const a = new Save(storage);
    a.data.livre.birdId = 'andorinha';
    a.data.livre.cityKey = 'centro:maré-42';
    const prog = a.progressFor(a.data.livre.cityKey);
    prog.bestScore = 125; prog.meals = 4; prog.poopHits = 7; prog.flights = 2;
    expect(a.persist()).toBe(true);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toContain('maré-42');

    const b = new Save(storage);
    expect(b.data.livre.birdId).toBe('andorinha');
    expect(b.data.livre.cityKey).toBe('centro:maré-42');
    expect(b.data.livre.progress['centro:maré-42']).toEqual({ bestScore: 125, meals: 4, poopHits: 7, flights: 2 });
  });

  test('progresso é por cidade e não se mistura', () => {
    const save = new Save(new MemoryStorage());
    save.progressFor('orla:a').bestScore = 10;
    save.progressFor('orla:b').meals = 3;
    expect(save.data.livre.progress['orla:a'].meals).toBe(0);
    expect(save.data.livre.progress['orla:b'].bestScore).toBe(0);
  });

  test('progresso de um modo não vaza pro outro', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.progressFor('orla:fortaleza-01', 'livre').bestScore = 100;
    save.progressFor('historia:historia-01', 'historia').bestScore = 7;
    save.setMode('historia');
    save.modeData().birdId = 'gaivota';
    save.persist();
    const reloaded = new Save(storage);
    expect(reloaded.data.mode).toBe('historia');
    expect(reloaded.data.livre.progress['orla:fortaleza-01'].bestScore).toBe(100);
    expect(reloaded.data.livre.progress['historia:historia-01']).toBeUndefined();
    expect(reloaded.data.historia.progress['historia:historia-01'].bestScore).toBe(7);
    expect(reloaded.data.historia.birdId).toBe('gaivota');
    expect(reloaded.data.livre.birdId).toBe('pombo');
    expect(reloaded.hasProgress('livre')).toBe(true);
    expect(reloaded.hasProgress('historia')).toBe(true);
  });

  test('JSON corrompido ou versão desconhecida cai no padrão', () => {
    expect(parseSaveData('{quebrado')).toEqual(defaultSaveData());
    expect(parseSaveData(JSON.stringify({ version: 9, birdId: 'x' }))).toEqual(defaultSaveData());
    expect(parseSaveData(null)).toEqual(defaultSaveData());
  });

  test('save v1 antigo migra pro compartimento Livre, História zerada', () => {
    const raw = JSON.stringify({
      version: 1, birdId: 'corvo', cityKey: 'centro:asa-31',
      progress: { 'centro:asa-31': { bestScore: 90, meals: 1, poopHits: 2, flights: 4 } },
    });
    const data = parseSaveData(raw);
    expect(data.version).toBe(2);
    expect(data.mode).toBe('livre');
    expect(data.livre.birdId).toBe('corvo');
    expect(data.livre.progress['centro:asa-31'].bestScore).toBe(90);
    expect(data.historia).toEqual({
      birdId: 'pombo', cityKey: 'historia:historia-01', progress: {},
      story: { stage: 'acorda', memories: [], colorLevel: 0, delivered: [] },
    });
  });

  test('campos inválidos são saneados sem perder o resto', () => {
    const raw = JSON.stringify({
      version: 2, mode: 'historia',
      livre: {
        birdId: 'pombo', cityKey: 'orla:s1',
        progress: {
          'orla:s1': { bestScore: 50, meals: -3, poopHits: 'x', flights: 1.9 },
          'orla:s2': 'lixo',
        },
      },
      historia: 'lixo',
    });
    const data = parseSaveData(raw);
    expect(data.mode).toBe('historia');
    expect(data.livre.progress['orla:s1']).toEqual({ bestScore: 50, meals: 0, poopHits: 0, flights: 1 });
    expect(data.livre.progress['orla:s2']).toBeUndefined();
    expect(data.historia.cityKey).toBe('historia:historia-01');
  });

  test('exporta JSON legível com os dois modos e volta pelo parse', () => {
    const save = new Save(new MemoryStorage());
    save.data.livre.birdId = 'sabiá';
    save.data.livre.cityKey = 'centro:asa-31';
    const prog = save.progressFor(save.data.livre.cityKey);
    prog.bestScore = 210; prog.meals = 6; prog.poopHits = 9; prog.flights = 3;
    save.progressFor('historia:historia-01', 'historia').bestScore = 33;
    const json = exportSaveJson(save.data);
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(2);
    expect(parsed.livre.birdId).toBe('sabiá');
    expect(parsed.livre.cityKey).toBe('centro:asa-31');
    expect(parsed.livre.progress['centro:asa-31']).toEqual({ bestScore: 210, meals: 6, poopHits: 9, flights: 3 });
    expect(parsed.historia.progress['historia:historia-01'].bestScore).toBe(33);
    expect(parseSaveData(json)).toEqual(save.data);
  });

  test('importa JSON v1 antigo com a mesma leitura tolerante', () => {
    const raw = JSON.stringify({
      version: 1, birdId: 'andorinha', cityKey: 'orla:s1',
      progress: { 'orla:s1': { bestScore: 80, meals: 2, poopHits: -1, flights: 3.7 } },
    });
    const data = importSaveJson(raw)!;
    expect(data.livre.birdId).toBe('andorinha');
    expect(data.livre.cityKey).toBe('orla:s1');
    expect(data.livre.progress['orla:s1']).toEqual({ bestScore: 80, meals: 2, poopHits: 0, flights: 3 });
  });

  test('importar v1 substitui só o Livre e preserva a História atual', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.progressFor('historia:historia-01', 'historia').bestScore = 55;
    save.data.historia.birdId = 'gaivota';
    save.persist();
    const raw = JSON.stringify({
      version: 1, birdId: 'corvo', cityKey: 'orla:s1',
      progress: { 'orla:s1': { bestScore: 80, meals: 2, poopHits: 0, flights: 3 } },
    });
    expect(save.applyImport(raw)).toBe(true);
    expect(save.data.livre.birdId).toBe('corvo');
    expect(save.data.historia.birdId).toBe('gaivota');
    expect(save.data.historia.progress['historia:historia-01'].bestScore).toBe(55);
    const reloaded = new Save(storage);
    expect(reloaded.data).toEqual(save.data);
  });

  test('importação inválida não muda o save atual', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.data.livre.birdId = 'sabiá';
    save.progressFor('orla:s1').bestScore = 42;
    expect(save.persist()).toBe(true);
    for (const bad of ['{quebrado', '[]', JSON.stringify({ version: 9, birdId: 'x' }), '']) {
      expect(importSaveJson(bad)).toBeNull();
      expect(save.applyImport(bad)).toBe(false);
    }
    expect(save.data.livre.birdId).toBe('sabiá');
    expect(save.data.livre.progress['orla:s1'].bestScore).toBe(42);
  });

  test('applyImport v2 grava os dois modos no armazenamento', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    const data = defaultSaveData();
    data.mode = 'historia';
    data.livre.cityKey = 'centro:asa-31';
    data.livre.progress['centro:asa-31'] = { bestScore: 90, meals: 1, poopHits: 2, flights: 4 };
    data.historia.progress['historia:historia-01'] = { bestScore: 12, meals: 0, poopHits: 0, flights: 1 };
    expect(save.applyImport(exportSaveJson(data))).toBe(true);
    const reloaded = new Save(storage);
    expect(reloaded.data).toEqual(save.data);
    expect(reloaded.data.mode).toBe('historia');
    expect(reloaded.data.livre.progress['centro:asa-31'].bestScore).toBe(90);
    expect(reloaded.data.historia.progress['historia:historia-01'].bestScore).toBe(12);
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
