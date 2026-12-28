# Avaliação dos modelos 3D contra as skills web/3D (build 60)

Pedido do Luan (2026-12-28): "avaliasse nossos 3d com as skills e ver
como elas melhoram cada um". Avaliação apenas — **nenhum modelo foi
alterado nesta etapa**. Skills lidas: `threejs-fundamentals`,
`threejs-loaders`, `threejs-animation`, `threejs-lighting`,
`threejs-materials`, `threejs-geometry`, `threejs-textures`,
`threejs-shaders`, `threejs-postprocessing`, `threejs-interaction`,
`performance` e `game-feel` (instaladas em `~/workspace/custom-skills/`).

Contexto que atravessa tudo: as skills miram **three r188**; o jogo
roda **three 0.170.0** empacotado do npm (`tools/three-entry.js`, só
core + GLTFLoader + SkeletonUtils). Recomendação que depende de API
nova está marcada com a versão. Medições dos GLBs foram feitas
parseando os arquivos de `assets/` (37 arquivos, 2,42 MB no total,
41.871 triângulos somando o catálogo inteiro).

## O que já está no padrão das skills (não mexer)

- **Renderer** (`threejs-fundamentals`): `antialias`, `SRGBColorSpace`,
  `ACESFilmicToneMapping` com exposição 1,12, pixelRatio com teto
  (1,5) e qualidade adaptativa por FPS (`src/core/quality.ts`:
  sombra 2048→1024→512→off, pixelRatio e nuvens degradam em ordem).
- **Iluminação** (`threejs-lighting`): hemisférica + sol direcional
  com sombra PCFSoft e câmera de sombra apertada (280 m, bias e
  normalBias calibrados contra acne) + fill fria sem sombra. Céu em
  shader com gradiente e brilho do sol, incluindo os chunks
  `tonemapping_fragment`/`colorspace_fragment` que a skill de
  shaders exige.
- **Instancing** (`threejs-geometry`): prop estático é 1
  `InstancedMesh` por asset por chunk, com variante de cor por
  instância via `onBeforeCompile` (atributo `aVariant` deslocando o
  UV no atlas-paleta) — é exatamente o padrão "estender material
  built-in" da skill de shaders. Rodas e setas de todos os carros
  numa InstancedMesh só; silhueta distante idem; nuvens idem.
- **LOD**: quase todo asset do mundo tem par `-lod` (anel externo do
  chunk), e a silhueta cinza cobre além do raio de streaming.
- **Materiais/texturas** (`threejs-materials`, `threejs-textures`):
  1 material por GLB, atlas-paleta 256² (<1 KB por arquivo) com UV
  em ponto de célula e AO assado em `COLOR_0`; mip desligado de
  propósito nesses atlas (mip misturava células vizinhas e sujava
  borda de face — decisão documentada e correta). Textura pintada
  contínua (pedestre, galinha, dragão) mantém mip, como a skill
  manda. `KHR_mesh_quantization` em todos os GLBs (posição Int16,
  normal Int8).
- **Animação** (`threejs-animation`, `threejs-loaders`): pedestre usa
  `AnimationMixer` com crossfade e cadência casada com a velocidade
  da rua (sem patinar); clone de skinned via `SkeletonUtils.clone`
  (a skill alerta que `Object3D.clone` compartilha o esqueleto);
  `frustumCulled = false` nos skinned (a skill alerta que a esfera
  envolvente do bind pose corta asa batendo na borda da tela).
  Aves/galinha/dragão animam por pose procedural nos ossos, sem
  clips — flexível (bate asa conforme física) e barato.
- **Sem pós-processamento**: nenhum composer; vinheta é CSS. Pra
  celular, é a escolha certa (`threejs-postprocessing` recomenda
  esgotar o renderer built-in antes de composer).

## Achados transversais (valem pra vários assets)

1. **`doubleSided` em 100% dos GLBs.** Todo material é
   `doubleSided: true`, inclusive sólidos fechados (prédio, carro,
   banco, poste, comidas). A skill de materiais trata lado duplo
   como custo de fragmento (desenha costas) e de sombra. Fechar o
   lado de quem é sólido corta fill rate onde a tela está cheia de
   prédio — ganho real em celular fraco, esforço baixo (flag no
   pipeline de geração + folha de conferência). Manter duplo em
   asa, folha de palmeira/árvore, guarda-sol, barraca (lona).
2. **MeshStandardMaterial em tudo.** Props de paleta usam PBR
   (roughness 0,62, metalness 0) — visualmente é quase um Lambert
   com specular fraco, mas o fragmento PBR é o mais caro do three.
   O chão já é `MeshLambertMaterial`. Trocar os instanciados de
   prop/prédio pra Lambert (ou Phong shininess 0) é o maior corte
   de custo por pixel disponível sem tocar em modelo; exige folha
   antes/depois pra paridade de cor (luz/ACES mudam o resultado).
   Aves, pedestre e carro ficam Standard (são os heróis da tela).
3. **Texturas grandes são só três** — e são as únicas com peso de
   GPU: pedestre 2048×1536 (463 KB PNG, ~16,8 MB de GPU com mips),
   dragão e galinha 3072×1024 (250/186 KB, ~16,8 MB cada). A skill
   de texturas/loaders recomenda KTX2 (ASTC/ETC2): ~4–6× menos
   memória de GPU e upload mais rápido, ao custo de plugar o
   `KTX2Loader` + transcoder no bundle. Alternativa sem loader
   novo: pedestre em tiles de 256² em vez de 512² (ele ocupa
   poucos px na tela) corta 4× a GPU dele; dragão/galinha são
   personagem jogável visto de perto — manter resolução, comprimir
   formato.
4. **Sem compressão de geometria além de quantização.** Draco ou
   meshopt (`threejs-loaders`) cortariam boa parte dos ~1,2 MB de
   geometria do catálogo, mas adicionam decoder WASM ao bundle e
   tempo de decode no boot. Hoje o preload inteiro é 2,42 MB em
   paralelo — ganho pequeno perto do custo; prioridade baixa.
   Meshopt é o caminho se um dia o catálogo crescer.
5. **Loader manual, sem LoadingManager.** `glbAssets.ts` faz
   fetch+parse dos 37 GLBs em paralelo no boot, com fallback
   placeholder por asset (bom). A skill sugere LoadingManager pra
   progresso/cancelamento e `setPriority`; aqui o boot já espera
   `assetsReady` antes de voar. Ganho: barra de progresso real no
   primeiro acesso. Esforço baixo, valor médio.
6. **Sem environment/IBL.** Nenhum `scene.environment`. A skill de
   iluminação/materiais recomenda IBL pra PBR respirar; aqui quem
   ganharia é o carro (roughness 0,52, pintura sem reflexo) e as
   aves de perto. `RoomEnvironment` + PMREM é barato de gerar uma
   vez, mas adiciona amostragem de env em todo Standard — se os
   props virarem Lambert (item 2), o custo fica só nos heróis.
   Testar com folha; risco é lavar a paleta fofa atual.
7. **Sombra projeta de tudo.** Todo mesh de GLB nasce
   `castShadow = true` (com exceções por anel em alguns props).
   Comida, lixeira, arbusto e banco no anel externo projetando
   sombra de 27 cm/texel é custo de shadow pass sem leitura visual.
   A skill de iluminação recomenda sombra só onde ela lê. Esforço
   baixo (regra por asset/anel no chunkBuilder).
8. **Chão do chunk: canvas 512² por chunk.** 25 chunks ativos =
   25 texturas únicas de 512² (~1,4 MB de GPU cada com mips,
   anisotropia 4) recriadas no streaming. Anel externo poderia
   usar 256² (a névoa já come o detalhe) — metade da memória e do
   custo de pintura do canvas na montagem do chunk.
9. **Água/mar não acompanharam o mapa grande** (achado desta
   avaliação, não é do modelo): o gradiente de profundidade do
   shader de água tem a linha da praia da Orla cravada
   (`z ~ -576` em `materials.ts`) — na Cidade Grande a praia fica
   em z ≈ -3.982, então o mar nasce todo "fundo", sem o raso
   turquesa. E o plano de mar aberto além dos chunks só existe
   pra Orla (`environment.ts`), com plano-base de 4.600 m menor
   que o mapa de 9.216 m. Correção barata (uniform de shoreline
   por manifest + planos escalados pelo tamanho do mundo) e é o
   maior ganho visual por esforço da lista.
10. **Upgrade do three (0.170 → r188)** destravaria o que as
    skills assumem: `BatchedMesh` maduro (carros/prédios de
    geometrias variadas num draw só), cascata de sombra do
    `SunLight`, `Timer`, correções de cor/luz. Esforço médio
    (mudanças de iluminação entre versões pedem folha de cor
    completa; suíte de testes ajuda). Não é pré-requisito de
    nenhum item acima.

## Asset a asset

Legenda: estado medido → recomendação (skill) → ganho/esforço.
Esforço: P = horas, M = 1–2 dias, G = projeto.

### Personagens jogáveis e bots

| Asset | Medido | Avaliação |
|---|---|---|
| pombo / corvo / gaivota | 2.815–2.835 tri, 9 ossos, textura-paleta 256², 79–119 KB | Saudáveis. Pose procedural dispensa clips. Ganhos: `doubleSided` só nas asas (P, fill), env map leve pra pena ler de perto (P, visual). LODs de ~900 tri corretos pros bots. |
| pombo-lod / corvo-lod / gaivota-lod | 894–924 tri, 9 ossos | Ok. Poderiam cair pra ~500 tri sem leitura a 100 m+ (P, ganho pequeno). |
| galinha / dragão | 4.299/4.300 tri, 9/11 ossos, textura pintada 3072×1024 (186/250 KB) | Geometria ok pra herói; textura é o peso (16,8 MB GPU cada). KTX2 (M) ou atlas 2048×683 mantendo charts (P–M). `doubleSided` só asa/membrana. |
| galinha-lod / dragão-lod | 1.649/1.650 tri, textura 1536×512 | Ok; mesma compressão de textura se entrar KTX2. |
| pedestre | 2.163 tri, 19 ossos, 8 clips, textura 2048×1536 (463 KB, 12 roupas 512²) | O asset mais pesado do jogo (632 KB). Tiles 256² (P) ou KTX2 (M) cortam GPU 4×. `clip.optimize()` nos clips (P, bytes). Mixer/crossfade já no padrão. Clips Idle_TalkingPhone/Sitting_Idle/Rest Pose não são usados em jogo — tirar do GLB de runtime ou manter só no debug (P, ~dezenas de KB). |
| olhos | 244 tri | Ok, nada a fazer. |

### Mundo instanciado (chunk)

| Asset | Medido | Avaliação |
|---|---|---|
| predio (kit térreo/andar/topo) | 2.093 tri, 4 primitivas/módulos, paleta | Kit instanciado por módulo é o padrão certo. `doubleSided`→FrontSide (P) é o maior corte de fill da cena urbana. Janelas são textura-paleta; normal map de fachada seria custo sem leitura a distância de voo — não recomendo. |
| predio-lod | 514 tri | Ok. |
| carro | 2.876 tri, 2 primitivas, roughness 0,52, 13 carros clonados (rodas/setas instanciadas) | 13 draws de carroceria é pouco; instanciar a carroceria com `aVariant` (como props) cortaria ~12 draws (M, ganho pequeno). Clearcoat de pintura (`MeshPhysicalMaterial`, skill de materiais) só com env map junto (item 6). FrontSide (P). |
| barraca | 1.594 tri — prop mais pesado | Interior detalhado pouco visto de cima; LOD de 458 já cobre o anel externo. Reduzir o cheio pra ~1.000 tri (M) ou aceitar. Lona mantém doubleSided. |
| arvore / palmeira | 1.076/748 tri, LOD 309/210 | Ok pra copa low-poly. Vento por shader (`onBeforeCompile` balançando copa por instância, skill de shaders/game-feel) é o ganho de vida mais barato da cidade (M) — hoje a copa é estática. |
| banco / poste / guarda-sol / lixeira / arbusto | 60–616 tri + LODs | Ok. FrontSide nos sólidos (P). Poste poderia ganhar luz emissiva no material à noite — não há ciclo dia/noite; fora de escopo. |
| pier (deck + guarda-corpo) | 570 tri, 2 primitivas | Ok. |
| nuvem | 324 tri, instanciada com deriva, sem sombra | Ok como modelo. Mas a camada espalha as nuvens num quadrado de 2.300 m ao redor da origem (`environment.ts`) — na Cidade Grande de 9.216 m, só o centro tem nuvem; bordas ficam com céu limpo. Escalar a área pela cidade ou reciclar nuvem ao redor do jogador (P). |

### Comidas e itens pequenos

| Asset | Medido | Avaliação |
|---|---|---|
| pizza | 1.228 tri — pesada pra item de chão | Vista de perto ao ciscar/comer justifica parte; ~600 tri bastaria (P–M). |
| pipoca / comida-praia / peixe / fruta / resto | 206–600 tri | Ok. FrontSide (P). Sombra desligada nesses (item 7). |

## Priorizado (ganho ÷ esforço)

1. **Água/mar/nuvens da Cidade Grande** (item 9 + nuvem) — visual,
   P. Uniform de shoreline por manifest, mar aberto, plano-base e
   área de nuvens escalados pelo tamanho do mundo.
2. **FrontSide nos sólidos + sombra só onde lê** (itens 1 e 7) —
   performance, P. Pipeline + regra por anel, com folha.
3. **Props/prédio em Lambert** (item 2) — performance, P–M com
   folha de paridade de cor. Maior corte de fragmento disponível.
4. **Textura do pedestre menor/KTX2 nas três grandes** (item 3) —
   memória/download, P (tiles 256²) ou M (KTX2 completo).
5. **Chão do anel externo em 256²** (item 8) — memória/streaming, P.
6. **Vento nas copas por shader** — vida/game-feel, M.
7. **Env map leve pros heróis** (item 6) — visual, P–M com folha.
8. **LoadingManager com progresso** (item 5) — UX de boot, P.
9. **Carroceria instanciada / BatchedMesh** — draw calls, M.
   Só depois de medir draw calls no aparelho (hoje são dezenas,
   não centenas).
10. **Upgrade three r170→r188** (item 10) — fundação, M–G.
    Fazer quando um item acima precisar de API nova, não antes.
11. **Draco/meshopt** (item 4) — download, M. Catálogo atual não
    justifica; revisitar se os GLBs passarem de ~5 MB.

## O que as skills NÃO recomendam aqui

- Pós-processamento (bloom/SSAO): custo de fill em celular sem
  ganho pro estilo fofo chapado; vinheta CSS já resolve.
- Normal/roughness maps nos props de paleta: a leitura é cor
  chapada + AO assado; mapa extra é custo e ruído.
- WebGPU/TSL agora: o jogo é WebGL com `onBeforeCompile` e
  ShaderMaterial próprios; migrar é reescrever shader sem ganho
  pro jogador hoje.
- Raycasting/interação 3D nova (`threejs-interaction`): entrada
  já é analógico/teclado/gamepad; nada nos modelos pede picking.
