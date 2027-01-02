import type { GameSessionContext } from './gameRuntimeContext';
import type { MenuSelection } from '../ui/menu';

export function createGameSession(context: GameSessionContext) {
  return {
    async startGame(sel: MenuSelection, opts: { skipIntro?: boolean } = {}) {
  // Build 67: História é só o pombo, venha de onde vier a seleção.
  if (sel.mode === 'historia') sel = { ...sel, birdId: 'pombo' };
  context.sound.init();
  context.state.set('loading');
  context.$('loading').style.display = 'flex';
  await context.assetsReady; // GLBs prontos antes de ave/carros/pedestres
  context.menu.setVisible(false);
  // Dispose caprichado da cidade anterior
  if (context.streamer) { context.streamer.disposeAll(); context.streamer = null; }
  context.food.clear(); context.food.group.visible = sel.mode === 'livre';
  context.poop.drops.forEach(d => context.poop.group.remove(d.mesh)); context.poop.drops = [];
  if (context.peds) { context.peds.clear(); context.scene.remove(context.peds.group); }
  if (context.cars) { context.cars.clear(); context.scene.remove(context.cars.group); }
  if (context.streetProps) { context.streetProps.dispose(); context.scene.remove(context.streetProps.group); }
  if (context.thermals) { context.thermals.dispose(); context.scene.remove(context.thermals.group); }
  if (context.dogs) { context.dogs.clear(); context.scene.remove(context.dogs.group); }
  context.missions.dispose();
  context.carRide.reset();
  context.session.reset();
  if (context.bird) { context.bird.group.visible = false; context.scene.remove(context.bird.group); context.bird = null; }

  const manifest = sel.generated
    ? await context.ensureGeneratedCityAsync(sel.patternId, sel.seed) ?? await context.fetchManifest(sel.patternId)
    : await context.fetchManifest(sel.patternId);
  context.currentSel = sel; context.currentManifest = manifest;
  // Build 63 (modos): o tamanho do mundo segue o mapa (384 no Livre,
  // 2.304 na História) antes de montar colisão/streaming/silhueta.
  context.setCityCells(manifest.size);
  // Build 61: bots de chão sorteados pela seed da cidade.
  context.bots?.reseed(manifest.pattern + ':' + manifest.seed);
  context.species = context.speciesById(sel.birdId);
  context.save.setMode(sel.mode);
  context.save.modeData().birdId = sel.birdId;
  context.save.modeData().cityKey = sel.patternId + ':' + sel.seed;
  context.save.progressFor(context.save.modeData().cityKey).flights++;
  context.save.persist();

  context.worldEnv.rebuild(manifest);
  context.farCity.setManifest(manifest);
  context.collision = new context.Collision(manifest);
  context.streamer = new context.ChunkStreamer(context.scene, context.cityDataFor(sel, manifest), context.builder);
  // Mapa grande: pré-leitura em janela rolante ao redor do
  // jogador, nunca os 5.184 chunks de uma vez (build 59/60).
  context.streamer.prefetchWindowChunks = sel.mode === 'historia' ? context.CONFIG.prefetchWindowChunks : 0;
  context.streamer.onChange = () => { if (context.streamer && context.collision) {
    context.collision.rebuild(context.streamer.dataMap);
    // Sem comida no História (build 67): nada de sincronizar food.
    if (sel.mode === 'livre')
      context.food.sync(context.streamer.dataMap, (x, z, fy) => {
        const terr = context.collision!.terrainAt(x, z);
        // Comida de telhado (fy bem acima do terreno): encaixa no topo real do prédio via surfaceAt
        if (fy > terr + 2.0) {
          const surf = context.collision!.surfaceAt(x, z, fy + 6);
          return Math.max(terr, surf);
        }
        // Comida de chão: se cair dentro de uma construção, sobe para o topo
        const surf = context.collision!.surfaceAt(x, z, terr + 2.5);
        return Math.max(terr, surf);
      });
  } };
  // Silhueta distante: chunk que entra no 3D some da massa cinza, e a
  // massa monta incremental conforme a pré-leitura (direcional, fundo
  // em idle) entrega cada chunk — sem esperar o mapa inteiro.
  context.streamer.onChunkBuilt = (cx, cz, built) => context.farCity.setChunkBuilt(cx, cz, built);
  context.streamer.onChunkData = (chunk) => context.farCity.addChunk(chunk);
  // Chunk que ficou longe sai do cache e da silhueta (build 60).
  context.streamer.onChunksEvicted = (list) => context.farCity.removeChunks(list);
  context.streamer.prefetchAll(manifest.spawn.x, manifest.spawn.z, manifest.spawn.heading);
  context.storyMarkers.setManifest(manifest, (x, z) => context.collision!.surfaceAt(x, z));
  context.storyMarkerToastName = '';
  // Build 67: progresso da história vem do save do modo.
  context.storyProgress = sel.mode === 'historia'
    ? { ...context.defaultStoryProgress(), ...(context.save.data.historia.story ?? {}) }
    : context.defaultStoryProgress();
  context.clearStoryMilho();
  // Build 68: correio pousável + Dona Cida/neto + cartas no mundo.
  if (sel.mode === 'historia') {
    // Relevo (build 79): correio/farol assentam no platô do
    // terreno — modelo e caixas na mesma altura.
    context.collision.setExtraBoxes([
      ...context.correioBoxes(context.collision.terrainAt(context.CORREIO.x, context.CORREIO.z)),
      ...context.farolBoxes(context.collision.terrainAt(context.FAROL.x, context.FAROL.z)),
    ]);
    context.storyAssets.spawn((x, z) => context.collision!.terrainAt(x, z),
      context.storyProgress.delivered.length > 0);
    context.storyAssets.setLetterState(context.storyProgress.stage);
  } else {
    context.collision.setExtraBoxes([]);
    context.storyAssets.clear();
    context.speechBubble.hide();
  }
  context.peds = new context.Pedestrians(context.collision); context.scene.add(context.peds.group);
  context.cars = new context.Cars(context.collision); context.scene.add(context.cars.group);
  context.streetProps = new context.StreetPropsManager(context.collision); context.scene.add(context.streetProps.group);
  context.thermals = new context.ThermalSystem(context.collision); context.scene.add(context.thermals.group);
  context.dogs = new context.DogSystem(context.collision); context.scene.add(context.dogs.group);
  context.missions.attach(context.scene, context.collision, manifest.spawn.x, manifest.spawn.z);

  context.catClimb.active = false;
  context.catTrans.active = false;
  context.bird = context.createBirdModel(context.species); context.scene.add(context.bird.group);
  const sp = manifest.spawn;
  context.flight = context.newFlight(sp.x, sp.y, sp.z, sp.heading);
  context.flight.speed = context.species.cruise;
  context.mode = 'flying';
  if (context.isCat()) {
    const gyCat = context.collision.surfaceAt(sp.x, sp.z);
    context.flight.y = gyCat + context.STAND_HEIGHT;
    context.flight.speed = 0;
    context.mode = 'landed';
    context.hud.toast('Gato! Corra, pule e encoste em prédios para escalar.', context.simTime);
  }
  context.hunger = new context.Hunger(); context.meals = 0; context.poopHits = 0;
  if (sel.mode === 'historia') {
    // Acorda pousado no Parque do Ninho, parceiro do lado.
    const nest = context.STORY_POINTS.ninho;
    const gy = context.collision.surfaceAt(nest.x, nest.z);
    context.flight = context.newFlight(nest.x, gy + context.STAND_HEIGHT, nest.z, Math.PI);
    context.flight.speed = 0;
    context.mode = 'landed';
    context.hunger.hunger = 100; // sem fome no História; energia fica
    context.partner.place(nest.x + 3.2, gy + context.STAND_HEIGHT, nest.z + 1.5, Math.PI);
    context.storyAssets.attachLegLetter(context.bird.group);
    if (context.storyProgress.delivered.length) context.spawnStoryMilho();
  } else {
    context.partner.hide();
  }
  context.hud.setHungerVisible(sel.mode === 'livre');
  context.hud.setStatsVisible(sel.mode !== 'historia');
  context.applyStorySaturation();
  context.combo = context.createComboState(); context.hud.setCombo(null);
  context.clearMapPins();
  context.flare = 0; context.landingApproach = false; context.takeoff.phase = 'idle'; context.takeoff.t = 0;
  context.startle.active = 0; context.startle.cooldown = 0; context.startle.armed = true; context.startle.lastBoxKey = null;
  context.bonk.active = 0; context.bonk.cooldown = 0; context.bonk.recoilX = 0; context.bonk.recoilZ = 0;
  context.flapCycle.phase = 'burst'; context.flapCycle.t = 0; context.flapCycle.envelope = 1;
  context.flapCycle.prevWantFlap = false; context.flapEnvelope = 1; context.flapPhysics = 0;
  context.prevFlight = { ...context.flight };
  context.settleRemaining = 0; context.settleSpeed = 0; context.flapTakeoffArmed = true;
  context.idle.idleTime = 0; context.idle.sleeping = false; context.idle.sleepBlend = 0; context.idle.gesture = null;
  context.walkPhase = 0; context.groundSpeed = 0; context.swimmingNow = false;
  context.prevGroundX = context.flight.x; context.prevGroundZ = context.flight.z;
  context.followCam.resetOrbit();
  context.effects.resetFeathers();
  context.followCam.snap(context.flight.x, context.flight.y, context.flight.z, context.flight.heading);
  context.effects.setBlobVisible(true);
  context.$('loading').style.display = 'none';
  context.state.set('flying');
  context.peckT = -1; context.peckCooldown = 0;
  if (sel.mode === 'historia') {
    // Sem cena de entrada nem tutorial genérico: o cartão de
    // abertura conta a história e o objetivo guia o voo.
    context.hud.setVisible(true); context.touch.setVisible(true);
    context.minimapEl.style.display = 'block';
    context.refreshStoryObjective();
    const stage = context.isStoryStage(context.storyProgress.stage) ? context.storyProgress.stage : 'acorda';
    if (stage === 'acorda') {
      const card = context.STORY_CARDS.abertura;
      context.storyCard.showCard(card.title, card.text, card.button);
    } else if (stage === 'primeira-entregue') {
      context.hud.toast('A primeira carta já foi entregue. O bairro lembra de ti.', context.simTime);
    } else {
      context.hud.toast('De volta à Cidade Grande — a carta continua na pata.', context.simTime);
    }
    context.input.clearPressed();
    return;
  }
  context.storyCard.hideObjective(); context.storyCard.hideCard();
  // Cena de entrada (build 49): só na primeira entrada da sessão.
  // Câmera de frente, céu de fundo, ave chegando rápido; depois ela
  // gira pras costas dele e o jogador assume, com o mini tutorial.
  const firstEntry = !context.hasFlownOnce && !opts.skipIntro && !context.isCat();
  context.hasFlownOnce = true;
  if (firstEntry) {
    context.intro.active = true; context.intro.t = 0;
    // Cena de entrada na velocidade do personagem (galinha não
    // chega a 30 m/s nem na cena).
    context.flight.speed = Math.max(17, Math.min(30, context.species.cruise * 1.6));
    context.hud.setVisible(false); context.touch.setVisible(false);
    context.minimapEl.style.display = 'none';
    context.$('intro-skip').style.display = 'block';
  } else {
    context.hud.setVisible(true); context.touch.setVisible(true);
    context.minimapEl.style.display = 'block';
    const portraitTouch = window.innerHeight > window.innerWidth &&
      ('ontouchstart' in window || navigator.maxTouchPoints > 0);
    context.hud.toast(portraitTouch
      ? 'Dica: gira o celular — em paisagem sobra espaço pra voar'
      : `${context.MODE_INFO[sel.mode].name} · ${context.species.name} na ${manifest.name} — bom voo!`, context.simTime);
  }
  context.input.clearPressed();
}
  };
}
