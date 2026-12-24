# Pipeline dos modelos gerados — corvo e gaivota (build 13)

Entradas: `referencias/corvo-hunyuan-34.glb` e
`referencias/gaivota-hunyuan-34.glb` (Hunyuan3D só-forma, 10.000
triângulos, gerados das referências próprias
`referencias/*-referencia-34.png`).

`python3 tools/bird-model/build_birds.py [corvo|gaivota]`:

1. Simplifica p/ 2.500 triângulos (colapso QEM com link condition
   e checagem de flip; quadric pesado por área² porque rabo/pés
   dessas malhas são densos e roubariam o orçamento do corpo).
2. Segmenta por regras espaciais (asas |x| além do flanco, cabeça
   acima do plano do pescoço, rabo fora do elipsoide do corpo,
   pernas abaixo da barriga; asa em ombro + ponta pela projeção na
   envergadura) e expande cada parte em anéis de sobreposição
   (saia) sobre o corpo/segmento vizinho.
3. Fecha cada parte com tampas em leque recuadas ao interior —
   zero arestas de borda (assert no script e teste em
   `tests/birdModels.test.ts`), o conserto da build 12 contra
   rosto/juntas vazados.
4. Pinta por face nas cores da referência e exporta
   `src/birds/crowData.ts` / `gullData.ts` (posições quantizadas +
   índices/cor por parte em base64, sem fetch nem loader de GLB).

A animação vive em `src/birds/generatedModel.ts` (mesma do pombo,
parametrizada): cabeça endireitada com olhos simétricos, batida
com atraso de ponta, planeio, flare, decolagem, susto, caminhada,
asa dobrada, idle, sono com Zzz, piscar e nado da gaivota.
