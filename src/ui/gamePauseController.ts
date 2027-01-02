import type { StateMachine } from '../core/state';
import type { Sound } from '../audio/sound';
import type { AchievementId } from '../gameplay/achievements';

interface GamePauseControllerOptions {
  state: StateMachine;
  sound: Sound;
  saveCurrentBest(): void;
  reportFreeMission(event: 'photo'): void;
  grantAchievement(id: AchievementId): void;
  getSpeciesId(): string;
  captureImage(): string;
}

export function createGamePauseController(options: GamePauseControllerOptions) {
  const pauseElement = document.getElementById('pause')!;
  const photoBar = document.getElementById('photo-bar')!;
  let photoMode = false;

  function syncMuteButton(): void {
    const button = document.getElementById('btn-mute-pause')!;
    button.setAttribute('aria-label', options.sound.muted ? 'Som: desligado' : 'Som: ligado');
    button.setAttribute('aria-pressed', String(options.sound.muted));
  }

  function pauseGame(): void {
    if (options.state.state !== 'flying') return;
    options.state.set('paused');
    options.saveCurrentBest();
    syncMuteButton();
    pauseElement.style.display = 'flex';
  }

  function resumeGame(): void {
    if (options.state.state !== 'paused') return;
    options.state.set('flying');
    pauseElement.style.display = 'none';
  }

  function enterPhotoMode(): void {
    if (options.state.state !== 'paused' && options.state.state !== 'flying') return;
    if (options.state.state === 'flying') pauseGame();
    photoMode = true;
    pauseElement.style.display = 'none';
    document.body.classList.add('photo-mode');
    photoBar.setAttribute('aria-hidden', 'false');
  }

  function exitPhotoMode(): void {
    if (!photoMode) return;
    photoMode = false;
    document.body.classList.remove('photo-mode');
    photoBar.setAttribute('aria-hidden', 'true');
    if (options.state.state === 'paused') pauseElement.style.display = 'flex';
  }

  function capturePhoto(): void {
    try {
      const link = document.createElement('a');
      link.href = options.captureImage();
      link.download = `voo-livre-${options.getSpeciesId()}-${Date.now()}.png`;
      options.reportFreeMission('photo');
      options.grantAchievement('photographer');
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.warn('Falha ao capturar foto:', error);
    }
  }

  document.getElementById('btn-resume')!.addEventListener('click', resumeGame);
  document.getElementById('btn-mute-pause')!.addEventListener('click', () => {
    options.sound.init();
    options.sound.muted = !options.sound.muted;
    syncMuteButton();
  });
  document.getElementById('btn-photo-mode')!.addEventListener('click', enterPhotoMode);
  document.getElementById('btn-photo-save')!.addEventListener('click', capturePhoto);
  document.getElementById('btn-photo-exit')!.addEventListener('click', exitPhotoMode);

  return {
    pauseGame,
    resumeGame,
    syncMuteButton,
    exitPhotoMode,
    get photoMode() { return photoMode; },
    set photoMode(value: boolean) { photoMode = value; },
  };
}
