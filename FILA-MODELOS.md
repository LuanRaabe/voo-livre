# Fila de modelos 3D — pedido de Luan em 2026-12-24 00:32 (-03)

Ordem dele: integrar o pombo → gerar as outras aves → integrar elas → gerar todas as estruturas usadas com o software 3D pra ficar no mesmo tema.

**Item 1 concluído na build 11** (2026-12-24), corrigido na build 12 (saias/tampas, zero arestas de borda, cabeça endireitada, pouso em telhado). **Itens 2–3 concluídos na build 13**: corvo e gaivota gerados (`referencias/corvo-hunyuan-34.glb`, `gaivota-hunyuan-34.glb`) e integrados pelo mesmo pipeline corrigido; modelo procedural removido. Pipeline em `tools/bird-model/` (o do pombo segue em `tools/pombo-model/`).

**Item 4 parcial na build 14** (2026-12-24): barraca, palmeira, carro, pedestre e guarda-sol gerados (`referencias/*-hunyuan-34.glb`, só-forma 10.000 tri) e integrados — simplificados p/ 700–1.200 tri, pintados por classe de cor, instanciados/repintados, colisão casada. Pipeline em `tools/prop-model/`, preview em `referencias/estruturas-integradas-preview.png`. **Faltam** (cota ZeroGPU acabou antes de gerar; referências prontas em `referencias/*-referencia-34.png`): árvore, banco, poste (lote 2) e prédio da orla, píer, pizza, comida de praia (lote 3). Retomar quando a cota voltar — só grátis, sem trocar por modelo pago. Enquanto isso, esses seguem procedurais.

## Pipeline que funcionou (pombo)
1. Imagem de referência 3/4, asas levantadas em V, rabo separado, fundo branco (`referencias/pombo-referencia-34.png`).
2. Hunyuan3D-2.1 (demo oficial Hugging Face), "Gen Shape" só-forma sem textura, Simplify Mesh alvo 10.000 faces, GLB, sem login.
3. Resultado pombo: `referencias/pombo-hunyuan-34.glb` (180.908 bytes, 10.000 triângulos, asas reais em V, rabo em leque, pés, bico). Preview: `referencias/pombo-hunyuan-34-preview.png`.
4. Integração: simplificar p/ ~2.500 triângulos mantendo silhueta, pintar por vértice nas cores da referência, segmentar asas/cabeça/rabo/pernas com pivôs (sem enxerto de asa estranha — asa é a do próprio modelo), ligar no sistema de animação por código existente (voo, flare, decolagem, susto, caminhada, idle, sono Zzz), escala coerente (~0,85–1 m envergadura), bots em clone barato, etiqueta de build nova visível.

## Aves restantes
- Corvo: preto-azulado brilho roxo sutil, bico grosso curvo, rabo em cunha, penas da garganta, maior/robusto, ainda fofo chunky.
- Gaivota: branca/cinza claro, pontas de asa pretas, bico amarelo mancha vermelha, pés rosas palmados, asas longas/estreitas, corpo esguio mas fofo, nada.
- Mesmo pipeline: referência 3/4 asas em V → Hunyuan só-forma 10k → inspeção/preview → integração igual ao pombo.

## Estruturas (mesmo tema facetado fofo)
Inventário do jogo a gerar/integrar, otimizadas e instanciadas (performance celular inegociável, draw calls na faixa atual ~140–195):
- Prédios (variantes de fachada/varanda/AC/térreo comercial — cuidado: altura variável, modelo não pode distorcer; pode ser kit de peças) — **pendente (lote 3)**
- Barraca de praia/orla, guarda-sol — **integrados build 14**
- Palmeira — **integrada build 14**; árvore — **pendente (lote 2)**
- Banco, poste de luz — **pendentes (lote 2)**
- Píer (deck/guarda-corpo) — **pendente (lote 3)**
- Carro — **integrado build 14** (rodas segmentadas girando)
- Pedestre — **integrado build 14** (balanço por código)
- Comidas (pizza, batata frita, peixe, restos de praia) — **pendentes (lote 3)**
Cada uma: referência 3/4 fundo branco → Hunyuan só-forma → simplificar forte (props pequenos ≤500–1.000 tri) → pintar por vértice na paleta → instanciar nos chunks. Colisão/gameplay existentes preservados. Se cota do Hunyuan acabar, registrar onde parou e retomar depois — não trocar por modelo pago (Luan: só grátis).

**Build 24 (auditoria modelo a modelo, pedido do Luan "no jogo eles não
estão assim"):** os 8 modelos integrados comparados com as referências
(`preview-build24-<modelo>.png`: referência | antes | depois) e corrigidos
— paletas/pintura (gola do pombo, corvo escuro, ponta da gaivota, listras
da barraca/guarda-sol, vidro do carro, rosto/emblema do pedestre),
proporção da palmeira (tronco grosso, copa larga, topo 6,2 m) e subdivisão
conforme de triângulos enormes antes da pintura por classe (adiciona,
nunca reduz). Limite honesto: os GLBs do Hunyuan são só-forma (sem textura);
a pintura é por regra espacial nas cores da referência, então detalhe fino
da referência (garrafas, quadro, facetas grandes) não se reproduz 1:1.
**Resto dos modelos** (árvore, banco, poste, prédio, píer, pizza, comida
de praia): continuam só com referência pronta, sem GLB — cota do Hunyuan
acabou; no jogo seguem procedurais no mesmo tema. Retomar quando a cota
voltar, só grátis.

**Build 26 (piloto pipeline profissional no carro, pedido do Luan
"faz o piloto no carro"):** modelo hard-surface procedural novo
(loft + painéis, sem decimação do Hunyuan) com UV + atlas de
paleta 256² compartilhado (1 material, variante = coluna do
atlas), AO assado em COLOR_0 e `.glb` real fora do bundle
(quantizado; Meshopt/Draco indisponíveis no ambiente), rodas
separadas girando. 1.668 tri · 5 draw calls · GLB ~31 KB, contra
10.570 tri e 130.216 caracteres base64 do atual. **Só no menu de
debug** ("Carro (piloto)", ao lado do atual, com métricas dos
dois) — o jogo não trocou; aguardando veredito pra migrar os
outros modelos. Pipeline em `tools/car-pilot/`, comparativo em
`referencias/preview-build26-carro-piloto.png`.
