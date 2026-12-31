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

export function allControlsHtml(): string {
  return [
    '<div class="ctrl-group"><strong>Mover / Voar</strong><span>WASD / Setas · Analógico esq. · Joystick</span></div>',
    '<div class="ctrl-group"><strong>Acelerar / Correr</strong><span>Shift · RT / LT · Botão ⚡</span></div>',
    '<div class="ctrl-group"><strong>Decolar / Pousar</strong><span>E ou Espaço · Y ou A · Botão principal</span></div>',
    '<div class="ctrl-group"><strong>Cocô</strong><span>F · B · Ações → Cocô</span></div>',
    '<div class="ctrl-group"><strong>Ciscar / Bicar</strong><span>C · X · Ações → Ciscar</span></div>',
    '<div class="ctrl-group"><strong>Olhar ao redor</strong><span>1 · D-pad ← · Ações → Olhar</span></div>',
    '<div class="ctrl-group"><strong>Cantar / Rugir</strong><span>2 · D-pad ↑ · Ações → Cantar</span></div>',
    '<div class="ctrl-group"><strong>Banho / Sacudir</strong><span>3 · D-pad → · Ações → Banho</span></div>',
    '<div class="ctrl-group"><strong>Dormir / Acordar</strong><span>4 · D-pad ↓ · Ações → Dormir</span></div>',
    '<div class="ctrl-group"><strong>Câmera / Zoom</strong><span>Arrastar / Roda · Analógico dir. / LB-RB · Arrastar / Pinça</span></div>',
    '<div class="ctrl-group"><strong>Mapa / Pausa</strong><span>Clicar minimapa · Esc / P / Start / ❚❚</span></div>',
  ].join('');
}
