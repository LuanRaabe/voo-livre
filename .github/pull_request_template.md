## O que muda

<!-- Resumo curto da mudança e do porquê. Link de issue, se houver: Closes #N -->

## Checklist

- [ ] `bun run typecheck` passando
- [ ] `bun test` passando (com testes novos/atualizados para comportamento novo)
- [ ] `bun run validate` passando (se mexeu em cidades: `bun run generate` antes)
- [ ] `bun run build` passando
- [ ] Entrada em `[Não publicado]` no CHANGELOG.md
- [ ] `BUILD_NUMBER` incrementado em `src/core/version.ts` (se muda comportamento visível no jogo)
- [ ] Nenhum binário commitado em `assets/` (fonte versionada: `referencias/*.b64`)

## Como testar no jogo

<!-- Passos rápidos para ver a mudança rodando: bun run dev → escolha de ave/cidade → o que observar. Screenshots/vídeo ajudam. -->
