// Único lugar que transforma JSON de chunk em malha 3D.
// Grid schema v2: cada célula de 4 m é desenhada pelo tipo explícito
// (C/V/S/X/P/A/I/M/E), com vizinhos do grid global pra marcação não
// quebrar na borda do chunk. Prédios/props instanciados; sombra só no
// anel interno (detailed), que é onde o shadow map alcança.
import { CONFIG, CHUNK_SIZE } from '../config';
import type { ChunkData, CityManifest } from './cityTypes';
import { Materials } from './materials';
import { Archetypes } from './archetypes';
import { PATTERNS } from './generator';
import { hash2, benchPlacements } from './props';
import { streetNetworkFor, centerlineDashAt, crosswalkStripes } from './street';

const CS = CONFIG.cellSize, CH = CONFIG.chunkCells, N = CONFIG.cityCells;
const LEAF_COLORS = [0x4e8f52, 0x5da05e, 0x3f7f4c, 0x6fae63, 0x7fae57, 0x35704a];
const PALM_COLORS = [0x44965e, 0x3c9468, 0x5cab6a, 0x34855a];
const UMBRELLA_COLORS = [0xd95f4b, 0xe3b34c, 0x3f8f83, 0x5b7fa6, 0xe08a4c, 0xc96f8a];
const STALL_COLORS = [0xd95f4b, 0xe3b34c, 0x3f8f83, 0xdd7a52, 0x8a7bb8, 0x4aa88f];
const ROOF_COLORS = [0xb08968, 0x9c8a7a, 0xc4a484, 0x8a8d93, 0xa3a380, 0xb5654d];
const SHOP_TINTS = [0xf6d8c3, 0xcfe3dd, 0xf3e5b8, 0xd8e2f0, 0xf6cdd3, 0xe2d8f0];
const BENCH_COLORS = [0x9c6644, 0x3f8f83, 0xdd7a52, 0x5b7fa6];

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

export class ChunkBuilder {
  constructor(private mats: Materials, private arch: Archetypes) {}
  build(data: ChunkData, manifest: CityManifest, detailed: boolean): BuiltChunk {
    const group = new THREE.Group();
    const ox = (data.chunk[0] * CH - N / 2) * CS;
    const oz = (data.chunk[1] * CH - N / 2) * CS;
    group.position.set(ox, 0, oz);
    const palette = (PATTERNS[manifest.pattern] || PATTERNS.orla).palette;
    const variant = (data.chunk[0] + data.chunk[1]) % 2;
    const d = new THREE.Object3D(); const col = new THREE.Color();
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
      g.drawImage(tiles[cell] || tiles.C, px, pz, S, S);
      const v = hash2(gx, gz, 1);
      g.fillStyle = v < 0.5 ? `rgba(60,50,30,${(0.5 - v) * 0.10})` : `rgba(255,255,240,${(v - 0.5) * 0.09})`;
      g.fillRect(px, pz, S, S);
      const n = charAt(gx, gz - 1), s2 = charAt(gx, gz + 1);
      const w = charAt(gx - 1, gz), e = charAt(gx + 1, gz);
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
        // Tábuas do deck.
        g.strokeStyle = 'rgba(90,55,30,.55)'; g.lineWidth = 1;
        for (let i = 0; i <= S; i += 4) {
          g.beginPath(); g.moveTo(px, pz + i); g.lineTo(px + S, pz + i); g.stroke();
        }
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
      if (cell === 'M') waterCells.push([x, z]);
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
      sea.receiveShadow = false;
      group.add(sea);
    }
    if (foamCells.length) {
      const planes = foamCells.map(([x, z]) => {
        const p = new THREE.PlaneGeometry(CS + 0.4, CS * 0.85);
        p.rotateX(-Math.PI / 2); p.translate((x + 0.5) * CS, 0.1, z * CS + CS * 0.32);
        return p;
      });
      group.add(new THREE.Mesh(mergeGeos(planes), this.mats.foam));
    }
    // Deck do píer elevado (~1,2 m sobre a água), pousável/andável.
    if (pierCells.length) {
      const deck = new THREE.InstancedMesh(this.arch.box, this.mats.deck, pierCells.length);
      pierCells.forEach(([x, z], i) => {
        d.position.set((x + 0.5) * CS, 0, (z + 0.5) * CS);
        d.scale.set(CS, 1.2, CS); d.rotation.set(0, 0, 0); d.updateMatrix();
        deck.setMatrixAt(i, d.matrix);
      });
      deck.castShadow = detailed; deck.receiveShadow = true;
      group.add(deck);
    }

    // ---------- prédios instanciados por classe de altura ----------
    // Retângulo de células C, footprint com recuo de 1,2 m do lote.
    const footprint = (b: ChunkData['buildings'][number]) => ({
      cx: (b.x + b.w / 2) * CS, cz: (b.z + b.d / 2) * CS,
      w: b.w * CS - 2.4, d: b.d * CS - 2.4,
    });
    const classes: typeof data.buildings[] = [[], [], []];
    for (const b of data.buildings) classes[b.h > 42 ? 2 : b.h > 20 ? 1 : 0].push(b);
    classes.forEach((list, ci) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(this.arch.box, this.mats.building[ci][variant], list.length);
      list.forEach((b, i) => {
        const f = footprint(b);
        d.position.set(f.cx, 0, f.cz);
        d.scale.set(f.w, b.h, f.d); d.rotation.set(0, 0, 0); d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        mesh.setColorAt(i, col.setHex(palette[b.palette % palette.length]));
      });
      mesh.castShadow = detailed; mesh.receiveShadow = true;
      group.add(mesh);
    });
    if (data.buildings.length) {
      const n = data.buildings.length;
      const shops = new THREE.InstancedMesh(this.arch.box, this.mats.shop[variant], n);
      data.buildings.forEach((b, i) => {
        const f = footprint(b);
        d.position.set(f.cx, 0, f.cz);
        d.scale.set(f.w + 0.35, Math.min(3.6, b.h * 0.4), f.d + 0.35);
        d.rotation.set(0, 0, 0); d.updateMatrix();
        shops.setMatrixAt(i, d.matrix);
        shops.setColorAt(i, col.setHex(SHOP_TINTS[(b.palette + b.x + b.z) % SHOP_TINTS.length]));
      });
      shops.castShadow = detailed; shops.receiveShadow = true;
      group.add(shops);
      const roofs = new THREE.InstancedMesh(this.arch.box, this.mats.roof, n);
      const trim = new THREE.InstancedMesh(this.arch.box, this.mats.trim, n * 5);
      data.buildings.forEach((b, i) => {
        const f = footprint(b);
        d.position.set(f.cx, b.h - 0.12, f.cz);
        d.scale.set(f.w + 0.3, 0.35, f.d + 0.3); d.rotation.set(0, 0, 0); d.updateMatrix();
        roofs.setMatrixAt(i, d.matrix);
        roofs.setColorAt(i, col.setHex(ROOF_COLORS[(b.palette + b.x) % ROOF_COLORS.length]));
        const trimCol = col.setHex(palette[b.palette % palette.length]).multiplyScalar(0.92);
        const put = (j: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
          d.position.set(x, y, z); d.scale.set(sx, sy, sz); d.rotation.set(0, 0, 0); d.updateMatrix();
          trim.setMatrixAt(i * 5 + j, d.matrix); trim.setColorAt(i * 5 + j, trimCol);
        };
        put(0, f.cx, Math.min(3.6, b.h * 0.4), f.cz, f.w + 0.65, 0.28, f.d + 0.65);
        put(1, f.cx, b.h + 0.1, f.cz - f.d / 2, f.w + 0.3, 0.65, 0.32);
        put(2, f.cx, b.h + 0.1, f.cz + f.d / 2, f.w + 0.3, 0.65, 0.32);
        put(3, f.cx - f.w / 2, b.h + 0.1, f.cz, 0.32, 0.65, f.d + 0.3);
        put(4, f.cx + f.w / 2, b.h + 0.1, f.cz, 0.32, 0.65, f.d + 0.3);
      });
      roofs.castShadow = detailed; roofs.receiveShadow = true;
      trim.castShadow = detailed; trim.receiveShadow = true;
      group.add(roofs, trim);
      const tanks = data.buildings.filter(b => b.roof === 'caixa-dagua');
      if (tanks.length && detailed) {
        const mesh = new THREE.InstancedMesh(this.arch.tank, this.mats.waterTank, tanks.length);
        tanks.forEach((b, i) => {
          const f = footprint(b);
          d.position.set(f.cx + f.w * 0.22, b.h + 0.2, f.cz);
          d.scale.set(2.7, 2.3, 2.7); d.rotation.set(0, 0, 0); d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
        });
        mesh.castShadow = true;
        group.add(mesh);
      }
      const ants = data.buildings.filter(b => b.roof === 'antena');
      if (ants.length && detailed) {
        const mesh = new THREE.InstancedMesh(this.arch.pole, this.mats.lamp, ants.length);
        ants.forEach((b, i) => {
          const f = footprint(b);
          d.position.set(f.cx - f.w * 0.25, b.h, f.cz - f.d * 0.2);
          d.scale.set(1.4, 5.5, 1.4); d.rotation.set(0, 0, 0); d.updateMatrix();
          mesh.setMatrixAt(i, d.matrix);
        });
        group.add(mesh);
      }
    }

    // ---------- props / vegetação (anel interno) ----------
    if (detailed) {
      const byKind = (k: string) => data.props.filter(p => p.kind === k);
      const trees = byKind('arvore'), palms = byKind('palmeira'), umbs = byKind('guarda-sol'),
        lamps = byKind('poste'), stalls = byKind('barraca'),
        benchProps = byKind('banco'), trash = byKind('lixeira'), rails = byKind('guarda-corpo');
      const addInst = (geo: any, mat: any, count: number,
        place: (set: (x: number, y: number, z: number, sx: number, sy: number, sz: number,
          rx?: number, ry?: number, rz?: number, color?: number) => void) => void,
        shadow = true) => {
        if (!count) return;
        const mesh = new THREE.InstancedMesh(geo, mat, count);
        let i = 0;
        place((x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, color) => {
          d.position.set(x, y, z); d.scale.set(sx, sy, sz); d.rotation.set(rx, ry, rz);
          d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
          if (color !== undefined) mesh.setColorAt(i, col.setHex(color));
          i++;
        });
        mesh.count = i;
        mesh.castShadow = shadow; mesh.receiveShadow = true;
        group.add(mesh);
      };
      addInst(this.arch.trunk, this.mats.trunk, trees.length, set => {
        for (const p of trees) set(p.x * CS, 0, p.z * CS, 1.15, 3.6, 1.15, 0, p.seed, 0);
      });
      addInst(this.arch.canopy, this.mats.leaf, trees.length * 4, set => {
        for (const p of trees) {
          const s = 2.0 + (p.seed % 10) / 7;
          const base = LEAF_COLORS[p.seed % LEAF_COLORS.length];
          set(p.x * CS, 4.9, p.z * CS, s, s * 0.88, s, 0, p.seed, 0, base);
          set(p.x * CS + s * 0.55, 4.1, p.z * CS + s * 0.3, s * 0.62, s * 0.55, s * 0.62,
            0, p.seed * 2, 0, LEAF_COLORS[(p.seed + 2) % LEAF_COLORS.length]);
          set(p.x * CS - s * 0.5, 5.6, p.z * CS - s * 0.35, s * 0.5, s * 0.45, s * 0.5,
            0, p.seed * 3, 0, LEAF_COLORS[(p.seed + 4) % LEAF_COLORS.length]);
          set(p.x * CS + s * 0.15, 3.7, p.z * CS - s * 0.55, s * 0.48, s * 0.42, s * 0.48,
            0, p.seed * 5, 0, LEAF_COLORS[(p.seed + 1) % LEAF_COLORS.length]);
        }
      });
      addInst(this.arch.trunk, this.mats.trunk, palms.length * 3, set => {
        for (const p of palms) {
          const lean = 0.1 + (p.seed % 7) * 0.02, dir = p.seed % 6.28;
          for (let k = 0; k < 3; k++) {
            const off = lean * k * k * 1.1;
            set(p.x * CS + Math.cos(dir) * off, k * 2.3, p.z * CS + Math.sin(dir) * off,
              0.85 - k * 0.12, 2.5, 0.85 - k * 0.12, Math.sin(dir) * lean * (k + 1), 0, -Math.cos(dir) * lean * (k + 1));
          }
        }
      });
      addInst(this.arch.frond, this.mats.palmLeaf, palms.length * 8, set => {
        for (const p of palms) {
          const lean = 0.1 + (p.seed % 7) * 0.02, dir = p.seed % 6.28;
          const tx = p.x * CS + Math.cos(dir) * lean * 4.4, tz = p.z * CS + Math.sin(dir) * lean * 4.4;
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2 + (p.seed % 10) * 0.1;
            const droop = 0.62 + (k % 3) * 0.2;
            set(tx, 7.1, tz, 2.7, 3.3, 2.7,
              Math.cos(a) * droop, -a, Math.sin(a) * droop,
              PALM_COLORS[(p.seed + k) % PALM_COLORS.length]);
          }
        }
      });
      addInst(this.arch.frond, this.mats.palmLeaf, palms.length * 4, set => {
        for (const p of palms) {
          const lean = 0.1 + (p.seed % 7) * 0.02, dir = p.seed % 6.28;
          const tx = p.x * CS + Math.cos(dir) * lean * 4.4, tz = p.z * CS + Math.sin(dir) * lean * 4.4;
          for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + 0.4 + (p.seed % 10) * 0.1;
            set(tx, 7.45, tz, 1.9, 2.4, 1.9,
              Math.cos(a) * 0.34, -a, Math.sin(a) * 0.34,
              PALM_COLORS[(p.seed + k + 1) % PALM_COLORS.length]);
          }
        }
      });
      addInst(this.arch.sphere, this.mats.trunk, palms.length * 3, set => {
        for (const p of palms) {
          const lean = 0.1 + (p.seed % 7) * 0.02, dir = p.seed % 6.28;
          const tx = p.x * CS + Math.cos(dir) * lean * 4.4, tz = p.z * CS + Math.sin(dir) * lean * 4.4;
          for (let k = 0; k < 3; k++) {
            const a = k * 2.1 + p.seed;
            set(tx + Math.cos(a) * 0.34, 6.95, tz + Math.sin(a) * 0.34, 0.24, 0.24, 0.24);
          }
        }
      });
      addInst(this.arch.umbrella, this.mats.umbrella, umbs.length, set => {
        for (const p of umbs)
          set(p.x * CS, 2.45, p.z * CS, 2.6, 1.5, 2.6, 0.08, p.seed, 0.05,
            UMBRELLA_COLORS[p.seed % UMBRELLA_COLORS.length]);
      });
      addInst(this.arch.umbrella, this.mats.umbrella, umbs.length, set => {
        for (const p of umbs)
          set(p.x * CS, 3.02, p.z * CS, 1.45, 0.95, 1.45, 0.08, p.seed + 0.35, 0.05,
            UMBRELLA_COLORS[(p.seed + 3) % UMBRELLA_COLORS.length]);
      });
      addInst(this.arch.sphere, this.mats.umbrellaPole, umbs.length, set => {
        for (const p of umbs) set(p.x * CS, 3.62, p.z * CS, 0.13, 0.13, 0.13);
      });
      addInst(this.arch.pole, this.mats.umbrellaPole, umbs.length, set => {
        for (const p of umbs) set(p.x * CS, 0, p.z * CS, 0.8, 2.5, 0.8, 0.05, 0, 0.03);
      });
      // Postes (no píer, sobre o deck).
      const lampBase = (p: { x: number; z: number }) =>
        localCell(Math.floor(p.x), Math.floor(p.z)) === 'I' ? 1.2 : 0;
      addInst(this.arch.pole, this.mats.lamp, lamps.length, set => {
        for (const p of lamps) set(p.x * CS, lampBase(p), p.z * CS, 1.3, 6.2, 1.3);
      });
      addInst(this.arch.box, this.mats.lamp, lamps.length, set => {
        for (const p of lamps) {
          const a = (p.seed % 4) * Math.PI / 2;
          set(p.x * CS + Math.sin(a) * 0.75, lampBase(p) + 6.15, p.z * CS + Math.cos(a) * 0.75,
            0.14, 0.14, 1.6, 0, a, 0);
        }
      });
      addInst(this.arch.lampHead, this.mats.lampHead, lamps.length, set => {
        for (const p of lamps) {
          const a = (p.seed % 4) * Math.PI / 2;
          set(p.x * CS + Math.sin(a) * 1.5, lampBase(p) + 6.1, p.z * CS + Math.cos(a) * 1.5, 1, 0.8, 1);
        }
      }, false);
      // Barracas alinhadas (E / calçadão): caixa + teto piramidal.
      addInst(this.arch.stall, this.mats.stall, stalls.length, set => {
        for (const p of stalls)
          set(p.x * CS, 0, p.z * CS, 3.7, 2.7, 3.1, 0, (p.seed % 4) * Math.PI / 2, 0,
            [0xf3ead8, 0xe8dcc3, 0xf7f3e8][p.seed % 3]);
      });
      addInst(this.arch.stallRoof, this.mats.stallRoof, stalls.length, set => {
        for (const p of stalls)
          set(p.x * CS, 3.05, p.z * CS, 4.3, 1.3, 3.7, 0, (p.seed % 4) * Math.PI / 2, 0,
            STALL_COLORS[p.seed % STALL_COLORS.length]);
      });
      addInst(this.arch.box, this.mats.stall, stalls.length * 3, set => {
        for (const p of stalls) {
          const ry = (p.seed % 4) * Math.PI / 2;
          const fx = Math.sin(ry), fz = Math.cos(ry), sx = Math.cos(ry), sz = -Math.sin(ry);
          // balcão na frente
          set(p.x * CS + fx * 1.85, 0, p.z * CS + fz * 1.85, 3.3, 1.0, 0.6, 0, ry, 0,
            STALL_COLORS[p.seed % STALL_COLORS.length]);
          // caixotes dos lados (mercadoria)
          set(p.x * CS + sx * 2.1 + fx * 1.1, 0, p.z * CS + sz * 2.1 + fz * 1.1,
            0.75, 0.75, 0.75, 0, ry + 0.3, 0, 0xb08968);
          set(p.x * CS - sx * 2.1 + fx * 1.3, 0, p.z * CS - sz * 2.1 + fz * 1.3,
            0.65, 0.65, 0.65, 0, ry - 0.2, 0, [0xd95f4b, 0xe3b34c, 0x5da75f][p.seed % 3]);
        }
      });
      addInst(this.arch.box, this.mats.stallRoof, stalls.length, set => {
        for (const p of stalls) {
          const ry = (p.seed % 4) * Math.PI / 2;
          const fx = Math.sin(ry), fz = Math.cos(ry);
          set(p.x * CS + fx * 2.0, 2.62, p.z * CS + fz * 2.0, 3.9, 0.1, 1.5,
            0.34 * Math.cos(ry), ry, -0.34 * Math.sin(ry),
            STALL_COLORS[(p.seed + 2) % STALL_COLORS.length]);
        }
      });
      // Bancos do JSON (calçada/praça) + bancos derivados do parque.
      const benches = benchPlacements(data);
      addInst(this.arch.bench, this.mats.bench, benchProps.length + benches.length, set => {
        for (const p of benchProps)
          set(p.x * CS, 0, p.z * CS, 1.15, 1.15, 1.15, 0, (p.seed % 4) * Math.PI / 2, 0,
            BENCH_COLORS[p.seed % BENCH_COLORS.length]);
        for (const b of benches)
          set(b.x, 0, b.z, 1.15, 1.15, 1.15, 0, b.rotation, 0,
            BENCH_COLORS[b.colorIndex % BENCH_COLORS.length]);
      });
      addInst(this.arch.box, this.mats.trash, trash.length, set => {
        for (const p of trash) set(p.x * CS, 0, p.z * CS, 0.7, 0.9, 0.7);
      });
      addInst(this.arch.box, this.mats.lamp, trash.length, set => {
        for (const p of trash) set(p.x * CS, 0.9, p.z * CS, 0.8, 0.12, 0.8);
      });
      // Guarda-corpo do píer: dois trilhos + montantes por trecho.
      addInst(this.arch.box, this.mats.rail, rails.length * 6, set => {
        for (const p of rails) {
          const alongZ = p.seed % 2 === 1;
          const x = p.x * CS, z = p.z * CS;
          set(x, 2.18, z, alongZ ? 0.16 : 4.0, 0.14, alongZ ? 4.0 : 0.16);
          set(x, 1.72, z, alongZ ? 0.1 : 4.0, 0.1, alongZ ? 4.0 : 0.1);
          for (let k = -1.5; k <= 1.5; k += 1)
            set(x + (alongZ ? 0 : k), 1.2, z + (alongZ ? k : 0), 0.13, 1.05, 0.13);
        }
      });
      // Estacas do píer descendo pra água.
      addInst(this.arch.pole, this.mats.deck, pierCells.length, set => {
        for (const [x, z] of pierCells)
          set((x + 0.5) * CS, -0.5, (z + 0.5) * CS, 3.2, 1.8, 3.2);
      });
      // Fachada com profundidade (build 9): varandas com guarda-corpo,
      // caixas de ar-condicionado e toldo da loja como geometria
      // instanciada — detalhe modelado, não só textura repetida.
      {
        type Box3 = [number, number, number, number, number, number, number, number, number, number];
        const slabs: Box3[] = [], railsB: Box3[] = [], acs: Box3[] = [], awnings: Box3[] = [];
        for (const b of data.buildings) {
          const f = footprint(b);
          const face = Math.floor(hash2(b.x, b.z, 31) * 4); // 0:+z 1:-z 2:+x 3:-x
          const alongZ = face < 2;
          const sign = face % 2 === 0 ? 1 : -1;
          const span = alongZ ? f.w : f.d;
          const cols = Math.max(1, Math.min(3, Math.floor(span / 4.5)));
          let placed = 0;
          for (let y = 6.4; y < b.h - 2.4 && placed < 12; y += 6.4) {
            for (let ci = 0; ci < cols && placed < 12; ci++) {
              if (hash2(b.x + ci, b.z + Math.round(y), 37) < 0.3) continue;
              const off = (ci - (cols - 1) / 2) * (span / cols) * 0.82;
              const bx = alongZ ? f.cx + off : f.cx + sign * (f.w / 2 + 0.48);
              const bz = alongZ ? f.cz + sign * (f.d / 2 + 0.48) : f.cz + off;
              slabs.push([bx, y, bz, alongZ ? 2.5 : 0.98, 0.18, alongZ ? 0.98 : 2.5, 0, 0, 0,
                palette[b.palette % palette.length]]);
              railsB.push([alongZ ? bx : bx + sign * 0.44, y + 0.18,
                alongZ ? bz + sign * 0.44 : bz,
                alongZ ? 2.5 : 0.08, 0.62, alongZ ? 0.08 : 2.5, 0, 0, 0, 0x5a6a78]);
              placed++;
            }
          }
          for (let i = 0; i < 6; i++) {
            const y = 5 + hash2(b.x, b.z, 41 + i) * Math.max(1, b.h - 8);
            if (y > b.h - 2) continue;
            const off = (hash2(b.x, b.z, 43 + i) - 0.5) * span * 0.8;
            const ax = alongZ ? f.cx + off : f.cx - sign * (f.w / 2 + 0.2);
            const az = alongZ ? f.cz - sign * (f.d / 2 + 0.2) : f.cz + off;
            acs.push([ax, y, az, alongZ ? 0.85 : 0.4, 0.62, alongZ ? 0.4 : 0.85, 0, 0, 0,
              [0xdfe5ea, 0xcdd8e0, 0xe8e2d4][i % 3]]);
          }
          // Toldo da loja na face principal.
          const aw = span * 0.74;
          const ax = alongZ ? f.cx : f.cx + sign * (f.w / 2 + 0.85);
          const az = alongZ ? f.cz + sign * (f.d / 2 + 0.85) : f.cz;
          awnings.push([ax, 3.55, az, alongZ ? aw : 1.8, 0.12, alongZ ? 1.8 : aw,
            alongZ ? sign * 0.4 : 0, 0, alongZ ? 0 : -sign * 0.4,
            STALL_COLORS[Math.floor(hash2(b.x, b.z, 47) * STALL_COLORS.length)]]);
        }
        const putBoxes = (list: Box3[], mat: any) =>
          addInst(this.arch.box, mat, list.length, set => {
            for (const [x, y, z, sx, sy, sz, rx, ry, rz, color] of list)
              set(x, y, z, sx, sy, sz, rx, ry, rz, color);
          });
        putBoxes(slabs, this.mats.trim);
        putBoxes(railsB, this.mats.trim);
        putBoxes(acs, this.mats.trim);
        putBoxes(awnings, this.mats.stallRoof);
      }
      // Arbustos esparsos no parque.
      const parkCells: [number, number][] = [];
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++)
        if (localCell(x, z) === 'P') parkCells.push([x, z]);
      addInst(this.arch.canopy, this.mats.bush, parkCells.length, set => {
        for (const [x, z] of parkCells) {
          const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
          if (hash2(gx, gz, 14) > 0.18) continue;
          const s = 0.7 + hash2(gx, gz, 16) * 0.7;
          set((x + 0.5) * CS, s * 0.55, (z + 0.5) * CS, s, s * 0.7, s,
            0, hash2(gx, gz, 22) * 6, 0, LEAF_COLORS[Math.floor(hash2(gx, gz, 24) * LEAF_COLORS.length)]);
        }
      });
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
