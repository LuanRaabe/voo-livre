#!/usr/bin/env python3
"""Pipeline de assets do Voo Livre (build 30, corrigido na 31).

Build 30 migrou todos os assets pro pipeline do carro aprovado
pelo Luan. Build 31 corrige a pintura dos orgânicos (aves por
face, classes do pedestre sem deslocamento) e registra nas
métricas os triângulos únicos do arquivo além dos renderizados
(no carro a malha da roda é reutilizada 4×).

Cada asset: forma fiel à referência (arredondada onde ela é
arredondada), UV + atlas de paleta 256² compartilhado (1 material),
AO assado em COLOR_0, .glb real fora do bundle via GLTFLoader,
variantes por coluna do atlas, orçamento de triângulos declarado,
métricas antes/depois pro debug. Carro segue em tools/car-pilot/.

Saídas: assets/<nome>.glb + src/assets/assetMetrics.ts +
referencias/preview-build31-assets.png (conferência visual).
Uso: python3 tools/assets-pipeline/build_assets.py
"""
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

import criaturas
import organic
import pedestre
import pombo_procedural
import props
from glblib import GlbWriter, static_glb

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'

# métricas "antes" medidas na build 29 (base64 embutido / procedural)
BEFORE = {
    'barraca': {'tris': 17086, 'embeddedChars': 224504},
    'palmeira': {'tris': 10000, 'embeddedChars': 132824},
    'guarda-sol': {'tris': 10078, 'embeddedChars': 129240},
    'carro': {'tris': 10570, 'embeddedChars': 130216},
    'pombo': {'tris': 10539, 'embeddedChars': 190044},
    'corvo': {'tris': 10667, 'embeddedChars': 183144},
    'gaivota': {'tris': 10541, 'embeddedChars': 194708},
    'pedestre': {'tris': 10000, 'embeddedChars': 0},
    'arvore': {'tris': 0, 'embeddedChars': 0},
    'banco': {'tris': 0, 'embeddedChars': 0},
    'poste': {'tris': 0, 'embeddedChars': 0},
    'predio': {'tris': 0, 'embeddedChars': 0},
    'pier': {'tris': 0, 'embeddedChars': 0},
    'pizza': {'tris': 0, 'embeddedChars': 0},
    'comida-praia': {'tris': 0, 'embeddedChars': 0},
    'galinha': {'tris': 10000, 'embeddedChars': 0},
    'dragao': {'tris': 10000, 'embeddedChars': 0},
}


def glb_unique_counts(path):
    """Triângulos/primitivas únicos gravados no arquivo.

    Diferem dos renderizados quando uma malha é reutilizada por
    vários nós (roda do carro ×4). O debug mostra os dois números
    pra métrica não parecer divergente do GLB.
    """
    data = path.read_bytes()
    json_len = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    tris = 0
    primitives = 0
    for mesh in gltf.get('meshes', []):
        for prim in mesh.get('primitives', []):
            primitives += 1
            if 'indices' in prim:
                tris += gltf['accessors'][prim['indices']]['count'] // 3
            else:
                pos = prim['attributes']['POSITION']
                tris += gltf['accessors'][pos]['count'] // 3
    return tris, primitives


def render_preview(items, out_path, cols=4, cell=360):
    """Rasterizador simples (painter + lambert) pra conferência
    visual dos GLBs gerados contra as referências, sem GPU."""
    rows = math.ceil(len(items) / cols)
    img = Image.new('RGB', (cols * cell, rows * (cell + 26)), (240, 244, 248))
    draw = ImageDraw.Draw(img)
    for idx, (name, positions, tris, colors) in enumerate(items):
        cx = (idx % cols) * cell
        cy = (idx // cols) * (cell + 26)
        draw.text((cx + 10, cy + 6), name, fill=(23, 48, 66))
        pos = np.array(positions, dtype=float)
        tri = np.array(tris)
        col = np.array(colors, dtype=float)
        center = (pos.min(axis=0) + pos.max(axis=0)) / 2
        span = max((pos.max(axis=0) - pos.min(axis=0)).max(), 0.01)
        # câmera 3/4 como as referências
        yaw, pitch = math.radians(-32), math.radians(24)
        ry = np.array([[math.cos(yaw), 0, math.sin(yaw)], [0, 1, 0],
                       [-math.sin(yaw), 0, math.cos(yaw)]])
        rx = np.array([[1, 0, 0], [0, math.cos(pitch), -math.sin(pitch)],
                       [0, math.sin(pitch), math.cos(pitch)]])
        view = (pos - center) @ ry.T @ rx.T
        scale = (cell - 50) / span
        sx = cx + cell / 2 + view[:, 0] * scale
        sy = cy + 26 + cell / 2 - view[:, 1] * scale
        depth = view[tri].mean(axis=1)[:, 2]
        order = np.argsort(depth)  # longe primeiro (z menor = longe)
        light = np.array([0.45, 0.8, 0.4])
        light = light / np.linalg.norm(light)
        a, b, c = pos[tri[:, 0]], pos[tri[:, 1]], pos[tri[:, 2]]
        n = np.cross(b - a, c - a)
        ln = np.linalg.norm(n, axis=1, keepdims=True)
        n = n / np.maximum(ln, 1e-12)
        shade_k = 0.55 + 0.45 * np.abs(n @ light)
        face_col = col[tri].mean(axis=1) * shade_k[:, None]
        for t in order:
            pts = [(sx[tri[t, k]], sy[tri[t, k]]) for k in range(3)]
            cc = tuple(int(max(0, min(255, v))) for v in face_col[t])
            draw.polygon(pts, fill=cc)
    img.save(out_path)
    return out_path


def mesh_preview_data(mesh, atlas):
    positions, _n, uvs, colors_ao, index = mesh.finish()
    tris = np.array(index).reshape(-1, 3)
    img = atlas.img
    cols = []
    for (u, v), ao in zip(uvs, colors_ao):
        px = img.getpixel((min(255, int(u * 256)), min(255, int(v * 256))))
        cols.append([px[0] * ao, px[1] * ao, px[2] * ao])
    return positions, tris, cols


def build_predio_glb(name, lod, budget, metrics, previews):
    meshes, atlas = props.build_predio(lod=lod)
    w = GlbWriter(atlas.png())
    nodes, total_tris = [], 0
    y = 0.0
    for node_name, height in [('terreo', 3.6), ('andar', 3.2),
                              ('andar2', 3.2), ('topo', 0),
                              ('caixa-dagua', 0)]:
        mesh = meshes['andar' if node_name.startswith('andar') else node_name]
        positions, normals, uvs, colors, index = mesh.finish()
        mesh_idx, tris = w.add_mesh(node_name, positions, normals, uvs,
                                    colors, index)
        total_tris += tris
        nodes.append(w.add_node(node_name, mesh=mesh_idx,
                                translation=[0, y, 0], scale=[0.001] * 3))
        y += height
    root = w.add_node(name, children=nodes)
    w.extras = {'build': 32 if lod else 31, 'tris': total_tris,
                'drawCalls': 5,
                'atlas': '256x256 paleta compartilhada',
                'ao': 'COLOR_0 assado por vértice',
                'variantBandRows': atlas.band, 'budget': budget,
                'kit': 'terreo 3,6m + andar 3,2m repetível + topo + caixa-dagua'
                       + (' (LOD)' if lod else '')}
    size = w.write(ASSETS / f'{name}.glb', [root])
    metrics[name] = {'tris': total_tris, 'bytes': size,
                     'drawCalls': 5, 'budget': budget,
                     'variantBandRows': atlas.band}
    # preview do kit montado (terreo + 2 andares + topo + caixa-dagua)
    all_pos, all_tri, all_col = [], [], []
    y = 0.0
    for node_name, height in [('terreo', 3.6), ('andar', 3.2),
                              ('andar', 3.2), ('topo', 0),
                              ('caixa-dagua', 0)]:
        p, t, c = mesh_preview_data(meshes[node_name], atlas)
        base = len(all_pos)
        all_pos += [(x, yy + y, z) for x, yy, z in p]
        all_tri += [[i + base for i in tri] for tri in t]
        all_col += c
        y += height
    previews.append((name + ' (kit)', all_pos, all_tri, all_col))
    print(name, metrics[name])


def main():
    ASSETS.mkdir(exist_ok=True)
    metrics = {}
    previews = []

    static_builders = [
        ('barraca', props.build_barraca, 1600, False),
        ('palmeira', props.build_palmeira, 1200, False),
        ('guarda-sol', props.build_guarda_sol, 1200, False),
        ('arvore', props.build_arvore, 1200, False),
        ('banco', props.build_banco, 800, False),
        ('poste', props.build_poste, 800, False),
        ('pizza', props.build_pizza, 1300, False),
        ('comida-praia', props.build_comida_praia, 800, False),
        # build 34: fim dos procedurais de runtime (fonte única GLB)
        ('lixeira', props.build_lixeira, 200, False),
        ('arbusto', props.build_arbusto, 400, False),
        ('peixe', props.build_peixe, 600, False),
        ('fruta', props.build_fruta, 400, False),
        ('pipoca', props.build_pipoca, 700, False),
        ('resto', props.build_resto, 400, False),
        ('nuvem', props.build_nuvem, 400, False),
        ('olhos', props.build_olhos, 300, False),
        # build 32: LODs do anel externo (mesmo builder, lod=True)
        ('barraca-lod', props.build_barraca, 600, True),
        ('palmeira-lod', props.build_palmeira, 400, True),
        ('guarda-sol-lod', props.build_guarda_sol, 400, True),
        ('arvore-lod', props.build_arvore, 500, True),
        ('banco-lod', props.build_banco, 300, True),
        ('poste-lod', props.build_poste, 450, True),
    ]
    for name, builder, budget, lod in static_builders:
        mesh, atlas = builder(lod=lod) if lod else builder()
        info = static_glb(ASSETS / f'{name}.glb', name, mesh, atlas,
                          extras={'budget': budget})
        info['budget'] = budget
        metrics[name] = info
        previews.append((name, *mesh_preview_data(mesh, atlas)))
        print(name, info)

    # píer: deck + guarda-corpo como nós separados num GLB só
    meshes, atlas = props.build_pier()
    w = GlbWriter(atlas.png())
    nodes, total_tris = [], 0
    for node_name in ('deck', 'guarda-corpo'):
        positions, normals, uvs, colors, index = meshes[node_name].finish()
        mesh_idx, tris = w.add_mesh(node_name, positions, normals, uvs,
                                    colors, index)
        total_tris += tris
        nodes.append(w.add_node(node_name, mesh=mesh_idx,
                                scale=[0.001] * 3))
    root = w.add_node('pier', children=nodes)
    w.extras = {'build': 31, 'tris': total_tris, 'drawCalls': 2,
                'atlas': '256x256 paleta compartilhada',
                'ao': 'COLOR_0 assado por vértice',
                'variantBandRows': atlas.band, 'budget': 800}
    size = w.write(ASSETS / 'pier.glb', [root])
    metrics['pier'] = {'tris': total_tris, 'bytes': size, 'drawCalls': 2,
                       'budget': 800, 'variantBandRows': atlas.band}
    p1 = mesh_preview_data(meshes['deck'], atlas)
    p2 = mesh_preview_data(meshes['guarda-corpo'], atlas)
    base = len(p1[0])
    previews.append(('pier', list(p1[0]) + list(p2[0]),
                     list(p1[1]) + [[i + base for i in t] for t in p2[1]],
                     list(p1[2]) + list(p2[2])))
    print('pier', metrics['pier'])

    # prédio: kit com 3 nós (terreo/andar/topo) num GLB só;
    # build 32 soma o kit LOD do anel externo (predio-lod)
    for predio_name, predio_lod, predio_budget in [
            ('predio', False, 2400), ('predio-lod', True, 1100)]:
        build_predio_glb(predio_name, predio_lod, predio_budget,
                         metrics, previews)


    # aves (jogador/debug) + LOD pros bots
    # Build 81: o pombo é procedural estilizado com cores por vértice
    # (sem textura/UV) em pombo_procedural.py; corvo/gaivota seguem orgânicos.
    for name in ('pombo', 'corvo', 'gaivota'):
        if name == 'pombo':
            metrics['pombo'] = pombo_procedural.export_glb(
                'pombo', False, ASSETS / 'pombo.glb',
                ROOT / 'referencias' / 'pombo.glb.gz.b64')
            print('pombo', metrics['pombo'])
            metrics['pombo-lod'] = pombo_procedural.export_glb(
                'pombo-lod', True, ASSETS / 'pombo-lod.glb',
                ROOT / 'referencias' / 'pombo-lod.glb.gz.b64')
            print('pombo-lod', metrics['pombo-lod'])
            continue
        writer, node, info = organic.build_bird(name, target=2800)
        info['bytes'] = writer.write(ASSETS / f'{name}.glb', [node])
        info['budget'] = 3500
        metrics[name] = info
        print(name, info)
        writer, node, info = organic.build_bird(name, target=900)
        info['bytes'] = writer.write(ASSETS / f'{name}-lod.glb', [node])
        info['budget'] = 1200
        metrics[name + '-lod'] = info
        print(name + '-lod', info)

    # builds 52-55: criaturas Hunyuan (galinha/dragao, so debug)
    for name, builder in criaturas.BUILDERS.items():
        for lod in (False, True):
            asset = name + ('-lod' if lod else '')
            writer, node, info = builder(lod=lod)
            info['bytes'] = writer.write(ASSETS / f'{asset}.glb', [node])
            metrics[asset] = info
            print(asset, info)

    # build 39/40: pedestre refeito do zero, ossos refeitos (tools/assets-pipeline/pedestre.py)
    writer, node, info = pedestre.build_pedestrian(target=2300)
    info['bytes'] = writer.write(ASSETS / 'pedestre.glb', [node])
    info['budget'] = 2500
    metrics['pedestre'] = info
    print('pedestre', info)

    # carro: gerado por tools/car-pilot (aprovado nas builds 27-29),
    # virou o oficial; métricas medidas do arquivo.
    car_bytes = (ASSETS / 'carro.glb').read_bytes()
    metrics['carro'] = {'tris': 3464, 'bytes': len(car_bytes),
                        'drawCalls': 5, 'budget': 3500,
                        'variantBandRows': 2}

    for name, info in metrics.items():
        base = name.replace('-lod', '')
        info['beforeTris'] = BEFORE.get(base, {}).get('tris', 0)
        info['beforeChars'] = BEFORE.get(base, {}).get('embeddedChars', 0)
        unique_tris, unique_primitives = glb_unique_counts(
            ASSETS / f'{name}.glb')
        info['uniqueTris'] = unique_tris
        info['uniquePrimitives'] = unique_primitives

    ts = ('// Gerado por tools/assets-pipeline/build_assets.py '
          '(build 31) — não editar na mão.\n'
          '// Métricas antes/depois de cada asset migrado pro pipeline\n'
          '// do carro (GLB + atlas de paleta + AO assado), pro debug.\n'
          'export interface AssetMetrics {\n'
          '  tris: number; bytes: number; drawCalls: number;\n'
          '  uniqueTris: number; uniquePrimitives: number;\n'
          '  budget?: number; variantBandRows: number;\n'
          '  beforeTris: number; beforeChars: number;\n'
          '  verts?: number; before?: number; clips?: string[];\n'
          '  variantGrid?: [number, number];\n'
          '}\n'
          'export const ASSET_METRICS: Record<string, AssetMetrics> = '
          + json.dumps(metrics, indent=2) + ';\n')
    (ROOT / 'src/assets/assetMetrics.ts').write_text(ts)

    out = render_preview(previews,
                         ROOT / 'referencias/preview-build31-assets.png')
    print('preview', out)
    print(json.dumps(metrics, indent=1))


if __name__ == '__main__':
    main()
