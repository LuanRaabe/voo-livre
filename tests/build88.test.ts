// Build 88: menu principal só com ícones, igual à pausa (build
// 86). Texto visível só no essencial — título, nome do modo, da
// ave e da cidade, recorde/voos; o resto mora em aria-label/title
// ou atrás do ícone de ajuda (controles).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const src = (path: string) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

describe('menu só com ícones (build 88)', () => {
  const menu = src('src/ui/menu.ts');
  const css = src('src/ui/styles.css');

  test('tela inicial sem subtítulo nem descrições dos modos', () => {
    expect(menu).not.toContain('menu-sub');
    expect(menu).not.toContain('<span class="tagline">${MODE_INFO');
    expect(menu).toContain('aria-label="${MODE_INFO.livre.name}. ${MODE_INFO.livre.tagline}"');
    expect(menu).toContain('aria-label="${MODE_INFO.historia.name}. ${MODE_INFO.historia.tagline}"');
    // Nome do modo e progresso compacto seguem legíveis.
    expect(menu).toContain('<strong>${MODE_INFO.livre.name}</strong>');
    expect(menu).toContain('<strong>${MODE_INFO.historia.name}</strong>');
    expect(menu).toContain('compactProgress(');
  });

  test('ações secundárias são ícones com nome no aria-label', () => {
    for (const label of ['Modelos e animações', 'Tela cheia', 'Exportar save (JSON)',
                         'Importar save (JSON)', 'Apagar save', 'Controles']) {
      expect(menu).toContain(`aria-label="${label}"`);
    }
    expect(menu).not.toContain('>Modelos</button>');
    expect(menu).not.toContain('Exportar save (JSON)</button>');
    // Tela cheia em ícone: o wiring não apaga o SVG com textContent.
    expect(menu).toContain('id="btn-fullscreen-menu" class="btn-fullscreen menu-icon-btn" type="button" data-icon-only="1"');
    expect(css).toContain('#home-actions { display: grid; grid-template-columns: repeat(6, 1fr);');
  });

  test('controles só aparecem pelo ícone de ajuda', () => {
    expect(menu).toContain('id="home-controls" style="display:none"');
    expect(menu).toContain('id="select-controls" style="display:none"');
    expect(menu).toContain("['#btn-help-home', '#home-controls']");
    expect(menu).toContain("['#btn-help-select', '#select-controls']");
  });

  test('seleção: ave e cidade sem descrição visível, nome legível', () => {
    expect(menu).not.toContain('<span class="tagline">${sp.tagline}</span>');
    expect(menu).not.toContain('<span class="tagline">${pat.description}</span>');
    expect(menu).toContain('card.title = sp.tagline;');
    expect(menu).toContain('card.title = pat.description;');
    expect(menu).toContain('<strong>${sp.name}</strong>');
    expect(menu).toContain('<strong>${pat.name}</strong>');
    // Stats da ave viram ícone + barra, rótulo no title.
    expect(menu).toContain('<span class="stat" title="${label}">');
    expect(menu).toContain('stat-icon');
  });

  test('voltar, nova cidade e voar são ícones', () => {
    expect(menu).toContain('id="btn-back-home" class="menu-icon-btn"');
    expect(menu).toContain('id="btn-new-city" class="menu-icon-btn"');
    expect(menu).toContain('<button id="btn-fly" title="Voar" aria-label="Voar">${ICONS.fly}</button>');
    expect(menu).not.toContain("flyBtn.textContent");
    expect(menu).toContain("flyBtn.setAttribute('aria-label', label);");
  });
});
