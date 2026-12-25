// Padrão Centro: grade densa de ruas S V V S, avenidas largas com
// canteiro cruzando o centro, prédio bem alto, praças e praças de
// alimentação. Grid schema v2: célula de 4 m, pitch de 24 (96 m).
export const CENTRO = {
  id: 'centro', name: 'Centro', officialSeed: 'centro-01',
  description: 'Grid denso e prédio alto. Praça de alimentação em cada esquina, pombo em casa.',
  sky: '#a8d8f0', fog: '#cfe8f5', sun: '#ffedbe', ground: '#9aa0a3',
  pitch: 24, streetSkip: 0.3, parkChance: 0.07, buildingChance: 0.92,
  palette: [0xd8cfc0, 0xc9bfae, 0xe6ded2, 0xb8c4cc, 0xdcc7b8, 0xc4cfc0, 0xe8d5d0, 0xd5dde8, 0xe2d8c8, 0xcfd6da],
  foods: ['pizza', 'fritas', 'pipoca', 'fruta'],
};
