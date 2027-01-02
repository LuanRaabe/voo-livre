# Jogo de voo de pássaro no navegador — plano

Inspirado em Fly Like a Bird 3, com arte e código próprios. Three.js, roda no PC e no celular, sem instalar nada.

## Decisões fechadas

- **Sempre singleplayer.** Sem servidor, sem contas, sem chat. Outros pássaros são bots locais. Save no próprio navegador.
- **Cidade não é 100% procedural em tempo real.** Uma seed alimenta um gerador que produz a cidade como um **grid salvo em JSON** (manifest + um JSON por chunk). O jogo carrega e monta só os chunks ao redor do jogador, de forma controlada, pra não travar.
- **Escopo da V1 fechado em 2026-12-23:** tela de escolha com 3 pássaros (pombo, corvo, gaivota) e 2 padrões de cidade (Orla e Centro). Bairro/interior, Ilha e arara ficam pra V2.

## A cidade: seed → JSON → streaming

### Geração (fora do jogo, uma vez)

1. Um script gerador recebe uma seed (ex.: `"fortaleza-01"`) e regras de urbanismo: avenidas a cada N quarteirões, altura dos prédios maior perto do centro/orla, parques e praças espalhados, faixa de praia/água numa borda.
2. Pontos de interesse são **fixados à mão** por cima do grid gerado (praça com comida, mercado, farol, píer) — é o que tira o aspecto "tudo aleatório".
3. O gerador valida a cidade antes de salvar: ruas conectadas, comida distribuída, spawn válido, nenhum prédio sobre rua.
4. Saída: `manifest.json` + `chunks/chunk_X_Z.json`. Mesma seed = mesma cidade pra todo mundo. Trocar a seed e rodar o gerador de novo cria outra cidade sem mudar uma linha do jogo. No futuro, dá pra gerar uma cidade nova no próprio navegador a partir de uma seed do jogador e guardar o JSON localmente.

### Formato do grid

- **Schema v2** (build 7): célula de 4 m. Cidade de 384×384 células
  = ~1,5 km × 1,5 km. Manifest declara `schemaVersion: 2`,
  `cellSize: 4`, `size: 384`, `chunkCells: 32` e `legend`
  (código → nome). Loader recusa schema v1 e regenera a oficial.
- Chunk de 32×32 células = 128 m. Cidade = 12×12 = 144 chunks
  (streaming idêntico ao da v1).
- Cada chunk JSON guarda só o que é dele:

```json
{
  "chunk": [3, 5],
  "cells": "SVVSSVV...",
  "buildings": [
    { "x": 2, "z": 1, "w": 2, "d": 2, "h": 42, "type": "residencial", "palette": 4, "roof": "caixa-dagua" }
  ],
  "props": [
    { "kind": "arvore", "x": 0.5, "z": 3.2, "seed": 17 },
    { "kind": "poste", "x": 1.0, "z": 0.1, "seed": 3 }
  ],
  "food": [{ "kind": "pizza", "x": 4.2, "z": 6.8 }],
  "perches": [{ "x": 2.5, "z": 1.5, "y": 42 }]
}
```

- `cells` é uma string compacta, um caractere por célula, com os
  tipos explícitos na grid: `C` construção (lote edificável), `V`
  pista, `S` calçada (inclui calçadão), `X` faixa de pedestre, `P`
  parque/praça verde (inclui canteiro central), `A` areia, `I` píer
  (deck elevado andável/pousável), `M` mar, `E` especial (mercado,
  feira, praça de alimentação). Rua comum é a seção `S V V S`
  (calçada 4 m, pista 8 m, calçada 4 m); avenida larga é
  `S V V P V V S` com canteiro central. Construção nunca encosta na
  pista — sempre há calçada no meio. Cruzamento tem esquinas `S` e
  fileira `X` nas bocas, alinhada às calçadas.
- Prédios são dados (posição, tamanho, altura, tipo, paleta), não modelos: a geometria é montada na hora a partir de arquétipos compartilhados. Janelas vêm de textura/atlas, nunca de geometria individual.

### Streaming em tempo de jogo

- Só existem na cena os chunks num raio de 2 ao redor do jogador (5×5 = 25 chunks no máximo). O resto é névoa e céu.
- Anel interno (raio 1): detalhe completo, colisão, props, pedestres/carros.
- Anel externo (raio 2): só visual simplificado, sem colisão nem NPC.
- Fila de carregamento com orçamento por frame (ex.: no máximo ~4 ms montando chunk), prioridade na direção do voo. Chunk que sai do raio é desmontado e os objetos voltam pra um pool.
- Geometria instanciada por arquétipo (prédios, árvores, postes): centenas de objetos viram poucas chamadas de desenho.
- Colisão simples por caixas (AABB) só dos chunks ativos, sem motor de física.
- NPCs (pássaros bots, pedestres, carros) só existem perto do jogador, com pool e despawn por distância.
- Qualidade automática: teto de pixel ratio, sombra só perto (ou sombra falsa), monitor de FPS que reduz distância de visão se o aparelho for fraco.

## Tela de escolha: pássaro + padrão de cidade

Igual à escolha de pássaro, o jogador escolhe o **padrão da cidade** antes de voar. Um padrão não é só uma skin: é um perfil de regras do gerador (curva de altura dos prédios, espaçamento das avenidas, onde fica a água, densidade, paleta de cores, pontos de interesse e comidas típicas) combinado com uma seed. Cada combinação padrão + seed produz seu próprio grid JSON (manifest + chunks), e o jogo só baixa/monta os chunks da cidade escolhida — as outras cidades custam só o preview no menu.

Padrões planejados:

- **Orla** (estilo Fortaleza): faixa de praia e mar numa borda, avenida beira-mar, prédios altos na frente baixando pra dentro, píer e mercado de peixe como pontos de comida.
- **Centro**: grid denso, prédios bem altos, avenidas largas, praças e praças de alimentação, vento canalizado entre os prédios.
- **Bairro/interior** (V2): casas baixas, quintais e árvores, praça com igreja, menos comida humana e mais fruta.
- **Ilha** (V2): água ao redor, pontes, vantagem natural pra gaivota.

No menu, cada cidade aparece com um minimapa gerado do próprio grid (vista de cima das células), nome, padrão e seed. Botão "nova cidade" sorteia outra seed dentro do mesmo padrão e salva o JSON gerado no navegador (IndexedDB). O save (ninho, progresso) é por cidade; trocar de pássaro não apaga a cidade, e trocar de cidade não apaga os desbloqueios.

Pássaros jogáveis, com diferenças reais de velocidade, agilidade, energia, dieta e habilidade:

- **Pombo**: equilibrado, come pizza e batata frita.
- **Corvo**: ágil, come de tudo.
- **Gaivota**: rápida, pousa e anda na água, come peixe e resto de praia.
- **Arara** (V2): lenta e vistosa, só fruta.

## Gameplay

### V1 — voo gostoso

- Tela de escolha com 3 pássaros (pombo, corvo, gaivota) e 2 padrões de cidade (Orla e Centro), cada um com uma cidade oficial pré-gerada em JSON. A arquitetura já nasce pronta pros padrões e espécies da V2.
- Pássaro low-poly, asas animadas, câmera em terceira pessoa.
- Controles: A/D inclina e vira, W/S mergulha e sobe, segurar Espaço bate as asas (ganha altitude, gasta energia), soltar plana, Shift mergulho rápido, E pousa/decola, F faz cocô. Celular: joystick virtual + botões.
- Física arcade: velocidade, sustentação, stall suave, colisão com prédios/chão, pouso em telhado e fio.
- Fome/energia, comidas (pizza, batata frita, fruta) com setas de radar, pontos por cocô em pedestre/carro.
- Bots de outros pássaros voando em bando.

### V2 — simulador de pombo

- Arara jogável e padrões de cidade Bairro/interior e Ilha, somando aos 3 pássaros e 2 padrões da V1.
- Galhos → ninho → ovo → alimentar filhote.
- Dia/noite, missões leves.

### Fora de escopo (decidido)

- Multiplayer, servidor, contas, chat. Pra sempre singleplayer.

## Estrutura de código

TypeScript puro + Three.js, sem framework de UI (menu/HUD são DOM por cima do canvas). O código-fonte vive modular em `src/`; um build com esbuild empacota tudo num JS só e copia os dados da cidade pra dentro do espaço, que no fim é `index.html` + `assets/`. Antes de construir o jogo inteiro, um teste rápido valida que o espaço serve e o navegador busca JSON aninhado em `assets/cities/.../chunks/*.json`; se isso falhar, os chunks são empacotados em poucos arquivos maiores, mantendo o mesmo formato interno.

```
voo-de-pombo/
  PLANO.md  README.md  package.json  tsconfig.json
  src/
    main.ts            # boot + máquina de telas (menu → voo → pausa)
    config.ts          # todos os números de tuning e orçamentos de performance
    core/
      loop.ts          # game loop com passo fixo de simulação
      state.ts         # estados: menu, seleção, carregando, voando, pausa
      input.ts         # teclado + touch viram ações abstratas do jogo
      rng.ts           # aleatório com seed (nada de Math.random solto)
      save.ts          # save versionado: config, desbloqueios, progresso por cidade
      quality.ts       # qualidade automática por FPS
    world/
      cityTypes.ts     # tipos do grid/manifest/chunk (compartilhado com o gerador)
      chunkStreamer.ts # decide quais chunks existem, fila com orçamento por frame
      chunkBuilder.ts  # único lugar que transforma JSON em malha 3D
      archetypes.ts    # geometrias compartilhadas: prédio, árvore, poste, carro
      materials.ts     # paletas e atlas de janelas
      collision.ts     # caixas AABB dos chunks ativos (prédios + props)
      props.ts         # AABBs dos props sólidos (barraca, copa, banco...)
      minimap.ts       # preview da cidade a partir do grid
    birds/
      species.ts       # dados das espécies (stats, dieta, cores)
      birdModel.ts     # monta o pássaro low-poly e desenha a pose
      animation.ts     # pose + gatilhos puros: flare, decolagem, susto
      flight.ts        # física arcade do voo, matemática pura e testável
      bots.ts          # outros pássaros voando em bando
    gameplay/
      hunger.ts  food.ts  poop.ts  radar.ts
      pedestrians.ts  cars.ts   # NPCs só perto do jogador, com pool
      carTraffic.ts    # tráfego puro: faixa, virada, retorno (só rua)
      dynamicCollision.ts # empurrão suave de pedestre/carro/bot
    camera/
      followCamera.ts  # câmera de acompanhamento com suavização e FOV por velocidade
    ui/
      menu.ts  hud.ts  touchControls.ts  styles.css
    audio/
      sound.ts         # vento, bater de asa e sons procedurais via WebAudio
  tools/
    generate-city.ts   # seed + padrão → data/cities/<padrão>/ (manifest + chunks)
    validate-city.ts   # ruas conectadas, comida distribuída, spawn válido
    patterns/
      orla.ts  centro.ts   # perfis de regras de cada padrão de cidade
  data/cities/
    orla/manifest.json + chunks/chunk_XX_ZZ.json
    centro/manifest.json + chunks/chunk_XX_ZZ.json
  tests/               # gerador determinístico, matemática do voo, streamer
  dist-space/          # saída do build pro espaço (gerado, nunca editado à mão)
```

Regras da casa:

- **Simulação separada da renderização.** `flight.ts`, streamer e gerador são lógica pura, testável sem abrir o navegador; só `chunkBuilder.ts` e `birdModel.ts` falam com o Three.js.
- **Tudo orientado a dados.** Espécie nova ou padrão de cidade novo é uma entrada em `species.ts`/`patterns/`, não um caminho novo de código.
- **Gerador e jogo compartilham os tipos** (`cityTypes.ts`), então o JSON nunca dessincroniza do que o jogo espera. Gerador determinístico: mesma seed, mesmos arquivos, byte a byte.
- **Orçamentos explícitos no `config.ts`**: raio de chunks, ms de montagem por frame, teto de pixel ratio, distância de NPC. Overlay de debug (FPS, draw calls, chunks ativos) atrás de uma tecla.
- **Save versionado** desde o dia um, pra V2 (ninho, filhote) não quebrar o progresso de ninguém.

### Comparação com as propostas do Claude e do ChatGPT (2026-12-23)

Luan trouxe as duas propostas externas (`propostas/claude.md`, `propostas/chatgpt-resumo.md`). As três concordam na stack (Three.js + TypeScript + esbuild, sem framework) e em pássaro/cidade como dados. Diferenças contra os requisitos fechados:

| Requisito | THeS | Claude | ChatGPT |
|---|---|---|---|
| Grid JSON em chunks + streaming controlado | sim, é o centro | não (cidade é uma config vaga) | não (CityLoader carrega a cidade) |
| Gerador com seed + padrões de cidade | sim (`tools/`) | não | não |
| Espécies pombo/corvo/gaivota | sim | não (falcão/beija-flor/urubu) | não (pardal/águia/pombo) |
| Bots, fome/comida, cocô, pedestres | sim | não | não |
| Touch no celular | sim | citado no Input | só como futuro |
| Save | sim, versionado | não | adiado de propósito |
| Simplicidade inicial | média | maior (poucos arquivos) | menor (~50 arquivos antes do gameplay) |
| Modelos | low-poly procedural por código | GLTF prontos | GLTF + KTX2/Draco |

Síntese adotada: manter a estrutura acima (única que atende cidade em chunks e o escopo fechado) e roubar das outras o que é bom — `FollowCamera` como módulo próprio e scripts de build com `typecheck` separado (Claude), estados do jogo explícitos e ações de input abstraídas (ChatGPT), `dispose()` ao trocar de cidade (ambas). Recusar: camadas Entity/Factory/Systems e pipeline GLTF/KTX2/Draco por enquanto — complexidade antes de existir gameplay; se um dia entrar modelo externo, entra um `assets.ts` enxuto no `core/`.

## Decisões em aberto

- Nome do jogo (provisório: "Voo Livre"; não bloqueia a construção).
- Começar a construir a V1 ou ajustar algo antes?

## Estado final da V1 (construída em 2026-12-23)

Entregue jogável de ponta a ponta no espaço "Voo Livre": abrir, escolher
pássaro (pombo/corvo/gaivota) e cidade (Orla/Centro, com minimapa do grid
e seed), voar, comer, fazer cocô, pousar/decolar, pausar, trocar de
pássaro/cidade e gerar "nova cidade" com outra seed no mesmo padrão.

- Fonte modular em `~/workspace/voo-de-pombo/` exatamente na árvore acima
  (mais `src/world/generator.ts`, compartilhado entre `tools/` e o botão
  "nova cidade", e `tools/build.ts`). Cidades oficiais geradas e validadas:
  Orla seed `fortaleza-01` e Centro seed `centro-01`, 144 chunks cada.
- JSON aninhado validado no espaço real: o jogo busca
  `assets/cities/<padrão>/manifest.json` e `.../chunks/chunk_XX_ZZ.json`
  via fetch relativo e monta só os chunks em raio 2 (máx. 25; anel interno
  detalhado, externo simplificado), com fila e orçamento por frame
  (garantia mínima de 2 chunks/frame pra fila nunca travar), dispose ao
  sair do raio/trocar de cidade, geometria instanciada e janelas por
  textura. Se o fetch de um chunk falhar, há fallback gerando a mesma
  cidade em memória a partir da seed (mesma cidade, nunca trava).
- Testes (`bun test`, 9 passando): gerador determinístico, seed diferente
  gera cidade diferente, 144 chunks válidos nos dois padrões, raio 2 = 25
  chunks, bater asa sobe mais que planar, gaivota plana melhor que corvo,
  virar muda o rumo, RNG com seed estável. Validador de cidade ok nas duas.
- Verificado no navegador (desktop e viewport de celular): menu de
  escolha, voo na Orla e no Centro (inclusive cidade gerada com seed nova),
  troca de pássaro/cidade pela pausa, HUD, minimapa, radar, joystick e
  botões touch, botão de cocô. Sem erros de console.

### Desvios da especificação (registrados)

1. **Save/nova cidade só na sessão.** O espaço é estático e não persiste
   dados do jogador (sem localStorage/IndexedDB), então o save versionado
   por cidade e a cidade gerada vivem em memória enquanto a página está
   aberta; recarregar volta às cidades oficiais. A estrutura do save já
   está pronta pra V2 persistir quando houver onde guardar.
2. **Build com bun em vez de esbuild/tsc instalados.** O ambiente não tinha
   esbuild/TypeScript instalados; o bundler do bun empacota o TypeScript
   modular num JS só (mesmo resultado). Scripts `dev/typecheck/build/
   generate` existem no `package.json`; `typecheck` roda quando o `tsc`
   estiver disponível. Three.js é o build clássico local em
   `assets/three.min.js` (global `THREE`), sem CDN.
3. **Spawn da Orla sobre o mar**, rumo à praia/cidade (o spawn original
   dentro dos quarteirões fazia o pássaro nascer entre torres). Centro
   nasce sobre a avenida larga, rumo ao centro.
4. Nome segue provisório: "Voo Livre".

### Correções pós-teste do Luan (23/12, noite)

Feedback: analógico com esquerda/direita invertidos em voo e frente/trás
invertidos no chão; andando e encostando no prédio o pássaro teleportava
pro telhado; caindo do prédio teleportava pro chão. Correções:

- **Guinada**: com forward=(sin h, cos h), virar pra direita diminui o
  heading. `bank` agora é positivo ao virar pra direita (inclina pro lado
  da curva) em `flight.ts`; virada no chão usa o mesmo sinal.
- **Andar**: eixo próprio `walkAxis` em `core/input.ts` — joystick pra
  cima/W anda pra frente, pra baixo/S é ré devagar. Pitch de voo intacto.
- **Chão de verdade** (`src/birds/ground.ts`, matemática pura): parede de
  prédio bloqueia/desliza por eixo (margem de corpo 0,35 m), degrau até
  0,6 m sobe/desce suave, sair da borda entra em modo `falling` com
  gravidade até pousar; bater asa durante a queda volta a voar. Sem snap
  de altura em nenhum sentido.
- Testes novos em `tests/controls.test.ts` (sinal da guinada vs. vetor
  direita da câmera, joystick pra cima = frente, bloqueio/deslize em
  parede, degrau, queda gradual com alturas intermediárias): suíte 17/17.

### Build 3 (23/12, noite): cache-busting + endurecimento anti-teleporte

O Luan testou no celular e os bugs continuavam — mas fonte e bundle
publicado já tinham a correção (md5 iguais): o aparelho estava rodando o
`assets/bundle.js` antigo em cache, porque a URL era fixa. Correções:

- **URL versionada por conteúdo**: `tools/build.ts` gera
  `assets/bundle.<hash8>.js` (hash do fonte inteiro em `src/**`) e
  `assets/three.<hash8>.min.js` (hash do arquivo), injeta o hash no
  código via define e referencia os nomes novos no `index.html`
  (+ metas no-cache). Republicar com código diferente muda a URL;
  bundles antigos são removidos do espaço na publicação.
- **Etiqueta de versão visível** no menu (e no debug/pausa):
  `build 3 · <hash8>` (`src/core/version.ts`), pra confirmar no aparelho
  que a versão nova carregou.
- **Endurecimento anti-snap** (não depender só da hipótese do cache):
  contato voo→superfície classificado em `classifySurfaceContact` —
  pouso só se veio de cima da superfície; entrada lateral abaixo do
  telhado ou chunk carregando com ele dentro é parede (empurra pra
  fora). Em `stepGround` (pousado/caindo), superfície que aparece muito
  acima dos pés empurra pra fora na horizontal com velocidade limitada,
  mantendo a altura/queda — sem lerp pra cima e sem pousar em telhado
  que estava acima. Bounces de água/pouso forçado não teleportam mais
  pra cima. Testes novos pros dois casos: suíte 20/20.

### Build 4 (23/12, noite): passe gráfico low-poly bonito

Direção aprovada pelo Luan: low-poly bonito e colorido (indie
caprichado), sem mudar gameplay/física/streaming. Etiqueta no menu:
`build 4 · <hash8>` (bundle versionado por conteúdo, como no build 3).

- **Luz e sombra**: `PCFSoftShadowMap`, sol direcional com shadow
  camera ortográfica de ±160 m que acompanha o pássaro com snap em
  texel (sem tremida). Cast só no anel interno de chunks
  (prédios/lojas/telhados/árvores/palmeiras/barracas) + pássaro, bots,
  carros, pedestres e comidas; chão e telhados recebem. Blob shadow
  suave (gradiente radial) sob o jogador, escala/opacidade por altura.
  Qualidade automática (`core/quality.ts`) em degraus: nasce sombra
  1024, sobe pra 2048 se sobrar FPS por ~14 s; degradando: 1024 →
  pixelRatio menor → 512 → menos nuvens → sombra desligada →
  pixelRatio mínimo. Nunca vira slideshow pra manter sombra.
- **Céu**: dome com gradiente (horizonte = cor da fog da cidade),
  disco do sol + glow no shader, nuvens low-poly instanciadas
  (64 nuvens × 3 esferas achatadas, derivando), skyline distante em
  silhueta na névoa fechando o horizonte (lado do mar aberto na Orla).
  Fog alongada (300–1080 m) pra skyline aparecer. Vinheta CSS leve.
- **Mar da Orla**: shader leve (sem reflexão real) com gradiente
  raso→fundo, duas camadas de ondas, glint do sol e sparkle; faixa de
  espuma animada na beira da areia; mar aberto além dos chunks usa o
  mesmo shader. Pouso da gaivota na água intacto.
- **Prédios**: fachadas CanvasTexture ricas em 2 variantes alternadas
  por chunk × 3 classes de altura — janelas com reflexo/acesas/cortina,
  varandas com guarda-corpo e plantinha, ar-condicionado, pilastras,
  AO fake na base; térreo comercial instanciado (placa, toldo listrado,
  vitrine, porta) com cornija; telhado com textura de laje, parapeito
  3D instanciado, caixa d'água e antena. Paletas Orla/Centro
  harmonizadas (pastéis). Instancing mantido: prédio continua 1 mesh
  por classe/chunk.
- **Chão**: textura por chunk desenhada de tiles compartilhados —
  asfalto com ruído, faixas de pista, faixa de pedestre só em
  cruzamento de verdade, sarjeta/meio-fio, calçada e praça com juntas,
  grama com flores/caminho, areia molhada e pegadas. Sem geometria
  nova por célula.
- **Vegetação/props**: árvore com copa em 3 esferas de tons variados
  (instanceColor), palmeira com tronco curvado em 3 segmentos e leque
  de 8 folhas, guarda-sol com haste, poste com luminária acesa,
  barraca com teto piramidal, bancos e arbustos nas praças — tudo
  InstancedMesh.
- **Pássaros**: asa em 2 camadas com penas primárias separadas e flex
  com lag na ponta, rabo em leque que abre no planeio/pouso,
  marcações por espécie (pombo: pescoço iridescente verde/roxo, faixas
  na asa, olho laranja, patas vermelhas; corvo: preto azulado, bico
  forte, garganta; gaivota: manto cinza, pontas pretas, bico amarelo
  com mancha vermelha), olho com brilho, flap suavizado (ease) sem
  tocar na física. Geometria fundida com vertex colors
  (`world/mergeGeo.ts`): pássaro ~8 draw calls, carro/pedestre/comida
  1–2 — compensa os meshes novos de chunk (loja/trim/água/espuma).
- **Performance**: materiais grandes em MeshLambertMaterial (barato),
  Standard só em detalhe pequeno (pescoço do pombo); sem
  pós-processamento além da vinheta CSS; orçamento de montagem de
  chunk por frame mantido. No renderizador por software da auditoria
  o voo fica lento (sem GPU), mas sem erros de console; no aparelho a
  qualidade automática segura o FPS degradando sombra/pixelRatio.

### Build 5 (23/12, noite): animações por estado

Pedido do Luan depois do passe gráfico: ele adorou a batida de asas
normal, então ela foi preservada (flapAmount 1, flapRate 1) e as
animações novas são variações por estado sobre uma pose completa
(`src/birds/animation.ts`, lógica pura e testável; `birdModel.ts` só
desenha a pose com suavização independente de FPS; bots usam a mesma
pose de voo). Etiqueta no menu: `build 5 · <hash8>`.

- **Pose** (`BirdPose`): amplitude/frequência do flap, bank, fold das
  asas, pitch visual do corpo, pernas estendidas (pivô no quadril),
  rabo em leque, agachamento, squash, recuo/olhar da cabeça,
  passinhos e ciscada. `animate(t, pose, dt)`.
- **Pouso com flare**: em `mode='landing'`, abaixo de ~6,5 m da
  superfície o flare entra em blend suave (altura + velocidade de
  descida; subindo/abortando ele some): asas batendo ~2,15x mais
  rápido e com amplitude maior, corpo empinando, pernas estendidas
  pra frente, rabo aberto, cabeça estabilizada olhando o ponto de
  pouso. Física leve junto: freio aerodinâmico mais forte e descida
  amortecida pra ~-1,4 m/s no toque (sem piloto automático; o flap
  do flare é visual, forçar sustentação impediria o toque). No
  toque: squash curto, asas dobram em ~0,3 s e passinhos de ajuste
  com a velocidade que sobrou (anda freando, sem atravessar parede).
  Vale pra chão, telhado e água. Segurar Espaço no toque não decola
  sozinho: precisa soltar e apertar de novo.
- **Decolagem com pulo**: E/botão/flap pousado agacha ~0,12 s
  (antecipação: corpo baixa, inclina, asas abrindo), depois pula com
  impulso vertical (~7,6 m/s decaindo) + rajada de batidas rápidas
  (~0,62 s, ~2,05x), pitch subindo, pernas recolhendo e controle
  voltando progressivamente (0,3 → 1). Resgate no meio da queda não
  agacha: rajada direta com impulso maior (~8,8 m/s).
- **Susto antes do prédio**: raio ao longo da velocidade contra as
  AABBs ativas (~0,44 s de reação, 4,5–10,5 m). Só dispara de frente
  (alinhamento ≥ 0,62) e rápido (≥ 11,5 m/s contra a parede) abaixo
  do telhado: freia forte, empina, voa pra trás ~2–4 m por ~0,45 s
  sem virar o heading, rajada de asas, cabeça recuando, piado de
  susto, shake leve e nuvenzinha de penas (pool de 14 lâminas).
  Não dispara lento, paralelo à fachada, pousando em telhado
  (`mode='landing'`), se a trajetória limpa o telhado ou toca o chão
  antes; cooldown de 1,2 s e só rearma ao se afastar >15 m da parede
  do susto. Se o jogador não desviar, bate depois do recuo com o
  thud/perda de velocidade de sempre — charme, não piloto automático.
- **Idle no chão**: ciscada ocasional (ciclo de ~5,1 s) quando
  parado, além do balanço de cabeça que já existia.
- **Testes**: `tests/animations.test.ts` (19 novos) — flare liga
  perto e não alto, física do flare, batida normal preservada,
  agachamento antes do pulo e impulso integrado, resgate sem
  agachar, susto dispara de frente rápido e não dispara
  lento/paralelo/pousando/limpando o telhado/longe, recuo sem virar
  o heading, cooldown/rearmar ao afastar, poses e ciscada. Suíte
  39/39. Simulação numérica: recuo de 2,2–3,8 m deixando 8–14 m de
  folga; flare toca a ~5,5 m/s com descida efetiva amortecida.

### Build 6 (23/12, noite): escala, carros na rua e mundo miúdo sólido

Fila de revisão do Luan logo após as animações: "o pássaro tem o
mesmo tamanho das pessoas e dos carros; carros dirigindo dentro dos
prédios; barracas/pessoas/carros transparentes". Entra na mesma
entrega, etiqueta `build 6 · <hash8>`.

- **Escala coerente** (arcade legível): espécies scale 0,5/0,55/0,65
  (envergadura final pombo ~0,85 m, corvo ~1,1 m, gaivota ~1,53 m),
  pedestre ~1,73 m, carro 4,3 m mantido. Câmera chegou mais perto
  (voo 12,5→5,2 m, pousado 8,5→3,6 m) pro pássaro continuar do mesmo
  tamanho na tela. Ajustes dependentes: raio de colisão 0,8→0,34,
  `STAND_HEIGHT` 0,55→0,24, margem de parede no chão 0,35→0,22,
  blob shadow, comida, cocô/splat, penas do susto, raios de
  comida/cocô em bot. Bots no mesmo tamanho novo.
- **Carros só na rua** (`gameplay/carTraffic.ts`, lógica pura):
  orientação pela continuidade da rua no spawn, faixa da mão direita
  alinhada ao centro da via (avenida de 2 células incluída), pegada
  inteira (cantos+bordas+centro) checada em célula `R` antes de
  avançar, virada só em cruzamento com a pegada virada cabendo na
  rua e alinhamento suave na faixa nova, fim de rua faz retorno
  girando pra faixa oposta; sem saída, despawna. Teste de simulação:
  24 carros × 90 s nas duas cidades, pegada nunca fora de `R`.
- **Props sólidos** (`world/props.ts` + `Collision` com índice
  espacial): barraca com teto, guarda-sol (haste + copa com base),
  árvore/palmeira (tronco + copa), poste e banco ganham AABB com
  base/topo no mesmo `surfaceAt`/`resolve` dos prédios — bate
  voando, bloqueia andando, pousa em cima (barraca/guarda-sol/copa/
  banco viram poleiro). `surfaceAt(x,z,refY)`: copa só conta pra
  quem está na altura dela; andando por baixo, a superfície é o
  chão. Bancos derivam das mesmas posições que o builder desenha.
  Píer/mercado são só células `S` sem geometria própria — as
  barracas deles já são sólidas.
- **Corpos dinâmicos** (`gameplay/dynamicCollision.ts`, puro):
  pedestre é cilindro que empurra o pássaro (na cabeça não pousa),
  se assusta e pula pro lado fugindo; carro é AABB que empurra na
  lateral, freia com pássaro baixo na frente/encostando e para com
  pássaro pousado no teto — pousar no teto do carro pode (+5),
  andar no teto funciona e sair da borda cai; bot tem colisão suave
  em 3D empurrando os dois. Empurrão horizontal limitado por frame,
  sem snap vertical e sem teleporte. O susto pré-prédio continua só
  pra prédio (`buildingBoxes`), prop baixo/pessoa não dispara.
- **Testes**: `tests/world.test.ts` (11 novos) — escala relativa,
  faixa/orientação no spawn, simulação longa de carros nas duas
  cidades, barraca/guarda-sol/árvore/poste/banco sólidos e como
  superfície, susto não dispara pra prop, empurrões dinâmicos
  limitados com y intacto. Suíte 50/50.


### Build 7 (23/12, noite): construção urbana na grid (schema v2)

Reclamação do Luan após a build 6: "árvores nascem no meio da pista,
pessoas andam fora da calçada, não existe faixa de pedestre". Direção
dele no meio da build: tipos explícitos na grid ("criar na grid a
opção de construção, pista e calçada; os da praia também são grids
válidos: areia, píer e mar"), substituindo a ideia de derivar
calçada dentro da antiga célula de rua. Etiqueta `build 7 · <hash8>`.

- **Schema v2**: célula 16 m → 4 m, cidade 384×384, chunk 32×32
  (mesmos 128 m e 144 arquivos), manifest com `schemaVersion`,
  geometria e `legend`. Sem compatibilidade com v1: loader valida e
  regenera a oficial em memória se vier schema antigo. Minimapa faz
  downsample do mapa estático pré-renderizado.
- **Gerador por seções**: rua `S V V S`, avenida `S V V P V V S`,
  beira-mar com calçadão largo; cruzamentos com esquinas `S` e `X`
  nas bocas; faixas de meio de quarteirão em acesso à praia e frente
  a POI/parque. Orla em faixas `M → I/A → S → avenida → S → C`, píer
  `I` de ~3 células com ponta alargada, deck a 1,2 m, postes e
  guarda-corpo sólido. Prédio é retângulo de células `C` com recuo.
- **Props/comida por tipo**: árvore/poste/banco só em `S` longe de
  `X`/esquina, palmeira em calçadão/canteiro/areia, guarda-sol em
  `A`, barraca em `E` ou fileira do calçadão, comida em `S/P/A/E`
  (e ocasional no píer). Nada sólido em `V/X/M`.
- **Validador**: tipos válidos, vizinhanças proibidas (`C` não
  encosta em `V/X`), zebra ligando áreas andáveis, píer só encostado
  em tipos compatíveis, prédio só sobre `C`, prop/comida só no tipo
  permitido, pista conectada (≥99%) e áreas andáveis conectadas
  (≥95%). Cidade quebrada é reprovada antes de salvar.
- **Runtime obedecendo à grid** (`world/street.ts` é a fonte única):
  chunk builder desenha cada célula pelo tipo com vizinhos globais
  (zebra/linha de retenção/meio-fio/piso tátil/calçadão/deck), linha
  central tracejada pela coordenada global. Carro só sobre `V/X`,
  faixa derivada das células `V`, freia pra pedestre em `X` e para
  antes da linha de retenção. Pedestre anda no grafo `S/P/A/I/E` e
  só cruza pista sobre `X`; susto não joga ninguém no asfalto.
- **Testes**: `tests/street.test.ts` (11 novos) — schema/legenda,
  recusa de v1, seções, zebra ligando calçadas, píer conectado,
  determinismo, validador reprovando grid quebrada, simulações de
  pedestre/carro e freio na zebra. Suíte 61/61. Cidades oficiais
  regeneradas em v2 (Orla `fortaleza-01`, Centro `centro-01`) e
  validadas a partir dos JSONs salvos.

### Build 8 (23/12, noite): modelo/animações do pássaro + câmera orbital

Reclamação do Luan após a build 7: "os pássaros parecem mais um
avião, não têm animação de caminhada, não fecham as asas no chão
nem nadando" + pedidos de idle, sono após 2 min e câmera sem
joystick. Cidade grid v2 aprovada, intocada. Etiqueta `build 8`.

- **Asas fechadas de verdade** (`birds/animation.ts` `foldCurves` +
  `birdModel.ts`): dobra em dois tempos — ombro varre a asa pra trás
  ao longo do flanco (com torção no eixo da envergadura, corda quase
  vertical contra o corpo), cotovelo dobra a ponta por cima com as
  primárias cruzando sobre o rabo. Silhueta pousado = corpo + rabo
  (span do pombo ~0,39 m pousado vs ~1,0 m voando, medido por bbox).
  Transição ~0,35 s com ease; abrindo, a ponta desdobra primeiro.
  Em voo: diedro/curva nas asas e varredura pra trás no planeio
  rápido; a batida aprovada (amount 1, rate 1) continua idêntica.
- **Postura e caminhada**: corpo ereto no chão (peito ~34° pra cima,
  rabo pra baixo/trás), pernas visíveis com passo alternado (levanta,
  avança, apoia, pé dobra no tornozelo), balanço lateral, vai-e-vem
  de cabeça de pombo sincronizado ao passo, rabo balançando. Fase do
  passo proporcional à velocidade (`stepWalkPhase`, passada ~0,85 m;
  ré mais lenta/curta). Parado: pernas juntas, respiração leve.
- **Nadando** (gaivota): corpo horizontal baixo flutuando com balanço
  de ondinha, asas fechadas nas costas, rabo levemente levantado,
  pescoço ereto, marolinhas/esteira ao se mover, remada invisível
  (vai-e-vem do corpo). Idle na água sem ciscar/pulinho.
- **Idle** (`birds/idle.ts`, máquina pura): sem input por ~2,5 s
  sorteia com pesos e pausas naturais — olhar pros lados, coçar
  barriga/costas com o bico, levantar uma asa e coçar embaixo,
  ciscar (2-4 bicadas, só chão seco), pulinhos (às vezes girando),
  sacudir as penas, abanar o rabo. Qualquer input/movimento/comida
  interrompe na hora. Bots pousados/nadando (3 deles, perto do
  jogador) usam o mesmo sistema.
- **Sono**: 120 s parado (pousado/nadando) -> encolhe, afofa, cabeça
  recolhe, olhos fecham (olhos são meshes separadas que achatam),
  respiração lenta, "Zzz" subindo e desvanecendo (sprites). Input
  acorda com sustinho/pulinho. Dormindo recupera energia devagar e
  a fome não zera; não dorme voando/caindo/com fome crítica.
  Arrastar a câmera não acorda (dá pra ver ele dormindo de perto).
- **Câmera orbital** (`camera/followCamera.ts` + gestos no main):
  arrastar na área livre (dedo/mouse) orbita ao redor do pássaro
  (yaw livre, pitch limitado), pinça/roda = zoom com limites, toque
  duplo reseta. Joystick/botões/menu capturam o próprio toque e não
  orbitam. Voando, o offset volta pra trás ~2,5 s após soltar (ou ao
  bater asa forte); pousado/nadando fica onde deixou. Clamp simples
  acima da superfície (não entra no chão/prédio). Ajuda no menu e
  na pausa atualizada.
- **Testes**: `tests/idle.test.ts` (16 novos) — gestos só
  pousado/nadando, interrupção por input, sono só após 120 s e
  acorda com input, fome crítica impede, fold em dois tempos sem
  NaN, passo sincronizado com velocidade, órbita com limites/reset
  pelo menor caminho. Suíte 77/77. Geometria da asa fechada medida
  por bounding box com o Three local; probe confirmou menu build 8
  e voo (simulação do probe é lenta demais pra pousar/dormir em
  tempo hábil — sensação fina é no aparelho).

### Build 9 (23/12, noite): pombo do Polyfork + direção de arte

Pedido do Luan: pegar o modelo de pombo do Polyfork e mudar os
gráficos "mais nesse modelo de detalhe" (low-poly facetado, flat
shading, cor chapada por vértice, detalhe modelado em geometria).

- **Modelo**: "Pigeon" do Polyfork (polyfork.dev/asset/pigeon-5c52d0),
  GLB baixado e hospedado no próprio espaço (sem hotlink, sem o .mjs).
  Inspeção: 1 mesh skinned de 2.328 triângulos, 0,15×0,29×0,30 m,
  vertex colors, material único, 19 ossos nomeados (Head/Neck/Tail/
  TailTip/LeftWing/RightWing/+Tip/UpLeg/Leg/Foot/Toe), clips
  Walk/Idle/Run. É um pombo pousado de asas fechadas — a asa dele não
  voa (range ±24°). **Licença CC BY 4.0** (opção do Polyfork pros
  mesh files free; ver `LICENSES.md`), crédito no menu e na pausa:
  "Pigeon by Polyfork (https://polyfork.dev/asset/pigeon-5c52d0),
  CC BY 4.0, modificado". GLB otimizado por
  `tools/optimize-pigeon.py` (869→313 KB: fora o Run, keyframes
  amostrados, cores/pesos em ubyte, sem normais) e publicado com hash
  no nome (`pigeon.<hash>.glb`), carregado com o GLTFLoader do bundle
  local do Three.
- **Híbrido** (`birds/polyforkBird.ts`): corpo/cabeça/pescoço/rabo/
  pernas do Polyfork + asas em camadas da build 8 enxertadas nos
  ombros, com crossfade pelo fold — pousado aparece a asa modelada do
  GLB no flanco (com as faixas escuras) e a enxertada encolhe; voando
  a do GLB recolhe pela escala do osso e a enxertada abre batendo.
  Walk sincronizado à fase do passo, Idle no pouso parado; gestos
  idle/sono/flare/decolagem/susto/caminhada/nado adaptados aos ossos
  (cabeça/pescoço/rabo/pernas) por cima do clip. Olhos legíveis e
  pálpebras próprias (fecha dormindo). Corvo/gaivota = mesmo corpo
  com vertex colors remapeadas por paleta (classificação por osso +
  cor original), bico sobreposto e proporções (corvo robusto,
  gaivota maior/alongada). Bots usam o mesmo híbrido via
  SkeletonUtils.clone. **Fallback**: se o GLB falhar, fica o modelo
  procedural da build 8. Escala: pombo ~0,39 m de corpo, envergadura
  voando a da build 6.
- **Direção de arte no nível do modelo**: paleta única dessaturada
  (terracota/mostarda/verde-azulado/azul-acinzentado) em props, carros,
  pedestres, comidas, chão e fachadas; detalhe modelado instanciado —
  varandas com guarda-corpo, caixas de ar-condicionado e toldos de
  loja nos prédios (anel detalhado), copa de árvore em 4 camadas,
  palmeira com 2ª camada de folhas e cocos, guarda-sol segmentado,
  barraca com balcão/caixotes/toldo, poste com braço, guarda-corpo do
  píer com trilhos/montantes + estacas, banco em réguas com braços,
  caixa d'água com tampa. Carros com retrovisor/calota/grade/placa/
  para-choque/rack, pedestres com tênis/mãos/boné/bolsa, comidas
  reconhecíveis (pizza com manjericão, peixe com barbatana/listras,
  pipoca no baldinho listrado, resto vira coco com canudo) — tudo em
  peças fundidas/instanciadas, draw calls sob controle (183 medidos
  no Centro, faixa da build 8). Chão da grid v2 legível como antes,
  só com as cores da paleta nova. Nada de HD/PBR nem asset extra do
  catálogo — o resto foi modelado por código no mesmo estilo.
- **Preservado**: cidade grid v2, controles, câmera orbital e
  animações da build 8. Etiqueta `build 9`. Testes 81/81 (4 novos de
  recolor por espécie). Probe: pombo voando e pousado na Orla
  (asa dobrada com faixas, pescoço iridescente, pés vermelhos),
  gaivota branca de pontas pretas no Centro, pausa com crédito e
  "modelo polyfork (ready)".

### Build 10 (23/12, noite): pássaros próprios fofos, sem modelo externo

Pedido do Luan: as asas híbridas da build 9 (nossas enxertadas no
corpo Polyfork) "não dá certo"; corvo/gaivota derivados mereciam
refatoração; low-poly mais fofo; só opções grátis. Decisão: refatorar
os nossos. Não há agente/ferramenta dedicada de animação 3D — o
animador é o sistema de poses/clips por código.

- **Remoção do Polyfork**: GLB, `GLTFLoader`, crédito CC BY, arquivos
  em `assets-src/` e `tools/optimize-pigeon.py` removidos;
  `LICENSES.md` registra que não há asset externo. O build não
  publica mais `pigeon.<hash>.glb` (e limpa o antigo do espaço).
- **Modelos novos** (`birds/birdModel.ts` + perfis em
  `birds/species.ts:BIRD_PROFILES`): silhueta fofa deliberada — corpo
  gordinho em gota, peito cheio, cabeça grande, olho grande com
  brilho, bico curto, pescoço curto, rabo curto, perninhas com
  pezinhos. Flat shading, cores chapadas da paleta da build 9,
  detalhe modelado (coberturas em escamas, narinas, cera, mancha do
  bico, faixas da asa). **Asa integrada**: uma só malha em camadas
  (coberturas + secundárias + primárias em leque) com ombro embutido
  no flanco e cobertura que esconde a junta; abre pra voo e dobra
  sobre as costas pousado/nadando com fold em dois tempos
  (ombro varre, cotovelo cruza as primárias sobre o rabo), sem troca
  de malha nem enxerto.
- **Três corpos próprios, não recolor**: pombo o mais gordinho
  (cinza, pescoço iridescente verde/roxo, faixas escuras na asa,
  pés vermelhos, olho laranja, rabo em leque); corvo maior/robusto
  (preto-azulado com brilho roxo, bico grosso e curvo, penas da
  garganta, rabo em cunha); gaivota mais esguia (branca/cinza,
  pontas de asa pretas com espelho branco, bico amarelo com mancha
  vermelha, pés rosas palmados, asas longas e estreitas, rabo
  quadrado). Envergadura voando: pombo ~0,91 m, corvo ~1,17 m,
  gaivota ~1,57 m (escala da build 6). Bots usam os mesmos modelos
  (voando longe sem projetar sombra, pra segurar draw calls).
- **Animação** (clips por código, reaproveitando poses/idle):
  batida com descida mais forte que a subida e ponta atrasada,
  corpo sobe/desce no ciclo, planeio em V com correções alternadas,
  flare, decolagem com antecipação (agacha, cabeça abaixa/avança,
  pulo, rajada), susto pré-prédio, caminhada com vai-e-vem de
  cabeça (mais forte no pombo) e passo alternado com pé que dobra,
  nado da gaivota, idle completo (olhar, coçar barriga/costas/
  embaixo da asa levantando-a, ciscar, pulinhos, sacudir, abanar),
  sono após 2 min com Zzz, **piscar ocasional** novo, respiração
  sutil, squash & stretch com overshoot ao pousar e crossfade de
  pose em todos os campos (sem pop chão↔ar nem asa dobrada↔voo).
  Ícones do menu redesenhados na silhueta fofa de perfil.
- **Preservado**: cidade grid v2, controles, câmera orbital,
  direção de arte da build 9 e gameplay. Etiqueta `build 10`.
  Testes 84/84 (7 novos de perfis/escala/marcações/piscar/overshoot;
  os 4 de recolor do Polyfork saíram com o modelo). Conferência
  visual dos três pássaros pousados/voando/nadando em 4 ângulos
  (harness temporário, removido depois) e probe na Orla voando:
  152–169 draw calls conforme os chunks ativos (faixa da build 9).
  Sensação fina da animação e FPS seguem pra julgar no aparelho.

### Builds 11–13 (24/12): aves geradas

Fila pedida pelo Luan: integrar o pombo gerado → gerar as outras
aves → integrar elas → gerar todas as estruturas no mesmo tema.
Build 11 integrou o pombo do Hunyuan3D (referência própria,
só-forma 10.000 tri, simplificado p/ 2.500, segmentado do próprio
modelo); build 12 corrigiu a segmentação (saias/tampas, zero
arestas de borda, cabeça endireitada, pouso em telhado); build 13
gerou e integrou corvo e gaivota pelo mesmo pipeline, removendo o
modelo procedural das três espécies. Detalhes em `FILA-MODELOS.md`
e no README. Veredito do Luan no aparelho sobre a build 13 ainda
pendente na build 14 — aves/animações/pouso não foram tocados.

### Build 14 (24/12): estruturas geradas (lote 1 + guarda-sol)

Regra do Luan aplicada: Hunyuan travou na cota ZeroGPU, integra o
que já tem. Gerados e integrados: barraca, palmeira, carro,
pedestre (lote 1) e guarda-sol (lote 2). Árvore/banco/poste e
lote 3 (prédio/píer/comidas) não gerados — seguem procedurais,
referências prontas aguardando cota (só grátis).

- **Pipeline** (`tools/prop-model/`): GLB só-forma 10.000 tri →
  QEM próprio (peso área^0,5, ponto ótimo preso ao segmento, sem
  link condition — o simplificador das aves colapsava a copa da
  guarda-sol e fechava o interior da barraca) → barraca 994,
  palmeira 700, guarda-sol 800, carro 1.200, pedestre 1.200 tri,
  zero arestas de borda. Barraca simplifica por componente
  (corpo + 4 banquinhos). Pintura por face em classes de cor das
  referências (toldo listrado verde-azulado/branco + madeira +
  cocos; tronco marrom segmentado/folhas verdes/cocos; hatch
  vermelho vidros escuros; camiseta verde com emblema losango/
  círculo, bermuda azul, chinelos; copa coral/branco + cadeira
  listrada + areia). Dados embutidos em
  `src/world/propModelData.ts`, runtime/cache em `propModels.ts`.
- **Variantes por repintura de classe**: listra da barraca (hash
  da célula, seed é sempre 0 na fileira) e do guarda-sol (seed),
  cor do carro, combo fechado do pedestre (camiseta/bermuda/pele/
  cabelo/chinelo; emblema só na verde). Palmeira com tint sutil.
- **Carro**: rodas segmentadas por região cilíndrica, exportadas
  à parte e instanciadas numa malha só p/ todos os carros,
  girando pela distância percorrida; furos fechados com tampa
  escura (caixa de roda). Escala 4,30 m, teto 1,55 m — freio,
  pouso no teto, tráfego e zebra inalterados.
- **Pedestre**: 1,73 m, estático animado por código (balanço
  lateral + quique + inclinação sincronizados ao passo; susto
  exagera, cocô pula com squash). Segmentar braços/pernas
  custaria +88 draw calls no pool de 22 — não valeu. Rotas
  S/P/A/I/E, travessia só na zebra, susto e cocô inalterados.
- **Colisão casada** (`props.ts`): barraca mantém a caixa (visual
  dentro dela); palmeira com duas caixas de tronco seguindo a
  curva + copa pousável a 7,65 m; guarda-sol com copa em dois
  degraus (borda 2,15 m, topo 3,11 m — pouso não flutua), haste
  inclinada e cadeira sólida, offsets girados pelo seed junto
  com o visual. Grid v2 e placement intactos.
- **Draw calls**: cada prop gerado substitui 4 meshes instanciadas
  procedurais por 1 (barraca/guarda-sol: até 4 variantes por
  chunk no pior caso, igual ao antes); rodas dos carros +1 no
  total. Faixa da build 13 (~140–195) não sobe; no Centro
  (palmeira no canteiro) cai ~3 por chunk detalhado.
- **Verificação**: preview pintado frente/lado/3-4/cima das cinco
  estruturas (`referencias/estruturas-integradas-preview.png`),
  testes 102/102 (novos: orçamento/escala/zero-borda/classes/
  colisão casada; guarda-sol e palmeira sólidos), probe na Orla
  e no Centro sem erros de console, etiqueta `build 14 · hash`
  no menu/pausa/debug, bundle com hash na URL. Sensação fina
  (balanço do pedestre, giro da roda, pouso na copa) é no
  aparelho, junto com o veredito pendente da build 13.

### Build 15 (24/12): correção das aves pelo teste no aparelho

Feedback do Luan na build 14: "o pombo ainda tem uns problemas,
tem penas pulando pra fora, os olhos estão fora do corpo. O
pescoço do passaro tá torto. O vôo ele flicka muito, ele não voa
liso. Um passaro de verdade altera entre bater de asas e planeio
no voo" + "A animação de susto ao bater de frente com prédio
sumiu?" + "E se não tem susto, ele só bate?". Diagnóstico com
renders das poses reais do jogo (frente/3-4 dois lados/lado/cima/
costas, pousado e voando, folha de poses; preview em
`referencias/aves-build15-preview.png`):

- **Penas espetando**: o plano da asa em voo estava VERTICAL
  (normal ao longo da coluna, apontando pra frente) — de cima a
  asa era um palito, de lado uma barbatana. Normal agora é dorsal
  (asa deitada). Saias de sobreposição das juntas (gola do
  pescoço, raiz da asa) recolhidas pra dentro do corpo ao montar
  a geometria, dobra mais colada no flanco com segmentos
  encolhendo, gola iridescente suavizada (o zigzag por face
  lia como pena espetada), rabo/pernas recolhidos no voo.
- **Olhos fora do corpo**: esferas inteiras pra fora da silhueta.
  Centros recuados pra dentro da malha, raio menor, olho da
  crista um pouco mais pra fora pra não enterrar de frente.
  Simétricos/mesma altura, seguindo a cabeça em todas as poses.
- **Pescoço torto**: endireitamento medido na malha (bico a
  -36°/-39°/-51° do eixo; yaw+recentro deixam a ponta do bico a
  <3 cm do eixo — teste automatizado), roll de compensação por
  espécie e cabeça de voo menos caída (-0,34 -> -0,16).
- **Flicker**: (1) frequência da batida acoplada à amplitude e
  planeio com oscilação residual de ±8°; (2) correção de planeio
  aplicada dobrada; (3) bank/squash/peck/legStep crus na pose;
  (4) render sem interpolação entre passos fixos de 60 Hz
  (judder em tela 90/120 Hz) e lookAt da câmera direto no
  pássaro; (5) shake de câmera aleatório por frame; (6) near/far
  0,1/2400 destruindo o z-buffer (saias sobrepostas brigando).
  Tudo corrigido: fase sempre na frequência da espécie, amplitude
  por envelope, todos os campos suavizados, interpolação com
  alpha do loop, alvo de câmera suavizado, shake senoidal,
  near/far 0,3/1400. Teste de suavidade: salto de ângulo da asa
  limitado a 30/60/120 fps, planeio assenta no V sem tremida.
- **Ciclo bater/planar** (`stepFlapGlide`, envelope contínuo):
  segurar Espaço em cruzeiro alterna rajadas (pombo 4–7 batidas
  a 5,4 Hz, corvo 3–5 a 3,9 Hz, gaivota 2–4 a 3,3 Hz) com planeio
  de asas em V (gaivota plana mais); subir = batida contínua,
  soltar/mergulhar = planeio, stall resgata, decolagem/flare/
  susto/bonk forçam rajada. Envelope alimenta sustentação/
  empurrão (rajada compensa, bounding sobe-e-desce), pose, som
  (uma batida por ciclo de asa) e energia (gasta/recupera
  proporcional). Bots no mesmo ciclo, com bounding no bando.
  Pombo/corvo/gaivota unificados num código só de modelo
  (`generatedModel.ts`; `pigeonModel.ts` virou só config).
- **Susto**: existia, mas limiar estrito (11,5 m/s, alinhamento
  0,62, 0,45 s) e envelope decaindo desde o 1º frame — a
  suavização comia a pose. Agora 9,5 m/s, alinhamento 0,5,
  reação a ~0,55 s da parede, 0,62 s com ataque/segura/decai,
  recuo mais forte. Teste ponta a ponta em cruzeiro (16 m/s de
  frente): dispara, freia, recua sem encostar, pico de pose >0,8.
- **Bonk**: batendo mesmo assim (pousando, raso, sem susto) o
  pássaro reage proporcional ao impacto — cabeça recua, corpo
  amassa, penas, shake, velocidade cai 32–74%, recuo pra longe
  da parede (normal da colisão), breve perda de controle e
  recuperação batendo asa. Sem dano/morte/teleporte; raspão
  <6 m/s só freia. Testes de impacto/recuperação/continuidade.
- **Verificação**: renders antes/depois das 3 aves (pousado,
  planeio, asa cima/baixo, flare, andando, coçar, olhar,
  dormindo, nadando, decolagem, susto, bonk), testes 116/116
  (14 novos em `tests/flapglide.test.ts`), etiqueta
  `build 15 · hash` menu/pausa/debug, bundle com hash.
  Ressalvas: olho esquerdo ainda lê um pouco menor de frente
  (crista da malha gerada), asa dobrada do corvo ainda tem
  primárias marcadas no flanco, e a sensação fina do ciclo/
  flicker é no aparelho dele.

## Build 16 — botão manda na asa, modelos reconstruídos (2026-12-24)

Veredito do Luan sobre a 15: "O ajuste de modelos não ficou bom, está bem
porco." + regra nova de voo. Mudanças:

- **Botão manda na asa**: segurar Espaço/toque bate SEMPRE e continuamente
  (sustentação/empurrão correspondentes), em qualquer atitude, sem o ciclo
  interromper pra planar. Soltar plana na hora; apertar no meio do planeio
  retoma já. Sem energia ele continua batendo, com força reduzida (~45%).
- **Ciclo automático é só animação**: sem apertar, bater/planar alterna só
  como vida visual — física plana sempre, sem roubar controle. Bots vivem
  nesse ciclo visual. Física, energia e som distinguem envelope físico
  (botão/forçado) de visual (ciclo).
- **Modelos reconstruídos do GLB original** (pipeline refeito em
  `tools/bird-model/build_birds.py`, unificado pras 3 aves): a malha crua do
  Hunyuan já era fofa; o pipeline antigo destruía (2.500 tri, pintura por
  face com jitter, saias grandes, flat shading, olhos-esfera). Agora:
  simplificação QEM ~6.000 tri com importância por região (cabeça/corpo
  densos, rabo leve), suavização Taubin, asa+perna espelhadas (referência
  3/4 é assimétrica), pintura por vértice em gradiente suave, tampas por
  ear clipping (sem leque radial), asa sem tampa (raiz/cotovelo internos),
  adjacência por proximidade pra sobreposição do lado espelhado, olhos em
  calota achatada embutida, normais suaves. Total renderizado ~6.800–8.400
  tri/ave com sobreposições.
- Verificação: renders frente/3-4/lado/cima/costas pousado+planeio e folha
  de poses (flare, decolagem, susto, bonk, andar, coçar, dormir, nadar) em
  `referencias/aves-build16-*.png`; testes novos do botão (segurar vários
  segundos sem planeio, soltar plana, apertar retoma, sem energia bate);
  suíte 119/119.
- Ressalvas: pés da gaivota ainda leem como placas rosas de trás no
  planeio; rabo do corvo segue bem emplumado (traço da malha gerada).

## Build 17 — menu de debug: modelos e animações (2026-12-24)

Pedido do Luan: "Consegue gerar um menu de debug que dê pra gente ver cada
modelo usado e suas animações?" Tela de inspeção acessível pelo botão
"Debug · modelos" do menu, pelo botão na pausa e pela tecla F2 (no voo,
pausa primeiro; Esc/F2 volta pra tela de origem sem quebrar a partida).
Atalho de URL: `?debug&model=carro&anim=rodas&view=lado`.

- **Catálogo único** (`src/debug/catalog.ts`): os 24 modelos em uso —
  pombo, corvo, gaivota; barraca, palmeira, guarda-sol, carro e pedestre
  gerados; árvore, arbusto, banco, poste, lixeira, guarda-corpo,
  prédio/fachada e píer procedurais; as 6 comidas; nuvem e cocô
  (gota + splash). Nada de cópia paralela: o palco monta cada modelo com
  as MESMAS fábricas do jogo (`createBirdModel`, `propMesh`,
  `createCarModel`, `createPedestrianModel`, `createFoodModel`,
  `createPoopDropMesh/SplashMesh` e os construtores procedurais de
  `src/world/proceduralModels.ts`, extraídos do chunkBuilder com as
  mesmas geometrias/materiais/dimensões do instancing).
- **Animações reais em loop**: aves dirigidas pelas máquinas de estado
  do jogo (`src/debug/birdAnimations.ts` sobre `playerPose`,
  `stepFlapGlide`, decolagem/susto/bonk, `stepIdle`, sono com Zzz,
  piscar, caminhada, nado da gaivota com ondinhas, flare/pouso, queda/
  resgate, asa dobrada e os gestos idle um a um); carro com as 4 rodas
  segmentadas girando na conta do tráfego; pedestre andando/assustado/
  cocô/parado pela pose pura `pedestrianWalkPose`; comida flutuando/
  girando pela `foodAnimTransform`; nuvem à deriva; cocô caindo e
  esparramando. Props estáticos mostram pose + variantes.
- **Palco**: fundo neutro, grade de 1 m, disco de chão, seta da frente
  (+z), sombra, água no nado, esteira (grade desliza) em caminhada/
  rodas/andar. Câmera orbital arrastar/pinça/roda, vistas frente/lado/
  costas/cima/3/4, girar automático. Play/pause, reiniciar, frame a
  frame pausado, velocidades 0,25×/0,5×/1×/2×, relógio do loop.
- **Info e partes**: origem (Hunyuan/procedural), triângulos medidos na
  malha montada, dimensões em metros, envergadura/batida das aves,
  variante atual e lista de partes segmentadas com destaque ao passar
  o mouse ou tocar (fixa com clique/toque). Nos props de malha única,
  as "partes" são as classes de cor da paleta, destacadas com geometria
  real das faces da classe. Variantes trocáveis na tela: espécie,
  listras da barraca/guarda-sol, tom da palmeira, cor do carro, roupa
  do pedestre, folhagem, banco, direção do poste, prédio (comércio/
  residencial, telhado, andares) e píer.
- **Layout (ajuste do Luan)**: visão do modelo livre, nenhum controle
  por cima do palco. Desktop: todos os controles (lista buscável de
  modelos, câmera, reprodução, info, animações, variantes, partes) no
  painel à direita. Mobile: palco em cima e todos os controles abaixo,
  roláveis; `touch-action` separa girar a câmera (palco) de rolar o
  painel.
  Um modelo por vez, cena própria renderizada por viewport/scissor na
  área do palco — o voo não anda nem perde estado atrás.
- **Testes**: `tests/debugViewer.test.ts` (catálogo completo, fonte de
  cada modelo existe, toda animação de ave simula 3 loops com pose
  finita e eventos certos, ciclo automático alterna e botão bate
  sempre); suíte 125/125. Probe no navegador abrindo o debug e
  trocando modelo/animação/vista sem erro de console.
- Ressalvas: a nuvem aparece em escala de palco (no jogo é ~10× maior,
  dito no painel); o prédio é um lote representativo 4×3 (no jogo a
  pegada varia); destacar parte de prop gerado é por classe de cor,
  não por peça física; gestos idle no palco são forçados um a um (no
  jogo o sorteio decide).

## Build 19 — espinhos (nossa limpeza, sem o Freebuff)

Comparação justa pedida pelo Luan: etapa 1 (espinhos) a partir da
build 17, sem nenhum patch da branch do Freebuff. Skinning é a
etapa seguinte e NÃO entrou aqui.

- **Diagnóstico medido**: os GLBs originais já nascem espetados nas
  partes finas (franja de pena é geometria: corvo 25% das arestas
  com diedro >60°); a redução antiga amplificava. Despike/Taubin na
  malha crua não remove a franja — amassa uma pena contra a outra.
- **Aves**: remesh volumétrico SDF (`tools/meshclean/sdf.py`) derrete
  a franja e devolve painel limpo/fofo (corvo diedro >60°: 25% →
  1,2%, agulhas 0%), depois Taubin + cluster + QEM novo
  (`tools/meshclean/meshclean.py`, penalidade por agulha, sem link
  condition — com ela a ordem dos colapsos amassa a malha).
  ~6.000 tri de núcleo; renderizado com sobreposições: pombo
  7.975, corvo 7.868, gaivota 8.243. Segmentação/pivôs/pintura por
  vértice mantidos; espelho fixo wingL → wingR.
- **Props**: soldar + despike + Taubin ANTES de reduzir, mesmos
  orçamentos (barraca 996, palmeira 700, guarda-sol 800, carro
  1.076 + rodas, pedestre 1.240), zero arestas de borda, normais
  suaves com quina em runtime (sem flat shading).
- **Defeitos da lista do Luan**:
  - Olhos desalinhados: centros/dirs resolvidos pra simetria no
    mundo na pose pousada (Newton sobre o modelo real; dirs
    espelhados exatos, mais frontais). Teste apertado p/ <1 cm.
  - Asas fora de eixo: causa raiz era a asa direita espelhada voar
    com a corda de cabeça pra baixo; correção em `wingQuat`
    (qR = M·qL·M exato). Centroides simétricos a milímetros.
  - Patas no chão: `meshOffset` recalibrado por espécie; pés em
    −0,24 m (= −STAND_HEIGHT) na pose pousada.
  - Telhado: colisão punha a superfície em h+0,5 mas a laje visual
    termina em h+0,055 (flutuava 0,45 m) e o parapeito (h+0,425)
    não existia pra física. Agora laje e 4 caixas de parapeito
    casam com o desenho: pousa na laje, pousa em cima do
    parapeito, andando na laje o parapeito barra. Testes novos.
- **Pendente (skin, próxima etapa)**: partes rígidas com pivô abrem
  vão no pescoço/raiz da asa ao animar ("arranca a cabeça") — só
  malha única com ossos e peso por vértice resolve. A franja
  residual na dobra da asa fechada é da mesma família.
- Testes 126/126 verdes.

## Build 20 — skinning (etapa 2, NÃO publicada)

Cópia `~/workspace/voo-livre-skin`, a partir da build 19
(espinhos). Publicação espera o veredito do Luan na comparação
build 19 nossa × build 18 Freebuff. Sem merge, sem GitHub.

- **Malha única contínua** (`SkinnedMesh`) com 9 ossos nos
  mesmos pivôs das partes rígidas (corpo raiz; cabeça, rabo,
  pernas, ombros; pontas filhas dos ombros). Todas as animações
  atuais intactas — só o desenho mudou: 1 draw call de corpo por
  ave (+ olhos), contra 9 antes. Bots compartilham a geometria,
  ossos próprios por instância.
- **Pesos por vértice**: distância geodésica (Dijkstra) até a
  região exclusiva de cada parte, com teto euclidiano (asa é
  casca separada sobre o flanco — só grafo não misturava a
  raiz), gaussiana sigma 0,12 + difusão laplaciana (16 iterações)
  pra não virar de osso numa aresta só. Top-4 por vértice.
- **Pescoço seção circular** (pedido do Luan 2026-12-24: "pescoço
  partido na frente, como um ovo, em vez de corte reto em seção
  circular"): causa era o `tuckSkirt` recolhendo a parte baixa
  da cabeça pra dentro do eixo (desenhava a fenda oval) somado à
  gola iridescente pintada só na frente. Correção: tuck da
  cabeça removido e transição de peso cabeça/corpo forçada a
  seguir o plano do pescoço (normal = eixo da coluna), banda
  ±0,16 com entrada/saída suaves. A gola de cor continua (é a
  iridescência do pombo), mas sem partição geométrica.
- Menu de debug: ave aparece como "Corpo (skin única, 9 ossos)"
  + olhos; animações do palco inalteradas.
- Verificação: testes 130/130 (4 novos de skinning: soma dos
  pesos, banda de blend pescoço/asa, continuidade entre vizinhos,
  seção circular no plano); folha de poses por software
  (render.ts agora aplica skinning na CPU) nas 10 poses × 3
  espécies e close frente/3-4 do pescoço — pele contínua, sem
  vão, cabeça virando/avançando sem arrancar.
- Ressalvas: probe WebGL/console e FPS real só no aparelho após
  publicar; normal de vértice não é reorientada por osso no
  render por software (no jogo o shader faz); franja residual na
  dobra da asa pode persistir em ângulos extremos.


## Plano de Arquitetura, Performance e Remoção de GLBs (2027-01-01)

Diagnóstico atual: o projeto usa **composição** (50 classes independentes, zero
`extends`), o que é saudável, mas `src/main.ts` (`2.400+` linhas) virou um
God File acoplando render, física, áudio, missões, carona e UI — e alguns
sistemas ainda dependem de `(collision as any)` e `cellAt(): string`.

### Fase 1 — Contratos tipados e invariantes (`41.zip`, **em andamento / feito**)
- Criada a interface `WorldQuery` (`src/world/worldQuery.ts`) com `cellSize`,
  `cellAt(): CellChar`, `terrainAt()` e `surfaceAt()`.
- `Collision` implementa `WorldQuery`; removidos os casts `as any` em
  `streetProps.ts`, `thermals.ts` e `deliveryMission.ts`.
- Adicionado `tests/invariants.test.ts` garantindo: nenhuma entrega no mar
  (`'M'`), nenhuma térmica sobre `'M'` ou `'C'`, nenhum prop de rua sobre
  areia (`'A'`) ou mar (`'M'`).

### Fase 2 — Barramento de eventos + ciclo de vida único
- Criar `src/core/eventBus.ts` com eventos tipados (`delivery:completed`,
  `race:finished`, `car:landed`, `collectible:picked`, `thermal:entered`).
- Padronizar interface `GameSystem` (`update(dt, ctx)`, `reset()`, `dispose()`).
- Tirar chamadas diretas a `sound`, `hud.toast`, `grantAchievement` e
  `reportFreeMission` de dentro dos `if` do loop principal.

### Fase 3 — Fatiar o `src/main.ts` (em andamento)
- Já extraídos `SessionState`, `CarRideController`, `MissionCoordinator` e
  `FixedTimestep`, além dos contratos e controladores de sessão, ações, input,
  frame do mundo/renderização, progressão, história, preferências gráficas,
  atalhos de inicialização, ciclo de vida do menu/save, probe, debug, mapa,
  pausa, painel de controles e aplicação de qualidade/distância/tráfego.
- Os módulos de runtime recebem contratos de
  `src/gameplay/gameRuntimeContext.ts`; nenhum deles importa `src/main.ts`.
- A atualização de mundo e missões está em `gameWorldFrame.ts`, separada do
  renderer, e o input está em `gameInput.ts`. `main.ts` preserva a composição e
  a ordem das fases do frame.
- `tests/architecture.test.ts` verifica as fronteiras entre composição,
  simulação, atualização do mundo e renderização; os testes de comportamento
  devem ler o arquivo dono da implementação, sem concatenar fontes.
- **Pendente:** `src/main.ts` está com 768 linhas, acima da meta de ~500–700.
  Extrair responsabilidades de inicialização e serviços restantes sem apenas
  deslocar a fábrica do contexto, depois atualizar as verificações de fonte que
  ainda presumem que a implementação mora em `main.ts`.

### Fase 4 — Fonte única de verdade e chunks
- Alinhar `streetProps` e `thermals` ao ciclo de vida por chunk (`chunkKey`)
  do `ChunkStreamer` (criação e `dispose()` automáticos).
- Compartilhar `OBB` (*Oriented Bounding Box*) entre visual, empurrão e carona
  nos veículos (e evoluir a carona para nó filho / *reference frame* do carro).

### Fase 5 — Performance web e remoção dos GLBs restantes
- **Code splitting real** em `tools/build.ts` + `index.template.html`
  (`type="module"`, `splitting: true`) para tirar o `ModelViewer` (`1.183`
  linhas) do bundle inicial.
- **Web Worker** para geração procedural da `orla` (`generator.ts`), eliminando
  engasgos (INP) ao criar mapas aleatórios.
- **Refazer os assets restantes em código procedural para remover os GLBs:**
  - Já possuem versão procedural (candidatos a remover do preload e apagar):
    `pedestre.glb` (`633 KB`), `galinha.glb` (`279 KB`), `carro.glb` (`63 KB`),
    e os 6 prédios cheios de distrito (`casa`, `sobrado`, `loja`, `mercado`,
    `galpao`, `fabrica`, `~411 KB` somados).
  - Ainda usados no jogo / História (refazer proceduralmente quando chegar
    nessa fase): `correio.glb` (`113 KB`), `predio.glb` + `predio-lod.glb`
    (`120 KB`), `farol.glb` (`59 KB`), `barraca.glb` (`58 KB`), `carta.glb`
    (`33 KB`), árvores, palmeiras, postes, bancos, guarda-sol, píer, nuvem e
    comidas.
- Adicionar verificação de orçamento máximo de bundle no `bun run build`.
