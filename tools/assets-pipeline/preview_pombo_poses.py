"""Folha de poses do pombo procedural low-poly (build 81), baseada na
imagem de referência: casal de frente lado a lado (azul-acinzentado +
marrom-claro, olhos fechados), 3/4, perfil, frente, cabeça encostada
e de costas. Usa o mesmo leitor/render do preview procedural.

Uso: python3 tools/assets-pipeline/preview_pombo_poses.py
Saída: /tmp/preview-pombo-poses.png +
referencias/preview-pombo-poses.png.b64 (versionado).
"""
import base64
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from preview_pombo import SKY, INK, pose, axis_matrix, quat_of
from preview_pombo_procedural import (parse_color_glb, pose_positions,
                                      glblin_to_srgb)

ROOT = Path(__file__).resolve().parents[2]

BROWN = np.array([0.82, 0.62, 0.46])  # sRGB marrom-claro
BROWN_LIN = BROWN ** 2.2


def _root_rot(deg_z=0.0, deg_x=0.0):
    m = axis_matrix([0, 0, 1], deg_z) @ axis_matrix([1, 0, 0], deg_x)
    return m


def with_root(rotations, deg_z=0.0, deg_x=0.0):
    out = dict(rotations)
    out['body'] = [('q', quat_of(_root_rot(deg_z, deg_x)))]
    return out


def tint_brown(col):
    """Repinta para marrom-claro preservando luz/sombra (linear)."""
    luma = (0.2126 * col[:, 0] + 0.7152 * col[:, 1] +
            0.0722 * col[:, 2])
    k = 0.42 + 1.35 * luma
    return np.clip(BROWN_LIN[None, :] * k[:, None], 0, 1)


def render(img, draw, model, rotations, box, yaw=-34, pitch=16, lift=0.55,
           scale=180, dx=0, tint=None, flip=False):
    pos = pose_positions(model, with_root(rotations,
                                          *getattr(render, '_root', (0, 0))))
    col = model['col'].copy()
    if tint is not None:
        col = tint(col)
    pos = pos + np.array([0, lift, 0])
    if flip:
        pos = pos * np.array([-1, 1, 1])
    yr, xr = math.radians(yaw), math.radians(pitch)
    ry = np.array([[math.cos(yr), 0, math.sin(yr)], [0, 1, 0],
                   [-math.sin(yr), 0, math.cos(yr)]])
    rx = np.array([[1, 0, 0], [0, math.cos(xr), -math.sin(xr)],
                   [0, math.sin(xr), math.cos(xr)]])
    view = pos @ ry.T @ rx.T
    cx = (box[0] + box[2]) / 2 + dx
    cy = (box[1] + box[3]) / 2
    sx = cx + view[:, 0] * scale
    sy = cy - view[:, 1] * scale
    tris = model['tris']
    depth = view[tris].mean(axis=1)[:, 2]
    order = np.argsort(depth)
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
        k = 0.74 + 0.28 * max(0.0, float(n @ light))
        k += 0.06 * max(0.0, float(-n[2]))
        base = (srgb[a] + srgb[b] + srgb[c]) / 3 * k
        cc = tuple(int(max(0, min(255, v))) for v in base)
        draw.polygon(pts, fill=cc)


def bird(rotations, deg_z=0.0):
    out = dict(rotations)
    out['__root'] = (deg_z, 0.0)
    return out


def render_with_root(img, draw, model, rotations, board, root_z=0.0,
                     root_x=0.0, **kw):
    render._root = (root_z, root_x)
    render(img, draw, model, rotations, board, **kw)


def main():
    model = parse_color_glb(ROOT / 'assets/pombo.glb')
    W, H = 1400, 1050
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    try:
        f_title = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 26)
        f_small = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 18)
    except Exception:
        f_title = f_small = ImageFont.load_default()
    draw.text((24, 16), 'Pombo procedural low-poly (build 81) — '
              'posições baseadas na referência', fill=INK, font=f_title)
    cells = []
    for r in range(2):
        for c in range(3):
            x0, y0 = 20 + c * 460, 64 + r * 480
            cells.append((x0, y0, x0 + 440, y0 + 450))
    labels = ['casal de frente (referência)', '3/4 (referência)',
              'perfil', 'frente', 'cabeça encostada',
              'de costas (asas em camadas)']
    for cell, label in zip(cells, labels):
        draw.text((cell[0] + 14, cell[1] + 6), label, fill=INK,
                  font=f_small)
    # 1) casal lado a lado, de frente, inclinado um pro outro
    lean = 0.14
    fold_r = pose('fold', head_pitch=0.04)
    fold_r['head'] = [('q', quat_of(
        axis_matrix([1, 0, 0], 4) @ axis_matrix([0, 0, 1], -16)))]
    fold_l = pose('fold', head_pitch=0.04)
    fold_l['head'] = [('q', quat_of(
        axis_matrix([1, 0, 0], 4) @ axis_matrix([0, 0, 1], 16)))]
    render_with_root(img, draw, model, fold_r, cells[0], root_z=-lean,
                     yaw=0, pitch=8, scale=150, dx=-105)
    render_with_root(img, draw, model, fold_l, cells[0], root_z=lean,
                     yaw=0, pitch=8, scale=150, dx=105, tint=tint_brown)
    # 2) 3/4 como a referência (asa fechada, cabeça inclinada)
    fold = pose('fold', head_pitch=0.04)
    render_with_root(img, draw, model, fold, cells[1], yaw=-34, pitch=16,
                     scale=175, root_z=0.05)
    # 3) perfil
    render_with_root(img, draw, model, fold, cells[2], yaw=-90, pitch=8,
                     scale=175)
    # 4) frente
    render_with_root(img, draw, model, fold, cells[3], yaw=0, pitch=6,
                     scale=175)
    # 5) cabeça encostada (de frente, inclinada)
    cuddle = pose('fold', head_pitch=0.10)
    cuddle['head'] = [('q', quat_of(
        axis_matrix([1, 0, 0], 10) @ axis_matrix([0, 0, 1], 26)))]
    render_with_root(img, draw, model, cuddle, cells[4], yaw=-18, pitch=10,
                     scale=175, root_z=0.10)
    # 6) de costas
    render_with_root(img, draw, model, fold, cells[5], yaw=146, pitch=18,
                     scale=175)
    out = Path('/tmp/preview-pombo-poses.png')
    img.save(out)
    (ROOT / 'referencias' / 'preview-pombo-poses.png.b64').write_text(
        base64.b64encode(out.read_bytes()).decode())
    print(out, out.stat().st_size)


if __name__ == '__main__':
    main()
