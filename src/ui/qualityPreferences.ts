export type QualityMode = 'auto' | 'alta' | 'media' | 'baixa';
export type ViewDistMode = 'curta' | 'padrao' | 'longa';
export type TrafficMode = 'normal' | 'baixo' | 'desligado';

export interface QualityPrefs {
  mode: QualityMode;
  viewDistance: ViewDistMode;
  traffic: TrafficMode;
}

export const QUALITY_PREFS_KEY = 'voo-livre:quality-prefs';

export function loadQualityPrefs(storage: Pick<Storage, 'getItem'> = localStorage): QualityPrefs {
  try {
    const raw = storage.getItem(QUALITY_PREFS_KEY);
    if (raw) {
      const prefs = JSON.parse(raw);
      return {
        mode: ['auto', 'alta', 'media', 'baixa'].includes(prefs.mode) ? prefs.mode : 'auto',
        viewDistance: ['curta', 'padrao', 'longa'].includes(prefs.viewDistance) ? prefs.viewDistance : 'padrao',
        traffic: ['normal', 'baixo', 'desligado'].includes(prefs.traffic) ? prefs.traffic : 'normal',
      };
    }
  } catch { /* ignore invalid or unavailable preferences */ }
  return { mode: 'auto', viewDistance: 'padrao', traffic: 'normal' };
}

export function saveQualityPrefs(
  prefs: QualityPrefs,
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  try { storage.setItem(QUALITY_PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore unavailable storage */ }
}
