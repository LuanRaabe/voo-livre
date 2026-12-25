// Boot + máquina de telas (menu -> carregando -> voando -> pausa).
// Simulação separada da renderização; aqui só orquestra os módulos.
import { CONFIG } from './config';
import { Loop } from './core/loop';
import { StateMachine } from './core/state';
import { Input } from './core/input';
import { Save } from './core/save';
import { Quality } from './core/quality';
import { generateCity, PATTERNS } from './world/generator';
import { manifestSchemaError, type ChunkData, type CityData, type CityManifest } from './world/cityTypes';
import { Materials } from './world/materials';
import { Archetypes } from './world/archetypes';
import { ChunkBuilder } from './world/chunkBuilder';
import { ChunkStreamer } from './world/chunkStreamer';
import { Collision } from './world/collision';
import { drawMinimap } from './world/minimap';
import { speciesById, Species } from './birds/species';
import type { BirdModel } from './birds/birdModel';
import { createBirdModel } from './birds/birdModel';
import { newFlight, stepFlight, lerpAngle, FlightState } from './birds/flight';
import { stepGround, STAND_HEIGHT } from './birds/ground';
import {
  flareAmountFor, applyLandingFlare, createTakeoffState, startTakeoff, stepTakeoff,
  createStartleState, detectStartleThreat, startleReady, triggerStartle, stepStartle,
  rearmStartle, touchdownSettle, playerPose, stepWalkPhase,
  createFlapGlide, stepFlapGlide,
  createBonkState, triggerBonk, stepBonk,
} from './birds/animation';
import { createIdleState, stepIdle, forceSleep } from './birds/idle';
import { BUILD_LABEL } from './core/version';
import { Bots } from './birds/bots';
import { Hunger } from './gameplay/hunger';
import { FoodSystem, FOOD_LABEL } from './gameplay/food';
import { PoopSystem } from './gameplay/poop';
import { Radar } from './gameplay/radar';
import { Pedestrians } from './gameplay/pedestrians';
import { Cars, CAR_HEIGHT } from './gameplay/cars';
import { resolveCircleBody, resolveAabbBody, resolveBirdBody } from './gameplay/dynamicCollision';
import { FollowCamera } from './camera/followCamera';
import { Sound } from './audio/sound';
import { Menu, MenuSelection } from './ui/menu';
import { ModelViewer } from './debug/modelViewer';
import { DEBUG_MODELS } from './debug/catalog';
import { Hud } from './ui/hud';
import { TouchControls } from './ui/touchControls';
import {
  preloadAssets, assetsError, ASSET_NAMES, assetLoaded,
} from './assets/glbAssets';

const $ = (id: string) => document.getElementById(id)!;
window.addEventListener('error', e => {
  const el = $('error-overlay');
  el.style.display = 'block';
  el.textContent = 'Ops, algo quebrou: ' + (e.message || 'erro desconhecido') + ' — recarrega a página pra tentar de novo.';
});

// ---------- cena base ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8fd3f4');
scene.fog = new THREE.Fog(new THREE.Color('#bfe6f7'), CONFIG.fogNear, CONFIG.fogFar);
// near 0,3 / far 1400 (build 15): 0,1/2400 destruía a precisão
// do z-buffer e as superfícies sobrepostas do modelo flickavam.
const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1400);
camera.position.set(0, 46, -60);
const quality = new Quality(CONFIG.maxPixelRatio);
function resize() {
  renderer.setPixelRatio(quality.pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

// Luz do jogo = luz do debug (build 33, paridade de cor): mesmo
// hemisférico 1,0 e uma fill fria sem sombra levantando o lado
// oposto ao sol (debug usa 0,55; aqui 0,45 pra não achatar a
// cena). Sem a fill, costas de ave/prédio liam azul-marinho
// dessaturado no jogo e coloridas no palco.
const hemi = new THREE.HemisphereLight(0xd8f0ff, 0xa08a68, 1.0); scene.add(hemi);
const SUN_DIR = new THREE.Vector3(0.46, 0.8, 0.38).normalize();
const sun = new THREE.DirectionalLight(0xfff3d6, 2.7);
sun.castShadow = true;
// Shadow camera apertada (build 33): 280 m de vão e faixa de
// profundidade 340–780 (antes 320 m e 120–980). O texel cai de
// 31 pra 27 cm a 1024 e a precisão de profundidade dobra — era
// isso que desenhava as faixas onduladas de shadow acne nas
// fachadas e sujava as janelas no jogo. normalBias de 1,6 m
// (5 texels, sombra deslocada/vazando) pra 0,55 (~2 texels).
sun.shadow.camera.left = -140; sun.shadow.camera.right = 140;
sun.shadow.camera.top = 140; sun.shadow.camera.bottom = -140;
sun.shadow.camera.near = 340; sun.shadow.camera.far = 780;
sun.shadow.bias = -0.00015; sun.shadow.normalBias = 0.55;
scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xbfe0f5, 0.45);
fill.position.set(-55, 38, -45);
scene.add(fill); scene.add(fill.target);

// Céu: dome com gradiente + brilho ao redor do sol (shader simples).
const skyUniforms = {
  uTop: { value: new THREE.Color(0x2f8fd8) },
  uHorizon: { value: new THREE.Color(0xbfe6f7) },
  uSunDir: { value: SUN_DIR.clone() },
  uSunColor: { value: new THREE.Color(0xfff3d6) },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(1900, 24, 14),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon;
      uniform vec3 uSunDir; uniform vec3 uSunColor; varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, -0.08, 1.0);
        vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
        float s = max(dot(normalize(vDir), uSunDir), 0.0);
        float s2 = s * s; float s8 = s2 * s2 * s2 * s2;
        col += uSunColor * (smoothstep(0.9992, 0.99975, s) * 1.5 + s8 * s8 * 0.3 + s2 * s2 * 0.1);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
skyDome.renderOrder = -10; skyDome.frustumCulled = false;
scene.add(skyDome);

// Nuvens low-poly: grupos de esferas achatadas instanciadas, derivando.
const CLOUD_PUFFS = 192;
const cloudInst = (() => {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff, flatShading: true,
    emissive: 0xcfe2ee, transparent: true, opacity: 0.94,
  });
  const inst = new THREE.InstancedMesh(geo, mat, CLOUD_PUFFS);
  const d = new THREE.Object3D(); const col = new THREE.Color();
  let i = 0;
  for (let cIdx = 0; cIdx < CLOUD_PUFFS / 3; cIdx++) {
    const cx = (Math.random() - 0.5) * 2300, cz = (Math.random() - 0.5) * 2300;
    const cy = 155 + Math.random() * 95, base = 20 + Math.random() * 30;
    for (let k = 0; k < 3; k++) {
      d.position.set(cx + (k - 1) * base * 0.85, cy + (k === 1 ? base * 0.22 : 0), cz + (Math.random() - 0.5) * base * 0.5);
      d.scale.set(base * (k === 1 ? 1.15 : 0.8), base * 0.34, base * 0.62);
      d.rotation.y = Math.random() * 3; d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
      inst.setColorAt(i, col.setHSL(0.58, 0.18, 0.94 + Math.random() * 0.05));
      i++;
    }
  }
  inst.frustumCulled = false;
  scene.add(inst);
  return inst;
})();

// Qualidade automática aplicada: pixelRatio, shadow map e nuvens.
function applyQuality(q: { pixelRatio: number; shadowSize: number; cloudScale: number }) {
  renderer.setPixelRatio(q.pixelRatio);
  if (q.shadowSize === 0) { sun.castShadow = false; }
  else {
    sun.castShadow = true;
    if (sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }
  cloudInst.count = Math.max(24, Math.floor(CLOUD_PUFFS * q.cloudScale / 3) * 3);
}

const state = new StateMachine();
const input = new Input();
const save = new Save();
const sound = new Sound();
const mats = new Materials();
const arch = new Archetypes();
const builder = new ChunkBuilder(mats, arch);
const followCam = new FollowCamera(camera);
// Build 30: modelos são GLBs externos — preload no boot; bots só
// nascem com os GLBs prontos (menu aparece antes, sem travar).
let bots: Bots | null = null;
const assetsReady = preloadAssets().then(() => {
  bots = new Bots(10); scene.add(bots.group);
  // Debug pode ter sido selecionado antes do preload: troca o
  // estado "carregando" pelo modelo real (build 31).
  modelViewer.refreshAfterAssets();
  if (assetsError) hud.toast('Algum modelo não carregou — veja o debug', simTime);
});
const food = new FoodSystem(); scene.add(food.group);
const poop = new PoopSystem(); scene.add(poop.group);
const radar = new Radar($('radar'));
applyQuality(quality.settings);

// Sombra falsa (blob) embaixo do jogador
const blobTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10,30,45,.85)'); grad.addColorStop(0.6, 'rgba(10,30,45,.4)');
  grad.addColorStop(1, 'rgba(10,30,45,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7),
  new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.32, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; blob.visible = false; scene.add(blob);

// Nuvenzinha de penas do susto: pool pequeno de lâminas que voam,
// giram e somem (~0,8 s). Só visual, custo desprezível.
const featherGeo = new THREE.PlaneGeometry(0.16, 0.08);
const feathers = Array.from({ length: 14 }, () => {
  const mesh = new THREE.Mesh(featherGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0,
  }));
  mesh.visible = false; scene.add(mesh);
  return { mesh, vx: 0, vy: 0, vz: 0, life: 0, spin: 0 };
});
function spawnFeathers(x: number, y: number, z: number, heading: number, color: number) {
  for (const f of feathers) {
    const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 2.6;
    f.mesh.position.set(x, y + (Math.random() - 0.5) * 0.5, z);
    f.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    f.mesh.material.color.set(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
    f.mesh.material.opacity = 0.95;
    f.mesh.visible = true;
    // Espalha pra trás/lados, contra o rumo do susto.
    f.vx = Math.cos(a) * r - Math.sin(heading) * 2.2;
    f.vz = Math.sin(a) * r - Math.cos(heading) * 2.2;
    f.vy = 0.8 + Math.random() * 1.8;
    f.life = 0.65 + Math.random() * 0.35;
    f.spin = (Math.random() - 0.5) * 14;
  }
}
function updateFeathers(dt: number) {
  for (const f of feathers) {
    if (f.life <= 0) continue;
    f.life -= dt;
    if (f.life <= 0) { f.mesh.visible = false; continue; }
    f.vy -= 3.2 * dt; // pena cai devagar, flutuando
    f.vx *= Math.exp(-2.4 * dt); f.vz *= Math.exp(-2.4 * dt);
    f.mesh.position.x += f.vx * dt;
    f.mesh.position.y += f.vy * dt;
    f.mesh.position.z += f.vz * dt;
    f.mesh.rotation.x += f.spin * dt;
    f.mesh.rotation.z += f.spin * 0.7 * dt;
    f.mesh.material.opacity = Math.min(0.95, f.life * 2.2);
  }
}

// "Zzz" do sono: sprites de letra subindo e desvanecendo.
const zzzTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '900 92px "Trebuchet MS", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = 'rgba(23,48,66,.85)';
  g.strokeText('Z', 64, 68);
  g.fillStyle = '#ffffff'; g.fillText('Z', 64, 68);
  return new THREE.CanvasTexture(c);
})();
const zzzPool = Array.from({ length: 6 }, () => {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: zzzTex, transparent: true, opacity: 0, depthWrite: false,
  }));
  sp.visible = false; scene.add(sp);
  return { sp, life: 0, seed: Math.random() * 6 };
});
function spawnZzz(x: number, y: number, z: number) {
  const item = zzzPool.find(i => i.life <= 0) || zzzPool[0];
  item.life = 2.6;
  item.sp.position.set(x + 0.25, y + 0.55, z);
  item.sp.visible = true;
}
function updateZzz(dt: number, t: number) {
  for (const i of zzzPool) {
    if (i.life <= 0) continue;
    i.life -= dt;
    if (i.life <= 0) { i.sp.visible = false; continue; }
    const p = 1 - i.life / 2.6;
    i.sp.position.y += dt * 0.42;
    i.sp.position.x += Math.sin(t * 2 + i.seed) * dt * 0.12;
    const sc = 0.32 + p * 0.5;
    i.sp.scale.set(sc, sc, 1);
    i.sp.material.opacity = Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.95;
    i.sp.material.rotation = Math.sin(t * 1.6 + i.seed) * 0.18;
  }
}
// Marolinhas/esteira do nado: anéis expandindo atrás da gaivota.
const ripplePool = Array.from({ length: 10 }, () => {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.52, 26),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  mesh.rotation.x = -Math.PI / 2; mesh.visible = false; scene.add(mesh);
  return { mesh, life: 0 };
});
function spawnRipple(x: number, z: number, big = false) {
  const item = ripplePool.find(i => i.life <= 0) || ripplePool[0];
  item.life = big ? 1.8 : 1.25;
  item.mesh.position.set(x, -0.3, z);
  item.mesh.scale.setScalar(big ? 1.5 : 0.8);
  item.mesh.visible = true;
}
function updateRipples(dt: number) {
  for (const i of ripplePool) {
    if (i.life <= 0) continue;
    i.life -= dt;
    if (i.life <= 0) { i.mesh.visible = false; continue; }
    const p = 1 - i.life / 1.8;
    i.mesh.scale.addScalar(dt * 1.15);
    i.mesh.material.opacity = 0.5 * (1 - p);
  }
}

// ---------- cidades: JSON oficial via fetch, gerada em memória ----------
const generatedCache = new Map<string, { manifest: CityManifest; chunks: Map<string, ChunkData> }>();
const manifestCache = new Map<string, CityManifest>();
let fetchFallback = false;
async function fetchManifest(patternId: string): Promise<CityManifest> {
  if (manifestCache.has(patternId)) return manifestCache.get(patternId)!;
  try {
    const res = await fetch(`assets/cities/${patternId}/manifest.json`);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const manifest = await res.json();
    const schemaError = manifestSchemaError(manifest);
    if (schemaError) throw new Error(`cidade ${patternId} recusada: ${schemaError}`);
    manifestCache.set(patternId, manifest);
    return manifest;
  } catch (e) {
    // Se o espaço não servir o JSON aninhado, gera a oficial em memória
    // (mesma seed = mesma cidade) pra nunca travar o jogo.
    console.warn('manifest fetch/schema falhou, regenerando oficial v2 em memória', e);
    fetchFallback = true;
    const { manifest, chunks } = generateCity(patternId, PATTERNS[patternId].officialSeed);
    generatedCache.set(patternId + ':' + manifest.seed,
      { manifest, chunks: new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c])) });
    manifestCache.set(patternId, manifest);
    return manifest;
  }
}
function cityDataFor(sel: MenuSelection, manifest: CityManifest): CityData {
  const gen = generatedCache.get(sel.patternId + ':' + sel.seed);
  if (gen) return { manifest, source: 'gerada', loadChunk: async (cx, cz) => gen.chunks.get(cx + ',' + cz)! };
  return {
    manifest, source: 'json',
    loadChunk: async (cx, cz) => {
      const name = `chunk_${String(cx).padStart(2, '0')}_${String(cz).padStart(2, '0')}.json`;
      try {
        const res = await fetch(`assets/cities/${sel.patternId}/chunks/${name}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.json();
      } catch (e) {
        if (!fetchFallback) { fetchFallback = true; console.warn('chunk fetch falhou, fallback em memória', e); }
        const { manifest: m, chunks } = generateCity(sel.patternId, sel.seed);
        generatedCache.set(sel.patternId + ':' + sel.seed,
          { manifest: m, chunks: new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c])) });
        return chunks.find(c => c.chunk[0] === cx && c.chunk[1] === cz)!;
      }
    },
  };
}

// ---------- estado da partida ----------
let species: Species = speciesById('pombo');
let bird: BirdModel | null = null;
let flight: FlightState = newFlight(0, 40, 0, 0);
let mode: 'flying' | 'landing' | 'landed' | 'falling' = 'flying';
let hunger = new Hunger();
let score = 0, meals = 0, poopHits = 0;
let streamer: ChunkStreamer | null = null;
let collision: Collision | null = null;
let peds: Pedestrians | null = null;
let cars: Cars | null = null;
let envGroup: any = null;
let currentSel: MenuSelection | null = null;
let currentManifest: CityManifest | null = null;
let simTime = 0, flapSoundAt = 0, minimapAt = 0, debugOn = false, fpsCount = 0, fpsTime = 0, fps = 0;
let flappingNow = false;
let envTime = 0;
// Estados de animação (build 5): flare de pouso, decolagem com pulo,
// susto antes da parede e settle do toque. Lógica pura em
// birds/animation.ts; aqui só os valores correntes pra pose/física.
let flare = 0;
const takeoff = createTakeoffState();
let takeoffStep = stepTakeoff(takeoff, 0);
const startle = createStartleState();
let startleStep = stepStartle(startle, 0);
// Build 15: ciclo bater/planar, impacto na parede (bonk) e
// interpolação do render entre passos fixos (anti-judder).
// Build 16: botão manda na asa — flapEnvelope é o visual (ciclo de
// vida sem botão), flapPhysics é o que a física/energia obedecem
// (só botão segurado ou reação forçada).
const flapCycle = createFlapGlide(7);
let flapEnvelope = 1;
let flapPhysics = 0;
const bonk = createBonkState();
let bonkStep = stepBonk(bonk, 0);
let prevFlight: FlightState = { ...flight };
let settleRemaining = 0, settleDuration = 0.42, settleSpeed = 0;
// Build 8: idle/sono, caminhada sincronizada e nado.
const idle = createIdleState();
let idleStep = stepIdle(idle, 0, { active: false, swimming: false, hasInput: false, canSleep: false });
let walkPhase = 0, groundSpeed = 0, prevGroundX = 0, prevGroundZ = 0, swimmingNow = false;
let zzzAt = 0, rippleAt = 0;
// Segurar Espaço/Asa durante o pouso não decola sozinho no toque:
// precisa soltar e apertar de novo (E/botão de pouso são diretos).
let flapTakeoffArmed = true;
const BIRD_RADIUS = 0.34; // corpo do pássaro na escala nova
let dynamicHitAt = 0;

const hud = new Hud(document.body, () => pauseGame(), () => { sound.muted = !sound.muted; return sound.muted; });
const touch = new TouchControls(document.body, input, () => tryPoop(), () => tryLandToggle());
const menu = new Menu(document.body, sel => startGame(sel), patternId => {
  const words = ['brisa', 'maré', 'vento', 'praça', 'telhado', 'farol', 'nuvem', 'asa'];
  const seed = words[Math.floor(Math.random() * words.length)] + '-' + Math.floor(10 + Math.random() * 90);
  const { manifest, chunks } = generateCity(patternId, seed);
  generatedCache.set(patternId + ':' + seed,
    { manifest, chunks: new Map(chunks.map(c => [c.chunk[0] + ',' + c.chunk[1], c])) });
  return manifest;
}, () => openDebug('menu'));
for (const id of Object.keys(PATTERNS)) fetchManifest(id).then(m => menu.setManifest(id, m));

// Menu de debug (build 17): palco de modelos/animações por cima
// do menu ou da pausa, sem tocar no estado da partida. Voltar
// devolve pra tela de onde abriu (menu ou pausa, voo intacto).
let debugReturnTo: 'menu' | 'paused' = 'menu';
const modelViewer = new ModelViewer(document.body, mats, arch, () => closeDebug());
async function openDebug(returnTo: 'menu' | 'paused') {
  if (state.state === 'debug') return;
  await assetsReady;
  debugReturnTo = returnTo;
  menu.setVisible(false);
  $('pause').style.display = 'none';
  state.set('debug');
  modelViewer.open();
  input.clearPressed();
}
function closeDebug() {
  if (state.state !== 'debug') return;
  modelViewer.close();
  if (debugReturnTo === 'menu') {
    state.set('menu');
    menu.setVisible(true);
  } else {
    state.set('paused');
    $('pause').style.display = 'flex';
  }
  input.clearPressed();
}

// Câmera orbital (build 8): arrastar na área livre gira ao redor do
// pássaro; pinça/roda = zoom; toque duplo reseta. Joystick, botões,
// menu e pausa capturam o próprio toque e nunca orbitam.
{
  const pointers = new Map<number, { x: number; y: number }>();
  let lastPinch = 0, downAt = 0, downX = 0, downY = 0, lastTapAt = 0, lastTapX = 0, lastTapY = 0;
  const orbitTarget = (e: PointerEvent) => {
    if (state.state !== 'flying') return false;
    const el = e.target as HTMLElement;
    return !el.closest('button, #joystick, #menu, #pause, #hud-buttons, #minimap, #touch-buttons');
  };
  window.addEventListener('pointerdown', e => {
    if (!orbitTarget(e)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { downAt = performance.now(); downX = e.clientX; downY = e.clientY; }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      followCam.dragging = true;
    }
  });
  window.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev || state.state !== 'flying') return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastPinch > 0 && dist > 0) followCam.zoomBy(lastPinch / dist);
      lastPinch = dist;
    } else if (pointers.size === 1 && (Math.abs(e.clientX - downX) > 4 || Math.abs(e.clientY - downY) > 4)) {
      followCam.dragBy(dx, dy);
    }
  });
  const endPointer = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = 0;
    if (pointers.size === 0) {
      followCam.endDrag(simTime);
      // Toque duplo na área livre: volta pra câmera padrão.
      const quick = performance.now() - downAt < 260 &&
        Math.hypot(e.clientX - downX, e.clientY - downY) < 12;
      if (quick && state.state === 'flying') {
        if (performance.now() - lastTapAt < 380 &&
            Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 44)
          followCam.resetOrbit();
        lastTapAt = performance.now(); lastTapX = e.clientX; lastTapY = e.clientY;
      }
    }
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  window.addEventListener('wheel', e => {
    if (state.state !== 'flying') return;
    const el = e.target as HTMLElement;
    if (el.closest('#menu, #pause')) return;
    followCam.zoomBy(e.deltaY > 0 ? 1.09 : 0.92);
    followCam.endDrag(simTime);
  }, { passive: true });
  renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
}
// Gancho de teste/probe: força sono e lê estado sem esperar 2 min.
(window as any).__vooLivre = {
  sleepNow: () => forceSleep(idle),
  state: () => ({
    mode, swimming: swimmingNow, sleeping: idle.sleeping,
    gesture: idle.gesture, idleTime: idle.idleTime,
    orbitYaw: followCam.orbitYaw, zoom: followCam.zoom,
    x: flight.x, y: flight.y, z: flight.z, heading: flight.heading,
    species: species.id, model: bird?.kind || null, build: BUILD_LABEL,
    flapEnvelope, flapPhysics, flapPhase: flapCycle.phase,
    startle: startleStep.factor, bonk: bonkStep.factor, speed: flight.speed,
    surface: collision ? surfaceWithCars(flight.x, flight.z, flight.y) : null,
  }),
  // Verificação instrumentada (build 32): entrar direto numa
  // cidade e teleportar pra cena de captura/medição, sem dirigir
  // o pássaro na mão. Só leitura de estado + reposicionamento.
  start: (patternId: string, birdId = 'pombo') => startGame({
    birdId, patternId,
    seed: PATTERNS[patternId].officialSeed, generated: false,
  }),
  teleport: (x: number, y: number, z: number, heading = 0) => {
    flight.x = x; flight.y = y; flight.z = z; flight.heading = heading;
    prevFlight = { ...flight };
    followCam.resetOrbit();
    followCam.snap(x, y, z, heading);
    return { x, y, z, heading };
  },
  pause: () => { pauseGame(); return state.state; },
  resume: () => { resumeGame(); return state.state; },
  setQualityTier: (tier: number) => {
    quality.tier = Math.max(0, Math.min(5, tier));
    applyQuality(quality.settings);
    return quality.settings;
  },
  orbit: (yaw: number, pitch = 0, zoom = 1) => {
    followCam.orbitYaw = yaw; followCam.orbitPitch = pitch; followCam.zoom = zoom;
    followCam.endDrag(simTime);
  },
  // Validação instrumentada (build 31): FPS/draw calls/triângulos
  // do último render, qualidade, chunks, assets e NPCs. Só leitura.
  performance: () => {
    let objects = 0, meshes = 0, instancedMeshes = 0, instances = 0;
    const instancesByAsset: Record<string, number> = {};
    scene.traverse((o: any) => {
      objects++;
      if (o.isMesh) meshes++;
      if (o.isInstancedMesh) {
        instancedMeshes++;
        instances += o.count || 0;
        const key = o.name || '(sem nome)';
        instancesByAsset[key] = (instancesByAsset[key] || 0) + (o.count || 0);
      }
    });
    return {
      build: BUILD_LABEL,
      screen: state.state, mode,
      city: currentManifest?.pattern || null,
      seed: currentManifest?.seed || null,
      fps,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      points: renderer.info.render.points,
      lines: renderer.info.render.lines,
      pixelRatio: renderer.getPixelRatio(),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      quality: quality.settings,
      chunksActive: streamer ? streamer.activeCount : 0,
      chunksData: streamer ? streamer.dataMap.size : 0,
      position: { x: flight.x, y: flight.y, z: flight.z },
      heading: flight.heading, speed: flight.speed,
      scene: { objects, meshes, instancedMeshes, instances, instancesByAsset },
      assetsLoaded: ASSET_NAMES.filter(name => assetLoaded(name)),
      assetsError,
      fetchFallback,
    };
  },
  npcs: () => ({
    cars: cars ? cars.snapshot() : [],
    pedestrians: peds ? peds.snapshot() : [],
    bots: bots ? bots.positions() : [],
  }),
  // Menu de debug (build 17): probe abre, troca modelo/animação/
  // vista e lê o estado sem clicar na tela inteira.
  debug: {
    open: (model?: string, animation?: string) => {
      openDebug(state.state === 'paused' || state.state === 'flying' ? 'paused' : 'menu');
      if (model) modelViewer.select(model, animation);
      return modelViewer.state();
    },
    close: () => { closeDebug(); return modelViewer.state(); },
    select: (model: string, animation?: string, variant?: string) =>
      modelViewer.select(model, animation, variant),
    setView: (name: string) => modelViewer.setView(name),
    setPlaying: (p: boolean) => { modelViewer.setPlaying(p); return modelViewer.state(); },
    setSpeed: (s: number) => { modelViewer.setSpeed(s); return modelViewer.state(); },
    stepFrame: () => { modelViewer.stepFrame(); return modelViewer.state(); },
    state: () => modelViewer.state(),
    models: () => DEBUG_MODELS.map(m => ({
      id: m.id, name: m.name, group: m.group, kind: m.kind,
      source: m.sourceId, asset: m.assetId || null, lod: !!m.lod,
      animations: m.animations.map(a => a.id),
      variants: m.variants.map(v => v.id),
    })),
  },
};

// Pausa
const pauseEl = $('pause');
function pauseGame() {
  if (state.state !== 'flying') return;
  state.set('paused');
  $('pause-stats').textContent =
    `${species.name} na ${currentManifest?.name} (seed ${currentManifest?.seed}) · ${score} pts · ${meals} comidas · ${poopHits} cocôs certeiros` +
    ` · modelo ${bird?.kind || '-'} · chunks ${streamer ? streamer.activeCount : 0}/25 · pos ${Math.round(flight.x)},${Math.round(flight.y)},${Math.round(flight.z)} · ${fetchFallback ? 'fallback' : 'JSON'} · ${BUILD_LABEL}${streamer && streamer.lastError ? ' · erro: ' + streamer.lastError : ''}`;
  pauseEl.style.display = 'flex';
}
function resumeGame() { if (state.state === 'paused') { state.set('flying'); pauseEl.style.display = 'none'; } }
$('btn-resume').addEventListener('click', resumeGame);
$('btn-debug-pause').addEventListener('click', () => openDebug('paused'));
$('btn-restart').addEventListener('click', () => { pauseEl.style.display = 'none'; if (currentSel) startGame(currentSel); });
$('btn-menu').addEventListener('click', () => {
  pauseEl.style.display = 'none';
  if (bird) bird.group.visible = false; // nada do voo anterior no menu
  state.set('menu'); menu.setVisible(true);
  hud.setVisible(false); touch.setVisible(false); radar.hide();
  ($('minimap') as HTMLElement).style.display = 'none';
});

function buildEnvironment(manifest: CityManifest) {
  if (envGroup) {
    scene.remove(envGroup);
    envGroup.traverse((o: any) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== mats.water) o.material.dispose(); });
  }
  envGroup = new THREE.Group();
  const fogColor = new THREE.Color(manifest.fog);
  scene.background = fogColor;
  scene.fog = new THREE.Fog(fogColor, CONFIG.fogNear, CONFIG.fogFar);
  sun.color = new THREE.Color(manifest.sun);
  skyUniforms.uHorizon.value.copy(fogColor);
  skyUniforms.uTop.value.set(manifest.sky).offsetHSL(0.02, 0.28, -0.25);
  skyUniforms.uSunColor.value.set(manifest.sun);
  mats.water.uniforms.uSun.value.set(manifest.sun);
  const base = new THREE.Mesh(new THREE.PlaneGeometry(4600, 4600),
    new THREE.MeshLambertMaterial({ color: manifest.pattern === 'orla' ? 0xe6d3a3 : 0x7d9b6a }));
  base.rotation.x = -Math.PI / 2; base.position.y = -0.55; envGroup.add(base);
  if (manifest.pattern === 'orla') {
    // Mar aberto além dos chunks, mesmo shader da água da praia.
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(4600, 2500), mats.water);
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.28, -576 - 1220); envGroup.add(sea);
  }
  // Skyline distante pra fechar o horizonte (silhueta na névoa).
  {
    const count = 110;
    const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    const inst = new THREE.InstancedMesh(geo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }), count);
    const d = new THREE.Object3D(); const col = new THREE.Color();
    let placed = 0, guard = 0;
    while (placed < count && guard++ < 800) {
      const a = Math.random() * Math.PI * 2;
      const x = Math.cos(a), z = Math.sin(a);
      if (manifest.pattern === 'orla' && z < -0.32) continue; // lado do mar fica aberto
      const r = 1000 + Math.random() * 260;
      d.position.set(x * r, 0, z * r);
      d.scale.set(46 + Math.random() * 70, 42 + Math.random() * 105, 46 + Math.random() * 70);
      d.rotation.y = a; d.updateMatrix();
      inst.setMatrixAt(placed, d.matrix);
      inst.setColorAt(placed, col.setHSL(0.58, 0.22, 0.52 + Math.random() * 0.2));
      placed++;
    }
    inst.count = placed;
    envGroup.add(inst);
  }
  scene.add(envGroup);
}

async function startGame(sel: MenuSelection) {
  sound.init();
  state.set('loading');
  $('loading').style.display = 'flex';
  await assetsReady; // GLBs prontos antes de ave/carros/pedestres
  menu.setVisible(false);
  // Dispose caprichado da cidade anterior
  if (streamer) { streamer.disposeAll(); streamer = null; }
  food.clear(); poop.drops.forEach(d => poop.group.remove(d.mesh)); poop.drops = [];
  if (peds) { peds.clear(); scene.remove(peds.group); }
  if (cars) { cars.clear(); scene.remove(cars.group); }
  if (bird) { bird.group.visible = false; scene.remove(bird.group); bird = null; }

  const manifest = sel.generated && generatedCache.has(sel.patternId + ':' + sel.seed)
    ? generatedCache.get(sel.patternId + ':' + sel.seed)!.manifest
    : await fetchManifest(sel.patternId);
  currentSel = sel; currentManifest = manifest;
  species = speciesById(sel.birdId);
  save.data.birdId = sel.birdId;
  save.data.cityKey = sel.patternId + ':' + sel.seed;
  save.progressFor(save.data.cityKey).flights++;

  buildEnvironment(manifest);
  collision = new Collision(manifest);
  streamer = new ChunkStreamer(scene, cityDataFor(sel, manifest), builder);
  streamer.onChange = () => { if (streamer && collision) { collision.rebuild(streamer.dataMap); food.sync(streamer.dataMap); } };
  peds = new Pedestrians(collision); scene.add(peds.group);
  cars = new Cars(collision); scene.add(cars.group);

  bird = createBirdModel(species); scene.add(bird.group);
  const sp = manifest.spawn;
  flight = newFlight(sp.x, sp.y, sp.z, sp.heading);
  flight.speed = species.cruise;
  mode = 'flying'; hunger = new Hunger(); score = 0; meals = 0; poopHits = 0;
  flare = 0; takeoff.phase = 'idle'; takeoff.t = 0;
  startle.active = 0; startle.cooldown = 0; startle.armed = true; startle.lastBoxKey = null;
  bonk.active = 0; bonk.cooldown = 0; bonk.recoilX = 0; bonk.recoilZ = 0;
  flapCycle.phase = 'burst'; flapCycle.t = 0; flapCycle.envelope = 1;
  flapCycle.prevWantFlap = false; flapEnvelope = 1; flapPhysics = 0;
  prevFlight = { ...flight };
  settleRemaining = 0; settleSpeed = 0; flapTakeoffArmed = true;
  idle.idleTime = 0; idle.sleeping = false; idle.sleepBlend = 0; idle.gesture = null;
  walkPhase = 0; groundSpeed = 0; swimmingNow = false;
  prevGroundX = flight.x; prevGroundZ = flight.z;
  followCam.resetOrbit();
  feathers.forEach(f => { f.life = 0; f.mesh.visible = false; });
  followCam.snap(flight.x, flight.y, flight.z, flight.heading);
  blob.visible = true;
  $('loading').style.display = 'none';
  hud.setVisible(true); touch.setVisible(true);
  ($('minimap') as HTMLElement).style.display = 'block';
  state.set('flying');
  hud.toast(`${species.name} na ${manifest.name} — bom voo!`, simTime);
  input.clearPressed();
}

// Superfície de chão incluindo teto de carro: pousado no teto, o
// stepGround enxerga o carro como chão (e sair da borda cai).
function surfaceWithCars(x: number, z: number, refY = Infinity): number {
  let best = collision ? collision.surfaceAt(x, z, refY) : 0;
  if (cars && refY >= CAR_HEIGHT - 0.6)
    for (const b of cars.bodies(simTime))
      if (Math.abs(x - b.x) <= b.halfX + 0.2 && Math.abs(z - b.z) <= b.halfZ + 0.2)
        best = Math.max(best, CAR_HEIGHT);
  return best;
}
const groundSurface = {
  surfaceAt: (x: number, z: number, refY?: number) => surfaceWithCars(x, z, refY),
  // Parapeito barra andando na laje (build 19).
  blockedAt: (x: number, z: number, feet: number) =>
    collision ? collision.blockedAt(x, z, feet) : false,
};

function tryPoop() {
  if (state.state !== 'flying' || mode === 'landed' || poop.cooldown > 0) return;
  const vx = Math.sin(flight.heading) * flight.speed, vz = Math.cos(flight.heading) * flight.speed;
  poop.drop(flight.x, flight.y, flight.z, vx, vz);
  hunger.hunger = Math.max(0, hunger.hunger - 1.2);
  sound.splat();
}
function tryLandToggle() {
  if (state.state !== 'flying' || !collision) return;
  if (takeoff.phase === 'crouch') return; // já agachando pra pular
  if (mode === 'landed') {
    // Decolagem com pulo: agacha ~0,12 s e só então sai do chão
    // (o impulso é aplicado no update, quando justJumped dispara).
    startTakeoff(takeoff, true);
    settleRemaining = 0;
  } else if (mode === 'falling') {
    // Resgate no meio da queda: sem agachar, rajada direta.
    startTakeoff(takeoff, false);
    mode = 'flying';
    flight.speed = Math.max(flight.speed, species.cruise * 0.8);
    flight.pitch = Math.max(flight.pitch, 0.34); flight.vy = 0;
    hunger.energy = Math.max(0, hunger.energy - 6);
    sound.flap();
  } else if (mode === 'landing') {
    mode = 'flying'; hud.toast('Arrependeu-se. Segue o voo!', simTime);
  } else {
    const surf = surfaceWithCars(flight.x, flight.z, flight.y);
    const heightAbove = flight.y - surf;
    // Superfície acima do pássaro (dentro da footprint, abaixo do
    // telhado) não é pouso: é parede.
    if (heightAbove >= -0.6 && heightAbove < 22) { mode = 'landing'; hud.toast('Pousando…', simTime); }
    else hud.toast('Desce mais um pouco pra pousar', simTime);
  }
}

function onPoopHit(points: number, label: string, x: number, y: number, z: number) {
  score += points; poopHits++;
  hud.toast(`+${points} cocô no ${label}!`, simTime);
  sound.ding(); followCam.shake = Math.max(followCam.shake, 0.25);
  if (currentSel) {
    const prog = save.progressFor(save.data.cityKey);
    prog.poopHits++; prog.bestScore = Math.max(prog.bestScore, score);
  }
}

function update(dt: number) {
  if (state.state === 'debug') {
    // No palco de debug o voo não anda: Esc/F2 volta pra tela
    // de onde abriu (menu ou pausa), partida intacta.
    if (input.pressed('Escape') || input.pressed('F2')) closeDebug();
    return;
  }
  simTime += dt;
  if (input.pressed('F2')) {
    if (state.state === 'menu') openDebug('menu');
    else if (state.state === 'paused') openDebug('paused');
    else if (state.state === 'flying') { pauseGame(); openDebug('paused'); }
    return;
  }
  if (input.pressed('Escape') || input.pressed('KeyP')) {
    if (state.state === 'flying') pauseGame(); else if (state.state === 'paused') resumeGame();
  }
  if (input.pressed('KeyM')) sound.muted = !sound.muted;
  if (input.pressed('Backquote') || input.pressed('F9')) debugOn = !debugOn;
  if (state.state !== 'flying' || !collision || !bird) return;
  prevFlight = { ...flight }; // p/ interpolar o render (build 15)
  if (input.pressed('KeyF')) tryPoop();
  if (input.pressed('KeyE')) tryLandToggle();

  const surf = surfaceWithCars(flight.x, flight.z, flight.y);
  settleRemaining = Math.max(0, settleRemaining - dt);
  startleStep = stepStartle(startle, dt);
  bonkStep = stepBonk(bonk, dt);
  rearmStartle(startle, collision.buildingBoxes, flight.x, flight.z); // susto só pra prédio

  // Decolagem: o agachamento roda ainda pousado; no pulo, o impulso
  // vertical entra no passo de voo deste mesmo frame.
  let takeoffVertical = 0, jumpedThisFrame = false;
  if (takeoff.phase === 'crouch') {
    takeoffStep = stepTakeoff(takeoff, dt);
    if (takeoffStep.justJumped) {
      mode = 'flying';
      flight.speed = Math.max(flight.speed, species.cruise * 0.72);
      flight.pitch = 0.38; flight.y += 0.16; flight.vy = 0;
      hunger.energy = Math.max(0, hunger.energy - 6);
      sound.flap();
      takeoffVertical = takeoffStep.verticalVelocity;
      jumpedThisFrame = true;
    }
  }

  if (mode === 'landed' || mode === 'falling') {
    if (!input.flap) flapTakeoffArmed = true;
    if (input.flap && flapTakeoffArmed && takeoff.phase !== 'crouch') tryLandToggle(); // bater asa decola / salva da queda
    if (mode === 'landed' || mode === 'falling') {
      const was = mode;
      if (takeoff.phase === 'crouch') {
        // Agachando: não anda, só vira devagar. Se o chão sumir
        // (borda), vira resgate em queda em vez de pulo do nada.
        mode = stepGround(flight, mode, input.turn * 0.3, 0, groundSurface, dt);
        if (mode === 'falling') { startTakeoff(takeoff, false); mode = 'flying'; sound.flap(); }
      } else {
        // Passinhos de ajuste: sobrou velocidade do toque, ele anda
        // um pouco pra frente freando (sem atravessar parede).
        if (mode === 'landed' && settleRemaining > 0 && settleSpeed > 0.8) {
          const nx = flight.x + Math.sin(flight.heading) * settleSpeed * dt;
          const nz = flight.z + Math.cos(flight.heading) * settleSpeed * dt;
          if (surfaceWithCars(nx, nz, flight.y - STAND_HEIGHT) <= flight.y - STAND_HEIGHT + 0.6 &&
              !groundSurface.blockedAt(nx, nz, flight.y - STAND_HEIGHT)) { flight.x = nx; flight.z = nz; }
          else settleSpeed = 0;
          settleSpeed = Math.max(0, settleSpeed - 16 * dt);
        }
        mode = stepGround(flight, mode, input.turn, input.walk, groundSurface, dt);
        if (was === 'falling' && mode === 'landed') {
          sound.thud();
          settleDuration = 0.36; settleRemaining = settleDuration; settleSpeed = 2.5;
        }
      }
      flight.speed = Math.max(0, flight.speed - 20 * dt);
      flight.pitch *= 0.9; flight.bank *= 0.9;
      flappingNow = false;
      flapEnvelope += (0 - flapEnvelope) * (1 - Math.exp(-6 * dt));
      flapPhysics = 0;
      flare += (0 - flare) * Math.min(1, dt * 6);
      hunger.update(dt, false, species.staminaDrain);
      // Mundo miúdo no chão: copa de árvore empurra na queda;
      // pedestre se assusta e carro freia ao encostar andando.
      if (mode === 'falling') collision.resolve(flight, BIRD_RADIUS);
      if (peds) for (const b of peds.bodies(simTime)) {
        if (resolveCircleBody(flight, b, BIRD_RADIUS, dt).hit) {
          b.scare(flight.x, flight.z); settleSpeed = 0;
        }
      }
      if (cars) for (const b of cars.bodies(simTime)) {
        if (resolveAabbBody(flight, b, BIRD_RADIUS, dt).hit) {
          b.brake(); settleSpeed = 0;
          if (simTime > dynamicHitAt) { sound.thud(); dynamicHitAt = simTime + 0.45; }
        }
      }
    }
  }
  if (mode !== 'landed' && mode !== 'falling') {
    if (takeoff.phase === 'burst' && !jumpedThisFrame) {
      takeoffStep = stepTakeoff(takeoff, dt);
      takeoffVertical = takeoffStep.verticalVelocity;
    } else if (takeoff.phase === 'idle') {
      takeoffStep = stepTakeoff(takeoff, 0);
    }
    if (mode === 'landing' && input.flap && flight.y - surf > 6) mode = 'flying'; // aborta o pouso
    // Flare: blend suave conforme aproxima da superfície (só pousando).
    const heightAbove = flight.y - surf;
    const flareTarget = mode === 'landing' && heightAbove > -1
      ? flareAmountFor(Math.max(0, heightAbove), flight.vy) : 0;
    flare += (flareTarget - flare) * Math.min(1, dt * (flareTarget > flare ? 7 : 5));
    // Susto: parede à frente, de frente e rápido -> recua assustado
    // antes do impacto (cooldown + rearmar só ao se afastar).
    if (mode === 'flying' && takeoff.phase !== 'burst' && startleReady(startle)) {
      const threat = detectStartleThreat(flight, collision.buildingBoxes, mode);
      if (threat) {
        triggerStartle(startle, threat, flight);
        startleStep = stepStartle(startle, 0);
        sound.startle();
        followCam.shake = Math.max(followCam.shake, 0.35);
        spawnFeathers(flight.x, flight.y, flight.z, flight.heading, species.colors.wing);
      }
    }
    const controlScale = Math.min(
      takeoffStep.controlScale, startleStep.controlScale, bonkStep.controlScale);
    // Botão manda na asa (build 16): segurar bate sempre, sem o
    // ciclo interromper; sem apertar, o ciclo bater/planar é só
    // animação de vida (visual), a física plana. Decolagem/flare/
    // susto/bonk forçam rajada visual + física.
    const cycle = stepFlapGlide(flapCycle, species, {
      wantFlap: input.flap,
      climbing: input.pitch > 0.35,
      diving: input.dive || input.pitch < -0.55,
      forced: takeoffStep.burst > 0 || flare > 0.25 ||
        startleStep.factor > 0.05 || bonkStep.factor > 0.05,
      speed: flight.speed, cruise: species.cruise,
      minSpeed: species.minSpeed, energy: hunger.energy,
    }, dt);
    flapEnvelope = cycle.envelope;
    flapPhysics = cycle.physicsEnvelope;
    const fi = {
      turn: input.turn * controlScale,
      pitch: input.pitch * controlScale,
      flap: flapPhysics as boolean | number,
      dive: input.dive && controlScale > 0.8,
    };
    if (takeoffStep.burst > 0) // rajada da decolagem empina
      fi.pitch = Math.max(fi.pitch, 0.62 * takeoffStep.burst);
    if (startleStep.factor > 0) // susto empina e bate asa rápido
      fi.pitch = Math.max(fi.pitch, 0.58 * startleStep.factor);
    if (bonkStep.factor > 0) // bonk: recupera empinando na batida
      fi.pitch = Math.max(fi.pitch, 0.42 * bonkStep.factor);
    if (mode === 'landing') {
      fi.pitch = Math.max(fi.pitch, -0.12);
      // Flare é visual + freio (applyLandingFlare): sustentação
      // cheia impediria o toque; no pouso a física é só o que o
      // jogador pedir segurando o botão, e mesmo assim limitada.
      fi.flap = input.flap ? Math.min(flapPhysics, 0.55) : 0;
    }
    const prevY = flight.y; // altura antes do passo: distingue pouso de parede
    flappingNow = stepFlight(flight, fi, species, dt, hunger.energy);
    if (mode === 'landing') applyLandingFlare(flight, flare, dt);
    if (takeoffVertical > 0) { // impulso do pulo, decaindo na rajada
      flight.y += takeoffVertical * dt;
      flight.speed += Math.max(0, species.cruise - flight.speed) * dt * 1.7;
    }
    if (startle.active > 0) { // recuo pra trás, sem virar o heading
      flight.x += startle.recoilX * dt;
      flight.z += startle.recoilZ * dt;
      flight.speed = Math.max(4.5, flight.speed - 22 * dt * startleStep.factor);
      flight.pitch = Math.max(flight.pitch, 0.5 * startleStep.factor);
    }
    if (bonk.active > 0) { // recuo pra longe da parede, sem teleporte
      flight.x += bonk.recoilX * dt;
      flight.z += bonk.recoilZ * dt;
    }
    hunger.update(dt, flapPhysics, species.staminaDrain); // energia só gasta no botão
    // Som de asa acompanha a batida: uma por ciclo de asa na
    // rajada (frequência da espécie), nada no planeio.
    const rapidFlap = flare > 0.3 || takeoffStep.burst > 0 ||
      startleStep.factor > 0 || bonkStep.factor > 0;
    if ((flapEnvelope > 0.55 || rapidFlap) && simTime > flapSoundAt) {
      sound.flap();
      flapSoundAt = simTime + 1 / (species.flapHz * (rapidFlap ? 2.1 : 1));
    }
    // Chão / telhado / água / poleiro. O contato de pouso é
    // classificado antes da colisão lateral (build 12): descer
    // sobre o telhado pousa; entrar pela lateral abaixo do topo
    // (ou chunk carregando com ele dentro) é parede e empurra pra
    // fora, nunca snap pra cima.
    const speedBeforeHit = flight.speed;
    const { contact, surface: s2, hit: wallHit, hitNormal } =
      collision.resolveFlightSurface(flight, prevY, BIRD_RADIUS);
    if (wallHit) {
      // Bonk (build 15): bateu mesmo assim (sem susto prévio ou
      // pousando) — reação proporcional ao impacto, penas, shake
      // e breve perda de controle. Raspão leve só freia um pouco.
      const vx = Math.sin(flight.heading) * Math.cos(flight.pitch) * speedBeforeHit;
      const vz = Math.cos(flight.heading) * Math.cos(flight.pitch) * speedBeforeHit;
      const impact = hitNormal ? -(vx * hitNormal.nx + vz * hitNormal.nz) : speedBeforeHit * 0.5;
      const strength = hitNormal
        ? triggerBonk(bonk, impact, hitNormal.nx, hitNormal.nz, flight) : 0;
      if (strength > 0) {
        bonkStep = stepBonk(bonk, 0);
        followCam.shake = Math.max(followCam.shake, 0.35 + 0.55 * strength);
        sound.thud(); sound.startle();
        spawnFeathers(flight.x, flight.y, flight.z, flight.heading, species.colors.wing);
        hud.toast('Bonk! Ai…', simTime);
      } else {
        flight.speed *= 0.85;
        if (speedBeforeHit > 15) { followCam.shake = Math.max(followCam.shake, 0.4); sound.thud(); }
      }
    }
    if (contact === 'land') {
      const cell = collision.cellAt(flight.x, flight.z);
      if (cell === 'M' && !species.waterLanding && mode !== 'landing') {
        flight.y = Math.max(flight.y, s2 + 0.45); flight.pitch = 0.45; flight.speed = Math.max(flight.speed, 13);
        sound.splash(); hud.toast('Água não é pra você — bate asa!', simTime);
      } else if (mode === 'landing' || (flight.vy > -8 && flight.speed < 25)) {
        // Toque: squash + passinhos com a velocidade que sobrou,
        // asas dobrando em ~0,3 s (pose landed com fold rápido).
        settleDuration = 0.42; settleRemaining = settleDuration;
        settleSpeed = Math.min(flight.speed, 10);
        if (input.flap) flapTakeoffArmed = false;
        mode = 'landed'; flight.y = s2 + STAND_HEIGHT; flight.pitch = 0; flight.vy = 0;
        score += 5;
        hud.toast(cell === 'M' ? 'Pousou na água. Classe.'
          : s2 > 8 ? 'Pousou no telhado (+5)'
          : s2 > 1.2 ? 'Pousou num poleiro (+5)' : 'Pousou (+5)', simTime);
        sound.chirp();
      } else {
        flight.y = Math.max(flight.y, s2 + 0.45); flight.pitch = 0.5; flight.speed *= 0.55;
        hunger.energy = Math.max(0, hunger.energy - 14);
        followCam.shake = 0.8; sound.thud();
        hud.toast('Ai! Pouso forçado…', simTime);
      }
    }
    // Mundo miúdo dinâmico: teto de carro é pouso; lateral de carro,
    // pedestre e outro pássaro empurram suave (sem teleporte).
    if (mode === 'flying' || mode === 'landing') {
      if (cars) for (const b of cars.bodies(simTime)) {
        const overRoof = Math.abs(flight.x - b.x) <= b.halfX + 0.2 &&
          Math.abs(flight.z - b.z) <= b.halfZ + 0.2;
        if (overRoof && prevY - STAND_HEIGHT >= CAR_HEIGHT - 0.4 &&
            flight.y - STAND_HEIGHT <= CAR_HEIGHT + 0.12 &&
            (mode === 'landing' || (flight.vy > -8 && flight.speed < 25))) {
          settleDuration = 0.42; settleRemaining = settleDuration;
          settleSpeed = Math.min(flight.speed, 6);
          if (input.flap) flapTakeoffArmed = false;
          mode = 'landed'; flight.y = CAR_HEIGHT + STAND_HEIGHT;
          flight.pitch = 0; flight.vy = 0; score += 5;
          hud.toast('Pousou no teto do carro (+5)', simTime);
          sound.chirp();
          break;
        }
        const hit = resolveAabbBody(flight, b, BIRD_RADIUS, dt);
        if (hit.hit) {
          flight.speed *= 0.7; b.brake();
          if (simTime > dynamicHitAt) { sound.thud(); dynamicHitAt = simTime + 0.45; }
        }
      }
      if (mode === 'flying' || mode === 'landing') {
        if (peds) for (const b of peds.bodies(simTime)) {
          const hit = resolveCircleBody(flight, b, BIRD_RADIUS, dt);
          if (hit.hit) {
            flight.speed *= 0.82; b.scare(flight.x, flight.z);
            if (simTime > dynamicHitAt) { sound.thud(); dynamicHitAt = simTime + 0.45; }
          }
        }
        for (const b of bots?.bodies() ?? []) {
          const hit = resolveBirdBody(flight, b, 0.95, dt);
          if (hit.hit) {
            flight.speed *= 0.88;
            b.push(-hit.nx * 1.4, -hit.nz * 1.4);
            if (simTime > dynamicHitAt) { sound.chirp(); dynamicHitAt = simTime + 0.6; }
          }
        }
      }
    }
    // Teto e bordas do mundo: empurra de volta pra cidade
    flight.y = Math.min(flight.y, 230);
    const B = 860;
    if (Math.abs(flight.x) > B || Math.abs(flight.z) > B) {
      flight.x = Math.max(-B, Math.min(B, flight.x));
      flight.z = Math.max(-B, Math.min(B, flight.z));
      const toCenter = Math.atan2(-flight.x, -flight.z);
      let diff = toCenter - flight.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      flight.heading += diff * dt * 0.9;
    }
  }

  // --- Build 8: caminhada sincronizada, nado, idle e sono ---
  swimmingNow = mode === 'landed' && collision.cellAt(flight.x, flight.z) === 'M';
  {
    const dx = flight.x - prevGroundX, dz = flight.z - prevGroundZ;
    prevGroundX = flight.x; prevGroundZ = flight.z;
    const along = dt > 0
      ? (dx * Math.sin(flight.heading) + dz * Math.cos(flight.heading)) / dt : 0;
    const target = mode === 'landed' ? Math.max(-2.2, Math.min(4.2, along)) : 0;
    groundSpeed += (target - groundSpeed) * Math.min(1, dt * 14);
    if (Math.abs(groundSpeed) < 0.04) groundSpeed = 0;
    walkPhase = stepWalkPhase(walkPhase, groundSpeed, dt);
  }
  const hasBirdInput =
    Math.abs(input.turn) > 0.14 || Math.abs(input.walk) > 0.14 ||
    input.flap || input.dive || Math.abs(groundSpeed) > 0.35 ||
    settleRemaining > 0 || takeoff.phase !== 'idle';
  idleStep = stepIdle(idle, dt, {
    active: mode === 'landed',
    swimming: swimmingNow,
    hasInput: hasBirdInput,
    canSleep: hunger.hunger >= 18 && startle.active <= 0,
  });
  if (idleStep.turnRate !== 0 && mode === 'landed')
    flight.heading -= idleStep.turnRate * dt;
  if (idleStep.justWoke) { sound.chirp(); hud.toast('Acordou!', simTime); }
  if (idleStep.sleeping) {
    // Dormindo recupera energia devagar; a fome não zera no sono.
    hunger.energy = Math.min(100, hunger.energy + 4.5 * dt);
    hunger.hunger = Math.max(9, hunger.hunger);
    if (simTime > zzzAt) { spawnZzz(flight.x, flight.y, flight.z); zzzAt = simTime + 1.15; }
  }
  if (swimmingNow && simTime > rippleAt) {
    const moving = Math.abs(groundSpeed) > 0.4;
    spawnRipple(
      flight.x - Math.sin(flight.heading) * 0.55,
      flight.z - Math.cos(flight.heading) * 0.55, moving);
    rippleAt = simTime + (moving ? 0.42 : 1.5);
  }

  // Comer: perto e baixo (ou pousado do lado)
  for (const item of food.items) {
    if (item.eaten) continue;
    const d = Math.hypot(item.x - flight.x, item.z - flight.z);
    if (d < 3.2 && Math.abs(item.y - flight.y) < 3.0) {
      item.eaten = true; item.mesh.visible = false; item.respawnAt = simTime + 75;
      idle.idleTime = 0; idle.gesture = null; idle.sleeping = false;
      const loved = species.diet.includes(item.kind);
      hunger.eat(loved ? 38 : 17);
      score += loved ? 15 : 6; meals++;
      hud.toast(loved ? `+15 ${FOOD_LABEL[item.kind]}! Delícia.` : `+6 ${FOOD_LABEL[item.kind]}… dá pro gasto.`, simTime);
      sound.chirp();
      if (currentSel) {
        const prog = save.progressFor(save.data.cityKey);
        prog.meals++; prog.bestScore = Math.max(prog.bestScore, score);
      }
      break;
    }
  }
  if (hunger.hunger < 18 && Math.random() < dt * 0.25)
    hud.toast('Fome! Segue as setas até uma comida', simTime);

  // Cocô voando e alvos
  const targets = [
    ...(peds ? peds.targets(simTime) : []),
    ...(cars ? cars.targets(simTime) : []),
    ...(bots?.positions() ?? []).map(p => ({ x: p.x, y: p.y, z: p.z, r: 1.6, points: 100, label: 'outro pássaro', onHit: () => {} })),
  ];
  poop.update(dt, simTime, (x, z) => collision!.surfaceAt(x, z), targets,
    (points, label, x, y, z) => {
      const tg = targets.find(t => Math.hypot(t.x - x, t.z - z) < t.r + 1);
      if (tg && (tg as any).onHit) (tg as any).onHit();
      onPoopHit(points, label, x, y, z);
    });
}

function render(dt: number, alpha = 1) {
  fpsCount++; fpsTime += dt;
  if (fpsTime >= 0.5) { fps = Math.round(fpsCount / fpsTime); fpsCount = 0; fpsTime = 0; }
  quality.sample(dt, applyQuality);
  if (state.state === 'debug') {
    // Palco de debug: renderiza só na área livre entre os painéis.
    modelViewer.update(dt);
    const rect = modelViewer.stageRect();
    renderer.setScissorTest(true);
    renderer.setViewport(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    renderer.setScissor(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    renderer.render(modelViewer.scene, modelViewer.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    return;
  }
  envTime += dt;
  mats.setTime(envTime);
  cloudInst.position.x = ((envTime * 2.4 + 1200) % 2400) - 1200;
  skyDome.position.copy(camera.position);

  { // shadow camera acompanha o foco, com snap em texel pra não tremer
    const fx = state.state === 'menu' || state.state === 'loading' ? 0 : flight.x;
    const fz = state.state === 'menu' || state.state === 'loading' ? 0 : flight.z;
    const step = 280 / Math.max(512, sun.shadow.mapSize.x);
    const tx = Math.round(fx / step) * step, tz = Math.round(fz / step) * step;
    sun.target.position.set(tx, 0, tz);
    sun.position.set(tx + SUN_DIR.x * 560, SUN_DIR.y * 560, tz + SUN_DIR.z * 560);
    sun.target.updateMatrixWorld();
  }
  if (state.state === 'menu' || state.state === 'loading') {
    const t = performance.now() / 1000;
    camera.position.set(Math.sin(t * 0.05) * 90, 52, Math.cos(t * 0.05) * 90);
    camera.lookAt(0, 26, 0);
    bots?.update(dt, t, 0, 0, collision ?? undefined);
    renderer.render(scene, camera);
    return;
  }
  if (!bird || !collision || !streamer) { renderer.render(scene, camera); return; }

  streamer.update(flight.x, flight.z, flight.heading);
  food.update(simTime, flight.x, flight.z);
  if (peds) peds.update(dt, simTime, flight.x, flight.z, quality.tier);
  if (cars) cars.update(dt, simTime, flight.x, flight.z,
    { x: flight.x, y: flight.y, z: flight.z, landed: mode === 'landed' },
    peds ? peds.crossingPositions() : []);
  bots?.update(dt, simTime, flight.x, flight.z, collision);

  // Interpolação entre passos fixos (build 15): posição/rumo/
  // pitch/bank contínuos em qualquer taxa de tela. Salto grande
  // (teleporte de chunk/respawn) não interpola.
  const jump = Math.hypot(flight.x - prevFlight.x, flight.y - prevFlight.y,
    flight.z - prevFlight.z);
  const a = jump > 3 ? 1 : alpha;
  const rx = prevFlight.x + (flight.x - prevFlight.x) * a;
  const ry = prevFlight.y + (flight.y - prevFlight.y) * a;
  const rz = prevFlight.z + (flight.z - prevFlight.z) * a;
  const rHeading = lerpAngle(prevFlight.heading, flight.heading, a);
  const rPitch = prevFlight.pitch + (flight.pitch - prevFlight.pitch) * a;
  const rBank = prevFlight.bank + (flight.bank - prevFlight.bank) * a;
  bird.group.position.set(rx, ry, rz);
  bird.group.rotation.set(-rPitch, rHeading, 0, 'YXZ');
  const settle = touchdownSettle(settleRemaining, settleDuration, settleSpeed, simTime);
  bird.animate(simTime, playerPose({
    mode, flapping: flappingNow, flapAmount: flapEnvelope,
    bank: rBank, flare,
    crouch: takeoffStep.crouch, burst: takeoffStep.burst,
    burstProgress: takeoffStep.progress, startle: startleStep.factor,
    bonk: bonkStep.factor,
    squash: settle.squash, legStep: settle.legStep, peck: 0,
    speed: flight.speed, groundSpeed, walkPhase,
    swimming: swimmingNow, idlePose: idleStep.pose,
  }), dt);
  updateFeathers(dt);
  updateZzz(dt, simTime);
  updateRipples(dt);
  const surf = surfaceWithCars(flight.x, flight.z, flight.y);
  blob.position.set(rx, surf + 0.09, rz);
  const hAbove = Math.max(0, flight.y - surf);
  (blob.material as any).opacity = Math.max(0.04, 0.34 - hAbove * 0.005);
  const bs = 1 + hAbove * 0.028; blob.scale.set(bs, bs, 1);

  followCam.update(dt, { x: rx, y: ry, z: rz }, rHeading, rPitch, flight.speed,
    mode === 'landed' || mode === 'falling', {
      now: simTime,
      strongFlap: flapPhysics > 0.7 && flight.speed > species.cruise * 0.9,
      groundAt: (x, z) => collision!.surfaceAt(x, z, flight.y + 6),
    });
  sound.setWind(flight.speed, mode !== 'landed');
  hud.update(hunger.energy, hunger.hunger, score, flight.speed, flight.y - surf, mode === 'landed');
  hud.tickToast(simTime);
  radar.update(food.nearest(flight.x, flight.z, CONFIG.foodRadarRange, 5), camera, flight.x, flight.z);
  if (simTime > minimapAt && currentManifest) {
    minimapAt = simTime + 0.18;
    drawMinimap($('minimap') as HTMLCanvasElement, currentManifest, flight);
  }
  hud.debug(debugOn
    ? `${BUILD_LABEL} · fps ${fps} · draw calls ${renderer.info.render.calls} · triângulos ${renderer.info.render.triangles.toLocaleString('pt-BR')}\nqualidade tier ${quality.tier} · pixelRatio ${renderer.getPixelRatio().toFixed(2)} · chunks ativos ${streamer.activeCount}/25 · dados ${streamer.dataMap.size}\ncidade ${currentManifest?.pattern} seed ${currentManifest?.seed} (${fetchFallback ? 'fallback memória' : 'JSON'}) · carros ${cars ? cars.snapshot().length : 0} · pedestres ${peds ? peds.snapshot().length : 0}\npos ${Math.round(flight.x)}, ${Math.round(flight.y)}, ${Math.round(flight.z)} · ${mode}${swimmingNow ? ' nadando' : ''} · idle ${idle.gesture ?? '-'} ${Math.round(idle.idleTime)}s${idle.sleeping ? ' dormindo' : ''} · cam yaw ${followCam.orbitYaw.toFixed(2)} zoom ${followCam.zoom.toFixed(2)}`
    : null);
  renderer.render(scene, camera);
}

// Atalho de inspeção: ?debug (ou #debug) abre o palco direto,
// ?debug&model=carro&anim=rodas já entra no modelo/animação.
// ?cena=orla|centro&x=&y=&z=&heading= entra voando na cidade e
// teleporta pra cena de captura (build 33: conferir cor do mundo
// sem dirigir o pássaro na mão); &pausa=1 congela a simulação
// (o streaming de chunks continua no render).
{
  const params = new URLSearchParams(location.search);
  if (params.has('cena')) {
    const patternId = params.get('cena') === 'centro' ? 'centro' : 'orla';
    startGame({
      birdId: params.get('ave') || 'pombo', patternId,
      seed: PATTERNS[patternId].officialSeed, generated: false,
    }).then(() => {
      const num = (k: string, dflt: number) => {
        const v = parseFloat(params.get(k) || '');
        return Number.isFinite(v) ? v : dflt;
      };
      flight.x = num('x', flight.x); flight.y = num('y', flight.y);
      flight.z = num('z', flight.z);
      flight.heading = num('heading', flight.heading);
      prevFlight = { ...flight };
      followCam.resetOrbit();
      followCam.snap(flight.x, flight.y, flight.z, flight.heading);
      if (params.has('pausa')) pauseGame();
    });
  }
  if (params.has('debug') || location.hash === '#debug') {
    openDebug('menu');
    const model = params.get('model');
    if (model) modelViewer.select(model, params.get('anim') || undefined,
      params.get('variant') || undefined);
    const view = params.get('view');
    if (view) modelViewer.setView(view);
  }
}

new Loop(CONFIG.fixedStep, update, render).start();
