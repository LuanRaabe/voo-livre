// Etiqueta de versão visível no menu/debug: serve pro jogador confirmar
// no aparelho que está rodando o build novo (e não um bundle em cache).
// O hash vem do build (tools/build.ts injeta via define, calculado do
// conteúdo-fonte); fora do build (testes/dev) cai pra 'dev'.
// BUILD_NUMBER sobe a cada publicação que muda comportamento.
// VERSION é o SemVer derivado da contabilidade das builds 1–61
// (tabela no CHANGELOG.md); manter igual ao package.json. As builds
// 52–58 da galinha/dragão correram em branch paralela às builds
// 52–56 da main (v1.19.0–v1.22.0) e entram como o minor seguinte.
// A build 59 (v1.24.0) é a fila com espaçamento mais natural; a
// build 60 (v1.25.0, minor) separa Modo Livre × Modo História com
// a Cidade Grande fixa de 9,2 km de lado e save por modo. A build
// 61 (v1.25.1, patch, nesta branch) corrige a cor lavada dos
// prédios e as varandas flutuando das capturas do Luan — o número
// colide com a build 61 da main (bots determinísticos); renumera
// no merge, como nas builds paralelas anteriores.
export const VERSION = '1.25.1';
export const BUILD_NUMBER = 61;
const HASH = typeof __BUILD_HASH__ !== 'undefined' ? __BUILD_HASH__ : 'dev';
export const BUILD_LABEL = `v${VERSION} · build ${BUILD_NUMBER} · ${HASH}`;
