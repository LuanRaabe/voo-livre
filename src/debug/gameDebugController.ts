import type { StateMachine } from '../core/state';
import type { Input } from '../core/input';
import type { Menu } from '../ui/menu';
import type { ModelViewer } from './modelViewer';

interface GameDebugControllerOptions {
  state: StateMachine;
  input: Input;
  menu: Menu;
  assetsReady: Promise<void>;
}

export function createGameDebugController(options: GameDebugControllerOptions) {
  let returnTo: 'menu' | 'paused' = 'menu';
  let modelViewer: ModelViewer | null = null;
  let modelViewerLoad: Promise<ModelViewer> | null = null;

  async function ensureModelViewer(): Promise<ModelViewer> {
    if (!modelViewer) {
      if (!modelViewerLoad) {
        modelViewerLoad = import('./modelViewer').then(module => {
          modelViewer = new module.ModelViewer(document.body, closeDebug);
          return modelViewer;
        });
      }
      await modelViewerLoad;
    }
    return modelViewer!;
  }

  async function openDebug(nextReturnTo: 'menu' | 'paused'): Promise<void> {
    if (options.state.state === 'debug') return;
    await options.assetsReady;
    const viewer = await ensureModelViewer();
    returnTo = nextReturnTo;
    options.menu.setVisible(false);
    document.getElementById('pause')!.style.display = 'none';
    options.state.set('debug');
    viewer.open();
    options.input.clearPressed();
  }

  function closeDebug(): void {
    if (options.state.state !== 'debug') return;
    modelViewer?.close();
    if (returnTo === 'menu') {
      options.state.set('menu');
      options.menu.setVisible(true);
    } else {
      options.state.set('paused');
      document.getElementById('pause')!.style.display = 'flex';
    }
    options.input.clearPressed();
  }

  return {
    ensureModelViewer,
    openDebug,
    closeDebug,
    get modelViewer() { return modelViewer; },
    set modelViewer(value: ModelViewer | null) { modelViewer = value; },
  };
}
