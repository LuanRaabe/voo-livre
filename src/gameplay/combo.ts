// Build 62: combo de acertos. Acertar cocô em sequência (dentro da
// janela de COMBO_WINDOW segundos) multiplica os pontos do acerto, até
// COMBO_MAX_MULTIPLIER. Estado puro, testável sem o jogo.
export const COMBO_WINDOW = 6;
export const COMBO_MAX_MULTIPLIER = 4;

export interface ComboState { count: number; lastHitAt: number; }
export interface PoopComboHit {
  count: number;
  multiplier: number;
  points: number;
  active: boolean;
}

export function createComboState(): ComboState {
  return { count: 0, lastHitAt: -Infinity };
}

export function resetCombo(state: ComboState) {
  state.count = 0;
  state.lastHitAt = -Infinity;
}

export function comboMultiplier(count: number): number {
  if (!Number.isFinite(count) || count < 1) return 1;
  return Math.min(Math.floor(count), COMBO_MAX_MULTIPLIER);
}

// Registra um acerto no instante `now`: mantém a sequência se o acerto
// anterior foi há no máximo COMBO_WINDOW segundos; senão recomeça no 1.
// Os pontos devolvidos já vêm multiplicados.
export function registerPoopHit(state: ComboState, basePoints: number, now: number): PoopComboHit {
  const dt = now - state.lastHitAt;
  const continues = state.count > 0 && dt >= 0 && dt <= COMBO_WINDOW;
  state.count = continues ? state.count + 1 : 1;
  state.lastHitAt = now;
  const multiplier = comboMultiplier(state.count);
  const base = Number.isFinite(basePoints) && basePoints > 0 ? Math.floor(basePoints) : 0;
  return { count: state.count, multiplier, points: base * multiplier, active: state.count > 1 };
}

// Verdadeiro enquanto a sequência ainda vale (para o aviso no HUD).
export function comboActive(state: ComboState, now: number): boolean {
  if (state.count < 2) return false;
  const dt = now - state.lastHitAt;
  return dt >= 0 && dt <= COMBO_WINDOW;
}

export function comboLabel(state: ComboState, now: number): string | null {
  if (!comboActive(state, now)) return null;
  return `Combo x${comboMultiplier(state.count)}`;
}
