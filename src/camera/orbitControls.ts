// Câmera orbital (build 8): arrastar na área livre gira ao redor do
// pássaro; pinça/roda = zoom; toque duplo reseta. Voando, o ângulo
// manual fica onde o jogador deixou (build 41); pousado, vale
// enquanto ele está parado e realinha pras costas ao voltar a
// andar (build 42, no FollowCamera). Joystick, botões, menu e
// pausa capturam o próprio toque e nunca orbitam.
import type { FollowCamera } from './followCamera';

export function setupOrbitControls(opts: {
  followCam: FollowCamera;
  canvas: HTMLCanvasElement;
  isFlying: () => boolean;
}): void {
  const { followCam, canvas, isFlying } = opts;
  const pointers = new Map<number, { x: number; y: number }>();
  let lastPinch = 0, downAt = 0, downX = 0, downY = 0, lastTapAt = 0, lastTapX = 0, lastTapY = 0;
  const orbitTarget = (e: PointerEvent) => {
    if (!isFlying()) return false;
    const el = e.target as HTMLElement;
    return !el.closest('button, #joystick, #menu, #pause, #hud-buttons, #minimap, #touch-buttons');
  };
  window.addEventListener('pointerdown', e => {
    if (!orbitTarget(e)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { downAt = performance.now(); downX = e.clientX; downY = e.clientY; }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      lastPinch = Math.hypot(a.x - b.x, a.y - b.y);
      followCam.dragging = true;
    }
  });
  window.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !isFlying()) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastPinch > 0 && dist > 0) followCam.zoomBy(lastPinch / dist);
      lastPinch = dist;
    } else if (pointers.size === 1 && (Math.abs(e.clientX - downX) > 4 || Math.abs(e.clientY - downY) > 4)) {
      followCam.dragBy(dx, dy);
    }
  });
  const endPointer = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = 0;
    if (pointers.size === 0) {
      followCam.endDrag();
      // Toque duplo na área livre: volta pra câmera padrão.
      const quick = performance.now() - downAt < 260 &&
        Math.hypot(e.clientX - downX, e.clientY - downY) < 12;
      if (quick && isFlying()) {
        if (performance.now() - lastTapAt < 380 &&
            Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 44)
          followCam.resetOrbit();
        lastTapAt = performance.now(); lastTapX = e.clientX; lastTapY = e.clientY;
      }
    }
  };
  window.addEventListener('pointerup', endPointer);
  window.addEventListener('pointercancel', endPointer);
  window.addEventListener('wheel', e => {
    if (!isFlying()) return;
    const el = e.target as HTMLElement;
    if (el.closest('#menu, #pause')) return;
    followCam.zoomBy(e.deltaY > 0 ? 1.09 : 0.92);
  }, { passive: true });

  canvas.addEventListener('contextmenu', (e: Event) => e.preventDefault());
}
