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

## [0.1.0] - 2026-12-26

Primeira versão pública — **V1 jogável, build 42**. Jogo de voo de pássaro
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
  Shift mergulho rápido, E pousa/decola, F cocô, Esc/P pausa, M som),
  câmera orbital com ângulo preservado em voo (build 41) e realinhamento
  suave ao voltar a andar no chão (build 42), zoom por roda/pinça, e
  controles touch (joystick virtual + botões Asa/Cocô/Pouso/Mergulho).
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

### Histórico de desenvolvimento

O diário detalhado das builds 1–20 (V1 inicial, correções de controle,
passe gráfico low-poly, schema v2, modelos próprios, skinning) está em
[PLANO.md](PLANO.md). As builds 21–42 (faxina de pastas, pipelines de
modelos, pedestre refeito, câmera orbital) estão no histórico de commits.

[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v0.1.0
