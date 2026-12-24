// Sons procedurais via WebAudio: vento, asa, chirp, splash.
export class Sound {
  private ctx: any = null; private master: any = null;
  private windGain: any = null; private windFilter: any = null;
  muted = false;
  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      // Vento: ruído branco filtrado, ganho segue a velocidade
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      this.windFilter = this.ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 500;
      this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.04;
      src.connect(this.windFilter).connect(this.windGain).connect(this.master);
      src.start();
    } catch (e) { /* sem áudio, sem drama */ }
  }
  setWind(speed: number, flying: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : flying ? 0.03 + speed * 0.004 : 0.015, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(350 + speed * 32, t, 0.2);
  }
  private tone(freq: number, dur: number, type: string, vol: number, slide = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(), g = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(this.master); osc.start(t); osc.stop(t + dur);
  }
  flap() { this.tone(190, 0.16, 'sine', 0.10, -90); }
  // Piado de susto: dois chirps curtos e agudos, descendo.
  startle() {
    this.tone(3200, 0.09, 'sine', 0.16, -1400);
    setTimeout(() => this.tone(2700, 0.11, 'sine', 0.14, -1100), 75);
  }
  chirp() { this.tone(2400, 0.12, 'sine', 0.14, 900); setTimeout(() => this.tone(2900, 0.1, 'sine', 0.12, 600), 90); }
  ding() { this.tone(1320, 0.25, 'triangle', 0.2); setTimeout(() => this.tone(1760, 0.3, 'triangle', 0.18), 110); }
  splat() { this.tone(320, 0.22, 'sine', 0.22, -240); }
  thud() { this.tone(90, 0.25, 'sine', 0.3, -40); }
  splash() { this.tone(700, 0.3, 'sine', 0.14, -450); }
}
