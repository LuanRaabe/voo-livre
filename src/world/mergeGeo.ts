// Funde várias geometrias coloridas numa só (vertex colors): pássaro,
// carro e pedestre viram 1-8 draw calls em vez de uma dúzia de meshes.
export interface Part {
  geo: any; color: number;
  p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number];
}
export function mergeParts(parts: Part[]): any {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  for (const part of parts) {
    let g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    e.set(...(part.r || [0, 0, 0])); q.setFromEuler(e);
    v.set(...(part.p || [0, 0, 0])); sc.set(...(part.s || [1, 1, 1]));
    m.compose(v, q, sc);
    g = g.clone().applyMatrix4(m);
    const pa = g.attributes.position, na = g.attributes.normal;
    c.setHex(part.color);
    for (let i = 0; i < pa.count; i++) {
      pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      nor.push(na.getX(i), na.getY(i), na.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
export const vertexMat = (opts: any = {}) => {
  const { roughness, metalness, ...rest } = opts;
  return new THREE.MeshLambertMaterial({ vertexColors: true, ...rest });
};
