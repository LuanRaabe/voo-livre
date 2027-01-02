import type { FlightState } from '../birds/flight';
import type { MenuSelection } from '../ui/menu';
import type { FollowCamera } from '../camera/followCamera';
import type { ModelViewer } from './modelViewer';

interface DebugLaunchOptions {
  search: string;
  hash: string;
  storyPatternId: string;
  patterns: Record<string, { officialSeed: string }>;
  startGame(selection: MenuSelection, options?: { skipIntro?: boolean }): Promise<void>;
  getFlight(): FlightState;
  setPreviousFlight(flight: FlightState): void;
  followCam: FollowCamera;
  pauseGame(): void;
  openDebug(returnTo: 'menu' | 'paused'): Promise<void>;
  ensureModelViewer(): Promise<ModelViewer>;
}

export function runDebugLaunchOptions(options: DebugLaunchOptions): void {
  const params = new URLSearchParams(options.search);
  if (params.has('cena')) {
    const cena = params.get('cena');
    const patternId = cena === 'historia' ? options.storyPatternId : 'orla';
    void options.startGame({
      mode: patternId === options.storyPatternId ? 'historia' : 'livre',
      birdId: params.get('ave') || 'pombo', patternId,
      seed: options.patterns[patternId].officialSeed, generated: false,
    }, { skipIntro: true }).then(() => {
      const flight = options.getFlight();
      const num = (key: string, fallback: number) => {
        const value = parseFloat(params.get(key) || '');
        return Number.isFinite(value) ? value : fallback;
      };
      flight.x = num('x', flight.x); flight.y = num('y', flight.y);
      flight.z = num('z', flight.z);
      flight.heading = num('heading', flight.heading);
      options.setPreviousFlight({ ...flight });
      options.followCam.resetOrbit();
      options.followCam.snap(flight.x, flight.y, flight.z, flight.heading);
      if (params.has('pausa')) options.pauseGame();
    });
  }
  if (params.has('debug') || options.hash === '#debug') {
    void options.openDebug('menu').then(async () => {
      const viewer = await options.ensureModelViewer();
      const model = params.get('model');
      if (model) viewer.select(model, params.get('anim') || undefined,
        params.get('variant') || undefined);
      const view = params.get('view');
      if (view) viewer.setView(view);
    });
  }
}
