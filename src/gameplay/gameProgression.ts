import type { AchievementId } from './achievements';
import { AchievementTracker } from './achievements';
import type { EventBus } from '../core/eventBus';
import type { SessionState } from '../core/sessionState';
import type { Hunger } from './hunger';
import type { Sound } from '../audio/sound';
import type { Hud } from '../ui/hud';
import { FreeMissionTracker } from './freeMissions';

type FreeMissionEvent = 'flyDist' | 'perch' | 'thermal' | 'bath' | 'photo' | 'land';

interface GameProgressionOptions {
  events: EventBus;
  session: SessionState;
  sound: Sound;
  getHud(): Hud;
  getHunger(): Hunger;
  getSimTime(): number;
  saveCurrentBest(): void;
}

export function createGameProgression(options: GameProgressionOptions) {
  const achievements = new AchievementTracker();
  const freeMissions = new FreeMissionTracker();

  function grantAchievement(id: AchievementId): void {
    const def = achievements.unlock(id);
    if (!def) return;
    options.session.score += def.bonus;
    options.sound.ding();
    options.getHud().toast(`Conquista: ${def.title} (+${def.bonus})`, options.getSimTime());
  }

  function reportFreeMission(event: FreeMissionEvent, amount = 1): void {
    const res = freeMissions.record(event, amount);
    if (!res) return;
    options.session.score += res.completed.reward;
    options.sound.ding();
    options.getHud().toast(
      `Missão concluída (+${res.completed.reward})! Próxima: ${res.next.label}`,
      options.getSimTime(),
    );
  }

  const toast = (message: string) => options.getHud().toast(message, options.getSimTime());
  options.events.on('delivery:picked', () => {
    options.sound.ding();
    toast('Carta pega! Leve até o ponto B verde (+50)');
  });
  options.events.on('delivery:completed', ({ points }) => {
    options.session.score += points;
    options.sound.ding();
    toast(`Carta entregue! (+${points}) Nova rota marcada!`);
    grantAchievement('first_delivery');
  });
  options.events.on('collectible:picked', ({ total, points }) => {
    options.session.score += points;
    options.sound.ding();
    toast(`Pena rara coletada! (+${points} · ${total} no total)`);
    if (total >= 3) grantAchievement('macaw_friend');
    if (total >= 5) grantAchievement('collector_5');
  });
  options.events.on('nest:rested', () => {
    const hunger = options.getHunger();
    hunger.energy = 100;
    hunger.hunger = Math.min(100, hunger.hunger + 20);
    options.sound.ding();
    toast('De volta ao ninho! Energia cheia (100%)');
    grantAchievement('nest_home');
  });
  options.events.on('race:ring', ({ ringIdx, totalRings, placement }) => {
    options.sound.ding();
    toast(`Anel ${ringIdx}/${totalRings} · ${placement}º lugar`);
  });
  options.events.on('race:finished', ({ placement, points }) => {
    options.session.score += points;
    options.sound.ding();
    toast(`Corrida concluída! ${placement}º lugar (+${points})`);
    if (placement === 1) grantAchievement('race_win');
  });
  options.events.on('car:landed', ({ points }) => {
    options.session.score += points;
    toast(`Carona no teto do carro! (+${points})`);
    options.sound.chirp();
    options.saveCurrentBest();
  });
  options.events.on('thermal:entered', () => {
    toast('Térmica! Subindo com o ar quente');
    reportFreeMission('thermal');
    grantAchievement('thermal_rider');
  });

  return { grantAchievement, reportFreeMission };
}
