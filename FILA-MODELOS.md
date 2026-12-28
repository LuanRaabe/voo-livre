# Fila de modelos 3D — ENCERRADA (build 34)

> Estado atual: **concluída**. Este arquivo guarda só o resumo histórico e onde
> está o pipeline que vale hoje. A fila antiga citava modelos "procedurais" e
> pastas de ferramentas que foram **removidas** na faxina do Build 34 — não use
> instruções das versões anteriores deste arquivo.

## Onde está cada modelo hoje

Todos os **37 modelos ativos** do jogo e do menu de debug são `.glb` com atlas de
paleta 256² e AO em `COLOR_0`, listados em `src/assets/glbAssets.ts` (`ASSET_NAMES`):

- **Aves (3 + LODs):** `pombo`, `corvo`, `gaivota` e `pombo-lod`, `corvo-lod`,
  `gaivota-lod` — com skin de 9 ossos e variantes de LOD para bots/anel externo.
- **Criaturas jogáveis (builds 52-58):** `galinha` e `dragao`
  + LODs — base Hunyuan3D-2.1 (`referencias/*-hunyuan.glb.b64`)
  refeito do começo na build 58 pelo método das aves (remesh
  SDF liso fiel ao base + QEM, `tools/assets-pipeline/
  criaturas.py` + `meshclean.py`): galinha com skin própria de
  9 ossos, dragão quadrúpede com o rig original de 11 ossos e
  asa em tamanho normal (o rig AFK de 99 ossos das builds
  55-57 saiu do jogo; original em
  `referencias/afk/dragao-afk.glb.gz.b64`). Textura contínua
  pintada por texel embutida no GLB (UV por charts, 3
  variantes), animação por código, jogáveis desde a build 56.
- **Estruturas e props (todos em GLB, nenhum procedural de modelo):** `barraca`,
  `palmeira`, `guarda-sol`, `arvore`, `banco`, `poste`, `predio` (kit térreo +
  andares + topo), `pier` (deck + guarda-corpo separados) e os LODs
  `barraca-lod`, `palmeira-lod`, `guarda-sol-lod`, `arvore-lod`, `banco-lod`,
  `poste-lod`, `predio-lod`.
- **Veículos e pessoas:** `carro` (carroceria + 4 rodas nomeadas, gerado pelo
  pipeline do carro aprovado na build 29 e tornado oficial) e `pedestre`
  (rig de 66 juntas + 8 clips de animação).
- **Comidas, efeitos de cena e olhos (integrados na build 34):** `pizza`,
  `comida-praia`, `lixeira`, `arbusto`, `peixe`, `fruta`, `pipoca`, `resto`,
  `nuvem` e `olhos`.

Procedurais continuam **apenas em efeitos**, não em modelos de mundo: gota/splash
de cocô, anel de comida, penas, `Zzz`, céu, água/espuma e textura do chão por célula.

## Pipeline atual (o que usar)

- `tools/assets-pipeline/` (`build_assets.py`, `build_lods.py`, `organic.py`,
  `props.py`, `glblib.py`): gera props, aves, LODs, comidas e demais modelos com
  UV no centro da célula do atlas (sampler Linear **sem mipmaps** — ver build 33).
- `tools/car-pilot/build_car.py`: gerador do `carro` oficial.

Os pipelines antigos de segmentação/pintura base64 (`tools/pombo-model`,
`tools/bird-model`, `tools/prop-model`, `tools/afk-model`, `tools/meshclean`,
`tools/pose-preview`) foram apagados na faxina da build 34.

## Resumo da jornada (histórico)

1. **Builds 11–14 (24/12/2026):** pombo, corvo e gaivota gerados no Hunyuan3D
   (só-forma, 10k tri) a partir de referências 3/4 próprias; barraca, palmeira,
   guarda-sol, carro e pedestre na sequência. Cota gratuita acabou antes dos
   demais modelos — os que faltavam ficaram procedurais temporariamente.
2. **Builds 24–31:** auditoria de proporções/cores; piloto de pipeline profissional
   no carro (atlas 256² + AO assado + GLB externo quantizado) aprovado e estendido
   a todos os modelos; LODs gerados pelo mesmo builder.
3. **Builds 32–34:** mundo passou a usar os GLBs do menu de debug (fim da mistura
   de fachadas/materiais em canvas com os modelos do debug); últimos 8 procedurais
   viraram GLB; fonte única de modelos estabelecida.
