// Regressões do minimapa (build 45): centrado no pássaro, girado com o
// rumo (frente sempre pra cima) e utilitários do mapa completo.
import { describe, expect, test } from 'bun:test';
import {
  minimapProject, mapArrowAngle, clampMapCenter, clampMapZoom,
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
