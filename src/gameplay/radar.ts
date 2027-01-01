// Setas de radar nas bordas da tela apontando pra comida, igual ao original.
import type { FoodItem } from './food';
import { FOOD_COLOR } from './food';
export class Radar {
  private arrows: HTMLElement[] = [];
  private tmpVec = new THREE.Vector3();
  constructor(private container: HTMLElement) {
    for (let i = 0; i < 5; i++) {
      const el = document.createElement('div');
      el.className = 'radar-arrow'; el.innerHTML = '<span class="ra-tri"><svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path d="M12 2L20.5 21L12 16.2L3.5 21Z" fill="currentColor" stroke="rgba(0,0,0,.45)" stroke-width="1.2" stroke-linejoin="round"/></svg></span><span class="ra-dist"></span>';
      el.style.display = 'none';
      container.appendChild(el); this.arrows.push(el);
    }
  }
  update(foods: FoodItem[], camera: any, px: number, pz: number) {
    this.updateTargets(foods.map(f => ({
      x: f.x, y: f.y, z: f.z,
      color: '#' + FOOD_COLOR[f.kind].toString(16).padStart(6, '0'),
    })), camera, px, pz);
  }
  // Alvos genéricos (build 67: objetivo da história usa a mesma
  // seta com distância das comidas).
  updateTargets(targets: { x: number; y: number; z: number; color: string }[],
                camera: any, px: number, pz: number) {
    const w = window.innerWidth, h = window.innerHeight, margin = 54;
    this.arrows.forEach((el, i) => {
      const f = targets[i];
      if (!f) { el.style.display = 'none'; return; }
      const v = this.tmpVec.set(f.x, f.y + 2, f.z).project(camera);
      let x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      const behind = v.z > 1;
      if (behind) { x = w - x; y = h - margin; }
      const cx = clamp(x, margin, w - margin), cy = clamp(y, margin + 30, h - margin - 40);
      const onScreen = !behind && x === cx && y === cy;
      const angle = Math.atan2(cy - h / 2, cx - w / 2) + Math.PI / 2;
      el.style.display = 'flex';
      el.style.transform = `translate(${cx - 22}px, ${cy - 22}px)`;
      const tri = el.querySelector('.ra-tri') as HTMLElement;
      tri.style.transform = `rotate(${onScreen ? Math.PI : angle}rad)`;
      tri.style.color = f.color;
      (el.querySelector('.ra-dist') as HTMLElement).textContent = Math.round(Math.hypot(f.x - px, f.z - pz)) + 'm';
      // Build 69: sem opacidade reduzida na tela — a seta da comida
      // visível ficava quase transparente e difícil de ler.
      el.style.opacity = '1';
    });
  }
  hide() { this.arrows.forEach(a => a.style.display = 'none'); }
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
