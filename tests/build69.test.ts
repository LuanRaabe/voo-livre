// Build 67: primeira fatia jogável da história "A carta pra
// casa" — acordar no Parque do Ninho, parceiro guiando ao
// correio, primeira carta (Dona Cida -> neto), memória e cor do
// bairro. Regras do Luan: História sem escolha de personagem (só
// pombo), sem fome/comida (energia fica) e mudo na pausa.
import { describe, expect, test } from 'bun:test';
import { readProjectSource } from './source';
import { readFileSync } from 'fs';
import {
  STORY_POINTS, STORY_CARDS, defaultStoryProgress, storyObjective,
  storyOnLanded, storySaturation, STORY_LAND_RADIUS,
} from '../src/gameplay/story';
import { parseSaveData, exportSaveJson, defaultSaveData } from '../src/core/save';

const src = (path: string) => readProjectSource(path);

describe('missão da primeira carta (build 67)', () => {
  test('fluxo completo: acordar -> correio -> pegar -> entregar -> memória e cor', () => {
    let p = defaultStoryProgress();
    expect(p.stage).toBe('acorda');
    expect(storyObjective(p.stage)?.point).toEqual(STORY_POINTS.correio);
    // Pousar longe não avança.
    expect(storyOnLanded(p, 0, 0).event).toBeNull();
    let r = storyOnLanded(p, STORY_POINTS.correio.x, STORY_POINTS.correio.z);
    expect(r.event).toBe('chegou-correio');
    p = r.progress;
    expect(p.stage).toBe('pegar-carta');
    expect(storyObjective(p.stage)?.point).toEqual(STORY_POINTS.donaCida);
    r = storyOnLanded(p, STORY_POINTS.donaCida.x + STORY_LAND_RADIUS - 1,
      STORY_POINTS.donaCida.z);
    expect(r.event).toBe('pegou-carta');
    p = r.progress;
    expect(storyObjective(p.stage)?.point).toEqual(STORY_POINTS.neto);
    r = storyOnLanded(p, STORY_POINTS.neto.x, STORY_POINTS.neto.z);
    expect(r.event).toBe('entregou-carta');
    p = r.progress;
    expect(p.stage).toBe('primeira-entregue');
    expect(p.memories).toContain('primeira-carta');
    expect(p.delivered).toContain('dona-cida-neto');
    expect(p.colorLevel).toBeGreaterThan(0);
    expect(storyObjective(p.stage)).toBeNull();
    // Entregar de novo não duplica memória nem entrega.
    expect(storyOnLanded(p, STORY_POINTS.neto.x, STORY_POINTS.neto.z).event).toBeNull();
  });

  test('pontos da fatia ficam no bairro do parque (voo curto)', () => {
    const d = (a: any, b: any) => Math.hypot(a.x - b.x, a.z - b.z);
    // Build 74 (ilha): voos um pouco maiores, ainda curtos.
    expect(d(STORY_POINTS.ninho, STORY_POINTS.correio)).toBeLessThan(700);
    expect(d(STORY_POINTS.correio, STORY_POINTS.donaCida)).toBeLessThan(1200);
    expect(d(STORY_POINTS.donaCida, STORY_POINTS.neto)).toBeLessThan(1200);
  });

  test('cor: mundo lavado no começo, saturando com o progresso', () => {
    expect(storySaturation(0)).toBeLessThan(0.7);
    expect(storySaturation(0.45)).toBeGreaterThan(storySaturation(0));
    expect(storySaturation(1)).toBeGreaterThan(1);
    expect(storySaturation(99)).toBe(storySaturation(1));
  });

  test('cartões da história existem pra abertura e cada evento', () => {
    for (const id of ['abertura', 'chegou-correio', 'pegou-carta', 'entregou-carta']) {
      expect(STORY_CARDS[id].title.length).toBeGreaterThan(3);
      expect(STORY_CARDS[id].text.length).toBeGreaterThan(40);
    }
    expect(STORY_CARDS.abertura.text).toContain('pra casa');
  });
});

describe('save da história (build 67)', () => {
  test('progresso da missão persiste no compartimento História', () => {
    const data = defaultSaveData();
    data.historia.story = {
      stage: 'entregar-carta', memories: [], colorLevel: 0, delivered: [],
    };
    const back = parseSaveData(exportSaveJson(data));
    expect(back.historia.story?.stage).toBe('entregar-carta');
    expect(back.livre.story).toBeUndefined();
  });

  test('save antigo sem story nasce em "acorda"; lixo cai no padrão', () => {
    const old = parseSaveData(JSON.stringify({
      version: 2, mode: 'historia',
      livre: { birdId: 'corvo', cityKey: 'orla:x', progress: {} },
      historia: { birdId: 'gaivota', cityKey: 'historia:historia-01', progress: {} },
    }));
    expect(old.historia.story?.stage).toBe('acorda');
    const junk = parseSaveData(JSON.stringify({
      version: 2, mode: 'historia', livre: {},
      historia: { story: { stage: 42, memories: 'x', colorLevel: 7, delivered: [1, 'a'] } },
    }));
    expect(junk.historia.story).toEqual({
      stage: 'acorda', memories: [], colorLevel: 1, delivered: ['a'],
    });
  });
});

describe('regras do Luan na fatia (build 67)', () => {
  test('História sem escolha de personagem: seção some e pombo é forçado', () => {
    const menu = src('src/ui/menu.ts');
    expect(menu).toContain("birdSection.style.display = historia ? 'none' : 'block'");
    expect(menu).toContain("mode === 'historia' ? 'pombo'");
    const session = src('src/gameplay/gameSession.ts');
    expect(session).toContain("if (sel.mode === 'historia') sel = { ...sel, birdId: 'pombo' }");
  });

  test('História sem fome: barra some, comida não sincroniza, sem aviso', () => {
    const hud = src('src/ui/hud.ts');
    expect(hud).toContain('setHungerVisible');
    const session = src('src/gameplay/gameSession.ts');
    const simulation = src('src/gameplay/gameSimulation.ts');
    const input = src('src/gameplay/gameInput.ts');
    expect(session).toContain("context.hud.setHungerVisible(sel.mode === 'livre')");
    expect(session).toContain("context.food.sync(context.streamer.dataMap");
    expect(session).toContain('context.hunger.hunger = 100');
    expect(input).toContain('if (context.isStory()) context.hunger.hunger = 100');
    expect(simulation).toContain('!context.isStory() && context.hunger.hunger < 18');
    // Energia fica: barra de energia continua no HUD.
    expect(hud).toContain('bar-energy');
  });

  test('mudo saiu do HUD e mora na pausa, nos dois modos', () => {
    expect(src('src/ui/hud.ts')).not.toContain('btn-mute');
    expect(src('src/ui/index.template.html')).toContain('btn-mute-pause');
    const pause = src('src/ui/gamePauseController.ts');
    expect(pause).toContain("document.getElementById('btn-mute-pause')!.addEventListener('click'");
    expect(pause).toContain('Som: desligado');
  });

  test('acorda pousado no ninho com parceiro do lado e objetivo no HUD', () => {
    const session = src('src/gameplay/gameSession.ts');
    const renderer = src('src/gameplay/gameRenderer.ts');
    expect(session).toContain('context.partner.place(nest.x + 3.2');
    expect(session).toContain("context.mode = 'landed'");
    expect(session).toContain('context.storyCard.showCard(card.title, card.text, card.button)');
    expect(renderer).toContain('context.radar.updateTargets');
    expect(session).toContain('context.spawnStoryMilho');
    expect(src('src/gameplay/partner.ts')).toContain('dorme junto');
  });

  test('versão e build batem com o CHANGELOG', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.51.1'");
    expect(version).toContain('BUILD_NUMBER = 110');
    expect(JSON.parse(src('package.json')).version).toBe('1.51.1');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.31.0] - 2026-12-28');
    expect(changelog).toContain('Build 69 — A carta pra casa');
    expect(changelog).toContain('| 69 | minor | v1.31.0 |');
    expect(changelog).toContain('[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.51.1...HEAD');
  });
});
