# Relevo no Modo Livre — plano, MVP (build 82) e morros/ladeiras (build 83)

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

Escala da build 83 (a build 82 era suave demais — colina de
6,5 m numa cidade de 1,5 km quase não se sente voando; o Luan
pediu morros e ladeiras de verdade): tipos de morro com
**30-40 m** de amplitude, rua em ladeira de 10-20% de grade e
bairro inteiro no topo. Plano costeiro segue baixo de propósito,
como contraste.

| Tipo | Onde sorteia | Amplitude base | Onda | Bônus de parque | Leitura |
|---|---|---:|---:|---:|---|
| Plano costeiro | Orla | 6 m | 800 m | +4 m | Cidade baixa, sobe devagar pra dentro; relevo mora na praia |
| Colinas | Orla, Centro | 44 m | 660 m | +10 m | Morros de ~30 m de bairro pra bairro, rua em ladeira |
| Morro no parque | Orla, Centro | 34 m | 600 m | +64 m (máscara larga) | Bairro sobe pro parque no topo, a 30-40 m |
| Encosta | Orla, Centro | 38 m | 800 m | +8 m | Um lado no alto (~40 m), outro embaixo; ladeira atravessando bairros |
| Vale fundo | Centro | 38 m | 720 m | +8 m | Vale fundo corta a cidade, bairros sobem 30 m+ dos lados |

Parâmetros vivos em `RELIEF_TYPES` (`src/world/relief.ts`):
amplitude do campo base, comprimento de onda do ruído e bônus
de morro em parque/praça. Direção da encosta/eixo do vale,
deslocamento e fase do ruído também saem da seed. O tipo e a
altura máxima vão no manifest (`relief: {type, label,
maxHeight}`) e aparecem no cartão da cidade no menu e no título
do mapa completo — trocar a seed troca o relevo, e dá pra saber
qual caiu antes de voar.

Seeds oficiais de hoje: Orla `fortaleza-01` = **Morro no
parque** (até ~30 m, rua até ~28 m); Centro `centro-01` =
**Colinas** (até ~33 m, rua até ~32 m).

## Como a altura é gerada (por célula)

1. **Campo base suave** — ruído de valor (fbm de 3 oitavas,
   hash inteiro determinístico) com onda de centenas de metros,
   moldado pelo tipo: rampa na encosta, distância ao eixo no
   vale, ondulação nas colinas. Rua, calçada, lote e especial
   acompanham o campo: **o bairro inteiro sobe junto**, então
   prédio não flutua nem enterra — ele assenta na altura do
   centro, como já fazia no piloto da História.
2. **Morro de parque** — máscara das células `P` borrada
   (raio por tipo, até 64 m, duas passadas) × bônus do tipo.
   Parque tem até ~48 m de lado: morro de 30 m só dentro dele
   seria penhasco, então o morro é do bairro e o parque é o
   topo; a encosta desce pelas ruas ao redor sem degrau.
3. **Platô por lote (terraço, build 83)** — o footprint de cada
   prédio achata na altura média do campo e fica fixo; rua e
   calçada seguem a ladeira e o entorno rampa até o platô.
   Platôs vizinhos são relaxados pra no máximo ~1,1 m de
   talude entre lotes. Prédio inteiro (tiles, colisão,
   silhueta) assenta num Y só — não flutua nem enterra.
4. **Costa (Orla)** — perfil próprio, fora do campo base:
   fundo do mar desce a partir da linha da água, areia sobe da
   água pro calçadão, avenida beira-mar fica baixa (o campo só
   entra pra dentro dela) e píer fica em 0 (deck é altura
   absoluta sobre a água).
5. **Borda do mapa** desce pra perto de 0, sem penhasco no
   limite do mundo.
6. **Limitador de declive + quantização** em níveis de 0,25 m:
   relaxação que aproxima vizinhos acima de 0,85 m por célula
   (~21% de grade), com costa/píer/platô fixos e o entorno
   rampando até eles. Garante o teto em qualquer seed.

Declive é regra de validação (`validateCity`): célula vizinha
de terra não pode diferir mais de 1,5 m (6 níveis) — ladeira
forte de bairro de morro, nunca penhasco; encostado em lote o
degrau é talude de terraço (teto de 2 m). Na História a regra
antiga continua (construído/pista exatamente em 0).

RNG próprio (`padrão:seed:relevo`): ligar o relevo **não
desloca nenhum sorteio existente** — mesma seed, mesma cidade,
agora com altura. Comida e poleiro nascem com o Y já somado ao
terreno (comida de telhado sobe junto com o prédio).

## Pouso, colisão e quem anda no chão

- `Collision.surfaceAt` já lia o terreno desde a build 79:
  pouso, andar, ciscar e queda seguem o morro.
- Caixa de prédio/prop assenta na altura do centro dela (build
  79); telhado/parapeito/varanda sobem junto.
- **Carro**: assenta na rua e inclina com a ladeira nos dois
  eixos (pitch na subida/descida, roll no declive lateral;
  build 83), rodas e setas acompanham o declive no ponto
  delas, e o teto dele é altura absoluta — pousar no teto em
  rua de morro funciona.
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

- **Muro de arrimo desenhado**: o platô por lote já existe
  (build 83) e o talude entre lotes é o chão rampando; desenhar
  muro/escada de verdade no degrau é o passo seguinte.
- **Rua em zigue-zague / escadaria** em encosta forte e
  **rio/córrego** no fundo do vale (água correndo pede célula
  nova no schema).
- **Relevo escolhível no menu** (hoje é sorteio da seed; o
  plano já guarda tipo+parâmetros, então virar seletor é UI).
- Espalhar o mesmo sistema pros distritos da História além do
  piloto (decisão separada — História é mapa autoral).
