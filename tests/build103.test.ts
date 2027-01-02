// Build 103 (v1.47.0): zip 21 do Luan — presets de controle e modo
// dois analógicos (twin-stick): o analógico direito acelera, freia/voa
// de ré e voa de lado no planeio, sem stall; o pássaro paira em
// velocidade zero. Teclado U/J/K/H e RT/LT + LB/RB do controle.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { stepFlight, newFlight } from '../src/birds/flight';
import { speciesById } from '../src/birds/species';
import { mapGamepad } from '../src/core/gamepad';
import {
  CONTROL_PRESETS, DEFAULT_CONTROL_PREFS, loadControlPrefs, saveControlPrefs,
} from '../src/ui/controlPresets';

const src = (path: string) => readProjectSource(path);
const pombo = speciesById('pombo');

describe('presets de controle (build 103)', () => {
  test('três presets: Padrão, Minimalista e Dois Analógicos', () => {
    expect(CONTROL_PRESETS.map(p => p.id)).toEqual(['padrao', 'minimalista', 'twin-stick']);
    for (const p of CONTROL_PRESETS) {
      expect(p.label.length).toBeGreaterThan(0);
      expect(p.desc.length).toBeGreaterThan(0);
    }
    expect(DEFAULT_CONTROL_PREFS.preset).toBe('padrao');
    expect(DEFAULT_CONTROL_PREFS.invertY).toBe(false);
    expect(DEFAULT_CONTROL_PREFS.autoRearCam).toBe(true);
    expect(DEFAULT_CONTROL_PREFS.stickSens).toBe(1);
  });

  test('preferências são gravadas e lidas do armazenamento', () => {
    const mem = new Map<string, string>();
    const prev = (globalThis as any).localStorage;
    (globalThis as any).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
    };
    try {
      expect(loadControlPrefs()).toEqual(DEFAULT_CONTROL_PREFS);
      saveControlPrefs({ preset: 'twin-stick', invertY: true, autoRearCam: false, stickSens: 1.2 });
      expect(loadControlPrefs()).toEqual({ preset: 'twin-stick', invertY: true, autoRearCam: false, stickSens: 1.2 });
      mem.set('voo-livre-control-prefs-v1', '{"preset":"invalido","stickSens":9}');
      const p = loadControlPrefs();
      expect(p.preset).toBe('padrao');
      expect(p.stickSens).toBe(1.4);
    } finally {
      (globalThis as any).localStorage = prev;
    }
  });

  test('modal de controles tem o bloco de presets e o botão do menu abre o modal', () => {
    const panel = src('src/ui/controlSettingsPanel.ts');
    expect(panel).toContain('renderPresetControls(bodyEl);');
    expect(panel).toContain("title.textContent = 'Modo de controle';");
    expect(panel).toContain("checkbox('Inverter Y'");
    expect(panel).toContain("checkbox('Câmera volta ao acelerar'");
    expect(panel).toContain('options.touch.applyPreset(preset.id);');
    expect(panel).toContain('options.menu.onOpenControls = openControlsModal;');
    const menu = src('src/ui/menu.ts');
    expect(menu).toContain('onOpenControls: (() => void) | null = null;');
  });

  test('joystick direito do touch só aparece no modo Dois Analógicos', () => {
    const touch = src('src/ui/touchControls.ts');
    expect(touch).toContain("el.id = 'joystick-right';");
    expect(touch).toContain("this.input.joyRightX = dx / maxR;");
    expect(touch).toContain("this.preset === 'twin-stick'");
    expect(touch).toContain("if (accelBtn) accelBtn.style.display = 'none';");
  });
});

describe('teclado e controle no modo dois analógicos (build 103)', () => {
  test('teclado U/J acelera e freia; K/H vai de lado; U também é boost', () => {
    const input = src('src/core/input.ts');
    expect(input).toContain("this.keys.has('KeyU')");
    expect(input).toContain("this.keys.has('KeyJ')");
    expect(input).toContain("this.keys.has('KeyK')");
    expect(input).toContain("this.keys.has('KeyH')");
    expect(input).toContain('joyRightX = 0; joyRightY = 0;');
    expect(input).toContain("|| this.keys.has('KeyU') || (this.pad?.boost ?? false)");
  });

  test('controle expõe RT/LT analógicos e LB/RB', () => {
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    buttons[7] = { pressed: false, value: 0.6 };
    buttons[6] = { pressed: false, value: 0.3 };
    buttons[4] = { pressed: true, value: 1 };
    const st = mapGamepad({ axes: [0, 0, 0, 0], buttons });
    expect(st.rt).toBeCloseTo(0.6, 6);
    expect(st.lt).toBeCloseTo(0.3, 6);
    expect(st.lb).toBe(true);
    expect(st.rb).toBe(false);
    const off = mapGamepad(null);
    expect(off.rt).toBe(0);
    expect(off.lt).toBe(0);
    expect(off.lb).toBe(false);
    expect(off.rb).toBe(false);
  });
});

describe('voo twin-stick (build 103)', () => {
  test('frente acelera proporcional e soltar mantém o momentum', () => {
    const s = newFlight(0, 50, 0, 0); s.speed = pombo.cruise;
    const flap = stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 1, strafe: 0 }, pombo, 1 / 60, 100);
    expect(flap).toBe(true);
    expect(s.speed).toBeGreaterThan(pombo.cruise);
    const v = s.speed;
    stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 0, strafe: 0 }, pombo, 1 / 60, 100);
    expect(s.speed).toBeGreaterThan(0);
    expect(s.speed).toBeLessThanOrEqual(v);
    expect(s.speed).toBeGreaterThan(pombo.minSpeed);
  });

  test('trás freia até zero e depois voa de ré', () => {
    const s = newFlight(0, 50, 0, 0); s.speed = 12;
    for (let i = 0; i < 90; i++)
      stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: -1, strafe: 0 }, pombo, 1 / 60, 100);
    expect(s.speed).toBeLessThanOrEqual(0.05);
    for (let i = 0; i < 180; i++)
      stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: -1, strafe: 0 }, pombo, 1 / 60, 100);
    expect(s.speed).toBeLessThan(-1);
    expect(s.speed).toBeGreaterThanOrEqual(-6.5 - 1e-6);
  });

  test('velocidade zero paira: não cai, encosta no pitch de pairar e o strafe move de lado', () => {
    const s = newFlight(0, 50, 0, 0); s.speed = 0.02;
    for (let i = 0; i < 120; i++)
      stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 0, strafe: 0 }, pombo, 1 / 60, 100);
    expect(s.pitch).toBeGreaterThan(0.6);
    expect(s.vy).toBeCloseTo(0, 1);
    expect(s.y).toBeGreaterThan(49.9);
    const z0 = s.z;
    for (let i = 0; i < 30; i++)
      stepFlight(s, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 0, strafe: 1 }, pombo, 1 / 60, 100);
    // heading 0: direita = -X
    expect(s.x).toBeLessThan(-0.5);
    expect(s.speed).toBeLessThanOrEqual(0.05);
    expect(s.z).toBeLessThanOrEqual(z0 + 0.05);
  });

  test('strafe não tem efeito com velocidade pra frente', () => {
    const mk = () => { const s = newFlight(0, 50, 0, 0); s.speed = 20; return s; };
    const a = mk(); const b = mk();
    for (let i = 0; i < 20; i++) {
      stepFlight(a, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 0, strafe: 0 }, pombo, 1 / 60, 100);
      stepFlight(b, { turn: 0, pitch: 0, flap: false, dive: false, throttle: 0, strafe: 1 }, pombo, 1 / 60, 100);
    }
    expect(b.x).toBeCloseTo(a.x, 9);
    expect(b.z).toBeCloseTo(a.z, 9);
  });

  test('sem throttle o voo antigo continua (velocidade mínima 4, stall normal)', () => {
    const s = newFlight(0, 50, 0, 0); s.speed = 0;
    stepFlight(s, { turn: 0, pitch: 0, flap: true, dive: false }, pombo, 1 / 60, 100);
    expect(s.speed).toBeGreaterThanOrEqual(4 - 1e-6);
  });
});
