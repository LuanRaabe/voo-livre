// Mapa completo (build 45): abre ao clicar no minimapa, centrado no
// pássaro, com arrastar pra mover, roda/pinça/botões pra zoom e seta
// indicando o rumo. O jogo pausa enquanto o mapa está aberto.
import type { CityManifest } from '../world/cityTypes';
import { isStoryReservedKind } from '../core/modes';
import {
  baseMap, mapArrowAngle, clampMapCenter, clampMapZoom, mapProject,
  MAP_ZOOM_MIN, MAP_ZOOM_MAX, type MapFood, type MapPlayer, type MapPin,
} from '../world/minimap';
import { foodCssColor } from '../gameplay/food';

export class MapView {
  el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private titleEl: HTMLElement;
  private manifest: CityManifest | null = null;
  private foods: MapFood[] = [];
  private trail: MapPin[] = [];
  private player: MapPlayer = { x: 0, z: 0, heading: 0 };
  private centerX = 0;
  private centerZ = 0;
  private zoom = 1; // múltiplo do "cidade inteira cabe na tela"
  private fitScale = 1; // px por metro com zoom 1
  private w = 1;
  private h = 1;
  private dpr = 1;
  private pointers = new Map<number, { x: number; y: number }>();
  private lastPinch = 0;
  isOpen = false;

  constructor(private onClose: () => void) {
    this.el = document.getElementById('map-view')!;
    this.canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
    this.g = this.canvas.getContext('2d')!;
    this.titleEl = document.getElementById('map-title')!;
    document.getElementById('map-close')!.addEventListener('click', () => this.onClose());
    document.getElementById('map-recenter')!.addEventListener('click', () => this.recenter());
    document.getElementById('map-zoom-in')!.addEventListener('click', () => this.zoomAt(1.25, this.w / 2, this.h / 2));
    document.getElementById('map-zoom-out')!.addEventListener('click', () => this.zoomAt(0.8, this.w / 2, this.h / 2));

    this.canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    this.canvas.addEventListener('pointermove', e => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const rect = this.canvas.getBoundingClientRect();
        const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top;
        if (this.lastPinch > 0 && dist > 0) this.zoomAt(dist / this.lastPinch, mx, my);
        this.lastPinch = dist;
      } else if (this.pointers.size === 1) {
        const scale = this.scale();
        this.centerX -= (e.clientX - prev.x) / scale;
        this.centerZ -= (e.clientY - prev.y) / scale;
        this.clampCenter();
        this.draw();
      }
    });
    const endPointer = (e: PointerEvent) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinch = 0;
    };
    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      this.zoomAt(e.deltaY < 0 ? 1.16 : 0.86, e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });
    window.addEventListener('resize', () => { if (this.isOpen) { this.resize(); this.draw(); } });
  }

  open(manifest: CityManifest, player: MapPlayer, foods: readonly MapFood[] = []) {
    this.manifest = manifest;
    this.player = { ...player };
    this.foods = foods.map(f => ({ ...f }));
    this.centerX = player.x; this.centerZ = player.z;
    this.zoom = 1;
    this.titleEl.textContent = `${manifest.name} · seed ${manifest.seed}`;
    this.pointers.clear(); this.lastPinch = 0;
    this.el.style.display = 'block';
    this.el.setAttribute('aria-hidden', 'false');
    this.isOpen = true;
    this.resize();
    this.draw();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.pointers.clear(); this.lastPinch = 0;
    this.el.style.display = 'none';
    this.el.setAttribute('aria-hidden', 'true');
  }

  recenter() {
    this.centerX = this.player.x; this.centerZ = this.player.z;
    this.zoom = 1;
    this.clampCenter();
    this.draw();
  }

  state() {
    return {
      open: this.isOpen, centerX: this.centerX, centerZ: this.centerZ,
      playerX: this.player.x, playerZ: this.player.z,
      zoom: this.zoom, scale: this.scale(), minZoom: MAP_ZOOM_MIN, maxZoom: MAP_ZOOM_MAX,
      foodCount: this.foods.length, trailCount: this.trail.length,
    };
  }

  // Trilha de voo da sessão (build 69): cópia dos pontos recentes.
  setTrail(points: readonly MapPin[]) {
    this.trail = points.map(p => ({ x: p.x, z: p.z }));
    if (this.isOpen) this.draw();
  }

  private scale() { return this.fitScale * this.zoom; }

  private resize() {
    this.w = this.canvas.clientWidth || window.innerWidth;
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(this.w * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.h * this.dpr));
    if (this.manifest) {
      const world = this.manifest.size * this.manifest.cellSize;
      this.fitScale = Math.min(this.w, this.h) / (world * 0.94);
    }
  }

  private clampCenter() {
    if (!this.manifest) return;
    const halfWorld = (this.manifest.size * this.manifest.cellSize) / 2;
    this.centerX = clampMapCenter(this.centerX, halfWorld);
    this.centerZ = clampMapCenter(this.centerZ, halfWorld);
  }

  // Zoom mantendo parado o ponto do mapa que está sob (sx, sy).
  private zoomAt(factor: number, sx: number, sy: number) {
    const old = this.scale();
    const nextZoom = clampMapZoom(this.zoom * factor);
    if (!this.manifest || nextZoom === this.zoom) return;
    const wx = this.centerX + (sx - this.w / 2) / old;
    const wz = this.centerZ + (sy - this.h / 2) / old;
    this.zoom = nextZoom;
    const next = this.scale();
    this.centerX = wx - (sx - this.w / 2) / next;
    this.centerZ = wz - (sy - this.h / 2) / next;
    this.clampCenter();
    this.draw();
  }

  private draw() {
    const manifest = this.manifest;
    if (!manifest) return;
    const g = this.g;
    const scale = this.scale();
    const N = manifest.size, CS = manifest.cellSize, world = N * CS;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.fillStyle = '#26414f';
    g.fillRect(0, 0, this.w, this.h);

    // Norte pra cima, centrado em (centerX, centerZ).
    const toX = (wx: number) => this.w / 2 + (wx - this.centerX) * scale;
    const toY = (wz: number) => this.h / 2 + (wz - this.centerZ) * scale;
    g.imageSmoothingEnabled = false;
    g.drawImage(baseMap(manifest), toX(-world / 2), toY(-world / 2), world * scale, world * scale);
    g.imageSmoothingEnabled = true;

    // Trilha de voo (build 69): linha clara com contorno escuro por
    // cima do mapa, antes de comida e POIs para não cobri-los.
    if (this.trail.length >= 2) {
      const pts = this.trail.map(t => mapProject(this.centerX, this.centerZ, scale, this.w, this.h, t.x, t.z));
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.lineWidth = 5; g.strokeStyle = 'rgba(23,48,66,.55)'; g.stroke();
      g.lineWidth = 2.4; g.strokeStyle = '#fff3bf'; g.stroke();
      g.beginPath(); g.arc(pts[0].x, pts[0].y, 4, 0, Math.PI * 2);
      g.fillStyle = '#fff3bf'; g.fill();
      g.lineWidth = 1.6; g.strokeStyle = '#173042'; g.stroke();
    }

    // Comida próxima (build 63): mesmos pontos do radar, cor por tipo.
    for (const f of this.foods) {
      const p = mapProject(this.centerX, this.centerZ, scale, this.w, this.h, f.x, f.z);
      if (p.x < -20 || p.x > this.w + 20 || p.y < -20 || p.y > this.h + 20) continue;
      g.beginPath(); g.arc(p.x, p.y, 4, 0, Math.PI * 2);
      g.fillStyle = foodCssColor(f.kind); g.fill();
      g.lineWidth = 1.6; g.strokeStyle = '#fff'; g.stroke();
    }

    // POIs: ponto vermelho + nome quando dá pra ler.
    const showLabels = scale >= 0.2;
    g.font = '600 12px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
    g.textBaseline = 'middle';
    for (const poi of manifest.pois) {
      const x = toX(poi.x), y = toY(poi.z);
      if (x < -40 || x > this.w + 40 || y < -40 || y > this.h + 40) continue;
      // Lugares reservados da História (build 59): dourados,
      // maiores e com nome mesmo com a cidade inteira na tela —
      // no mapa de 9,2 km os outros rótulos só aparecem no zoom.
      const reserved = isStoryReservedKind(poi.kind);
      g.beginPath(); g.arc(x, y, reserved ? 7 : 4.5, 0, Math.PI * 2);
      g.fillStyle = reserved ? '#ffd23f' : '#e63946'; g.fill();
      g.lineWidth = 2; g.strokeStyle = reserved ? '#173042' : '#fff'; g.stroke();
      if (showLabels || reserved) {
        // Reservado rotula um pouco acima pra não colidir com o
        // nome do lugar comum vizinho (Mercadão × missões dele).
        const ly = reserved ? y - 11 : y;
        g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.85)';
        g.strokeText(poi.name, x + 10, ly);
        g.fillStyle = '#173042'; g.fillText(poi.name, x + 10, ly);
      }
    }

    // Pássaro: seta amarela girando com o rumo.
    const px = toX(this.player.x), py = toY(this.player.z);
    g.save();
    g.translate(px, py);
    g.rotate(mapArrowAngle(this.player.heading));
    g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255,210,63,.25)'; g.fill();
    g.beginPath();
    g.moveTo(0, -11); g.lineTo(8, 8); g.lineTo(0, 4); g.lineTo(-8, 8);
    g.closePath();
    g.fillStyle = '#ffd23f'; g.fill();
    g.lineWidth = 2.2; g.strokeStyle = '#173042'; g.stroke();
    g.restore();
  }
}
