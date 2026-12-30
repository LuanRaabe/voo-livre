// Menu de debug (build 17): catálogo completo dos modelos usados
// e animações tocando em loop sem erro. A construção 3D em si é
// conferida no probe do navegador (cada modelo/animação/vista);
// aqui a lógica pura: fonte de cada modelo existe, toda animação
// listada simula vários loops com pose/transformada finitas.
import { describe, expect, test } from 'bun:test';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { BirdAnimationDriver, BIRD_ANIMATION_DEFS } from '../src/debug/birdAnimations';
import { SPECIES, speciesById } from '../src/birds/species';
import { FOOD_LABEL, foodAnimTransform } from '../src/gameplay/food';
import { pedestrianWalkPose, PEDESTRIAN_VARIANTS } from '../src/gameplay/pedestrians';
import { CAR_COLORS, WHEEL_R } from '../src/gameplay/cars';
import { ASSET_METRICS } from '../src/assets/assetMetrics';

describe('catálogo do menu de debug (build 17)', () => {
  test('todos os modelos usados estão listados, ids únicos', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const expected of [
      'ave-pombo', 'ave-corvo', 'ave-gaivota',
      'ave-pombo-lod', 'ave-corvo-lod', 'ave-gaivota-lod',
      'barraca', 'palmeira', 'guarda-sol', 'carro', 'pedestre',
      'arvore', 'arbusto', 'banco', 'poste', 'lixeira',
      'guarda-corpo', 'predio', 'pier',
      'comida-pizza', 'comida-fritas', 'comida-fruta',
      'comida-peixe', 'comida-resto', 'comida-pipoca',
      'nuvem', 'coco', 'olhos',
    ]) expect(ids).toContain(expected);
    expect(DEBUG_MODELS.length).toBeGreaterThanOrEqual(27);
  });

  test('fonte de cada modelo existe de verdade no jogo', () => {
    for (const m of DEBUG_MODELS) {
      if (m.kind === 'bird')
        expect(SPECIES.some(s => s.id === m.sourceId), m.id).toBe(true);
      if (m.assetId)
        expect(ASSET_METRICS[m.assetId], m.id).toBeDefined();
      if ((m.kind === 'glb' || m.kind === 'car' ||
           m.kind === 'pedestrian') && !m.assetId)
        expect(ASSET_METRICS[m.sourceId], m.id).toBeDefined();
      if (m.kind === 'food')
        expect(FOOD_LABEL[m.sourceId], m.id).toBeDefined();
      expect(m.name.length, m.id).toBeGreaterThan(0);
      expect(m.origin.length, m.id).toBeGreaterThan(0);
      expect(m.animations.length, m.id).toBeGreaterThan(0);
      expect(m.variants.length, m.id).toBeGreaterThan(0);
      const animIds = m.animations.map(a => a.id);
      expect(new Set(animIds).size, m.id).toBe(animIds.length);
      for (const a of m.animations) {
        expect(a.duration, m.id + '/' + a.id).toBeGreaterThan(0);
        expect(a.description.length, m.id + '/' + a.id).toBeGreaterThan(0);
      }
      const variantIds = m.variants.map(v => v.id);
      expect(new Set(variantIds).size, m.id).toBe(variantIds.length);
      for (const v of m.variants)
        if (v.color !== undefined)
          expect(Number.isFinite(v.color), m.id + '/' + v.id).toBe(true);
    }
    // Variantes reais casam com o catálogo.
    const carro = DEBUG_MODELS.find(m => m.id === 'carro')!;
    expect(carro.variants.length).toBe(CAR_COLORS.length);
    const ped = DEBUG_MODELS.find(m => m.id === 'pedestre')!;
    expect(ped.variants.length).toBe(PEDESTRIAN_VARIANTS.length);
  });

  test('aves: animações completas, nado só na gaivota', () => {
    // Build 91: lista é a do Canvas do Gemini (sem gestos antigos).
    const required = ['parado', 'caminhada', 'bicar', 'decolagem',
      'voo-batendo', 'planeio', 'ciclo-automatico', 'pousar',
      'flare-pouso', 'susto', 'bonk', 'queda-resgate', 'mergulho',
      'curva', 'coco-chao', 'coco-voo', 'idle-olhar', 'idle-canto',
      'idle-banho', 'idle-ciscar', 'sono', 'piscar'];
    for (const sp of SPECIES.filter(s => s.kind === 'ave')) {
      for (const suffix of ['', '-lod']) {
        const m = DEBUG_MODELS.find(x => x.id === 'ave-' + sp.id + suffix)!;
        const anims = m.animations.map(a => a.id);
        for (const r of required) expect(anims, m.id).toContain(r);
        expect(anims.includes('nado'), m.id).toBe(sp.waterLanding);
        // Variante da ave = trocar de espécie na mesma tela.
        expect(m.variants.map(v => v.id)).toEqual(SPECIES.map(s => s.id));
        // Build 87: ave do jogo é procedural (sem GLB); o
        // Hunyuan anterior guarda o assetId pra comparar.
        expect(m.assetId).toBeUndefined();
        expect(!!m.lod).toBe(suffix === '-lod');
        const hun = DEBUG_MODELS.find(
          x => x.id === 'ave-' + sp.id + '-hunyuan' + suffix)!;
        expect(hun.assetId).toBe(sp.id + suffix);
        expect(!!hun.lod).toBe(suffix === '-lod');
      }
    }
  });
});

describe('animações do palco tocam em loop sem erro', () => {
  test('toda animação de ave simula 3 loops com pose finita', () => {
    for (const sp of SPECIES.filter(s => s.kind === 'ave')) {
      const m = DEBUG_MODELS.find(x => x.id === 'ave-' + sp.id)!;
      for (const anim of m.animations) {
        const driver = new BirdAnimationDriver(sp, anim.id);
        let feathers = 0, zzz = 0, ripples = 0;
        const steps = Math.ceil(anim.duration * 3 * 60);
        for (let i = 0; i < steps; i++) {
          const step = driver.step(1 / 60);
          for (const v of Object.values(step.pose))
            if (typeof v === 'number')
              expect(Number.isFinite(v), `${sp.id}/${anim.id}`).toBe(true);
          expect(Number.isFinite(step.y), `${sp.id}/${anim.id}`).toBe(true);
          expect(Number.isFinite(step.z), `${sp.id}/${anim.id}`).toBe(true);
          expect(step.y, `${sp.id}/${anim.id}`).toBeGreaterThan(-0.1);
          expect(step.y, `${sp.id}/${anim.id}`).toBeLessThan(2.2);
          if (step.feathers) feathers++;
          if (step.zzz) zzz++;
          if (step.ripple) ripples++;
        }
        // Build 91: penas do susto e Zzz são partículas do
        // modelo (Canvas), não eventos do driver.
        if (anim.id === 'susto' || anim.id === 'bonk')
          expect(feathers, `${sp.id}/${anim.id}`).toBe(0);
        if (anim.id === 'sono') expect(zzz).toBe(0);
        if (anim.id === 'nado') expect(ripples).toBeGreaterThanOrEqual(6);
      }
    }
  });

  test('ciclo automático alterna bater e planar; botão bate sempre', () => {
    const sp = speciesById('pombo');
    const auto = new BirdAnimationDriver(sp, 'ciclo-automatico');
    let sawFlap = false, sawGlide = false;
    for (let i = 0; i < 8 * 60; i++) {
      const { pose } = auto.step(1 / 60);
      if (pose.flapAmount > 0.85) sawFlap = true;
      if (pose.flapAmount < 0.15) sawGlide = true;
    }
    expect(sawFlap).toBe(true);
    expect(sawGlide).toBe(true);
    const held = new BirdAnimationDriver(sp, 'voo-batendo');
    for (let i = 0; i < 4 * 60; i++) {
      const { pose } = held.step(1 / 60);
      if (i > 30) expect(pose.flapAmount).toBeGreaterThan(0.85);
    }
  });

  test('pedestre, comida e roda: transformadas finitas em loop', () => {
    for (const mode of ['walk', 'scared', 'splat', 'idle'] as const) {
      let moved = false;
      for (let i = 0; i < 240; i++) {
        const pose = pedestrianWalkPose(i / 60, 0, mode);
        for (const v of Object.values(pose)) expect(Number.isFinite(v)).toBe(true);
        if (Math.abs(pose.rz) > 0.05 || pose.y > 0.03) moved = true;
      }
      expect(moved, mode).toBe(mode !== 'idle');
    }
    for (let i = 0; i < 240; i++) {
      const tr = foodAnimTransform(i / 60, 0, 0);
      expect(Number.isFinite(tr.yOff)).toBe(true);
      expect(Number.isFinite(tr.rotY)).toBe(true);
    }
    // Giro da roda = distância / raio (mesma conta do tráfego).
    expect(7 / WHEEL_R).toBeGreaterThan(15);
    expect(BIRD_ANIMATION_DEFS.length).toBeGreaterThanOrEqual(20);
  });
});
