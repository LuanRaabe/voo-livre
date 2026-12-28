// Save versionado, separado por modo (build 59). Persiste no
// localStorage do navegador; se o armazenamento não existir ou
// falhar (modo privado, cota), o jogo segue só na sessão.
//
// Versão 2: um compartimento por modo —
//   { version: 2, mode: 'livre'|'historia', livre: {...}, historia: {...} }
// onde cada compartimento é o save de sempre (último pássaro,
// última cidade, progresso por cidade). Recorde/refeições/acertos
// de um modo nunca vazam pro outro.
//
// Versão 1 (builds 51–58, um save só) migra na leitura: vira o
// compartimento do Modo Livre e a História nasce zerada. Importar
// um JSON v1 antigo substitui só o Modo Livre e preserva a
// História atual; importar um v2 substitui os dois modos.
import { isGameMode, STORY_CITY_KEY, type GameMode } from './modes';

export interface CityProgress { bestScore: number; meals: number; poopHits: number; flights: number; }
export interface ModeSave {
  birdId: string;
  cityKey: string; // "pattern:seed"
  progress: Record<string, CityProgress>;
  // Só no História (build 67): progresso da história "A carta pra
  // casa" — etapa da missão, memórias, cor do bairro e entregas.
  story?: StoryProgress;
}
// Progresso do Modo História. Etapa é string pra leitura tolerante
// (etapa desconhecida cai em 'acorda' no parse).
export interface StoryProgress {
  stage: string;
  memories: string[];
  colorLevel: number; // 0 lavado .. 1 vivo
  delivered: string[];
}
export interface SaveData {
  version: 2;
  mode: GameMode; // último modo jogado (menu abre nele)
  livre: ModeSave;
  historia: ModeSave;
}
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}
export const SAVE_STORAGE_KEY = 'voo-livre:save';

export function defaultModeSave(mode: GameMode): ModeSave {
  return mode === 'historia'
    ? { birdId: 'pombo', cityKey: STORY_CITY_KEY, progress: {},
        story: { stage: 'acorda', memories: [], colorLevel: 0, delivered: [] } }
    : { birdId: 'pombo', cityKey: 'orla:fortaleza-01', progress: {} };
}

export function defaultSaveData(): SaveData {
  return {
    version: 2, mode: 'livre',
    livre: defaultModeSave('livre'),
    historia: defaultModeSave('historia'),
  };
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

// Leitura tolerante de um compartimento: campos inválidos caem no
// padrão daquele modo, progresso válido é preservado.
function parseModeSave(raw: any, mode: GameMode): ModeSave {
  const data = defaultModeSave(mode);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return data;
  if (typeof raw.birdId === 'string' && raw.birdId) data.birdId = raw.birdId;
  if (typeof raw.cityKey === 'string' && raw.cityKey.includes(':')) data.cityKey = raw.cityKey;
  if (raw.progress && typeof raw.progress === 'object' && !Array.isArray(raw.progress)) {
    for (const [key, p] of Object.entries(raw.progress)) {
      if (!key || !p || typeof p !== 'object') continue;
      const q = p as any;
      data.progress[key] = {
        bestScore: count(q.bestScore), meals: count(q.meals),
        poopHits: count(q.poopHits), flights: count(q.flights),
      };
    }
  }
  if (mode === 'historia' && raw.story && typeof raw.story === 'object' &&
      !Array.isArray(raw.story)) {
    const st = raw.story as any;
    const strs = (v: unknown) => Array.isArray(v)
      ? v.filter((x: unknown) => typeof x === 'string') as string[] : [];
    data.story = {
      stage: typeof st.stage === 'string' && st.stage ? st.stage : 'acorda',
      memories: strs(st.memories),
      colorLevel: typeof st.colorLevel === 'number' && Number.isFinite(st.colorLevel)
        ? Math.max(0, Math.min(1, st.colorLevel)) : 0,
      delivered: strs(st.delivered),
    };
  }
  return data;
}

// Leitura tolerante do save inteiro: JSON corrompido ou versão
// desconhecida cai no padrão; v1 migra pro compartimento Livre.
export function parseSaveData(raw: string | null): SaveData {
  const data = defaultSaveData();
  if (!raw) return data;
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return data; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return data;
  if (parsed.version === 1) {
    data.livre = parseModeSave(parsed, 'livre');
    return data;
  }
  if (parsed.version !== 2) return data;
  if (isGameMode(parsed.mode)) data.mode = parsed.mode;
  data.livre = parseModeSave(parsed.livre, 'livre');
  data.historia = parseModeSave(parsed.historia, 'historia');
  return data;
}

// Exportação em JSON legível: leva os dois modos de uma vez, sem
// criptografia. Quem importa num navegador com save v1 antigo
// recebe a História junto (applyImport trata os dois formatos).
export function exportSaveJson(data: SaveData): string {
  return JSON.stringify(data, null, 2);
}

// Leitura de um save importado: aceita v2 (dois modos) e v1
// (só Livre, formato das builds 51–58). Devolve null se o texto
// não for um save válido. No v1, o compartimento História vem
// zerado aqui — quem aplica decide preservar o atual
// (Save.applyImport preserva).
export function importSaveJson(raw: string): SaveData | null {
  if (!raw) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const version = (parsed as any).version;
  if (version !== 1 && version !== 2) return null;
  return parseSaveData(raw);
}

export function importedSaveVersion(raw: string): 1 | 2 | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
        (parsed.version === 1 || parsed.version === 2)) return parsed.version;
  } catch { /* inválido */ }
  return null;
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch { /* acesso bloqueado */ }
  return null;
}

export class Save {
  data: SaveData;
  constructor(private storage: StorageLike | null = defaultStorage()) {
    let raw: string | null = null;
    try { raw = this.storage ? this.storage.getItem(SAVE_STORAGE_KEY) : null; } catch { raw = null; }
    this.data = parseSaveData(raw);
  }
  // Compartimento do modo (padrão: o modo atual).
  modeData(mode: GameMode = this.data.mode): ModeSave {
    return this.data[mode];
  }
  setMode(mode: GameMode): void {
    this.data.mode = mode;
  }
  progressFor(cityKey: string, mode: GameMode = this.data.mode): CityProgress {
    const data = this.data[mode];
    if (!data.progress[cityKey]) data.progress[cityKey] = { bestScore: 0, meals: 0, poopHits: 0, flights: 0 };
    return data.progress[cityKey];
  }
  // Aplica um save importado; se o texto for inválido, o save atual
  // fica intacto. JSON v1 antigo substitui só o Modo Livre (a
  // História atual fica); v2 substitui os dois modos.
  applyImport(raw: string): boolean {
    const data = importSaveJson(raw);
    if (!data) return false;
    if (importedSaveVersion(raw) === 1) {
      this.data.livre = data.livre;
      this.data.mode = 'livre';
    } else {
      this.data = data;
    }
    this.persist();
    return true;
  }
  // Grava o estado atual; devolve false se não houver armazenamento ou
  // a gravação falhar, sem interromper a partida.
  persist(): boolean {
    if (!this.storage) return false;
    try { this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data)); return true; }
    catch { return false; }
  }
  // Build 55: apaga o save e volta ao padrão (os dois modos).
  // Remove a chave do armazenamento quando dá; sem removeItem (ou
  // sem armazenamento), tenta gravar o padrão.
  clear(): boolean {
    this.data = defaultSaveData();
    if (!this.storage) return false;
    try {
      if (typeof this.storage.removeItem === 'function') this.storage.removeItem(SAVE_STORAGE_KEY);
      else this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch { return false; }
  }
  // True quando há qualquer progresso salvo (num modo, ou nos dois).
  hasProgress(mode?: GameMode): boolean {
    const modes: GameMode[] = mode ? [mode] : ['livre', 'historia'];
    return modes.some(m => Object.values(this.data[m].progress)
      .some(p => p && (p.bestScore > 0 || p.meals > 0 || p.poopHits > 0 || p.flights > 0))
      || (m === 'historia' && !!this.data.historia.story &&
        (this.data.historia.story.stage !== 'acorda' ||
         this.data.historia.story.delivered.length > 0)));
  }
}

// Grava o recorde da cidade atual do modo atual no save. Só sobe o
// recorde (nunca desce) e preserva os outros contadores. Devolve
// false se a gravação falhar.
export function saveBestScore(save: Save, score: number): boolean {
  if (!Number.isFinite(score) || score < 0) return false;
  const prog = save.progressFor(save.modeData().cityKey);
  const points = Math.floor(score);
  if (points > prog.bestScore) prog.bestScore = points;
  return save.persist();
}

// Texto curto do progresso de uma cidade para o menu.
// Aceita progresso ausente ou zerado e devolve a frase de "sem voos".
export function cityProgressSummary(p: CityProgress | null | undefined): string {
  const bestScore = p ? count(p.bestScore) : 0;
  const meals = p ? count(p.meals) : 0;
  const poopHits = p ? count(p.poopHits) : 0;
  const flights = p ? count(p.flights) : 0;
  if (!bestScore && !meals && !poopHits && !flights) return 'Sem voos ainda';
  const parts = [
    `Recorde ${bestScore}`,
    `${meals} ${meals === 1 ? 'refeição' : 'refeições'}`,
    `${poopHits} ${poopHits === 1 ? 'acerto' : 'acertos'}`,
    `${flights} ${flights === 1 ? 'voo' : 'voos'}`,
  ];
  return parts.join(' · ');
}

// Cidades com algum progresso salvo num compartimento, da maior
// pontuação para a menor (empate pelo nome da chave). Chaves
// zeradas ficam de fora.
export function citiesWithProgress(data: ModeSave): { cityKey: string; progress: CityProgress }[] {
  const out: { cityKey: string; progress: CityProgress }[] = [];
  for (const [cityKey, p] of Object.entries(data.progress)) {
    if (!p) continue;
    const progress: CityProgress = {
      bestScore: count(p.bestScore), meals: count(p.meals),
      poopHits: count(p.poopHits), flights: count(p.flights),
    };
    if (progress.bestScore || progress.meals || progress.poopHits || progress.flights) {
      out.push({ cityKey, progress });
    }
  }
  return out.sort((a, b) => b.progress.bestScore - a.progress.bestScore || a.cityKey.localeCompare(b.cityKey));
}
