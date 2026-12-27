# Pipeline de assets (builds 30-34)

Todos os modelos do jogo são GLBs gerados aqui, no mesmo pipeline
aprovado no carro piloto (builds 26–29): forma fiel à referência,
UV + atlas de paleta 256² com 1 material, AO assado em `COLOR_0`,
variantes por coluna do atlas, orçamento de triângulos declarado
e métricas antes/depois no menu de debug.

## Como regenerar

```sh
cd tools/assets-pipeline
python3 build_assets.py
```

Isso reescreve `assets/*.glb`, `src/assets/assetMetrics.ts` e o
preview comparativo `referencias/preview-build31-assets.png`.
O carro vem de `tools/car-pilot/build_car.py` (aprovado); o
`build_assets.py` só mede o arquivo.

## Arquivos

- `glblib.py` — atlas de paleta (grade 16×16; faixa de linhas =
  variantes, coluna = variante), construtor de malha (loft,
  painéis, cilindros, esferas, tubos), AO por vértice e escritor
  GLB quantizado (posição int16 em mm, 1 material). Malhas com
  skin saem em float pra não quebrar o bind.
- `props.py` — barraca, palmeira, guarda-sol, árvore, banco,
  poste, kit de prédio (térreo/andar/topo), píer (deck +
  guarda-corpo separados), pizza, comida de praia e (build 34)
  lixeira, arbusto, peixe, fruta, pipoca, resto, nuvem e olhos
  das aves, construídos limpos a partir das referências
  `referencias/*-referencia-34.png`. É o único pipeline de props:
  os antigos (`pombo-model`, `bird-model`, `prop-model`,
  `afk-model`, `meshclean`, `pose-preview`) foram apagados na
  build 34 — não geravam mais nenhum GLB atual.
- `criaturas.py` — galinha e dragão (builds 52–55, só debug):
  originais do Hunyuan3D (`referencias/*-hunyuan.glb.b64`)
  limpos e decimados como as aves; galinha com skin harmônica
  própria (9 ossos), dragão com o rig do afk.ai tipo `dragon`
  (`referencias/afk/dragao-afk.glb.gz.b64`, 99 ossos + clips
  Idle/Walk/Fly Flap/Fly Glide/Take Off/Land preservados na
  decimação, com tuck da asa e grounding medidos nos clips).
  Textura contínua pintada e assada no GLB (UV por charts de
  parte do corpo, 3 tiles de variante, mipmaps — nada de
  triângulo pintado/atlas-paleta) e LODs.
  `preview_criaturas.py` gera a folha de comparação com as
  aves na mesma escala, amostrando a textura pelo UV e posando
  o dragão pelos clips do GLB.
- `organic.py` — aves e pedestre por decimação controlada
  (cluster de vértices com média de atributos) dos originais
  aprovados, preservando pesos de skin, clips do AFK e a pisada
  corrigida da build 25. Entradas versionadas em
  `referencias/bird-*.json.gz.b64` e `referencias/ped.json.gz.b64`
  (exportadas dos dados embutidos da build 29 antes da remoção).

## Runtime

`src/assets/glbAssets.ts` carrega todos os GLBs via `GLTFLoader`
no boot (arquivos com hash publicados por `tools/build.ts`),
aplica variantes deslocando o U na faixa do atlas e expõe
geometria/material compartilhados pro instancing dos chunks.
Bots usam os LODs (`*-lod.glb`).
