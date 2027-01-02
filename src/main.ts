// Boot + máquina de telas (menu -> carregando -> voando -> pausa).
// Simulação separada da renderização; aqui só orquestra os módulos.
import { createGameRuntime } from './gameplay/gameRuntime';
import type { GameRuntimeContext } from './gameplay/gameRuntimeContext';
import { createGameBootstrap } from './gameplay/gameBootstrap';
import { createGameQualityController } from './gameplay/gameQualityController';
import { createGameStoryController } from './gameplay/gameStoryController';
import {
  loadQualityPrefs, saveQualityPrefs as persistQualityPrefs,
  type QualityMode, type QualityPrefs, type TrafficMode, type ViewDistMode,
} from './ui/qualityPreferences';
import { registerGameProbe } from './debug/registerGameProbe';
import { createGameDebugController } from './debug/gameDebugController';
import { runDebugLaunchOptions } from './debug/debugLaunchOptions';
import { createControlSettingsPanel } from './ui/controlSettingsPanel';
import { createGamePauseController } from './ui/gamePauseController';
import { CONFIG, setCityCells } from './config';
import { Loop } from './core/loop';
import { GamepadInput, padActive } from './core/gamepad';
import { saveBestScore } from './core/save';
import { buildFlightSummary } from './core/flightSummary';
import { ALL_PATTERNS, PATTERNS } from './world/generator';
import { MODE_INFO, STORY_MAP, type GameMode } from './core/modes';
import { nearestStoryMarker } from './gameplay/storyMarkers';
import {
  STORY_POINTS, STORY_CARDS, STORY_SPEECH, defaultStoryProgress,
  isStoryStage, storyObjective, storyOnLanded, storySaturation,
  type StoryStage,
} from './gameplay/story';
import { correioBoxes, farolBoxes, CORREIO, FAROL } from './gameplay/storyAssets';
import { createFoodModel } from './gameplay/food';
import type { CityManifest } from './world/cityTypes';
import { ChunkStreamer } from './world/chunkStreamer';
import { Collision } from './world/collision';
import {
  drawPlayerMinimap, drawMinimapPin, pinDistance, pinRelativeBearing,
} from './world/minimap';
import {
  formatMapDistance, visibleMarkers,
} from './world/mapFilters';
import { createGameMapController } from './ui/gameMapController';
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
import { fetchManifest, cityDataFor, isFetchFallback, ensureGeneratedCityAsync } from './world/cityLoader';
import { applyQualitySettings } from './world/environment';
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
import type { AchievementId } from './gameplay/achievements';
import { EventBus } from './core/eventBus';
import { SessionState } from './core/sessionState';
import { CarRideController } from './gameplay/carRide';
import { createGameProgression } from './gameplay/gameProgression';
import { MissionCoordinator } from './gameplay/missionCoordinator';
import { resolveCircleBody, resolveObbBody, resolveBirdBody } from './gameplay/dynamicCollision';
import { isPointInsideOBB } from './gameplay/obb2d';
import type { MenuSelection } from './ui/menu';
import type { ModelViewer } from './debug/modelViewer';
import { DEBUG_MODELS } from './debug/catalog';
import { Hud } from './ui/hud';
import { controlHint, actionLabel, controlsModalHtml, controlsDeviceLabel } from './ui/controlHints';
import { createGameMenuController } from './ui/gameMenuController';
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

const {
  renderer, scene, camera, quality, resize, state, input, save, sound,
  mats, builder, followCam, hemi, sun, SUN_DIR, skyDome, clouds, worldEnv,
  farCity, effects, storyMarkers, partner, storyAssets, storyCard, speechBubble,
} = createGameBootstrap();
// Build 30: modelos são GLBs externos — preload no boot; bots só
// nascem com os GLBs prontos (menu aparece antes, sem travar).
let bots: Bots | null = null;
// Build 59: marcadores dos lugares reservados da História
// (ninho/parceiro/missões), só no mapa fixo.
let storyMarkerToastAt = 0;
let storyMarkerToastName = '';
// Build 67: história jogável — parceiro, cartão/objetivo e o
// milho na janela do neto depois da primeira entrega.
let debugController: ReturnType<typeof createGameDebugController> | null = null;
let storyProgress = defaultStoryProgress();
const isStory = () => currentSel?.mode === 'historia';
const storyController = createGameStoryController({
  scene,
  getCanvas: () => renderer.domElement as HTMLElement,
  isStory,
  getProgress: () => storyProgress,
  getCollision: () => collision,
  getFlight: () => flight,
  storyMarkers, storyCard, storyPoints: STORY_POINTS,
  isStoryStage, storyObjective, storySaturation,
  createMilhoGroup: () => new THREE.Group(),
  createFoodModel,
  createFlag: color => new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 1.1, 3),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }),
  ),
});
const {
  applyStorySaturation, refreshStoryObjective, spawnStoryMilho, clearStoryMilho,
} = storyController;

const assetsReady = preloadAssets((done, total) => {
  const el = document.getElementById('assets-progress');
  if (el) el.textContent = done < total
    ? `Carregando modelos… ${done}/${total}` : '';
}).then(() => {
  bots = new Bots(10); scene.add(bots.group);
  clouds.build();
  // Debug pode ter sido selecionado antes do preload: troca o
  // estado "carregando" pelo modelo real (build 31).
  debugController?.modelViewer?.refreshAfterAssets();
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
const qualityPrefs: QualityPrefs = loadQualityPrefs();
function saveQualityPrefs() {
  persistQualityPrefs(qualityPrefs);
}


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
const qualityController = createGameQualityController({
  camera, scene, quality, qualityPrefs, applyQuality,
  getCars: () => cars, getPedestrians: () => peds,
});
const { applyQualityPrefs } = qualityController;
applyQualityPrefs();
let streetProps: StreetPropsManager | null = null;
let thermals: ThermalSystem | null = null;
const session = new SessionState();
const dayNight = new DayNightCycle();
const weather = new WeatherSystem();
scene.add(weather.group);
let dogs: DogSystem | null = null;
const gameEvents = new EventBus();
const missions = new MissionCoordinator(gameEvents);
const carRide = new CarRideController();
let progressionController: ReturnType<typeof createGameProgression> | null = null;
function progressionOrThrow() {
  if (!progressionController) throw new Error('game progression has not been initialized');
  return progressionController;
}
function grantAchievement(id: AchievementId) {
  progressionOrThrow().grantAchievement(id);
}
let timeOfDay: TimeOfDayMode = 'auto';
let weatherMode: WeatherMode = 'limpo';
function reportFreeMission(event: 'flyDist' | 'perch' | 'thermal' | 'bath' | 'photo' | 'land', amount = 1) {
  progressionOrThrow().reportFreeMission(event, amount);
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
const pauseEl = $('pause');
function saveCurrentBest() {
  if (currentSel) saveBestScore(save, session.score);
}
const pauseController = createGamePauseController({
  state, sound, saveCurrentBest, reportFreeMission, grantAchievement,
  getSpeciesId: () => species.id,
  captureImage: () => {
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  },
});
const {
  pauseGame, resumeGame, syncMuteButton, exitPhotoMode,
} = pauseController;
const hud = new Hud(document.body, () => pauseGame(), () => mapController.cycleMapPin());
progressionController = createGameProgression({
  events: gameEvents, session, sound,
  getHud: () => hud, getHunger: () => hunger, getSimTime: () => simTime,
  saveCurrentBest,
});
const mapController = createGameMapController({
  state, input, session,
  getManifest: () => currentManifest,
  getSelection: () => currentSel,
  getFlight: () => flight,
  isStory,
  getStoryProgress: () => storyProgress,
  partner, food, foodRadarRange: CONFIG.foodRadarRange, foodColor: FOOD_COLOR, foodLabel: FOOD_LABEL,
  hud, resumeGame,
});
const {
  mapView, minimapEl, clearMapPins, selectMapPin, buildMapMarkers, openMap, closeMap,
} = mapController;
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
const menuController = createGameMenuController({
  save,
  startGame: selection => { void gameRuntime.startGame(selection); },
  ensureGeneratedCityAsync, fetchManifest,
  openDebug, assetsReady, resize,
  getHud: () => hud, getSimTime: () => simTime,
});
const { menu, birdPreview, tutorial } = menuController;

debugController = createGameDebugController({ state, input, menu, assetsReady });
function debugControllerOrThrow() {
  if (!debugController) throw new Error('debug controller has not been initialized');
  return debugController;
}
function ensureModelViewer(): Promise<ModelViewer> {
  return debugControllerOrThrow().ensureModelViewer();
}
function openDebug(returnTo: 'menu' | 'paused'): Promise<void> {
  return debugControllerOrThrow().openDebug(returnTo);
}
function closeDebug(): void {
  debugControllerOrThrow().closeDebug();
}

setupOrbitControls({
  followCam, canvas: renderer.domElement,
  isFlying: () => state.state === 'flying',
});

$('btn-pause-map').addEventListener('click', () => openMap());
createControlSettingsPanel({
  input, menu, touch, controlPrefs, qualityPrefs, saveQualityPrefs, applyQualityPrefs,
  getTimeOfDay: () => timeOfDay, setTimeOfDay: value => { timeOfDay = value; },
  getWeatherMode: () => weatherMode, setWeatherMode: value => { weatherMode = value; },
  missions, isCat, getFlight: () => flight, hud, getSimTime: () => simTime,
});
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

$('btn-skip-intro').addEventListener('click', () => gameRuntime.finishIntro());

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
runDebugLaunchOptions({
  search: location.search, hash: location.hash, storyPatternId: STORY_MAP.patternId,
  patterns: ALL_PATTERNS,
  startGame: (selection, options) => gameRuntime.startGame(selection, options),
  getFlight: () => flight,
  setPreviousFlight: value => { prevFlight = value; },
  followCam, pauseGame, openDebug, ensureModelViewer,
});

// Build 53: fechar a aba, trocar de aba ou sair pelo histórico (bfcache)
// grava o recorde pendente antes de a página sumir.
window.addEventListener('pagehide', () => saveCurrentBest());
window.addEventListener('beforeunload', () => saveCurrentBest());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveCurrentBest();
});



function createGameRuntimeContext(): GameRuntimeContext {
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
    get mapFilters() { return mapController.mapFilters; },
    set mapFilters(value: typeof mapController.mapFilters) { mapController.mapFilters = value; },
    get mapPins() { return mapController.mapPins; },
    set mapPins(value: typeof mapController.mapPins) { mapController.mapPins = value; },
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
    get modelViewer() { return debugControllerOrThrow().modelViewer; },
    set modelViewer(value: ModelViewer | null) { debugControllerOrThrow().modelViewer = value; },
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
    get photoMode() { return pauseController.photoMode; },
    set photoMode(value: boolean) { pauseController.photoMode = value; },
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

const runtimeContext = createGameRuntimeContext();
gameRuntime = createGameRuntime(runtimeContext);
registerGameProbe(runtimeContext, gameRuntime);
new Loop(CONFIG.fixedStep, gameRuntime.update, gameRuntime.render).start();
