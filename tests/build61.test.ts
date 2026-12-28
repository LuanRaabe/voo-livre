// Build 61 (branch dos modos): prédios cinza-azulados e varandas
// flutuando das capturas do Luan. Paleta de fachada mais saturada,
// vidro/guarda-corpo mais escuros, laje da varanda embutida na
// parede com laterais também no LOD e mãos-francesas, luz de
// sombra menos azulada (jogo e debug em paridade).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

const src = (f: string) => readFileSync(f, 'utf8');

describe('cor do prédio e varanda encostada (build 61)', () => {
  test('paleta de fachada saturada e vidro/guarda-corpo escuros no pipeline', () => {
    const props = src('tools/assets-pipeline/props.py');
    for (const hex of ['0xeda06f', '0x7fc9b4', '0xe8c355',
                       '0x84aede', '0xe97f92', '0xab8fdd'])
      expect(props).toContain(hex);
    expect(props).toContain("('glass', 0x2e7fa8)");
    expect(props).toContain("('rail', 0x63b6c4)");
    // A paleta pastel lavada da build 33 saiu.
    expect(props).not.toContain('0xbbcfeb');
  });

  test('varanda: laje embutida, laterais no LOD e mãos-francesas', () => {
    const props = src('tools/assets-pipeline/props.py');
    // Laje 0,18 de espessura, centro z=4,42 e profundidade 1,16:
    // entra 0,16 na parede (face em z=4,0) e o topo segue em 0,69.
    expect(props).toContain('m.box((x, 0.60, 4.42), (2.1, 0.18, 1.16)');
    // Laterais do guarda-corpo sem exceção pro LOD (o padrão
    // "() if lod" segue existindo em outros props, não aqui).
    const balcony = props.slice(props.indexOf('varandas só na frente'));
    expect(balcony.slice(0, 1400)).not.toContain('if lod');
    expect(props).toContain('m.box((x + sx * 1.02, 1.12, 4.48), (0.08, 0.85, 1.0)');
    // Mãos-francesas sob a laje.
    expect(props).toContain('rot=rot_matrix(rx=42)');
  });

  test('kit regenerado dentro do orçamento', () => {
    expect(ASSET_METRICS['predio'].tris).toBeLessThanOrEqual(2400);
    expect(ASSET_METRICS['predio-lod'].tris).toBeLessThanOrEqual(1100);
    expect(ASSET_METRICS['predio'].tris).toBe(2237);
    expect(ASSET_METRICS['predio-lod'].tris).toBe(802);
  });

  test('luz de sombra menos azulada, jogo e debug em paridade', () => {
    const env = src('src/world/environment.ts');
    const dbg = src('src/debug/modelViewer.ts');
    for (const s of [env, dbg]) {
      expect(s).toContain('HemisphereLight(0xe8f2f7, 0xb59a72, 1.0)');
      expect(s).toContain('DirectionalLight(0xd6e6ee,');
      // Os hex antigos só podem aparecer em comentário histórico.
      expect(s).not.toContain('HemisphereLight(0xd8f0ff');
      expect(s).not.toContain('DirectionalLight(0xbfe0f5');
    }
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.25.1'");
    expect(version).toContain('BUILD_NUMBER = 61');
    expect(JSON.parse(src('package.json')).version).toBe('1.25.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('Build 61 — prédio com cor e varanda encostada');
    expect(changelog).toContain('| 61 | patch | v1.25.1 |');
  });
});
