import { BirdPreview } from './birdPreview';
import { Menu, type MenuSelection } from './menu';
import { Tutorial } from './tutorial';
import { wireFullscreenButtons } from './fullscreen';
import { registerServiceWorker } from './pwa';
import type { Save } from '../core/save';
import { exportSaveJson } from '../core/save';
import type { CityManifest } from '../world/cityTypes';
import { ALL_PATTERNS, PATTERNS } from '../world/generator';
import { parseCityKey } from '../world/cityLoader';
import { STORY_MAP } from '../core/modes';
import type { Hud } from './hud';

interface GameMenuControllerOptions {
  save: Save;
  startGame(selection: MenuSelection): void;
  ensureGeneratedCityAsync(patternId: string, seed: string): Promise<CityManifest | null>;
  fetchManifest(patternId: string): Promise<CityManifest>;
  openDebug(returnTo: 'menu'): Promise<void>;
  assetsReady: Promise<void>;
  resize(): void;
  getHud(): Hud;
  getSimTime(): number;
}

export function createGameMenuController(options: GameMenuControllerOptions) {
  const savedCity = parseCityKey(options.save.data.livre.cityKey);
  const downloadSave = () => {
    const blob = new Blob([exportSaveJson(options.save.data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'voo-livre-save.json';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const menu = new Menu(document.body, options.startGame, patternId => {
    const words = ['brisa', 'maré', 'vento', 'praça', 'telhado', 'farol', 'nuvem', 'asa'];
    const seed = words[Math.floor(Math.random() * words.length)] + '-' + Math.floor(10 + Math.random() * 90);
    return options.ensureGeneratedCityAsync(patternId, seed).then(manifest => {
      if (!manifest) throw new Error(`padrão de cidade inválido: ${patternId}`);
      return manifest;
    });
  }, () => { void options.openDebug('menu'); }, {
    mode: options.save.data.mode,
    birdId: options.save.data.livre.birdId,
    patternId: savedCity?.patternId ?? 'orla',
    seed: savedCity?.seed,
    storyBirdId: options.save.data.historia.birdId,
  }, downloadSave, raw => options.save.applyImport(raw) ? options.save.data : null,
  async (patternId, seed) => seed === ALL_PATTERNS[patternId].officialSeed
    ? await options.fetchManifest(patternId)
    : await options.ensureGeneratedCityAsync(patternId, seed),
  () => options.save.data, () => { options.save.clear(); });

  if (savedCity?.generated) {
    void options.ensureGeneratedCityAsync(savedCity.patternId, savedCity.seed).then(manifest => {
      if (manifest) menu.setManifest(savedCity.patternId, manifest);
    }).catch(error => {
      console.error('não foi possível restaurar a cidade salva', error);
      options.getHud().toast('Não foi possível restaurar a cidade salva.', options.getSimTime());
    });
  }
  for (const id of Object.keys(PATTERNS))
    options.fetchManifest(id).then(manifest => menu.setManifest(id, manifest));

  let storyManifestRequested = false;
  function requestStoryManifest(): void {
    if (storyManifestRequested) return;
    storyManifestRequested = true;
    options.fetchManifest(STORY_MAP.patternId)
      .then(manifest => menu.setManifest(STORY_MAP.patternId, manifest));
  }
  menu.onChooseMode = mode => { if (mode === 'historia') requestStoryManifest(); };
  if (options.save.data.mode === 'historia') requestStoryManifest();

  const birdPreview = new BirdPreview();
  menu.onBirdCards = canvases => { birdPreview.attach(canvases); };
  menu.refreshBirdCards();
  options.assetsReady.then(() => menu.refreshBirdCards());

  const tutorial = new Tutorial(document.body);
  wireFullscreenButtons(
    Array.from(document.querySelectorAll<HTMLElement>('.btn-fullscreen')),
    { onChange: () => { options.resize(); requestAnimationFrame(options.resize); } },
  );
  registerServiceWorker();

  return { menu, birdPreview, tutorial, requestStoryManifest };
}
