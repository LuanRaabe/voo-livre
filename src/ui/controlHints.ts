// Dicas de controle por contexto (build 49): a tela fala a língua
// do aparelho que o jogador está usando agora — teclas no PC,
// botões/joystick no celular, botões do controle quando ele está
// conectado e em uso. Lógica pura, testável sem navegador; quem
// detecta o aparelho é o Input (último dispositivo usado).
export type InputContext = 'keyboard' | 'touch' | 'gamepad';
export type HintSituation = 'flying' | 'landed' | 'landed-peck';

export const ACTION_LABELS: Record<InputContext, Record<string, string>> = {
  keyboard: {
    flap: 'segurar Espaço', turn: 'A/D', pitch: 'W/S', dive: 'Shift',
    poop: 'F', land: 'E', walk: 'W/S', peck: 'C', camera: 'arrastar o mouse',
    zoom: 'roda do mouse', pause: 'Esc', map: 'clicar no minimapa',
  },
  touch: {
    flap: 'segurar Bater asas', turn: 'analógico pra esquerda/direita',
    pitch: 'analógico pra cima/baixo', dive: 'analógico bem pra baixo',
    poop: 'botão Cocô', land: 'botão Pouso', walk: 'analógico pra cima/baixo',
    peck: 'botão Ciscar', camera: 'arrastar no centro da tela',
    zoom: 'pinça', pause: 'botão ❚❚', map: 'tocar no minimapa',
  },
  gamepad: {
    flap: 'segurar RT ou A', turn: 'analógico esquerdo pra esquerda/direita',
    pitch: 'analógico esquerdo pra cima/baixo', dive: 'analógico esquerdo bem pra baixo',
    poop: 'B', land: 'Y', walk: 'analógico esquerdo pra cima/baixo',
    peck: 'X', camera: 'analógico direito', zoom: 'LB/RB',
    pause: 'Start', map: 'clicar no minimapa',
  },
};

export const actionLabel = (ctx: InputContext, action: string) =>
  ACTION_LABELS[ctx][action] ?? action;

// Linha de dica do HUD conforme aparelho + situação.
export function controlHint(ctx: InputContext, situation: HintSituation): string {
  const a = ACTION_LABELS[ctx];
  if (situation === 'landed-peck')
    return `Grama/terra: ${a.peck} cisca (25% de minhoca) · ${a.walk} anda · ${a.land} ou ${a.flap} decola`;
  if (situation === 'landed')
    return `${a.walk} anda · ${a.land} ou ${a.flap} decola · ciscar só na grama ou na terra`;
  return `${a.turn} vira · ${a.pitch} mergulha/sobe · ${a.flap} bate asa (empuxo no bico) · ${a.poop} cocô · ${a.land} pouso`;
}

// Resumo curto pro menu inicial, só do aparelho atual.
export function menuControlsSummary(ctx: InputContext): string {
  const a = ACTION_LABELS[ctx];
  const device = ctx === 'keyboard' ? 'Teclado'
    : ctx === 'touch' ? 'Celular (gira pra paisagem)' : 'Controle conectado';
  return `${device}: ${a.flap} bate asa — bico reto acelera, pra cima sobe acelerando pouco, ` +
    `pra baixo acelera muito; soltar plana. ${a.turn} vira · ${a.pitch} mergulha/sobe · ` +
    `${a.poop} cocô · ${a.land} pousa/decola · pousado na grama/terra, ${a.peck} cisca atrás de minhoca · ` +
    `${a.camera} gira a câmera (${a.zoom} = zoom) · ${a.map} abre o mapa · ${a.pause} pausa.`;
}

// Aparelho inicial antes de qualquer tecla/toque: celular/tablet
// (ponteiro grosso) começa em touch; o resto, teclado. Controle
// conectado assume quando aparece/é usado (main/Input).
export function initialInputContext(coarsePointer: boolean, maxTouchPoints: number): InputContext {
  return coarsePointer || maxTouchPoints > 0 ? 'touch' : 'keyboard';
}

const CTRL_SVG = {
  joy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.6" fill="currentColor"/></svg>',
  accel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M13 3L5 14h6l-1 7 9-11h-6l0-7z"/></svg>',
  takeoff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V6"/><path d="M7 11l5-5 5 5"/><path d="M5 19.5h14"/></svg>',
  land: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v12"/><path d="M7 12.5l5 5 5-5"/><path d="M5 20h14"/></svg>',
  actions: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="2.2" fill="currentColor"/><circle cx="12" cy="5" r="1.7"/><circle cx="18.1" cy="8.5" r="1.7"/><circle cx="18.1" cy="15.5" r="1.7"/><circle cx="12" cy="19" r="1.7"/><circle cx="5.9" cy="15.5" r="1.7"/><circle cx="5.9" cy="8.5" r="1.7"/></svg>',
  poop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 4c1 2 0 3.5-1 4.5 2 0 3.5 1.3 3.5 3 2 .3 3.5 1.8 3.5 3.6 0 2-1.8 3.4-4 3.4H10c-2.2 0-4-1.4-4-3.4 0-1.8 1.5-3.3 3.5-3.6 0-1.7 1.5-3 3.5-3"/></svg>',
  peck: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M6 19l6-10 6 4-12 6z"/><path d="M12 9l4-4"/><circle cx="18" cy="18" r="1.5" fill="currentColor"/></svg>',
  look: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.7" fill="currentColor"/></svg>',
  sing: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M9 17.5V7l10-2v10.5"/><circle cx="7" cy="17.5" r="2.5"/><circle cx="17" cy="15.5" r="2.5"/></svg>',
  bath: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M12 4.5s5.5 6.2 5.5 9.8a5.5 5.5 0 1 1-11 0c0-3.6 5.5-9.8 5.5-9.8z"/></svg>',
  sleep: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1"><path d="M17.5 15.2A7 7 0 0 1 8.8 6.5a7 7 0 1 0 8.7 8.7z"/></svg>',
  map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.4"/><rect x="14" y="5" width="4" height="14" rx="1.4"/></svg>',
};

const CONTROLS_ROWS: {
  name: string; touch: string; xbox: string; ps: string; kb: string[];
}[] = [
  { name: 'Mover / Voar', touch: `<span class="ico-badge">${CTRL_SVG.joy}</span>`, xbox: 'LS', ps: 'L3', kb: ['WASD', 'Setas'] },
  { name: 'Acelerar / Correr', touch: `<span class="ico-badge blue">${CTRL_SVG.accel}</span>`, xbox: 'RT / LT', ps: 'R2 / L2', kb: ['Shift'] },
  { name: 'Decolar / Pousar', touch: `<span class="ico-badge yellow">${CTRL_SVG.takeoff}</span><span class="ico-badge yellow">${CTRL_SVG.land}</span>`, xbox: 'Y / A', ps: '△ / ✕', kb: ['E', 'Espaço'] },
  { name: 'Cocô', touch: `<span class="ico-badge">${CTRL_SVG.actions}</span><span class="ico-badge sep">→</span><span class="ico-badge">${CTRL_SVG.poop}</span>`, xbox: 'B', ps: '○', kb: ['F'] },
  { name: 'Ciscar / Bicar', touch: `<span class="ico-badge">${CTRL_SVG.actions}</span><span class="ico-badge sep">→</span><span class="ico-badge">${CTRL_SVG.peck}</span>`, xbox: 'X', ps: '□', kb: ['C'] },
  { name: 'Olhar ao redor', touch: `<span class="ico-badge">${CTRL_SVG.actions}</span><span class="ico-badge sep">→</span><span class="ico-badge">${CTRL_SVG.look}</span>`, xbox: 'D-pad ←', ps: 'Direc. ←', kb: ['1'] },
  { name: 'Cantar / Rugir', touch: `<span class="ico-badge">${CTRL_SVG.actions}</span><span class="ico-badge sep">→</span><span class="ico-badge">${CTRL_SVG.sing}</span>`, xbox: 'D-pad ↑', ps: 'Direc. ↑', kb: ['2'] },
  { name: 'Banho / Sacudir', touch: `<span class="ico-badge">${CTRL_SVG.actions}</span><span class="ico-badge sep">→</span><span class="ico-badge">${CTRL_SVG.bath}</span>`, xbox: 'D-pad →', ps: 'Direc. →', kb: ['3'] },
  { name: 'Dormir / Acordar', touch: `<span class="ico-badge">${CTRL_SVG.actions}</span><span class="ico-badge sep">→</span><span class="ico-badge">${CTRL_SVG.sleep}</span>`, xbox: 'D-pad ↓', ps: 'Direc. ↓', kb: ['4'] },
  { name: 'Câmera / Zoom', touch: `<span class="ico-badge">Arrastar / Pinça</span>`, xbox: 'RS · LB / RB', ps: 'R3 · L1 / R1', kb: ['Mouse', 'Roda'] },
  { name: 'Mapa / Pausa', touch: `<span class="ico-badge">${CTRL_SVG.map}</span><span class="ico-badge">${CTRL_SVG.pause}</span>`, xbox: 'Menu / Start', ps: 'Options', kb: ['Esc', 'P'] },
];

export function controlsDeviceLabel(ctx: InputContext): string {
  return ctx === 'touch' ? 'Touch' : ctx === 'gamepad' ? 'Controle (Xbox / PS)' : 'Teclado';
}

export function controlsModalHtml(ctx: InputContext): string {
  return CONTROLS_ROWS.map(r => {
    const right = ctx === 'touch'
      ? r.touch
      : ctx === 'gamepad'
        ? `<span class="sys-tag sys-xbox">Xbox: ${r.xbox}</span><span class="sys-tag sys-ps">PS: ${r.ps}</span>`
        : r.kb.map(k => `<span class="kbd-tag">${k}</span>`).join('');
    return `<div class="ctrl-row"><span class="ctrl-name">${r.name}</span><div class="ctrl-badges">${right}</div></div>`;
  }).join('');
}
