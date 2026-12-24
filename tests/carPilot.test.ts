// Carro piloto GLB (build 29): o arquivo em assets/ é um GLB
// válido, dentro do orçamento (até ~3.500 tri na forma refeita
// em loft arredondado), com 1 material,
// atlas embutido, rodas separadas e métricas batendo com o
// carPilotMetrics.ts gerado. O jogo não usa o piloto ainda —
// ele vive só no menu de debug.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { CAR_PILOT_METRICS, CURRENT_CAR_METRICS }
  from '../src/debug/carPilotMetrics';
import { CAR_COLORS } from '../src/gameplay/cars';
import { spinCarPilotWheels } from '../src/debug/carPilot';

const glb = readFileSync('assets/carro-piloto.glb');
const jsonLen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));

describe('carro piloto GLB (build 29)', () => {
  test('GLB válido, quantizado, 1 material e atlas embutido', () => {
    expect(glb.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
    expect(glb.readUInt32LE(4)).toBe(2);
    expect(glb.readUInt32LE(8)).toBe(glb.length);
    expect(gltf.extensionsRequired).toContain('KHR_mesh_quantization');
    expect(gltf.materials.length).toBe(1);
    expect(gltf.images.length).toBe(1);
    expect(gltf.images[0].mimeType).toBe('image/png');
    expect(gltf.extras.build).toBe(29);
  });

  test('orçamento: triângulos, draw calls e tamanho batem', () => {
    expect(CAR_PILOT_METRICS.tris).toBeGreaterThanOrEqual(800);
    expect(CAR_PILOT_METRICS.tris).toBeLessThanOrEqual(3500);
    expect(gltf.extras.tris).toBe(CAR_PILOT_METRICS.tris);
    expect(CAR_PILOT_METRICS.bytes).toBe(glb.length);
    expect(CAR_PILOT_METRICS.drawCalls).toBe(5);
    // Bem mais leve que o atual embutido no bundle.
    expect(CAR_PILOT_METRICS.tris).toBeLessThan(CURRENT_CAR_METRICS.tris / 3);
    expect(CAR_PILOT_METRICS.bytes)
      .toBeLessThan(CURRENT_CAR_METRICS.embeddedChars / 2);
  });

  test('carroceria + 4 rodas separadas nomeadas', () => {
    const names = gltf.nodes.map((n: any) => n.name);
    expect(names).toContain('carroceria');
    for (const roda of ['roda-dir-frente', 'roda-dir-tras',
                        'roda-esq-frente', 'roda-esq-tras'])
      expect(names).toContain(roda);
    expect(gltf.meshes.length).toBe(2); // carroceria + roda compartilhada
    const attrs = gltf.meshes[0].primitives[0].attributes;
    for (const a of ['POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0'])
      expect(attrs[a], a).toBeDefined();
  });

  test('catálogo: piloto ao lado do atual, variantes = cores do jogo', () => {
    const ids = DEBUG_MODELS.map(m => m.id);
    expect(ids.indexOf('carro-piloto')).toBe(ids.indexOf('carro') + 1);
    const pilot = DEBUG_MODELS.find(m => m.id === 'carro-piloto')!;
    expect(pilot.kind).toBe('car-pilot');
    expect(pilot.variants.length).toBe(CAR_COLORS.length);
    expect(pilot.animations.map(a => a.id)).toEqual(['rodas', 'parado']);
  });

  // Build 29: retrovisores refeitos — carcaça larga/baixa e
  // simétrica na altura da cintura, pintura na linha 0 do atlas
  // (acompanha a variante) e espelho claro voltado pra trás.
  test('retrovisores: simetria, proporção, variante e espelho', () => {
    const binOff = 20 + jsonLen + 8;
    const read = (accIdx: number, bytes: number, readFn: string) => {
      const acc = gltf.accessors[accIdx];
      const view = gltf.bufferViews[acc.bufferView];
      const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3 }[acc.type as 'VEC3'];
      const out: number[] = [];
      for (let i = 0; i < acc.count * ncomp; i++)
        out.push((glb as any)[readFn](
          binOff + (view.byteOffset || 0) + i * bytes));
      return out;
    };
    const attrs = gltf.meshes[0].primitives[0].attributes;
    const pos = read(attrs.POSITION, 2, 'readInt16LE'); // mm
    const uv = read(attrs.TEXCOORD_0, 2, 'readUInt16LE');
    const sides = [1, -1].map(side => {
      const pts: number[][] = [];
      for (let i = 0; i < pos.length / 3; i++) {
        const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
        // Região do retrovisor: fora da carroceria, na cintura.
        if (side * x > 955 && y > 940 && y < 1110 && z > 840 && z < 1010)
          pts.push([x, y, z, uv[i * 2], uv[i * 2 + 1]]);
      }
      return pts;
    });
    for (const pts of sides) {
      expect(pts.length).toBeGreaterThan(30);
      const xs = pts.map(p => Math.abs(p[0]));
      const ys = pts.map(p => p[1]);
      const zs = pts.map(p => p[2]);
      const w = Math.max(...xs) - Math.min(...xs);
      const h = Math.max(...ys) - Math.min(...ys);
      const d = Math.max(...zs) - Math.min(...zs);
      expect(w).toBeGreaterThan(h); // larga e baixa, não orelha
      expect(d).toBeLessThan(150); // profundidade curta (antes: 240)
      expect(Math.max(...ys)).toBeLessThan(1110); // na cintura
      // Carcaça pintada: UV na linha 0 (desloca com a variante).
      expect(pts.some(p => p[4] < 8192)).toBe(true);
      // Espelho: região clara do atlas (x 96–160, y 128–160).
      expect(pts.some(p => p[3] > 24576 && p[3] < 40960 &&
        p[4] > 32768 && p[4] < 40960)).toBe(true);
    }
    // Simetria esquerda/direita do alcance externo.
    const reach = sides.map(pts => Math.max(...pts.map(p => Math.abs(p[0]))));
    expect(Math.abs(reach[0] - reach[1])).toBeLessThanOrEqual(2);
  });

  // Regressão build 27→28: a cena do GLB tem nó raiz
  // 'carro-piloto' e as rodas são netas do grupo; o giro olhava
  // só os filhos diretos e nenhuma roda se movia.
  test('spinCarPilotWheels gira as 4 rodas sob o nó raiz do GLB', () => {
    const node = (name: string, children: any[] = []): any => ({
      name, children,
      rotation: { x: 0, y: 0, z: 0,
        set(x: number, y: number, z: number) {
          this.x = x; this.y = y; this.z = z;
        } },
      traverse(fn: (o: any) => void) {
        fn(this);
        for (const c of this.children) c.traverse(fn);
      },
    });
    const rodas = ['roda-dir-frente', 'roda-dir-tras',
      'roda-esq-frente', 'roda-esq-tras'].map(n => node(n));
    const scene = node('', [node('carro-piloto',
      [node('carroceria'), ...rodas])]);
    spinCarPilotWheels(scene, 1.25);
    expect(rodas[0].rotation).toMatchObject({ x: 1.25, y: 0 });
    expect(rodas[1].rotation).toMatchObject({ x: 1.25, y: 0 });
    // Esquerda espelhada: -spin com Y=π = mesmo giro no mundo.
    expect(rodas[2].rotation).toMatchObject({ x: -1.25, y: Math.PI });
    expect(rodas[3].rotation).toMatchObject({ x: -1.25, y: Math.PI });
  });
});
