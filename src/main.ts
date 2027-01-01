// Boot + máquina de telas (menu -> carregando -> voando -> pausa).
// Simulação separada da renderização; aqui só orquestra os módulos.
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
  if (id === 'poop') { tryPoop(); return; }
  if (id === 'sleep') {
    if (idle.sleeping) { idle.sleeping = false; hud.toast('Acordou!', simTime); }
    else { forceSleep(idle); }
    return;
  }
  if (id === 'sing') sound.voice(species.id);
      if (id === 'bath') { sound.playAction(species.id, 'shake'); effects.spawnRipple(flight.x, flight.z, true); hunger.energy = Math.min(100, hunger.energy + 6); hud.toast('Banho refrescante!', simTime); reportFreeMission('bath'); grantAchievement('bath_time'); }
  if (id === 'peck') { tryPeck(); if (peckT < 0) triggerGesture(idle, 'peck', 2.0); return; }
  triggerGesture(idle, id, 2.8);
};
const touch = new TouchControls(document.body, input, () => tryPoop(), () => tryLandToggle(), () => tryPeck(), triggerManualAction);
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
const menu = new Menu(document.body, sel => startGame(sel), patternId => {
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

// Gancho de teste/probe: força sono e lê estado sem esperar 2 min.
(window as any).__vooLivre = {
  sleepNow: () => forceSleep(idle),
  state: () => ({
    mode, swimming: swimmingNow, sleeping: idle.sleeping,
    gesture: idle.gesture, idleTime: idle.idleTime,
    orbitYaw: followCam.orbitYaw, orbitPitch: followCam.orbitPitch, zoom: followCam.zoom,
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
    mode: patternId === STORY_MAP.patternId ? 'historia' : 'livre',
    birdId, patternId,
    seed: ALL_PATTERNS[patternId].officialSeed, generated: false,
  }, { skipIntro: true }),
  startMode: (mode: GameMode, birdId = 'pombo') => startGame(mode === 'historia'
    ? { mode, birdId, patternId: STORY_MAP.patternId, seed: STORY_MAP.seed, generated: false }
    : { mode, birdId, patternId: 'orla', seed: PATTERNS.orla.officialSeed, generated: false },
    { skipIntro: true }),
  gameMode: () => currentSel?.mode ?? null,
  storyMarkers: () => storyMarkers.markers,
  story: () => ({
    progress: storyProgress, partnerVisible: partner.visible,
    partner: { x: partner.x, y: partner.y, z: partner.z, landed: partner.landed },
    cardOpen: storyCard.cardOpen,
    gato: storyAssets.catState(),
    saturation: (renderer.domElement as HTMLElement).style.filter,
  }),
  // Build 49: cena/tutorial/ciscar/menu inicial inspecionáveis.
  intro: () => ({ active: intro.active, t: intro.t, hasFlownOnce }),
  skipIntro: () => { finishIntro(); return intro.active; },
  tutorial: () => ({ active: tutorial.active, step: tutorial.currentId }),
  peck: () => { tryPeck(); return { pecking: peckT >= 0, canPeck: canPeckNow(),
    cell: collision ? collision.cellAt(flight.x, flight.z) : null }; },
  menuScreen: () => menu.screen,
  device: () => input.device,
  teleport: (x: number, y: number, z: number, heading = 0) => {
    flight.x = x; flight.y = y; flight.z = z; flight.heading = heading;
    hovering = false; batHanging = false;
  prevFlight = { ...flight };
    followCam.resetOrbit();
    followCam.snap(x, y, z, heading);
    return { x, y, z, heading };
  },
  pause: () => { pauseGame(); return state.state; },
  resume: () => { resumeGame(); return state.state; },
  map: {
    open: () => { openMap(); return mapView.state(); },
    close: () => { closeMap(); return mapView.state(); },
    state: () => mapView.state(),
    pin: () => session.activePin >= 0 && mapPins[session.activePin] ? { ...mapPins[session.activePin] } : null,
    pins: () => mapPins.map(p => ({ ...p })),
    activePin: () => session.activePin,
    selectPin: (index: number) => { selectMapPin(index); return session.activePin; },
  },
  setQualityTier: (tier: number) => {
    quality.tier = Math.max(0, Math.min(5, tier));
    applyQuality(quality.settings);
    return quality.settings;
  },
  orbit: (yaw: number, pitch = 0, zoom = 1) => {
    followCam.orbitYaw = yaw; followCam.orbitPitch = pitch; followCam.zoom = zoom;
    followCam.endDrag();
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
      gameMode: currentSel?.mode ?? null,
      mapCells: currentManifest?.size ?? null,
      mapMeters: currentManifest ? currentManifest.size * currentManifest.cellSize : null,
      chunksTotal: currentManifest ? (currentManifest.size / currentManifest.chunkCells) ** 2 : null,
      prefetchWindowChunks: streamer ? streamer.prefetchWindowChunks : 0,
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
      chunksReady: streamer ? streamer.readyCount : 0,
      farCity: { boxes: farCity.boxCount, builtChunks: farCity.builtChunks },
      position: { x: flight.x, y: flight.y, z: flight.z },
      heading: flight.heading, speed: flight.speed,
      scene: { objects, meshes, instancedMeshes, instances, instancesByAsset },
      assetsLoaded: ASSET_NAMES.filter(name => assetLoaded(name)),
      assetsError,
      fetchFallback: isFetchFallback(),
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
    open: async (model?: string, animation?: string) => {
      await openDebug(state.state === 'paused' || state.state === 'flying' ? 'paused' : 'menu');
      const mv = await ensureModelViewer();
      if (model) mv.select(model, animation);
      return mv.state();
    },
    close: () => { closeDebug(); return modelViewer?.state() ?? null; },
    select: async (model: string, animation?: string, variant?: string) =>
      (await ensureModelViewer()).select(model, animation, variant),
    setView: async (name: string) => (await ensureModelViewer()).setView(name),
    setPlaying: async (p: boolean) => { const mv = await ensureModelViewer(); mv.setPlaying(p); return mv.state(); },
    setSpeed: async (s: number) => { const mv = await ensureModelViewer(); mv.setSpeed(s); return mv.state(); },
    stepFrame: async () => { const mv = await ensureModelViewer(); mv.stepFrame(); return mv.state(); },
    state: () => modelViewer?.state() ?? null,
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
$('btn-restart').addEventListener('click', () => { pauseEl.style.display = 'none'; tutorial.hide(); if (currentSel) startGame(currentSel); });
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

async function startGame(sel: MenuSelection, opts: { skipIntro?: boolean } = {}) {
  // Build 67: História é só o pombo, venha de onde vier a seleção.
  if (sel.mode === 'historia') sel = { ...sel, birdId: 'pombo' };
  sound.init();
  state.set('loading');
  $('loading').style.display = 'flex';
  await assetsReady; // GLBs prontos antes de ave/carros/pedestres
  menu.setVisible(false);
  // Dispose caprichado da cidade anterior
  if (streamer) { streamer.disposeAll(); streamer = null; }
  food.clear(); food.group.visible = sel.mode === 'livre';
  poop.drops.forEach(d => poop.group.remove(d.mesh)); poop.drops = [];
  if (peds) { peds.clear(); scene.remove(peds.group); }
  if (cars) { cars.clear(); scene.remove(cars.group); }
  if (streetProps) { streetProps.dispose(); scene.remove(streetProps.group); }
  if (thermals) { thermals.dispose(); scene.remove(thermals.group); }
  if (dogs) { dogs.clear(); scene.remove(dogs.group); }
  missions.dispose();
  carRide.reset();
  session.reset();
  if (bird) { bird.group.visible = false; scene.remove(bird.group); bird = null; }

  const manifest = sel.generated
    ? await ensureGeneratedCityAsync(sel.patternId, sel.seed) ?? await fetchManifest(sel.patternId)
    : await fetchManifest(sel.patternId);
  currentSel = sel; currentManifest = manifest;
  // Build 63 (modos): o tamanho do mundo segue o mapa (384 no Livre,
  // 2.304 na História) antes de montar colisão/streaming/silhueta.
  setCityCells(manifest.size);
  // Build 61: bots de chão sorteados pela seed da cidade.
  bots?.reseed(manifest.pattern + ':' + manifest.seed);
  species = speciesById(sel.birdId);
  save.setMode(sel.mode);
  save.modeData().birdId = sel.birdId;
  save.modeData().cityKey = sel.patternId + ':' + sel.seed;
  save.progressFor(save.modeData().cityKey).flights++;
  save.persist();

  worldEnv.rebuild(manifest);
  farCity.setManifest(manifest);
  collision = new Collision(manifest);
  streamer = new ChunkStreamer(scene, cityDataFor(sel, manifest), builder);
  // Mapa grande: pré-leitura em janela rolante ao redor do
  // jogador, nunca os 5.184 chunks de uma vez (build 59/60).
  streamer.prefetchWindowChunks = sel.mode === 'historia' ? CONFIG.prefetchWindowChunks : 0;
  streamer.onChange = () => { if (streamer && collision) {
    collision.rebuild(streamer.dataMap);
    // Sem comida no História (build 67): nada de sincronizar food.
    if (sel.mode === 'livre')
      food.sync(streamer.dataMap, (x, z, fy) => {
        const terr = collision!.terrainAt(x, z);
        // Comida de telhado (fy bem acima do terreno): encaixa no topo real do prédio via surfaceAt
        if (fy > terr + 2.0) {
          const surf = collision!.surfaceAt(x, z, fy + 6);
          return Math.max(terr, surf);
        }
        // Comida de chão: se cair dentro de uma construção, sobe para o topo
        const surf = collision!.surfaceAt(x, z, terr + 2.5);
        return Math.max(terr, surf);
      });
  } };
  // Silhueta distante: chunk que entra no 3D some da massa cinza, e a
  // massa monta incremental conforme a pré-leitura (direcional, fundo
  // em idle) entrega cada chunk — sem esperar o mapa inteiro.
  streamer.onChunkBuilt = (cx, cz, built) => farCity.setChunkBuilt(cx, cz, built);
  streamer.onChunkData = (chunk) => farCity.addChunk(chunk);
  // Chunk que ficou longe sai do cache e da silhueta (build 60).
  streamer.onChunksEvicted = (list) => farCity.removeChunks(list);
  streamer.prefetchAll(manifest.spawn.x, manifest.spawn.z, manifest.spawn.heading);
  storyMarkers.setManifest(manifest, (x, z) => collision!.surfaceAt(x, z));
  storyMarkerToastName = '';
  // Build 67: progresso da história vem do save do modo.
  storyProgress = sel.mode === 'historia'
    ? { ...defaultStoryProgress(), ...(save.data.historia.story ?? {}) }
    : defaultStoryProgress();
  clearStoryMilho();
  // Build 68: correio pousável + Dona Cida/neto + cartas no mundo.
  if (sel.mode === 'historia') {
    // Relevo (build 79): correio/farol assentam no platô do
    // terreno — modelo e caixas na mesma altura.
    collision.setExtraBoxes([
      ...correioBoxes(collision.terrainAt(CORREIO.x, CORREIO.z)),
      ...farolBoxes(collision.terrainAt(FAROL.x, FAROL.z)),
    ]);
    storyAssets.spawn((x, z) => collision!.terrainAt(x, z),
      storyProgress.delivered.length > 0);
    storyAssets.setLetterState(storyProgress.stage);
  } else {
    collision.setExtraBoxes([]);
    storyAssets.clear();
    speechBubble.hide();
  }
  peds = new Pedestrians(collision); scene.add(peds.group);
  cars = new Cars(collision); scene.add(cars.group);
  streetProps = new StreetPropsManager(collision); scene.add(streetProps.group);
  thermals = new ThermalSystem(collision); scene.add(thermals.group);
  dogs = new DogSystem(collision); scene.add(dogs.group);
  missions.attach(scene, collision, manifest.spawn.x, manifest.spawn.z);

  catClimb.active = false;
  catTrans.active = false;
  bird = createBirdModel(species); scene.add(bird.group);
  const sp = manifest.spawn;
  flight = newFlight(sp.x, sp.y, sp.z, sp.heading);
  flight.speed = species.cruise;
  mode = 'flying';
  if (isCat()) {
    const gyCat = collision.surfaceAt(sp.x, sp.z);
    flight.y = gyCat + STAND_HEIGHT;
    flight.speed = 0;
    mode = 'landed';
    hud.toast('Gato! Corra, pule e encoste em prédios para escalar.', simTime);
  }
  hunger = new Hunger(); meals = 0; poopHits = 0;
  if (sel.mode === 'historia') {
    // Acorda pousado no Parque do Ninho, parceiro do lado.
    const nest = STORY_POINTS.ninho;
    const gy = collision.surfaceAt(nest.x, nest.z);
    flight = newFlight(nest.x, gy + STAND_HEIGHT, nest.z, Math.PI);
    flight.speed = 0;
    mode = 'landed';
    hunger.hunger = 100; // sem fome no História; energia fica
    partner.place(nest.x + 3.2, gy + STAND_HEIGHT, nest.z + 1.5, Math.PI);
    storyAssets.attachLegLetter(bird.group);
    if (storyProgress.delivered.length) spawnStoryMilho();
  } else {
    partner.hide();
  }
  hud.setHungerVisible(sel.mode === 'livre');
  hud.setStatsVisible(sel.mode !== 'historia');
  applyStorySaturation();
  combo = createComboState(); hud.setCombo(null);
  clearMapPins();
  flare = 0; landingApproach = false; takeoff.phase = 'idle'; takeoff.t = 0;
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
  effects.resetFeathers();
  followCam.snap(flight.x, flight.y, flight.z, flight.heading);
  effects.setBlobVisible(true);
  $('loading').style.display = 'none';
  state.set('flying');
  peckT = -1; peckCooldown = 0;
  if (sel.mode === 'historia') {
    // Sem cena de entrada nem tutorial genérico: o cartão de
    // abertura conta a história e o objetivo guia o voo.
    hud.setVisible(true); touch.setVisible(true);
    minimapEl.style.display = 'block';
    refreshStoryObjective();
    const stage = isStoryStage(storyProgress.stage) ? storyProgress.stage : 'acorda';
    if (stage === 'acorda') {
      const card = STORY_CARDS.abertura;
      storyCard.showCard(card.title, card.text, card.button);
    } else if (stage === 'primeira-entregue') {
      hud.toast('A primeira carta já foi entregue. O bairro lembra de ti.', simTime);
    } else {
      hud.toast('De volta à Cidade Grande — a carta continua na pata.', simTime);
    }
    input.clearPressed();
    return;
  }
  storyCard.hideObjective(); storyCard.hideCard();
  // Cena de entrada (build 49): só na primeira entrada da sessão.
  // Câmera de frente, céu de fundo, ave chegando rápido; depois ela
  // gira pras costas dele e o jogador assume, com o mini tutorial.
  const firstEntry = !hasFlownOnce && !opts.skipIntro && !isCat();
  hasFlownOnce = true;
  if (firstEntry) {
    intro.active = true; intro.t = 0;
    // Cena de entrada na velocidade do personagem (galinha não
    // chega a 30 m/s nem na cena).
    flight.speed = Math.max(17, Math.min(30, species.cruise * 1.6));
    hud.setVisible(false); touch.setVisible(false);
    minimapEl.style.display = 'none';
    $('intro-skip').style.display = 'block';
  } else {
    hud.setVisible(true); touch.setVisible(true);
    minimapEl.style.display = 'block';
    const portraitTouch = window.innerHeight > window.innerWidth &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    hud.toast(portraitTouch
      ? 'Dica: gira o celular — em paisagem sobra espaço pra voar'
      : `${MODE_INFO[sel.mode].name} · ${species.name} na ${manifest.name} — bom voo!`, simTime);
  }
  input.clearPressed();
}

// Fim da cena de entrada (natural ou pulada): câmera atrás do
// pássaro, HUD de volta e mini tutorial uma ação por vez.
function finishIntro() {
  if (!intro.active) return;
  intro.active = false;
  $('intro-skip').style.display = 'none';
  if (!isCat()) flight.speed = species.cruise;
  prevFlight = { ...flight };
  followCam.resetOrbit();
  followCam.snap(flight.x, flight.y, flight.z, flight.heading);
  hud.setVisible(true); touch.setVisible(true);
  minimapEl.style.display = 'block';
  input.clearPressed();
  tutorial.start(input.device);
}
$('btn-skip-intro').addEventListener('click', finishIntro);

// Superfície de chão incluindo teto de carro: pousado no teto, o
// stepGround enxerga o carro como chão (e sair da borda cai).
function surfaceWithCars(x: number, z: number, refY = Infinity): number {
  let best = collision ? collision.surfaceAt(x, z, refY) : 0;
  if (cars)
    for (const b of cars.bodies(simTime))
      if (refY >= b.h - 0.6 &&
          isPointInsideOBB(x, z, b, 0.2))
        best = Math.max(best, b.h); // teto do carro, já com o relevo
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
  poopAnimT = 0; // rabinho levanta junto (build 89)
  tutorial.complete('poop');
  hunger.hunger = Math.max(0, hunger.hunger - 1.2);
  sound.splat();
}
function tryLandToggle() {
  if (state.state !== 'flying' || !collision) return;
  if (takeoff.phase === 'crouch') return; // já agachando pra pular
  if (isCat()) {
    if (catClimb.active) {
      catClimb.active = false;
      bird?.setShadowVisible?.(true);
      flight.x += catClimb.nx * 0.45;
      flight.z += catClimb.nz * 0.45;
      flight.vy = 4.6;
      mode = 'falling';
      sound.jump();
      return;
    }
    if (mode === 'landed') {
      flight.vy = 5.6;
      mode = 'falling';
      sound.jump();
      flight.speed = Math.max(flight.speed, species.walkSpeed * 0.8);
    }
    return;
  }
  if (mode === 'landed') {
    tutorial.complete('takeoff');
    peckT = -1; // decolar cancela a ciscada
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
    sound.playAction(species.id, hovering ? 'hover' : 'flap');
  } else if (mode === 'landing') {
    mode = 'flying'; landingApproach = false; hud.toast('Arrependeu-se. Segue o voo!', simTime);
  } else {
    if (batHanging) {
      batHanging = false;
      mode = 'flying';
      flight.y -= 0.4;
      flight.speed = species.cruise * 0.7;
      flight.pitch = 0.05;
      sound.playAction(species.id, hovering ? 'hover' : 'flap');
      return;
    }
    const surf = surfaceWithCars(flight.x, flight.z, flight.y);
    const heightAbove = flight.y - surf;
    if (hovering) {
      hovering = false;
      if (heightAbove >= -0.6 && heightAbove < 22) { mode = 'landing'; landingApproach = true; hud.toast('Pousando…', simTime); }
      else hud.toast('Voltando ao voo', simTime);
    } else {
      // Pousar: voa e desacelera até parar antes de pairar.
      mode = 'landing'; landingApproach = true;
      hud.toast('Pousando…', simTime);
    }
  }
}

// Ciscar (build 49): só pousado na grama (P) ou terra/areia (A),
// no chão mesmo (não em cima de banco/telhado sobre a grama).
function canPeckNow(): boolean {
  return state.state === 'flying' && mode === 'landed' && !!collision &&
    canPeckCell(collision.cellAt(flight.x, flight.z)) &&
    surfaceWithCars(flight.x, flight.z, flight.y) <=
      (collision ? collision.terrainAt(flight.x, flight.z) : 0) + 0.6 &&
    !swimmingNow;
}
function tryPeck() {
  if (!canPeckNow() || peckT >= 0 || peckCooldown > 0 || takeoff.phase === 'crouch') return;
  peckT = 0;
  idle.idleTime = 0; idle.gesture = null; idle.sleeping = false;
}
function finishPeck() {
  peckT = -1;
  peckCooldown = PECK_COOLDOWN;
  tutorial.complete('peck');
  if (rollWorm()) {
    if (!isStory()) hunger.eat(WORM_HUNGER);
    session.score += WORM_SCORE; meals++;
    hud.toast(`+${WORM_SCORE} minhoca! Achou ciscando.`, simTime);
    sound.chirp();
    if (currentSel) {
      const prog = save.progressFor(save.modeData().cityKey);
      prog.meals++; prog.bestScore = Math.max(prog.bestScore, session.score);
      save.persist();
    }
  } else {
    hud.toast('Ciscou… nada dessa vez.', simTime);
  }
}

function onPoopHit(points: number, label: string, x: number, y: number, z: number) {
  const hit = registerPoopHit(combo, points, simTime);
  session.score += hit.points; poopHits++;
  hud.toast(hit.active
    ? `Combo x${hit.multiplier}! +${hit.points} cocô no ${label}!`
    : `+${hit.points} cocô no ${label}!`, simTime);
  sound.ding(); followCam.shake = Math.max(followCam.shake, 0.25);
  if (currentSel) {
    const prog = save.progressFor(save.modeData().cityKey);
    prog.poopHits++; prog.bestScore = Math.max(prog.bestScore, session.score);
    save.persist();
  }
}

function update(dt: number) {
  input.pad = gamepad.poll();
  // Dica por contexto (build 49): controle em uso assume a dica;
  // tecla/toque trocam de volta (listeners no Input).
  if (padActive(input.pad)) input.device = 'gamepad';
  if (document.body.dataset.device !== input.device)
    document.body.dataset.device = input.device;
  menu.setContext(input.device);
  tutorial.setContext(input.device);
  // Cena de entrada: ave voa reto e rápido, jogador ainda sem
  // controle; qualquer tecla/botão pula direto pro tutorial.
  if (intro.active) {
    simTime += dt;
    intro.t += dt;
    prevFlight = { ...flight };
    flight.x += Math.sin(flight.heading) * flight.speed * dt;
    flight.z += Math.cos(flight.heading) * flight.speed * dt;
    flight.y += Math.sin(intro.t * 2.2) * 1.6 * dt;
    flight.pitch = Math.sin(intro.t * 2.2) * 0.05;
    flight.bank = Math.sin(intro.t * 1.4) * 0.12;
    flappingNow = true; flapEnvelope = 1; flapPhysics = 1;
    if (intro.t >= intro.dur || input.anyPressed() ||
        gamepad.pressed.poop || gamepad.pressed.land ||
        gamepad.pressed.peck || gamepad.pressed.look || gamepad.pressed.sing || gamepad.pressed.bath || gamepad.pressed.sleep || gamepad.pressed.start)
      finishIntro();
    return;
  }
  if (state.state === 'debug') {
    // No palco de debug o voo não anda: Esc/F2 volta pra tela
    // de onde abriu (menu ou pausa), partida intacta.
    if (input.pressed('Escape') || input.pressed('F2')) closeDebug();
    return;
  }
  if (mapView.isOpen) {
    // Mapa completo aberto: o voo fica congelado; Esc/P, Start ou o botão fecham.
    if (input.pressed('Escape') || input.pressed('KeyP') || gamepad.pressed.start) closeMap();
    return;
  }
  simTime += dt;
  if (isStory()) hunger.hunger = 100;
  if (input.pressed('F2')) {
    if (state.state === 'menu') openDebug('menu');
    else if (state.state === 'paused') openDebug('paused');
    else if (state.state === 'flying') { pauseGame(); openDebug('paused'); }
    return;
  }
  if (photoMode && (input.pressed('Escape') || input.pressed('KeyP') || gamepad.pressed.start)) {
    exitPhotoMode();
    return;
  }
  if (input.pressed('Escape') || input.pressed('KeyP') || gamepad.pressed.start) {
    if (state.state === 'flying') pauseGame(); else if (state.state === 'paused') resumeGame();
  }
  if (input.pressed('KeyM')) { sound.muted = !sound.muted; syncMuteButton(); }
  if (input.pressed('Backquote') || input.pressed('F9')) debugOn = !debugOn;
  if (state.state !== 'flying' || !collision || !bird) return;
  prevFlight = { ...flight }; // p/ interpolar o render (build 15)
  if (input.pressed('KeyF') || gamepad.pressed.poop) tryPoop();   // F ou B
  if (input.pressed('KeyE') || gamepad.pressed.land) tryLandToggle(); // E ou Y
  if (input.pressed('KeyC') || gamepad.pressed.peck) tryPeck();   // C ou X: ciscar
  if (input.pressed('Digit1') || gamepad.pressed.look) triggerManualAction('look');   // 1 ou D-pad ←
  if (input.pressed('Digit2') || gamepad.pressed.sing) triggerManualAction('sing');   // 2 ou D-pad ↑
  if (input.pressed('Digit3') || gamepad.pressed.bath) triggerManualAction('bath');   // 3 ou D-pad →
  if (input.pressed('Digit4') || gamepad.pressed.sleep) triggerManualAction('sleep'); // 4 ou D-pad ↓
  // Tutorial (build 49): passos detectados pelo uso real.
  if (tutorial.active) {
    if (input.flap) tutorial.complete('flap');
    if (Math.abs(input.turn) > 0.35) tutorial.complete('turn');
    if (Math.abs(input.pitch) > 0.45) tutorial.complete('pitch');
    if (followCam.dragging || followCam.orbitYaw !== 0 || followCam.zoom !== 1 ||
        (input.pad && (input.pad.camX !== 0 || input.pad.camY !== 0 ||
        input.pad.zoomIn || input.pad.zoomOut))) tutorial.complete('camera');
    if (mode === 'landed') tutorial.complete('land');
    if (mode === 'landed' && Math.abs(groundSpeed) > 0.9) tutorial.complete('walk');
  }
  // Câmera no controle: analógico direito gira (igual arrastar),
  // LB/RB dão zoom. Soltou o analógico, o arrasto termina (senão o
  // realinhamento no chão ficaria suspenso pra sempre).
  if (input.pad?.connected) {
    const { camX, camY, zoomIn, zoomOut } = input.pad;
    if (camX !== 0 || camY !== 0) {
      followCam.dragBy(camX * dt * 340, camY * dt * 260);
      padCamDragging = true;
    } else if (padCamDragging) { followCam.endDrag(); padCamDragging = false; }
    if (zoomIn !== zoomOut && !(input.pad?.connected && flight.speed <= 0.05))
      followCam.zoomBy(Math.exp((zoomOut ? 1 : -1) * 1.6 * dt));
  } else if (padCamDragging) { followCam.endDrag(); padCamDragging = false; }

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
      sound.playAction(species.id, hovering ? 'hover' : 'flap');
      takeoffVertical = takeoffStep.verticalVelocity;
      jumpedThisFrame = true;
    }
  }

  // Gato jogável: transições suaves chão->parede (mount) e parede->teto (mantle) + escalada vertical.
  if (isCat() && catTrans.active) {
    catTrans.t = Math.min(1, catTrans.t + dt / catTrans.dur);
    const e = catEaseOut(catTrans.t);
    const u = 1 - e;
    flight.x = u * u * catTrans.p0.x + 2 * u * e * catTrans.p1.x + e * e * catTrans.p2.x;
    flight.y = u * u * catTrans.p0.y + 2 * u * e * catTrans.p1.y + e * e * catTrans.p2.y;
    flight.z = u * u * catTrans.p0.z + 2 * u * e * catTrans.p1.z + e * e * catTrans.p2.z;
    if (catTrans.t >= 1) {
      catTrans.active = false;
      if (catTrans.kind === 'mount') {
        catClimb.active = true;
      } else {
        bird?.setShadowVisible?.(true);
        flight.heading = Math.atan2(-catClimb.nx, -catClimb.nz);
        mode = 'landed';
      }
    }
  } else if (isCat() && catClimb.active && collision) {
    const climbSpd = input.boost ? 8.6 : 5.8;
    const strafeSpd = input.boost ? 6.0 : 3.8;
    const climbDir = Math.abs(input.walk) > 0.12 ? input.walk : 0;
    const sideDir = Math.abs(input.turn) > 0.12 ? -input.turn : 0;
    flight.y += climbDir * climbSpd * dt;
    if ((climbDir !== 0 || sideDir !== 0) && simTime > stepSoundAt) { sound.climbStep(); stepSoundAt = simTime + (input.boost ? 0.14 : 0.22); }
    if (sideDir !== 0) {
      const tx = -catClimb.nz, tz = catClimb.nx;
      catClimb.wallX += tx * sideDir * strafeSpd * dt;
      catClimb.wallZ += tz * sideDir * strafeSpd * dt;
      if (Math.abs(catClimb.nx) > 0.5) {
        catClimb.wallZ = Math.max(catClimb.minZ + 0.35, Math.min(catClimb.maxZ - 0.35, catClimb.wallZ));
      } else {
        catClimb.wallX = Math.max(catClimb.minX + 0.35, Math.min(catClimb.maxX - 0.35, catClimb.wallX));
      }
      flight.x = catClimb.wallX; flight.z = catClimb.wallZ;
    }
    if (climbDir !== 0 || sideDir !== 0) {
      catClimb.idleT = 0; catClimb.sliding = false;
    } else {
      catClimb.idleT += dt;
      if (catClimb.idleT > 1.1) {
        catClimb.sliding = true;
        flight.y -= Math.min(2.8, 0.9 + (catClimb.idleT - 1.1) * 1.1) * dt;
        if (simTime > scratchSoundAt) { sound.scratch(); scratchSoundAt = simTime + 0.26; }
      } else {
        catClimb.sliding = false;
      }
    }
    const surf = surfaceWithCars(catClimb.wallX + catClimb.nx * 0.35, catClimb.wallZ + catClimb.nz * 0.35, flight.y);
    if (flight.y >= catClimb.roofY + STAND_HEIGHT - 0.12) {
      const nx = catClimb.nx, nz = catClimb.nz;
      const wx = catClimb.wallX + nx * (STAND_HEIGHT + 0.02);
      const wz = catClimb.wallZ + nz * (STAND_HEIGHT + 0.02);
      const ry = catClimb.roofY + STAND_HEIGHT;
      const endYaw = Math.atan2(-nx, -nz);
      catClimb.active = false;
      catTrans.active = true; catTrans.kind = 'mantle'; catTrans.t = 0; catTrans.dur = 0.28;
      catTrans.p0.set(wx, flight.y, wz);
      catTrans.p1.set(wx + nx * 0.05, ry + 0.42, wz + nz * 0.05);
      catTrans.p2.set(catClimb.wallX - nx * 0.46, ry, catClimb.wallZ - nz * 0.46);
      catTrans.q0.copy(catWallQuat(nx, nz));
      catTrans.q1.copy(catYawQuat(endYaw));
    } else if (flight.y <= surf + STAND_HEIGHT) {
      catClimb.active = false;
      bird?.setShadowVisible?.(true);
      flight.y = surf + STAND_HEIGHT;
      mode = 'landed';
    }
  } else if (isCat() && mode === 'landed' && collision && input.walk > 0.25) {
    const fx = Math.sin(flight.heading), fz = Math.cos(flight.heading);
    const probeX = flight.x + fx * 0.72, probeZ = flight.z + fz * 0.72;
    const feetY = flight.y - STAND_HEIGHT;
    for (const bx of collision.buildingBoxes) {
      if (feetY < bx.h - 0.35 && feetY >= bx.baseY - 0.5 &&
          probeX >= bx.minX - 0.15 && probeX <= bx.maxX + 0.15 &&
          probeZ >= bx.minZ - 0.15 && probeZ <= bx.maxZ + 0.15) {
        const dL = Math.abs(flight.x - bx.minX);
        const dR = Math.abs(bx.maxX - flight.x);
        const dN = Math.abs(flight.z - bx.minZ);
        const dS = Math.abs(bx.maxZ - flight.z);
        const m = Math.min(dL, dR, dN, dS);
        let nx = 0, nz = 0, wx = flight.x, wz = flight.z;
        if (m === dL) { nx = -1; wx = bx.minX - 0.08; }
        else if (m === dR) { nx = 1; wx = bx.maxX + 0.08; }
        else if (m === dN) { nz = -1; wz = bx.minZ - 0.08; }
        else { nz = 1; wz = bx.maxZ + 0.08; }
        const startYaw = flight.heading;
        catClimb.nx = nx; catClimb.nz = nz;
        catClimb.wallX = wx; catClimb.wallZ = wz;
        catClimb.minX = bx.minX; catClimb.maxX = bx.maxX;
        catClimb.minZ = bx.minZ; catClimb.maxZ = bx.maxZ;
        catClimb.idleT = 0; catClimb.sliding = false;
        catClimb.roofY = bx.surfaceY;
        catClimb.yaw = Math.atan2(nx, nz);
        catTrans.active = true; catTrans.kind = 'mount'; catTrans.t = 0; catTrans.dur = 0.18;
        catTrans.p0.set(flight.x, flight.y, flight.z);
        catTrans.p1.set((flight.x + wx) * 0.5 + nx * 0.15, flight.y + 0.22, (flight.z + wz) * 0.5 + nz * 0.15);
        catTrans.p2.set(wx + nx * (STAND_HEIGHT + 0.02), Math.min(bx.surfaceY + STAND_HEIGHT - 0.35, flight.y + 0.32), wz + nz * (STAND_HEIGHT + 0.02));
        catTrans.q0.copy(catYawQuat(startYaw));
        catTrans.q1.copy(catWallQuat(nx, nz));
        flight.heading = catClimb.yaw;
        bird?.setShadowVisible?.(false);
        break;
      }
    }
  }

  if ((mode === 'landed' || mode === 'falling') && !(isCat() && (catClimb.active || catTrans.active))) {
    if (!input.flap) flapTakeoffArmed = true;
    if (input.flap && flapTakeoffArmed && takeoff.phase !== 'crouch') tryLandToggle(); // bater asa decola / salva da queda
    if (mode === 'landed' || mode === 'falling') {
      const was = mode;
      if (takeoff.phase === 'crouch') {
        // Agachando: não anda, só vira devagar. Se o chão sumir
        // (borda), vira resgate em queda em vez de pulo do nada.
        mode = stepGround(flight, mode, input.turn * 0.3, 0, groundSurface, dt, species.walkSpeed);
        if (mode === 'falling') { startTakeoff(takeoff, false); mode = 'flying'; sound.playAction(species.id, hovering ? 'hover' : 'flap'); }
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
        // Ciscando ele fica no lugar bicando o chão (build 49).
        mode = peckT >= 0
          ? stepGround(flight, mode, 0, 0, groundSurface, dt, species.walkSpeed)
          : stepGround(flight, mode, input.turn, input.walk, groundSurface, dt, species.walkSpeed * (input.boost ? (isCat() ? 2.15 : 1.75) : 1));
        if (mode === 'landed' && peckT < 0 && Math.abs(input.walk) > 0.2 && simTime > stepSoundAt) { sound.playAction(species.id, input.boost ? 'run' : 'step'); stepSoundAt = simTime + (input.boost ? 0.16 : 0.26); }
        if (was === 'falling' && mode === 'landed') {
          sound.thud();
          settleDuration = 0.36; settleRemaining = settleDuration; settleSpeed = 2.5;
        }
      }
      flight.speed = Math.max(0, flight.speed - 20 * dt);
      // Build 85: pousado/andando na ladeira o corpo inclina
      // com o chão (pitch pela inclinação do terreno no rumo),
      // em vez de ficar horizontal com a cauda/peito enterrados
      // morro acima. Em telhado/prop (superfície acima do
      // terreno) volta pro plano. Caindo, decai como antes.
      if (mode === 'landed' &&
          Math.abs(surfaceWithCars(flight.x, flight.z, flight.y) -
            collision.terrainAt(flight.x, flight.z)) < 0.05) {
        const fx = Math.sin(flight.heading), fz = Math.cos(flight.heading);
        const slope = (collision.terrainAt(flight.x + fx * 0.55, flight.z + fz * 0.55) -
          collision.terrainAt(flight.x - fx * 0.55, flight.z - fz * 0.55)) / 1.1;
        const targetPitch = Math.max(-0.62, Math.min(0.62, Math.atan(slope)));
        flight.pitch += (targetPitch - flight.pitch) * Math.min(1, dt * 10);
      } else flight.pitch *= 0.9;
      flight.bank *= 0.9;
      flappingNow = false;
      flapEnvelope += (0 - flapEnvelope) * (1 - Math.exp(-6 * dt));
      flapPhysics = 0;
      flare += (0 - flare) * Math.min(1, dt * 6);
      diveAmount += (0 - diveAmount) * Math.min(1, dt * 7);
      hunger.update(dt, false, species.staminaDrain);
      // Mundo miúdo no chão: tronco empurra na queda (copa não, build 49);
      // pedestre se assusta e carro freia ao encostar andando.
      if (mode === 'falling') collision.resolve(flight, birdRadius());
      if (peds) for (const b of peds.bodies(simTime)) {
        if (resolveCircleBody(flight, b, birdRadius(), dt).hit) {
          b.scare(flight.x, flight.z); settleSpeed = 0;
        }
      }
      if (cars && mode === 'landed' && carRide.activeCarId !== null) {
        carRide.update(flight, cars.bodies(simTime), STAND_HEIGHT);
      }
      if (cars) for (const b of cars.bodies(simTime)) {
        if (carRide.activeCarId === b.id) continue;
        if (resolveObbBody(flight, b, birdRadius(), dt).hit) {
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
    if (mode === 'landing' && input.flap && flight.y - surf > 6) { mode = 'flying'; landingApproach = false; } // aborta o pouso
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
        if (species.id === 'galinha') effects.spawnFeathers(flight.x, flight.y, flight.z, flight.heading, species.colors.wing);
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
      // Pairando ou acelerando com o analógico direito: asa batendo sempre,
      // sem planeio visual (a física continua a mesma).
      visualFlap: hovering || flappingNow,
      climbing: input.pitch > 0.35,
      diving: input.dive || input.pitch < -0.55,
      forced: takeoffStep.burst > 0 || flare > 0.25 ||
        startleStep.factor > 0.05 || bonkStep.factor > 0.05,
      speed: flight.speed, cruise: species.cruise,
      minSpeed: species.minSpeed, energy: hunger.energy,
    }, dt);
    flapEnvelope = cycle.envelope;
    flapPhysics = cycle.physicsEnvelope;
    // Mergulho (build 89): sem botão, bico bem pra baixo fecha as
    // asas junto ao corpo; com botão segurado ele bate sempre
    // (regra build 16), então o tuck só entra sem botão.
    const diveTarget = !input.flap && mode === 'flying' &&
        (input.dive || flight.pitch < -0.5)
      ? Math.min(1, Math.max(0, (-flight.pitch - 0.32) / 0.5)) : 0;
    diveAmount += (diveTarget - diveAmount) *
      (1 - Math.exp(-(diveTarget > diveAmount ? 5 : 7) * dt));
    const fi = {
      turn: input.turn * controlScale,
      pitch: input.pitch * controlScale,
      flap: flapPhysics as boolean | number,
      dive: input.dive && controlScale > 0.8,
      boost: input.boost && controlScale > 0.8,
      landing: landingApproach && mode === 'landing',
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
    if (batHanging) {
      flappingNow = false;
      flight.speed = 0; flight.vy = 0; flight.pitch = 0; flight.bank = 0;
    } else if (hovering && fi.boost) {
      hovering = false;
      {
        const twin = controlPrefs.preset === 'twin-stick';
        const sens = controlPrefs.stickSens;
        const padOn = Boolean(input.pad?.connected && (input.pad.rt > 0.05 || input.pad.lt > 0.05 || input.pad.lb || input.pad.rb));
        const kbOn = input.kbThrottle !== 0 || input.kbStrafe !== 0;
        const padThr = input.pad ? (input.pad.rt - input.pad.lt) : 0;
        const padStrafe = input.pad ? ((input.pad.rb ? 1 : 0) - (input.pad.lb ? 1 : 0)) : 0;
        const useThr = twin || padOn || kbOn;
        const rY = kbOn ? input.kbThrottle : (padOn ? padThr : (twin ? -input.joyRightY * sens : 0));
        const rX = kbOn ? input.kbStrafe : (padOn ? padStrafe : (twin ? input.joyRightX * sens : 0));
        const fi2 = {
          ...fi,
          turn: fi.turn * sens,
          pitch: fi.pitch * (controlPrefs.invertY ? -1 : 1) * sens,
          boost: fi.boost || (useThr && rY > 0.25),
          throttle: useThr ? rY : undefined,
          strafe: useThr ? rX : 0,
        };
        flappingNow = stepFlight(flight, fi2, species, dt, hunger.energy);
      }
    } else if (hovering) {
      flappingNow = stepHover(flight, fi, species, dt);
      hunger.update(dt, 0.35, species.staminaDrain);
      if (hunger.energy <= 0.1) hovering = false;
      // Morcego pendura de cabeça pra baixo automaticamente embaixo de varanda/toldo/guarda-sol!
      if (species.id === 'morcego' && collision) {
        for (const bx of collision.propBoxes) {
          if (bx.baseY > 1.2 &&
              flight.x >= bx.minX - 0.6 && flight.x <= bx.maxX + 0.6 &&
              flight.z >= bx.minZ - 0.6 && flight.z <= bx.maxZ + 0.6 &&
              Math.abs(flight.y - (bx.baseY - 0.25)) < 1.1) {
            hovering = false; batHanging = true; sound.batHang();
            flight.y = bx.baseY - 0.25; flight.speed = 0; flight.vy = 0;
            hud.toast('Pendurado! Toque Decolar para soltar.', simTime);
            break;
          }
        }
      }
    } else {
      {
        const twin = controlPrefs.preset === 'twin-stick';
        const sens = controlPrefs.stickSens;
        const padOn = Boolean(input.pad?.connected && (input.pad.rt > 0.05 || input.pad.lt > 0.05 || input.pad.lb || input.pad.rb));
        const kbOn = input.kbThrottle !== 0 || input.kbStrafe !== 0;
        const padThr = input.pad ? (input.pad.rt - input.pad.lt) : 0;
        const padStrafe = input.pad ? ((input.pad.rb ? 1 : 0) - (input.pad.lb ? 1 : 0)) : 0;
        const useThr = twin || padOn || kbOn;
        const rY = kbOn ? input.kbThrottle : (padOn ? padThr : (twin ? -input.joyRightY * sens : 0));
        const rX = kbOn ? input.kbStrafe : (padOn ? padStrafe : (twin ? input.joyRightX * sens : 0));
        const fi2 = {
          ...fi,
          turn: fi.turn * sens,
          pitch: fi.pitch * (controlPrefs.invertY ? -1 : 1) * sens,
          boost: fi.boost || (useThr && rY > 0.25),
          throttle: useThr ? rY : undefined,
          strafe: useThr ? rX : 0,
        };
        flappingNow = stepFlight(flight, fi2, species, dt, hunger.energy);
      }
    }
    if (mode === 'landing') applyLandingFlare(flight, flare, dt);
    if (mode === 'landing' && landingApproach && flight.speed <= 0.05) {
      // Parou de desacelerar: aí sim entra em pairar (twin-stick já paira sozinho no zero).
      landingApproach = false;
      mode = 'flying';
      if (controlPrefs.preset !== 'twin-stick') hovering = true;
      hud.toast('Pairando (Acelerar volta ao voo)', simTime);
    }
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
      sound.playAction(species.id, hovering ? 'hover' : 'flap');
      flapSoundAt = simTime + 1 / (species.flapHz * (rapidFlap ? 2.1 : 1));
    }
    // Chão / telhado / água / poleiro. O contato de pouso é
    // classificado antes da colisão lateral (build 12): descer
    // sobre o telhado pousa; entrar pela lateral abaixo do topo
    // (ou chunk carregando com ele dentro) é parede e empurra pra
    // fora, nunca snap pra cima.
    const speedBeforeHit = flight.speed;
    const { contact, surface: s2, hit: wallHit, hitNormal } =
      collision.resolveFlightSurface(flight, prevY, birdRadius());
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
        if (species.id === 'galinha') effects.spawnFeathers(flight.x, flight.y, flight.z, flight.heading, species.colors.wing);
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
        session.score += 5;
        const landKind = cell === 'M' ? 'water' : collision.landingKindAt(flight.x, flight.z, s2);
        landedOnPerch = landKind === 'perch';
        reportFreeMission('land');
        if (landedOnPerch) { reportFreeMission('perch'); grantAchievement('perch_king'); }
        hud.toast(landKind === 'water' ? 'Pousou na água. Classe.'
          : landKind === 'roof' ? 'Pousou no telhado (+5)'
          : landKind === 'perch' ? 'Poleiro! Energia recarregando rápido (+5)' : 'Pousou (+5)', simTime);
        sound.chirp();
        saveCurrentBest(); // pousou: o +5 já entra no recorde salvo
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
        const overRoof = isPointInsideOBB(flight.x, flight.z, b, 0.2);
        if (overRoof && prevY - STAND_HEIGHT >= b.h - 0.4 &&
            flight.y - STAND_HEIGHT <= b.h + 0.12 &&
            (mode === 'landing' || (flight.vy > -8 && flight.speed < 25))) {
          settleDuration = 0.42; settleRemaining = settleDuration;
          settleSpeed = Math.min(flight.speed, 6);
          if (input.flap) flapTakeoffArmed = false;
          mode = 'landed'; flight.y = b.h + STAND_HEIGHT;
          flight.pitch = 0; flight.vy = 0;
          carRide.attach(b);
          gameEvents.emit('car:landed', { carId: b.id, points: 5 });
          break;
        }
        const hit = resolveObbBody(flight, b, birdRadius(), dt);
        if (hit.hit) {
          flight.speed *= 0.7; b.brake();
          if (simTime > dynamicHitAt) { sound.thud(); dynamicHitAt = simTime + 0.45; }
        }
      }
      if (mode === 'flying' || mode === 'landing') {
        if (peds) for (const b of peds.bodies(simTime)) {
          const hit = resolveCircleBody(flight, b, birdRadius(), dt);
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
    // (borda segue o mapa: 768 m no Livre, 2.304 m na História).
    flight.y = Math.min(flight.y, 230);
    const B = (currentManifest ? currentManifest.size * currentManifest.cellSize : 1536) / 2 + 92;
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

  // Ciscada em andamento: completa -> sorteia a minhoca (25%).
  peckCooldown = Math.max(0, peckCooldown - dt);
  if (poopAnimT >= 0) { poopAnimT += dt; if (poopAnimT > 0.95) poopAnimT = -1; }
  if (peckT >= 0) {
    if (mode !== 'landed') peckT = -1;
    else {
      peckT += dt;
      if (peckT >= PECK_DURATION) finishPeck();
    }
  }

  // --- Build 8: caminhada sincronizada, nado, idle e sono ---
  swimmingNow = mode === 'landed' && collision.cellAt(flight.x, flight.z) === 'M';
  {
    const dx = flight.x - prevGroundX, dz = flight.z - prevGroundZ;
    prevGroundX = flight.x; prevGroundZ = flight.z;
    const along = dt > 0
      ? (dx * Math.sin(flight.heading) + dz * Math.cos(flight.heading)) / dt : 0;
    const target = mode === 'landed' ? Math.max(-2.8, Math.min(7.4, along)) : 0;
    groundSpeed += (target - groundSpeed) * Math.min(1, dt * 14);
    if (Math.abs(groundSpeed) < 0.04) groundSpeed = 0;
    walkPhase = stepWalkPhase(walkPhase, groundSpeed, dt);
  }
  const hasBirdInput =
    Math.abs(input.turn) > 0.14 || Math.abs(input.walk) > 0.14 ||
    input.flap || input.dive || Math.abs(groundSpeed) > 0.35 ||
    settleRemaining > 0 || takeoff.phase !== 'idle' || peckT >= 0;
  idleStep = stepIdle(idle, dt, {
    active: mode === 'landed',
    swimming: swimmingNow,
    hasInput: hasBirdInput,
    canSleep: (isStory() || hunger.hunger >= 18) && startle.active <= 0,
  });
  if (idleStep.turnRate !== 0 && mode === 'landed')
    flight.heading -= idleStep.turnRate * dt;
  if (swimmingNow && simTime > swimSoundAt && Math.abs(input.walk) > 0.1) { sound.playAction(species.id, 'swim'); swimSoundAt = simTime + 0.55; }
  if (idle.sleeping && simTime > sleepSoundAt) { sound.playAction(species.id, 'sleep'); sleepSoundAt = simTime + 1.8; }
  if (idleStep.justWoke) { sound.voice(species.id); hud.toast('Acordou!', simTime); }
  if (mode !== 'landed') landedOnPerch = false;
  if (mode === 'landed' && landedOnPerch && !idleStep.sleeping) {
    // Poleiro (#16): bônus de recuperação de energia mesmo acordado.
    hunger.energy = Math.min(100, hunger.energy + 9.0 * dt);
  }
  if (idleStep.sleeping) {
    // Dormindo recupera energia devagar (mais rápido no poleiro); a fome não zera.
    hunger.energy = Math.min(100, hunger.energy + (landedOnPerch ? 14.0 : 4.5) * dt);
    hunger.hunger = Math.max(9, hunger.hunger);
    if (species.id === 'galinha' && simTime > zzzAt) { effects.spawnZzz(flight.x, flight.y, flight.z); zzzAt = simTime + 1.15; }
  }
  if (swimmingNow && simTime > rippleAt) {
    const moving = Math.abs(groundSpeed) > 0.4;
    effects.spawnRipple(
      flight.x - Math.sin(flight.heading) * 0.55,
      flight.z - Math.cos(flight.heading) * 0.55, moving);
    rippleAt = simTime + (moving ? 0.42 : 1.5);
  }

  // Comer: perto e baixo (ou pousado do lado). Só no Livre:
  // História não tem mecânica de fome/comida (build 67).
  for (const item of isStory() ? [] : food.items) {
    if (item.eaten) continue;
    const d = Math.hypot(item.x - flight.x, item.z - flight.z);
    if (d < 3.2 && Math.abs(item.y - flight.y) < 3.0) {
      item.eaten = true; item.mesh.visible = false; item.respawnAt = simTime + 75;
      idle.idleTime = 0; idle.gesture = null; idle.sleeping = false;
      const loved = species.diet.includes(item.kind);
      hunger.eat(loved ? 38 : 17);
      session.score += loved ? 15 : 6; meals++;
      hud.toast(loved ? `+15 ${FOOD_LABEL[item.kind]}! Delícia.` : `+6 ${FOOD_LABEL[item.kind]}… dá pro gasto.`, simTime);
      sound.chirp();
      if (currentSel) {
        const prog = save.progressFor(save.modeData().cityKey);
        prog.meals++; prog.bestScore = Math.max(prog.bestScore, session.score);
        save.persist();
      }
      break;
    }
  }
  if (!isStory() && hunger.hunger < 18 && Math.random() < dt * 0.25)
    hud.toast('Fome! Segue as setas até uma comida', simTime);
  // Lugar reservado da História por perto: avisa uma vez por
  // chegada (sem mecânica ainda, build 59).
  if (!isStory() && storyMarkers.markers.length && simTime > storyMarkerToastAt) {
    const near = nearestStoryMarker(storyMarkers.markers, flight.x, flight.z, 42);
    if (near && near.name !== storyMarkerToastName) {
      storyMarkerToastName = near.name;
      storyMarkerToastAt = simTime + 20;
      hud.toast(`${near.name} — chega nas próximas etapas`, simTime);
    } else if (!near) storyMarkerToastName = '';
  }

  // Build 67: história — pousar no objetivo avança a missão;
  // parceiro guia/segue/dorme junto.
  if (isStory()) {
    if (mode === 'landed' && !storyCard.cardOpen) {
      const { progress, event } = storyOnLanded(storyProgress, flight.x, flight.z);
      if (event) {
        storyProgress = progress;
        save.data.historia.story = { ...progress };
        save.persist();
        const card = STORY_CARDS[event];
        if (card) storyCard.showCard(card.title, card.text, card.button);
        storyAssets.setLetterState(storyProgress.stage);
        if (event === 'entregou-carta') {
          spawnStoryMilho();
          applyStorySaturation();
          session.score += 50;
          sound.ding();
        } else sound.chirp();
        refreshStoryObjective();
      }
    }
    const stage: StoryStage = isStoryStage(storyProgress.stage)
      ? storyProgress.stage : 'acorda';
    const surfY = (x: number, z: number) => collision!.surfaceAt(x, z);
    storyAssets.update(dt, flight);
    // Balão de fala (build 68): quem está perto e tem o que dizer
    // na etapa atual. Cartão aberto esconde o balão.
    {
      const anchors = storyAssets.anchors();
      const near = (pt: { x: number; z: number }, r: number) =>
        Math.hypot(pt.x - flight.x, pt.z - flight.z) < r;
      let speech: { name: string; text: string } | null = null;
      let anchor: { x: number; y: number; z: number } | null = null;
      if (stage === 'acorda' && mode === 'landed') {
        speech = STORY_SPEECH.parceiro;
        anchor = { x: partner.x, y: partner.y + 1.1, z: partner.z };
      } else if ((stage === 'acorda' || stage === 'correio')
          && near(STORY_POINTS.correio, 42)) {
        speech = STORY_SPEECH.correio; anchor = anchors.correio;
      } else if (stage === 'pegar-carta'
          && near(STORY_POINTS.donaCida, 30)) {
        speech = STORY_SPEECH.donaCida; anchor = anchors.cida;
      } else if (stage === 'primeira-entregue'
          && near(STORY_POINTS.donaCida, 26)) {
        speech = STORY_SPEECH.donaCidaDepois; anchor = anchors.cida;
      } else if ((stage === 'entregar-carta'
            || stage === 'primeira-entregue')
          && near(STORY_POINTS.neto, 30)) {
        speech = STORY_SPEECH.neto; anchor = anchors.neto;
      }
      if (speech && anchor && !storyCard.cardOpen)
        speechBubble.show(speech.name, speech.text, anchor);
      else speechBubble.hide();
    }
    if (stage === 'acorda' && mode !== 'landed') {
      // Guiando: voa na frente rumo ao correio; se o jogador
      // ficar pra trás, circula esperando sobre o correio.
      const c = STORY_POINTS.correio;
      const playerDist = Math.hypot(c.x - flight.x, c.z - flight.z);
      const partnerDist = Math.hypot(c.x - partner.x, c.z - partner.z);
      if (partnerDist < 46 && playerDist > 170) {
        const a = simTime * 0.35;
        partner.update(dt, simTime,
          { x: c.x + Math.cos(a) * 42, y: 52, z: c.z + Math.sin(a) * 42,
            landed: false, sleeping: false }, surfY);
      } else {
        partner.update(dt, simTime,
          { x: c.x, y: 46, z: c.z, landed: playerDist < 60, sleeping: false }, surfY);
      }
    } else if (mode === 'landed') {
      partner.update(dt, simTime,
        { x: flight.x + 3.2, y: flight.y, z: flight.z + 1.5,
          landed: true, sleeping: idle.sleeping }, surfY);
    } else {
      const back = 9, side = 4.5;
      partner.update(dt, simTime, {
        x: flight.x - Math.sin(flight.heading) * back + Math.cos(flight.heading) * side,
        y: flight.y + 1.6,
        z: flight.z - Math.cos(flight.heading) * back - Math.sin(flight.heading) * side,
        landed: false, sleeping: false,
      }, surfY);
    }
  }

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
  if (qualityPrefs.mode === 'auto') quality.sample(dt, applyQuality);
  if (state.state === 'debug') {
    // Palco de debug: renderiza só na área livre entre os painéis.
    if (!modelViewer) return;
    const mv = modelViewer;
    mv.update(dt);
    const rect = mv.stageRect();
    renderer.setScissorTest(true);
    renderer.setViewport(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    renderer.setScissor(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    renderer.render(mv.scene, mv.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    return;
  }
  envTime += dt;
  mats.setTime(envTime);
  setWindTime(envTime);
  clouds.update(envTime,
    state.state === 'menu' || state.state === 'loading' ? 0 : flight.x,
    state.state === 'menu' || state.state === 'loading' ? 0 : flight.z);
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
    // Cartões de escolha com a ave 3D batendo asa (build 49).
    if (state.state === 'menu' && menu.screen === 'select')
      birdPreview.update(t, dt, menu.selection.birdId);
    camera.position.set(Math.sin(t * 0.05) * 90, 52, Math.cos(t * 0.05) * 90);
    camera.lookAt(0, 26, 0);
    bots?.update(dt, t, 0, 0, collision ?? undefined);
    renderer.render(scene, camera);
    return;
  }
  if (!bird || !collision || !streamer) { renderer.render(scene, camera); return; }

  streamer.update(flight.x, flight.z, flight.heading);
  const activeChunkKeys = streamer.activeChunkKeys;
  storyMarkers.update(envTime);
  speechBubble.update(camera);
  food.update(simTime, flight.x, flight.z);
  if (peds && qualityPrefs.traffic !== 'desligado') peds.update(dt * (qualityPrefs.traffic === 'baixo' ? 0.65 : 1), simTime, flight.x, flight.z, qualityPrefs.traffic === 'baixo' ? Math.max(quality.tier, 3) : quality.tier);
  { const dn = dayNight.update(envTime, timeOfDay, scene, sun, hemi); session.nightFactor = dn.nightFactor; }
  setDistrictBuildingsNightFactor(session.nightFactor);
  updateDistrictBuildingsSmoke(envTime);
  weather.update(dt, flight.x, flight.y, flight.z, weatherMode);
  if (dogs) dogs.update(dt, simTime, flight.x, flight.z);
  missions.update(dt, {
    simTime,
    x: flight.x,
    y: flight.y,
    z: flight.z,
    landed: mode === 'landed',
    isFreeMode: currentSel?.mode === 'livre',
    onDeliveryPinChanged: (tgt) => {
      if (session.activePin < 0) {
        mapPins = [{ x: tgt.x, z: tgt.z }];
        mapView.setPins(mapPins, -1);
      }
    },
  });
  if (streetProps && flight.y < 24 && simTime > session.lastStreetToastAt) {
    const nm = streetProps.streetNameAt(flight.x, flight.z);
    if (nm && nm !== session.lastStreetName) {
      session.lastStreetName = nm;
      session.lastStreetToastAt = simTime + 12;
      hud.toast(nm, simTime);
    }
  }
  if (mode === 'flying') {
    const dStep = Math.hypot(flight.x - session.lastMissionPosX, flight.z - session.lastMissionPosZ);
    if (dStep < 25) {
      session.missionDistAcc += dStep;
      if (session.missionDistAcc >= 25) {
        reportFreeMission('flyDist', Math.floor(session.missionDistAcc));
        session.missionDistAcc = 0;
      }
    }
    session.lastMissionPosX = flight.x;
    session.lastMissionPosZ = flight.z;
  }
  if (cars && qualityPrefs.traffic !== 'desligado') cars.update(dt * (qualityPrefs.traffic === 'baixo' ? 0.65 : 1), simTime, flight.x, flight.z,
    { x: flight.x, y: flight.y, z: flight.z, landed: mode === 'landed' },
    peds ? peds.crossingPositions() : [],
    streetProps ? (s) => streetProps!.signalBrakeScale(simTime, s.x, s.z, s.axis, s.dir, s.length ?? 4.3) : undefined,
    session.nightFactor);
  streetProps?.update(dt, {
    simTime, x: flight.x, z: flight.z, activeChunkKeys,
  });
  if (thermals && !isCat() && mode === 'flying') {
    const lift = thermals.update(dt, {
      simTime, x: flight.x, y: flight.y, z: flight.z, activeChunkKeys,
    });
    if (lift > 0) {
      flight.y += lift * dt;
      hunger.energy = Math.min(100, hunger.energy + 2.2 * dt);
      if (simTime > session.inThermalToastAt) {
        gameEvents.emit('thermal:entered', { lift });
        session.inThermalToastAt = simTime + 8;
      }
    }
  } else if (thermals) {
    thermals.update(dt, {
      simTime, x: flight.x, y: flight.y, z: flight.z, activeChunkKeys,
    });
  }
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
  if (isCat() && catTrans.active) {
    const e = catEaseOut(catTrans.t);
    bird.group.position.set(rx, ry, rz);
    bird.group.quaternion.copy(catTrans.q0).slerp(catTrans.q1, e);
  } else if (isCat() && catClimb.active) {
    const nx = catClimb.nx, nz = catClimb.nz;
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(-nz, 0, nx),
      new THREE.Vector3(nx, 0, nz),
      new THREE.Vector3(0, 1, 0)
    );
    // Compensa inner.position.y = -STAND_HEIGHT do catBirdAdapter ao longo da normal da parede
    const rollZ = input.turn * 0.32;
    const scratchShake = catClimb.sliding ? Math.sin(simTime * 28) * 0.07 : 0;
    const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, scratchShake, rollZ, 'YXZ'));
    const jitter = catClimb.sliding ? Math.sin(simTime * 38) * 0.018 : 0;
    bird.group.position.set(
      catClimb.wallX + nx * (STAND_HEIGHT + 0.02) + (-nz) * jitter,
      ry,
      catClimb.wallZ + nz * (STAND_HEIGHT + 0.02) + nx * jitter
    );
    bird.group.quaternion.setFromRotationMatrix(basis).multiply(tiltQ);
  } else {
    bird.group.position.set(rx, ry, rz);
    bird.group.rotation.set(-rPitch, rHeading, batHanging ? Math.PI : 0, 'YXZ');
  }
  const settle = touchdownSettle(settleRemaining, settleDuration, settleSpeed, simTime);
  bird.animate(simTime, playerPose({
    mode, flapping: flappingNow, flapAmount: flapEnvelope,
    bank: rBank, flare,
    crouch: takeoffStep.crouch, burst: takeoffStep.burst,
    burstProgress: takeoffStep.progress, startle: startleStep.factor,
    bonk: bonkStep.factor,
    squash: settle.squash, legStep: settle.legStep,
    peck: peckT >= 0 ? peckPoseAmount(peckT) : 0,
    speed: flight.speed, groundSpeed, walkPhase,
    swimming: swimmingNow, idlePose: idleStep.pose,
    dive: diveAmount,
    poop: poopAnimT >= 0
      ? Math.sin(Math.PI * Math.min(1, poopAnimT / 0.95)) : 0,
  }), dt);
  effects.updateFeathers(dt);
  effects.updateZzz(dt, simTime);
  effects.updateRipples(dt);
  const surf = surfaceWithCars(flight.x, flight.z, flight.y);
  effects.updateBlob(rx, flight.z, surf, flight.y);

  // Dica por contexto + botão Ciscar só na grama/terra (build 49).
  {
    const peckable = canPeckNow();
    touch.setPeckVisible(peckable);
    touch.setAirborne(mode === 'flying' || mode === 'landing');
    hud.setHint('', 'Pousado');
  }
  if (intro.active) {
    // Cena de entrada: câmera de frente e um pouco abaixo — atrás
    // da ave só céu. Ela chega rápido, passa perto e a câmera gira
    // ao redor até as costas dela, revelando a cidade.
    const f = { x: Math.sin(rHeading), z: Math.cos(rHeading) };
    const p = Math.min(1, intro.t / intro.dur);
    const swing = Math.max(0, (p - 0.52) / 0.48); // 0 de frente, 1 atrás
    const ease = swing * swing * (3 - 2 * swing);
    const angle = Math.PI * ease; // gira pelo lado direito
    const dist = p < 0.52 ? 26 - 19 * (p / 0.52) : 7 - 1.8 * ease;
    const dirX = f.x * Math.cos(angle) - f.z * Math.sin(angle);
    const dirZ = f.z * Math.cos(angle) + f.x * Math.sin(angle);
    camera.position.set(
      rx + dirX * dist,
      ry - 3.2 + 5.3 * ease + Math.sin(intro.t * 1.7) * 0.25,
      rz + dirZ * dist);
    camera.lookAt(rx + f.x * 6 * ease, ry + 0.4, rz + f.z * 6 * ease);
    const targetFov = 62 + 16 * Math.sin(Math.PI * Math.min(1, p * 1.15));
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = targetFov; camera.updateProjectionMatrix();
    }
    sound.setWind(flight.speed, true);
    renderer.render(scene, camera);
    return;
  }
  const catOnWall = isCat() && (catClimb.active || catTrans.active);
  const camHeading = catOnWall ? Math.atan2(-catClimb.nx, -catClimb.nz) : rHeading;
  const camPitch = catOnWall ? 0 : rPitch;
  const camLanded = catOnWall || mode === 'landed' || mode === 'falling';
  const CAM_BY_SPECIES: Record<string, { fly: number; ground: number; lookY: number }> = {
    pombo:   { fly: 3.4, ground: 2.3, lookY: 0.35 },
    corvo:   { fly: 3.7, ground: 2.5, lookY: 0.38 },
    gaivota: { fly: 4.1, ground: 2.7, lookY: 0.42 },
    galinha: { fly: 3.2, ground: 2.4, lookY: 0.40 },
    dragao:  { fly: 5.4, ground: 3.8, lookY: 0.68 },
    morcego: { fly: 3.3, ground: 2.2, lookY: 0.32 },
    gato:    { fly: 2.6, ground: 2.2, lookY: 0.28 },
  };
  const camSpec = CAM_BY_SPECIES[species.id] ?? CAM_BY_SPECIES.pombo;
  followCam.update(dt, { x: rx, y: ry, z: rz }, camHeading, camPitch, flight.speed,
    camLanded, {
      now: simTime,
      dist: camLanded ? camSpec.ground : camSpec.fly,
      lookY: camSpec.lookY,
      lookAhead: camLanded ? 0 : 0.8,
      alwaysBehind: catOnWall || (controlPrefs.autoRearCam && Boolean(input.boost || (input.pad?.connected && input.pad.rt > 0.25) || (controlPrefs.preset === 'twin-stick' && -input.joyRightY > 0.25))),
      walking: catOnWall || (controlPrefs.autoRearCam && Boolean(input.boost || (input.pad?.connected && input.pad.rt > 0.25) || (controlPrefs.preset === 'twin-stick' && -input.joyRightY > 0.25))),
      // Na escalada do gato, não deixa o teto do prédio puxar a câmera pra cima/dentro.
      groundAt: catOnWall
        ? (x, z) => collision!.surfaceAt(x, z, 0)
        : (x, z) => collision!.surfaceAt(x, z, flight.y + 6),
    });
  sound.setWind(flight.speed, mode !== 'landed');
  { // Som de trânsito distante + buzina ocasional (#9 / #18)
    const carsList = cars && qualityPrefs.traffic !== 'desligado' ? cars.snapshot() : [];
    const altFactor = Math.max(0.15, Math.min(1, 1 - (flight.y - 6) / 65));
    const trafficFactor = Math.min(1, carsList.length / 10);
    sound.setCityAmbient(altFactor * (0.25 + 0.75 * trafficFactor));
    if (simTime > honkAt && carsList.length > 0 && altFactor > 0.35) {
      for (const c of carsList) {
        const dx = c.x - flight.x, dz = c.z - flight.z;
        if (dx * dx + dz * dz < 26 * 26 && Math.abs((c as any).speed ?? 0) < 1.2) {
          sound.honk();
          honkAt = simTime + 7 + Math.random() * 8;
          break;
        }
      }
    }
  }
  hud.update(hunger.energy, hunger.hunger, session.score, flight.speed, flight.y - surf, mode === 'landed');
  hud.setCombo(comboLabel(combo, simTime));
  hud.tickToast(simTime);
  if (isStory()) {
    const stage = isStoryStage(storyProgress.stage) ? storyProgress.stage : 'acorda';
    const obj = storyObjective(stage);
    radar.updateTargets(obj ? [{
      x: obj.point.x, y: collision.surfaceAt(obj.point.x, obj.point.z) + 4,
      z: obj.point.z, color: '#ffd23f',
    }] : [], camera, flight.x, flight.z);
    if (obj) storyCard.setObjective(obj.text,
      Math.hypot(obj.point.x - flight.x, obj.point.z - flight.z),
      stage === 'entregar-carta');
  } else {
    radar.update(food.nearest(flight.x, flight.z, CONFIG.foodRadarRange, 5), camera, flight.x, flight.z);
  }
  // Minimapa a cada frame (build 47): antes redesenhava a cada 0,18 s
  // com a posição crua da simulação, andando em trancos enquanto o
  // jogo voava liso. Agora usa a mesma posição/rumo interpolados do
  // pássaro/câmera; o blit recortado é barato (world/minimap.ts).
  // Pausado ele já está desenhado e nada se move, então não redesenha.
  const activePinPoint = mapFilters.pins && session.activePin >= 0 ? mapPins[session.activePin] : null;
  if (state.state === 'flying' && currentManifest) {
    // Build 73: minimapa mostra o essencial do filtro ativo
    // (comida perto no Livre; ninho/correio, parceiro e POIs na
    // História) e a missão atual sempre, presa na borda do
    // círculo quando está fora do raio de visão.
    drawPlayerMinimap(minimapEl, currentManifest,
      { x: rx, z: rz, heading: rHeading },
      visibleMarkers(buildMapMarkers(5), mapFilters, { missionAlways: true }));
    if (activePinPoint) drawMinimapPin(minimapEl, { x: rx, z: rz, heading: rHeading }, activePinPoint);
  }
  if (activePinPoint) {
    const label = mapPins.length > 1 ? `Alfinete ${session.activePin + 1}/${mapPins.length}` : 'Alfinete';
    hud.setPin(`${label} · ${formatMapDistance(pinDistance({ x: rx, z: rz }, activePinPoint))}`,
      pinRelativeBearing({ x: rx, z: rz, heading: rHeading }, activePinPoint) * 180 / Math.PI);
  } else if (missions.deliveryPin) {
    const dp = missions.deliveryPin;
    hud.setPin(`${dp.label} · ${formatMapDistance(pinDistance({ x: rx, z: rz }, dp))}`,
      pinRelativeBearing({ x: rx, z: rz, heading: rHeading }, dp) * 180 / Math.PI);
  } else {
    hud.setPin(null);
  }
  hud.debug(debugOn
    ? `${BUILD_LABEL} · fps ${fps} · draw calls ${renderer.info.render.calls} · triângulos ${renderer.info.render.triangles.toLocaleString('pt-BR')}\nqualidade tier ${quality.tier} · pixelRatio ${renderer.getPixelRatio().toFixed(2)} · chunks ativos ${streamer.activeCount}/${(2 * CONFIG.streamKeepRadius + 1) ** 2} · dados ${streamer.dataMap.size}\ncidade ${currentManifest?.pattern} seed ${currentManifest?.seed} (${isFetchFallback() ? 'fallback memória' : 'JSON'}) · carros ${cars ? cars.snapshot().length : 0} · pedestres ${peds ? peds.snapshot().length : 0}\npos ${Math.round(flight.x)}, ${Math.round(flight.y)}, ${Math.round(flight.z)} · ${mode}${swimmingNow ? ' nadando' : ''} · idle ${idle.gesture ?? '-'} ${Math.round(idle.idleTime)}s${idle.sleeping ? ' dormindo' : ''} · cam yaw ${followCam.orbitYaw.toFixed(2)} zoom ${followCam.zoom.toFixed(2)}`
    : null);
  renderer.render(scene, camera);
}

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
    startGame({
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

new Loop(CONFIG.fixedStep, update, render).start();
