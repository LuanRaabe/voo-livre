// Frota 3D procedural no padrão procedural (aprovada em preview_carros_voo_livre_v3.html).
// Suporta 6 tipos: hatch, sedan, suv, van, truck (mini caminhão) e bus (ônibus urbano).
// Todas as janelas laterais são painéis individuais posicionados para fora da lataria;
// portas do ônibus ficam livres das caixas de roda; faróis, lanternas de freio e
// setas (pisca esquerdo/direito) são animados por frame.
export type CarBodyType = 'hatch' | 'sedan' | 'suv' | 'van' | 'truck' | 'bus';

export const CAR_BODY_LENGTHS: Record<CarBodyType, number> = {
  hatch: 4.0,
  sedan: 4.5,
  suv: 4.4,
  van: 4.5,
  truck: 5.3,
  bus: 9.0,
};

export const CAR_BODY_WHEEL_R: Record<CarBodyType, number> = {
  hatch: 0.34,
  sedan: 0.34,
  suv: 0.40,
  van: 0.36,
  truck: 0.40,
  bus: 0.46,
};

// Materiais compartilhados entre todos os veículos para economizar memória/draw calls.
let sharedMats: {
  glass: any;
  frame: any;
  trim: any;
  chrome: any;
  tire: any;
  rim: any;
  plate: any;
  cargo: any;
  cargoRib: any;
  busStripe: any;
  ledSign: any;
} | null = null;

function getSharedMats() {
  if (sharedMats) return sharedMats;
  sharedMats = {
    glass: new THREE.MeshStandardMaterial({ color: 0x204564, roughness: 0.14, metalness: 0.35 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x1f2730, roughness: 0.65, metalness: 0.12 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.72, metalness: 0.08 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdce3ea, roughness: 0.28, metalness: 0.65 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1f2329, roughness: 0.9 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xd2d8de, roughness: 0.32, metalness: 0.55 }),
    plate: new THREE.MeshStandardMaterial({ color: 0xf3f5f8, roughness: 0.6 }),
    cargo: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.52, metalness: 0.05 }),
    cargoRib: new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.58 }),
    busStripe: new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.45 }),
    ledSign: new THREE.MeshStandardMaterial({
      color: 0x111827, emissive: 0xf59e0b, emissiveIntensity: 0.85, roughness: 0.4,
    }),
  };
  return sharedMats;
}

function buildSideProfile(points: [number, number][]) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) s.lineTo(points[i][0], points[i][1]);
  s.closePath();
  return s;
}

function makeWheel(radius: number, width: number, mats: ReturnType<typeof getSharedMats>) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), mats.tire);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width + 0.02, 8), mats.rim);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.045, 6), mats.trim);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, radius * 0.14, radius * 0.92), mats.chrome);
    spoke.rotation.x = (i * Math.PI) / 4;
    g.add(spoke);
  }
  return g;
}

function addSideWindow(
  root: any,
  side: number,
  xFace: number,
  zCenter: number,
  yCenter: number,
  length: number,
  height: number,
  mats: ReturnType<typeof getSharedMats>,
) {
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.035, height + 0.07, length + 0.07), mats.frame);
  frame.position.set(side * xFace, yCenter, zCenter);
  root.add(frame);
  const pane = new THREE.Mesh(new THREE.BoxGeometry(0.042, height, length), mats.glass);
  pane.position.set(side * (xFace + 0.004), yCenter, zCenter);
  root.add(pane);
}

function addSidePolyWindow(
  root: any,
  side: number,
  xFace: number,
  pts: [number, number][],
  mats: ReturnType<typeof getSharedMats>,
) {
  const geo = new THREE.ExtrudeGeometry(buildSideProfile(pts), { depth: 0.04, bevelEnabled: false });
  geo.center();
  const mesh = new THREE.Mesh(geo, mats.glass);
  mesh.rotation.y = -Math.PI / 2;
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  mesh.position.set(
    side * xFace,
    (Math.min(...ys) + Math.max(...ys)) * 0.5,
    (Math.min(...xs) + Math.max(...xs)) * 0.5,
  );
  root.add(mesh);
}

function makeLightMats() {
  return {
    headlightMat: new THREE.MeshStandardMaterial({ color: 0xfff8dc, emissive: 0xffe4a0, emissiveIntensity: 0.55, roughness: 0.2 }),
    taillightMat: new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.35, roughness: 0.25 }),
    blinkLMat: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0, roughness: 0.3 }),
    blinkRMat: new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0, roughness: 0.3 }),
  };
}

function addLightsAndBumpers(
  root: any,
  cfg: { w: number; halfL: number; bumperY: number; lightY: number; rearLightY: number; mirrorY: number; mirrorZ: number; mirrorH?: number },
  paintMat: any,
  lm: ReturnType<typeof makeLightMats>,
  mats: ReturnType<typeof getSharedMats>,
) {
  const bumperW = cfg.w + 0.20;
  const fBump = new THREE.Mesh(new THREE.BoxGeometry(bumperW, 0.20, 0.16), mats.trim);
  fBump.position.set(0, cfg.bumperY, cfg.halfL + 0.02);
  fBump.castShadow = true;
  root.add(fBump);
  const rBump = new THREE.Mesh(new THREE.BoxGeometry(bumperW, 0.20, 0.16), mats.trim);
  rBump.position.set(0, cfg.bumperY, -cfg.halfL - 0.02);
  rBump.castShadow = true;
  root.add(rBump);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(Math.min(1.1, cfg.w * 0.48), 0.18, 0.08), mats.trim);
  grille.position.set(0, cfg.lightY - 0.04, cfg.halfL + 0.06);
  root.add(grille);

  const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.04), mats.plate);
  fPlate.position.set(0, cfg.bumperY + 0.01, cfg.halfL + 0.11);
  root.add(fPlate);
  const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.04), mats.plate);
  rPlate.position.set(0, cfg.bumperY + 0.01, -cfg.halfL - 0.11);
  root.add(rPlate);

  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), lm.headlightMat);
    hl.position.set(side * (cfg.w * 0.36), cfg.lightY, cfg.halfL + 0.05);
    root.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), lm.taillightMat);
    tl.position.set(side * (cfg.w * 0.36), cfg.rearLightY, -cfg.halfL - 0.05);
    root.add(tl);

    const bMat = side < 0 ? lm.blinkRMat : lm.blinkLMat;
    const bf = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.09), bMat);
    bf.position.set(side * (cfg.w * 0.46), cfg.lightY, cfg.halfL + 0.06);
    root.add(bf);
    const br = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.09), bMat);
    br.position.set(side * (cfg.w * 0.46), cfg.rearLightY, -cfg.halfL - 0.06);
    root.add(br);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.20, cfg.mirrorH ?? 0.11, 0.12), paintMat);
    mirror.position.set(side * (cfg.w * 0.5 + 0.16), cfg.mirrorY, cfg.mirrorZ);
    mirror.castShadow = true;
    root.add(mirror);
  }
}

export function createCarFleetModel(type: CarBodyType, colorHex: number): any {
  const mats = getSharedMats();
  const root = new THREE.Group();
  const paintMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.36, metalness: 0.12 });
  const lm = makeLightMats();
  const wheels: any[] = [];

  if (type === 'bus') {
    const w = 2.08, halfL = 4.50, h = 2.55, baseY = 0.44, bevelT = 0.10;
    const xFace = w * 0.5 + bevelT + 0.005;
    const profile: [number, number][] = [
      [-halfL + 0.1, baseY], [halfL - 0.1, baseY],
      [halfL, baseY + 0.32], [halfL, h + baseY - 0.28],
      [halfL - 0.24, h + baseY], [-halfL + 0.24, h + baseY],
      [-halfL, h + baseY - 0.24], [-halfL, baseY + 0.22],
    ];
    const bodyGeo = new THREE.ExtrudeGeometry(buildSideProfile(profile), {
      depth: w, bevelEnabled: true, bevelThickness: bevelT, bevelSize: 0.08, bevelSegments: 3,
    });
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.rotation.y = -Math.PI / 2;
    body.position.y = baseY + h * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + bevelT * 2 + 0.03, 0.20, halfL * 2 - 0.35), mats.busStripe);
    stripe.position.set(0, baseY + 0.78, 0);
    root.add(stripe);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 1.10, 0.09), mats.glass);
    windshield.position.set(0, baseY + 1.66, halfL + 0.09);
    root.add(windshield);

    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 0.08), mats.ledSign);
    sign.position.set(0, baseY + 2.34, halfL + 0.08);
    root.add(sign);

    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.20, 0.84, 0.09), mats.glass);
    rearGlass.position.set(0, baseY + 1.72, -halfL - 0.09);
    root.add(rearGlass);

    const addDoor = (zPos: number) => {
      const dFrame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.98, 0.90), mats.frame);
      dFrame.position.set(-xFace, baseY + 1.07, zPos);
      root.add(dFrame);
      for (const dz of [-0.20, 0.20]) {
        const lg = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.88, 0.30), mats.glass);
        lg.position.set(-(xFace + 0.005), baseY + 1.50, zPos + dz);
        root.add(lg);
        const ll = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.84, 0.30), mats.trim);
        ll.position.set(-(xFace + 0.004), baseY + 0.56, zPos + dz);
        root.add(ll);
      }
    };
    addDoor(3.68);
    addDoor(-0.35);

    for (const z of [-3.35, -2.02, -0.69, 0.64, 1.97, 3.30]) {
      addSideWindow(root, 1, xFace, z, baseY + 1.66, 1.02, 0.84, mats);
    }
    for (const z of [-3.38, -2.10, 0.92, 2.22]) {
      addSideWindow(root, -1, xFace, z, baseY + 1.66, 1.00, 0.84, mats);
    }
    for (const z of [-1.55, 1.35]) {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 1.45), mats.cargo);
      ac.position.set(0, baseY + h + 0.16, z);
      ac.castShadow = true;
      root.add(ac);
    }
    addLightsAndBumpers(root, { w, halfL, bumperY: 0.48, lightY: 0.82, rearLightY: 0.92, mirrorY: 1.92, mirrorZ: halfL - 0.12, mirrorH: 0.28 }, paintMat, lm, mats);
    for (const sx of [-1, 1]) {
      for (const sz of [-2.45, 2.55]) {
        const wh = makeWheel(0.46, 0.30, mats);
        wh.position.set(sx * (w * 0.5 + 0.04), 0.46, sz);
        root.add(wh);
        wheels.push(wh);
      }
    }
  } else if (type === 'truck') {
    const w = 1.72, halfL = 2.65, bevelT = 0.07;
    const xFace = w * 0.5 + bevelT + 0.005;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.24, halfL * 1.92), mats.trim);
    chassis.position.set(0, 0.52, -0.05);
    chassis.castShadow = true;
    root.add(chassis);

    const cabProfile: [number, number][] = [
      [0.58, 0.56], [2.56, 0.56], [2.62, 1.12],
      [2.32, 1.92], [1.94, 2.08], [0.62, 2.08],
    ];
    const cabGeo = new THREE.ExtrudeGeometry(buildSideProfile(cabProfile), {
      depth: w, bevelEnabled: true, bevelThickness: bevelT, bevelSize: 0.05, bevelSegments: 3,
    });
    cabGeo.center();
    const cab = new THREE.Mesh(cabGeo, paintMat);
    cab.rotation.y = -Math.PI / 2;
    cab.position.set(0, 1.32, 1.60);
    cab.castShadow = true;
    cab.receiveShadow = true;
    root.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, 0.72, 0.08), mats.glass);
    windshield.position.set(0, 1.54, 2.52);
    windshield.rotation.x = -0.34;
    root.add(windshield);

    for (const side of [-1, 1]) {
      addSideWindow(root, side, xFace, 1.60, 1.58, 1.14, 0.62, mats);
    }

    const boxW = w + 0.16, boxH = 1.92, boxL = 3.05;
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(boxW, boxH, boxL), mats.cargo);
    cargo.position.set(0, 1.62, -1.08);
    cargo.castShadow = true;
    cargo.receiveShadow = true;
    root.add(cargo);

    for (const sx of [-1, 1]) {
      for (let y = 0.95; y <= 2.25; y += 0.34) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, boxL - 0.14), mats.cargoRib);
        rib.position.set(sx * (boxW * 0.5 + 0.01), y, -1.08);
        root.add(rib);
      }
    }
    const doorLine = new THREE.Mesh(new THREE.BoxGeometry(0.05, boxH - 0.12, 0.05), mats.trim);
    doorLine.position.set(0, 1.62, -1.08 - boxL * 0.5 - 0.01);
    root.add(doorLine);

    addLightsAndBumpers(root, { w, halfL, bumperY: 0.46, lightY: 0.86, rearLightY: 0.66, mirrorY: 1.56, mirrorZ: 2.08, mirrorH: 0.22 }, paintMat, lm, mats);
    for (const sx of [-1, 1]) {
      for (const sz of [-1.42, 1.66]) {
        const wh = makeWheel(0.40, 0.28, mats);
        wh.position.set(sx * (w * 0.5 + 0.08), 0.40, sz);
        root.add(wh);
        wheels.push(wh);
      }
    }
  } else {
    const specs: Record<'hatch' | 'sedan' | 'suv' | 'van', any> = {
      hatch: {
        w: 1.56, halfL: 1.98, wheelZ: 1.28, wheelY: 0.34, wheelX: 0.88, wheelR: 0.34,
        profile: [[-1.92, 0.34], [1.94, 0.34], [1.98, 0.72], [1.74, 0.96], [0.92, 1.00], [0.28, 1.50], [-1.22, 1.50], [-1.72, 1.04], [-1.96, 0.94]],
        sideWins: [[[0.74, 1.04], [0.24, 1.42], [-0.40, 1.42], [-0.40, 1.04]], [[-0.56, 1.04], [-0.56, 1.42], [-1.14, 1.42], [-1.52, 1.04]]],
        bumperY: 0.42, lightY: 0.76, rearLightY: 0.86, mirrorY: 1.06, mirrorZ: 0.72,
        frontGlass: { y: 1.25, z: 0.63, h: 0.60, tilt: -0.84 },
        rearGlass: { y: 1.26, z: -1.46, h: 0.54, tilt: 0.78 },
        roofRack: false, spare: false,
      },
      sedan: {
        w: 1.60, halfL: 2.24, wheelZ: 1.42, wheelY: 0.34, wheelX: 0.90, wheelR: 0.34,
        profile: [[-2.18, 0.34], [2.18, 0.34], [2.22, 0.72], [1.94, 0.96], [0.96, 1.00], [0.34, 1.46], [-0.94, 1.46], [-1.42, 1.00], [-2.16, 0.96], [-2.22, 0.72]],
        sideWins: [[[0.78, 1.04], [0.28, 1.38], [-0.26, 1.38], [-0.26, 1.04]], [[-0.42, 1.04], [-0.42, 1.38], [-0.88, 1.38], [-1.22, 1.04]]],
        bumperY: 0.42, lightY: 0.74, rearLightY: 0.82, mirrorY: 1.04, mirrorZ: 0.76,
        frontGlass: { y: 1.24, z: 0.68, h: 0.58, tilt: -0.88 },
        rearGlass: { y: 1.23, z: -1.16, h: 0.54, tilt: 0.82 },
        roofRack: false, spare: false,
      },
      suv: {
        w: 1.72, halfL: 2.20, wheelZ: 1.40, wheelY: 0.40, wheelX: 0.96, wheelR: 0.40,
        profile: [[-2.12, 0.42], [2.14, 0.42], [2.18, 0.92], [1.92, 1.14], [0.94, 1.16], [0.38, 1.78], [-1.84, 1.78], [-2.10, 1.14]],
        sideWins: [[[0.76, 1.20], [0.32, 1.66], [-0.26, 1.66], [-0.26, 1.20]], [[-0.42, 1.20], [-0.42, 1.66], [-1.06, 1.66], [-1.06, 1.20]], [[-1.22, 1.20], [-1.22, 1.66], [-1.72, 1.66], [-1.86, 1.20]]],
        bumperY: 0.50, lightY: 0.92, rearLightY: 1.06, mirrorY: 1.22, mirrorZ: 0.76,
        frontGlass: { y: 1.47, z: 0.70, h: 0.68, tilt: -0.74 },
        rearGlass: { y: 1.48, z: -1.96, h: 0.56, tilt: 0.35 },
        roofRack: true, spare: true,
      },
      van: {
        w: 1.68, halfL: 2.24, wheelZ: 1.36, wheelY: 0.36, wheelX: 0.94, wheelR: 0.36,
        profile: [[-2.16, 0.36], [2.10, 0.36], [2.20, 0.88], [1.98, 1.66], [1.56, 1.92], [-1.96, 1.92], [-2.18, 1.60]],
        sideWins: [[[1.88, 1.16], [1.56, 1.74], [0.76, 1.74], [0.76, 1.16]], [[0.56, 1.16], [0.56, 1.74], [-0.58, 1.74], [-0.58, 1.16]], [[-0.78, 1.16], [-0.78, 1.74], [-1.80, 1.74], [-1.86, 1.16]]],
        bumperY: 0.44, lightY: 0.78, rearLightY: 0.92, mirrorY: 1.24, mirrorZ: 1.80,
        frontGlass: { y: 1.46, z: 2.13, h: 0.76, tilt: -0.32 },
        rearGlass: { y: 1.50, z: -2.14, h: 0.62, tilt: 0.14 },
        roofRack: true, spare: false,
      },
    };
    const sp = specs[type];
    const bevelT = 0.08;
    const xFace = sp.w * 0.5 + bevelT + 0.004;
    const bodyGeo = new THREE.ExtrudeGeometry(buildSideProfile(sp.profile), {
      depth: sp.w, bevelEnabled: true, bevelThickness: bevelT, bevelSize: 0.06, bevelSegments: 3,
    });
    bodyGeo.center();
    const body = new THREE.Mesh(bodyGeo, paintMat);
    body.rotation.y = -Math.PI / 2;
    const maxY = Math.max(...sp.profile.map((p: [number, number]) => p[1]));
    const minY = Math.min(...sp.profile.map((p: [number, number]) => p[1]));
    body.position.y = (maxY + minY) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    for (const side of [-1, 1]) {
      for (const poly of sp.sideWins) addSidePolyWindow(root, side, xFace, poly, mats);
    }
    const fg = new THREE.Mesh(new THREE.BoxGeometry(sp.w - 0.10, sp.frontGlass.h, 0.09), mats.glass);
    fg.position.set(0, sp.frontGlass.y, sp.frontGlass.z);
    fg.rotation.x = sp.frontGlass.tilt;
    root.add(fg);

    const rg = new THREE.Mesh(new THREE.BoxGeometry(sp.w - 0.16, sp.rearGlass.h, 0.09), mats.glass);
    rg.position.set(0, sp.rearGlass.y, sp.rearGlass.z);
    rg.rotation.x = sp.rearGlass.tilt;
    root.add(rg);

    if (sp.roofRack) {
      const roofH = maxY + 0.05;
      for (const sx of [-0.56, 0.56]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.55), mats.trim);
        rail.position.set(sx, roofH + 0.06, -0.45);
        rail.castShadow = true;
        root.add(rail);
      }
      for (const cz of [-1.05, 0.15]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.04, 0.06), mats.chrome);
        bar.position.set(0, roofH + 0.08, cz);
        root.add(bar);
      }
    }
    if (sp.spare) {
      const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12), mats.tire);
      spare.rotation.x = Math.PI / 2;
      spare.position.set(0, 1.08, -sp.halfL - 0.10);
      spare.castShadow = true;
      root.add(spare);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.26, 10), mats.rim);
      cap.rotation.x = Math.PI / 2;
      cap.position.copy(spare.position);
      root.add(cap);
    }
    addLightsAndBumpers(root, sp, paintMat, lm, mats);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const w = makeWheel(sp.wheelR, 0.25, mats);
        w.position.set(sx * sp.wheelX, sp.wheelY, sz * sp.wheelZ);
        root.add(w);
        wheels.push(w);
      }
    }
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.20), mats.chrome);
      h.position.set(side * (xFace + 0.01), sp.lightY + 0.16, -0.05);
      root.add(h);
    }
  }

  root.userData = {
    isFleetCar: true,
    bodyType: type,
    wheels,
    paintMat,
    headlightMat: lm.headlightMat,
    taillightMat: lm.taillightMat,
    blinkLMat: lm.blinkLMat,
    blinkRMat: lm.blinkRMat,
  };
  return root;
}

export function updateCarVisuals(
  group: any,
  spin: number,
  braking: boolean,
  blinker: 'left' | 'right' | null,
  t: number,
  nightFactor = 0,
) {
  const u = group.userData;
  if (!u?.isFleetCar) return;
  for (const w of u.wheels) w.rotation.x = spin;
  const blinkOn = Math.floor(t * 2.4) % 2 === 0;
  u.headlightMat.emissiveIntensity = 0.55 + nightFactor * 2.2;
  u.taillightMat.emissiveIntensity = braking ? 3.2 : (0.35 + nightFactor * 0.95);
  u.blinkLMat.emissiveIntensity = blinker === 'left' && blinkOn ? 2.6 : 0;
  u.blinkRMat.emissiveIntensity = blinker === 'right' && blinkOn ? 2.6 : 0;
}
