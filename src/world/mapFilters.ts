// Filtros de marcadores do mapa completo (build 69).
// Cada modo mostra só os filtros que fazem sentido: comida é do Modo
// Livre; ninho e objetivo são do Modo História; marcadores
// personalizados (alfinetes) e locais de interesse valem nos dois.
import type { GameMode } from '../core/modes';

export type MapFilterId = 'food' | 'pins' | 'poi' | 'nest' | 'goal';
export type MapFilters = Record<MapFilterId, boolean>;

export const MAP_FILTER_ORDER: MapFilterId[] = ['food', 'pins', 'poi', 'nest', 'goal'];

export const MAP_FILTER_LABELS: Record<MapFilterId, string> = {
  food: 'Comida',
  pins: 'Marcadores personalizados',
  poi: 'Locais de interesse',
  nest: 'Ninho',
  goal: 'Objetivo',
};

export function filtersForMode(mode: GameMode): MapFilterId[] {
  return mode === 'historia'
    ? ['pins', 'poi', 'nest', 'goal']
    : ['food', 'pins', 'poi'];
}

export function defaultMapFilters(): MapFilters {
  return { food: true, pins: true, poi: true, nest: true, goal: true };
}

export function toggleMapFilter(filters: MapFilters, id: MapFilterId): MapFilters {
  return { ...filters, [id]: !filters[id] };
}

// POIs da História: ninho tem filtro próprio; missões e parceiro caem
// em "Objetivo"; os demais são locais de interesse.
export function poiFilterId(kind: string): 'poi' | 'nest' | 'goal' {
  if (kind === 'historia-ninho') return 'nest';
  if (kind.startsWith('historia-')) return 'goal';
  return 'poi';
}
