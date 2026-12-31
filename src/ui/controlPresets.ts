// Presets e preferências de controle persistidas em localStorage.
export type ControlPreset = 'padrao' | 'minimalista' | 'twin-stick';

export interface ControlPrefs {
  preset: ControlPreset;
  invertY: boolean;
  autoRearCam: boolean;
  stickSens: number; // 0.7..1.4
}

const STORAGE_KEY = 'voo-livre-control-prefs-v1';

export const DEFAULT_CONTROL_PREFS: ControlPrefs = {
  preset: 'padrao',
  invertY: false,
  autoRearCam: true,
  stickSens: 1.0,
};

export const CONTROL_PRESETS: { id: ControlPreset; label: string; desc: string }[] = [
  { id: 'padrao', label: 'Padrão (3 botões)', desc: 'Analógico esquerdo + Decolar/Pousar, Acelerar e Ações.' },
  { id: 'minimalista', label: 'Minimalista', desc: 'Analógico esquerdo + Acelerar e Ações (toque livre para pular/pairar).' },
  { id: 'twin-stick', label: 'Dois Analógicos', desc: 'Esquerdo gira/inclina; direito acelera, freia/ré e voa de lado no planeio + botão Ações.' },
];

export function loadControlPrefs(): ControlPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONTROL_PREFS };
    const p = JSON.parse(raw);
    const preset: ControlPreset =
      p.preset === 'minimalista' || p.preset === 'twin-stick' ? p.preset : 'padrao';
    return {
      preset,
      invertY: Boolean(p.invertY),
      autoRearCam: p.autoRearCam !== false,
      stickSens: typeof p.stickSens === 'number' ? Math.max(0.7, Math.min(1.4, p.stickSens)) : 1.0,
    };
  } catch {
    return { ...DEFAULT_CONTROL_PREFS };
  }
}

export function saveControlPrefs(prefs: ControlPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch { /* sem storage, sem drama */ }
}
