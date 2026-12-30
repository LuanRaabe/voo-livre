// Cidade única no Modo Livre: a escolha Centro/Orla saiu —
// fica só a Orla (ilha de praia), com seed nova quando quiser.
// Os arquivos base antigos de referencias/ também saíram do
// repo: os GLBs finais são versionados direto em assets/.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'fs';
import { PATTERNS, ALL_PATTERNS, generateCity } from '../src/world/generator';
import { parseCityKey, ensureGeneratedCity } from '../src/world/cityLoader';
import { ASSET_NAMES } from '../src/assets/glbAssets';

const src = (f: string) => readFileSync(f, 'utf8');

describe('cidade única no Modo Livre', () => {
  test('só a Orla no Livre; História segue fora da escolha', () => {
    expect(Object.keys(PATTERNS)).toEqual(['orla']);
    expect(PATTERNS.orla.name).toBe('Orla');
    expect(Object.keys(ALL_PATTERNS).sort()).toEqual(['historia', 'orla']);
  });

  test('menu mostra um cartão fixo, sem escolha de cidade', () => {
    const menu = src('src/ui/menu.ts');
    expect(menu).toContain("const pat = PATTERNS.orla;");
    expect(menu).toContain("document.createElement('div')");
    expect(menu).not.toContain('Object.values(PATTERNS)');
    expect(menu).not.toContain("'centro'");
    // Seed nova continua existindo (botão de dados).
    expect(menu).toContain('btn-new-city');
  });

  test('save antigo do Centro não restaura; gerar cai na Orla', () => {
    expect(parseCityKey('centro:centro-01')).toBeNull();
    expect(ensureGeneratedCity('centro', 'centro-01')).toBeNull();
    const antiga = generateCity('centro', 'centro-01').manifest;
    expect(antiga.pattern).toBe('orla');
    expect(antiga.cells).toBe(generateCity('orla', 'centro-01').manifest.cells);
  });

  test('sem dados do Centro nem arquivos base no repo', () => {
    expect(existsSync('data/cities/centro')).toBe(false);
    expect(existsSync('tools/patterns/centro.ts')).toBe(false);
    expect(existsSync('referencias')).toBe(false);
    expect(existsSync('data/cities/orla/manifest.json')).toBe(true);
    expect(existsSync('data/cities/historia/manifest.json')).toBe(true);
  });

  test('GLBs finais versionados em assets/, todos presentes', () => {
    for (const name of ASSET_NAMES)
      expect(existsSync(`assets/${name}.glb`), name).toBe(true);
    expect(src('.gitignore')).not.toContain('assets/');
    expect(src('tools/restore-assets.ts')).not.toContain('.b64');
  });
});
