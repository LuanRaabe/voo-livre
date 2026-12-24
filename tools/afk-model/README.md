# Pipeline AFK (build 23)

Converte os GLBs rigados pelo [afk.ai](https://afk.ai) nos modelos
**originais** (10.000 tri, sem redução) pros dados embutidos do
bundle (`src/afk/afkData.ts`). Sem fetch nem loader de GLB em
runtime: esqueleto, clips e pesos vão em base64 quantizado, e o
player é nosso (`src/afk/afkModel.ts`).

```
python3 tools/afk-model/build_afk.py   # gera src/afk/afkData.ts
```

Entradas (não alteradas): `referencias/afk/pombo-afk.glb` (bird,
19 clips, 55 ossos) e `referencias/afk/pedestre-afk.glb` (human,
193 clips, 66 ossos, 13,3 MB) — resolvidas na raiz do projeto ou
no repo irmão `../voo-de-pombo/`.

## Achados medidos

- **Malha idêntica à original** do Hunyuan (mesmos vértices/faces,
  diferença máxima 0,0 nos dois modelos). Por isso a pintura
  reaproveita os pipelines existentes: `paint_vertices`/`core_masks`
  (aves) e `paint_pedestre` por classes de cor (pedestre, variantes
  de roupa idênticas às do jogo).
- **Pombo AFK veio com os pesos quebrados**: todos os ossos de asa
  e pena têm massa de peso **zero**; o corpo ficou atribuído a
  ossos de rabo (`tail_1` ≈ 1.488) e bico (`mouth_upper` ≈ 424).
  No `Flap`/`Glide` a asa praticamente não mexe e no `Idle` não
  dobra pro flanco. Exportamos os pesos originais (variante
  "Como veio do AFK" no debug, evidência honesta) **e** pesos
  reparados por região (segmentação nossa + parâmetro ao longo do
  painel da asa; massa de asa reparada ≈ 1.776).
- **Desencontro de postura**: o esqueleto AFK assume asa
  horizontal/espalhada; nosso modelo tem asa levantada em V e
  corpo em pé. Sem correção, a dobra vira lâmina atravessando a
  cabeça. O runtime reposiciona o painel da asa pra linha
  ombro→ponta da cadeia de ossos (blend na raiz). Mesmo assim o
  voo AFK lê pior que o nosso sistema por código (corpo em pé,
  asa-placa); a dobra pousada fica plausível, porém volumosa.
- **Cabeça virada**: o AFK não endireitou a cabeça da referência;
  ela fica virada pra esquerda em quase todos os clips.
- **Pedestre AFK é ganho claro**: pesos grosseiros mas funcionais
  (dedos zerados), `Walk`/`Walk_Female`/`Jog` convincentes na
  proporção chibi. Recortamos 8 clips dos 193 (Walk, Walk_Female,
  Jog, Idle_A, Idle_Subtle, Idle_TalkingPhone, Sitting_Idle,
  Rest Pose) pra não inflar o bundle.
- **Transferência corvo/gaivota**: mesmos clips/esqueleto do
  pombo sobre as malhas atuais do jogo (união de triângulos de
  `generatedModel.ts`), só joints/weights embutidos. Funciona
  mecanicamente; gaivota sofre mais (painel maior/fino, pés
  grandes deformam em alguns clips).

## Compressão dos clips

- Trilhas de ossos sem peso e sem descendentes úteis (penas,
  dedos) e trilhas estáticas na pose de repouso são podadas:
  ave 456/608 trilhas, pedestre 177/200 (nos 8 clips).
- Chaves simplificadas por subdivisão recursiva com erro de
  interpolação ≤ 0,006 rad; medido após quantização: erro máximo
  0,70° (ave) / 0,48° (pedestre) contra os clips originais.
- Tempos `Uint16` ms, quaternions `Int16/32767`, translação
  `Int16/1000`, pesos `Uint8` (runtime renormaliza).
- Inverse bind matrices conferem com a inversa do repouso
  (erro ≤ 2,3e-5), então o runtime reconstrói a hierarquia e usa
  `Skeleton.calculateInverses()` em vez de embutir IBMs.
- `afkData.ts` ≈ 721 KB (base64); bundle total ver relatório da
  build 23.

## Onde cada coisa roda

- **Jogo**: só o pedestre AFK (Walk/Walk_Female por instância,
  Jog assustado, Idle_A + pulinho no cocô), com LOD de animação
  por distância/tier de qualidade e sombra só de perto.
- **Debug**: pombo AFK (19 clips, 2 variantes de peso),
  corvo/gaivota transferidos (19 clips) e pedestre AFK (8 clips,
  12 roupas), ao lado dos nossos modelos pra comparar.
- Jogador e bots **não** usam AFK — adoção espera veredito.
