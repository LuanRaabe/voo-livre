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
- `criaturas.py` — galinha e dragão (build 58, jogáveis):
  refeitos do começo a partir dos originais do Hunyuan3D
  (`referencias/*-hunyuan.glb.b64`) pelo método das aves —
  remesh volumétrico SDF (`meshclean.py`, res 224, iso
  compensado pra caixa igual à do base) derrete espinhos/
  franja e devolve superfície lisa e fechada seguindo a
  silhueta do base; cluster ~16k + Taubin + QEM com peso por
  região até ~4,3k tri (LOD ~1,65k), normais suaves. Skin
  harmônica própria (galinha 9 ossos como as aves; dragão
  quadrúpede 11 ossos, rig original — o AFK de 99 ossos das
  builds 55-57 saiu do jogo e fica em `referencias/afk/`),
  asa do dragão em tamanho normal aberta na horizontal no
  repouso. Textura contínua pintada por texel e assada no
  GLB (UV por charts de parte do corpo, 3 tiles de variante
  1024, mipmaps — nada de triângulo pintado/atlas-paleta).
  `preview_criaturas.py` gera a folha base × novo (mesma
  pose/escala), close de superfície, poses e variantes.
  Requer scipy além de numpy/Pillow (EDT do SDF).
- `meshclean.py` — limpeza de malha da build 19 (despike,
  Taubin com peso por diedro, QEM com penalidade de agulha,
  métricas de espinho) + remesh SDF vetorizado (marching
  tetrahedra por `np.unique` nos segmentos da grade).
- `pombo.py` — pombo construído por peças (build 72, só debug
  pra aprovação): loft liso de corpo/cabeça, faixa iridescente
  em anéis, asas em painel com barras e primárias, rabo em
  leque, atlas de paleta + AO e rig próprio de 9 ossos nos
  mesmos pivôs do pombo atual (animações intactas).
  `preview_pombo.py` gera a folha atual × novo nas poses do
  jogo (pousado, frente, voo, planeio, ciscar, dormir).
- `pombo_procedural.py` — pombo urbano procedural low-poly fofo
  (build 81, `assets/pombo.glb` e `assets/pombo-lod.glb`): corpo
  redondo facetado, cabeça grande com blush e olhos fechados
  sorrindo, bico/cere rosados, peito/pescoço iridescente pastel
  (rosa, lilás, azul, teal e menta), barriga creme, asas cheias com
  coberteiras, duas barras escuras e penas em camadas, cauda em leque
  e pés rosados, tudo gerado por código com cores por vértice
  (`COLOR_0`), sem imagem, textura, sampler ou UV — 1 material PBR
  branco e rig de 9 ossos nos mesmos pivôs. `preview_pombo_procedural.py`
  gera a folha de prova (poses do `generatedModel.ts`).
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
