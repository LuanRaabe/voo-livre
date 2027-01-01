// Missões curtas do Modo Livre (#30 / #35): objetivos simples que rotacionam
// e dão bônus de pontos ao completar, sem travar a exploração livre.
export type FreeMissionEvent = 'flyDist' | 'perch' | 'thermal' | 'bath' | 'photo' | 'land';

export interface FreeMission {
  id: string;
  label: string;
  event: FreeMissionEvent;
  target: number;
  progress: number;
  reward: number;
}

const POOL: Omit<FreeMission, 'progress'>[] = [
  { id: 'fly250', label: 'Voe 250 m pela cidade', event: 'flyDist', target: 250, reward: 25 },
  { id: 'land3', label: 'Faça 3 pousos suaves', event: 'land', target: 3, reward: 25 },
  { id: 'perch2', label: 'Pouse em 2 poleiros', event: 'perch', target: 2, reward: 30 },
  { id: 'thermal1', label: 'Suba em uma térmica', event: 'thermal', target: 1, reward: 25 },
  { id: 'bath1', label: 'Tome um banho refrescante', event: 'bath', target: 1, reward: 20 },
  { id: 'photo1', label: 'Tire uma foto no Modo foto', event: 'photo', target: 1, reward: 20 },
];

export class FreeMissionTracker {
  private index = 0;
  current: FreeMission;

  constructor() {
    this.current = { ...POOL[0], progress: 0 };
  }

  record(event: FreeMissionEvent, amount = 1): { completed: FreeMission; next: FreeMission } | null {
    if (this.current.event !== event) return null;
    this.current.progress += amount;
    if (this.current.progress < this.current.target) return null;
    const completed = { ...this.current };
    this.index = (this.index + 1) % POOL.length;
    this.current = { ...POOL[this.index], progress: 0 };
    return { completed, next: this.current };
  }
}
