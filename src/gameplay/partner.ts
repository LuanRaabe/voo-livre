// Parceiro do Modo História (build 67): o pombo que te conhece
// de antes. Guia até o correio na abertura, depois voa junto
// (segue atrás/do lado), pousa perto quando tu pousa e dorme
// junto quando tu dorme. Mesmo modelo do pombo do jogador, com
// pose de voo/pouso/idle dos bots — sem física própria de colisão
// (ele conhece a cidade de cor: voa por cima dos telhados).
//
// Build 81: o modelo nasce preguiçoso, só depois do preload dos
// GLBs. O Partner é criado no boot, antes do preload terminar, e
// a build 67 montava o modelo no construtor: cloneAsset sem o
// pombo em cache devolve o placeholder (caixa) e o parceiro
// voava como cubo a sessão inteira. Agora ensureModel() monta o
// pombo de verdade na primeira vez que o GLB está pronto, com
// tint quente próprio pra ler como outro pombo, não um clone.
import type { BirdModel } from '../birds/birdModel';
import { createBirdModel } from '../birds/birdModel';
import { speciesById } from '../birds/species';
import { assetLoaded } from '../assets/glbAssets';
import { flightPose, playerPose, createFlapGlide, stepFlapGlide } from '../birds/animation';
import { createIdleState, stepIdle } from '../birds/idle';

export interface PartnerTarget {
  x: number; y: number; z: number;
  landed: boolean;   // objetivo é pousar aqui
  sleeping: boolean; // jogador dormindo: dorme junto
}

const CRUISE = 15;      // m/s, um pouco acima do pombo pra acompanhar
const TURN = 1.5;       // rad/s
const STAND = 0.24;
// Tint do parceiro: multiplica o atlas do pombo (cinza-azulado)
// pra um tom quente de pombo marrom/creme, distinto do jogador.
export const PARTNER_TINT = 0xf0c08a;

export class Partner {
  model: BirdModel | null = null;
  x = 0; y = 0; z = 0; heading = 0; speed = 0;
  landed = true;
  private placed = false;
  private flapCycle = createFlapGlide(31);
  private idle = createIdleState();
  private sleepBlend = 0;

  constructor(private scene: any) {}

  // Monta o modelo quando o GLB do pombo chegou (preload do
  // boot). Antes disso o parceiro simplesmente não aparece —
  // nunca como caixa placeholder.
  private ensureModel(): boolean {
    if (this.model) return true;
    if (!assetLoaded('pombo')) return false;
    this.model = createBirdModel(speciesById('pombo'), { shadow: true });
    this.model.group.name = 'parceiro';
    this.model.group.traverse((o: any) => {
      if (!o.isMesh || !o.material || o.name === 'olhos') return;
      // Material próprio: o clone divide o material do cache e
      // tintir ele tintiria o jogador e os bots junto.
      o.material = o.material.clone();
      if (o.material.color) o.material.color.setHex(PARTNER_TINT);
    });
    this.model.group.visible = this.placed;
    this.scene.add(this.model.group);
    if (this.placed) this.sync(0);
    return true;
  }

  place(x: number, y: number, z: number, heading: number) {
    this.x = x; this.y = y; this.z = z; this.heading = heading;
    this.speed = 0; this.landed = true;
    this.placed = true;
    if (this.ensureModel()) {
      this.model!.group.visible = true;
      this.sync(0);
    }
  }
  hide() {
    this.placed = false;
    if (this.model) this.model.group.visible = false;
  }
  get visible() { return this.placed; }

  // Um passo: voa até o alvo (guiando ou seguindo) ou pousa/dorme
  // perto. surfaceY resolve o chão do ponto de pouso.
  update(dt: number, t: number, target: PartnerTarget,
         surfaceY: (x: number, z: number) => number) {
    if (!this.placed || dt <= 0) return;
    if (!this.ensureModel()) return; // GLB ainda carregando
    const model = this.model!;
    const dx = target.x - this.x, dz = target.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (target.landed && dist < 7) {
      // Chegou: pousa (ou já está pousado) e fica de idle/sono.
      const gy = surfaceY(this.x, this.z) + STAND;
      this.y += (gy - this.y) * Math.min(1, dt * 3);
      this.speed = Math.max(0, this.speed - 18 * dt);
      this.landed = Math.abs(this.y - gy) < 0.35;
      if (target.sleeping) this.idle.idleTime = Math.max(this.idle.idleTime, 999);
      const step = stepIdle(this.idle, dt, {
        active: this.landed, swimming: false, hasInput: false,
        canSleep: target.sleeping,
      });
      this.sleepBlend += ((this.idle.sleeping ? 1 : 0) - this.sleepBlend) *
        Math.min(1, dt * 1.6);
      this.heading -= step.turnRate * dt;
      model.animate(t, playerPose({
        mode: 'landed', flapping: false, bank: 0, flare: 0, crouch: 0,
        burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0,
        peck: 0, swimming: false, idlePose: step.pose,
      }), dt);
      this.sync(0);
      return;
    }
    this.idle.sleeping = false; this.idle.idleTime = 0;
    this.sleepBlend = Math.max(0, this.sleepBlend - dt * 2);
    this.landed = false;
    // Rumo pro alvo com curva suave; altitude persegue a do alvo
    // (guiando, voa alto o bastante pra não raspar telhado).
    const want = Math.atan2(dx, dz);
    let diff = want - this.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = Math.max(-TURN * dt, Math.min(TURN * dt, diff));
    this.heading += turn;
    const wantSpeed = dist < 26 ? Math.max(6, CRUISE * dist / 26) : CRUISE;
    this.speed += (wantSpeed - this.speed) * Math.min(1, dt * 1.8);
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.z += Math.cos(this.heading) * this.speed * dt;
    const ground = surfaceY(this.x, this.z);
    const wantY = Math.max(target.y, ground + 9);
    this.y += (wantY - this.y) * Math.min(1, dt * 1.4);
    const sp = speciesById('pombo');
    const cycle = stepFlapGlide(this.flapCycle, sp, {
      wantFlap: this.speed > 8, diving: false, forced: false,
      speed: this.speed, cruise: sp.cruise, minSpeed: sp.minSpeed,
      energy: 100,
    }, dt);
    const bank = Math.max(-0.7, Math.min(0.7, -turn / Math.max(dt, 0.001) * 0.32));
    // Build 89: parceiro usa as mesmas animações novas — mergulha
    // de asa fechada quando o alvo está bem abaixo e freia em
    // flare (pernas pra frente, cauda em leque) ao chegar pra pousar.
    const drop = this.y - wantY;
    const diving = drop > 7 && this.speed > 9
      ? Math.min(1, (drop - 7) / 10) : 0;
    const flaring = target.landed && dist < 13 && drop > 1.2
      ? Math.min(1, (13 - dist) / 8) : 0;
    model.animate(t, flightPose(
      flaring > 0 ? 1.18 : cycle.envelope * (1 - diving * 0.9), bank, {
        dive: diving * (1 - flaring),
        fold: diving * 0.95 * (1 - flaring),
        flapRate: 1 + flaring * 1.15,
        bodyPitch: flaring * 0.82,
        legs: flaring,
        tailSpread: flaring > 0 ? 1 : diving > 0 ? 0.05
          : Math.max(0.25, Math.min(1, 1.05 - cycle.envelope * 0.8)),
        tailLift: flaring * 0.85,
        headLook: flaring * 0.5,
      }), dt);
    this.sync(bank);
  }

  private sync(bank: number) {
    if (!this.model) return;
    this.model.group.position.set(this.x, this.y, this.z);
    this.model.group.rotation.set(0, this.heading, bank, 'YXZ');
  }
}
