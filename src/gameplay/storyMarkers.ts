// Build 59: marcadores dos lugares reservados do Modo História
// (ninho, parceiro, missões). Nesta etapa é só fundação: anel no
// chão + pilar de luz translúcido pra achar o lugar voando, e um
// aviso quando chega perto. Nenhuma mecânica ainda — missões,
// ninho e parceiro entram nas próximas etapas sobre estes pontos.
import type { CityManifest, PoiData } from '../world/cityTypes';
import { isStoryReservedKind } from '../core/modes';

export interface StoryMarker {
  kind: string;
  name: string;
  x: number;
  z: number;
}

// Pontos reservados de um manifest (POIs historia-*), na ordem do
// manifest. Cidade do Modo Livre não tem nenhum.
export function storyMarkers(manifest: CityManifest): StoryMarker[] {
  return manifest.pois
    .filter((poi: PoiData) => isStoryReservedKind(poi.kind))
    .map(poi => ({ kind: poi.kind, name: poi.name, x: poi.x, z: poi.z }));
}

// Marcador mais perto dentro do raio (metros, no plano), ou null.
export function nearestStoryMarker(
  markers: StoryMarker[], x: number, z: number, radius: number,
): StoryMarker | null {
  let best: StoryMarker | null = null;
  let bestD = radius;
  for (const m of markers) {
    const d = Math.hypot(m.x - x, m.z - z);
    if (d <= bestD) { best = m; bestD = d; }
  }
  return best;
}

const MARKER_COLORS: Record<string, number> = {
  'historia-ninho': 0x7bc950,    // verde do parque
  'historia-parceiro': 0xff8fab, // rosa
  'historia-missao': 0xffd23f,   // amarelo do quadro
};

export class StoryMarkers {
  group: any = null;
  markers: StoryMarker[] = [];
  private pillars: any[] = [];

  constructor(private scene: any) {}

  // Monta os marcadores do manifest (história) ou limpa (livre).
  // surfaceY resolve a altura do chão em cada ponto (parque = 0,
  // píer/areia idem; o anel flutua um pouco acima pra não z-fight).
  setManifest(manifest: CityManifest, surfaceY: (x: number, z: number) => number): void {
    this.clear();
    this.markers = storyMarkers(manifest);
    if (!this.markers.length) return;
    this.group = new THREE.Group();
    this.group.name = 'lugares-reservados-historia';
    for (const m of this.markers) {
      const color = MARKER_COLORS[m.kind] ?? 0xffd23f;
      const y = surfaceY(m.x, m.z);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(5.2, 6.4, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(m.x, y + 0.25, m.z);
      ring.name = 'marcador-' + m.kind;
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 2.6, 46, 18, 1, true),
        new THREE.MeshBasicMaterial({
          color, transparent: true, opacity: 0.16, side: THREE.DoubleSide,
          depthWrite: false, fog: true,
        }));
      pillar.position.set(m.x, y + 23, m.z);
      pillar.name = 'pilar-' + m.kind;
      this.group.add(ring, pillar);
      this.pillars.push(pillar);
    }
    this.scene.add(this.group);
  }

  // Build 67: marcador único do objetivo atual da história
  // (anel + pilar dourados), em vez de todos os lugares reservados.
  setTarget(point: { x: number; z: number } | null,
            surfaceY: (x: number, z: number) => number): void {
    this.clear();
    if (!point) return;
    this.markers = [{ kind: 'historia-missao', name: 'Objetivo', x: point.x, z: point.z }];
    this.group = new THREE.Group();
    this.group.name = 'objetivo-historia';
    const y = surfaceY(point.x, point.z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(5.2, 6.4, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(point.x, y + 0.25, point.z);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 2.6, 46, 18, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, fog: true }));
    pillar.position.set(point.x, y + 23, point.z);
    this.group.add(ring, pillar);
    this.pillars.push(pillar);
    this.scene.add(this.group);
  }

  // Pulso leve do pilar pra ler como "lugar especial" de longe.
  update(time: number): void {
    const s = 1 + Math.sin(time * 2.2) * 0.08;
    for (const p of this.pillars) p.scale.set(s, 1, s);
  }

  clear(): void {
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o: any) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      this.group = null;
    }
    this.pillars = [];
    this.markers = [];
  }
}
