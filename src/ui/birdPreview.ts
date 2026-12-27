// Escolha de personagem em 3D animado (build 49; cinco
// personagens na build 56): os modelos reais do jogo (mesmo
// GLB/rig da partida e do debug) batendo asa nos cartões do
// menu — galinha nas asinhas frenéticas, dragão nas asas
// largas. Um renderer WebGL só, fora da tela, desenha cada um
// e copia pros <canvas> dos cartões — nada de 5 contextos
// WebGL novos no celular. Sem GLB (falha de carga), o cartão
// fica com a silhueta SVG de reserva.
import { SPECIES } from '../birds/species';
import { createBirdModel, BirdModel } from '../birds/birdModel';
import { playerPose } from '../birds/animation';

interface PreviewBird {
  id: string;
  model: BirdModel;
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  phase: number;
  baseScale: number; // group.scale já vem na escala da espécie
  frameDist: number; // distância da câmera pelo tamanho dele
  lookY: number;
}

export class BirdPreview {
  private renderer: any;
  private scene: any;
  private camera: any;
  private birds: PreviewBird[] = [];
  ready = false;

  // canvases: id da espécie -> canvas do cartão. Chamar depois do
  // preload dos GLBs; pode chamar de novo quando o menu re-renderiza
  // os cartões (troca só os canvases, modelos continuam os mesmos).
  attach(canvases: Record<string, HTMLCanvasElement>) {
    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.setSize(360, 240);
      this.renderer.setClearColor(0x000000, 0);
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(34, 360 / 240, 0.1, 50);
      this.camera.position.set(1.2, 0.6, 1.9);
      this.camera.lookAt(0, 0.28, 0);
      const sun = new THREE.DirectionalLight(0xfff2d8, 2.6);
      sun.position.set(3, 5, 4);
      this.scene.add(sun);
      this.scene.add(new THREE.HemisphereLight(0xbfe6f7, 0x6b7f5e, 1.15));
    }
    for (const sp of SPECIES) {
      const canvas = canvases[sp.id];
      if (!canvas) continue;
      let entry = this.birds.find(b => b.id === sp.id);
      if (!entry) {
        const model = createBirdModel(sp, { shadow: false });
        model.group.visible = false;
        this.scene.add(model.group);
        // Enquadramento pelo tamanho: dragão de asa larga pede
        // câmera mais longe, galinha rechonchuda mais perto.
        const span = sp.wingspan * sp.scale;
        entry = { id: sp.id, model, canvas, g: canvas.getContext('2d')!,
          phase: this.birds.length * 1.7, baseScale: model.group.scale.x,
          // teto 2,3: as asonas do dragão (build 57, span 3,4 m)
          // pedem câmera mais longe; as aves ficam abaixo do teto
          frameDist: Math.max(0.72, Math.min(2.3, span / 1.05)),
          lookY: sp.kind === 'criatura' ? 0.30 : 0.28 };
        this.birds.push(entry);
      }
      entry.canvas = canvas;
      entry.g = canvas.getContext('2d')!;
      canvas.classList.add('bird-3d-ready');
    }
    this.ready = this.birds.length > 0;
  }

  // Um frame de cada ave visível. selectedId bate asa mais animado
  // e encara mais a câmera; os outros planam devagar.
  update(t: number, dt: number, selectedId: string) {
    if (!this.ready) return;
    for (const b of this.birds) {
      const selected = b.id === selectedId;
      b.model.group.visible = true;
      const bob = Math.sin(t * 2.1 + b.phase) * 0.045;
      b.model.group.position.set(0, 0.08 + bob, 0);
      // 3/4 de frente, balançando devagar; selecionado vira pra ti.
      const baseYaw = selected ? 0.55 : 0.95;
      b.model.group.rotation.set(-0.06, baseYaw + Math.sin(t * 0.7 + b.phase) * 0.22, 0, 'YXZ');
      b.model.group.scale.setScalar(b.baseScale * (selected ? 1.14 : 1));
      this.camera.position.set(1.2 * b.frameDist, 0.6 * b.frameDist,
        1.9 * b.frameDist);
      this.camera.lookAt(0, b.lookY, 0);
      b.model.animate(t + b.phase, playerPose({
        mode: 'flying', flapping: true,
        flapAmount: selected ? 1 : 0.55,
        bank: Math.sin(t * 0.7 + b.phase) * 0.18,
        flare: 0, crouch: 0, burst: 0, burstProgress: 0, startle: 0,
        squash: 0, legStep: 0, peck: 0, speed: 15,
      }), dt);
      this.renderer.render(this.scene, this.camera);
      const { canvas, g } = b;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(this.renderer.domElement, 0, 0, canvas.width, canvas.height);
      b.model.group.visible = false;
    }
  }
}
