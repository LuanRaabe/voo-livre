import type { QualityPrefs } from '../ui/qualityPreferences';

interface QualitySettings {
  pixelRatio: number;
  shadowSize: number;
  cloudScale: number;
}

interface QualityTier {
  tier: number;
  settings: QualitySettings;
}

interface TrafficGroup {
  group: { visible: boolean };
}

interface GameQualityControllerOptions {
  camera: { far: number; updateProjectionMatrix(): void };
  scene: { fog: { far?: number } | null };
  quality: QualityTier;
  qualityPrefs: QualityPrefs;
  applyQuality(settings: QualitySettings): void;
  getCars(): TrafficGroup | null;
  getPedestrians(): TrafficGroup | null;
}

export function createGameQualityController(options: GameQualityControllerOptions) {
  const baseCameraFar = options.camera.far;

  function applyQualityPrefs(): void {
    if (options.qualityPrefs.mode === 'alta') options.quality.tier = 0;
    else if (options.qualityPrefs.mode === 'media') options.quality.tier = 1;
    else if (options.qualityPrefs.mode === 'baixa') options.quality.tier = 4;
    if (options.qualityPrefs.mode !== 'auto') options.applyQuality(options.quality.settings);

    const distanceMultiplier = options.qualityPrefs.viewDistance === 'curta'
      ? 0.65
      : options.qualityPrefs.viewDistance === 'longa' ? 1.35 : 1;
    options.camera.far = baseCameraFar * distanceMultiplier;
    options.camera.updateProjectionMatrix();
    if (options.scene.fog && 'far' in options.scene.fog)
      options.scene.fog.far = baseCameraFar * distanceMultiplier * 0.92;

    const trafficVisible = options.qualityPrefs.traffic !== 'desligado';
    const cars = options.getCars();
    const pedestrians = options.getPedestrians();
    if (cars) cars.group.visible = trafficVisible;
    if (pedestrians) pedestrians.group.visible = trafficVisible;
  }

  return { applyQualityPrefs };
}
