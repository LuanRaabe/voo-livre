// Ciclo dia/noite (#41): transita suavemente entre Manhã, Dia, Entardecer e Noite.
// Permite modo automático contínuo ou seleção fixa pelo menu.
export type TimeOfDayMode = 'auto' | 'dia' | 'entardecer' | 'noite';

export interface DayNightResult {
  nightFactor: number; // 0 = dia pleno, 1 = noite
  phaseLabel: string;
}

const COL_DAY_SKY = new THREE.Color(0x9fd0f2);
const COL_SUNSET_SKY = new THREE.Color(0xe59d78);
const COL_NIGHT_SKY = new THREE.Color(0x162238);

const COL_DAY_SUN = new THREE.Color(0xfff6e3);
const COL_SUNSET_SUN = new THREE.Color(0xffb36b);
const COL_NIGHT_SUN = new THREE.Color(0x7aa2d8);

export class DayNightCycle {
  private tmpSky = new THREE.Color();
  private tmpSun = new THREE.Color();

  // phase 0..1: 0.0 amanhecer, 0.25 meio-dia, 0.65 entardecer, 0.85 noite
  update(
    t: number,
    mode: TimeOfDayMode,
    scene: any,
    sun: any,
    hemi: any,
  ): DayNightResult {
    let phase = (t / 180) % 1; // ciclo completo em 3 minutos
    if (mode === 'dia') phase = 0.25;
    else if (mode === 'entardecer') phase = 0.65;
    else if (mode === 'noite') phase = 0.88;

    let nightFactor = 0;
    let phaseLabel = 'Dia';
    let sunIntensity = 1.8;
    let hemiIntensity = 1.0;

    if (phase < 0.5) {
      // Dia pleno
      this.tmpSky.copy(COL_DAY_SKY);
      this.tmpSun.copy(COL_DAY_SUN);
      nightFactor = 0;
      phaseLabel = 'Dia';
      sunIntensity = 1.8;
      hemiIntensity = 1.0;
    } else if (phase < 0.72) {
      // Transição Dia -> Entardecer
      const u = (phase - 0.5) / 0.22;
      this.tmpSky.lerpColors(COL_DAY_SKY, COL_SUNSET_SKY, u);
      this.tmpSun.lerpColors(COL_DAY_SUN, COL_SUNSET_SUN, u);
      nightFactor = u * 0.45;
      phaseLabel = 'Entardecer';
      sunIntensity = 1.8 - u * 0.45;
      hemiIntensity = 1.0 - u * 0.35;
    } else if (phase < 0.82) {
      // Transição Entardecer -> Noite
      const u = (phase - 0.72) / 0.10;
      this.tmpSky.lerpColors(COL_SUNSET_SKY, COL_NIGHT_SKY, u);
      this.tmpSun.lerpColors(COL_SUNSET_SUN, COL_NIGHT_SUN, u);
      nightFactor = 0.45 + u * 0.55;
      phaseLabel = 'Noite';
      sunIntensity = 1.35 - u * 0.85;
      hemiIntensity = 0.65 - u * 0.30;
    } else if (phase < 0.94) {
      // Noite
      this.tmpSky.copy(COL_NIGHT_SKY);
      this.tmpSun.copy(COL_NIGHT_SUN);
      nightFactor = 1;
      phaseLabel = 'Noite';
      sunIntensity = 0.50;
      hemiIntensity = 0.35;
    } else {
      // Noite -> Amanhecer/Dia
      const u = (phase - 0.94) / 0.06;
      this.tmpSky.lerpColors(COL_NIGHT_SKY, COL_DAY_SKY, u);
      this.tmpSun.lerpColors(COL_NIGHT_SUN, COL_DAY_SUN, u);
      nightFactor = 1 - u;
      phaseLabel = 'Amanhecer';
      sunIntensity = 0.50 + u * 1.30;
      hemiIntensity = 0.35 + u * 0.65;
    }

    if (scene?.background?.copy) scene.background.copy(this.tmpSky);
    if (scene?.fog?.color?.copy) scene.fog.color.copy(this.tmpSky);
    if (sun) {
      sun.color.copy(this.tmpSun);
      sun.intensity = sunIntensity;
    }
    if (hemi) hemi.intensity = hemiIntensity;

    return { nightFactor, phaseLabel };
  }
}
