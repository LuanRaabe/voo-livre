// Driver de animações das aves pro menu de debug (build 17):
// toca em loop cada animação usando as MESMAS máquinas de
// estado puras da simulação (playerPose, ciclo bater/planar,
// decolagem, susto, bonk, idle/sono) — nada de pose copiada que
// desatualiza. Build 91: a lista é a do Canvas do Gemini
// (idle/walk/peck/takeoff/fly/land/sleep/bath/sing/poop/
// poopFly/dive/flare/startle/bank/look) mais planeio, ciclo
// automático, bonk, queda, piscar e nado do jogo. Penas do
// susto e Zzz do sono são do modelo (partículas do Canvas),
// não mais spawn do viewer. Lógica pura, testável sem
// navegador: o viewer só aplica pose/posição e marolas.
import type { Species } from '../birds/species';
import {
  BirdPose, playerPose, makePose, stepWalkPhase,
  createFlapGlide, stepFlapGlide, FlapGlideState,
  createTakeoffState, startTakeoff, stepTakeoff, TakeoffState,
  createStartleState, triggerStartle, stepStartle, StartleState,
  createBonkState, triggerBonk, stepBonk, BonkState,
  touchdownSettle,
} from '../birds/animation';
import {
  createIdleState, stepIdle, forceSleep, IdleState, IdleGesture,
} from '../birds/idle';
import { STAND_HEIGHT } from '../birds/ground';
import type { FlightState } from '../birds/flight';

export interface BirdAnimationDef {
  id: string; name: string; duration: number; description: string;
  gesture?: IdleGesture; gullOnly?: boolean;
}
export const BIRD_ANIMATION_DEFS: BirdAnimationDef[] = [
  { id: 'parado', name: 'Parado (idle)', duration: 3,
    description: 'Idle do Canvas do Gemini: respiração, cabeça olhando pros lados, cauda balançando.' },
  { id: 'caminhada', name: 'Andar (walk)', duration: 2.4,
    description: 'Walk do Canvas: passinhos com vai-e-vem de cabeça (pombo 0,24 rad), balanço de corpo e rabo.' },
  { id: 'bicar', name: 'Bicar (peck)', duration: 2.4,
    description: 'Peck do Canvas: pescoço e cabeça fazem a bicada, corpo quase parado.' },
  { id: 'decolagem', name: 'Decolar (takeoff)', duration: 3.4,
    description: 'Takeoff do Canvas (1,65 s): agacha com asa abrindo, pula e sai em rajada 1,48x, pernas recolhendo.' },
  { id: 'voo-batendo', name: 'Voar (fly)', duration: 2,
    description: 'Fly do Canvas batendo sem parar (botão segurado, build 16): dobra em Z, pulso atrasado, 2,3 Hz no pombo.' },
  { id: 'planeio', name: 'Planeio (fly glide)', duration: 3,
    description: 'Fly do Canvas no planeio: asa em V leve, cauda em leque, correçãozinha de rumo.' },
  { id: 'ciclo-automatico', name: 'Ciclo automático', duration: 8,
    description: 'Voando sozinho: alterna rajada e planeio só como animação de vida.' },
  { id: 'pousar', name: 'Pousar (land)', duration: 3.2,
    description: 'Land do Canvas (1,75 s): desce batendo 1,32x, empina, pernas alcançam o chão e a asa fecha.' },
  { id: 'flare-pouso', name: 'Freada / flare', duration: 4.2,
    description: 'Flare do Canvas: batida ampla 1,55x no sentido original, corpo bem empinado, pernas pra frente, cauda em leque levantada.' },
  { id: 'susto', name: 'Susto (startle)', duration: 2.6,
    description: 'Startle do Canvas: recua empinado batendo 1,85x, bico abrindo e penas voando.' },
  { id: 'bonk', name: 'Bonk (impacto)', duration: 2.6,
    description: 'Bateu mesmo assim: mesma reação do susto, recupera batendo asa.' },
  { id: 'queda-resgate', name: 'Queda / resgate', duration: 2.4,
    description: 'Cai de asas abertas (land) e se salva na rajada da decolagem.' },
  { id: 'mergulho', name: 'Mergulho (dive)', duration: 3,
    description: 'Dive do Canvas: asas fechadas junto ao corpo, cauda fechada, cabeça alinhada parecendo avião.' },
  { id: 'curva', name: 'Curva (bank)', duration: 4,
    description: 'Bank do Canvas: corpo inclina 0,62 rad, asa de dentro baixa, cabeça compensa.' },
  { id: 'coco-chao', name: 'Cocô (poop)', duration: 2.6,
    description: 'Poop do Canvas: agacha rapidinho, rabinho levanta e a gotinha cai.' },
  { id: 'coco-voo', name: 'Cocô em voo (poopFly)', duration: 2.6,
    description: 'PoopFly do Canvas: voo normal, rabinho levanta e a gota cai com arrasto pra trás.' },
  { id: 'idle-olhar', name: 'Olhar (look)', duration: 3.6, gesture: 'look',
    description: 'Look do Canvas: corpo parado, cabeça pula entre lados e pra cima a cada 1,15 s.' },
  { id: 'idle-canto', name: 'Canto (sing)', duration: 3.2, gesture: 'sing',
    description: 'Sing do Canvas: peito estufado, cabeça erguida, bico abrindo no trinado e notinhas subindo.' },
  { id: 'idle-banho', name: 'Banho (bath)', duration: 3.2, gesture: 'bath',
    description: 'Bath do Canvas: sacudida do corpo todo, asas meio abertas batendo rápido e respingando (na água).' },
  { id: 'idle-ciscar', name: 'Idle: ciscar', duration: 2.1, gesture: 'peck',
    description: 'Gesto idle de bicar no chão, com passinho de ajuste.' },
  { id: 'sono', name: 'Dormir (sleep)', duration: 4.5,
    description: 'Sleep do Canvas: encolhe, cabeça virada, olhos em arco, Zzz subindo; acorda no fim.' },
  { id: 'piscar', name: 'Piscar', duration: 4.6,
    description: 'Piscada do Canvas: ciclo de 4,3 s, fecha em 0,18 s no fim.' },
  { id: 'nado', name: 'Nado', duration: 3, gullOnly: true,
    description: 'Só a gaivota pousa na água: flutua no idle, marolinhas atrás.' },
];
export const birdAnimationDef = (id: string) =>
  BIRD_ANIMATION_DEFS.find(a => a.id === id) || BIRD_ANIMATION_DEFS[0];

export interface BirdAnimStep {
  pose: BirdPose;
  y: number;            // altura da origem do grupo sobre o chão do palco
  z: number;            // deslocamento frente/trás (recoil, aproximação)
  heading: number;
  pitch: number;        // pitch do grupo (mergulho de bico pra baixo)
  groundScroll: number; // m/s de esteira do chão (caminhada/nado)
  feathers: boolean;    // evento: soltar penas neste frame
  zzz: boolean;         // evento: spawnar um Z
  ripple: boolean;      // evento: spawnar marolinha
  water: boolean;       // palco com água (nado)
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
const dummyFlight = (): FlightState => ({
  x: 0, y: 1, z: 0, heading: 0, pitch: 0, bank: 0, speed: 16, vy: 0,
} as FlightState);

export class BirdAnimationDriver {
  t = 0;
  readonly def: BirdAnimationDef;
  private flapCycle: FlapGlideState;
  private takeoff: TakeoffState = createTakeoffState();
  private startle: StartleState = createStartleState();
  private bonk: BonkState = createBonkState();
  private idle: IdleState;
  private walkPhase = 0;
  private y = STAND_HEIGHT;
  private z = 0;
  private heading = 0;
  private yVel = 0;
  private triggered = false;
  private eventAt = 0;
  private woke = false;

  constructor(private sp: Species, animId: string) {
    this.def = birdAnimationDef(animId);
    this.flapCycle = createFlapGlide(7);
    // RNG fixo: gesto do palco é sempre o mesmo (lado/duração).
    this.idle = createIdleState(() => 0.42);
    this.reset();
  }

  reset() {
    this.t = 0;
    this.flapCycle = createFlapGlide(7);
    this.takeoff = createTakeoffState();
    this.startle = createStartleState();
    this.bonk = createBonkState();
    this.idle = createIdleState(() => 0.42);
    this.walkPhase = 0;
    this.heading = 0;
    this.yVel = 0;
    this.triggered = false;
    this.eventAt = 0;
    this.woke = false;
    const id = this.def.id;
    this.y = id === 'mergulho' ? 1.5
      : id === 'flare-pouso' || id === 'pousar' ? 1.55
      : id === 'queda-resgate' ? 1.25
      : id.startsWith('idle-') || id === 'sono' || id === 'piscar' ||
        id === 'parado' || id === 'caminhada' || id === 'decolagem' ||
        id === 'bicar' || id === 'coco-chao'
        ? STAND_HEIGHT
        : id === 'nado' ? 0.16 : 0.9;
    this.z = id === 'susto' || id === 'bonk' ? -0.7 : 0;
    if (this.def.gesture) {
      // Força o gesto já no começo do loop (sem esperar o idle).
      this.idle.idleTime = 10;
      this.idle.nextGestureAt = 999;
      this.idle.gesture = this.def.gesture;
      this.idle.gestureDur = Math.min(this.def.duration - 0.5, 3.0);
      this.idle.gestureT = 0;
      this.idle.side = 1;
    }
    if (id === 'sono') forceSleep(this.idle);
  }

  step(dtRaw: number): BirdAnimStep {
    const dt = clamp(dtRaw, 0, 0.05);
    this.t += dt;
    if (this.t >= this.def.duration) {
      const over = this.t - this.def.duration;
      this.reset();
      this.t = over;
    }
    const t = this.t;
    const id = this.def.id;
    const out: BirdAnimStep = {
      pose: playerPose({
        mode: 'landed', flapping: false, bank: 0, flare: 0, crouch: 0,
        burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0, peck: 0,
      }),
      y: this.y, z: this.z, heading: this.heading, pitch: 0,
      groundScroll: 0, feathers: false, zzz: false, ripple: false,
      water: id === 'nado' || id === 'idle-banho',
    };
    const flying = (partial: Partial<Parameters<typeof playerPose>[0]>) =>
      playerPose({
        mode: 'flying', flapping: true, bank: 0, flare: 0, crouch: 0,
        burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0,
        peck: 0, speed: this.sp.cruise, ...partial,
      });
    const landed = (partial: Partial<Parameters<typeof playerPose>[0]> = {}) =>
      playerPose({
        mode: 'landed', flapping: false, bank: 0, flare: 0, crouch: 0,
        burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0,
        peck: 0, ...partial,
      });

    switch (id) {
      case 'voo-batendo': {
        const cycle = stepFlapGlide(this.flapCycle, this.sp, {
          wantFlap: true, diving: false, forced: false,
          speed: this.sp.cruise, cruise: this.sp.cruise,
          minSpeed: this.sp.minSpeed, energy: 100,
        }, dt);
        out.pose = flying({ flapAmount: cycle.envelope });
        out.y = 0.9;
        break;
      }
      case 'planeio': {
        out.pose = flying({
          flapping: false, flapAmount: 0,
          bank: Math.sin(t * 0.9) * 0.22, speed: this.sp.cruise * 1.35,
        });
        out.heading = Math.sin(t * 0.9) * 0.18;
        out.y = 0.9 + Math.sin(t * 0.9 + 1) * 0.05;
        break;
      }
      case 'ciclo-automatico': {
        const cycle = stepFlapGlide(this.flapCycle, this.sp, {
          wantFlap: false, diving: false, forced: false,
          speed: this.sp.cruise, cruise: this.sp.cruise,
          minSpeed: this.sp.minSpeed, energy: 100,
        }, dt);
        this.yVel += ((cycle.envelope - 0.45) * 1.5 - this.yVel * 1.6 -
          (this.y - 0.9) * 0.9) * dt;
        this.y += this.yVel * dt;
        out.pose = flying({ flapAmount: cycle.envelope });
        out.y = this.y;
        break;
      }
      case 'flare-pouso': {
        // Desce em flare, toca com squash, anda dois passinhos e
        // decola de volta pro começo do loop.
        if (t < 2.2) {
          const p = smooth(t / 2.2);
          this.y = lerp(1.55, STAND_HEIGHT, p);
          out.pose = flying({
            flapAmount: lerp(0.15, 1, p), flare: smooth((t - 0.5) / 1.5),
            speed: lerp(this.sp.cruise, 7, p),
          });
        } else if (t < 3.1) {
          const settle = touchdownSettle(3.1 - t, 0.9, 6, t);
          this.walkPhase = stepWalkPhase(this.walkPhase, 1.6, dt);
          out.pose = landed({
            squash: settle.squash, legStep: settle.legStep,
            groundSpeed: 1.6, walkPhase: this.walkPhase,
          });
          out.groundScroll = 1.6;
          this.y = STAND_HEIGHT;
        } else {
          const p = smooth((t - 3.1) / 1.1);
          this.y = lerp(STAND_HEIGHT, 1.55, p);
          out.pose = flying({
            flapAmount: 1, burst: 1 - p * 0.6, burstProgress: p,
            crouch: Math.max(0, 1 - p * 4),
          });
        }
        out.y = this.y;
        break;
      }
      case 'decolagem': {
        if (t < 0.45) {
          out.pose = landed();
          this.y = STAND_HEIGHT;
        } else {
          if (!this.triggered) { startTakeoff(this.takeoff, true); this.triggered = true; }
          const step = stepTakeoff(this.takeoff, dt);
          if (t < 2.5) {
            if (step.justJumped) this.yVel = step.verticalVelocity * 0.32;
            this.yVel += (1.05 - this.y) * 2.2 * dt - this.yVel * 1.4 * dt;
            this.y = Math.max(STAND_HEIGHT, this.y + this.yVel * dt);
            out.pose = step.crouch > 0 && this.takeoff.phase === 'crouch'
              ? landed({ crouch: step.crouch })
              : flying({
                  flapAmount: 1, burst: Math.max(step.burst, 0.25),
                  burstProgress: step.progress, crouch: step.crouch,
                });
          } else {
            // Volta pousando em flare pro loop fechar no chão.
            const p = smooth((t - 2.5) / 0.9);
            this.y = lerp(1.05, STAND_HEIGHT, p);
            out.pose = p > 0.92
              ? landed({ squash: touchdownSettle(0.2, 0.42, 5, t).squash })
              : flying({ flapAmount: 1, flare: p, speed: 8 });
          }
        }
        out.y = this.y;
        break;
      }
      case 'susto': {
        if (t < 0.7) {
          this.z = lerp(-0.7, 0, smooth(t / 0.7));
          out.pose = flying({ flapAmount: 1 });
          out.y = 0.9;
        } else {
          if (!this.triggered) {
            const dummy = dummyFlight();
            dummy.speed = this.sp.cruise;
            triggerStartle(this.startle, {
              box: { minX: -4, maxX: 4, minZ: 3, maxZ: 8, h: 30 },
              distance: 4, approachSpeed: this.sp.cruise, alignment: 1,
              normalX: 0, normalZ: -1, timeToImpact: 0.3,
            }, dummy);
            this.triggered = true;
          }
          const step = stepStartle(this.startle, dt);
          this.z += this.startle.recoilZ * dt * 0.14;
          if (t > 1.9) this.z = lerp(this.z, -0.7, smooth((t - 1.9) / 0.7) * dt * 4);
          out.pose = flying({ flapAmount: 1, startle: step.factor });
          out.y = 0.9 + step.factor * 0.18;
        }
        out.z = this.z;
        break;
      }
      case 'bonk': {
        if (t < 0.7) {
          this.z = lerp(-0.7, 0.25, smooth(t / 0.7));
          out.pose = flying({ flapAmount: 0.4 });
          out.y = 0.9;
        } else {
          if (!this.triggered) {
            const dummy = dummyFlight();
            triggerBonk(this.bonk, 18, 0, -1, dummy);
            this.triggered = true;
          }
          const step = stepBonk(this.bonk, dt);
          this.z += this.bonk.recoilZ * dt * 0.12;
          if (t > 1.9) this.z = lerp(this.z, -0.7, smooth((t - 1.9) / 0.7) * dt * 4);
          out.pose = flying({ flapAmount: 1, bonk: step.factor });
          out.y = 0.9 - step.factor * 0.1;
        }
        out.z = this.z;
        break;
      }
      case 'queda-resgate': {
        if (t < 0.9) {
          this.y = lerp(1.25, 0.55, smooth(t / 0.9));
          out.pose = playerPose({
            mode: 'falling', flapping: true, bank: 0, flare: 0, crouch: 0,
            burst: 0, burstProgress: 0, startle: 0, squash: 0, legStep: 0, peck: 0,
          });
        } else {
          const p = smooth((t - 0.9) / 1.5);
          this.y = lerp(0.55, 1.25, p);
          out.pose = flying({
            flapAmount: 1, burst: 1 - p * 0.7, burstProgress: p,
          });
        }
        out.y = this.y;
        break;
      }
      case 'mergulho': {
        // Entra no tuck, desce rápido e sai planando pro loop.
        const dive = t < 0.5 ? smooth(t / 0.5)
          : t > 2.3 ? 1 - smooth((t - 2.3) / 0.7) : 1;
        this.y = t < 2.3 ? lerp(1.5, 0.55, smooth(Math.max(0, t - 0.3) / 2))
          : lerp(0.55, 1.5, smooth((t - 2.3) / 0.7));
        out.pose = flying({ flapAmount: 0, dive, speed: this.sp.maxSpeed });
        out.pitch = -0.85 * dive; // grupo de bico pra baixo, como no jogo
        out.y = this.y;
        break;
      }
      case 'curva': {
        const bank = Math.sin(t * 1.15) * 0.85;
        out.pose = flying({ flapAmount: 0.35, bank });
        out.heading = Math.sin(t * 1.15 - 0.4) * 0.35;
        out.y = 0.9 + Math.sin(t * 2.3) * 0.06;
        break;
      }
      case 'coco-voo': {
        const u = (t % 1.3) / 1.3;
        const poop = Math.sin(Math.PI * u);
        out.pose = flying({ flapAmount: 1, poop });
        out.y = 0.9;
        break;
      }
      case 'parado': {
        out.pose = landed();
        out.y = STAND_HEIGHT;
        break;
      }
      case 'bicar': {
        out.pose = landed({ peck: 1 });
        out.y = STAND_HEIGHT;
        break;
      }
      case 'coco-chao': {
        const u = (t % 2.0) / 2.0;
        out.pose = makePose({
          animState: 'poop', animAmount: 1, animProgress: u,
          flapAmount: 0, fold: 1, legs: 1,
        });
        out.y = STAND_HEIGHT;
        break;
      }
      case 'pousar': {
        // Land do Canvas em loop: desce, toca, assenta e volta.
        const u = t < 2.2 ? t / 1.75 : 1;
        this.y = t < 2.2
          ? lerp(1.55, STAND_HEIGHT, smooth(Math.min(1, t / 1.9)))
          : lerp(STAND_HEIGHT, 1.55, smooth((t - 2.2) / 1.0));
        out.pose = t < 2.2
          ? makePose({
              animState: 'land', animAmount: 1,
              animProgress: Math.min(1, u), flapAmount: 1,
            })
          : flying({ flapAmount: 1, burst: 0.6, burstProgress: (t - 2.2) / 1.0 });
        out.y = this.y;
        break;
      }
      case 'caminhada': {
        const speed = 2.2;
        this.walkPhase = stepWalkPhase(this.walkPhase, speed, dt);
        out.pose = landed({ groundSpeed: speed, walkPhase: this.walkPhase });
        out.groundScroll = speed;
        out.y = STAND_HEIGHT;
        break;
      }
      case 'piscar': {
        out.pose = landed();
        out.y = STAND_HEIGHT;
        break;
      }
      case 'sono': {
        const waking = t > 3.8;
        if (waking && !this.woke) this.woke = true;
        const step = stepIdle(this.idle, dt, {
          active: true, swimming: false, hasInput: waking, canSleep: true,
        });
        out.pose = landed({ idlePose: step.pose });
        out.y = STAND_HEIGHT;
        void step;
        break;
      }
      case 'nado': {
        const speed = 1.35;
        this.walkPhase = stepWalkPhase(this.walkPhase, speed, dt);
        const step = stepIdle(this.idle, dt, {
          active: true, swimming: true, hasInput: true, canSleep: false,
        });
        out.pose = landed({
          swimming: true, groundSpeed: speed, walkPhase: this.walkPhase,
          idlePose: step.pose,
        });
        out.groundScroll = speed;
        out.y = 0.16;
        if (t > this.eventAt) {
          out.ripple = true;
          this.eventAt = t + 0.45;
        }
        break;
      }
      default: {
        // Gestos idle forçados em loop.
        const step = stepIdle(this.idle, dt, {
          active: true, swimming: id === 'idle-banho',
          hasInput: false, canSleep: false,
        });
        this.heading -= step.turnRate * dt;
        if (!this.idle.gesture)
          this.heading = lerp(this.heading, 0, Math.min(1, dt * 3));
        out.pose = landed({
          swimming: id === 'idle-banho', idlePose: step.pose,
        });
        out.heading = this.heading;
        out.y = id === 'idle-banho' ? 0.16 : STAND_HEIGHT;
        break;
      }
    }
    return out;
  }
}
