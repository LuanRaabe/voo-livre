// Build 52: reabrir cidade gerada salva — a seed gerada guardada no save
// (cityKey "padrão:seed") é restaurada ao abrir e ao importar, e a cidade
// é regenerada a partir dela (mesma seed = mesma cidade).
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { generateCity, PATTERNS } from '../src/world/generator';
import { cityDataFor, ensureGeneratedCity, generatedCache, parseCityKey } from '../src/world/cityLoader';
import { importSaveJson } from '../src/core/save';

const src = (path: string) => readProjectSource(path);
const GEN_SEED = 'brisa-42';

describe('chave de cidade do save (build 52)', () => {
  test('separa padrão e seed e marca seed gerada', () => {
    expect(parseCityKey('orla:brisa-42')).toEqual({ patternId: 'orla', seed: 'brisa-42', generated: true });
    // Centro saiu (cidade única): chave antiga dele não restaura mais.
    expect(parseCityKey('centro:asa-31')).toBeNull();
  });

  test('seed oficial não conta como gerada', () => {
    for (const [patternId, pat] of Object.entries(PATTERNS)) {
      expect(parseCityKey(`${patternId}:${pat.officialSeed}`)).toEqual({
        patternId, seed: pat.officialSeed, generated: false,
      });
    }
  });

  test('chave inválida, seed vazia ou padrão desconhecido devolve null', () => {
    for (const bad of ['', 'orla', ':brisa-42', 'orla:', 'nada:brisa-42'])
      expect(parseCityKey(bad), bad).toBeNull();
    // Seed com ':' no meio continua inteira depois do primeiro separador.
    expect(parseCityKey('orla:a:b')).toEqual({ patternId: 'orla', seed: 'a:b', generated: true });
  });
});

describe('regerar cidade gerada pela seed (build 52)', () => {
  test('mesma seed gera a mesma cidade e fica no cache', () => {
    const expected = generateCity('orla', GEN_SEED).manifest;
    const manifest = ensureGeneratedCity('orla', GEN_SEED)!;
    expect(manifest.seed).toBe(GEN_SEED);
    expect(manifest.cells).toBe(expected.cells);
    expect(generatedCache.has('orla:' + GEN_SEED)).toBe(true);
    // Segunda chamada usa o cache, sem gerar de novo.
    expect(ensureGeneratedCity('orla', GEN_SEED)).toBe(manifest);
  });

  test('cidade restaurada usa os chunks gerados, não o JSON oficial', async () => {
    const manifest = ensureGeneratedCity('orla', 'asa-31')!;
    const sel = { mode: 'livre' as const, birdId: 'pombo', patternId: 'orla', seed: 'asa-31', generated: true };
    const data = cityDataFor(sel, manifest);
    expect(data.source).toBe('gerada');
    const chunk = await data.loadChunk(0, 0);
    expect(chunk.chunk).toEqual([0, 0]);
    expect(chunk.cells.length).toBe(1024);
  });

  test('padrão desconhecido ou seed vazia não gera cidade', () => {
    expect(ensureGeneratedCity('nada', 'brisa-42')).toBeNull();
    expect(ensureGeneratedCity('orla', '')).toBeNull();
  });
});

describe('ida e volta pelo save (build 52)', () => {
  test('save com seed gerada mantém a chave e restaura a cidade certa', () => {
    // JSON v1 antigo (builds 51–58) migra pro compartimento Livre.
    const raw = JSON.stringify({
      version: 1, birdId: 'pombo', cityKey: 'orla:' + GEN_SEED, progress: {},
    });
    const data = importSaveJson(raw)!;
    const city = parseCityKey(data.livre.cityKey)!;
    expect(city).toEqual({ patternId: 'orla', seed: GEN_SEED, generated: true });
    expect(ensureGeneratedCity(city.patternId, city.seed)!.seed).toBe(GEN_SEED);
  });

  test('save com seed oficial continua oficial', () => {
    const data = importSaveJson(JSON.stringify({
      version: 1, birdId: 'gaivota', cityKey: 'orla:' + PATTERNS.orla.officialSeed, progress: {},
    }))!;
    expect(parseCityKey(data.livre.cityKey)).toEqual({
      patternId: 'orla', seed: PATTERNS.orla.officialSeed, generated: false,
    });
  });
});

describe('ligação no menu e no main (build 52)', () => {
  test('menu aceita a seed inicial e restaura a seed do import', () => {
    const menu = src('src/ui/menu.ts');
    expect(menu).toContain('parseCityKey');
    expect(menu).toContain('initial.seed || PATTERNS[initial.patternId].officialSeed');
    expect(menu).toContain('seed !== PATTERNS[initial.patternId].officialSeed');
    expect(menu).toContain('onRestoreCity');
    expect(menu).not.toContain('O menu só restaura o padrão');
    expect(menu).toContain('parseCityKey(data.livre.cityKey)');
  });

  test('main regenera a cidade gerada salva ao abrir e ao importar', () => {
    const menuController = src('src/ui/gameMenuController.ts');
    expect(menuController).toContain('parseCityKey(options.save.data.livre.cityKey)');
    expect(menuController).toContain('seed: savedCity?.seed');
    expect(menuController).toContain('ensureGeneratedCityAsync');
    expect(menuController).toContain('menu.setManifest(savedCity.patternId, manifest)');
    expect(menuController).toContain('seed === ALL_PATTERNS[patternId].officialSeed');
    const loader = src('src/world/cityLoader.ts');
    expect(loader).toContain('export function parseCityKey');
    expect(loader).toContain('export function ensureGeneratedCity');
  });

  test('build 52 entra no build 63 e versão 1.27.0 no package e no version', () => {
    expect(src('src/core/version.ts')).toContain('BUILD_NUMBER = 110');
    expect(src('src/core/version.ts')).toContain("VERSION = '1.51.1'");
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    expect(src('CHANGELOG.md')).toContain('## [1.22.0]');
    expect(src('CHANGELOG.md')).toContain('| 52 | minor | v1.19.0 | Reabrir cidade gerada salva');
  });
});
