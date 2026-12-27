# Como publicar uma release

Cada release é uma tag `vX.Y.Z` na `main`. Ao subir a tag, o workflow
[`release.yml`](.github/workflows/release.yml) confere a versão, roda
typecheck + testes + validação das cidades, builda `dist-space/`, anexa o
zip jogável e cria a release no GitHub com as notas do
[`CHANGELOG.md`](CHANGELOG.md). O deploy de produção na Vercel acontece
separadamente, a cada push/merge na `main` (ver README).

## Versionamento

- **SemVer** (`X.Y.Z`) no `package.json` e nas tags:
  - `Z` (patch): correções sem mudança de comportamento planejado;
  - `Y` (minor): funcionalidade nova compatível (ave, cidade, mecânica);
  - `X` (major): quebra de save, schema ou escopo (ex.: V2).
- **`BUILD_NUMBER`** em `src/core/version.ts` sobe a cada publicação que
  muda comportamento — é a etiqueta que o jogador vê no menu/debug para
  confirmar que está no build novo (o hash do bundle vem do build).

## Passo a passo

1. **Verifique localmente** (o CI da release repete tudo, mas falhar cedo
   é mais barato):

   ```bash
   bun install
   bun run typecheck
   bun test
   bun run validate
   bun run build
   ```

2. **Atualize as versões**:
   - `package.json` → `"version": "X.Y.Z"`;
   - `src/core/version.ts` → `BUILD_NUMBER` +1 (se mudou comportamento).

3. **Atualize o `CHANGELOG.md`**: mova o que está em `[Não publicado]`
   para uma seção `## [X.Y.Z] - AAAA-MM-DD` (data do dia da publicação) e
   atualize os links de comparação no rodapé. As notas dessa seção viram
   o corpo da release — escreva para o jogador, não só para o dev.

4. **Commite e mescle na `main`** (direto ou via PR; o CI roda em ambos):

   ```bash
   git add package.json src/core/version.ts CHANGELOG.md
   git commit -m "release: vX.Y.Z (build N)"
   ```

5. **Crie e suba a tag** apontando para o commit já na `main`:

   ```bash
   git tag vX.Y.Z
   git push origin main --follow-tags
   ```

6. **Acompanhe o workflow** em
   [Actions → Release](https://github.com/LuanRaabe/voo-livre/actions/workflows/release.yml).
   Ao terminar, a release aparece em
   [Releases](https://github.com/LuanRaabe/voo-livre/releases) com o
   arquivo `voo-livre-vX.Y.Z.zip` (o conteúdo de `dist-space/`, jogável
   servindo a pasta com qualquer servidor estático, ex.: `bun run serve`).

## Se algo falhar

- **Tag ≠ `package.json`**: o workflow falha de propósito. Apague a tag
  (`git push origin :refs/tags/vX.Y.Z` e `git tag -d vX.Y.Z`), corrija a
  versão e recrie.
- **Seção ausente no CHANGELOG**: o workflow falha antes de criar a
  release. Adicione a seção da versão e recrie a tag no commit corrigido.
- **Testes/typecheck falhando**: corrija na `main` e recrie a tag — nunca
  publique release sem os checks verdes.
