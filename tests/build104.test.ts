// Build 104 (v1.48.0): zip 25 do Luan — frota procedural (hatch, sedan,
// SUV, van, mini caminhão e ônibus), semáforos/placas/zebras como props,
// modo foto, qualidade gráfica no menu, trânsito distante e buzina,
// poleiro com recarga de energia mais rápida.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import { CAR_BODY_LENGTHS, CAR_BODY_WHEEL_R } from '../src/gameplay/carModels';
import { carLen, CAR_LENGTH } from '../src/gameplay/carTraffic';
import { createFlapGlide, stepFlapGlide } from '../src/birds/animation';
import { newFlight, stepFlight } from '../src/birds/flight';
import { speciesById } from '../src/birds/species';

const RHYTHM = { flapHz: 2.3, burstBeats: [4, 5] as [number, number], glideTime: [1.1, 1.6] as [number, number] };

const src = (path: string) => readProjectSource(path);

describe('versão (build 104)', () => {
  test('versão e build batem com package.json e CHANGELOG', () => {
    expect(BUILD_NUMBER).toBe(110);
    expect(VERSION).toBe('1.51.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.0');
    expect(src('CHANGELOG.md')).toContain('Build 104');
  });
});

describe('frota procedural (build 104)', () => {
  test('seis tipos de veículo com comprimentos e raios de roda', () => {
    expect(Object.keys(CAR_BODY_LENGTHS).sort()).toEqual(['bus', 'hatch', 'sedan', 'suv', 'truck', 'van']);
    expect(CAR_BODY_LENGTHS.bus).toBeGreaterThan(CAR_BODY_LENGTHS.hatch);
    expect(CAR_BODY_LENGTHS.bus).toBe(9.0);
    expect(CAR_BODY_LENGTHS.truck).toBe(5.3);
    for (const k of Object.keys(CAR_BODY_WHEEL_R)) {
      expect(CAR_BODY_WHEEL_R[k as keyof typeof CAR_BODY_WHEEL_R]).toBeGreaterThan(0.2);
    }
  });

  test('comprimento real do veículo entra no trânsito e na anti-colisão', () => {
    expect(carLen()).toBe(CAR_LENGTH);
    expect(carLen({ length: 9 })).toBe(9);
    const traffic = src('src/gameplay/carTraffic.ts');
    expect(traffic).toContain('export function carLen');
    expect(traffic).toContain('length?: number');
    const cars = src('src/gameplay/cars.ts');
    expect(cars).toContain('createCarFleetModel');
    expect(cars).toContain('updateCarVisuals');
    expect(cars).toContain('antiOverlapScale');
    expect(cars).toContain("state.length = CAR_BODY_LENGTHS[bodyType]");
    expect(cars).toContain('bodies(t: number)');
  });

  test('modelo gira rodas, acende luz de freio e pisca seta', () => {
    const model = src('src/gameplay/carModels.ts');
    expect(model).toContain('u.taillightMat.emissiveIntensity = braking ? 3.2 : (0.35 + nightFactor * 0.95)');
    expect(model).toContain("u.blinkLMat.emissiveIntensity = blinker === 'left' && blinkOn ? 2.6 : 0");
    expect(model).toContain("u.blinkRMat.emissiveIntensity = blinker === 'right' && blinkOn ? 2.6 : 0");
    expect(model).toContain('for (const w of u.wheels) w.rotation.x = spin;');
  });
});

describe('semáforos, placas e zebras (build 104)', () => {
  test('props do mapa com ciclo verde/amarelo/vermelho', () => {
    const props = src('src/world/streetProps.ts');
    expect(props).toContain('export class StreetPropsManager');
    expect(props).toContain('createTrafficLightMesh');
    expect(props).toContain('createStopSignMesh');
    expect(props).toContain('createCrosswalkMesh');
    expect(props).toContain('createRoundaboutIsland');
    expect(props).toContain('cyc < 5.5 ? 2.4 : 0');
    expect(props).toContain('cyc >= 5.5 && cyc < 7.0 ? 2.4 : 0');
    expect(props).toContain('cyc >= 7.0 ? 2.6 : 0');
  });

  test('main cria, atualiza e limpa os props junto com a cidade', () => {
    const main = src('src/main.ts');
    const session = src('src/gameplay/gameSession.ts');
    const worldFrame = src('src/gameplay/gameWorldFrame.ts');
    expect(main).toContain("import { StreetPropsManager } from './world/streetProps'");
    expect(session).toContain('context.streetProps = new context.StreetPropsManager(context.collision)');
    expect(worldFrame).toContain('context.streetProps?.update(dt, {');
    expect(worldFrame).toContain('activeChunkKeys');
    expect(session).toContain('context.streetProps.dispose()');
  });
});

describe('modo foto (build 104)', () => {
  test('botões e barra no HTML e estilo que esconde o HUD', () => {
    const html = src('src/ui/index.template.html');
    expect(html).toContain('id="btn-photo-mode"');
    expect(html).toContain('id="photo-bar"');
    expect(html).toContain('id="btn-photo-save"');
    expect(html).toContain('id="btn-photo-exit"');
    const css = src('src/ui/styles.css');
    expect(css).toContain('body.photo-mode #hud');
    expect(css).toContain('body.photo-mode #photo-bar { display: flex; }');
  });

  test('pausa, esconde a pausa, salva PNG e sai no Escape/P', () => {
    const pause = src('src/ui/gamePauseController.ts');
    const main = src('src/main.ts');
    const input = src('src/gameplay/gameInput.ts');
    expect(pause).toContain('function enterPhotoMode()');
    expect(pause).toContain('function exitPhotoMode()');
    expect(pause).toContain('function capturePhoto()');
    expect(pause).toContain('options.captureImage()');
    expect(main).toContain("renderer.domElement.toDataURL('image/png')");
    expect(input).toContain("context.photoMode && (context.input.pressed('Escape')");
  });
});

describe('qualidade gráfica no modal (build 104)', () => {
  test('preferências gravadas no navegador e aplicadas', () => {
    const main = src('src/main.ts');
    const prefs = src('src/ui/qualityPreferences.ts');
    const panel = src('src/ui/controlSettingsPanel.ts');
    const renderer = src('src/gameplay/gameRenderer.ts');
    const quality = src('src/gameplay/gameQualityController.ts');
    expect(prefs).toContain("const QUALITY_PREFS_KEY = 'voo-livre:quality-prefs'");
    expect(prefs).toContain('function loadQualityPrefs(');
    expect(main).toContain('function saveQualityPrefs()');
    expect(quality).toContain('function applyQualityPrefs()');
    expect(panel).toContain("pills('Sombras'");
    expect(panel).toContain("pills('Distância'");
    expect(panel).toContain("pills('Tráfego'");
    expect(quality).toContain("options.qualityPrefs.traffic !== 'desligado'");
    expect(renderer).toContain("if (context.qualityPrefs.mode === 'auto') context.quality.sample(dt, context.applyQuality);");
  });

  test('mantém os presets de controle (build 103) no modal', () => {
    const panel = src('src/ui/controlSettingsPanel.ts');
    expect(panel).toContain('renderPresetControls(bodyEl)');
  });
});

describe('som de cidade, buzina e poleiro (build 104)', () => {
  test('trânsito distante e buzina no áudio e no laço principal', () => {
    const sound = src('src/audio/sound.ts');
    const renderer = src('src/gameplay/gameRenderer.ts');
    expect(sound).toContain('setCityAmbient(level: number)');
    expect(sound).toContain('honk()');
    expect(renderer).toContain('context.sound.setCityAmbient(');
    expect(renderer).toContain('context.sound.honk()');
  });

  test('poleiro recarrega energia mais rápido', () => {
    const simulation = src('src/gameplay/gameSimulation.ts');
    expect(simulation).toContain('context.landedOnPerch = landKind === \'perch\'');
    expect(simulation).toContain('context.hunger.energy = Math.min(100, context.hunger.energy + 9.0 * dt)');
    expect(simulation).toContain('Poleiro! Energia recarregando rápido (+5)');
  });

  test('no modo dois analógicos o botão de pouso fica à esquerda do analógico direito', () => {
    const touch = src('src/ui/touchControls.ts');
    expect(touch).toContain("document.getElementById('btn-accel')");
    expect(touch).toContain("landBtn.style.right = '148px';");
    expect(touch).toContain("landBtn.style.bottom = '34px';");
    expect(touch).toContain('resetLandPos();');
  });

  test('pairando ou acelerando no twin-stick as asas batem sempre (sem planeio visual)', () => {
    const anim = src('src/birds/animation.ts');
    expect(anim).toContain('visualFlap?: boolean;');
    expect(anim).toContain('const visualFlap = ctx.wantFlap || ctx.visualFlap === true;');
    const simulation = src('src/gameplay/gameSimulation.ts');
    expect(simulation).toContain('visualFlap: context.hovering || context.flappingNow,');
    const flight = src('src/birds/flight.ts');
    expect(flight).toContain('const isTwinHover = twinMode && s.speed <= 0.05;');
    expect(flight).toContain('(input.throttle ?? 0) > 0.02 || s.speed <= 0.05');
    const st = createFlapGlide(1);
    st.phase = 'glide';
    let step = stepFlapGlide(st, RHYTHM, {
      wantFlap: false, visualFlap: true, diving: false, forced: false,
      speed: 0, cruise: 16, minSpeed: 6, energy: 100,
    }, 0.016);
    expect(step.phase).toBe('burst');
    expect(step.physicsEnvelope).toBe(0);
    for (let i = 0; i < 120; i++) {
      step = stepFlapGlide(st, RHYTHM, {
        wantFlap: false, visualFlap: true, diving: false, forced: false,
        speed: 0, cruise: 16, minSpeed: 6, energy: 100,
      }, 0.016);
      expect(step.phase).toBe('burst');
    }
    expect(step.envelope).toBe(1);
  });

  test('mantém BirdPose (build 101) e Menu.onOpenControls', () => {
    expect(src('src/birds/animation.ts')).toContain('startle?: number;');
    expect(src('src/ui/menu.ts')).toContain('onOpenControls: (() => void) | null = null;');
  });

  test('botão de pouso desacelera até parar antes de pairar', () => {
    const actions = src('src/gameplay/gameActions.ts');
    const simulation = src('src/gameplay/gameSimulation.ts');
    expect(actions).toContain("context.mode = 'landing'; context.landingApproach = true;");
    expect(simulation).toContain('landing: context.landingApproach && context.mode === \'landing\',');
    expect(simulation).toContain("if (context.mode === 'landing' && context.landingApproach && context.flight.speed <= 0.05)");
    const pombo = speciesById('pombo');
    const s = newFlight(0, 40, 0, 0); s.speed = 16;
    for (let i = 0; i < 120; i++)
      stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, landing: true }, pombo, 1 / 60, 100);
    expect(s.speed).toBeLessThanOrEqual(0.05);
    const t = newFlight(0, 40, 0, 0); t.speed = 16;
    for (let i = 0; i < 120; i++)
      stepFlight(t, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 1, strafe: 1, landing: true }, pombo, 1 / 60, 100);
    expect(t.speed).toBeLessThanOrEqual(0.05);
    expect(t.x).toBeCloseTo(0, 6);
  });

  test('voo lateral mais devagar', () => {
    const flightSrc = src('src/birds/flight.ts');
    expect(flightSrc).toContain('latVel = sIn * 5.0;');
    expect(flightSrc).toContain('const strafe = input.turn * 1.5;');
    const pombo = speciesById('pombo');
    const s = newFlight(0, 40, 0, 0); s.speed = 0.02;
    for (let i = 0; i < 120; i++)
      stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 0, strafe: 0 }, pombo, 1 / 60, 100);
    const x0 = s.x;
    for (let i = 0; i < 60; i++)
      stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 0, strafe: 1 }, pombo, 1 / 60, 100);
    expect(x0 - s.x).toBeGreaterThan(2);
    expect(x0 - s.x).toBeLessThan(5.2);
  });

  test('modo história esconde velocidade, altura e pontos', () => {
    expect(src('src/ui/hud.ts')).toContain('setStatsVisible(v: boolean)');
    expect(src('src/gameplay/gameSession.ts')).toContain("context.hud.setStatsVisible(sel.mode !== 'historia');");
  });
});
