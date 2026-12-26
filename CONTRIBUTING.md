# Contribuindo

Obrigado pelo interesse! Este é um projeto pessoal com escopo fechado e
decisões de design registradas em [PLANO.md](PLANO.md) — leia as
"Decisões fechadas" e "Fora de escopo" antes de propor mudanças grandes.
Issues e PRs pequenos (correções, performance, testes) são bem-vindos.

## Preparando o ambiente

Pré-requisito: [Bun](https://bun.sh). Nada mais — o `three` sai do npm e
os 33 GLBs são restaurados automaticamente de `referencias/*.glb.gz.b64`
pelo build e pelos testes.

```bash
bun install
bun run dev        # builda dist-space/ e serve em http://localhost:3000
```

## Antes de abrir o PR

Rode os mesmos checks do CI ([`ci.yml`](.github/workflows/ci.yml)):

```bash
bun run typecheck  # tsc --noEmit, strict
bun test           # suíte em bun:test
bun run validate   # valida os JSONs das cidades oficiais
bun run build      # build reproduzível em dist-space/
```

Checklist do PR:

- [ ] Checks acima passando localmente;
- [ ] Testes novos/atualizados para comportamento novo (a matemática do
      jogo vive em módulos puros, testáveis sem navegador);
- [ ] Entrada em `[Não publicado]` no [CHANGELOG.md](CHANGELOG.md);
- [ ] `BUILD_NUMBER` em `src/core/version.ts` incrementado **se** a
      mudança altera comportamento visível no jogo;
- [ ] Se mexeu em cidades: `bun run generate` + `bun run validate` e os
      JSONs regenerados commitados.

## Convenções do código

- **TypeScript strict**, sem `any` solto; módulos pequenos com matemática
  pura separada de Three.js/DOM (veja `src/birds/ground.ts` e
  `tests/controls.test.ts` como modelo).
- **Sem framework de UI, sem engine extra, sem dependência nova de
  runtime** — a única é `three`. Menu/HUD são DOM puro.
- **Sempre singleplayer**: nada de servidor, contas ou multiplayer; bots
  são locais.
- Comentários em português, só onde o porquê não cabe no código.
- Números de tuning e orçamentos de performance ficam em `src/config.ts`,
  não espalhados.

## Assets (GLBs)

- **Não commite binários em `assets/`** (está no `.gitignore`). A fonte
  versionada são os `referencias/*.glb.gz.b64`; `tools/restore-assets.ts`
  decodifica para `assets/` antes do build/testes.
- Mudou um modelo? Regener o `.b64` correspondente em `referencias/`
  (pipelines em `tools/assets-pipeline/`) e rode
  `bun run restore-assets` + `bun test`.
- Jogo e menu de debug (F2) consomem os **mesmos** GLBs — não crie cópia
  paralela de asset.

## Estrutura

O mapa de pastas está no [README](README.md#estrutura-do-código) e a
arquitetura (grid schema v2, streaming de chunks, colisão, qualidade
automática) em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

## Releases

Quem publica segue [RELEASE.md](RELEASE.md). Contribuidores não precisam
criar tag nem mexer em `package.json` — só manter o CHANGELOG e o
`BUILD_NUMBER` coerentes no PR.
