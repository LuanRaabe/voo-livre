import { describe, expect, test } from 'bun:test';
import { createGameQualityController } from '../src/gameplay/gameQualityController';
import type { QualityPrefs } from '../src/ui/qualityPreferences';

function createFixture(qualityPrefs: QualityPrefs) {
  const camera = { far: 1000, updateProjectionMatrix() {} };
  const scene = { fog: { far: 1000 } };
  const quality = {
    tier: 2,
    settings: { pixelRatio: 1, shadowSize: 1024, cloudScale: 1 },
  };
  const cars = { group: { visible: true } };
  const pedestrians = { group: { visible: true } };
  let applied = 0;
  const controller = createGameQualityController({
    camera, scene, quality, qualityPrefs,
    applyQuality: () => { applied++; },
    getCars: () => cars,
    getPedestrians: () => pedestrians,
  });
  return { camera, scene, quality, cars, pedestrians, controller, get applied() { return applied; } };
}

describe('game quality controller', () => {
  test('applies selected quality, view distance, and traffic preference', () => {
    const fixture = createFixture({ mode: 'baixa', viewDistance: 'curta', traffic: 'desligado' });

    fixture.controller.applyQualityPrefs();

    expect(fixture.quality.tier).toBe(4);
    expect(fixture.applied).toBe(1);
    expect(fixture.camera.far).toBe(650);
    expect(fixture.scene.fog?.far).toBe(598);
    expect(fixture.cars.group.visible).toBe(false);
    expect(fixture.pedestrians.group.visible).toBe(false);
  });

  test('keeps automatic quality and enables traffic for the default preference', () => {
    const fixture = createFixture({ mode: 'auto', viewDistance: 'longa', traffic: 'normal' });

    fixture.controller.applyQualityPrefs();

    expect(fixture.quality.tier).toBe(2);
    expect(fixture.applied).toBe(0);
    expect(fixture.camera.far).toBe(1350);
    expect(fixture.scene.fog?.far).toBe(1242);
    expect(fixture.cars.group.visible).toBe(true);
    expect(fixture.pedestrians.group.visible).toBe(true);
  });
});
