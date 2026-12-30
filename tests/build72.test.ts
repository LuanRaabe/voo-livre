// Build 70: textura do correio refeita no padrão lisinho da
// barraquinha de feira sobre a malha do Hunyuan. A build 71
// substituiu o modelo inteiro por geometria construída por
// peças (a superfície ondulada lia como massinha), então o
// pipeline de classificar região/assar textura saiu; o que fica
// da 70 é o registro no changelog e a prova em referencias/.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';

const src = (f: string) => readFileSync(f, 'utf8');

describe('textura do correio lisinha (build 70, substituída na 71)', () => {
  test('registro da build 70 segue no changelog e em referencias/', () => {
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.32.2] - 2026-12-28');
    expect(changelog).toContain('Build 72');
    expect(existsSync('referencias/preview-correio-textura.png.b64'))
      .toBe(true);
    expect(existsSync('referencias/correio-hunyuan.glb.gz.b64'))
      .toBe(true);
  });

  test('versão atual build 71 / v1.30.4', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.44.3'");
    expect(version).toContain('BUILD_NUMBER = 94');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.3');
    expect(src('CHANGELOG.md')).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
  });
});
