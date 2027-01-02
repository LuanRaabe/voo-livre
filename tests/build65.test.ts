// Build 65: skills 2/3 — água/mar/nuvens pelo tamanho do mundo.
// Linha da praia derivada do manifest (uShoreZ), mar aberto e
// chão base escalados, nuvens reciclando ao redor do jogador.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { shorelineZ, islandSeaRadius, wrapCloudCoord, CLOUD_BOX } from '../src/world/environment';
import { generateCity } from '../src/world/generator';

const src = (path: string) => readProjectSource(path);

describe('água, mar e nuvens pelo tamanho do mundo (build 65)', () => {
  test('Modo Livre é ilha: sem linha de praia, com raio de costa', () => {
    // PR #46: a cidade do Livre é ilha cercada de mar — a
    // linha reta de -576 saiu, o gradiente do mar é radial.
    for (const seed of ['fortaleza-01', 'centro-01']) {
      const { manifest } = generateCity('orla', seed);
      expect(shorelineZ(manifest)).toBeNull();
      expect(islandSeaRadius(manifest)).toBe(384 * 4 * 0.30);
    }
  });

  test('praia em outro z (mapa grande) deriva do manifest', () => {
    const size = 2304;
    const cells = new Array(size * size).fill('C');
    for (let gz = 0; gz < 100; gz++)
      for (let gx = 0; gx < size; gx++) cells[gz * size + gx] = 'M';
    const manifest: any = { cells: cells.join(''), size, cellSize: 4 };
    expect(shorelineZ(manifest)).toBe((100 - size / 2) * 4);
  });

  test('shader usa uShoreZ e o ambiente escala pelo mundo', () => {
    const mats = src('src/world/materials.ts');
    expect(mats).toContain('uShoreZ: { value: -576 }');
    expect(mats).toContain('clamp((uShoreZ - vWorld.z) / 420.0, 0.0, 1.0)');
    expect(mats).toContain('clamp((length(vWorld.xz) - uIslandR) / 420.0, 0.0, 1.0)');
    expect(mats).not.toContain('(-576.0 - vWorld.z)');
    const env = src('src/world/environment.ts');
    expect(env).toContain('const span = Math.max(4600, worldSize * 1.7);');
    expect(env).toContain('mats.setShoreZ(shoreZ);');
    expect(env).not.toContain("manifest.pattern === 'orla'");
  });

  test('nuvem recicla ao redor do jogador', () => {
    expect(wrapCloudCoord(0, 0)).toBe(0);
    expect(wrapCloudCoord(5000, 5000)).toBe(5000);
    // Longe do centro, enrola pra dentro da caixa do jogador.
    const wrapped = wrapCloudCoord(0, 5000);
    expect(Math.abs(wrapped - 5000)).toBeLessThanOrEqual(CLOUD_BOX / 2);
    expect(src('src/gameplay/gameRenderer.ts')).toContain('context.clouds.update(context.envTime,');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.1'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('Build 65 — água, mar e nuvens pelo tamanho do mundo');
    expect(changelog).toContain('| 65 | patch | v1.27.2 |');
  });
});
