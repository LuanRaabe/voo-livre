// Build 49: dicas por contexto, ciscar/minhoca, menu inicial,
// cena de entrada + tutorial, pausa enxuta, ave 3D e copa livre.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import { controlHint, menuControlsSummary, initialInputContext, actionLabel } from '../src/ui/controlHints';
import { canPeckCell, rollWorm, peckPoseAmount, WORM_CHANCE } from '../src/gameplay/peck';
import { TUTORIAL_STEPS } from '../src/ui/tutorial';
import { mapGamepad, padActive } from '../src/core/gamepad';
import { propBoxesForChunk } from '../src/world/props';
import type { ChunkData } from '../src/world/cityTypes';

const src = (path: string) => readProjectSource(path);

describe('dicas por contexto (build 49)', () => {
  test('cada aparelho ouve a própria língua', () => {
    expect(controlHint('keyboard', 'flying')).toContain('Espaço');
    expect(controlHint('keyboard', 'flying')).toContain('A/D');
    expect(controlHint('touch', 'flying')).toContain('Bater asas');
    expect(controlHint('touch', 'flying')).toContain('analógico');
    expect(controlHint('gamepad', 'flying')).toContain('RT ou A');
    expect(controlHint('gamepad', 'flying')).not.toContain('Espaço');
    expect(controlHint('touch', 'flying')).not.toContain('Espaço');
  });
  test('pousado na grama/terra a dica mostra o ciscar do aparelho', () => {
    expect(controlHint('keyboard', 'landed-peck')).toContain('C cisca');
    expect(controlHint('touch', 'landed-peck')).toContain('botão Ciscar');
    expect(controlHint('gamepad', 'landed-peck')).toContain('X cisca');
    expect(controlHint('keyboard', 'landed')).toContain('só na grama');
  });
  test('resumo do menu e aparelho inicial', () => {
    expect(menuControlsSummary('gamepad')).toContain('Controle conectado');
    expect(menuControlsSummary('touch')).toContain('paisagem');
    expect(initialInputContext(true, 5)).toBe('touch');
    expect(initialInputContext(false, 0)).toBe('keyboard');
    expect(actionLabel('gamepad', 'peck')).toBe('X');
  });
  test('controle: X cisca e padActive detecta uso', () => {
    const pad = (pressed: number[]) => ({
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
    });
    expect(mapGamepad(pad([2])).peck).toBe(true);
    expect(mapGamepad(pad([])).peck).toBe(false);
    expect(padActive(mapGamepad(pad([2])))).toBe(true);
    expect(padActive(mapGamepad(pad([])))).toBe(false);
    expect(padActive(mapGamepad(null))).toBe(false);
  });
});

describe('ciscar e minhoca (build 49)', () => {
  test('só grama (P) e terra/areia (A)', () => {
    expect(canPeckCell('P')).toBe(true);
    expect(canPeckCell('A')).toBe(true);
    for (const c of ['S', 'V', 'X', 'E', 'C', 'I', 'M'])
      expect(canPeckCell(c), c).toBe(false);
  });
  test('chance de minhoca é 25%', () => {
    expect(WORM_CHANCE).toBe(0.25);
    expect(rollWorm(() => 0.24)).toBe(true);
    expect(rollWorm(() => 0.25)).toBe(false);
    expect(rollWorm(() => 0.99)).toBe(false);
    // Distribuição com rng determinístico fica perto de 1/4.
    let seed = 42;
    const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    let hits = 0;
    for (let i = 0; i < 4000; i++) if (rollWorm(rng)) hits++;
    expect(hits / 4000).toBeGreaterThan(0.21);
    expect(hits / 4000).toBeLessThan(0.29);
  });
  test('pose da ciscada: 0 nas pontas, bicadas no meio', () => {
    expect(peckPoseAmount(0)).toBe(0);
    expect(peckPoseAmount(0.95)).toBe(0);
    expect(peckPoseAmount(-1)).toBe(0);
    const mid = [0.15, 0.3, 0.45, 0.6, 0.75].map(t => peckPoseAmount(t));
    expect(Math.max(...mid)).toBeGreaterThan(0.7);
    expect(Math.min(...mid)).toBeGreaterThanOrEqual(0);
  });
});

describe('copa de árvore sem colisão (build 49)', () => {
  const chunk: ChunkData = {
    chunk: [6, 6], cells: 'P'.repeat(1024), buildings: [],
    props: [
      { kind: 'arvore', x: 20, z: 4, seed: 3 },
      { kind: 'palmeira', x: 20, z: 16, seed: 0 },
      { kind: 'guarda-sol', x: 12, z: 4, seed: 1 },
    ],
    food: [], perches: [],
  };
  test('árvore/palmeira só têm tronco; guarda-sol mantém a copa', () => {
    const kinds = propBoxesForChunk(chunk).map(b => b.kind);
    expect(kinds).toContain('arvore-tronco');
    expect(kinds).toContain('palmeira-tronco');
    expect(kinds).not.toContain('arvore-copa');
    expect(kinds).not.toContain('palmeira-copa');
    expect(kinds).toContain('guarda-sol-topo'); // essa continua pousável
  });
});

describe('menu inicial, cena, tutorial e pausa (build 49)', () => {
  test('menu abre na tela inicial com os dois modos e Modelos', () => {
    const menu = src('src/ui/menu.ts');
    expect(menu).toContain('id="menu-home"');
    expect(menu).toContain('id="btn-mode-livre"');
    expect(menu).toContain('id="btn-mode-historia"');
    expect(menu).toContain('id="btn-models"');
    expect(menu).toContain('aria-label="Modelos e animações"');
    expect(menu).toContain("screen: 'home' | 'select' = 'home'");
    expect(menu).toContain('showSelect()');
    expect(menu).toContain('showHome()');
  });
  test('escolha de pássaro é 3D animado com reserva SVG', () => {
    const menu = src('src/ui/menu.ts');
    const preview = src('src/ui/birdPreview.ts');
    expect(menu).toContain('canvas class="bird-3d"');
    expect(menu).toContain('bird-svg'); // reserva sem GLB
    expect(preview).toContain('createBirdModel'); // modelo real do jogo
    expect(preview).toContain('playerPose');
    expect(src('src/gameplay/gameRenderer.ts')).toContain('context.birdPreview.update');
  });
  test('cena de entrada: primeira vez, de frente, pulável, depois tutorial', () => {
    const session = src('src/gameplay/gameSession.ts');
    const actions = src('src/gameplay/gameActions.ts');
    const input = src('src/gameplay/gameInput.ts');
    expect(session).toContain('context.hasFlownOnce');
    expect(session).toContain('context.intro.active = true');
    expect(actions).toContain('finishIntro()');
    expect(actions).toContain('context.tutorial.start(context.input.device)');
    expect(input).toContain('actions.finishIntro()');
    expect(src('src/ui/index.template.html')).toContain('btn-skip-intro');
  });
  test('tutorial cobre todas as ações, uma por vez, na língua do aparelho', () => {
    expect(TUTORIAL_STEPS.map(s => s.id)).toEqual([
      'flap', 'turn', 'pitch', 'camera', 'poop', 'land', 'walk',
      'peck', 'takeoff', 'map-pause',
    ]);
    for (const step of TUTORIAL_STEPS) {
      expect(step.text('keyboard').length).toBeGreaterThan(10);
      expect(step.text('touch')).not.toContain('Espaço');
      expect(step.text('gamepad')).not.toContain('Espaço');
    }
    expect(TUTORIAL_STEPS[0].text('keyboard')).toContain('Espaço');
    expect(TUTORIAL_STEPS[0].text('touch')).toContain('Bater asas');
    expect(TUTORIAL_STEPS[0].text('gamepad')).toContain('RT ou A');
    expect(TUTORIAL_STEPS[7].text('keyboard')).toContain('25%');
  });
  test('pausa enxuta: CTAs diretos, sem textão', () => {
    // Build 86: pausa só com ícones — nome no aria-label.
    const html = src('src/ui/index.template.html');
    expect(html).toContain('id="btn-resume" title="Continuar voando"');
    expect(html).toContain('id="btn-pause-map" title="Mapa"');
    expect(html).toContain('id="btn-restart" title="Resetar mapa"');
    expect(html).toContain('id="btn-menu" title="Menu inicial"');
    expect(html).toContain('id="controls-modal-backdrop"');
    expect(html).not.toContain('pause-credits');
  });
  test('build 49 (número atual na build50.test.ts)', () => {
    const n = Number(src('src/core/version.ts').match(/BUILD_NUMBER = (\d+)/)?.[1]);
    expect(n).toBeGreaterThanOrEqual(49);
  });
});
