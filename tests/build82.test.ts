// Build 82: relevo no Modo Livre — seed sorteia o tipo
// (plano costeiro, colinas, morro no parque, encosta, vale),
// altura por célula no manifest, bairro acompanha o campo base
// e pouso/carros seguem o terreno. Plano em docs/RELEVO-LIVRE.md.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { generateCity, validateCity } from '../src/world/generator';
import { encodeManifest, decodeManifest } from '../src/world/cityTypes';
import { terrainHeightAt, levelToHeight, HEIGHT_FLAT_LEVEL } from '../src/world/terrain';
import { RELIEF_TYPES, planRelief } from '../src/world/relief';
import { Collision } from '../src/world/collision';
import { farBoxes } from '../src/world/farCity';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');
const orla = generateCity('orla', 'fortaleza-01');
const centro = generateCity('centro', 'centro-01');

describe('relevo no Modo Livre (build 82)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(83);
    expect(VERSION).toBe('1.38.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.38.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.38.0] - 2026-12-29');
    expect(changelog).toContain('Build 82 — relevo no Modo Livre');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.38.0...HEAD');
    expect(src('docs/RELEVO-LIVRE.md')).toContain('Morro no parque');
  });

  test('tipos nomeados com parâmetros', () => {
    expect(Object.keys(RELIEF_TYPES).sort()).toEqual([
      'colinas-suaves', 'encosta', 'morro-parque',
      'plano-costeiro', 'vale',
    ]);
    for (const t of Object.values(RELIEF_TYPES)) {
      expect(t.label.length).toBeGreaterThan(3);
      expect(t.amplitude).toBeGreaterThan(0);
      expect(t.wavelength).toBeGreaterThan(80);
      expect(t.parkBonus).toBeGreaterThan(0);
    }
  });

  test('seed sorteia o tipo, determinístico e variado', () => {
    expect(planRelief('orla', 'fortaleza-01').type.id)
      .toBe(planRelief('orla', 'fortaleza-01').type.id);
    const orlaTypes = new Set<string>();
    const centroTypes = new Set<string>();
    for (let i = 0; i < 40; i++) {
      orlaTypes.add(planRelief('orla', 'seed-' + i).type.id);
      centroTypes.add(planRelief('centro', 'seed-' + i).type.id);
    }
    // Orla não sorteia vale (cortaria a praia); Centro não
    // sorteia plano costeiro (não tem costa).
    expect(orlaTypes.has('vale')).toBe(false);
    expect(centroTypes.has('plano-costeiro')).toBe(false);
    expect(orlaTypes.size).toBeGreaterThanOrEqual(3);
    expect(centroTypes.size).toBeGreaterThanOrEqual(3);
  });

  test('cidades oficiais com relevo válido e visível', () => {
    for (const city of [orla, centro]) {
      expect(validateCity(city.manifest, city.chunks)).toEqual([]);
      expect(city.manifest.heights?.length).toBe(384 * 384);
      expect(city.manifest.relief?.label.length).toBeGreaterThan(3);
      expect(city.manifest.relief?.maxHeight).toBeGreaterThan(4);
    }
    expect(orla.manifest.relief?.type).toBe('morro-parque');
    expect(centro.manifest.relief?.type).toBe('colinas-suaves');
  });

  test('bairro acompanha o campo: rua e lote fora do 0, sem penhasco', () => {
    for (const city of [orla, centro]) {
      const { cells, heights } = city.manifest;
      let roadHigh = 0, lotHigh = 0;
      for (let i = 0; i < cells.length; i++) {
        const h = levelToHeight(heights![i]);
        if (cells[i] === 'V') roadHigh = Math.max(roadHigh, h);
        if (cells[i] === 'C') lotHigh = Math.max(lotHigh, h);
        // Declive entre vizinhos de terra <= 1,5 m por célula;
        // entre dois lotes o degrau é talude de terraço (build
        // 83), teto de 2 m.
        const x = i % 384, z = Math.floor(i / 384);
        for (const j of [x + 1 < 384 ? i + 1 : -1, z + 1 < 384 ? i + 384 : -1]) {
          if (j < 0 || 'MA'.includes(cells[i]) || 'MA'.includes(cells[j]))
            continue;
          const cap = cells[i] === 'C' || cells[j] === 'C' ? 8 : 6;
          expect(Math.abs(heights![i] - heights![j]))
            .toBeLessThanOrEqual(cap);
        }
      }
      expect(roadHigh).toBeGreaterThan(3);
      expect(lotHigh).toBeGreaterThan(3);
    }
  });

  test('costa da Orla: mar desce, areia sobe, píer em 0', () => {
    const { cells, heights } = orla.manifest;
    let seaMin = 99, sandMax = -99;
    for (let i = 0; i < cells.length; i++) {
      const h = levelToHeight(heights![i]);
      if (cells[i] === 'M') seaMin = Math.min(seaMin, h);
      if (cells[i] === 'A') sandMax = Math.max(sandMax, h);
      if (cells[i] === 'I') expect(heights![i]).toBe(HEIGHT_FLAT_LEVEL);
    }
    expect(seaMin).toBeLessThan(-1);
    expect(sandMax).toBeGreaterThan(0.5);
    expect(sandMax).toBeLessThan(2);
  });

  test('mesma seed, mesma cidade e mesmo relevo', () => {
    const again = generateCity('orla', 'fortaleza-01');
    expect(again.manifest.cells).toBe(orla.manifest.cells);
    expect([...again.manifest.heights!])
      .toEqual([...orla.manifest.heights!]);
    // Outra seed muda o relevo (e pode mudar o tipo).
    const other = generateCity('orla', 'outra-seed-42');
    expect([...other.manifest.heights!])
      .not.toEqual([...orla.manifest.heights!]);
  });

  test('pouso segue o terreno e comida nasce na altura', () => {
    const collision = new Collision(centro.manifest);
    // Ponto alto do Centro: superfície = terreno, não 0.
    let bestI = 0;
    centro.manifest.heights!.forEach((l, i) => {
      if (l > centro.manifest.heights![bestI]) bestI = i;
    });
    const wx = (bestI % 384 - 192 + 0.5) * 4;
    const wz = (Math.floor(bestI / 384) - 192 + 0.5) * 4;
    expect(collision.surfaceAt(wx, wz))
      .toBeCloseTo(terrainHeightAt(centro.manifest, wx, wz), 5);
    expect(collision.surfaceAt(wx, wz)).toBeGreaterThan(4);
    // Comida de chão em célula alta não fica enterrada.
    for (const city of [orla, centro])
      for (const chunk of city.chunks)
        for (const f of chunk.food) {
          const gx = chunk.chunk[0] * 32 + f.x;
          const gz = chunk.chunk[1] * 32 + f.z;
          const cell = city.manifest.cells[
            Math.floor(gz) * 384 + Math.floor(gx)];
          if ('SPAIE'.includes(cell))
            expect(f.y).toBeGreaterThanOrEqual(
              Math.max(0, levelToHeight(city.manifest.heights![
                Math.floor(gz) * 384 + Math.floor(gx)])) - 0.01);
        }
  });

  test('manifest em disco carrega o mesmo relevo', () => {
    for (const id of ['orla', 'centro']) {
      const disk = decodeManifest(JSON.parse(
        readFileSync(`data/cities/${id}/manifest.json`, 'utf8')))!;
      expect(disk.heights?.length).toBe(384 * 384);
      expect(disk.relief?.label.length).toBeGreaterThan(3);
      const decoded = decodeManifest(encodeManifest(disk))!;
      expect([...decoded.heights!]).toEqual([...disk.heights!]);
      expect(decoded.relief).toEqual(disk.relief);
    }
  });

  test('silhueta distante assenta no terreno', () => {
    const chunk = centro.chunks.find(c => c.buildings.length > 0)!;
    const boxes = farBoxes(chunk, centro.manifest);
    expect(boxes.length).toBe(chunk.buildings.length);
    for (const b of boxes)
      expect(b.y).toBeCloseTo(
        terrainHeightAt(centro.manifest, b.x, b.z), 5);
    expect(boxes.some(b => b.y > 0.5)).toBe(true);
  });

  test('História intacta: piloto autoral segue como estava', () => {
    const disk = decodeManifest(JSON.parse(
      readFileSync('data/cities/historia/manifest.json', 'utf8')))!;
    expect(disk.relief).toBeUndefined();
    expect(disk.heights?.length).toBe(2304 * 2304);
  });
});
