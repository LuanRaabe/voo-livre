// Criaturas novas (build 54): galinha rechonchuda de asinhas
// curtas e dragãozinho quadrúpede de asas bem largas, só no menu
// de debug pra aprovação visual. GLB do Hunyuan3D decimado no
// pipeline das aves (skin própria, atlas-paleta, orçamento das
// aves) e animações por código como função pura de pose.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { ASSET_NAMES } from '../src/assets/glbAssets';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { DEBUG_MODELS } from '../src/debug/catalog';
import { SPECIES } from '../src/birds/species';
import {
  CREATURE_ANIMS, CREATURE_BONES, CREATURE_VARIANTS,
  creaturePose, CreatureId,
} from '../src/birds/creatureModel';

function parseGlb(name: string) {
  const buf = readFileSync(`assets/${name}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binStart = 20 + jsonLen + 8;
  const prim = gltf.meshes[0].primitives[0];
  const acc = gltf.accessors[prim.attributes.POSITION];
  const view = gltf.bufferViews[acc.bufferView];
  const start = binStart + (view.byteOffset || 0);
  const pos: number[][] = [];
  for (let i = 0; i < acc.count; i++)
    pos.push([0, 1, 2].map(c => buf.readFloatLE(start + (i * 3 + c) * 4)));
  const bbox = [0, 1, 2].map(axis => ({
    min: Math.min(...pos.map(p => p[axis])),
    max: Math.max(...pos.map(p => p[axis])),
  }));
  return { buf, gltf, pos, bbox };
}

describe('criaturas novas no debug (build 54)', () => {
  test('catálogo: galinha e dragão + LODs, sem virar jogável', () => {
    for (const id of ['galinha', 'galinha-lod', 'dragao', 'dragao-lod']) {
      const m = DEBUG_MODELS.find(x => x.id === id)!;
      expect(m, id).toBeDefined();
      expect(m.kind, id).toBe('creature');
      expect(m.group, id).toBe('Criaturas novas');
      expect(ASSET_NAMES as readonly string[], id)
        .toContain(m.assetId!);
      expect(m.variants.length, id).toBe(3);
    }
    // Aprovação primeiro: nenhuma entra nas espécies jogáveis.
    expect(SPECIES.map(s => s.id)).toEqual(['pombo', 'corvo', 'gaivota']);
    const galinha = DEBUG_MODELS.find(x => x.id === 'galinha')!;
    expect(galinha.animations.map(a => a.id))
      .toEqual(['idle', 'andar', 'bater-asas', 'ciscar']);
    const dragao = DEBUG_MODELS.find(x => x.id === 'dragao')!;
    expect(dragao.animations.map(a => a.id))
      .toEqual(['idle', 'andar', 'bater-asas', 'planar']);
  });

  test('GLBs: skin própria, orçamento das aves, LOD menor que metade', () => {
    for (const id of ['galinha', 'dragao'] as CreatureId[]) {
      const { gltf } = parseGlb(id);
      expect(gltf.skins.length, id).toBe(1);
      const jointNames = gltf.skins[0].joints.map(
        (j: number) => gltf.nodes[j].name);
      expect(jointNames, id).toEqual(CREATURE_BONES[id]);
      const prim = gltf.meshes[0].primitives[0];
      expect(prim.attributes.JOINTS_0, id).toBeDefined();
      expect(prim.attributes.WEIGHTS_0, id).toBeDefined();
      expect(gltf.extras.build, id).toBe(54);
      expect(gltf.extras.route, id).toContain('Hunyuan3D');
      expect(ASSET_METRICS[id].tris, id).toBeLessThanOrEqual(2850);
      expect(ASSET_METRICS[id + '-lod'].tris, id)
        .toBeLessThan(ASSET_METRICS[id].tris / 2);
      expect(ASSET_METRICS[id + '-lod'].tris, id)
        .toBeLessThanOrEqual(1200);
      expect(CREATURE_VARIANTS[id].length, id).toBe(3);
    }
    // Galinha usa os mesmos 9 ossos das aves; dragão é quadrúpede.
    expect(CREATURE_BONES.galinha.length).toBe(9);
    expect(CREATURE_BONES.dragao).toContain('legFR');
    expect(CREATURE_BONES.dragao).toContain('legBL');
    expect(CREATURE_BONES.dragao.length).toBe(11);
  });

  test('proporções: galinha rechonchuda de asinha curta, dragão de asa larga', () => {
    const galinha = parseGlb('galinha').bbox;
    const dragao = parseGlb('dragao').bbox;
    const width = (b: typeof galinha) => b[0].max - b[0].min;
    const height = (b: typeof galinha) => b[1].max - b[1].min;
    // Pés no chão na pose de repouso.
    expect(galinha[1].min).toBeGreaterThan(-0.02);
    expect(dragao[1].min).toBeGreaterThan(-0.02);
    // Galinha: corpo ovo (largura ~ altura do corpo) e envergadura
    // curta — bem menor que a do dragão e que a das aves em voo.
    expect(height(galinha)).toBeGreaterThan(0.62);
    expect(height(galinha)).toBeLessThan(0.80);
    expect(width(galinha)).toBeLessThan(0.62);
    // Dragão: asas bem largas (> 1,9 m de envergadura no repouso).
    expect(width(dragao)).toBeGreaterThan(1.9);
    expect(width(dragao)).toBeGreaterThan(width(galinha) * 3);
  });

  test('poses: finitas em loop e com a assinatura de cada animação', () => {
    for (const id of ['galinha', 'dragao'] as CreatureId[]) {
      for (const anim of CREATURE_ANIMS[id]) {
        for (let i = 0; i <= 240; i++) {
          const pose = creaturePose(id, anim.id,
                                    i / 240 * anim.duration * 2);
          for (const p of Object.values(pose.bones))
            for (const v of Object.values(p))
              expect(Number.isFinite(v), `${id}/${anim.id}`).toBe(true);
          expect(Number.isFinite(pose.y), `${id}/${anim.id}`).toBe(true);
          expect(pose.y, `${id}/${anim.id}`).toBeGreaterThan(-0.05);
          expect(pose.y, `${id}/${anim.id}`).toBeLessThan(0.75);
        }
      }
    }
    const maxOver = (id: CreatureId, anim: string,
                     pick: (p: ReturnType<typeof creaturePose>) => number) => {
      let max = -Infinity;
      for (let i = 0; i <= 480; i++)
        max = Math.max(max, pick(creaturePose(id, anim, i / 60)));
      return max;
    };
    // Galinha ciscando: cabeça desce de verdade.
    expect(maxOver('galinha', 'ciscar', p => p.bones.head.rx))
      .toBeGreaterThan(0.7);
    // Galinha batendo: asinha sobe alto e ela sai do chão.
    expect(maxOver('galinha', 'bater-asas', p => p.bones.wingRInner.rz))
      .toBeGreaterThan(1.1);
    expect(maxOver('galinha', 'bater-asas', p => p.y))
      .toBeGreaterThan(0.1);
    // Andar: pernas em oposição (galinha) e diagonal (dragão).
    const gWalk = creaturePose('galinha', 'andar', 0.12);
    expect(Math.sign(gWalk.bones.legR.rx))
      .toBe(-Math.sign(gWalk.bones.legL.rx));
    const dWalk = creaturePose('dragao', 'andar', 0.15);
    expect(Math.sign(dWalk.bones.legFR.rx))
      .toBe(Math.sign(dWalk.bones.legBL.rx));
    expect(Math.sign(dWalk.bones.legFR.rx))
      .toBe(-Math.sign(dWalk.bones.legFL.rx));
    // Dragão: asa dobrada andando, aberta planando, batida ampla.
    expect(creaturePose('dragao', 'andar', 0).bones.wingRInner.rz)
      .toBeLessThan(-0.3);
    expect(Math.abs(creaturePose('dragao', 'planar', 0)
      .bones.wingRInner.rz)).toBeLessThan(0.2);
    expect(maxOver('dragao', 'bater-asas', p => p.bones.wingRInner.rz))
      .toBeGreaterThan(0.65);
    expect(maxOver('dragao', 'planar', p => p.y)).toBeGreaterThan(0.45);
  });
});
