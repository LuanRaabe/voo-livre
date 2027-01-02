import type { StoryProgress } from '../core/save';
import type { FlightState } from '../birds/flight';
import type { Collision } from '../world/collision';
import type { StoryMarkers } from './storyMarkers';
import type { StoryCard } from '../ui/storyCard';
import type { StoryPoint } from './story';

interface StoryMilhoGroup {
  name: string;
  add(object: any): void;
}

interface GameStoryControllerOptions {
  scene: { add(object: any): void; remove(object: any): void };
  getCanvas(): HTMLElement;
  isStory(): boolean;
  getProgress(): StoryProgress;
  getCollision(): Collision | null;
  getFlight(): FlightState;
  storyMarkers: StoryMarkers;
  storyCard: StoryCard;
  storyPoints: Record<string, StoryPoint>;
  isStoryStage(value: unknown): boolean;
  storyObjective(stage: string): { point: StoryPoint; text: string } | null;
  storySaturation(colorLevel: number): number;
  createMilhoGroup(): StoryMilhoGroup;
  createFoodModel(kind: 'fruta'): any;
  createFlag(color: number): any;
}

export function createGameStoryController(options: GameStoryControllerOptions) {
  let storyMilho: StoryMilhoGroup | null = null;

  function applyStorySaturation(): void {
    const canvas = options.getCanvas();
    canvas.style.transition = 'filter 2.5s ease';
    canvas.style.filter = options.isStory()
      ? `saturate(${options.storySaturation(options.getProgress().colorLevel).toFixed(2)})`
      : '';
  }

  function refreshStoryObjective(): void {
    const collision = options.getCollision();
    if (!options.isStory() || !collision) {
      options.storyCard.hideObjective();
      return;
    }
    const progress = options.getProgress();
    const stage = options.isStoryStage(progress.stage) ? progress.stage : 'acorda';
    const objective = options.storyObjective(stage);
    options.storyMarkers.setTarget(objective ? objective.point : null,
      (x, z) => options.getCollision()!.surfaceAt(x, z));
    if (!objective) {
      options.storyCard.hideObjective();
      return;
    }
    const flight = options.getFlight();
    const distance = Math.hypot(objective.point.x - flight.x, objective.point.z - flight.z);
    options.storyCard.setObjective(objective.text, distance, stage === 'entregar-carta');
  }

  function spawnStoryMilho(): void {
    const collision = options.getCollision();
    if (storyMilho || !collision) return;
    const point = options.storyPoints.neto;
    const y = collision.surfaceAt(point.x, point.z);
    storyMilho = options.createMilhoGroup();
    storyMilho.name = 'milho-na-janela';
    const foodModel = options.createFoodModel('fruta');
    foodModel.position.set(point.x, y + 1.2, point.z);
    storyMilho.add(foodModel);
    const colors = [0xe63946, 0xffd23f, 0x2a9d8f, 0xff8fab, 0x4cc9f0];
    for (let i = 0; i < 9; i++) {
      const flag = options.createFlag(colors[i % colors.length]);
      flag.position.set(point.x - 6 + i * 1.5, y + 4.6 - Math.sin(i / 8 * Math.PI) * 0.7, point.z);
      flag.rotation.x = Math.PI;
      storyMilho.add(flag);
    }
    options.scene.add(storyMilho);
  }

  function clearStoryMilho(): void {
    if (!storyMilho) return;
    options.scene.remove(storyMilho);
    storyMilho = null;
  }

  return { applyStorySaturation, refreshStoryObjective, spawnStoryMilho, clearStoryMilho };
}
