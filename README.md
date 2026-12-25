# Voo Livre

Jogo de voo de pássaro no navegador, inspirado em Fly Like a Bird 3, com
arte e código próprios. Sempre singleplayer (outros pássaros são bots locais).

**Build 34:** fonte única GLB + faxina (pedido do Luan: "está
misturando os modelos do debug e os do jogo; apagar a coloração
feita com if/else e substituir pelas padrão com GLB do debug;
apagar o que não está mais sendo usado", um item por vez).
Últimos caminhos duplicados migrados pro GLB do debug: prédio do
anel externo (era caixa com fachada/loja/telhado pintados em
CanvasTexture) agora é o kit predio-lod em todos os anéis;
lixeira, arbusto, peixe, fruta, pipoca, resto, nuvem e olhos das
aves viraram GLB do pipeline (variante = coluna do atlas; a
palmeira trocou o tint por instância por tons de folha no atlas;
o skyline distante virou módulo "andar" do predio-lod). Apagados:
`src/world/proceduralModels.ts`, `archetypes.ts`, `mergeGeo.ts`
(vertexColors), materiais canvas de fachada/loja/telhado e os
pipelines antigos que não geram mais os GLBs atuais
(`tools/pombo-model`, `bird-model`, `prop-model`, `afk-model`,
`meshclean`, `pose-preview` + `__pycache__`). Restam procedurais
só efeitos: cocô (gota/splash), anel da comida, penas/Zzz, céu,
água/espuma e o chão em canvas por célula (terreno, não modelo).
Debug e jogo consomem exatamente os mesmos 33 GLBs/atlas.

**Build 33:** paridade de cor/textura debug × jogo. As cores do
atlas já renderizavam (listra teal da barraca saturava igual nos
dois); o que divergia era o caminho do mundo: UV pontual de paleta
+ mipmaps sujava toda borda de face com a média das células
vizinhas (sampler agora Linear sem mip nos 25 GLBs, no runtime e
nos writers), shadow acne desenhava faixas nas fachadas (shadow
camera 320→280 m, profundidade 120–980→340–780, normalBias
1,6→0,55), faltava a fill fria do palco (jogo ganha fill 0,45 +
hemisférico 1,0 igual ao debug) e as fachadas pastel lavavam no
ACES (saturação ~1,75×, vidro mais azul). Medido em captura:
saturação das fachadas quentes 0,37→0,53, janelas teal
0,64→0,86, cena da Orla 0,231→0,259. Folha comparativa em
`referencias/preview-build33-cores.png`; `?cena=orla|centro`
teleporta pra cena de captura.

**Build 32:** o mundo usa os assets do debug. Prédios viram o kit GLB
(térreo comercial + andares empilhados + topo com caixa-d'água, tiles
na largura sem distorcer, variante do atlas por prédio, varanda e
toldo pousáveis) e os props GLB (barraca, palmeira, guarda-sol,
árvore, banco, poste, píer) instanciam 1 draw call por asset/chunk
com variante por instância. LOD por anel de chunk: centro = modelo
completo + sombra, anel vizinho = LOD do mesmo builder
(`tools/assets-pipeline/build_lods.py`), anel externo = LOD de
silhueta + prédio caixa com fachada (declarado). Comida e pedestres
longe não desenham. Procedurais que restam no mundo: lixeira,
arbusto, nuvem/cocô e as comidas sem GLB (peixe, fruta, pipoca,
resto). Medido na mesma cena (spawn, swiftshader): Orla 365→195
draw calls e 874k→601k triângulos, Centro 436→188 e
1,03M→859k (sombra só em térreo/andares baixos, andares altos em
LOD).

**Build 17:** menu de debug de modelos e animações (botão "Debug ·
modelos" no menu, botão na pausa ou tecla F2; `?debug` também abre).
Lista os 24 modelos em uso — aves, estruturas geradas, procedurais do
mundo, comidas, nuvem e cocô — montados no palco pelas mesmas fábricas
e máquinas de animação do jogo, sem cópia paralela. Câmera orbital com
vistas prontas, play/pause, frame a frame, velocidades, variantes,
info (origem, triângulos, dimensões) e partes destacáveis. Detalhes
no PLANO.md.

**Build 16:** botão de bater asa manda: segurado bate sempre, sem o
ciclo interromper pra planar; sem apertar, bater/planar é só animação
de vida. Aves reconstruídas dos GLBs originais com pipeline novo
(~6.000 tri, asa/perna espelhadas, pintura em gradiente, olhos
embutidos).

**Build 15:** correção das aves pelo teste no aparelho — plano da
asa em voo estava vertical (normal pra frente; agora dorsal, asa
deitada), olhos embutidos na cabeça, pescoço endireitado com
medida na malha (bico no eixo) + roll de compensação, saias das
juntas recolhidas (sem pena espetada/z-fighting), voo sem flicker
(envelope contínuo, pose toda suavizada, render interpolado entre
passos fixos, câmera/z-buffer corrigidos) e ciclo de voo de
verdade: rajadas de batida alternando com planeio em V (pombo
bounding, gaivota plana mais; subir bate contínuo, soltar plana),
bots idem. Susto pré-prédio afrouxado e legível (9,5 m/s,
alinhamento 0,5, 0,62 s) e bonk de impacto quando bate mesmo
assim (reação proporcional, recuo, breve perda de controle, sem
dano/teleporte). Detalhes no PLANO.md; preview em
`referencias/aves-build15-preview.png`.

**Build 14:** item 4 da fila (parcial) — barraca, palmeira, carro,
pedestre e guarda-sol gerados no Hunyuan3D integrados no mesmo tema
facetado das aves: simplificados forte (700–1.200 tri), pintados por
face em classes de cor das referências (toldo/copa listrados,
tronco segmentado, hatch com vidro escuro e rodas segmentadas
girando instanciadas, pedestre de camiseta verde com emblema
andando por balanço de código), variantes por repintura, colisão
casada com os modelos (copa do guarda-sol em dois degraus, tronco
curvo da palmeira, cadeira sólida). Árvore, banco, poste e lote 3
(prédio/píer/comidas) seguem procedurais: a cota do Hunyuan acabou
antes de gerar — fila em `FILA-MODELOS.md`, pipeline em
`tools/prop-model/`. Aves e cidade inalteradas.

**Build 13:** item 3 da fila — corvo e gaivota gerados no
Hunyuan3D integrados pelo mesmo pipeline corrigido da build 12
(simplificados p/ 2.500 tri com QEM pesado por área², segmentados
com saias/tampas e zero arestas de borda, cabeça endireitada com
olhos escuros grandes simétricos, asas em dois segmentos, pintura
nas cores das referências: corvo preto-azulado com brilho roxo na
garganta, gaivota branca de pontas de asa pretas, bico amarelo com
mancha vermelha e pés rosas palmados; nada com asa dobrada). O
modelo procedural antigo foi removido — as três aves são geradas,
jogador e bots. Pipeline em `tools/bird-model/`. Pombo da build 12
e cidade inalterados. Próximo item da fila: estruturas.

**Build 12:** correção do pombo após teste no aparelho. A build 11
segmentava a malha com cortes secos (cascas abertas + pedaço da
cabeça preso no corpo/asa): rosto vazado ao girar a cabeça, olhos
posicionados no referencial errado e partes estáticas parecendo o
modelo antigo. Agora a segmentação tem sobreposição e tampa em
todas as juntas (nenhuma aresta de borda), cabeça inteira
endireitada com olhos simétricos, asas em dois segmentos (ombro +
ponta: batida com atraso, dobra em dois tempos) e pernas sempre
presentes. Também corrige o pouso em telhado: a colisão lateral
rodava antes do teste de pouso e expulsava o pássaro da footprint
do prédio ao descer sobre o telhado — contato de superfície agora
é classificado antes (`resolveFlightSurface`), com teste
automatizado de descida/pouso/caminhada em telhado.

**Build 11:** primeiro item da fila de modelos — o pombo gerado no
Hunyuan3D a partir de referência própria (asas em V, rabo em leque)
foi integrado: simplificado de 10.000 p/ 2.500 triângulos, pintado
por face nas cores da referência e segmentado do próprio modelo
(asas/cabeça/rabo/pernas com pivôs, sem enxerto), ligado no sistema
de animação por código (voo, planeio, flare, decolagem, susto,
caminhada com vai-e-vem de cabeça, asa dobrada pousado, idle, sono
com Zzz, piscar). Corvo e gaivota seguem os procedurais da build 10
até os próximos itens da fila (`FILA-MODELOS.md`). Pipeline em
`tools/pombo-model/`.

**V1:** 3 pássaros (pombo, corvo, gaivota) × 2 padrões de cidade (Orla e
Centro), cidade como grid JSON schema v2 gerado por seed (célula de
4 m, tipos C/V/S/X/P/A/I/M/E, manifest + 144 chunks),
streaming controlado (raio 2, máx. 25 chunks na cena), voo arcade, fome/
energia, comida com radar, cocô com pontos, pedestres, carros, bots,
pouso/decolagem, pausa, sons procedurais e controles touch.

## Comandos (bun)

```bash
bun tools/generate-city.ts   # seed + padrão -> data/cities/<padrão>/ (manifest + chunks)
bun tools/validate-city.ts   # valida os JSONs salvos
bun test                     # gerador determinístico, voo, streamer
bun tools/build.ts           # bundle + cidades -> dist-space/ e publica no espaço
```

Scripts npm equivalentes em `package.json` (`dev`, `typecheck`, `build`,
`generate`, `validate`, `test`). O build usa o bundler do bun (TypeScript
direto, sem framework); `typecheck` usa `tsc --noEmit` quando o TypeScript
estiver instalado.

## Estrutura

Ver `PLANO.md` — fonte modular em `src/` (core, world, birds, gameplay,
camera, ui, audio), gerador em `tools/` com padrões em `tools/patterns/`,
cidades oficiais em `data/cities/`, testes em `tests/`. O espaço final é
`index.html` + `assets/` (bundle, three.min.js local e os JSONs em
`assets/cities/...`, buscados via fetch relativo por chunk).

## Controles

Teclado: A/D vira · W mergulha · S sobe · segurar Espaço bate asa ·
Shift mergulho rápido · E pousa/decola · F cocô · Esc/P pausa · M som ·
` ou F9 overlay de debug · F2 menu de debug (modelos e animações).
Pousado: W anda, S ré. Arrastar na área livre gira a
câmera ao redor do pássaro (pinça/roda = zoom, toque duplo reseta).
Celular: joystick virtual + botões Asa/Cocô/Pouso/Mergulho. Parado por
2 minutos, o pássaro dorme (sai Zzz); qualquer comando acorda.
