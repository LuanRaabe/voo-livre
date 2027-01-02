import type { GameRuntimeContext } from './gameRuntimeContext';
import { setPredioNightFactor } from '../world/chunkBuilder';

type GameWorldFrameContext = Pick<GameRuntimeContext,
  'bots' | 'camera' | 'cars' | 'collision' | 'currentSel' | 'dayNight' | 'dogs' |
  'envTime' | 'flight' | 'food' | 'gameEvents' | 'hemi' | 'hud' | 'hunger' |
  'isCat' | 'mapPins' | 'mapView' | 'missions' | 'mode' | 'peds' |
  'quality' | 'qualityPrefs' | 'reportFreeMission' | 'scene' | 'session' |
  'simTime' | 'speechBubble' | 'streetProps' | 'storyMarkers' | 'streamer' |
  'sun' | 'thermals' | 'timeOfDay' | 'updateDistrictBuildingsSmoke' |
  'setDistrictBuildingsNightFactor' | 'weather' | 'weatherMode'
>;

export function createGameWorldFrame(context: GameWorldFrameContext) {
  return {
    update(dt: number): void {
      if (!context.collision || !context.streamer) return;

      context.streamer.update(context.flight.x, context.flight.z, context.flight.heading);
      const activeChunkKeys = context.streamer.activeChunkKeys;
      context.storyMarkers.update(context.envTime);
      context.speechBubble.update(context.camera);
      context.food.update(context.simTime, context.flight.x, context.flight.z);
      if (context.peds && context.qualityPrefs.traffic !== 'desligado')
        context.peds.update(
          dt * (context.qualityPrefs.traffic === 'baixo' ? 0.65 : 1),
          context.simTime, context.flight.x, context.flight.z,
          context.qualityPrefs.traffic === 'baixo' ? Math.max(context.quality.tier, 3) : context.quality.tier,
        );
      const dayNight = context.dayNight.update(
        context.envTime, context.timeOfDay, context.scene, context.sun, context.hemi,
      );
      context.session.nightFactor = dayNight.nightFactor;
      context.setDistrictBuildingsNightFactor(context.session.nightFactor);
      setPredioNightFactor(context.session.nightFactor);
      context.updateDistrictBuildingsSmoke(context.envTime);
      context.weather.update(dt, context.flight.x, context.flight.y, context.flight.z, context.weatherMode);
      context.dogs?.update(dt, context.simTime, context.flight.x, context.flight.z);
      context.missions.update(dt, {
        simTime: context.simTime,
        x: context.flight.x,
        y: context.flight.y,
        z: context.flight.z,
        landed: context.mode === 'landed',
        isFreeMode: context.currentSel?.mode === 'livre',
        onDeliveryPinChanged: target => {
          if (context.session.activePin < 0) {
            context.mapPins = [{ x: target.x, z: target.z }];
            context.mapView.setPins(context.mapPins, -1);
          }
        },
      });
      if (context.streetProps && context.flight.y < 24 && context.simTime > context.session.lastStreetToastAt) {
        const streetName = context.streetProps.streetNameAt(context.flight.x, context.flight.z);
        if (streetName && streetName !== context.session.lastStreetName) {
          context.session.lastStreetName = streetName;
          context.session.lastStreetToastAt = context.simTime + 12;
          context.hud.toast(streetName, context.simTime);
        }
      }
      if (context.mode === 'flying') {
        const distance = Math.hypot(
          context.flight.x - context.session.lastMissionPosX,
          context.flight.z - context.session.lastMissionPosZ,
        );
        if (distance < 25) {
          context.session.missionDistAcc += distance;
          if (context.session.missionDistAcc >= 25) {
            context.reportFreeMission('flyDist', Math.floor(context.session.missionDistAcc));
            context.session.missionDistAcc = 0;
          }
        }
        context.session.lastMissionPosX = context.flight.x;
        context.session.lastMissionPosZ = context.flight.z;
      }
      if (context.cars && context.qualityPrefs.traffic !== 'desligado')
        context.cars.update(
          dt * (context.qualityPrefs.traffic === 'baixo' ? 0.65 : 1),
          context.simTime, context.flight.x, context.flight.z,
          { x: context.flight.x, y: context.flight.y, z: context.flight.z, landed: context.mode === 'landed' },
          context.peds ? context.peds.crossingPositions() : [],
          context.streetProps
            ? street => context.streetProps!.signalBrakeScale(
              context.simTime, street.x, street.z, street.axis, street.dir, street.length ?? 4.3,
            )
            : undefined,
          context.session.nightFactor,
        );
      context.streetProps?.update(dt, {
        simTime: context.simTime, x: context.flight.x, z: context.flight.z, activeChunkKeys,
      });
      if (context.thermals && !context.isCat() && context.mode === 'flying') {
        const lift = context.thermals.update(dt, {
          simTime: context.simTime,
          x: context.flight.x, y: context.flight.y, z: context.flight.z, activeChunkKeys,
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
          simTime: context.simTime,
          x: context.flight.x, y: context.flight.y, z: context.flight.z, activeChunkKeys,
        });
      }
      context.bots?.update(dt, context.simTime, context.flight.x, context.flight.z, context.collision);
    },
  };
}
