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
// A build 81 (v1.38.0, minor, Freebuff) troca o pombo do jogo por
// um modelo procedural estilizado (loft de anéis, penas
// individuais, cauda em leque, barras escuras, pescoço
// iridescente, olhos/bico/pernas) com cores por vértice COLOR_0,
// sem textura/UV/atlas, 1 material PBR e o mesmo rig de 9 ossos.
// A build 84 (v1.39.0, minor) ajusta esse gerador pra referência
// do Luan (azul-acinzentado claro, mancha rosa/teal no peito,
// barras azul-marinho, corpo mais rechonchudo, cauda curta) e
// gera o parceiro marrom/caramelo do mesmo código — asset
// próprio no jogo e no debug, sem tint por cima do cinza.
// A build 85 (v1.40.0, minor) sobe a definição dos polígonos
// do pombo e do parceiro pro nível da ilustração de asas
// abertas por cima: malha ~3x mais densa (10.126 tri), faceta
// plana com variação de tom por triângulo, penas com quilha
// em leque (10 primárias, 7 secundárias, 2 fileiras de
// coberteiras), cauda de 11 penas com faixa, barras em arco,
// iridescência em manchas e asa realinhada à convenção do rig
// (penas na borda de fuga no voo). LOD mantido (1.160 tri).
// A build 86 (v1.41.0, minor) refaz o CONTORNO da asa antes
// de qualquer detalhe (ordem do Luan: silhueta primeiro):
// envergadura ~20% maior, painel afinando pra ponta fina com
// borda de ataque lisa, primárias longas em leque bem aberto
// terminando em dedos separados, secundárias/coberteiras
// acompanhando e cauda em leque mais largo — pombo e parceiro.
// A build 87 (v1.42.0, minor) gera a folha de poses do pombo
// de referência (pousado frente/lado, voo batendo, planeio por
// cima, asa dobrada, ciscando, dormindo) e corrige corpo e
// asas guiado por ela: corpo longo em gota com peito fundo,
// cabeça pequena, colar iridescente no pescoço, asa-remo de
// corda larga com envergadura ~1,5x o comprimento, primárias
// largas em leque, cauda em leque de verdade (o giro das penas
// era invertido e elas se cruzavam) e dobra rente ao flanco
// própria do pombo/parceiro — silhueta primeiro, como pedido.
// A build 88 (v1.43.0, minor) refaz as ANIMAÇÕES do pombo e do
// parceiro guiada pelas poses de referência (o Luan: modelo
// ficando próximo, animações ainda muito distantes): batida com
// leque das primárias abrindo na descida e fechando na subida,
// torção (pronação/supinação) e varredura do ciclo, planeio em
// V suave com leque aberto, flare com leque/cauda de freio sem
// frenesi, andar com balanço de cabeça segurar-impulsionar,
// ciscada com golpe rápido e cauda levantada, dormir com cabeça
// recolhida no ombro e idle sacádico/coçar mais fundos. Só
// pombo/parceiro (flag pigeonAnim); corvo/gaivota intactos.
// A build 89 (v1.44.0, minor) aplica EXPLICITAMENTE a skill
// threejs-animation nas animações do pombo/parceiro: os ciclos
// (batida, planeio, pousado, caminhada, dormir) viraram
// AnimationClips com KeyframeTracks amostradas da matemática da
// build 88, tocados por um AnimationMixer por pássaro com
// crossfade entre estados, blend por peso (envelope/passo),
// timeScale (flapHz × flapRate), LoopOnce+clamp no dormir e
// clips compartilhados; o loop principal adotou
// renderer.setAnimationLoop. Pose nos frames-chave igual à da
// build 88 — muda quem toca, não o desenho. Só pombo/parceiro.
// A build 90 (v1.45.0, minor) refaz o CONTORNO de corpo e
// cabeça do pombo/parceiro (feedback do Luan na build 89: "o
// contorno não está correto, ainda falha o corpo e cabeça"),
// guiada pela folha de poses e provada em silhueta chapada
// lado/frente/cima antes/depois: linha central do corpo de
// ~43° pra ~28° (dorso em rampa rasa, peito vertical, barriga
// plana e baixa, perna curta), cabeça redonda e baixa fundida
// no pescoço grosso (sai o cone comprido no fim do tubo),
// bico curto apontando pra baixo, olhos dentro da silhueta,
// colar iridescente curto no alto do peito, cauda longa em
// cunha integrada ao dorso e dobra da asa mais rente ao
// flanco. Mesmo rig/pivôs/animações; corvo/gaivota intactos.
export const VERSION = '1.45.0';
export const BUILD_NUMBER = 90;
const HASH = typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev';
export const BUILD_LABEL = `v${VERSION} · build ${BUILD_NUMBER} · ${HASH}`;
