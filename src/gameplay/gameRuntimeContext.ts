import type { createGameRuntime } from "../gameplay/gameRuntime";
import type { registerGameProbe } from "../debug/registerGameProbe";
import type { CONFIG, setCityCells } from "../config";
import type { Loop } from "../core/loop";
import type { StateMachine } from "../core/state";
import type { Input } from "../core/input";
import type { GamepadInput, padActive } from "../core/gamepad";
import type { Save, exportSaveJson, saveBestScore } from "../core/save";
import type { buildFlightSummary } from "../core/flightSummary";
import type { Quality } from "../core/quality";
import type { ALL_PATTERNS, PATTERNS } from "../world/generator";
import type { MODE_INFO, STORY_MAP, GameMode } from "../core/modes";
import type { StoryMarkers, nearestStoryMarker } from "../gameplay/storyMarkers";
import type { STORY_POINTS, STORY_CARDS, STORY_SPEECH, defaultStoryProgress, isStoryStage, storyObjective, storyOnLanded, storySaturation, StoryStage } from "../gameplay/story";
import type { Partner } from "../gameplay/partner";
import type { StoryAssets, correioBoxes, farolBoxes, CORREIO, FAROL } from "../gameplay/storyAssets";
import type { StoryCard } from "../ui/storyCard";
import type { SpeechBubble } from "../ui/speechBubble";
import type { createFoodModel } from "../gameplay/food";
import type { CityManifest } from "../world/cityTypes";
import type { Materials } from "../world/materials";
import type { ChunkBuilder } from "../world/chunkBuilder";
import type { ChunkStreamer } from "../world/chunkStreamer";
import type { Collision } from "../world/collision";
import type { drawPlayerMinimap, drawMinimapPin, pinDistance, pinRelativeBearing, nextMapPinIndex, MapPin } from "../world/minimap";
import type { defaultMapFilters, formatMapDistance, poiFilterId, visibleMarkers, MapFilters, MapMarker } from "../world/mapFilters";
import type { MapView } from "../ui/mapView";
import type { speciesById, Species } from "../birds/species";
import type { BirdModel } from "../birds/birdModel";
import type { createBirdModel } from "../birds/birdModel";
import type { newFlight, stepFlight, stepHover, lerpAngle, FlightState } from "../birds/flight";
import type { stepGround, STAND_HEIGHT } from "../birds/ground";
import type { flareAmountFor, applyLandingFlare, createTakeoffState, startTakeoff, stepTakeoff, createStartleState, detectStartleThreat, startleReady, triggerStartle, stepStartle, rearmStartle, touchdownSettle, playerPose, stepWalkPhase, createFlapGlide, stepFlapGlide, createBonkState, triggerBonk, stepBonk } from "../birds/animation";
import type { createIdleState, stepIdle, forceSleep, triggerGesture } from "../birds/idle";
import type { BUILD_LABEL } from "../core/version";
import type { fetchManifest, cityDataFor, isFetchFallback, ensureGeneratedCityAsync, parseCityKey } from "../world/cityLoader";
import type { createLightingAndSky, createHeroEnvironment, CloudLayer, WorldEnvironment, applyQualitySettings } from "../world/environment";
import type { FarCity } from "../world/farCity";
import type { BirdEffects } from "../gameplay/effects";
import type { setupOrbitControls } from "../camera/orbitControls";
import type { Bots } from "../birds/bots";
import type { Hunger } from "../gameplay/hunger";
import type { FoodSystem, FOOD_COLOR, FOOD_LABEL } from "../gameplay/food";
import type { PoopSystem } from "../gameplay/poop";
import type { createComboState, registerPoopHit, comboLabel } from "../gameplay/combo";
import type { Radar } from "../gameplay/radar";
import type { Pedestrians } from "../gameplay/pedestrians";
import type { Cars } from "../gameplay/cars";
import type { StreetPropsManager } from "../world/streetProps";
import type { ThermalSystem } from "../world/thermals";
import type { DayNightCycle, TimeOfDayMode } from "../world/dayNight";
import type { setDistrictBuildingsNightFactor, updateDistrictBuildingsSmoke } from "../world/districtBuildings";
import type { WeatherSystem, WeatherMode } from "../world/weather";
import type { DogSystem } from "../gameplay/dogModel";
import type { FreeMissionTracker } from "../gameplay/freeMissions";
import type { AchievementTracker, AchievementId } from "../gameplay/achievements";
import type { EventBus } from "../core/eventBus";
import type { SessionState } from "../core/sessionState";
import type { CarRideController } from "../gameplay/carRide";
import type { MissionCoordinator } from "../gameplay/missionCoordinator";
import type { resolveCircleBody, resolveObbBody, resolveBirdBody } from "../gameplay/dynamicCollision";
import type { isPointInsideOBB } from "../gameplay/obb2d";
import type { FollowCamera } from "../camera/followCamera";
import type { Sound } from "../audio/sound";
import type { Menu, MenuSelection } from "../ui/menu";
import type { ModelViewer } from "../debug/modelViewer";
import type { DEBUG_MODELS } from "../debug/catalog";
import type { Hud } from "../ui/hud";
import type { controlHint, actionLabel, controlsModalHtml, controlsDeviceLabel } from "../ui/controlHints";
import type { Tutorial } from "../ui/tutorial";
import type { BirdPreview } from "../ui/birdPreview";
import type { wireFullscreenButtons } from "../ui/fullscreen";
import type { registerServiceWorker } from "../ui/pwa";
import type { canPeckCell, rollWorm, peckPoseAmount, PECK_DURATION, PECK_COOLDOWN, WORM_SCORE, WORM_HUNGER } from "../gameplay/peck";
import type { TouchControls, TouchActionId } from "../ui/touchControls";
import type { loadControlPrefs, saveControlPrefs, CONTROL_PRESETS, ControlPrefs } from "../ui/controlPresets";
import type { preloadAssets, assetsError, ASSET_NAMES, assetLoaded, setWindTime, instancedAssetMesh, finishInstanced } from "../assets/glbAssets";
import type { QualityPrefs } from "../ui/qualityPreferences";

export interface GameRuntimeContext {
  "$": (id: string) => HTMLElement;
  "applyLandingFlare": (s: FlightState, flare: number, dt: number) => void;
  "applyQuality": (q: { pixelRatio: number; shadowSize: number; cloudScale: number; }) => void;
  "applyStorySaturation": () => void;
  "assetsReady": Promise<void>;
  "batHanging": boolean;
  "bird": BirdModel | null;
  "birdPreview": BirdPreview;
  "birdRadius": () => number;
  "bonk": import("../birds/animation").BonkState;
  "bonkStep": import("../birds/animation").BonkStep;
  "bots": Bots | null;
  "BUILD_LABEL": string;
  "builder": ChunkBuilder;
  "buildMapMarkers": (foodCount: number) => MapMarker[];
  "camera": any;
  "canPeckCell": (cell: string) => boolean;
  "carRide": CarRideController;
  "cars": Cars | null;
  "Cars": typeof Cars;
  "catClimb": { active: boolean; nx: number; nz: number; roofY: number; yaw: number; wallX: number; wallZ: number; minX: number; maxX: number; minZ: number; maxZ: number; idleT: number; sliding: boolean; };
  "catEaseOut": (t: number) => number;
  "catTrans": { active: boolean; kind: "mount" | "mantle"; t: number; dur: number; p0: any; p1: any; p2: any; q0: any; q1: any; };
  "catWallQuat": (nx: number, nz: number) => any;
  "catYawQuat": (yaw: number) => any;
  "ChunkStreamer": typeof ChunkStreamer;
  "cityDataFor": (sel: MenuSelection, manifest: CityManifest) => import("../world/cityTypes").CityData;
  "clearMapPins": () => void;
  "clearStoryMilho": () => void;
  "closeDebug": () => void;
  "closeMap": () => void;
  "clouds": CloudLayer;
  "collision": Collision | null;
  "Collision": typeof Collision;
  "combo": import("./combo").ComboState;
  "comboLabel": (state: import("./combo").ComboState, now: number) => string | null;
  "CONFIG": { cellSize: number; cityCells: number; chunkCells: number; streamRadius: number; streamKeepRadius: number; buildBudgetMs: number; maxPixelRatio: number; fixedStep: number; fogNear: number; fogFar: number; npcRadius: number; foodRadarRange: number; prefetchConcurrency: number; prefetchWindowChunks: number; prefetchEvictMarginChunks: number; };
  "controlPrefs": ControlPrefs;
  "CORREIO": { x: number; z: number; heading: number; halfW: number; halfD: number; roofY: number; height: number; };
  "correioBoxes": (groundY?: number) => import("../world/collision").Box[];
  "createBirdModel": (sp: Species, opts?: import("../birds/birdModel").BirdModelOptions) => BirdModel;
  "createComboState": () => import("./combo").ComboState;
  "currentManifest": CityManifest | null;
  "currentSel": MenuSelection | null;
  "dayNight": DayNightCycle;
  "debugOn": boolean;
  "defaultStoryProgress": () => import("../core/save").StoryProgress;
  "detectStartleThreat": (s: FlightState, boxes: import("../birds/animation").WallBox[], mode: string) => import("../birds/animation").StartleThreat | null;
  "diveAmount": number;
  "dogs": DogSystem | null;
  "DogSystem": typeof DogSystem;
  "drawMinimapPin": (canvas: HTMLCanvasElement, player: import("../world/minimap").MapPlayer, pin: MapPin) => void;
  "drawPlayerMinimap": (canvas: HTMLCanvasElement, manifest: CityManifest, player: import("../world/minimap").MapPlayer, markers?: readonly MapMarker[]) => void;
  "dynamicHitAt": number;
  "effects": BirdEffects;
  "ensureGeneratedCityAsync": (patternId: string, seed: string) => Promise<CityManifest | null>;
  "envTime": number;
  "exitPhotoMode": () => void;
  "farCity": FarCity;
  "FAROL": { x: number; z: number; heading: number; galleryY: number; lampY: number; height: number; };
  "farolBoxes": (groundY?: number) => import("../world/collision").Box[];
  "fetchManifest": (patternId: string) => Promise<CityManifest>;
  "flapCycle": import("../birds/animation").FlapGlideState;
  "flapEnvelope": number;
  "flapPhysics": number;
  "flappingNow": boolean;
  "flapSoundAt": number;
  "flapTakeoffArmed": boolean;
  "flare": number;
  "flareAmountFor": (heightAbove: number, vy: number) => number;
  "flight": FlightState;
  "followCam": FollowCamera;
  "food": FoodSystem;
  "FOOD_LABEL": Record<string, string>;
  "formatMapDistance": (meters: number) => string;
  "fps": number;
  "fpsCount": number;
  "fpsTime": number;
  "gameEvents": EventBus;
  "gamepad": GamepadInput;
  "grantAchievement": (id: AchievementId) => void;
  "groundSpeed": number;
  "groundSurface": { surfaceAt: (x: number, z: number, refY?: number) => number; blockedAt: (x: number, z: number, feet: number) => boolean; };
  "hasFlownOnce": boolean;
  "hemi": any;
  "honkAt": number;
  "hovering": boolean;
  "hud": Hud;
  "hunger": Hunger;
  "Hunger": typeof Hunger;
  "idle": import("../birds/idle").IdleState;
  "idleStep": import("../birds/idle").IdleStep;
  "input": Input;
  "intro": { active: boolean; t: number; dur: number; };
  "isCat": () => boolean;
  "isFetchFallback": () => boolean;
  "isPointInsideOBB": (px: number, pz: number, obb: import("./obb2d").Obb2D, margin?: number) => boolean;
  "isStory": () => boolean;
  "isStoryStage": (v: unknown) => v is StoryStage;
  "landedOnPerch": boolean;
  "landingApproach": boolean;
  "lerpAngle": (a: number, b: number, t: number) => number;
  "mapFilters": MapFilters;
  "mapPins": MapPin[];
  "mapView": MapView;
  "mats": Materials;
  "meals": number;
  "menu": Menu;
  "minimapEl": HTMLCanvasElement;
  "missions": MissionCoordinator;
  "mode": "flying" | "landing" | "landed" | "falling";
  "MODE_INFO": Record<GameMode, import("../core/modes").ModeInfo>;
  "modelViewer": ModelViewer | null;
  "nearestStoryMarker": (markers: import("./storyMarkers").StoryMarker[], x: number, z: number, radius: number) => import("./storyMarkers").StoryMarker | null;
  "newFlight": (x: number, y: number, z: number, heading: number) => FlightState;
  "openDebug": (returnTo: "menu" | "paused") => Promise<void>;
  "padActive": (p: import("../core/gamepad").PadState) => boolean;
  "padCamDragging": boolean;
  "partner": Partner;
  "pauseGame": () => void;
  "PECK_COOLDOWN": number;
  "PECK_DURATION": number;
  "peckCooldown": number;
  "peckPoseAmount": (elapsed: number, duration?: number) => number;
  "peckT": number;
  "Pedestrians": typeof Pedestrians;
  "peds": Pedestrians | null;
  "photoMode": boolean;
  "pinDistance": (player: { x: number; z: number; }, pin: MapPin) => number;
  "pinRelativeBearing": (player: import("../world/minimap").MapPlayer, pin: MapPin) => number;
  "playerPose": (p: import("../birds/animation").PlayerPoseInput) => import("../birds/animation").BirdPose;
  "poop": PoopSystem;
  "poopAnimT": number;
  "poopHits": number;
  "prevFlight": FlightState;
  "prevGroundX": number;
  "prevGroundZ": number;
  "quality": Quality;
  "qualityPrefs": QualityPrefs;
  "radar": Radar;
  "rearmStartle": (state: import("../birds/animation").StartleState, boxes: import("../birds/animation").WallBox[], x: number, z: number) => void;
  "refreshStoryObjective": () => void;
  "registerPoopHit": (state: import("./combo").ComboState, basePoints: number, now: number) => import("./combo").PoopComboHit;
  "renderer": any;
  "reportFreeMission": (event: "flyDist" | "perch" | "thermal" | "bath" | "photo" | "land", amount?: number) => void;
  "resolveBirdBody": (s: FlightState, other: { x: number; y: number; z: number; }, radius: number, dt: number) => import("./dynamicCollision").PushResult;
  "resolveCircleBody": (s: FlightState, body: import("./dynamicCollision").CircleBody, birdRadius: number, dt: number) => import("./dynamicCollision").PushResult;
  "resolveObbBody": (s: FlightState, body: import("./obb2d").Obb2D & { h: number; }, birdRadius: number, dt: number) => import("./dynamicCollision").PushResult;
  "resumeGame": () => void;
  "rippleAt": number;
  "rollWorm": (rng?: () => number) => boolean;
  "save": Save;
  "saveCurrentBest": () => void;
  "scene": any;
  "scratchSoundAt": number;
  "session": SessionState;
  "setCityCells": (cells: number) => void;
  "setDistrictBuildingsNightFactor": (nightFactor: number) => void;
  "settleDuration": number;
  "settleRemaining": number;
  "settleSpeed": number;
  "setWindTime": (t: number) => void;
  "simTime": number;
  "skyDome": any;
  "sleepSoundAt": number;
  "sound": Sound;
  "spawnStoryMilho": () => void;
  "species": Species;
  "speciesById": (id: string) => Species;
  "speechBubble": SpeechBubble;
  "STAND_HEIGHT": number;
  "startle": import("../birds/animation").StartleState;
  "startleReady": (state: import("../birds/animation").StartleState) => boolean;
  "startleStep": import("../birds/animation").StartleStep;
  "startTakeoff": (state: import("../birds/animation").TakeoffState, fromGround: boolean) => void;
  "state": StateMachine;
  "stepBonk": (state: import("../birds/animation").BonkState, dt: number) => import("../birds/animation").BonkStep;
  "stepFlapGlide": (st: import("../birds/animation").FlapGlideState, rhythm: import("../birds/animation").FlapRhythm, ctx: import("../birds/animation").FlapGlideContext, dt: number) => import("../birds/animation").FlapGlideStep;
  "stepFlight": (s: FlightState, input: import("../birds/flight").FlightInput, sp: Species, dt: number, energy: number) => boolean;
  "stepGround": (s: FlightState, mode: import("../birds/ground").GroundMode, turn: number, walk: number, surf: import("../birds/ground").GroundSurface, dt: number, walkSpeed?: number) => import("../birds/ground").GroundMode;
  "stepHover": (s: FlightState, input: import("../birds/flight").FlightInput, sp: Species, dt: number) => boolean;
  "stepIdle": (state: import("../birds/idle").IdleState, dt: number, ctx: import("../birds/idle").IdleContext) => import("../birds/idle").IdleStep;
  "stepSoundAt": number;
  "stepStartle": (state: import("../birds/animation").StartleState, dt: number) => import("../birds/animation").StartleStep;
  "stepTakeoff": (state: import("../birds/animation").TakeoffState, dt: number) => import("../birds/animation").TakeoffStep;
  "stepWalkPhase": (phase: number, speed: number, dt: number) => number;
  "STORY_CARDS": Record<string, { title: string; text: string; button: string; }>;
  "STORY_POINTS": Record<string, import("./story").StoryPoint>;
  "STORY_SPEECH": Record<string, { name: string; text: string; }>;
  "storyAssets": StoryAssets;
  "storyCard": StoryCard;
  "storyMarkers": StoryMarkers;
  "storyMarkerToastAt": number;
  "storyMarkerToastName": string;
  "storyObjective": (stage: StoryStage | string) => { point: import("./story").StoryPoint; text: string; } | null;
  "storyOnLanded": (progress: import("../core/save").StoryProgress, x: number, z: number) => { progress: import("../core/save").StoryProgress; event: import("./story").StoryEvent; };
  "storyProgress": import("../core/save").StoryProgress;
  "streamer": ChunkStreamer | null;
  "streetProps": StreetPropsManager | null;
  "StreetPropsManager": typeof StreetPropsManager;
  "sun": any;
  "SUN_DIR": any;
  "swimmingNow": boolean;
  "swimSoundAt": number;
  "syncMuteButton": () => void;
  "takeoff": import("../birds/animation").TakeoffState;
  "takeoffStep": import("../birds/animation").TakeoffStep;
  "thermals": ThermalSystem | null;
  "ThermalSystem": typeof ThermalSystem;
  "timeOfDay": TimeOfDayMode;
  "touch": TouchControls;
  "touchdownSettle": (remaining: number, duration: number, speed: number, t: number) => { squash: number; legStep: number; };
  "triggerBonk": (state: import("../birds/animation").BonkState, impactSpeed: number, nx: number, nz: number, s: FlightState) => number;
  "triggerManualAction": (id: TouchActionId) => void;
  "triggerStartle": (state: import("../birds/animation").StartleState, threat: import("../birds/animation").StartleThreat, s: FlightState) => void;
  "tutorial": Tutorial;
  "updateDistrictBuildingsSmoke": (t: number) => void;
  "visibleMarkers": (markers: readonly MapMarker[], filters: MapFilters, opts?: { missionAlways?: boolean; }) => MapMarker[];
  "walkPhase": number;
  "weather": WeatherSystem;
  "weatherMode": WeatherMode;
  "worldEnv": WorldEnvironment;
  "WORM_HUNGER": number;
  "WORM_SCORE": number;
  "zzzAt": number;
  "ALL_PATTERNS": Record<string, import("../world/generator").CityPattern>;
  "ASSET_NAMES": readonly [];
  "assetLoaded": (name: string) => boolean;
  "assetsError": string;
  "DEBUG_MODELS": import("../debug/catalog").DebugModel[];
  "ensureModelViewer": () => Promise<ModelViewer>;
  "forceSleep": (state: import("../birds/idle").IdleState) => void;
  "openMap": () => void;
  "PATTERNS": Record<string, import("../world/generator").CityPattern>;
  "selectMapPin": (index: number) => void;
  "STORY_MAP": { readonly patternId: "historia"; readonly name: "Cidade Grande"; readonly seed: "historia-01"; readonly cells: 2304; readonly sizeMeters: 9216; readonly chunksPerSide: 72; readonly chunks: 5184; };
}

export type GameSessionContext = Pick<GameRuntimeContext,
  "$" | "CONFIG" | "CORREIO" | "Cars" |
  "ChunkStreamer" | "Collision" | "DogSystem" | "FAROL" |
  "Hunger" | "MODE_INFO" | "Pedestrians" | "STAND_HEIGHT" |
  "STORY_CARDS" | "STORY_POINTS" | "StreetPropsManager" | "ThermalSystem" |
  "applyStorySaturation" | "assetsReady" | "bird" | "bonk" |
  "bots" | "builder" | "carRide" | "cars" |
  "catClimb" | "catTrans" | "cityDataFor" | "clearMapPins" |
  "clearStoryMilho" | "collision" | "combo" | "correioBoxes" |
  "createBirdModel" | "createComboState" | "currentManifest" | "currentSel" |
  "defaultStoryProgress" | "dogs" | "effects" | "ensureGeneratedCityAsync" |
  "farCity" | "farolBoxes" | "fetchManifest" | "flapCycle" |
  "flapEnvelope" | "flapPhysics" | "flapTakeoffArmed" | "flare" |
  "flight" | "followCam" | "food" | "groundSpeed" |
  "hasFlownOnce" | "hud" | "hunger" | "idle" |
  "input" | "intro" | "isCat" | "isStoryStage" |
  "landingApproach" | "meals" | "menu" | "minimapEl" |
  "missions" | "mode" | "newFlight" | "partner" |
  "peckCooldown" | "peckT" | "peds" | "poop" |
  "poopHits" | "prevFlight" | "prevGroundX" | "prevGroundZ" |
  "refreshStoryObjective" | "save" | "scene" | "session" |
  "setCityCells" | "settleRemaining" | "settleSpeed" | "simTime" |
  "sound" | "spawnStoryMilho" | "species" | "speciesById" |
  "speechBubble" | "startle" | "state" | "storyAssets" |
  "storyCard" | "storyMarkerToastName" | "storyMarkers" | "storyProgress" |
  "streamer" | "streetProps" | "swimmingNow" | "takeoff" |
  "thermals" | "touch" | "walkPhase" | "worldEnv"
>;

export type GameActionsContext = Pick<GameRuntimeContext,
  "$" | "PECK_COOLDOWN" | "WORM_HUNGER" | "WORM_SCORE" |
  "batHanging" | "bird" | "canPeckCell" | "cars" |
  "catClimb" | "collision" | "combo" | "currentSel" |
  "flight" | "followCam" | "hovering" | "hud" |
  "hunger" | "idle" | "input" | "intro" |
  "isCat" | "isPointInsideOBB" | "isStory" | "landingApproach" |
  "meals" | "minimapEl" | "mode" | "peckCooldown" |
  "peckT" | "poop" | "poopAnimT" | "poopHits" |
  "prevFlight" | "registerPoopHit" | "rollWorm" | "save" |
  "session" | "settleRemaining" | "simTime" | "sound" |
  "species" | "startTakeoff" | "state" | "swimmingNow" |
  "takeoff" | "touch" | "tutorial"
>;

export type GameSimulationContext = Pick<GameRuntimeContext,
  "FOOD_LABEL" | "PECK_DURATION" | "STAND_HEIGHT" | "STORY_CARDS" |
  "STORY_POINTS" | "STORY_SPEECH" | "applyLandingFlare" | "applyStorySaturation" |
  "batHanging" | "bird" | "birdRadius" | "bonk" |
  "bonkStep" | "bots" | "carRide" | "cars" |
  "catClimb" | "catEaseOut" | "catTrans" | "catWallQuat" |
  "catYawQuat" | "closeDebug" | "closeMap" | "collision" |
  "controlPrefs" | "currentManifest" | "currentSel" | "debugOn" |
  "detectStartleThreat" | "diveAmount" | "dynamicHitAt" | "effects" |
  "exitPhotoMode" | "flapCycle" | "flapEnvelope" | "flapPhysics" |
  "flapSoundAt" | "flapTakeoffArmed" | "flappingNow" | "flare" |
  "flareAmountFor" | "flight" | "followCam" | "food" |
  "gameEvents" | "gamepad" | "grantAchievement" | "groundSpeed" |
  "groundSurface" | "hovering" | "hud" | "hunger" |
  "idle" | "idleStep" | "input" | "intro" |
  "isCat" | "isPointInsideOBB" | "isStory" | "isStoryStage" |
  "landedOnPerch" | "landingApproach" | "mapView" | "meals" |
  "menu" | "mode" | "nearestStoryMarker" | "openDebug" |
  "padActive" | "padCamDragging" | "partner" | "pauseGame" |
  "peckCooldown" | "peckT" | "peds" | "photoMode" |
  "poop" | "poopAnimT" | "prevFlight" | "prevGroundX" |
  "prevGroundZ" | "rearmStartle" | "refreshStoryObjective" | "reportFreeMission" |
  "resolveBirdBody" | "resolveCircleBody" | "resolveObbBody" | "resumeGame" |
  "rippleAt" | "save" | "saveCurrentBest" | "scratchSoundAt" |
  "session" | "settleDuration" | "settleRemaining" | "settleSpeed" |
  "simTime" | "sleepSoundAt" | "sound" | "spawnStoryMilho" |
  "species" | "speechBubble" | "startTakeoff" | "startle" |
  "startleReady" | "startleStep" | "state" | "stepBonk" |
  "stepFlapGlide" | "stepFlight" | "stepGround" | "stepHover" |
  "stepIdle" | "stepSoundAt" | "stepStartle" | "stepTakeoff" |
  "stepWalkPhase" | "storyAssets" | "storyCard" | "storyMarkerToastAt" |
  "storyMarkerToastName" | "storyMarkers" | "storyOnLanded" | "storyProgress" |
  "swimSoundAt" | "swimmingNow" | "syncMuteButton" | "takeoff" |
  "takeoffStep" | "triggerBonk" | "triggerManualAction" | "triggerStartle" |
  "tutorial" | "walkPhase" | "zzzAt"
>;

export type GameRendererContext = Pick<GameRuntimeContext,
  "BUILD_LABEL" | "CONFIG" | "STAND_HEIGHT" | "SUN_DIR" |
  "applyQuality" | "batHanging" | "bird" | "birdPreview" |
  "bonkStep" | "bots" | "buildMapMarkers" | "camera" |
  "cars" | "catClimb" | "catEaseOut" | "catTrans" |
  "clouds" | "collision" | "combo" | "comboLabel" |
  "controlPrefs" | "currentManifest" | "currentSel" | "dayNight" |
  "debugOn" | "diveAmount" | "dogs" | "drawMinimapPin" |
  "drawPlayerMinimap" | "effects" | "envTime" | "flapEnvelope" |
  "flappingNow" | "flare" | "flight" | "followCam" |
  "food" | "formatMapDistance" | "fps" | "fpsCount" |
  "fpsTime" | "gameEvents" | "groundSpeed" | "hemi" |
  "honkAt" | "hud" | "hunger" | "idle" |
  "idleStep" | "input" | "intro" | "isCat" |
  "isFetchFallback" | "isStory" | "isStoryStage" | "lerpAngle" |
  "mapFilters" | "mapPins" | "mapView" | "mats" |
  "menu" | "minimapEl" | "missions" | "mode" |
  "modelViewer" | "peckPoseAmount" | "peckT" | "peds" |
  "pinDistance" | "pinRelativeBearing" | "playerPose" | "poopAnimT" |
  "prevFlight" | "quality" | "qualityPrefs" | "radar" |
  "renderer" | "reportFreeMission" | "scene" | "session" |
  "setDistrictBuildingsNightFactor" | "setWindTime" | "settleDuration" | "settleRemaining" |
  "settleSpeed" | "simTime" | "skyDome" | "sound" |
  "species" | "speechBubble" | "startleStep" | "state" |
  "storyCard" | "storyMarkers" | "storyObjective" | "storyProgress" |
  "streamer" | "streetProps" | "sun" | "swimmingNow" |
  "takeoffStep" | "thermals" | "timeOfDay" | "touch" |
  "touchdownSettle" | "updateDistrictBuildingsSmoke" | "visibleMarkers" | "walkPhase" |
  "weather" | "weatherMode"
>;

export type RegisterGameProbeContext = Pick<GameRuntimeContext,
  "ALL_PATTERNS" | "ASSET_NAMES" | "BUILD_LABEL" | "DEBUG_MODELS" |
  "PATTERNS" | "STORY_MAP" | "applyQuality" | "assetLoaded" |
  "assetsError" | "batHanging" | "bird" | "bonkStep" |
  "bots" | "cars" | "closeDebug" | "closeMap" |
  "collision" | "currentManifest" | "currentSel" | "ensureModelViewer" |
  "farCity" | "flapCycle" | "flapEnvelope" | "flapPhysics" |
  "flight" | "followCam" | "forceSleep" | "fps" |
  "hasFlownOnce" | "hovering" | "idle" | "input" |
  "intro" | "isFetchFallback" | "mapPins" | "mapView" |
  "menu" | "mode" | "modelViewer" | "openDebug" |
  "openMap" | "partner" | "pauseGame" | "peckT" |
  "peds" | "prevFlight" | "quality" | "renderer" |
  "resumeGame" | "scene" | "selectMapPin" | "session" |
  "species" | "startleStep" | "state" | "storyAssets" |
  "storyCard" | "storyMarkers" | "storyProgress" | "streamer" |
  "swimmingNow" | "tutorial"
>;
