import type { GameActionsContext } from './gameRuntimeContext';

export function createGameActions(context: GameActionsContext) {
  const api = {
    finishIntro() {
  if (!context.intro.active) return;
  context.intro.active = false;
  context.$('intro-skip').style.display = 'none';
  if (!context.isCat()) context.flight.speed = context.species.cruise;
  context.prevFlight = { ...context.flight };
  context.followCam.resetOrbit();
  context.followCam.snap(context.flight.x, context.flight.y, context.flight.z, context.flight.heading);
  context.hud.setVisible(true); context.touch.setVisible(true);
  context.minimapEl.style.display = 'block';
  context.input.clearPressed();
  context.tutorial.start(context.input.device);
},
    surfaceWithCars(x: number, z: number, refY = Infinity) {
  let best = context.collision ? context.collision.surfaceAt(x, z, refY) : 0;
  if (context.cars)
    for (const b of context.cars.bodies(context.simTime))
      if (refY >= b.h - 0.6 &&
          context.isPointInsideOBB(x, z, b, 0.2))
        best = Math.max(best, b.h); // teto do carro, já com o relevo
  return best;
},
    tryPoop() {
  if (context.state.state !== 'flying' || context.mode === 'landed' || context.poop.cooldown > 0) return;
  const vx = Math.sin(context.flight.heading) * context.flight.speed, vz = Math.cos(context.flight.heading) * context.flight.speed;
  context.poop.drop(context.flight.x, context.flight.y, context.flight.z, vx, vz);
  context.poopAnimT = 0; // rabinho levanta junto (build 89)
  context.tutorial.complete('poop');
  context.hunger.hunger = Math.max(0, context.hunger.hunger - 1.2);
  context.sound.splat();
},
    tryLandToggle() {
  if (context.state.state !== 'flying' || !context.collision) return;
  if (context.takeoff.phase === 'crouch') return; // já agachando pra pular
  if (context.isCat()) {
    if (context.catClimb.active) {
      context.catClimb.active = false;
      context.bird?.setShadowVisible?.(true);
      context.flight.x += context.catClimb.nx * 0.45;
      context.flight.z += context.catClimb.nz * 0.45;
      context.flight.vy = 4.6;
      context.mode = 'falling';
      context.sound.jump();
      return;
    }
    if (context.mode === 'landed') {
      context.flight.vy = 5.6;
      context.mode = 'falling';
      context.sound.jump();
      context.flight.speed = Math.max(context.flight.speed, context.species.walkSpeed * 0.8);
    }
    return;
  }
  if (context.mode === 'landed') {
    context.tutorial.complete('takeoff');
    context.peckT = -1; // decolar cancela a ciscada
    // Decolagem com pulo: agacha ~0,12 s e só então sai do chão
    // (o impulso é aplicado no update, quando justJumped dispara).
    context.startTakeoff(context.takeoff, true);
    context.settleRemaining = 0;
  } else if (context.mode === 'falling') {
    // Resgate no meio da queda: sem agachar, rajada direta.
    context.startTakeoff(context.takeoff, false);
    context.mode = 'flying';
    context.flight.speed = Math.max(context.flight.speed, context.species.cruise * 0.8);
    context.flight.pitch = Math.max(context.flight.pitch, 0.34); context.flight.vy = 0;
    context.hunger.energy = Math.max(0, context.hunger.energy - 6);
    context.sound.playAction(context.species.id, context.hovering ? 'hover' : 'flap');
  } else if (context.mode === 'landing') {
    context.mode = 'flying'; context.landingApproach = false; context.hud.toast('Arrependeu-se. Segue o voo!', context.simTime);
  } else {
    if (context.batHanging) {
      context.batHanging = false;
      context.mode = 'flying';
      context.flight.y -= 0.4;
      context.flight.speed = context.species.cruise * 0.7;
      context.flight.pitch = 0.05;
      context.sound.playAction(context.species.id, context.hovering ? 'hover' : 'flap');
      return;
    }
    const surf = api.surfaceWithCars(context.flight.x, context.flight.z, context.flight.y);
    const heightAbove = context.flight.y - surf;
    if (context.hovering) {
      context.hovering = false;
      if (heightAbove >= -0.6 && heightAbove < 22) { context.mode = 'landing'; context.landingApproach = true; context.hud.toast('Pousando…', context.simTime); }
      else context.hud.toast('Voltando ao voo', context.simTime);
    } else {
      // Pousar: voa e desacelera até parar antes de pairar.
      context.mode = 'landing'; context.landingApproach = true;
      context.hud.toast('Pousando…', context.simTime);
    }
  }
},
    canPeckNow() {
  return context.state.state === 'flying' && context.mode === 'landed' && !!context.collision &&
    context.canPeckCell(context.collision.cellAt(context.flight.x, context.flight.z)) &&
    api.surfaceWithCars(context.flight.x, context.flight.z, context.flight.y) <=
      (context.collision ? context.collision.terrainAt(context.flight.x, context.flight.z) : 0) + 0.6 &&
    !context.swimmingNow;
},
    tryPeck() {
  if (!api.canPeckNow() || context.peckT >= 0 || context.peckCooldown > 0 || context.takeoff.phase === 'crouch') return;
  context.peckT = 0;
  context.idle.idleTime = 0; context.idle.gesture = null; context.idle.sleeping = false;
},
    finishPeck() {
  context.peckT = -1;
  context.peckCooldown = context.PECK_COOLDOWN;
  context.tutorial.complete('peck');
  if (context.rollWorm()) {
    if (!context.isStory()) context.hunger.eat(context.WORM_HUNGER);
    context.session.score += context.WORM_SCORE; context.meals++;
    context.hud.toast(`+${context.WORM_SCORE} minhoca! Achou ciscando.`, context.simTime);
    context.sound.chirp();
    if (context.currentSel) {
      const prog = context.save.progressFor(context.save.modeData().cityKey);
      prog.meals++; prog.bestScore = Math.max(prog.bestScore, context.session.score);
      context.save.persist();
    }
  } else {
    context.hud.toast('Ciscou… nada dessa vez.', context.simTime);
  }
},
    onPoopHit(points: number, label: string, x: number, y: number, z: number) {
  const hit = context.registerPoopHit(context.combo, points, context.simTime);
  context.session.score += hit.points; context.poopHits++;
  context.hud.toast(hit.active
    ? `Combo x${hit.multiplier}! +${hit.points} cocô no ${label}!`
    : `+${hit.points} cocô no ${label}!`, context.simTime);
  context.sound.ding(); context.followCam.shake = Math.max(context.followCam.shake, 0.25);
  if (context.currentSel) {
    const prog = context.save.progressFor(context.save.modeData().cityKey);
    prog.poopHits++; prog.bestScore = Math.max(prog.bestScore, context.session.score);
    context.save.persist();
  }
}
  };
  return api;
}

export type GameRuntimeActions = ReturnType<typeof createGameActions>;
