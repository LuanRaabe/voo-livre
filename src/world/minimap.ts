// Preview da cidade a partir do próprio grid + minimapa em jogo.
// Grid v2 tem 384x384 células: o mapa base é pré-renderizado uma vez
// por cidade (1 px por célula) e reduzido/girado com drawImage.
// Minijogo (build 45): o minimapa fica centrado no pássaro e gira com o
// rumo, então a frente dele aponta sempre pra cima; clicar abre o mapa
// completo (ui/mapView.ts) centrado nele, com arrastar e zoom.
import { CELL_COLORS } from './materials';
import type { CityManifest } from './cityTypes';
import { foodCssColor } from '../gameplay/food';
import { isStoryReservedKind } from '../core/modes';

// Metros do centro até a borda do minimapa em jogo (~320 m de diâmetro).
export const MINIMAP_VIEW_RADIUS = 160;
// Zoom do mapa completo: múltiplo do "cabe na tela" (1 = cidade inteira).
export const MAP_ZOOM_MIN = 0.55;
export const MAP_ZOOM_MAX = 12;

const baseCache = new WeakMap<CityManifest, HTMLCanvasElement>();

// Pinta o grid inteiro (1 px por célula) via ImageData. Build 59:
// na Cidade Grande são milhões de células — fillRect por célula
// travava a abertura do mapa por segundos; o buffer de pixels
// faz o mesmo em milissegundos. Build 60: tabela por código de
// caractere (sem Map/string por pixel) e teto opcional de
// resolução — o chão distante da silhueta vive dentro da névoa e
// não precisa de 2.304x2.304 px (21 MB de textura); o minimapa e
// o mapa completo seguem em resolução cheia.
export function paintCellGrid(
  canvas: HTMLCanvasElement, manifest: CityManifest,
  colors: Record<string, string>, fallback = '#999999',
  maxDim = 0,
): void {
  const N = manifest.size;
  const step = maxDim > 0 ? Math.max(1, Math.ceil(N / maxDim)) : 1;
  const dim = Math.ceil(N / step);
  canvas.width = dim; canvas.height = dim;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(dim, dim);
  const data = img.data;
  const parse = (hex: string): [number, number, number] => {
    const n = parseInt(hex.replace('#', ''), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const byCode = new Map<number, [number, number, number]>();
  const cells = manifest.cells;
  for (let y = 0; y < dim; y++) {
    const rowBase = Math.min(N - 1, y * step) * N;
    for (let x = 0; x < dim; x++) {
      const code = cells.charCodeAt(rowBase + Math.min(N - 1, x * step));
      let c = byCode.get(code);
      if (!c) {
        c = parse(colors[String.fromCharCode(code)] || fallback);
        byCode.set(code, c);
      }
      const o = (y * dim + x) * 4;
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

export function baseMap(manifest: CityManifest): HTMLCanvasElement {
  let base = baseCache.get(manifest);
  if (base) return base;
  base = document.createElement('canvas');
  paintCellGrid(base, manifest, CELL_COLORS);
  baseCache.set(manifest, base);
  return base;
}

export interface MapPlayer { x: number; z: number; heading: number; }
export interface MapFood { kind: string; x: number; z: number; }
// Alfinete do mapa completo (build 69): um ponto do mundo marcado pelo
// jogador, com distância e rumo mostrados no HUD e no minimapa.
export interface MapPin { x: number; z: number; }
export const PIN_COLOR = '#b56bff';
// Build 69: vários alfinetes por sessão; um deles é o ativo (HUD e minimapa).
export const MAX_MAP_PINS = 8;
export const PIN_PICK_RADIUS_PX = 18;

// Adiciona um alfinete novo no fim da lista; devolve null se a lista estiver cheia.
export function addMapPin(pins: readonly MapPin[], pin: MapPin, max = MAX_MAP_PINS): MapPin[] | null {
  if (pins.length >= max) return null;
  return [...pins.map(p => ({ x: p.x, z: p.z })), { x: pin.x, z: pin.z }];
}

// Qual alfinete está sob o toque no mapa completo (índice mais próximo dentro do raio), ou -1.
export function pickMapPin(
  pins: readonly MapPin[], centerX: number, centerZ: number, scale: number,
  screenW: number, screenH: number, sx: number, sy: number, radius = PIN_PICK_RADIUS_PX,
): number {
  let best = -1, bestD = radius;
  for (let i = 0; i < pins.length; i++) {
    const p = mapProject(centerX, centerZ, scale, screenW, screenH, pins[i].x, pins[i].z);
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d <= bestD) { bestD = d; best = i; }
  }
  return best;
}

// Remove o alfinete do índice (toque longo nele no mapa). Se era o ativo,
// passa o ativo para o vizinho ou para nenhum (-1) se a lista esvaziar.
export function removeMapPin(
  pins: readonly MapPin[], active: number, index: number,
): { pins: MapPin[]; active: number } {
  if (index < 0 || index >= pins.length) {
    return { pins: pins.map(p => ({ x: p.x, z: p.z })), active };
  }
  const next = pins.filter((_, i) => i !== index).map(p => ({ x: p.x, z: p.z }));
  if (next.length === 0) return { pins: next, active: -1 };
  let nextActive = active;
  if (active === index) nextActive = Math.min(index, next.length - 1);
  else if (active > index) nextActive = active - 1;
  else if (active < 0) nextActive = -1;
  return { pins: next, active: nextActive };
}

// Próximo alfinete ativo ao tocar no chip do HUD: volta ao começo no fim.
export function nextMapPinIndex(active: number, count: number): number {
  if (count <= 0) return -1;
  return (active < 0 ? 0 : (active + 1) % count);
}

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

// Inverso do mapa completo: pixel da tela -> ponto do mundo (build 69).
export function mapUnproject(
  centerX: number, centerZ: number, scale: number, screenW: number, screenH: number,
  sx: number, sy: number,
): MapPin {
  return { x: centerX + (sx - screenW / 2) / scale, z: centerZ + (sy - screenH / 2) / scale };
}

// Distância em metros do pássaro até o alfinete.
export function pinDistance(player: { x: number; z: number }, pin: MapPin): number {
  return Math.hypot(pin.x - player.x, pin.z - player.z);
}

// Rumo relativo do alfinete: 0 = na frente do bico, +π/2 = à direita,
// -π/2 = à esquerda, π = atrás (radianos, sentido horário na tela).
export function pinRelativeBearing(player: MapPlayer, pin: MapPin): number {
  const dx = pin.x - player.x, dz = pin.z - player.z;
  const forward = dx * Math.sin(player.heading) + dz * Math.cos(player.heading);
  const right = -dx * Math.cos(player.heading) + dz * Math.sin(player.heading);
  return Math.atan2(right, forward);
}

// Distância curta pro HUD: metros inteiros até 1 km, senão km com 1 casa.
export function formatMapDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
  return `${Math.round(meters)} m`;
}

// Alfinete no minimapa girado: projeta com o pássaro e, se ficar fora
// do círculo, prende na borda (mantendo o rumo) pra continuar visível.
export function minimapPinPoint(
  player: MapPlayer, pin: MapPin, pxPerMeter: number, centerPx: number, margin = 8,
): { x: number; y: number; outside: boolean } {
  const p = minimapProject(player.x, player.z, player.heading, pin.x, pin.z, pxPerMeter, centerPx);
  const dx = p.x - centerPx, dy = p.y - centerPx;
  const maxR = Math.max(0, centerPx - margin);
  const dist = Math.hypot(dx, dy);
  if (dist <= maxR) return { x: p.x, y: p.y, outside: false };
  const k = maxR / dist;
  return { x: centerPx + dx * k, y: centerPx + dy * k, outside: true };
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

  // Comida próxima (build 66): mesmos pontos do radar, cor por tipo.
  // Contorno escuro (build 69): marcadores claros sumiam no fundo claro.
  const foodRadius = Math.max(2.2, size * 0.016);
  g.strokeStyle = '#173042';
  g.lineWidth = 1.5;
  for (const f of minimapFoodPoints(player, foods, scale, half)) {
    g.beginPath(); g.arc(f.x, f.y, foodRadius, 0, Math.PI * 2);
    g.fillStyle = foodCssColor(f.kind); g.fill(); g.stroke();
  }

  g.strokeStyle = '#173042';
  g.lineWidth = 1.8;
  const c = Math.cos(player.heading), s = Math.sin(player.heading);
  for (const poi of manifest.pois) {
    const ddx = poi.x - player.x, ddz = poi.z - player.z;
    const px = half + scale * (-c * ddx + s * ddz);
    const py = half + scale * (-s * ddx - c * ddz);
    if (Math.hypot(px - half, py - half) > half - 5) continue;
    // Lugares reservados da História (build 59): dourados e maiores.
    const reserved = isStoryReservedKind(poi.kind);
    g.fillStyle = reserved ? '#ffd23f' : '#e63946';
    g.beginPath();
    g.arc(px, py, Math.max(2.2, size * (reserved ? 0.026 : 0.017)), 0, Math.PI * 2);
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

// Alfinete desenhado por cima do minimapa já pintado (build 69), sem
// limpar o canvas: chamado logo depois de drawPlayerMinimap.
export function drawMinimapPin(canvas: HTMLCanvasElement, player: MapPlayer, pin: MapPin) {
  let g = ctxCache.get(canvas);
  if (!g) {
    g = canvas.getContext('2d') ?? undefined;
    if (!g) return;
    ctxCache.set(canvas, g);
  }
  const size = canvas.width, half = size / 2;
  const scale = half / MINIMAP_VIEW_RADIUS;
  const p = minimapPinPoint(player, pin, scale, half, Math.max(7, size * 0.055));
  const r = Math.max(3.2, size * 0.026);
  g.save();
  g.translate(p.x, p.y);
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
  g.fillStyle = PIN_COLOR; g.fill();
  g.lineWidth = 1.8; g.strokeStyle = '#173042'; g.stroke();
  g.beginPath(); g.arc(0, 0, r * 0.38, 0, Math.PI * 2);
  g.fillStyle = '#fff'; g.fill();
  g.restore();
}

// Preview estático da cidade inteira (cards do menu e troca de cidade).
export function drawMinimap(canvas: HTMLCanvasElement, manifest: CityManifest, player?: MapPlayer) {
  const g = canvas.getContext('2d')!;
  const N = manifest.size, s = canvas.width / N;
  g.imageSmoothingEnabled = true;
  g.drawImage(baseMap(manifest), 0, 0, canvas.width, canvas.height);
  for (const poi of manifest.pois) {
    const px = (poi.x / manifest.cellSize + N / 2) * s, pz = (poi.z / manifest.cellSize + N / 2) * s;
    const reserved = isStoryReservedKind(poi.kind);
    g.fillStyle = reserved ? '#ffd23f' : '#e63946';
    g.beginPath(); g.arc(px, pz, Math.max(2, s * (reserved ? 10 : 6)), 0, Math.PI * 2); g.fill();
    // Contorno escuro em todos os POIs (build 69) para ler no fundo claro.
    g.lineWidth = 1.2; g.strokeStyle = '#173042'; g.stroke();
  }
  if (player) {
    const px = (player.x / manifest.cellSize + N / 2) * s, pz = (player.z / manifest.cellSize + N / 2) * s;
    g.save(); g.translate(px, pz); g.rotate(mapArrowAngle(player.heading));
    g.fillStyle = '#fff'; g.strokeStyle = '#1d3557'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -6); g.lineTo(4, 5); g.lineTo(-4, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
