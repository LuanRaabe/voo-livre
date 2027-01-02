// Props urbanos, vegetação e praia procedurais (Fase 5).
// Substituem 15 GLBs (arvore, palmeira, barraca, guarda-sol, poste, banco + LODs,
// pier, arbusto e lixeira) usando InstancedMesh com geometrias e materiais em cache.

export interface PropPlace {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry?: number;
  variant?: number;
}

interface LayerSpec {
  key: string;
  makeGeo: () => any;
  color: number;
  palette?: number[];
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
}

const geoCache = new Map<string, any>();
const matCache = new Map<string, any>();

function getGeo(key: string, make: () => any): any {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

function getMat(spec: LayerSpec): any {
  const mk = `${spec.color}:${spec.roughness ?? 0.85}:${spec.metalness ?? 0}:${spec.emissive ?? 0}:${spec.emissiveIntensity ?? 0}`;
  let m = matCache.get(mk);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: spec.palette ? 0xffffff : spec.color,
      roughness: spec.roughness ?? 0.85,
      metalness: spec.metalness ?? 0,
      emissive: spec.emissive ?? 0,
      emissiveIntensity: spec.emissiveIntensity ?? 0,
    });
    m.userData.shared = true;
    matCache.set(mk, m);
  }
  return m;
}

function boxGeo(w: number, h: number, d: number, x = 0, y = 0, z = 0): any {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y + h / 2, z);
  return g;
}

function cylGeo(rt: number, rb: number, h: number, seg: number, x = 0, y = 0, z = 0): any {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

function coneGeo(r: number, h: number, seg: number, x = 0, y = 0, z = 0): any {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

function crownGeo(r: number, detail: number, y: number): any {
  const g = new THREE.DodecahedronGeometry(r, detail);
  g.translate(0, y, 0);
  return g;
}

const UMBRELLA_PALETTE = [0xef4444, 0x3b82f6, 0xf59e0b, 0x10b981, 0xec4899, 0x0ea5e9];
const LEAF_PALETTE = [0x2f855a, 0x3f8f4e, 0x4ca146, 0x57a652];
const TENT_PALETTE = [0x0ea5e9, 0xea580c, 0x16a34a, 0xdc2626, 0x2563eb];

function specsForProp(name: string, nodeName: string): LayerSpec[] | null {
  switch (name) {
    case 'arvore':
      return [
        { key: 'arvore-trunk', makeGeo: () => cylGeo(0.24, 0.36, 3.2, 8), color: 0x6b4423, roughness: 0.9 },
        { key: 'arvore-crown', makeGeo: () => crownGeo(2.35, 1, 4.4), color: 0xffffff, palette: LEAF_PALETTE, roughness: 0.88 },
      ];
    case 'arvore-lod':
      return [
        { key: 'arvore-lod-trunk', makeGeo: () => cylGeo(0.24, 0.34, 3.1, 5), color: 0x6b4423, roughness: 0.92 },
        { key: 'arvore-lod-crown', makeGeo: () => crownGeo(2.25, 0, 4.4), color: 0xffffff, palette: LEAF_PALETTE, roughness: 0.92 },
      ];
    case 'palmeira':
      return [
        { key: 'palmeira-trunk', makeGeo: () => cylGeo(0.18, 0.34, 7.2, 8), color: 0x8b6b4a, roughness: 0.9 },
        { key: 'palmeira-coconuts', makeGeo: () => crownGeo(0.45, 0, 6.95), color: 0x5c3d1e, roughness: 0.85 },
        ...[0, 1, 2, 3, 4, 5].map(i => ({
          key: `palmeira-frond-${i}`,
          makeGeo: () => {
            const g = new THREE.BoxGeometry(0.62, 0.12, 3.1);
            g.translate(0, 0, 1.5);
            g.rotateX(0.32);
            g.rotateY((i / 6) * Math.PI * 2);
            g.translate(0, 7.22, 0);
            return g;
          },
          color: i % 2 === 0 ? 0x2f8f46 : 0x3ea353,
          roughness: 0.82,
        })),
      ];
    case 'palmeira-lod':
      return [
        { key: 'palmeira-lod-trunk', makeGeo: () => cylGeo(0.18, 0.3, 7.1, 5), color: 0x8b6b4a, roughness: 0.92 },
        { key: 'palmeira-lod-top', makeGeo: () => coneGeo(2.55, 1.25, 5, 0, 6.7), color: 0x3b8c47, roughness: 0.9 },
      ];
    case 'guarda-sol':
      return [
        { key: 'gs-pole', makeGeo: () => cylGeo(0.06, 0.06, 2.35, 6), color: 0xe2e8f0, roughness: 0.4, metalness: 0.4 },
        { key: 'gs-top', makeGeo: () => coneGeo(1.75, 0.72, 8, 0, 1.98), color: 0xffffff, palette: UMBRELLA_PALETTE, roughness: 0.78 },
      ];
    case 'guarda-sol-lod':
      return [
        { key: 'gs-lod-pole', makeGeo: () => cylGeo(0.06, 0.06, 2.25, 4), color: 0xe2e8f0, roughness: 0.5 },
        { key: 'gs-lod-top', makeGeo: () => coneGeo(1.65, 0.68, 5, 0, 1.96), color: 0xffffff, palette: UMBRELLA_PALETTE, roughness: 0.85 },
      ];
    case 'barraca':
      return [
        { key: 'barraca-plinth', makeGeo: () => boxGeo(3.9, 0.18, 2.75, 0, 0, 0), color: 0x9c6644, roughness: 0.9 },
        { key: 'barraca-base', makeGeo: () => boxGeo(3.55, 0.92, 2.25, 0, 0.18, -0.05), color: 0xf5efe2, roughness: 0.86 },
        { key: 'barraca-counter', makeGeo: () => boxGeo(3.75, 0.14, 0.95, 0, 1.10, 0.78), color: 0x8b5a2b, roughness: 0.78 },
        { key: 'barraca-roof', makeGeo: () => {
          const g = new THREE.BoxGeometry(4.2, 0.28, 3.25);
          g.rotateX(0.14);
          g.translate(0, 2.62, 0.1);
          return g;
        }, color: 0xffffff, palette: TENT_PALETTE, roughness: 0.76 },
        { key: 'barraca-skirt', makeGeo: () => boxGeo(4.2, 0.34, 0.12, 0, 2.18, 1.66), color: 0xffffff, palette: TENT_PALETTE, roughness: 0.8 },
        { key: 'barraca-postFL', makeGeo: () => cylGeo(0.07, 0.07, 2.42, 6, -1.72, 0.18, 1.05), color: 0x6b4423, roughness: 0.88 },
        { key: 'barraca-postFR', makeGeo: () => cylGeo(0.07, 0.07, 2.42, 6, 1.72, 0.18, 1.05), color: 0x6b4423, roughness: 0.88 },
        { key: 'barraca-postBL', makeGeo: () => cylGeo(0.07, 0.07, 2.62, 6, -1.72, 0.18, -1.05), color: 0x6b4423, roughness: 0.88 },
        { key: 'barraca-postBR', makeGeo: () => cylGeo(0.07, 0.07, 2.62, 6, 1.72, 0.18, -1.05), color: 0x6b4423, roughness: 0.88 },
      ];
    case 'barraca-lod':
      return [
        { key: 'barraca-lod-base', makeGeo: () => boxGeo(3.6, 1.15, 2.4, 0, 0, 0), color: 0xf1ece1, roughness: 0.9 },
        { key: 'barraca-lod-roof', makeGeo: () => boxGeo(4.0, 0.55, 2.95, 0, 2.3, 0), color: 0xffffff, palette: TENT_PALETTE, roughness: 0.85 },
      ];
    case 'poste':
      return [
        { key: 'poste-pole', makeGeo: () => cylGeo(0.08, 0.12, 6.2, 6), color: 0x334155, roughness: 0.45, metalness: 0.5 },
        { key: 'poste-arm', makeGeo: () => boxGeo(1.15, 0.1, 0.1, 0.52, 6.05, 0), color: 0x334155, roughness: 0.45, metalness: 0.5 },
        { key: 'poste-lamp', makeGeo: () => boxGeo(0.5, 0.18, 0.34, 1.05, 5.9, 0), color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.85, roughness: 0.25 },
      ];
    case 'poste-lod':
      return [
        { key: 'poste-lod-pole', makeGeo: () => cylGeo(0.09, 0.12, 6.1, 4), color: 0x334155, roughness: 0.55 },
        { key: 'poste-lod-lamp', makeGeo: () => boxGeo(0.45, 0.22, 0.3, 0.9, 5.9, 0), color: 0xfef08a, emissive: 0xfde047, emissiveIntensity: 0.75, roughness: 0.35 },
      ];
    case 'banco':
      return [
        { key: 'banco-seat', makeGeo: () => boxGeo(1.85, 0.1, 0.55, 0, 0.46, 0), color: 0x8b5a2b, roughness: 0.82 },
        { key: 'banco-back', makeGeo: () => boxGeo(1.85, 0.42, 0.08, 0, 0.58, -0.24), color: 0x8b5a2b, roughness: 0.82 },
        { key: 'banco-legL', makeGeo: () => boxGeo(0.1, 0.48, 0.5, -0.78, 0, 0), color: 0x334155, roughness: 0.5, metalness: 0.4 },
        { key: 'banco-legR', makeGeo: () => boxGeo(0.1, 0.48, 0.5, 0.78, 0, 0), color: 0x334155, roughness: 0.5, metalness: 0.4 },
      ];
    case 'banco-lod':
      return [
        { key: 'banco-lod-seat', makeGeo: () => boxGeo(1.85, 0.52, 0.56, 0, 0, 0), color: 0x8b5a2b, roughness: 0.88 },
      ];
    case 'lixeira':
      return [
        { key: 'lixeira-body', makeGeo: () => cylGeo(0.28, 0.24, 0.82, 8), color: 0x475569, roughness: 0.55, metalness: 0.35 },
        { key: 'lixeira-lid', makeGeo: () => cylGeo(0.3, 0.3, 0.1, 8, 0, 0.82, 0), color: 0x16a34a, roughness: 0.55 },
      ];
    case 'arbusto':
      return [
        { key: 'arbusto-main', makeGeo: () => crownGeo(0.85, 0, 0.55), color: 0xffffff, palette: LEAF_PALETTE, roughness: 0.9 },
      ];
    case 'pier':
      if (nodeName === 'guarda-corpo') {
        return [
          { key: 'pier-rail-top', makeGeo: () => boxGeo(0.12, 0.12, 4.0, 1.92, 2.08, 0), color: 0x6b4423, roughness: 0.86 },
          { key: 'pier-rail-mid', makeGeo: () => boxGeo(0.08, 0.08, 4.0, 1.92, 1.66, 0), color: 0x7c4d2b, roughness: 0.86 },
          { key: 'pier-post-a', makeGeo: () => boxGeo(0.14, 1.0, 0.14, 1.92, 1.2, -1.8), color: 0x5c3a1a, roughness: 0.88 },
          { key: 'pier-post-b', makeGeo: () => boxGeo(0.14, 1.0, 0.14, 1.92, 1.2, 1.8), color: 0x5c3a1a, roughness: 0.88 },
        ];
      }
      return [
        { key: 'pier-deck', makeGeo: () => boxGeo(4.0, 0.24, 4.0, 0, 0.96, 0), color: 0x8b5a2b, roughness: 0.86 },
        { key: 'pier-pile-a', makeGeo: () => cylGeo(0.18, 0.18, 2.2, 6, -1.65, -1.2, -1.65), color: 0x4a2f17, roughness: 0.92 },
        { key: 'pier-pile-b', makeGeo: () => cylGeo(0.18, 0.18, 2.2, 6, 1.65, -1.2, 1.65), color: 0x4a2f17, roughness: 0.92 },
      ];
    default:
      return null;
  }
}

/**
 * Se `name` for um prop procedural, adiciona suas camadas InstancedMesh ao `group`
 * e retorna `true`. Caso contrário, retorna `false` para cair no fluxo GLB restante.
 */
export function tryAddProceduralPropInstances(
  group: any,
  name: string,
  places: PropPlace[],
  shadow: boolean,
  receiveShadow: boolean,
  nodeName = '',
  label = '',
): boolean {
  const specs = specsForProp(name, nodeName);
  if (!specs) return false;
  if (!places.length) return true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (const spec of specs) {
    const geo = getGeo(spec.key, spec.makeGeo);
    const mat = getMat(spec);
    const mesh = new THREE.InstancedMesh(geo, mat, places.length);
    mesh.name = label ? `${label}:${spec.key}` : spec.key;
    mesh.castShadow = shadow;
    mesh.receiveShadow = receiveShadow;
    for (let i = 0; i < places.length; i++) {
      const p = places[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.ry || 0, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (spec.palette) {
        const idx = Math.abs(p.variant ?? i) % spec.palette.length;
        color.setHex(spec.palette[idx]);
        mesh.setColorAt(i, color);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return true;
}
