import type { GameRuntimeContext } from '../main';
import type { GameRuntimeActions } from './gameActions';

export function createGameRenderer(context: GameRuntimeContext, actions: GameRuntimeActions) {
  return {
    render(dt: number, alpha = 1) {
  context.fpsCount++; context.fpsTime += dt;
  if (context.fpsTime >= 0.5) { context.fps = Math.round(context.fpsCount / context.fpsTime); context.fpsCount = 0; context.fpsTime = 0; }
  if (context.qualityPrefs.mode === 'auto') context.quality.sample(dt, context.applyQuality);
  if (context.state.state === 'debug') {
    // Palco de debug: renderiza só na área livre entre os painéis.
    if (!context.modelViewer) return;
    const mv = context.modelViewer;
    mv.update(dt);
    const rect = mv.stageRect();
    context.renderer.setScissorTest(true);
    context.renderer.setViewport(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    context.renderer.setScissor(rect.left, window.innerHeight - rect.bottom, rect.width, rect.height);
    context.renderer.render(mv.scene, mv.camera);
    context.renderer.setScissorTest(false);
    context.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    return;
  }
  context.envTime += dt;
  context.mats.setTime(context.envTime);
  context.setWindTime(context.envTime);
  context.clouds.update(context.envTime,
    context.state.state === 'menu' || context.state.state === 'loading' ? 0 : context.flight.x,
    context.state.state === 'menu' || context.state.state === 'loading' ? 0 : context.flight.z);
  context.skyDome.position.copy(context.camera.position);

  { // shadow camera acompanha o foco, com snap em texel pra não tremer
    const fx = context.state.state === 'menu' || context.state.state === 'loading' ? 0 : context.flight.x;
    const fz = context.state.state === 'menu' || context.state.state === 'loading' ? 0 : context.flight.z;
    const step = 280 / Math.max(512, context.sun.shadow.mapSize.x);
    const tx = Math.round(fx / step) * step, tz = Math.round(fz / step) * step;
    context.sun.target.position.set(tx, 0, tz);
    context.sun.position.set(tx + context.SUN_DIR.x * 560, context.SUN_DIR.y * 560, tz + context.SUN_DIR.z * 560);
    context.sun.target.updateMatrixWorld();
  }
  if (context.state.state === 'menu' || context.state.state === 'loading') {
    const t = performance.now() / 1000;
    // Cartões de escolha com a ave 3D batendo asa (build 49).
    if (context.state.state === 'menu' && context.menu.screen === 'select')
      context.birdPreview.update(t, dt, context.menu.selection.birdId);
    context.camera.position.set(Math.sin(t * 0.05) * 90, 52, Math.cos(t * 0.05) * 90);
    context.camera.lookAt(0, 26, 0);
    context.bots?.update(dt, t, 0, 0, context.collision ?? undefined);
    context.renderer.render(context.scene, context.camera);
    return;
  }
  if (!context.bird || !context.collision || !context.streamer) { context.renderer.render(context.scene, context.camera); return; }

  context.streamer.update(context.flight.x, context.flight.z, context.flight.heading);
  const activeChunkKeys = context.streamer.activeChunkKeys;
  context.storyMarkers.update(context.envTime);
  context.speechBubble.update(context.camera);
  context.food.update(context.simTime, context.flight.x, context.flight.z);
  if (context.peds && context.qualityPrefs.traffic !== 'desligado') context.peds.update(dt * (context.qualityPrefs.traffic === 'baixo' ? 0.65 : 1), context.simTime, context.flight.x, context.flight.z, context.qualityPrefs.traffic === 'baixo' ? Math.max(context.quality.tier, 3) : context.quality.tier);
  { const dn = context.dayNight.update(context.envTime, context.timeOfDay, context.scene, context.sun, context.hemi); context.session.nightFactor = dn.nightFactor; }
  context.setDistrictBuildingsNightFactor(context.session.nightFactor);
  context.updateDistrictBuildingsSmoke(context.envTime);
  context.weather.update(dt, context.flight.x, context.flight.y, context.flight.z, context.weatherMode);
  if (context.dogs) context.dogs.update(dt, context.simTime, context.flight.x, context.flight.z);
  context.missions.update(dt, {
    simTime: context.simTime,
    x: context.flight.x,
    y: context.flight.y,
    z: context.flight.z,
    landed: context.mode === 'landed',
    isFreeMode: context.currentSel?.mode === 'livre',
    onDeliveryPinChanged: (tgt) => {
      if (context.session.activePin < 0) {
        context.mapPins = [{ x: tgt.x, z: tgt.z }];
        context.mapView.setPins(context.mapPins, -1);
      }
    },
  });
  if (context.streetProps && context.flight.y < 24 && context.simTime > context.session.lastStreetToastAt) {
    const nm = context.streetProps.streetNameAt(context.flight.x, context.flight.z);
    if (nm && nm !== context.session.lastStreetName) {
      context.session.lastStreetName = nm;
      context.session.lastStreetToastAt = context.simTime + 12;
      context.hud.toast(nm, context.simTime);
    }
  }
  if (context.mode === 'flying') {
    const dStep = Math.hypot(context.flight.x - context.session.lastMissionPosX, context.flight.z - context.session.lastMissionPosZ);
    if (dStep < 25) {
      context.session.missionDistAcc += dStep;
      if (context.session.missionDistAcc >= 25) {
        context.reportFreeMission('flyDist', Math.floor(context.session.missionDistAcc));
        context.session.missionDistAcc = 0;
      }
    }
    context.session.lastMissionPosX = context.flight.x;
    context.session.lastMissionPosZ = context.flight.z;
  }
  if (context.cars && context.qualityPrefs.traffic !== 'desligado') context.cars.update(dt * (context.qualityPrefs.traffic === 'baixo' ? 0.65 : 1), context.simTime, context.flight.x, context.flight.z,
    { x: context.flight.x, y: context.flight.y, z: context.flight.z, landed: context.mode === 'landed' },
    context.peds ? context.peds.crossingPositions() : [],
    context.streetProps ? (s) => context.streetProps!.signalBrakeScale(context.simTime, s.x, s.z, s.axis, s.dir, s.length ?? 4.3) : undefined,
    context.session.nightFactor);
  context.streetProps?.update(dt, {
    simTime: context.simTime, x: context.flight.x, z: context.flight.z, activeChunkKeys,
  });
  if (context.thermals && !context.isCat() && context.mode === 'flying') {
    const lift = context.thermals.update(dt, {
      simTime: context.simTime, x: context.flight.x, y: context.flight.y, z: context.flight.z, activeChunkKeys,
    });
    if (lift > 0) {
      context.flight.y += lift * dt;
      context.hunger.energy = Math.min(100, context.hunger.energy + 2.2 * dt);
      if (context.simTime > context.session.inThermalToastAt) {
        context.gameEvents.emit('thermal:entered', { lift });
        context.session.inThermalToastAt = context.simTime + 8;
      }
    }
  } else if (context.thermals) {
    context.thermals.update(dt, {
      simTime: context.simTime, x: context.flight.x, y: context.flight.y, z: context.flight.z, activeChunkKeys,
    });
  }
  context.bots?.update(dt, context.simTime, context.flight.x, context.flight.z, context.collision);

  // Interpolação entre passos fixos (build 15): posição/rumo/
  // pitch/bank contínuos em qualquer taxa de tela. Salto grande
  // (teleporte de chunk/respawn) não interpola.
  const jump = Math.hypot(context.flight.x - context.prevFlight.x, context.flight.y - context.prevFlight.y,
    context.flight.z - context.prevFlight.z);
  const a = jump > 3 ? 1 : alpha;
  const rx = context.prevFlight.x + (context.flight.x - context.prevFlight.x) * a;
  const ry = context.prevFlight.y + (context.flight.y - context.prevFlight.y) * a;
  const rz = context.prevFlight.z + (context.flight.z - context.prevFlight.z) * a;
  const rHeading = context.lerpAngle(context.prevFlight.heading, context.flight.heading, a);
  const rPitch = context.prevFlight.pitch + (context.flight.pitch - context.prevFlight.pitch) * a;
  const rBank = context.prevFlight.bank + (context.flight.bank - context.prevFlight.bank) * a;
  if (context.isCat() && context.catTrans.active) {
    const e = context.catEaseOut(context.catTrans.t);
    context.bird.group.position.set(rx, ry, rz);
    context.bird.group.quaternion.copy(context.catTrans.q0).slerp(context.catTrans.q1, e);
  } else if (context.isCat() && context.catClimb.active) {
    const nx = context.catClimb.nx, nz = context.catClimb.nz;
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(-nz, 0, nx),
      new THREE.Vector3(nx, 0, nz),
      new THREE.Vector3(0, 1, 0)
    );
    // Compensa inner.position.y = -STAND_HEIGHT do catBirdAdapter ao longo da normal da parede
    const rollZ = context.input.turn * 0.32;
    const scratchShake = context.catClimb.sliding ? Math.sin(context.simTime * 28) * 0.07 : 0;
    const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, scratchShake, rollZ, 'YXZ'));
    const jitter = context.catClimb.sliding ? Math.sin(context.simTime * 38) * 0.018 : 0;
    context.bird.group.position.set(
      context.catClimb.wallX + nx * (context.STAND_HEIGHT + 0.02) + (-nz) * jitter,
      ry,
      context.catClimb.wallZ + nz * (context.STAND_HEIGHT + 0.02) + nx * jitter
    );
    context.bird.group.quaternion.setFromRotationMatrix(basis).multiply(tiltQ);
  } else {
    context.bird.group.position.set(rx, ry, rz);
    context.bird.group.rotation.set(-rPitch, rHeading, context.batHanging ? Math.PI : 0, 'YXZ');
  }
  const settle = context.touchdownSettle(context.settleRemaining, context.settleDuration, context.settleSpeed, context.simTime);
  context.bird.animate(context.simTime, context.playerPose({
    mode: context.mode, flapping: context.flappingNow, flapAmount: context.flapEnvelope,
    bank: rBank, flare: context.flare,
    crouch: context.takeoffStep.crouch, burst: context.takeoffStep.burst,
    burstProgress: context.takeoffStep.progress, startle: context.startleStep.factor,
    bonk: context.bonkStep.factor,
    squash: settle.squash, legStep: settle.legStep,
    peck: context.peckT >= 0 ? context.peckPoseAmount(context.peckT) : 0,
    speed: context.flight.speed, groundSpeed: context.groundSpeed, walkPhase: context.walkPhase,
    swimming: context.swimmingNow, idlePose: context.idleStep.pose,
    dive: context.diveAmount,
    poop: context.poopAnimT >= 0
      ? Math.sin(Math.PI * Math.min(1, context.poopAnimT / 0.95)) : 0,
  }), dt);
  context.effects.updateFeathers(dt);
  context.effects.updateZzz(dt, context.simTime);
  context.effects.updateRipples(dt);
  const surf = actions.surfaceWithCars(context.flight.x, context.flight.z, context.flight.y);
  context.effects.updateBlob(rx, context.flight.z, surf, context.flight.y);

  // Dica por contexto + botão Ciscar só na grama/terra (build 49).
  {
    const peckable = actions.canPeckNow();
    context.touch.setPeckVisible(peckable);
    context.touch.setAirborne(context.mode === 'flying' || context.mode === 'landing');
    context.hud.setHint('', 'Pousado');
  }
  if (context.intro.active) {
    // Cena de entrada: câmera de frente e um pouco abaixo — atrás
    // da ave só céu. Ela chega rápido, passa perto e a câmera gira
    // ao redor até as costas dela, revelando a cidade.
    const f = { x: Math.sin(rHeading), z: Math.cos(rHeading) };
    const p = Math.min(1, context.intro.t / context.intro.dur);
    const swing = Math.max(0, (p - 0.52) / 0.48); // 0 de frente, 1 atrás
    const ease = swing * swing * (3 - 2 * swing);
    const angle = Math.PI * ease; // gira pelo lado direito
    const dist = p < 0.52 ? 26 - 19 * (p / 0.52) : 7 - 1.8 * ease;
    const dirX = f.x * Math.cos(angle) - f.z * Math.sin(angle);
    const dirZ = f.z * Math.cos(angle) + f.x * Math.sin(angle);
    context.camera.position.set(
      rx + dirX * dist,
      ry - 3.2 + 5.3 * ease + Math.sin(context.intro.t * 1.7) * 0.25,
      rz + dirZ * dist);
    context.camera.lookAt(rx + f.x * 6 * ease, ry + 0.4, rz + f.z * 6 * ease);
    const targetFov = 62 + 16 * Math.sin(Math.PI * Math.min(1, p * 1.15));
    if (Math.abs(context.camera.fov - targetFov) > 0.1) {
      context.camera.fov = targetFov; context.camera.updateProjectionMatrix();
    }
    context.sound.setWind(context.flight.speed, true);
    context.renderer.render(context.scene, context.camera);
    return;
  }
  const catOnWall = context.isCat() && (context.catClimb.active || context.catTrans.active);
  const camHeading = catOnWall ? Math.atan2(-context.catClimb.nx, -context.catClimb.nz) : rHeading;
  const camPitch = catOnWall ? 0 : rPitch;
  const camLanded = catOnWall || context.mode === 'landed' || context.mode === 'falling';
  const CAM_BY_SPECIES: Record<string, { fly: number; ground: number; lookY: number }> = {
    pombo:   { fly: 3.4, ground: 2.3, lookY: 0.35 },
    corvo:   { fly: 3.7, ground: 2.5, lookY: 0.38 },
    gaivota: { fly: 4.1, ground: 2.7, lookY: 0.42 },
    galinha: { fly: 3.2, ground: 2.4, lookY: 0.40 },
    dragao:  { fly: 5.4, ground: 3.8, lookY: 0.68 },
    morcego: { fly: 3.3, ground: 2.2, lookY: 0.32 },
    gato:    { fly: 2.6, ground: 2.2, lookY: 0.28 },
  };
  const camSpec = CAM_BY_SPECIES[context.species.id] ?? CAM_BY_SPECIES.pombo;
  context.followCam.update(dt, { x: rx, y: ry, z: rz }, camHeading, camPitch, context.flight.speed,
    camLanded, {
      now: context.simTime,
      dist: camLanded ? camSpec.ground : camSpec.fly,
      lookY: camSpec.lookY,
      lookAhead: camLanded ? 0 : 0.8,
      alwaysBehind: catOnWall || (context.controlPrefs.autoRearCam && Boolean(context.input.boost || (context.input.pad?.connected && context.input.pad.rt > 0.25) || (context.controlPrefs.preset === 'twin-stick' && -context.input.joyRightY > 0.25))),
      walking: catOnWall || (context.controlPrefs.autoRearCam && Boolean(context.input.boost || (context.input.pad?.connected && context.input.pad.rt > 0.25) || (context.controlPrefs.preset === 'twin-stick' && -context.input.joyRightY > 0.25))),
      // Na escalada do gato, não deixa o teto do prédio puxar a câmera pra cima/dentro.
      groundAt: catOnWall
        ? (x, z) => context.collision!.surfaceAt(x, z, 0)
        : (x, z) => context.collision!.surfaceAt(x, z, context.flight.y + 6),
    });
  context.sound.setWind(context.flight.speed, context.mode !== 'landed');
  { // Som de trânsito distante + buzina ocasional (#9 / #18)
    const carsList = context.cars && context.qualityPrefs.traffic !== 'desligado' ? context.cars.snapshot() : [];
    const altFactor = Math.max(0.15, Math.min(1, 1 - (context.flight.y - 6) / 65));
    const trafficFactor = Math.min(1, carsList.length / 10);
    context.sound.setCityAmbient(altFactor * (0.25 + 0.75 * trafficFactor));
    if (context.simTime > context.honkAt && carsList.length > 0 && altFactor > 0.35) {
      for (const c of carsList) {
        const dx = c.x - context.flight.x, dz = c.z - context.flight.z;
        if (dx * dx + dz * dz < 26 * 26 && Math.abs((c as any).speed ?? 0) < 1.2) {
          context.sound.honk();
          context.honkAt = context.simTime + 7 + Math.random() * 8;
          break;
        }
      }
    }
  }
  context.hud.update(context.hunger.energy, context.hunger.hunger, context.session.score, context.flight.speed, context.flight.y - surf, context.mode === 'landed');
  context.hud.setCombo(context.comboLabel(context.combo, context.simTime));
  context.hud.tickToast(context.simTime);
  if (context.isStory()) {
    const stage = context.isStoryStage(context.storyProgress.stage) ? context.storyProgress.stage : 'acorda';
    const obj = context.storyObjective(stage);
    context.radar.updateTargets(obj ? [{
      x: obj.point.x, y: context.collision.surfaceAt(obj.point.x, obj.point.z) + 4,
      z: obj.point.z, color: '#ffd23f',
    }] : [], context.camera, context.flight.x, context.flight.z);
    if (obj) context.storyCard.setObjective(obj.text,
      Math.hypot(obj.point.x - context.flight.x, obj.point.z - context.flight.z),
      stage === 'entregar-carta');
  } else {
    context.radar.update(context.food.nearest(context.flight.x, context.flight.z, context.CONFIG.foodRadarRange, 5), context.camera, context.flight.x, context.flight.z);
  }
  // Minimapa a cada frame (build 47): antes redesenhava a cada 0,18 s
  // com a posição crua da simulação, andando em trancos enquanto o
  // jogo voava liso. Agora usa a mesma posição/rumo interpolados do
  // pássaro/câmera; o blit recortado é barato (world/minimap.ts).
  // Pausado ele já está desenhado e nada se move, então não redesenha.
  const activePinPoint = context.mapFilters.pins && context.session.activePin >= 0 ? context.mapPins[context.session.activePin] : null;
  if (context.state.state === 'flying' && context.currentManifest) {
    // Build 73: minimapa mostra o essencial do filtro ativo
    // (comida perto no Livre; ninho/correio, parceiro e POIs na
    // História) e a missão atual sempre, presa na borda do
    // círculo quando está fora do raio de visão.
    context.drawPlayerMinimap(context.minimapEl, context.currentManifest,
      { x: rx, z: rz, heading: rHeading },
      context.visibleMarkers(context.buildMapMarkers(5), context.mapFilters, { missionAlways: true }));
    if (activePinPoint) context.drawMinimapPin(context.minimapEl, { x: rx, z: rz, heading: rHeading }, activePinPoint);
  }
  if (activePinPoint) {
    const label = context.mapPins.length > 1 ? `Alfinete ${context.session.activePin + 1}/${context.mapPins.length}` : 'Alfinete';
    context.hud.setPin(`${label} · ${context.formatMapDistance(context.pinDistance({ x: rx, z: rz }, activePinPoint))}`,
      context.pinRelativeBearing({ x: rx, z: rz, heading: rHeading }, activePinPoint) * 180 / Math.PI);
  } else if (context.missions.deliveryPin) {
    const dp = context.missions.deliveryPin;
    context.hud.setPin(`${dp.label} · ${context.formatMapDistance(context.pinDistance({ x: rx, z: rz }, dp))}`,
      context.pinRelativeBearing({ x: rx, z: rz, heading: rHeading }, dp) * 180 / Math.PI);
  } else {
    context.hud.setPin(null);
  }
  context.hud.debug(context.debugOn
    ? `${context.BUILD_LABEL} · fps ${context.fps} · draw calls ${context.renderer.info.render.calls} · triângulos ${context.renderer.info.render.triangles.toLocaleString('pt-BR')}\nqualidade tier ${context.quality.tier} · pixelRatio ${context.renderer.getPixelRatio().toFixed(2)} · chunks ativos ${context.streamer.activeCount}/${(2 * context.CONFIG.streamKeepRadius + 1) ** 2} · dados ${context.streamer.dataMap.size}\ncidade ${context.currentManifest?.pattern} seed ${context.currentManifest?.seed} (${context.isFetchFallback() ? 'fallback memória' : 'JSON'}) · carros ${context.cars ? context.cars.snapshot().length : 0} · pedestres ${context.peds ? context.peds.snapshot().length : 0}\npos ${Math.round(context.flight.x)}, ${Math.round(context.flight.y)}, ${Math.round(context.flight.z)} · ${context.mode}${context.swimmingNow ? ' nadando' : ''} · idle ${context.idle.gesture ?? '-'} ${Math.round(context.idle.idleTime)}s${context.idle.sleeping ? ' dormindo' : ''} · cam yaw ${context.followCam.orbitYaw.toFixed(2)} zoom ${context.followCam.zoom.toFixed(2)}`
    : null);
  context.renderer.render(context.scene, context.camera);
}
  };
}
