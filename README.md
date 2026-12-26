# Voo Livre

[![CI](https://github.com/LuanRaabe/voo-livre/actions/workflows/ci.yml/badge.svg)](https://github.com/LuanRaabe/voo-livre/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/LuanRaabe/voo-livre?label=release)](https://github.com/LuanRaabe/voo-livre/releases)

Jogo de voo de pássaro no navegador, inspirado em *Fly Like a Bird 3*, com arte e
código próprios. **Sempre singleplayer** (os outros pássaros são bots locais).

Stack: **TypeScript + Three.js** (Three, `GLTFLoader` e `SkeletonUtils` empacotados
a partir do npm pelo próprio build), menu/HUD em DOM puro e **Bun** para build,
testes e servidor local. Sem framework de UI e sem engine extra.

## O que já tem (V1 jogável)

- **3 aves jogáveis** com física, dieta e pontos fortes próprios:
  - **Pombo:** equilibrado; come pizza e batata frita.
  - **Corvo:** ágil; come de tudo.
  - **Gaivota:** rápida, plana muito e pousa na água; come peixe e resto de praia.
- **2 padrões de cidade:** **Orla** (estilo Fortaleza: praia, mar, píer, mercado de
  peixe) e **Centro** (grid denso, prédios altos, praças de alimentação).
- **Cidade em grid JSON (schema v2):** célula de 4 m, mapa de 384×384 (~1,5 km),
  gerada por seed com padrões urbanos e pontos de interesse fixos. Streaming de
  chunks de 32×32 células (128 m) em raio 2 (até 25 chunks na cena), com LODs.
- **Gameplay:** voo arcade (bater asa, planar, mergulhar), pouso e caminhada no
  chão/telhado/varanda, fome/energia, comidas com setas de radar, pontos por cocô
  em pedestre/carro, pedestres, tráfego com freio em zebra, bandos de bots,
  save por cidade, áudio procedural, pausa e controles touch (joystick + botões).
- **Fonte única de modelos:** jogo e menu de debug consomem os **mesmos 33 GLBs**
  (atlas de paleta 256², AO em `COLOR_0`, variantes por coluna do atlas). O
  pedestre (build 39, refeito do base Hunyuan; ossos/pesos refeitos na
  build 40) tem textura pintada sobre UV por parte do corpo (12 roupas em
  tiles 512²), esqueleto próprio de 19 ossos com pesos axiais e fronteira
  limpa braço×tronco (sem membrana de pipa em T-pose) e clips autorais de marcha humana (sola plana em contato, tronco ereto,
  cadência casada com a rua). Procedurais
  só em efeitos (cocô/splash, penas, Zzz, água/espuma e chão).

## Rodando do zero

Pré-requisito: ter o **[Bun](https://bun.sh)** instalado.

```bash
bun install          # instala three e ferramentas de tipo
bun run dev          # builda dist-space/ e serve em http://localhost:3000
```

Outros comandos:

```bash
bun run build        # gera dist-space/ (index.html + assets/ versionados por hash)
bun run serve        # serve dist-space/ já buildado (PORT=8080 opcional)
bun test             # roda a suíte de testes (restaura os GLBs antes se faltarem)
bun run typecheck    # checagem estática tsc --noEmit
bun run generate     # regenera data/cities/<padrão>/ a partir de seed + padrão
bun run validate     # valida os JSONs das cidades oficiais
bun run restore-assets # força restauração dos 33 GLBs em assets/ (--force)
```

Para publicar `dist-space/` em uma pasta externa de hospedagem, use
`SPACE_DIR=/caminho/da/pasta bun run build -- --publish` (ou só `SPACE_DIR`).

### Deploy na Vercel

O `vercel.json` da raiz fixa o build estático: framework `null` (Other),
`bun install --frozen-lockfile`, `bun run build` e saída em `dist-space/`.
Com o projeto da Vercel ligado a este repositório e a **Production Branch**
em `main`, todo push/merge na `main` gera um deploy de produção automaticamente.
A Vercel detecta o `bun.lock` e disponibiliza o Bun no ambiente de build; os
GLBs são restaurados de `referencias/*.glb.gz.b64` pelo próprio build, sem
depender de `assets/`, `node_modules/` ou `dist-space/` commitados.

### De onde vêm os arquivos binários?

Os binários `assets/*.glb` **não são commitados** (estão no `.gitignore`). Eles já
estão versionados comprimidos em `referencias/*.glb.gz.b64`; o script
`tools/restore-assets.ts` os decodifica automaticamente para `assets/` antes do
build e dos testes (`bunfig.toml` → `tests/setup.ts`). O `three` também sai do
pacote npm instalado — nenhum caminho externo de máquina é necessário.

## Controles

- **Teclado:** `A/D` inclina e vira · `W` mergulha / `S` sobe · segurar `Espaço`
  bate asa (soltar plana) · `Shift` mergulho rápido · `E` pousa/decola ·
  `F` cocô · `Esc`/`P` pausa · `M` som · `` ` `` ou `F9` overlay de debug ·
  `F2` menu de debug de modelos e animações.
- **Pousado:** `W` anda para frente, `S` ré. Parado por 2 minutos o pássaro dorme
  (sai Zzz); qualquer comando acorda.
- **Câmera:** arrastar na área livre orbita ao redor do pássaro e o ângulo fica
  onde o jogador deixar voando (build 41); pousado e parado também fica, mas ao
  voltar a andar no chão ela realinha suavemente pras costas do pássaro, com o
  zoom preservado (build 42). Roda/pinça dá zoom; toque duplo reseta.
- **Celular:** joystick virtual + botões Asa / Cocô / Pouso / Mergulho.

## Estrutura do código

```
src/
  main.ts          # boot e máquina de telas (menu → voo → pausa)
  config.ts        # números de tuning e orçamentos de performance
  core/            # loop, estados, input, qualidade, save, RNG, versão
  assets/          # preload/instancing dos GLBs e métricas
  birds/           # física de voo, chão, animação, idle, espécies, bots, modelo
  world/           # gerador, tipos da cidade, chunks, colisão, materiais, minimapa,
                   # carregamento de cidades (cityLoader) e ambiente/céu/nuvens
  gameplay/        # comida, fome, cocô, pedestres, carros, radar, colisão dinâmica,
                   # efeitos visuais do pássaro (efeitos.ts: penas, Zzz, blob, nado)
  camera/          # câmera em terceira pessoa e controles orbitais de ponteiro
  ui/              # menu, HUD, estilos, template HTML, controles touch
  debug/           # catálogo, visualizador de modelos e animações de debug
  audio/           # sons procedurais
data/cities/       # cidades oficiais pré-geradas (manifest + 144 chunks por padrão)
tools/             # build, servidor local, restore-assets, gerador/validador,
                   # gerador da cidade e pipelines Python atuais de GLB
tests/             # testes em bun:test
referencias/       # referências visuais, GLBs originais/compactados em .b64 e previews
```

## Releases

As versões publicadas ficam em
[Releases](https://github.com/LuanRaabe/voo-livre/releases), cada uma com o
build jogável (`dist-space/` zipado) anexado e notas extraídas do
[`CHANGELOG.md`](CHANGELOG.md). Publicar uma release é subir uma tag `vX.Y.Z`
na `main`: o workflow [`release.yml`](.github/workflows/release.yml) roda
typecheck + testes + validação, builda e cria a release automaticamente.
O processo completo (bump de versão, `BUILD_NUMBER`, changelog, tag) está
em [`RELEASE.md`](RELEASE.md).

## Documentos

- **[`CHANGELOG.md`](CHANGELOG.md):** mudanças notáveis por versão publicada.
- **[`docs/ARQUITETURA.md`](docs/ARQUITETURA.md):** visão técnica para quem vai
  mexer no código (grid schema v2, streaming de chunks, assets, build).
- **[`CONTRIBUTING.md`](CONTRIBUTING.md):** como preparar o ambiente, checks
  obrigatórios e convenções do código.
- **[`RELEASE.md`](RELEASE.md):** passo a passo de publicação de releases.
- **`PLANO.md`:** visão de design, decisões de arquitetura, formato do grid e
  **diário histórico de builds** (seções datadas citam ferramentas e pastas da
  época — várias delas foram removidas na faxina da build 34; o estado atual
  do projeto está sempre neste README).
- **`FILA-MODELOS.md`:** histórico e encerramento da fila de modelos 3D.
- **`propostas/` e `LICENSES.md`:** propostas de arquitetura iniciais e licenças.
