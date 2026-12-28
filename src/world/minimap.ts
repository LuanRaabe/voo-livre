// Preview da cidade a partir do próprio grid + minimapa em jogo.
// Grid v2 tem 384x384 células: o mapa base é pré-renderizado uma vez
// por cidade (1 px por célula) e reduzido/girado com drawImage.
// Minijogo (build 45): o minimapa fica centrado no pássaro e gira com o
// rumo, então a frente dele aponta sempre pra cima; clicar abre o mapa
// completo (ui/mapView.ts) centrado nele, com arrastar e zoom.
import { CELL_COLORS } from './materials';
import type { CityManifest } from './cityTypes';
import { foodCssColor } from '../gameplay/food';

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
export interface MapFood { kind: string; x: number; z: number; }

// Comida próxima no minimapa girado: projeta pelo mesmo referencial do
// pássaro e descarta o que fica fora do círculo visível.
export function minimapFoodPoints(
  player: MapPlayer, foods: readonly MapFood[], pxPerMeter: number,
  centerPx: number, margin = 5,
): Array<{ x: number; y: number; kind: string }> {
  const out: Array<{ x: number; y: number; kind: string }> = [];
  for (const f of foods) {
    const p = minimapProject(player.x, player.z, player.heading, f.x, f.z, pxPerMeter, centerPx);
    if (Math.hypot(p.x - centerPx, p.y - centerPx) > centerPx - margin) continue;
    out.push({ ...p, kind: f.kind });
  }
  return out;
}

// Mapa completo (norte pra cima): mundo -> pixel da tela.
export function mapProject(
  centerX: number, centerZ: number, scale: number, screenW: number, screenH: number,
  wx: number, wz: number,
): { x: number; y: number } {
  return { x: screenW / 2 + (wx - centerX) * scale, y: screenH / 2 + (wz - centerZ) * scale };
}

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

// Janela do mapa base que o minimapa recorta por frame (build 47):
// quadrado ao redor do pássaro grande o bastante pra cobrir o círculo
// visível em qualquer rotação (lado = diagonal do círculo + margem),
// em vez de desenhar a cidade inteira girada (922x922 px) a cada
// redraw. sx/sy/dx/dy são fracionários de propósito: arredondar pra
// célula/pixel faria o mapa andar em trancos de 4 m; com offset
// sub-pixel o blit desliza liso junto com o voo. Perto da borda a
// janela trava dentro do mapa e o dx/dy compensa, sem mudar a
// correspondência célula -> pixel.
export function minimapWindow(
  sizeCells: number, cellSize: number, player: { x: number; z: number }, pxPerMeter: number,
): { sx: number; sy: number; sw: number; sh: number; dx: number; dy: number; dw: number; dh: number } {
  const win = Math.min(sizeCells, Math.ceil((MINIMAP_VIEW_RADIUS * 2 * Math.SQRT2) / cellSize) + 2);
  const pcx = player.x / cellSize + sizeCells / 2; // pássaro em células
  const pcz = player.z / cellSize + sizeCells / 2;
  const sx = Math.max(0, Math.min(sizeCells - win, pcx - win / 2));
  const sy = Math.max(0, Math.min(sizeCells - win, pcz - win / 2));
  const cellPx = cellSize * pxPerMeter;
  return {
    sx, sy, sw: win, sh: win,
    dx: (sx - pcx) * cellPx, dy: (sy - pcz) * cellPx,
    dw: win * cellPx, dh: win * cellPx,
  };
}

const ctxCache = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

// Minimapa em jogo: pedaço do mapa ao redor do pássaro, girando com o
// rumo dele (o pombo aponta sempre pra cima). POIs entram como pontos.
// Desenhado a cada frame do render (build 47), com a mesma posição
// interpolada do pássaro/câmera — custo é um blit recortado de
// ~278x278 px do mapa pré-renderizado, sem throttle.
export function drawPlayerMinimap(canvas: HTMLCanvasElement, manifest: CityManifest, player: MapPlayer, foods: readonly MapFood[] = []) {
  let g = ctxCache.get(canvas);
  if (!g) {
    g = canvas.getContext('2d') ?? undefined;
    if (!g) return;
    ctxCache.set(canvas, g);
  }
  const size = canvas.width, half = size / 2;
  const scale = half / MINIMAP_VIEW_RADIUS; // px por metro

  g.save();
  g.beginPath(); g.arc(half, half, half - 1, 0, Math.PI * 2); g.clip();
  g.fillStyle = '#55707f'; g.fillRect(0, 0, size, size);

  // No referencial girado, mundo +x/+z viram +x/+y do canvas; a rotação
  // (heading + PI) leva o avanço do pássaro pra cima da tela.
  const w = minimapWindow(manifest.size, manifest.cellSize, player, scale);
  g.save();
  g.translate(half, half);
  g.rotate(Math.PI + player.heading);
  g.imageSmoothingEnabled = true;
  g.drawImage(baseMap(manifest), w.sx, w.sy, w.sw, w.sh, w.dx, w.dy, w.dw, w.dh);
  g.restore();

  // Comida próxima (build 63): mesmos pontos do radar, cor por tipo.
  const foodRadius = Math.max(1.8, size * 0.014);
  g.strokeStyle = '#fff';
  g.lineWidth = 1;
  for (const f of minimapFoodPoints(player, foods, scale, half)) {
    g.beginPath(); g.arc(f.x, f.y, foodRadius, 0, Math.PI * 2);
    g.fillStyle = foodCssColor(f.kind); g.fill(); g.stroke();
  }

  g.fillStyle = '#e63946';
  g.strokeStyle = '#fff';
  g.lineWidth = 1.5;
  const c = Math.cos(player.heading), s = Math.sin(player.heading);
  for (const poi of manifest.pois) {
    const ddx = poi.x - player.x, ddz = poi.z - player.z;
    const px = half + scale * (-c * ddx + s * ddz);
    const py = half + scale * (-s * ddx - c * ddz);
    if (Math.hypot(px - half, py - half) > half - 5) continue;
    g.beginPath(); g.arc(px, py, Math.max(2.2, size * 0.017), 0, Math.PI * 2);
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
