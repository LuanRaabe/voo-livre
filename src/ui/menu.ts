// Menu inicial (build 49): primeira tela é um menu de verdade —
// Jogar ou Modelos (debug) — e só depois a escolha de
// personagem (3D animado, birdPreview) + cidade. Build 56:
// cinco personagens — pombo, corvo, gaivota, galinha e
// dragãozinho — nos mesmos cartões.
import { SPECIES } from '../birds/species';
import { PATTERNS } from '../world/generator';
import { parseCityKey } from '../world/cityLoader';
import { drawMinimap } from '../world/minimap';
import type { CityManifest } from '../world/cityTypes';
import { BUILD_LABEL } from '../core/version';
import { defaultSaveData, cityProgressSummary, citiesWithProgress, importSaveJson, type SaveData } from '../core/save';
import { formatFlightSummaryLines, type FlightSummary } from '../core/flightSummary';
import { InputContext, menuControlsSummary } from './controlHints';

export interface MenuSelection { birdId: string; patternId: string; seed: string; generated: boolean; }
const STAT_LABELS: [string, string][] = [['velocidade', 'Velocidade'], ['agilidade', 'Agilidade'], ['planeio', 'Planeio'], ['fome', 'Apetite']];

export class Menu {
  el: HTMLElement;
  selection: MenuSelection = { birdId: 'pombo', patternId: 'orla', seed: PATTERNS.orla.officialSeed, generated: false };
  screen: 'home' | 'select' = 'home';
  private manifests: Record<string, CityManifest> = {};
  private ctx: InputContext = 'keyboard';
  // Main liga o preview 3D depois do preload dos GLBs; chamado a
  // cada re-render dos cartões pra religar os canvases novos.
  onBirdCards: ((canvases: Record<string, HTMLCanvasElement>) => void) | null = null;
  constructor(parent: HTMLElement, private onFly: (sel: MenuSelection) => void,
              private onNewCity: (patternId: string) => CityManifest,
              private onDebug: () => void = () => {},
              initial?: { birdId?: string; patternId?: string; seed?: string },
              private onExportSave: () => void = () => {},
              private onImportSave: (raw: string) => SaveData | null = () => null,
              private onRestoreCity: (patternId: string, seed: string) => Promise<CityManifest | null> | CityManifest | null = () => null,
              private getSaveData: () => SaveData = () => defaultSaveData(),
              private onDeleteSave: () => void = () => {},
              private confirmFn: (message: string) => boolean = m =>
                typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(m) : false) {
    if (initial?.birdId && SPECIES.some(sp => sp.id === initial.birdId)) this.selection.birdId = initial.birdId;
    if (initial?.patternId && PATTERNS[initial.patternId]) {
      this.selection.patternId = initial.patternId;
      // Build 52: a seed gerada salva volta junto (senão cai na oficial).
      const seed = initial.seed || PATTERNS[initial.patternId].officialSeed;
      this.selection.seed = seed;
      this.selection.generated = seed !== PATTERNS[initial.patternId].officialSeed;
    }
    this.el = document.createElement('div');
    this.el.id = 'menu';
    this.el.innerHTML = `
      <div id="menu-inner">
        <section id="menu-home">
          <h1>Voo Livre</h1>
          <p class="menu-sub">Um personagem, uma cidade estilo Fortaleza e o céu inteiro. Come, plana, cisca atrás de minhoca e acerta cocô em quem passar.</p>
          <div id="home-actions">
            <button id="btn-play">Jogar</button>
            <button id="btn-models" title="Ver cada modelo do jogo e suas animações">Modelos</button>
            <button id="btn-fullscreen-menu" class="btn-fullscreen" type="button" aria-pressed="false" title="Tela cheia em paisagem (widescreen)">⛶ Tela cheia</button>
          </div>
          <div id="save-actions">
            <button id="btn-export-save" title="Baixa um JSON com todo o save deste navegador">Exportar save (JSON)</button>
            <button id="btn-import-save" title="Lê um JSON exportado e substitui o save deste navegador">Importar save (JSON)</button>
            <button id="btn-delete-save" title="Apaga o save deste navegador depois de confirmar">Apagar save</button>
            <input id="import-save-file" type="file" accept=".json,application/json" hidden>
          </div>
          <p id="assets-progress" class="menu-save" role="status"></p>
          <p class="menu-save">Recorde, refeições e acertos ficam salvos neste navegador.</p>
          <p id="save-status" class="menu-save" role="status"></p>
          <section id="flight-summary" style="display:none" aria-label="Resumo do último voo">
            <h2>Fim de voo</h2>
            <p id="flight-summary-title"></p>
            <ul id="flight-summary-lines"></ul>
          </section>
          <h2>Seu progresso</h2>
          <div id="home-progress"></div>
          <p class="menu-controls" id="home-controls"></p>
          <p class="build-tag">${BUILD_LABEL}</p>
        </section>
        <section id="menu-select" style="display:none">
          <div id="select-top">
            <button id="btn-back-home" aria-label="Voltar ao menu inicial">← Menu</button>
            <h1 class="select-title">Quem vai voar?</h1>
          </div>
          <h2>Personagem</h2>
          <div id="bird-cards"></div>
          <h2>Cidade</h2>
          <div id="city-cards"></div>
          <div id="menu-actions">
            <button id="btn-new-city">Nova cidade (outra seed)</button>
            <button id="btn-fly">Voar</button>
          </div>
          <p class="menu-controls" id="select-controls"></p>
          <p class="build-tag">${BUILD_LABEL}</p>
        </section>
      </div>`;
    parent.appendChild(this.el);
    this.renderBirds(); this.renderCities(); this.renderControls(); this.renderHomeProgress();
    (this.el.querySelector('#btn-play') as HTMLElement)
      .addEventListener('click', () => this.showSelect());
    (this.el.querySelector('#btn-models') as HTMLElement)
      .addEventListener('click', () => this.onDebug());
    (this.el.querySelector('#btn-back-home') as HTMLElement)
      .addEventListener('click', () => this.showHome());
    (this.el.querySelector('#btn-fly') as HTMLElement).addEventListener('click', () => {
      this.hideFlightSummary();
      this.onFly({ ...this.selection });
    });
    (this.el.querySelector('#btn-export-save') as HTMLElement).addEventListener('click', () => this.onExportSave());
    const importBtn = this.el.querySelector('#btn-import-save') as HTMLElement;
    const importInput = this.el.querySelector('#import-save-file') as HTMLInputElement;
    importBtn.addEventListener('click', () => importInput.click());
    importInput.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      importInput.value = ''; // permite escolher o mesmo arquivo de novo
      if (!file) return;
      let raw: string;
      try { raw = await file.text(); } catch {
        this.showSaveStatus('Não consegui ler o arquivo. O save atual não mudou.');
        return;
      }
      // Build 55: só confirma depois de saber que o arquivo é um save
      // válido; cancelar deixa o save atual intacto.
      if (!importSaveJson(raw)) {
        this.showSaveStatus('Arquivo de save inválido. O save atual não mudou.');
        return;
      }
      const ok = this.confirmFn('Importar este save? Isso substitui o save atual deste navegador.');
      if (!ok) {
        this.showSaveStatus('Importação cancelada. O save atual não mudou.');
        return;
      }
      const data = this.onImportSave(raw);
      if (!data) {
        this.showSaveStatus('Arquivo de save inválido. O save atual não mudou.');
        return;
      }
      if (SPECIES.some(sp => sp.id === data.birdId)) this.selection.birdId = data.birdId;
      // Build 52: restaura o padrão e a seed que estão no save; se a
      // seed for gerada, regenera a cidade a partir dela.
      const city = parseCityKey(data.cityKey);
      if (city) {
        this.selection.patternId = city.patternId;
        this.selection.seed = city.seed;
        this.selection.generated = city.generated;
        const manifest = await this.onRestoreCity(city.patternId, city.seed);
        if (manifest) this.manifests[city.patternId] = manifest;
      }
      this.renderBirds(); this.renderCities(); this.renderHomeProgress();
      const cities = Object.keys(data.progress).length;
      this.showSaveStatus(`Save importado: ${cities} ${cities === 1 ? 'cidade' : 'cidades'} de progresso.`);
    });
    // Build 55: apagar o save pede confirmação e volta tudo ao começo.
    (this.el.querySelector('#btn-delete-save') as HTMLElement).addEventListener('click', () => {
      const ok = this.confirmFn('Apagar o save deste navegador? Recorde, refeições e acertos por cidade serão perdidos.');
      if (!ok) {
        this.showSaveStatus('Nada foi apagado.');
        return;
      }
      this.onDeleteSave();
      this.selection.birdId = 'pombo';
      this.selection.patternId = 'orla';
      this.selection.seed = PATTERNS.orla.officialSeed;
      this.selection.generated = false;
      this.renderBirds(); this.renderCities();
      this.showSaveStatus('Save apagado. O jogo voltou ao começo.');
    });
    (this.el.querySelector('#btn-new-city') as HTMLElement).addEventListener('click', () => {
      const manifest = this.onNewCity(this.selection.patternId);
      this.manifests[this.selection.patternId] = manifest;
      this.selection.seed = manifest.seed; this.selection.generated = true;
      this.renderCities();
    });
  }
  private showSaveStatus(text: string) {
    const el = this.el.querySelector('#save-status');
    if (el) el.textContent = text;
  }
  // Build 56: resumo do último voo na tela inicial. Texto puro
  // (textContent), sem HTML vindo de dados do save.
  showFlightSummary(summary: FlightSummary) {
    const box = this.el.querySelector('#flight-summary') as HTMLElement | null;
    const title = this.el.querySelector('#flight-summary-title') as HTMLElement | null;
    const list = this.el.querySelector('#flight-summary-lines') as HTMLElement | null;
    if (!box || !title || !list) return;
    const lines = formatFlightSummaryLines(summary);
    title.textContent = `${summary.newRecord ? 'Novo recorde! ' : ''}Placar ${summary.score} · Recorde ${summary.bestScore}`;
    list.innerHTML = '';
    for (const line of lines) {
      const li = document.createElement('li');
      li.textContent = line;
      list.appendChild(li);
    }
    box.style.display = 'block';
  }
  hideFlightSummary() {
    const box = this.el.querySelector('#flight-summary') as HTMLElement | null;
    if (box) box.style.display = 'none';
  }
  showHome() {
    this.screen = 'home';
    (this.el.querySelector('#menu-home') as HTMLElement).style.display = 'block';
    (this.el.querySelector('#menu-select') as HTMLElement).style.display = 'none';
    this.el.scrollTop = 0;
    this.renderHomeProgress();
  }
  // Build 54: lista das cidades com progresso salvo na tela inicial.
  private renderHomeProgress() {
    const wrap = this.el.querySelector('#home-progress');
    if (!wrap) return;
    wrap.innerHTML = '';
    const rows = citiesWithProgress(this.getSaveData());
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'menu-save';
      empty.textContent = 'Nenhum voo salvo ainda. Escolha uma cidade e vá voar.';
      wrap.appendChild(empty);
      return;
    }
    for (const { cityKey, progress } of rows) {
      const [patternId, ...rest] = cityKey.split(':');
      const seed = rest.join(':');
      const name = PATTERNS[patternId]?.name ?? patternId;
      const row = document.createElement('div');
      row.className = 'progress-row';
      const title = document.createElement('strong');
      title.textContent = seed ? `${name} · ${seed}` : name;
      const detail = document.createElement('span');
      detail.textContent = cityProgressSummary(progress);
      row.append(title, detail);
      wrap.appendChild(row);
    }
  }
  showSelect() {
    this.screen = 'select';
    (this.el.querySelector('#menu-home') as HTMLElement).style.display = 'none';
    (this.el.querySelector('#menu-select') as HTMLElement).style.display = 'block';
    this.el.scrollTop = 0;
    this.notifyBirdCards();
  }
  // Dica na língua do aparelho atual (build 49).
  setContext(ctx: InputContext) {
    if (ctx === this.ctx) return;
    this.ctx = ctx;
    this.renderControls();
  }
  private renderControls() {
    const text = menuControlsSummary(this.ctx);
    for (const id of ['#home-controls', '#select-controls']) {
      const el = this.el.querySelector(id);
      if (el) el.textContent = text;
    }
  }
  setManifest(patternId: string, manifest: CityManifest) {
    // Build 52: o JSON oficial não sobrescreve a cidade gerada que já
    // está selecionada (restaurada do save ou criada agora).
    if (this.selection.patternId === patternId && this.selection.generated &&
        manifest.seed === PATTERNS[patternId].officialSeed) return;
    this.manifests[patternId] = manifest;
    if (this.selection.patternId === patternId && !this.selection.generated) this.selection.seed = manifest.seed;
    this.renderCities();
  }
  setVisible(v: boolean) { this.el.style.display = v ? 'block' : 'none'; }
  refreshBirdCards() { this.notifyBirdCards(); }
  private notifyBirdCards() {
    if (!this.onBirdCards) return;
    const canvases: Record<string, HTMLCanvasElement> = {};
    this.el.querySelectorAll<HTMLCanvasElement>('canvas.bird-3d').forEach(c => {
      canvases[c.dataset.bird!] = c;
    });
    this.onBirdCards(canvases);
  }
  private renderBirds() {
    const wrap = this.el.querySelector('#bird-cards')!;
    wrap.innerHTML = '';
    for (const sp of SPECIES) {
      const card = document.createElement('button');
      card.className = 'bird-card' + (this.selection.birdId === sp.id ? ' selected' : '');
      const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
      const bodyC = hex(sp.colors.body), covertC = hex(sp.colors.covert);
      const headC = hex(sp.colors.head), beakC = hex(sp.colors.beak);
      const bellyC = hex(sp.colors.belly), legC = hex(sp.colors.leg);
      const eyeC = hex(sp.colors.eye), tailC = hex(sp.colors.tail);
      // Silhueta fofa de perfil: reserva enquanto o modelo 3D não
      // carrega (o canvas 3D animado cobre ela quando está pronto).
      const beakTip = sp.id === 'pombo' ? 106 : 112;
      card.innerHTML = `
        <span class="bird-stage">
          <canvas class="bird-3d" data-bird="${sp.id}" width="360" height="240" aria-hidden="true"></canvas>
          <svg viewBox="0 0 120 54" class="bird-svg" aria-hidden="true">
            <path d="M10 38 L34 29 L36 42 L14 45Z" fill="${tailC}" stroke="#40586b" stroke-width="1.5"/>
            <ellipse cx="58" cy="32" rx="27" ry="15" fill="${bodyC}" stroke="#40586b" stroke-width="1.5" transform="rotate(-7 58 32)"/>
            <ellipse cx="64" cy="38" rx="17" ry="9" fill="${bellyC}"/>
            <path d="M38 24 Q64 14 80 29 Q62 43 42 39 Q34 31 38 24Z" fill="${covertC}" stroke="#40586b" stroke-width="1.4"/>
            <circle cx="85" cy="19" r="11.5" fill="${headC}" stroke="#40586b" stroke-width="1.5"/>
            <path d="M95 16 L${beakTip} 20 L95 24Z" fill="${beakC}" stroke="#40586b" stroke-width="1"/>
            <circle cx="88" cy="17" r="2.4" fill="${eyeC}"/>
            <circle cx="88.8" cy="16.2" r="0.8" fill="#fff"/>
            <path d="M56 46 L56 51 M52 51 L60 51 M68 46 L68 51 M64 51 L72 51" stroke="${legC}" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </span>
        <strong>${sp.name}</strong>
        <span class="tagline">${sp.tagline}</span>
        ${STAT_LABELS.map(([k, label]) => `
          <span class="stat"><span>${label}</span><span class="stat-bar"><i style="width:${(sp.stats as any)[k] * 20}%"></i></span></span>`).join('')}`;
      card.addEventListener('click', () => { this.selection.birdId = sp.id; this.renderBirds(); });
      wrap.appendChild(card);
    }
    this.notifyBirdCards();
  }
  private renderCities() {
    const wrap = this.el.querySelector('#city-cards')!;
    wrap.innerHTML = '';
    for (const pat of Object.values(PATTERNS)) {
      const card = document.createElement('button');
      card.className = 'city-card' + (this.selection.patternId === pat.id ? ' selected' : '');
      const manifest = this.manifests[pat.id];
      card.innerHTML = `
        <canvas width="144" height="144"></canvas>
        <span class="city-info"><strong>${pat.name}</strong>
        <span class="tagline">${pat.description}</span>
        <span class="seed">seed: ${manifest ? manifest.seed : pat.officialSeed}${this.selection.patternId === pat.id && this.selection.generated ? ' (gerada)' : ''}</span>
        <span class="city-progress">${cityProgressSummary(this.getSaveData().progress[pat.id + ':' + (manifest ? manifest.seed : pat.officialSeed)])}</span></span>`;
      if (manifest) drawMinimap(card.querySelector('canvas')!, manifest);
      card.addEventListener('click', () => {
        this.selection.patternId = pat.id;
        const m = this.manifests[pat.id];
        this.selection.seed = m ? m.seed : pat.officialSeed;
        this.selection.generated = !!(m && m.seed !== pat.officialSeed);
        this.renderCities();
      });
      wrap.appendChild(card);
    }
  }
}
