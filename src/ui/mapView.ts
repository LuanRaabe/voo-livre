// Mapa completo (build 45): abre ao clicar no minimapa, centrado no
// pássaro, com arrastar pra mover, roda/pinça/botões pra zoom e seta
// indicando o rumo. O jogo pausa enquanto o mapa está aberto.
// Build 73: filtros por categoria (missões, comida, ninho/correio,
// parceiro, pontos de interesse) — ligar/desligar aqui reflete no
// minimapa em jogo, e a missão atual entra com nome e distância.
// Build 80 (PR #35): toque curto ou longo sem arrastar fixa um
// alfinete roxo; toque num alfinete escolhe ele pro HUD/minimapa;
// toque duplo nele remove. Até 8, um ativo.
import type { CityManifest } from '../world/cityTypes';
import type { GameMode } from '../core/modes';
import {
  baseMap, mapArrowAngle, clampMapCenter, clampMapZoom, mapProject, mapUnproject,
  MAP_ZOOM_MIN, MAP_ZOOM_MAX, PIN_COLOR, addMapPin, pickMapPin, removeMapPin,
  type MapPlayer, type MapPin,
} from '../world/minimap';

const PIN_LONG_PRESS_MS = 450;
const PIN_DRAG_PX = 7;
const PIN_DOUBLE_TAP_MS = 350;
import {
  MAP_FILTER_COLORS, MAP_FILTER_LABELS, defaultMapFilters, filtersForMode,
  formatMapDistance, toggleMapFilter, visibleMarkers,
  type MapFilterId, type MapFilters, type MapMarker,
} from '../world/mapFilters';

export interface MapOpenData {
  mode: GameMode;
  markers: readonly MapMarker[];
  filters: MapFilters;
  onFilters: (filters: MapFilters) => void;
}

export class MapView {
  el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private titleEl: HTMLElement;
  private manifest: CityManifest | null = null;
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
  private filtersEl: HTMLElement;
  private mode: GameMode = 'livre';
  private markers: MapMarker[] = [];
  private filters: MapFilters = defaultMapFilters();
  private onFilters: ((filters: MapFilters) => void) | null = null;
  private pins: MapPin[] = [];
  private activePin = -1;
  private lastPinTap: { index: number; time: number } | null = null;
  private press: { id: number; x: number; y: number; time: number; dragging: boolean; fired: boolean } | null = null;
  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  isOpen = false;

  constructor(private onClose: () => void, private onPins?: (pins: MapPin[], active: number) => void) {
    this.el = document.getElementById('map-view')!;
    this.canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
    this.g = this.canvas.getContext('2d')!;
    this.titleEl = document.getElementById('map-title')!;
    this.filtersEl = document.getElementById('map-filters')!;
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
          // Toque longo: cria no ponto vazio (ou escolhe o sob o dedo).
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
        // Toque curto sem arrastar (antes do toque longo) fixa o alfinete.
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

  open(manifest: CityManifest, player: MapPlayer, data?: MapOpenData) {
    this.manifest = manifest;
    this.player = { ...player };
    this.centerX = player.x; this.centerZ = player.z;
    this.zoom = 1;
    this.titleEl.textContent = `${manifest.name} · seed ${manifest.seed}` +
      (manifest.relief ? ` · relevo ${manifest.relief.label.toLowerCase()}` : '');
    this.mode = data?.mode ?? 'livre';
    this.markers = data ? data.markers.map(m => ({ ...m })) : [];
    this.filters = data ? { ...data.filters } : defaultMapFilters();
    this.onFilters = data?.onFilters ?? null;
    this.renderFilterMenu();
    this.lastPinTap = null;
    this.pointers.clear(); this.lastPinch = 0;
    this.el.style.display = 'block';
    this.el.setAttribute('aria-hidden', 'false');
    this.isOpen = true;
    this.resize();
    this.draw();
  }

  // Chips de filtro (build 73): um por categoria do modo, com
  // pontinho da cor do marcador. Desligado fica apagado; o estado
  // sobe pro main, que alimenta o minimapa com o mesmo filtro.
  private renderFilterMenu() {
    const el = this.filtersEl;
    el.innerHTML = '';
    for (const id of filtersForMode(this.mode)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-filter';
      b.dataset.filter = id;
      const dot = document.createElement('span');
      dot.className = 'map-filter-dot';
      dot.style.background = MAP_FILTER_COLORS[id];
      b.append(dot, document.createTextNode(MAP_FILTER_LABELS[id]));
      const paint = () => {
        b.setAttribute('aria-pressed', this.filters[id] ? 'true' : 'false');
        b.classList.toggle('off', !this.filters[id]);
      };
      paint();
      b.addEventListener('click', () => {
        this.filters = toggleMapFilter(this.filters, id);
        paint();
        this.onFilters?.({ ...this.filters });
        this.draw();
      });
      el.appendChild(b);
    }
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

  // Alfinetes da sessão (build 80): o main guarda lista e ativo;
  // o mapa mostra todos, minimapa e HUD só o ativo.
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
    // Filtro de alfinetes desligado: não aparecem nem recebem
    // toque (nada de criar/escolher/remover às cegas).
    if (!this.filters.pins) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left, sy = clientY - rect.top;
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
    const visible = visibleMarkers(this.markers, this.filters);
    return {
      open: this.isOpen, centerX: this.centerX, centerZ: this.centerZ,
      playerX: this.player.x, playerZ: this.player.z,
      zoom: this.zoom, scale: this.scale(), minZoom: MAP_ZOOM_MIN, maxZoom: MAP_ZOOM_MAX,
      mode: this.mode, filters: { ...this.filters },
      markers: this.markers.length, visibleMarkers: visible.length,
      currentMission: this.markers.find(m => m.current)?.name ?? null,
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

    // Marcadores por categoria (build 73), já passados pelo
    // filtro. Contorno escuro em todos (contraste da PR #35).
    // Missão atual: anel dourado + nome e distância sempre
    // legíveis. Ninho/correio e parceiro rotulam sempre; ponto
    // de interesse e comida rotulam no zoom, pra cidade inteira
    // na tela não virar sopa de nomes.
    const showLabels = scale >= 0.2;
    g.textBaseline = 'middle';
    const label = (text: string, x: number, y: number, bold = false) => {
      g.font = `${bold ? '800' : '600'} 12px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
      g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.9)';
      g.strokeText(text, x, y);
      g.fillStyle = '#173042'; g.fillText(text, x, y);
    };
    // Comida e POI primeiro (embaixo), missão atual por último.
    const ordered = visibleMarkers(this.markers, this.filters)
      .sort((a, b) => Number(a.current ?? false) - Number(b.current ?? false));
    for (const m of ordered) {
      const x = toX(m.x), y = toY(m.z);
      if (x < -60 || x > this.w + 60 || y < -60 || y > this.h + 60) continue;
      const big = m.current || m.category === 'places' || m.category === 'partner';
      const r = m.current ? 8 : big ? 6.5 : 4.5;
      if (m.current) {
        g.beginPath(); g.arc(x, y, r + 5, 0, Math.PI * 2);
        g.lineWidth = 2.5; g.strokeStyle = '#ffd23f'; g.stroke();
        g.beginPath(); g.arc(x, y, r + 5, 0, Math.PI * 2);
        g.lineWidth = 1; g.strokeStyle = 'rgba(23,48,66,.55)'; g.stroke();
      }
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = m.color || MAP_FILTER_COLORS[m.category]; g.fill();
      g.lineWidth = 2; g.strokeStyle = '#173042'; g.stroke();
      if (m.category === 'partner') {
        g.beginPath(); g.arc(x, y, r * 0.42, 0, Math.PI * 2);
        g.fillStyle = '#173042'; g.fill();
      }
      if (!m.name) continue;
      if (m.current) {
        const dist = formatMapDistance(
          Math.hypot(m.x - this.player.x, m.z - this.player.z));
        label(`${m.name} · ${dist}`, x + 14, y - 2, true);
      } else if (m.category === 'partner') {
        // Parceiro rotula embaixo: ele anda colado no jogador e
        // o rótulo de cima colidiria com o da missão atual.
        label(m.name, x + 10, y + 13);
      } else if (m.category === 'places' || m.category === 'mission') {
        // Reservado rotula um pouco acima pra não colidir com o
        // nome do lugar comum vizinho (Mercadão × missões dele).
        label(m.name, x + 10, y - 11);
      } else if (showLabels) {
        label(m.name, x + 9, y);
      }
    }

    // Alfinetes (build 80): roxos; o ativo ganha halo e é maior.
    if (this.filters.pins) {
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
