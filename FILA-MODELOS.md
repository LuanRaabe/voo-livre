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
- **Criaturas novas (builds 52–55, só debug p/ aprovação):**
  `galinha` e `dragao` + LODs — gerados no Hunyuan3D-2.1 a partir
  das referências 3/4 (`referencias/*-referencia.png.b64`;
  originais em `referencias/*-hunyuan.glb.b64`) e decimados no
  pipeline das aves (`tools/assets-pipeline/criaturas.py`):
  galinha com skin própria de 9 ossos e animação por código;
  dragão com o rig do afk.ai tipo `dragon`
  (`referencias/afk/dragao-afk.glb.gz.b64`, 99 ossos, clips
  Idle/Walk/Fly Flap/Fly Glide embutidos, asa fechando junto ao
  corpo no chão). Textura contínua embutida no GLB (UV por
  charts, 3 variantes). Ainda não são jogáveis.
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
