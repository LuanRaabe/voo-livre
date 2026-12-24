// Espécies como dados: espécie nova é uma entrada aqui, não código novo.
// Escala coerente com o mundo (build 6): envergadura final =
// wingspan*scale -> pombo ~0,91 m, corvo ~1,12 m, gaivota ~1,34 m
// (build 13: valores casados com os modelos gerados — corvo maior/
// robusto, gaivota de asas mais longas); pedestre ~1,73 m, carro
// 4,3 m. Arcade legível, não milimétrico.
export interface Species {
  id: string; name: string; tagline: string;
  cruise: number; maxSpeed: number; minSpeed: number;
  turnRate: number; flapPower: number; sink: number; staminaDrain: number;
  // Ritmo da batida e do ciclo automático de vida (build 15/16):
  // frequência, batidas por rajada e segundos de planeio quando
  // voa sozinho (visual) ou nos bots. Com o botão segurado ele
  // bate sem parar e o ciclo não interrompe.
  flapHz: number; burstBeats: [number, number]; glideTime: [number, number];
  diet: string[]; waterLanding: boolean; scale: number; wingspan: number;
  colors: { body: number; wing: number; head: number; neck: number; beak: number; tail: number; tip: number;
    belly: number; covert: number; primary: number; accent: number; eye: number; leg: number };
  stats: { velocidade: number; agilidade: number; planeio: number; fome: number };
}
export const SPECIES: Species[] = [
  {
    id: 'pombo', name: 'Pombo', tagline: 'Equilibrado, dono da praça. Vive de pizza e batata frita.',
    cruise: 16, maxSpeed: 27, minSpeed: 8, turnRate: 1.15, flapPower: 7.5, sink: 1.15, staminaDrain: 8,
    diet: ['pizza', 'fritas', 'pipoca', 'fruta'], waterLanding: false, scale: 0.52, wingspan: 1.75,
    flapHz: 5.4, burstBeats: [4, 7], glideTime: [0.7, 1.4], // pombo: bounding clássico
    colors: { body: 0x99a6b8, wing: 0x7a8799, head: 0x5b6b7f, neck: 0x1f9d7a, beak: 0x3a3a3a, tail: 0x4a5568, tip: 0x2d3748,
      belly: 0xd3dae4, covert: 0x8fa0b5, primary: 0x55647a, accent: 0x7a4fa3, eye: 0xe86a2a, leg: 0xd64550 },
    stats: { velocidade: 3, agilidade: 3, planeio: 3, fome: 3 },
  },
  {
    id: 'corvo', name: 'Corvo', tagline: 'Ágil e esperto. Come de tudo, sem frescura.',
    cruise: 18, maxSpeed: 31, minSpeed: 7, turnRate: 1.55, flapPower: 9, sink: 1.35, staminaDrain: 10,
    diet: ['pizza', 'fritas', 'pipoca', 'fruta', 'peixe', 'resto'], waterLanding: false, scale: 0.57, wingspan: 1.96,
    flapHz: 3.9, burstBeats: [3, 5], glideTime: [0.9, 1.8], // corvo: batida lenta e funda
    colors: { body: 0x2a2f3d, wing: 0x20242f, head: 0x262b38, neck: 0x403868, beak: 0x2e323d, tail: 0x1d212c, tip: 0x14161d,
      belly: 0x343a4c, covert: 0x39415a, primary: 0x191c26, accent: 0x5a4d8f, eye: 0x2b2118, leg: 0x23242a },
    stats: { velocidade: 4, agilidade: 5, planeio: 2, fome: 5 },
  },
  {
    id: 'gaivota', name: 'Gaivota', tagline: 'Rápida, plana pra sempre e pousa na água. Peixe é com ela.',
    cruise: 22, maxSpeed: 37, minSpeed: 10, turnRate: 0.85, flapPower: 6.5, sink: 0.65, staminaDrain: 6,
    diet: ['peixe', 'resto', 'fritas'], waterLanding: true, scale: 0.64, wingspan: 2.10,
    flapHz: 3.3, burstBeats: [2, 4], glideTime: [1.6, 3.2], // gaivota: plana pra sempre
    colors: { body: 0xf4f6f8, wing: 0xc9d4dd, head: 0xffffff, neck: 0xf4f6f8, beak: 0xf2b134, tail: 0xe8edf1, tip: 0x2d3748,
      belly: 0xffffff, covert: 0xdbe4ec, primary: 0x2d3748, accent: 0xd64550, eye: 0x20242a, leg: 0xe8a0a8 },
    stats: { velocidade: 5, agilidade: 2, planeio: 5, fome: 3 },
  },
];
export const speciesById = (id: string) => SPECIES.find(s => s.id === id) || SPECIES[0];

