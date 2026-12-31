// Câmera de acompanhamento com suavização, FOV por velocidade e
// órbita livre (build 8): arrastar na área livre gira ao redor do
// pássaro, pinça/roda dá zoom, toque duplo reseta. Build 41: voando,
// o ângulo manual PERMANECE onde o jogador deixou — analógico/teclas
// de voo não puxam a câmera de volta pra trás. Build 42: pousado e
// ANDANDO no chão, a câmera realinha suavemente pras costas do
// pássaro (yaw/pitch padrão de chão, zoom preservado), acompanhando
// a direção dele; parado no chão, o ângulo arrastado vale até ele
// voltar a andar. Arrastar (mesmo andando) sempre vence enquanto o
// dedo está na tela. Toque duplo reseta tudo, sempre. Limites puros
// e testáveis abaixo; o gesto (pointer) é ligado no main.
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export const ORBIT_PITCH_MIN = -0.34; // não entra no chão
export const ORBIT_PITCH_MAX = 1.05;  // quase de cima
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2.3;
export const clampOrbitPitch = (v: number) => clamp(v, ORBIT_PITCH_MIN, ORBIT_PITCH_MAX);
export const clampZoom = (v: number) => clamp(v, ZOOM_MIN, ZOOM_MAX);
// Realinhamento no chão (build 42): decaimento exponencial com esta
// constante de tempo — ~95% do caminho em 0,75 s, sem tranco nem
// overshoot, independente de FPS.
export const GROUND_REALIGN_TAU = 0.25;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class FollowCamera {
  private pos = new THREE.Vector3(0, 40, -30);
  private look = new THREE.Vector3(0, 40, 0); // alvo suavizado (build 15)
  shake = 0;
  orbitYaw = 0;    // offset angular ao redor do pássaro (0 = atrás)
  orbitPitch = 0;  // offset de elevação
  zoom = 1;        // fator de distância
  dragging = false;
  constructor(private camera: any) {}
  snap(x: number, y: number, z: number, heading: number) {
    this.pos.set(x - Math.sin(heading) * 3.9, y + 1.6, z - Math.cos(heading) * 3.9);
    this.look.set(x, y + 0.45, z);
    this.resetOrbit();
  }
  resetOrbit() { this.orbitYaw = 0; this.orbitPitch = 0; this.zoom = 1; }
  dragBy(dxPx: number, dyPx: number) {
    this.orbitYaw -= dxPx * 0.0052;
    this.orbitPitch = clampOrbitPitch(this.orbitPitch + dyPx * 0.0042);
    this.dragging = true;
  }
  endDrag() { this.dragging = false; }
  zoomBy(factor: number) { this.zoom = clampZoom(this.zoom * factor); }

  update(dt: number, p: { x: number; y: number; z: number }, heading: number,
         pitch: number, speed: number, landed: boolean,
         opts: { now?: number; walking?: boolean;
                 dist?: number; lookY?: number; lookAhead?: number; alwaysBehind?: boolean;
                 groundAt?: (x: number, z: number) => number } = {}) {
    // Voando, sem auto-retorno (build 41): orbitYaw/orbitPitch/zoom
    // só mudam por gesto do jogador. Pousado e andando (build 42),
    // yaw/pitch decaem pras costas do pássaro pelo caminho angular
    // mais curto; zoom fica. Parado no chão não força nada, e
    // arrastar suspende o realinhamento enquanto o gesto dura.
    if ((opts.alwaysBehind || (landed && opts.walking)) && !this.dragging) {
      const decay = Math.exp(-dt / GROUND_REALIGN_TAU);
      this.orbitYaw = wrapAngle(this.orbitYaw) * decay;
      this.orbitPitch *= decay;
      if (Math.abs(this.orbitYaw) < 0.001) this.orbitYaw = 0;
      if (Math.abs(this.orbitPitch) < 0.001) this.orbitPitch = 0;
    }
    const now = opts.now ?? 0;
    // Build 90: personagem maior em tela (pedido do Luan, "tá
    // muito pequeno") — voo 5,2 -> 3,9 m, chão 3,4 -> 2,7 m.
    const baseDist = opts.dist ?? (landed ? 2.7 : 3.9);
    const dist = baseDist * this.zoom;
    const azimuth = heading + Math.PI + this.orbitYaw;
    const baseElev = landed ? 0.36 : 0.37 - pitch * 0.32;
    const elev = clamp(baseElev + this.orbitPitch, 0.03, 1.35);
    const desired = new THREE.Vector3(
      p.x + Math.sin(azimuth) * dist * Math.cos(elev),
      p.y + Math.sin(elev) * dist + 0.25,
      p.z + Math.cos(azimuth) * dist * Math.cos(elev));
    // Não atravessa chão/prédio: sobe acima da superfície local.
    if (opts.groundAt) {
      const g = opts.groundAt(desired.x, desired.z);
      if (desired.y < g + 0.4) desired.y = g + 0.4;
    }
    const k = 1 - Math.pow(0.0015, dt); // suavização independente de FPS
    this.pos.lerp(desired, Math.min(1, k * (this.dragging ? 3.2 : 1.6)));
    if (opts.groundAt) {
      const g = opts.groundAt(this.pos.x, this.pos.z);
      if (this.pos.y < g + 0.35) this.pos.y = g + 0.35;
    }
    this.camera.position.copy(this.pos);
    if (this.shake > 0.01) {
      // Oscilação determinística (build 15): o aleatório por frame
      // lia como flicker; seno rápido decai igual e é liso.
      this.camera.position.x += Math.sin(now * 71) * this.shake * 0.5;
      this.camera.position.y += Math.cos(now * 83) * this.shake * 0.5;
      this.shake *= Math.exp(-7 * dt);
    }
    // Olhando de lado/frente, mira no pássaro; atrás, mira à frente
    // dele (enquadramento de voo de sempre).
    const orbitAmt = clamp(Math.abs(Math.atan2(Math.sin(this.orbitYaw), Math.cos(this.orbitYaw))) / 1.2, 0, 1);
    const baseAhead = opts.lookAhead ?? (landed ? 0 : 0.8);
    const lookAhead = baseAhead * (1 - orbitAmt);
    const lookY = opts.lookY ?? 0.45;
    // Alvo centralizado no personagem (visto por trás), suavizado contra trancos.
    const lookTarget = new THREE.Vector3(
      p.x + Math.sin(heading) * lookAhead,
      p.y + lookY + Math.sin(pitch) * (landed ? 0 : 1.1) * (1 - orbitAmt),
      p.z + Math.cos(heading) * lookAhead);
    const lk = 1 - Math.exp(-14 * dt);
    this.look.lerp(lookTarget, lk);
    if (this.look.distanceTo(lookTarget) > 30) this.look.copy(lookTarget);
    this.camera.lookAt(this.look);
    const targetFov = 62 + Math.max(0, speed - 16) * 0.55;
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 3);
      this.camera.updateProjectionMatrix();
    }
  }
}
