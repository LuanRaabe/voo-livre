// Controle (Gamepad API, build 48): Bluetooth/USB no celular e no
// PC, sem instalar nada. Mapeamento padrão (standard mapping):
// analógico esquerdo vira + pitch (pra cima sobe, igual ao joystick
// da tela; pousado, pra cima anda pra frente), analógico direito
// gira a câmera, RT ou A segurando bate asa, B cocô, X cisca (grama/terra), Y pousa/decola,
// LB/RB zoom da câmera, Start pausa. O mapeamento é função pura
// (testável sem navegador); a classe só faz polling + borda dos
// botões de ação.
export interface PadButton { pressed: boolean; value: number; }
export interface PadSnapshot {
  axes: readonly number[];
  buttons: readonly PadButton[];
}
export interface PadState {
  connected: boolean;
  turn: number;   // analógico esquerdo X (-1 esquerda, +1 direita)
  pitch: number;  // analógico esquerdo Y invertido (+1 sobe)
  camX: number;   // analógico direito X
  camY: number;   // analógico direito Y (+1 pra baixo, igual arrastar)
  flap: boolean;  // A ou RT segurando
  boost: boolean; // RT ou LT segurando (acelerar / correr)
  poop: boolean;  // B
  peck: boolean;  // X (ciscar na grama/terra)
  land: boolean;  // Y
  look: boolean;  // D-pad esquerda
  sing: boolean;  // D-pad cima
  bath: boolean;  // D-pad direita
  sleep: boolean; // D-pad baixo
  zoomIn: boolean;  // RB
  zoomOut: boolean; // LB
  rt: number;       // RT analógico (0..1: acelera / bate asa proporcional)
  lt: number;       // LT analógico (0..1: freia / ré proporcional em 0 m/s)
  lb: boolean;      // LB (lateral esquerda em pairar)
  rb: boolean;      // RB (lateral direita em pairar)
  start: boolean;   // Start/Menu
}
export const PAD_DEADZONE = 0.18;
// Zona morta com reescala: dentro dela é 0, fora volta a 0..1 sem
// salto (analógico gasto não vira o pássaro sozinho).
export function applyDeadzone(v: number, dz = PAD_DEADZONE): number {
  const a = Math.abs(v);
  if (a <= dz) return 0;
  return Math.sign(v) * Math.min(1, (a - dz) / (1 - dz));
}
const btn = (pad: PadSnapshot, i: number) => pad.buttons[i]?.pressed ?? false;
export function mapGamepad(pad: PadSnapshot | null): PadState {
  if (!pad) return {
    connected: false, turn: 0, pitch: 0, camX: 0, camY: 0, flap: false, boost: false,
    poop: false, peck: false, land: false, look: false, sing: false, bath: false, sleep: false,
    zoomIn: false, zoomOut: false, rt: 0, lt: 0, lb: false, rb: false, start: false,
  };
  const rt = pad.buttons[7];
  const lt = pad.buttons[6];
  return {
    connected: true,
    turn: applyDeadzone(pad.axes[0] ?? 0),
    pitch: -applyDeadzone(pad.axes[1] ?? 0),
    camX: applyDeadzone(pad.axes[2] ?? 0),
    camY: applyDeadzone(pad.axes[3] ?? 0),
    flap: btn(pad, 0) || (rt?.pressed ?? false) || (rt?.value ?? 0) > 0.25,
    boost: (rt?.pressed ?? false) || (rt?.value ?? 0) > 0.25 || (lt?.pressed ?? false) || (lt?.value ?? 0) > 0.25,
    poop: btn(pad, 1),
    peck: btn(pad, 2),
    land: btn(pad, 3),
    look: btn(pad, 14),
    sing: btn(pad, 12),
    bath: btn(pad, 15),
    sleep: btn(pad, 13),
    zoomOut: btn(pad, 4),
    zoomIn: btn(pad, 5),
    rt: Math.max(0, Math.min(1, rt?.value ?? (rt?.pressed ? 1 : 0))),
    lt: Math.max(0, Math.min(1, lt?.value ?? (lt?.pressed ? 1 : 0))),
    lb: btn(pad, 4),
    rb: btn(pad, 5),
    start: btn(pad, 9),
  };
}
// Algum botão/eixo em uso agora (pra dica trocar pra "controle").
export function padActive(p: PadState): boolean {
  return p.connected && (p.flap || p.boost || p.poop || p.peck || p.land || p.look || p.sing || p.bath || p.sleep || p.start ||
    p.zoomIn || p.zoomOut || p.turn !== 0 || p.pitch !== 0 ||
    p.camX !== 0 || p.camY !== 0);
}
export class GamepadInput {
  state: PadState = mapGamepad(null);
  private prev = { poop: false, peck: false, land: false, look: false, sing: false, bath: false, sleep: false, start: false };
  // Bordas de subida do último poll (ação de um toque só).
  pressed = { poop: false, peck: false, land: false, look: false, sing: false, bath: false, sleep: false, start: false };
  constructor(private onConnectionChange: (connected: boolean) => void = () => {}) {
    // O evento avisa na hora; o poll também detecta (navegador só
    // expõe o controle depois do primeiro botão, em alguns casos).
    window.addEventListener('gamepadconnected', () => this.poll());
    window.addEventListener('gamepaddisconnected', () => this.poll());
  }
  poll(): PadState {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads
      ? navigator.getGamepads() : [];
    const pad = [...pads].find(p => p && p.connected) ?? null;
    const was = this.state.connected;
    this.state = mapGamepad(pad);
    this.pressed = {
      poop: this.state.poop && !this.prev.poop,
      peck: this.state.peck && !this.prev.peck,
      land: this.state.land && !this.prev.land,
      look: this.state.look && !this.prev.look,
      sing: this.state.sing && !this.prev.sing,
      bath: this.state.bath && !this.prev.bath,
      sleep: this.state.sleep && !this.prev.sleep,
      start: this.state.start && !this.prev.start,
    };
    this.prev = {
      poop: this.state.poop, peck: this.state.peck, land: this.state.land,
      look: this.state.look, sing: this.state.sing, bath: this.state.bath, sleep: this.state.sleep,
      start: this.state.start,
    };
    if (this.state.connected !== was) this.onConnectionChange(this.state.connected);
    return this.state;
  }
}
