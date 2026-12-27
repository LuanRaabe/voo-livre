# Changelog

Todas as mudanças notáveis deste projeto são documentadas aqui.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e o versionamento segue [SemVer](https://semver.org/lang/pt-BR/). Cada
versão publicada corresponde a uma tag `vX.Y.Z` e a uma
[release no GitHub](https://github.com/LuanRaabe/voo-livre/releases) com o
build jogável (`dist-space/`) anexado. O número de build interno
(`BUILD_NUMBER` em `src/core/version.ts`) sobe a cada publicação que muda
comportamento; o processo está em [RELEASE.md](RELEASE.md).

## [Não publicado]

## [1.22.0] - 2026-12-27

**Build 56 — resumo de fim de voo.** Ao sair do voo pelo botão
"Menu inicial", o jogo grava o recorde da cidade e mostra no menu o
resumo do último voo: ave e cidade, placar, refeições, acertos, recorde
da cidade e o aviso "Novo recorde!" quando o placar supera o recorde
anterior. O resumo some ao começar outro voo.

Esta versão junta também as builds 52 a 55 (PRs #15 a #18):

- **Build 52 — reabrir cidade gerada salva:** o jogo restaura a seed
  guardada no save e regenera a cidade ao abrir e ao importar um save.
- **Build 53 — recorde salvo ao pousar, pausar e fechar a aba:** o
  recorde da cidade passa a ir para o save nesses três momentos, não só
  ao comer, ciscar ou acertar cocô.
- **Build 54 — progresso por cidade no menu:** seção "Seu progresso" na
  tela inicial e resumo de recorde, refeições, acertos e voos em cada
  cartão de cidade.
- **Build 55 — confirmação ao importar e apagar save:** botão "Apagar
  save"; importar e apagar só acontecem depois de confirmar, e importar
  valida o JSON antes de perguntar.

### Contabilidade SemVer das builds 1–56

A versão foi recalculada build a build a partir da build 1 = `v0.1.0`,
com o critério do [RELEASE.md](RELEASE.md): **minor** = funcionalidade ou
conteúdo novo compatível; **patch** = correção, ajuste, refino ou
infraestrutura sem funcionalidade nova; **major** = quebra de schema, save
ou escopo. Só houve um major: a build 7 trocou o formato da cidade para o
schema v2. Conta: base `v0.1.0` + 3 minor + 1 major (`v1.0.0` na build 7)
+ 22 minor + 29 patch intercalados (patch zera a cada minor) =
**`v1.22.0`** na build 56. As builds 52 (`v1.19.0`), 53 (`v1.19.1`),
54 (`v1.20.0`) e 55 (`v1.21.0`) vêm das PRs #15 a #18. A tag `v0.1.0`
publicada na build 50 fica como registro histórico da primeira release
pública; pela contabilidade, a build 50 é a `v1.17.0`.

## [1.18.0] - 2026-12-27

**Build 51 — save permanente.** O progresso (recorde, refeições, acertos e
último pássaro/cidade) agora fica salvo no navegador entre sessões, com
exportação e importação do save em JSON pelo menu.

### Contabilidade SemVer das builds 1–51

A versão foi recalculada build a build a partir da build 1 = `v0.1.0`,
com o critério do [RELEASE.md](RELEASE.md): **minor** = funcionalidade ou
conteúdo novo compatível; **patch** = correção, ajuste, refino ou
infraestrutura sem funcionalidade nova; **major** = quebra de schema, save
ou escopo. Só houve um major: a build 7 trocou o formato da cidade para o
schema v2. Conta: base `v0.1.0` + 3 minor + 1 major (`v1.0.0` na build 7)
+ 18 minor + 28 patch intercalados (patch zera a cada minor) =
**`v1.18.0`** na build 51. A tag `v0.1.0` publicada na build 50 fica como
registro histórico da primeira release pública; pela contabilidade, a
build 50 é a `v1.17.0`.

| Build | Categoria | Versão | Entrega |
| ---: | --- | --- | --- |
| 1 | base | v0.1.0 | V1 jogável: 3 aves × Orla/Centro em grid JSON |
| 2 | patch | v0.1.1 | Correções de controle e teleporte em prédio |
| 3 | patch | v0.1.2 | Cache-busting por hash e endurecimento anti-snap |
| 4 | minor | v0.2.0 | Passe gráfico low-poly (sombra, céu, mar, fachadas) |
| 5 | minor | v0.3.0 | Animações por estado (flare, decolagem, susto, idle) |
| 6 | minor | v0.4.0 | Escala coerente, tráfego na rua, props sólidos, colisão dinâmica |
| 7 | **major** | v1.0.0 | Cidade urbana em grid schema v2 (quebra de formato) |
| 8 | minor | v1.1.0 | Câmera orbital, idle completo, sono, asas fechadas |
| 9 | patch | v1.1.1 | Modelo Polyfork e direção de arte |
| 10 | patch | v1.1.2 | Aves próprias fofas, sem modelo externo |
| 11 | patch | v1.1.3 | Pombo gerado integrado |
| 12 | patch | v1.1.4 | Segmentação corrigida e pouso em telhado |
| 13 | patch | v1.1.5 | Corvo e gaivota gerados completam o trio |
| 14 | minor | v1.2.0 | Estruturas geradas no mundo (barraca, palmeira, carro, pedestre, guarda-sol) |
| 15 | patch | v1.2.1 | Correções das aves, voo liso, susto e bonk |
| 16 | minor | v1.3.0 | Botão de bater asas manda na asa; modelos reconstruídos |
| 17 | minor | v1.4.0 | Menu de debug de modelos e animações |
| 18 | patch | v1.4.1 | Aves e props mais lisos |
| 19 | patch | v1.4.2 | Limpeza de espinhos e tampas das asas |
| 20 | minor | v1.5.0 | Skinning em malha única com 9 ossos |
| 21 | patch | v1.5.1 | Correções de cabeça, olhos e pele |
| 22 | patch | v1.5.2 | Modelos originais completos, sem redução |
| 23 | minor | v1.6.0 | Comparação AFK no debug e pedestre andando |
| 24 | patch | v1.6.1 | Auditoria dos modelos contra as referências |
| 25 | patch | v1.6.2 | Consolidação e pisada do pedestre corrigida |
| 26 | patch | v1.6.3 | Piloto do carro novo (rejeitado) |
| 27 | patch | v1.6.4 | Carro hatch arredondado |
| 28 | patch | v1.6.5 | Rodas do carro piloto girando |
| 29 | minor | v1.7.0 | Carro piloto aprovado e receita de assets definida |
| 30 | minor | v1.8.0 | Pipeline GLB + atlas de paleta + AO para todos os assets |
| 31 | patch | v1.8.1 | Validação completa, pintura orgânica, asa corrigida |
| 32 | minor | v1.9.0 | Mundo com GLBs instanciados, kit de prédio e LOD por anel |
| 33 | patch | v1.9.1 | Paridade de cor/textura entre debug e jogo |
| 34 | minor | v1.10.0 | Fonte única GLB, faxina e GLBs pequenos novos |
| 35 | patch | v1.10.1 | Píer corrigido (desquantização Int16) |
| 36 | patch | v1.10.2 | Rodas dos carros corrigidas |
| 37 | patch | v1.10.3 | Build reproduzível, docs e `main.ts` em módulos |
| 38 | patch | v1.10.4 | Marcha humana e textura suave do pedestre |
| 39 | minor | v1.11.0 | Pedestre refeito: textura pintada, rig e clips próprios, 12 roupas |
| 40 | patch | v1.11.1 | Ossos e pesos do pedestre corrigidos |
| 41 | patch | v1.11.2 | Câmera manual persiste em voo |
| 42 | patch | v1.11.3 | Câmera realinha atrás ao andar no chão |
| 43 | minor | v1.12.0 | Avenidas largas, rotatórias quadradas e tráfego no cruzamento |
| 44 | minor | v1.13.0 | Silhueta distante da cidade e pré-leitura do mapa |
| 45 | minor | v1.14.0 | Silhueta incremental, minimapa com rumo e mapa completo |
| 46 | patch | v1.14.1 | Consolidação do minimapa |
| 47 | patch | v1.14.2 | Minimapa liso a cada frame |
| 48 | minor | v1.15.0 | Widescreen, bater asa como empuxo no bico e controle (gamepad) |
| 49 | minor | v1.16.0 | Menu inicial, cena de entrada, tutorial e ciscar |
| 50 | minor | v1.17.0 | Tela cheia com trava em paisagem e PWA instalável |
| 51 | minor | v1.18.0 | Save permanente no navegador com exportar/importar JSON |
| 52 | minor | v1.19.0 | Reabrir cidade gerada salva (seed do save regenerada), na PR #15 |
| 53 | patch | v1.19.1 | Recorde salvo ao pousar, pausar e fechar a aba, na PR #16 |
| 54 | minor | v1.20.0 | Progresso por cidade no menu, na PR #17 |
| 55 | minor | v1.21.0 | Confirmação ao importar e apagar save, na PR #18 |
| 56 | minor | v1.22.0 | Resumo de fim de voo no menu |

## [0.1.0] - 2026-12-27

Primeira versão pública — **V1 jogável, build 50**. Jogo de voo de pássaro
no navegador, inspirado em *Fly Like a Bird 3*, com arte e código próprios,
sempre singleplayer (os outros pássaros são bots locais).

### Adicionado

- **3 aves jogáveis** com física, dieta e pontos fortes próprios:
  Pombo (equilibrado; pizza e batata frita), Corvo (ágil; come de tudo) e
  Gaivota (rápida, plana muito, pousa na água; peixe e resto de praia).
- **2 padrões de cidade:** Orla (estilo Fortaleza: praia, mar, píer,
  mercado de peixe) e Centro (grid denso, prédios altos, praças de
  alimentação), mais botão "nova cidade" que regenera o padrão com outra
  seed.
- **Cidade em grid JSON (schema v2):** célula de 4 m, mapa de 384×384
  (~1,5 km), gerada por seed com padrões urbanos e pontos de interesse
  fixos; streaming de chunks de 32×32 células (128 m) em raio 2
  (até 25 chunks na cena) com LODs, fila com orçamento por frame e
  fallback em memória a partir da seed.
- **Gameplay:** voo arcade (bater asa, planar, mergulhar), pouso e
  caminhada no chão/telhado/varanda, fome/energia, comidas com setas de
  radar, pontos por cocô em pedestre/carro, pedestres, tráfego com freio
  em zebra, bandos de bots, save por cidade, áudio procedural, pausa.
- **Controles:** teclado (A/D vira, W/S mergulha/sobe, Espaço bate asa,
  E pousa/decola, F cocô, C cisca, Esc/P pausa, M som), câmera orbital
  com ângulo preservado em voo (build 41) e realinhamento suave ao
  voltar a andar no chão (build 42), zoom por roda/pinça, controles
  touch widescreen em paisagem (joystick + Bater asas grande, Cocô,
  Pouso, Ciscar) e controle via Gamepad API (build 48). Bater asa é
  empuxo na direção do bico: pra cima sobe acelerando pouco, reto
  acelera padrão, pra baixo acelera muito.
- **33 modelos GLB autorais** com fonte única para jogo e menu de debug
  (atlas de paleta 256², AO em `COLOR_0`, variantes por coluna do atlas).
  Pedestre refeito (builds 39–40): textura pintada sobre UV por parte do
  corpo (12 roupas em tiles 512²), esqueleto próprio de 19 ossos com
  pesos axiais e clips autorais de marcha humana. Procedurais só em
  efeitos (cocô/splash, penas, Zzz, água/espuma e chão).
- **Ferramentas de debug:** overlay (` ou F9) e menu de modelos e
  animações (F2) consumindo os mesmos assets do jogo.
- **Infra:** build reproduzível com Bun (cache-busting por hash de
  conteúdo), restauração automática dos GLBs a partir de
  `referencias/*.glb.gz.b64`, suíte de testes em `bun:test`, checagem
  estática (`tsc --noEmit`), gerador/validador de cidades e deploy
  estático na Vercel a cada push na `main`.

### Builds 43–50 (depois da V1 inicial)

- **Cidade viva e legível (43–47):** avenidas largas e rotatórias
  quadradas, carros freando na faixa e parando na zebra, prioridade de
  quem chega primeiro no cruzamento; silhueta cinza da cidade distante
  com pré-leitura direcional/idle dos 144 chunks, histerese de raio e
  upload parcial de matrizes; minimapa centrado/girado com o rumo,
  mapa completo com arrastar/zoom e minimapa liso a cada frame.
- **Controles novos (48):** widescreen no celular, bater asa como
  empuxo no bico e suporte a controle (Gamepad API) com os botões da
  tela sumindo ao conectar.
- **Menu, cena e tutorial (49):** menu inicial Jogar/Modelos, escolha
  de pássaro em 3D animado, cena de entrada pulável + mini tutorial
  ação a ação, dicas de controle por contexto (teclas/joystick/botões
  do controle), ciscar na grama/terra com 25% de minhoca, pausa enxuta
  e copa de árvore/palmeira sem colisão.
- **Tela cheia e PWA (50):** botão ⛶ com trava em paisagem, manifesto
  instalável como app e service worker mínimo sem cache; tutorial no
  topo, fora do analógico.

### Histórico de desenvolvimento

O diário detalhado das builds 1–20 (V1 inicial, correções de controle,
passe gráfico low-poly, schema v2, modelos próprios, skinning) está em
[PLANO.md](PLANO.md). As builds 21–50 (faxina de pastas, pipelines de
modelos, pedestre refeito, câmera orbital, tráfego, silhueta,
controles, menu/tutorial e PWA) estão no histórico de commits e nas
descrições das PRs.

[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.22.0...HEAD
[1.22.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.22.0
[1.21.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.21.0
[1.20.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.20.0
[1.19.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.19.1
[1.19.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.19.0
[1.18.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.18.0
[0.1.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v0.1.0
