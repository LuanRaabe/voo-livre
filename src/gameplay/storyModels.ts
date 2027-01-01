// Modelos procedurais da História (Fase 5): Correio dos Pombos,
// Farol da Ilha do Farol e Carta/Envelope com lacre vermelho.
// Respeitam as dimensões exatas das caixas de colisão em storyAssets.ts.

function matStd(color: number, roughness = 0.82, metalness = 0, emissive = 0, emissiveIntensity = 0) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    emissive,
    emissiveIntensity,
  });
}

function addBox(g: any, w: number, h: number, d: number, m: any, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

/** Correio dos Pombos: 7,72 × 7,52 m, laje pousável em 7,9 m e pombal até 9,61 m. */
export function createCorreioProcedural(): any {
  const g = new THREE.Group();
  g.name = 'correio-dos-pombos';

  const wall = matStd(0xe8dec8, 0.88);
  const plinth = matStd(0x8c7a66, 0.9);
  const trim = matStd(0xf5f5f4, 0.72);
  const wood = matStd(0x8b5a2b, 0.82);
  const woodDark = matStd(0x5c3a1a, 0.86);
  const roof = matStd(0x9a3412, 0.78);
  const doorBlue = matStd(0x1e4e79, 0.65);
  const glass = matStd(0x3b6587, 0.25, 0.2, 0xffd089, 0.35);
  const brass = matStd(0xd4a017, 0.35, 0.65);

  // Base / rodapé e corpo principal até 7,6 m + laje até 7,9 m
  addBox(g, 7.72, 0.55, 7.52, plinth, 0, 0.275, 0);
  addBox(g, 7.45, 7.05, 7.25, wall, 0, 4.075, 0);
  addBox(g, 7.72, 0.30, 7.52, trim, 0, 7.75, 0); // laje pousável em y = 7.9

  // Platibanda baixa ao redor do terraço
  addBox(g, 7.72, 0.42, 0.28, trim, 0, 8.11, -3.62);
  addBox(g, 7.72, 0.42, 0.28, trim, 0, 8.11, 3.62);
  addBox(g, 0.28, 0.42, 7.20, trim, -3.72, 8.11, 0);
  addBox(g, 0.28, 0.42, 7.20, trim, 3.72, 8.11, 0);

  // Fachada (+z): porta, toldo, letreiro e janelas
  addBox(g, 1.9, 2.7, 0.18, doorBlue, 0, 1.55, 3.68);
  addBox(g, 0.12, 0.24, 0.12, brass, 0.62, 1.45, 3.80);
  addBox(g, 3.2, 0.28, 1.15, roof, 0, 3.15, 4.10);
  addBox(g, 3.8, 0.72, 0.22, doorBlue, 0, 3.78, 3.72);
  addBox(g, 3.55, 0.12, 0.26, brass, 0, 3.78, 3.78);
  for (const sx of [-2.2, 2.2]) {
    addBox(g, 1.45, 1.45, 0.16, glass, sx, 2.15, 3.66);
    addBox(g, 1.45, 1.45, 0.16, glass, sx, 5.55, 3.66);
    addBox(g, 1.65, 0.16, 0.28, trim, sx, 1.38, 3.70);
    addBox(g, 1.65, 0.16, 0.28, trim, sx, 4.78, 3.70);
  }
  addBox(g, 1.65, 1.45, 0.16, glass, 0, 5.55, 3.66);

  // Pombal de madeira nos fundos à esquerda (x -3.1..-1.0, z -2.8..-1.1, topo 9.61)
  addBox(g, 2.1, 1.45, 1.7, wood, -2.05, 8.625, -1.95);
  const pRoof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.26, 2.05), roof);
  pRoof.position.set(-2.05, 9.48, -1.95);
  pRoof.castShadow = true;
  g.add(pRoof);
  // Entradas dos pombos (nichos escuros)
  for (const px of [-2.65, -2.05, -1.45]) {
    addBox(g, 0.34, 0.36, 0.12, woodDark, px, 8.78, -1.08);
    addBox(g, 0.42, 0.08, 0.26, trim, px, 8.56, -0.98);
  }

  return g;
}

/** Farol da Ilha do Farol: galeria em 18,8 m, lâmpada em 21,9 m, cúpula até 24,9 m + casinha a leste. */
export function createFarolProcedural(): any {
  const g = new THREE.Group();
  g.name = 'farol';

  const white = matStd(0xf8fafc, 0.8);
  const red = matStd(0xb91c1c, 0.78);
  const darkMetal = matStd(0x1f2937, 0.45, 0.6);
  const concrete = matStd(0xcbd5e1, 0.88);
  const roof = matStd(0x9a3412, 0.78);
  const glass = matStd(0xe0f2fe, 0.15, 0.15, 0xfef08a, 0.85);
  const door = matStd(0x7c2d12, 0.76);

  // Torre listrada (5 faixas até y = 18.4)
  const bands = 5;
  const bandH = 18.4 / bands;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands;
    const t1 = (i + 1) / bands;
    const rb = 2.75 + (1.9 - 2.75) * t0;
    const rt = 2.75 + (1.9 - 2.75) * t1;
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(rt, rb, bandH + 0.02, 16),
      i % 2 === 0 ? white : red,
    );
    cyl.position.set(0, bandH * (i + 0.5), 0);
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    g.add(cyl);
  }

  // Galeria pousável em y = 18.8
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.1, 0.65, 16), concrete);
  deck.position.set(0, 18.48, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Guarda-corpo da galeria
  const rail = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.07, 6, 20), darkMetal);
  rail.rotation.x = Math.PI / 2;
  rail.position.set(0, 19.65, 0);
  g.add(rail);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), darkMetal);
    post.position.set(Math.cos(a) * 2.55, 19.2, Math.sin(a) * 2.55);
    g.add(post);
  }

  // Sala da lâmpada (18.8..21.9)
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.42, 1.42, 3.0, 14), glass);
  lamp.position.set(0, 20.35, 0);
  g.add(lamp);
  const lampCap = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.62, 0.35, 14), darkMetal);
  lampCap.position.set(0, 21.95, 0);
  g.add(lampCap);

  // Cúpula até 24.9
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), red);
  dome.position.set(0, 22.05, 0);
  dome.castShadow = true;
  g.add(dome);
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.45, 8), darkMetal);
  spire.position.set(0, 24.18, 0);
  g.add(spire);

  // Porta da torre virada para o sul (+z)
  addBox(g, 1.15, 2.15, 0.3, door, 0, 1.075, 2.65);

  // Casinha do faroleiro a leste (x +3.5..+9.8)
  addBox(g, 6.2, 3.6, 5.2, white, 6.65, 1.8, 0);
  const cRoof = new THREE.Mesh(new THREE.ConeGeometry(4.5, 2.0, 4), roof);
  cRoof.position.set(6.65, 4.6, 0);
  cRoof.rotation.y = Math.PI / 4;
  cRoof.castShadow = true;
  g.add(cRoof);
  addBox(g, 1.0, 1.9, 0.18, door, 6.65, 0.95, 2.65);
  addBox(g, 1.1, 1.0, 0.16, glass, 4.9, 1.9, 2.65);
  addBox(g, 1.1, 1.0, 0.16, glass, 8.4, 1.9, 2.65);

  return g;
}

/** Envelope / carta com aba triangular e lacre vermelho. */
export function createCartaProcedural(): any {
  const g = new THREE.Group();
  g.name = 'carta-envelope';

  const paper = matStd(0xfef3c7, 0.9);
  const flapMat = matStd(0xfde68a, 0.9);
  const seal = matStd(0xb91c1c, 0.55);

  addBox(g, 0.36, 0.24, 0.025, paper, 0, 0, 0);
  const flap = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.12, 3), flapMat);
  flap.rotation.z = Math.PI;
  flap.rotation.y = Math.PI / 6;
  flap.scale.set(1, 1, 0.18);
  flap.position.set(0, 0.055, 0.018);
  g.add(flap);

  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.022, 10), seal);
  wax.rotation.x = Math.PI / 2;
  wax.position.set(0, 0.0, 0.024);
  g.add(wax);

  return g;
}
