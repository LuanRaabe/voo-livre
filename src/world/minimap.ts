// Preview da cidade a partir do próprio grid + minimapa em jogo.
// Grid v2 tem 384x384 células: o mapa base é pré-renderizado uma vez
// por cidade (1 px por célula) e reduzido/girado com drawImage.
// Minijogo (build 45): o minimapa fica centrado no pássaro e gira com o
// rumo, então a frente dele aponta sempre pra cima; clicar abre o mapa
// completo (ui/mapView.ts) centrado nele, com arrastar e zoom.
import { CELL_COLORS } from './materials';
import type { CityManifest } from './cityTypes';

// Metros do centro até a borda do minimapa em jogo (~320 m de diâmetro).
export const MINIMAP_VIEW_RADIUS = 160;
// Zoom do mapa completo: múltiplo do "cabe na tela" (1 = cidade inteira).
export const MAP_ZOOM_MIN = 0.55;
export const MAP_ZOOM_MAX = 12;

const baseCache = new WeakMap<CityManifest, HTMLCanvasElement>();
export function baseMap(manifest: CityManifest): HTMLCanvasElement {
  let base = baseCache.get(manifest);
  if (base) return base;
  const N = manifest.size;
  base = document.createElement('canvas');
  base.width = N; base.height = N;
  const g = base.getContext('2d')!;
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    g.fillStyle = CELL_COLORS[manifest.cells[z * N + x]] || '#999';
    g.fillRect(x, z, 1, 1);
  }
  baseCache.set(manifest, base);
  return base;
}

export interface MapPlayer { x: number; z: number; heading: number; }

// Coordenadas do minimapa girado: centro no pássaro e a frente dele
// (avanço = (sin heading, cos heading)) sempre apontando pra cima.
// A direita da câmera (-cos heading, sin heading) cai pra direita.
export function minimapProject(
  px: number, pz: number, heading: number,
  wx: number, wz: number, pxPerMeter: number, centerPx: number,
): { x: number; y: number } {
  const dx = wx - px, dz = wz - pz;
  const c = Math.cos(heading), s = Math.sin(heading);
  return {
    x: centerPx + pxPerMeter * (-c * dx + s * dz),
    y: centerPx + pxPerMeter * (-s * dx - c * dz),
  };
}

// Mapa completo (norte pra cima): ângulo da seta do pássaro no canvas.
// Gira o "pra cima" local (0,-1) até (sin heading, cos heading).
export function mapArrowAngle(heading: number): number {
  return Math.PI - heading;
}

export function clampMapCenter(v: number, halfWorld: number): number {
  return Math.max(-halfWorld, Math.min(halfWorld, v));
}

export function clampMapZoom(z: number): number {
  return Math.max(MAP_ZOOM_MIN, Math.min(MAP_ZOOM_MAX, z));
}

// Minimapa em jogo: pedaço do mapa ao redor do pássaro, girando com o
// rumo dele (o pombo aponta sempre pra cima). POIs entram como pontos.
export function drawPlayerMinimap(canvas: HTMLCanvasElement, manifest: CityManifest, player: MapPlayer) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const size = canvas.width, half = size / 2;
  const N = manifest.size, CS = manifest.cellSize, world = N * CS;
  const scale = half / MINIMAP_VIEW_RADIUS; // px por metro
  const base = baseMap(manifest);

  g.save();
  g.beginPath(); g.arc(half, half, half - 1, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#55707f'; g.fillRect(0, 0, size, size);

  // No referencial girado, mundo +x/+z viram +x/+y do canvas; a rotação
  // (heading + PI) leva o avanço do pássaro pra cima da tela.
  g.save();
  g.translate(half, half);
  g.rotate(Math.PI + player.heading);
  g.imageSmoothingEnabled = true;
  const offX = -(player.x / CS + N / 2) * CS * scale;
  const offZ = -(player.z / CS + N / 2) * CS * scale;
  g.drawImage(base, offX, offZ, world * scale, world * scale);
  g.restore();

  g.fillStyle = '#e63946';
  g.strokeStyle = '#fff';
  g.lineWidth = 1.5;
  for (const poi of manifest.pois) {
    const p = minimapProject(player.x, player.z, player.heading, poi.x, poi.z, scale, half);
    if (Math.hypot(p.x - half, p.y - half) > half - 5) continue;
    g.beginPath(); g.arc(p.x, p.y, Math.max(2.2, size * 0.017), 0, Math.PI * 2);
    g.fill(); g.stroke();
  }

  // Pássaro no centro, sempre apontando pra cima.
  g.translate(half, half);
  g.fillStyle = '#fff'; g.strokeStyle = '#1d3557'; g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(0, -size * 0.055);
  g.lineTo(size * 0.038, size * 0.048);
  g.lineTo(0, size * 0.028);
  g.lineTo(-size * 0.038, size * 0.048);
  g.closePath(); g.fill(); g.stroke();
  g.restore();
}

// Preview estático da cidade inteira (cards do menu e troca de cidade).
export function drawMinimap(canvas: HTMLCanvasElement, manifest: CityManifest, player?: MapPlayer) {
  const g = canvas.getContext('2d')!;
  const N = manifest.size, s = canvas.width / N;
  g.imageSmoothingEnabled = true;
  g.drawImage(baseMap(manifest), 0, 0, canvas.width, canvas.height);
  g.fillStyle = '#e63946';
  for (const poi of manifest.pois) {
    const px = (poi.x / manifest.cellSize + N / 2) * s, pz = (poi.z / manifest.cellSize + N / 2) * s;
    g.beginPath(); g.arc(px, pz, Math.max(2, s * 6), 0, Math.PI * 2); g.fill();
  }
  if (player) {
    const px = (player.x / manifest.cellSize + N / 2) * s, pz = (player.z / manifest.cellSize + N / 2) * s;
    g.save(); g.translate(px, pz); g.rotate(mapArrowAngle(player.heading));
    g.fillStyle = '#fff'; g.strokeStyle = '#1d3557'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -6); g.lineTo(4, 5); g.lineTo(-4, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
