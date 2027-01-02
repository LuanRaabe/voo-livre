import type { StateMachine } from '../core/state';
import type { SessionState } from '../core/sessionState';
import type { MenuSelection } from './menu';
import type { Input } from '../core/input';
import type { CityManifest } from '../world/cityTypes';
import type { FlightState } from '../birds/flight';
import type { StoryProgress } from '../core/save';
import type { Partner } from '../gameplay/partner';
import type { FoodSystem } from '../gameplay/food';
import type { Hud } from './hud';
import { MapView } from './mapView';
import {
  defaultMapFilters, poiFilterId, type MapFilters, type MapMarker,
} from '../world/mapFilters';
import { nextMapPinIndex, type MapPin } from '../world/minimap';
import { STORY_POINTS, isStoryStage, storyObjective, type StoryStage } from '../gameplay/story';

interface GameMapControllerOptions {
  state: StateMachine;
  input: Input;
  session: SessionState;
  getManifest(): CityManifest | null;
  getSelection(): MenuSelection | null;
  getFlight(): FlightState;
  isStory(): boolean;
  getStoryProgress(): StoryProgress;
  partner: Partner;
  food: FoodSystem;
  foodRadarRange: number;
  foodColor: Record<string, number>;
  foodLabel: Record<string, string>;
  hud: Hud;
  resumeGame(): void;
}

export function createGameMapController(options: GameMapControllerOptions) {
  let mapPins: MapPin[] = [];
  let mapFilters = defaultMapFilters();
  let returnTo: 'flying' | 'paused' = 'flying';
  const minimapEl = document.getElementById('minimap') as HTMLCanvasElement;
  const pauseEl = document.getElementById('pause')!;
  let mapView: MapView;

  function clearMapPins(): void {
    mapPins = [];
    options.session.activePin = -1;
    mapView.setPins(mapPins, options.session.activePin);
    options.hud.setPin(null);
  }

  function selectMapPin(index: number): void {
    if (index < 0 || index >= mapPins.length) return;
    options.session.activePin = index;
    mapView.setPins(mapPins, options.session.activePin);
  }

  function cycleMapPin(): void {
    if (mapPins.length < 2) return;
    selectMapPin(nextMapPinIndex(options.session.activePin, mapPins.length));
  }

  function buildMapMarkers(foodCount: number): MapMarker[] {
    const manifest = options.getManifest();
    if (!manifest) return [];
    const markers: MapMarker[] = manifest.pois.map(poi => ({
      x: poi.x,
      z: poi.z,
      category: poiFilterId(poi.kind),
      name: poi.name.replace(/\s*\(reservado\)\s*$/, ''),
    }));
    if (options.isStory()) {
      const progress = options.getStoryProgress();
      const stage = isStoryStage(progress.stage) ? progress.stage : 'acorda';
      const objective = storyObjective(stage);
      if (objective) markers.push({
        x: objective.point.x,
        z: objective.point.z,
        category: 'mission',
        name: objective.point.name,
        current: true,
      });
      markers.push({
        x: STORY_POINTS.correio.x,
        z: STORY_POINTS.correio.z,
        category: 'places',
        name: STORY_POINTS.correio.name,
      });
      if (options.partner.visible) markers.push({
        x: options.partner.x,
        z: options.partner.z,
        category: 'partner',
        name: 'Parceiro',
      });
    } else {
      const flight = options.getFlight();
      for (const item of options.food.nearest(flight.x, flight.z, options.foodRadarRange, foodCount)) {
        markers.push({
          x: item.x,
          z: item.z,
          category: 'food',
          name: options.foodLabel[item.kind] || item.kind,
          color: '#' + options.foodColor[item.kind].toString(16).padStart(6, '0'),
        });
      }
    }
    return markers;
  }

  function closeMap(): void {
    if (!mapView.isOpen) return;
    mapView.close();
    if (returnTo === 'paused' && options.state.state === 'paused')
      pauseEl.style.display = 'flex';
    else if (options.state.state === 'paused') options.resumeGame();
    options.input.clearPressed();
  }

  mapView = new MapView(() => closeMap(), (pins, active) => {
    mapPins = pins.map(pin => ({ ...pin }));
    options.session.activePin = active;
  });

  function openMap(): void {
    const manifest = options.getManifest();
    if ((options.state.state !== 'flying' && options.state.state !== 'paused') || !manifest) return;
    const flight = options.getFlight();
    returnTo = options.state.state === 'paused' ? 'paused' : 'flying';
    options.state.set('paused');
    pauseEl.style.display = 'none';
    mapView.open(
      manifest,
      { x: flight.x, z: flight.z, heading: flight.heading },
      {
        mode: options.getSelection()?.mode ?? 'livre',
        markers: buildMapMarkers(40),
        filters: mapFilters,
        onFilters: filters => { mapFilters = filters; },
      },
    );
    mapView.setPins(mapPins, options.session.activePin);
    options.input.clearPressed();
  }

  minimapEl.addEventListener('click', openMap);

  return {
    mapView,
    minimapEl,
    clearMapPins,
    selectMapPin,
    cycleMapPin,
    buildMapMarkers,
    openMap,
    closeMap,
    get mapPins() { return mapPins; },
    set mapPins(value: MapPin[]) { mapPins = value; },
    get mapFilters() { return mapFilters; },
    set mapFilters(value: MapFilters) { mapFilters = value; },
  };
}
