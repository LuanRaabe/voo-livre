// Mini tutorial pós-cena de entrada (build 49): uma ação por vez,
// na ordem em que elas aparecem no voo. Cada passo avança quando o
// jogador faz a ação (o main detecta e chama complete(id)) ou pelo
// botão Pular — ninguém fica preso num passo (ciscar, por exemplo,
// exige pousar na grama). Os textos falam a língua do aparelho
// atual (controlHints) e trocam ao vivo se ele mudar.
import { actionLabel, InputContext } from './controlHints';

export interface TutorialStep {
  id: string;
  title: string;
  text: (ctx: InputContext) => string;
}
const a = actionLabel;
export const TUTORIAL_STEPS: TutorialStep[] = [
  { id: 'flap', title: 'Bater asas',
    text: c => `${cap(a(c, 'flap'))} pra acelerar na direção do bico. Soltar plana e perde velocidade.` },
  { id: 'turn', title: 'Virar',
    text: c => `${cap(a(c, 'turn'))} vira o pássaro. Ele inclina na curva, igual passarinho de verdade.` },
  { id: 'pitch', title: 'Subir e mergulhar',
    text: c => `${cap(a(c, 'pitch'))}: bico pra cima sobe acelerando pouco, bico pra baixo acelera muito. Mergulha pra ganhar velocidade, puxa pra cima pra trocar por altura.` },
  { id: 'camera', title: 'Câmera',
    text: c => `${cap(a(c, 'camera'))} gira a câmera ao redor dele; ${a(c, 'zoom')} dá zoom. Voando, ela fica onde tu deixar.` },
  { id: 'poop', title: 'Cocô',
    text: c => `${cap(a(c, 'poop'))} solta um cocô. Acertar pedestre, carro ou outro pássaro vale ponto.` },
  { id: 'land', title: 'Pousar',
    text: c => `Desce perto do chão, de um telhado ou de um poleiro e aperta ${a(c, 'land')} pra pousar.` },
  { id: 'walk', title: 'Andar no chão',
    text: c => `Pousado, ${a(c, 'walk')} anda pra frente e pra trás, e ${a(c, 'turn')} vira ele no chão.` },
  { id: 'peck', title: 'Ciscar',
    text: c => `Na grama ou na terra, ${a(c, 'peck')} cisca: 25% de chance de achar uma minhoca. Na calçada e no asfalto, nada.` },
  { id: 'takeoff', title: 'Decolar',
    text: c => `${cap(a(c, 'land'))} ou ${a(c, 'flap')} decola de novo. Parado por 2 min, ele dorme e recupera energia.` },
  { id: 'map-pause', title: 'Mapa e pausa',
    text: c => `${cap(a(c, 'map'))} abre o mapa da cidade; ${a(c, 'pause')} pausa. Segue as setas até uma comida quando a fome apertar. Bom voo!` },
];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export class Tutorial {
  el: HTMLElement;
  active = false;
  private index = 0;
  private ctx: InputContext = 'keyboard';
  private titleEl: HTMLElement;
  private textEl: HTMLElement;
  private progressEl: HTMLElement;
  private skipBtn: HTMLButtonElement;
  constructor(parent: HTMLElement, private onDone: () => void = () => {}) {
    this.el = document.createElement('div');
    this.el.id = 'tutorial';
    this.el.innerHTML = `
      <div id="tutorial-card">
        <div id="tutorial-progress"></div>
        <strong id="tutorial-title"></strong>
        <p id="tutorial-text"></p>
        <div id="tutorial-actions">
          <button id="tutorial-skip-all">Pular tutorial</button>
          <button id="tutorial-skip">Pular passo</button>
        </div>
      </div>`;
    this.el.style.display = 'none';
    parent.appendChild(this.el);
    this.titleEl = this.el.querySelector('#tutorial-title')!;
    this.textEl = this.el.querySelector('#tutorial-text')!;
    this.progressEl = this.el.querySelector('#tutorial-progress')!;
    this.skipBtn = this.el.querySelector('#tutorial-skip') as HTMLButtonElement;
    this.skipBtn.addEventListener('click', () => this.advance());
    (this.el.querySelector('#tutorial-skip-all') as HTMLElement)
      .addEventListener('click', () => this.finish());
  }
  start(ctx: InputContext) {
    this.ctx = ctx;
    this.index = 0;
    this.active = true;
    // Flex (não block): o cartão centraliza no topo, longe do
    // analógico esquerdo (build 50).
    this.el.style.display = 'flex';
    this.render();
  }
  setContext(ctx: InputContext) {
    if (ctx === this.ctx) return;
    this.ctx = ctx;
    if (this.active) this.render();
  }
  get currentId(): string | null {
    return this.active ? TUTORIAL_STEPS[this.index]?.id ?? null : null;
  }
  // O main chama quando a ação do passo atual acontece.
  complete(id: string) {
    if (this.active && this.currentId === id) this.advance();
  }
  hide() { this.active = false; this.el.style.display = 'none'; }
  private advance() {
    this.index++;
    if (this.index >= TUTORIAL_STEPS.length) this.finish();
    else this.render();
  }
  private finish() {
    this.active = false;
    this.el.style.display = 'none';
    this.onDone();
  }
  private render() {
    const step = TUTORIAL_STEPS[this.index];
    if (!step) return;
    this.progressEl.textContent = `Tutorial ${this.index + 1}/${TUTORIAL_STEPS.length}`;
    this.titleEl.textContent = step.title;
    this.textEl.textContent = step.text(this.ctx);
    this.skipBtn.textContent =
      this.index === TUTORIAL_STEPS.length - 1 ? 'Entendi!' : 'Pular passo';
  }
}
