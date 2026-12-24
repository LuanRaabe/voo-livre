// Qualidade automática por FPS. Degrada nesta ordem pra nunca virar
// slideshow no celular: sombra 2048 -> 1024 -> pixelRatio menor ->
// sombra 512 -> menos nuvens -> sombra desligada -> pixelRatio mínimo.
// Sobe de volta devagar se o FPS ficar alto por um tempo (com cooldown
// longo pra não oscilar).
export interface QualitySettings {
  pixelRatio: number;
  shadowSize: number;   // 0 = sombra desligada
  cloudScale: number;   // fração das nuvens desenhadas
  tier: number;
}
const STEPS: { shadowSize: number; cloudScale: number; prDrop: number }[] = [
  { shadowSize: 2048, cloudScale: 1, prDrop: 0 },
  { shadowSize: 1024, cloudScale: 1, prDrop: 0 },
  { shadowSize: 1024, cloudScale: 0.75, prDrop: 0.25 },
  { shadowSize: 512, cloudScale: 0.55, prDrop: 0.25 },
  { shadowSize: 0, cloudScale: 0.4, prDrop: 0.5 },
  { shadowSize: 0, cloudScale: 0.25, prDrop: 0.75 },
];
export class Quality {
  pixelRatio: number;
  tier = 0;
  private maxPr: number;
  private acc = 0; private frames = 0; private cooldown = 0; private goodFor = 0;
  constructor(max: number) {
    this.maxPr = max;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, max);
    // Nasce no tier 1 (sombra 1024): nítida o bastante e metade do
    // custo. Aparelho forte sobe pro tier 0 (2048) via sample().
    this.tier = 1;
  }
  get settings(): QualitySettings {
    const s = STEPS[this.tier];
    return {
      tier: this.tier,
      shadowSize: s.shadowSize,
      cloudScale: s.cloudScale,
      pixelRatio: Math.max(0.7, Math.min(this.maxPr, (window.devicePixelRatio || 1)) - s.prDrop),
    };
  }
  sample(dt: number, apply: (q: QualitySettings) => void) {
    this.acc += dt; this.frames++; this.cooldown -= dt;
    if (this.acc < 2) return;
    const fps = this.frames / this.acc;
    this.acc = 0; this.frames = 0;
    if (this.cooldown > 0) return;
    if (fps < 42 && this.tier < STEPS.length - 1) {
      this.tier++; this.goodFor = 0; this.cooldown = 5;
      this.pixelRatio = this.settings.pixelRatio;
      apply(this.settings);
    } else if (fps > 57 && this.tier > 0) {
      this.goodFor += 2;
      if (this.goodFor >= 14) { // ~14 s sobrando antes de subir um degrau
        this.tier--; this.goodFor = 0; this.cooldown = 8;
        this.pixelRatio = this.settings.pixelRatio;
        apply(this.settings);
      }
    } else this.goodFor = 0;
  }
}
