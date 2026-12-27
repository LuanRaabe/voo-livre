#!/usr/bin/env python3
"""Folha de comparação das criaturas (build 54): galinha e dragão
lado a lado com pombo/corvo/gaivota na MESMA escala (provar a
mesma família visual), poses das animações do debug e variantes
de cor. Rasterizador simples (painter + lambert), sem GPU, no
mesmo espírito do preview do build_assets.py.

Uso: python3 tools/assets-pipeline/preview_criaturas.py
Saída: /tmp/preview-galinha-dragao.png +
referencias/preview-galinha-dragao.png.b64 (versionado).
"""
import base64
import io
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REF = ROOT / 'referencias'


def parse_glb(name):
    data = (ASSETS / f'{name}.glb').read_bytes()
    json_len = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    bin_start = 20 + json_len + 8

    def accessor(idx):
        acc = gltf['accessors'][idx]
        view = gltf['bufferViews'][acc['bufferView']]
        start = bin_start + view.get('byteOffset', 0) + acc.get('byteOffset', 0)
        comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4,
                 'MAT4': 16}[acc['type']]
        dtype = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1',
                 5122: '<i2', 5120: 'i1'}[acc['componentType']]
        arr = np.frombuffer(data, dtype=dtype, count=acc['count'] * comps,
                            offset=start).reshape(acc['count'], comps)
        return arr.astype(float), acc

    prim = gltf['meshes'][0]['primitives'][0]
    pos, pos_acc = accessor(prim['attributes']['POSITION'])
    if pos_acc['componentType'] == 5122:  # quantizado em mm
        pos = pos * 0.001
    index, _ = accessor(prim['indices'])
    uv, _ = accessor(prim['attributes']['TEXCOORD_0'])
    uv = uv / 65535.0
    color, _ = accessor(prim['attributes']['COLOR_0'])
    color = color / 255.0
    joints = weights = None
    if 'JOINTS_0' in prim['attributes']:
        joints, _ = accessor(prim['attributes']['JOINTS_0'])
        weights, _ = accessor(prim['attributes']['WEIGHTS_0'])
        weights = weights / 255.0
    img_view = gltf['bufferViews'][gltf['images'][0]['bufferView']]
    img_start = bin_start + img_view.get('byteOffset', 0)
    atlas = Image.open(io.BytesIO(
        data[img_start:img_start + img_view['byteLength']])).convert('RGB')
    return {'gltf': gltf, 'pos': pos, 'tris': index.reshape(-1, 3).astype(int),
            'uv': uv, 'ao': color, 'joints': joints, 'weights': weights,
            'atlas': atlas}


def face_colors(model, variant=0):
    uv = model['uv'].copy()
    band = model['gltf'].get('extras', {}).get('variantBandRows', 0)
    if variant and band:
        uv[uv[:, 1] < band / 16, 0] += variant / 16
    atlas = np.asarray(model['atlas']).astype(float)
    px = np.clip((uv * 256).astype(int), 0, 255)
    vert = atlas[px[:, 1], px[:, 0]] * model['ao']
    return vert[model['tris']].mean(axis=1)


def _t(x, y, z):
    m = np.eye(4)
    m[:3, 3] = [x, y, z]
    return m


def _rot(axis, deg):
    a = math.radians(deg)
    x, y, z = axis
    c, s, k = math.cos(a), math.sin(a), 1 - math.cos(a)
    m = np.eye(4)
    m[:3, :3] = [
        [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
        [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
        [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]
    return m


def pose_positions(model, rotations):
    """rotations: {osso: [(eixo, graus), ...]} — skinning pelos
    pesos do GLB, como no jogo."""
    gltf = model['gltf']
    nodes = gltf['nodes']
    parents = {}
    for i, node in enumerate(nodes):
        for child in node.get('children', []):
            parents[child] = i
    joint_nodes = gltf['skins'][0]['joints']
    name_of = {n: nodes[n].get('name') for n in joint_nodes}

    def world(node_idx, posed):
        chain = []
        cur = node_idx
        while cur is not None:
            chain.append(cur)
            cur = parents.get(cur)
        m = np.eye(4)
        for idx in reversed(chain):
            tr = nodes[idx].get('translation', [0, 0, 0])
            m = m @ _t(*tr)
            if posed and name_of.get(idx) in rotations:
                for axis, deg in rotations[name_of[idx]]:
                    m = m @ _rot(axis, deg)
        return m

    skin = []
    for node_idx in joint_nodes:
        skin.append(world(node_idx, True) @ np.linalg.inv(
            world(node_idx, False)))
    pos = model['pos']
    # skinning com os pesos completos (build 54: pesos harmônicos
    # suaves; só o osso dominante rasgaria as juntas na folha)
    hom = np.concatenate([pos, np.ones((len(pos), 1))], axis=1)
    joints = model['joints'].astype(int)
    weights = model['weights']
    weights = weights / np.maximum(weights.sum(axis=1, keepdims=True),
                                   1e-9)
    out = np.zeros_like(pos)
    for k in range(4):
        for j, m in enumerate(skin):
            mask = joints[:, k] == j
            if mask.any():
                out[mask] += weights[mask, k:k + 1] * \
                    (m @ hom[mask].T).T[:, :3]
    return out


def render_cell(draw, cell, pos, tris, colors, scale, yaw_deg=-34,
                pitch_deg=20, ground=True):
    """Desenha um modelo numa célula (x0,y0,x1,y1) com escala
    compartilhada (px por metro) e chão na base da célula."""
    x0, y0, x1, y1 = cell
    cx, ground_y = (x0 + x1) / 2, y1 - 34
    yaw, pitch = math.radians(yaw_deg), math.radians(pitch_deg)
    ry = np.array([[math.cos(yaw), 0, math.sin(yaw)], [0, 1, 0],
                   [-math.sin(yaw), 0, math.cos(yaw)]])
    rx = np.array([[1, 0, 0], [0, math.cos(pitch), -math.sin(pitch)],
                   [0, math.sin(pitch), math.cos(pitch)]])
    center = np.array([(pos[:, 0].min() + pos[:, 0].max()) / 2, 0,
                       (pos[:, 2].min() + pos[:, 2].max()) / 2])
    view = (pos - center) @ ry.T @ rx.T
    sx = cx + view[:, 0] * scale
    sy = ground_y - view[:, 1] * scale
    if ground:
        w = (pos[:, 0].max() - pos[:, 0].min()) * scale * 0.42
        draw.ellipse([cx - w, ground_y - 7, cx + w, ground_y + 9],
                     fill=(196, 208, 216))
        draw.line([x0 + 14, ground_y, x1 - 14, ground_y],
                  fill=(150, 168, 180), width=2)
    depth = view[tris].mean(axis=1)[:, 2]
    order = np.argsort(depth)
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    n = np.cross(b - a, c - a)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    n = n / np.maximum(ln, 1e-12)
    light = np.array([0.45, 0.8, 0.4])
    light = light / np.linalg.norm(light)
    shade_k = 0.62 + 0.38 * np.abs(n @ light)
    face_col = colors * shade_k[:, None]
    for t in order:
        pts = [(sx[tris[t, k]], sy[tris[t, k]]) for k in range(3)]
        cc = tuple(int(max(0, min(255, v))) for v in face_col[t])
        draw.polygon(pts, fill=cc)


def font(size):
    for path in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
                 '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main():
    models = {name: parse_glb(name) for name in
              ['pombo', 'corvo', 'gaivota', 'galinha', 'dragao']}
    # escala efetiva das aves no jogo (meshScale x species.scale)
    bird_scale = {'pombo': 0.68 * 0.52, 'corvo': 0.76 * 0.57,
                  'gaivota': 0.82 * 0.64}
    W, H = 1920, 1300
    img = Image.new('RGB', (W, H), (233, 239, 243))
    draw = ImageDraw.Draw(img)
    title_f, label_f, small_f = font(34), font(25), font(20)
    draw.text((36, 22), 'Voo Livre — criaturas novas (build 54, Hunyuan3D)',
              fill=(23, 48, 66), font=title_f)
    draw.text((36, 66), 'mesma escala · mesma família visual · '
              'só menu de debug, pra aprovação',
              fill=(90, 113, 133), font=small_f)

    # linha 1: família completa, mesma escala
    draw.text((36, 108), 'Família (pose de repouso, escala real)',
              fill=(23, 48, 66), font=label_f)
    row = [('pombo', 'Pombo'), ('corvo', 'Corvo'), ('gaivota', 'Gaivota'),
           ('galinha', 'Galinha (nova)'), ('dragao', 'Dragão (novo)')]
    widths = [320, 320, 340, 360, 508]  # dragao: envergadura larga
    xs = [36]
    for wd in widths:
        xs.append(xs[-1] + wd)
    for i, (name, label) in enumerate(row):
        m = models[name]
        pos = m['pos'] * bird_scale.get(name, 1.0)
        pos = pos.copy()
        pos[:, 1] -= pos[:, 1].min()
        cell = (xs[i], 140, xs[i + 1], 520)
        render_cell(draw, cell, pos, m['tris'], face_colors(m), 320)
        draw.text((cell[0] + (215 if i == 4 else 12), 496), label, fill=(23, 48, 66),
                  font=label_f)
    # régua de altura 0,5 m
    draw.line([W - 60, 486, W - 60, 486 - 160], fill=(23, 48, 66),
              width=3)
    draw.text((W - 128, 300), '0,5 m', fill=(23, 48, 66), font=small_f)

    # linha 2: poses das animações
    draw.text((36, 548), 'Poses das animações (debug)',
              fill=(23, 48, 66), font=label_f)
    X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    poses = [
        ('galinha', 'Galinha ciscando',
         {'head': [(X, 55)], 'body': [(X, 13)], 'tail': [(X, 18)],
          'legR': [(X, 50)]}, 0),
        ('galinha', 'Galinha batendo asinhas',
         {'wingRInner': [(Z, 68)], 'wingROuter': [(Z, 42)],
          'wingLInner': [(Z, -68)], 'wingLOuter': [(Z, -42)],
          'head': [(X, -12)], 'legR': [(X, 18)], 'legL': [(X, 18)]},
         0.14),
        ('dragao', 'Dragão andando',
         {'legFR': [(X, -32)], 'legBL': [(X, -32)],
          'legFL': [(X, 32)], 'legBR': [(X, 32)],
          'wingRInner': [(Z, -26)], 'wingROuter': [(Z, -17)],
          'wingLInner': [(Z, 26)], 'wingLOuter': [(Z, 17)],
          'tail': [(Y, 12)], 'head': [(X, 6)]}, 0),
        ('dragao', 'Dragão planando',
         {'wingRInner': [(Z, 6)], 'wingROuter': [(Z, 16)],
          'wingLInner': [(Z, -6)], 'wingLOuter': [(Z, -16)],
          'legFR': [(X, 55)], 'legFL': [(X, 55)],
          'legBR': [(X, 55)], 'legBL': [(X, 55)],
          'body': [(X, 5)], 'tail': [(X, -8)]}, 0.30),
    ]
    cell_w2 = (W - 72) // 4
    for i, (name, label, rotations, lift) in enumerate(poses):
        m = models[name]
        pos = pose_positions(m, rotations)
        pos = pos.copy()
        pos[:, 1] += lift - min(0.0, pos[:, 1].min())
        cell = (36 + i * cell_w2, 580, 36 + (i + 1) * cell_w2, 920)
        render_cell(draw, cell, pos, m['tris'], face_colors(m), 285)
        draw.text((cell[0] + 12, 896), label, fill=(23, 48, 66),
                  font=label_f)

    # linha 3: variantes de cor
    draw.text((36, 948), 'Variantes de cor (atlas)',
              fill=(23, 48, 66), font=label_f)
    variants = [('galinha', 0, 'Branca'), ('galinha', 1, 'Caramelo'),
                ('galinha', 2, 'Cinza-azulada'), ('dragao', 0, 'Verde'),
                ('dragao', 1, 'Azul'), ('dragao', 2, 'Coral')]
    cell_w3 = (W - 72) // 6
    for i, (name, variant, label) in enumerate(variants):
        m = models[name]
        pos = m['pos'].copy()
        pos[:, 1] -= pos[:, 1].min()
        cell = (36 + i * cell_w3, 980, 36 + (i + 1) * cell_w3, 1210)
        render_cell(draw, cell, pos, m['tris'],
                    face_colors(m, variant), 190)
        draw.text((cell[0] + 12, 1182), label, fill=(23, 48, 66),
                  font=small_f)

    out = Path('/tmp/preview-galinha-dragao.png')
    img.save(out)
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True)
    (REF / 'preview-galinha-dragao.png.b64').write_text(
        base64.b64encode(buf.getvalue()).decode())
    print('preview', out, img.size)


if __name__ == '__main__':
    main()
