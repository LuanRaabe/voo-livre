// Build 105 (v1.49.1): zip 33 do Luan — dia/noite e clima no modal,
// térmicas, ninho, cachorro, prédios por distrito, nomes de rua, corrida
// aérea, entrega A→B, penas raras, conquistas, missões curtas e modelos
// procedurais renomeados (sem "Gemini").
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync, existsSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';

const src = (path: string) => readProjectSource(path);

describe('versão (build 105)', () => {
  test('versão e build batem com package.json e CHANGELOG', () => {
    expect(BUILD_NUMBER).toBe(110);
    expect(VERSION).toBe('1.51.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    expect(src('CHANGELOG.md')).toContain('Build 105');
  });
});

describe('dia/noite e clima (build 105)', () => {
  test('modal tem Horário e Clima e o laço aplica o ciclo', () => {
    const main = src('src/main.ts');
    expect(main).toContain("mkPills('Horário'");
    expect(main).toContain("mkPills('Clima'");
    expect(main).toContain('dayNight.update(envTime, timeOfDay, scene, sun, hemi)');
    expect(main).toContain('weather.update(dt, flight.x, flight.y, flight.z, weatherMode)');
  });

  test('modo noite escurece e modo dia clareia', async () => {
    // @ts-ignore: three não tem tipos no projeto e o jogo usa THREE global
    const THREE = await import('three');
    (globalThis as any).THREE = THREE;
    const { DayNightCycle } = await import('../src/world/dayNight');
    const dn = new DayNightCycle();
    const mk = () => ({ copy: () => {}, color: { copy: () => {} } }) as any;
    const day = dn.update(10, 'dia', mk(), mk(), mk());
    const night = dn.update(10, 'noite', mk(), mk(), mk());
    expect(day.nightFactor).toBe(0);
    expect(night.nightFactor).toBe(1);
  });
});

describe('novos sistemas da cidade (build 105)', () => {
  test('arquivos dos sistemas existem', () => {
    for (const f of [
      'src/world/thermals.ts', 'src/world/nest.ts', 'src/world/weather.ts',
      'src/world/districtBuildings.ts', 'src/gameplay/dogModel.ts',
      'src/gameplay/deliveryMission.ts', 'src/gameplay/airRace.ts',
      'src/gameplay/collectibles.ts', 'src/gameplay/achievements.ts',
      'src/gameplay/freeMissions.ts',
    ]) expect(existsSync(f)).toBe(true);
  });

  test('main cria e limpa os sistemas junto com a cidade', () => {
    const main = src('src/main.ts');
    expect(main).toContain('thermals = new ThermalSystem(collision)');
    expect(main).toContain('dogs = new DogSystem(collision)');
    // Zips 42-44: os sistemas de missão vivem no MissionCoordinator.
    expect(main).toContain('missions.attach(scene, collision, manifest.spawn.x, manifest.spawn.z)');
    expect(main).toContain('missions.dispose()');
    expect(main).toContain('carRide.reset()');
    expect(main).toContain('if (thermals) { thermals.dispose(); scene.remove(thermals.group); }');
    const mc = src('src/gameplay/missionCoordinator.ts');
    expect(mc).toContain('new DeliveryMission(collision)');
    expect(mc).toContain('new AirRaceSystem(collision)');
    expect(mc).toContain('new CollectibleSystem(collision)');
    expect(mc).toContain('new NestSite(collision, spawnX, spawnZ)');
  });

  test('corrida aérea, entrega, penas e conquistas são atualizadas', () => {
    const main = src('src/main.ts');
    expect(main).toContain("Iniciar Corrida Aérea (3 NPCs)");
    expect(main).toContain("reportFreeMission('flyDist'");
    expect(main).toContain('Pena rara coletada!');
    expect(main).toContain('Corrida concluída!');
    expect(main).toContain('De volta ao ninho!');
  });

  test('nomes de rua aparecem ao voar baixo', () => {
    const props = src('src/world/streetProps.ts');
    expect(props).toContain('streetNameAt(x: number, z: number)');
    expect(src('src/main.ts')).toContain('streetProps.streetNameAt(flight.x, flight.z)');
  });
});

describe('modelos procedurais sem "Gemini" (build 105)', () => {
  test('arquivos renomeados e nenhuma referência antiga no código', () => {
    for (const f of [
      'src/birds/proceduralModel.ts', 'src/birds/proceduralAnimations.ts',
      'src/birds/chickenModel.ts', 'src/birds/dragonModel.ts',
      'src/gameplay/carModels.ts', 'src/gameplay/catModel.ts',
      'src/gameplay/pedestrianProceduralModel.ts', 'src/world/streetProps.ts',
    ]) expect(existsSync(f)).toBe(true);
    expect(existsSync('src/gameplay/carGeminiModel.ts')).toBe(false);
    expect(existsSync('src/world/streetPropsGemini.ts')).toBe(false);
    expect(src('src/gameplay/cars.ts')).not.toContain('Gemini');
    expect(src('src/main.ts')).not.toContain('Gemini');
  });
});
