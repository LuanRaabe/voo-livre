// Sons procedurais via WebAudio com packs individuais por espécie e ação.
// Frequências pensadas para soar bem também em alto-falante de celular.
export type SoundAction =
  | 'voice' | 'step' | 'run' | 'flap' | 'hover'
  | 'peck' | 'shake' | 'swim' | 'sleep'
  | 'jump' | 'climb' | 'scratch' | 'purr' | 'stretch' | 'hang';

export interface SpeciesSoundSpec {
  id: string;
  label: string;
  actions: SoundAction[];
}

export const SPECIES_SOUND_PACKS: SpeciesSoundSpec[] = [
  { id: 'pombo',   label: 'Pombo',       actions: ['voice', 'step', 'run', 'flap', 'hover', 'peck', 'shake', 'sleep'] },
  { id: 'corvo',   label: 'Corvo',       actions: ['voice', 'step', 'run', 'flap', 'hover', 'peck', 'shake', 'sleep'] },
  { id: 'gaivota', label: 'Gaivota',     actions: ['voice', 'step', 'run', 'flap', 'hover', 'peck', 'swim', 'shake', 'sleep'] },
  { id: 'galinha', label: 'Galinha',     actions: ['voice', 'step', 'run', 'flap', 'peck', 'shake', 'sleep'] },
  { id: 'dragao',  label: 'Dragãozinho', actions: ['voice', 'step', 'run', 'flap', 'hover', 'swim', 'shake', 'sleep'] },
  { id: 'morcego', label: 'Morcego',     actions: ['voice', 'step', 'run', 'flap', 'hover', 'hang', 'sleep'] },
  { id: 'gato',    label: 'Gato',        actions: ['voice', 'purr', 'step', 'run', 'jump', 'climb', 'scratch', 'stretch', 'sleep'] },
];

export class Sound {
  private ctx: any = null;
  private master: any = null;
  private windGain: any = null;
  private windFilter: any = null;
  private cityGain: any = null;
  private cityFilter: any = null;
  private noiseBuf: any = null;
  muted = false;

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.65;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 500;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.04;
      src.connect(this.windFilter).connect(this.windGain).connect(this.master);
      src.start();
      // Trânsito distante contínuo (#9 / #18): rumor suave de cidade.
      const citySrc = this.ctx.createBufferSource();
      citySrc.buffer = buf;
      citySrc.loop = true;
      this.cityFilter = this.ctx.createBiquadFilter();
      this.cityFilter.type = 'lowpass';
      this.cityFilter.frequency.value = 220;
      this.cityGain = this.ctx.createGain();
      this.cityGain.gain.value = 0;
      citySrc.connect(this.cityFilter).connect(this.cityGain).connect(this.master);
      citySrc.start();
    } catch (e) { /* sem áudio, sem drama */ }
  }

  setWind(speed: number, flying: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : flying ? 0.03 + speed * 0.004 : 0.015, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(350 + speed * 32, t, 0.2);
  }

  setCityAmbient(level: number) {
    if (!this.ctx || !this.cityGain || !this.cityFilter) return;
    const t = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, level));
    this.cityGain.gain.setTargetAtTime(this.muted ? 0 : clamped * 0.045, t, 0.35);
    this.cityFilter.frequency.setTargetAtTime(170 + clamped * 160, t, 0.35);
  }

  honk() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    // Buzina curta de dois tons (suave, pra não incomodar).
    for (const freq of [415, 495]) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'bandpass';
      filter.frequency.value = 820;
      filter.Q.value = 1.4;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.038, t + 0.02);
      g.gain.setValueAtTime(0.035, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(filter).connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.26);
    }
  }

  private tone(freq: number, dur: number, type: string, vol: number, slide = 0, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(Math.max(0.001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private noise(dur: number, filterType: string, freqStart: number, freqEnd: number, q: number, vol: number, delay = 0) {
    if (!this.ctx || !this.noiseBuf || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(freqStart, t);
    if (freqEnd !== freqStart) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.018, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.2, dur + 0.03);
    src.stop(t + dur + 0.04);
  }

  // ---- Executor único por espécie + ação ----
  playAction(speciesId: string, action: SoundAction) {
    switch (action) {
      case 'voice': this.voice(speciesId); break;
      case 'step': this.stepFor(speciesId, false); break;
      case 'run': this.stepFor(speciesId, true); break;
      case 'flap': this.flapFor(speciesId, false); break;
      case 'hover': this.flapFor(speciesId, true); break;
      case 'peck': this.peckFor(speciesId); break;
      case 'shake': this.shakeFor(speciesId); break;
      case 'swim': this.swimFor(speciesId); break;
      case 'sleep': this.sleepFor(speciesId); break;
      case 'jump': this.jump(); break;
      case 'climb': this.climbStep(); break;
      case 'scratch': this.scratch(); break;
      case 'purr': this.purr(); break;
      case 'stretch': this.stretch(); break;
      case 'hang': this.batHang(); break;
    }
  }

  // ---- Sons base / clássicos ----
  flap() { this.flapFor('pombo', false); }
  hoverFlap() { this.flapFor('pombo', true); }
  startle() {
    this.tone(3200, 0.09, 'sine', 0.16, -1400);
    this.tone(2700, 0.11, 'sine', 0.14, -1100, 0.075);
  }
  chirp() {
    this.tone(2400, 0.12, 'sine', 0.14, 900);
    this.tone(2900, 0.10, 'sine', 0.12, 600, 0.09);
  }
  ding() {
    this.tone(1320, 0.25, 'triangle', 0.22);
    this.tone(1760, 0.30, 'triangle', 0.20, 0, 0.11);
  }
  splat() { this.tone(320, 0.22, 'sine', 0.22, -240); }
  thud() { this.tone(120, 0.24, 'sine', 0.28, -55); }
  splash() {
    this.tone(700, 0.30, 'sine', 0.16, -450);
    this.noise(0.32, 'bandpass', 1100, 420, 1.2, 0.22);
  }

  // ---- Vozes por espécie ----
  voice(speciesId: string) {
    switch (speciesId) {
      case 'pombo': this.coo(); break;
      case 'corvo': this.caw(); break;
      case 'gaivota': this.gull(); break;
      case 'galinha': this.cluck(); break;
      case 'dragao': this.dragonRoar(); break;
      case 'morcego': this.batSqueak(); break;
      case 'gato': this.meow(); break;
      default: this.chirp(); break;
    }
  }
  coo() {
    this.tone(350, 0.18, 'sine', 0.22, -45);
    this.tone(390, 0.26, 'sine', 0.20, -90, 0.17);
  }
  caw() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.linearRampToValueAtTime(410, t + 0.26);
    f.type = 'bandpass'; f.frequency.value = 920; f.Q.value = 2.4;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(f).connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.30);
    this.noise(0.24, 'bandpass', 1200, 820, 2.0, 0.11);
  }
  gull() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(1680, t + 0.16);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.44);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.48);
  }
  cluck() {
    this.tone(430, 0.06, 'triangle', 0.20, 230, 0);
    this.tone(360, 0.07, 'triangle', 0.16, -80, 0.06);
    this.tone(470, 0.06, 'triangle', 0.20, 250, 0.14);
    this.tone(380, 0.08, 'triangle', 0.16, -90, 0.20);
  }
  dragonRoar() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.48);
    f.type = 'bandpass'; f.frequency.setValueAtTime(560, t); f.frequency.exponentialRampToValueAtTime(280, t + 0.48); f.Q.value = 1.4;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.50);
    osc.connect(f).connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.52);
    this.noise(0.45, 'bandpass', 720, 320, 1.0, 0.18);
  }
  batSqueak() {
    this.tone(4200, 0.055, 'sine', 0.12, -1400, 0);
    this.tone(4600, 0.05, 'sine', 0.10, -1600, 0.085);
  }
  meow() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.14);
    osc.frequency.exponentialRampToValueAtTime(410, t + 0.42);
    f.type = 'bandpass'; f.frequency.setValueAtTime(1150, t); f.Q.value = 2.0;
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.26, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    osc.connect(f).connect(g).connect(this.master);
    osc.start(t); osc.stop(t + 0.46);
  }

  // ---- Passos e corrida próprios de cada espécie ----
  stepFor(speciesId: string, running: boolean) {
    const gap = running ? 0.11 : 0;
    const hits = running ? 2 : 1;
    for (let i = 0; i < hits; i++) {
      const d = i * gap;
      if (speciesId === 'gato') {
        this.noise(0.05, 'bandpass', running ? 1100 : 850, 420, 1.1, running ? 0.14 : 0.10, d);
      } else if (speciesId === 'dragao') {
        this.tone(running ? 165 : 140, 0.09, 'triangle', running ? 0.24 : 0.18, -55, d);
        this.noise(0.08, 'bandpass', 520, 260, 1.0, running ? 0.16 : 0.11, d);
      } else if (speciesId === 'galinha') {
        this.noise(0.035, 'bandpass', 2400, 1400, 2.0, running ? 0.13 : 0.09, d);
        this.tone(520, 0.025, 'triangle', 0.07, -140, d);
      } else if (speciesId === 'morcego') {
        this.noise(0.035, 'bandpass', 2800, 1600, 2.2, running ? 0.09 : 0.06, d);
      } else {
        this.noise(0.04, 'bandpass', running ? 2100 : 1800, 950, 1.6, running ? 0.11 : 0.08, d);
      }
    }
  }
  step(soft = false) { this.stepFor(soft ? 'gato' : 'pombo', false); }

  // ---- Asa / pairar próprios por espécie ----
  flapFor(speciesId: string, hover: boolean) {
    if (speciesId === 'dragao') {
      this.noise(hover ? 0.16 : 0.24, 'bandpass', 480, 180, 0.9, hover ? 0.22 : 0.28);
      this.tone(hover ? 160 : 130, hover ? 0.14 : 0.20, 'sine', 0.18, -50);
    } else if (speciesId === 'morcego') {
      this.noise(hover ? 0.08 : 0.12, 'bandpass', 1900, 950, 1.6, hover ? 0.15 : 0.18);
    } else if (speciesId === 'galinha') {
      this.noise(0.09, 'bandpass', 1200, 620, 1.5, 0.20, 0);
      this.noise(0.09, 'bandpass', 1100, 580, 1.5, 0.18, 0.07);
    } else if (speciesId === 'gaivota') {
      this.tone(hover ? 220 : 175, hover ? 0.12 : 0.20, 'sine', 0.16, -75);
      this.noise(0.14, 'lowpass', 720, 340, 1.0, 0.10);
    } else if (speciesId === 'corvo') {
      this.noise(hover ? 0.11 : 0.17, 'bandpass', 820, 380, 1.2, 0.16);
    } else {
      this.tone(hover ? 260 : 190, hover ? 0.10 : 0.16, 'sine', 0.14, hover ? -110 : -90);
    }
  }

  // ---- Ciscar / bicada ----
  peckFor(speciesId: string) {
    const f = speciesId === 'galinha' ? 2300 : speciesId === 'corvo' ? 1650 : 1950;
    this.noise(0.045, 'bandpass', f, 1100, 2.5, 0.16);
    this.tone(speciesId === 'galinha' ? 520 : 420, 0.04, 'triangle', 0.12, -180);
  }
  peck() { this.peckFor('pombo'); }

  // ---- Banho / sacudir ----
  shakeFor(speciesId: string) {
    const base = speciesId === 'dragao' ? 900 : 1700;
    this.noise(0.12, 'bandpass', base, base * 1.6, 1.4, 0.16, 0);
    this.noise(0.12, 'bandpass', base * 1.4, base * 0.7, 1.4, 0.14, 0.09);
  }
  shake() { this.shakeFor('pombo'); }

  // ---- Nado (Dragãozinho forte + Gaivota leve) ----
  swimFor(speciesId: string) {
    if (speciesId === 'dragao') {
      this.noise(0.32, 'bandpass', 620, 240, 1.1, 0.24, 0);
      this.tone(180, 0.22, 'sine', 0.16, 95, 0.04); // borbulho/braçada
      this.noise(0.24, 'bandpass', 950, 420, 1.5, 0.16, 0.18);
    } else {
      this.noise(0.24, 'bandpass', 880, 380, 1.1, 0.16, 0);
      this.tone(360, 0.12, 'sine', 0.08, -110, 0.05);
    }
  }
  swim() { this.swimFor('gaivota'); }

  // ---- Dormir / Ronronar AUDÍVEIS em celular (harmônicos 220–650 Hz) ----
  purr() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const dur = 1.05;
    const osc = this.ctx.createOscillator();
    const filt = this.ctx.createBiquadFilter();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const g = this.ctx.createGain();

    // Sawtooth filtrada dá harmônicos em 240–520 Hz que saem super claros no alto-falante do celular
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.linearRampToValueAtTime(132, t + dur * 0.45);
    osc.frequency.linearRampToValueAtTime(108, t + dur);

    filt.type = 'bandpass';
    filt.frequency.value = 340;
    filt.Q.value = 1.3;

    lfo.type = 'sine';
    lfo.frequency.value = 26;
    lfoGain.gain.value = 0.16;

    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.30, t + 0.10);
    g.gain.setValueAtTime(0.28, t + dur * 0.72);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    lfo.connect(lfoGain).connect(g.gain);
    osc.connect(filt).connect(g).connect(this.master);
    osc.start(t); lfo.start(t);
    osc.stop(t + dur + 0.04); lfo.stop(t + dur + 0.04);

    // Soprinho quente junto do ronronar
    this.noise(dur * 0.85, 'bandpass', 580, 380, 1.2, 0.08, 0.05);
  }

  sleepFor(speciesId: string) {
    if (speciesId === 'gato') {
      this.purr();
      return;
    }
    if (speciesId === 'dragao') {
      // Respiração/ronco quente do dragãozinho
      this.noise(0.55, 'bandpass', 620, 290, 1.3, 0.22, 0);
      this.tone(185, 0.48, 'sawtooth', 0.10, -45, 0.02);
      return;
    }
    if (speciesId === 'morcego') {
      // Respiração curtinha e leve pendurado
      this.noise(0.32, 'bandpass', 1400, 900, 1.8, 0.14, 0);
      this.tone(1900, 0.08, 'sine', 0.05, -350, 0.10);
      return;
    }
    // Aves: ronquinho/respiração bem audível (inspira + expira)
    this.noise(0.34, 'bandpass', 780, 1150, 1.4, 0.18, 0);
    this.tone(290, 0.30, 'triangle', 0.12, 85, 0.02);
    this.noise(0.38, 'bandpass', 920, 480, 1.4, 0.16, 0.38);
    this.tone(310, 0.32, 'triangle', 0.10, -90, 0.38);
  }
  snore() { this.sleepFor('pombo'); }

  // ---- Ações exclusivas do Gato & Morcego ----
  jump() { this.tone(230, 0.15, 'sine', 0.20, 290); }
  climbStep() { this.noise(0.06, 'bandpass', 1650, 820, 1.8, 0.14); }
  scratch() { this.noise(0.18, 'bandpass', 2400, 1020, 2.4, 0.20); }
  stretch() {
    this.tone(360, 0.32, 'sine', 0.14, 180, 0);
    this.noise(0.36, 'bandpass', 900, 520, 1.4, 0.09, 0.04);
  }
  batHang() { this.tone(1850, 0.045, 'triangle', 0.13, -720); }
}
