// Morcego procedural do voo-livre (flatShading, corpo esguio e aerodinâmico,
// voo na horizontal, asas articuladas com ombro + cotovelo e orelhas pontudas).
import type { Species } from './species';
import type { BirdPose } from './animation';
import type { BirdModel, BirdModelOptions } from './birdModel';

export function createBatModel(sp: Species, opts: BirdModelOptions = {}): BirdModel {
  const shadow = opts.shadow !== false;
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const matFur = new THREE.MeshStandardMaterial({ color: 0x352e42, flatShading: true, roughness: 0.9 });
  const matChest = new THREE.MeshStandardMaterial({ color: 0x5c506c, flatShading: true, roughness: 0.92 });
  const matWingBone = new THREE.MeshStandardMaterial({ color: 0x262030, flatShading: true, roughness: 0.85 });
  const matMembrane = new THREE.MeshStandardMaterial({
    color: 0x4b3b5c, flatShading: true, roughness: 0.88, side: THREE.DoubleSide,
  });
  const matPink = new THREE.MeshStandardMaterial({ color: 0xc97b8b, flatShading: true, roughness: 0.82 });
  const matEye = new THREE.MeshStandardMaterial({ color: 0xf4c44e, flatShading: true, roughness: 0.3 });
  const matPupil = new THREE.MeshStandardMaterial({ color: 0x11131a, flatShading: true, roughness: 0.2 });
  const matWhite = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.3 });

  const mesh = (geo: any, mat: any) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    return m;
  };

  // Corpo esguio e horizontal (silhueta de morcego real)
  const torso = mesh(new THREE.IcosahedronGeometry(0.088, 1), matFur);
  torso.scale.set(0.76, 0.72, 1.92);
  body.add(torso);

  const chest = mesh(new THREE.IcosahedronGeometry(0.068, 1), matChest);
  chest.scale.set(0.72, 0.56, 1.25);
  chest.position.set(0, -0.018, 0.055);
  body.add(chest);

  const pelvis = mesh(new THREE.ConeGeometry(0.052, 0.12, 5), matFur);
  pelvis.rotation.x = -Math.PI / 2;
  pelvis.position.set(0, -0.006, -0.15);
  body.add(pelvis);

  // Cabeça + orelhas pontudas + olhos dourados + presinhas
  const head = new THREE.Group();
  head.position.set(0, 0.032, 0.175);
  body.add(head);

  const skull = mesh(new THREE.IcosahedronGeometry(0.072, 1), matFur);
  skull.scale.set(0.92, 0.84, 1.12);
  head.add(skull);

  const eyes: any[] = [];
  for (const side of [-1, 1]) {
    const ew = new THREE.Group();
    ew.position.set(side * 0.048, 0.052, -0.005);
    ew.rotation.z = -side * 0.26;
    ew.rotation.x = 0.08;
    const eo = mesh(new THREE.ConeGeometry(0.036, 0.135, 5), matFur);
    eo.position.y = 0.056;
    ew.add(eo);
    const ei = mesh(new THREE.ConeGeometry(0.022, 0.10, 4), matPink);
    ei.position.set(0, 0.048, 0.015);
    ew.add(ei);
    head.add(ew);

    const eg = new THREE.Group();
    eg.position.set(side * 0.036, 0.014, 0.062);
    const iris = mesh(new THREE.SphereGeometry(0.018, 8, 6), matEye);
    iris.scale.set(1, 1.05, 0.6);
    eg.add(iris);
    const pupil = mesh(new THREE.SphereGeometry(0.011, 7, 5), matPupil);
    pupil.position.set(0, 0, 0.012);
    pupil.scale.set(1, 1.05, 0.5);
    eg.add(pupil);
    const glint = mesh(new THREE.SphereGeometry(0.005, 5, 4), matWhite);
    glint.position.set(side * -0.004, 0.007, 0.018);
    eg.add(glint);
    head.add(eg);
    eyes.push(eg);
  }

  const snout = mesh(new THREE.BoxGeometry(0.054, 0.032, 0.048), matChest);
  snout.position.set(0, -0.012, 0.068);
  head.add(snout);

  const nose = mesh(new THREE.ConeGeometry(0.014, 0.018, 4), matPink);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, -0.004, 0.095);
  head.add(nose);

  for (const fx of [-0.016, 0.016]) {
    const f = mesh(new THREE.ConeGeometry(0.008, 0.022, 4), matWhite);
    f.rotation.x = Math.PI;
    f.position.set(fx, -0.032, 0.088);
    head.add(f);
  }

  const tri = (p0: number[], p1: number[], p2: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2], 3));
    geo.computeVertexNormals();
    return mesh(geo, matMembrane);
  };

  const makeWing = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.058, 0.028, 0.055);
    body.add(shoulder);

    const ua = mesh(new THREE.CylinderGeometry(0.016, 0.013, 0.24, 6), matWingBone);
    ua.rotation.z = side * -Math.PI / 2;
    ua.position.set(side * 0.12, 0, 0);
    shoulder.add(ua);

    shoulder.add(tri([0, 0, 0], [side * 0.24, 0, 0], [side * 0.04, -0.04, -0.22]));
    shoulder.add(tri([side * 0.24, 0, 0], [side * 0.22, -0.02, -0.24], [side * 0.04, -0.04, -0.22]));

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.24, 0, 0);
    shoulder.add(elbow);

    const thumb = mesh(new THREE.ConeGeometry(0.014, 0.045, 4), matPink);
    thumb.position.set(side * 0.01, 0.018, 0.035);
    thumb.rotation.x = 0.6;
    elbow.add(thumb);

    const ob = mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.36, 5), matWingBone);
    ob.rotation.z = side * -Math.PI / 2;
    ob.position.set(side * 0.18, 0.01, -0.03);
    ob.rotation.y = side * 0.16;
    elbow.add(ob);

    elbow.add(tri([0, 0, 0], [side * 0.36, 0.02, -0.06], [side * 0.22, -0.01, -0.22]));
    elbow.add(tri([0, 0, 0], [side * 0.22, -0.01, -0.22], [side * 0.08, -0.015, -0.20]));
    elbow.add(tri([0, 0, 0], [side * 0.08, -0.015, -0.20], [-side * 0.02, -0.02, -0.24]));

    const finger = mesh(new THREE.CylinderGeometry(0.007, 0.005, 0.29, 4), matWingBone);
    finger.position.set(side * 0.11, -0.005, -0.11);
    finger.rotation.x = Math.PI / 2;
    finger.rotation.z = -side * 0.72;
    elbow.add(finger);

    return { shoulder, elbow };
  };

  const wL = makeWing(1);
  const wR = makeWing(-1);

  for (const fx of [-0.033, 0.033]) {
    const leg = mesh(new THREE.CylinderGeometry(0.01, 0.008, 0.09, 5), matFur);
    leg.position.set(fx, -0.025, -0.18);
    leg.rotation.x = 1.35;
    body.add(leg);
    const foot = mesh(new THREE.BoxGeometry(0.024, 0.012, 0.032), matPink);
    foot.position.set(fx, -0.035, -0.23);
    body.add(foot);
  }

  group.scale.setScalar((sp.scale || 1) * 1.15);

  const phaseOffset = opts.phaseOffset ?? 0;
  const headRestY = head.position.y;
  const headRestZ = head.position.z;

  const animate = (t: number, pose: BirdPose, _dt = 1 / 60) => {
    const st = pose.animState ?? 'fly';
    const isSleep = st === 'sleep';
    const isWalk = st === 'walk';
    eyes.forEach(e => { e.scale.y = isSleep ? 0.14 : 1; });

    if (isSleep) {
      body.rotation.set(0, 0, 0);
      head.rotation.set(0.18, Math.sin(t * 0.8 + phaseOffset) * 0.06, 0);
      head.position.set(0, headRestY, headRestZ);
      wL.shoulder.rotation.set(0.55, 1.05, -0.95);
      wL.elbow.rotation.set(0, 0.65, -0.85);
      wR.shoulder.rotation.set(0.55, -1.05, 0.95);
      wR.elbow.rotation.set(0, -0.65, 0.85);
    } else if (isWalk) {
      const step = Math.sin(t * 6.5 + phaseOffset);
      body.rotation.set(0.06, 0, step * 0.1);
      head.rotation.set(0.05, Math.sin(t * 2.0 + phaseOffset) * 0.14, 0);
      head.position.set(0, headRestY, headRestZ);
      wL.shoulder.rotation.set(0.35, 0.55, -0.58 + step * 0.22);
      wL.elbow.rotation.set(0, 0.4, -0.5);
      wR.shoulder.rotation.set(0.35, -0.55, 0.58 + step * 0.22);
      wR.elbow.rotation.set(0, -0.4, 0.5);
    } else {
      const flapAmt = pose.flapAmount ?? 1;
      const freq = 9.2 * (flapAmt > 0.5 ? 1 : 0.45);
      const beat = Math.sin(t * freq + phaseOffset) * (0.3 + flapAmt * 0.5);
      const lag = Math.sin(t * freq + phaseOffset - 0.55) * (0.2 + flapAmt * 0.35);
      body.rotation.set(0, 0, (pose.bank ?? 0) * 0.25);
      head.rotation.set(0, Math.sin(t * 1.3 + phaseOffset) * 0.08, 0);
      head.position.set(0, headRestY, headRestZ);
      wL.shoulder.rotation.set(0.1, -0.05, beat * 0.88 + 0.12);
      wL.elbow.rotation.set(0, 0.06, lag * 0.55);
      wR.shoulder.rotation.set(0.1, 0.05, -(beat * 0.88 + 0.12));
      wR.elbow.rotation.set(0, -0.06, -lag * 0.55);
    }
  };

  return {
    group,
    wingL: wL.shoulder,
    wingR: wR.shoulder,
    head,
    body,
    animate,
    kind: 'morcego-procedural',
  };
}
