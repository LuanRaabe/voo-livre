# Relevo no Modo Livre — plano e MVP (build 82)

O Modo Livre era uma folha plana: a seed sorteava rua, prédio e
prop nos eixos X/Z, e o Y era sempre 0. Este documento é o plano
pra geração levar os **3 eixos** em conta, e o MVP que já roda:
Orla e Centro nascem com relevo sorteado pela seed, História
intacta (segue o piloto autoral da build 79).

## A ideia em uma frase

A seed sorteia um **tipo de relevo** + parâmetros; o gerador
(`src/world/relief.ts`, chamado por `src/world/generator.ts`)
transforma isso num **campo de altura por célula** guardado no
manifest no mesmo formato do piloto da História (nível de
0,25 m, RLE por linha — `src/world/terrain.ts` /
`cityTypes.ts`). O jogo só lê: chão do chunk, prédio, prop,
carro, pedestre, pouso e mapa consomem a mesma conta
(`terrainHeightAt`, interpolação bilinear entre centros de
célula).

## Tipos de relevo

| Tipo | Onde sorteia | Amplitude base | Onda | Bônus de parque | Leitura |
|---|---|---:|---:|---:|---|
| Plano costeiro | Orla | 2,5 m | 760 m | +1,5 m | Cidade baixa, sobe devagar pra dentro; relevo mora na praia |
| Colinas suaves | Orla, Centro | 7 m | 600 m | +3 m | Ondulação larga de bairro pra bairro |
| Morro no parque | Orla, Centro | 4 m | 680 m | +10 m | Cidade mansa, parque vira morro pra pousar em cima |
| Encosta | Orla, Centro | 12 m | 840 m | +3 m | Um lado alto, outro baixo; voo de descida entre bairros |
| Vale | Centro | 10 m | 680 m | +3 m | Vale corta a cidade, bairros sobem dos dois lados |

Parâmetros vivos em `RELIEF_TYPES` (`src/world/relief.ts`):
amplitude do campo base, comprimento de onda do ruído e bônus
de morro em parque/praça. Direção da encosta/eixo do vale,
deslocamento e fase do ruído também saem da seed. O tipo e a
altura máxima vão no manifest (`relief: {type, label,
maxHeight}`) e aparecem no cartão da cidade no menu e no título
do mapa completo — trocar a seed troca o relevo, e dá pra saber
qual caiu antes de voar.

Seeds oficiais de hoje: Orla `fortaleza-01` = **Morro no
parque** (até ~10 m, rua até ~5,8 m); Centro `centro-01` =
**Colinas suaves** (até ~6,5 m).

## Como a altura é gerada (por célula)

1. **Campo base suave** — ruído de valor (fbm de 3 oitavas,
   hash inteiro determinístico) com onda de centenas de metros,
   moldado pelo tipo: rampa na encosta, distância ao eixo no
   vale, ondulação nas colinas. Rua, calçada, lote e especial
   acompanham o campo: **o bairro inteiro sobe junto**, então
   prédio não flutua nem enterra — ele assenta na altura do
   centro, como já fazia no piloto da História.
2. **Morro de parque** — máscara das células `P` borrada
   (raio de 28 m, duas passadas) × bônus do tipo. O morro nasce
   dentro do parque e a encosta desce até a calçada sem degrau.
3. **Costa (Orla)** — perfil próprio, fora do campo base:
   fundo do mar desce a partir da linha da água, areia sobe da
   água pro calçadão, avenida beira-mar fica baixa (o campo só
   entra pra dentro dela) e píer fica em 0 (deck é altura
   absoluta sobre a água).
4. **Borda do mapa** desce pra perto de 0, sem penhasco no
   limite do mundo.
5. **Borra leve final + quantização** em níveis de 0,25 m.

Declive é regra de validação (`validateCity`): célula vizinha
de terra não pode diferir mais de 1 m (4 níveis) — rua de
bairro, nunca penhasco. Na História a regra antiga continua
(construído/pista exatamente em 0).

RNG próprio (`padrão:seed:relevo`): ligar o relevo **não
desloca nenhum sorteio existente** — mesma seed, mesma cidade,
agora com altura. Comida e poleiro nascem com o Y já somado ao
terreno (comida de telhado sobe junto com o prédio).

## Pouso, colisão e quem anda no chão

- `Collision.surfaceAt` já lia o terreno desde a build 79:
  pouso, andar, ciscar e queda seguem o morro.
- Caixa de prédio/prop assenta na altura do centro dela (build
  79); telhado/parapeito/varanda sobem junto.
- **Carro** (novo): assenta na rua, inclina com a ladeira
  (amostra o terreno na frente/atrás) e o teto dele é altura
  absoluta — pousar no teto em rua de morro funciona.
- **Pedestre** já subia trilha de parque; corpo/alvo de cocô
  agora também leem o terreno.
- Silhueta distante assenta no terreno (prédio longe não
  flutua), chão distante segue o campo e o mapa/minimapa já
  tinham sombra de relevo (hillshade da build 79).

## Streaming e performance

- Altura mora no **manifest** (grid inteiro), não no chunk:
  pouso/colisão/mapa leem qualquer ponto sem esperar chunk, e
  o streaming de chunks não muda. Custo em disco: RLE por linha
  — cidade com relevo tem mais linhas distintas que a plana,
  mas continua na casa das dezenas de KB no manifest de 384².
- Chão do chunk com relevo ganha segmentos por célula
  (32×32 vértices) em vez de 1 quad: ~27 mil vértices nos 25
  chunks ativos, sem draw call nova. Chunk plano (mar aberto,
  História fora do piloto) segue 1 quad.
- Geração: campo + duas borras em 384² são milissegundos;
  "nova cidade" no navegador não trava.
- Sem altura no manifest (save/manifest antigo), tudo volta a
  ser plano — compatibilidade de graça.

## O que o MVP não faz (próximos passos, se aprovar)

- **Terraço por quarteirão**: hoje o lote acompanha a encosta
  suave; um passo além é achatar cada quarteirão num platô com
  muro de arrimo entre níveis (leitura mais "cidade de morro",
  custo em desenho de muro/escada).
- **Rua em zigue-zague / escadaria** em encosta forte e
  **rio/córrego** no fundo do vale (água correndo pede célula
  nova no schema).
- **Relevo escolhível no menu** (hoje é sorteio da seed; o
  plano já guarda tipo+parâmetros, então virar seletor é UI).
- Espalhar o mesmo sistema pros distritos da História além do
  piloto (decisão separada — História é mapa autoral).
