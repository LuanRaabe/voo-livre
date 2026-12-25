// Preview da cidade a partir do próprio grid + minimapa em jogo.
// Grid v2 tem 384x384 células: o mapa estático é pré-renderizado uma
// vez por cidade (1 px por célula) e reduzido com drawImage.
import { CELL_COLORS } from './materials';
import type { CityManifest } from './cityTypes';

const baseCache = new WeakMap<CityManifest, HTMLCanvasElement>();
function baseMap(manifest: CityManifest): HTMLCanvasElement {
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
  // Geometria suave das ruas especiais: diagonal vira faixa reta e
  // rotatória vira anel circular (a grid segue por baixo).
  const feat = manifest.features;
  if (feat) {
    for (const [x0, z0, x1, z1] of feat.diagonals) {
      g.strokeStyle = CELL_COLORS.V; g.lineCap = 'round'; g.lineWidth = 2.3;
      g.beginPath(); g.moveTo(x0, z0); g.lineTo(x1, z1); g.stroke();
    }
    for (const [cx, cz] of feat.roundabouts) {
      g.fillStyle = CELL_COLORS.S;
      g.beginPath(); g.arc(cx, cz, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = CELL_COLORS.V;
      g.beginPath(); g.arc(cx, cz, 5.9, 0, Math.PI * 2); g.fill();
      g.fillStyle = CELL_COLORS.S;
      g.beginPath(); g.arc(cx, cz, 3.7, 0, Math.PI * 2); g.fill();
      g.fillStyle = CELL_COLORS.P;
      g.beginPath(); g.arc(cx, cz, 3.15, 0, Math.PI * 2); g.fill();
    }
  }
  baseCache.set(manifest, base);
  return base;
}

export function drawMinimap(canvas: HTMLCanvasElement, manifest: CityManifest, player?: { x: number; z: number; heading: number }) {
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
    g.save(); g.translate(px, pz); g.rotate(Math.atan2(Math.sin(player.heading), -Math.cos(player.heading)) + Math.PI);
    g.fillStyle = '#fff'; g.strokeStyle = '#1d3557'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -6); g.lineTo(4, 5); g.lineTo(-4, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
