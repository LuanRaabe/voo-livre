# Pipeline dos modelos gerados — pombo, corvo e gaivota (build 22)

**Build 22 (pedido do Luan): malha ORIGINAL completa, sem reduzir
polígonos** — sem remesh SDF nem decimação (a build 19 abaixo fica
como histórico). Limpeza só soldar/deduplicar coincidente e
despike/Taubin leve por reposicionamento; segmentação, espelho,
sobreposições (anéis a mais na malha densa), tampas, pintura em
gradiente e skin (builds 20/21) seguem valendo. União renderizada
~10,5k tri/ave (original + tampas de junta), geometria indexada.


Entradas: `referencias/{pombo,corvo,gaivota}-hunyuan-34.glb`
(Hunyuan3D só-forma, 10.000 triângulos, gerados das referências
próprias `referencias/*-referencia-34.png`). Os GLBs originais
ficam só locais, fora do repositório.

`python3 tools/bird-model/build_birds.py [pombo|corvo|gaivota]`
(~70 s por ave) reconstrói as três aves do original.

**Build 19 (espinhos):** os GLBs originais já nascem espetados nas
partes finas — a franja de pena é geometria (corvo: 25% das arestas
com diedro >60°), e despike/Taubin na malha crua só amassa uma pena
contra a outra. A limpeza que funciona é **remesh volumétrico SDF**
(`tools/meshclean/sdf.py`): amostras na superfície → ocupação →
flood fill do exterior → EDT → blur gaussiano → marching
tetrahedra. A franja derrete e asa/rabo viram painel limpo e fofo
mantendo silhueta, bico e pés (corvo: diedro >60° de 25% p/ 1,2%,
triângulos-agulha 0%). Depois Taubin uniforme (apaga o degrau de
voxel), pré-decimação por cluster e QEM.

1. **Limpa (SDF) e simplifica p/ ~6.000 tri** (QEM de
   `tools/meshclean/meshclean.py`: penalidade por triângulo-agulha,
   checagem de flip, ponto ótimo livre limitado; **sem link
   condition** — com ela a ordem dos colapsos desequilibra e a
   malha amassa, medido no corvo e na copa da guarda-sol; quadric
   pesado por área × importância por região — cabeça 2,4, corpo
   1,7, asa 1,0, perna 0,6, rabo 0,25). Despike/Taubin leves depois.
   Total renderizado com sobreposições: pombo 7.975, corvo 7.868,
   gaivota 8.243 tri. Loops de borda que o ear clipping não fecha
   (vértices não-variedade da malha SDF) são fechados por leque
   recuado (`fill_boundary`) — corpo/cabeça/rabo/pernas com zero
   arestas de borda.
2. **Segmenta** por regras espaciais (asas |x| além do flanco,
   cabeça acima do plano do pescoço, rabo fora do elipsoide do
   corpo, pernas abaixo da barriga; asa em ombro + ponta) e
   **espelha a asa mais longa e uma perna** pro outro lado — a
   referência 3/4 é assimétrica (ponta da asa do corvo era ~23 cm
   mais alta de um lado). Hoje espelha wingL → wingR nas três;
   o runtime assume isso (`mirrored=true` nos quats `q*R` em
   `src/birds/generatedModel.ts`) — se o pipeline trocar de lado,
   sincronizar lá.
3. **Sobreposições mínimas**: corpo expande 2 anéis sob raiz da
   asa/rabo/pernas; asa não expande sobre o corpo (a saia de
   flanco girava junto e abria leque espetado). Adjacência por
   proximidade de vértices faz a expansão funcionar também no
   lado espelhado, que não compartilha vértices com o corpo.
4. **Tampas por ear clipping** do loop de borda (sem vértice
   central: tampa em leque denunciava um "sol" radial no flanco).
   Asa **sem tampa** — raiz fica dentro do corpo e cotovelo
   coberto pela sobreposição; corpo/cabeça/rabo/pernas fechados
   com zero arestas de borda (assert no script e teste em
   `tests/birdModels.test.ts`).
5. **Pinta por vértice em gradiente suave** (smoothstep, sem
   jitter nem mancha aleatória) nas cores da referência e exporta
   `src/birds/{pigeon,crow,gull}Data.ts` (posições quantizadas
   Int16 + cor RGB por vértice + índices por parte em base64, sem
   fetch nem loader de GLB). Total renderizado ~6.800–8.400
   tri/ave com sobreposições.

A animação vive em `src/birds/generatedModel.ts` (parametrizada
por espécie): cabeça endireitada, olhos em calota achatada
embutida e simétrica, normais suaves, batida com atraso de ponta,
planeio, flare, decolagem, susto, bonk, caminhada, asa dobrada
colada no flanco, idle, sono com Zzz, piscar, coçar/ciscar e nado
da gaivota.

Verificação visual sem navegador:
`bun tools/pose-preview/render.ts <a|b|c> saida.ppm` (renderizador
software com o modelo/poses reais; folha a = pousado+planeio ×
frente/3-4/lado/cima/costas, b/c = 10 poses). Previews da build
16 em `referencias/aves-build16-preview.png` e
`aves-build16-poses.png` (locais, fora do repo).
