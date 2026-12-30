# Arquitetura

Visão técnica do Voo Livre para quem vai mexer no código. O racional
completo e o diário de builds estão em [PLANO.md](../PLANO.md); o estado
atual e os comandos estão no [README](../README.md).

## Decisões fechadas

- **Sempre singleplayer.** Sem servidor, sem contas, sem chat. Outros
  pássaros são bots locais; save no próprio navegador.
- **Cidade não é procedural em tempo real.** Uma seed alimenta um
  gerador (`src/world/generator.ts`, compartilhado com `tools/`) que
  produz a cidade como grid em JSON (manifest + um JSON por chunk). O
  jogo carrega e monta só os chunks ao redor do jogador.
- **Stack mínima:** TypeScript + Three.js (única dependência de runtime,
  empacotada do npm pelo próprio build), menu/HUD em DOM puro, Bun para
  build/testes/servidor. Sem framework de UI, sem engine, sem motor de
  física.

## Cidade: seed → JSON → streaming

### Geração (fora do jogo)

1. Seed (ex.: `fortaleza-01`) + regras de urbanismo: avenidas a cada N
   quarteirões, altura maior perto do centro/orla, parques e praças,
   faixa de praia/água numa borda.
2. Pontos de interesse fixados à mão por cima do grid (praça com comida,
   mercado, farol, píer).
3. Validação antes de salvar: ruas conectadas, comida distribuída,
   spawn válido, nenhum prédio sobre rua (`bun run validate`).
4. Saída em `data/cities/<padrão>/`: `manifest.json` +
   `chunks/chunk_X_Z.json`. Mesma seed = mesma cidade. Oficial do Livre:
   Orla (`fortaleza-01`), 144 chunks — cidade única, sem Centro.

### Formato do grid (schema v2)

- Célula de 4 m; cidade 384×384 células (~1,5 km × 1,5 km); chunk de
  32×32 células (128 m) → 12×12 = 144 chunks. O manifest declara
  `schemaVersion: 2`, `cellSize`, `size`, `chunkCells` e `legend`; o
  loader recusa schema v1.
- `cells` é uma string compacta, um caractere por célula: `C` construção,
  `V` pista, `S` calçada, `X` faixa de pedestre, `P` parque/praça,
  `A` areia, `I` píer, `M` mar, `E` especial. Rua comum é `S V V S`;
  avenida é `S V V P V V S`. Construção nunca encosta na pista.
- Cada chunk guarda só o que é dele: `buildings` (posição, tamanho,
  altura, tipo, paleta, telhado — dados, não modelos), `props`, `food`,
  `perches`. Prédios são montados na hora a partir de arquétipos
  compartilhados; janelas vêm de textura/atlas, nunca de geometria
  individual.

### Streaming em tempo de jogo

- Só existem na cena os chunks num raio 2 (5×5 = 25 no máximo); o resto
  é névoa e céu.
- Anel interno (raio 1): detalhe completo, colisão, props, NPCs. Anel
  externo (raio 2): visual simplificado, sem colisão nem NPC.
- Fila de carregamento com orçamento por frame (~4 ms montando chunk,
  mínimo de 2 chunks/frame para a fila nunca travar), prioridade na
  direção do voo; chunk que sai do raio é desmontado e os objetos voltam
  para um pool.
- Se o fetch de um chunk falhar, fallback gera a mesma cidade em memória
  a partir da seed — mesma cidade, nunca trava.
- Geometria instanciada por arquétipo; colisão por AABB só dos chunks
  ativos; NPCs (bots, pedestres, carros) com pool e despawn por
  distância; qualidade automática (teto de pixel ratio, sombra só perto,
  monitor de FPS que reduz a distância de visão).

## Código

```
src/
  main.ts          # boot e máquina de telas (menu → voo → pausa)
  config.ts        # números de tuning e orçamentos de performance
  core/            # loop, estados, input, qualidade, save, RNG, versão
  assets/          # preload/instancing dos GLBs e métricas
  birds/           # física de voo, chão, animação, idle, espécies, bots, modelo
  world/           # gerador, tipos da cidade, chunks, colisão, materiais,
                   # minimapa, cityLoader e ambiente/céu/nuvens
  gameplay/        # comida, fome, cocô, pedestres, carros, radar, colisão
                   # dinâmica, efeitos visuais
  camera/          # terceira pessoa + controles orbitais de ponteiro
  ui/              # menu, HUD, estilos, template HTML, controles touch
  debug/           # catálogo, visualizador de modelos e animações (F2)
  audio/           # sons procedurais
```

Padrão do projeto: **matemática pura separada de Three.js/DOM**. Física
de voo, chão, colisão e gerador são módulos puros testáveis em `bun:test`
sem navegador (ex.: `src/birds/ground.ts` ↔ `tests/controls.test.ts`).

## Assets

- Fonte única: jogo e menu de debug consomem os **mesmos 33 GLBs**
  (atlas de paleta 256², AO em `COLOR_0`, variantes por coluna do atlas).
- Binários `assets/*.glb` finais são commitados direto em `assets/` (os
  arquivos base antigos de `referencias/` saíram do repo).
  `tools/restore-assets.ts` confere que estão todos lá antes do build
  (`tools/build.ts`) e dos testes (`bunfig.toml` → `tests/setup.ts`).
- Pipelines de geração/refino de modelos em `tools/assets-pipeline/`.
  Procedurais só em efeitos (cocô/splash, penas, Zzz, água/espuma, chão).

## Build e publicação

- `tools/build.ts` empacota `src/main.ts` e o runtime THREE
  (`tools/three-entry.js`, IIFE minificado do pacote npm) com o bundler
  do Bun; copia cidades e GLBs para `dist-space/`.
- **Cache-busting por hash de conteúdo:** `bundle.<hash8>.js`,
  `three.<hash8>.min.js`, `<nome>.<hash8>.glb`. O hash do bundle é
  injetado via `define` (`__BUILD_HASH__`) e aparece no menu junto do
  `BUILD_NUMBER` (`src/core/version.ts`) para o jogador confirmar que
  está no build novo.
- CI ([`ci.yml`](../.github/workflows/ci.yml)): typecheck + testes +
  validação + build em todo push/PR. Release
  ([`release.yml`](../.github/workflows/release.yml)): tag `v*` → checks
  → zip do `dist-space/` → release no GitHub com notas do CHANGELOG
  (processo em [RELEASE.md](../RELEASE.md)). Produção na Vercel: build
  estático a cada push/merge na `main` (`vercel.json`).
