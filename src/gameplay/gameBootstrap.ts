import { CONFIG } from '../config';
import { StateMachine } from '../core/state';
import { Input } from '../core/input';
import { Save } from '../core/save';
import { Sound } from '../audio/sound';
import { Quality } from '../core/quality';
import { Materials } from '../world/materials';
import { ChunkBuilder } from '../world/chunkBuilder';
import { FollowCamera } from '../camera/followCamera';
import {
  createLightingAndSky, createHeroEnvironment, CloudLayer, WorldEnvironment,
} from '../world/environment';
import { FarCity } from '../world/farCity';
import { BirdEffects } from './effects';
import { StoryMarkers } from './storyMarkers';
import { Partner } from './partner';
import { StoryAssets } from './storyAssets';
import { StoryCard } from '../ui/storyCard';
import { SpeechBubble } from '../ui/speechBubble';

export function createGameBootstrap() {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.getElementById('game')!.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  try {
    scene.environment = createHeroEnvironment(renderer);
    scene.environmentIntensity = 0.3;
  } catch (error) {
    console.warn('environment falhou', error);
  }
  scene.background = new THREE.Color('#8fd3f4');
  scene.fog = new THREE.Fog(new THREE.Color('#bfe6f7'), CONFIG.fogNear, CONFIG.fogFar);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1400);
  camera.position.set(0, 46, -60);
  const quality = new Quality(CONFIG.maxPixelRatio);
  function resize(): void {
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  const state = new StateMachine();
  const input = new Input();
  const save = new Save();
  const sound = new Sound();
  const mats = new Materials();
  const builder = new ChunkBuilder(mats);
  const followCam = new FollowCamera(camera);
  const { hemi, sun, SUN_DIR, skyUniforms, skyDome } = createLightingAndSky(scene);
  const clouds = new CloudLayer(scene);
  const worldEnv = new WorldEnvironment({ scene, mats, skyUniforms, sun });
  const farCity = new FarCity(scene);
  const effects = new BirdEffects(scene);
  const storyMarkers = new StoryMarkers(scene);
  const partner = new Partner(scene);
  const storyAssets = new StoryAssets(scene);
  const storyCard = new StoryCard(document.body);
  const speechBubble = new SpeechBubble(document.body);

  return {
    renderer, scene, camera, quality, resize, state, input, save, sound,
    mats, builder, followCam, hemi, sun, SUN_DIR, skyDome, clouds, worldEnv,
    farCity, effects, storyMarkers, partner, storyAssets, storyCard, speechBubble,
  };
}
