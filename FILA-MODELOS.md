# Fila de modelos 3D — pedido de Luan em 2026-12-24 00:32 (-03)

Ordem dele: integrar o pombo → gerar as outras aves → integrar elas → gerar todas as estruturas usadas com o software 3D pra ficar no mesmo tema.

**Item 1 concluído na build 11** (2026-12-24), corrigido na build 12 (saias/tampas, zero arestas de borda, cabeça endireitada, pouso em telhado). **Itens 2–3 concluídos na build 13**: corvo e gaivota gerados (`referencias/corvo-hunyuan-34.glb`, `gaivota-hunyuan-34.glb`) e integrados pelo mesmo pipeline corrigido; modelo procedural removido. Pipeline em `tools/bird-model/` (o do pombo segue em `tools/pombo-model/`). Resta o item 4: estruturas.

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
- Prédios (variantes de fachada/varanda/AC/térreo comercial — cuidado: altura variável, modelo não pode distorcer; pode ser kit de peças)
- Barraca de praia/orla, guarda-sol
- Palmeira, árvore
- Banco, poste de luz
- Píer (deck/guarda-corpo)
- Carro
- Pedestre
- Comidas (pizza, batata frita, peixe, restos de praia)
Cada uma: referência 3/4 fundo branco → Hunyuan só-forma → simplificar forte (props pequenos ≤500–1.000 tri) → pintar por vértice na paleta → instanciar nos chunks. Colisão/gameplay existentes preservados. Se cota do Hunyuan acabar, registrar onde parou e retomar depois — não trocar por modelo pago (Luan: só grátis).
