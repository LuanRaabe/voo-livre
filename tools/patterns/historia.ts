// Padrão História (build 59, ampliado na build 60, ilha na
// build 74): a Cidade Grande, mapa fixo do modo principal.
// 2.304x2.304 células de 4 m = 9.216 m de lado, 72x72 chunks —
// 6x o lado e 36x a área das cidades do Modo Livre.
//
// Layout autoral (src/world/generator.ts, "ilha da História"):
// uma ilha gigante gordinha de costa irregular assimétrica
// (contorno v5 aprovado pelo Luan em 2026-12-28) com praia em
// volta e o mar como fronteira — nada de formato quadrado.
// Distritos: Parque do Ninho + Correio no sudoeste verde,
// bairro residencial a noroeste, comercial/feira no
// centro-leste, industrial (galpões do gato) a nordeste e
// orla/píer ao sul. Três ilhas adjacentes maiores a leste/sul
// — Descanso, Ninho (final) e Farol — parque puro, chega
// voando sobre o mar.
// Gerado UMA vez (bun tools/generate-city.ts historia) e servido
// como JSON fixo: não entra na escolha de cidade do Modo Livre
// nem ganha seed nova.
export const HISTORIA = {
  id: 'historia', name: 'Cidade Grande', officialSeed: 'historia-01',
  description: 'Mapa fixo do Modo História: ilha gigante de costa irregular, distritos e três ilhas adjacentes. 9,2 km de lado.',
  sky: '#8fd3f4', fog: '#bfe6f7', sun: '#fff3d6', ground: '#c9bfa5',
  pitch: 28, parkChance: 0.09, buildingChance: 0.88,
  size: 2304,
  // Os três últimos são os cinzas do distrito industrial (build 74).
  palette: [0xf2e8cf, 0xe8dcc3, 0xf7f3e8, 0xdfe9ec, 0xf3d9c8, 0xcfe3dd, 0xf6e3e0, 0xe4ecd8, 0xdde8f2, 0xf6ead2, 0xb8bcc0, 0xa8b0b4, 0xc4b8a8],
  foods: ['peixe', 'pizza', 'fritas', 'fruta', 'pipoca', 'resto'],
};
