// Etiqueta de versão visível no menu/debug: serve pro jogador confirmar
// no aparelho que está rodando o build novo (e não um bundle em cache).
// O hash vem do build (tools/build.ts injeta via define, calculado do
// conteúdo-fonte); fora do build (testes/dev) cai pra 'dev'.
// BUILD_NUMBER sobe a cada publicação que muda comportamento.
// VERSION é o SemVer derivado da contabilidade das builds 1–55
// (tabela no CHANGELOG.md); manter igual ao package.json.
export const VERSION = '1.19.0';
export const BUILD_NUMBER = 55;
const HASH = typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev';
export const BUILD_LABEL = `v${VERSION} · build ${BUILD_NUMBER} · ${HASH}`;
