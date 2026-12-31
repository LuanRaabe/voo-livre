// Build 104 (v1.48.0): zip 25 do Luan — frota procedural (hatch, sedan,
// SUV, van, mini caminhão e ônibus), semáforos/placas/zebras como props,
// modo foto, qualidade gráfica no menu, trânsito distante e buzina,
// poleiro com recarga de energia mais rápida.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import { CAR_BODY_LENGTHS, CAR_BODY_WHEEL_R } from '../src/gameplay/carGeminiModel';
import { carLen, CAR_LENGTH } from '../src/gameplay/carTraffic';
import { createFlapGlide, stepFlapGlide } from '../src/birds/animation';

const RHYTHM = { flapHz: 2.3, burstBeats: [4, 5] as [number, number], glideTime: [1.1, 1.6] as [number, number] };

const src = (f: string) => readFileSync(f, 'utf8');

describe('versão (build 104)', () => {
  test('versão e build batem com package.json e CHANGELOG', () => {
    expect(BUILD_NUMBER).toBe(104);
    expect(VERSION).toBe('1.48.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.48.0');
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
    expect(cars).toContain('createCarGeminiModel');
    expect(cars).toContain('updateCarGeminiVisuals');
    expect(cars).toContain('antiOverlapScale');
    expect(cars).toContain("state.length = CAR_BODY_LENGTHS[bodyType]");
    expect(cars).toContain('bodies(t: number)');
  });

  test('modelo gira rodas, acende luz de freio e pisca seta', () => {
    const model = src('src/gameplay/carGeminiModel.ts');
    expect(model).toContain('u.taillightMat.emissiveIntensity = braking ? 3.2 : 0.35');
    expect(model).toContain("u.blinkLMat.emissiveIntensity = blinker === 'left' && blinkOn ? 2.6 : 0");
    expect(model).toContain("u.blinkRMat.emissiveIntensity = blinker === 'right' && blinkOn ? 2.6 : 0");
    expect(model).toContain('for (const w of u.wheels) w.rotation.x = spin;');
  });
});

describe('semáforos, placas e zebras (build 104)', () => {
  test('props do mapa com ciclo verde/amarelo/vermelho', () => {
    const props = src('src/world/streetPropsGemini.ts');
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
    expect(main).toContain("import { StreetPropsManager } from './world/streetPropsGemini'");
    expect(main).toContain('streetProps = new StreetPropsManager(collision)');
    expect(main).toContain('streetProps?.update(simTime, flight.x, flight.z)');
    expect(main).toContain('streetProps.clear()');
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
    const main = src('src/main.ts');
    expect(main).toContain('function enterPhotoMode()');
    expect(main).toContain('function exitPhotoMode()');
    expect(main).toContain('function capturePhoto()');
    expect(main).toContain("renderer.domElement.toDataURL('image/png')");
    expect(main).toContain('if (photoMode && (input.pressed(\'Escape\') || input.pressed(\'KeyP\') || gamepad.pressed.start))');
  });
});

describe('qualidade gráfica no modal (build 104)', () => {
  test('preferências gravadas no navegador e aplicadas', () => {
    const main = src('src/main.ts');
    expect(main).toContain("const QUALITY_PREFS_KEY = 'voo-livre:quality-prefs'");
    expect(main).toContain('function loadQualityPrefs()');
    expect(main).toContain('function saveQualityPrefs()');
    expect(main).toContain('function applyQualityPrefs()');
    expect(main).toContain("mkPills('Sombras'");
    expect(main).toContain("mkPills('Distância'");
    expect(main).toContain("mkPills('Tráfego'");
    expect(main).toContain("qualityPrefs.traffic !== 'desligado'");
    expect(main).toContain("if (qualityPrefs.mode === 'auto') quality.sample(dt, applyQuality);");
  });

  test('mantém os presets de controle (build 103) no modal', () => {
    const main = src('src/main.ts');
    const modal = main.slice(main.indexOf('const openControlsModal'), main.indexOf('ctrlBtn.addEventListener'));
    expect(modal).toContain('renderPresetControls(bodyEl)');
  });
});

describe('som de cidade, buzina e poleiro (build 104)', () => {
  test('trânsito distante e buzina no áudio e no laço principal', () => {
    const sound = src('src/audio/sound.ts');
    expect(sound).toContain('setCityAmbient(level: number)');
    expect(sound).toContain('honk()');
    const main = src('src/main.ts');
    expect(main).toContain('sound.setCityAmbient(');
    expect(main).toContain('sound.honk()');
  });

  test('poleiro recarrega energia mais rápido', () => {
    const main = src('src/main.ts');
    expect(main).toContain('landedOnPerch = landKind === \'perch\'');
    expect(main).toContain('hunger.energy = Math.min(100, hunger.energy + 9.0 * dt)');
    expect(main).toContain('Poleiro! Energia recarregando rápido (+5)');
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
    const main = src('src/main.ts');
    expect(main).toContain('visualFlap: hovering || flappingNow,');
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
});
