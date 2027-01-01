// Ninho aconchegante (#23): colocado próximo ao spawn inicial.
// Voltar e pousar perto do ninho recupera a energia toda (100%) e alivia a fome.
import type { Collision } from './collision';

export class NestSite {
  group = new THREE.Group();
  x = 0;
  y = 0;
  z = 0;
  private cooldownAt = 0;

  constructor(private collision: Collision, spawnX: number, spawnZ: number) {
    this.group.name = 'home-nest';
    this.x = spawnX + 12;
    this.z = spawnZ + 8;
    this.y = this.collision.terrainAt(this.x, this.z);

    const twigMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.95 });
    const eggMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.35 });

    // Anel de gravetos formando o ninho
    const base = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.28, 7, 16), twigMat);
    base.rotation.x = Math.PI / 2;
    base.position.y = 0.24;
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.9, 0.16, 12), twigMat);
    floor.position.y = 0.10;
    this.group.add(floor);

    // 2 ovinhos aconchegados
    for (const [ex, ez] of [[-0.28, 0.12], [0.24, -0.14]]) {
      const egg = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), eggMat);
      egg.scale.set(0.85, 1.18, 0.85);
      egg.position.set(ex, 0.38, ez);
      egg.castShadow = true;
      this.group.add(egg);
    }

    this.group.position.set(this.x, this.y, this.z);
  }

  // Retorna true quando o jogador descansa perto do ninho (com cooldown de 20 s).
  checkRest(t: number, px: number, py: number, pz: number): boolean {
    if (t < this.cooldownAt) return false;
    if (Math.hypot(px - this.x, pz - this.z) < 3.4 && Math.abs(py - this.y) < 3.5) {
      this.cooldownAt = t + 20;
      return true;
    }
    return false;
  }
}
