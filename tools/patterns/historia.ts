// Padrão História (build 59): a Cidade Grande, mapa fixo do modo
// principal. 1.152x1.152 células de 4 m = 4.608 m de lado,
// 36x36 chunks — 3x o lado e 9x a área das cidades do Modo Livre.
//
// Layout autoral (posições em src/world/generator.ts, seção
// "historia"): mar e orla ao norte com píer e farol, centro denso
// de prédios altos no meio, bairros residenciais ao redor, um
// parque enorme ao sul onde fica o ninho reservado, mercado,
// feira e praças espalhados pros pontos de missão futuros.
// Gerado UMA vez (bun tools/generate-city.ts historia) e servido
// como JSON fixo: não entra na escolha de cidade do Modo Livre
// nem ganha seed nova.
export const HISTORIA = {
  id: 'historia', name: 'Cidade Grande', officialSeed: 'historia-01',
  description: 'Mapa fixo do Modo História: orla, centro, bairros e o parque do ninho. 4,6 km de lado.',
  sky: '#8fd3f4', fog: '#bfe6f7', sun: '#fff3d6', ground: '#c9bfa5',
  pitch: 28, parkChance: 0.09, buildingChance: 0.88,
  size: 1152,
  palette: [0xf2e8cf, 0xe8dcc3, 0xf7f3e8, 0xdfe9ec, 0xf3d9c8, 0xcfe3dd, 0xf6e3e0, 0xe4ecd8, 0xdde8f2, 0xf6ead2],
  foods: ['peixe', 'pizza', 'fritas', 'fruta', 'pipoca', 'resto'],
};
