// Cachorro NPC procedural (#28): passeia nas calçadas perto do jogador,
// abanando o rabo e troteando suavemente.
import type { Collision } from '../world/collision';

interface DogAgent {
  mesh: any;
  tail: any;
  legs: any[];
  x: number;
  z: number;
  heading: number;
  speed: number;
  turnAt: number;
  phase: number;
}

const DOG_COLORS = [0xc28a52, 0x8b5a2b, 0x3b3532, 0xe8dcc8, 0xb5651d];

function createDogMesh(coatHex: number) {
  const g = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.65 });

  // Corpo
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.72), coatMat);
  body.position.set(0, 0.42, 0);
  body.castShadow = true;
  g.add(body);

  // Cabeça + focinho + orelhas
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.28, 0.30), coatMat);
  head.position.set(0, 0.64, 0.42);
  head.castShadow = true;
  g.add(head);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.18), coatMat);
  snout.position.set(0, 0.59, 0.60);
  g.add(snout);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), darkMat);
  nose.position.set(0, 0.63, 0.69);
  g.add(nose);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.12), darkMat);
    ear.position.set(sx * 0.16, 0.67, 0.39);
    ear.rotation.z = sx * 0.25;
    g.add(ear);
  }

  // Rabo
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.28), coatMat);
  tail.position.set(0, 0.56, -0.42);
  tail.rotation.x = 0.65;
  g.add(tail);

  // 4 pernas
  const legs: any[] = [];
  for (const sx of [-0.12, 0.12]) {
    for (const sz of [-0.24, 0.24]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.09), coatMat);
      leg.position.set(sx, 0.16, sz);
      leg.castShadow = true;
      g.add(leg);
      legs.push(leg);
    }
  }
  return { group: g, tail, legs };
}

export class DogSystem {
  group = new THREE.Group();
  private dogs: DogAgent[] = [];

  constructor(private collision: Collision, private maxDogs = 6) {
    this.group.name = 'dogs-npc';
  }

  clear() {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.dogs = [];
  }

  update(dt: number, t: number, px: number, pz: number) {
    let tries = 0;
    while (this.dogs.length < this.maxDogs && tries++ < 8) {
      const a = Math.random() * Math.PI * 2;
      const r = 24 + Math.random() * 68;
      const x = px + Math.cos(a) * r;
      const z = pz + Math.sin(a) * r;
      const cell = (this.collision as any).cellAt?.(x, z);
      if (cell === 'M' || cell === 'B') continue;
      const hex = DOG_COLORS[Math.floor(Math.random() * DOG_COLORS.length)];
      const built = createDogMesh(hex);
      this.group.add(built.group);
      this.dogs.push({
        mesh: built.group, tail: built.tail, legs: built.legs,
        x, z, heading: Math.random() * Math.PI * 2,
        speed: 1.6 + Math.random() * 0.9,
        turnAt: t + 3 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
      });
    }

    for (const d of [...this.dogs]) {
      if (Math.hypot(d.x - px, d.z - pz) > 130) {
        this.group.remove(d.mesh);
        this.dogs = this.dogs.filter(o => o !== d);
        continue;
      }
      if (t > d.turnAt) {
        d.heading += (Math.random() - 0.5) * 2.2;
        d.turnAt = t + 3 + Math.random() * 6;
      }
      const nx = d.x + Math.sin(d.heading) * d.speed * dt;
      const nz = d.z + Math.cos(d.heading) * d.speed * dt;
      const cell = (this.collision as any).cellAt?.(nx, nz);
      if (cell === 'M' || cell === 'B') {
        d.heading += Math.PI * 0.75;
      } else {
        d.x = nx;
        d.z = nz;
      }
      const gy = this.collision.terrainAt(d.x, d.z);
      d.mesh.position.set(d.x, gy, d.z);
      d.mesh.rotation.y = d.heading;
      d.tail.rotation.z = Math.sin(t * 11 + d.phase) * 0.45;
      const swing = Math.sin(t * 9 + d.phase) * 0.35;
      d.legs[0].rotation.x = swing;
      d.legs[3].rotation.x = swing;
      d.legs[1].rotation.x = -swing;
      d.legs[2].rotation.x = -swing;
    }
  }
}
