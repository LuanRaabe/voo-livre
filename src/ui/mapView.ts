// Mapa completo (build 45): abre ao clicar no minimapa, centrado no
// pássaro, com arrastar pra mover, roda/pinça/botões pra zoom e seta
// indicando o rumo. O jogo pausa enquanto o mapa está aberto.
import type { CityManifest } from '../world/cityTypes';
import { isStoryReservedKind, type GameMode } from '../core/modes';
import {
  MAP_FILTER_LABELS, defaultMapFilters, filtersForMode, poiFilterId, toggleMapFilter,
  type MapFilterId, type MapFilters,
} from '../world/mapFilters';
import {
  baseMap, mapArrowAngle, clampMapCenter, clampMapZoom, mapProject, mapUnproject,
  MAP_ZOOM_MIN, MAP_ZOOM_MAX, PIN_COLOR, addMapPin, pickMapPin, removeMapPin,
  type MapFood, type MapPlayer, type MapPin,
} from '../world/minimap';

// Build 69: toque curto ou toque longo sem arrastar fixa um alfinete;
// dois toques seguidos num alfinete existente removem esse alfinete.
const PIN_LONG_PRESS_MS = 450;
const PIN_DRAG_PX = 7;
const PIN_DOUBLE_TAP_MS = 350;
import { foodCssColor } from '../gameplay/food';

export class MapView {
  el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private titleEl: HTMLElement;
  private filtersEl: HTMLElement;
  private mode: GameMode = 'livre';
  private filters: MapFilters = defaultMapFilters();
  private lastPinTap: { index: number; time: number } | null = null;
  private manifest: CityManifest | null = null;
  private foods: MapFood[] = [];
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
  private pins: MapPin[] = [];
  private activePin = -1;
  private press: { id: number; x: number; y: number; time: number; dragging: boolean; fired: boolean } | null = null;
  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  isOpen = false;

  constructor(private onClose: () => void, private onPins?: (pins: MapPin[], active: number) => void) {
    this.el = document.getElementById('map-view')!;
    this.canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
    this.g = this.canvas.getContext('2d')!;
    this.titleEl = document.getElementById('map-title')!;
    this.filtersEl = document.getElementById('map-filters')!;
    this.renderFilterMenu();
    document.getElementById('map-close')!.addEventListener('click', () => this.onClose());
    document.getElementById('map-recenter')!.addEventListener('click', () => this.recenter());
    document.getElementById('map-zoom-in')!.addEventListener('click', () => this.zoomAt(1.25, this.w / 2, this.h / 2));
    document.getElementById('map-zoom-out')!.addEventListener('click', () => this.zoomAt(0.8, this.w / 2, this.h / 2));

    this.canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.cancelPress();
        const press = { id: e.pointerId, x: e.clientX, y: e.clientY, time: Date.now(), dragging: false, fired: false };
        this.press = press;
        this.pressTimer = setTimeout(() => {
          if (this.press !== press || press.dragging || this.pointers.size !== 1) return;
          press.fired = true;
          // Toque longo: cria no ponto vazio ou remove o alfinete sob o dedo.
          this.placePinAt(press.x, press.y, true);
        }, PIN_LONG_PRESS_MS);
      } else if (this.pointers.size === 2) {
        this.cancelPress();
        const [a, b] = [...this.pointers.values()];
        this.lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    this.canvas.addEventListener('pointermove', e => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.press && this.press.id === e.pointerId && !this.press.fired) {
        if (!this.press.dragging && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > PIN_DRAG_PX) {
          this.press.dragging = true;
          this.clearPressTimer();
        }
        if (!this.press.dragging) return; // ainda é toque, não arrasto
      }
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const rect = this.canvas.getBoundingClientRect();
        const mx = (a.x + b.x) / 2 - rect.left, my = (a.y + b.y) / 2 - rect.top;
        if (this.lastPinch > 0 && dist > 0) this.zoomAt(dist / this.lastPinch, mx, my);
        this.lastPinch = dist;
      } else if (this.pointers.size === 1) {
        if (this.press?.fired) return; // segurou: não vira arrasto ao mexer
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
      if (this.press && this.press.id === e.pointerId) {
        const press = this.press;
        this.cancelPress();
        // Toque curto sem arrastar (e antes do toque longo) fixa o alfinete.
        if (e.type === 'pointerup' && !press.dragging && !press.fired &&
            Date.now() - press.time < PIN_LONG_PRESS_MS) {
          this.placePinAt(e.clientX, e.clientY);
        }
      }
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

  // Modo do jogo (Livre × História): decide quais filtros de marcadores
  // existem no menu flutuante.
  setMode(mode: GameMode) {
    this.mode = mode;
    if (this.isOpen) this.renderFilterMenu();
  }

  // Menu flutuante de filtros (build 69): um botão por filtro do modo,
  // ligado/desligado sem fechar o mapa.
  private renderFilterMenu() {
    const el = this.filtersEl;
    el.innerHTML = '';
    for (const id of filtersForMode(this.mode)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-filter';
      b.dataset.filter = id;
      b.setAttribute('aria-pressed', this.filters[id] ? 'true' : 'false');
      b.classList.toggle('off', !this.filters[id]);
      const dot = document.createElement('span');
      dot.className = `map-filter-dot dot-${id}`;
      const label = document.createElement('span');
      label.textContent = MAP_FILTER_LABELS[id];
      b.append(dot, label);
      b.addEventListener('click', e => {
        e.stopPropagation();
        this.filters = toggleMapFilter(this.filters, id);
        b.setAttribute('aria-pressed', this.filters[id] ? 'true' : 'false');
        b.classList.toggle('off', !this.filters[id]);
        this.draw();
      });
      el.appendChild(b);
    }
  }

  open(manifest: CityManifest, player: MapPlayer, foods: readonly MapFood[] = []) {
    this.manifest = manifest;
    this.player = { ...player };
    this.foods = foods.map(f => ({ ...f }));
    this.centerX = player.x; this.centerZ = player.z;
    this.zoom = 1;
    this.titleEl.textContent = `${manifest.name} · seed ${manifest.seed}`;
    this.renderFilterMenu();
    this.lastPinTap = null;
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
    this.lastPinTap = null;
    this.cancelPress();
    this.el.style.display = 'none';
    this.el.setAttribute('aria-hidden', 'true');
  }

  // Alfinetes da sessão (build 69): o main guarda a lista e o ativo, e
  // o mapa mostra todos; o minimapa e o HUD mostram só o ativo.
  setPins(pins: readonly MapPin[], active = -1) {
    this.pins = pins.map(p => ({ x: p.x, z: p.z }));
    this.activePin = active >= 0 && active < this.pins.length ? active : -1;
    if (this.isOpen) this.draw();
  }

  private clearPressTimer() {
    if (this.pressTimer !== null) { clearTimeout(this.pressTimer); this.pressTimer = null; }
  }

  private cancelPress() {
    this.clearPressTimer();
    this.press = null;
  }

  private placePinAt(clientX: number, clientY: number, longPress = false) {
    if (!this.manifest) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left, sy = clientY - rect.top;
    // Com o filtro de personalizados desligado, alfinetes não aparecem
    // nem recebem toque (não dá para escolher, remover ou criar às cegas).
    if (!this.filters.pins) return;
    // Toque num alfinete existente escolhe ele para o HUD (sem criar
    // outro); dois toques seguidos no mesmo alfinete removem esse alfinete.
    const hit = pickMapPin(this.pins, this.centerX, this.centerZ, this.scale(), this.w, this.h, sx, sy);
    if (hit >= 0) {
      const now = Date.now();
      if (!longPress && this.lastPinTap && this.lastPinTap.index === hit &&
          now - this.lastPinTap.time <= PIN_DOUBLE_TAP_MS) {
        this.lastPinTap = null;
        const r = removeMapPin(this.pins, this.activePin, hit);
        this.setPins(r.pins, r.active);
        this.onPins?.(r.pins.map(p => ({ ...p })), r.active);
        return;
      }
      this.lastPinTap = longPress ? null : { index: hit, time: now };
      this.setPins(this.pins, hit);
      this.onPins?.(this.pins.map(p => ({ ...p })), hit);
      return;
    }
    this.lastPinTap = null;
    const w = mapUnproject(this.centerX, this.centerZ, this.scale(), this.w, this.h, sx, sy);
    const halfWorld = (this.manifest.size * this.manifest.cellSize) / 2;
    const pin = { x: clampMapCenter(w.x, halfWorld), z: clampMapCenter(w.z, halfWorld) };
    const next = addMapPin(this.pins, pin);
    if (!next) return; // lista cheia (MAX_MAP_PINS)
    const active = next.length - 1;
    this.setPins(next, active);
    this.onPins?.(next.map(p => ({ ...p })), active);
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
      foodCount: this.foods.length,
      mode: this.mode,
      filters: { ...this.filters },
      pins: this.pins.map(p => ({ x: p.x, z: p.z })),
      activePin: this.activePin,
      pin: this.activePin >= 0 && this.pins[this.activePin]
        ? { x: this.pins[this.activePin].x, z: this.pins[this.activePin].z } : null,
    };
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

    // Comida próxima (build 63): mesmos pontos do radar, cor por tipo.
    // Build 69: só no Modo Livre e quando o filtro de comida está ligado.
    const visibleFilters = filtersForMode(this.mode);
    if (this.mode === 'livre' && this.filters.food) for (const f of this.foods) {
      const p = mapProject(this.centerX, this.centerZ, scale, this.w, this.h, f.x, f.z);
      if (p.x < -20 || p.x > this.w + 20 || p.y < -20 || p.y > this.h + 20) continue;
      // Contorno escuro (build 69): comida clara como pipoca sumia
      // no fundo claro do mapa com o contorno branco antigo.
      g.beginPath(); g.arc(p.x, p.y, 5, 0, Math.PI * 2);
      g.fillStyle = foodCssColor(f.kind); g.fill();
      g.lineWidth = 2.2; g.strokeStyle = '#173042'; g.stroke();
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
      // Build 69: cada POI cai num filtro (local, ninho ou objetivo) e
      // só aparece se o filtro existir no modo e estiver ligado.
      const fid = poiFilterId(poi.kind);
      if (!visibleFilters.includes(fid) || !this.filters[fid]) continue;
      const reserved = isStoryReservedKind(poi.kind);
      g.beginPath(); g.arc(x, y, reserved ? 7.5 : 5, 0, Math.PI * 2);
      g.fillStyle = reserved ? '#ffd23f' : '#e63946'; g.fill();
      // Contorno escuro em todos os POIs (build 69): o branco sumia
      // sobre telhados e ruas claras do mapa.
      g.lineWidth = 2.2; g.strokeStyle = '#173042'; g.stroke();
      if (showLabels || reserved) {
        // Reservado rotula um pouco acima pra não colidir com o
        // nome do lugar comum vizinho (Mercadão × missões dele).
        const ly = reserved ? y - 11 : y;
        g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.92)';
        g.strokeText(poi.name, x + 10, ly);
        g.fillStyle = '#173042'; g.fillText(poi.name, x + 10, ly);
      }
    }

    // Alfinetes do jogador (build 69): todos em roxo; o ativo (o que
    // aparece no HUD e no minimapa) ganha halo branco e é maior.
    const drawPin = (pin: MapPin, active: boolean) => {
      const p = mapProject(this.centerX, this.centerZ, scale, this.w, this.h, pin.x, pin.z);
      const k = active ? 1 : 0.78;
      g.save();
      g.translate(p.x, p.y);
      if (active) {
        g.beginPath(); g.arc(0, -19, 15, 0, Math.PI * 2);
        g.fillStyle = 'rgba(255,255,255,.95)'; g.fill();
        g.lineWidth = 2.2; g.strokeStyle = '#173042'; g.stroke();
      }
      g.globalAlpha = active ? 1 : 0.82;
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(-6.5 * k, -14 * k); g.lineTo(6.5 * k, -14 * k); g.closePath();
      g.fillStyle = PIN_COLOR; g.fill();
      g.lineWidth = 2.4; g.strokeStyle = '#173042'; g.stroke();
      g.beginPath(); g.arc(0, -19 * k, 9 * k, 0, Math.PI * 2);
      g.fillStyle = PIN_COLOR; g.fill(); g.stroke();
      g.beginPath(); g.arc(0, -19 * k, 3.2 * k, 0, Math.PI * 2);
      g.fillStyle = '#fff'; g.fill();
      g.restore();
    };
    if (this.filters.pins) {
      this.pins.forEach((pin, i) => { if (i !== this.activePin) drawPin(pin, false); });
      if (this.activePin >= 0 && this.pins[this.activePin]) drawPin(this.pins[this.activePin], true);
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
