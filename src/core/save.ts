// Save versionado, por cidade. Nesta V1 vive só na sessão (o espaço é
// estático, sem persistência); a estrutura já nasce pronta pra V2
// (ninho/progresso) e trocar de pássaro não apaga a cidade e vice-versa.
export interface CityProgress { bestScore: number; meals: number; poopHits: number; flights: number; }
export interface SaveData {
  version: 1;
  birdId: string;
  cityKey: string; // "pattern:seed"
  progress: Record<string, CityProgress>;
}
export class Save {
  data: SaveData = { version: 1, birdId: 'pombo', cityKey: 'orla:fortaleza-01', progress: {} };
  progressFor(cityKey: string): CityProgress {
    if (!this.data.progress[cityKey]) this.data.progress[cityKey] = { bestScore: 0, meals: 0, poopHits: 0, flights: 0 };
    return this.data.progress[cityKey];
  }
}
