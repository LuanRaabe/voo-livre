# Como publicar uma release

O SemVer só muda quando uma release é preparada — pushes comuns em `main`
não alteram a versão. O workflow
[`prepare-release.yml`](.github/workflows/prepare-release.yml) abre um PR
de versão; depois do merge, [`release.yml`](.github/workflows/release.yml)
cria a tag `vX.Y.Z`, builda `dist-space/`, anexa o ZIP jogável e publica
as notas do [`CHANGELOG.md`](CHANGELOG.md). O deploy de produção na Vercel
acontece separadamente, a cada push/merge na `main` (ver README).

## Versionamento

- **SemVer** (`X.Y.Z`) no `package.json` e nas tags, incrementado no fluxo
  de preparação da release:
  - `Z` (patch): correções sem mudança de comportamento planejado;
  - `Y` (minor): funcionalidade nova compatível (ave, cidade, mecânica);
  - `X` (major): quebra de save, schema ou escopo (ex.: V2).
- **`BUILD_NUMBER`** em `src/core/version.ts` sobe quando uma mudança de
  comportamento é preparada; ele é a etiqueta que o jogador vê no
  menu/debug (o hash do bundle vem do build).

## Preparar uma release

1. Abra **Actions → Prepare release → Run workflow** na branch `main` e
   escolha `patch`, `minor` ou `major`.
2. O workflow atualiza `package.json`, `src/core/version.ts`, os testes
   que fixam a versão atual, o changelog e `.release-target`; roda
   typecheck, testes, validação das cidades e build; depois abre um PR de
   preparação da release.
3. Revise e mescle o PR. O push resultante em `main` faz `release.yml`
   validar a versão e as notas, criar a tag correspondente e publicar a
   release com o ZIP.
4. Se a publicação falhar depois do merge, reexecute o workflow **Release**
   no commit da `main`; ele retoma a criação sem duplicar uma release já
   publicada.

## Publicação manual

Se necessário, a publicação manual continua disponível: atualize a versão
no `package.json` e em `src/core/version.ts`, mova as notas de
`[Não publicado]` para `## [X.Y.Z] - AAAA-MM-DD`, atualize os links do
changelog, mescle as mudanças na `main` e envie a tag correspondente:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

O workflow de tag verifica se `package.json`, `src/core/version.ts` e o
changelog concordam antes de publicar.

## Se algo falhar

- **Versão ou changelog divergente**: o workflow falha de propósito;
  corrija os arquivos pela preparação da release e reexecute o fluxo.
- **Testes/typecheck falhando**: corrija na `main` e reexecute o workflow;
  nenhuma release é publicada antes dos checks verdes.
