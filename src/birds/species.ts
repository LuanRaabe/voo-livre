// Espécies como dados: espécie nova é uma entrada aqui, não código novo.
// Escala coerente com o mundo (build 6): envergadura final =
// wingspan*scale -> pombo ~0,91 m, corvo ~1,12 m, gaivota ~1,34 m
// (build 13: valores casados com os modelos gerados — corvo maior/
// robusto, gaivota de asas mais longas); pedestre ~1,73 m, carro
// 4,3 m. Arcade legível, não milimétrico.
// Build 56: galinha e dragãozinho viram personagens jogáveis —
// mesmo trilho de dados/física das aves (empuxo na direção do
// bico, build 48), parâmetros próprios declarados abaixo e
// modelo via adaptador em creatureModel.ts (kind 'criatura').
export interface Species {
  id: string; name: string; tagline: string;
  kind: 'ave' | 'criatura';
  walkSpeed: number;   // m/s andando no chão (ré = metade)
  bodyRadius: number;  // raio do corpo nas colisões dinâmicas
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
    id: 'pombo', name: 'Pombo', kind: 'ave', walkSpeed: 3.4, bodyRadius: 0.34, tagline: 'Equilibrado, dono da praça. Vive de pizza e batata frita.',
    cruise: 16, maxSpeed: 27, minSpeed: 8, turnRate: 1.15, flapPower: 7.5, sink: 1.15, staminaDrain: 8,
    diet: ['pizza', 'fritas', 'pipoca', 'fruta'], waterLanding: false, scale: 0.52, wingspan: 1.75,
    flapHz: 2.3, burstBeats: [4, 5], glideTime: [1.1, 1.6], // pombo: 14,5 rad/s do Canvas do Procedural (build 91; era 5,4 Hz, o "mosquito")
    colors: { body: 0x99a6b8, wing: 0x7a8799, head: 0x5b6b7f, neck: 0x1f9d7a, beak: 0x3a3a3a, tail: 0x4a5568, tip: 0x2d3748,
      belly: 0xd3dae4, covert: 0x8fa0b5, primary: 0x55647a, accent: 0x7a4fa3, eye: 0xe86a2a, leg: 0xd64550 },
    stats: { velocidade: 3, agilidade: 3, planeio: 3, fome: 3 },
  },
  {
    id: 'corvo', name: 'Corvo', kind: 'ave', walkSpeed: 3.4, bodyRadius: 0.34, tagline: 'Ágil e esperto. Come de tudo, sem frescura.',
    cruise: 18, maxSpeed: 31, minSpeed: 7, turnRate: 1.55, flapPower: 9, sink: 1.35, staminaDrain: 10,
    diet: ['pizza', 'fritas', 'pipoca', 'fruta', 'peixe', 'resto'], waterLanding: false, scale: 0.57, wingspan: 1.96,
    flapHz: 1.8, burstBeats: [3, 4], glideTime: [1.8, 2.4], // corvo: 11,2 rad/s do Canvas
    colors: { body: 0x2a2f3d, wing: 0x20242f, head: 0x262b38, neck: 0x403868, beak: 0x2e323d, tail: 0x1d212c, tip: 0x14161d,
      belly: 0x343a4c, covert: 0x39415a, primary: 0x191c26, accent: 0x5a4d8f, eye: 0x2b2118, leg: 0x23242a },
    stats: { velocidade: 4, agilidade: 5, planeio: 2, fome: 5 },
  },
  {
    id: 'gaivota', name: 'Gaivota', kind: 'ave', walkSpeed: 3.4, bodyRadius: 0.34, tagline: 'Rápida, plana pra sempre e pousa na água. Peixe é com ela.',
    cruise: 22, maxSpeed: 37, minSpeed: 10, turnRate: 0.85, flapPower: 6.5, sink: 0.65, staminaDrain: 6,
    diet: ['peixe', 'resto', 'fritas'], waterLanding: true, scale: 0.64, wingspan: 2.10,
    flapHz: 1.5, burstBeats: [2, 3], glideTime: [3.0, 4.0], // gaivota: 9,2 rad/s do Canvas, plana pra sempre
    colors: { body: 0xf4f6f8, wing: 0xc9d4dd, head: 0xffffff, neck: 0xf4f6f8, beak: 0xf2b134, tail: 0xe8edf1, tip: 0x2d3748,
      belly: 0xffffff, covert: 0xdbe4ec, primary: 0x2d3748, accent: 0xd64550, eye: 0x20242a, leg: 0xe8a0a8 },
    stats: { velocidade: 5, agilidade: 2, planeio: 5, fome: 3 },
  },
  {
    // Galinha rechonchuda de asinhas curtas: voo curto e
    // esforçado — empuxo fraco (flapPower 4,2 contra 7,5 do
    // pombo), cansa rápido (dreno 20, ~5 s de batida cheia) e
    // plana mal (sink 2,6, o pior do elenco). No chão rebola
    // devagar e cisca atrás de minhoca; adora pipoca (milho).
    id: 'galinha', name: 'Galinha', kind: 'criatura', walkSpeed: 2.3, bodyRadius: 0.32,
    tagline: 'Rechonchuda e esforçada. Voa pouco, cisca muito e adora pipoca.',
    cruise: 11, maxSpeed: 17, minSpeed: 7.5, turnRate: 1.35, flapPower: 4.2, sink: 2.6, staminaDrain: 20,
    diet: ['pipoca', 'fruta', 'fritas'], waterLanding: false, scale: 0.85, wingspan: 0.62,
    flapHz: 8.5, burstBeats: [6, 10], glideTime: [0.25, 0.6], // asinha curta: frenética, quase não plana
    colors: { body: 0xf7f2e8, wing: 0xd8c3a5, head: 0xf7f2e8, neck: 0xd92f3c, beak: 0xf29a24, tail: 0xd8c3a5, tip: 0x9fb0c0,
      belly: 0xfffaf0, covert: 0xe6d7bd, primary: 0x9fb0c0, accent: 0xd92f3c, eye: 0xf27a1a, leg: 0xf07d18 },
    stats: { velocidade: 2, agilidade: 3, planeio: 1, fome: 4 },
  },
  {
    // Dragãozinho quadrúpede de asas bem largas (build 58: asa
    // de volta ao tamanho normal do base, ~1,95 m planando, e
    // rig original de 11 ossos): voo forte (flapPower 10,5, o
    // maior do elenco) e planeio longo (sink 0,55, melhor que
    // a gaivota), dreno baixo. No chão anda de quatro com as
    // asas fechadas junto ao corpo. Come de tudo. bodyRadius
    // segue o corpo (a asa não colide).
    id: 'dragao', name: 'Dragãozinho', kind: 'criatura', walkSpeed: 3.0, bodyRadius: 0.46,
    tagline: 'Overpower: voo forte, planeio longo e nada como um peixe na água.',
    cruise: 20, maxSpeed: 34, minSpeed: 8, turnRate: 1.0, flapPower: 10.5, sink: 0.55, staminaDrain: 5,
    diet: ['pizza', 'fritas', 'pipoca', 'fruta', 'peixe', 'resto'], waterLanding: true, scale: 1, wingspan: 1.95,
    flapHz: 1.4, burstBeats: [2.5, 3.5], glideTime: [2.2, 2.6], // dragão do Procedural: 8,6 rad/s no fly do Canvas dele
    colors: { body: 0x43b45e, wing: 0x63c96f, head: 0x43b45e, neck: 0xf3e5b8, beak: 0x2e8f4e, tail: 0x2a9d7a, tip: 0x2a9d7a,
      belly: 0xf3e5b8, covert: 0x63c96f, primary: 0x2a9d7a, accent: 0xf6ead2, eye: 0xf27a1a, leg: 0x2e8f4e },
    stats: { velocidade: 5, agilidade: 5, planeio: 5, fome: 5 },
  },
  {
    // Morcego esguio: ágil, voo silencioso na horizontal, modo de
    // pairar quase vertical e pode se pendurar de cabeça pra baixo
    // embaixo de varandas, toldos e guarda-sóis.
    id: 'morcego', name: 'Morcego', kind: 'criatura', walkSpeed: 2.8, bodyRadius: 0.28,
    tagline: 'Esguio e ágil. Paira no ar e dorme de cabeça pra baixo.',
    cruise: 17, maxSpeed: 30, minSpeed: 6, turnRate: 1.75, flapPower: 8.6, sink: 1.1, staminaDrain: 7,
    diet: ['fruta', 'pipoca', 'resto'], waterLanding: false, scale: 0.88, wingspan: 1.25,
    flapHz: 2.4, burstBeats: [4, 6], glideTime: [1.5, 2.2],
    colors: { body: 0x352e42, wing: 0x4b3b5c, head: 0x352e42, neck: 0x5c506c, beak: 0xc97b8b, tail: 0x262030, tip: 0x262030,
      belly: 0x5c506c, covert: 0x4b3b5c, primary: 0x262030, accent: 0xc97b8b, eye: 0xf4c44e, leg: 0xc97b8b },
    stats: { velocidade: 4, agilidade: 5, planeio: 3, fome: 3 },
  },
  {
    // Gato dos Telhados jogável: não voa nem paira, mas corre muito
    // rápido, pula e escala as paredes dos prédios pelo lado de fora.
    id: 'gato', name: 'Gato', kind: 'criatura', walkSpeed: 6.4, bodyRadius: 0.30,
    tagline: 'Não voa, mas corre muito, pula alto e escala prédios.',
    cruise: 18, maxSpeed: 31, minSpeed: 7, turnRate: 1.55, flapPower: 9, sink: 1.35, staminaDrain: 8,
    diet: ['peixe', 'resto', 'pizza', 'fritas'], waterLanding: false, scale: 0.65, wingspan: 0.8,
    flapHz: 1.8, burstBeats: [3, 4], glideTime: [1.8, 2.4],
    colors: { body: 0xe88b3a, wing: 0xd97324, head: 0xe88b3a, neck: 0xf7f2e8, beak: 0xf09aa8, tail: 0xc9641b, tip: 0xf7f2e8,
      belly: 0xf7f2e8, covert: 0xd97324, primary: 0xc9641b, accent: 0x3ba86b, eye: 0x3ba86b, leg: 0xf7f2e8 },
    stats: { velocidade: 5, agilidade: 5, planeio: 1, fome: 4 },
  },
];
export const speciesById = (id: string) => SPECIES.find(s => s.id === id) || SPECIES[0];

