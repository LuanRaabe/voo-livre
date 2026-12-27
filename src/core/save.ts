// Save versionado, por cidade. Persiste no localStorage do navegador
// (recorde, refeições, acertos, último pássaro/cidade); se o
// armazenamento não existir ou falhar (modo privado, cota), o jogo
// segue só na sessão sem quebrar.
export interface CityProgress { bestScore: number; meals: number; poopHits: number; flights: number; }
export interface SaveData {
  version: 1;
  birdId: string;
  cityKey: string; // "pattern:seed"
  progress: Record<string, CityProgress>;
}
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}
export const SAVE_STORAGE_KEY = 'voo-livre:save';

export function defaultSaveData(): SaveData {
  return { version: 1, birdId: 'pombo', cityKey: 'orla:fortaleza-01', progress: {} };
}

function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

// Leitura tolerante: JSON corrompido, versão desconhecida ou campos
// inválidos caem nos valores padrão; progresso antigo é preservado.
export function parseSaveData(raw: string | null): SaveData {
  const data = defaultSaveData();
  if (!raw) return data;
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { return data; }
  if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return data;
  if (typeof parsed.birdId === 'string' && parsed.birdId) data.birdId = parsed.birdId;
  if (typeof parsed.cityKey === 'string' && parsed.cityKey.includes(':')) data.cityKey = parsed.cityKey;
  if (parsed.progress && typeof parsed.progress === 'object' && !Array.isArray(parsed.progress)) {
    for (const [key, p] of Object.entries(parsed.progress)) {
      if (!key || !p || typeof p !== 'object') continue;
      const q = p as any;
      data.progress[key] = {
        bestScore: count(q.bestScore), meals: count(q.meals),
        poopHits: count(q.poopHits), flights: count(q.flights),
      };
    }
  }
  return data;
}

// Exportação em JSON legível: leva o SaveData inteiro (versão, último
// pássaro/cidade e progresso por cidade), sem criptografia.
export function exportSaveJson(data: SaveData): string {
  return JSON.stringify(data, null, 2);
}

// Leitura de um save importado: exige JSON de objeto com a versão
// conhecida; os campos passam pela mesma leitura tolerante do save do
// navegador. Devolve null se o texto não for um save válido.
export function importSaveJson(raw: string): SaveData | null {
  if (!raw) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  if ((parsed as any).version !== 1) return null;
  return parseSaveData(raw);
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
  progressFor(cityKey: string): CityProgress {
    if (!this.data.progress[cityKey]) this.data.progress[cityKey] = { bestScore: 0, meals: 0, poopHits: 0, flights: 0 };
    return this.data.progress[cityKey];
  }
  // Aplica um save importado; se o texto for inválido, o save atual
  // fica intacto. Devolve false nesse caso.
  applyImport(raw: string): boolean {
    const data = importSaveJson(raw);
    if (!data) return false;
    this.data = data;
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
  // Build 55: apaga o save e volta ao padrão. Remove a chave do
  // armazenamento quando dá; sem removeItem (ou sem armazenamento),
  // tenta gravar o padrão e devolve false se não houver onde gravar.
  clear(): boolean {
    this.data = defaultSaveData();
    if (!this.storage) return false;
    try {
      if (typeof this.storage.removeItem === 'function') this.storage.removeItem(SAVE_STORAGE_KEY);
      else this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch { return false; }
  }
  // Build 55: true quando há qualquer progresso salvo por cidade.
  hasProgress(): boolean {
    return Object.values(this.data.progress).some(p => p && (p.bestScore > 0 || p.meals > 0 || p.poopHits > 0 || p.flights > 0));
  }
}

// Build 53: grava o recorde da cidade atual no save. Antes o recorde só
// era gravado ao comer, ciscar ou acertar cocô; agora também vai ao
// pousar, pausar e fechar a aba. Só sobe o recorde (nunca desce) e
// preserva os outros contadores. Devolve false se a gravação falhar.
export function saveBestScore(save: Save, score: number): boolean {
  if (!Number.isFinite(score) || score < 0) return false;
  const prog = save.progressFor(save.data.cityKey);
  const points = Math.floor(score);
  if (points > prog.bestScore) prog.bestScore = points;
  return save.persist();
}

// Build 54: texto curto do progresso de uma cidade para o menu.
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

// Build 54: cidades com algum progresso salvo, da maior pontuação
// para a menor (empate pelo nome da chave). Chaves zeradas ficam de fora.
export function citiesWithProgress(data: SaveData): { cityKey: string; progress: CityProgress }[] {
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
}
