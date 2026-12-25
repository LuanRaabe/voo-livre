// Efeitos visuais do pássaro: sombra falsa (blob), nuvem de penas do
// susto, "Zzz" do sono e anéis/esteira do nado. Pools próprios adicionados à cena.

export class BirdEffects {
  private blob: any;
  private feathers: any[] = [];
  private zzzPool: any[] = [];
  private ripplePool: any[] = [];

  constructor(scene: any) {
    // Sombra falsa (blob) embaixo do jogador
    const blobTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
      grad.addColorStop(0, 'rgba(10,30,45,.85)'); grad.addColorStop(0.6, 'rgba(10,30,45,.4)');
      grad.addColorStop(1, 'rgba(10,30,45,0)');
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7),
      new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity: 0.32, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.visible = false; scene.add(this.blob);

    // Nuvenzinha de penas do susto: pool pequeno de lâminas que voam,
    // giram e somem (~0,8 s). Só visual, custo desprezível.
    const featherGeo = new THREE.PlaneGeometry(0.16, 0.08);
    this.feathers = Array.from({ length: 14 }, () => {
      const mesh = new THREE.Mesh(featherGeo, new THREE.MeshBasicMaterial({
        color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0,
      }));
      mesh.visible = false; scene.add(mesh);
      return { mesh, vx: 0, vy: 0, vz: 0, life: 0, spin: 0 };
    });

    // "Zzz" do sono: sprites de letra subindo e desvanecendo.
    const zzzTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.font = '900 92px "Trebuchet MS", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 10; g.strokeStyle = 'rgba(23,48,66,.85)';
      g.strokeText('Z', 64, 68);
      g.fillStyle = '#ffffff'; g.fillText('Z', 64, 68);
      return new THREE.CanvasTexture(c);
    })();
    this.zzzPool = Array.from({ length: 6 }, () => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: zzzTex, transparent: true, opacity: 0, depthWrite: false,
      }));
      sp.visible = false; scene.add(sp);
      return { sp, life: 0, seed: Math.random() * 6 };
    });

    // Marolinhas/esteira do nado: anéis expandindo atrás da gaivota.
    this.ripplePool = Array.from({ length: 10 }, () => {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.52, 26),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
      mesh.rotation.x = -Math.PI / 2; mesh.visible = false; scene.add(mesh);
      return { mesh, life: 0 };
    });
  }

  resetFeathers(): void {
    this.feathers.forEach(f => { f.life = 0; f.mesh.visible = false; });
  }

  setBlobVisible(visible: boolean): void {
    this.blob.visible = visible;
  }

  updateBlob(x: number, z: number, surf: number, playerY: number): void {
    this.blob.position.set(x, surf + 0.09, z);
    const hAbove = Math.max(0, playerY - surf);
    (this.blob.material as any).opacity = Math.max(0.04, 0.34 - hAbove * 0.005);
    const bs = 1 + hAbove * 0.028; this.blob.scale.set(bs, bs, 1);
  }

  spawnFeathers(x: number, y: number, z: number, heading: number, color: number) {
    for (const f of this.feathers) {
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 2.6;
      f.mesh.position.set(x, y + (Math.random() - 0.5) * 0.5, z);
      f.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      f.mesh.material.color.set(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.16);
      f.mesh.material.opacity = 0.95;
      f.mesh.visible = true;
      // Espalha pra trás/lados, contra o rumo do susto.
      f.vx = Math.cos(a) * r - Math.sin(heading) * 2.2;
      f.vz = Math.sin(a) * r - Math.cos(heading) * 2.2;
      f.vy = 0.8 + Math.random() * 1.8;
      f.life = 0.65 + Math.random() * 0.35;
      f.spin = (Math.random() - 0.5) * 14;
    }
  }

  updateFeathers(dt: number) {
    for (const f of this.feathers) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) { f.mesh.visible = false; continue; }
      f.vy -= 3.2 * dt; // pena cai devagar, flutuando
      f.vx *= Math.exp(-2.4 * dt); f.vz *= Math.exp(-2.4 * dt);
      f.mesh.position.x += f.vx * dt;
      f.mesh.position.y += f.vy * dt;
      f.mesh.position.z += f.vz * dt;
      f.mesh.rotation.x += f.spin * dt;
      f.mesh.rotation.z += f.spin * 0.7 * dt;
      f.mesh.material.opacity = Math.min(0.95, f.life * 2.2);
    }
  }

  spawnZzz(x: number, y: number, z: number) {
    const item = this.zzzPool.find(i => i.life <= 0) || this.zzzPool[0];
    item.life = 2.6;
    item.sp.position.set(x + 0.25, y + 0.55, z);
    item.sp.visible = true;
  }

  updateZzz(dt: number, t: number) {
    for (const i of this.zzzPool) {
      if (i.life <= 0) continue;
      i.life -= dt;
      if (i.life <= 0) { i.sp.visible = false; continue; }
      const p = 1 - i.life / 2.6;
      i.sp.position.y += dt * 0.42;
      i.sp.position.x += Math.sin(t * 2 + i.seed) * dt * 0.12;
      const sc = 0.32 + p * 0.5;
      i.sp.scale.set(sc, sc, 1);
      i.sp.material.opacity = Math.sin(Math.PI * Math.min(1, p * 1.15)) * 0.95;
      i.sp.material.rotation = Math.sin(t * 1.6 + i.seed) * 0.18;
    }
  }

  spawnRipple(x: number, z: number, big = false) {
    const item = this.ripplePool.find(i => i.life <= 0) || this.ripplePool[0];
    item.life = big ? 1.8 : 1.25;
    item.mesh.position.set(x, -0.3, z);
    item.mesh.scale.setScalar(big ? 1.5 : 0.8);
    item.mesh.visible = true;
  }

  updateRipples(dt: number) {
    for (const i of this.ripplePool) {
      if (i.life <= 0) continue;
      i.life -= dt;
      if (i.life <= 0) { i.mesh.visible = false; continue; }
      const p = 1 - i.life / 1.8;
      i.mesh.scale.addScalar(dt * 1.15);
      i.mesh.material.opacity = 0.5 * (1 - p);
    }
  }
}
