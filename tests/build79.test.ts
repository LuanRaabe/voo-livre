// Build 79: relevo piloto — altura por célula no grid da
// História, morro no Parque do Ninho e na Ilha do Farol,
// distrito construído achatado e pouso seguindo o terreno.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity, validateCity } from '../src/world/generator';
import { encodeManifest, decodeManifest } from '../src/world/cityTypes';
import { terrainHeightAt, HEIGHT_FLAT_LEVEL } from '../src/world/terrain';
import { Collision } from '../src/world/collision';
import { setCityCells } from '../src/config';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const historia = generateCity('historia', 'historia-01');
const manifest = historia.manifest;
const cw = (c: number) => (c - 1152) * 4 + 2; // célula -> mundo (centro)

describe('relevo piloto (build 79)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(105);
    expect(VERSION).toBe('1.49.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.49.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.36.0] - 2026-12-28');
    expect(changelog).toContain('Build 79 — relevo piloto');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
  });

  test('cidade válida e alturas no manifest', () => {
    expect(validateCity(manifest, historia.chunks)).toEqual([]);
    expect(manifest.heights?.length).toBe(2304 * 2304);
  }, 30000);

  test('Parque do Ninho (praça desde a 86) e Ilha do Farol', () => {
    expect(terrainHeightAt(manifest, cw(560), cw(1660))).toBeGreaterThan(3); // praça da cidade (build 86, era morro de 16 m)
    expect(terrainHeightAt(manifest, cw(1620), cw(2090))).toBeGreaterThan(17);
    // Platôs autorais: ninho e correio baixos e planos.
    expect(terrainHeightAt(manifest, cw(560), cw(1360))).toBeLessThan(4);
    expect(terrainHeightAt(manifest, cw(639), cw(1292))).toBeLessThan(2);
  });

  test('distritos em morro desde a build 84, história no plano', () => {
    // Dona Cida segue no plano ao sul do patamar residencial;
    // comercial e industrial moram no patamar deles (build 84:
    // distrito construído não é mais achatado em 0).
    expect(terrainHeightAt(manifest, cw(750), cw(1091))).toBe(0);
    expect(terrainHeightAt(manifest, cw(1240), cw(1240))).toBeGreaterThan(9); // 2 degraus de bairro (build 86)
    expect(terrainHeightAt(manifest, cw(1430), cw(650))).toBeGreaterThan(20); // industrial/periferia, 4 degraus
    // Píer continua em 0 (deck em altura absoluta).
    const heights = manifest.heights!;
    for (let i = 0; i < manifest.cells.length; i++)
      if (manifest.cells[i] === 'I')
        expect(heights[i]).toBe(HEIGHT_FLAT_LEVEL);
  });

  test('costa do piloto desce pro mar', () => {
    // Sul da Ilha do Farol: areia acima da água, mar abaixo.
    let beach = -99, sea = 99;
    for (let z = 2090; z < 2304; z++) {
      const cell = manifest.cells[z * 2304 + 1620];
      const h = terrainHeightAt(manifest, cw(1620), cw(z));
      if (cell === 'A') beach = Math.max(beach, h);
      if (cell === 'M') sea = Math.min(sea, h);
    }
    expect(beach).toBeGreaterThan(0);
    expect(sea).toBeLessThan(-1);
  });

  test('pouso segue o terreno (surfaceAt)', () => {
    setCityCells(2304);
    try {
      const collision = new Collision(manifest);
      const hillTop = collision.surfaceAt(cw(560), cw(1660));
      expect(hillTop).toBeGreaterThan(3);
      expect(hillTop).toBeCloseTo(
        terrainHeightAt(manifest, cw(560), cw(1660)), 5);
      // Nadando na costa do piloto: linha da água, não o fundo.
      expect(collision.surfaceAt(cw(1620), cw(2280))).toBe(-0.12); // build 96: metade do corpo fora
    } finally {
      // Sem reset, o global contamina os testes seguintes
      // (ordem de arquivos varia: no CI build79 roda antes).
      setCityCells(384);
    }
  });

  test('alturas sobrevivem ao encode/decode do manifest', () => {
    const decoded = decodeManifest(encodeManifest(manifest))!;
    expect(decoded.heights?.length).toBe(2304 * 2304);
    expect(terrainHeightAt(decoded, cw(1620), cw(2090)))
      .toBeCloseTo(terrainHeightAt(manifest, cw(1620), cw(2090)), 5);
    // Manifest em disco é o mesmo relevo do gerador.
    const disk = decodeManifest(JSON.parse(
      readFileSync('data/cities/historia/manifest.json', 'utf8')))!;
    expect(disk.heights).toBeDefined();
    expect(terrainHeightAt(disk, cw(560), cw(1660))).toBeGreaterThan(3);
  });

  test('Modo Livre ganhou relevo próprio (build 82)', () => {
    const orla = generateCity('orla', 'fortaleza-01');
    expect(orla.manifest.heights?.length).toBe(384 * 384);
    expect(orla.manifest.relief?.type).toBe('morro-parque');
  });
});
