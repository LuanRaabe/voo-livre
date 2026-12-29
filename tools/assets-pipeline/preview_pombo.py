"""Folha de prova do pombo construído (build 72): pombo atual
(Hunyuan decimado) x pombo novo (peças, mesmo jeito do correio)
lado a lado na mesma pose/escala — pousado de asa fechada,
frente, voando batendo, planando, ciscando e dormindo — com os
olhos posicionados como no jogo (olhos.glb na config de cada
um) e as rotações de osso do generatedModel.ts replicadas
(wingQuat dobra/voo). Rasterizador sem GPU do preview_criaturas.

Uso: python3 tools/assets-pipeline/preview_pombo.py
Saída: /tmp/preview-pombo-construido.png +
referencias/preview-pombo-construido.png.b64 (versionado).
"""
import base64
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from preview_criaturas import parse_glb, pose_positions, render_cell, font

ROOT = Path(__file__).resolve().parents[2]
SKY = (168, 220, 245)
INK = (23, 48, 66)
SPINE = np.array([0, 0.72, 0.69])
SPINE = SPINE / np.linalg.norm(SPINE)
REST_U = [0.62, 0.78, 0.02]
DORSAL = [0, 0.69, -0.72]


def _n(v):
    v = np.array(v, dtype=float)
    return v / np.linalg.norm(v)


def _basis(u, v, n):
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2] = u, v, n
    return m


def wing_matrix(side, u_t, n_t, mirrored):
    """Réplica do wingQuat do generatedModel.ts (matriz 4x4)."""
    def mir(v):
        return np.array([side * v[0], v[1], v[2]], dtype=float)
    u0 = _n(mir(REST_U))
    n0 = mir([0, 0, 1])
    v0 = _n(np.cross(n0, u0))
    if mirrored:
        v0 = -v0
    nn0 = _n(np.cross(u0, v0))
    u = _n(mir(u_t))
    n_eff = mir(n_t) * (-1 if mirrored else 1)
    v = _n(np.cross(_n(n_eff), u))
    n = _n(np.cross(u, v))
    return _basis(u, v, n) @ _basis(u0, v0, nn0).T


def axis_matrix(axis, deg):
    a = _n(axis)
    t = math.radians(deg)
    c, s, k = math.cos(t), math.sin(t), 1 - math.cos(t)
    x, y, z = a
    m = np.eye(4)
    m[:3, :3] = [
        [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
        [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
        [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]
    return m


def quat_of(m):
    r = m[:3, :3]
    trace = np.trace(r)
    if trace > 0:
        s = math.sqrt(trace + 1) * 2
        return ((r[2, 1] - r[1, 2]) / s, (r[0, 2] - r[2, 0]) / s,
                (r[1, 0] - r[0, 1]) / s, 0.25 * s)
    i = int(np.argmax(np.diag(r)))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = math.sqrt(1 + r[i, i] - r[j, j] - r[k, k]) * 2
    q = [0, 0, 0, 0]
    q[i] = 0.25 * s
    q[j] = (r[j, i] + r[i, j]) / s
    q[k] = (r[k, i] + r[i, k]) / s
    q[3] = (r[k, j] - r[j, k]) / s
    return tuple(q)


def euler_yxz(yaw, pitch, roll):
    return (axis_matrix([0, 1, 0], math.degrees(yaw))
            @ axis_matrix([1, 0, 0], math.degrees(pitch))
            @ axis_matrix([0, 0, 1], math.degrees(roll)))


# Dobra do pombo procedural (build 87, pigeonModel.ts):
# asa-remo rente ao flanco. Sem fold, vale a genérica.
PIGEON_FOLD = ([0.10, -0.75, -0.65], [0.75, -0.10, -0.65],
               [0.02, -0.55, -0.83], [0.85, 0.0, -0.5])


def wing_pose(side, kind, flap_deg=0.0, flex_deg=0.0, fold=None):
    mirrored = side > 0
    if kind == 'fold':
        iu, inn, ou, on = fold or ([0.12, -0.50, -0.85],
                                   [0.93, -0.29, 0.30],
                                   [0.02, -0.40, -0.92],
                                   [1.0, 0.0, 0.05])
        inner = wing_matrix(side, iu, inn, mirrored)
        outer_world = wing_matrix(side, ou, on, mirrored)
    else:  # voo/planeio: envergadura horizontal, normal dorsal
        flight = wing_matrix(side, [1, 0.02, -0.05], DORSAL, mirrored)
        inner = axis_matrix(SPINE, side * flap_deg) @ flight
        outer_world = (axis_matrix(SPINE, side * (flap_deg + flex_deg))
                       @ flight)
    outer_local = np.linalg.inv(inner) @ outer_world
    return inner, outer_local


def pose(kind, head_old=False, head_pitch=0.02, leg_deg=0.0,
         flap_deg=0.0, flex_deg=0.0, fold=None):
    rotations = {}
    for side, names in ((1, ('wingRInner', 'wingROuter')),
                        (-1, ('wingLInner', 'wingLOuter'))):
        inner, outer = wing_pose(side, kind, flap_deg, flex_deg, fold)
        rotations[names[0]] = [('q', quat_of(inner))]
        rotations[names[1]] = [('q', quat_of(outer))]
    yaw = 0.63 if head_old else 0.0       # endireitar (build 15)
    roll = -0.13 if head_old else 0.0
    rotations['head'] = [('q', quat_of(
        euler_yxz(yaw, head_pitch, roll)))]
    rotations['legR'] = [('q', quat_of(
        axis_matrix([1, 0, 0], leg_deg)))]
    rotations['legL'] = [('q', quat_of(
        axis_matrix([1, 0, 0], leg_deg)))]
    return rotations


# Olhos como no jogo: olhos.glb escalado pelo eyeR, preso ao osso
# da cabeça na posição/dir da config (pigeonModel.ts).
EYES_OLD = [([-0.1227, 0.2547, 0.1694], [-0.060, 0.097, 0.993]),
            ([-0.3082, 0.2309, 0.0676], [-0.937, -0.053, 0.346])]
EYES_NEW = [([0.15, 0.24, 0.28], [0.52, 0.22, 0.83]),
            ([-0.15, 0.24, 0.28], [-0.52, 0.22, 0.83])]
HEAD_PIVOT = np.array([0, 0.23, 0.46])


def with_eyes(model, pos, eyes, head_old, head_pitch):
    eye = parse_glb('olhos')
    yaw = 0.63 if head_old else 0.0
    roll = -0.13 if head_old else 0.0
    head_rot = euler_yxz(yaw, head_pitch, roll)[:3, :3]
    model_uv = model['uv'].copy()
    model_uv[:, 0] *= 0.5
    all_pos = [pos]
    all_tris = [model['tris']]
    all_uv = [model_uv]
    all_ao = [model['ao']]
    all_normals = [model['normals']]
    offset = len(pos)
    for placement, direction in eyes:
        d = _n(direction)
        # orienta +z do olho pra direção (setFromUnitVectors)
        axis = np.cross([0, 0, 1], d)
        if np.linalg.norm(axis) < 1e-9:
            rot = np.eye(3)
        else:
            angle = math.degrees(math.acos(np.clip(d[2], -1, 1)))
            rot = axis_matrix(axis, angle)[:3, :3]
        center = HEAD_PIVOT + head_rot @ np.array(placement)
        eye_pos = center + (eye['pos'] * 0.086) @ rot.T @ head_rot.T
        # atlas combinado (modelo | olhos): uv do olho deslocado
        # pra metade direita, amostrando a íris laranja de verdade
        eye_uv = eye['uv'].copy()
        eye_uv[:, 0] = eye_uv[:, 0] * 0.5 + 0.5
        all_pos.append(eye_pos)
        all_tris.append(eye['tris'] + offset)
        all_uv.append(eye_uv)
        all_ao.append(eye['ao'])
        all_normals.append(eye['normals'] @ rot.T @ head_rot.T)
        offset += len(eye['pos'])
    return (np.vstack(all_pos), np.vstack(all_tris),
            np.vstack(all_uv), np.vstack(all_ao),
            np.vstack(all_normals))


def draw(img, draw_ctx, cell, name, rotations, eyes, head_old=False,
         head_pitch=0.02, yaw=-34, pitch=16, body_pitch_deg=0.0,
         lift=0.79, scale=235):
    model = parse_glb(name)
    pos = pose_positions(model, rotations)
    pos, tris, uv, ao, normals = with_eyes(
        model, pos, eyes, head_old, head_pitch)
    if body_pitch_deg:
        rot = axis_matrix([1, 0, 0], body_pitch_deg)[:3, :3]
        pos = pos @ rot.T
        normals = normals @ rot.T
    pos = pos + np.array([0, lift, 0])
    light = _n([0.45, 0.8, 0.4])
    k = 0.58 + 0.42 * np.maximum(0, normals @ light)
    colors = np.full((len(pos), 3), 255.0) * ao * k[:, None]
    combined = Image.new('RGB', (512, 256))
    combined.paste(model['atlas'].resize((256, 256)), (0, 0))
    combined.paste(parse_glb('olhos')['atlas'].resize((256, 256)),
                   (256, 0))
    render_cell(img, draw_ctx, cell, pos, tris, colors, scale,
                yaw_deg=yaw, pitch_deg=pitch, uv=uv,
                atlas=combined, smooth=True)
    return model


def main():
    W, H = 1800, 1400
    img = Image.new('RGB', (W, H), SKY)
    draw_ctx = ImageDraw.Draw(img)
    f_title, f_label, f_small = font(30), font(22), font(19)
    draw_ctx.text((28, 18), 'Pombo construído por peças (build 72) — '
                  'só debug, pra comparar', fill=INK, font=f_title)
    cells = []
    for row in range(2):
        for col in range(4):
            cells.append((col * 450, 70 + row * 620,
                          (col + 1) * 450, 70 + (row + 1) * 620))
    labels = [
        'atual — pousado (asa fechada)', 'novo — pousado (asa fechada)',
        'atual — frente', 'novo — frente',
        'novo — voando (batida)', 'novo — planeio',
        'novo — ciscando', 'novo — dormindo',
    ]
    for (x0, y0, _x1, _y1), label in zip(cells, labels):
        draw_ctx.text((x0 + 20, y0 + 8), label, fill=INK, font=f_label)
    fold_old = pose('fold', head_old=True)
    fold_new = pose('fold')
    draw(img, draw_ctx, cells[0], 'pombo', fold_old, EYES_OLD,
         head_old=True)
    draw(img, draw_ctx, cells[1], 'pombo-novo', fold_new, EYES_NEW)
    draw(img, draw_ctx, cells[2], 'pombo', fold_old, EYES_OLD,
         head_old=True, yaw=0, pitch=6)
    draw(img, draw_ctx, cells[3], 'pombo-novo', fold_new, EYES_NEW,
         yaw=0, pitch=6)
    # voo: corpo horizontal (pitchGroup 0,78 vs 0,10 no chão),
    # pernas recolhidas, batida pra cima com atraso na ponta
    flight = pose('flight', head_pitch=-0.16, leg_deg=120,
                  flap_deg=38, flex_deg=22)
    draw(img, draw_ctx, cells[4], 'pombo-novo', flight, EYES_NEW,
         head_pitch=-0.16, body_pitch_deg=39, lift=0.55, scale=215)
    glide = pose('flight', head_pitch=-0.16, leg_deg=120,
                 flap_deg=10, flex_deg=4)
    draw(img, draw_ctx, cells[5], 'pombo-novo', glide, EYES_NEW,
         head_pitch=-0.16, yaw=-90, pitch=10, body_pitch_deg=39,
         lift=0.55, scale=215)
    peck = pose('fold', head_pitch=0.54)
    draw(img, draw_ctx, cells[6], 'pombo-novo', peck, EYES_NEW,
         head_pitch=0.54)
    sleep = pose('fold', head_pitch=0.32)
    draw(img, draw_ctx, cells[7], 'pombo-novo', sleep, EYES_NEW,
         head_pitch=0.32)
    draw_ctx.text(
        (28, H - 88),
        'Novo: loft liso por peças + atlas de paleta (sem massinha), '
        'rig de 9 ossos nos mesmos pivôs, cabeça reta, olhos '
        'simétricos, pés no chão.',
        fill=INK, font=f_small)
    draw_ctx.text(
        (28, H - 58),
        'Atual: 2.824 tri / 122 KB (Hunyuan decimado) · Novo: '
        '2.964 tri / 116 KB, 1 material, 1 draw call. '
        'Jogo segue com o atual até aprovação.',
        fill=INK, font=f_small)
    out = Path('/tmp/preview-pombo-construido.png')
    img.save(out)
    (ROOT / 'referencias' / 'preview-pombo-construido.png.b64') \
        .write_text(base64.b64encode(out.read_bytes()).decode())
    print(out, out.stat().st_size)


if __name__ == '__main__':
    main()
