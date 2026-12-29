"""Folha de prova do pombo procedural + parceiro caramelo (build 90):
as poses da folha de referência (referencias/pombo-referencia-poses)
— pousado frente/lado, voo batendo, planeio por cima, asa dobrada,
ciscando, dormindo — com as rotações de osso do generatedModel.ts
replicadas (dobra própria do pombo e cauda estreita pousado, como
no jogo). Lê o GLB sem textura, COLOR_0 direto (linear -> sRGB).
Uso: python3 tools/assets-pipeline/preview_pombo_procedural.py
Saída: /tmp/preview-pombo-procedural.png
"""
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from preview_pombo import (SKY, INK, pose, axis_matrix,
                           PIGEON_FOLD, quat_of, euler_yxz)

ROOT = Path(__file__).resolve().parents[2]


def parse_color_glb(path):
    data = Path(path).read_bytes()
    json_len = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    bin_off = 20 + json_len + 8
    prim = gltf['meshes'][0]['primitives'][0]
    acc = gltf['accessors']

    def read(idx, dtype, comps):
        a = acc[idx]
        v = gltf['bufferViews'][a['bufferView']]
        off = bin_off + (v.get('byteOffset', 0)) + a.get('byteOffset', 0)
        arr = np.frombuffer(data, dtype=dtype, count=a['count'] * comps,
                            offset=off)
        return arr.reshape(-1, comps) if comps > 1 else arr

    pos = read(prim['attributes']['POSITION'], '<f4', 3).astype(float)
    nor_acc = acc[prim['attributes']['NORMAL']]
    if nor_acc['componentType'] == 5120:  # int8 normalizada (build 85)
        nor = read(prim['attributes']['NORMAL'], 'i1', 3).astype(float) / 127.0
    else:
        nor = read(prim['attributes']['NORMAL'], '<f4', 3).astype(float)
    col = read(prim['attributes']['COLOR_0'], 'u1', 3).astype(float) / 255.0
    joints = read(prim['attributes']['JOINTS_0'], 'u1', 4).astype(int)
    weights = read(prim['attributes']['WEIGHTS_0'], 'u1', 4).astype(float) / 255.0
    idx = read(prim['indices'], '<u2' if acc[prim['indices']]['componentType'] == 5123
               else '<u4', 1).astype(int)
    tris = idx.reshape(-1, 3)
    # nomes dos ossos por nó
    nodes = gltf['nodes']
    joints_nodes = gltf['skins'][0]['joints']
    names = [nodes[i]['name'] for i in joints_nodes]
    bone_local = {nodes[i]['name']: np.array(nodes[i].get('translation', [0, 0, 0]),
                                             dtype=float) for i in joints_nodes}
    return dict(pos=pos, nor=nor, col=col, joints=joints, weights=weights,
                tris=tris, names=names, bone_local=bone_local)


def glblin_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, 12.92 * c, 1.055 * c ** (1 / 2.4) - 0.055)


PARENTS = {'body': -1, 'head': 0, 'wingRInner': 0, 'wingROuter': 2,
           'wingLInner': 0, 'wingLOuter': 4, 'tail': 0,
           'legR': 0, 'legL': 0}


def world_rest(model):
    names = model['names']
    world = {}
    for n in names:
        p = np.array(model['bone_local'].get(n, [0, 0, 0]), dtype=float)
        par = PARENTS.get(n, -1)
        if par < 0:
            world[n] = p
        else:
            world[n] = world[names[par]] + p
    return world


def pose_positions(model, rotations):
    """Aplica rotações/translações locais por osso e skin LBS."""
    names = model['names']
    world = world_rest(model)
    mats = {}
    for n in names:
        rest_w = world[n]
        local = np.eye(4)
        local[:3, 3] = np.array(model['bone_local'].get(n, [0, 0, 0]),
                                dtype=float)
        if n in rotations:
            for kind, val in rotations[n]:
                if kind == 'q':
                    x, y, z, w = val
                    r = np.array([
                        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w),
                         2 * (x * z + y * w)],
                        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
                         2 * (y * z - x * w)],
                        [2 * (x * z - y * w), 2 * (y * z + x * w),
                         1 - 2 * (x * x + y * y)]])
                    m = np.eye(4)
                    m[:3, :3] = r
                    local = local @ m
                elif kind == 'm':
                    local = local @ val
        mats[n] = local
    # mundo (soma de pais com rotação): computa via DFS
    world_pose = {}

    def compute(i):
        n = names[i]
        par = PARENTS.get(n, -1)
        if par < 0:
            world_pose[n] = mats[n]
        else:
            compute(par)
            pn = names[par]
            world_pose[n] = world_pose[pn] @ mats[n]
        return world_pose[n]

    for i in range(len(names)):
        compute(i)
    # IBM = inverse do mundo de repouso
    ibm = {}
    for n in names:
        m = np.eye(4)
        m[:3, 3] = -world[n]
        ibm[n] = m
    pos = model['pos']
    out = np.zeros_like(pos)
    for k in range(4):
        js = model['joints'][:, k]
        ws = model['weights'][:, k]
        for j in range(len(names)):
            mask = (js == j) & (ws > 0)
            if not mask.any():
                continue
            n = names[j]
            m = world_pose[n] @ ibm[n]
            out[mask] += (pos[mask] @ m[:3, :3].T + m[:3, 3]) * ws[mask, None]
    return out


def rot_from_quat(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def render(img, draw, box, model, rotations, yaw=-34, pitch=16,
           body_pitch=0.0, lift=0.79, scale=235, tail_scale=1.0):
    pos = pose_positions(model, rotations)
    if tail_scale != 1.0:
        # generatedModel.ts: tail.scale.x = 0,62 + spread*0,38
        # (leque abre no voo, fecha pousado).
        ti = model['names'].index('tail')
        w = np.where(model['joints'] == ti, model['weights'], 0).sum(axis=1)
        pos[:, 0] *= (1 - w * (1 - tail_scale))
    col = model['col'].copy()
    if body_pitch:
        r = axis_matrix([1, 0, 0], body_pitch)[:3, :3]
        pos = pos @ r.T
    pos = pos + np.array([0, lift, 0])
    # câmera
    yr, xr = math.radians(yaw), math.radians(pitch)
    ry = np.array([[math.cos(yr), 0, math.sin(yr)], [0, 1, 0],
                   [-math.sin(yr), 0, math.cos(yr)]])
    rx = np.array([[1, 0, 0], [0, math.cos(xr), -math.sin(xr)],
                   [0, math.sin(xr), math.cos(xr)]])
    view = pos @ ry.T @ rx.T
    cx = (box[0] + box[2]) / 2
    cy = (box[1] + box[3]) / 2
    sx = cx + view[:, 0] * scale
    sy = cy - view[:, 1] * scale
    tris = model['tris']
    depth = view[tris].mean(axis=1)[:, 2]
    order = np.argsort(depth)  # longe primeiro (z menor)
    light = np.array([0.45, 0.8, 0.4])
    light = light / np.linalg.norm(light)
    srgb = glblin_to_srgb(col) * 255
    for t in order:
        a, b, c = tris[t]
        pts = [(sx[a], sy[a]), (sx[b], sy[b]), (sx[c], sy[c])]
        v0, v1, v2 = view[b] - view[a], view[c] - view[a], view[c] - view[b]
        n = np.cross(v0, v1)
        ln = np.linalg.norm(n)
        if ln < 1e-12:
            continue
        n = n / ln
        k = 0.55 + 0.45 * max(0.0, float(n @ light))
        base = (srgb[a] + srgb[b] + srgb[c]) / 3 * k
        cc = tuple(int(max(0, min(255, v))) for v in base)
        draw.polygon(pts, fill=cc)


SPINE = np.array([0, 0.72, 0.69])
SPINE = SPINE / np.linalg.norm(SPINE)
DORSAL = np.array([0, 0.69, -0.72])
DORSAL = DORSAL / np.linalg.norm(DORSAL)


def render_dorsal(img, draw, box, model, rotations, scale=235):
    """Vista por cima (build 85): dorso pra câmera, cabeça pra
    cima da folha — a pose da ilustração de asas abertas."""
    pos = pose_positions(model, rotations)
    view = np.stack([pos[:, 0], pos @ SPINE, pos @ DORSAL], axis=1)
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    sx = cx + view[:, 0] * scale
    sy = cy - view[:, 1] * scale
    tris = model['tris']
    order = np.argsort(view[tris].mean(axis=1)[:, 2])
    light = np.array([0.35, 0.45, 0.82])
    light = light / np.linalg.norm(light)
    srgb = glblin_to_srgb(model['col']) * 255
    for t in order:
        a, b, c = tris[t]
        n = np.cross(view[b] - view[a], view[c] - view[a])
        ln = np.linalg.norm(n)
        if ln < 1e-12:
            continue
        n = n / ln
        if n[2] < 0:
            n = -n
        k = 0.62 + 0.38 * max(0.0, float(n @ light))
        base = (srgb[a] + srgb[b] + srgb[c]) / 3 * k
        draw.polygon([(sx[a], sy[a]), (sx[b], sy[b]), (sx[c], sy[c])],
                     fill=tuple(int(max(0, min(255, v))) for v in base))


def main():
    model = parse_color_glb(ROOT / 'assets/pombo.glb')
    parceiro = parse_color_glb(ROOT / 'assets/parceiro.glb')
    W, H = 1600, 1250
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    try:
        f_title = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28)
        f_small = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 19)
    except Exception:
        f_title = f_small = ImageFont.load_default()
    draw.text((24, 14), 'Pombo (build 90) — poses da folha de referência',
              fill=INK, font=f_title)
    cells = []
    for r in range(2):
        for c in range(4):
            x0, y0 = 16 + c * 396, 56 + r * 592
            cells.append((x0, y0, x0 + 384, y0 + 560))
    labels = ['pousado frente', 'pousado lado', 'voo batendo',
              'planeio por cima', 'asa dobrada', 'ciscando',
              'dormindo', 'parceiro planeio']
    for cell, label in zip(cells, labels):
        draw.text((cell[0] + 10, cell[1] + 4), label, fill=INK,
                  font=f_small)
    fold = pose('fold', fold=PIGEON_FOLD)
    render(img, draw, cells[0], model, fold, yaw=0, pitch=6,
           lift=0.55, scale=210, tail_scale=0.62)
    render(img, draw, cells[1], model, fold, yaw=90, pitch=4,
           lift=0.55, scale=210, tail_scale=0.62)
    flap = pose('flight', head_pitch=-0.16, leg_deg=90,
                flap_deg=42, flex_deg=20)
    render(img, draw, cells[2], model, flap, yaw=-24, pitch=10,
           body_pitch=34, lift=0.45, scale=190)
    glide = pose('flight', head_pitch=-0.16, leg_deg=120,
                 flap_deg=4, flex_deg=2)
    render_dorsal(img, draw, cells[3], model, glide, scale=118)
    render(img, draw, cells[4], model, fold, yaw=90, pitch=10,
           lift=0.50, scale=250, tail_scale=0.62)
    peck = pose('fold', head_pitch=0.95, fold=PIGEON_FOLD)
    render(img, draw, cells[5], model, peck, yaw=90, pitch=4,
           body_pitch=-16, lift=0.62, scale=210, tail_scale=0.62)
    sleep = pose('fold', fold=PIGEON_FOLD)
    sleep['head'] = [('q', quat_of(euler_yxz(0.85, 0.55, 0.35)))]
    render(img, draw, cells[6], model, sleep, yaw=90, pitch=8,
           lift=0.62, scale=210, tail_scale=0.62)
    render_dorsal(img, draw, cells[7], parceiro, glide, scale=118)
    out = Path('/tmp/preview-pombo-procedural.png')
    img.save(out)
    import base64
    (ROOT / 'referencias' / 'preview-pombo-procedural.png.b64').write_text(
        base64.b64encode(out.read_bytes()).decode())
    print(out, out.stat().st_size)


if __name__ == '__main__':
    main()
