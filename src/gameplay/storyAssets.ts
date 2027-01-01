// Assets da história no mundo (build 68): o correio dos pombos
// (build 71: construído por peças retas como os prédios,
// pousável no terraço), o farol da Ilha do Farol (build 75:
// torre listrada com galeria pousável e casinha do faroleiro), a
// carta/envelope (GLB da referência: na mão da Dona Cida, na pata
// do jogador e na mão do neto depois da entrega) e os personagens
// nomeados da primeira carta. Dona Cida e neto usam o modelo do
// pedestre (fonte única do debug) em escala/roupa próprias até os
// GLBs deles saírem do Hunyuan — referências prontas em
// referencias/dona-cida-referencia.png e neto-referencia.png.
import { createCorreioProcedural, createFarolProcedural, createCartaProcedural } from './storyModels';
import {
  createCatProcedural, type CatModel, type CatAnim,
} from './catModel';
import { type PedestrianModel } from './pedestrianModel';
import { createPedestrianProcedural } from './pedestrianProceduralModel';
import { STORY_POINTS } from './story';
import type { Box } from '../world/collision';

// Correio no Parque do Ninho, frente (+z do GLB) virada pro norte
// (rua do parque): rotação Y de 180°. Caixa do modelo: 7,7 × 9,6
// × 7,5 m; laje do topo pousável a ~7,9 m, pombal a 9,6 m.
export const CORREIO = {
  x: -2050, z: 562, heading: Math.PI, // build 74: borda norte do Parque do Ninho da ilha
  halfW: 3.86, halfD: 3.76, roofY: 7.9, height: 9.61,
};

export function correioBoxes(groundY = 0): Box[] {
  const { x, z, halfW, halfD, roofY, height } = CORREIO;
  return [
    { // corpo + laje: bate voando, pousa no telhado
      minX: x - halfW, maxX: x + halfW,
      minZ: z - halfD, maxZ: z + halfD,
      baseY: groundY, h: groundY + roofY, surfaceY: groundY + roofY, kind: 'correio',
    },
    { // pombal de madeira no terraço: no GLB ele fica nos fundos
      // à esquerda (x -3,1..-1,0, z -2,8..-1,1); com a rotação de
      // 180° isso cai no canto sudeste do mundo (build 71 corrigiu
      // a caixa, que apontava pro canto espelhado).
      minX: x + 1.0, maxX: x + 3.1, minZ: z + 1.1, maxZ: z + 2.8,
      baseY: groundY + roofY, h: groundY + height, surfaceY: groundY + height, kind: 'correio-pombal',
    },
  ];
}

// Farol na Ilha do Farol (build 75), no cruzamento dos caminhos
// do centro da ilha (célula 1620,2090): porta virada pro sul
// (mar), casinha do faroleiro a leste. Medidas do GLB
// (construcoes.py): torre r≈2,75→1,9 até a galeria a 18,8 m,
// sala da lâmpada e cúpula até 24,9 m, casinha em x +3,5..+9,8.
export const FAROL = {
  x: 1874, z: 3754, heading: 0, // cellToWorld(1620/2090)
  galleryY: 18.8, lampY: 21.9, height: 24.9,
};

export function farolBoxes(groundY = 0): Box[] {
  const { x, z, galleryY, lampY, height } = FAROL;
  const box = (cx: number, cz: number, hw: number, hd: number,
    baseY: number, surfaceY: number, kind: string): Box => ({
    minX: x + cx - hw, maxX: x + cx + hw,
    minZ: z + cz - hd, maxZ: z + cz + hd,
    baseY: groundY + baseY, h: groundY + surfaceY,
    surfaceY: groundY + surfaceY, kind,
  });
  return [
    box(0, 0, 4.3, 4.3, 0, 1.2, 'farol-base'),
    // Torre em degraus (afunila): bate voando, pousa na galeria.
    box(0, 0, 2.75, 2.75, 0, 8, 'farol'),
    box(0, 0, 2.35, 2.35, 8, 14, 'farol'),
    box(0, 0, 2.05, 2.05, 14, galleryY, 'farol'),
    // Galeria: disco pousável em volta da sala da lâmpada.
    box(0, 0, 3.05, 3.05, galleryY - 0.6, galleryY, 'farol-galeria'),
    // Sala da lâmpada + cúpula: sólida, pouso no topo.
    box(0, 0, 1.95, 1.95, galleryY, lampY, 'farol-lampada'),
    box(0, 0, 1.35, 1.35, lampY, height, 'farol-cupula'),
    // Casinha do faroleiro: corpo + cumeeira do telhado.
    box(6.4, 0.6, 3.4, 3.1, 0, 3.65, 'farol-casinha'),
    box(6.4, 0.6, 3.4, 1.55, 3.65, 4.65, 'farol-casinha-telhado'),
    box(6.4, 0.6, 3.4, 0.55, 4.65, 5.65, 'farol-casinha-telhado'),
  ];
}

// Gato dos Telhados (build 94): dorme em loaf na cumeeira do
// galpão do POI "Galpões do gato" do industrial (células
// 1429..1433 × 649..653, h 8,8, frente +z — cumeeira no eixo
// x, centro do mundo 1118,-2002). O Y é o platô do terreno +
// lábio da base (0,18) + altura do galpão = topo da cumeeira,
// a mesma conta da colisão/desenho (seatFloor/constructionBoxes).
// Modelo e animações são os do Procedural (catModel.ts);
// o dragãozinho placeholder sai da História.
export const GATO = {
  x: 1113, z: -2002, centerX: 1118, heading: Math.PI / 2,
  roofY: 8.8 + 0.18,
};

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
  private gato: CatModel | null = null;
  private gatoY = 0;
  private gatoTimer = 0;
  private time = 0;
  private correioGroundY = 0;

  constructor(private scene: any) {}

  // Monta correio + personagens + cartas (só no Modo História).
  // surfaceY resolve o chão de cada ponto.
  spawn(surfaceY: (x: number, z: number) => number,
        delivered: boolean): void {
    this.clear();
    this.group = new THREE.Group();
    this.group.name = 'assets-historia';

    const correio = createCorreioProcedural();
    correio.name = 'correio-dos-pombos';
    this.correioGroundY = surfaceY(CORREIO.x, CORREIO.z);
    correio.position.set(CORREIO.x, this.correioGroundY, CORREIO.z);
    correio.rotation.y = CORREIO.heading;
    correio.traverse((o: any) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    this.group.add(correio);

    // Farol autoral na Ilha do Farol (build 75): sempre na cena
    // (1 malha, a névoa esconde de longe), galeria pousável.
    const farol = createFarolProcedural();
    farol.name = 'farol';
    farol.position.set(FAROL.x, surfaceY(FAROL.x, FAROL.z), FAROL.z);
    farol.rotation.y = FAROL.heading;
    farol.traverse((o: any) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    this.group.add(farol);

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

    // Gato dormindo na cumeeira (build 94): loaf com Zzz e um
    // olho abrindo de vez em quando (sleep do Procedural). Se o
    // pombo chegar perto ele acorda — susto, espreguiça e
    // fica olhando; longe de novo, volta a dormir.
    this.gato = createCatProcedural({ initialAnimation: 'sleep' });
    this.gato.group.name = 'gato-dos-telhados';
    this.gatoY = surfaceY(GATO.centerX, GATO.z) + GATO.roofY - 0.02;
    this.gato.group.position.set(GATO.x, this.gatoY, GATO.z);
    this.gato.group.rotation.y = GATO.heading;
    this.gato.group.traverse((o: any) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    this.gatoTimer = 0;
    this.group.add(this.gato.group);

    this.scene.add(this.group);
  }

  private person(name: string, point: { x: number; z: number },
                 surfaceY: (x: number, z: number) => number,
                 variant: number, scale: number, heading: number,
                 clip: string): StoryPerson {
    const model = createPedestrianProcedural(variant);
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
    const mesh = createCartaProcedural();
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
    this.legLetter = createCartaProcedural();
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
    out.correio = { x: CORREIO.x, y: this.correioGroundY + CORREIO.height + 0.6, z: CORREIO.z };
    if (this.gato) out.gato = { x: GATO.x, y: this.gatoY + 0.55, z: GATO.z };
    return out;
  }

  // Estado do gato pro probe/teste (build 94).
  catState(): { animation: CatAnim; x: number; y: number; z: number } | null {
    if (!this.gato) return null;
    return {
      animation: this.gato.getAnimation(),
      x: GATO.x, y: this.gatoY, z: GATO.z,
    };
  }

  update(dt: number, player?: { x: number; y: number; z: number }): void {
    if (!this.group) return;
    this.time += dt;
    if (this.gato) {
      const dist = player
        ? Math.hypot(player.x - GATO.x, player.y - this.gatoY,
                     player.z - GATO.z)
        : Infinity;
      const anim = this.gato.getAnimation();
      this.gatoTimer -= dt;
      if (anim === 'sleep' && dist < 6.5) {
        this.gato.setAnimation('startle');
        this.gatoTimer = 1.85; // ciclo do susto dele
      } else if (anim === 'startle' && this.gatoTimer <= 0) {
        this.gato.setAnimation('stretch');
        this.gatoTimer = 2.8;
      } else if (anim === 'stretch' && this.gatoTimer <= 0) {
        this.gato.setAnimation('look');
      } else if ((anim === 'look' || anim === 'stretch') && dist > 16) {
        this.gato.setAnimation('sleep');
      }
      this.gato.update(dt);
    }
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
    this.gato = null;
    this.cidaLetter = this.netoLetter = null;
  }
}
