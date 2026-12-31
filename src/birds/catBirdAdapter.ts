// Adaptador do Gato dos Telhados (catGeminiModel.ts) para a interface
// BirdModel usada pelo jogador, menu e debug. Reaproveita 100% do modelo
// e animações originais do projeto sem duplicar geometria.
import type { Species } from './species';
import type { BirdPose } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';
import { STAND_HEIGHT } from './ground';
import { createCatGemini, CAT_SCALE, type CatAnim } from '../gameplay/catGeminiModel';

export function createCatBird(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  const cat = createCatGemini({ scale: opts.shadow === false ? CAT_SCALE : (sp.scale || CAT_SCALE) });
  const group = new THREE.Group();
  const inner = new THREE.Group();
  // O jogo mantém flight.y em surface + STAND_HEIGHT; o gato tem os pés em y=0.
  inner.position.y = -STAND_HEIGHT;
  inner.add(cat.group);
  group.add(inner);

  // Esconde/mostra o disco de sombra de contato interno do gato (CircleGeometry)
  // quando ele está escalando uma parede ou sendo carregado pelo corvo.
  const shadowDiscs: any[] = [];
  cat.group.traverse((obj: any) => {
    if (obj.isMesh && obj.geometry && obj.geometry.type === 'CircleGeometry') {
      shadowDiscs.push(obj);
    }
  });
  const setShadowVisible = (visible: boolean) => {
    for (const m of shadowDiscs) m.visible = visible;
  };

  const pickAnim = (pose: BirdPose): CatAnim => {
    const st = pose.animState;
    if (st === 'sleep') return 'sleep';
    if (st === 'sing' || st === 'roar' as any) return 'roar';
    if (st === 'look') return 'look';
    if (st === 'bath' || st === 'shake' as any) return 'stretch';
    if (st === 'startle' || (pose.startle ?? 0) > 0.25) return 'startle';
    const gs = Math.abs(pose.groundSpeed ?? 0);
    if (pose.mode === 'flying') return 'look';
    if (pose.mode === 'falling') return 'startle';
    if (gs > 4.2) return 'run';
    if (gs > 0.25) return 'walk';
    return 'idle';
  };

  let cur: CatAnim = 'idle';
  cat.setAnimation(cur);

  const animate = (_t: number, pose: BirdPose, dt = 1 / 60) => {
    const next = pickAnim(pose);
    if (next !== cur) {
      cur = next;
      cat.setAnimation(next);
    }
    const rawDt = Math.max(0, Math.min(dt, 0.05));
    const speedMul = next === 'run' ? Math.max(1.0, Math.min(1.8, Math.abs(pose.groundSpeed ?? 0) / 5.5)) : 1.0;
    cat.update(rawDt * speedMul);
  };

  return {
    group,
    wingL: new THREE.Group(),
    wingR: new THREE.Group(),
    head: cat.bodyPivot,
    body: inner,
    animate,
    setShadowVisible,
    kind: 'gato-gemini',
  };
}
