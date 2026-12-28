// Pedestre como passeio no grafo urbano (build 7): calçada paralela
// à rua com mão dupla deslocada, praça/parque/areia/calçadão livres e
// travessia só pela faixa de pedestre, reta pela zebra até a calçada
// do outro lado. Lógica pura, testável sem navegador.
import type { StreetNetwork, PedEdge } from '../world/street';

export interface CrossingPosition { x: number; z: number; crosswalkId: number; }

export class PedestrianWalker {
  x = 0; z = 0;
  heading = 0;
  speed: number;
  nodeId = -1;          // nó de onde saiu
  targetId = -1;        // nó pra onde vai
  edgeKind: PedEdge['kind'] = 'sidewalk';
  crosswalkId = -1;
  splatUntil = 0;
  scareUntil = 0;
  private scareDx = 0;
  private scareDz = 0;
  private targetX = 0;
  private targetZ = 0;
  crossings = 0;        // travessias completadas (teste/telemetria)

  constructor(private net: StreetNetwork, private rng: () => number = Math.random) {
    // Ritmo de passeio (build 38): com a passada corrigida, a
    // cadência casa sem virar perna de desenho animado.
    this.speed = 0.85 + rng() * 0.45;
  }

  get crossing(): boolean {
    return this.edgeKind === 'crossing' && this.crosswalkId >= 0;
  }
  crossingPosition(): CrossingPosition | null {
    return this.crossing ? { x: this.x, z: this.z, crosswalkId: this.crosswalkId } : null;
  }

  // Nasce num nó do grafo perto do jogador (calçada, calçadão, praça,
  // parque ou areia — nunca asfalto), já andando pra um vizinho.
  spawnNear(px: number, pz: number, minR = 45, maxR = 155): boolean {
    const candidates: { id: number; w: number }[] = [];
    for (const node of this.net.pedNodesNear(px, pz, maxR)) {
      if (this.net.pedDegree(node.id) === 0) continue;
      const d = Math.hypot(node.x - px, node.z - pz);
      if (d < minR || d > maxR) continue;
      const w = node.kind === 'sidewalk' || node.kind === 'promenade' ? 3
        : node.kind === 'pier' ? 2 : node.kind === 'free' ? 2 : 0.4;
      candidates.push({ id: node.id, w });
    }
    if (!candidates.length) return false;
    let total = 0;
    for (const c of candidates) total += c.w;
    let pick = this.rng() * total;
    let nodeId = candidates[0].id;
    for (const c of candidates) { pick -= c.w; if (pick <= 0) { nodeId = c.id; break; } }
    const node = this.net.pedNodeAt(nodeId);
    this.x = node.x; this.z = node.z;
    this.nodeId = nodeId;
    this.splatUntil = 0; this.scareUntil = 0;
    this.scareDx = 0; this.scareDz = 0;
    return this.chooseNext(-1, 0);
  }

  // Ponto alvo deslocado pra mão direita do sentido de marcha:
  // calçada tem mão dupla sem trombar, zebra idem.
  private setTarget(fromId: number, toId: number, edge: PedEdge) {
    const from = this.net.pedNodeAt(fromId);
    const to = this.net.pedNodeAt(toId);
    const dx = to.x - from.x, dz = to.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    const offset = edge.kind === 'crossing' ? 0.55
      : edge.kind === 'sidewalk' || edge.kind === 'corner' || edge.kind === 'access' ? 0.35 : 0.12;
    // Direita do sentido de marcha (frente +Z -> direita -X).
    const rx = -dz / len, rz = dx / len;
    this.targetX = to.x + rx * offset;
    this.targetZ = to.z + rz * offset;
    this.targetId = toId;
    this.edgeKind = edge.kind;
    this.crosswalkId = edge.kind === 'crossing' ? edge.crosswalkId : -1;
    this.heading = Math.atan2(dx, dz);
  }

  private chooseNext(fromNode: number, t: number): boolean {
    const adj = this.net.pedAdjOf(this.nodeId);
    if (!adj || !adj.length) return false;
    const scared = t < this.scareUntil;
    let total = 0;
    const weights = adj.map(({ edge, to }) => {
      const e = this.net.pedEdgeAt(edge);
      let w = e.kind === 'crossing' ? 1.15
        : e.kind === 'sidewalk' ? 3
        : e.kind === 'free' ? 2.2
        : e.kind === 'access' ? 1.8 : 2.4;
      if (to === fromNode) w *= adj.length > 1 ? 0.22 : 1; // evita bate-volta
      if (scared) {
        // Fugindo: prefere aresta que afasta da ameaça e não entra na zebra.
        if (e.kind === 'crossing') w *= 0.05;
        const node = this.net.pedNodeAt(to);
        const away = (node.x - this.x) * this.scareDx + (node.z - this.z) * this.scareDz;
        w *= away > 0 ? 2.2 : 0.35;
      }
      total += w;
      return w;
    });
    let pick = this.rng() * total;
    let chosen = adj[0];
    for (let i = 0; i < adj.length; i++) {
      pick -= weights[i];
      if (pick <= 0) { chosen = adj[i]; break; }
    }
    this.setTarget(this.nodeId, chosen.to, this.net.pedEdgeAt(chosen.edge));
    return true;
  }

  // Pássaro encostou: pula pro lado e foge pela calçada. O impulso é
  // projetado no sentido da calçada (nunca empurra pra pista); se já
  // está na zebra, acelera a travessia em vez de pular pro tráfego.
  scare(fromX: number, fromZ: number, t: number) {
    let dx = this.x - fromX, dz = this.z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    this.scareDx = dx; this.scareDz = dz;
    this.scareUntil = t + 0.9;
    if (!this.crossing) {
      // Componente ao longo da aresta atual + um passinho lateral
      // validado contra a superfície (calçada tem 3 m, cabe).
      const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
      const along = dx * fx + dz * fz;
      const sideX = dx - along * fx, sideZ = dz - along * fz;
      for (const scale of [0.42, 0.28, 0.14, 0]) {
        const nx = this.x + sideX * scale;
        const nz = this.z + sideZ * scale;
        if (this.net.isWalkable(nx, nz) && this.net.surfaceAt(nx, nz) !== 'crosswalk') {
          this.x = nx; this.z = nz; break;
        }
      }
    }
  }

  splat(t: number) {
    this.splatUntil = t + 2.2;
  }

  step(dt: number, t: number): 'walk' | 'splat' | 'stuck' {
    if (t < this.splatUntil) return 'splat';
    if (this.targetId < 0) return 'stuck';
    const scared = t < this.scareUntil;
    let remaining = this.speed * (scared ? 3.0 : 1) * (this.crossing ? 1.25 : 1) * dt;
    let guard = 0;
    while (remaining > 0 && guard++ < 4) {
      const dx = this.targetX - this.x, dz = this.targetZ - this.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= remaining) {
        this.x = this.targetX; this.z = this.targetZ;
        remaining -= dist;
        const arrivedFrom = this.nodeId;
        const wasCrossing = this.crossing;
        this.nodeId = this.targetId;
        if (wasCrossing) this.crossings++;
        if (!this.chooseNext(arrivedFrom, t)) return 'stuck';
      } else {
        const nx = this.x + (dx / dist) * remaining;
        const nz = this.z + (dz / dist) * remaining;
        // Trava de segurança: fora da zebra, nunca pisa no asfalto.
        // (O grafo já garante; isto cobre o deslocamento de mão dupla
        // e o pulinho do susto nas esquinas.)
        if (!this.crossing && (!this.net.isWalkable(nx, nz) ||
            this.net.surfaceAt(nx, nz) === 'crosswalk')) {
          const node = this.net.pedNodeAt(this.targetId);
          const mx = this.x + (node.x - this.x) * Math.min(1, remaining / Math.max(0.01, Math.hypot(node.x - this.x, node.z - this.z)));
          const mz = this.z + (node.z - this.z) * Math.min(1, remaining / Math.max(0.01, Math.hypot(node.x - this.x, node.z - this.z)));
          if (this.net.isWalkable(mx, mz) && this.net.surfaceAt(mx, mz) !== 'crosswalk') {
            this.x = mx; this.z = mz;
          }
          else {
            // Volta pro nó de origem e escolhe outro caminho.
            const from = this.net.pedNodeAt(this.nodeId);
            this.x = from.x; this.z = from.z;
            if (!this.chooseNext(-1, t)) return 'stuck';
          }
        } else {
          this.x = nx; this.z = nz;
        }
        this.heading = Math.atan2(dx, dz);
        remaining = 0;
      }
    }
    return 'walk';
  }
}
