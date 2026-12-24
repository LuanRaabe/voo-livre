# Pipeline do modelo do pombo (build 11)

Entrada: `referencias/pombo-hunyuan-34.glb` (Hunyuan3D só-forma,
10.000 triângulos, gerado da referência própria
`referencias/pombo-referencia-34.png`).

1. `simplify.py 2500` — colapso de arestas QEM com link condition e
   checagem de flip: 10.000 -> 2.500 triângulos mantendo a silhueta.
2. `segment.py` — segmenta por regras espaciais (asas |x|>0,34,
   cabeça acima do plano do pescoço, rabo fora do elipsoide do
   corpo, pernas abaixo de y=-0,665) e pinta por face nas cores da
   referência (cinza-azulado, colar verde/roxo, duas faixas escuras
   por asa, pés vermelhos, bico rosa com cera branca).
3. `export.py` — escreve `src/birds/pigeonData.ts` (posições
   quantizadas + índices/cor por parte em base64, geometria
   embutida no bundle, sem fetch nem loader de GLB).

Os scripts leem/escrevem em `/tmp/pombo/` (V.npy/F.npy intermediários
extraídos do GLB). O mesmo pipeline serve pras próximas aves da
fila (corvo, gaivota) e pras estruturas, ajustando segmentação e
paleta por modelo.
