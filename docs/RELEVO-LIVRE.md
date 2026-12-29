# Relevo angular — um motor pros dois modos (build 84)

Histórico: a build 79 fez o piloto de relevo na História
(morro suave no Parque do Ninho e na Ilha do Farol), as
builds 82–83 levaram o relevo pro Modo Livre com campo suave
de ruído e morros de 30–40 m. A build 84 troca a linguagem:
o jogo tem estética de ângulos retos, então o relevo também —
**ângulos predefinidos, sem easing**. E junta as PRs #41
(correções de relevo/parceiro/silhueta) e #42 (relevo do
Livre) numa branch só.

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
| 10° | Rua em morro comum, teto da costa da Orla | 0,71 m |
| 20° | Ladeira forte (carro sobe/desce inclinado), teto da costa da História | 1,46 m |
| 30° | Encosta de parque (miolo sobe a partir da borda), topo da Ilha do Farol | 2,31 m |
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

## Longe da praia é mais montanhoso

- **Orla**: teto reto de 10° a partir da avenida beira-mar
  limita a altura perto da areia; mesa perto da praia também
  nasce baixa no sorteio, e uma mesa alta é garantida bem pra
  dentro. Avenida no plano, rua a ~30 m no interior.
- **História**: teto reto de 20° conforme a célula se afasta
  do mar (distância à costa do gerador); na caixa da ilha
  montanhosa o teto sobe a 60°. Orla sul baixa (6 m),
  distritos do interior em patamar alto.
- **Centro** (sem praia): mesas espalhadas, borda do mapa
  descendo em rampa reta de 20°.

## Modo Livre: tipo sorteado, mesas da seed

A seed sorteia o tipo (mesma ordem de sorteio das builds
82–83: mesma seed, mesmo tipo) e as mesas dele — retângulos
alinhados à grade, alturas e ângulos da paleta, em RNG
próprio pra não deslocar nenhum sorteio da cidade.

| Tipo | Onde sorteia | Mesas | Leitura |
|---|---|---|---|
| Plano costeiro | Orla | 3 rasas a 10° (até 8 m) | Contraste baixo |
| Colinas | Orla, Centro | 6 a 10°/20° (até 36 m) | Bairro em patamar, rua sobe reta e desce do outro lado |
| Morro no parque | Orla, Centro | Principal a 20° sobre o maior parque + secundárias | Bairro sobe pro parque; miolo do parque +30° |
| Encosta | Orla, Centro | Patamar de meia cidade a 34 m, rampa de 20° pelo meio | Ladeira atravessando os bairros (na Orla, alto é pra dentro) |
| Vale fundo | Centro | Dois patamares com vale plano no meio | Bairros sobem dos dois lados |

Seeds oficiais: Orla `fortaleza-01` = morro no parque (até
~33 m, rua até 30 m no interior); Centro `centro-01` =
colinas (até ~39 m, rua até ~34 m). O tipo e a altura máxima
vão no manifest (`relief: {type, label, maxHeight}`) e
aparecem no cartão da cidade e no título do mapa.

## História: mesas autorais, mesmo motor

`HISTORIA_MESAS` em `src/world/relief.ts`, coordenadas em
células do grid de 2.304:

- **Residencial** noroeste: patamar de 20 m a 10° (a casa da
  Dona Cida fica no plano ao sul, onde a história acontece).
- **Comercial** centro-leste: patamar de 18 m a 10°.
- **Industrial** nordeste: patamar de 28 m com ladeira forte
  de 20° — galpões do gato no topo.
- **Orla** sul: patamar raso de 6 m.
- **Parque do Ninho**: patamares aninhados de 8 m (10°) e
  16 m (20°); ninho e correio no plano baixo do norte.
- **Ilha do Descanso**: morro baixo de 12 m.
- **Ilha do Farol**: terraços de 8/16/24 m (10°/20°/30°),
  farol no patamar do topo.
- **Ilha do Ninho (final): montanha de terraços** — patamares
  largos de 12 em 12 m (12/24/36/48/58 m) com riser reto a
  45° embaixo e 60° em cima, topo plano a 58 m pro ninho
  final, rocha acima de ~38 m e neve acima de ~52 m no chão
  do chunk, no mapa e no chão distante.

Distrito construído não é mais achatado em 0: rua, calçada e
lote acompanham a mesa, cada lote de prédio vira patamar
(terraço de 90° com muro de arrimo), e carro/pedestre/pouso
seguem o terreno como no Livre.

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
