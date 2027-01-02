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
import { hash2, benchPlacements, propRotation, buildingLayout, roofTankPlacements, isConstruction, constructionLayout, seatFloor, propBaseHalfExtents, BUILDING_BASE_MARGIN, BUILDING_BASE_LIP, PROP_BASE_LIP, BaseMaterial } from './props';
import { streetNetworkFor, centerlineDashAt, crosswalkStripes } from './street';
import { instancedAssetMesh, finishInstanced } from '../assets/glbAssets';
import { terrainHeightAt, terrainVariesInCells } from './terrain';
import { buildDistrictConstruction, buildDistrictConstructionLod, unregisterDistrictSmoke } from './districtBuildings';
import { tryAddProceduralPropInstances } from './proceduralProps';

const predioGeoCache = new Map<string, any>();
const predioMatCache = new Map<string, any>();
let predioWallMat: any = null;

function makePredioCanvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): any {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  if ('SRGBColorSpace' in THREE && 'colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createPredioWallMaterials(): { map: any; emissiveMap: any } {
  const W = 256, H = 128;
  const map = makePredioCanvasTex(W, H, (ctx, w, h) => {
    // Parede clara com leve textura horizontal de laje
    ctx.fillStyle = '#f3f4f6';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, 0, w, 10);
    ctx.fillRect(0, h - 10, w, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(0, 10, w, 4);

    // Grade de 4 janelas por módulo
    const cols = 4, margin = 16, gap = 14;
    const winW = (w - margin * 2 - gap * (cols - 1)) / cols;
    const winH = 66, winY = 28;
    for (let i = 0; i < cols; i++) {
      const wx = margin + i * (winW + gap);
      // Moldura escura
      ctx.fillStyle = '#475569';
      ctx.fillRect(wx - 3, winY - 3, winW + 6, winH + 6);
      // Vidro azulado com reflexo diagonal
      const g = ctx.createLinearGradient(wx, winY, wx + winW, winY + winH);
      g.addColorStop(0, '#335c81');
      g.addColorStop(0.55, '#1e3a5f');
      g.addColorStop(1, '#2b4c73');
      ctx.fillStyle = g;
      ctx.fillRect(wx, winY, winW, winH);
      ctx.fillStyle = 'rgba(224,242,254,0.28)';
      ctx.fillRect(wx + 4, winY + 4, winW * 0.35, winH - 12);
      // Divisória central
      ctx.fillStyle = '#64748b';
      ctx.fillRect(wx + winW / 2 - 1.5, winY, 3, winH);
      ctx.fillRect(wx, winY + winH * 0.56, winW, 3);
      // Peitoril
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(wx - 4, winY + winH + 2, winW + 8, 6);
    }
  });

  const emissiveMap = makePredioCanvasTex(W, H, (ctx, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    const cols = 4, margin = 16, gap = 14;
    const winW = (w - margin * 2 - gap * (cols - 1)) / cols;
    const winH = 66, winY = 28;
    for (let i = 0; i < cols; i++) {
      // Nem todas as janelas acendem à noite
      if (i === 1) continue;
      const wx = margin + i * (winW + gap);
      ctx.fillStyle = i % 2 === 0 ? '#ffd88a' : '#ffe6ad';
      ctx.fillRect(wx + 2, winY + 2, winW - 4, winH - 4);
    }
  });
  return { map, emissiveMap };
}

function createPredioGroundTex(): any {
  return makePredioCanvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(0, 0, w, h);
    // Faixa de rodapé
    ctx.fillStyle = '#64748b';
    ctx.fillRect(0, h - 18, w, 18);
    // Vitrine comercial à esquerda e à direita + porta central
    ctx.fillStyle = '#334155';
    ctx.fillRect(14, 24, 78, 86);
    ctx.fillRect(164, 24, 78, 86);
    ctx.fillStyle = '#2a547a';
    ctx.fillRect(20, 30, 66, 74);
    ctx.fillRect(170, 30, 66, 74);
    ctx.fillStyle = 'rgba(224,242,254,0.28)';
    ctx.fillRect(24, 34, 24, 62);
    ctx.fillRect(174, 34, 24, 62);
    // Porta central
    ctx.fillStyle = '#475569';
    ctx.fillRect(108, 30, 40, 80);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(112, 34, 32, 74);
    // Marquise superior
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(6, 10, w - 12, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let x = 14; x < w - 14; x += 24) ctx.fillRect(x, 10, 10, 14);
  });
}

function createPredioRoofTex(): any {
  return makePredioCanvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = '#475569';
    ctx.fillRect(24, 24, 24, 18);
  });
}

export function setPredioNightFactor(nightFactor: number): void {
  if (predioWallMat) {
    predioWallMat.emissiveIntensity = Math.max(0, Math.min(1, nightFactor)) * 0.9;
  }
}
function getPredioGeo(key: string, make: () => any): any {
  let g = predioGeoCache.get(key);
  if (!g) { g = make(); g.userData.shared = true; predioGeoCache.set(key, g); }
  return g;
}
function getPredioMat(key: string, make: () => any): any {
  let m = predioMatCache.get(key);
  if (!m) { m = make(); m.userData.shared = true; predioMatCache.set(key, m); }
  return m;
}

const CS = CONFIG.cellSize, CH = CONFIG.chunkCells; const N = () => CONFIG.cityCells;
// Raio visual do canto da calçada no cruzamento (m). O carro faz a
// virada em arco por fora dele (carTraffic TURN_R 3,0 m).
const CORNER_R = 1.6;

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
  // Montanha (build 84): verde vira rocha e depois neve conforme
  // a altura da célula — terraço alto lê como montanha, não
  // como parque elevado.
  const rock = tile('#8d8578', 'rgba(90,82,70,.5)', 'rgba(190,182,168,.4)', 110, 99);
  const snow = tile('#f4f8fa', 'rgba(190,215,230,.45)', 'rgba(255,255,255,.6)', 60, 111);
  return { C: lot, V: asphalt, S: sidewalk, X: asphalt, P: grass, A: sand, I: deck, M: water, E: plaza, rock, snow };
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
  private baseMats: Partial<Record<BaseMaterial, any>> = {};
  constructor(private mats: Materials) {}
  build(data: ChunkData, manifest: CityManifest, level: ChunkDetail, reuseGround?: any): BuiltChunk {
    const group = new THREE.Group();
    const ox = (data.chunk[0] * CH - N() / 2) * CS;
    const oz = (data.chunk[1] * CH - N() / 2) * CS;
    group.position.set(ox, 0, oz);
    const d = new THREE.Object3D();
    const net = streetNetworkFor(manifest);
    // Vizinhos do grid GLOBAL (não só do chunk): cruzamento/zebra na
    // borda do chunk desenha igual ao meio.
    const charAt = (gx: number, gz: number): string =>
      gx < 0 || gz < 0 || gx >= N() || gz >= N() ? '' : manifest.cells[gz * N() + gx];
    const localCell = (x: number, z: number): string => data.cells[z * CH + x];
    // Canto de calçada no cruzamento: célula S com pista em dois lados
    // perpendiculares. Devolve quais lados dão pra pista.
    const cornerOf = (gx: number, gz: number):
      { n: boolean; s: boolean; w: boolean; e: boolean } | null => {
      if (charAt(gx, gz) !== 'S') return null;
      const cn = 'VX'.includes(charAt(gx, gz - 1)), cs = 'VX'.includes(charAt(gx, gz + 1));
      const cw = 'VX'.includes(charAt(gx - 1, gz)), ce = 'VX'.includes(charAt(gx + 1, gz));
      return (cn || cs) && (cw || ce) ? { n: cn, s: cs, w: cw, e: ce } : null;
    };
    // Trecho do meio-fio reto da pista que encosta no canto cortado
    // da calçada vizinha (a=início do lado, b=fim, no sentido do eixo).
    const edgeTrim = (gx: number, gz: number, side: 'n' | 's' | 'w' | 'e') => {
      const sx = side === 'w' ? gx - 1 : side === 'e' ? gx + 1 : gx;
      const sz = side === 'n' ? gz - 1 : side === 's' ? gz + 1 : gz;
      const k = cornerOf(sx, sz);
      if (!k) return { a: false, b: false };
      if (side === 's') return { a: k.w && k.n, b: k.e && k.n };
      if (side === 'n') return { a: k.w && k.s, b: k.e && k.s };
      if (side === 'w') return { a: k.n && k.e, b: k.s && k.e };
      return { a: k.n && k.w, b: k.s && k.w };
    };

    // ---------- chão: textura desenhada célula a célula pelo tipo ----------
    const groundY = (lx: number, lz: number) =>
      terrainHeightAt(manifest, ox + lx, oz + lz);
    if (reuseGround) {
      reuseGround.receiveShadow = level === 2;
      group.add(reuseGround);
    } else {
    if (!tiles) tiles = makeTiles();
    // Build 63 (skill performance): anel externo com canvas de
    // 256² (8 px/célula) — a névoa já come o detalhe lá, e cai
    // metade da memória de GPU e do custo de pintura no streaming.
    const S = level === 0 ? 8 : 16; // px por célula de 4 m
    const c = document.createElement('canvas'); c.width = c.height = CH * S;
    const g = c.getContext('2d')!;
    const pxPerM = S / CS;
    const rpx = CORNER_R * pxPerM;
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
      let tile = cell === 'I'
        ? ('M' === n || 'M' === s2 || 'M' === w || 'M' === e
            ? tiles.M : tiles.A)
        : tiles[cell] || tiles.C;
      if (cell === 'P' && manifest.heights) {
        const h = (manifest.heights[gz * N() + gx] - 8) * 0.25;
        if (h >= 52) tile = tiles.snow;
        else if (h >= 38) tile = tiles.rock;
      }
      g.drawImage(tile, px, pz, S, S);
      const v = hash2(gx, gz, 1);
      g.fillStyle = v < 0.5 ? `rgba(60,50,30,${(0.5 - v) * 0.10})` : `rgba(255,255,240,${(v - 0.5) * 0.09})`;
      g.fillRect(px, pz, S, S);
      const info = net.infoAtCell(gx, gz);

      if (cell === 'V') {
        // Sarjeta + linha de borda encostada em calçada/canteiro. No
        // canto arredondado a linha reta encurta o raio do arco.
        const sarjeta = (side: 'n' | 's' | 'w' | 'e', color: string, off: number, th: number) => {
          const ch = side === 'n' ? n : side === 's' ? s2 : side === 'w' ? w : e;
          if (!'SP'.includes(ch)) return;
          const t = edgeTrim(gx, gz, side);
          g.fillStyle = color;
          if (side === 'n' || side === 's') {
            const x0 = px + (t.a ? rpx : 0), x1 = px + S - (t.b ? rpx : 0);
            g.fillRect(x0, side === 'n' ? pz + off : pz + S - off - th, x1 - x0, th);
          } else {
            const z0 = pz + (t.a ? rpx : 0), z1 = pz + S - (t.b ? rpx : 0);
            g.fillRect(side === 'w' ? px + off : px + S - off - th, z0, th, z1 - z0);
          }
        };
        for (const side of ['n', 's', 'w', 'e'] as const) sarjeta(side, 'rgba(20,24,30,.4)', 0, 2);
        for (const side of ['n', 's', 'w', 'e'] as const) sarjeta(side, 'rgba(245,240,220,.75)', 2, 1.4);
        // Linha central/divisória na fronteira entre as duas células V
        // da pista, tracejada pela coordenada global (contínua entre
        // chunks) e interrompida no cruzamento.
        if (info && !info.intersection) {
          const worldX = ox + x * CS, worldZ = oz + z * CS;
          // A linha divisória termina antes da linha de retenção (1,1 m
          // de recuo + 0,55 m de espessura); antes ela a atravessava e
          // formava um "+" sobre o asfalto.
          const STOP_PAD = 1.65;
          if (e === 'V' && info.vertical) {
            const avenue = net.roadGroupSpan(gx, gz, 'z').length >= 4;
            g.fillStyle = avenue ? 'rgba(245,240,220,.85)' : 'rgba(250,200,60,.9)';
            const lo = n === 'X' ? STOP_PAD : 0, hi = s2 === 'X' ? CS - STOP_PAD : CS;
            for (let m = lo; m < hi; m += 0.5)
              if (centerlineDashAt(worldZ + m))
                g.fillRect(px + S - 1, pz + m * pxPerM, 2, 0.5 * pxPerM);
          }
          if (s2 === 'V' && info.horizontal) {
            const avenue = net.roadGroupSpan(gx, gz, 'x').length >= 4;
            g.fillStyle = avenue ? 'rgba(245,240,220,.85)' : 'rgba(250,200,60,.9)';
            const lo = w === 'X' ? STOP_PAD : 0, hi = e === 'X' ? CS - STOP_PAD : CS;
            for (let m = lo; m < hi; m += 0.5)
              if (centerlineDashAt(worldX + m))
                g.fillRect(px + m * pxPerM, pz + S - 1, 0.5 * pxPerM, 2);
          }
        }
      } else if (cell === 'S') {
        const corner = cornerOf(gx, gz);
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
        if (corner) {
          // Canto arredondado voltado pro cruzamento: o bico da calçada
          // é cortado num quarto de círculo (vira asfalto) e o meio-fio
          // acompanha o arco — o carro faz a curva por fora dele.
          const dx = corner.e ? 1 : -1, dz = corner.s ? 1 : -1;
          g.save();
          g.translate(px + (dx > 0 ? S : 0), pz + (dz > 0 ? S : 0));
          g.scale(dx, dz); // local: canto em (0,0), calçada em x,y < 0
          g.drawImage(tiles.V, 0, 0, 64, 64, -rpx, -rpx, rpx, rpx);
          g.save();
          g.beginPath();
          g.moveTo(0, -rpx);
          g.arc(-rpx, -rpx, rpx, 0, Math.PI / 2);
          g.closePath();
          g.clip();
          g.drawImage(tiles.S, 0, 0, 64, 64, -rpx, -rpx, rpx, rpx);
          g.restore();
          g.strokeStyle = 'rgba(20,24,30,.4)'; g.lineWidth = 1;
          g.beginPath(); g.arc(-rpx, -rpx, rpx + 0.5, 0, Math.PI / 2); g.stroke();
          g.strokeStyle = 'rgba(250,246,232,.95)'; g.lineWidth = 2;
          g.beginPath(); g.arc(-rpx, -rpx, rpx, 0, Math.PI / 2); g.stroke();
          g.restore();
        }
        g.fillStyle = 'rgba(250,246,232,.95)';
        if ('VX'.includes(n) && !(corner && corner.n)) g.fillRect(px, pz, S, 2);
        if ('VX'.includes(s2) && !(corner && corner.s)) g.fillRect(px, pz + S - 2, S, 2);
        if ('VX'.includes(w) && !(corner && corner.w)) g.fillRect(px, pz, 2, S);
        if ('VX'.includes(e) && !(corner && corner.e)) g.fillRect(px + S - 2, pz, 2, S);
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
      const collar = 10 * S / 16; // escala com o canvas (build 63)
      g.fillRect(p.x * S - collar / 2, p.z * S - collar / 2, collar, collar);
      g.strokeStyle = 'rgba(250,246,232,.8)'; g.lineWidth = 1.4 * S / 16;
      g.strokeRect(p.x * S - collar / 2, p.z * S - collar / 2, collar, collar);
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    // Relevo (build 79): chunk com altura fora do plano ganha
    // segmentos por célula e vértice na altura do terreno (mesma
    // conta bilinear do pouso); chunk plano segue 1 quad, custo
    // zero. Build 81: vale também pra chunk que só desce (costa
    // do piloto, areia/mar abaixo de 0) — pela maior altura ele
    // lia plano e o quad a y=0 cortava a encosta do vizinho.
    const hasRelief = terrainVariesInCells(manifest,
      data.chunk[0] * CH - 1, data.chunk[1] * CH - 1, CH + 2, CH + 2);
    const groundGeo = hasRelief
      ? new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, CH, CH)
      : new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE);
    groundGeo.rotateX(-Math.PI / 2);
    groundGeo.translate(CHUNK_SIZE / 2, 0, CHUNK_SIZE / 2);
    if (hasRelief) {
      const pos = groundGeo.attributes.position;
      for (let i = 0; i < pos.count; i++)
        pos.setY(i, terrainHeightAt(manifest,
          ox + pos.getX(i), oz + pos.getZ(i)));
      groundGeo.computeVertexNormals();
    }
    // Relevo angular (build 84): faceta chapada por triângulo,
    // sem normal suavizada — patamar, rampa reta e quina leem
    // como polígono, igual ao resto do jogo. Sem isto o
    // computeVertexNormals arredondava a luz e o morro voltava
    // a ter cara de relevo real.
    const ground = new THREE.Mesh(groundGeo,
      new THREE.MeshLambertMaterial({ map: tex, flatShading: hasRelief }));
    ground.receiveShadow = level === 2; ground.name = 'chunk-ground';
    group.add(ground);
    }

    // ---------- base de toda estrutura (build 85) ----------
    // Fundação/muro de arrimo fundido por material (1 malha por
    // material/chunk): topo no piso da estrutura — acima do
    // chão mais alto da pegada — e fundo abaixo do mais baixo.
    // Prédio, construção, árvore, poste, barraca, banco,
    // guarda-sol, lixeira e arbusto assentam no topo da base
    // deles; a colisão lê a mesma conta (props.seatFloor).
    const baseGeos: Record<BaseMaterial, any[]> = {
      concreto: [], terra: [], madeira: [],
    };
    const addBaseBox = (
      cx: number, cz: number, hw: number, hd: number,
      floorY: number, bottomY: number, material: BaseMaterial,
    ) => {
      const box = new THREE.BoxGeometry(hw * 2, floorY - bottomY, hd * 2);
      box.translate(cx, (floorY + bottomY) / 2, cz);
      baseGeos[material].push(box);
    };
    // Base REDONDA (build 86): canteiro circular da árvore/
    // palmeira — cilindro de terra com o mesmo topo/fundo da
    // caixa que a colisão usa (pegada quadrada conservadora).
    const addBaseRound = (
      cx: number, cz: number, radius: number,
      floorY: number, bottomY: number, material: BaseMaterial,
    ) => {
      const cyl = new THREE.CylinderGeometry(
        radius, radius, floorY - bottomY, 14);
      cyl.translate(cx, (floorY + bottomY) / 2, cz);
      baseGeos[material].push(cyl);
    };
    // Assenta uma pegada (coords locais do chunk) e registra a
    // base dela; devolve o Y do piso pra instância.
    const seatStructure = (
      cx: number, cz: number, hw: number, hd: number,
      lip: number, material: BaseMaterial,
      shape: 'box' | 'round' = 'box',
    ): number => {
      const seat = seatFloor(manifest, ox + cx, oz + cz, hw, hd, lip);
      if (seat.hasBase) {
        if (shape === 'round')
          addBaseRound(cx, cz, hw, seat.floorY, seat.bottomY, material);
        else
          addBaseBox(cx, cz, hw, hd, seat.floorY, seat.bottomY, material);
      }
      return seat.floorY;
    };
    const seatProp = (
      kind: string, cx: number, cz: number, swapped: boolean,
    ): number => {
      const ext = propBaseHalfExtents(kind, swapped);
      if (!ext) return groundY(cx, cz);
      return seatStructure(cx, cz, ext.hw, ext.hd,
        PROP_BASE_LIP, ext.material, ext.shape);
    };
    const flushBases = () => {
      const colors: Record<BaseMaterial, number> = {
        concreto: 0xa89a84, terra: 0x8a6844, madeira: 0x9c6b47,
      };
      for (const material of Object.keys(baseGeos) as BaseMaterial[]) {
        if (!baseGeos[material].length) continue;
        let bMat = this.baseMats[material];
        if (!bMat) {
          bMat = new THREE.MeshLambertMaterial({ color: colors[material] });
          this.baseMats[material] = bMat;
        }
        const mesh = new THREE.Mesh(mergeGeos(baseGeos[material]), bMat);
        mesh.name = 'base-' + material;
        mesh.receiveShadow = level === 2;
        mesh.castShadow = level >= 1;
        group.add(mesh);
      }
    };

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
      // Greedy meshing 2D: funde retângulos contíguos de água em X e Z
      // (um chunk inteiro de mar vira 1 único quad em vez de CH faixas).
      const grid = new Uint8Array(CH * CH);
      const used = new Uint8Array(CH * CH);
      for (const [x, z] of waterCells) grid[z * CH + x] = 1;
      const planes: any[] = [];
      for (let z = 0; z < CH; z++) {
        for (let x = 0; x < CH; x++) {
          const idx = z * CH + x;
          if (!grid[idx] || used[idx]) continue;
          let w = 1;
          while (x + w < CH && grid[z * CH + x + w] && !used[z * CH + x + w]) w++;
          let h = 1;
          expandZ: while (z + h < CH) {
            for (let dx = 0; dx < w; dx++) {
              const ni = (z + h) * CH + x + dx;
              if (!grid[ni] || used[ni]) break expandZ;
            }
            h++;
          }
          for (let dz = 0; dz < h; dz++) {
            for (let dx = 0; dx < w; dx++) used[(z + dz) * CH + x + dx] = 1;
          }
          const p = new THREE.PlaneGeometry(w * CS + 0.4, h * CS + 0.4);
          p.rotateX(-Math.PI / 2);
          p.translate((x + w * 0.5) * CS, 0.07, (z + h * 0.5) * CS);
          planes.push(p);
        }
      }
      const sea = new THREE.Mesh(mergeGeos(planes), this.mats.water);
      sea.name = 'agua';
      sea.receiveShadow = false;
      group.add(sea);
    }
    if (foamCells.length) {
      const foamRows = new Map<number, number[]>();
      for (const [x, z] of foamCells) {
        const list = foamRows.get(z);
        if (list) list.push(x); else foamRows.set(z, [x]);
      }
      const planes: any[] = [];
      for (const [z, xs] of foamRows) {
        xs.sort((a, b) => a - b);
        let start = xs[0], prev = xs[0];
        for (let i = 1; i <= xs.length; i++) {
          if (i < xs.length && xs[i] === prev + 1) { prev = xs[i]; continue; }
          const span = prev - start + 1;
          const cx = ((start + prev + 1) * 0.5) * CS;
          const p = new THREE.PlaneGeometry(span * CS + 0.4, CS * 0.85);
          p.rotateX(-Math.PI / 2);
          p.translate(cx, Math.max(0.1, groundY(cx, z * CS) + 0.06), z * CS + CS * 0.32);
          planes.push(p);
          if (i < xs.length) { start = xs[i]; prev = xs[i]; }
        }
      }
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
      mesh.receiveShadow = level === 2;
      group.add(mesh);
    };
    const addAsset = (name: string, places: Place[], shadow: boolean,
                      nodeName = '', label = '') => {
      if (!places.length) return;
      // Build 85: cada instância já vem assentada no piso da
      // BASE dela (seatFloor, mesma conta da colisão) — nada de
      // somar a altura do terreno ponto a ponto, que enterrava
      // o lado de cima da ladeira e flutuava o de baixo. Píer é
      // deck sobre a água: altura absoluta.
      if (tryAddProceduralPropInstances(group, name, places, shadow, level === 2, nodeName, label)) {
        return;
      }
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
    // Base de cada prédio/construção (build 85, o 90° da
    // paleta): fundação de concreto com o topo acima do chão
    // mais alto da footprint (+ margem) e o fundo abaixo do
    // mais baixo — muro de arrimo dos dois lados da ladeira.
    // O prédio inteiro (tiles, andares, topo, caixa-d'água)
    // assenta nesse piso único; a colisão usa o mesmo Y.
    const buildingFloor = new Map<object, number>();
    for (const b of data.buildings) {
      const f = footprint(b);
      buildingFloor.set(b, seatStructure(f.cx, f.cz,
        f.w / 2 + BUILDING_BASE_MARGIN, f.d / 2 + BUILDING_BASE_MARGIN,
        BUILDING_BASE_LIP, 'concreto'));
    }
    // Construções dos distritos (build 75): casa/sobrado/loja/
    // mercado/galpão/fábrica instanciados por tipo (1 draw call
    // por tipo/chunk), frente pra calçada, variante do atlas por
    // prédio. Centro usa o modelo completo, anéis o LOD do mesmo
    // builder — fonte única com o debug, como o kit de prédio.
    const constructions = data.buildings.filter(b => isConstruction(b.type));
    if (constructions.length) {
      const byType = new Map<string, Place[]>();
      for (const b of constructions) {
        const f = footprint(b);
        const gx = data.chunk[0] * CH + b.x;
        const gz = data.chunk[1] * CH + b.z;
        const lay = constructionLayout(b, gx, gz, charAt);
        const proc = level === 2
          ? buildDistrictConstruction(b.type, gx, gz, f.w, f.d, b.h, group)
          : buildDistrictConstructionLod(b.type, gx, gz, f.w, f.d, b.h);
        if (proc) {
          proc.position.set(f.cx, buildingFloor.get(b)!, f.cz);
          proc.rotation.y = lay.ry;
          group.add(proc);
          continue;
        }
        const list = byType.get(b.type) || [];
        list.push({
          x: f.cx, y: buildingFloor.get(b)!, z: f.cz,
          sx: lay.sx, sy: lay.sy, sz: lay.sz,
          ry: lay.ry, variant: lay.variant,
        });
        byType.set(b.type, list);
      }
      for (const [type, places] of byType)
        addAsset(level === 2 ? type : type + '-lod', places,
          level >= 1);
    }
    const predios = data.buildings.filter(b => !isConstruction(b.type));
    if (predios.length) {
      // Kit do debug no mundo: térreo comercial + andares
      // empilhados + topo, tiles na largura, variante do atlas por
      // prédio. Centro usa o kit completo, anel vizinho o LOD.
      const asset = level === 2 ? 'predio' : 'predio-lod';
      // Sombra é metade do custo no Centro: só térreo + andares
      // baixos projetam (sol alto, sombra do prédio vem da base);
      // andares altos do chunk central usam o módulo LOD.
      const terreo: Place[] = [], andar: Place[] = [],
        andarAlto: Place[] = [], topo: Place[] = [], caixa: Place[] = [];
      for (const b of predios) {
        const f = footprint(b), lay = buildingLayout(b);
        const floorY = buildingFloor.get(b)!;
        const cos = Math.cos(lay.ry), sin = Math.sin(lay.ry);
        for (let t = 0; t < lay.nx; t++) {
          const off = (t - (lay.nx - 1) / 2) * lay.tileW;
          const x = f.cx + off * cos, z = f.cz - off * sin;
          terreo.push({
            x, y: floorY, z, sx: lay.terreoSx, sy: lay.terreoSy, sz: lay.sz,
            ry: lay.ry, variant: lay.variant,
          });
          for (let i = 0; i < lay.floors; i++) {
            const place = {
              x, y: floorY + 3.6 + i * 3.2 * lay.andarSy, z,
              sx: lay.sx, sy: lay.andarSy, sz: lay.sz,
              ry: lay.ry, variant: lay.variant,
            };
            if (i < 5) andar.push(place);
            else andarAlto.push(place);
          }
          topo.push({
            x, y: floorY + b.h - 0.145, z,
            sx: lay.tileW / 8.34, sy: 1, sz: lay.depth / 8.34,
            ry: lay.ry, variant: lay.variant,
          });
        }
        // Build 60: caixa-d'água com escala uniforme (sempre redonda)
        // no mesmo ponto do tile em que ficava dentro do topo.
        for (const p of roofTankPlacements(b, f.cx, f.cz)) caixa.push({
          x: p.x, y: floorY + p.y, z: p.z, sx: p.s, sy: 1, sz: p.s,
          ry: p.ry, variant: lay.variant,
        });
      }
      // Kit procedural de prédios altos (Fase 5): substitui predio.glb e predio-lod.glb
      // mantendo InstancedMesh por camada (1 draw call por camada/chunk).
      const addProcPredio = (
        geoKey: string,
        makeGeo: () => any,
        matKey: string,
        makeMat: () => any,
        places: Place[],
        castShadow: boolean,
        tintPalette: number[],
      ) => {
        if (!places.length) return;
        const geo = getPredioGeo(geoKey, makeGeo);
        const mat = getPredioMat(matKey, makeMat);
        const mesh = new THREE.InstancedMesh(geo, mat, places.length);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = level >= 1;
        const col = new THREE.Color();
        const dummy = new THREE.Object3D();
        for (let i = 0; i < places.length; i++) {
          const p = places[i];
          dummy.position.set(p.x, p.y, p.z);
          dummy.rotation.set(0, p.ry || 0, 0);
          dummy.scale.set(p.sx, p.sy, p.sz);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          col.setHex(tintPalette[(p.variant || 0) % tintPalette.length]);
          mesh.setColorAt(i, col);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.name = 'predio-proc-' + geoKey;
        group.add(mesh);
      };
      const predioWalls = [0xe2e8f0, 0xf1ece1, 0xd8e2ec, 0xe8dfd1, 0xdbe4ea, 0xeadcd2];
      const predioBase = [0x94a3b8, 0xa8a29e, 0x7c8ea0, 0x8d837a];
      const predioRoof = [0x64748b, 0x576374, 0x6b7280];
      const predioTank = [0x2563eb, 0x1d4ed8, 0x3b82f6];
      const mkBox = (w: number, h: number, d: number) => () => {
        const g = new THREE.BoxGeometry(w, h, d);
        g.translate(0, h / 2, 0);
        return g;
      };
      addProcPredio('terreo', mkBox(8.34, 3.6, 8.34), 'predio-base-tex',
        () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: createPredioGroundTex(), roughness: 0.86 }),
        terreo, level >= 1, predioBase);
      const getWallMat = () => {
        if (!predioWallMat) {
          const { map, emissiveMap } = createPredioWallMaterials();
          predioWallMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map,
            emissive: new THREE.Color(0xffd089),
            emissiveMap,
            emissiveIntensity: 0,
            roughness: 0.78,
          });
          predioWallMat.userData.shared = true;
        }
        return predioWallMat;
      };
      addProcPredio(level === 2 ? 'andar' : 'andar-lod', mkBox(8.34, 3.2, 8.34), 'predio-wall-tex',
        getWallMat,
        andar, level >= 1, predioWalls);
      addProcPredio('andar-alto', mkBox(8.34, 3.2, 8.34), 'predio-wall-tex',
        getWallMat,
        andarAlto, false, predioWalls);
      addProcPredio('topo', mkBox(8.34, 0.35, 8.34), 'predio-roof-tex',
        () => new THREE.MeshStandardMaterial({ color: 0xffffff, map: createPredioRoofTex(), roughness: 0.9 }),
        topo, false, predioRoof);
      addProcPredio('caixa', () => {
        const g = new THREE.CylinderGeometry(0.65, 0.65, 1.15, 8);
        g.translate(0, 0.575, 0);
        return g;
      }, 'predio-tank',
        () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }),
        caixa, false, predioTank);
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
          // Porte variado (build 86): copa de 0,72× a 1,38× e
          // altura desacoplada da largura — floresta de verdade
          // não tem árvore clonada. Colisão do tronco segue a
          // pegada da base; copa não colide (build 49).
          const k = 0.72 + ((p.seed * 37) % 100) / 100 * 0.66;
          const ky = k * (0.85 + ((p.seed * 53) % 100) / 100 * 0.45);
          return {
            x: p.x * CS, y: seatProp('arvore', p.x * CS, p.z * CS, false),
            z: p.z * CS, sx: k, sy: ky, sz: k,
            ry: p.seed, variant: p.seed % 6,
          };
        }), propShadow);
    // Palmeira: rotação pelo seed casa com a colisão (props.ts);
    // verde varia pela coluna do atlas (build 34, sem tint).
    addAsset(assetFor('palmeira'), byKind('palmeira').map(p => ({
      x: p.x * CS, y: seatProp('palmeira', p.x * CS, p.z * CS, false),
      z: p.z * CS, sx: 1, sy: 1, sz: 1,
      ry: propRotation(p.seed), variant: p.seed % 4,
    })), propShadow);
    // Guarda-sol (copa+haste+cadeira+areia), listra por seed.
    addAsset(assetFor('guarda-sol'), byKind('guarda-sol').map(p => ({
      x: p.x * CS, y: seatProp('guarda-sol', p.x * CS, p.z * CS, false),
      z: p.z * CS, sx: 1, sy: 1, sz: 1,
      ry: propRotation(p.seed), variant: p.seed % 4,
    })), propShadow);
    // Barraca: balcão, banquinhos, mercadoria e telhado listrado.
    // Seed é sempre 0 (fileira alinhada), então a variante de
    // listra vem do hash da célula global.
    addAsset(assetFor('barraca'), byKind('barraca').map(p => {
      const gx = data.chunk[0] * CH + Math.floor(p.x);
      const gz = data.chunk[1] * CH + Math.floor(p.z);
      return {
        x: p.x * CS,
        y: seatProp('barraca', p.x * CS, p.z * CS, (p.seed % 4) % 2 === 1),
        z: p.z * CS, sx: 1, sy: 1, sz: 1,
        ry: (p.seed % 4) * Math.PI / 2,
        variant: Math.floor(hash2(gx, gz, 17) * 4),
      };
    }), propShadow);
    if (level >= 1) {
      // Poste de dois globos: base de concreto na calçada em
      // ladeira; no píer, sobre o deck absoluto (sem base).
      const lampBase = (p: { x: number; z: number }) =>
        localCell(Math.floor(p.x), Math.floor(p.z)) === 'I'
          ? 1.2 : seatProp('poste', p.x * CS, p.z * CS, false);
      // Braços do poste (GLB ao longo do X local): na calçada, um globo
      // fica virado para a pista e o outro para dentro da calçada. No
      // píer os braços atravessam o deck.
      const posteRy = (p: { x: number; z: number }) => {
        const lx = Math.floor(p.x), lz = Math.floor(p.z);
        if (localCell(lx, lz) !== 'S') return 0;
        const gx = data.chunk[0] * CH + lx, gz = data.chunk[1] * CH + lz;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
          if ('VX'.includes(charAt(gx + dx, gz + dz))) return Math.atan2(-dz, dx);
        return 0;
      };
      addAsset(assetFor('poste'), byKind('poste').map(p => ({
        x: p.x * CS, y: lampBase(p), z: p.z * CS, sx: 1, sy: 1, sz: 1,
        ry: posteRy(p),
      })), propShadow);
      // Bancos (JSON + derivados do parque), réguas por variante.
      // Build 63 (skill threejs-lighting): sombra só onde ela lê —
      // banco/lixeira/arbusto são baixos e a sombra deles some no
      // texel do mapa; projetar é custo de shadow pass sem leitura.
      addAsset(assetFor('banco'), [
        ...byKind('banco').map(p => ({
          x: p.x * CS,
          y: seatProp('banco', p.x * CS, p.z * CS, (p.seed % 4) % 2 === 1),
          z: p.z * CS, sx: 1, sy: 1, sz: 1,
          ry: (p.seed % 4) * Math.PI / 2, variant: p.seed % 4,
        })),
        ...benchPlacements(data).map(b => ({
          x: b.x,
          y: seatProp('banco', b.x, b.z,
            Math.round(b.rotation / (Math.PI / 2)) % 2 === 1),
          z: b.z, sx: 1, sy: 1, sz: 1,
          ry: b.rotation, variant: b.colorIndex % 4,
        })),
      ], false);
      // Lixeira GLB (build 34: era caixa+tampa procedural).
      addAsset('lixeira', byKind('lixeira').map(p => ({
        x: p.x * CS, y: seatProp('lixeira', p.x * CS, p.z * CS, false),
        z: p.z * CS, sx: 1, sy: 1, sz: 1,
      })), false);
      // (guarda-corpo do píer: fora deste bloco, todos os anéis)
      // Arbustos esparsos no parque (GLB, variante do atlas).
      const parkCells: [number, number][] = [];
      for (let z = 0; z < CH; z++) for (let x = 0; x < CH; x++)
        if (localCell(x, z) === 'P') parkCells.push([x, z]);
      const bushes: Place[] = [];
      for (const [x, z] of parkCells) {
        const gx = data.chunk[0] * CH + x, gz = data.chunk[1] * CH + z;
        // Sub-bosque mais denso (build 86): arbusto preenche o
        // chão entre as árvores, sem virar tapete uniforme.
        if (hash2(gx, gz, 14) > 0.30) continue;
        const s = 0.55 + hash2(gx, gz, 16) * 1.0;
        bushes.push({
          x: (x + 0.5) * CS,
          // Arbusto também assenta: canteiro de terra na ladeira
          // do parque, sem metade enterrada morro acima.
          y: seatStructure((x + 0.5) * CS, (z + 0.5) * CS,
            0.8 * s, 0.8 * s, 0.05, 'terra'),
          z: (z + 0.5) * CS,
          sx: s, sy: s, sz: s, ry: hash2(gx, gz, 22) * 6,
          variant: Math.floor(hash2(gx, gz, 24) * 6),
        });
      }
      addAsset('arbusto', bushes, false);
    }
    flushBases();
    return { group, foodMeshes: [] };
  }
  dispose(group: any) {
    unregisterDistrictSmoke(group);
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
  const nonIdx = geos.map(geo => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    return g;
  });
  let total = 0;
  for (const g of nonIdx) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let off = 0;
  for (const g of nonIdx) {
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv;
    const cnt = pa.count;
    pos.set(pa.array, off * 3);
    nor.set(na.array, off * 3);
    if (ua) uv.set(ua.array, off * 2);
    off += cnt;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}
