// Menu de debug / visualizador de modelos e animações (build 17).
// Palco limpo (fundo neutro, grade de 1 m, chão de referência,
// seta da frente +z) com UM modelo por vez, construído pelas
// fábricas reais do jogo e animado pelos mesmos sistemas de pose
// (aves: debug/birdAnimations.ts sobre as máquinas puras; carro:
// rodas segmentadas; pedestre: balanço por código; comida:
// flutuar/girar). Câmera orbital arrastar/pinça/roda, vistas
// prontas, giro automático, play/pause/frame a frame/velocidade,
// variantes de cor e destaque de parte segmentada/classe de cor.
import { DEBUG_MODELS, DebugModel, debugModelById } from './catalog';
import { BirdAnimationDriver } from './birdAnimations';
import { speciesById } from '../birds/species';
import { createBirdModel, BirdModel } from '../birds/birdModel';
import {
  propMesh, propMaterial, stripeOverrides, propClassFaceCounts,
  propClassGeometry, BARRACA_STRIPE_VARIANTS, GUARDA_SOL_STRIPE_VARIANTS,
} from '../world/propModels';
import { createCarModel, spinCarWheels, CAR_COLORS, WHEEL_R } from '../gameplay/cars';
import { createPedestrianModel, pedestrianWalkPose, pedestrianOverrides } from '../gameplay/pedestrians';
import {
  createAfkPigeon, createAfkTransferBird, createAfkPedestrian,
  type AfkModel,
} from '../afk/afkModel';
import { createFoodModel, foodAnimTransform } from '../gameplay/food';
import { createPoopDropMesh, createPoopSplashMesh } from '../gameplay/poop';
import {
  buildTreeModel, buildBushModel, buildBenchModel, buildLampModel,
  buildTrashModel, buildRailModel, buildBuildingModel, buildPierModel,
  buildCloudModel, PALM_TINTS,
} from '../world/proceduralModels';
import type { Materials } from '../world/materials';
import type { Archetypes } from '../world/archetypes';
import { BUILD_LABEL } from '../core/version';
import {
  loadCarPilot, cloneCarPilot, applyCarPilotColor, spinCarPilotWheels,
  CAR_PILOT_METRICS, CURRENT_CAR_METRICS,
} from './carPilot';

interface PartInfo {
  id: string; label: string; tris: number;
  meshes: any[]; className?: string;
}
const PART_LABELS: Record<string, string> = {
  body: 'Corpo', head: 'Cabeça + bico', tail: 'Rabo',
  wingRInner: 'Asa direita (ombro)', wingROuter: 'Asa direita (ponta)',
  wingLInner: 'Asa esquerda (ombro)', wingLOuter: 'Asa esquerda (ponta)',
  legR: 'Perna direita', legL: 'Perna esquerda', olhos: 'Olhos',
  skin: 'Corpo (skin única, 9 ossos)',
  'pele-afk': 'Pele (skin AFK)',
  carroceria: 'Carroceria', roda: 'Rodas (4)', comida: 'Comida',
  anel: 'Anel de destaque', tronco: 'Tronco', copa: 'Copas', arbusto: 'Arbusto',
  banco: 'Banco', poste: 'Poste', 'braço': 'Braço', 'luminária': 'Luminária',
  lixeira: 'Lixeira', tampa: 'Tampa', trilho: 'Trilhos', montante: 'Montantes',
  fachada: 'Fachada', 'térreo comercial': 'Térreo comercial', laje: 'Laje',
  marquise: 'Marquise', parapeito: 'Parapeito', "caixa-d'água": "Caixa-d'água",
  antena: 'Antena', varanda: 'Varandas',
  'guarda-corpo da varanda': 'Guarda-corpo das varandas',
  'ar-condicionado': 'Ar-condicionado', toldo: 'Toldo',
  deck: 'Deck', estaca: 'Estacas', puff: 'Puffs', gota: 'Gota', splash: 'Splash',
  stripe: 'Listra', stripeWhite: 'Listra branca', stripeShade: 'Listra (sombra)',
  wood: 'Madeira', woodDark: 'Madeira escura', woodLight: 'Madeira clara',
  shadow: 'Sombra', coconut: 'Coco / verde', coconutDark: 'Coco escuro',
  goodsTeal: 'Mercadoria verde', goodsYellow: 'Mercadoria amarela',
  goodsRed: 'Mercadoria vermelha', goodsBlue: 'Mercadoria azul',
  goodsWhite: 'Mercadoria clara', stoolSeat: 'Banquinho', stoolSeatAlt: 'Banquinho claro',
  trunk: 'Tronco', trunkDark: 'Tronco escuro', leaf: 'Folhas',
  leafLight: 'Folhas claras', leafDark: 'Folhas escuras',
  sand: 'Areia', chair: 'Cadeira', chairDark: 'Cadeira escura',
  skin: 'Pele', skinDark: 'Pele (sombra)', hair: 'Cabelo',
  shirt: 'Camiseta', shirtDark: 'Camiseta (sombra)', shorts: 'Bermuda',
  shortsDark: 'Bermuda (sombra)', flipflop: 'Chinelo',
  emblem: 'Emblema', emblemCore: 'Emblema (centro)',
};
const fmt = (n: number) => n.toLocaleString('pt-BR');
const fmtM = (n: number) => n.toFixed(2).replace('.', ',') + ' m';
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class ModelViewer {
  el: HTMLElement;
  scene: any;
  camera: any;
  isOpen = false;
  private stageEl: HTMLElement;
  private model: DebugModel = debugModelById('ave-pombo');
  private animationId = 'voo-batendo';
  private variantId = 'pombo';
  private holder: any;
  private inner: any;
  private obj: any = null;
  private bird: BirdModel | null = null;
  private afk: AfkModel | null = null;
  private driver: BirdAnimationDriver | null = null;
  private lastBirdStep: any = null;
  private poopDrop: any = null;
  private poopSplash: any = null;
  private playing = true;
  private speed = 1;
  private stepOnce = false;
  private animT = 0;
  private animClock = 0;
  private carSpin = 0;
  private groundScroll = 0;
  private yaw = 0.7;
  private pitch = 0.42;
  private distance = 4;
  private targetY = 0.5;
  private radius = 1;
  private autoRotate = false;
  private lastView = '3/4';
  private bboxSize = { x: 1, y: 1, z: 1 };
  private totalTris = 0;
  private drawCalls = 0;
  private pilotLoaded = false;
  private pilotError = '';
  private buildToken = 0;
  private parts: PartInfo[] = [];
  private highlighted: PartInfo | null = null;
  private pinnedPart: PartInfo | null = null;
  private savedMaterials: { mesh: any; material: any }[] = [];
  private overlay: any = null;
  private grid: any;
  private disc: any;
  private water: any;
  private sun: any;
  private baseInnerY = 0;
  private builtKind = '';
  private builtSource = '';
  private labelAt = 0;
  private feathers: any[] = [];
  private zzzPool: any[] = [];
  private ripples: any[] = [];

  constructor(parent: HTMLElement, private mats: Materials,
              private arch: Archetypes, private onClose: () => void) {
    this.el = document.createElement('div');
    this.el.id = 'debug-viewer';
    this.el.style.display = 'none';
    // Palco livre (pedido do Luan): nenhum controle por cima do
    // modelo. Desktop: todos os controles no painel à direita.
    // Mobile: palco em cima, todos os controles abaixo, roláveis.
    this.el.innerHTML = `
      <div id="dbg-stage"></div>
      <aside id="dbg-panel">
        <div id="dbg-top">
          <button id="dbg-back" type="button">← Voltar</button>
          <div id="dbg-title"><strong>Debug · modelos e animações</strong>
            <span>${BUILD_LABEL} · F2 abre/fecha · Esc volta</span></div>
        </div>
        <section id="dbg-models">
          <h4>Modelo</h4>
          <div id="dbg-select-row">
            <label for="dbg-model-select">Modelo</label>
            <select id="dbg-model-select"></select>
          </div>
          <input id="dbg-search" type="search" placeholder="Buscar modelo…" aria-label="Buscar modelo">
          <div id="dbg-model-list"></div>
        </section>
        <section>
          <h4>Câmera</h4>
          <div id="dbg-views" class="dbg-chips" role="group" aria-label="Vistas da câmera">
            ${['frente', 'lado', 'costas', 'cima', '3/4'].map(v =>
              `<button type="button" data-view="${v}">${v}</button>`).join('')}
            <button type="button" id="dbg-rotate" aria-pressed="false">girar auto</button>
          </div>
          <p id="dbg-stage-hint">No palco: arrasta pra orbitar · pinça/roda = zoom · grade = 1 m · seta = frente (+z)</p>
        </section>
        <section>
          <h4>Reprodução</h4>
          <div id="dbg-playback" class="dbg-chips">
            <button type="button" id="dbg-play" aria-label="Pausar animação">⏸</button>
            <button type="button" id="dbg-restart" aria-label="Reiniciar animação">↺</button>
            <button type="button" id="dbg-step" aria-label="Avançar um frame">frame ›</button>
            <span id="dbg-speeds" role="group" aria-label="Velocidade da animação">
              ${[0.25, 0.5, 1, 2].map(s =>
                `<button type="button" data-speed="${s}">${String(s).replace('.', ',')}×</button>`).join('')}
            </span>
            <span id="dbg-time"></span>
          </div>
        </section>
        <section><h3 id="dbg-info-name"></h3><div id="dbg-info"></div></section>
        <section><h4>Animação</h4><div id="dbg-animations" class="dbg-chips"></div>
          <p id="dbg-anim-desc"></p></section>
        <section><h4>Variante</h4><div id="dbg-variants" class="dbg-chips"></div></section>
        <section><h4>Partes <span class="dbg-hint">(passa o dedo/mouse ou toca pra destacar)</span></h4>
          <div id="dbg-parts" class="dbg-chips"></div></section>
      </aside>`;
    parent.appendChild(this.el);
    this.stageEl = this.el.querySelector('#dbg-stage') as HTMLElement;

    // Palco: cena própria, luz do jogo, chão neutro com grade.
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xe9eff3);
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.05, 400);
    const hemi = new THREE.HemisphereLight(0xd8f0ff, 0xa08a68, 1.0);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff3d6, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    const fill = new THREE.DirectionalLight(0xbfe0f5, 0.55);
    fill.position.set(-4, 3, -5);
    this.scene.add(fill);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48),
      new THREE.MeshStandardMaterial({ color: 0xd7e0e6, roughness: 1 }));
    this.disc.rotation.x = -Math.PI / 2;
    this.disc.position.y = -0.012;
    this.disc.receiveShadow = true;
    this.scene.add(this.disc);
    this.grid = new THREE.GridHelper(10, 10, 0x2a9d8f, 0xb9c8d2);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.75;
    this.scene.add(this.grid);
    const arrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.02, 0),
      1.6, 0x2a9d8f, 0.32, 0.18);
    arrow.name = 'frente';
    this.scene.add(arrow);
    this.water = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40),
      new THREE.MeshStandardMaterial({
        color: 0x3596bd, roughness: 0.35, transparent: true, opacity: 0.88,
      }));
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = 0.02;
    this.water.receiveShadow = true;
    this.water.visible = false;
    this.scene.add(this.water);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.inner = new THREE.Group();
    this.holder.add(this.inner);
    this.makeEffects();
    this.renderModelList();
    this.bindControls();
    this.buildModel(true);
  }

  // ---------- abertura / estado público (probe) ----------
  open() {
    this.isOpen = true;
    this.el.style.display = 'grid';
    this.frameCamera(); // palco já tem tamanho real (retrato/paisagem)
    this.updateCamera();
  }
  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
  }
  state() {
    return {
      open: this.isOpen, model: this.model.id, modelName: this.model.name,
      animation: this.animationId, variant: this.variantId,
      playing: this.playing, speed: this.speed, time: this.animT,
      view: this.lastView, yaw: this.yaw, pitch: this.pitch,
      distance: this.distance, autoRotate: this.autoRotate,
      tris: this.totalTris, drawCalls: this.drawCalls,
      pilotLoaded: this.pilotLoaded, pilotError: this.pilotError,
      parts: this.parts.map(p => p.id),
      dimensions: { ...this.bboxSize },
      highlighted: this.highlighted ? this.highlighted.id : null,
      build: BUILD_LABEL,
    };
  }
  select(modelId: string, animationId?: string, variantId?: string) {
    const entry = debugModelById(modelId);
    if (entry.id !== this.model.id || variantId === undefined && animationId === undefined) {
      this.model = entry;
      this.variantId = entry.kind === 'bird' ? entry.sourceId : entry.variants[0].id;
      this.animationId = entry.animations[0].id;
      this.buildModel(true);
    }
    if (variantId !== undefined) this.selectVariant(variantId);
    if (animationId !== undefined) this.selectAnimation(animationId);
    return this.state();
  }
  setView(name: string) {
    const views: Record<string, [number, number]> = {
      frente: [0, 0.18], lado: [Math.PI / 2, 0.18], costas: [Math.PI, 0.18],
      cima: [0.0001, 1.45], '3/4': [0.7, 0.42],
    };
    const v = views[name];
    if (!v) return this.state();
    [this.yaw, this.pitch] = v;
    this.lastView = name;
    this.syncViewButtons();
    return this.state();
  }
  setPlaying(p: boolean) { this.playing = p; this.syncPlayback(); }
  setSpeed(s: number) { this.speed = s; this.syncPlayback(); }
  stepFrame() { this.stepOnce = true; if (!this.playing) this.update(1 / 60); }

  // ---------- construção do modelo ----------
  private buildModel(frame: boolean) {
    const token = ++this.buildToken;
    this.pilotLoaded = false;
    this.pilotError = '';
    this.clearHighlight();
    this.pinnedPart = null;
    if (this.obj) {
      this.inner.remove(this.obj);
      this.disposeObject(this.obj);
      this.obj = null;
    }
    this.bird = null; this.driver = null; this.lastBirdStep = null;
    this.afk = null;
    this.poopDrop = null; this.poopSplash = null;
    this.animT = 0; this.animClock = 0; this.carSpin = 0; this.groundScroll = 0;
    this.clearEffects();
    const m = this.model;
    this.builtKind = m.kind;
    this.builtSource = m.sourceId;
    const vi = parseInt(this.variantId, 10) || 0;
    switch (m.kind) {
      case 'bird': {
        const sp = speciesById(m.sourceId);
        this.bird = createBirdModel(sp);
        this.obj = this.bird.group;
        this.driver = new BirdAnimationDriver(sp, this.animationId);
        break;
      }
      case 'prop': {
        if (m.sourceId === 'barraca')
          this.obj = propMesh('barraca', stripeOverrides(BARRACA_STRIPE_VARIANTS[vi % 4]));
        else if (m.sourceId === 'guarda-sol')
          this.obj = propMesh('guarda-sol', stripeOverrides(GUARDA_SOL_STRIPE_VARIANTS[vi % 4]));
        else {
          this.obj = propMesh('palmeira');
          const mat = propMaterial().clone();
          mat.color.setHex(PALM_TINTS[vi % PALM_TINTS.length]);
          mat.userData.debugClone = true;
          this.obj.material = mat;
        }
        break;
      }
      case 'car':
        this.obj = createCarModel(CAR_COLORS[vi % CAR_COLORS.length], { wheels: true });
        break;
      case 'car-pilot': {
        // GLB assíncrono: placeholder cinza no tamanho do carro
        // até o parse terminar; troca só se ainda for este modelo.
        this.obj = new THREE.Mesh(
          new THREE.BoxGeometry(1.9, 1.5, 4.3),
          new THREE.MeshStandardMaterial({ color: 0x9fb2bf, roughness: 1 }));
        this.obj.position.y = 0.75;
        this.obj.name = 'carregando-glb';
        const variant = vi;
        loadCarPilot().then(scene => {
          if (token !== this.buildToken || this.model.kind !== 'car-pilot')
            return;
          this.inner.remove(this.obj);
          this.disposeObject(this.obj);
          this.obj = cloneCarPilot(scene);
          applyCarPilotColor(this.obj,
            parseInt(this.variantId, 10) || variant);
          this.pilotLoaded = true;
          this.finishBuild(true);
        }).catch((err: any) => {
          if (token !== this.buildToken) return;
          this.pilotError = String(err && err.message || err);
          console.error('carro piloto:', err);
          this.renderInfo();
        });
        break;
      }
      case 'pedestrian':
        this.obj = createPedestrianModel(vi);
        break;
      case 'afk': {
        this.afk = m.sourceId === 'pombo'
          ? createAfkPigeon(this.variantId === 'original'
              ? 'original' : 'reparado')
          : m.sourceId === 'pedestre'
            ? createAfkPedestrian(pedestrianOverrides(vi))
            : createAfkTransferBird(m.sourceId);
        this.obj = this.afk.group;
        if (m.animations.some(a => a.id === this.animationId))
          this.afk.player.setClip(this.animationId, 0);
        break;
      }
      case 'food':
        this.obj = createFoodModel(m.sourceId);
        break;
      case 'effect': {
        if (m.sourceId === 'nuvem') this.obj = buildCloudModel();
        else {
          this.obj = new THREE.Group();
          this.poopDrop = createPoopDropMesh();
          this.poopSplash = createPoopSplashMesh();
          this.poopSplash.position.y = 0.02;
          this.obj.add(this.poopDrop, this.poopSplash);
        }
        break;
      }
      default: {
        const builders: Record<string, () => any> = {
          arvore: () => buildTreeModel(this.arch, this.mats, vi),
          arbusto: () => buildBushModel(this.arch, this.mats, vi),
          banco: () => buildBenchModel(this.arch, this.mats, vi),
          poste: () => buildLampModel(this.arch, this.mats, vi),
          lixeira: () => buildTrashModel(this.arch, this.mats),
          'guarda-corpo': () => buildRailModel(this.arch, this.mats),
          predio: () => buildBuildingModel(this.arch, this.mats, this.variantId),
          pier: () => buildPierModel(this.arch, this.mats, this.variantId === 'ponta'),
        };
        this.obj = builders[m.sourceId]();
      }
    }
    this.finishBuild(frame);
  }

  private finishBuild(frame: boolean) {
    const m = this.model;
    this.inner.add(this.obj);
    // Reseta a transformada ANTES do bbox: sem isso o offset do
    // modelo anterior (ave voando a 0,9 m) afundava o carro no
    // chão e fazia o pedestre flutuar.
    this.inner.position.set(0, 0, 0);
    this.inner.rotation.set(0, 0, 0);
    this.holder.updateMatrixWorld(true); // bbox usa matrixWorld
    // Enquadra pelo bbox real; ave mantém a origem do jogo (o
    // driver manda na altura), o resto assenta a base no chão.
    const box = new THREE.Box3().setFromObject(this.obj);
    const size = new THREE.Vector3(); box.getSize(size);
    const center = new THREE.Vector3(); box.getCenter(center);
    this.bboxSize = { x: size.x, y: size.y, z: size.z };
    // Raio da esfera envolvente: enquadra a diagonal, não só o
    // maior eixo (ave batendo asa estoura a caixa da pose inicial).
    this.radius = Math.hypot(size.x, size.y, size.z) / 2;
    if (m.kind === 'bird') {
      const sp = speciesById(m.sourceId);
      this.radius = Math.max(this.radius, sp.wingspan * sp.scale * 0.62);
      this.inner.position.set(0, 0, 0);
      this.baseInnerY = 0;
      this.targetY = 0.78;
    } else if (m.kind === 'afk') {
      // Modelo AFK já nasce com os pés no chão (offset do
      // pipeline); recentrar pelo bbox quebraria o root motion
      // dos clips (Take Off/Land sobem de verdade).
      this.radius = Math.max(this.radius,
        m.sourceId === 'pedestre' ? 0.95 : 0.62);
      this.inner.position.set(0, 0, 0);
      this.baseInnerY = 0;
      this.targetY = Math.max(0.32, size.y / 2);
    } else {
      this.inner.position.set(-center.x, -box.min.y, -center.z);
      this.baseInnerY = -box.min.y;
      this.targetY = size.y / 2;
    }
    this.computeParts();
    this.layoutStage();
    if (frame) this.frameCamera();
    this.renderAnimations();
    this.renderVariants();
    this.renderParts();
    this.renderInfo();
    this.syncModelSelection();
    this.applyAnimation(1 / 60);
    this.updateCamera();
  }

  private layoutStage() {
    const span = Math.max(this.bboxSize.x, this.bboxSize.z);
    const gridSize = clamp(Math.ceil(span * 1.9), 6, 64);
    this.scene.remove(this.grid);
    this.grid.geometry.dispose();
    this.grid = new THREE.GridHelper(gridSize, gridSize, 0x2a9d8f, 0xb9c8d2);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.7;
    this.scene.add(this.grid);
    this.disc.scale.setScalar(gridSize * 0.5);
    const arrow = this.scene.getObjectByName('frente');
    if (arrow) {
      arrow.position.set(gridSize * 0.32, 0.02, -gridSize * 0.32);
      arrow.setLength(Math.max(1.2, gridSize * 0.16), 0.32, 0.18);
    }
    const r = Math.max(2, this.radius * 1.7);
    this.sun.position.set(r * 1.1, r * 1.7, r * 0.8);
    const sc = this.sun.shadow.camera;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
    sc.near = 0.1; sc.far = r * 5;
    sc.updateProjectionMatrix();
  }

  private frameCamera() {
    const rect = this.stageEl.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1.4;
    const vfov = this.camera.fov * Math.PI / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const fit = this.radius / Math.tan(Math.min(vfov, hfov) / 2);
    // Margem maior nos modelos pequenos: perto demais distorce a
    // perspectiva e a asa batendo sai do palco.
    const margin = this.radius < 2 ? 2.15 : this.radius < 7 ? 1.55 : 1.25;
    this.distance = clamp(fit * margin, this.radius * 1.6, this.radius * 10 + 6);
  }

  private disposeObject(obj: any) {
    obj.traverse((o: any) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats)
        if (mat && (mat.userData.debugClone ||
            this.builtKind === 'food' ||
            (this.builtKind === 'effect' && this.builtSource === 'coco')))
          mat.dispose();
    });
  }

  // ---------- partes / info ----------
  private computeParts() {
    this.parts = [];
    this.totalTris = 0;
    this.drawCalls = 0;
    const trisOf = (mesh: any) => {
      const g = mesh.geometry;
      if (!g) return 0;
      return Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
    };
    if (this.model.kind === 'prop' || this.model.kind === 'pedestrian') {
      // Malha única: as "partes" são as classes de cor da pintura.
      for (const cls of propClassFaceCounts(this.model.sourceId)) {
        this.parts.push({
          id: 'class:' + cls.name, className: cls.name,
          label: PART_LABELS[cls.name] || cls.name, tris: cls.faces, meshes: [],
        });
        this.totalTris += cls.faces;
      }
      this.drawCalls = 1;
      return;
    }
    const byName = new Map<string, PartInfo>();
    this.obj.traverse((o: any) => {
      if (!o.isMesh) return;
      this.drawCalls++;
      const tris = trisOf(o);
      this.totalTris += tris;
      const id = (o.name || 'parte').startsWith('roda-')
        ? 'roda' : (o.name || 'parte');
      let part = byName.get(id);
      if (!part) {
        part = { id, label: PART_LABELS[id] || id, tris: 0, meshes: [] };
        byName.set(id, part);
        this.parts.push(part);
      }
      part.tris += tris;
      part.meshes.push(o);
    });
  }

  private renderInfo() {
    const m = this.model;
    const anim = m.animations.find(a => a.id === this.animationId);
    const variant = m.variants.find(v => v.id === this.variantId);
    (this.el.querySelector('#dbg-info-name') as HTMLElement).textContent = m.name;
    const dims = `${fmtM(this.bboxSize.x)} × ${fmtM(this.bboxSize.y)} × ${fmtM(this.bboxSize.z)}`;
    let extra = '';
    if (m.kind === 'afk') {
      extra = m.sourceId === 'pedestre'
        ? '<div><span>Esqueleto</span><strong>66 ossos · 8 clips (de 193)</strong></div>'
        : '<div><span>Esqueleto</span><strong>55 ossos · 19 clips</strong></div>';
    }
    if (m.kind === 'car' || m.kind === 'car-pilot') {
      const kb = (n: number) => (n / 1024).toFixed(0) + ' KB';
      extra = `<div><span>Draw calls</span><strong>${this.drawCalls}</strong></div>` +
        (m.kind === 'car'
          ? `<div><span>Piloto GLB</span><strong>${fmt(CAR_PILOT_METRICS.tris)} tri · ` +
            `${CAR_PILOT_METRICS.drawCalls} draws · ${kb(CAR_PILOT_METRICS.bytes)} fora do bundle</strong></div>` +
            `<div><span>Este (atual)</span><strong>${fmt(CURRENT_CAR_METRICS.tris)} tri · ` +
            `${fmt(CURRENT_CAR_METRICS.embeddedChars)} caracteres no bundle</strong></div>`
          : `<div><span>Arquivo</span><strong>GLB ${kb(CAR_PILOT_METRICS.bytes)} · atlas 256² · 1 material</strong></div>` +
            `<div><span>Atual (jogo)</span><strong>${fmt(CURRENT_CAR_METRICS.tris)} tri · ` +
            `${CURRENT_CAR_METRICS.drawCalls} draws · embutido no bundle</strong></div>` +
            (this.pilotLoaded ? '' : this.pilotError
              ? `<div><span>GLB</span><strong>erro: ${this.pilotError}</strong></div>`
              : '<div><span>GLB</span><strong>carregando…</strong></div>'));
    }
    if (m.kind === 'bird') {
      const sp = speciesById(m.sourceId);
      extra = `<div><span>Envergadura</span><strong>${fmtM(sp.wingspan * sp.scale)}</strong></div>` +
        `<div><span>Batida</span><strong>${String(sp.flapHz).replace('.', ',')} Hz · rajada ${sp.burstBeats[0]}–${sp.burstBeats[1]}</strong></div>`;
    }
    (this.el.querySelector('#dbg-info') as HTMLElement).innerHTML = `
      <div><span>Origem</span><strong>${m.origin}</strong></div>
      <div><span>Triângulos</span><strong>${fmt(this.totalTris)}</strong></div>
      <div><span>Dimensões L×A×P</span><strong>${dims}</strong></div>
      ${extra}
      <div><span>Variante</span><strong>${variant ? variant.name : '-'}</strong></div>
      <p>${m.note}</p>`;
    (this.el.querySelector('#dbg-anim-desc') as HTMLElement).textContent =
      anim ? anim.description : '';
  }

  // ---------- listas da UI ----------
  private renderModelList() {
    const list = this.el.querySelector('#dbg-model-list') as HTMLElement;
    const select = this.el.querySelector('#dbg-model-select') as HTMLSelectElement;
    let group = '';
    let optgroup: HTMLOptGroupElement | null = null;
    for (const m of DEBUG_MODELS) {
      if (m.group !== group) {
        group = m.group;
        const h = document.createElement('h4');
        h.textContent = group;
        list.appendChild(h);
        optgroup = document.createElement('optgroup');
        optgroup.label = group;
        select.appendChild(optgroup);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dbg-model-btn';
      btn.dataset.model = m.id;
      btn.dataset.name = m.name.toLowerCase();
      btn.textContent = m.name;
      btn.addEventListener('click', () => this.select(m.id));
      list.appendChild(btn);
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name;
      optgroup!.appendChild(opt);
    }
    select.addEventListener('change', () => this.select(select.value));
    const search = this.el.querySelector('#dbg-search') as HTMLInputElement;
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      list.querySelectorAll('.dbg-model-btn').forEach(el => {
        const b = el as HTMLElement;
        b.style.display = !q || (b.dataset.name || '').includes(q) ? '' : 'none';
      });
    });
  }
  private syncModelSelection() {
    this.el.querySelectorAll('.dbg-model-btn').forEach(el => {
      const b = el as HTMLElement;
      b.classList.toggle('selected', b.dataset.model === this.model.id);
    });
    (this.el.querySelector('#dbg-model-select') as HTMLSelectElement).value = this.model.id;
  }
  private renderAnimations() {
    const wrap = this.el.querySelector('#dbg-animations') as HTMLElement;
    wrap.innerHTML = '';
    for (const a of this.model.animations) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = a.name;
      btn.className = a.id === this.animationId ? 'selected' : '';
      btn.setAttribute('aria-pressed', String(a.id === this.animationId));
      btn.addEventListener('click', () => this.selectAnimation(a.id));
      wrap.appendChild(btn);
    }
  }
  private renderVariants() {
    const wrap = this.el.querySelector('#dbg-variants') as HTMLElement;
    wrap.innerHTML = '';
    for (const v of this.model.variants) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = v.id === this.variantId ? 'selected' : '';
      btn.setAttribute('aria-pressed', String(v.id === this.variantId));
      if (v.color !== undefined) {
        const dot = document.createElement('i');
        dot.className = 'dbg-dot';
        dot.style.background = '#' + v.color.toString(16).padStart(6, '0');
        btn.appendChild(dot);
      }
      btn.appendChild(document.createTextNode(v.name));
      btn.addEventListener('click', () => this.selectVariant(v.id));
      wrap.appendChild(btn);
    }
  }
  private renderParts() {
    const wrap = this.el.querySelector('#dbg-parts') as HTMLElement;
    wrap.innerHTML = '';
    for (const part of this.parts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = `${part.label} · ${fmt(part.tris)} tri`;
      btn.addEventListener('mouseenter', () => {
        if (!this.pinnedPart) this.setHighlight(part);
      });
      btn.addEventListener('mouseleave', () => {
        if (!this.pinnedPart) this.setHighlight(null);
      });
      btn.addEventListener('click', () => {
        this.pinnedPart = this.pinnedPart === part ? null : part;
        this.setHighlight(this.pinnedPart);
        wrap.querySelectorAll('button').forEach(b =>
          b.classList.toggle('selected', b === btn && !!this.pinnedPart));
      });
      wrap.appendChild(btn);
    }
  }

  private selectAnimation(id: string) {
    if (!this.model.animations.some(a => a.id === id)) return;
    this.animationId = id;
    this.animT = 0;
    this.animClock = 0;
    this.groundScroll = 0;
    this.clearEffects();
    if (this.model.kind === 'bird' && this.bird) {
      this.driver = new BirdAnimationDriver(speciesById(this.model.sourceId), id);
    }
    if (this.model.kind === 'afk' && this.afk)
      this.afk.player.setClip(id, 0);
    this.renderAnimations();
    this.renderInfo();
    this.applyAnimation(1 / 60);
  }
  private selectVariant(id: string) {
    if (this.model.kind === 'bird') {
      // Variante da ave = trocar de espécie sem sair da tela.
      const keepAnim = this.animationId;
      this.select('ave-' + id);
      if (this.model.animations.some(a => a.id === keepAnim))
        this.selectAnimation(keepAnim);
      return;
    }
    if (!this.model.variants.some(v => v.id === id)) return;
    if (this.model.kind === 'car-pilot') {
      this.variantId = id;
      if (this.pilotLoaded && this.obj)
        applyCarPilotColor(this.obj, parseInt(id, 10) || 0);
      this.renderVariants();
      this.renderInfo();
      return;
    }
    const keepAnim = this.animationId;
    this.variantId = id;
    this.buildModel(this.model.sourceId === 'predio');
    if (this.model.animations.some(a => a.id === keepAnim) &&
        this.animationId !== keepAnim)
      this.selectAnimation(keepAnim);
    else this.animationId = keepAnim;
    this.renderAnimations();
    this.renderInfo();
  }

  // ---------- destaque de parte ----------
  private clearHighlight() { this.setHighlight(null); }
  private setHighlight(part: PartInfo | null) {
    for (const saved of this.savedMaterials) {
      const clone = saved.mesh.material;
      saved.mesh.material = saved.material;
      if (clone && clone !== saved.material) clone.dispose();
    }
    this.savedMaterials = [];
    if (this.overlay) {
      this.overlay.parent?.remove(this.overlay);
      this.overlay.geometry.dispose();
      this.overlay.material.dispose();
      this.overlay = null;
    }
    this.highlighted = part;
    if (!part) return;
    if (part.className) {
      const geo = propClassGeometry(this.model.sourceId, part.className);
      this.overlay = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0xffd23f, transparent: true, opacity: 0.55,
        depthWrite: false, side: THREE.DoubleSide,
      }));
      this.overlay.renderOrder = 5;
      // Mesma transformada da malha real (prop avulso ou filho do grupo).
      const host = this.model.kind === 'pedestrian' ? this.obj : this.inner;
      if (this.model.kind !== 'pedestrian' && this.obj) {
        this.overlay.position.copy(this.obj.position);
        this.overlay.rotation.copy(this.obj.rotation);
        this.overlay.scale.copy(this.obj.scale);
      }
      host.add(this.overlay);
      return;
    }
    for (const mesh of part.meshes) {
      const clone = mesh.material.clone();
      clone.userData.debugClone = true;
      if (clone.emissive) {
        clone.emissive.setHex(0xcc9900);
        clone.emissiveIntensity = 0.55;
      } else if (clone.color) clone.color.setHex(0xffd23f);
      this.savedMaterials.push({ mesh, material: mesh.material });
      mesh.material = clone;
    }
  }

  // ---------- efeitos do palco (penas, Zzz, marolas) ----------
  private makeEffects() {
    const featherGeo = new THREE.PlaneGeometry(0.16, 0.08);
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(featherGeo, new THREE.MeshBasicMaterial({
        color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0,
      }));
      mesh.visible = false;
      this.scene.add(mesh);
      this.feathers.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, spin: 0 });
    }
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '900 92px "Trebuchet MS", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(23,48,66,.85)';
    g.strokeText('Z', 64, 68);
    g.fillStyle = '#ffffff'; g.fillText('Z', 64, 68);
    const zzzTex = new THREE.CanvasTexture(c);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: zzzTex, transparent: true, opacity: 0, depthWrite: false,
      }));
      sp.visible = false;
      this.scene.add(sp);
      this.zzzPool.push({ sp, life: 0, seed: i * 1.7 });
    }
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.52, 26),
        new THREE.MeshBasicMaterial({
          color: 0xffffff, transparent: true, opacity: 0,
          depthWrite: false, side: THREE.DoubleSide,
        }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.ripples.push({ mesh, life: 0 });
    }
  }
  private clearEffects() {
    for (const f of this.feathers) { f.life = 0; f.mesh.visible = false; }
    for (const z of this.zzzPool) { z.life = 0; z.sp.visible = false; }
    for (const r of this.ripples) { r.life = 0; r.mesh.visible = false; }
    if (this.water) this.water.visible = false;
  }
  private spawnFeathers(color: number) {
    for (const f of this.feathers) {
      const a = Math.random() * Math.PI * 2, r = 0.7 + Math.random() * 1.4;
      f.mesh.position.set(0, this.inner.position.y + 0.25, this.inner.position.z);
      f.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      f.mesh.material.color.set(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
      f.mesh.material.opacity = 0.95;
      f.mesh.visible = true;
      f.vx = Math.cos(a) * r;
      f.vz = Math.sin(a) * r - 1.1;
      f.vy = 0.8 + Math.random() * 1.4;
      f.life = 0.65 + Math.random() * 0.35;
      f.spin = (Math.random() - 0.5) * 14;
    }
  }
  private spawnZzz() {
    const item = this.zzzPool.find(i => i.life <= 0) || this.zzzPool[0];
    item.life = 2.6;
    item.sp.position.set(0.25, this.inner.position.y + 0.55, this.inner.position.z);
    item.sp.visible = true;
  }
  private spawnRipple() {
    const item = this.ripples.find(i => i.life <= 0) || this.ripples[0];
    item.life = 1.25;
    item.mesh.position.set(0, 0.04, this.inner.position.z - 0.55);
    item.mesh.scale.setScalar(0.8);
    item.mesh.visible = true;
  }
  private updateEffects(dt: number) {
    for (const f of this.feathers) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) { f.mesh.visible = false; continue; }
      f.vy -= 3.2 * dt;
      f.vx *= Math.exp(-2.4 * dt); f.vz *= Math.exp(-2.4 * dt);
      f.mesh.position.x += f.vx * dt;
      f.mesh.position.y += f.vy * dt;
      f.mesh.position.z += f.vz * dt;
      f.mesh.rotation.x += f.spin * dt;
      f.mesh.rotation.z += f.spin * 0.7 * dt;
      f.mesh.material.opacity = Math.min(0.95, f.life * 2.2);
    }
    for (const i of this.zzzPool) {
      if (i.life <= 0) continue;
      i.life -= dt;
      if (i.life <= 0) { i.sp.visible = false; continue; }
      const p = 1 - i.life / 2.6;
      i.sp.position.y += dt * 0.42;
      i.sp.position.x += Math.sin(this.animClock * 2 + i.seed) * dt * 0.12;
      const sc = 0.32 + p * 0.5;
      i.sp.scale.set(sc, sc, 1);
      i.sp.material.opacity = Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.95;
    }
    for (const i of this.ripples) {
      if (i.life <= 0) continue;
      i.life -= dt;
      if (i.life <= 0) { i.mesh.visible = false; continue; }
      i.mesh.scale.addScalar(dt * 1.15);
      i.mesh.material.opacity = 0.5 * (i.life / 1.25);
    }
  }

  // ---------- animação ----------
  private applyAnimation(dt: number) {
    if (!this.obj) return;
    const m = this.model;
    const anim = m.animations.find(a => a.id === this.animationId);
    if (m.kind === 'bird' && this.bird && this.driver) {
      const step = dt > 0 ? this.driver.step(dt) : this.lastBirdStep;
      if (step) {
        this.lastBirdStep = step;
        this.animT = this.driver.t;
        this.inner.position.y = step.y;
        this.inner.position.z = step.z;
        this.inner.rotation.y = step.heading;
        this.groundScroll += step.groundScroll * dt;
        this.water.visible = step.water;
        if (step.feathers) this.spawnFeathers(speciesById(m.sourceId).colors.wing);
        if (step.zzz) this.spawnZzz();
        if (step.ripple) this.spawnRipple();
        this.bird.animate(this.animClock, step.pose, Math.max(dt, 0.0001));
      }
    } else if (m.kind === 'afk' && this.afk) {
      this.afk.player.update(dt);
      const dur = this.afk.player.duration || 1;
      this.animT = ((this.afk.player.time % dur) + dur) % dur;
      const groundSpeed: Record<string, number> = {
        Walk: m.sourceId === 'pedestre' ? 1.4 : 0.5,
        Walk_Female: 1.4, Jog: 2.6, Hop: 0.7,
      };
      this.groundScroll += (groundSpeed[this.animationId] || 0) * dt;
    } else if (m.kind === 'car' || m.kind === 'car-pilot') {
      const speed = this.animationId === 'rodas' ? 7 : 0;
      this.carSpin += speed * dt / WHEEL_R;
      if (m.kind === 'car') spinCarWheels(this.obj, this.carSpin);
      else if (this.pilotLoaded) spinCarPilotWheels(this.obj, this.carSpin);
      this.groundScroll += speed * dt;
    } else if (m.kind === 'pedestrian') {
      const mode = this.animationId === 'andando' ? 'walk'
        : this.animationId === 'assustado' ? 'scared'
        : this.animationId === 'coco' ? 'splat' : 'idle';
      const pose = pedestrianWalkPose(this.animClock, 0, mode as any);
      this.obj.position.y = pose.y;
      this.obj.rotation.set(pose.rx, pose.ry, pose.rz);
      this.obj.scale.set(pose.sx, pose.sy, 1);
      this.groundScroll += (mode === 'walk' ? 1.4 : mode === 'scared' ? 2.2 : 0) * dt;
    } else if (m.kind === 'food') {
      if (this.animationId === 'girando') {
        const tr = foodAnimTransform(this.animClock, 0, 0);
        this.obj.rotation.y = tr.rotY;
        this.inner.position.y = this.baseInnerY + tr.yOff + 0.22;
      } else {
        this.obj.rotation.y = 0;
        this.inner.position.y = this.baseInnerY;
      }
    } else if (m.kind === 'effect' && m.sourceId === 'nuvem') {
      if (this.animationId === 'derivando') {
        this.obj.position.x = Math.sin(this.animClock * 0.22) * 0.9;
        this.obj.position.y = Math.sin(this.animClock * 0.5) * 0.08;
      } else this.obj.position.set(0, 0, 0);
    } else if (m.kind === 'effect' && m.sourceId === 'coco') {
      const dur = anim ? anim.duration : 2;
      const t = this.animT % dur;
      if (this.animationId === 'queda' && t < 0.8) {
        const p = t / 0.8;
        this.poopDrop.visible = true;
        this.poopDrop.position.y = 1.7 - 1.58 * p * p;
        this.poopSplash.visible = false;
      } else {
        this.poopDrop.visible = false;
        this.poopSplash.visible = true;
        const p = this.animationId === 'queda' ? clamp((t - 0.8) / 0.7, 0, 1) : 1;
        const s = 0.4 + p * 0.9;
        this.poopSplash.scale.set(s, s, 1);
        this.poopSplash.material.opacity = 0.9 * (1 - p * 0.45);
      }
    }
    if (this.grid) this.grid.position.z = -(this.groundScroll % 1);
  }

  update(dtRaw: number) {
    if (!this.isOpen) return;
    let dt = 0;
    if (this.stepOnce) { dt = 1 / 60; this.stepOnce = false; }
    else if (this.playing) dt = Math.min(dtRaw, 0.05) * this.speed;
    if (dt > 0) {
      this.animClock += dt;
      const anim = this.model.animations.find(a => a.id === this.animationId);
      if (this.model.kind !== 'bird' && this.model.kind !== 'afk' && anim) {
        this.animT += dt;
        if (this.animT >= anim.duration) this.animT %= anim.duration;
      }
      this.applyAnimation(dt);
      this.updateEffects(dt);
    }
    if (this.autoRotate) this.yaw += dtRaw * 0.45;
    this.updateCamera();
    const now = performance.now();
    if (now - this.labelAt > 120) {
      this.labelAt = now;
      const anim = this.model.animations.find(a => a.id === this.animationId);
      (this.el.querySelector('#dbg-time') as HTMLElement).textContent =
        `${this.animT.toFixed(2).replace('.', ',')}s / ${anim ? anim.duration : 0}s` +
        (this.playing ? '' : ' · pausado');
    }
  }

  private updateCamera() {
    const rect = this.stageEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const aspect = rect.width / rect.height;
      if (Math.abs(this.camera.aspect - aspect) > 0.001) {
        this.camera.aspect = aspect;
        this.camera.updateProjectionMatrix();
      }
    }
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    this.camera.position.set(
      Math.sin(this.yaw) * cp * this.distance,
      this.targetY + sp * this.distance,
      Math.cos(this.yaw) * cp * this.distance);
    this.camera.lookAt(0, this.targetY, 0);
  }
  stageRect() { return this.stageEl.getBoundingClientRect(); }

  // ---------- controles ----------
  private syncPlayback() {
    const play = this.el.querySelector('#dbg-play') as HTMLElement;
    play.textContent = this.playing ? '⏸' : '▶';
    play.setAttribute('aria-label', this.playing ? 'Pausar animação' : 'Tocar animação');
    this.el.querySelectorAll('#dbg-speeds button').forEach(el => {
      const b = el as HTMLElement;
      b.classList.toggle('selected', parseFloat(b.dataset.speed || '1') === this.speed);
    });
  }
  private syncViewButtons() {
    this.el.querySelectorAll('#dbg-views [data-view]').forEach(el => {
      const b = el as HTMLElement;
      b.classList.toggle('selected', b.dataset.view === this.lastView);
    });
    const rot = this.el.querySelector('#dbg-rotate') as HTMLElement;
    rot.classList.toggle('selected', this.autoRotate);
    rot.setAttribute('aria-pressed', String(this.autoRotate));
  }
  private bindControls() {
    (this.el.querySelector('#dbg-back') as HTMLElement)
      .addEventListener('click', () => this.onClose());
    this.el.querySelectorAll('#dbg-views [data-view]').forEach(el => {
      el.addEventListener('click', () =>
        this.setView((el as HTMLElement).dataset.view || '3/4'));
    });
    (this.el.querySelector('#dbg-rotate') as HTMLElement)
      .addEventListener('click', () => {
        this.autoRotate = !this.autoRotate;
        this.syncViewButtons();
      });
    (this.el.querySelector('#dbg-play') as HTMLElement)
      .addEventListener('click', () => this.setPlaying(!this.playing));
    (this.el.querySelector('#dbg-restart') as HTMLElement)
      .addEventListener('click', () => this.selectAnimation(this.animationId));
    (this.el.querySelector('#dbg-step') as HTMLElement)
      .addEventListener('click', () => { this.setPlaying(false); this.stepFrame(); });
    this.el.querySelectorAll('#dbg-speeds button').forEach(el => {
      el.addEventListener('click', () =>
        this.setSpeed(parseFloat((el as HTMLElement).dataset.speed || '1')));
    });
    this.syncPlayback();
    this.syncViewButtons();

    // Órbita: arrastar gira, pinça/roda dá zoom (toque e mouse).
    const pointers = new Map<number, { x: number; y: number }>();
    let lastPinch = 0;
    const onStage = (e: PointerEvent) =>
      !(e.target as HTMLElement).closest('button, select, input');
    this.stageEl.addEventListener('pointerdown', e => {
      if (!onStage(e)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.stageEl.setPointerCapture(e.pointerId);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    this.stageEl.addEventListener('pointermove', e => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastPinch > 0 && dist > 0) this.zoomBy(lastPinch / dist);
        lastPinch = dist;
      } else if (pointers.size === 1) {
        this.yaw -= dx * 0.006;
        this.pitch = clamp(this.pitch + dy * 0.005, -0.12, 1.5);
        this.lastView = 'livre';
        this.syncViewButtons();
      }
    });
    const end = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) lastPinch = 0;
    };
    this.stageEl.addEventListener('pointerup', end);
    this.stageEl.addEventListener('pointercancel', end);
    this.stageEl.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoomBy(e.deltaY > 0 ? 1.1 : 0.91);
    }, { passive: false });
    window.addEventListener('keydown', e => {
      if (!this.isOpen) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, select, textarea')) return;
      if (e.code === 'Space' || e.code === 'KeyK') {
        e.preventDefault();
        this.setPlaying(!this.playing);
      } else if (e.code === 'Period') {
        this.setPlaying(false);
        this.stepFrame();
      } else if (e.code === 'KeyR') {
        this.autoRotate = !this.autoRotate;
        this.syncViewButtons();
      }
    });
  }
  private zoomBy(factor: number) {
    this.distance = clamp(this.distance * factor,
      Math.max(0.35, this.radius * 0.75), this.radius * 10 + 6);
  }
}
