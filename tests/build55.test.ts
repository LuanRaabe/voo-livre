// Build 55: confirmação ao importar e apagar save.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { Save, SAVE_STORAGE_KEY, StorageLike, exportSaveJson } from '../src/core/save';

const src = (path: string) => readProjectSource(path);

class MemoryStorage implements StorageLike {
  items = new Map<string, string>();
  writes = 0;
  removes = 0;
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.writes++; this.items.set(key, value); }
  removeItem(key: string) { this.removes++; this.items.delete(key); }
}

class StorageWithoutRemove implements StorageLike {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.has(key) ? this.items.get(key)! : null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
}

class BrokenStorage implements StorageLike {
  getItem() { return null; }
  setItem() { throw new Error('cota'); }
  removeItem() { throw new Error('sem remoção'); }
}

describe('Save.clear e hasProgress (build 55)', () => {
  test('apaga o progresso, volta ao padrão e remove a chave do armazenamento', () => {
    const storage = new MemoryStorage();
    const save = new Save(storage);
    save.data.livre.birdId = 'corvo';
    save.data.livre.cityKey = 'centro:centro-01';
    save.progressFor('centro:centro-01').bestScore = 120;
    save.progressFor('centro:centro-01').flights = 3;
    save.persist();
    expect(save.hasProgress()).toBe(true);
    expect(save.clear()).toBe(true);
    expect(save.data.livre.birdId).toBe('pombo');
    expect(save.data.livre.cityKey).toBe('orla:fortaleza-01');
    expect(save.data.livre.progress).toEqual({});
    expect(save.hasProgress()).toBe(false);
    expect(storage.removes).toBe(1);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBeNull();
    // Recarregar do armazenamento também começa do padrão.
    const reloaded = new Save(storage);
    expect(reloaded.hasProgress()).toBe(false);
    expect(reloaded.data.livre.birdId).toBe('pombo');
  });

  test('sem removeItem, grava o padrão no lugar', () => {
    const storage = new StorageWithoutRemove();
    const save = new Save(storage);
    save.progressFor('orla:fortaleza-01').meals = 4;
    save.persist();
    expect(save.clear()).toBe(true);
    expect(storage.getItem(SAVE_STORAGE_KEY)).toBe(JSON.stringify(save.data));
    expect(new Save(storage).hasProgress()).toBe(false);
  });

  test('armazenamento indisponível ou com erro não quebra e devolve false', () => {
    const save = new Save(null);
    save.progressFor('orla:fortaleza-01').bestScore = 10;
    expect(save.clear()).toBe(false);
    expect(save.hasProgress()).toBe(false);
    const broken = new Save(new BrokenStorage());
    broken.progressFor('orla:fortaleza-01').poopHits = 2;
    expect(broken.clear()).toBe(false);
    expect(broken.data.livre.progress).toEqual({});
  });

  test('hasProgress ignora chaves zeradas e lê o que foi carregado', () => {
    const save = new Save(null);
    save.progressFor('orla:fortaleza-01');
    expect(save.hasProgress()).toBe(false);
    save.progressFor('orla:fortaleza-01').flights = 1;
    expect(save.hasProgress()).toBe(true);
  });

  test('exportar antes de apagar preserva o JSON; depois de apagar exporta o padrão', () => {
    const save = new Save(new MemoryStorage());
    save.progressFor('orla:fortaleza-01').bestScore = 77;
    const backup = exportSaveJson(save.data);
    expect(JSON.parse(backup).livre.progress['orla:fortaleza-01'].bestScore).toBe(77);
    save.clear();
    const fresh = JSON.parse(exportSaveJson(save.data));
    expect(fresh.livre.progress).toEqual({});
    expect(fresh.historia.progress).toEqual({});
  });
});

describe('menu e main (build 55)', () => {
  const menu = src('src/ui/menu.ts');
  const menuController = src('src/ui/gameMenuController.ts');

  test('menu tem botão "Apagar save" nas ações de save', () => {
    expect(menu).toContain('id="btn-delete-save"');
    expect(menu).toContain('Apagar save');
    // Build 88: save virou ícone na grade de ações da home.
    const actions = menu.slice(menu.indexOf('id="home-actions"'), menu.indexOf('id="import-save-file"'));
    expect(actions).toContain('btn-delete-save');
  });

  test('apagar pede confirmação; cancelar não chama onDeleteSave', () => {
    const del = menu.slice(menu.indexOf("btn-delete-save') as HTMLElement"), menu.indexOf("btn-new-city') as HTMLElement"));
    expect(del).toContain('this.confirmFn(');
    const confirmAt = del.indexOf('this.confirmFn(');
    const cancelAt = del.indexOf('if (!ok)');
    const callAt = del.indexOf('this.onDeleteSave()');
    expect(confirmAt).toBeGreaterThan(-1);
    expect(cancelAt).toBeGreaterThan(confirmAt);
    expect(callAt).toBeGreaterThan(cancelAt);
    expect(del).toContain('Nada foi apagado.');
    expect(del).toContain('Save apagado.');
    expect(del).toContain("this.selection.birdId = 'pombo'");
    expect(del).toContain("this.selection.patternId = 'orla'");
  });

  test('importar valida o arquivo antes de confirmar e cancela sem aplicar', () => {
    const handler = menu.slice(menu.indexOf("importInput.addEventListener('change'"), menu.indexOf("btn-delete-save') as HTMLElement"));
    const validateAt = handler.indexOf('importSaveJson(raw)');
    const confirmAt = handler.indexOf('this.confirmFn(');
    const applyAt = handler.indexOf('this.onImportSave(raw)');
    expect(validateAt).toBeGreaterThan(-1);
    expect(confirmAt).toBeGreaterThan(validateAt);
    expect(applyAt).toBeGreaterThan(confirmAt);
    expect(handler).toContain('if (!ok)');
    expect(handler).toContain('Importação cancelada. O save atual não mudou.');
  });

  test('confirmação usa window.confirm por padrão, com fallback seguro sem janela', () => {
    expect(menu).toContain('private confirmFn: (message: string) => boolean');
    expect(menu).toContain('window.confirm(m)');
    expect(menu).toContain("typeof window !== 'undefined'");
  });

  test('main liga o apagar do menu ao clear do save', () => {
    expect(menuController).toContain('() => { options.save.clear(); });');
  });

  test('botão de apagar tem estilo e Save expõe clear', () => {
    expect(src('src/ui/styles.css')).toContain('#btn-delete-save {');
    expect(src('src/core/save.ts')).toContain('clear(): boolean');
    expect(src('src/core/save.ts')).toContain('removeItem?(key: string): void');
  });
});

describe('build 55', () => {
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
    expect(changelog).toContain('| 55 | minor | v1.21.0 | Confirmação ao importar e apagar save');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
    expect(changelog).toContain('[1.22.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.22.0');
  });
});
