// Regressões do minimapa (build 45): centrado no pássaro, girado com o
// rumo (frente sempre pra cima) e utilitários do mapa completo.
import { describe, expect, test } from 'bun:test';
import {
  minimapProject, minimapWindow, mapArrowAngle, clampMapCenter, clampMapZoom,
  MAP_ZOOM_MIN, MAP_ZOOM_MAX,
} from '../src/world/minimap';

describe('minimapa centrado e girado com o rumo', () => {
  test('a frente do pássaro cai sempre reto pra cima, em qualquer rumo', () => {
    for (const h of [0, 0.4, Math.PI / 2, 2.3, Math.PI, -1.1, -Math.PI * 0.75]) {
      const p = minimapProject(10, -20, h, 10 + Math.sin(h) * 100, -20 + Math.cos(h) * 100, 0.6, 96);
      expect(p.x).toBeCloseTo(96, 6);
      expect(p.y).toBeCloseTo(96 - 60, 6);
    }
  });

  test('a direita do pássaro cai pra direita e o que fica atrás cai pra baixo', () => {
    for (const h of [0, 0.7, Math.PI / 2, 2.9, -2.0]) {
      // direita da câmera = (-cos h, sin h)
      const r = minimapProject(0, 0, h, -Math.cos(h) * 50, Math.sin(h) * 50, 1, 100);
      expect(r.x).toBeCloseTo(150, 6);
      expect(r.y).toBeCloseTo(100, 6);
      // atrás = (-sin h, -cos h)
      const b = minimapProject(0, 0, h, -Math.sin(h) * 50, -Math.cos(h) * 50, 1, 100);
      expect(b.x).toBeCloseTo(100, 6);
      expect(b.y).toBeCloseTo(150, 6);
    }
  });

  test('o pássaro fica sempre no centro', () => {
    const p = minimapProject(123, -45, 1.3, 123, -45, 0.6, 96);
    expect(p.x).toBeCloseTo(96, 6);
    expect(p.y).toBeCloseTo(96, 6);
  });
});

describe('mapa completo: seta, centro e zoom', () => {
  const rotate = (a: number, x: number, y: number) => ({
    x: Math.cos(a) * x - Math.sin(a) * y,
    y: Math.sin(a) * x + Math.cos(a) * y,
  });

  test('seta do mapa (norte pra cima) aponta pro rumo do voo', () => {
    for (const h of [0, 0.5, Math.PI / 2, 2.6, Math.PI, -0.8]) {
      // 'pra cima' local é (0,-1); após girar, vira (sin h, cos h).
      const v = rotate(mapArrowAngle(h), 0, -1);
      expect(v.x).toBeCloseTo(Math.sin(h), 6);
      expect(v.y).toBeCloseTo(Math.cos(h), 6);
    }
  });

  test('centro fica preso aos limites do mundo', () => {
    expect(clampMapCenter(2000, 768)).toBe(768);
    expect(clampMapCenter(-2000, 768)).toBe(-768);
    expect(clampMapCenter(120, 768)).toBe(120);
  });

  test('zoom fica entre o mínimo e o máximo', () => {
    expect(clampMapZoom(0.01)).toBe(MAP_ZOOM_MIN);
    expect(clampMapZoom(999)).toBe(MAP_ZOOM_MAX);
    expect(clampMapZoom(2)).toBe(2);
  });
});

describe('janela recortada do minimapa (build 47)', () => {
  const N = 384, CS = 4, scale = 96 / 160; // canvas 192, raio 160 m

  test('recorta só o entorno do pássaro, não a cidade inteira', () => {
    const w = minimapWindow(N, CS, { x: 0, z: 0 }, scale);
    expect(w.sw).toBeLessThan(N / 3);
    // destino bem menor que os 922x922 px do blit da cidade inteira
    expect(w.dw).toBeLessThan(300);
    // e ainda cobre o círculo visível (raio 96 px) em qualquer rotação:
    // meia-largura da janela >= raio do círculo
    expect(w.dw / 2).toBeGreaterThanOrEqual(96);
    expect(-w.dx).toBeCloseTo(w.dw / 2, 6); // centrado no pássaro
    expect(-w.dy).toBeCloseTo(w.dh / 2, 6);
  });

  test('desliza sub-pixel: mover fração de célula move a fonte na mesma fração', () => {
    const a = minimapWindow(N, CS, { x: 10.2, z: -30.7 }, scale);
    const b = minimapWindow(N, CS, { x: 10.57, z: -30.31 }, scale); // +0,37 m, +0,39 m
    // sem arredondar pra célula: a fonte anda 0,37/4 e 0,39/4 células
    expect(b.sx - a.sx).toBeCloseTo(0.37 / CS, 9);
    expect(b.sy - a.sy).toBeCloseTo(0.39 / CS, 9);
    // destino parado no referencial girado: quem desliza é a fonte
    expect(b.dx).toBeCloseTo(a.dx, 9);
    expect(b.dy).toBeCloseTo(a.dy, 9);
  });

  test('na borda do mundo a janela trava dentro do mapa sem deslocar as células', () => {
    for (const p of [{ x: -760, z: 0 }, { x: 765, z: 760 }, { x: -768, z: -768 }]) {
      const w = minimapWindow(N, CS, p, scale);
      expect(w.sx).toBeGreaterThanOrEqual(0);
      expect(w.sy).toBeGreaterThanOrEqual(0);
      expect(w.sx + w.sw).toBeLessThanOrEqual(N);
      expect(w.sy + w.sh).toBeLessThanOrEqual(N);
      // correspondência célula -> pixel intacta: a célula do pássaro
      // continua caindo no centro (0,0 do referencial girado)
      const pcx = p.x / CS + N / 2, pcz = p.z / CS + N / 2;
      expect(w.dx + (pcx - w.sx) * CS * scale).toBeCloseTo(0, 9);
      expect(w.dy + (pcz - w.sy) * CS * scale).toBeCloseTo(0, 9);
    }
  });
});
