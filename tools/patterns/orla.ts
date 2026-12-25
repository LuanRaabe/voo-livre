// Padrão Orla (estilo Fortaleza): mar, píer, areia, calçadão, avenida
// beira-mar com canteiro, prédio alto na frente baixando pra dentro.
// Grid schema v2: célula de 4 m, quarteirão a cada 32 células (128 m).
export const ORLA = {
  id: 'orla', name: 'Orla', officialSeed: 'fortaleza-01',
  description: 'Praia, píer e mercado de peixe. Prédio alto na beira-mar, gaivota em casa.',
  sky: '#8fd3f4', fog: '#bfe6f7', sun: '#fff3d6', ground: '#d9c9a3',
  pitch: 32, streetSkip: 0.3, parkChance: 0.10, buildingChance: 0.86,
  palette: [0xf2e8cf, 0xe8dcc3, 0xf7f3e8, 0xdfe9ec, 0xf3d9c8, 0xcfe3dd, 0xf6e3e0, 0xe4ecd8, 0xdde8f2, 0xf6ead2],
  foods: ['peixe', 'resto', 'fritas', 'fruta', 'pipoca'],
};
