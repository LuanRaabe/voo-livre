// Assets da história no mundo (build 68): o correio dos pombos
// (build 71: construído por peças retas como os prédios,
// pousável no terraço), a
// carta/envelope (GLB da referência: na mão da Dona Cida, na pata
// do jogador e na mão do neto depois da entrega) e os personagens
// nomeados da primeira carta. Dona Cida e neto usam o modelo do
// pedestre (fonte única do debug) em escala/roupa próprias até os
// GLBs deles saírem do Hunyuan — referências prontas em
// referencias/dona-cida-referencia.png e neto-referencia.png.
import { cloneAsset } from '../assets/glbAssets';
import { createPedestrianGlb, type PedestrianModel } from './pedestrianModel';
import { STORY_POINTS } from './story';
import type { Box } from '../world/collision';

// Correio no Parque do Ninho, frente (+z do GLB) virada pro norte
// (rua do parque): rotação Y de 180°. Caixa do modelo: 7,7 × 9,6
// × 7,5 m; laje do topo pousável a ~7,9 m, pombal a 9,6 m.
export const CORREIO = {
  x: -2050, z: 562, heading: Math.PI, // build 74: borda norte do Parque do Ninho da ilha
  halfW: 3.86, halfD: 3.76, roofY: 7.9, height: 9.61,
};

export function correioBoxes(): Box[] {
  const { x, z, halfW, halfD, roofY, height } = CORREIO;
  return [
    { // corpo + laje: bate voando, pousa no telhado
      minX: x - halfW, maxX: x + halfW,
      minZ: z - halfD, maxZ: z + halfD,
      baseY: 0, h: roofY, surfaceY: roofY, kind: 'correio',
    },
    { // pombal de madeira no terraço: no GLB ele fica nos fundos
      // à esquerda (x -3,1..-1,0, z -2,8..-1,1); com a rotação de
      // 180° isso cai no canto sudeste do mundo (build 71 corrigiu
      // a caixa, que apontava pro canto espelhado).
      minX: x + 1.0, maxX: x + 3.1, minZ: z + 1.1, maxZ: z + 2.8,
      baseY: roofY, h: height, surfaceY: height, kind: 'correio-pombal',
    },
  ];
}

interface StoryPerson {
  model: PedestrianModel;
  x: number; z: number; name: string;
}

export class StoryAssets {
  group: any = null;
  private cida: StoryPerson | null = null;
  private neto: StoryPerson | null = null;
  private cidaLetter: any = null;
  private netoLetter: any = null;
  private legLetter: any = null;
  private time = 0;

  constructor(private scene: any) {}

  // Monta correio + personagens + cartas (só no Modo História).
  // surfaceY resolve o chão de cada ponto.
  spawn(surfaceY: (x: number, z: number) => number,
        delivered: boolean): void {
    this.clear();
    this.group = new THREE.Group();
    this.group.name = 'assets-historia';

    const correio = cloneAsset('correio');
    correio.name = 'correio-dos-pombos';
    correio.position.set(CORREIO.x, surfaceY(CORREIO.x, CORREIO.z),
                         CORREIO.z);
    correio.rotation.y = CORREIO.heading;
    correio.traverse((o: any) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    this.group.add(correio);

    // Dona Cida na calçada do sobrado azul, de frente pra rua
    // (sul, +z), carta na mão até o jogador pegar. Roupa 4
    // (verde-azulado) é a mais perto do cardigã da referência.
    this.cida = this.person('Dona Cida', STORY_POINTS.donaCida,
      surfaceY, 4, 0.94, 0, 'Idle_Subtle');
    this.cidaLetter = this.letter(
      STORY_POINTS.donaCida.x + 0.28,
      surfaceY(STORY_POINTS.donaCida.x, STORY_POINTS.donaCida.z) + 1.02,
      STORY_POINTS.donaCida.z + 0.34, 0.15);
    this.cidaLetter.visible = !delivered;

    // Neto na calçada leste da casa da cortina amarela, de frente
    // pra rua (oeste, -x), menorzinho e de camiseta amarela
    // (roupa 3). A carta aparece na mão dele depois da entrega.
    this.neto = this.person('Neto da Dona Cida', STORY_POINTS.neto,
      surfaceY, 3, 0.68, -Math.PI / 2, 'Idle_A');
    this.netoLetter = this.letter(
      STORY_POINTS.neto.x - 0.30,
      surfaceY(STORY_POINTS.neto.x, STORY_POINTS.neto.z) + 0.78,
      STORY_POINTS.neto.z + 0.10, -Math.PI / 2 + 0.2);
    this.netoLetter.visible = delivered;

    this.scene.add(this.group);
  }

  private person(name: string, point: { x: number; z: number },
                 surfaceY: (x: number, z: number) => number,
                 variant: number, scale: number, heading: number,
                 clip: string): StoryPerson {
    const model = createPedestrianGlb(variant);
    model.group.name = 'personagem-' + name;
    model.group.position.set(point.x, surfaceY(point.x, point.z),
                             point.z);
    model.group.rotation.y = heading;
    model.group.scale.setScalar(scale);
    model.player.setClip(clip, 0);
    this.group.add(model.group);
    return { model, x: point.x, z: point.z, name };
  }

  private letter(x: number, y: number, z: number, heading: number): any {
    const mesh = cloneAsset('carta');
    mesh.name = 'carta-envelope';
    mesh.position.set(x, y, z);
    mesh.rotation.set(-0.25, heading, 0.08);
    mesh.traverse((o: any) => { if (o.isMesh) o.castShadow = true; });
    this.group.add(mesh);
    return mesh;
  }

  // Carta amarrada na pata do jogador (a "pra casa" desde a
  // abertura; depois de pegar, é a da Dona Cida que balança ali).
  attachLegLetter(birdGroup: any): void {
    this.detachLegLetter();
    this.legLetter = cloneAsset('carta');
    this.legLetter.name = 'carta-na-pata';
    this.legLetter.position.set(0.20, -0.16, 0.05);
    this.legLetter.rotation.set(0.5, 0.3, 0.35);
    this.legLetter.scale.setScalar(0.82);
    birdGroup.add(this.legLetter);
  }
  detachLegLetter(): void {
    if (this.legLetter?.parent) this.legLetter.parent.remove(this.legLetter);
    this.legLetter = null;
  }

  // Estado das cartas conforme a etapa da missão.
  setLetterState(stage: string): void {
    const carrying = stage === 'entregar-carta';
    const delivered = stage === 'primeira-entregue';
    if (this.cidaLetter) this.cidaLetter.visible = !carrying && !delivered;
    if (this.netoLetter) this.netoLetter.visible = delivered;
  }

  // Âncoras dos balões de fala (acima da cabeça de cada um).
  anchors(): Record<string, { x: number; y: number; z: number }> {
    const out: Record<string, { x: number; y: number; z: number }> = {};
    if (this.cida) out.cida = {
      x: this.cida.x, y: this.cida.model.group.position.y + 2.05,
      z: this.cida.z,
    };
    if (this.neto) out.neto = {
      x: this.neto.x, y: this.neto.model.group.position.y + 1.55,
      z: this.neto.z,
    };
    out.correio = { x: CORREIO.x, y: CORREIO.height + 0.6, z: CORREIO.z };
    return out;
  }

  update(dt: number): void {
    if (!this.group) return;
    this.time += dt;
    this.cida?.model.player.update(dt);
    this.neto?.model.player.update(dt);
    // Cartas flutuam de leve pra ler como item importante.
    for (const letter of [this.cidaLetter, this.netoLetter]) {
      if (letter?.visible)
        letter.position.y += Math.sin(this.time * 2.4) * 0.0006;
    }
    if (this.legLetter)
      this.legLetter.rotation.z = 0.35 + Math.sin(this.time * 3.1) * 0.08;
  }

  clear(): void {
    this.detachLegLetter();
    if (this.group) {
      this.scene.remove(this.group);
      this.group = null;
    }
    this.cida = this.neto = null;
    this.cidaLetter = this.netoLetter = null;
  }
}
