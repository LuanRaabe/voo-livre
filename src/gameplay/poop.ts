// Cocô: a alma do jogo. Projétil com gravidade, splash e pontos.
export interface PoopDrop { mesh: any; vx: number; vy: number; vz: number; }
// Modelos do cocô (jogo e menu de debug): gota caindo e splash.
export function createPoopDropMesh(): any {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0xf7f7f2, roughness: 0.6 }));
  mesh.name = 'gota';
  mesh.scale.y = 1.5;
  return mesh;
}
export function createPoopSplashMesh(): any {
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(0.5, 12),
    new THREE.MeshBasicMaterial({ color: 0xf7f7f2, transparent: true, opacity: 0.9, depthWrite: false }));
  mesh.name = 'splash';
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}
export class PoopSystem {
  drops: PoopDrop[] = [];
  splats: { mesh: any; until: number }[] = [];
  group = new THREE.Group();
  cooldown = 0;
  drop(x: number, y: number, z: number, vx: number, vz: number) {
    const mesh = createPoopDropMesh();
    mesh.position.set(x, y - 0.18, z);
    this.group.add(mesh);
    this.drops.push({ mesh, vx: vx * 0.55, vy: -1, vz: vz * 0.55 });
    this.cooldown = 0.9;
  }
  splat(x: number, y: number, z: number, t: number) {
    const mesh = createPoopSplashMesh();
    mesh.position.set(x, y + 0.06, z);
    this.group.add(mesh);
    this.splats.push({ mesh, until: t + 9 });
  }
  update(dt: number, t: number, surfaceAt: (x: number, z: number) => number,
         targets: { x: number; y: number; z: number; r: number; points: number; label: string }[],
         onHit: (points: number, label: string, x: number, y: number, z: number) => void) {
    this.cooldown = Math.max(0, this.cooldown - dt);
    for (const d of [...this.drops]) {
      d.vy -= 22 * dt;
      d.mesh.position.x += d.vx * dt; d.mesh.position.y += d.vy * dt; d.mesh.position.z += d.vz * dt;
      const p = d.mesh.position;
      let done = false;
      for (const tg of targets) {
        if (Math.hypot(p.x - tg.x, p.z - tg.z) < tg.r && Math.abs(p.y - tg.y) < 2.2) {
          onHit(tg.points, tg.label, p.x, tg.y + 1, p.z); done = true; break;
        }
      }
      const surf = surfaceAt(p.x, p.z);
      if (!done && p.y <= surf + 0.15) { this.splat(p.x, surf, p.z, t); done = true; }
      if (done) { this.group.remove(d.mesh); this.drops = this.drops.filter(o => o !== d); }
    }
    for (const s of [...this.splats]) if (t > s.until) { this.group.remove(s.mesh); this.splats = this.splats.filter(o => o !== s); }
  }
}
