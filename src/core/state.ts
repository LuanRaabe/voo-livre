// Estados explícitos do jogo (roubado da proposta do ChatGPT).
export type GameState = 'menu' | 'loading' | 'flying' | 'paused' | 'debug';
export class StateMachine {
  state: GameState = 'menu';
  private listeners: ((s: GameState) => void)[] = [];
  set(s: GameState) { if (s !== this.state) { this.state = s; this.listeners.forEach(f => f(s)); } }
  onChange(f: (s: GameState) => void) { this.listeners.push(f); }
}
