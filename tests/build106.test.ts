// Build 106 (v1.49.1): zip 36 do Luan — prédios de distrito com altura
// natural e malhas fundidas por material, fumaça presa ao dono, cache de
// placas, ModelViewer preguiçoso, alvo A/B da entrega e cache no Vercel.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (path: string) => readProjectSource(path);

describe('versão (build 106)', () => {
  test('versão e build batem com package.json e CHANGELOG', () => {
    expect(BUILD_NUMBER).toBe(110);
    expect(VERSION).toBe('1.51.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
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
    expect(cb).toContain("buildDistrictConstruction, buildDistrictConstructionLod, unregisterDistrictSmoke");
    // Zip 48: centro usa o modelo completo e os anéis externos o LOD procedural.
    expect(cb).toContain('const proc = level === 2');
    expect(cb).toContain('buildDistrictConstruction(b.type, gx, gz, f.w, f.d, b.h, group)');
    expect(cb).toContain('buildDistrictConstructionLod(b.type, gx, gz, f.w, f.d, b.h)');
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
    const debug = src('src/debug/gameDebugController.ts');
    // Zip 46/108: ModelViewer vira chunk carregado sob demanda.
    expect(debug).toContain('let modelViewer: ModelViewer | null = null;');
    expect(debug).toContain('async function ensureModelViewer(): Promise<ModelViewer> {');
    expect(debug).toContain("import('./modelViewer')");
    expect(debug).toContain('modelViewer = new module.ModelViewer(document.body, closeDebug);');
    expect(debug).toContain('viewer.open()');
  });

  test('alvo A/B da entrega usa deliveryPin', () => {
    const renderer = src('src/gameplay/gameRenderer.ts');
    const worldFrame = src('src/gameplay/gameWorldFrame.ts');
    // Zip 44: o alvo A/B mora no MissionCoordinator e o HUD o lê.
    expect(renderer).toContain('} else if (context.missions.deliveryPin) {');
    expect(worldFrame).toContain('context.mapView.setPins(context.mapPins, -1)');
    const mc = src('src/gameplay/missionCoordinator.ts');
    expect(mc).toContain('deliveryPin: DeliveryPin | null = null;');
    expect(mc).toContain('this.deliveryPin = null;');
    expect(mc).toContain('onDeliveryPinChanged');
  });

  test('vercel.json tem cache imutável e no-cache', () => {
    const v = JSON.parse(src('vercel.json'));
    const headers: { source: string; headers: { key: string; value: string }[] }[] = v.headers;
    expect(headers.some(h => h.headers.some(x => x.value === 'public, max-age=31536000, immutable'))).toBe(true);
    expect(headers.some(h => h.source.includes('index') && h.headers.some(x => x.value === 'no-cache'))).toBe(true);
  });
});
