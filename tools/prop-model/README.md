# Pipeline das estruturas geradas — build 14

Entradas: `referencias/{barraca,palmeira,carro,pedestre,guarda-sol}-hunyuan-34.glb`
(Hunyuan3D só-forma, 10.000 triângulos, gerados das referências
próprias `referencias/*-referencia-34.png`).

`python3 tools/prop-model/build_props.py [nome...]`:

1. Simplifica forte com QEM próprio (peso área^0,5, ponto ótimo
   preso ao segmento, sem link condition, com checagem de flip) —
   o simplificador das aves trava nessas malhas (copa da
   guarda-sol colapsa, interior da barraca fecha). Barraca
   simplifica por componente (corpo + 4 banquinhos). Resultado:
   barraca 994, palmeira 700, guarda-sol 800, carro 1.200 e
   pedestre 1.200 triângulos, zero arestas de borda.
2. Pinta por face em **classes de cor** nas cores das referências
   (toldo listrado, tronco segmentado, vidro escuro, camiseta com
   emblema, copa listrada por setor...). Classes permitem
   repintura em runtime: variantes de listra da barraca/guarda-sol
   e de cor do carro/pedestre sem geometria nova por instância.
3. Carro: rodas segmentadas por região cilíndrica e exportadas à
   parte (`carro-roda`, 78 tri) — instanciadas e girando no jogo;
   os furos no corpo fecham com tampa recuada escura (caixa de
   roda). Separada, a roda escala uniforme e não vira elipse com
   a escala não-uniforme do corpo (4,30 × 1,90 m, teto 1,55 m).
4. Transforma pra metros do jogo (origem no chão, frente +z;
   palmeira com tronco esticado e copa comprimida pra copa a
   ~6,35 m; pedestre 1,73 m com olhos/sobrancelhas como geometria
   extra fundida) e exporta `src/world/propModelData.ts`
   (posições quantizadas + índices + classe por face em base64,
   sem fetch nem loader de GLB). Runtime em
   `src/world/propModels.ts` (geometria cacheada por variante).
5. Gera `referencias/estruturas-integradas-preview.png`
   (frente/lado/3-4/cima pintado, z-buffer) pra conferência.

Colisão casada em `src/world/props.ts`: barraca mantém a caixa
(visual 4,03×3,58×3,40 m dentro dela), palmeira com duas caixas
de tronco seguindo a curva + copa pousável, guarda-sol com copa
em dois degraus (pouso na borda não flutua), haste inclinada e
cadeira sólida. Árvore/banco/poste e lote 3 (prédio/píer/comidas)
seguem procedurais — cota do Hunyuan acabou antes de gerar.
