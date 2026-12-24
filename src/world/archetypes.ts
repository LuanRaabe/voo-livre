// Geometrias compartilhadas: prédio, árvore, poste, barraca...
// Instanciadas por chunk — centenas de objetos, poucas chamadas de desenho.
export class Archetypes {
  box: any; trunk: any; canopy: any; pole: any; tank: any;
  lampHead: any; bench: any; stallRoof: any;
  constructor() {
    this.box = new THREE.BoxGeometry(1, 1, 1); this.box.translate(0, 0.5, 0);
    this.trunk = new THREE.CylinderGeometry(0.13, 0.24, 1, 6); this.trunk.translate(0, 0.5, 0);
    this.canopy = new THREE.IcosahedronGeometry(1, 0);
    this.pole = new THREE.CylinderGeometry(0.06, 0.09, 1, 6); this.pole.translate(0, 0.5, 0);
    const tankBody = new THREE.CylinderGeometry(0.5, 0.5, 0.88, 10); tankBody.translate(0, 0.44, 0);
    const tankLid = new THREE.ConeGeometry(0.54, 0.22, 10); tankLid.translate(0, 0.99, 0);
    this.tank = mergeBoxes([tankBody, tankLid]);
    this.lampHead = new THREE.SphereGeometry(0.32, 8, 6);
    // Banco: assento em réguas, encosto vazado, braços e pernas —
    // detalhe modelado fundido numa geometria só (1 draw call).
    const benchParts: any[] = [];
    for (const dz of [-0.18, 0, 0.18]) {
      const slat = new THREE.BoxGeometry(1.9, 0.09, 0.14); slat.translate(0, 0.48, dz);
      benchParts.push(slat);
    }
    for (const dy of [0.72, 0.94]) {
      const slat = new THREE.BoxGeometry(1.9, 0.14, 0.08); slat.translate(0, dy, -0.27);
      benchParts.push(slat);
    }
    for (const sx of [-0.82, 0.82]) {
      const leg = new THREE.BoxGeometry(0.12, 0.48, 0.52); leg.translate(sx, 0.24, 0);
      const post = new THREE.BoxGeometry(0.1, 0.62, 0.1); post.translate(sx, 0.72, -0.26);
      const arm = new THREE.BoxGeometry(0.1, 0.07, 0.55); arm.translate(sx, 0.68, 0.02);
      benchParts.push(leg, post, arm);
    }
    this.bench = mergeBoxes(benchParts);
    // Toldo de loja dos prédios (a barraca virou modelo gerado).
    this.stallRoof = new THREE.ConeGeometry(0.78, 0.42, 4);
    this.stallRoof.rotateY(Math.PI / 4);
    for (const g of [this.box, this.trunk, this.canopy, this.pole,
      this.tank, this.lampHead, this.bench, this.stallRoof])
      g.userData.shared = true;
  }
}
function mergeBoxes(geos: any[]): any {
  const pos: number[] = [], nor: number[] = [];
  for (const geo of geos) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pa = g.attributes.position, na = g.attributes.normal;
    for (let i = 0; i < pa.count; i++) {
      pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      nor.push(na.getX(i), na.getY(i), na.getZ(i));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
