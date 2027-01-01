// Barramento tipado de eventos do jogo (Fase 2).
// Desacopla gameplay (entregas, corrida, colecionáveis, carona, térmicas)
// das reações (áudio, toasts do HUD, conquistas e missões curtas).

export interface GameEventMap {
  'delivery:picked': { x: number; z: number };
  'delivery:completed': { count: number; points: number };
  'collectible:picked': { total: number; points: number };
  'nest:rested': Record<string, never>;
  'race:ring': { ringIdx: number; totalRings: number; placement: number };
  'race:finished': { placement: number; points: number };
  'car:landed': { carId: number; points: number };
  'thermal:entered': { lift: number };
}

type Handler<T> = (payload: T) => void;

export class EventBus {
  private listeners = new Map<keyof GameEventMap, Set<Handler<any>>>();

  on<K extends keyof GameEventMap>(event: K, handler: Handler<GameEventMap[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler);
    return () => { set!.delete(handler); };
  }

  emit<K extends keyof GameEventMap>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    for (const fn of set) fn(payload);
  }

  clear(): void {
    this.listeners.clear();
  }
}
