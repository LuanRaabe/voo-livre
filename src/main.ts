// Boot + máquina de telas (menu -> carregando -> voando -> pausa).
// Simulação separada da renderização; aqui só orquestra os módulos.
import { createGameRuntime } from './gameplay/gameRuntime';
import { registerGameProbe } from './debug/registerGameProbe';
import { CONFIG, setCityCells } from './config';
import { Loop } from './core/loop';
import { StateMachine } from './core/state';
import { Input } from './core/input';
import { GamepadInput, padActive } from './core/gamepad';
import { Save, exportSaveJson, saveBestScore } from './core/save';
import { buildFlightSummary } from './core/flightSummary';
import { Quality } from './core/quality';
import { ALL_PATTERNS, PATTERNS } from './world/generator';
import { MODE_INFO, STORY_MAP, type GameMode } from './core/modes';
import { StoryMarkers, nearestStoryMarker } from './gameplay/storyMarkers';
import {
  STORY_POINTS, STORY_CARDS, STORY_SPEECH, defaultStoryProgress,
  isStoryStage, storyObjective, storyOnLanded, storySaturation,
  type StoryStage,
} from './gameplay/story';
import { Partner } from './gameplay/partner';
import { StoryAssets, correioBoxes, farolBoxes, CORREIO, FAROL } from './gameplay/storyAssets';
import { StoryCard } from './ui/storyCard';
import { SpeechBubble } from './ui/speechBubble';
import { createFoodModel } from './gameplay/food';
import type { CityManifest } from './world/cityTypes';
import { Materials } from './world/materials';
import { ChunkBuilder } from './world/chunkBuilder';
import { ChunkStreamer } from './world/chunkStreamer';
import { Collision } from './world/collision';
import {
  drawPlayerMinimap, drawMinimapPin, pinDistance, pinRelativeBearing,
  nextMapPinIndex, type MapPin,
} from './world/minimap';
import {
  defaultMapFilters, formatMapDistance, poiFilterId, visibleMarkers,
  type MapFilters, type MapMarker,
} from './world/mapFilters';
import { MapView } from './ui/mapView';
import { speciesById, Species } from './birds/species';
import type { BirdModel } from './birds/birdModel';
import { createBirdModel } from './birds/birdModel';
import { newFlight, stepFlight, stepHover, lerpAngle, FlightState } from './birds/flight';
import { stepGround, STAND_HEIGHT } from './birds/ground';
import {
  flareAmountFor, applyLandingFlare, createTakeoffState, startTakeoff, stepTakeoff,
  createStartleState, detectStartleThreat, startleReady, triggerStartle, stepStartle,
  rearmStartle, touchdownSettle, playerPose, stepWalkPhase,
  createFlapGlide, stepFlapGlide,
  createBonkState, triggerBonk, stepBonk,
} from './birds/animation';
import { createIdleState, stepIdle, forceSleep, triggerGesture } from './birds/idle';
import { BUILD_LABEL } from './core/version';
import { fetchManifest, cityDataFor, isFetchFallback, ensureGeneratedCityAsync, parseCityKey } from './world/cityLoader';
import { createLightingAndSky, createHeroEnvironment, CloudLayer, WorldEnvironment, applyQualitySettings } from './world/environment';
import { FarCity } from './world/farCity';
import { BirdEffects } from './gameplay/effects';
import { setupOrbitControls } from './camera/orbitControls';

import { Bots } from './birds/bots';
import { Hunger } from './gameplay/hunger';
import { FoodSystem, FOOD_COLOR, FOOD_LABEL } from './gameplay/food';
import { PoopSystem } from './gameplay/poop';
import { createComboState, registerPoopHit, comboLabel } from './gameplay/combo';
import { Radar } from './gameplay/radar';
import { Pedestrians } from './gameplay/pedestrians';
import { Cars } from './gameplay/cars';
import { StreetPropsManager } from './world/streetProps';
import { ThermalSystem } from './world/thermals';
import { DayNightCycle, type TimeOfDayMode } from './world/dayNight';
import { setDistrictBuildingsNightFactor, updateDistrictBuildingsSmoke } from './world/districtBuildings';
import { WeatherSystem, type WeatherMode } from './world/weather';
import { DogSystem } from './gameplay/dogModel';
import { FreeMissionTracker } from './gameplay/freeMissions';
import { AchievementTracker, type AchievementId } from './gameplay/achievements';
import { EventBus } from './core/eventBus';
import { SessionState } from './core/sessionState';
import { CarRideController } from './gameplay/carRide';
import { MissionCoordinator } from './gameplay/missionCoordinator';
import { resolveCircleBody, resolveObbBody, resolveBirdBody } from './gameplay/dynamicCollision';
import { isPointInsideOBB } from './gameplay/obb2d';
import { FollowCamera } from './camera/followCamera';
import { Sound } from './audio/sound';
import { Menu, MenuSelection } from './ui/menu';
import type { ModelViewer } from './debug/modelViewer';
import { DEBUG_MODELS } from './debug/catalog';
import { Hud } from './ui/hud';
import { controlHint, actionLabel, controlsModalHtml, controlsDeviceLabel } from './ui/controlHints';
import { Tutorial } from './ui/tutorial';
import { BirdPreview } from './ui/birdPreview';
import { wireFullscreenButtons } from './ui/fullscreen';
import { registerServiceWorker } from './ui/pwa';
import { canPeckCell, rollWorm, peckPoseAmount, PECK_DURATION, PECK_COOLDOWN, WORM_SCORE, WORM_HUNGER } from './gameplay/peck';
import { TouchControls, TouchActionId } from './ui/touchControls';
import { loadControlPrefs, saveControlPrefs, CONTROL_PRESETS, type ControlPrefs } from './ui/controlPresets';
import {
  preloadAssets, assetsError, ASSET_NAMES, assetLoaded, setWindTime,
  instancedAssetMesh, finishInstanced,
} from './assets/glbAssets';

let gameRuntime!: ReturnType<typeof createGameRuntime>;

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
// Environment leve pros heróis PBR (build 65), intensidade baixa
// pra não lavar a paleta fofa.
try {
  scene.environment = createHeroEnvironment(renderer);
  scene.environmentIntensity = 0.3;
} catch (err) { console.warn('environment falhou', err); }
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

// Qualidade automática aplicada: pixelRatio, shadow map e nuvens.
const state = new StateMachine();
const input = new Input();
const save = new Save();
const sound = new Sound();
const mats = new Materials();
const builder = new ChunkBuilder(mats);
const followCam = new FollowCamera(camera);
// Build 30: modelos são GLBs externos — preload no boot; bots só
// nascem com os GLBs prontos (menu aparece antes, sem travar).
let bots: Bots | null = null;
const { hemi, sun, SUN_DIR, skyUniforms, skyDome } = createLightingAndSky(scene);
const clouds = new CloudLayer(scene);
const worldEnv = new WorldEnvironment({ scene, mats, skyUniforms, sun });
const farCity = new FarCity(scene);
const effects = new BirdEffects(scene);
// Build 59: marcadores dos lugares reservados da História
// (ninho/parceiro/missões), só no mapa fixo.
const storyMarkers = new StoryMarkers(scene);
let storyMarkerToastAt = 0;
let storyMarkerToastName = '';
// Build 67: história jogável — parceiro, cartão/objetivo e o
// milho na janela do neto depois da primeira entrega.
const partner = new Partner(scene);
const storyAssets = new StoryAssets(scene);
const storyCard = new StoryCard(document.body);
const speechBubble = new SpeechBubble(document.body);
let storyProgress = defaultStoryProgress();
let storyMilho: any = null;
const isStory = () => currentSel?.mode === 'historia';
function applyStorySaturation() {
  const el = renderer.domElement as HTMLElement;
  el.style.transition = 'filter 2.5s ease';
  el.style.filter = isStory()
    ? `saturate(${storySaturation(storyProgress.colorLevel).toFixed(2)})` : '';
}
function refreshStoryObjective() {
  if (!isStory() || !collision) { storyCard.hideObjective(); return; }
  const stage = isStoryStage(storyProgress.stage) ? storyProgress.stage : 'acorda';
  const obj = storyObjective(stage);
  storyMarkers.setTarget(obj ? obj.point : null,
    (x, z) => collision!.surfaceAt(x, z));
  if (!obj) { storyCard.hideObjective(); return; }
  const d = Math.hypot(obj.point.x - flight.x, obj.point.z - flight.z);
  storyCard.setObjective(obj.text, d, stage === 'entregar-carta');
}
function spawnStoryMilho() {
  if (storyMilho || !collision) return;
  const pt = STORY_POINTS.neto;
  const y = collision.surfaceAt(pt.x, pt.z);
  storyMilho = new THREE.Group();
  storyMilho.name = 'milho-na-janela';
  const foodModel = createFoodModel('fruta');
  foodModel.position.set(pt.x, y + 1.2, pt.z);
  storyMilho.add(foodModel);
  // Bandeirinhas coloridas na janela: a mudança visível da entrega.
  const colors = [0xe63946, 0xffd23f, 0x2a9d8f, 0xff8fab, 0x4cc9f0];
  for (let i = 0; i < 9; i++) {
    const flag = new THREE.Mesh(
      new THREE.ConeGeometry(0.55, 1.1, 3),
      new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide }));
    flag.position.set(pt.x - 6 + i * 1.5, y + 4.6 - Math.sin(i / 8 * Math.PI) * 0.7, pt.z);
    flag.rotation.x = Math.PI;
    storyMilho.add(flag);
  }
  scene.add(storyMilho);
}
function clearStoryMilho() {
  if (!storyMilho) return;
  scene.remove(storyMilho);
  storyMilho = null;
}

const assetsReady = preloadAssets((done, total) => {
  const el = document.getElementById('assets-progress');
  if (el) el.textContent = done < total
    ? `Carregando modelos… ${done}/${total}` : '';
}).then(() => {
  bots = new Bots(10); scene.add(bots.group);
  clouds.build();
  // Debug pode ter sido selecionado antes do preload: troca o
  // estado "carregando" pelo modelo real (build 31).
  modelViewer?.refreshAfterAssets();
  menu.refreshBirdCards(); // ave 3D dos cartões entra quando o GLB chega
  if (assetsError) hud.toast('Algum modelo não carregou — veja o debug', simTime);
});
const food = new FoodSystem(); scene.add(food.group);
const poop = new PoopSystem(); scene.add(poop.group);
const radar = new Radar($('radar'));
function applyQuality(q: { pixelRatio: number; shadowSize: number; cloudScale: number }) {
  applyQualitySettings(renderer, sun, clouds, q);
}
applyQuality(quality.settings);
// Preferências manuais de qualidade (#21), persistidas no navegador.
type QualityMode = 'auto' | 'alta' | 'media' | 'baixa';
type ViewDistMode = 'curta' | 'padrao' | 'longa';
type TrafficMode = 'normal' | 'baixo' | 'desligado';
interface QualityPrefs { mode: QualityMode; viewDistance: ViewDistMode; traffic: TrafficMode; }
const QUALITY_PREFS_KEY = 'voo-livre:quality-prefs';
function loadQualityPrefs(): QualityPrefs {
  try {
    const raw = localStorage.getItem(QUALITY_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        mode: ['auto', 'alta', 'media', 'baixa'].includes(p.mode) ? p.mode : 'auto',
        viewDistance: ['curta', 'padrao', 'longa'].includes(p.viewDistance) ? p.viewDistance : 'padrao',
        traffic: ['normal', 'baixo', 'desligado'].includes(p.traffic) ? p.traffic : 'normal',
      };
    }
  } catch { /* ignore */ }
  return { mode: 'auto', viewDistance: 'padrao', traffic: 'normal' };
}
const qualityPrefs: QualityPrefs = loadQualityPrefs();
function saveQualityPrefs() {
  try { localStorage.setItem(QUALITY_PREFS_KEY, JSON.stringify(qualityPrefs)); } catch { /* ignore */ }
}
const BASE_CAM_FAR = camera.far;
function applyQualityPrefs() {
  if (qualityPrefs.mode === 'alta') { quality.tier = 0; applyQuality(quality.settings); }
  else if (qualityPrefs.mode === 'media') { quality.tier = 1; applyQuality(quality.settings); }
  else if (qualityPrefs.mode === 'baixa') { quality.tier = 4; applyQuality(quality.settings); }
  const mult = qualityPrefs.viewDistance === 'curta' ? 0.65 : qualityPrefs.viewDistance === 'longa' ? 1.35 : 1;
  camera.far = BASE_CAM_FAR * mult;
  camera.updateProjectionMatrix();
  if (scene.fog && 'far' in scene.fog) (scene.fog as any).far = BASE_CAM_FAR * mult * 0.92;
  if (cars) cars.group.visible = qualityPrefs.traffic !== 'desligado';
  if (peds) peds.group.visible = qualityPrefs.traffic !== 'desligado';
}
applyQualityPrefs();


// ---------- estado da partida ----------
let species: Species = speciesById('pombo');
let bird: BirdModel | null = null;
let flight: FlightState = newFlight(0, 40, 0, 0);
let mode: 'flying' | 'landing' | 'landed' | 'falling' = 'flying';
let hovering = false;
let landingApproach = false;
let landedOnPerch = false;
let honkAt = 6;
let batHanging = false;
const isCat = () => species.id === 'gato';
const catClimb = { active: false, nx: 0, nz: 1, roofY: 0, yaw: 0, wallX: 0, wallZ: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0, idleT: 0, sliding: false };
const catTrans = {
  active: false, kind: 'mount' as 'mount' | 'mantle', t: 0, dur: 0.2,
  p0: new THREE.Vector3(), p1: new THREE.Vector3(), p2: new THREE.Vector3(),
  q0: new THREE.Quaternion(), q1: new THREE.Quaternion(),
};
const catWallQuat = (nx: number, nz: number) => new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(-nz, 0, nx), new THREE.Vector3(nx, 0, nz), new THREE.Vector3(0, 1, 0))
);
const catYawQuat = (yaw: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
const catEaseOut = (t: number) => 1 - Math.pow(1 - t, 3);
let hunger = new Hunger();
let meals = 0, poopHits = 0;
let combo = createComboState();
let streamer: ChunkStreamer | null = null;
let collision: Collision | null = null;
let peds: Pedestrians | null = null;
let cars: Cars | null = null;
let streetProps: StreetPropsManager | null = null;
let thermals: ThermalSystem | null = null;
const session = new SessionState();
const dayNight = new DayNightCycle();
const weather = new WeatherSystem();
scene.add(weather.group);
let dogs: DogSystem | null = null;
const gameEvents = new EventBus();
const missions = new MissionCoordinator(gameEvents);
gameEvents.on('delivery:picked', () => {
  sound.ding();
  hud.toast('Carta pega! Leve até o ponto B verde (+50)', simTime);
});
gameEvents.on('delivery:completed', ({ points }) => {
  session.score += points;
  sound.ding();
  hud.toast(`Carta entregue! (+${points}) Nova rota marcada!`, simTime);
  grantAchievement('first_delivery');
});
gameEvents.on('collectible:picked', ({ total, points }) => {
  session.score += points;
  sound.ding();
  hud.toast(`Pena rara coletada! (+${points} · ${total} no total)`, simTime);
  if (total >= 3) grantAchievement('macaw_friend');
  if (total >= 5) grantAchievement('collector_5');
});
gameEvents.on('nest:rested', () => {
  hunger.energy = 100;
  hunger.hunger = Math.min(100, hunger.hunger + 20);
  sound.ding();
  hud.toast('De volta ao ninho! Energia cheia (100%)', simTime);
  grantAchievement('nest_home');
});
gameEvents.on('race:ring', ({ ringIdx, totalRings, placement }) => {
  sound.ding();
  hud.toast(`Anel ${ringIdx}/${totalRings} · ${placement}º lugar`, simTime);
});
gameEvents.on('race:finished', ({ placement, points }) => {
  session.score += points;
  sound.ding();
  hud.toast(`Corrida concluída! ${placement}º lugar (+${points})`, simTime);
  if (placement === 1) grantAchievement('race_win');
});
gameEvents.on('car:landed', ({ points }) => {
  session.score += points;
  hud.toast(`Carona no teto do carro! (+${points})`, simTime);
  sound.chirp();
  saveCurrentBest();
});
gameEvents.on('thermal:entered', () => {
  hud.toast('Térmica! Subindo com o ar quente', simTime);
  reportFreeMission('thermal');
  grantAchievement('thermal_rider');
});
const carRide = new CarRideController();
const achievements = new AchievementTracker();
function grantAchievement(id: AchievementId) {
  const def = achievements.unlock(id);
  if (def) {
    session.score += def.bonus;
    sound.ding();
    hud.toast(`Conquista: ${def.title} (+${def.bonus})`, simTime);
  }
}
const freeMissions = new FreeMissionTracker();
let timeOfDay: TimeOfDayMode = 'auto';
let weatherMode: WeatherMode = 'limpo';
function reportFreeMission(event: 'flyDist' | 'perch' | 'thermal' | 'bath' | 'photo' | 'land', amount = 1) {
  const res = freeMissions.record(event, amount);
  if (res) {
    session.score += res.completed.reward;
    sound.ding();
    hud.toast(`Missão concluída (+${res.completed.reward})! Próxima: ${res.next.label}`, simTime);
  }
}
let currentSel: MenuSelection | null = null;
let currentManifest: CityManifest | null = null;
let simTime = 0, flapSoundAt = 0, stepSoundAt = 0, scratchSoundAt = 0, sleepSoundAt = 0, swimSoundAt = 0, debugOn = false, fpsCount = 0, fpsTime = 0, fps = 0;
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
// Build 89: envelope visual do mergulho (asas fechadas) e do cocô
// (rabinho levantando no F), suavizados na simulação.
let diveAmount = 0;
let poopAnimT = -1; // >=0: segundos desde o cocô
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
// Raio do corpo por espécie (build 56: dragão maior, galinha menor).
const birdRadius = () => species.bodyRadius;
let dynamicHitAt = 0;
// Build 49: cena de entrada + tutorial só na primeira entrada da
// sessão; ciscar com timer/cooldown próprios.
let hasFlownOnce = false;
const intro = { active: false, t: 0, dur: 3.4 };
let peckT = -1; // >=0: ciscando (segundos decorridos)
let peckCooldown = 0;
let mapReturnTo: 'flying' | 'paused' = 'flying';

// Build 80 (PR #35): alfinetes do mapa completo, da sessão;
// activePin é o escolhido pro HUD e o minimapa.
let mapPins: MapPin[] = [];
function clearMapPins() {
  mapPins = []; session.activePin = -1;
  mapView.setPins(mapPins, session.activePin); hud.setPin(null);
}
function selectMapPin(index: number) {
  if (index < 0 || index >= mapPins.length) return;
  session.activePin = index;
  mapView.setPins(mapPins, session.activePin);
}
function cycleMapPin() {
  if (mapPins.length < 2) return;
  selectMapPin(nextMapPinIndex(session.activePin, mapPins.length));
}
const hud = new Hud(document.body, () => pauseGame(), cycleMapPin);
// Mapa completo (build 45): clique no minimapa abre, centrado no pássaro.
// Build 73: filtros por categoria — o estado vive aqui e alimenta o
// mapa completo e o minimapa; a missão atual aparece no minimapa
// mesmo com o filtro de missões desligado.
let mapFilters: MapFilters = defaultMapFilters();
const mapView = new MapView(() => closeMap(), (pins, active) => {
  mapPins = pins.map(p => ({ ...p })); session.activePin = active;
});
const minimapEl = $('minimap') as HTMLCanvasElement;
minimapEl.addEventListener('click', () => openMap());
// Marcadores do mapa/minimapa a partir do estado vivo do jogo:
// POIs do manifest por categoria, objetivo atual da história,
// correio, parceiro ao vivo e comida perto (só no Livre —
// História não tem fome). `foodCount` menor no minimapa pra não
// poluir o círculo; no mapa completo cabem mais.
function buildMapMarkers(foodCount: number): MapMarker[] {
  if (!currentManifest) return [];
  const markers: MapMarker[] = currentManifest.pois.map(poi => ({
    x: poi.x, z: poi.z, category: poiFilterId(poi.kind),
    name: poi.name.replace(/\s*\(reservado\)\s*$/, ''),
  }));
  if (isStory()) {
    const stage = isStoryStage(storyProgress.stage) ? storyProgress.stage : 'acorda';
    const obj = storyObjective(stage);
    if (obj) markers.push({
      x: obj.point.x, z: obj.point.z, category: 'mission',
      name: obj.point.name, current: true,
    });
    markers.push({
      x: STORY_POINTS.correio.x, z: STORY_POINTS.correio.z,
      category: 'places', name: STORY_POINTS.correio.name,
    });
    if (partner.visible) markers.push({
      x: partner.x, z: partner.z, category: 'partner', name: 'Parceiro',
    });
  } else {
    for (const f of food.nearest(flight.x, flight.z, CONFIG.foodRadarRange, foodCount)) {
      markers.push({
        x: f.x, z: f.z, category: 'food', name: FOOD_LABEL[f.kind] || f.kind,
        color: '#' + FOOD_COLOR[f.kind].toString(16).padStart(6, '0'),
      });
    }
  }
  return markers;
}
function openMap() {
  if ((state.state !== 'flying' && state.state !== 'paused') || !currentManifest) return;
  mapReturnTo = state.state === 'paused' ? 'paused' : 'flying';
  state.set('paused'); // mapa aberto pausa o voo; painel de pausa fica escondido
  $('pause').style.display = 'none';
  mapView.open(currentManifest,
    { x: flight.x, z: flight.z, heading: flight.heading },
    {
      mode: currentSel?.mode ?? 'livre',
      markers: buildMapMarkers(40),
      filters: mapFilters,
      onFilters: f => { mapFilters = f; },
    });
  mapView.setPins(mapPins, session.activePin);
  input.clearPressed();
}
function closeMap() {
  if (!mapView.isOpen) return;
  mapView.close();
  // Veio da pausa (botão Minimapa): volta pra pausa, não pro voo.
  if (mapReturnTo === 'paused' && state.state === 'paused')
    $('pause').style.display = 'flex';
  else if (state.state === 'paused') resumeGame();
  input.clearPressed();
}
const triggerManualAction = (id: TouchActionId) => {
  if (id === 'poop') { gameRuntime.tryPoop(); return; }
  if (id === 'sleep') {
    if (idle.sleeping) { idle.sleeping = false; hud.toast('Acordou!', simTime); }
    else { forceSleep(idle); }
    return;
  }
  if (id === 'sing') sound.voice(species.id);
      if (id === 'bath') { sound.playAction(species.id, 'shake'); effects.spawnRipple(flight.x, flight.z, true); hunger.energy = Math.min(100, hunger.energy + 6); hud.toast('Banho refrescante!', simTime); reportFreeMission('bath'); grantAchievement('bath_time'); }
  if (id === 'peck') { gameRuntime.tryPeck(); if (peckT < 0) triggerGesture(idle, 'peck', 2.0); return; }
  triggerGesture(idle, id, 2.8);
};
const touch = new TouchControls(document.body, input, () => gameRuntime.tryPoop(), () => gameRuntime.tryLandToggle(), () => gameRuntime.tryPeck(), triggerManualAction);
const controlPrefs: ControlPrefs = loadControlPrefs();
touch.applyPreset(controlPrefs.preset);
// Controle (build 48): conectou, os botões da tela somem;
// desconectou, voltam. Poll a cada passo da simulação (update).
const gamepad = new GamepadInput(connected => {
  touch.setGamepadConnected(connected);
  if (connected) input.device = 'gamepad';
  if (state.state === 'flying')
    hud.toast(connected ? 'Controle conectado' : 'Controle desconectado', simTime);
});
let padCamDragging = false;
// Cidade salva (build 52): restaura o padrão e a seed do save, e
// regenera a cidade gerada quando a seed não é a oficial.
const savedCity = parseCityKey(save.data.livre.cityKey);
const menu = new Menu(document.body, sel => gameRuntime.startGame(sel), patternId => {
  const words = ['brisa', 'maré', 'vento', 'praça', 'telhado', 'farol', 'nuvem', 'asa'];
  const seed = words[Math.floor(Math.random() * words.length)] + '-' + Math.floor(10 + Math.random() * 90);
  return ensureGeneratedCityAsync(patternId, seed).then(manifest => {
    if (!manifest) throw new Error(`padrão de cidade inválido: ${patternId}`);
    return manifest;
  });
}, () => openDebug('menu'), {
  mode: save.data.mode,
  birdId: save.data.livre.birdId, patternId: savedCity?.patternId ?? 'orla', seed: savedCity?.seed,
  storyBirdId: save.data.historia.birdId,
}, () => downloadSave(), raw => {
  // Importar save: mesma leitura tolerante; inválido não muda nada.
  return save.applyImport(raw) ? save.data : null;
}, async (patternId, seed) => {
  // Importar/abrir cidade gerada: mesma seed = mesma cidade. Seed
  // oficial volta pro JSON oficial.
  return seed === ALL_PATTERNS[patternId].officialSeed
    ? await fetchManifest(patternId)
    : await ensureGeneratedCityAsync(patternId, seed);
}, () => save.data, () => { save.clear(); });
if (savedCity?.generated) {
  void ensureGeneratedCityAsync(savedCity.patternId, savedCity.seed).then(manifest => {
    if (manifest) menu.setManifest(savedCity.patternId, manifest);
  }).catch(error => {
    console.error('não foi possível restaurar a cidade salva', error);
    hud.toast('Não foi possível restaurar a cidade salva.', simTime);
  });
}
// Exportar save: baixa um JSON com todos os dados (sem criptografia).
function downloadSave() {
  const blob = new Blob([exportSaveJson(save.data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'voo-livre-save.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
for (const id of Object.keys(PATTERNS)) fetchManifest(id).then(m => menu.setManifest(id, m));
// O manifest da Cidade Grande tem 1,3 MB: só busca quando o
// jogador abre o Modo História (ou entra nele direto do save).
let storyManifestRequested = false;
function requestStoryManifest() {
  if (storyManifestRequested) return;
  storyManifestRequested = true;
  fetchManifest(STORY_MAP.patternId).then(m => menu.setManifest(STORY_MAP.patternId, m));
}
menu.onChooseMode = mode => { if (mode === 'historia') requestStoryManifest(); };
if (save.data.mode === 'historia') requestStoryManifest();
// Ave 3D animada nos cartões de escolha (build 49).
const birdPreview = new BirdPreview();
menu.onBirdCards = canvases => { birdPreview.attach(canvases); };
menu.refreshBirdCards();
assetsReady.then(() => menu.refreshBirdCards());
// Mini tutorial pós-cena (build 49), uma ação por vez.
const tutorial = new Tutorial(document.body);
// Tela cheia (build 50): botão ⛶ no menu inicial e na pausa,
// trava em paisagem ao entrar e destrava ao sair. Sem suporte
// (iPhone Safari) ou já instalado como app, o botão some.
// Entrar/sair redimensiona canvas + HUD/minimapa (widescreen
// assume em paisagem; sair volta ao normal).
wireFullscreenButtons(
  Array.from(document.querySelectorAll<HTMLElement>('.btn-fullscreen')),
  { onChange: () => { resize(); requestAnimationFrame(resize); } },
);
// PWA instalável (build 50): SW mínimo sem cache (src/ui/pwa.ts).
registerServiceWorker();

// Menu de debug (build 17): palco de modelos/animações por cima
// do menu ou da pausa, sem tocar no estado da partida. Voltar
// devolve pra tela de onde abriu (menu ou pausa, voo intacto).
let debugReturnTo: 'menu' | 'paused' = 'menu';
let modelViewer: ModelViewer | null = null;
let modelViewerLoad: Promise<ModelViewer> | null = null;
// Code splitting (zip 46): o ModelViewer é carregado sob demanda num
// chunk separado; o bundle inicial não carrega o palco de debug.
async function ensureModelViewer(): Promise<ModelViewer> {
  if (!modelViewer) {
    if (!modelViewerLoad) {
      modelViewerLoad = import('./debug/modelViewer').then(m => {
        modelViewer = new m.ModelViewer(document.body, () => closeDebug());
        return modelViewer;
      });
    }
    await modelViewerLoad;
  }
  return modelViewer!;
}
async function openDebug(returnTo: 'menu' | 'paused') {
  if (state.state === 'debug') return;
  await assetsReady;
  const mv = await ensureModelViewer();
  debugReturnTo = returnTo;
  menu.setVisible(false);
  $('pause').style.display = 'none';
  state.set('debug');
  mv.open();
  input.clearPressed();
}
function closeDebug() {
  if (state.state !== 'debug') return;
  modelViewer?.close();
  if (debugReturnTo === 'menu') {
    state.set('menu');
    menu.setVisible(true);
  } else {
    state.set('paused');
    $('pause').style.display = 'flex';
  }
  input.clearPressed();
}

setupOrbitControls({
  followCam, canvas: renderer.domElement,
  isFlying: () => state.state === 'flying',
});

// Pausa
const pauseEl = $('pause');
// Build 53: grava o recorde da cidade atual ao pousar, pausar e fechar
// a aba (antes o placar só ia pro save ao comer/ciscar/acertar cocô).
function saveCurrentBest() {
  if (currentSel) saveBestScore(save, session.score);
}
function pauseGame() {
  if (state.state !== 'flying') return;
  state.set('paused');
  saveCurrentBest(); // pausou: recorde já vai pro save
  // Build 86: pausa só com ícones, sem texto (o resumo do voo
  // mora na tela inicial ao sair; a etiqueta de build, no menu).
  syncMuteButton();
  pauseEl.style.display = 'flex';
}
function resumeGame() { if (state.state === 'paused') { state.set('flying'); pauseEl.style.display = 'none'; } }
$('btn-resume').addEventListener('click', resumeGame);
// Build 67: mudo mora na pausa (saiu do HUD), nos dois modos.
function syncMuteButton() {
  const b = $('btn-mute-pause');
  // Ícone troca pelo aria-pressed (CSS); nome só no aria-label.
  b.setAttribute('aria-label', sound.muted ? 'Som: desligado' : 'Som: ligado');
  b.setAttribute('aria-pressed', String(sound.muted));
}
$('btn-mute-pause').addEventListener('click', () => {
  sound.init(); sound.muted = !sound.muted; syncMuteButton();
});
// Modo foto (#20): esconde HUD/controles, pausa a simulação e permite salvar PNG.
let photoMode = false;
const photoBarEl = $('photo-bar');
function enterPhotoMode() {
  if (state.state !== 'paused' && state.state !== 'flying') return;
  if (state.state === 'flying') pauseGame();
  photoMode = true;
  pauseEl.style.display = 'none';
  document.body.classList.add('photo-mode');
  photoBarEl.setAttribute('aria-hidden', 'false');
}
function exitPhotoMode() {
  if (!photoMode) return;
  photoMode = false;
  document.body.classList.remove('photo-mode');
  photoBarEl.setAttribute('aria-hidden', 'true');
  if (state.state === 'paused') pauseEl.style.display = 'flex';
}
function capturePhoto() {
  try {
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `voo-livre-${species.id}-${Date.now()}.png`;
    reportFreeMission('photo'); grantAchievement('photographer');
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (err) {
    console.warn('Falha ao capturar foto:', err);
  }
}
$('btn-photo-mode').addEventListener('click', enterPhotoMode);
$('btn-photo-save').addEventListener('click', capturePhoto);
$('btn-photo-exit').addEventListener('click', exitPhotoMode);
$('btn-pause-map').addEventListener('click', () => openMap());
{
  const ctrlBtn = $('btn-pause-controls');
  const backdrop = $('controls-modal-backdrop');
  const bodyEl = $('controls-modal-body');
  const badgeEl = $('controls-device-badge');
  const closeBtn = $('btn-close-controls');
  const closeModal = () => {
    backdrop.classList.remove('open');
    backdrop.setAttribute('aria-hidden', 'true');
  };
  const renderPresetControls = (container: HTMLElement) => {
    const box = document.createElement('div');
    box.style.cssText = 'margin-bottom:12px;padding:10px;border-radius:12px;background:rgba(15,23,42,.06);display:flex;flex-direction:column;gap:8px;';
    const title = document.createElement('div');
    title.textContent = 'Modo de controle';
    title.style.cssText = 'font-weight:700;font-size:13px;';
    box.appendChild(title);
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
    for (const pr of CONTROL_PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = pr.label;
      const active = controlPrefs.preset === pr.id;
      b.style.cssText = `padding:6px 10px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid ${active ? '#c9611b' : '#cbd5e1'};background:${active ? '#e87a2e' : '#fff'};color:${active ? '#fff' : '#1e293b'};cursor:pointer;`;
      b.onclick = () => {
        controlPrefs.preset = pr.id;
        saveControlPrefs(controlPrefs);
        touch.applyPreset(pr.id);
        openControlsModal();
      };
      row.appendChild(b);
    }
    box.appendChild(row);
    const curDesc = CONTROL_PRESETS.find(x => x.id === controlPrefs.preset)?.desc ?? '';
    const desc = document.createElement('div');
    desc.textContent = curDesc;
    desc.style.cssText = 'font-size:11px;opacity:.8;';
    box.appendChild(desc);
    const toggles = document.createElement('div');
    toggles.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;font-size:12px;font-weight:600;';
    const mkChk = (label: string, checked: boolean, onChange: (v: boolean) => void) => {
      const lbl = document.createElement('label');
      lbl.style.cssText = 'display:flex;align-items:center;gap:5px;cursor:pointer;';
      const chk = document.createElement('input');
      chk.type = 'checkbox'; chk.checked = checked;
      chk.onchange = () => { onChange(chk.checked); saveControlPrefs(controlPrefs); };
      lbl.appendChild(chk); lbl.appendChild(document.createTextNode(label));
      return lbl;
    };
    toggles.appendChild(mkChk('Inverter Y', controlPrefs.invertY, v => { controlPrefs.invertY = v; }));
    toggles.appendChild(mkChk('Câmera volta ao acelerar', controlPrefs.autoRearCam, v => { controlPrefs.autoRearCam = v; }));
    box.appendChild(toggles);
    // Controles manuais de qualidade (#21)
    const qBox = document.createElement('div');
    qBox.style.cssText = 'margin-bottom:12px;padding:10px;border-radius:12px;background:rgba(15,23,42,.06);display:flex;flex-direction:column;gap:8px;';
    const qTitle = document.createElement('div');
    qTitle.textContent = 'Qualidade gráfica';
    qTitle.style.cssText = 'font-weight:700;font-size:13px;';
    qBox.appendChild(qTitle);
    const mkPills = (label: string, opts: [string, string][], current: string, onPick: (v: string) => void) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;font-weight:600;';
      const lbl = document.createElement('span');
      lbl.textContent = label + ':';
      lbl.style.minWidth = '72px';
      wrap.appendChild(lbl);
      for (const [val, txt] of opts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = txt;
        const active = current === val;
        b.style.cssText = `padding:5px 9px;border-radius:999px;font-size:11px;font-weight:700;border:1px solid ${active ? '#c9611b' : '#cbd5e1'};background:${active ? '#e87a2e' : '#fff'};color:${active ? '#fff' : '#1e293b'};cursor:pointer;`;
        b.onclick = () => { onPick(val); saveQualityPrefs(); applyQualityPrefs(); openControlsModal(); };
        wrap.appendChild(b);
      }
      return wrap;
    };
    qBox.appendChild(mkPills('Sombras', [['auto','Auto'],['alta','Alta'],['media','Média'],['baixa','Baixa']], qualityPrefs.mode, v => { qualityPrefs.mode = v as QualityMode; }));
    qBox.appendChild(mkPills('Distância', [['curta','Curta'],['padrao','Padrão'],['longa','Longa']], qualityPrefs.viewDistance, v => { qualityPrefs.viewDistance = v as ViewDistMode; }));
    qBox.appendChild(mkPills('Tráfego', [['normal','Normal'],['baixo','Baixo'],['desligado','Off']], qualityPrefs.traffic, v => { qualityPrefs.traffic = v as TrafficMode; }));
    qBox.appendChild(mkPills('Horário', [['auto','Auto'],['dia','Dia'],['entardecer','Tarde'],['noite','Noite']], timeOfDay, v => { timeOfDay = v as TimeOfDayMode; }));
    qBox.appendChild(mkPills('Clima', [['limpo','Limpo'],['chuva','Chuva'],['arco-iris','Arco-íris']], weatherMode, v => { weatherMode = v as WeatherMode; }));
    const raceBtn = document.createElement('button');
    raceBtn.type = 'button';
    raceBtn.textContent = missions.isRaceActive() ? 'Encerrar Corrida Aérea' : 'Iniciar Corrida Aérea (3 NPCs)';
    raceBtn.style.cssText = 'margin-top:4px;padding:7px 12px;border-radius:999px;font-size:12px;font-weight:700;border:0;background:#0ea5e9;color:#fff;cursor:pointer;';
    raceBtn.onclick = () => {
      if (missions.isRaceActive()) {
        missions.stopRace();
        hud.toast('Corrida encerrada', simTime);
      } else if (!isCat() && missions.startRace(flight.x, flight.y, flight.z, flight.heading)) {
        hud.toast('Corrida iniciada! Passe pelos 5 anéis ciano', simTime);
      } else if (isCat()) {
        hud.toast('Escolha um pássaro para a corrida aérea', simTime);
      }
      openControlsModal();
    };
    qBox.appendChild(raceBtn);
    container.prepend(qBox);
    container.prepend(box);
  };
  const openControlsModal = () => {
    const dev = input.device;
    badgeEl.textContent = controlsDeviceLabel(dev);
    bodyEl.innerHTML = controlsModalHtml(dev);
    renderPresetControls(bodyEl);
    backdrop.classList.add('open');
    backdrop.setAttribute('aria-hidden', 'false');
  };
  ctrlBtn.addEventListener('click', openControlsModal);
  menu.onOpenControls = openControlsModal;
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) closeModal();
  });
}
$('btn-restart').addEventListener('click', () => { pauseEl.style.display = 'none'; tutorial.hide(); if (currentSel) gameRuntime.startGame(currentSel); });
// Build 56: ao sair do voo, monta o resumo, grava o recorde e mostra
// o resumo na tela inicial do menu.
function finishFlightSummary() {
  if (!currentSel) return;
  const prog = save.progressFor(save.modeData().cityKey);
  const summary = buildFlightSummary({
    birdName: species.name,
    cityName: currentManifest?.name ?? currentSel.patternId,
    score: session.score, meals, poopHits,
    previousBest: prog.bestScore,
  });
  prog.bestScore = summary.bestScore;
  save.persist();
  menu.showFlightSummary(summary);
}
$('btn-menu').addEventListener('click', () => {
  finishFlightSummary();
  pauseEl.style.display = 'none';
  tutorial.hide();
  if (bird) bird.group.visible = false; // nada do voo anterior no menu
  state.set('menu'); menu.showHome(); menu.setVisible(true);
  hud.setVisible(false); touch.setVisible(false); radar.hide();
  partner.hide(); storyCard.hideObjective(); storyCard.hideCard();
  speechBubble.hide(); storyAssets.clear();
  clearStoryMilho();
  (renderer.domElement as HTMLElement).style.filter = '';
  minimapEl.style.display = 'none';
  clearMapPins();
});



// Fim da cena de entrada (natural ou pulada): câmera atrás do
// pássaro, HUD de volta e mini tutorial uma ação por vez.

$('btn-skip-intro').addEventListener('click', gameRuntime.finishIntro);

// Superfície de chão incluindo teto de carro: pousado no teto, o
// stepGround enxerga o carro como chão (e sair da borda cai).

const groundSurface = {
  surfaceAt: (x: number, z: number, refY?: number) => gameRuntime.surfaceWithCars(x, z, refY),
  // Parapeito barra andando na laje (build 19).
  blockedAt: (x: number, z: number, feet: number) =>
    collision ? collision.blockedAt(x, z, feet) : false,
};




// Ciscar (build 49): só pousado na grama (P) ou terra/areia (A),
// no chão mesmo (não em cima de banco/telhado sobre a grama).










// Atalho de inspeção: ?debug (ou #debug) abre o palco direto,
// ?debug&model=carro&anim=rodas já entra no modelo/animação.
// ?cena=orla|historia&x=&y=&z=&heading= entra voando na cidade e
// teleporta pra cena de captura (build 33: conferir cor do mundo
// sem dirigir o pássaro na mão); &pausa=1 congela a simulação
// (o streaming de chunks continua no render).
{
  const params = new URLSearchParams(location.search);
  if (params.has('cena')) {
    const cena = params.get('cena');
    const patternId = cena === 'historia' ? STORY_MAP.patternId : 'orla';
    gameRuntime.startGame({
      mode: patternId === STORY_MAP.patternId ? 'historia' : 'livre',
      birdId: params.get('ave') || 'pombo', patternId,
      seed: ALL_PATTERNS[patternId].officialSeed, generated: false,
    }, { skipIntro: true }).then(() => {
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
    void openDebug('menu').then(async () => {
      const mv = await ensureModelViewer();
      const model = params.get('model');
      if (model) mv.select(model, params.get('anim') || undefined,
        params.get('variant') || undefined);
      const view = params.get('view');
      if (view) mv.setView(view);
    });
  }
}

// Build 53: fechar a aba, trocar de aba ou sair pelo histórico (bfcache)
// grava o recorde pendente antes de a página sumir.
window.addEventListener('pagehide', () => saveCurrentBest());
window.addEventListener('beforeunload', () => saveCurrentBest());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveCurrentBest();
});



function createGameRuntimeContext() {
  return {
    $,
    applyLandingFlare,
    applyQuality,
    applyStorySaturation,
    assetsReady,
    get batHanging() { return batHanging; },
    set batHanging(value: typeof batHanging) { batHanging = value; },
    get bird() { return bird; },
    set bird(value: typeof bird) { bird = value; },
    birdPreview,
    birdRadius,
    bonk,
    get bonkStep() { return bonkStep; },
    set bonkStep(value: typeof bonkStep) { bonkStep = value; },
    get bots() { return bots; },
    set bots(value: typeof bots) { bots = value; },
    BUILD_LABEL,
    builder,
    buildMapMarkers,
    camera,
    canPeckCell,
    carRide,
    get cars() { return cars; },
    set cars(value: typeof cars) { cars = value; },
    Cars,
    catClimb,
    catEaseOut,
    catTrans,
    catWallQuat,
    catYawQuat,
    ChunkStreamer,
    cityDataFor,
    clearMapPins,
    clearStoryMilho,
    closeDebug,
    closeMap,
    clouds,
    get collision() { return collision; },
    set collision(value: typeof collision) { collision = value; },
    Collision,
    get combo() { return combo; },
    set combo(value: typeof combo) { combo = value; },
    comboLabel,
    CONFIG,
    controlPrefs,
    CORREIO,
    correioBoxes,
    createBirdModel,
    createComboState,
    get currentManifest() { return currentManifest; },
    set currentManifest(value: typeof currentManifest) { currentManifest = value; },
    get currentSel() { return currentSel; },
    set currentSel(value: typeof currentSel) { currentSel = value; },
    dayNight,
    get debugOn() { return debugOn; },
    set debugOn(value: typeof debugOn) { debugOn = value; },
    defaultStoryProgress,
    detectStartleThreat,
    get diveAmount() { return diveAmount; },
    set diveAmount(value: typeof diveAmount) { diveAmount = value; },
    get dogs() { return dogs; },
    set dogs(value: typeof dogs) { dogs = value; },
    DogSystem,
    drawMinimapPin,
    drawPlayerMinimap,
    get dynamicHitAt() { return dynamicHitAt; },
    set dynamicHitAt(value: typeof dynamicHitAt) { dynamicHitAt = value; },
    effects,
    ensureGeneratedCityAsync,
    get envTime() { return envTime; },
    set envTime(value: typeof envTime) { envTime = value; },
    exitPhotoMode,
    farCity,
    FAROL,
    farolBoxes,
    fetchManifest,
    flapCycle,
    get flapEnvelope() { return flapEnvelope; },
    set flapEnvelope(value: typeof flapEnvelope) { flapEnvelope = value; },
    get flapPhysics() { return flapPhysics; },
    set flapPhysics(value: typeof flapPhysics) { flapPhysics = value; },
    get flappingNow() { return flappingNow; },
    set flappingNow(value: typeof flappingNow) { flappingNow = value; },
    get flapSoundAt() { return flapSoundAt; },
    set flapSoundAt(value: typeof flapSoundAt) { flapSoundAt = value; },
    get flapTakeoffArmed() { return flapTakeoffArmed; },
    set flapTakeoffArmed(value: typeof flapTakeoffArmed) { flapTakeoffArmed = value; },
    get flare() { return flare; },
    set flare(value: typeof flare) { flare = value; },
    flareAmountFor,
    get flight() { return flight; },
    set flight(value: typeof flight) { flight = value; },
    followCam,
    food,
    FOOD_LABEL,
    formatMapDistance,
    get fps() { return fps; },
    set fps(value: typeof fps) { fps = value; },
    get fpsCount() { return fpsCount; },
    set fpsCount(value: typeof fpsCount) { fpsCount = value; },
    get fpsTime() { return fpsTime; },
    set fpsTime(value: typeof fpsTime) { fpsTime = value; },
    gameEvents,
    gamepad,
    grantAchievement,
    get groundSpeed() { return groundSpeed; },
    set groundSpeed(value: typeof groundSpeed) { groundSpeed = value; },
    groundSurface,
    get hasFlownOnce() { return hasFlownOnce; },
    set hasFlownOnce(value: typeof hasFlownOnce) { hasFlownOnce = value; },
    hemi,
    get honkAt() { return honkAt; },
    set honkAt(value: typeof honkAt) { honkAt = value; },
    get hovering() { return hovering; },
    set hovering(value: typeof hovering) { hovering = value; },
    hud,
    get hunger() { return hunger; },
    set hunger(value: typeof hunger) { hunger = value; },
    Hunger,
    idle,
    get idleStep() { return idleStep; },
    set idleStep(value: typeof idleStep) { idleStep = value; },
    input,
    intro,
    isCat,
    isFetchFallback,
    isPointInsideOBB,
    isStory,
    isStoryStage,
    get landedOnPerch() { return landedOnPerch; },
    set landedOnPerch(value: typeof landedOnPerch) { landedOnPerch = value; },
    get landingApproach() { return landingApproach; },
    set landingApproach(value: typeof landingApproach) { landingApproach = value; },
    lerpAngle,
    get mapFilters() { return mapFilters; },
    set mapFilters(value: typeof mapFilters) { mapFilters = value; },
    get mapPins() { return mapPins; },
    set mapPins(value: typeof mapPins) { mapPins = value; },
    mapView,
    mats,
    get meals() { return meals; },
    set meals(value: typeof meals) { meals = value; },
    menu,
    minimapEl,
    missions,
    get mode() { return mode; },
    set mode(value: typeof mode) { mode = value; },
    MODE_INFO,
    get modelViewer() { return modelViewer; },
    set modelViewer(value: typeof modelViewer) { modelViewer = value; },
    nearestStoryMarker,
    newFlight,
    openDebug,
    padActive,
    get padCamDragging() { return padCamDragging; },
    set padCamDragging(value: typeof padCamDragging) { padCamDragging = value; },
    partner,
    pauseGame,
    PECK_COOLDOWN,
    PECK_DURATION,
    get peckCooldown() { return peckCooldown; },
    set peckCooldown(value: typeof peckCooldown) { peckCooldown = value; },
    peckPoseAmount,
    get peckT() { return peckT; },
    set peckT(value: typeof peckT) { peckT = value; },
    Pedestrians,
    get peds() { return peds; },
    set peds(value: typeof peds) { peds = value; },
    get photoMode() { return photoMode; },
    set photoMode(value: typeof photoMode) { photoMode = value; },
    pinDistance,
    pinRelativeBearing,
    playerPose,
    poop,
    get poopAnimT() { return poopAnimT; },
    set poopAnimT(value: typeof poopAnimT) { poopAnimT = value; },
    get poopHits() { return poopHits; },
    set poopHits(value: typeof poopHits) { poopHits = value; },
    get prevFlight() { return prevFlight; },
    set prevFlight(value: typeof prevFlight) { prevFlight = value; },
    get prevGroundX() { return prevGroundX; },
    set prevGroundX(value: typeof prevGroundX) { prevGroundX = value; },
    get prevGroundZ() { return prevGroundZ; },
    set prevGroundZ(value: typeof prevGroundZ) { prevGroundZ = value; },
    quality,
    qualityPrefs,
    radar,
    rearmStartle,
    refreshStoryObjective,
    registerPoopHit,
    renderer,
    reportFreeMission,
    resolveBirdBody,
    resolveCircleBody,
    resolveObbBody,
    resumeGame,
    get rippleAt() { return rippleAt; },
    set rippleAt(value: typeof rippleAt) { rippleAt = value; },
    rollWorm,
    save,
    saveCurrentBest,
    scene,
    get scratchSoundAt() { return scratchSoundAt; },
    set scratchSoundAt(value: typeof scratchSoundAt) { scratchSoundAt = value; },
    session,
    setCityCells,
    setDistrictBuildingsNightFactor,
    get settleDuration() { return settleDuration; },
    set settleDuration(value: typeof settleDuration) { settleDuration = value; },
    get settleRemaining() { return settleRemaining; },
    set settleRemaining(value: typeof settleRemaining) { settleRemaining = value; },
    get settleSpeed() { return settleSpeed; },
    set settleSpeed(value: typeof settleSpeed) { settleSpeed = value; },
    setWindTime,
    get simTime() { return simTime; },
    set simTime(value: typeof simTime) { simTime = value; },
    skyDome,
    get sleepSoundAt() { return sleepSoundAt; },
    set sleepSoundAt(value: typeof sleepSoundAt) { sleepSoundAt = value; },
    sound,
    spawnStoryMilho,
    get species() { return species; },
    set species(value: typeof species) { species = value; },
    speciesById,
    speechBubble,
    STAND_HEIGHT,
    startle,
    startleReady,
    get startleStep() { return startleStep; },
    set startleStep(value: typeof startleStep) { startleStep = value; },
    startTakeoff,
    state,
    stepBonk,
    stepFlapGlide,
    stepFlight,
    stepGround,
    stepHover,
    stepIdle,
    get stepSoundAt() { return stepSoundAt; },
    set stepSoundAt(value: typeof stepSoundAt) { stepSoundAt = value; },
    stepStartle,
    stepTakeoff,
    stepWalkPhase,
    STORY_CARDS,
    STORY_POINTS,
    STORY_SPEECH,
    storyAssets,
    storyCard,
    storyMarkers,
    get storyMarkerToastAt() { return storyMarkerToastAt; },
    set storyMarkerToastAt(value: typeof storyMarkerToastAt) { storyMarkerToastAt = value; },
    get storyMarkerToastName() { return storyMarkerToastName; },
    set storyMarkerToastName(value: typeof storyMarkerToastName) { storyMarkerToastName = value; },
    storyObjective,
    storyOnLanded,
    get storyProgress() { return storyProgress; },
    set storyProgress(value: typeof storyProgress) { storyProgress = value; },
    get streamer() { return streamer; },
    set streamer(value: typeof streamer) { streamer = value; },
    get streetProps() { return streetProps; },
    set streetProps(value: typeof streetProps) { streetProps = value; },
    StreetPropsManager,
    sun,
    SUN_DIR,
    get swimmingNow() { return swimmingNow; },
    set swimmingNow(value: typeof swimmingNow) { swimmingNow = value; },
    get swimSoundAt() { return swimSoundAt; },
    set swimSoundAt(value: typeof swimSoundAt) { swimSoundAt = value; },
    syncMuteButton,
    takeoff,
    get takeoffStep() { return takeoffStep; },
    set takeoffStep(value: typeof takeoffStep) { takeoffStep = value; },
    get thermals() { return thermals; },
    set thermals(value: typeof thermals) { thermals = value; },
    ThermalSystem,
    get timeOfDay() { return timeOfDay; },
    set timeOfDay(value: typeof timeOfDay) { timeOfDay = value; },
    touch,
    touchdownSettle,
    triggerBonk,
    triggerManualAction,
    triggerStartle,
    tutorial,
    updateDistrictBuildingsSmoke,
    visibleMarkers,
    get walkPhase() { return walkPhase; },
    set walkPhase(value: typeof walkPhase) { walkPhase = value; },
    weather,
    get weatherMode() { return weatherMode; },
    set weatherMode(value: typeof weatherMode) { weatherMode = value; },
    worldEnv,
    WORM_HUNGER,
    WORM_SCORE,
    get zzzAt() { return zzzAt; },
    set zzzAt(value: typeof zzzAt) { zzzAt = value; },
    ALL_PATTERNS,
    ASSET_NAMES,
    assetLoaded,
    assetsError,
    DEBUG_MODELS,
    ensureModelViewer,
    forceSleep,
    openMap,
    PATTERNS,
    selectMapPin,
    STORY_MAP,
  };
}

export type GameRuntimeContext = ReturnType<typeof createGameRuntimeContext>;
const runtimeContext = createGameRuntimeContext();
gameRuntime = createGameRuntime(runtimeContext);
registerGameProbe(runtimeContext, gameRuntime);
new Loop(CONFIG.fixedStep, gameRuntime.update, gameRuntime.render).start();
