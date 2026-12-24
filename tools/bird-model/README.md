# Pipeline dos modelos gerados — pombo, corvo e gaivota (build 16)

Entradas: `referencias/{pombo,corvo,gaivota}-hunyuan-34.glb`
(Hunyuan3D só-forma, 10.000 triângulos, gerados das referências
próprias `referencias/*-referencia-34.png`). Os GLBs originais
ficam só locais, fora do repositório.

`python3 tools/bird-model/build_birds.py [pombo|corvo|gaivota]`
(~10 s por ave) reconstrói as três aves do original. A malha crua
já é fofa e limpa; o pipeline da build 13 destruía (2.500 tri,
pintura por face com jitter, saias grandes, flat shading,
olhos-esfera colados). O atual:

1. **Simplifica p/ ~6.000 tri** (colapso QEM com link condition e
   checagem de flip; ponto ótimo preso ao segmento da aresta, sem
   vértice espetado; quadric pesado por área² × importância por
   região — cabeça 2.4, corpo 1.7, asa 1.0, perna 0.45, rabo 0.05,
   porque a malha crua concentra detalhe no rabo e a cabeça vinha
   grossa). Suavização Taubin leve depois.
2. **Segmenta** por regras espaciais (asas |x| além do flanco,
   cabeça acima do plano do pescoço, rabo fora do elipsoide do
   corpo, pernas abaixo da barriga; asa em ombro + ponta) e
   **espelha a asa mais longa e uma perna** pro outro lado — a
   referência 3/4 é assimétrica (ponta da asa do corvo era ~23 cm
   mais alta de um lado). Hoje espelha wingL → wingR nas três;
   o runtime assume isso (`mirrored=true` nos quats `q*R` em
   `src/birds/generatedModel.ts`) — se o pipeline trocar de lado,
   sincronizar lá.
3. **Sobreposições mínimas**: cada parte móvel (cabeça, rabo,
   pernas) ganha 1–2 anéis do corpo e gira junto com a sua saia;
   asa e asa-ponta se sobrepõem no cotovelo. O corpo **não** copia
   mais faces de asa/rabo/perna (build 18): essa cópia ficava parada
   na pose de repouso enquanto a parte girava, virando escamas e
   pedaços soltos nas costas quando a ave animava. O corpo fecha
   com as tampas (ear clipping). Adjacência por proximidade de
   vértices faz a expansão funcionar também no lado espelhado,
   que não compartilha vértices com o corpo.
4. **Tampas por ear clipping** do loop de borda (sem vértice
   central: tampa em leque denunciava um "sol" radial no flanco).
   Build 19: asas **também** tampadas (raiz e cotovelo); antes
   ficavam abertas e davam frestas na dobra e no bater. Todas as
   partes fecham com zero arestas de borda (assert no script e
   teste em `tests/birdModels.test.ts`).
   Orçamento por espécie (build 19): o corvo usa peso maior em
   cabeça/corpo (3,6/3,0) e quase nulo no rabo (0,006), porque o
   rabo em leque puxava ~36% dos triângulos.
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
