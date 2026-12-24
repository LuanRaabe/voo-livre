// Folha de poses das 3 aves: renderiza por software (z-buffer +
// iluminação por vértice) o modelo REAL do jogo — createBirdModel +
// playerPose — em grade de poses/ângulos, pra conferir artefato de
// malha, segmentação, olho e dobra de asa antes de publicar, sem
// depender de navegador/WebGL.
// Uso: bun tools/pose-preview/render.ts <a|b|c> <saida.ppm>
//   a: pousado+planeio × frente/3-4D/3-4E/lado/cima/costas
//   b: 10 poses × 3/4 direito    c: 10 poses × frente
import { writeFileSync } from 'fs';

const THREE_PATH = process.env.THREE_PATH || '/opt/hatch-image/three/three.min.js';
require(THREE_PATH); // o build UMD publica globalThis.THREE
const THREE = (globalThis as any).THREE;

const { SPECIES } = await import('../../src/birds/species');
const { createBirdModel } = await import('../../src/birds/birdModel');
const { playerPose } = await import('../../src/birds/animation');

const VIEWS: Record<string, { az: number; el: number }> = {
  frente: { az: 0, el: 8 }, '34D': { az: 38, el: 16 }, '34E': { az: -38, el: 16 },
  lado: { az: 90, el: 8 }, cima: { az: 0, el: 82 }, costas: { az: 180, el: 14 },
};
const LANDED = ['pousado', 'andando', 'cocando', 'dormindo', 'nadando', 'olhando'];

function poseFor(name: string): any {
  const base = {
    mode: 'flying' as const, flapping: false, bank: 0, flare: 0,
    crouch: 0, burst: 0, burstProgress: 0, startle: 0, squash: 0,
    legStep: 0, peck: 0, speed: 16,
  };
  switch (name) {
    case 'pousado': return playerPose({ ...base, mode: 'landed' });
    case 'andando': return playerPose({ ...base, mode: 'landed', groundSpeed: 2.4, walkPhase: 1.1 });
    case 'cocando': return playerPose({ ...base, mode: 'landed', idlePose: { wingLiftR: 1, headDrop: 0.32, headYaw: 0.7, fold: 0.55 } });
    case 'dormindo': return playerPose({ ...base, mode: 'landed', idlePose: { sleep: 1, eyeClose: 1, headDrop: 0.3, fluff: 0.7 } });
    case 'nadando': return playerPose({ ...base, mode: 'landed', swimming: true, groundSpeed: 1.6, walkPhase: 0.8 });
    case 'planeio': return playerPose({ ...base, flapAmount: 0 });
    case 'batendo': return playerPose({ ...base, flapAmount: 1 });
    case 'flare': return playerPose({ ...base, mode: 'landing', flare: 1, flapAmount: 1 });
    case 'decolagem': return playerPose({ ...base, burst: 1, burstProgress: 0.25, flapAmount: 1 });
    case 'susto': return playerPose({ ...base, startle: 1, flapAmount: 1 });
    case 'bonk': return playerPose({ ...base, bonk: 1, flapAmount: 1 });
    case 'olhando': return playerPose({ ...base, mode: 'landed', idlePose: { headYaw: -0.85, headTilt: 0.3 } });
    default: return playerPose({ ...base, flapAmount: 0 });
  }
}

const sheet = process.argv[2] || 'a';
const outPath = process.argv[3] || '/tmp/poses.ppm';
const cells: { sp: any; pose: string; view: string }[] = [];
let cols = 6;
if (sheet === 'a') {
  for (const sp of SPECIES) for (const pose of ['pousado', 'planeio'])
    for (const view of Object.keys(VIEWS)) cells.push({ sp, pose, view });
} else {
  cols = 10;
  const view = sheet === 'c' ? 'frente' : '34D';
  const poses = ['pousado', 'batendo', 'flare', 'decolagem', 'susto',
    'bonk', 'andando', 'cocando', 'dormindo', 'nadando'];
  for (const sp of SPECIES) for (const pose of poses) cells.push({ sp, pose, view });
}
const rows = Math.ceil(cells.length / cols);
const CELL = sheet === 'a' ? 380 : 300;
const W = cols * CELL, H = rows * CELL;
const img = new Uint8Array(W * H * 3);
const zbuf = new Float32Array(W * H).fill(Infinity);
for (let i = 0; i < W * H; i++) { img[i * 3] = 238; img[i * 3 + 1] = 242; img[i * 3 + 2] = 245; }

const norm = (v: number[]) => { const l = Math.hypot(...v); return v.map(x => x / l); };
const SUN = norm([3, 5, 4]), FILL = norm([-4, 2, -3]);
const srgb = (c: number) => Math.round(255 * Math.pow(Math.max(0, Math.min(1, c)), 1 / 2.2));

function shade(nx: number, ny: number, nz: number, r: number, g: number, b: number) {
  const hemi = 0.42 + 0.22 * (ny * 0.5 + 0.5);
  const sun = Math.max(0, nx * SUN[0] + ny * SUN[1] + nz * SUN[2]) * 0.72;
  const fill = Math.max(0, nx * FILL[0] + ny * FILL[1] + nz * FILL[2]) * 0.28;
  const k = hemi + sun + fill;
  return [srgb(r * k), srgb(g * k), srgb(b * k)];
}

cells.forEach((c, ci) => {
  const model = createBirdModel(c.sp, { shadow: false });
  const landed = LANDED.includes(c.pose);
  model.group.position.y = landed ? 0.24 : 0.55;
  const pose = poseFor(c.pose);
  for (let k = 0; k < 110; k++) model.animate(2.0 + k / 60, pose, 1 / 60);
  model.group.updateMatrixWorld(true);

  const v = VIEWS[c.view];
  const az = v.az * Math.PI / 180, el = v.el * Math.PI / 180;
  const dist = ((c.pose === 'planeio' || c.pose === 'batendo') ? 2.0 : 1.62)
    * (process.env.CLOSE ? 0.52 : 1);
  const target = [0, (landed ? 0.52 : 0.55) + (process.env.CLOSE ? 0.16 : 0), 0];
  const cam = [
    target[0] + Math.sin(az) * Math.cos(el) * dist,
    target[1] + Math.sin(el) * dist,
    target[2] + Math.cos(az) * Math.cos(el) * dist];
  const fwd = norm([target[0] - cam[0], target[1] - cam[1], target[2] - cam[2]]);
  const upHint = v.el > 70 ? [0, 0, -1] : [0, 1, 0];
  const right = norm([
    fwd[1] * upHint[2] - fwd[2] * upHint[1],
    fwd[2] * upHint[0] - fwd[0] * upHint[2],
    fwd[0] * upHint[1] - fwd[1] * upHint[0]]);
  const up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0]];
  const focal = CELL / 2 / Math.tan(17 * Math.PI / 180);
  const ox = (ci % cols) * CELL, oy = Math.floor(ci / cols) * CELL;

  const project = (p: number[]) => {
    const d = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];
    const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
    const x = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
    const y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
    return [ox + CELL / 2 + x / z * focal, oy + CELL / 2 - y / z * focal, z];
  };

  // chão de referência
  const groundTris: number[][] = [];
  for (let i = 0; i < 36; i++) {
    const a1 = i / 36 * Math.PI * 2, a2 = (i + 1) / 36 * Math.PI * 2;
    groundTris.push([0, -0.02, 0, Math.cos(a1) * 0.72, -0.02, Math.sin(a1) * 0.72,
      Math.cos(a2) * 0.72, -0.02, Math.sin(a2) * 0.72]);
  }
  const drawTri = (P: number[][], C: number[][]) => {
    const [a, b, cc] = P;
    const minX = Math.max(ox, Math.floor(Math.min(a[0], b[0], cc[0])));
    const maxX = Math.min(ox + CELL - 1, Math.ceil(Math.max(a[0], b[0], cc[0])));
    const minY = Math.max(oy, Math.floor(Math.min(a[1], b[1], cc[1])));
    const maxY = Math.min(oy + CELL - 1, Math.ceil(Math.max(a[1], b[1], cc[1])));
    const den = (b[1] - cc[1]) * (a[0] - cc[0]) + (cc[0] - b[0]) * (a[1] - cc[1]);
    if (Math.abs(den) < 1e-9) return;
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const w0 = ((b[1] - cc[1]) * (x - cc[0]) + (cc[0] - b[0]) * (y - cc[1])) / den;
      const w1 = ((cc[1] - a[1]) * (x - cc[0]) + (a[0] - cc[0]) * (y - cc[1])) / den;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * a[2] + w1 * b[2] + w2 * cc[2];
      const idx = y * W + x;
      if (z >= zbuf[idx]) continue;
      zbuf[idx] = z;
      for (let ch = 0; ch < 3; ch++)
        img[idx * 3 + ch] = Math.round(w0 * C[0][ch] + w1 * C[1][ch] + w2 * C[2][ch]);
    }
  };
  for (const t of groundTris) {
    const P = [project(t.slice(0, 3)), project(t.slice(3, 6)), project(t.slice(6, 9))];
    if (P.some(p => p[2] <= 0.1)) continue;
    drawTri(P, [[205, 214, 224], [205, 214, 224], [205, 214, 224]]);
  }

  let meshIdx = 0;
  const PART_COLORS = [[0.9,0.2,0.2],[0.2,0.8,0.2],[0.2,0.2,0.9],[0.9,0.8,0.1],[0.9,0.4,0.9],
    [0.1,0.9,0.9],[1,0.5,0.1],[0.5,0.2,0.9],[0.2,0.6,0.4],[0.6,0.6,0.6],[0.3,0.3,0.3]];
  model.group.traverse((obj: any) => {
    if (!obj.isMesh) return;
    const partColor = process.env.PARTCOLORS ? PART_COLORS[meshIdx % PART_COLORS.length] : null;
    meshIdx++;
    const g = obj.geometry;
    const pa = g.attributes.position, na = g.attributes.normal, ca = g.attributes.color;
    const m = obj.matrixWorld.elements;
    const nm = new THREE.Matrix3().getNormalMatrix(obj.matrixWorld).elements;
    // Skinning (build 20): aplica ossos na CPU como o shader faz.
    let skinMats: any[] | null = null;
    if (obj.isSkinnedMesh) {
      obj.skeleton.update();
      skinMats = obj.skeleton.bones.map((_: any, bi: number) =>
        new THREE.Matrix4().fromArray(obj.skeleton.boneMatrices, bi * 16));
    }
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const vTmp = new THREE.Vector3(), vAcc = new THREE.Vector3();
    const xf = (i: number) => {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      if (skinMats) {
        vTmp.set(x, y, z).applyMatrix4(obj.bindMatrix);
        vAcc.set(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const w = sw.getComponent(i, k);
          if (!w) continue;
          vAcc.addScaledVector(
            vTmp.clone().applyMatrix4(skinMats[si.getComponent(i, k)]), w);
        }
        vAcc.applyMatrix4(obj.bindMatrixInverse).applyMatrix4(obj.matrixWorld);
        return [vAcc.x, vAcc.y, vAcc.z];
      }
      return [m[0] * x + m[4] * y + m[8] * z + m[12],
              m[1] * x + m[5] * y + m[9] * z + m[13],
              m[2] * x + m[6] * y + m[10] * z + m[14]];
    };
    const xn = (i: number) => {
      const x = na.getX(i), y = na.getY(i), z = na.getZ(i);
      return norm([nm[0] * x + nm[3] * y + nm[6] * z,
                   nm[1] * x + nm[4] * y + nm[7] * z,
                   nm[2] * x + nm[5] * y + nm[8] * z]);
    };
    for (let i = 0; i + 2 < pa.count; i += 3) {
      const P = [project(xf(i)), project(xf(i + 1)), project(xf(i + 2))];
      if (P.some(p => p[2] <= 0.1)) continue;
      // backface culling como o material FrontSide do jogo
      const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) -
                   (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]);
      if (area >= 0) continue;
      const C = [0, 1, 2].map(k => {
        const n = xn(i + k);
        if (partColor) return shade(n[0], n[1], n[2], partColor[0], partColor[1], partColor[2]);
        return shade(n[0], n[1], n[2], ca.getX(i + k), ca.getY(i + k), ca.getZ(i + k));
      });
      drawTri(P, C);
    }
  });
  console.log(c.sp.id, c.pose, c.view);
});

const header = Buffer.from(`P6\n${W} ${H}\n255\n`);
writeFileSync(outPath, Buffer.concat([header, Buffer.from(img)]));
console.log('escrito', outPath, W, 'x', H);
