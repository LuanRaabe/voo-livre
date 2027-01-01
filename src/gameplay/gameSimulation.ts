import type { GameRuntimeContext } from '../main';
import type { GameRuntimeActions } from './gameActions';
import type { StoryStage } from './story';

export function createGameSimulation(context: GameRuntimeContext, actions: GameRuntimeActions) {
  return {
    update(dt: number) {
  context.input.pad = context.gamepad.poll();
  // Dica por contexto (build 49): controle em uso assume a dica;
  // tecla/toque trocam de volta (listeners no Input).
  if (context.padActive(context.input.pad)) context.input.device = 'gamepad';
  if (document.body.dataset.device !== context.input.device)
    document.body.dataset.device = context.input.device;
  context.menu.setContext(context.input.device);
  context.tutorial.setContext(context.input.device);
  // Cena de entrada: ave voa reto e rápido, jogador ainda sem
  // controle; qualquer tecla/botão pula direto pro tutorial.
  if (context.intro.active) {
    context.simTime += dt;
    context.intro.t += dt;
    context.prevFlight = { ...context.flight };
    context.flight.x += Math.sin(context.flight.heading) * context.flight.speed * dt;
    context.flight.z += Math.cos(context.flight.heading) * context.flight.speed * dt;
    context.flight.y += Math.sin(context.intro.t * 2.2) * 1.6 * dt;
    context.flight.pitch = Math.sin(context.intro.t * 2.2) * 0.05;
    context.flight.bank = Math.sin(context.intro.t * 1.4) * 0.12;
    context.flappingNow = true; context.flapEnvelope = 1; context.flapPhysics = 1;
    if (context.intro.t >= context.intro.dur || context.input.anyPressed() ||
        context.gamepad.pressed.poop || context.gamepad.pressed.land ||
        context.gamepad.pressed.peck || context.gamepad.pressed.look || context.gamepad.pressed.sing || context.gamepad.pressed.bath || context.gamepad.pressed.sleep || context.gamepad.pressed.start)
      actions.finishIntro();
    return;
  }
  if (context.state.state === 'debug') {
    // No palco de debug o voo não anda: Esc/F2 volta pra tela
    // de onde abriu (menu ou pausa), partida intacta.
    if (context.input.pressed('Escape') || context.input.pressed('F2')) context.closeDebug();
    return;
  }
  if (context.mapView.isOpen) {
    // Mapa completo aberto: o voo fica congelado; Esc/P, Start ou o botão fecham.
    if (context.input.pressed('Escape') || context.input.pressed('KeyP') || context.gamepad.pressed.start) context.closeMap();
    return;
  }
  context.simTime += dt;
  if (context.isStory()) context.hunger.hunger = 100;
  if (context.input.pressed('F2')) {
    if (context.state.state === 'menu') context.openDebug('menu');
    else if (context.state.state === 'paused') context.openDebug('paused');
    else if (context.state.state === 'flying') { context.pauseGame(); context.openDebug('paused'); }
    return;
  }
  if (context.photoMode && (context.input.pressed('Escape') || context.input.pressed('KeyP') || context.gamepad.pressed.start)) {
    context.exitPhotoMode();
    return;
  }
  if (context.input.pressed('Escape') || context.input.pressed('KeyP') || context.gamepad.pressed.start) {
    if (context.state.state === 'flying') context.pauseGame(); else if (context.state.state === 'paused') context.resumeGame();
  }
  if (context.input.pressed('KeyM')) { context.sound.muted = !context.sound.muted; context.syncMuteButton(); }
  if (context.input.pressed('Backquote') || context.input.pressed('F9')) context.debugOn = !context.debugOn;
  if (context.state.state !== 'flying' || !context.collision || !context.bird) return;
  context.prevFlight = { ...context.flight }; // p/ interpolar o render (build 15)
  if (context.input.pressed('KeyF') || context.gamepad.pressed.poop) actions.tryPoop();   // F ou B
  if (context.input.pressed('KeyE') || context.gamepad.pressed.land) actions.tryLandToggle(); // E ou Y
  if (context.input.pressed('KeyC') || context.gamepad.pressed.peck) actions.tryPeck();   // C ou X: ciscar
  if (context.input.pressed('Digit1') || context.gamepad.pressed.look) context.triggerManualAction('look');   // 1 ou D-pad ←
  if (context.input.pressed('Digit2') || context.gamepad.pressed.sing) context.triggerManualAction('sing');   // 2 ou D-pad ↑
  if (context.input.pressed('Digit3') || context.gamepad.pressed.bath) context.triggerManualAction('bath');   // 3 ou D-pad →
  if (context.input.pressed('Digit4') || context.gamepad.pressed.sleep) context.triggerManualAction('sleep'); // 4 ou D-pad ↓
  // Tutorial (build 49): passos detectados pelo uso real.
  if (context.tutorial.active) {
    if (context.input.flap) context.tutorial.complete('flap');
    if (Math.abs(context.input.turn) > 0.35) context.tutorial.complete('turn');
    if (Math.abs(context.input.pitch) > 0.45) context.tutorial.complete('pitch');
    if (context.followCam.dragging || context.followCam.orbitYaw !== 0 || context.followCam.zoom !== 1 ||
        (context.input.pad && (context.input.pad.camX !== 0 || context.input.pad.camY !== 0 ||
        context.input.pad.zoomIn || context.input.pad.zoomOut))) context.tutorial.complete('camera');
    if (context.mode === 'landed') context.tutorial.complete('land');
    if (context.mode === 'landed' && Math.abs(context.groundSpeed) > 0.9) context.tutorial.complete('walk');
  }
  // Câmera no controle: analógico direito gira (igual arrastar),
  // LB/RB dão zoom. Soltou o analógico, o arrasto termina (senão o
  // realinhamento no chão ficaria suspenso pra sempre).
  if (context.input.pad?.connected) {
    const { camX, camY, zoomIn, zoomOut } = context.input.pad;
    if (camX !== 0 || camY !== 0) {
      context.followCam.dragBy(camX * dt * 340, camY * dt * 260);
      context.padCamDragging = true;
    } else if (context.padCamDragging) { context.followCam.endDrag(); context.padCamDragging = false; }
    if (zoomIn !== zoomOut && !(context.input.pad?.connected && context.flight.speed <= 0.05))
      context.followCam.zoomBy(Math.exp((zoomOut ? 1 : -1) * 1.6 * dt));
  } else if (context.padCamDragging) { context.followCam.endDrag(); context.padCamDragging = false; }

  const surf = actions.surfaceWithCars(context.flight.x, context.flight.z, context.flight.y);
  context.settleRemaining = Math.max(0, context.settleRemaining - dt);
  context.startleStep = context.stepStartle(context.startle, dt);
  context.bonkStep = context.stepBonk(context.bonk, dt);
  context.rearmStartle(context.startle, context.collision.buildingBoxes, context.flight.x, context.flight.z); // susto só pra prédio

  // Decolagem: o agachamento roda ainda pousado; no pulo, o impulso
  // vertical entra no passo de voo deste mesmo frame.
  let takeoffVertical = 0, jumpedThisFrame = false;
  if (context.takeoff.phase === 'crouch') {
    context.takeoffStep = context.stepTakeoff(context.takeoff, dt);
    if (context.takeoffStep.justJumped) {
      context.mode = 'flying';
      context.flight.speed = Math.max(context.flight.speed, context.species.cruise * 0.72);
      context.flight.pitch = 0.38; context.flight.y += 0.16; context.flight.vy = 0;
      context.hunger.energy = Math.max(0, context.hunger.energy - 6);
      context.sound.playAction(context.species.id, context.hovering ? 'hover' : 'flap');
      takeoffVertical = context.takeoffStep.verticalVelocity;
      jumpedThisFrame = true;
    }
  }

  // Gato jogável: transições suaves chão->parede (mount) e parede->teto (mantle) + escalada vertical.
  if (context.isCat() && context.catTrans.active) {
    context.catTrans.t = Math.min(1, context.catTrans.t + dt / context.catTrans.dur);
    const e = context.catEaseOut(context.catTrans.t);
    const u = 1 - e;
    context.flight.x = u * u * context.catTrans.p0.x + 2 * u * e * context.catTrans.p1.x + e * e * context.catTrans.p2.x;
    context.flight.y = u * u * context.catTrans.p0.y + 2 * u * e * context.catTrans.p1.y + e * e * context.catTrans.p2.y;
    context.flight.z = u * u * context.catTrans.p0.z + 2 * u * e * context.catTrans.p1.z + e * e * context.catTrans.p2.z;
    if (context.catTrans.t >= 1) {
      context.catTrans.active = false;
      if (context.catTrans.kind === 'mount') {
        context.catClimb.active = true;
      } else {
        context.bird?.setShadowVisible?.(true);
        context.flight.heading = Math.atan2(-context.catClimb.nx, -context.catClimb.nz);
        context.mode = 'landed';
      }
    }
  } else if (context.isCat() && context.catClimb.active && context.collision) {
    const climbSpd = context.input.boost ? 8.6 : 5.8;
    const strafeSpd = context.input.boost ? 6.0 : 3.8;
    const climbDir = Math.abs(context.input.walk) > 0.12 ? context.input.walk : 0;
    const sideDir = Math.abs(context.input.turn) > 0.12 ? -context.input.turn : 0;
    context.flight.y += climbDir * climbSpd * dt;
    if ((climbDir !== 0 || sideDir !== 0) && context.simTime > context.stepSoundAt) { context.sound.climbStep(); context.stepSoundAt = context.simTime + (context.input.boost ? 0.14 : 0.22); }
    if (sideDir !== 0) {
      const tx = -context.catClimb.nz, tz = context.catClimb.nx;
      context.catClimb.wallX += tx * sideDir * strafeSpd * dt;
      context.catClimb.wallZ += tz * sideDir * strafeSpd * dt;
      if (Math.abs(context.catClimb.nx) > 0.5) {
        context.catClimb.wallZ = Math.max(context.catClimb.minZ + 0.35, Math.min(context.catClimb.maxZ - 0.35, context.catClimb.wallZ));
      } else {
        context.catClimb.wallX = Math.max(context.catClimb.minX + 0.35, Math.min(context.catClimb.maxX - 0.35, context.catClimb.wallX));
      }
      context.flight.x = context.catClimb.wallX; context.flight.z = context.catClimb.wallZ;
    }
    if (climbDir !== 0 || sideDir !== 0) {
      context.catClimb.idleT = 0; context.catClimb.sliding = false;
    } else {
      context.catClimb.idleT += dt;
      if (context.catClimb.idleT > 1.1) {
        context.catClimb.sliding = true;
        context.flight.y -= Math.min(2.8, 0.9 + (context.catClimb.idleT - 1.1) * 1.1) * dt;
        if (context.simTime > context.scratchSoundAt) { context.sound.scratch(); context.scratchSoundAt = context.simTime + 0.26; }
      } else {
        context.catClimb.sliding = false;
      }
    }
    const surf = actions.surfaceWithCars(context.catClimb.wallX + context.catClimb.nx * 0.35, context.catClimb.wallZ + context.catClimb.nz * 0.35, context.flight.y);
    if (context.flight.y >= context.catClimb.roofY + context.STAND_HEIGHT - 0.12) {
      const nx = context.catClimb.nx, nz = context.catClimb.nz;
      const wx = context.catClimb.wallX + nx * (context.STAND_HEIGHT + 0.02);
      const wz = context.catClimb.wallZ + nz * (context.STAND_HEIGHT + 0.02);
      const ry = context.catClimb.roofY + context.STAND_HEIGHT;
      const endYaw = Math.atan2(-nx, -nz);
      context.catClimb.active = false;
      context.catTrans.active = true; context.catTrans.kind = 'mantle'; context.catTrans.t = 0; context.catTrans.dur = 0.28;
      context.catTrans.p0.set(wx, context.flight.y, wz);
      context.catTrans.p1.set(wx + nx * 0.05, ry + 0.42, wz + nz * 0.05);
      context.catTrans.p2.set(context.catClimb.wallX - nx * 0.46, ry, context.catClimb.wallZ - nz * 0.46);
      context.catTrans.q0.copy(context.catWallQuat(nx, nz));
      context.catTrans.q1.copy(context.catYawQuat(endYaw));
    } else if (context.flight.y <= surf + context.STAND_HEIGHT) {
      context.catClimb.active = false;
      context.bird?.setShadowVisible?.(true);
      context.flight.y = surf + context.STAND_HEIGHT;
      context.mode = 'landed';
    }
  } else if (context.isCat() && context.mode === 'landed' && context.collision && context.input.walk > 0.25) {
    const fx = Math.sin(context.flight.heading), fz = Math.cos(context.flight.heading);
    const probeX = context.flight.x + fx * 0.72, probeZ = context.flight.z + fz * 0.72;
    const feetY = context.flight.y - context.STAND_HEIGHT;
    for (const bx of context.collision.buildingBoxes) {
      if (feetY < bx.h - 0.35 && feetY >= bx.baseY - 0.5 &&
          probeX >= bx.minX - 0.15 && probeX <= bx.maxX + 0.15 &&
          probeZ >= bx.minZ - 0.15 && probeZ <= bx.maxZ + 0.15) {
        const dL = Math.abs(context.flight.x - bx.minX);
        const dR = Math.abs(bx.maxX - context.flight.x);
        const dN = Math.abs(context.flight.z - bx.minZ);
        const dS = Math.abs(bx.maxZ - context.flight.z);
        const m = Math.min(dL, dR, dN, dS);
        let nx = 0, nz = 0, wx = context.flight.x, wz = context.flight.z;
        if (m === dL) { nx = -1; wx = bx.minX - 0.08; }
        else if (m === dR) { nx = 1; wx = bx.maxX + 0.08; }
        else if (m === dN) { nz = -1; wz = bx.minZ - 0.08; }
        else { nz = 1; wz = bx.maxZ + 0.08; }
        const startYaw = context.flight.heading;
        context.catClimb.nx = nx; context.catClimb.nz = nz;
        context.catClimb.wallX = wx; context.catClimb.wallZ = wz;
        context.catClimb.minX = bx.minX; context.catClimb.maxX = bx.maxX;
        context.catClimb.minZ = bx.minZ; context.catClimb.maxZ = bx.maxZ;
        context.catClimb.idleT = 0; context.catClimb.sliding = false;
        context.catClimb.roofY = bx.surfaceY;
        context.catClimb.yaw = Math.atan2(nx, nz);
        context.catTrans.active = true; context.catTrans.kind = 'mount'; context.catTrans.t = 0; context.catTrans.dur = 0.18;
        context.catTrans.p0.set(context.flight.x, context.flight.y, context.flight.z);
        context.catTrans.p1.set((context.flight.x + wx) * 0.5 + nx * 0.15, context.flight.y + 0.22, (context.flight.z + wz) * 0.5 + nz * 0.15);
        context.catTrans.p2.set(wx + nx * (context.STAND_HEIGHT + 0.02), Math.min(bx.surfaceY + context.STAND_HEIGHT - 0.35, context.flight.y + 0.32), wz + nz * (context.STAND_HEIGHT + 0.02));
        context.catTrans.q0.copy(context.catYawQuat(startYaw));
        context.catTrans.q1.copy(context.catWallQuat(nx, nz));
        context.flight.heading = context.catClimb.yaw;
        context.bird?.setShadowVisible?.(false);
        break;
      }
    }
  }

  if ((context.mode === 'landed' || context.mode === 'falling') && !(context.isCat() && (context.catClimb.active || context.catTrans.active))) {
    if (!context.input.flap) context.flapTakeoffArmed = true;
    if (context.input.flap && context.flapTakeoffArmed && context.takeoff.phase !== 'crouch') actions.tryLandToggle(); // bater asa decola / salva da queda
    if (context.mode === 'landed' || context.mode === 'falling') {
      const was = context.mode;
      if (context.takeoff.phase === 'crouch') {
        // Agachando: não anda, só vira devagar. Se o chão sumir
        // (borda), vira resgate em queda em vez de pulo do nada.
        context.mode = context.stepGround(context.flight, context.mode, context.input.turn * 0.3, 0, context.groundSurface, dt, context.species.walkSpeed);
        if (context.mode === 'falling') { context.startTakeoff(context.takeoff, false); context.mode = 'flying'; context.sound.playAction(context.species.id, context.hovering ? 'hover' : 'flap'); }
      } else {
        // Passinhos de ajuste: sobrou velocidade do toque, ele anda
        // um pouco pra frente freando (sem atravessar parede).
        if (context.mode === 'landed' && context.settleRemaining > 0 && context.settleSpeed > 0.8) {
          const nx = context.flight.x + Math.sin(context.flight.heading) * context.settleSpeed * dt;
          const nz = context.flight.z + Math.cos(context.flight.heading) * context.settleSpeed * dt;
          if (actions.surfaceWithCars(nx, nz, context.flight.y - context.STAND_HEIGHT) <= context.flight.y - context.STAND_HEIGHT + 0.6 &&
              !context.groundSurface.blockedAt(nx, nz, context.flight.y - context.STAND_HEIGHT)) { context.flight.x = nx; context.flight.z = nz; }
          else context.settleSpeed = 0;
          context.settleSpeed = Math.max(0, context.settleSpeed - 16 * dt);
        }
        // Ciscando ele fica no lugar bicando o chão (build 49).
        context.mode = context.peckT >= 0
          ? context.stepGround(context.flight, context.mode, 0, 0, context.groundSurface, dt, context.species.walkSpeed)
          : context.stepGround(context.flight, context.mode, context.input.turn, context.input.walk, context.groundSurface, dt, context.species.walkSpeed * (context.input.boost ? (context.isCat() ? 2.15 : 1.75) : 1));
        if (context.mode === 'landed' && context.peckT < 0 && Math.abs(context.input.walk) > 0.2 && context.simTime > context.stepSoundAt) { context.sound.playAction(context.species.id, context.input.boost ? 'run' : 'step'); context.stepSoundAt = context.simTime + (context.input.boost ? 0.16 : 0.26); }
        if (was === 'falling' && context.mode === 'landed') {
          context.sound.thud();
          context.settleDuration = 0.36; context.settleRemaining = context.settleDuration; context.settleSpeed = 2.5;
        }
      }
      context.flight.speed = Math.max(0, context.flight.speed - 20 * dt);
      // Build 85: pousado/andando na ladeira o corpo inclina
      // com o chão (pitch pela inclinação do terreno no rumo),
      // em vez de ficar horizontal com a cauda/peito enterrados
      // morro acima. Em telhado/prop (superfície acima do
      // terreno) volta pro plano. Caindo, decai como antes.
      if (context.mode === 'landed' &&
          Math.abs(actions.surfaceWithCars(context.flight.x, context.flight.z, context.flight.y) -
            context.collision.terrainAt(context.flight.x, context.flight.z)) < 0.05) {
        const fx = Math.sin(context.flight.heading), fz = Math.cos(context.flight.heading);
        const slope = (context.collision.terrainAt(context.flight.x + fx * 0.55, context.flight.z + fz * 0.55) -
          context.collision.terrainAt(context.flight.x - fx * 0.55, context.flight.z - fz * 0.55)) / 1.1;
        const targetPitch = Math.max(-0.62, Math.min(0.62, Math.atan(slope)));
        context.flight.pitch += (targetPitch - context.flight.pitch) * Math.min(1, dt * 10);
      } else context.flight.pitch *= 0.9;
      context.flight.bank *= 0.9;
      context.flappingNow = false;
      context.flapEnvelope += (0 - context.flapEnvelope) * (1 - Math.exp(-6 * dt));
      context.flapPhysics = 0;
      context.flare += (0 - context.flare) * Math.min(1, dt * 6);
      context.diveAmount += (0 - context.diveAmount) * Math.min(1, dt * 7);
      context.hunger.update(dt, false, context.species.staminaDrain);
      // Mundo miúdo no chão: tronco empurra na queda (copa não, build 49);
      // pedestre se assusta e carro freia ao encostar andando.
      if (context.mode === 'falling') context.collision.resolve(context.flight, context.birdRadius());
      if (context.peds) for (const b of context.peds.bodies(context.simTime)) {
        if (context.resolveCircleBody(context.flight, b, context.birdRadius(), dt).hit) {
          b.scare(context.flight.x, context.flight.z); context.settleSpeed = 0;
        }
      }
      if (context.cars && context.mode === 'landed' && context.carRide.activeCarId !== null) {
        context.carRide.update(context.flight, context.cars.bodies(context.simTime), context.STAND_HEIGHT);
      }
      if (context.cars) for (const b of context.cars.bodies(context.simTime)) {
        if (context.carRide.activeCarId === b.id) continue;
        if (context.resolveObbBody(context.flight, b, context.birdRadius(), dt).hit) {
          b.brake(); context.settleSpeed = 0;
          if (context.simTime > context.dynamicHitAt) { context.sound.thud(); context.dynamicHitAt = context.simTime + 0.45; }
        }
      }
    }
  }
  if (context.mode !== 'landed' && context.mode !== 'falling') {
    if (context.takeoff.phase === 'burst' && !jumpedThisFrame) {
      context.takeoffStep = context.stepTakeoff(context.takeoff, dt);
      takeoffVertical = context.takeoffStep.verticalVelocity;
    } else if (context.takeoff.phase === 'idle') {
      context.takeoffStep = context.stepTakeoff(context.takeoff, 0);
    }
    if (context.mode === 'landing' && context.input.flap && context.flight.y - surf > 6) { context.mode = 'flying'; context.landingApproach = false; } // aborta o pouso
    // Flare: blend suave conforme aproxima da superfície (só pousando).
    const heightAbove = context.flight.y - surf;
    const flareTarget = context.mode === 'landing' && heightAbove > -1
      ? context.flareAmountFor(Math.max(0, heightAbove), context.flight.vy) : 0;
    context.flare += (flareTarget - context.flare) * Math.min(1, dt * (flareTarget > context.flare ? 7 : 5));
    // Susto: parede à frente, de frente e rápido -> recua assustado
    // antes do impacto (cooldown + rearmar só ao se afastar).
    if (context.mode === 'flying' && context.takeoff.phase !== 'burst' && context.startleReady(context.startle)) {
      const threat = context.detectStartleThreat(context.flight, context.collision.buildingBoxes, context.mode);
      if (threat) {
        context.triggerStartle(context.startle, threat, context.flight);
        context.startleStep = context.stepStartle(context.startle, 0);
        context.sound.startle();
        context.followCam.shake = Math.max(context.followCam.shake, 0.35);
        if (context.species.id === 'galinha') context.effects.spawnFeathers(context.flight.x, context.flight.y, context.flight.z, context.flight.heading, context.species.colors.wing);
      }
    }
    const controlScale = Math.min(
      context.takeoffStep.controlScale, context.startleStep.controlScale, context.bonkStep.controlScale);
    // Botão manda na asa (build 16): segurar bate sempre, sem o
    // ciclo interromper; sem apertar, o ciclo bater/planar é só
    // animação de vida (visual), a física plana. Decolagem/flare/
    // susto/bonk forçam rajada visual + física.
    const cycle = context.stepFlapGlide(context.flapCycle, context.species, {
      wantFlap: context.input.flap,
      // Pairando ou acelerando com o analógico direito: asa batendo sempre,
      // sem planeio visual (a física continua a mesma).
      visualFlap: context.hovering || context.flappingNow,
      climbing: context.input.pitch > 0.35,
      diving: context.input.dive || context.input.pitch < -0.55,
      forced: context.takeoffStep.burst > 0 || context.flare > 0.25 ||
        context.startleStep.factor > 0.05 || context.bonkStep.factor > 0.05,
      speed: context.flight.speed, cruise: context.species.cruise,
      minSpeed: context.species.minSpeed, energy: context.hunger.energy,
    }, dt);
    context.flapEnvelope = cycle.envelope;
    context.flapPhysics = cycle.physicsEnvelope;
    // Mergulho (build 89): sem botão, bico bem pra baixo fecha as
    // asas junto ao corpo; com botão segurado ele bate sempre
    // (regra build 16), então o tuck só entra sem botão.
    const diveTarget = !context.input.flap && context.mode === 'flying' &&
        (context.input.dive || context.flight.pitch < -0.5)
      ? Math.min(1, Math.max(0, (-context.flight.pitch - 0.32) / 0.5)) : 0;
    context.diveAmount += (diveTarget - context.diveAmount) *
      (1 - Math.exp(-(diveTarget > context.diveAmount ? 5 : 7) * dt));
    const fi = {
      turn: context.input.turn * controlScale,
      pitch: context.input.pitch * controlScale,
      flap: context.flapPhysics as boolean | number,
      dive: context.input.dive && controlScale > 0.8,
      boost: context.input.boost && controlScale > 0.8,
      landing: context.landingApproach && context.mode === 'landing',
    };
    if (context.takeoffStep.burst > 0) // rajada da decolagem empina
      fi.pitch = Math.max(fi.pitch, 0.62 * context.takeoffStep.burst);
    if (context.startleStep.factor > 0) // susto empina e bate asa rápido
      fi.pitch = Math.max(fi.pitch, 0.58 * context.startleStep.factor);
    if (context.bonkStep.factor > 0) // bonk: recupera empinando na batida
      fi.pitch = Math.max(fi.pitch, 0.42 * context.bonkStep.factor);
    if (context.mode === 'landing') {
      fi.pitch = Math.max(fi.pitch, -0.12);
      // Flare é visual + freio (applyLandingFlare): sustentação
      // cheia impediria o toque; no pouso a física é só o que o
      // jogador pedir segurando o botão, e mesmo assim limitada.
      fi.flap = context.input.flap ? Math.min(context.flapPhysics, 0.55) : 0;
    }
    const prevY = context.flight.y; // altura antes do passo: distingue pouso de parede
    if (context.batHanging) {
      context.flappingNow = false;
      context.flight.speed = 0; context.flight.vy = 0; context.flight.pitch = 0; context.flight.bank = 0;
    } else if (context.hovering && fi.boost) {
      context.hovering = false;
      {
        const twin = context.controlPrefs.preset === 'twin-stick';
        const sens = context.controlPrefs.stickSens;
        const padOn = Boolean(context.input.pad?.connected && (context.input.pad.rt > 0.05 || context.input.pad.lt > 0.05 || context.input.pad.lb || context.input.pad.rb));
        const kbOn = context.input.kbThrottle !== 0 || context.input.kbStrafe !== 0;
        const padThr = context.input.pad ? (context.input.pad.rt - context.input.pad.lt) : 0;
        const padStrafe = context.input.pad ? ((context.input.pad.rb ? 1 : 0) - (context.input.pad.lb ? 1 : 0)) : 0;
        const useThr = twin || padOn || kbOn;
        const rY = kbOn ? context.input.kbThrottle : (padOn ? padThr : (twin ? -context.input.joyRightY * sens : 0));
        const rX = kbOn ? context.input.kbStrafe : (padOn ? padStrafe : (twin ? context.input.joyRightX * sens : 0));
        const fi2 = {
          ...fi,
          turn: fi.turn * sens,
          pitch: fi.pitch * (context.controlPrefs.invertY ? -1 : 1) * sens,
          boost: fi.boost || (useThr && rY > 0.25),
          throttle: useThr ? rY : undefined,
          strafe: useThr ? rX : 0,
        };
        context.flappingNow = context.stepFlight(context.flight, fi2, context.species, dt, context.hunger.energy);
      }
    } else if (context.hovering) {
      context.flappingNow = context.stepHover(context.flight, fi, context.species, dt);
      context.hunger.update(dt, 0.35, context.species.staminaDrain);
      if (context.hunger.energy <= 0.1) context.hovering = false;
      // Morcego pendura de cabeça pra baixo automaticamente embaixo de varanda/toldo/guarda-sol!
      if (context.species.id === 'morcego' && context.collision) {
        for (const bx of context.collision.propBoxes) {
          if (bx.baseY > 1.2 &&
              context.flight.x >= bx.minX - 0.6 && context.flight.x <= bx.maxX + 0.6 &&
              context.flight.z >= bx.minZ - 0.6 && context.flight.z <= bx.maxZ + 0.6 &&
              Math.abs(context.flight.y - (bx.baseY - 0.25)) < 1.1) {
            context.hovering = false; context.batHanging = true; context.sound.batHang();
            context.flight.y = bx.baseY - 0.25; context.flight.speed = 0; context.flight.vy = 0;
            context.hud.toast('Pendurado! Toque Decolar para soltar.', context.simTime);
            break;
          }
        }
      }
    } else {
      {
        const twin = context.controlPrefs.preset === 'twin-stick';
        const sens = context.controlPrefs.stickSens;
        const padOn = Boolean(context.input.pad?.connected && (context.input.pad.rt > 0.05 || context.input.pad.lt > 0.05 || context.input.pad.lb || context.input.pad.rb));
        const kbOn = context.input.kbThrottle !== 0 || context.input.kbStrafe !== 0;
        const padThr = context.input.pad ? (context.input.pad.rt - context.input.pad.lt) : 0;
        const padStrafe = context.input.pad ? ((context.input.pad.rb ? 1 : 0) - (context.input.pad.lb ? 1 : 0)) : 0;
        const useThr = twin || padOn || kbOn;
        const rY = kbOn ? context.input.kbThrottle : (padOn ? padThr : (twin ? -context.input.joyRightY * sens : 0));
        const rX = kbOn ? context.input.kbStrafe : (padOn ? padStrafe : (twin ? context.input.joyRightX * sens : 0));
        const fi2 = {
          ...fi,
          turn: fi.turn * sens,
          pitch: fi.pitch * (context.controlPrefs.invertY ? -1 : 1) * sens,
          boost: fi.boost || (useThr && rY > 0.25),
          throttle: useThr ? rY : undefined,
          strafe: useThr ? rX : 0,
        };
        context.flappingNow = context.stepFlight(context.flight, fi2, context.species, dt, context.hunger.energy);
      }
    }
    if (context.mode === 'landing') context.applyLandingFlare(context.flight, context.flare, dt);
    if (context.mode === 'landing' && context.landingApproach && context.flight.speed <= 0.05) {
      // Parou de desacelerar: aí sim entra em pairar (twin-stick já paira sozinho no zero).
      context.landingApproach = false;
      context.mode = 'flying';
      if (context.controlPrefs.preset !== 'twin-stick') context.hovering = true;
      context.hud.toast('Pairando (Acelerar volta ao voo)', context.simTime);
    }
    if (takeoffVertical > 0) { // impulso do pulo, decaindo na rajada
      context.flight.y += takeoffVertical * dt;
      context.flight.speed += Math.max(0, context.species.cruise - context.flight.speed) * dt * 1.7;
    }
    if (context.startle.active > 0) { // recuo pra trás, sem virar o heading
      context.flight.x += context.startle.recoilX * dt;
      context.flight.z += context.startle.recoilZ * dt;
      context.flight.speed = Math.max(4.5, context.flight.speed - 22 * dt * context.startleStep.factor);
      context.flight.pitch = Math.max(context.flight.pitch, 0.5 * context.startleStep.factor);
    }
    if (context.bonk.active > 0) { // recuo pra longe da parede, sem teleporte
      context.flight.x += context.bonk.recoilX * dt;
      context.flight.z += context.bonk.recoilZ * dt;
    }
    context.hunger.update(dt, context.flapPhysics, context.species.staminaDrain); // energia só gasta no botão
    // Som de asa acompanha a batida: uma por ciclo de asa na
    // rajada (frequência da espécie), nada no planeio.
    const rapidFlap = context.flare > 0.3 || context.takeoffStep.burst > 0 ||
      context.startleStep.factor > 0 || context.bonkStep.factor > 0;
    if ((context.flapEnvelope > 0.55 || rapidFlap) && context.simTime > context.flapSoundAt) {
      context.sound.playAction(context.species.id, context.hovering ? 'hover' : 'flap');
      context.flapSoundAt = context.simTime + 1 / (context.species.flapHz * (rapidFlap ? 2.1 : 1));
    }
    // Chão / telhado / água / poleiro. O contato de pouso é
    // classificado antes da colisão lateral (build 12): descer
    // sobre o telhado pousa; entrar pela lateral abaixo do topo
    // (ou chunk carregando com ele dentro) é parede e empurra pra
    // fora, nunca snap pra cima.
    const speedBeforeHit = context.flight.speed;
    const { contact, surface: s2, hit: wallHit, hitNormal } =
      context.collision.resolveFlightSurface(context.flight, prevY, context.birdRadius());
    if (wallHit) {
      // Bonk (build 15): bateu mesmo assim (sem susto prévio ou
      // pousando) — reação proporcional ao impacto, penas, shake
      // e breve perda de controle. Raspão leve só freia um pouco.
      const vx = Math.sin(context.flight.heading) * Math.cos(context.flight.pitch) * speedBeforeHit;
      const vz = Math.cos(context.flight.heading) * Math.cos(context.flight.pitch) * speedBeforeHit;
      const impact = hitNormal ? -(vx * hitNormal.nx + vz * hitNormal.nz) : speedBeforeHit * 0.5;
      const strength = hitNormal
        ? context.triggerBonk(context.bonk, impact, hitNormal.nx, hitNormal.nz, context.flight) : 0;
      if (strength > 0) {
        context.bonkStep = context.stepBonk(context.bonk, 0);
        context.followCam.shake = Math.max(context.followCam.shake, 0.35 + 0.55 * strength);
        context.sound.thud(); context.sound.startle();
        if (context.species.id === 'galinha') context.effects.spawnFeathers(context.flight.x, context.flight.y, context.flight.z, context.flight.heading, context.species.colors.wing);
        context.hud.toast('Bonk! Ai…', context.simTime);
      } else {
        context.flight.speed *= 0.85;
        if (speedBeforeHit > 15) { context.followCam.shake = Math.max(context.followCam.shake, 0.4); context.sound.thud(); }
      }
    }
    if (contact === 'land') {
      const cell = context.collision.cellAt(context.flight.x, context.flight.z);
      if (cell === 'M' && !context.species.waterLanding && context.mode !== 'landing') {
        context.flight.y = Math.max(context.flight.y, s2 + 0.45); context.flight.pitch = 0.45; context.flight.speed = Math.max(context.flight.speed, 13);
        context.sound.splash(); context.hud.toast('Água não é pra você — bate asa!', context.simTime);
      } else if (context.mode === 'landing' || (context.flight.vy > -8 && context.flight.speed < 25)) {
        // Toque: squash + passinhos com a velocidade que sobrou,
        // asas dobrando em ~0,3 s (pose landed com fold rápido).
        context.settleDuration = 0.42; context.settleRemaining = context.settleDuration;
        context.settleSpeed = Math.min(context.flight.speed, 10);
        if (context.input.flap) context.flapTakeoffArmed = false;
        context.mode = 'landed'; context.flight.y = s2 + context.STAND_HEIGHT; context.flight.pitch = 0; context.flight.vy = 0;
        context.session.score += 5;
        const landKind = cell === 'M' ? 'water' : context.collision.landingKindAt(context.flight.x, context.flight.z, s2);
        context.landedOnPerch = landKind === 'perch';
        context.reportFreeMission('land');
        if (context.landedOnPerch) { context.reportFreeMission('perch'); context.grantAchievement('perch_king'); }
        context.hud.toast(landKind === 'water' ? 'Pousou na água. Classe.'
          : landKind === 'roof' ? 'Pousou no telhado (+5)'
          : landKind === 'perch' ? 'Poleiro! Energia recarregando rápido (+5)' : 'Pousou (+5)', context.simTime);
        context.sound.chirp();
        context.saveCurrentBest(); // pousou: o +5 já entra no recorde salvo
      } else {
        context.flight.y = Math.max(context.flight.y, s2 + 0.45); context.flight.pitch = 0.5; context.flight.speed *= 0.55;
        context.hunger.energy = Math.max(0, context.hunger.energy - 14);
        context.followCam.shake = 0.8; context.sound.thud();
        context.hud.toast('Ai! Pouso forçado…', context.simTime);
      }
    }
    // Mundo miúdo dinâmico: teto de carro é pouso; lateral de carro,
    // pedestre e outro pássaro empurram suave (sem teleporte).
    if (context.mode === 'flying' || context.mode === 'landing') {
      if (context.cars) for (const b of context.cars.bodies(context.simTime)) {
        const overRoof = context.isPointInsideOBB(context.flight.x, context.flight.z, b, 0.2);
        if (overRoof && prevY - context.STAND_HEIGHT >= b.h - 0.4 &&
            context.flight.y - context.STAND_HEIGHT <= b.h + 0.12 &&
            (context.mode === 'landing' || (context.flight.vy > -8 && context.flight.speed < 25))) {
          context.settleDuration = 0.42; context.settleRemaining = context.settleDuration;
          context.settleSpeed = Math.min(context.flight.speed, 6);
          if (context.input.flap) context.flapTakeoffArmed = false;
          context.mode = 'landed'; context.flight.y = b.h + context.STAND_HEIGHT;
          context.flight.pitch = 0; context.flight.vy = 0;
          context.carRide.attach(b);
          context.gameEvents.emit('car:landed', { carId: b.id, points: 5 });
          break;
        }
        const hit = context.resolveObbBody(context.flight, b, context.birdRadius(), dt);
        if (hit.hit) {
          context.flight.speed *= 0.7; b.brake();
          if (context.simTime > context.dynamicHitAt) { context.sound.thud(); context.dynamicHitAt = context.simTime + 0.45; }
        }
      }
      if (context.mode === 'flying' || context.mode === 'landing') {
        if (context.peds) for (const b of context.peds.bodies(context.simTime)) {
          const hit = context.resolveCircleBody(context.flight, b, context.birdRadius(), dt);
          if (hit.hit) {
            context.flight.speed *= 0.82; b.scare(context.flight.x, context.flight.z);
            if (context.simTime > context.dynamicHitAt) { context.sound.thud(); context.dynamicHitAt = context.simTime + 0.45; }
          }
        }
        for (const b of context.bots?.bodies() ?? []) {
          const hit = context.resolveBirdBody(context.flight, b, 0.95, dt);
          if (hit.hit) {
            context.flight.speed *= 0.88;
            b.push(-hit.nx * 1.4, -hit.nz * 1.4);
            if (context.simTime > context.dynamicHitAt) { context.sound.chirp(); context.dynamicHitAt = context.simTime + 0.6; }
          }
        }
      }
    }
    // Teto e bordas do mundo: empurra de volta pra cidade
    // (borda segue o mapa: 768 m no Livre, 2.304 m na História).
    context.flight.y = Math.min(context.flight.y, 230);
    const B = (context.currentManifest ? context.currentManifest.size * context.currentManifest.cellSize : 1536) / 2 + 92;
    if (Math.abs(context.flight.x) > B || Math.abs(context.flight.z) > B) {
      context.flight.x = Math.max(-B, Math.min(B, context.flight.x));
      context.flight.z = Math.max(-B, Math.min(B, context.flight.z));
      const toCenter = Math.atan2(-context.flight.x, -context.flight.z);
      let diff = toCenter - context.flight.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      context.flight.heading += diff * dt * 0.9;
    }
  }

  // Ciscada em andamento: completa -> sorteia a minhoca (25%).
  context.peckCooldown = Math.max(0, context.peckCooldown - dt);
  if (context.poopAnimT >= 0) { context.poopAnimT += dt; if (context.poopAnimT > 0.95) context.poopAnimT = -1; }
  if (context.peckT >= 0) {
    if (context.mode !== 'landed') context.peckT = -1;
    else {
      context.peckT += dt;
      if (context.peckT >= context.PECK_DURATION) actions.finishPeck();
    }
  }

  // --- Build 8: caminhada sincronizada, nado, idle e sono ---
  context.swimmingNow = context.mode === 'landed' && context.collision.cellAt(context.flight.x, context.flight.z) === 'M';
  {
    const dx = context.flight.x - context.prevGroundX, dz = context.flight.z - context.prevGroundZ;
    context.prevGroundX = context.flight.x; context.prevGroundZ = context.flight.z;
    const along = dt > 0
      ? (dx * Math.sin(context.flight.heading) + dz * Math.cos(context.flight.heading)) / dt : 0;
    const target = context.mode === 'landed' ? Math.max(-2.8, Math.min(7.4, along)) : 0;
    context.groundSpeed += (target - context.groundSpeed) * Math.min(1, dt * 14);
    if (Math.abs(context.groundSpeed) < 0.04) context.groundSpeed = 0;
    context.walkPhase = context.stepWalkPhase(context.walkPhase, context.groundSpeed, dt);
  }
  const hasBirdInput =
    Math.abs(context.input.turn) > 0.14 || Math.abs(context.input.walk) > 0.14 ||
    context.input.flap || context.input.dive || Math.abs(context.groundSpeed) > 0.35 ||
    context.settleRemaining > 0 || context.takeoff.phase !== 'idle' || context.peckT >= 0;
  context.idleStep = context.stepIdle(context.idle, dt, {
    active: context.mode === 'landed',
    swimming: context.swimmingNow,
    hasInput: hasBirdInput,
    canSleep: (context.isStory() || context.hunger.hunger >= 18) && context.startle.active <= 0,
  });
  if (context.idleStep.turnRate !== 0 && context.mode === 'landed')
    context.flight.heading -= context.idleStep.turnRate * dt;
  if (context.swimmingNow && context.simTime > context.swimSoundAt && Math.abs(context.input.walk) > 0.1) { context.sound.playAction(context.species.id, 'swim'); context.swimSoundAt = context.simTime + 0.55; }
  if (context.idle.sleeping && context.simTime > context.sleepSoundAt) { context.sound.playAction(context.species.id, 'sleep'); context.sleepSoundAt = context.simTime + 1.8; }
  if (context.idleStep.justWoke) { context.sound.voice(context.species.id); context.hud.toast('Acordou!', context.simTime); }
  if (context.mode !== 'landed') context.landedOnPerch = false;
  if (context.mode === 'landed' && context.landedOnPerch && !context.idleStep.sleeping) {
    // Poleiro (#16): bônus de recuperação de energia mesmo acordado.
    context.hunger.energy = Math.min(100, context.hunger.energy + 9.0 * dt);
  }
  if (context.idleStep.sleeping) {
    // Dormindo recupera energia devagar (mais rápido no poleiro); a fome não zera.
    context.hunger.energy = Math.min(100, context.hunger.energy + (context.landedOnPerch ? 14.0 : 4.5) * dt);
    context.hunger.hunger = Math.max(9, context.hunger.hunger);
    if (context.species.id === 'galinha' && context.simTime > context.zzzAt) { context.effects.spawnZzz(context.flight.x, context.flight.y, context.flight.z); context.zzzAt = context.simTime + 1.15; }
  }
  if (context.swimmingNow && context.simTime > context.rippleAt) {
    const moving = Math.abs(context.groundSpeed) > 0.4;
    context.effects.spawnRipple(
      context.flight.x - Math.sin(context.flight.heading) * 0.55,
      context.flight.z - Math.cos(context.flight.heading) * 0.55, moving);
    context.rippleAt = context.simTime + (moving ? 0.42 : 1.5);
  }

  // Comer: perto e baixo (ou pousado do lado). Só no Livre:
  // História não tem mecânica de fome/comida (build 67).
  for (const item of context.isStory() ? [] : context.food.items) {
    if (item.eaten) continue;
    const d = Math.hypot(item.x - context.flight.x, item.z - context.flight.z);
    if (d < 3.2 && Math.abs(item.y - context.flight.y) < 3.0) {
      item.eaten = true; item.mesh.visible = false; item.respawnAt = context.simTime + 75;
      context.idle.idleTime = 0; context.idle.gesture = null; context.idle.sleeping = false;
      const loved = context.species.diet.includes(item.kind);
      context.hunger.eat(loved ? 38 : 17);
      context.session.score += loved ? 15 : 6; context.meals++;
      context.hud.toast(loved ? `+15 ${context.FOOD_LABEL[item.kind]}! Delícia.` : `+6 ${context.FOOD_LABEL[item.kind]}… dá pro gasto.`, context.simTime);
      context.sound.chirp();
      if (context.currentSel) {
        const prog = context.save.progressFor(context.save.modeData().cityKey);
        prog.meals++; prog.bestScore = Math.max(prog.bestScore, context.session.score);
        context.save.persist();
      }
      break;
    }
  }
  if (!context.isStory() && context.hunger.hunger < 18 && Math.random() < dt * 0.25)
    context.hud.toast('Fome! Segue as setas até uma comida', context.simTime);
  // Lugar reservado da História por perto: avisa uma vez por
  // chegada (sem mecânica ainda, build 59).
  if (!context.isStory() && context.storyMarkers.markers.length && context.simTime > context.storyMarkerToastAt) {
    const near = context.nearestStoryMarker(context.storyMarkers.markers, context.flight.x, context.flight.z, 42);
    if (near && near.name !== context.storyMarkerToastName) {
      context.storyMarkerToastName = near.name;
      context.storyMarkerToastAt = context.simTime + 20;
      context.hud.toast(`${near.name} — chega nas próximas etapas`, context.simTime);
    } else if (!near) context.storyMarkerToastName = '';
  }

  // Build 67: história — pousar no objetivo avança a missão;
  // parceiro guia/segue/dorme junto.
  if (context.isStory()) {
    if (context.mode === 'landed' && !context.storyCard.cardOpen) {
      const { progress, event } = context.storyOnLanded(context.storyProgress, context.flight.x, context.flight.z);
      if (event) {
        context.storyProgress = progress;
        context.save.data.historia.story = { ...progress };
        context.save.persist();
        const card = context.STORY_CARDS[event];
        if (card) context.storyCard.showCard(card.title, card.text, card.button);
        context.storyAssets.setLetterState(context.storyProgress.stage);
        if (event === 'entregou-carta') {
          context.spawnStoryMilho();
          context.applyStorySaturation();
          context.session.score += 50;
          context.sound.ding();
        } else context.sound.chirp();
        context.refreshStoryObjective();
      }
    }
    const stage: StoryStage = context.isStoryStage(context.storyProgress.stage)
      ? context.storyProgress.stage : 'acorda';
    const surfY = (x: number, z: number) => context.collision!.surfaceAt(x, z);
    context.storyAssets.update(dt, context.flight);
    // Balão de fala (build 68): quem está perto e tem o que dizer
    // na etapa atual. Cartão aberto esconde o balão.
    {
      const anchors = context.storyAssets.anchors();
      const near = (pt: { x: number; z: number }, r: number) =>
        Math.hypot(pt.x - context.flight.x, pt.z - context.flight.z) < r;
      let speech: { name: string; text: string } | null = null;
      let anchor: { x: number; y: number; z: number } | null = null;
      if (stage === 'acorda' && context.mode === 'landed') {
        speech = context.STORY_SPEECH.parceiro;
        anchor = { x: context.partner.x, y: context.partner.y + 1.1, z: context.partner.z };
      } else if ((stage === 'acorda' || stage === 'correio')
          && near(context.STORY_POINTS.correio, 42)) {
        speech = context.STORY_SPEECH.correio; anchor = anchors.correio;
      } else if (stage === 'pegar-carta'
          && near(context.STORY_POINTS.donaCida, 30)) {
        speech = context.STORY_SPEECH.donaCida; anchor = anchors.cida;
      } else if (stage === 'primeira-entregue'
          && near(context.STORY_POINTS.donaCida, 26)) {
        speech = context.STORY_SPEECH.donaCidaDepois; anchor = anchors.cida;
      } else if ((stage === 'entregar-carta'
            || stage === 'primeira-entregue')
          && near(context.STORY_POINTS.neto, 30)) {
        speech = context.STORY_SPEECH.neto; anchor = anchors.neto;
      }
      if (speech && anchor && !context.storyCard.cardOpen)
        context.speechBubble.show(speech.name, speech.text, anchor);
      else context.speechBubble.hide();
    }
    if (stage === 'acorda' && context.mode !== 'landed') {
      // Guiando: voa na frente rumo ao correio; se o jogador
      // ficar pra trás, circula esperando sobre o correio.
      const c = context.STORY_POINTS.correio;
      const playerDist = Math.hypot(c.x - context.flight.x, c.z - context.flight.z);
      const partnerDist = Math.hypot(c.x - context.partner.x, c.z - context.partner.z);
      if (partnerDist < 46 && playerDist > 170) {
        const a = context.simTime * 0.35;
        context.partner.update(dt, context.simTime,
          { x: c.x + Math.cos(a) * 42, y: 52, z: c.z + Math.sin(a) * 42,
            landed: false, sleeping: false }, surfY);
      } else {
        context.partner.update(dt, context.simTime,
          { x: c.x, y: 46, z: c.z, landed: playerDist < 60, sleeping: false }, surfY);
      }
    } else if (context.mode === 'landed') {
      context.partner.update(dt, context.simTime,
        { x: context.flight.x + 3.2, y: context.flight.y, z: context.flight.z + 1.5,
          landed: true, sleeping: context.idle.sleeping }, surfY);
    } else {
      const back = 9, side = 4.5;
      context.partner.update(dt, context.simTime, {
        x: context.flight.x - Math.sin(context.flight.heading) * back + Math.cos(context.flight.heading) * side,
        y: context.flight.y + 1.6,
        z: context.flight.z - Math.cos(context.flight.heading) * back - Math.sin(context.flight.heading) * side,
        landed: false, sleeping: false,
      }, surfY);
    }
  }

  // Cocô voando e alvos
  const targets = [
    ...(context.peds ? context.peds.targets(context.simTime) : []),
    ...(context.cars ? context.cars.targets(context.simTime) : []),
    ...(context.bots?.positions() ?? []).map(p => ({ x: p.x, y: p.y, z: p.z, r: 1.6, points: 100, label: 'outro pássaro', onHit: () => {} })),
  ];
  context.poop.update(dt, context.simTime, (x, z) => context.collision!.surfaceAt(x, z), targets,
    (points, label, x, y, z) => {
      const tg = targets.find(t => Math.hypot(t.x - x, t.z - z) < t.r + 1);
      if (tg && (tg as any).onHit) (tg as any).onHit();
      actions.onPoopHit(points, label, x, y, z);
    });
}
  };
}
