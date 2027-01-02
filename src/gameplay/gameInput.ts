import type { GameRuntimeActions } from './gameActions';
import type { GameSimulationContext } from './gameRuntimeContext';

type GameInputContext = Pick<GameSimulationContext,
  'bird' | 'closeDebug' | 'closeMap' | 'collision' | 'debugOn' | 'exitPhotoMode' |
  'flapEnvelope' | 'flapPhysics' | 'flappingNow' | 'flight' | 'followCam' |
  'gamepad' | 'groundSpeed' | 'hunger' | 'input' | 'intro' | 'isStory' |
  'mapView' | 'menu' | 'mode' | 'openDebug' | 'padActive' | 'padCamDragging' |
  'pauseGame' | 'photoMode' | 'prevFlight' | 'resumeGame' | 'simTime' | 'sound' | 'state' |
  'syncMuteButton' | 'triggerManualAction' | 'tutorial'
>;

export function createGameInput(context: GameInputContext, actions: GameRuntimeActions) {
  return {
    prepare(dt: number): boolean {
      context.input.pad = context.gamepad.poll();
      if (context.padActive(context.input.pad)) context.input.device = 'gamepad';
      if (document.body.dataset.device !== context.input.device)
        document.body.dataset.device = context.input.device;
      context.menu.setContext(context.input.device);
      context.tutorial.setContext(context.input.device);

      if (context.intro.active) {
        context.simTime += dt;
        context.intro.t += dt;
        context.prevFlight = { ...context.flight };
        context.flight.x += Math.sin(context.flight.heading) * context.flight.speed * dt;
        context.flight.z += Math.cos(context.flight.heading) * context.flight.speed * dt;
        context.flight.y += Math.sin(context.intro.t * 2.2) * 1.6 * dt;
        context.flight.pitch = Math.sin(context.intro.t * 2.2) * 0.05;
        context.flight.bank = Math.sin(context.intro.t * 1.4) * 0.12;
        context.flappingNow = true;
        context.flapEnvelope = 1;
        context.flapPhysics = 1;
        if (context.intro.t >= context.intro.dur || context.input.anyPressed() ||
            context.gamepad.pressed.poop || context.gamepad.pressed.land ||
            context.gamepad.pressed.peck || context.gamepad.pressed.look ||
            context.gamepad.pressed.sing || context.gamepad.pressed.bath ||
            context.gamepad.pressed.sleep || context.gamepad.pressed.start)
          actions.finishIntro();
        return false;
      }

      if (context.state.state === 'debug') {
        if (context.input.pressed('Escape') || context.input.pressed('F2')) context.closeDebug();
        return false;
      }
      if (context.mapView.isOpen) {
        if (context.input.pressed('Escape') || context.input.pressed('KeyP') || context.gamepad.pressed.start)
          context.closeMap();
        return false;
      }

      context.simTime += dt;
      if (context.isStory()) context.hunger.hunger = 100;
      if (context.input.pressed('F2')) {
        if (context.state.state === 'menu') context.openDebug('menu');
        else if (context.state.state === 'paused') context.openDebug('paused');
        else if (context.state.state === 'flying') {
          context.pauseGame();
          context.openDebug('paused');
        }
        return false;
      }
      if (context.photoMode && (context.input.pressed('Escape') ||
          context.input.pressed('KeyP') || context.gamepad.pressed.start)) {
        context.exitPhotoMode();
        return false;
      }
      if (context.input.pressed('Escape') || context.input.pressed('KeyP') || context.gamepad.pressed.start) {
        if (context.state.state === 'flying') context.pauseGame();
        else if (context.state.state === 'paused') context.resumeGame();
      }
      if (context.input.pressed('KeyM')) {
        context.sound.muted = !context.sound.muted;
        context.syncMuteButton();
      }
      if (context.input.pressed('Backquote') || context.input.pressed('F9'))
        context.debugOn = !context.debugOn;
      if (context.state.state !== 'flying' || !context.collision || !context.bird) return false;

      context.prevFlight = { ...context.flight };
      if (context.input.pressed('KeyF') || context.gamepad.pressed.poop) actions.tryPoop();
      if (context.input.pressed('KeyE') || context.gamepad.pressed.land) actions.tryLandToggle();
      if (context.input.pressed('KeyC') || context.gamepad.pressed.peck) actions.tryPeck();
      if (context.input.pressed('Digit1') || context.gamepad.pressed.look) context.triggerManualAction('look');
      if (context.input.pressed('Digit2') || context.gamepad.pressed.sing) context.triggerManualAction('sing');
      if (context.input.pressed('Digit3') || context.gamepad.pressed.bath) context.triggerManualAction('bath');
      if (context.input.pressed('Digit4') || context.gamepad.pressed.sleep) context.triggerManualAction('sleep');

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

      if (context.input.pad?.connected) {
        const { camX, camY, zoomIn, zoomOut } = context.input.pad;
        if (camX !== 0 || camY !== 0) {
          context.followCam.dragBy(camX * dt * 340, camY * dt * 260);
          context.padCamDragging = true;
        } else if (context.padCamDragging) {
          context.followCam.endDrag();
          context.padCamDragging = false;
        }
        if (zoomIn !== zoomOut && !(context.input.pad?.connected && context.flight.speed <= 0.05))
          context.followCam.zoomBy(Math.exp((zoomOut ? 1 : -1) * 1.6 * dt));
      } else if (context.padCamDragging) {
        context.followCam.endDrag();
        context.padCamDragging = false;
      }
      return true;
    },
  };
}
