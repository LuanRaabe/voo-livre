# Relevo angular — um motor pros dois modos (builds 84–86)

Histórico: a build 79 fez o piloto de relevo na História
(morro suave no Parque do Ninho e na Ilha do Farol), as
builds 82–83 levaram o relevo pro Modo Livre com campo suave
de ruído e morros de 30–40 m. A build 84 troca a linguagem:
o jogo tem estética de ângulos retos, então o relevo também —
**ângulos predefinidos, sem easing**. E junta as PRs #41
(correções de relevo/parceiro/silhueta) e #42 (relevo do
Livre) numa branch só. A build 85 põe base em toda estrutura.
A build 86 corrige a leitura (palavras do Luan): o relevo
muda **de bairro pra bairro** — a urbanização atenua dentro
da cidade, não tem montanha em praça, morro forte só na
periferia e, no campo, onde há casa o lote é planificado.

## A regra

Um motor só (`src/world/relief.ts`, `computeReliefHeights`)
pros dois modos, rodando dentro do gerador da cidade
(`src/world/generator.ts`). O resultado **faz parte do JSON
do mapa**: altura por célula no manifest (nível de 0,25 m,
RLE por linha — `src/world/terrain.ts` / `cityTypes.ts`),
gerada junto com o grid. Não é pós-processamento de build e
não é calculado em runtime: o jogo só lê, e pouso, carro,
pedestre, prédio, silhueta e mapa consomem a mesma conta
(`terrainHeightAt`, bilinear entre centros de célula).

## A peça: mesa de patamar com rampa reta

A peça básica é a **mesa**: patamar retangular plano no topo
e rampas retas descendo nos quatro lados num ângulo da
paleta fechada do Luan:

| Ângulo | Onde mora | Subida por célula de 4 m |
|---:|---|---:|
| 10° | Transição entre bairros da cidade, miolo de praça, teto da costa | 0,71 m |
| 20° | Transição encostando na periferia (morro forte, carro sobe/desce inclinado) | 1,46 m |
| 30° | Terraço alto da Ilha do Farol (campo, sem urbanização) | 2,31 m |
| 45° | Face baixa de montanha (terraços da Ilha do Ninho) | 4,00 m |
| 60° | Face alta de montanha, teto da costa da ilha montanhosa | 6,93 m |
| 90° | Degrau de terraço: patamar de lote contra a rua, com muro de arrimo desenhado | — |

Fora do patamar, altura = `H − distância × tan(ângulo)`:
uma reta até o chão, com quina viva onde a rampa encontra o
patamar. O campo é o **máximo** das mesas (nunca a soma —
somar rampas criaria ângulo fora da paleta) cortado por
tetos retos (mínimo de planos). Nenhuma etapa suaviza: sem
smoothstep, sem borra, sem limitador de declive relaxando
vizinhos. O chão do chunk usa `flatShading`, então patamar,
rampa e quina leem como polígono, igual ao resto do jogo.

## Urbanização: o relevo muda de bairro pra bairro (build 86)

A mesa é a matéria-prima (onde a terra quer subir); quem
manda na altura final dentro da cidade é a etapa de
**urbanização** do mesmo motor:

- A cidade é dividida em **bairros** (Livre: blocos de 48
  células = 192 m; História: 96 células = 384 m). Cada bairro
  urbanizado vira um **patamar plano** na altura que a terra
  pedia ali (mediana das mesas nas células urbanizadas),
  quantizada em **degraus de ~5,6 m** — um degrau é a subida
  de uma transição de 8 células a 10°.
- Dentro do bairro a rua é plana. A mudança de altura
  acontece só na **transição reta da divisa** entre bairros
  vizinhos: um degrau de diferença = rampa a **10° exatos**.
- **Morro forte só na periferia**: bairro de periferia (fundo
  da Orla longe da praia, borda do Centro, industrial e anel
  de fora da História) pode ficar **dois degraus** acima do
  vizinho — transição a **20°**, carro subindo inclinado.
- Quando a terra pede mais que isso no miolo, a urbanização
  **corta o excesso** (atenua) em vez de levantar o bairro de
  baixo. Mesa do miolo já nasce baixa e a 10°; mesa alta a
  20° só na periferia.
- **Praça não tem montanha**: parque acompanha o patamar do
  bairro, com o miolo no máximo **1,5 m** acima, a 10° a
  partir da borda.
- **No campo, casa planifica o lote inteiro**: casa/sobrado
  achata footprint + quintal (células de grama/especial em
  volta) no mesmo patamar, sem encostar em rua, calçada ou
  no lote do vizinho.
- Bloco sem urbanização (campo, mata, ilha adjacente) **não
  é planificado**: mantém o campo das mesas; só a faixa de
  transição encostando num bairro acompanha a divisa.

## Longe da praia é mais montanhoso

- **Orla**: teto reto de 10° a partir da avenida beira-mar
  limita a altura perto da areia; bairro perto da praia é
  baixo e o fundo da cidade (periferia) é o trecho de morro
  forte, com transição a 20°. Avenida no plano.
- **História**: teto reto de 10° conforme a célula se afasta
  do mar (distância à costa do gerador); na caixa da ilha
  montanhosa o teto sobe a 60°. Orla sul baixa, distritos do
  interior em degraus de bairro, industrial alto na periferia.
- **Centro** (sem praia): bairros em degraus, morro forte
  encostado numa borda, borda do mapa descendo em rampa reta.

## Modo Livre: tipo sorteado, mesas da seed

A seed sorteia o tipo (mesma ordem de sorteio das builds
82–83: mesma seed, mesmo tipo) e as mesas dele — retângulos
alinhados à grade, alturas e ângulos da paleta, em RNG
próprio pra não deslocar nenhum sorteio da cidade. A
urbanização transforma as mesas em degraus de bairro.

| Tipo | Onde sorteia | Mesas | Leitura |
|---|---|---|---|
| Plano costeiro | Orla | 3 rasas a 10° | Bairros baixos, contraste pequeno |
| Colinas | Orla, Centro | 6 baixas a 10° + 1 alta de periferia a 20° | Bairro em patamar, transição a 10° na divisa, 20° na periferia |
| Morro no parque | Orla, Centro | Principal baixa sobre o maior parque + periferia | Bairro do parque um degrau acima; praça acompanha o bairro |
| Encosta | Orla, Centro | Metade da cidade em mesa alta atenuada | Subida degrau a degrau nas divisas (na Orla, alto é pra dentro) |
| Vale fundo | Centro | Dois lados altos com vale plano no meio | Bairros sobem em degraus dos dois lados |

Seeds oficiais: Orla `fortaleza-01` = morro no parque (rua
até ~22 m no fundo/periferia, praia no plano); Centro
`centro-01` = colinas (rua até ~22 m na borda de morro
forte). O tipo e a altura máxima vão no manifest
(`relief: {type, label, maxHeight}`) e aparecem no cartão da
cidade e no título do mapa.

## História: mesas autorais, mesmo motor

`HISTORIA_MESAS` em `src/world/relief.ts`, coordenadas em
células do grid de 2.304. Distrito urbanizado vira degraus
de bairro (degrau de ~5,6 m, transição a 10°; industrial é
periferia, transição a 20°):

- **Residencial** noroeste: mesa de 12 m → bairros até ~11 m
  (a casa da Dona Cida fica no plano ao sul, onde a história
  acontece; casa/sobrado planifica o quintal junto).
- **Comercial** centro-leste: mesa de 10 m → bairros ~11 m.
- **Industrial** nordeste (periferia): mesa de 20 m →
  bairro alto de ~23 m, galpões do gato no topo.
- **Orla** sul: mesa rasa de 5 m → bairro de ~6 m.
- **Parque do Ninho**: mesa única e baixa (7 m) → praça da
  cidade a ~6 m, sem montanha; ninho e correio no plano
  baixo do norte.
- **Ilha do Descanso**: morro baixo de 12 m (sem urbanização).
- **Ilha do Farol**: terraços de 8/16/24 m (10°/20°/30°),
  farol no patamar do topo.
- **Ilha do Ninho (final): montanha de terraços** — patamares
  largos de 12 em 12 m (12/24/36/48/58 m) com riser reto a
  45° embaixo e 60° em cima, topo plano a 58 m pro ninho
  final, rocha acima de ~38 m e neve acima de ~52 m no chão
  do chunk, no mapa e no chão distante.

Rua, calçada e lote acompanham o patamar do bairro, cada
lote vira patamar (terraço de 90° com muro de arrimo; casa
planifica o quintal), e carro/pedestre/pouso seguem o
terreno como no Livre. Base de prédio segue quadrada
(aprovada); base de árvore/palmeira é **redonda** (canteiro
circular de terra, build 86).

## Regras que a validação cobra (`validateCity`)

Mesma regra pros dois modos: píer em 0; rua (V/X contra V/X)
nunca passa de 20° entre células vizinhas; terra nunca passa
de 60°; teto de 60 m. Costa (mar/areia) e píer têm perfil
próprio em reta: areia sobe da linha da água pro calçadão,
fundo do mar desce, deck em altura absoluta.

## Quem consome a altura

- **Chão do chunk**: segmentos por célula, vértice na altura
  bilinear, `flatShading` (faceta chapada). Chunk plano segue
  1 quad; chunk costeiro que só desce também segmenta
  (build 81).
- **Prédio/prop/comida/poleiro**: assentam na altura do ponto;
  lote em patamar ganha muro de arrimo até o chão mais baixo
  em volta (uma malha fundida por chunk).
- **Carro**: assenta na rua e inclina nos dois eixos
  (pitch na ladeira, roll no declive lateral), rodas e setas
  acompanham o declive no ponto delas.
- **Pouso/andar/ciscar**: `Collision.surfaceAt` lê o terreno;
  a rampa é contínua, então dá pra andar ladeira acima e
  pousar no patamar.
- **Silhueta distante**: caixa assenta no terreno com cor por
  tipo (build 81) e o chão distante usa o mínimo da
  vizinhança (`farGroundHeightAt`), então nunca atravessa
  morro nem terraço como placa.
- **Mapa/minimapa**: sombra de relevo + rocha/neve por altura.

## Performance

Altura mora no manifest (grid inteiro), não no chunk:
streaming não muda. A geração avalia cada mesa só na caixa de
influência dela (patamar + rampa), então a História de 5,3M
células com dezenas de mesas autorais continua na casa dos
segundos fora do runtime; no Livre são milissegundos e "nova
cidade" no navegador não trava. Manifest antigo sem alturas
segue plano — compatibilidade de graça.

## Próximos passos (se aprovar)

- **Escadaria/rua em zigue-zague** no riser da montanha e
  **rio no fundo do vale** (célula nova no schema).
- **Relevo escolhível no menu** (hoje é sorteio da seed; o
  plano já guarda tipo+mesas, virar seletor é UI).
- Muro de arrimo com textura/degrau desenhado no terraço de
  parque e no riser da montanha.
