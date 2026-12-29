// UI da história (build 67): chip de objetivo no topo (com
// distância), chip da carta na pata e cartão de diálogo/memória
// que pausa a leitura sem bloquear os controles por muito tempo
// (botão continua). Mesmo visual do cartão do tutorial.
export class StoryCard {
  private objectiveEl: HTMLElement;
  private cardEl: HTMLElement;
  private titleEl: HTMLElement;
  private textEl: HTMLElement;
  private buttonEl: HTMLButtonElement;
  private onButton: (() => void) | null = null;
  cardOpen = false;

  constructor(parent: HTMLElement) {
    this.objectiveEl = document.createElement('div');
    this.objectiveEl.id = 'story-objective';
    this.objectiveEl.style.display = 'none';
    parent.appendChild(this.objectiveEl);

    this.cardEl = document.createElement('div');
    this.cardEl.id = 'story-dialog-wrap';
    this.cardEl.style.display = 'none';
    this.cardEl.innerHTML = `
      <div id="story-dialog">
        <strong id="story-dialog-title"></strong>
        <p id="story-dialog-text"></p>
        <div id="story-dialog-actions">
          <button id="story-dialog-button">Continuar</button>
        </div>
      </div>`;
    parent.appendChild(this.cardEl);
    this.titleEl = this.cardEl.querySelector('#story-dialog-title')!;
    this.textEl = this.cardEl.querySelector('#story-dialog-text')!;
    this.buttonEl = this.cardEl.querySelector('#story-dialog-button')!;
    this.buttonEl.addEventListener('click', () => {
      this.hideCard();
      if (this.onButton) this.onButton();
    });
  }

  // Objetivo atual + distância (m). null esconde o chip.
  setObjective(text: string | null, distance: number | null, carrying: boolean) {
    if (!text) { this.objectiveEl.style.display = 'none'; return; }
    const dist = distance === null ? '' :
      distance >= 1000 ? ` · ${(distance / 1000).toFixed(1).replace('.', ',')} km`
        : ` · ${Math.round(distance)} m`;
    const letter = carrying ? '✉ carta da Dona Cida · ' : '✉ pra casa · ';
    const full = letter + text + dist;
    if (this.objectiveEl.textContent !== full) this.objectiveEl.textContent = full;
    this.objectiveEl.style.display = 'block';
  }
  hideObjective() { this.objectiveEl.style.display = 'none'; }

  showCard(title: string, text: string, button: string, onButton?: () => void) {
    this.titleEl.textContent = title;
    this.textEl.textContent = text;
    this.buttonEl.textContent = button;
    this.onButton = onButton ?? null;
    this.cardEl.style.display = 'flex';
    this.cardOpen = true;
  }
  hideCard() {
    this.cardEl.style.display = 'none';
    this.cardOpen = false;
  }
}
