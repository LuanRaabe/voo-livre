// Etiqueta de versão visível no menu/debug: serve pro jogador confirmar
// no aparelho que está rodando o build novo (e não um bundle em cache).
// O hash vem do build (tools/build.ts injeta via define, calculado do
// conteúdo-fonte); fora do build (testes/dev) cai pra 'dev'.
// BUILD_NUMBER sobe a cada publicação que muda comportamento.
export const BUILD_NUMBER = 14;
const HASH = typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev';
export const BUILD_LABEL = `build ${BUILD_NUMBER} · ${HASH}`;
