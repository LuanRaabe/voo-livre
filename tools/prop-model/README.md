# Pipeline das estruturas geradas — build 22

**Build 22 (pedido do Luan): malha ORIGINAL completa (~10.000 tri
cada), sem reduzir polígonos.** Limpeza só soldar/deduplicar
coincidente e despike/Taubin leve (base protegida); pintura por
classe com variação espacial coerente (sem sorteio por face);
transformações casadas com colisão/pouso. Histórico da build 19
abaixo.


Entradas: `referencias/{barraca,palmeira,carro,pedestre,guarda-sol}-hunyuan-34.glb`
(Hunyuan3D só-forma, 10.000 triângulos, gerados das referências
próprias `referencias/*-referencia-34.png`).

`python3 tools/prop-model/build_props.py [nome...]`:

1. **Limpa antes de reduzir** (build 19, `tools/meshclean/`):
   soldar vértices, despike (vértice espetado volta pra superfície
   só na componente normal, protegendo quina viva), Taubin
   controlado, e só então QEM (peso área^0,5, penalidade por
   triângulo-agulha, checagem de flip, **sem link condition** —
   com ela a copa da guarda-sol amassa num espinho). Carro e
   pedestre aguentam limpeza forte e ponto ótimo livre; parte fina
   (barraca, palmeira, guarda-sol) vai leve e com o ótimo preso ao
   segmento. Barraca simplifica por componente (corpo + 4
   banquinhos). Resultado: barraca 996, palmeira 700, guarda-sol
   800, carro 1.076 + 4×60 de roda e pedestre 1.240 triângulos,
   zero arestas de borda. Em runtime os props usam normais suaves
   com quina (`src/world/propModels.ts`, corte 52°) em vez de flat
   shading, que denunciava cada faceta como espinho.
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
