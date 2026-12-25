// Único lugar que transforma JSON de chunk em malha 3D.
// Grid schema v2: cada célula de 4 m é desenhada pelo tipo explícito
// (C/V/S/X/P/A/I/M/E), com vizinhos do grid global pra marcação não
// quebrar na borda do chunk. Build 32: o mundo usa os mesmos GLBs
// do debug — kit de prédio (térreo/andar/topo) e props instanciados
// 1 draw call por asset/chunk, variante por instância (aVariant).
// Nível de detalhe por anel: 2 centro (GLB completo + sombra),
// 1 anel vizinho (GLB LOD), 0 externo (LOD de silhueta; prédio
// também é o kit LOD — build 34 apagou a caixa com fachada
// pintada em canvas, fonte única GLB em todos os anéis).
import { CONFIG, CHUNK_SIZE } from '../config';
import type { ChunkData, CityManifest } from './cityTypes';
import { Materials } from './materials';
import { hash2, benchPlacements, propRotation, buildingLayout } from './props';
import { streetNetworkFor, centerlineDashAt, crosswalkStripes } from './street';
import { instancedAssetMesh, finishInstanced } from '../assets/glbAssets';

const CS = CONFIG.cellSize, CH = CONFIG.chunkCells, N = CONFIG.cityCells;

// ---------- tiles de chão por tipo de célula ----------
let tiles: Record<string, HTMLCanvasElement> | null = null;
function makeTiles(): Record<string, HTMLCanvasElement> {
  const tile = (base: string, speckA: string, speckB: string, n: number, seed: number) => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = base; g.fillRect(0, 0, 64, 64);
    let s = seed;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < n; i++) {
      g.fillStyle = rnd() < 0.5 ? speckA : speckB;
      g.fillRect(rnd() * 64, rnd() * 64, 2 + rnd() * 5, 2 + rnd() * 4);
    }
    return c;
  };
  const grass = tile('#5da75f', 'rgba(46,120,60,.35)', 'rgba(150,210,110,.35)', 130, 11);
  const sand = tile('#eed9a4', 'rgba(205,175,110,.4)', 'rgba(255,246,214,.55)', 90, 22);
  const asphalt = tile('#4c5257', 'rgba(30,34,40,.5)', 'rgba(140,150,160,.25)', 150, 33);
  const sidewalk = tile('#d6cbb6', 'rgba(150,135,110,.3)', 'rgba(246,238,222,.5)', 60, 44);
  const plaza = tile('#dfae7c', 'rgba(190,130,80,.4)', 'rgba(250,225,190,.5)', 60, 55);
  const water = tile('#3596bd', 'rgba(20,110,160,.4)', 'rgba(140,220,240,.35)', 60, 66);
  const lot = tile('#b7ab93', 'rgba(130,115,90,.35)', 'rgba(225,215,195,.45)', 70, 77);
  const deck = tile('#9c6b47', 'rgba(120,75,45,.45)', 'rgba(205,160,115,.4)', 50, 88);
  return { C: lot, V: asphalt, S: sidewalk, X: asphalt, P: grass, A: sand, I: deck, M: water, E: plaza };
}

export interface BuiltChunk { group: any; foodMeshes: { kind: string; x: number; y: number; z: number; mesh: any }[]; }
// 2 = chunk do jogador, 1 = anel vizinho, 0 = anel externo.
export type ChunkDetail = 0 | 1 | 2;
interface Place {
  x: number; y: number; z: number;
  sx: number; sy: number; sz: number;
  rx?: number; ry?: number; rz?: number;
  variant?: number;
}

export class ChunkBuilder {
  constructor(private mats: Materials) {}
  build(data: ChunkData, manifest: CityManifest, level: ChunkDetail): BuiltChunk {
    const group = new THREE.Group();
    const ox = (data.chunk[0] * CH - N / 2) * CS;
    const oz = (data.chunk[1] * CH - N / 2) * CS;
    group.position.set(ox, 0, oz);
    const d = new THREE.Object3D();
    const net = streetNetworkFor(manifest);
    // Vizinhos do grid GLOBAL (não só do chunk): cruzamento/zebra na
    // borda do chunk desenha igual ao meio.
    const charAt = (gx: number, gz: number): string =>
      gx < 0 || gz < 0 || gx >= N || gz >= N ? '' : manifest.cells[gz * N + gx];
    const localCell = (x: number, z: number): string => data.cells[z * CH + x];

    // ---------- chão: textura desenhada célula a célula pelo tipo ----------
    if (!tiles) tiles = makeTiles();
    const S = 16; // px por célula de 4 m (canvas 512, 4 px/m)
    const c = document.createElement('canvas'); c.width = c.height = CH * S;
    const g = c.getContext('2d')!;
    const pxPerM = S / CS;
    for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) {
      const cell = localCell(x, z);
      const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
      const px = x * S, pz = z * S;
      const n = charAt(gx, gz - 1), s2 = charAt(gx, gz + 1);
      const w = charAt(gx - 1, gz), e = charAt(gx + 1, gz);
      // Build 35: sob o deck do píer o chão é o que está embaixo
      // dele (mar ou areia), não um tile marrom de "deck" a y=0 —
      // era esse tile que preenchia o vão entre estacas e fazia
      // o píer ler como massa sólida em escada.
      const tile = cell === 'I'
        ? ('M' === n || 'M' === s2 || 'M' === w || 'M' === e
            ? tiles.M : tiles.A)
        : tiles[cell] || tiles.C;
      g.drawImage(tile, px, pz, S, S);
      const v = hash2(gx, gz, 1);
      g.fillStyle = v < 0.5 ? `rgba(60,50,30,${(0.5 - v) * 0.10})` : `rgba(255,255,240,${(v - 0.5) * 0.09})`;
      g.fillRect(px, pz, S, S);
      const info = net.infoAtCell(gx, gz);

      if (cell === 'V') {
        // Sarjeta + linha de borda encostada em calçada/canteiro.
        g.fillStyle = 'rgba(20,24,30,.4)';
        if ('SP'.includes(n)) g.fillRect(px, pz, S, 2);
        if ('SP'.includes(s2)) g.fillRect(px, pz + S - 2, S, 2);
        if ('SP'.includes(w)) g.fillRect(px, pz, 2, S);
        if ('SP'.includes(e)) g.fillRect(px + S - 2, pz, 2, S);
        g.fillStyle = 'rgba(245,240,220,.75)';
        if ('SP'.includes(n)) g.fillRect(px, pz + 2, S, 1.4);
        if ('SP'.includes(s2)) g.fillRect(px, pz + S - 3.4, S, 1.4);
        if ('SP'.includes(w)) g.fillRect(px + 2, pz, 1.4, S);
        if ('SP'.includes(e)) g.fillRect(px + S - 3.4, pz, 1.4, S);
        // Linha central/divisória na fronteira entre as duas células V
        // da pista, tracejada pela coordenada global (contínua entre
        // chunks) e interrompida no cruzamento.
        if (info && !info.intersection) {
          const worldX = ox + x * CS, worldZ = oz + z * CS;
          if (e === 'V' && info.vertical) {
            const avenue = net.roadGroupSpan(gx, gz, 'z').length >= 4;
            g.fillStyle = avenue ? 'rgba(245,240,220,.85)' : 'rgba(250,200,60,.9)';
            for (let m = 0; m < CS; m += 0.5)
              if (centerlineDashAt(worldZ + m))
                g.fillRect(px + S - 1, pz + m * pxPerM, 2, 0.5 * pxPerM);
          }
          if (s2 === 'V' && info.horizontal) {
            const avenue = net.roadGroupSpan(gx, gz, 'x').length >= 4;
            g.fillStyle = avenue ? 'rgba(245,240,220,.85)' : 'rgba(250,200,60,.9)';
            for (let m = 0; m < CS; m += 0.5)
              if (centerlineDashAt(worldX + m))
                g.fillRect(px + m * pxPerM, pz + S - 1, 0.5 * pxPerM, 2);
          }
        }
      } else if (cell === 'S') {
        // Juntas da calçada + meio-fio claro do lado da pista.
        g.strokeStyle = 'rgba(130,115,90,.45)'; g.lineWidth = 1;
        g.strokeRect(px + 0.5, pz + 0.5, S - 1, S - 1);
        g.beginPath();
        g.moveTo(px + S / 2, pz); g.lineTo(px + S / 2, pz + S);
        g.moveTo(px, pz + S / 2); g.lineTo(px + S, pz + S / 2);
        g.stroke();
        if (net.isPromenadeCell(gx, gz)) {
          // Calçadão: ondas de pedra portuguesa pela coordenada global.
          g.fillStyle = 'rgba(70,90,110,.28)';
          for (let i = 0; i < S; i += 2) {
            const wave = Math.sin((gx * CS + i / pxPerM) * 0.55) * 2.2;
            g.fillRect(px + i, pz + S / 2 + wave - 1.6, 2, 3.2);
          }
        }
        g.fillStyle = 'rgba(250,246,232,.95)';
        if ('VX'.includes(n)) g.fillRect(px, pz, S, 2);
        if ('VX'.includes(s2)) g.fillRect(px, pz + S - 2, S, 2);
        if ('VX'.includes(w)) g.fillRect(px, pz, 2, S);
        if ('VX'.includes(e)) g.fillRect(px + S - 2, pz, 2, S);
        // Piso tátil amarelo na boca da zebra.
        if (n === 'X' || s2 === 'X' || w === 'X' || e === 'X') {
          g.fillStyle = '#e3b34c';
          for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
            g.fillRect(px + 3 + i * 4, pz + 3 + j * 4, 2.2, 2.2);
        }
      } else if (cell === 'P') {
        if (net.isMedianCell(gx, gz)) {
          // Canteiro: borda de meio-fio e cerca viva baixa desenhada.
          g.fillStyle = 'rgba(250,246,232,.9)';
          if ('VX'.includes(n)) g.fillRect(px, pz, S, 2);
          if ('VX'.includes(s2)) g.fillRect(px, pz + S - 2, S, 2);
          if ('VX'.includes(w)) g.fillRect(px, pz, 2, S);
          if ('VX'.includes(e)) g.fillRect(px + S - 2, pz, 2, S);
          g.fillStyle = 'rgba(38,110,52,.55)';
          g.fillRect(px + 3, pz + 3, S - 6, S - 6);
        } else if (hash2(gx, gz, 2) < 0.25) {
          for (let i = 0; i < 4; i++) {
            g.fillStyle = ['#c96f8a', '#e3b34c', '#ffffff'][i % 3];
            g.fillRect(px + 2 + hash2(gx, gz, 10 + i) * 11, pz + 2 + hash2(gx, gz, 20 + i) * 11, 1.8, 1.8);
          }
        }
      } else if (cell === 'A') {
        if (n === 'M' || w === 'M' || e === 'M') {
          g.fillStyle = 'rgba(190,160,105,.45)'; g.fillRect(px, pz, S, S);
        }
        g.fillStyle = 'rgba(170,140,90,.5)';
        for (let i = 0; i < 3; i++)
          g.fillRect(px + hash2(gx, gz, 30 + i) * 12, pz + hash2(gx, gz, 40 + i) * 12, 2.4, 1.6);
      } else if (cell === 'I') {
        // Nada desenhado: o deck é o GLB a 1,2 m; embaixo fica
        // areia/mar (build 35).
      } else if (cell === 'E') {
        g.strokeStyle = 'rgba(150,95,55,.5)'; g.lineWidth = 1;
        g.strokeRect(px + 0.5, pz + 0.5, S - 1, S - 1);
        if ((gx + gz) % 2 === 0) {
          g.fillStyle = 'rgba(255,240,210,.18)'; g.fillRect(px, pz, S, S);
        }
      } else if (cell === 'M') {
        g.fillStyle = 'rgba(255,255,255,.3)';
        g.fillRect(px + 2 + hash2(gx, gz, 5) * 7, pz + 3 + hash2(gx, gz, 6) * 9, 6, 1.6);
      } else if (cell === 'C') {
        g.strokeStyle = 'rgba(110,95,70,.35)'; g.lineWidth = 1;
        g.strokeRect(px + 0.5, pz + 0.5, S - 1, S - 1);
      }
    }
    // ---------- geometria suave: ruas diagonais e rotatórias ----------
    // A grid continua em células de 4 m (colisão, carro, pedestre), mas o
    // chão desenha pista e calçada no formato real: faixa reta ao longo
    // da diagonal e anel circular na rotatória, sem escada.
    const feat = manifest.features;
    if (feat && (feat.diagonals.length || feat.roundabouts.length)) {
      const patOf = (tile: HTMLCanvasElement) => {
        const p = g.createPattern(tile, 'repeat')!;
        const k = S / 64;
        const set = (p as any).setTransform;
        if (set) {
          try { set.call(p, new DOMMatrix([k, 0, 0, k, 0, 0])); }
          catch { set.call(p, { a: k, b: 0, c: 0, d: k, e: 0, f: 0 }); }
        }
        return p;
      };
      const patRoad = patOf(tiles.V), patWalk = patOf(tiles.S), patGrass = patOf(tiles.P);
      // Fura a pista das ruas de eixo (V/X com corrida longa) fora das
      // rotatórias: a calçada suave não pode cobrir a boca da rua.
      const noStreet = new Path2D();
      noStreet.rect(0, 0, CH * S, CH * S);
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) {
        const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
        const info = net.infoAtCell(gx, gz);
        if (!info || !'VX'.includes(info.char)) continue;
        if (!(info.vertical || info.horizontal)) continue;
        if (feat.roundabouts.some(([rx, rz]) =>
          Math.abs(gx + 0.5 - rx) <= 6 && Math.abs(gz + 0.5 - rz) <= 6)) continue;
        noStreet.rect(x * S, z * S, S, S);
      }
      const cx0 = data.chunk[0] * CH, cz0 = data.chunk[1] * CH;
      const px = (v: number) => (v - cx0) * S;
      const pz = (v: number) => (v - cz0) * S;
      const curb = 'rgba(20,24,30,.55)', edge = 'rgba(245,240,220,.75)';
      g.lineJoin = 'round';
      for (const [x0, z0, x1, z1] of feat.diagonals) {
        const ax = px(x0), az = pz(z0), bx = px(x1), bz = pz(z1);
        if (Math.max(ax, bx) < -4 * S || Math.min(ax, bx) > (CH + 4) * S ||
            Math.max(az, bz) < -4 * S || Math.min(az, bz) > (CH + 4) * S) continue;
        // Calçada em cápsula: meia-largura 3,12 células cobre até a
        // ponta das células S do contorno (centro até 2,4 + meia
        // diagonal 0,71), então a borda externa também não fica em
        // escada. Depois a pista por cima, com meio-fio.
        g.save(); g.clip(noStreet, 'evenodd');
        g.strokeStyle = patWalk; g.lineCap = 'round';
        g.lineWidth = 2 * 3.12 * S;
        g.beginPath(); g.moveTo(ax, az); g.lineTo(bx, bz); g.stroke();
        g.restore();
        const half = 1.15 * S;
        g.lineCap = 'round';
        g.strokeStyle = curb; g.lineWidth = half * 2 + 3;
        g.beginPath(); g.moveTo(ax, az); g.lineTo(bx, bz); g.stroke();
        g.strokeStyle = patRoad; g.lineWidth = half * 2;
        g.beginPath(); g.moveTo(ax, az); g.lineTo(bx, bz); g.stroke();
        const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
        const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
        const off = (1.15 - 0.18) * S;
        g.strokeStyle = edge; g.lineWidth = 1.2;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(ax + nx * off * s + ux * 0.5, az + nz * off * s + uz * 0.5);
          g.lineTo(bx + nx * off * s - ux * 0.5, bz + nz * off * s - uz * 0.5);
          g.stroke();
        }
        g.save(); g.clip(noStreet, 'evenodd');
        g.strokeStyle = 'rgba(250,200,60,.9)'; g.lineWidth = 2;
        g.setLineDash([3 * pxPerM, 3 * pxPerM]);
        g.beginPath(); g.moveTo(ax, az); g.lineTo(bx, bz); g.stroke();
        g.setLineDash([]);
        g.restore();
      }
      for (const [rcx, rcz] of feat.roundabouts) {
        const cx = px(rcx), cz = pz(rcz);
        if (cx < -8 * S || cx > (CH + 8) * S || cz < -8 * S || cz > (CH + 8) * S) continue;
        // Praça de calçada 14x14 da halo, sem cobrir as bocas das ruas.
        g.save(); g.clip(noStreet, 'evenodd');
        g.fillStyle = patWalk;
        g.fillRect(cx - 7 * S, cz - 7 * S, 14 * S, 14 * S);
        g.restore();
        // Anel de asfalto circular com meio-fio externo e interno.
        g.beginPath(); g.arc(cx, cz, 5.9 * S, 0, Math.PI * 2);
        g.strokeStyle = curb; g.lineWidth = 3; g.stroke();
        g.fillStyle = patRoad; g.fill();
        g.beginPath(); g.arc(cx, cz, 3.7 * S, 0, Math.PI * 2);
        g.strokeStyle = curb; g.lineWidth = 3; g.stroke();
        g.fillStyle = patWalk; g.fill();
        // Faixa tracejada circular no meio da pista.
        g.strokeStyle = 'rgba(250,200,60,.9)'; g.lineWidth = 2;
        g.setLineDash([3 * pxPerM, 3 * pxPerM]);
        g.beginPath(); g.arc(cx, cz, 4.8 * S, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
        // Ilha: aro de calçada e gramado no centro.
        g.fillStyle = patWalk;
        g.beginPath(); g.arc(cx, cz, 3.7 * S, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(250,246,232,.9)'; g.lineWidth = 1.4;
        g.beginPath(); g.arc(cx, cz, 3.15 * S, 0, Math.PI * 2); g.stroke();
        g.fillStyle = patGrass;
        g.beginPath(); g.arc(cx, cz, 3.15 * S, 0, Math.PI * 2); g.fill();
        for (let i = 0; i < 10; i++) {
          const a = hash2(Math.round(rcx), Math.round(rcz), 60 + i) * Math.PI * 2;
          const rr = Math.sqrt(hash2(Math.round(rcx), Math.round(rcz), 80 + i)) * 2.4 * S;
          g.fillStyle = ['#c96f8a', '#e3b34c', '#ffffff'][i % 3];
          g.fillRect(cx + Math.cos(a) * rr - 1, cz + Math.sin(a) * rr - 1, 2.2, 2.2);
        }
      }
      g.lineJoin = 'miter';
    }
    // Zebras e linhas de retenção: retângulos globais das células X,
    // desenhados por cima (listras grandes, legíveis de cima).
    const chunkRect = { minX: ox, maxX: ox + CHUNK_SIZE, minZ: oz, maxZ: oz + CHUNK_SIZE };
    const drawWorldRect = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
      g.fillRect((r.minX - ox) * pxPerM, (r.minZ - oz) * pxPerM,
        (r.maxX - r.minX) * pxPerM, (r.maxZ - r.minZ) * pxPerM);
    };
    for (const cw of net.crosswalks) {
      if (cw.rect.maxX < chunkRect.minX - 8 || cw.rect.minX > chunkRect.maxX + 8 ||
          cw.rect.maxZ < chunkRect.minZ - 8 || cw.rect.minZ > chunkRect.maxZ + 8) continue;
      if (cw.median) {
        g.fillStyle = '#cbbfa5'; // refúgio no canteiro
        drawWorldRect(cw.median);
        g.fillStyle = '#f2c230';
        drawWorldRect({
          minX: cw.median.minX + 0.4, maxX: cw.median.maxX - 0.4,
          minZ: cw.median.minZ + 0.4, maxZ: cw.median.maxZ - 0.4,
        });
      }
      g.fillStyle = 'rgba(250,250,246,.95)';
      for (const stripe of crosswalkStripes(cw)) drawWorldRect(stripe);
      for (const stop of cw.stopLines) drawWorldRect(stop.rect);
    }
    // Golas das árvores/palmeiras de rua e do canteiro.
    for (const p of data.props) {
      if (p.kind !== 'arvore' && p.kind !== 'palmeira') continue;
      const cell = localCell(Math.floor(p.x), Math.floor(p.z));
      if (cell !== 'S' && cell !== 'P' && cell !== 'E') continue;
      g.fillStyle = 'rgba(101,72,45,.85)';
      g.fillRect(p.x * S - 5, p.z * S - 5, 10, 10);
      g.strokeStyle = 'rgba(250,246,232,.8)'; g.lineWidth = 1.4;
      g.strokeRect(p.x * S - 5, p.z * S - 5, 10, 10);
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE),
      new THREE.MeshLambertMaterial({ map: tex }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(CHUNK_SIZE / 2, 0, CHUNK_SIZE / 2);
    ground.receiveShadow = true; ground.name = 'chunk-ground';
    group.add(ground);

    // ---------- água animada + espuma (células M / areia encostada) ----------
    const waterCells: [number, number][] = [], foamCells: [number, number][] = [];
    const pierCells: [number, number][] = [];
    for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++) {
      const cell = localCell(x, z);
      // Água animada também sob o deck sobre o mar (build 35):
      // célula I encostada em M é píer sobre água, não sobre areia.
      const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
      const pierOverSea = cell === 'I' &&
        (charAt(gx, gz - 1) === 'M' || charAt(gx - 1, gz) === 'M' ||
         charAt(gx + 1, gz) === 'M');
      if (cell === 'M' || pierOverSea) waterCells.push([x, z]);
      if (cell === 'A' && charAt(data.chunk[0] * CH + x, data.chunk[1] * CH + z - 1) === 'M')
        foamCells.push([x, z]);
      if (cell === 'I') pierCells.push([x, z]);
    }
    if (waterCells.length) {
      const planes = waterCells.map(([x, z]) => {
        const p = new THREE.PlaneGeometry(CS + 0.4, CS + 0.4);
        p.rotateX(-Math.PI / 2); p.translate((x + 0.5) * CS, 0.07, (z + 0.5) * CS);
        return p;
      });
      const sea = new THREE.Mesh(mergeGeos(planes), this.mats.water);
      sea.name = 'agua';
      sea.receiveShadow = false;
      group.add(sea);
    }
    if (foamCells.length) {
      const planes = foamCells.map(([x, z]) => {
        const p = new THREE.PlaneGeometry(CS + 0.4, CS * 0.85);
        p.rotateX(-Math.PI / 2); p.translate((x + 0.5) * CS, 0.1, z * CS + CS * 0.32);
        return p;
      });
      const foam = new THREE.Mesh(mergeGeos(planes), this.mats.foam);
      foam.name = 'espuma';
      group.add(foam);
    }
    // ---------- instâncias (1 draw call por asset/chunk) ----------
    const fillPlaces = (mesh: any, places: Place[], variants: boolean) => {
      const vars: number[] = [];
      places.forEach((p, i) => {
        d.position.set(p.x, p.y, p.z);
        d.scale.set(p.sx, p.sy, p.sz);
        d.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        vars.push(p.variant || 0);
      });
      if (variants) finishInstanced(mesh, vars);
      else {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
      }
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    const addAsset = (name: string, places: Place[], shadow: boolean,
                      nodeName = '', label = '') => {
      if (!places.length) return;
      const mesh = instancedAssetMesh(name, places.length, nodeName);
      if (label) mesh.name = label;
      mesh.castShadow = shadow;
      fillPlaces(mesh, places, true);
    };

    // Deck do píer GLB: módulo de tábuas+estacas 4×4, topo a 1,2 m
    // sobre a água, pousável/andável (todos os anéis).
    addAsset('pier', pierCells.map(([x, z]) => ({
      x: (x + 0.5) * CS, y: 0, z: (z + 0.5) * CS, sx: 1, sy: 1, sz: 1,
    })), level >= 1, 'deck');
    // Guarda-corpo do píer GLB em TODOS os anéis (build 35: no
    // anel externo o píer era só uma faixa de deck sem borda).
    // Trecho de 4 m nas bordas; seed 1 = ao longo de Z. O trilho
    // do módulo fica em x=+1,92: desloca a instância pra borda
    // do prop cair no trilho. Na borda norte (ao longo de X,
    // ry=90°) o offset local +x gira pra -z, então a instância
    // vai em z+1,92 — antes era z-1,92 e o trilho da ponta caía
    // 3,84 m pra dentro do deck.
    addAsset('pier', data.props.filter(p => p.kind === 'guarda-corpo')
      .map(p => {
        const alongZ = p.seed % 2 === 1;
        const x = p.x * CS, z = p.z * CS;
        return alongZ
          ? { x: x - 1.92, y: 0, z, sx: 1, sy: 1, sz: 1 }
          : { x, y: 0, z: z + 1.92, sx: 1, sy: 1, sz: 1, ry: Math.PI / 2 };
      }), level === 2, 'guarda-corpo');

    // ---------- prédios: kit GLB (anel interno) / caixa LOD ----------
    // Footprint = retângulo de células C com recuo de 1,2 m do lote
    // (mesma conta da colisão).
    const footprint = (b: ChunkData['buildings'][number]) => ({
      cx: (b.x + b.w / 2) * CS, cz: (b.z + b.d / 2) * CS,
      w: b.w * CS - 2.4, d: b.d * CS - 2.4,
    });
    if (data.buildings.length) {
      // Kit do debug no mundo: térreo comercial + andares
      // empilhados + topo, tiles na largura, variante do atlas por
      // prédio. Centro usa o kit completo, anel vizinho o LOD.
      const asset = level === 2 ? 'predio' : 'predio-lod';
      // Sombra é metade do custo no Centro: só térreo + andares
      // baixos projetam (sol alto, sombra do prédio vem da base);
      // andares altos do chunk central usam o módulo LOD.
      const terreo: Place[] = [], andar: Place[] = [],
        andarAlto: Place[] = [], topo: Place[] = [];
      for (const b of data.buildings) {
        const f = footprint(b), lay = buildingLayout(b);
        const cos = Math.cos(lay.ry), sin = Math.sin(lay.ry);
        for (let t = 0; t < lay.nx; t++) {
          const off = (t - (lay.nx - 1) / 2) * lay.tileW;
          const x = f.cx + off * cos, z = f.cz - off * sin;
          terreo.push({
            x, y: 0, z, sx: lay.terreoSx, sy: lay.terreoSy, sz: lay.sz,
            ry: lay.ry, variant: lay.variant,
          });
          for (let i = 0; i < lay.floors; i++) {
            const place = {
              x, y: 3.6 + i * 3.2 * lay.andarSy, z,
              sx: lay.sx, sy: lay.andarSy, sz: lay.sz,
              ry: lay.ry, variant: lay.variant,
            };
            if (i < 5) andar.push(place);
            else andarAlto.push(place);
          }
          topo.push({
            x, y: b.h - 0.145, z,
            sx: lay.tileW / 8.34, sy: 1, sz: lay.depth / 8.34,
            ry: lay.ry, variant: lay.variant,
          });
        }
      }
      addAsset(asset, terreo, level >= 1, 'terreo');
      addAsset(asset, andar, level >= 1, 'andar');
      // Andares altos: sem sombra; no centro, módulo LOD (o
      // detalhe do completo não se lê lá de cima).
      const altoAsset = level === 2 ? 'predio-lod' : asset;
      addAsset(altoAsset, andarAlto, false, 'andar',
        altoAsset + ':andar-alto');
      addAsset(asset, topo, false, 'topo');
    }

    // ---------- props GLB por anel ----------
    // Centro: modelo completo do debug + sombra. Anel vizinho e
    // externo: LOD do mesmo builder. Silhuetas (árvore, palmeira,
    // barraca, guarda-sol) aparecem também no anel externo pra
    // cidade não ficar pelada de longe; miudeza (poste, banco,
    // lixeira, arbusto, guarda-corpo) só no anel interno.
    const byKind = (k: string) => data.props.filter(p => p.kind === k);
    const assetFor = (kind: string) => level === 2 ? kind : kind + '-lod';
    const propShadow = level === 2;
    // Árvore: escala casa com a caixa de colisão da copa. No anel
    // externo metade das árvores some (thinning de LOD distante).
    addAsset(assetFor('arvore'),
      byKind('arvore').filter(p => level >= 1 ||
        hash2(data.chunk[0] * CH + Math.floor(p.x),
              data.chunk[1] * CH + Math.floor(p.z), 51) < 0.4)
        .map(p => {
          const s2 = 2.0 + (p.seed % 10) / 7;
          const k = 0.62 + 0.11 * s2;
          return {
            x: p.x * CS, y: 0, z: p.z * CS, sx: k, sy: k, sz: k,
            ry: p.seed, variant: p.seed % 6,
          };
        }), propShadow);
    // Palmeira: rotação pelo seed casa com a colisão (props.ts);
    // verde varia pela coluna do atlas (build 34, sem tint).
    addAsset(assetFor('palmeira'), byKind('palmeira').map(p => ({
      x: p.x * CS, y: 0, z: p.z * CS, sx: 1, sy: 1, sz: 1,
      ry: propRotation(p.seed), variant: p.seed % 4,
    })), propShadow);
    // Guarda-sol (copa+haste+cadeira+areia), listra por seed.
    addAsset(assetFor('guarda-sol'), byKind('guarda-sol').map(p => ({
      x: p.x * CS, y: 0, z: p.z * CS, sx: 1, sy: 1, sz: 1,
      ry: propRotation(p.seed), variant: p.seed % 4,
    })), propShadow);
    // Barraca: balcão, banquinhos, mercadoria e telhado listrado.
    // Seed é sempre 0 (fileira alinhada), então a variante de
    // listra vem do hash da célula global.
    addAsset(assetFor('barraca'), byKind('barraca').map(p => {
      const gx = data.chunk[0] * CH + Math.floor(p.x);
      const gz = data.chunk[1] * CH + Math.floor(p.z);
      return {
        x: p.x * CS, y: 0, z: p.z * CS, sx: 1, sy: 1, sz: 1,
        ry: (p.seed % 4) * Math.PI / 2,
        variant: Math.floor(hash2(gx, gz, 17) * 4),
      };
    }), propShadow);
    if (level >= 1) {
      // Poste de dois globos (no píer, sobre o deck).
      const lampBase = (p: { x: number; z: number }) =>
        localCell(Math.floor(p.x), Math.floor(p.z)) === 'I' ? 1.2 : 0;
      addAsset(assetFor('poste'), byKind('poste').map(p => ({
        x: p.x * CS, y: lampBase(p), z: p.z * CS, sx: 1, sy: 1, sz: 1,
        ry: (p.seed % 4) * Math.PI / 2,
      })), propShadow);
      // Bancos (JSON + derivados do parque), réguas por variante.
      addAsset(assetFor('banco'), [
        ...byKind('banco').map(p => ({
          x: p.x * CS, y: 0, z: p.z * CS, sx: 1, sy: 1, sz: 1,
          ry: (p.seed % 4) * Math.PI / 2, variant: p.seed % 4,
        })),
        ...benchPlacements(data).map(b => ({
          x: b.x, y: 0, z: b.z, sx: 1, sy: 1, sz: 1,
          ry: b.rotation, variant: b.colorIndex % 4,
        })),
      ], propShadow);
      // Lixeira GLB (build 34: era caixa+tampa procedural).
      addAsset('lixeira', byKind('lixeira').map(p => ({
        x: p.x * CS, y: 0, z: p.z * CS, sx: 1, sy: 1, sz: 1,
      })), propShadow);
      // (guarda-corpo do píer: fora deste bloco, todos os anéis)
      // Arbustos esparsos no parque (GLB, variante do atlas).
      const parkCells: [number, number][] = [];
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++)
        if (localCell(x, z) === 'P') parkCells.push([x, z]);
      const bushes: Place[] = [];
      for (const [x, z] of parkCells) {
        const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
        if (hash2(gx, gz, 14) > 0.18) continue;
        const s = 0.7 + hash2(gx, gz, 16) * 0.7;
        bushes.push({
          x: (x + 0.5) * CS, y: 0, z: (z + 0.5) * CS,
          sx: s, sy: s, sz: s, ry: hash2(gx, gz, 22) * 6,
          variant: Math.floor(hash2(gx, gz, 24) * 6),
        });
      }
      addAsset('arbusto', bushes, propShadow);
    }
    return { group, foodMeshes: [] };
  }
  dispose(group: any) {
    group.traverse((o: any) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material && o.material.map && o.material.map.isCanvasTexture &&
          o.geometry && !o.geometry.userData.shared && o.name === 'chunk-ground') {
        o.material.map.dispose(); o.material.dispose();
      }
    });
  }
}
function mergeGeos(geos: any[]): any {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const geo of geos) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
    for (let i = 0; i < pa.count; i++) {
      pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      nor.push(na.getX(i), na.getY(i), na.getZ(i));
      uv.push(ua ? ua.getX(i) : 0, ua ? ua.getY(i) : 0);
    }
    geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
