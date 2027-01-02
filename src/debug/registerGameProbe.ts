import type { GameMode } from '../core/modes';
import type { RegisterGameProbeContext } from '../gameplay/gameRuntimeContext';
import type { createGameRuntime } from '../gameplay/gameRuntime';

export function registerGameProbe(context: RegisterGameProbeContext, runtime: ReturnType<typeof createGameRuntime>): void {
  (window as any).__vooLivre = {
  sleepNow: () => context.forceSleep(context.idle),
  state: () => ({
    mode: context.mode, swimming: context.swimmingNow, sleeping: context.idle.sleeping,
    gesture: context.idle.gesture, idleTime: context.idle.idleTime,
    orbitYaw: context.followCam.orbitYaw, orbitPitch: context.followCam.orbitPitch, zoom: context.followCam.zoom,
    x: context.flight.x, y: context.flight.y, z: context.flight.z, heading: context.flight.heading,
    species: context.species.id, model: context.bird?.kind || null, build: context.BUILD_LABEL,
    flapEnvelope: context.flapEnvelope, flapPhysics: context.flapPhysics, flapPhase: context.flapCycle.phase,
    startle: context.startleStep.factor, bonk: context.bonkStep.factor, speed: context.flight.speed,
    surface: context.collision ? runtime.surfaceWithCars(context.flight.x, context.flight.z, context.flight.y) : null,
  }),
  // Verificação instrumentada (build 32): entrar direto numa
  // cidade e teleportar pra cena de captura/medição, sem dirigir
  // o pássaro na mão. Só leitura de estado + reposicionamento.
  start: (patternId: string, birdId = 'pombo') => runtime.startGame({
    mode: patternId === context.STORY_MAP.patternId ? 'historia' : 'livre',
    birdId, patternId,
    seed: context.ALL_PATTERNS[patternId].officialSeed, generated: false,
  }, { skipIntro: true }),
  startMode: (mode: GameMode, birdId = 'pombo') => runtime.startGame(mode === 'historia'
    ? { mode, birdId, patternId: context.STORY_MAP.patternId, seed: context.STORY_MAP.seed, generated: false }
    : { mode, birdId, patternId: 'orla', seed: context.PATTERNS.orla.officialSeed, generated: false },
    { skipIntro: true }),
  gameMode: () => context.currentSel?.mode ?? null,
  storyMarkers: () => context.storyMarkers.markers,
  story: () => ({
    progress: context.storyProgress, partnerVisible: context.partner.visible,
    partner: { x: context.partner.x, y: context.partner.y, z: context.partner.z, landed: context.partner.landed },
    cardOpen: context.storyCard.cardOpen,
    gato: context.storyAssets.catState(),
    saturation: (context.renderer.domElement as HTMLElement).style.filter,
  }),
  // Build 49: cena/tutorial/ciscar/menu inicial inspecionáveis.
  intro: () => ({ active: context.intro.active, t: context.intro.t, hasFlownOnce: context.hasFlownOnce }),
  skipIntro: () => { runtime.finishIntro(); return context.intro.active; },
  tutorial: () => ({ active: context.tutorial.active, step: context.tutorial.currentId }),
  peck: () => { runtime.tryPeck(); return { pecking: context.peckT >= 0, canPeck: runtime.canPeckNow(),
    cell: context.collision ? context.collision.cellAt(context.flight.x, context.flight.z) : null }; },
  menuScreen: () => context.menu.screen,
  device: () => context.input.device,
  teleport: (x: number, y: number, z: number, heading = 0) => {
    context.flight.x = x; context.flight.y = y; context.flight.z = z; context.flight.heading = heading;
    context.hovering = false; context.batHanging = false;
  context.prevFlight = { ...context.flight };
    context.followCam.resetOrbit();
    context.followCam.snap(x, y, z, heading);
    return { x, y, z, heading };
  },
  pause: () => { context.pauseGame(); return context.state.state; },
  resume: () => { context.resumeGame(); return context.state.state; },
  map: {
    open: () => { context.openMap(); return context.mapView.state(); },
    close: () => { context.closeMap(); return context.mapView.state(); },
    state: () => context.mapView.state(),
    pin: () => context.session.activePin >= 0 && context.mapPins[context.session.activePin] ? { ...context.mapPins[context.session.activePin] } : null,
    pins: () => context.mapPins.map(p => ({ ...p })),
    activePin: () => context.session.activePin,
    selectPin: (index: number) => { context.selectMapPin(index); return context.session.activePin; },
  },
  setQualityTier: (tier: number) => {
    context.quality.tier = Math.max(0, Math.min(5, tier));
    context.applyQuality(context.quality.settings);
    return context.quality.settings;
  },
  orbit: (yaw: number, pitch = 0, zoom = 1) => {
    context.followCam.orbitYaw = yaw; context.followCam.orbitPitch = pitch; context.followCam.zoom = zoom;
    context.followCam.endDrag();
  },
  // Validação instrumentada (build 31): FPS/draw calls/triângulos
  // do último render, qualidade, chunks, assets e NPCs. Só leitura.
  performance: () => {
    let objects = 0, meshes = 0, instancedMeshes = 0, instances = 0;
    const instancesByAsset: Record<string, number> = {};
    context.scene.traverse((o: any) => {
      objects++;
      if (o.isMesh) meshes++;
      if (o.isInstancedMesh) {
        instancedMeshes++;
        instances += o.count || 0;
        const key = o.name || '(sem nome)';
        instancesByAsset[key] = (instancesByAsset[key] || 0) + (o.count || 0);
      }
    });
    return {
      build: context.BUILD_LABEL,
      screen: context.state.state, mode: context.mode,
      city: context.currentManifest?.pattern || null,
      seed: context.currentManifest?.seed || null,
      gameMode: context.currentSel?.mode ?? null,
      mapCells: context.currentManifest?.size ?? null,
      mapMeters: context.currentManifest ? context.currentManifest.size * context.currentManifest.cellSize : null,
      chunksTotal: context.currentManifest ? (context.currentManifest.size / context.currentManifest.chunkCells) ** 2 : null,
      prefetchWindowChunks: context.streamer ? context.streamer.prefetchWindowChunks : 0,
      fps: context.fps,
      drawCalls: context.renderer.info.render.calls,
      triangles: context.renderer.info.render.triangles,
      points: context.renderer.info.render.points,
      lines: context.renderer.info.render.lines,
      pixelRatio: context.renderer.getPixelRatio(),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      quality: context.quality.settings,
      chunksActive: context.streamer ? context.streamer.activeCount : 0,
      chunksData: context.streamer ? context.streamer.dataMap.size : 0,
      chunksReady: context.streamer ? context.streamer.readyCount : 0,
      farCity: { boxes: context.farCity.boxCount, builtChunks: context.farCity.builtChunks },
      position: { x: context.flight.x, y: context.flight.y, z: context.flight.z },
      heading: context.flight.heading, speed: context.flight.speed,
      scene: { objects, meshes, instancedMeshes, instances, instancesByAsset },
      assetsLoaded: context.ASSET_NAMES.filter(name => context.assetLoaded(name)),
      assetsError: context.assetsError,
      fetchFallback: context.isFetchFallback(),
    };
  },
  npcs: () => ({
    cars: context.cars ? context.cars.snapshot() : [],
    pedestrians: context.peds ? context.peds.snapshot() : [],
    bots: context.bots ? context.bots.positions() : [],
  }),
  // Menu de debug (build 17): probe abre, troca modelo/animação/
  // vista e lê o estado sem clicar na tela inteira.
  debug: {
    open: async (model?: string, animation?: string) => {
      await context.openDebug(context.state.state === 'paused' || context.state.state === 'flying' ? 'paused' : 'menu');
      const mv = await context.ensureModelViewer();
      if (model) mv.select(model, animation);
      return mv.state();
    },
    close: () => { context.closeDebug(); return context.modelViewer?.state() ?? null; },
    select: async (model: string, animation?: string, variant?: string) =>
      (await context.ensureModelViewer()).select(model, animation, variant),
    setView: async (name: string) => (await context.ensureModelViewer()).setView(name),
    setPlaying: async (p: boolean) => { const mv = await context.ensureModelViewer(); mv.setPlaying(p); return mv.state(); },
    setSpeed: async (s: number) => { const mv = await context.ensureModelViewer(); mv.setSpeed(s); return mv.state(); },
    stepFrame: async () => { const mv = await context.ensureModelViewer(); mv.stepFrame(); return mv.state(); },
    state: () => context.modelViewer?.state() ?? null,
    models: () => context.DEBUG_MODELS.map(m => ({
      id: m.id, name: m.name, group: m.group, kind: m.kind,
      source: m.sourceId, asset: m.assetId || null, lod: !!m.lod,
      animations: m.animations.map(a => a.id),
      variants: m.variants.map(v => v.id),
    })),
  },
}
}
