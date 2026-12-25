// Único lugar que transforma JSON de chunk em malha 3D.
// Grid schema v2: cada célula de 4 m é desenhada pelo tipo explícito
// (C/V/S/X/P/A/I/M/E), com vizinhos do grid global pra marcação não
// quebrar na borda do chunk. Build 32: o mundo usa os mesmos GLBs
// do debug — kit de prédio (térreo/andar/topo) e props instanciados
// 1 draw call por asset/chunk, variante por instância (aVariant).
// Nível de detalhe por anel: 2 centro (GLB completo + sombra),
// 1 anel vizinho (GLB LOD), 0 externo (LOD de silhueta + prédio
// caixa com fachada, declarado como LOD distante).
import { CONFIG, CHUNK_SIZE } from '../config';
import type { ChunkData, CityManifest } from './cityTypes';
import { Materials } from './materials';
import { Archetypes } from './archetypes';
import { PATTERNS } from './generator';
import { hash2, benchPlacements, propRotation, buildingLayout } from './props';
import { streetNetworkFor, centerlineDashAt, crosswalkStripes } from './street';
import { instancedAssetMesh, finishInstanced } from '../assets/glbAssets';
import {
  LEAF_COLORS, ROOF_COLORS, SHOP_TINTS,
} from './proceduralModels';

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
  color?: number; variant?: number;
}

export class ChunkBuilder {
  constructor(private mats: Materials, private arch: Archetypes) {}
  build(data: ChunkData, manifest: CityManifest, level: ChunkDetail): BuiltChunk {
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
      const hasColor = places.some(p => p.color !== undefined);
      places.forEach((p, i) => {
        d.position.set(p.x, p.y, p.z);
        d.scale.set(p.sx, p.sy, p.sz);
        d.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0);
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        if (hasColor) mesh.setColorAt(i, col.setHex(p.color ?? 0xffffff));
        vars.push(p.variant || 0);
      });
      if (variants) finishInstanced(mesh, vars);
      else {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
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
    const addGeo = (geo: any, mat: any, places: Place[],
                    shadow: boolean, name: string) => {
      if (!places.length) return;
      const mesh = new THREE.InstancedMesh(geo, mat, places.length);
      mesh.name = name;
      mesh.castShadow = shadow;
      fillPlaces(mesh, places, false);
    };

    // Deck do píer GLB: módulo de tábuas+estacas 4×4, topo a 1,2 m
    // sobre a água, pousável/andável (todos os anéis).
    addAsset('pier', pierCells.map(([x, z]) => ({
      x: (x + 0.5) * CS, y: 0, z: (z + 0.5) * CS, sx: 1, sy: 1, sz: 1,
    })), level >= 1, 'deck');

    // ---------- prédios: kit GLB (anel interno) / caixa LOD ----------
    // Footprint = retângulo de células C com recuo de 1,2 m do lote
    // (mesma conta da colisão).
    const footprint = (b: ChunkData['buildings'][number]) => ({
      cx: (b.x + b.w / 2) * CS, cz: (b.z + b.d / 2) * CS,
      w: b.w * CS - 2.4, d: b.d * CS - 2.4,
    });
    if (level >= 1 && data.buildings.length) {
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
      addAsset(asset, terreo, true, 'terreo');
      addAsset(asset, andar, true, 'andar');
      // Andares altos: sem sombra; no centro, módulo LOD (o
      // detalhe do completo não se lê lá de cima).
      const altoAsset = level === 2 ? 'predio-lod' : asset;
      addAsset(altoAsset, andarAlto, false, 'andar',
        altoAsset + ':andar-alto');
      addAsset(asset, topo, false, 'topo');
    } else if (data.buildings.length) {
      // Anel externo (192 m+): caixa com fachada texturizada +
      // loja/laje/parapeito em 2 draw calls — LOD distante
      // declarado; ao aproximar, o chunk remonta com o kit GLB.
      const facade: Place[] = [], trim: Place[] = [];
      for (const b of data.buildings) {
        const f = footprint(b);
        facade.push({
          x: f.cx, y: 0, z: f.cz, sx: f.w, sy: b.h, sz: f.d,
          color: palette[b.palette % palette.length],
        });
        trim.push({
          x: f.cx, y: 0, z: f.cz,
          sx: f.w + 0.35, sy: Math.min(3.6, b.h * 0.4), sz: f.d + 0.35,
          color: SHOP_TINTS[(b.palette + b.x + b.z) % SHOP_TINTS.length],
        });
        trim.push({
          x: f.cx, y: b.h - 0.12, z: f.cz,
          sx: f.w + 0.3, sy: 0.35, sz: f.d + 0.3,
          color: ROOF_COLORS[(b.palette + b.x) % ROOF_COLORS.length],
        });
        const parColor = new THREE.Color(
          palette[b.palette % palette.length]).multiplyScalar(0.92).getHex();
        const par = (x: number, z: number, sx: number, sz: number) =>
          trim.push({
            x, y: b.h + 0.055, z, sx, sy: 0.61, sz, color: parColor,
          });
        par(f.cx, f.cz - f.d / 2, f.w + 0.3, 0.32);
        par(f.cx, f.cz + f.d / 2, f.w + 0.3, 0.32);
        par(f.cx - f.w / 2, f.cz, 0.32, f.d + 0.3);
        par(f.cx + f.w / 2, f.cz, 0.32, f.d + 0.3);
      }
      addGeo(this.arch.box, this.mats.building[1][variant], facade,
        false, 'predio-caixa-lod');
      addGeo(this.arch.box, this.mats.trim, trim, false, 'predio-trim-lod');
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
    // Palmeira: rotação pelo seed casa com a colisão (props.ts),
    // tint sutil varia o verde (variante do atlas é o próprio tint).
    addAsset(assetFor('palmeira'), byKind('palmeira').map(p => ({
      x: p.x * CS, y: 0, z: p.z * CS, sx: 1, sy: 1, sz: 1,
      ry: propRotation(p.seed),
      color: [0xffffff, 0xe6f2dc, 0xfff0d8, 0xdceee6][p.seed % 4],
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
      // Lixeira procedural (sem GLB — declarado no debug).
      const trash = byKind('lixeira');
      addGeo(this.arch.box, this.mats.trash, trash.map(p => ({
        x: p.x * CS, y: 0, z: p.z * CS, sx: 0.7, sy: 0.9, sz: 0.7,
      })), propShadow, 'lixeira');
      addGeo(this.arch.box, this.mats.lamp, trash.map(p => ({
        x: p.x * CS, y: 0.9, z: p.z * CS, sx: 0.8, sy: 0.12, sz: 0.8,
      })), propShadow, 'lixeira-tampa');
      // Guarda-corpo do píer GLB: trecho de madeira de 4 m nas
      // bordas; seed 1 = ao longo de Z. O módulo tem trilhos nos
      // dois lados (±x): desloca pra borda do prop e gira.
      addAsset('pier', byKind('guarda-corpo').map(p => {
        const alongZ = p.seed % 2 === 1;
        const x = p.x * CS, z = p.z * CS;
        return alongZ
          ? { x: x - 1.92, y: 0, z, sx: 1, sy: 1, sz: 1 }
          : { x, y: 0, z: z - 1.92, sx: 1, sy: 1, sz: 1, ry: Math.PI / 2 };
      }), propShadow, 'guarda-corpo');
      // Arbustos esparsos no parque (procedural, sem colisão).
      const parkCells: [number, number][] = [];
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++)
        if (localCell(x, z) === 'P') parkCells.push([x, z]);
      const bushes: Place[] = [];
      for (const [x, z] of parkCells) {
        const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
        if (hash2(gx, gz, 14) > 0.18) continue;
        const s = 0.7 + hash2(gx, gz, 16) * 0.7;
        bushes.push({
          x: (x + 0.5) * CS, y: s * 0.55, z: (z + 0.5) * CS,
          sx: s, sy: s * 0.7, sz: s, ry: hash2(gx, gz, 22) * 6,
          color: LEAF_COLORS[Math.floor(hash2(gx, gz, 24) * LEAF_COLORS.length)],
        });
      }
      addGeo(this.arch.canopy, this.mats.bush, bushes, propShadow, 'arbusto');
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
