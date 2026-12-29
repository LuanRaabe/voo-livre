# Changelog

Todas as mudanças notáveis deste projeto são documentadas aqui.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e o versionamento segue [SemVer](https://semver.org/lang/pt-BR/). Cada
versão publicada corresponde a uma tag `vX.Y.Z` e a uma
[release no GitHub](https://github.com/LuanRaabe/voo-livre/releases) com o
build jogável (`dist-space/`) anexado. O número de build interno
(`BUILD_NUMBER` em `src/core/version.ts`) sobe a cada publicação que muda
comportamento; o processo está em [RELEASE.md](RELEASE.md).

## [Não publicado]

## [1.45.0] - 2026-12-29

**Build 90 — contorno de corpo e cabeça do pombo/parceiro
(minor).** Feedback do Luan na build 89: *"o contorno não está
correto, ainda falha o corpo e cabeça"*. Correção guiada pela
folha de poses de referência e provada em **silhueta chapada
lado/frente/cima antes/depois**
(`tools/assets-pipeline/preview_silhueta_pombo.py`): a linha
central do corpo desce de ~43° pra ~28° — **dorso em rampa
rasa** até a cauda, **peito vertical**, **barriga plana e
baixa** com perna curta (antes o pombo pousado parecia
decolando); a cabeça vira **redonda e baixa, fundida no
pescoço grosso** (sai o cone comprido no fim de um tubo
diagonal), com **bico curto apontando pra baixo** e **olhos
dentro da silhueta** (saltavam como caroços de frente); o
colar iridescente encurta pro alto do peito, a **cauda fica
longa em cunha** integrada ao dorso e a **dobra da asa** deita
mais rente ao flanco. Mesmo gerador pros dois (pombo cinza e
parceiro caramelo), mesmo rig de 9 ossos/pivôs e as animações
da build 89 intactas; corvo/gaivota sem mudança.

## [1.44.0] - 2026-12-29

**Build 89 — animações do pombo/parceiro pela skill
threejs-animation (minor).** O Luan perguntou se as skills do
Three.js tinham sido usadas e pediu a de **animação aplicada
explicitamente** na próxima passada. Aplicada item a item
(declarado no cabeçalho de `src/birds/poseClips.ts`): os ciclos
— **batida, planeio, pousado, caminhada e dormir** — viraram
**AnimationClips com KeyframeTracks** amostradas da mesma
matemática da build 88 (leque, torção, cabeça
segurar-impulsionar), tocados por um **AnimationMixer** por
pássaro com **crossfade entre estados** (batida↔planeio 0,3 s,
voo↔chão 0,35 s, pousado↔caminhada 0,25 s, dormir 1,2 s /
acordar 0,55 s, com histerese), **blend por peso** seguindo o
envelope bater/planar, **timeScale** pela frequência da espécie
× flapRate (flare/rajada aceleram sem trocar de clip),
**LoopOnce + clamp** segurando a pose do sono e **clips
compartilhados** entre jogador, parceiro, bots e debug. O loop
principal adotou **renderer.setAnimationLoop**, como a skill
recomenda. A pose nos frames-chave é a da build 88 — muda quem
toca, não o desenho; idle gestual, ciscada, dobra em dois tempos
e envelopes de flare/susto/bonk seguem máquinas de estado puras
por cima do mixer. Divergência declarada: a skill mira o three
r188 e o jogo usa o r170, onde `THREE.Timer` não existe no core
— o delta segue clampado no loop, mesma proteção pós-aba-oculta.
Vale pro **pombo e pro parceiro**; corvo/gaivota intactos.
Folha de frames-chave com os crossfades em
`referencias/preview-animacoes-pombo-build89.png.b64`
(`tools/assets-pipeline/preview_animacoes_pombo_build89.py`).

## [1.43.0] - 2026-12-29

**Build 88 — animações do pombo refeitas guiadas pelas poses de
referência (minor).** O Luan aprovou o rumo do modelo (build 87)
e apontou que as **animações ainda estavam muito distantes**.
Refazer só a cinemática, sem tocar na malha: **batida** com os
tempos de um pombo de verdade — descida mais rápida e funda com
o **leque das primárias abrindo**, asa **pronando** e varrendo
pra trás; subida de recuperação com cotovelo flexionado, leque
**fechando**, supinação e varredura pra frente (antes era um
seno simétrico de painel rígido); **planeio em V suave** com
leque aberto, washout na ponta e cauda em leque; **flare de
pouso** com primárias e cauda em leque total de freio e batida
sem frenesi (1,45× em vez de 2,15×; rajada/susto/bonk idem);
**andar** com o balanço de cabeça do pombo (segura no espaço,
impulsiona rápido, segura — nada de seno); **ciscar** com golpe
rápido, segurada no chão, volta lenta e cauda levantada;
**dormir** com a cabeça recolhida pra trás e pro lado, enterrada
no ombro, corpo afofado e baixo; **idle** com olhar sacádico
(gira, segura, gira) e coçar barriga/costas/sob a asa mais
fundos. Vale pro **pombo e pro parceiro** (flag `pigeonAnim` na
config; corvo/gaivota intactos) e pro debug, que usa as mesmas
máquinas. Folha de frames-chave de cada animação ao lado das
poses de referência em
`referencias/preview-animacoes-pombo.png.b64`
(`tools/assets-pipeline/preview_animacoes_pombo.py`).

## [1.42.0] - 2026-12-29

**Build 87 — poses de referência, corpo e asas corrigidos
(minor).** O Luan pediu imagens do pombo de referência nas
poses que o jogo precisa e apontou que corpo e asas ainda
estavam errados. Folha gerada com a mesma identidade da
ilustração — **pousado de frente e de lado, voo batendo,
planeio por cima, asa dobrada, ciscando e dormindo**
(`referencias/pombo-referencia-poses.png.b64`) — e o gerador
procedural refeito guiado por ela, silhueta primeiro: **corpo
longo em gota** (coluna esticada, ~20% mais estreito, peito
fundo e dorso em rampa; antes era quase uma esfera), **cabeça
pequena e alongada**, iridescência como **colar no pescoço**
(rosa/teal/verde, sem babador), **asa-remo de corda larga**
que se mantém até a ponta arredondada com envergadura ~1,5x o
comprimento do corpo (a build 86 tinha alongado pra 2,0x e
afinado a corda até virar asa de avião), **primárias largas**
em leque de dedos arredondados, dorso da asa claro com as
duas barras, e **cauda em leque de verdade** — o giro das
penas era invertido e elas se cruzavam pra dentro, virando o
espeto estreito das builds 85/86. A **dobra da asa** ganha
alvos próprios do pombo/parceiro no rig (config por espécie,
corvo/gaivota intactos): a concha oval deita rente ao flanco
em vez de virar escudo ao lado da cabeça. Parceiro caramelo
do mesmo gerador, definição/facetas mantidas (10.222 tri, LOD
1.160). Folha de prova nas 7 poses em
`referencias/preview-pombo-procedural.png.b64`. Testes em
`tests/build87.test.ts`.

## [1.41.0] - 2026-12-29

**Build 86 — silhueta da asa primeiro (minor).** O Luan achou o
formato das asas geradas ruim (curtas e arredondadas) e mandou
começar pelo **contorno** pra ficar próximo da ilustração, só
depois detalhar. Pombo e parceiro: **envergadura ~20% maior**,
painel da asa afinando até ponta fina com **borda de ataque
lisa**, enflechamento maior e **primárias longas em leque bem
aberto** (ângulo varrendo da corda até quase a envergadura),
terminando em **dedos separados** na ponta; secundárias e
coberteiras acompanham o comprimento novo e a **cauda abre em
leque mais largo**. Corpo rechonchudo e definição/facetas da
build 85 mantidos (10.382 tri, LOD 1.160). Folha de silhueta
por cima e de lado contra a ilustração conferida antes do
detalhe. Testes em `tests/build86.test.ts`.

## [1.40.0] - 2026-12-29

**Build 85 — definição dos polígonos no nível da ilustração
(minor).** Pedido do Luan vendo a folha de asas abertas por
cima: pombo e parceiro com o mesmo nível de definição da
ilustração, nos polígonos do jogo. O gerador procedural
(builds 81/84) sobe de 3.362 pra **10.126 triângulos** no
modelo cheio: malha ~3x mais densa (anéis subdivididos com
jitter espelhado, diagonal alternada), **faceta plana por
triângulo com variação de tom por faceta** (o mosaico da
ilustração, sem virar massinha), penas com **quilha central**
separadas em leque — 10 primárias, 7 secundárias e 2 fileiras
de coberteiras por asa —, cauda de **11 penas** com faixa
escura e ponta clara, **barras de asa em arco** com fileira
clara entre elas e **iridescência em manchas** rosa/teal/verde
por faceta. A asa foi realinhada à convenção do rig (corda no
plano frontal do repouso): no voo as penas serrilham a borda
de fuga, não a de ataque. Normal quantizada int8
(`KHR_mesh_quantization`, como corvo/gaivota) segura o arquivo
em ~848 KB (~230 KB gzip). **LOD mantido** em 1.160 tri pros
bots/distância, mesmo rig/pivôs/animações, cores por vértice,
sem textura/UV. Folha de prova com asas abertas por cima dos
dois em `referencias/preview-pombo-procedural.png.b64`.
Testes em `tests/build85.test.ts`.

## [1.39.0] - 2026-12-29

**Build 84 — pombo e parceiro nas cores da referência (minor).**
Base declarada: o gerador procedural do Freebuff (build 81).
Ajustes pra imagem de referência do Luan: pombo
azul-acinzentado claro e mais rechonchudo, mancha iridescente
rosa/teal descendo pelo peito (dorso limpo, sem anel de
cachecol verde/roxo), barras de asa azul-marinho, cauda curta
em leque e olho maior. O **parceiro** da História ganha asset
próprio do mesmo gerador, marrom/caramelo com pescoço marrom
escuro e barriga creme (`parceiro.glb` + LOD, no jogo e no
debug como 'Parceiro (caramelo)') — não é mais o pombo cinza
nem tint por cima. Mesmos rig/pivôs/animações, cores por
vértice, sem textura/UV. Testes em `tests/build84.test.ts`.

## [1.38.0] - 2026-12-29

**Build 81 — pombo procedural estilizado (minor).** O pombo do jogo
agora é um modelo 3D gerado por código (`tools/assets-pipeline/
pombo_procedural.py`), no lugar do GLB decimado do Hunyuan: corpo
robusto com peito cheio e barriga arredondada em loft de anéis
elípticos, cabeça pequena com bochechas e olhos escuros embutidos,
bico curto rosado com cere branca, pescoço com faixa iridescente
(verde, teal e roxo em faixas geométricas), asas com painel curvado,
duas barras escuras, primárias, secundárias e coberteiras
individuais, cauda em leque de penas com faixa escura na ponta e
pernas/pés vermelhos com três dedos pra frente, um pra trás e
garras. **Sem textura, imagem, atlas, sampler ou UV**: toda a cor
vai em `COLOR_0` por vértice (RGB linear com AO assado), material
PBR único branco (`baseColorFactor` 1) e 3.322 triângulos no modelo
cheio (limite 5.000; LOD dos bots com 1.160, mesmo builder). Rig de
9 ossos com os mesmos nomes e pivôs do pombo anterior, pesos suaves
nas juntas; as animações existentes (bater asas, planeio, pouso,
caminhada, ciscar, dormir) rodam sem mudança. O mesmo asset `pombo`
(e `pombo-lod`) é usado pelo jogador, bots, parceiro e menu de debug,
e os olhos já são geometria da malha (sem `olhos.glb` no pombo).
Métricas de `pombo`/`pombo-lod` atualizadas em `assetMetrics.ts`;
`pombo_procedural.py` também é chamado pelo `build_assets.py`.
Testes em `tests/build81.test.ts`.

## [1.37.0] - 2026-12-29

**Build 80 — alfinete no mapa completo + contraste (minor).**
Merge da PR #35 do Freebuff, renumerada (era build 69/v1.31.0
sobre uma main antiga) e adaptada por cima dos filtros da
build 73 e do relevo da build 79: no mapa completo, toque curto
ou toque longo sem arrastar fixa um alfinete roxo no ponto
(até 8 por sessão); toque num alfinete escolhe ele pro HUD
(`Alfinete · distância`, com seta pelo rumo relativo ao bico;
tocar no chip cicla) e pro minimapa (preso na borda do círculo
quando fora do raio); toque duplo nele remove. Os alfinetes são
a categoria **Alfinetes** dos chips de filtro, nos dois modos —
desligada, somem do mapa, do minimapa e do HUD. Nova partida
limpa os alfinetes. Junto vem o contraste dos marcadores:
comida e POIs do mapa/minimapa/preview com contorno escuro
(`#173042`) em vez de branco, e a seta de comida do radar
sempre opaca com contorno escuro forte. Testes em
`tests/build80.test.ts`.

## [1.36.0] - 2026-12-28

**Build 79 — relevo piloto: Parque do Ninho e Ilha do Farol
(minor).** O jogo era uma folha plana; agora a Cidade Grande
guarda altura por célula no grid (nível de 0,25 m no manifest,
gerado fora do runtime igual à ilha — `computeHistoriaHeights`
em `src/world/generator.ts`, leitura em `src/world/terrain.ts`).
Piloto em dois lugares pro Luan julgar antes de espalhar: morro
largo no Parque do Ninho (~14,5 m no miolo, ninho e correio em
platô na encosta norte) e subida na Ilha do Farol (farol num
platô a ~20,5 m, galeria a ~39 m). Distrito construído achata:
pista/zebra/lote/especial/píer ficam em 0 e a encosta desce
suave até a rua; trilha do parque acompanha o morro; areia sobe
da água pro calçadão e o fundo do mar desce na costa do piloto.
Chão do chunk desloca por célula, prédio/prop/correio/farol
assentam na altura do ponto, pouso e andar seguem o terreno
(`Collision.surfaceAt`), pedestre sobe a trilha, silhueta
distante e mapa ganham o morro (sombra de relevo no mapa).
Modo Livre segue plano. Testes em `tests/build79.test.ts`.

## [1.35.1] - 2026-12-28

**Build 78 — pombo corrigido (patch).** Sai a pena/fragmento
solto ao lado da cabeça (componente desconectado do modelo
original), a borda da frente da asa fica lisa e arredondada
e a de trás ganha as primárias separadas em leque, como
pássaro de verdade — antes era o contrário. Incorpora a
correção de simetria de geometria e skin da PR #36
(Copilot: bochecha direita rotulada como asa interna),
renumerada pra não colidir com a pilha da História
(ilha/filtros/construções). Pombo e LOD regenerados pelo
mesmo pipeline (`organic.py`); dragão segue placeholder.

## [1.35.0] - 2026-12-28

**Build 77 — construções dos distritos (minor).** Foco nas
construções da ilha, construídas por peças retas com canto
vivo do mesmo jeito que o correio/prédios (atlas de paleta +
AO assado, GLB, debug e jogo da mesma fonte —
`tools/assets-pipeline/construcoes.py`): **casas e sobrados**
do residencial (varanda com rede, garagem, venezianas,
caixa-d'água e antena; 6 variantes de parede/telhado/detalhe,
o sobrado azul é o da Dona Cida), **lojas e mercado** do
comercial/feira (vitrine com mercadoria, toldo listrado,
placa, bancas de fruta, lanternim), **galpões e fábricas**
do industrial (portão de enrolar, ventiladores, janelas em
arco, relógio, chaminé com fumacinha e silo — o gato mora
nos galpões) e o **farol** da Ilha do Farol (torre listrada,
galeria pousável, lâmpada acesa, casinha do faroleiro).
Integração por distrito substituindo o prédio genérico onde
faz sentido: residencial vira bairro baixo de telha,
comercial mistura loja/mercado no térreo com as torres do
kit, industrial vira galpão/fábrica largo; orla segue o kit
de prédio e o Modo Livre não muda. Frente virada pra
calçada, instanciado por chunk com LOD do mesmo builder nos
anéis externos, colisão coerente (corpo até o beiral,
telhado pousável em degraus, varanda/toldo e galeria do
farol pousáveis). Dragão segue placeholder como está, sem
mexer. Testes em `tests/build77.test.ts`.

## [1.34.0] - 2026-12-28

**Build 76 — a Cidade Grande vira ilha (minor).** O mapa do
Modo História é redesenhado no contorno aprovado pelo Luan
(proposta v5): ilha gigante gordinha de costa irregular
assimétrica — lado pesado a oeste/sudoeste, ombro industrial a
nordeste, baía funda a leste — com praia e calçadão em volta e
o mar como fronteira natural, nada de formato quadrado. Três
ilhas adjacentes maiores a leste/sul (Descanso, Ninho final e
Farol) são parque puro com praia em volta: chega voando sobre
o mar. Distritos com fronteira ondulada mandam em altura,
densidade e verde: Parque do Ninho + Correio no sudoeste (sem
pista, só trilhas), bairro residencial a noroeste,
comercial/feira no centro-leste, industrial de galpões baixos
e cinzas a nordeste (o gato mora lá, na ilha principal — ilha
isolada deixaria ele sem caçar e voltar) e orla/píer ao sul.
Lugares reservados (ninho final, farol, descanso, galpões do
gato, missões) e a fatia jogável (ninho, correio, Dona Cida,
neto) reposicionados coerentes com os distritos, em voo curto.
O gerador continua fora do runtime (ruído determinístico +
grid JSON por chunks, silhueta e streaming como hoje), no
mesmo tamanho de 9,2 km de lado; Modo Livre intacto. Testes
em `tests/build76.test.ts`.

## [1.33.0] - 2026-12-28

**Build 75 — filtrar tudo no mapa (minor).** Ao abrir o mapa
completo pelo minimapa, chips ligam/desligam cada categoria:
missões, comida (só no Modo Livre — História não tem fome),
ninho e correio, parceiro e pontos de interesse. O minimapa em
jogo mostra o essencial do filtro ativo (comida perto, lugares,
parceiro, POIs) e a missão atual sempre, presa na borda do
círculo quando está fora do raio de visão; no mapa completo a
missão atual ganha anel dourado, nome e distância. Base
aproveitada do Freebuff sem duplicar: o desenho de categorias
por modo vem da PR #35 (alfinete + contraste, ainda aberta
sobre a main — o alfinete não entra aqui) e os pontos de comida
no mapa/minimapa vêm da PR #31 (builds 67–68 da main),
adaptados pra branch da História com missão atual, correio e
parceiro ao vivo. Regras puras em `src/world/mapFilters.ts`,
testes em `tests/build75.test.ts`.

## [1.32.4] - 2026-12-28

**Build 74 — pombo bonitinho construído por peças, só no debug
(patch).** Depois do correio (build 73), o pombo ganha o mesmo
tratamento: montado por código em peças de superfície lisa e
controlada — corpo e cabeça em loft de anéis elípticos com
normal suave, faixa iridescente do pescoço em anéis chapados
(verde/teal/roxo), asas em painel sólido com as duas barras
escuras e primárias em leque, rabo em leque de penas, bico
rosado com cere branca e pés vermelhos — UV pontual no atlas
de paleta 256², AO assado em `COLOR_0`, 1 material e 1 draw
call (2.964 tri, dentro do orçamento de 3.500; 116 KB). Rig
próprio de 9 ossos com os mesmos nomes/pivôs e o mesmo
referencial de malha do pombo atual, então as animações de
sempre (bater asas sem parar com o botão segurado, fechar no
chão, andar, ciscar, dormir) rodam sem ajuste; a cabeça já
nasce reta e os olhos são simétricos, sem endireitar
referência virada. **Só no menu de debug** ("Pombo novo
(construído)", logo depois do Pombo, com as mesmas animações
inspecionáveis) pra comparar lado a lado — o jogo segue com o
pombo do Hunyuan até aprovação. Pipeline em
`tools/assets-pipeline/pombo.py`; prova atual × novo em
`referencias/preview-pombo-construido.png.b64`
(`tools/assets-pipeline/preview_pombo.py`).

## [1.32.3] - 2026-12-28

**Build 73 — correio dos pombos construído por peças, como os
prédios (patch).** O correio do Hunyuan (builds 68/70) lia como
massinha de modelar: a superfície veio toda ondulada, sem aresta
viva, e a luz escorregava na ondulação igual dedo em massinha.
Agora ele é montado por código em peças retas com canto vivo, do
mesmo jeito que os prédios e a barraquinha de feira: caixa do
sobrado amarelo com pilastras de canto, telhado terracota em
faixas de telha com nervuras e espigões, terraço pousável com
mureta, pombal de madeira com bocas e poleiros, placa com
envelope em relevo, toldo listrado com borda ondulada, porta em
arco com almofadas, vitrine com balcão e pacotes, caixas de
correio azuis na lateral e faixa creme de buraquinhos sob o
beiral — tudo geometria, UV pontual no atlas de paleta 256² e AO
assado em `COLOR_0`, 1 material e 1 draw call (3.789 tri, dentro
do orçamento de 4.500; o GLB cai de 188 KB pra 116 KB). Mesmas
medidas e colisão de antes (7,7 × 9,61 × 7,5 m, terraço a 7,9 m),
com a caixa do pombal corrigida pro canto onde ele está de
verdade. O original cru do Hunyuan segue em
`referencias/correio-hunyuan.glb.gz.b64`. Prova lado a lado
correio novo × barraquinha e antes/depois em
`referencias/preview-correio-construido.png.b64`
(`tools/assets-pipeline/preview_correio.py`).

## [1.32.2] - 2026-12-28

**Build 72 — textura do correio refeita, lisinha igual à
barraquinha (patch).** A textura da build 70 ficou respingada:
os retângulos pintados por posição não casavam com a geometria
derretida do Hunyuan e, na projeção em caixa, o telhado pintava
por cima dos texels do toldo, da placa e das caixas. Agora cada
face do correio é classificada numa região pela geometria de
verdade (parede amarela, telhado terracota, placa com envelope,
toldo listrado, porta, vitrine, caixas azuis, faixa de
buraquinhos, mureta e pombal de madeira, base de pedra), a
fronteira entre regiões é suavizada pela vizinhança e a textura
contínua embutida no GLB pinta cor chapada por região, com um
tile próprio do atlas por região (parede tem um por fachada),
detalhes gráficos recortados pela região, atlas dilatado pro
mipmap não borrar a borda e normais com vinco pro sombreamento
ficar nítido como nos props construídos. Prova lado a lado
correio × barraquinha e antes/depois em
`referencias/preview-correio-textura.png.b64`
(`tools/assets-pipeline/preview_correio.py`).

## [1.32.1] - 2026-12-28

**Build 71 — catálogo do debug reorganizado (patch).** A lista de
modelos do menu de debug sai da ordem de chegada dos assets e
entra em grupos por assunto: **Personagens** (pombo, corvo,
gaivota, galinha, dragãozinho, pedestre e olhos das aves),
**História** (correio dos pombos, carta, Dona Cida e neto — os
dois últimos ganham entrada própria, no modelo do pedestre com a
roupa, a escala e o clip que usam no mundo), **Cidade e props**
(prédio, barraca, guarda-sol, banco, poste, lixeira, píer,
guarda-corpo e carro), **Natureza** (árvore, palmeira e
arbusto), **Comidas**, **Cena e efeitos** (nuvem e cocô) e
**LODs** por último, com todas as versões leves juntas. A busca
da lista passa a casar nome, grupo e id ignorando acento
("historia" acha o grupo inteiro, "arvore" acha a Árvore) e
cabeçalho de grupo sem modelo visível some junto, na lista e no
select do celular.

## [1.32.0] - 2026-12-28

**Build 70 — assets da história: correio, carta, personagens e
balão de fala (minor: funcionalidade nova).** Os placeholders da
primeira fatia ganham corpo, um asset por vez pelo pipeline das
aves. **Correio dos pombos**: GLB gerado no Hunyuan3D a partir da
referência (10.000 tri, só forma), limpo com weld/despike/Taubin
de vinco e QEM com peso na frente até 4.200 tri, textura contínua
pintada por texel e assada no GLB (parede amarela, telha
terracota, placa do envelope, toldo listrado, caixas azuis,
pombal no topo) — prédio de verdade no Parque do Ninho, com
colisão e telhado pousável. **Carta**: envelope construído da
referência (corpo fofinho, lacre vermelho, barbante, listras de
carta aérea) amarrado na pata do jogador desde a abertura, na mão
da Dona Cida até pegar e na mão do neto depois da entrega.
**Dona Cida e neto** nomeados no mundo (modelo do pedestre em
escala/roupa próprias até os GLBs deles saírem do Hunyuan —
referências 3/4 prontas em `referencias/`). **Balão de fala**
preso ao personagem (parceiro, correio, Dona Cida, neto), com nome
e fala curta por etapa, projetado pra tela sem bloquear os
controles. Correio e carta entram no menu de debug (grupo
História) como fonte única do jogo.

## [1.31.0] - 2026-12-28

**Build 69 — A carta pra casa: primeira fatia jogável da história
(minor: funcionalidade nova).** O Modo História ganha o começo da
história aprovada: tu acorda pousado no Parque do Ninho, sem
memória, com a carta "pra casa" amarrada na pata; o parceiro (pombo
que te conhece de antes) pousa do teu lado, te guia voando até o
correio dos pombos — que vai fechar no fim do mês — e depois voa
junto, pousa perto e dorme junto. Primeira carta completa: pegar
com a Dona Cida no sobrado azul, voar com seta e distância até o
neto da cortina amarela, pousar e entregar; a entrega destrava a
memória "o peso de uma carta", a Dona Cida deixa milho e
bandeirinhas na janela e o bairro ganha um pouco de cor (o mundo
começa lavado e satura conforme as entregas). Progresso da missão,
memórias e cor ficam no save do História. Regras do Luan nesta
fatia: História **sem escolha de personagem** (só o pombo; o Livre
mantém os cinco), **sem mecânica de fome/comida** (sem barra, sem
aviso, sem penalidade — a energia de voo fica, regenerando no
planeio e no descanso) e o **mudo sai do HUD pra dentro do menu de
pausa**, nos dois modos.

## [1.30.0] - 2026-12-28

**Build 68 — comida por área do mapa (minor: funcionalidade nova).**
Pedido do Luan: a comida agora segue a área do mapa. Em cima de
telhados, comida processada é mais comum: cada prédio tem 12% de chance
de ganhar uma comida no centro da laje, na altura do telhado, e 75%
delas são processadas (pizza, fritas ou pipoca, conforme o cardápio da
cidade). Em volta das barracas a comida fica mais densa: cada célula
andável vizinha de uma barraca tem 30% de chance de ganhar comida, bem
acima das calçadas comuns. Na praia, a chance sobe para 1,5% por célula
de areia e o sorteio pesa fruta (6), peixe (2) e resto de praia (1),
sem fritura. As regras puras ficam em `src/world/generator.ts`
(`PROCESSED_FOODS`, `BEACH_FOOD_WEIGHTS`, `roofFoodKind`,
`beachFoodKind`), o validador aceita comida no telhado quando ela está
sobre um prédio, cada comida nova usa RNG próprio derivado da seed (sem deslocar os props existentes) e as cidades oficiais foram regeradas.



## [1.29.0] - 2026-12-28

**Build 67 — comida próxima no minimapa e no mapa completo (minor:
funcionalidade nova).** Pedido do Kanban: a comida que o radar aponta
agora aparece também no minimapa em jogo e no mapa completo. As duas
telas usam a mesma lista do radar (`food.nearest` com
`FOOD_RADAR_COUNT = 5`, raio `foodRadarRange`), com a mesma cor por
tipo (`foodCssColor` em `src/gameplay/food.ts`). No minimapa girado os
pontos acompanham o rumo do pássaro e somem fora do círculo visível;
no mapa completo ficam na projeção norte pra cima, junto dos POIs.



## [1.28.0] - 2026-12-28

**Build 66 — vento nas copas, environment leve e progresso de boot (skills) (minor).** Terceira das PRs temáticas das melhorias do relatório 3D das skills: vida, luz e boot. **Vento nas copas** (skills de shaders/game-feel): árvore e palmeira instanciadas balançam por shader no material de variante — fase pela posição da instância, amplitude crescendo com a altura do vértice (tronco fica, copa mexe ±14 cm), um uniform de tempo compartilhado atualizado 1× por frame; a sombra segue estática, diferença imperceptível nessa amplitude. **Environment leve pros heróis** (skills de iluminação/materiais): PMREM gerado de uma ceninha própria (céu, chão quente, sol) sem addon novo no bundle, `scene.environmentIntensity = 0,3` pra pintura do carro e pena das aves lerem de perto sem lavar a paleta; quando os props virarem Lambert (PR skills 1/3), o custo fica só nos heróis. **Progresso real de boot** (skill de loaders): o preload conta cada GLB que assenta e o menu mostra "Carregando modelos… n/37" no primeiro acesso, sumindo ao terminar — antes o menu aparecia sem sinal de que os modelos ainda estavam chegando. Fora de propósito: upgrade do three (r170→r188) e BatchedMesh/carroceria instanciada, que o relatório manda só depois de medir draw calls no aparelho.


## [1.27.2] - 2026-12-28

**Build 65 — água, mar e nuvens pelo tamanho do mundo (skills) (patch).** Segunda das PRs temáticas das melhorias do relatório 3D das skills: água, mar e nuvens acompanhando o tamanho do mundo (item 9 do relatório, o maior ganho visual por esforço da lista). O gradiente raso/fundo do shader de água tinha a linha da praia da Orla cravada (`z ~ -576`); agora é o uniform `uShoreZ`, derivado do manifest pela borda sul da última fileira de células de mar — na Orla dá exatamente os mesmos -576, e num mapa grande com praia em outro z o raso turquesa nasce no lugar certo em vez de o mar nascer todo "fundo". O plano de mar aberto existia só pra Orla e o chão base tinha 4.600 m fixos; agora os dois escalam pelo tamanho do mundo (`max(4.600, mundo × 1,7)`) e o mar aberto entra em qualquer cidade com praia. As nuvens espalhavam numa caixa fixa de 2.300 m ao redor da origem — num mapa de vários km só o centro tinha nuvem; agora a camada recicla ao redor do jogador (caixa de 2.400 m, mesma deriva), então o céu acompanha o voo inteiro. Na Orla/Centro atuais o visual não muda: mesmos valores, só derivados em vez de cravados.


## [1.27.1] - 2026-12-28

**Build 64 — performance e materiais das skills (FrontSide, Lambert, sombra seletiva) (patch).** Primeira das PRs temáticas das melhorias do relatório de avaliação 3D contra as skills web/3D (`docs/avaliacao-3d-skills-build60.md`, na PR #22): performance e materiais, sem mudar modelo nem gameplay. Sólidos fechados (prédio, carro, banco, poste, comidas etc.) viram `FrontSide` no load — o pipeline gerava tudo `doubleSided` e desenhar as costas é fill rate jogado fora; lado duplo fica só em asa, copa, lona e guarda-sol. Props instanciados do mundo viram `MeshLambertMaterial` (mesmo atlas, mesmo AO em `COLOR_0`, mesmo `aVariant`): o PBR com roughness 0,62 era quase um Lambert, mas o fragmento Standard é o mais caro do three; heróis de perto (aves, pedestre, carro, comida) seguem Standard. Sombra só onde ela lê: banco, lixeira, arbusto e comida param de projetar (sombra baixa que some no texel do mapa). Chão do anel externo com canvas 256² em vez de 512² (a névoa já come o detalhe): metade da memória e da pintura no streaming. Textura do pedestre redesenhada pra metade em cada eixo no load (tiles efetivos de 256²): GPU de ~16,8 MB pra ~4,2 MB sem tocar no GLB nem no UV de variantes — o download segue igual. Fora desta PR, de propósito: KTX2/Draco (loader/decoder novo no bundle por ganho pequeno no catálogo atual) e `clip.optimize()`/clips não usados do pedestre.

## [1.27.0] - 2026-12-28

**Build 63 — dois modos: Livre × História, Cidade Grande de 9,2 km
(minor: funcionalidade nova).** Pedido do Luan: separar primeiro, pensar nas
partes específicas depois — e, ao testar a primeira versão do mapa
(4,6 km de lado), "ainda me parece pequeno, FAÇA MAIOR". O jogo atual
vira o **Modo Livre** intacto (cidades dinâmicas por seed Orla/Centro,
fome, exploração pra relaxar). O **Modo História** (principal) ganha
mapa **fixo e muito grande**: a Cidade Grande, 2.304×2.304 células de
4 m = **9.216 m de lado, 72×72 = 5.184 chunks** (o dobro do lado e 4×
a área da primeira versão; 36× a área das cidades do Livre,
1.536 m/144 chunks), gerada uma vez e servida como JSON
(`data/cities/historia/`), com orla/píer ao norte, centro alto no
meio, bairros ao redor e o Parque do Ninho (448 m de lado) ao sul.
Lugares reservados reposicionados com distâncias de cidade grande
(ninho a ~6,8 km do píer): ninho, parceiro e seis pontos de missão,
marcados dourados no minimapa/mapa completo, com anel + pilar de luz
no mundo e aviso ao chegar perto — sem mecânica ainda. Menu inicial
escolhe o modo; **save separado por modo** (versão 2, com migração do
save v1 pro compartimento Livre; importar JSON antigo substitui só o
Livre, exportar leva os dois). A build 59 da main (fila com
espaçamento) entrou nesta branch por merge; a separação de modos correu na branch como builds 60/61 e foi
renumerada pra build 63 no merge (a main já tinha builds 60–62).
Performance do mapa maior (medido em desktop, mesma máquina): rede de
ruas completa da Cidade Grande em ~1,2 s na abertura (a de 4,6 km
levava ~0,7 s; sem otimização, o mapa dobrado passaria de 2,8 s) —
grafo de pedestres compacto em arrays tipados/CSR (~934 mil nós,
~1,13 milhão de arestas, sem objeto por nó), varreduras de construção
por código numérico, índice espacial de zebras (carro consulta só o
entorno, não as ~26,6 mil zebras por passo), pré-leitura em janela
rolante com **despejo** de cache e silhueta além da janela+margem
(voar os 9,2 km mantém no máximo 23×23 chunks em memória, dos 5.184)
e chão distante com textura teto de 1.152 px. Manifest em disco
compactado (dicionário de linhas + RLE): 0,54 MB em vez dos 5,3 MB da
grade crua, expandido no loader. Orla/Centro geram byte a byte
iguais às de antes (só o manifest em disco mudou de formato).

Junto, prédios com cor de verdade na sombra e varandas
encostadas (na branch, build 61). Das capturas do Luan na preview: prédios de
perto todos cinza-azulados (medido #6e8491, igual em prédios de
cores diferentes) e varandas lendo flutuando/descoladas da fachada.
Causa da cor: fachada na sombra dos vizinhos só recebe o
hemisfério e a fill, que eram azulados (0xd8f0ff/0xbfe0f5), e a
paleta pastel da build 33 não tinha saturação pra sobreviver —
sobrava o azul da luz, não o matiz do prédio (no debug, de perto
e sem vizinho sombreando, a cor lia certa). Correção em três
frentes: paleta de fachada mais saturada/funda nos mesmos matizes
e vidro/guarda-corpo mais escuros (kit regenerado), céu do
hemisfério quase neutro com chão mais quente e fill menos azul
(jogo e debug juntos, paridade mantida). Causa da varanda: laje
fina e pálida encostando exatamente na face da parede, laterais
do guarda-corpo ausentes no LOD (andares altos e anéis externos —
de lado sobrava só a faixa da frente) e nenhuma sombra de contato
nos andares altos. Agora a laje é mais grossa, embutida na parede
e com lateral na cor sombreada da fachada, as laterais existem
também no LOD encostando na parede e há mãos-francesas sob a laje;
o topo da laje segue em 0,69 m (pouso igual). Kit: 2.237 tri
(orçamento 2.400), LOD 802 (orçamento 1.100). Junto: o push da
Cidade Grande foi completado (os 400 chunks finais que tinham
ficado só locais + relatório 3D das skills em
`docs/avaliacao-3d-skills-build60.md`), com a key do GitHub do
cofre, autorizado pelo Luan sem pedir permissão a cada lote.

## [1.26.0] - 2026-12-28

**Build 62 — combo de acertos (minor: funcionalidade nova).** Pedido do
Kanban: acertar cocô em sequência agora multiplica os pontos, até 4×.
O 1º acerto vale 1×, o 2º em até 6 s vale 2×, o 3º vale 3× e do 4º em
diante 4×; a janela de 6 s recomeça a cada acerto e, se passar do
tempo, a sequência volta ao 1×. O HUD ganha o aviso "Combo xN"
enquanto a sequência está viva, e o toast do acerto mostra o
multiplicador e os pontos totais. A regra fica em
`src/gameplay/combo.ts` (funções puras `registerPoopHit`,
`comboMultiplier`, `comboActive` e `comboLabel`), usada pelo `main.ts`
no `onPoopHit` e no HUD; recorde e contadores continuam iguais.

## [1.25.1] - 2026-12-28

**Build 61 — bots determinísticos pela seed (patch: correção de
comportamento).** Pedido do Kanban: o `src/birds/bots.ts` usava
`Math.random()` nos bots de chão (ponto novo, rumo, pausa e estado de
idle). Agora o `Bots` usa um `Rng` com seed (o mesmo de `src/core/rng.ts`
do gerador): o construtor aceita uma seed, `reseed(seed)` troca a seed
sem recriar os modelos e o `main.ts` passa `pattern:seed` da cidade ao
iniciar a partida. Os sorteios do bot de chão saíram para o helper puro
`groundBotSpot(rng, px, pz)`. Assim a mesma seed gera os mesmos bots de
chão nos mesmos lugares e horários, e o mundo fica reproduzível como o
resto do jogo.

## [1.25.0] - 2026-12-28

**Build 60 — caixa-d'água sempre redonda e acesso ao teto com colisão
(minor: correção de mundo).** Pedido do Luan: em prédios largos a
caixa-d'água ficava oval e a casinha de acesso ao teto não tinha
colisão (o pássaro atravessava). A caixa-d'água saiu do nó `topo` do kit
de prédio e virou o nó próprio `caixa-dagua` no GLB; o `topo` continua
esticado em X/Z pra fechar a footprint, mas a caixa-d'água é instanciada
com escala uniforme, então fica sempre redonda. A casinha de acesso ao
teto ganhou caixa de colisão sólida e pousável, casada com o desenho do
`topo` em cada tile — igual ao telhado: barra quem anda na laje e dá pra
pousar em cima. `props.ts` ganhou `roofTankPlacements` e
`roofAccessBoxes` (usados pelo `chunkBuilder` e pela `collision`);
`tools/assets-pipeline/props.py` e `build_assets.py` geram o nó novo, e
os GLBs `predio`/`predio-lod` foram regerados em `referencias/*.b64`.

## [1.24.0] - 2026-12-28

**Build 59 — fila com espaçamento mais natural (minor: comportamento novo).**
Pedido do Kanban: cada carro tem uma folga própria de parada atrás do
carro da frente, entre 1,25 e 1,95 m (média 1,6 m), sorteada de forma
determinística pelo id do carro, em vez da folga fixa de 1,6 m para
todos. O freio solta a partir de 0,4 m antes da folga de cada carro, e a
regra de fila no cruzamento continua igual. O resultado é uma fila com
distâncias variadas, sem o efeito de trem, e sem carros encostando.

## [1.23.0] - 2026-12-28

**Galinha e dragãozinho jogáveis (build 58, minor: conteúdo novo).**
As builds 52–58 desta entrega correram na branch
`thes/galinha-dragao` (PR #14) em paralelo às builds 52–56 da main
(v1.19.0–v1.22.0, PRs #15–#20) — a numeração de build colide entre
as duas linhas; vale a etiqueta da preview aprovada pelo Luan
(build 58) e a versão é o minor seguinte ao da main. A build 57
(asas do dragão com o dobro de envergadura) foi preview e foi
revertida pela 58. Resumo do que entra: dois personagens novos na
escolha (cinco cartões 3D animados), modelos refeitos do começo
pelo método das aves (superfície SDF lisa, textura GLB pintada,
asa do dragão em tamanho normal, rig original de 11 ossos),
galinha de voo curto que cisca e dragão quadrúpede de planeio
longo, bots das duas espécies. O diário build a build da branch
segue abaixo.

**Build 58 — galinha e dragão refeitos do começo (v1.23.0).** Pedido do Luan: "recomeça os modelos
do dragão e galinha do começo, faz como os pássaros, segue o
modelo base a risca, alinha todos os vértices de cada
triângulo para se tornar uma superficie sem pontas" — e, em
seguida, textura que faça sentido, asa do dragão de volta ao
normal e ao rig original. Os dois foram refeitos a partir dos
GLBs base do Hunyuan pelo método das aves (builds 19/20):
remesh volumétrico SDF (res 224, iso compensado pra caixa
sair igual à do base, sem esticar eixo) derrete a franja/
espinhos e devolve superfície lisa e fechada seguindo a
silhueta do base; cluster + Taubin + QEM com peso por região
(cabeça/crista/chifres/membrana/seta preservados) até ~4,3k
tri (LOD ~1,65k; orçamento maior que o das aves porque a
2,8k o QEM derretia a cara do dragão), despike/Taubin leves
e normais suaves. Textura repintada analítica por texel no
esquema GLB das aves (UV por charts, 3 tiles 1024, bordas
duras: crista/barbela/bico e fileiras de penas; barriga de
placas, membrana com veias, chifres/espinhos creme). Dragão
de volta ao rig original de 11 ossos e à asa em tamanho
normal (~1,95 m planando, desfaz o dobro da build 57): o rig
AFK de 99 ossos sai do jogo (original preservado em
`referencias/afk/`) e a animação volta a ser por código —
asa fechando junto ao corpo no chão como as aves, batida no
plano horizontal sem espinho, marcha quadrúpede. Galinha
mantém skin de 9 ossos; os dois seguem jogáveis com os
parâmetros da build 56. Folha base × novo (mesma pose/
escala), close de superfície, poses e variantes em
`referencias/preview-galinha-dragao.png.b64`.

**Build 57 — asas do dragãozinho com o dobro de envergadura
(v1.23.0, preview revertida pela build 58).** Pedido do Luan ("escalar as
asas do dragão e deixar o dobro do tamanho"): bake na malha
antes da decimação — envergadura 2x ao longo do eixo
ombro->ponta e corda 1,45x, fator suave pelo peso de asa,
corpo/patas/cabeça intactos (escala uniforme no osso do
ombro foi testada e esparramava a asa fechada pelo chão).
Planeio de ~1,8 m pra ~3,4 m de envergadura, batida no plano
horizontal com arco angular mais raso (4°..36°) pra ponta
não varrer o chão decolando, e tuck extra no Idle/Walk pra
asona dobrada fechar atrás das costas sem arrastar (span
fechado ~1,08 m, menor que o da asa antiga). Textura
repintada por texel já nas proporções novas (veias/braço
proporcionais, UV da asa remapeado), cartão do menu com
câmera mais longe pro dragão. Prova antes/depois em
`referencias/prova-asa-dragao-build57.png.b64`.

**Build 56 — galinha e dragãozinho jogáveis (v1.23.0).** Os dois entram na escolha de personagens (cinco
cartões 3D animados: pombo, corvo, gaivota, galinha,
dragãozinho), jogáveis de verdade no mesmo trilho de
física/save/tutorial das aves. Galinha: voo curto e esforçado
(cruzeiro 11 m/s, empuxo fraco, cansa em ~5 s de batida,
plana mal), anda rebolando, cisca e adora pipoca. Dragãozinho:
quadrúpede no chão com as asas fechadas, voo forte (cruzeiro
20 m/s) e planeio longo, come de tudo. Bots também aparecem
de galinha/dragão. Correções do Luan no aparelho: a textura
da build 55 tinha zero definição — refeita com pintura
analítica por texel em tile 1024 (bordas duras, fileiras de
penas/escamas, placas da barriga, veias da membrana,
olho/crista/barbela/chifres nítidos, olho de calota 3D como
nas aves); e a asa do dragão batia na vertical cruzando o
corpo — clips de voo com o ângulo da asa remapeado no
pipeline pra batida no plano horizontal (ponta sobe/desce,
membrana deitada, planeio em V leve de ~1,8 m de
envergadura). Provas em
`referencias/prova-close-textura-build56.png.b64` e
`referencias/prova-batida-dragao-build56.png.b64`.

**Build 55 — textura contínua e rig AFK do dragão (correção da
build 54, v1.23.0).** Pedido do Luan ao ver a
build 54 no debug: galinha e dragão saem do atlas-paleta de cores
chapadas por face ("triângulos pintados") e ganham textura
contínua embutida no GLB — UV por charts de parte do corpo
(corpo/cabeça/rabo/pernas/asas), campo de cor suave assado em
1536×512 com os 3 tiles de variante (LOD 768×256), mipmaps e AO em
`COLOR_0`, no mesmo esquema visual das aves. A asa do dragão batia
no sentido errado e deixava um espinho pra cima; o Luan autorizou
gastar o último rig grátis do afk.ai ("pode gastar"): tipo
`dragon` sobre o GLB original do Hunyuan, 99 ossos e clips
Idle/Walk/Fly Flap/Fly Glide/Take Off/Land embutidos no GLB
decimado (pesos preservados; tuck extra da asa no Idle/Walk,
grounding e rabo corrigidos medindo os clips). Idle/andar fecham
as asas junto ao corpo como as aves, bater/planar abrem no
sentido certo sem espinho, com crossfade entre clips no debug.
Galinha mantém skin e animações por código. Seguem só no debug
pra aprovação. Rig original em
`referencias/afk/dragao-afk.glb.gz.b64`; folha antes/depois e
poses em `referencias/preview-galinha-dragao.png.b64`.

**Build 54 — galinha e dragão pelo Hunyuan3D (v1.23.0).** Com o login do Luan no Hugging Face, os
dois GLBs saíram do Hunyuan3D-2.1 (Gen Shape, 10.000 tri, sem
textura) e substituem os procedurais da build 52 pelo mesmo
pipeline das aves (`tools/assets-pipeline/criaturas.py`): limpeza
da malha crua, skin própria por pesos harmônicos (galinha 9 ossos
como as aves; dragão quadrúpede 11 ossos), pose de repouso
canônica (asinha dobrada no flanco; asa do dragão aberta na
horizontal), decimação por cluster até ~2,8k tri + LODs ~1,1k,
pintura por classe geométrica em atlas-paleta de cores chapadas
(galinha branca de crista vermelha e bico laranja; dragão verde
de barriga clara e asas de membrana) com 3 variantes cada e AO
assado. Originais versionados em
`referencias/{galinha,dragao}-hunyuan.glb.b64` (+ manifesto).
Seguem **só no menu de debug** pra aprovação visual — ainda não
são jogáveis. Folha de comparação nova com pombo/corvo/gaivota na
mesma escala em `referencias/preview-galinha-dragao.png.b64`.

**Build 53 — referências Hunyuan da galinha e do dragão (cota
bloqueou a geração).** Luan pediu refazer as duas criaturas pelo
Hunyuan3D, como pombo/corvo/gaivota. Referências 3/4 novas no mesmo
estilo facetado das aves em `referencias/galinha-referencia.png.b64`
e `referencias/dragao-referencia.png.b64` (manifesto atualizado).
Tentativa de geração no Hunyuan3D-2.1 (Hugging Face, Gen Shape) em
2026-12-27: **cota ZeroGPU estourada** — 90 s pedidos contra 70 s
restantes na sessão anônima, liberação em ~22 h. Sem PRO: os modelos
procedurais da build 52 ficam como estão até a cota liberar (ou
gerar logado na conta gratuita); aí entram pelo mesmo pipeline
(limpeza, ~2.850 tri, atlas-paleta, skin 9/11 ossos, LOD, debug).

**Build 52 — criaturas novas no debug (minor: conteúdo novo).** Galinha bem rechonchuda de asinhas curtas (corpo
ovo, crista/barbela vermelhas, rabo empinado; skin de 9 ossos como
as aves) e dragãozinho quadrúpede de asas bem largas de membrana
(chifrinhos, barriga clara, rabo com ponta de seta; skin própria
de 11 ossos), gerados proceduralmente no pipeline do carro
(`tools/assets-pipeline/criaturas.py`, atlas-paleta, AO assado,
~2,4–2,8k tri + LODs) com 3 variantes de cor cada e animações por
código (galinha: idle, andar, bater asinhas, ciscar; dragão: idle,
andar quadrúpede, bater asas, planar). Entram **só no menu de
debug** pra aprovação visual — ainda não são jogáveis. Folha de
comparação com pombo/corvo/gaivota na mesma escala em
`referencias/preview-galinha-dragao.png.b64`.

## [1.22.0] - 2026-12-27

**Build 56 — resumo de fim de voo.** Ao sair do voo pelo botão
"Menu inicial", o jogo grava o recorde da cidade e mostra no menu o
resumo do último voo: ave e cidade, placar, refeições, acertos, recorde
da cidade e o aviso "Novo recorde!" quando o placar supera o recorde
anterior. O resumo some ao começar outro voo.

Esta versão junta também as builds 52 a 55 (PRs #15 a #18):

- **Build 52 — reabrir cidade gerada salva:** o jogo restaura a seed
  guardada no save e regenera a cidade ao abrir e ao importar um save.
- **Build 53 — recorde salvo ao pousar, pausar e fechar a aba:** o
  recorde da cidade passa a ir para o save nesses três momentos, não só
  ao comer, ciscar ou acertar cocô.
- **Build 54 — progresso por cidade no menu:** seção "Seu progresso" na
  tela inicial e resumo de recorde, refeições, acertos e voos em cada
  cartão de cidade.
- **Build 55 — confirmação ao importar e apagar save:** botão "Apagar
  save"; importar e apagar só acontecem depois de confirmar, e importar
  valida o JSON antes de perguntar.

### Contabilidade SemVer das builds 1–56

A versão foi recalculada build a build a partir da build 1 = `v0.1.0`,
com o critério do [RELEASE.md](RELEASE.md): **minor** = funcionalidade ou
conteúdo novo compatível; **patch** = correção, ajuste, refino ou
infraestrutura sem funcionalidade nova; **major** = quebra de schema, save
ou escopo. Só houve um major: a build 7 trocou o formato da cidade para o
schema v2. Conta: base `v0.1.0` + 3 minor + 1 major (`v1.0.0` na build 7)
+ 22 minor + 29 patch intercalados (patch zera a cada minor) =
**`v1.22.0`** na build 56. As builds 52 (`v1.19.0`), 53 (`v1.19.1`),
54 (`v1.20.0`) e 55 (`v1.21.0`) vêm das PRs #15 a #18. A tag `v0.1.0`
publicada na build 50 fica como registro histórico da primeira release
pública; pela contabilidade, a build 50 é a `v1.17.0`.

## [1.18.0] - 2026-12-27

**Build 51 — save permanente.** O progresso (recorde, refeições, acertos e
último pássaro/cidade) agora fica salvo no navegador entre sessões, com
exportação e importação do save em JSON pelo menu.

### Contabilidade SemVer das builds 1–51

A versão foi recalculada build a build a partir da build 1 = `v0.1.0`,
com o critério do [RELEASE.md](RELEASE.md): **minor** = funcionalidade ou
conteúdo novo compatível; **patch** = correção, ajuste, refino ou
infraestrutura sem funcionalidade nova; **major** = quebra de schema, save
ou escopo. Só houve um major: a build 7 trocou o formato da cidade para o
schema v2. Conta: base `v0.1.0` + 3 minor + 1 major (`v1.0.0` na build 7)
+ 18 minor + 28 patch intercalados (patch zera a cada minor) =
**`v1.18.0`** na build 51. A tag `v0.1.0` publicada na build 50 fica como
registro histórico da primeira release pública; pela contabilidade, a
build 50 é a `v1.17.0`.

| Build | Categoria | Versão | Entrega |
| ---: | --- | --- | --- |
| 1 | base | v0.1.0 | V1 jogável: 3 aves × Orla/Centro em grid JSON |
| 2 | patch | v0.1.1 | Correções de controle e teleporte em prédio |
| 3 | patch | v0.1.2 | Cache-busting por hash e endurecimento anti-snap |
| 4 | minor | v0.2.0 | Passe gráfico low-poly (sombra, céu, mar, fachadas) |
| 5 | minor | v0.3.0 | Animações por estado (flare, decolagem, susto, idle) |
| 6 | minor | v0.4.0 | Escala coerente, tráfego na rua, props sólidos, colisão dinâmica |
| 7 | **major** | v1.0.0 | Cidade urbana em grid schema v2 (quebra de formato) |
| 8 | minor | v1.1.0 | Câmera orbital, idle completo, sono, asas fechadas |
| 9 | patch | v1.1.1 | Modelo Polyfork e direção de arte |
| 10 | patch | v1.1.2 | Aves próprias fofas, sem modelo externo |
| 11 | patch | v1.1.3 | Pombo gerado integrado |
| 12 | patch | v1.1.4 | Segmentação corrigida e pouso em telhado |
| 13 | patch | v1.1.5 | Corvo e gaivota gerados completam o trio |
| 14 | minor | v1.2.0 | Estruturas geradas no mundo (barraca, palmeira, carro, pedestre, guarda-sol) |
| 15 | patch | v1.2.1 | Correções das aves, voo liso, susto e bonk |
| 16 | minor | v1.3.0 | Botão de bater asas manda na asa; modelos reconstruídos |
| 17 | minor | v1.4.0 | Menu de debug de modelos e animações |
| 18 | patch | v1.4.1 | Aves e props mais lisos |
| 19 | patch | v1.4.2 | Limpeza de espinhos e tampas das asas |
| 20 | minor | v1.5.0 | Skinning em malha única com 9 ossos |
| 21 | patch | v1.5.1 | Correções de cabeça, olhos e pele |
| 22 | patch | v1.5.2 | Modelos originais completos, sem redução |
| 23 | minor | v1.6.0 | Comparação AFK no debug e pedestre andando |
| 24 | patch | v1.6.1 | Auditoria dos modelos contra as referências |
| 25 | patch | v1.6.2 | Consolidação e pisada do pedestre corrigida |
| 26 | patch | v1.6.3 | Piloto do carro novo (rejeitado) |
| 27 | patch | v1.6.4 | Carro hatch arredondado |
| 28 | patch | v1.6.5 | Rodas do carro piloto girando |
| 29 | minor | v1.7.0 | Carro piloto aprovado e receita de assets definida |
| 30 | minor | v1.8.0 | Pipeline GLB + atlas de paleta + AO para todos os assets |
| 31 | patch | v1.8.1 | Validação completa, pintura orgânica, asa corrigida |
| 32 | minor | v1.9.0 | Mundo com GLBs instanciados, kit de prédio e LOD por anel |
| 33 | patch | v1.9.1 | Paridade de cor/textura entre debug e jogo |
| 34 | minor | v1.10.0 | Fonte única GLB, faxina e GLBs pequenos novos |
| 35 | patch | v1.10.1 | Píer corrigido (desquantização Int16) |
| 36 | patch | v1.10.2 | Rodas dos carros corrigidas |
| 37 | patch | v1.10.3 | Build reproduzível, docs e `main.ts` em módulos |
| 38 | patch | v1.10.4 | Marcha humana e textura suave do pedestre |
| 39 | minor | v1.11.0 | Pedestre refeito: textura pintada, rig e clips próprios, 12 roupas |
| 40 | patch | v1.11.1 | Ossos e pesos do pedestre corrigidos |
| 41 | patch | v1.11.2 | Câmera manual persiste em voo |
| 42 | patch | v1.11.3 | Câmera realinha atrás ao andar no chão |
| 43 | minor | v1.12.0 | Avenidas largas, rotatórias quadradas e tráfego no cruzamento |
| 44 | minor | v1.13.0 | Silhueta distante da cidade e pré-leitura do mapa |
| 45 | minor | v1.14.0 | Silhueta incremental, minimapa com rumo e mapa completo |
| 46 | patch | v1.14.1 | Consolidação do minimapa |
| 47 | patch | v1.14.2 | Minimapa liso a cada frame |
| 48 | minor | v1.15.0 | Widescreen, bater asa como empuxo no bico e controle (gamepad) |
| 49 | minor | v1.16.0 | Menu inicial, cena de entrada, tutorial e ciscar |
| 50 | minor | v1.17.0 | Tela cheia com trava em paisagem e PWA instalável |
| 51 | minor | v1.18.0 | Save permanente no navegador com exportar/importar JSON |
| 52 | minor | v1.19.0 | Reabrir cidade gerada salva (seed do save regenerada), na PR #15 |
| 53 | patch | v1.19.1 | Recorde salvo ao pousar, pausar e fechar a aba, na PR #16 |
| 54 | minor | v1.20.0 | Progresso por cidade no menu, na PR #17 |
| 55 | minor | v1.21.0 | Confirmação ao importar e apagar save, na PR #18 |
| 56 | minor | v1.22.0 | Resumo de fim de voo no menu |
| 58 | minor | v1.23.0 | Galinha e dragãozinho jogáveis (branch paralela builds 52–58; 57 foi preview revertida) |
| 59 | minor | v1.24.0 | Fila com espaçamento mais natural (folga de parada por carro) |
| 60 | minor | v1.25.0 | Caixa-d'água sempre redonda e acesso ao teto com colisão |
| 61 | patch | v1.25.1 | Bots determinísticos pela seed (sem Math.random nos bots de chão) |
| 62 | minor | v1.26.0 | Combo de acertos (multiplicador em acertos seguidos) |
| 63 | minor | v1.27.0 | Dois modos (Livre × História), Cidade Grande fixa 9,2 km/5.184 chunks, save por modo, prédios com cor e varandas encostadas (branch builds 60/61 renumeradas) |
| 64 | patch | v1.27.1 | Skills 1/3: FrontSide nos sólidos, Lambert nos props, sombra só onde lê, chão externo 256², textura do pedestre menor na GPU |
| 65 | patch | v1.27.2 | Skills 2/3: linha da praia do manifest (uShoreZ), mar aberto e chão base escalados, nuvens reciclando ao redor do jogador |
| 66 | minor | v1.28.0 | Skills 3/3: vento nas copas por shader, environment PMREM leve pros heróis, progresso real de carregamento dos modelos |
| 67 | minor | v1.29.0 | Comida próxima no minimapa e no mapa completo (PR #31) |
| 68 | minor | v1.30.0 | Comida por área do mapa (telhado, barraca, praia; PR #31) |
| 69 | minor | v1.31.0 | A carta pra casa: primeira fatia da história (parceiro, correio, primeira carta, memória e cor); História só pombo e sem fome; mudo na pausa |
| 70 | minor | v1.32.0 | Assets da história: correio Hunyuan pousável, carta com lacre, Dona Cida/neto nomeados, balão de fala |
| 71 | patch | v1.32.1 | Catálogo do debug em grupos por assunto, Dona Cida/neto com entrada própria, busca sem acento |
| 72 | patch | v1.32.2 | Textura do correio refeita lisinha igual à barraquinha: região chapada por geometria, tile por região, envelope nítido |

| 73 | patch | v1.32.3 | Correio construído por peças retas, como os prédios |
| 74 | patch | v1.32.4 | Pombo construído por peças, só no debug pra comparar |
| 75 | minor | v1.33.0 | Filtrar tudo no mapa: chips por categoria, missão atual sempre visível |
| 76 | minor | v1.34.0 | Cidade Grande vira ilha: costa irregular, distritos e três ilhas adjacentes |
| 77 | minor | v1.35.0 | Construções dos distritos só com polígonos: casas, lojas, galpões e farol |
| 78 | patch | v1.35.1 | Pombo corrigido: sem pena solta, frente da asa lisa, primárias em leque atrás |
| 79 | minor | v1.36.0 | Relevo piloto: morro no Parque do Ninho e na Ilha do Farol, pouso seguindo o terreno |
| 80 | minor | v1.37.0 | Alfinete no mapa completo (PR #35 renumerada) + contraste dos marcadores e radar opaco |
| 81 | minor | v1.38.0 | Pombo procedural estilizado com cores por vértice, sem textura/UV, mesmo rig de 9 ossos |
| 84 | minor | v1.39.0 | Pombo nas cores da referência + parceiro caramelo do mesmo gerador |
| 85 | minor | v1.40.0 | Definição dos polígonos no nível da ilustração (pombo + parceiro) |
| 86 | minor | v1.41.0 | Silhueta da asa: envergadura maior, leque de primárias aberto (pombo + parceiro) |
| 87 | minor | v1.42.0 | Poses de referência; corpo em gota, asa-remo, cauda em leque, dobra rente ao flanco |
| 88 | minor | v1.43.0 | Animações do pombo/parceiro: leque e torção na batida, planeio em V, flare, cabeça segurar-impulsionar, ciscar, dormir, idle |
| 89 | minor | v1.44.0 | Skill threejs-animation: clips/mixer/crossfade/blend/timeScale nas animações do pombo/parceiro + setAnimationLoop |
| 90 | minor | v1.45.0 | Contorno de corpo/cabeça do pombo/parceiro: dorso em rampa rasa, peito vertical, cabeça redonda baixa no pescoço grosso, cauda em cunha (silhueta chapada antes/depois) |

## [0.1.0] - 2026-12-27

Primeira versão pública — **V1 jogável, build 50**. Jogo de voo de pássaro
no navegador, inspirado em *Fly Like a Bird 3*, com arte e código próprios,
sempre singleplayer (os outros pássaros são bots locais).

### Adicionado

- **3 aves jogáveis** com física, dieta e pontos fortes próprios:
  Pombo (equilibrado; pizza e batata frita), Corvo (ágil; come de tudo) e
  Gaivota (rápida, plana muito, pousa na água; peixe e resto de praia).
- **2 padrões de cidade:** Orla (estilo Fortaleza: praia, mar, píer,
  mercado de peixe) e Centro (grid denso, prédios altos, praças de
  alimentação), mais botão "nova cidade" que regenera o padrão com outra
  seed.
- **Cidade em grid JSON (schema v2):** célula de 4 m, mapa de 384×384
  (~1,5 km), gerada por seed com padrões urbanos e pontos de interesse
  fixos; streaming de chunks de 32×32 células (128 m) em raio 2
  (até 25 chunks na cena) com LODs, fila com orçamento por frame e
  fallback em memória a partir da seed.
- **Gameplay:** voo arcade (bater asa, planar, mergulhar), pouso e
  caminhada no chão/telhado/varanda, fome/energia, comidas com setas de
  radar, pontos por cocô em pedestre/carro, pedestres, tráfego com freio
  em zebra, bandos de bots, save por cidade, áudio procedural, pausa.
- **Controles:** teclado (A/D vira, W/S mergulha/sobe, Espaço bate asa,
  E pousa/decola, F cocô, C cisca, Esc/P pausa, M som), câmera orbital
  com ângulo preservado em voo (build 41) e realinhamento suave ao
  voltar a andar no chão (build 42), zoom por roda/pinça, controles
  touch widescreen em paisagem (joystick + Bater asas grande, Cocô,
  Pouso, Ciscar) e controle via Gamepad API (build 48). Bater asa é
  empuxo na direção do bico: pra cima sobe acelerando pouco, reto
  acelera padrão, pra baixo acelera muito.
- **33 modelos GLB autorais** com fonte única para jogo e menu de debug
  (atlas de paleta 256², AO em `COLOR_0`, variantes por coluna do atlas).
  Pedestre refeito (builds 39–40): textura pintada sobre UV por parte do
  corpo (12 roupas em tiles 512²), esqueleto próprio de 19 ossos com
  pesos axiais e clips autorais de marcha humana. Procedurais só em
  efeitos (cocô/splash, penas, Zzz, água/espuma e chão).
- **Ferramentas de debug:** overlay (` ou F9) e menu de modelos e
  animações (F2) consumindo os mesmos assets do jogo.
- **Infra:** build reproduzível com Bun (cache-busting por hash de
  conteúdo), restauração automática dos GLBs a partir de
  `referencias/*.glb.gz.b64`, suíte de testes em `bun:test`, checagem
  estática (`tsc --noEmit`), gerador/validador de cidades e deploy
  estático na Vercel a cada push na `main`.

### Builds 43–50 (depois da V1 inicial)

- **Cidade viva e legível (43–47):** avenidas largas e rotatórias
  quadradas, carros freando na faixa e parando na zebra, prioridade de
  quem chega primeiro no cruzamento; silhueta cinza da cidade distante
  com pré-leitura direcional/idle dos 144 chunks, histerese de raio e
  upload parcial de matrizes; minimapa centrado/girado com o rumo,
  mapa completo com arrastar/zoom e minimapa liso a cada frame.
- **Controles novos (48):** widescreen no celular, bater asa como
  empuxo no bico e suporte a controle (Gamepad API) com os botões da
  tela sumindo ao conectar.
- **Menu, cena e tutorial (49):** menu inicial Jogar/Modelos, escolha
  de pássaro em 3D animado, cena de entrada pulável + mini tutorial
  ação a ação, dicas de controle por contexto (teclas/joystick/botões
  do controle), ciscar na grama/terra com 25% de minhoca, pausa enxuta
  e copa de árvore/palmeira sem colisão.
- **Tela cheia e PWA (50):** botão ⛶ com trava em paisagem, manifesto
  instalável como app e service worker mínimo sem cache; tutorial no
  topo, fora do analógico.

### Histórico de desenvolvimento

O diário detalhado das builds 1–20 (V1 inicial, correções de controle,
passe gráfico low-poly, schema v2, modelos próprios, skinning) está em
[PLANO.md](PLANO.md). As builds 21–50 (faxina de pastas, pipelines de
modelos, pedestre refeito, câmera orbital, tráfego, silhueta,
controles, menu/tutorial e PWA) estão no histórico de commits e nas
descrições das PRs.

[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.42.0...HEAD
[1.41.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.41.0
[1.40.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.40.0
[1.38.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.38.0
[1.31.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.31.0
[1.30.4]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.30.4
[1.30.3]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.30.3
[1.30.2]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.30.2
[1.30.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.30.1
[1.30.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.30.0
[1.29.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.29.0
[1.37.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.37.0
[1.36.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.36.0
[1.35.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.35.1
[1.35.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.35.0
[1.34.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.34.0
[1.33.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.33.0
[1.32.4]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.32.4
[1.32.3]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.32.3
[1.32.2]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.32.2
[1.32.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.32.1
[1.32.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.32.0
[1.28.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.28.0
[1.27.2]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.27.2
[1.27.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.27.1
[1.27.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.27.0
[1.26.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.26.0
[1.25.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.25.1
[1.25.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.25.0
[1.24.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.24.0
[1.23.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.23.0
[1.22.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.22.0
[1.21.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.21.0
[1.20.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.20.0
[1.19.1]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.19.1
[1.19.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.19.0
[1.18.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v1.18.0
[0.1.0]: https://github.com/LuanRaabe/voo-livre/releases/tag/v0.1.0
