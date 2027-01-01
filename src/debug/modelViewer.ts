// Menu de debug / visualizador de modelos e animações (build 17).
// Palco limpo (fundo neutro, grade de 1 m, chão de referência,
// seta da frente +z) com UM modelo por vez, construído pelas
// fábricas reais do jogo e animado pelos mesmos sistemas de pose
// (aves: debug/birdAnimations.ts sobre as máquinas puras; carro:
// rodas segmentadas; pedestre: balanço por código; comida:
// flutuar/girar). Câmera orbital arrastar/pinça/roda, vistas
// prontas, giro automático, play/pause/frame a frame/velocidade,
// variantes de cor e destaque de parte segmentada/classe de cor.
import {
  DEBUG_MODELS, DebugModel, debugModelById,
  modelMatchesSearch, modelSearchText, normalizeSearch,
} from './catalog';
import { BirdAnimationDriver } from './birdAnimations';
import { speciesById } from '../birds/species';
import { createBirdModel, BirdModel } from '../birds/birdModel';
import {
  createCreatureModel, CreatureModel, CreatureId, CREATURE_BONES,
} from '../birds/creatureModel';
import { createCarModel, spinCarWheels, applyCarColor, WHEEL_R } from '../gameplay/cars';
import { buildDistrictConstruction, buildDistrictConstructionLod } from '../world/districtBuildings';
import { type PedestrianModel } from '../gameplay/pedestrianModel';
import { createPedestrianProcedural } from '../gameplay/pedestrianProceduralModel';
import {
  createCatProcedural, CAT_GROUND_SCROLL, CAT_SCALE,
  type CatModel, type CatAnim,
} from '../gameplay/catModel';
import {
  assetMesh, cloneAsset, applyVariantUV, ASSET_METRICS, assetLoaded,
} from '../assets/glbAssets';
import { createFoodModel, foodAnimTransform } from '../gameplay/food';
import { createPoopDropMesh, createPoopSplashMesh } from '../gameplay/poop';
import { tryAddProceduralPropInstances } from '../world/proceduralProps';
import {
  createCorreioProcedural, createFarolProcedural, createCartaProcedural,
} from '../gameplay/storyModels';
import { BUILD_LABEL } from '../core/version';

// Fase 5 (zips 49-52): todos os assets viraram procedurais. Estes
// sourceIds ainda aparecem no catálogo como 'glb' (histórico), mas o
// palco monta o modelo procedural sem esperar arquivo nenhum.
const PROCEDURAL_GLB_SOURCES = new Set([
  'barraca', 'palmeira', 'guarda-sol', 'arvore', 'banco', 'poste',
  'predio', 'pier', 'arbusto', 'lixeira', 'guarda-corpo', 'olhos',
  'correio', 'carta', 'farol',
]);
function isProceduralGlb(sourceId: string): boolean {
  return PROCEDURAL_GLB_SOURCES.has(sourceId);
}
function buildOlhosProcedural(variant: number): any {
  const irisColors = [0xf06a12, 0x14100c, 0x241611];
  const g = new THREE.Group();
  const iris = new THREE.Mesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshStandardMaterial({ color: irisColors[variant % irisColors.length], roughness: 0.25 }),
  );
  const pupil = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2 }),
  );
  pupil.position.z = 0.62;
  const glint = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff }),
  );
  glint.position.set(0.32, 0.34, 0.85);
  g.add(iris, pupil, glint);
  return g;
}
function buildPredioProcedural(lod: boolean, variant: number): any {
  const g = new THREE.Group();
  const walls = [0xe2e8f0, 0xf1ece1, 0xd8e2ec, 0xe8dfd1, 0xdbe4ea, 0xeadcd2];
  const base = [0x94a3b8, 0xa8a29e, 0x7c8ea0, 0x8d837a];
  const addBox = (w: number, h: number, d: number, y: number, hex: number, rough = 0.85) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: hex, roughness: rough }));
    m.position.y = y + h / 2;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  addBox(8.34, 3.6, 8.34, 0, base[variant % base.length], 0.88);
  const floors = lod ? 3 : 5;
  for (let i = 0; i < floors; i++)
    addBox(8.34, 3.2, 8.34, 3.6 + i * 3.2, walls[variant % walls.length], 0.82);
  const top = 3.6 + floors * 3.2;
  addBox(8.34, 0.35, 8.34, top, 0x64748b, 0.92);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.15, 8),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45 }));
  tank.position.y = top + 0.35 + 0.575;
  g.add(tank);
  return g;
}
function buildProceduralGlb(sourceId: string, variant: number, lod: boolean): any | null {
  if (sourceId === 'correio') return createCorreioProcedural();
  if (sourceId === 'farol') return createFarolProcedural();
  if (sourceId === 'carta') return createCartaProcedural();
  if (sourceId === 'olhos') return buildOlhosProcedural(variant);
  if (sourceId === 'predio') return buildPredioProcedural(lod, variant);
  const propName = sourceId === 'guarda-corpo' ? 'pier' : (lod ? sourceId + '-lod' : sourceId);
  const nodeName = sourceId === 'guarda-corpo' ? 'guarda-corpo' : '';
  const g = new THREE.Group();
  const ok = tryAddProceduralPropInstances(g, propName, [
    { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, ry: 0, variant },
  ], false, false, nodeName, '');
  if (!ok) return null;
  if (sourceId === 'guarda-corpo') g.position.x = -1.92;
  return g;
}

interface PartInfo {
  id: string; label: string; tris: number;
  meshes: any[]; className?: string;
}
const PART_LABELS: Record<string, string> = {
  body: 'Corpo', head: 'Cabeça + bico', tail: 'Rabo',
  wingRInner: 'Asa direita (ombro)', wingROuter: 'Asa direita (ponta)',
  wingLInner: 'Asa esquerda (ombro)', wingLOuter: 'Asa esquerda (ponta)',
  legR: 'Perna direita', legL: 'Perna esquerda', olhos: 'Olhos',
  legFR: 'Pata dianteira direita', legFL: 'Pata dianteira esquerda',
  legBR: 'Pata traseira direita', legBL: 'Pata traseira esquerda',
  skin: 'Corpo (skin única, 9 ossos)',
  galinha: 'Corpo (skin única, 9 ossos)',
  dragao: 'Corpo (skin única, 11 ossos)',
  pedestre: 'Corpo (skin, 66 ossos)',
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
  skinDark: 'Pele (sombra)', hair: 'Cabelo',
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
  private creature: CreatureModel | null = null;
  private afk: PedestrianModel | null = null;
  private cat: CatModel | null = null;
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
  private bboxSize = { x: 0, y: 0, z: 0 };
  private totalTris = 0;
  private drawCalls = 0;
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

  constructor(parent: HTMLElement, private onClose: () => void) {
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
    // Mesma luz do jogo (build 61: céu/fill menos azulados pra
    // fachada na sombra não ler cinza-azulada).
    const hemi = new THREE.HemisphereLight(0xe8f2f7, 0xb59a72, 1.0);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff3d6, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    const fill = new THREE.DirectionalLight(0xd6e6ee, 0.55);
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
    // Build 31: o construtor roda antes do preload dos GLBs.
    // Não montar modelo aqui — montar gerava um placeholder
    // oculto com metadados falsos no DOM. O palco nasce em
    // estado "carregando" e open()/refreshAfterAssets() montam
    // o modelo real quando os arquivos chegam.
    this.renderLoadingState();
  }

  // ---------- abertura / estado público (probe) ----------
  open() {
    this.buildModel(true);
    this.isOpen = true;
    this.el.style.display = 'grid';
    this.frameCamera(); // palco já tem tamanho real (retrato/paisagem)
    this.updateCamera();
  }
  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
  }
  // Chamado quando o preload termina: se o modelo selecionado
  // estava esperando o GLB, monta o real mesmo com o debug
  // fechado, pra nenhum metadado de placeholder sobreviver.
  refreshAfterAssets() {
    if (!this.obj) this.buildModel(true);
  }
  state() {
    const assetId = this.model.assetId ||
      (this.model.kind === 'glb' || this.model.kind === 'car' ||
       this.model.kind === 'pedestrian' ? this.model.sourceId : null);
    const metrics = assetId ? ASSET_METRICS[assetId] : undefined;
    return {
      open: this.isOpen, model: this.model.id, modelName: this.model.name,
      asset: assetId, lod: !!this.model.lod,
      loaded: !!this.obj,
      animation: this.animationId, variant: this.variantId,
      playing: this.playing, speed: this.speed, time: this.animT,
      view: this.lastView, yaw: this.yaw, pitch: this.pitch,
      distance: this.distance, autoRotate: this.autoRotate,
      // tris = palco inteiro (inclui olhos/anel/guarda-corpo extra);
      // assetTris = GLB renderizado; uniqueTris = arquivo.
      tris: this.totalTris, stageTris: this.totalTris,
      assetTris: metrics ? metrics.tris : null,
      uniqueTris: metrics ? metrics.uniqueTris : null,
      uniquePrimitives: metrics ? metrics.uniquePrimitives : null,
      drawCalls: this.drawCalls,
      carSpin: this.carSpin,
      pedestrianClip: this.afk ? this.afk.player.clipName : null,
      catAnimation: this.cat ? this.cat.getAnimation() : null,
      pedestrianTime: this.afk ? this.afk.player.time : null,
      parts: this.parts.map(p => p.id),
      partDetails: this.parts.map(p => ({
        id: p.id, label: p.label, tris: p.tris,
        meshes: p.meshes.length,
      })),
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
    this.clearHighlight();
    this.pinnedPart = null;
    if (this.obj) {
      this.inner.remove(this.obj);
      this.disposeObject(this.obj);
      this.obj = null;
    }
    this.bird = null; this.driver = null; this.lastBirdStep = null;
    this.creature = null;
    this.afk = null;
    this.cat = null;
    this.poopDrop = null; this.poopSplash = null;
    this.animT = 0; this.animClock = 0; this.carSpin = 0; this.groundScroll = 0;
    this.clearEffects();
    const m = this.model;
    this.builtKind = m.kind;
    this.builtSource = m.sourceId;
    const vi = parseInt(this.variantId, 10) || 0;
    const requiredAsset = m.kind === 'glb' && !isProceduralGlb(m.sourceId)
      ? (m.assetId || m.sourceId)
      : null;
    if (requiredAsset && !assetLoaded(requiredAsset)) {
      // GLB ainda carregando: palco vazio com estado explícito,
      // nunca placeholder disfarçado de modelo.
      this.parts = [];
      this.totalTris = 0;
      this.drawCalls = 0;
      this.bboxSize = { x: 0, y: 0, z: 0 };
      this.renderLoadingState();
      return;
    }
    switch (m.kind) {
      case 'bird': {
        const sp = speciesById(m.sourceId);
        // Build 92: o palco monta o modelo principal, o mesmo
        // do jogador e dos bots.
        this.bird = createBirdModel(sp);
        this.obj = this.bird.group;
        this.driver = new BirdAnimationDriver(sp, this.animationId);
        break;
      }
      case 'creature': {
        this.creature = createCreatureModel(
          m.sourceId as CreatureId, vi);
        this.obj = this.creature.group;
        break;
      }
      case 'district': {
        // Construções de distrito agora são procedurais (Fase 5):
        // completo no centro do chunk, LOD leve nos anéis externos.
        this.obj = m.lod
          ? buildDistrictConstructionLod(m.sourceId, vi * 17, 3, 8.5, 7.5, 7.5)
          : buildDistrictConstruction(m.sourceId, vi * 17, 3, 8.5, 7.5, 7.5);
        break;
      }
      case 'glb': {
        // Fase 5: GLBs legados saíram; os modelos procedurais do
        // catálogo (props, prédio, história, olhos) montam direto.
        if (isProceduralGlb(m.sourceId)) {
          this.obj = buildProceduralGlb(m.sourceId, vi, !!m.lod) ?? new THREE.Group();
          if (m.sourceId === 'poste')
            this.obj.rotation.y = vi * Math.PI / 2;
        } else {
          // LOD do mundo (build 32): monta o GLB do assetId, não o
          // completo da fonte.
          this.obj = assetMesh(m.assetId || m.sourceId, vi);
          if (m.sourceId === 'poste')
            this.obj.rotation.y = vi * Math.PI / 2;
          if (m.sourceId === 'guarda-corpo') {
            // só o trecho de guarda-corpo do GLB do píer
            this.obj.traverse((o: any) => {
              if (o.isMesh && o.name === 'deck') o.visible = false;
            });
            this.obj.position.x = -1.92;
            const wrap = new THREE.Group();
            wrap.add(this.obj);
            this.obj = wrap;
          }
          if (m.sourceId === 'pier' && assetLoaded('pier')) {
            const rail = cloneAsset('pier');
            rail.traverse((o: any) => {
              if (o.isMesh && o.name === 'deck') o.visible = false;
            });
            rail.scale.x = -1;
            this.obj.add(rail);
          }
        }
        break;
      }
      case 'car':
        this.obj = createCarModel(vi, { wheels: true });
        break;
      case 'pedestrian': {
        this.afk = createPedestrianProcedural(vi);
        this.obj = this.afk.group;
        // Personagem da história (build 69): mesma escala do mundo.
        if (m.stageScale) this.obj.scale.setScalar(m.stageScale);
        if (m.animations.some(a => a.id === this.animationId))
          this.afk.player.setClip(this.animationId, 0);
        break;
      }
      case 'cat': {
        // Gato dos Telhados (build 94): mesma fábrica/escala
        // da História, animações só as do Procedural.
        this.cat = createCatProcedural({
          initialAnimation: this.animationId as CatAnim,
        });
        this.obj = this.cat.group;
        break;
      }
      case 'food':
        this.obj = createFoodModel(m.sourceId);
        break;
      case 'effect': {
        if (m.sourceId === 'nuvem') {
          const cg = new THREE.DodecahedronGeometry(1.0, 1);
          cg.scale(1.9, 0.55, 1.35);
          this.obj = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, transparent: true, opacity: 0.94 }));
          this.obj.scale.setScalar(3.2); // escala de palco
        }
        else {
          this.obj = new THREE.Group();
          this.poopDrop = createPoopDropMesh();
          this.poopSplash = createPoopSplashMesh();
          this.poopSplash.position.y = 0.02;
          this.obj.add(this.poopDrop, this.poopSplash);
        }
        break;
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
    } else if (m.kind === 'cat') {
      // Patas no chão do palco (a fábrica já nasce com y=0 no
      // chão); jump/startle sobem a partir da base.
      this.radius = Math.max(this.radius, 0.55);
      this.inner.position.set(0, 0, 0);
      this.baseInnerY = 0;
      this.targetY = Math.max(0.22, size.y / 2);
    } else if (m.kind === 'creature') {
      // Pés no chão na pose de repouso; a animação manda no lift
      // (bater asas/planar sobe a partir da base).
      this.radius = Math.max(this.radius, 0.62);
      this.inner.position.set(0, 0, 0);
      this.baseInnerY = 0;
      this.targetY = Math.max(0.30, size.y / 2);
    } else if (m.kind === 'pedestrian') {
      // Modelo AFK já nasce com os pés no chão (offset do
      // pipeline); recentrar pelo bbox quebraria o root motion
      // dos clips (Take Off/Land sobem de verdade).
      this.radius = Math.max(this.radius,
0.95);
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

  private renderLoadingState() {
    const m = this.model;
    (this.el.querySelector('#dbg-info-name') as HTMLElement).textContent = m.name;
    (this.el.querySelector('#dbg-info') as HTMLElement).innerHTML = `
      <div><span>Origem</span><strong>${m.origin}</strong></div>
      <div><span>Estado</span><strong>Carregando GLB…</strong></div>
      <p>${m.note}</p>`;
    const anim = m.animations.find(a => a.id === this.animationId);
    (this.el.querySelector('#dbg-anim-desc') as HTMLElement).textContent =
      anim ? anim.description : '';
    this.renderAnimations();
    this.renderVariants();
    this.renderParts();
    this.syncModelSelection();
  }

  private renderInfo() {
    if (!this.obj) { this.renderLoadingState(); return; }
    const m = this.model;
    const anim = m.animations.find(a => a.id === this.animationId);
    const variant = m.variants.find(v => v.id === this.variantId);
    (this.el.querySelector('#dbg-info-name') as HTMLElement).textContent = m.name;
    const dims = `${fmtM(this.bboxSize.x)} × ${fmtM(this.bboxSize.y)} × ${fmtM(this.bboxSize.z)}`;
    let extra = '';
    const assetId = m.assetId ||
      (m.kind === 'glb' || m.kind === 'car' || m.kind === 'pedestrian'
        ? m.sourceId : '');
    const metrics = assetId ? ASSET_METRICS[assetId] : undefined;
    if (metrics) {
      const kb = (n: number) => (n / 1024).toFixed(0) + ' KB';
      extra = `<div><span>Triângulos do GLB</span><strong>${fmt(metrics.tris)} renderizados · ${metrics.drawCalls} draw call${metrics.drawCalls > 1 ? 's' : ''}</strong></div>` +
        (metrics.uniqueTris !== metrics.tris
          ? `<div><span>No arquivo</span><strong>${fmt(metrics.uniqueTris)} tri únicos · ${metrics.uniquePrimitives} primitivas (malha reutilizada)</strong></div>`
          : '') +
        `<div><span>Arquivo</span><strong>${assetId}.glb · ${kb(metrics.bytes)} · ${metrics.variantGrid ? 'textura pintada 2048×1536 (12 tiles 512²)' : 'atlas 256²'} · 1 material</strong></div>` +
        (metrics.beforeTris
          ? `<div><span>Antes</span><strong>${fmt(metrics.beforeTris)} tri` +
            (metrics.beforeChars
              ? ` · ${fmt(metrics.beforeChars)} caracteres no bundle`
              : ' embutidos') + '</strong></div>'
          : '');
    }
    if (m.kind === 'pedestrian')
      extra += '<div><span>Esqueleto</span><strong>19 ossos próprios · 8 clips autorais</strong></div>';
    if (m.kind === 'cat')
      extra += '<div><span>Articulação</span><strong>cotovelos, joelhos, cauda de 4 segmentos · patas com trava FK no chão</strong></div>';
    if (m.kind === 'creature')
      extra += `<div><span>Esqueleto</span><strong>${CREATURE_BONES[m.sourceId as CreatureId].length} ossos próprios · animação por código</strong></div>`;
    if (m.kind === 'bird') {
      const sp = speciesById(m.sourceId);
      extra += `<div><span>Envergadura</span><strong>${fmtM(sp.wingspan * sp.scale)}</strong></div>` +
        `<div><span>Batida</span><strong>${String(sp.flapHz).replace('.', ',')} Hz · rajada ${sp.burstBeats[0]}–${sp.burstBeats[1]}</strong></div>`;
    }
    (this.el.querySelector('#dbg-info') as HTMLElement).innerHTML = `
      <div><span>Origem</span><strong>${m.origin}</strong></div>
      <div><span>Triângulos no palco</span><strong>${fmt(this.totalTris)} · ${this.drawCalls} draw call${this.drawCalls > 1 ? 's' : ''}</strong></div>
      <div><span>Dimensões L×A×P</span><strong>${dims}</strong></div>
      ${extra}
      <div><span>Variante</span><strong>${variant ? variant.name : '-'}</strong></div>
      <p>${m.note}</p>`;
    (this.el.querySelector('#dbg-anim-desc') as HTMLElement).textContent =
      anim ? anim.description : '';
  }

  // ---------- listas da UI ----------
  // Build 69: grupos por assunto (catálogo já vem ordenado) e
  // busca casando nome/grupo/id sem acento; cabeçalho de grupo
  // sem nenhum modelo visível some junto (lista e select).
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
        h.dataset.group = group;
        list.appendChild(h);
        optgroup = document.createElement('optgroup');
        optgroup.label = group;
        optgroup.dataset.group = group;
        select.appendChild(optgroup);
      }
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dbg-model-btn';
      btn.dataset.model = m.id;
      btn.dataset.search = modelSearchText(m);
      btn.textContent = m.name;
      btn.addEventListener('click', () => this.select(m.id));
      list.appendChild(btn);
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.name;
      opt.dataset.search = modelSearchText(m);
      optgroup!.appendChild(opt);
    }
    select.addEventListener('change', () => this.select(select.value));
    const search = this.el.querySelector('#dbg-search') as HTMLInputElement;
    search.addEventListener('input', () => {
      const q = normalizeSearch(search.value);
      const visibleGroups = new Set(
        DEBUG_MODELS.filter(m => modelMatchesSearch(m, q))
          .map(m => m.group));
      list.querySelectorAll('.dbg-model-btn').forEach(el => {
        const b = el as HTMLElement;
        b.style.display = !q || (b.dataset.search || '').includes(q)
          ? '' : 'none';
      });
      list.querySelectorAll('h4[data-group]').forEach(el => {
        const h = el as HTMLElement;
        h.style.display = visibleGroups.has(h.dataset.group || '')
          ? '' : 'none';
      });
      select.querySelectorAll('option').forEach(el => {
        const o = el as HTMLOptionElement;
        o.hidden = !!q && !(o.dataset.search || '').includes(q);
      });
      select.querySelectorAll('optgroup').forEach(el => {
        const g = el as HTMLOptGroupElement;
        g.hidden = !visibleGroups.has(g.dataset.group || '');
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
    if (this.model.kind === 'pedestrian' && this.afk)
      this.afk.player.setClip(id, 0);
    if (this.model.kind === 'cat' && this.cat)
      this.cat.setAnimation(id as CatAnim);
    this.renderAnimations();
    this.renderInfo();
    this.applyAnimation(1 / 60);
  }
  private selectVariant(id: string) {
    if (this.model.kind === 'bird') {
      // Variante da ave = trocar de espécie sem sair da tela.
      const keepAnim = this.animationId;
      this.select(id === 'dragao' ? 'dragao' : 'ave-' + id);
      if (this.model.animations.some(a => a.id === keepAnim))
        this.selectAnimation(keepAnim);
      return;
    }
    if (!this.model.variants.some(v => v.id === id)) return;
    if (this.model.kind === 'car') {
      this.variantId = id;
      if (this.obj) applyCarColor(this.obj, parseInt(id, 10) || 0);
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
      this.inner.rotation.x = -step.pitch;
        this.groundScroll += step.groundScroll * dt;
        this.water.visible = step.water;
        if (step.feathers) this.spawnFeathers(speciesById(m.sourceId).colors.wing);
        if (step.zzz) this.spawnZzz();
        if (step.ripple) this.spawnRipple();
        this.bird.animate(this.animClock, step.pose, Math.max(dt, 0.0001));
      }
    } else if (m.kind === 'creature' && this.creature) {
      const step = this.creature.animate(this.animClock,
                                         this.animationId, dt);
      this.inner.position.y = this.baseInnerY + step.y;
      this.groundScroll += step.groundSpeed * dt;
    } else if (m.kind === 'cat' && this.cat) {
      this.cat.update(dt);
      const scroll = CAT_GROUND_SCROLL[this.animationId as CatAnim] || 0;
      this.groundScroll += scroll * CAT_SCALE * dt;
    } else if (m.kind === 'pedestrian' && this.afk) {
      this.afk.player.update(dt);
      const dur = this.afk.player.duration || 1;
      this.animT = ((this.afk.player.time % dur) + dur) % dur;
      const groundSpeed: Record<string, number> = {
        Walk: 1.4, Walk_Female: 1.4, Jog: 2.6,
      };
      this.groundScroll += (groundSpeed[this.animationId] || 0) * dt;
    } else if (m.kind === 'car') {
      const speed = this.animationId === 'rodas' ? 7 : 0;
      this.carSpin += speed * dt / WHEEL_R;
      spinCarWheels(this.obj, this.carSpin);
      this.groundScroll += speed * dt;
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
      if (this.model.kind !== 'bird' && this.model.kind !== 'pedestrian' && anim) {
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
