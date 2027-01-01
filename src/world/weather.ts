// Clima leve (#42): chuva em partículas (1 draw call) e arco-íris no horizonte.
export type WeatherMode = 'limpo' | 'chuva' | 'arco-iris';

export class WeatherSystem {
  group = new THREE.Group();
  private rainMesh: any;
  private rainPositions: Float32Array;
  private rainbow: any;
  private count = 240;

  constructor() {
    this.group.name = 'weather-system';

    // Chuva leve: linhas finas semitransparentes
    this.rainPositions = new Float32Array(this.count * 2 * 3);
    for (let i = 0; i < this.count; i++) {
      const rx = (Math.random() - 0.5) * 70;
      const ry = Math.random() * 42;
      const rz = (Math.random() - 0.5) * 70;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx;
      this.rainPositions[idx + 4] = ry - 2.2;
      this.rainPositions[idx + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0xcbe8ff, transparent: true, opacity: 0.45 });
    this.rainMesh = new THREE.LineSegments(geo, mat);
    this.rainMesh.visible = false;
    this.rainMesh.frustumCulled = false;
    this.group.add(this.rainMesh);

    // Arco-íris translúcido
    const rb = new THREE.Group();
    const colors = [0xef4444, 0xf97316, 0xeab308, 0x22c55e, 0x3b82f6, 0x8b5cf6];
    colors.forEach((hex, idx) => {
      const r = 140 - idx * 4.2;
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(r, 1.9, 6, 48, Math.PI),
        new THREE.MeshBasicMaterial({
          color: hex, transparent: true, opacity: 0.28, depthWrite: false,
        }),
      );
      rb.add(arc);
    });
    rb.position.set(0, -10, -240);
    rb.visible = false;
    this.rainbow = rb;
    this.group.add(rb);
  }

  update(dt: number, px: number, py: number, pz: number, mode: WeatherMode) {
    const raining = mode === 'chuva';
    this.rainMesh.visible = raining;
    if (raining) {
      this.rainMesh.position.set(px, Math.max(0, py - 12), pz);
      const arr = this.rainPositions;
      const drop = 36 * dt;
      for (let i = 0; i < this.count; i++) {
        const idx = i * 6;
        arr[idx + 1] -= drop;
        arr[idx + 4] -= drop;
        if (arr[idx + 1] < -10) {
          const ry = 32 + Math.random() * 14;
          arr[idx + 1] = ry;
          arr[idx + 4] = ry - 2.2;
        }
      }
      this.rainMesh.geometry.attributes.position.needsUpdate = true;
    }

    const showRb = mode === 'arco-iris';
    this.rainbow.visible = showRb;
    if (showRb) {
      this.rainbow.position.set(px, -8, pz - 240);
    }
  }
}
