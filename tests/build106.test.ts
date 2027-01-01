// Build 106 (v1.49.1): zip 36 do Luan — prédios de distrito com altura
// natural e malhas fundidas por material, fumaça presa ao dono, cache de
// placas, ModelViewer preguiçoso, alvo A/B da entrega e cache no Vercel.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (f: string) => readFileSync(f, 'utf8');

describe('versão (build 106)', () => {
  test('versão e build batem com package.json e CHANGELOG', () => {
    expect(BUILD_NUMBER).toBe(107);
    expect(VERSION).toBe('1.49.2');
    expect(JSON.parse(src('package.json')).version).toBe('1.49.2');
    expect(src('CHANGELOG.md')).toContain('Build 106');
  });
});

describe('prédios de distrito (build 106)', () => {
  test('altura natural, malhas fundidas e fumaça com dono', () => {
    const db = src('src/world/districtBuildings.ts');
    expect(db).toContain('function mergeStaticMeshesByMaterial');
    expect(db).toContain('targetH?: number');
    expect(db).toContain('smokeOwner?: any');
    expect(db).toContain('export function unregisterDistrictSmoke');
    expect(db).toContain('natH: 14.6');
    expect(db).toContain('userData.isSmoke = true');
    expect(db).toContain('mergeStaticMeshesByMaterial(res.group)');
  });

  test('chunk passa altura e dono, e limpa fumaça ao descarregar', () => {
    const cb = src('src/world/chunkBuilder.ts');
    expect(cb).toContain("import { buildDistrictConstruction, unregisterDistrictSmoke } from './districtBuildings'");
    expect(cb).toContain('if (level === 2)');
    expect(cb).toContain('buildDistrictConstruction(b.type, gx, gz, f.w, f.d, b.h, group)');
    expect(cb).toContain('unregisterDistrictSmoke(group);');
  });

  test('semente dos distritos mantém o cálculo estável', () => {
    const gen = src('src/world/generator.ts');
    expect(gen).toContain("import { Rng } from '../core/rng'");
    expect(gen).toContain('const freeDistrictAt = (x: number, z: number): HistoriaDistrict =>');
  });

  test('placas de rua reutilizam o material', () => {
    const props = src('src/world/streetProps.ts');
    expect(props).toContain('const streetSignMatCache = new Map<string, any>();');
    expect(props).toContain('streetSignMatCache.get(name)');
  });
});

describe('integração (build 106)', () => {
  test('ModelViewer só é criado ao abrir o debug', () => {
    const main = src('src/main.ts');
    expect(main).toContain('let modelViewer: ModelViewer | null = null;');
    expect(main).toContain('function ensureModelViewer(): ModelViewer {');
    expect(main).toContain('ensureModelViewer().open()');
    expect(main).toContain('if (!modelViewer) modelViewer = new ModelViewer(document.body, () => closeDebug());');
  });

  test('alvo A/B da entrega usa deliveryPin', () => {
    const main = src('src/main.ts');
    expect(main).toContain('let deliveryPin: { x: number; z: number; label: string } | null = null;');
    expect(main).toContain('deliveryPin = null;');
    expect(main).toContain('} else if (deliveryPin) {');
    expect(main).toContain('mapView.setPins(mapPins, -1)');
  });

  test('vercel.json tem cache imutável e no-cache', () => {
    const v = JSON.parse(src('vercel.json'));
    const headers: { source: string; headers: { key: string; value: string }[] }[] = v.headers;
    expect(headers.some(h => h.headers.some(x => x.value === 'public, max-age=31536000, immutable'))).toBe(true);
    expect(headers.some(h => h.source.includes('index') && h.headers.some(x => x.value === 'no-cache'))).toBe(true);
  });
});
