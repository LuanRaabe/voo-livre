// Filtros de marcadores do mapa (build 73).
//
// Ao abrir o mapa completo (clique no minimapa) dá pra ligar e
// desligar cada categoria; o minimapa em jogo mostra o essencial
// do filtro ativo e a missão atual SEMPRE, mesmo com o filtro de
// missões desligado (é o objetivo do momento, não pode sumir).
//
// Base aproveitada do Freebuff: a ideia e o desenho de categorias
// por modo vêm da PR #35 (src/world/mapFilters.ts, alfinete +
// contraste, ainda aberta sobre a main) e os pontos de comida no
// mapa/minimapa vêm da PR #31 (builds 67–68 da main, já mergeada).
// Aqui as categorias ganham missão atual, ninho/correio e parceiro
// ao vivo, que só existem na branch da História. Build 80: o
// alfinete da #35 entra por cima, como categoria própria
// ('pins', nos dois modos) sobre estes mesmos chips.
import type { GameMode } from '../core/modes';

export type MapFilterId = 'mission' | 'food' | 'places' | 'partner' | 'poi' | 'pins';
export type MapFilters = Record<MapFilterId, boolean>;

export const MAP_FILTER_ORDER: MapFilterId[] =
  ['mission', 'food', 'places', 'partner', 'poi', 'pins'];

export const MAP_FILTER_LABELS: Record<MapFilterId, string> = {
  mission: 'Missões',
  food: 'Comida',
  places: 'Ninho e correio',
  partner: 'Parceiro',
  poi: 'Pontos de interesse',
  pins: 'Alfinetes',
};

// Cor do pontinho de cada categoria (chips do mapa e marcadores).
export const MAP_FILTER_COLORS: Record<MapFilterId, string> = {
  mission: '#ffd23f',
  food: '#7bc950',
  places: '#f4a259',
  partner: '#4cc9f0',
  poi: '#e63946',
  pins: '#b56bff',
};

// Cada modo mostra só os filtros que fazem sentido: comida é do
// Livre (História não tem fome); missão, ninho/correio e parceiro
// são da História; pontos de interesse e alfinetes valem nos dois.
export function filtersForMode(mode: GameMode): MapFilterId[] {
  return mode === 'historia'
    ? ['mission', 'places', 'partner', 'poi', 'pins']
    : ['food', 'poi', 'pins'];
}

export function defaultMapFilters(): MapFilters {
  return { mission: true, food: true, places: true, partner: true, poi: true, pins: true };
}

export function toggleMapFilter(filters: MapFilters, id: MapFilterId): MapFilters {
  return { ...filters, [id]: !filters[id] };
}

// Categoria de um POI do manifest: missões reservadas caem em
// "Missões", ninho/parceiro reservados em "Ninho e correio"
// (o parceiro ao vivo tem filtro próprio), o resto é ponto de
// interesse comum.
export function poiFilterId(kind: string): MapFilterId {
  if (kind === 'historia-missao') return 'mission';
  if (kind.startsWith('historia-')) return 'places';
  return 'poi';
}

// Um marcador desenhável no mapa completo e no minimapa. `current`
// é a missão ativa: nome + distância no mapa completo e presença
// garantida no minimapa.
export interface MapMarker {
  x: number;
  z: number;
  category: MapFilterId;
  name?: string;
  color?: string; // comida pinta pela cor do tipo
  current?: boolean;
}

// O que o filtro deixa passar. No minimapa (`missionAlways`) a
// missão atual entra mesmo com o filtro de missões desligado.
export function visibleMarkers(
  markers: readonly MapMarker[], filters: MapFilters,
  opts: { missionAlways?: boolean } = {},
): MapMarker[] {
  return markers.filter(m =>
    filters[m.category] || (opts.missionAlways && m.current));
}

// Distância legível pro rótulo da missão: metros até 1 km,
// depois km com uma casa (a Cidade Grande tem 9,2 km de lado).
export function formatMapDistance(meters: number): string {
  const m = Math.max(0, Math.round(meters));
  if (m < 1000) return `${m} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}
