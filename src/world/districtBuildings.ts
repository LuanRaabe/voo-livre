// Construções procedurais detalhadas por distrito (#47–#51).
// 16 arquétipos distintos (Residencial, Comercial e Industrial) com
// texturas em CanvasTexture compartilhadas, janelas/letreiros emissivos
// sincronizados com o ciclo dia/noite e fumaça animada nas fábricas.

import { hash2 } from './props';

type SharedMats = {
  glass: any;
  glassWarm: any;
  glassCurtain: any;
  sidewalk: any;
  concrete: any;
  darkConcrete: any;
  trim: any;
  wood: any;
  woodLight: any;
  metal: any;
  darkMetal: any;
  waterTank: any;
  solar: any;
  asphalt: any;
  hazard: any;
  leafA: any;
  leafB: any;
  grass: any;
  parking: any;
  roofRed: any;
  roofSlate: any;
  roofBrown: any;
  brickWarm: any;
  brickFactory: any;
  brickDark: any;
  corrWall: any;
  corrRoof: any;
  corrSilo: any;
  awningRed: any;
  awningCafe: any;
  signPadaria: any;
  signFarmacia: any;
  signCafe: any;
  signGaleria: any;
  signMercado: any;
  signShopping: any;
  signOficina: any;
  stuccoCream: any;
  stuccoWhite: any;
  stuccoBlue: any;
  stuccoYellow: any;
  stuccoPink: any;
  stuccoMint: any;
  stuccoGray: any;
  stuccoMall: any;
  orangeAccent: any;
  blueAccent: any;
  greenAccent: any;
  brownTrim: any;
  darkSlate: any;
  cedar: any;
  gantry: any;
  pipeAmber: any;
  handleGold: any;
  shutterGreen: any;
  shutterBlue: any;
};

let mats: SharedMats | null = null;
const litWindowMats: any[] = [];
const glowSignMats: any[] = [];
const geoCache = new Map<string, any>();

interface SmokePuff {
  mesh: any;
  owner: any;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
}
const activeSmoke: SmokePuff[] = [];

function makeCanvasTex(w: number, h: number, drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, rx = 1, ry = 1): any {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  drawFn(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  if ('colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
}

function getBoxGeo(w: number, h: number, d: number): any {
  const key = `b:${w.toFixed(2)}:${h.toFixed(2)}:${d.toFixed(2)}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

function getCylGeo(rt: number, rb: number, h: number, seg = 12, half = false): any {
  const key = `c:${rt.toFixed(2)}:${rb.toFixed(2)}:${h.toFixed(2)}:${seg}:${half ? 1 : 0}`;
  let g = geoCache.get(key);
  if (!g) {
    g = half
      ? new THREE.CylinderGeometry(rt, rb, h, seg, 1, false, 0, Math.PI)
      : new THREE.CylinderGeometry(rt, rb, h, seg);
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

function getConeGeo(r: number, h: number, seg = 4): any {
  const key = `k:${r.toFixed(2)}:${h.toFixed(2)}:${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.ConeGeometry(r, h, seg);
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

function getSphereGeo(r: number, seg = 8): any {
  const key = `s:${r.toFixed(2)}:${seg}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.SphereGeometry(r, seg, seg);
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

function getTreeCrownGeo(r: number): any {
  const key = `t:${r.toFixed(2)}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.DodecahedronGeometry(r, 1);
    g.userData.shared = true;
    geoCache.set(key, g);
  }
  return g;
}

function getSmokeMat(): any {
  let m = geoCache.get('__smoke_mat');
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.45 });
    m.userData = { shared: true };
    geoCache.set('__smoke_mat', m);
  }
  return m;
}

function ensureMats(): SharedMats {
  if (mats) return mats;

  const texStucco = (baseHex: string, grain = 9) => makeCanvasTex(96, 96, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);
    let seed = baseHex.charCodeAt(1) * 131 + baseHex.charCodeAt(2) * 17;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 380; i++) {
      const d = (rnd() - 0.5) * grain;
      ctx.fillStyle = d > 0 ? `rgba(255,255,255,${d / 80})` : `rgba(0,0,0,${-d / 80})`;
      ctx.fillRect(rnd() * w, rnd() * h, 2, 2);
    }
  });

  const texRoofTile = (c1: string, c2: string, rx = 3, ry = 2) => makeCanvasTex(96, 96, (ctx, w, h) => {
    ctx.fillStyle = c2;
    ctx.fillRect(0, 0, w, h);
    const rows = 8, cols = 6, rh = h / rows, cw = w / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw + (r % 2 ? cw * 0.5 : 0);
        ctx.fillStyle = c1;
        ctx.fillRect(x - cw, r * rh, cw - 1, rh - 2);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x - cw, (r + 1) * rh - 2, cw, 2);
      }
    }
  }, rx, ry);

  const texBrick = (brickHex: string, mortarHex: string, rx = 2, ry = 1.4) => makeCanvasTex(96, 96, (ctx, w, h) => {
    ctx.fillStyle = mortarHex;
    ctx.fillRect(0, 0, w, h);
    const rows = 8, cols = 4, rh = h / rows, cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw / 2);
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = brickHex;
        ctx.fillRect(c * cw + off + 1, r * rh + 1, cw - 2, rh - 2);
      }
    }
  }, rx, ry);

  const texCorrugated = (base: string, rx = 2, ry = 1) => makeCanvasTex(96, 96, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const ribs = 14, rw = w / ribs;
    for (let i = 0; i < ribs; i++) {
      const g = ctx.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.22)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0.15)');
      ctx.fillStyle = g;
      ctx.fillRect(i * rw, 0, rw, h);
    }
  }, rx, ry);

  const texAwning = (c1: string, c2: string) => makeCanvasTex(96, 48, (ctx, w, h) => {
    const n = 8, sw = w / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i % 2 === 0 ? c1 : c2;
      ctx.fillRect(i * sw, 0, sw, h);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, h - 6, w, 6);
  }, 2, 1);

  const texSign = (text: string, bg: string, fg: string, sub = '') => makeCanvasTex(384, 96, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.globalAlpha = 1;
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = sub ? '800 42px system-ui, sans-serif' : '900 50px system-ui, sans-serif';
    ctx.fillText(text, w / 2, sub ? h * 0.42 : h * 0.52);
    if (sub) {
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.globalAlpha = 0.85;
      ctx.fillText(sub, w / 2, h * 0.78);
    }
  });

  const texGlassWall = makeCanvasTex(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(0.5, '#0284c7');
    grad.addColorStop(1, '#1e3a5f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * 32, 0); ctx.lineTo(i * 32, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 32); ctx.lineTo(w, i * 32); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(48, 0); ctx.lineTo(0, 72); ctx.closePath(); ctx.fill();
  }, 2, 1);

  const texParking = makeCanvasTex(192, 192, (ctx, w, h) => {
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 3;
    for (let x = 20; x < w; x += 38) {
      ctx.beginPath(); ctx.moveTo(x, 88); ctx.lineTo(x, 180); ctx.stroke();
    }
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 68); ctx.lineTo(w, 68); ctx.stroke();
  });

  const texSidewalk = makeCanvasTex(96, 96, (ctx, w, h) => {
    ctx.fillStyle = '#d6dce3';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(100,116,139,0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath(); ctx.moveTo(i * 24, 0); ctx.lineTo(i * 24, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * 24); ctx.lineTo(w, i * 24); ctx.stroke();
    }
  }, 2, 2);

  const texHazard = makeCanvasTex(96, 24, (ctx, w, h) => {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1e293b';
    for (let x = -24; x < w + 24; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, h); ctx.lineTo(x + 11, h); ctx.lineTo(x + 22, 0); ctx.lineTo(x + 11, 0);
      ctx.closePath(); ctx.fill();
    }
  }, 2, 1);

  const mkWin = (color: number, emissive: number) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.16, metalness: 0.4, emissive, emissiveIntensity: 0 });
    litWindowMats.push(m);
    return m;
  };
  const mkSign = (map: any, emissive: number) => {
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.35, emissive, emissiveIntensity: 0 });
    glowSignMats.push(m);
    return m;
  };

  const glassCurtain = new THREE.MeshStandardMaterial({ map: texGlassWall, roughness: 0.14, metalness: 0.5, emissive: 0x7dd3fc, emissiveIntensity: 0 });
  litWindowMats.push(glassCurtain);

  mats = {
    glass: mkWin(0x2a547a, 0xffd089),
    glassWarm: mkWin(0x3b6587, 0xffe4a8),
    glassCurtain,
    sidewalk: new THREE.MeshStandardMaterial({ map: texSidewalk, roughness: 0.92 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xd4dbe3, roughness: 0.88 }),
    darkConcrete: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.8 }),
    woodLight: new THREE.MeshStandardMaterial({ color: 0xb07c4f, roughness: 0.78 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.42, metalness: 0.55 }),
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.48, metalness: 0.5 }),
    waterTank: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.45, metalness: 0.15 }),
    solar: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.2, metalness: 0.7 }),
    asphalt: new THREE.MeshStandardMaterial({ color: 0x3f4752, roughness: 0.94 }),
    hazard: new THREE.MeshStandardMaterial({ map: texHazard, roughness: 0.7 }),
    leafA: new THREE.MeshStandardMaterial({ color: 0x3f8f4e, roughness: 0.88 }),
    leafB: new THREE.MeshStandardMaterial({ color: 0x57a652, roughness: 0.88 }),
    grass: new THREE.MeshStandardMaterial({ color: 0x6eb863, roughness: 0.96 }),
    parking: new THREE.MeshStandardMaterial({ map: texParking, roughness: 0.92 }),
    roofRed: new THREE.MeshStandardMaterial({ map: texRoofTile('#c65336', '#8d3622', 3, 2), roughness: 0.78 }),
    roofSlate: new THREE.MeshStandardMaterial({ map: texRoofTile('#64748b', '#475569', 3, 2), roughness: 0.72 }),
    roofBrown: new THREE.MeshStandardMaterial({ map: texRoofTile('#b45309', '#78350f', 2, 2), roughness: 0.78 }),
    brickWarm: new THREE.MeshStandardMaterial({ map: texBrick('#b5523b', '#ded5cb', 2.4, 1.5), roughness: 0.88 }),
    brickFactory: new THREE.MeshStandardMaterial({ map: texBrick('#9f4a37', '#c7bfb6', 3, 1.4), roughness: 0.85 }),
    brickDark: new THREE.MeshStandardMaterial({ map: texBrick('#7c2d12', '#9ca3af', 2, 1.2), roughness: 0.85 }),
    corrWall: new THREE.MeshStandardMaterial({ map: texCorrugated('#94a3b8', 3, 1), roughness: 0.56, metalness: 0.38 }),
    corrRoof: new THREE.MeshStandardMaterial({ map: texCorrugated('#475569', 4, 2), roughness: 0.5, metalness: 0.5 }),
    corrSilo: new THREE.MeshStandardMaterial({ map: texCorrugated('#cbd5e1', 3, 2), roughness: 0.38, metalness: 0.65 }),
    awningRed: new THREE.MeshStandardMaterial({ map: texAwning('#dc2626', '#fff7ed'), roughness: 0.65 }),
    awningCafe: new THREE.MeshStandardMaterial({ map: texAwning('#1e293b', '#d97706'), roughness: 0.65 }),
    signPadaria: mkSign(texSign('PADARIA', '#b91c1c', '#fef3c7', 'PÃES & CAFÉ'), 0x7f1d1d),
    signFarmacia: mkSign(texSign('FARMÁCIA', '#059669', '#ffffff', '24 HORAS'), 0x065f46),
    signCafe: mkSign(texSign('CAFÉ', '#1e293b', '#fbbf24', 'ESPRESSO'), 0x78350f),
    signGaleria: mkSign(texSign('GALERIA', '#0f172a', '#38bdf8'), 0x0369a1),
    signMercado: mkSign(texSign('MERCADO', '#15803d', '#ffffff', 'FRESCOS & PADARIA'), 0x14532d),
    signShopping: mkSign(texSign('SHOPPING', '#0f172a', '#fb923c', 'CENTRO DE COMPRAS'), 0x7c2d12),
    signOficina: new THREE.MeshStandardMaterial({ map: texSign('OFICINA', '#f59e0b', '#0f172a', 'PEÇAS & SERVIÇOS'), roughness: 0.45 }),
    stuccoCream: new THREE.MeshStandardMaterial({ map: texStucco('#fff3d4', 10), roughness: 0.85 }),
    stuccoWhite: new THREE.MeshStandardMaterial({ map: texStucco('#f8fafc', 6), roughness: 0.78 }),
    stuccoBlue: new THREE.MeshStandardMaterial({ map: texStucco('#e0f2fe', 8), roughness: 0.82 }),
    stuccoYellow: new THREE.MeshStandardMaterial({ map: texStucco('#fde68a', 9), roughness: 0.84 }),
    stuccoPink: new THREE.MeshStandardMaterial({ map: texStucco('#fbcfe8', 9), roughness: 0.84 }),
    stuccoMint: new THREE.MeshStandardMaterial({ map: texStucco('#ecfdf5', 8), roughness: 0.78 }),
    stuccoGray: new THREE.MeshStandardMaterial({ map: texStucco('#e2e8f0', 6), roughness: 0.72 }),
    stuccoMall: new THREE.MeshStandardMaterial({ map: texStucco('#e2e8f0', 5), roughness: 0.55 }),
    orangeAccent: new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45 }),
    blueAccent: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 }),
    greenAccent: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 }),
    brownTrim: new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.7 }),
    darkSlate: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    cedar: new THREE.MeshStandardMaterial({ color: 0xa4663b, roughness: 0.72 }),
    gantry: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.4 }),
    pipeAmber: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.4 }),
    handleGold: new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.3 }),
    shutterGreen: new THREE.MeshStandardMaterial({ color: 0x2f6f4e, roughness: 0.72 }),
    shutterBlue: new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.72 }),
  };

  return mats;
}

// Atualiza emissão noturna das janelas e placas luminosas
export function setDistrictBuildingsNightFactor(nightFactor: number): void {
  if (!mats) return;
  const f = Math.max(0, Math.min(1, nightFactor));
  const winEm = f * 0.72;
  const signEm = f * 0.92;
  for (let i = 0; i < litWindowMats.length; i++) litWindowMats[i].emissiveIntensity = winEm;
  for (let i = 0; i < glowSignMats.length; i++) glowSignMats[i].emissiveIntensity = signEm;
}

// Atualiza fumaça das chaminés industriais
export function unregisterDistrictSmoke(owner: any): void {
  for (let i = activeSmoke.length - 1; i >= 0; i--) {
    if (activeSmoke[i].owner === owner) activeSmoke.splice(i, 1);
  }
}

export function updateDistrictBuildingsSmoke(t: number): void {
  for (let i = activeSmoke.length - 1; i >= 0; i--) {
    const p = activeSmoke[i];
    if (!p.mesh.parent) {
      activeSmoke.splice(i, 1);
      continue;
    }
    const u = (t * 0.22 + p.phase) % 1;
    p.mesh.position.set(
      p.baseX + u * 2.6 + Math.sin(t + p.phase * 6) * 0.25,
      p.baseY + u * 7.8,
      p.baseZ - u * 1.2,
    );
    const s = 0.6 + u * 1.5;
    p.mesh.scale.set(s, s, s);
  }
}

function addBox(parent: any, w: number, h: number, d: number, x: number, y: number, z: number, mat: any, cast = true, receive = true) {
  const m = new THREE.Mesh(getBoxGeo(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function addWin(parent: any, x: number, y: number, z: number, ry: number, w: number, h: number, M: SharedMats, warm = false, shutterHex?: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  addBox(g, w + 0.16, h + 0.16, 0.1, 0, 0, 0.02, M.trim, false, true);
  addBox(g, w, h, 0.07, 0, 0, 0.055, warm ? M.glassWarm : M.glass, false, false);
  addBox(g, 0.05, h, 0.09, 0, 0, 0.075, M.trim, false, false);
  addBox(g, w, 0.05, 0.09, 0, 0, 0.075, M.trim, false, false);
  addBox(g, w + 0.24, 0.08, 0.22, 0, -h / 2 - 0.05, 0.08, M.concrete, false, true);
  if (shutterHex !== undefined) {
    const sm = shutterHex === 0x2f6f4e ? M.shutterGreen : M.shutterBlue;
    addBox(g, w * 0.32, h, 0.07, -w / 2 - w * 0.18, 0, 0.06, sm, false, false);
    addBox(g, w * 0.32, h, 0.07, w / 2 + w * 0.18, 0, 0.06, sm, false, false);
  }
  parent.add(g);
}

function addDoor(parent: any, x: number, y: number, z: number, ry: number, w: number, h: number, M: SharedMats, doorMat: any) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  addBox(g, w + 0.18, h + 0.12, 0.12, 0, h / 2, 0.02, M.trim, false, true);
  addBox(g, w, h, 0.09, 0, h / 2, 0.055, doorMat, false, false);
  addBox(g, 0.11, 0.11, 0.14, w * 0.32, h * 0.48, 0.09, M.handleGold, false, false);
  addBox(g, w + 0.45, 0.14, 0.5, 0, 0.07, 0.26, M.concrete, false, true);
  parent.add(g);
}

function addGableRoof(parent: any, w: number, d: number, h: number, x: number, y: number, z: number, roofMat: any, overhang = 0.42) {
  const hw = d / 2 + overhang;
  const slopeLen = Math.hypot(hw, h);
  const angle = Math.atan2(h, hw);
  for (const s of [-1, 1]) {
    const slab = addBox(parent, w + overhang * 2, 0.14, slopeLen + 0.16, x, y + h / 2 + 0.05, z + s * (hw / 2), roofMat, true, true);
    slab.rotation.x = s * angle;
  }
  addBox(parent, w + overhang * 2 + 0.1, 0.18, 0.26, x, y + h + 0.04, z, roofMat, true, false);
}

function addWaterTank(parent: any, x: number, y: number, z: number, M: SharedMats, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(s);
  const cyl = new THREE.Mesh(getCylGeo(0.68, 0.56, 0.85, 12), M.waterTank);
  cyl.position.y = 0.42;
  cyl.castShadow = true;
  g.add(cyl);
  const lid = new THREE.Mesh(getCylGeo(0.73, 0.71, 0.12, 12), M.waterTank);
  lid.position.y = 0.88;
  g.add(lid);
  parent.add(g);
}

function addAC(parent: any, x: number, y: number, z: number, ry: number, M: SharedMats) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  addBox(g, 0.72, 0.5, 0.34, 0, 0, 0.17, M.stuccoGray, false, true);
  addBox(g, 0.32, 0.32, 0.04, -0.12, 0, 0.35, M.darkMetal, false, false);
  parent.add(g);
}

function addTree(parent: any, x: number, z: number, M: SharedMats, s = 1, round = true) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  const trunk = new THREE.Mesh(getCylGeo(0.16, 0.24, 1.9, 8), M.wood);
  trunk.position.y = 0.95;
  trunk.castShadow = true;
  g.add(trunk);
  if (round) {
    const c1 = new THREE.Mesh(getTreeCrownGeo(1.12), M.leafA);
    c1.position.set(0, 2.55, 0);
    c1.castShadow = true;
    g.add(c1);
    const c2 = new THREE.Mesh(getTreeCrownGeo(0.78), M.leafB);
    c2.position.set(0.55, 2.25, 0.35);
    c2.castShadow = true;
    g.add(c2);
  } else {
    const c1 = new THREE.Mesh(getConeGeo(1.05, 2.3, 8), M.leafA);
    c1.position.y = 2.4;
    c1.castShadow = true;
    g.add(c1);
    const c2 = new THREE.Mesh(getConeGeo(0.75, 1.8, 8), M.leafB);
    c2.position.y = 3.45;
    c2.castShadow = true;
    g.add(c2);
  }
  parent.add(g);
}

function addLot(parent: any, w: number, d: number, groundMat: any, M: SharedMats, fence = false) {
  addBox(parent, w, 0.14, d, 0, 0.07, 0, groundMat, false, true);
  if (fence) {
    addBox(parent, w, 0.82, 0.16, 0, 0.48, -d / 2 + 0.08, M.trim, false, true);
    addBox(parent, 0.16, 0.82, d, -w / 2 + 0.08, 0.48, 0, M.trim, false, true);
    addBox(parent, 0.16, 0.82, d, w / 2 - 0.08, 0.48, 0, M.trim, false, true);
    addBox(parent, w * 0.35, 0.82, 0.16, -w * 0.32, 0.48, d / 2 - 0.08, M.trim, false, true);
    addBox(parent, w * 0.35, 0.82, 0.16, w * 0.32, 0.48, d / 2 - 0.08, M.trim, false, true);
    addBox(parent, w * 0.24, 0.9, 0.08, 0, 0.5, d / 2 - 0.08, M.darkMetal, false, false);
  }
}

// ---------- 16 construtores (em coordenadas locais, frente em +Z) ----------

function mkColonial(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 10.6, 10.6, M.grass, M, true);
  addBox(g, 6.8, 3.3, 5.6, 0, 1.8, -1.1, M.stuccoCream);
  addBox(g, 6.9, 0.4, 5.7, 0, 0.34, -1.1, M.darkConcrete);
  addBox(g, 6.8, 0.22, 1.9, 0, 0.25, 2.55, M.sidewalk, false, true);
  for (const px of [-3.0, -1.0, 1.0, 3.0]) addBox(g, 0.2, 2.5, 0.2, px, 1.62, 3.25, M.trim);
  const porch = addBox(g, 7.2, 0.14, 2.3, 0, 3.0, 2.65, M.roofRed);
  porch.rotation.x = 0.22;
  addGableRoof(g, 6.8, 5.6, 2.1, 0, 3.45, -1.1, M.roofRed);
  addBox(g, 0.6, 1.6, 0.6, -2.0, 4.9, -2.3, M.brickWarm);
  addDoor(g, -1.6, 0.14, 1.72, 0, 1.05, 2.05, M, M.wood);
  addWin(g, 1.4, 1.85, 1.72, 0, 1.25, 1.15, M, true, 0x2f6f4e);
  addWin(g, 3.42, 1.85, -1.1, Math.PI / 2, 1.2, 1.1, M, false);
  addWin(g, -3.42, 1.85, -1.1, -Math.PI / 2, 1.2, 1.1, M, false);
  addBox(g, 1.5, 0.05, 2.0, -1.6, 0.16, 4.2, M.concrete, false, true);
  addTree(g, 3.6, 3.2, M, 0.72, true);
  return { group: g, natW: 10.6, natD: 10.6, natH: 5.7 };
}

function mkModern(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 10.6, 10.6, M.grass, M, true);
  addBox(g, 7.6, 3.1, 5.2, -0.4, 1.7, -1.0, M.stuccoWhite);
  addBox(g, 5.0, 2.8, 4.4, 1.2, 4.55, -0.6, M.stuccoWhite);
  addBox(g, 2.2, 2.8, 0.18, -0.6, 4.55, 1.65, M.cedar);
  addBox(g, 8.2, 0.28, 5.8, -0.4, 3.28, -1.0, M.darkSlate);
  addBox(g, 5.6, 0.28, 5.0, 1.2, 6.02, -0.6, M.darkSlate);
  addBox(g, 3.4, 0.12, 3.2, -2.5, 2.55, 2.2, M.darkSlate);
  addBox(g, 0.16, 2.4, 0.16, -4.0, 1.35, 3.6, M.darkSlate);
  addWin(g, 1.8, 1.75, 1.62, 0, 2.8, 1.85, M, true);
  addWin(g, 2.1, 4.55, 1.62, 0, 2.3, 1.3, M, true);
  addDoor(g, -1.6, 0.14, 1.62, 0, 1.1, 2.25, M, M.darkSlate);
  for (const sx of [-0.1, 1.4, 2.9]) {
    const sp = addBox(g, 1.25, 0.08, 1.85, sx, 6.3, -0.8, M.solar, false, false);
    sp.rotation.x = 0.22;
  }
  addBox(g, 3.2, 0.05, 4.0, -2.5, 0.16, 2.8, M.concrete, false, true);
  return { group: g, natW: 10.6, natD: 10.6, natH: 6.3 };
}

function mkBrickHouse(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 10.6, 10.6, M.grass, M, true);
  addBox(g, 6.6, 3.2, 5.8, -0.5, 1.75, -0.8, M.brickWarm);
  addGableRoof(g, 6.6, 5.8, 1.9, -0.5, 3.36, -0.8, M.roofSlate);
  addBox(g, 1.6, 1.4, 1.6, -2.1, 4.0, -2.0, M.concrete);
  addWaterTank(g, -2.1, 4.7, -2.0, M, 0.9);
  addDoor(g, -2.0, 0.14, 2.12, 0, 1.0, 2.0, M, M.blueAccent);
  addWin(g, 0.9, 1.85, 2.12, 0, 1.35, 1.15, M, true, 0x1e40af);
  addWin(g, 2.82, 1.85, -0.8, Math.PI / 2, 1.25, 1.1, M, true);
  addTree(g, 3.7, 2.8, M, 0.85, false);
  return { group: g, natW: 10.6, natD: 10.6, natH: 5.6 };
}

function mkSobrado(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 10.6, 10.6, M.grass, M, true);
  addBox(g, 7.6, 6.2, 6.2, 0, 3.24, -0.6, M.stuccoBlue);
  addBox(g, 7.9, 0.28, 6.5, 0, 3.25, -0.6, M.trim);
  addBox(g, 3.8, 0.18, 1.35, 0, 3.35, 3.05, M.concrete);
  addBox(g, 3.8, 0.1, 0.1, 0, 4.28, 3.68, M.darkMetal);
  for (let bx = -1.75; bx <= 1.76; bx += 0.44) addBox(g, 0.05, 0.9, 0.05, bx, 3.84, 3.68, M.darkMetal, false, false);
  const hip = new THREE.Mesh(getConeGeo(5.6, 2.2, 4), M.roofRed);
  hip.rotation.y = Math.PI / 4;
  hip.scale.set(1.06, 1, 0.9);
  hip.position.set(0, 7.45, -0.6);
  hip.castShadow = true;
  g.add(hip);
  addWaterTank(g, 2.2, 6.55, -2.0, M, 0.75);
  addBox(g, 2.8, 2.3, 0.14, -1.9, 1.3, 2.54, M.corrRoof, false, true);
  addDoor(g, 1.8, 0.14, 2.54, 0, 1.05, 2.1, M, M.wood);
  addWin(g, -2.1, 4.85, 2.52, 0, 1.2, 1.2, M, true);
  addWin(g, 0, 4.65, 2.52, 0, 1.5, 1.7, M, true);
  addWin(g, 2.1, 4.85, 2.52, 0, 1.2, 1.2, M, true);
  addAC(g, 3.82, 4.4, -1.2, Math.PI / 2, M);
  return { group: g, natW: 10.6, natD: 10.6, natH: 8.6 };
}

function mkTownhouse(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 11.4, 10.6, M.grass, M, false);
  const walls = [M.stuccoYellow, M.stuccoPink];
  const doors = [M.greenAccent, M.orangeAccent];
  for (let i = 0; i < 2; i++) {
    const sx = i === 0 ? -2.65 : 2.65;
    addBox(g, 5.1, 5.4, 6.2, sx, 2.84, -0.5, walls[i]);
    addBox(g, 5.25, 0.22, 6.35, sx, 2.95, -0.5, M.trim);
    addGableRoof(g, 4.9, 6.2, 1.5, sx, 5.56, -0.5, M.roofBrown, 0.28);
    addDoor(g, sx + (i === 0 ? -0.9 : 0.9), 0.14, 2.62, 0, 1.0, 2.0, M, doors[i]);
    addWin(g, sx + (i === 0 ? 1.0 : -1.0), 1.65, 2.62, 0, 1.15, 1.05, M, true);
    addWin(g, sx - 1.0, 4.25, 2.62, 0, 1.1, 1.1, M, true);
    addWin(g, sx + 1.0, 4.25, 2.62, 0, 1.1, 1.1, M, true);
    addBox(g, 4.8, 0.05, 2.6, sx, 0.16, 3.8, M.sidewalk, false, true);
  }
  addTree(g, 0, 3.8, M, 0.65, true);
  return { group: g, natW: 11.4, natD: 10.6, natH: 7.2 };
}

function mkCondo(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 13.0, 10.6, M.concrete, M, false);
  addBox(g, 11.4, 13.2, 7.6, 0, 6.74, -0.8, M.stuccoWhite);
  addBox(g, 0.8, 13.3, 7.82, -5.1, 6.74, -0.8, M.blueAccent);
  addBox(g, 0.8, 13.3, 7.82, 5.1, 6.74, -0.8, M.blueAccent);
  addBox(g, 11.8, 0.65, 8.0, 0, 13.5, -0.8, M.blueAccent);
  addBox(g, 3.2, 2.1, 2.8, 0, 14.6, -1.2, M.stuccoWhite);
  addWaterTank(g, 3.2, 13.8, -2.0, M, 1.15);
  addWaterTank(g, 1.4, 13.8, -2.0, M, 1.15);
  for (let fl = 0; fl < 4; fl++) {
    const y = 2.6 + fl * 3.0;
    for (const bx of [-3.1, 0, 3.1]) {
      addWin(g, bx, y, 3.02, 0, 1.9, 1.35, M, (fl + Math.abs(bx)) % 2 < 1);
      addBox(g, 2.35, 0.14, 0.9, bx, y - 0.78, 3.45, M.concrete, false, true);
      addBox(g, 2.35, 0.75, 0.08, bx, y - 0.35, 3.86, M.glassCurtain, false, false);
      addWin(g, bx, y, -4.62, Math.PI, 1.6, 1.2, M, false);
    }
  }
  addBox(g, 2.1, 2.3, 1.9, 0, 1.29, 4.1, M.stuccoWhite);
  addBox(g, 2.4, 0.2, 2.2, 0, 2.5, 4.1, M.blueAccent);
  addWin(g, 0, 1.55, 5.06, 0, 1.4, 0.85, M, true);
  addTree(g, -4.9, 4.1, M, 0.7, true);
  addTree(g, 4.9, 4.1, M, 0.7, true);
  return { group: g, natW: 13.0, natD: 10.6, natH: 15.6 };
}

function mkBakery(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 10.6, 10.4, M.sidewalk, M, false);
  addBox(g, 8.6, 4.8, 6.8, 0, 2.54, -1.1, M.stuccoCream);
  addBox(g, 8.9, 0.45, 7.1, 0, 5.08, -1.1, M.brownTrim);
  addBox(g, 6.8, 1.25, 0.28, 0, 4.15, 2.44, M.signPadaria, false, false);
  const aw = addBox(g, 8.1, 0.14, 1.85, 0, 2.75, 3.1, M.awningRed);
  aw.rotation.x = 0.28;
  addBox(g, 4.6, 2.1, 0.12, -1.2, 1.35, 2.34, M.glassWarm, false, false);
  addDoor(g, 2.6, 0.14, 2.34, 0, 1.15, 2.2, M, M.wood);
  for (const tx of [-2.4, 0.2]) {
    const pole = new THREE.Mesh(getCylGeo(0.05, 0.05, 2.0, 6), M.darkMetal);
    pole.position.set(tx, 1.14, 4.0); g.add(pole);
    const tbl = new THREE.Mesh(getCylGeo(0.55, 0.55, 0.08, 10), M.woodLight);
    tbl.position.set(tx, 0.85, 4.0); g.add(tbl);
    const umb = new THREE.Mesh(getConeGeo(1.05, 0.48, 8), M.awningRed);
    umb.position.set(tx, 2.18, 4.0); umb.castShadow = true; g.add(umb);
  }
  addAC(g, 4.32, 3.8, -1.2, Math.PI / 2, M);
  return { group: g, natW: 10.6, natD: 10.4, natH: 5.3 };
}

function mkPharmacyCafe(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 11.4, 10.4, M.sidewalk, M, false);
  addBox(g, 5.2, 5.0, 7.0, -2.7, 2.64, -1.0, M.stuccoMint);
  addBox(g, 4.9, 1.05, 0.28, -2.7, 4.35, 2.64, M.signFarmacia, false, false);
  addBox(g, 3.8, 2.2, 0.12, -2.7, 1.4, 2.54, M.glassWarm, false, false);
  addBox(g, 5.2, 0.24, 1.2, -2.7, 2.95, 3.05, M.greenAccent);
  addBox(g, 0.15, 0.7, 0.25, -5.45, 3.8, 2.2, M.signFarmacia, false, false);
  addBox(g, 0.15, 0.25, 0.7, -5.45, 3.8, 2.2, M.signFarmacia, false, false);

  addBox(g, 5.2, 4.5, 7.0, 2.7, 2.39, -1.0, M.brickWarm);
  addBox(g, 4.8, 1.0, 0.28, 2.7, 3.9, 2.64, M.signCafe, false, false);
  addBox(g, 3.6, 2.1, 0.12, 2.7, 1.35, 2.54, M.glassWarm, false, false);
  const cAw = addBox(g, 4.8, 0.12, 1.3, 2.7, 2.6, 3.1, M.awningCafe);
  cAw.rotation.x = 0.26;
  return { group: g, natW: 11.4, natD: 10.4, natH: 5.2 };
}

function mkGallery(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 11.4, 10.4, M.sidewalk, M, false);
  addBox(g, 9.6, 10.4, 7.6, 0, 5.34, -0.8, M.stuccoGray);
  addBox(g, 9.9, 0.55, 7.9, 0, 10.65, -0.8, M.blueAccent);
  addBox(g, 8.2, 2.5, 0.14, 0, 1.48, 3.04, M.glassWarm, false, false);
  addBox(g, 9.8, 0.3, 1.6, 0, 3.05, 3.55, M.blueAccent);
  for (let fl = 0; fl < 2; fl++) {
    const y = 5.1 + fl * 3.1;
    for (const wx of [-3.1, 0, 3.1]) {
      addWin(g, wx, y, 3.04, 0, 2.2, 1.5, M, fl === 0);
      addAC(g, wx + 1.1, y - 1.1, 3.04, 0, M);
    }
  }
  addBox(g, 0.32, 4.2, 1.15, 5.35, 6.2, 2.5, M.signGaleria, true, false);
  addWaterTank(g, -3.2, 10.9, -2.2, M, 1.0);
  return { group: g, natW: 11.4, natD: 10.4, natH: 11.0 };
}

function mkMarket(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 14.5, 11.4, M.parking, M, false);
  addBox(g, 13.0, 5.6, 6.8, 0, 2.94, -1.9, M.stuccoWhite);
  addBox(g, 13.3, 1.4, 0.35, 0, 5.3, 1.65, M.greenAccent);
  addBox(g, 8.2, 1.35, 0.42, 0, 5.3, 1.72, M.signMercado, false, false);
  addBox(g, 5.0, 2.6, 0.2, 0, 1.44, 1.54, M.glassWarm, false, false);
  addBox(g, 6.2, 0.22, 1.7, 0, 2.9, 2.35, M.greenAccent);
  for (const rx of [-3.5, 0, 3.5]) addBox(g, 1.8, 0.95, 1.4, rx, 6.2, -2.4, M.metal, false, false);
  return { group: g, natW: 14.5, natD: 11.4, natH: 6.7 };
}

function mkMall(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 15.6, 11.6, M.sidewalk, M, false);
  addBox(g, 14.2, 8.4, 8.2, 0, 4.34, -0.8, M.stuccoMall);
  addBox(g, 10.6, 6.2, 0.25, 0, 4.2, 3.4, M.glassCurtain, false, false);
  const sky = new THREE.Mesh(getCylGeo(2.6, 2.6, 11.2, 12, true), M.glassCurtain);
  sky.rotation.z = Math.PI / 2;
  sky.rotation.y = Math.PI / 2;
  sky.scale.set(1, 0.42, 1);
  sky.position.set(0, 8.55, -0.8);
  g.add(sky);
  addBox(g, 9.2, 0.42, 2.6, 0, 3.1, 4.45, M.orangeAccent);
  addBox(g, 8.0, 1.35, 0.32, 0, 7.8, 3.56, M.signShopping, false, false);
  addBox(g, 1.1, 5.2, 0.45, -6.4, 2.74, 4.4, M.orangeAccent);
  addBox(g, 0.9, 1.2, 0.5, -6.4, 4.6, 4.4, M.trim);
  addTree(g, 6.5, 4.1, M, 0.78, true);
  return { group: g, natW: 15.6, natD: 11.6, natH: 9.7 };
}

function mkWarehouse(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 14.0, 10.8, M.darkConcrete, M, false);
  addBox(g, 12.2, 6.0, 7.6, 0, 3.14, -0.9, M.corrWall);
  const arch = new THREE.Mesh(getCylGeo(3.9, 3.9, 12.4, 14, true), M.corrRoof);
  arch.rotation.z = Math.PI / 2;
  arch.rotation.y = Math.PI / 2;
  arch.scale.set(1, 0.28, 1);
  arch.position.set(0, 6.14, -0.9);
  arch.castShadow = true;
  g.add(arch);
  for (const dx of [-3.2, 3.2]) {
    addBox(g, 3.2, 3.4, 0.16, dx, 2.25, 2.94, M.darkMetal, false, true);
    addBox(g, 3.4, 0.32, 0.22, dx, 0.72, 3.0, M.hazard, false, false);
    addBox(g, 3.6, 0.22, 1.3, dx, 4.15, 3.55, M.corrRoof);
  }
  addBox(g, 12.2, 0.75, 1.5, 0, 0.51, 3.65, M.concrete, false, true);
  for (const [px, py, pz] of [[-0.4, 1.25, 3.7], [0.55, 1.25, 3.7], [0.05, 1.9, 3.7]]) {
    addBox(g, 0.75, 0.65, 0.75, px, py, pz, M.woodLight, false, true);
  }
  return { group: g, natW: 14.0, natD: 10.8, natH: 7.3 };
}

function mkFactory(M: SharedMats, seed: number, owner: any) {
  const g = new THREE.Group();
  addLot(g, 14.0, 10.8, M.darkConcrete, M, false);
  addBox(g, 12.0, 6.0, 8.2, 0, 3.14, -0.4, M.brickFactory);
  for (let i = -1; i <= 1; i++) {
    const sx = i * 3.8;
    const saw = addBox(g, 3.6, 1.85, 8.0, sx, 6.85, -0.4, M.corrRoof);
    saw.rotation.z = 0.28;
    addBox(g, 0.14, 1.2, 7.6, sx - 1.75, 6.75, -0.4, M.glassCurtain, false, false);
  }
  for (const wx of [-4.0, -1.3, 1.3, 4.0]) addBox(g, 1.9, 2.2, 0.12, wx, 3.6, 3.74, M.glass, false, false);
  const stackMat = M.brickWarm;
  const smokeMat = getSmokeMat();
  for (const cx of [-4.2, -1.8]) {
    const stack = new THREE.Mesh(getCylGeo(0.58, 0.88, 12.8, 12), stackMat);
    stack.position.set(cx, 8.2, -3.6);
    stack.castShadow = true;
    g.add(stack);
    for (const sy of [11.6, 13.0]) {
      const band = new THREE.Mesh(getCylGeo(0.64, 0.67, 0.65, 12), M.trim);
      band.position.set(cx, sy, -3.6);
      g.add(band);
    }
    for (let s = 0; s < 3; s++) {
      const puff = new THREE.Mesh(getSphereGeo(0.62 + s * 0.24, 8), smokeMat);
      puff.userData.isSmoke = true;
      puff.position.set(cx, 15.0 + s * 1.5, -3.6);
      g.add(puff);
      activeSmoke.push({ mesh: puff, owner: owner || g, baseX: cx, baseY: 14.8, baseZ: -3.6, phase: (seed * 0.13 + s * 0.33 + (cx > -3 ? 0.45 : 0)) % 1 });
    }
  }
  const pipe = new THREE.Mesh(getCylGeo(0.28, 0.28, 6.2, 8), M.pipeAmber);
  pipe.position.set(6.4, 3.5, 0.6);
  pipe.castShadow = true;
  g.add(pipe);
  return { group: g, natW: 14.0, natD: 10.8, natH: 14.6 };
}

function mkSilos(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 11.4, 10.6, M.darkConcrete, M, false);
  for (const sx of [-3.2, 0, 3.2]) {
    const body = new THREE.Mesh(getCylGeo(1.42, 1.42, 8.6, 16), M.corrSilo);
    body.position.set(sx, 4.44, -0.8);
    body.castShadow = true;
    g.add(body);
    const cone = new THREE.Mesh(getConeGeo(1.48, 1.8, 16), M.metal);
    cone.position.set(sx, 9.64, -0.8);
    cone.castShadow = true;
    g.add(cone);
  }
  addBox(g, 8.0, 0.25, 1.1, 0, 9.0, -0.8, M.darkMetal);
  for (const [lx, lz] of [[-1.0, 2.8], [1.0, 2.8], [-1.0, 4.2], [1.0, 4.2]]) {
    addBox(g, 0.22, 6.2, 0.22, lx, 3.24, lz, M.darkMetal);
  }
  const tank = new THREE.Mesh(getCylGeo(1.6, 1.5, 2.4, 14), M.waterTank);
  tank.position.set(0, 7.4, 3.5);
  tank.castShadow = true;
  g.add(tank);
  return { group: g, natW: 11.4, natD: 10.6, natH: 10.5 };
}

function mkWorkshop(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 11.0, 10.6, M.asphalt, M, false);
  addBox(g, 9.2, 4.6, 6.8, 0, 2.44, -1.2, M.brickDark);
  addBox(g, 9.5, 0.4, 7.1, 0, 4.86, -1.2, M.darkMetal);
  addBox(g, 6.8, 1.0, 0.24, 0, 4.2, 2.34, M.signOficina, false, false);
  addBox(g, 4.2, 2.9, 0.14, -1.8, 1.59, 2.24, M.corrRoof, false, true);
  addBox(g, 2.4, 1.8, 0.14, 2.4, 1.9, 2.24, M.glass, false, false);
  for (const [bx, bz, mat] of [[3.8, 3.4, M.blueAccent], [4.5, 3.4, M.orangeAccent], [4.15, 4.0, M.gantry]] as const) {
    const b = new THREE.Mesh(getCylGeo(0.32, 0.32, 0.95, 10), mat);
    b.position.set(bx, 0.62, bz);
    b.castShadow = true;
    g.add(b);
  }
  return { group: g, natW: 11.0, natD: 10.6, natH: 5.1 };
}

function mkContainerYard(M: SharedMats) {
  const g = new THREE.Group();
  addLot(g, 13.0, 10.6, M.darkConcrete, M, false);
  const cMats = [M.blueAccent, M.orangeAccent, M.greenAccent, M.darkMetal, M.corrWall];
  const specs = [
    [-2.4, 1.25, -2.0, 0],
    [-2.4, 3.65, -2.0, 1],
    [-2.4, 1.25, 1.6, 4],
    [2.6, 1.25, -2.0, 2],
    [2.6, 3.65, -2.0, 0],
  ];
  for (const [cx, cy, cz, mi] of specs) {
    addBox(g, 4.6, 2.35, 2.2, cx, cy, cz, cMats[mi]);
  }
  for (const gx of [-5.2, 5.2]) {
    addBox(g, 0.38, 7.6, 0.38, gx, 3.94, -2.0, M.gantry);
    addBox(g, 0.38, 7.6, 0.38, gx, 3.94, 1.6, M.gantry);
  }
  addBox(g, 10.9, 0.55, 0.55, 0, 7.8, -2.0, M.gantry);
  addBox(g, 10.9, 0.55, 0.55, 0, 7.8, 1.6, M.gantry);
  addBox(g, 0.65, 0.5, 4.1, 0.6, 7.55, -0.2, M.darkMetal);
  return { group: g, natW: 13.0, natD: 10.6, natH: 8.1 };
}

/**
 * Constrói uma variante procedural detalhada para uma construção de distrito.
 * O grupo retornado fica centralizado em (0, 0, 0) com a frente voltada para +Z,
 * escalado para caber exatamente na footprint `(targetW, targetD)` do lote.
 */

function mergeStaticMeshesByMaterial(root: any): void {
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<any, { geos: any[]; cast: boolean; receive: boolean }>();
  const toRemove: any[] = [];
  const tmpMat = new THREE.Matrix4();

  root.traverse((obj: any) => {
    if (!obj.isMesh || obj.userData?.isSmoke || !obj.geometry || !obj.material) return;
    if (Array.isArray(obj.material)) return;
    let b = buckets.get(obj.material);
    if (!b) {
      b = { geos: [], cast: false, receive: false };
      buckets.set(obj.material, b);
    }
    const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
    tmpMat.multiplyMatrices(invRoot, obj.matrixWorld);
    g.applyMatrix4(tmpMat);
    if (obj.castShadow) b.cast = true;
    if (obj.receiveShadow) b.receive = true;
    b.geos.push(g);
    toRemove.push(obj);
  });

  if (buckets.size === 0) return;
  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }

  for (const [mat, b] of buckets) {
    if (b.geos.length === 0) continue;
    let total = 0;
    for (const g of b.geos) total += g.attributes.position.count;
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    let off = 0;
    for (const g of b.geos) {
      const pa = g.attributes.position;
      const na = g.attributes.normal;
      const ua = g.attributes.uv;
      pos.set(pa.array, off * 3);
      if (na) nor.set(na.array, off * 3);
      if (ua) uv.set(ua.array, off * 2);
      off += pa.count;
      g.dispose();
    }
    const mergedGeo = new THREE.BufferGeometry();
    mergedGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    mergedGeo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    mergedGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    mergedGeo.userData.shared = false;
    const mergedMesh = new THREE.Mesh(mergedGeo, mat);
    mergedMesh.castShadow = b.cast;
    mergedMesh.receiveShadow = b.receive;
    root.add(mergedMesh);
  }
}

export function buildDistrictConstruction(
  type: string,
  gx: number,
  gz: number,
  targetW: number,
  targetD: number,
  targetH?: number,
  smokeOwner?: any,
): any | null {
  const M = ensureMats();
  const pick = Math.floor(hash2(gx, gz, 913) * 100);
  let res: { group: any; natW: number; natD: number; natH: number } | null = null;

  if (type === 'casa') {
    const v = pick % 3;
    res = v === 0 ? mkColonial(M) : v === 1 ? mkModern(M) : mkBrickHouse(M);
  } else if (type === 'sobrado') {
    const v = pick % 3;
    res = v === 0 ? mkSobrado(M) : v === 1 ? mkTownhouse(M) : mkCondo(M);
  } else if (type === 'loja') {
    const v = pick % 3;
    res = v === 0 ? mkBakery(M) : v === 1 ? mkPharmacyCafe(M) : mkGallery(M);
  } else if (type === 'mercado') {
    res = pick % 2 === 0 ? mkMarket(M) : mkMall(M);
  } else if (type === 'galpao') {
    const v = pick % 3;
    res = v === 0 ? mkWarehouse(M) : v === 1 ? mkWorkshop(M) : mkContainerYard(M);
  } else if (type === 'fabrica') {
    res = pick % 2 === 0 ? mkFactory(M, pick, smokeOwner) : mkSilos(M);
  }

  if (!res) return null;
  const sx = targetW / res.natW;
  const sz = targetD / res.natD;
  const sy = targetH && targetH > 0
    ? Math.min(1.85, Math.max(0.55, targetH / res.natH))
    : Math.min(1.18, Math.max(0.78, (sx + sz) * 0.5));
  mergeStaticMeshesByMaterial(res.group);
  res.group.scale.set(sx, sy, sz);
  res.group.name = 'district-building';
  return res.group;
}

/**
 * Versão LOD procedural ultra-leve (1–3 malhas, sem fumaça nem sombra)
 * para anéis distantes (level < 2), substituindo os GLBs *-lod.glb.
 */
export function buildDistrictConstructionLod(
  type: string,
  gx: number,
  gz: number,
  targetW: number,
  targetD: number,
  targetH?: number,
): any | null {
  const M = ensureMats();
  const h = targetH && targetH > 0 ? targetH : 7.5;
  const pick = Math.floor(hash2(gx, gz, 913) * 100);
  const g = new THREE.Group();
  g.name = 'district-building-lod';

  const body = (w: number, hh: number, d: number, y: number, mat: any) => {
    const m = new THREE.Mesh(getBoxGeo(w, hh, d), mat);
    m.position.set(0, y, 0);
    g.add(m);
    return m;
  };

  if (type === 'casa') {
    const wallMat = pick % 3 === 2 ? M.brickWarm : M.concrete;
    const roofH = Math.min(2.2, h * 0.34);
    const bodyH = Math.max(2.2, h - roofH);
    body(targetW, bodyH, targetD, bodyH / 2, wallMat);
    const roof = new THREE.Mesh(getConeGeo(Math.max(targetW, targetD) * 0.78, roofH, 4), M.roofRed);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, bodyH + roofH / 2, 0);
    g.add(roof);
  } else if (type === 'sobrado') {
    const wallMat = pick % 3 === 1 ? M.brickWarm : M.concrete;
    const roofH = Math.min(2.0, h * 0.22);
    const bodyH = Math.max(3.6, h - roofH);
    body(targetW, bodyH, targetD, bodyH / 2, wallMat);
    const roof = new THREE.Mesh(getConeGeo(Math.max(targetW, targetD) * 0.78, roofH, 4), pick % 2 === 0 ? M.roofBrown : M.roofSlate);
    roof.rotation.y = Math.PI / 4;
    roof.position.set(0, bodyH + roofH / 2, 0);
    g.add(roof);
  } else if (type === 'loja') {
    body(targetW, h, targetD, h / 2, M.concrete);
    const band = new THREE.Mesh(getBoxGeo(targetW * 1.03, 0.7, targetD * 1.03), pick % 2 === 0 ? M.roofRed : M.glass);
    band.position.set(0, Math.min(3.4, h * 0.45), 0);
    g.add(band);
  } else if (type === 'mercado') {
    const bodyH = Math.max(4.0, h * 0.78);
    body(targetW, bodyH, targetD, bodyH / 2, pick % 2 === 0 ? M.concrete : M.glassCurtain);
    body(targetW * 1.04, h - bodyH, targetD * 1.04, bodyH + (h - bodyH) / 2, M.roofSlate);
  } else if (type === 'galpao') {
    const bodyH = Math.max(4.2, h * 0.8);
    body(targetW, bodyH, targetD, bodyH / 2, M.metal);
    body(targetW * 1.03, h - bodyH, targetD * 1.03, bodyH + (h - bodyH) / 2, M.darkMetal);
  } else if (type === 'fabrica') {
    const bodyH = Math.max(5.0, h * 0.76);
    body(targetW, bodyH, targetD, bodyH / 2, M.brickFactory);
    body(targetW * 1.02, h - bodyH, targetD * 1.02, bodyH + (h - bodyH) / 2, M.darkMetal);
    const chim = new THREE.Mesh(getCylGeo(0.55, 0.72, h * 0.55, 8), M.darkConcrete);
    chim.position.set(targetW * 0.28, h + h * 0.16, -targetD * 0.25);
    g.add(chim);
  } else {
    return null;
  }

  return g;
}
