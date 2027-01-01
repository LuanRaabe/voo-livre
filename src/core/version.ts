// Etiqueta de versão visível no menu/debug: serve pro jogador confirmar
// no aparelho que está rodando o build novo (e não um bundle em cache).
// O hash vem do build (tools/build.ts injeta via define, calculado do
// conteúdo-fonte); fora do build (testes/dev) cai pra 'dev'.
// BUILD_NUMBER sobe a cada publicação que muda comportamento.
// VERSION é o SemVer derivado da contabilidade das builds 1–76
// (tabela no CHANGELOG.md); manter igual ao package.json. As builds
// 52–58 da galinha/dragão correram em branch paralela às builds
// 52–56 da main (v1.19.0–v1.22.0) e entram como o minor seguinte.
// A build 59 (v1.24.0) é a fila com espaçamento mais natural. A build 60
// (v1.25.0) é a caixa-d'água sempre redonda e o acesso ao teto com colisão.
// A build 61 (v1.25.1) são os bots determinísticos pela seed.
// A build 62 (v1.26.0) é o combo de acertos (multiplicador em acertos seguidos).
// A build 63 (v1.27.0, minor) separa Modo Livre × Modo História com a
// Cidade Grande fixa de 9,2 km de lado e save por modo, e corrige a cor
// lavada dos prédios e as varandas flutuando (branch dos modos, onde
// correu como builds 60/61; renumerada no merge, como as paralelas).
// A build 64 (v1.27.1, patch) é performance e materiais das skills (FrontSide, Lambert, sombra seletiva).
// A build 65 (v1.27.2, patch) é água, mar e nuvens pelo tamanho do mundo (skills).
// A build 66 (v1.28.0, minor) é vento nas copas, environment leve e progresso de boot (skills).
// As builds 67–68 da main são a comida no mapa (PR #31); a pilha
// da História correu em branch como builds 67–76 e foi renumerada
// pra 69–78 no merge (2026-12-28), sem colidir.
// A build 69 (v1.31.0, minor) é a primeira fatia jogável da
// história "A carta pra casa": acordar no Parque do Ninho, parceiro
// guiando ao correio, primeira carta entregue, memória e cor do
// bairro; História sem escolha de personagem (só pombo) e sem
// fome (energia fica); mudo sai do HUD pra pausa.
// A build 70 (v1.32.0, minor) dá corpo aos assets da história:
// correio dos pombos (GLB Hunyuan limpo + textura assada,
// pousável no Parque do Ninho), carta/envelope com lacre na pata
// e nas mãos, Dona Cida e neto nomeados no mundo e balão de fala
// preso aos personagens.
// A build 71 (v1.32.2, patch) reorganiza o catálogo do debug em
// grupos por assunto (Personagens, História com Dona Cida e neto,
// Cidade e props, Natureza, Comidas, Cena e efeitos, LODs por
// último) e a busca casa nome/grupo/id sem acento, sem deixar
// cabeçalho de grupo vazio.
// A build 72 (v1.32.2, patch) refaz a textura do correio no
// padrão lisinho da barraquinha de feira: região chapada por
// geometria, tile próprio no atlas, envelope nítido na placa.
// A build 73 (v1.32.3, patch) refaz o correio do mesmo jeito
// que os prédios: geometria construída por peças retas com
// canto vivo (sobrado, telhado, terraço pousável com mureta,
// pombal, placa com envelope, toldo, porta, vitrine, caixas
// azuis, faixa de buraquinhos) no atlas de paleta + AO — sai
// a superfície ondulada de massinha do GLB Hunyuan, que fica
// só em referencias/.
// A build 74 (v1.32.4, patch) regera o pombo bonitinho do
// mesmo jeito construído (loft liso por peças, atlas de paleta,
// rig próprio de 9 ossos nos mesmos pivôs) — SÓ no menu de
// debug, pra comparar com o pombo atual lado a lado; o jogo
// segue com o modelo do Hunyuan até aprovação.
// A build 75 (v1.33.0, minor) filtra tudo no mapa: ao abrir o
// mapa completo pelo minimapa dá pra ligar/desligar missões,
// comida (só Livre), ninho e correio, parceiro e pontos de
// interesse; o minimapa mostra o essencial do filtro ativo e a
// missão atual sempre (com nome e distância no mapa completo).
// Base do Freebuff: categorias da PR #35 e comida no mapa da
// PR #31, adaptadas pra branch da História.
// A build 76 (v1.34.0, minor) redesenha o mapa da História
// como ilha: Cidade Grande gordinha de costa irregular
// assimétrica (contorno v5 aprovado pelo Luan), praia e
// calçadão em volta, mar como fronteira, distritos (Parque do
// Ninho+Correio, residencial, comercial/feira, industrial do
// gato, orla/píer) e três ilhas adjacentes maiores — Descanso,
// Ninho final e Farol. Lugares reservados e a fatia jogável
// reposicionados; Modo Livre intacto.
// A build 77 (v1.35.0, minor) foca nas construções dos
// distritos da ilha, construídas por peças como o correio:
// casas/sobrados do residencial (variantes de cor/telhado),
// lojas/mercado do comercial/feira, galpões/fábricas do
// industrial e o farol da Ilha do Farol (galeria pousável).
// Substituem o prédio genérico onde faz sentido (orla e torres
// do comercial seguem o kit), frente pra calçada, telhado
// pousável em degraus; dragão segue placeholder como está.
// A build 78 (v1.35.1, patch) corrige o pombo: sai a pena
// solta ao lado da cabeça, a borda da frente da asa fica lisa
// e arredondada e a de trás ganha primárias em leque; soma a
// simetria de geometria/skin da PR #36 (Copilot), renumerada
// pra não colidir com a pilha da História.
// A build 79 (v1.36.0, minor) é o piloto de relevo: altura por
// célula no grid da História (gerada fora do runtime), morro no
// Parque do Ninho (~14,5 m) e na Ilha do Farol (farol num platô
// a ~20,5 m), distrito construído achatado, costa descendo pra
// praia e pouso/andar seguindo o terreno. Modo Livre segue plano.
// A build 80 (v1.37.0, minor) mergeia a PR #35 do Freebuff
// renumerada (era build 69/v1.31.0 sobre main antiga): alfinetes
// no mapa completo (até 8, um ativo no HUD/minimapa, toque duplo
// remove) como categoria 'pins' dos chips da build 73, contraste
// escuro dos marcadores e seta de comida do radar sempre opaca.
// A build 81 (v1.37.1, patch) corrige os prints do aparelho:
// plano distante da silhueta atravessando o morro do parque
// (placas cinzas), parceiro como cubo placeholder (modelo
// montado antes do preload) e prédios distantes sem cor.
// A build 82 (v1.38.0, minor) leva o relevo pro Modo Livre:
// a seed sorteia o tipo (plano costeiro, colinas, morro no
// parque, encosta, vale), o bairro inteiro acompanha um campo
// de altura e parque/costa têm perfil próprio. A build 83
// (mesma v1.38.0, PR ainda aberta) aumenta a escala pro que o
// Luan pediu — morros e ladeiras de verdade: amplitude de
// 30-40 m, rua em ladeira com declive limitado, platô por lote
// (terraço) e carro inclinando nos dois eixos na ladeira.
// Plano e parâmetros em docs/RELEVO-LIVRE.md. História intacta.
// A build 84 (v1.39.0, minor) junta as PRs #41 e #42 numa
// branch só e troca o relevo suave por relevo ANGULAR: um
// motor só pros dois modos (world/relief.ts), mesas de patamar
// plano com rampa reta nos ângulos predefinidos 10/20/30/45/
// 60/90 graus, sem easing — rua em ladeira de 10°/20° com
// carro subindo e descendo, mais montanhoso longe da praia,
// distritos da História em morro e a Ilha do Ninho como
// montanha de terraços até ~58 m. O relevo faz parte do JSON
// do mapa (heights no manifest), gerado com a cidade.
// A build 85 (v1.39.1, patch) põe base em toda estrutura e
// faz a colisão ler a superfície exata da malha do chão.
// A build 86 (v1.40.0, minor) corrige a leitura do relevo:
// ele muda de bairro pra bairro — urbanização atenua (bairro
// em patamar plano, transição reta a 10° na divisa, morro
// forte a 20° só na periferia), praça sem montanha (miolo no
// máximo 1,5 m acima do bairro), casa no campo planifica o
// lote inteiro (quintal junto) e a base da árvore/palmeira
// vira redonda (a de prédio, aprovada, segue quadrada).
// A build 87 (v1.41.0, minor) traz os modelos procedurais do
// Procedural que o Luan colou no chat: pombo, corvo e gaivota por
// código (corpo facetado com cor por face, asa de 3 segmentos,
// cauda em leque de 11 penas, batida com dobra em Z), dirigidos
// pela mesma BirdPose do jogo e normalizados pra envergadura de
// cada espécie. Os GLBs do Hunyuan seguem no debug pra comparar.
// A build 88 (v1.41.1, patch) reduz o texto do menu principal
// igual à pausa da build 86: ações viram ícones (nome no
// aria-label/title), descrições saem da tela e só o essencial
// fica legível — título, nome do modo/ave/cidade e recorde/voos.
// A build 89 (v1.42.0, minor) integra as 7 animações novas do
// Procedural (HTML atualizado que o Luan mandou, original em
// referencias/aves-procedural-animacoes-original.html): banho, canto,
// cocô, mergulho, freada/flare, curva inclinada e olhar alerta,
// ligadas aos estados reais — mergulho no dive, curva no banking,
// freada no pouso, cocô no F, canto/banho/olhar no idle/chão.
// A build 90 (v1.43.0) só existiu no bundle publicado (dragão
// do Procedural, batida 2,3 Hz, câmera perto) e nunca subiu pra
// fonte/GitHub. A build 91 (v1.44.0, minor) reaplica a 90 e
// troca o sistema de animação das aves pelo updateBird do
// Canvas do Procedural de verdade: poses/tempos dele estado a
// estado, asa direita espelhada sem scale.x=-1, gestos antigos
// fora do idle; dragão com asa de 3 segmentos em Z.
// A build 92 (v1.44.1, patch) aposenta o que não é do Procedural:
// saem os modelos/animações antigos (GLBs Hunyuan das aves e
// do dragão, pombo construído, LODs de personagem e as
// entradas deles no debug); bots usam os modelos principais,
// igual ao jogador. Bicar é o ciscar dele (peck do Canvas,
// uma animação só — e o gesto idle de bicar, que caía num
// default vazio, agora toca). Galinha segue no modelo
// principal dela até a versão do Procedural chegar.
// A build 93 (v1.44.2, patch) troca a asa do dragãozinho pela
// do HTML novo do Procedural que o Luan trouxe: as 3 juntas já vêm
// dele (0,36 + 0,52 + 1,12, dobra em Z sanfona), sem a nossa
// adaptação da parte azul das builds 90–92. Modelo e animações
// seguem só os dele; bots no modelo principal.
// A build 94 (v1.44.3, patch) traz o Gato dos Telhados do
// HTML do Procedural que o Luan colou: modelo e as 9 animações
// dele (sleep em loaf com Zzz e um olho abrindo, idle, walk,
// run, jump, stretch com trava FK, look, roar/miar, startle)
// substituem o dragãozinho placeholder do gato na História —
// ele dorme na cumeeira do galpão do industrial e acorda
// (susto → espreguiça → olha) se o pombo chegar perto.
// Entrada própria no debug (grupo História), mesma fábrica.
// A build 95 (v1.45.0, minor) remove a escolha Centro/Orla no
// Modo Livre: fica uma cidade só, a ilha cercada de mar, com
// cartão fixo no menu e seed nova pelo botão de dados. Padrão/
// dados do Centro saem; save antigo dele não restaura. Os
// arquivos base de referencias/ também saem do repo — GLBs
// finais versionados direto em assets/.
// A build 96 (v1.45.1, patch) arruma a orla dos prints do
// Luan: faixa de areia bem maior (48 m em volta das ilhas dos
// dois modos), plana no nível do mar e tudo plano por vários
// metros atrás da praia antes do relevo subir; árvore/
// palmeira não nasce mais dentro da água nem na areia
// molhada; e quem nada fica com metade do corpo fora da água
// (superfície de nado a -0,12, dragão incluído).
// A build 97 (v1.45.2, patch) traz o zip 2: galinha do Procedural
// alinhada ao visualizador (pescoço articulado, bico com
// mandíbula, olhos com arco ao fechar e patas travadas no chão)
// e otimizações de chunk: chão reaproveitado ao subir de nível,
// material base em cache, mergeGeos com BufferAttribute tipado,
// prefetch de 5 chunks e orçamento de 1 chunk por frame.
// A build 98 (v1.45.3, minor) traz o zip 4: pedestres procedurais
// do Procedural, controles touch só com ícones, botão de acelerar
// (voo e corrida) com Shift, menu radial de ações e aviso de
// pouso por tipo de colisão.
// A build 99 (v1.45.4, patch) traz o zip 5: controles touch com
// 3 botões (Decolar/Pousar contextual, Acelerar e Ações com nome
// flutuante), D-pad do controle e teclas 1–4 para as ações, ajuda
// de controles na pausa e rotatórias 100% planas.
// A build 100 (v1.45.5, patch) traz o zip 6: o botão de controles
// na pausa abre um modal próprio por cima da pausa, com a lista
// de atalhos adaptada ao aparelho (teclado, controle Xbox/PS ou
// touch), ícones nos botões touch e destaque das teclas do teclado.
// A build 101 (v1.46.0, minor) traz o zip 13: duas criaturas
// jogáveis novas — o morcego (paira quase vertical e pendura de
// cabeça pra baixo embaixo de varandas/toldos/guarda-sóis) e o gato
// (corre rápido, pula e escala as paredes dos prédios) — e sons
// procedurais próprios por espécie e ação (voz, passo, asa, pairar,
// arranhão, ronronar etc.). O botão de controles do menu abre o
// modal de controles e a seção de cidade do menu fica oculta.
// A build 102 (v1.46.1, patch) traz o zip 16: câmera própria por
// espécie (distância no voo e no chão, altura do olhar), câmera
// colada atrás ao acelerar e na escalada do gato (plana na parede),
// e o gato pula a cena de entrada.
// A build 103 (v1.47.0, minor) traz o zip 21: presets de controle no
// modal (Padrão, Minimalista, Dois Analógicos), Inverter Y, Câmera
// volta ao acelerar, modo dois analógicos (direito acelera, freia/voa
// de ré e voa de lado no planeio, sem stall; paira em velocidade zero),
// teclado U/J/K/H e RT/LT analógicos + LB/RB do controle.
// A build 104 (v1.48.0, minor) traz o zip 25: frota procedural de
// veículos (hatch, sedan, SUV, van, mini caminhão e ônibus urbano) com
// setas, luz de freio e anti-colisão por comprimento; semáforos
// animados, placas PARE, zebras e rotatória como props do mapa; modo
// foto (esconde o HUD, pausa e salva PNG); ajustes de qualidade no
// menu (sombras, distância e tráfego); trânsito distante e buzina;
// poleiro recarrega energia mais rápido.
// A build 106 (v1.49.1, patch) traz o zip 36: prédios de distrito com
// altura natural (mais altos onde o lote pede) e malhas estáticas
// fundidas por material (menos draw calls), fumaça presa ao dono e
// removida ao descarregar o chunk, cache de material das placas de rua,
// ModelViewer criado só ao abrir o debug, alvo A/B da entrega sem
// sobrescrever alfinete manual e cache imutável no vercel.json.
// A build 107 (v1.49.2, patch) traz o zip 37: setas do alfinete e do
// radar viram SVG nítido, o toast sobe para 29% com z-index, os pontos
// da entrega só caem em célula seca e segura (com busca em espiral), e os
// props de rua (semáforos, PARE, faixas e rotatórias) são colocados na
// grade real de 4 m, só em cruzamentos de pista ('V'/'X') e nunca em
// areia, mar ou calçada.
// A build 108 (v1.50.0, minor) aplica os zips 38-48: térmicas sobre solo
// seco com força e deriva de vento, comida no topo real do telhado, contrato
// WorldQuery e cellAt tipado, EventBus/GameSystem/FixedTimestep/SessionState,
// carona no teto por OBB com referencial local, coordenador de missões,
// props agrupados por chunk (visibilidade e emissive dos semáforos limitados
// ao entorno) e 43 -> 28 GLBs (pedestre, galinha, carro e construções de
// distrito procedurais, com LOD procedural). Code splitting real: ModelViewer
// vira chunk carregado ao abrir o debug. Mantém as builds 104-107.
// A build 110 (v1.52.0, minor) corrige o caminho de geração de cidade para
// sempre aguardar o Worker quando há seed gerada, limita o JavaScript total
// do jogo a 2 MiB e fecha o ciclo de vida por chunk de sistemas urbanos.
export const VERSION = '1.51.0';
export const BUILD_NUMBER = 110;
const HASH = typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev';
export const BUILD_LABEL = `v${VERSION} · build ${BUILD_NUMBER} · ${HASH}`;
