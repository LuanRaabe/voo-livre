// Conquistas engraçadas (#32) persistidas no localStorage.
export type AchievementId =
  | 'first_delivery'
  | 'race_win'
  | 'collector_5'
  | 'photographer'
  | 'bath_time'
  | 'thermal_rider'
  | 'perch_king'
  | 'nest_home'
  | 'macaw_friend';

export interface AchievementDef {
  id: AchievementId;
  title: string;
  bonus: number;
}

const CATALOG: Record<AchievementId, AchievementDef> = {
  first_delivery: { id: 'first_delivery', title: 'Correio Rápido', bonus: 40 },
  race_win: { id: 'race_win', title: 'Pombo Piloto (1º lugar!)', bonus: 60 },
  collector_5: { id: 'collector_5', title: 'Colecionador de Penas', bonus: 50 },
  photographer: { id: 'photographer', title: 'Fotógrafo Urbano', bonus: 30 },
  bath_time: { id: 'bath_time', title: 'Banho de Sol', bonus: 25 },
  thermal_rider: { id: 'thermal_rider', title: 'Mestre das Térmicas', bonus: 35 },
  perch_king: { id: 'perch_king', title: 'Rei do Poleiro', bonus: 25 },
  nest_home: { id: 'nest_home', title: 'Lar Doce Lar', bonus: 30 },
  macaw_friend: { id: 'macaw_friend', title: 'Amigo das Araras!', bonus: 80 },
};

const STORAGE_KEY = 'voo-livre:achievements';

export class AchievementTracker {
  private unlocked = new Set<AchievementId>();

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) for (const id of arr) this.unlocked.add(id as AchievementId);
      }
    } catch { /* ignore */ }
  }

  private save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.unlocked]));
    } catch { /* ignore */ }
  }

  unlock(id: AchievementId): AchievementDef | null {
    if (this.unlocked.has(id)) return null;
    this.unlocked.add(id);
    this.save();
    return CATALOG[id];
  }

  count(): number {
    return this.unlocked.size;
  }
}
