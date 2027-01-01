// Corrida aérea com 5 anéis de checkpoint e 3 NPCs competidores voando na rota.
import type { Collision } from '../world/collision';

interface RaceRing {
  x: number;
  y: number;
  z: number;
  mesh: any;
}

interface RaceNpc {
  mesh: any;
  wingL: any;
  wingR: any;
  x: number;
  y: number;
  z: number;
  speed: number;
  ringIdx: number;
  finished: boolean;
  phase: number;
}

const NPC_COLORS = [0xef4444, 0x14b8a6, 0xa855f7];

function createRacerMesh(hex: number) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.45 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.35, 8), bodyMat);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  const wingGeo = new THREE.BoxGeometry(1.45, 0.08, 0.55);
  const wingL = new THREE.Mesh(wingGeo, bodyMat);
  wingL.position.set(-0.68, 0.08, 0);
  g.add(wingL);
  const wingR = new THREE.Mesh(wingGeo, bodyMat);
  wingR.position.set(0.68, 0.08, 0);
  g.add(wingR);
  return { group: g, wingL, wingR };
}

export class AirRaceSystem {
  group = new THREE.Group();
  active = false;
  playerRingIdx = 0;
  private rings: RaceRing[] = [];
  private npcs: RaceNpc[] = [];
  private startPos = { x: 0, y: 20, z: 0 };

  constructor(private collision: Collision) {
    this.group.name = 'air-race';
  }

  start(px: number, py: number, pz: number, heading: number) {
    this.stop();
    this.active = true;
    this.playerRingIdx = 0;
    this.startPos = { x: px, y: Math.max(py, this.collision.terrainAt(px, pz) + 14), z: pz };

    // Gera 5 anéis em circuito à frente do jogador
    const radius = 58;
    const cx = px + Math.sin(heading) * radius;
    const cz = pz + Math.cos(heading) * radius;
    const baseA = Math.atan2(px - cx, pz - cz);

    for (let i = 0; i < 5; i++) {
      const ang = baseA + (i + 1) * (Math.PI * 2 / 5);
      const rx = cx + Math.sin(ang) * radius;
      const rz = cz + Math.cos(ang) * radius;
      const ry = this.collision.terrainAt(rx, rz) + 18 + Math.sin(i * 1.4) * 6;
      const ringMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0x22d3ee : 0x94a3b8,
        transparent: true,
        opacity: i === 0 ? 0.92 : 0.42,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.42, 8, 28), ringMat);
      mesh.position.set(rx, ry, rz);
      mesh.rotation.y = ang;
      this.group.add(mesh);
      this.rings.push({ x: rx, y: ry, z: rz, mesh });
    }

    // Spawna 3 NPCs competidores ao lado do jogador
    for (let i = 0; i < 3; i++) {
      const built = createRacerMesh(NPC_COLORS[i]);
      const ox = (i - 1) * 3.8;
      built.group.position.set(px + ox, this.startPos.y + 1, pz);
      this.group.add(built.group);
      this.npcs.push({
        mesh: built.group, wingL: built.wingL, wingR: built.wingR,
        x: px + ox, y: this.startPos.y + 1, z: pz,
        speed: 14.0 + i * 1.4,
        ringIdx: 0, finished: false, phase: i * 1.7,
      });
    }
  }

  stop() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.rings = [];
    this.npcs = [];
    this.active = false;
    this.playerRingIdx = 0;
  }

  // Retorna posição (1..4) do jogador na corrida atual
  placement(): number {
    let ahead = 0;
    for (const n of this.npcs) {
      if (n.finished || n.ringIdx > this.playerRingIdx) ahead++;
    }
    return 1 + ahead;
  }

  update(dt: number, t: number, px: number, py: number, pz: number): { event: 'ring' | 'finish'; place?: number } | null {
    if (!this.active) return null;

    // Atualiza anéis
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const isCur = i === this.playerRingIdx;
      const done = i < this.playerRingIdx;
      r.mesh.visible = !done;
      if (isCur) {
        r.mesh.material.color.setHex(0x22d3ee);
        r.mesh.material.opacity = 0.92;
        const s = 1 + Math.sin(t * 5) * 0.06;
        r.mesh.scale.set(s, s, s);
      } else if (!done) {
        r.mesh.material.color.setHex(0x94a3b8);
        r.mesh.material.opacity = 0.36;
        r.mesh.scale.set(1, 1, 1);
      }
    }

    // Move os 3 NPCs competidores ao longo dos mesmos anéis
    for (const n of this.npcs) {
      if (n.finished) continue;
      const target = this.rings[n.ringIdx];
      const dx = target.x - n.x, dy = target.y - n.y, dz = target.z - n.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 4.5) {
        n.ringIdx++;
        if (n.ringIdx >= this.rings.length) n.finished = true;
      } else {
        const step = Math.min(d, n.speed * dt);
        n.x += (dx / d) * step;
        n.y += (dy / d) * step;
        n.z += (dz / d) * step;
        n.mesh.rotation.y = Math.atan2(dx, dz);
      }
      n.mesh.position.set(n.x, n.y, n.z);
      const flap = Math.sin(t * 11 + n.phase) * 0.55;
      n.wingL.rotation.z = flap;
      n.wingR.rotation.z = -flap;
    }

    // Checa passagem do jogador pelo anel atual
    const cur = this.rings[this.playerRingIdx];
    if (cur && Math.hypot(px - cur.x, py - cur.y, pz - cur.z) < 8.5) {
      this.playerRingIdx++;
      if (this.playerRingIdx >= this.rings.length) {
        const place = this.placement();
        this.stop();
        return { event: 'finish', place };
      }
      return { event: 'ring' };
    }
    return null;
  }
}
