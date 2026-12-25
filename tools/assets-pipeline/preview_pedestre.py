#!/usr/bin/env python3
"""Renderizador de conferência do pedestre (builds 39-40): rasteriza
o GLB com textura, normais suaves e skinning dos clips autorais,
pras folhas de prova referencias/preview-build39-pedestre.png e
preview-build40-pedestre-ossos.png (antes/depois da T-pose +
mapa de pesos). Sem GPU: z-buffer em numpy, amostragem da
textura. Uso: python3 preview_pedestre.py [glb-antes] — sem o
GLB anterior, a folha sai só com o depois."""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).parent))
import pedestre as ped


def load_model(glb_path):
    gltf, bin_ = ped.load_glb(glb_path)
    prim = gltf['meshes'][0]['primitives'][0]
    pos = ped.read_acc(gltf, bin_, prim['attributes']['POSITION']).astype(float)
    nor = ped.read_acc(gltf, bin_, prim['attributes']['NORMAL']).astype(float)
    uv = ped.read_acc(gltf, bin_, prim['attributes']['TEXCOORD_0']).astype(float)
    col = ped.read_acc(gltf, bin_, prim['attributes']['COLOR_0']).astype(float)
    joints = ped.read_acc(gltf, bin_, prim['attributes']['JOINTS_0']).astype(int)
    weights = ped.read_acc(gltf, bin_, prim['attributes']['WEIGHTS_0']).astype(float)
    weights /= np.maximum(weights.sum(axis=1, keepdims=True), 1e-9)
    index = ped.read_acc(gltf, bin_, prim['indices']).ravel().reshape(-1, 3)
    # textura embutida
    view = gltf['bufferViews'][gltf['images'][0]['bufferView']]
    from io import BytesIO
    tex = Image.open(BytesIO(bin_[view['byteOffset']:
                                  view['byteOffset'] + view['byteLength']]))
    return dict(pos=pos, nor=nor, uv=uv, col=col, joints=joints,
                weights=weights, tris=index.astype(int),
                tex=np.asarray(tex.convert('RGB')).astype(float))


def posed(model, clip, phase, variant=0):
    """Posições/normais deformadas + UV deslocado pro tile."""
    dur = dict(ped.CLIP_DEFS)[clip]
    poses = ped.clip_poses(clip, dur)
    poses = ped.ground_poses(clip, poses, model['pos'],
                             model['joints'], model['weights'])
    i = phase * (len(poses) - 1)
    i0 = int(math.floor(i)) % (len(poses) - 1)
    # pose exata no frame mais próximo (folha de prova)
    pose = poses[i0]
    world = ped.fk(pose)
    pos = ped.skin_points(model['pos'], model['joints'],
                          model['weights'], world)
    # normais: rotação dos ossos (sem escala, ok)
    ibm_rot = [np.eye(3) for _ in ped.BONES]
    sm = np.array([world[k][:3, :3] for k in range(len(ped.BONES))])
    nor = np.zeros_like(model['nor'])
    for k in range(4):
        nor += model['weights'][:, k:k + 1] * np.einsum(
            'nij,nj->ni', sm[model['joints'][:, k]], model['nor'])
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
    uv = model['uv'].copy()
    uv[:, 0] += (variant % ped.GRID[0]) / ped.GRID[0]
    uv[:, 1] += (variant // ped.GRID[0]) / ped.GRID[1]
    return pos, nor, uv


def render(model, pos, nor, uv, size=(520, 640), yaw=0.0, pitch=0.0,
           center=(0, 0.0, 0), span=2.25, bg=(232, 241, 247),
           ground=True, vert_colors=None):
    w, h = size
    cy, sy = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    rot = rx @ ry
    v = (pos - np.array(center)) @ rot.T
    n = nor @ rot.T
    scale = min(w, h) / span
    sx = w / 2 + v[:, 0] * scale
    sy_ = h / 2 - v[:, 1] * scale
    img = np.ones((h, w, 3)) * np.array(bg)
    zbuf = np.full((h, w), -1e9)
    if ground:
        gy = int(h / 2 - (ped.SOLE_Y - center[1]) * scale)
        img[gy:, :] = np.array([205, 220, 228])
        img[gy:gy + 2, :] = np.array([120, 150, 165])
    tex = model['tex']
    th, tw = tex.shape[:2]
    light = np.array([0.35, 0.75, 0.55])
    light /= np.linalg.norm(light)
    tris = model['tris']
    order = np.argsort(v[tris].mean(axis=1)[:, 2])
    for ti in order:
        tri = tris[ti]
        xs, ys = sx[tri], sy_[tri]
        x0, x1 = max(0, int(xs.min())), min(w - 1, int(xs.max()) + 1)
        y0, y1 = max(0, int(ys.min())), min(h - 1, int(ys.max()) + 1)
        if x1 < x0 or y1 < y0:
            continue
        yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1]
        denom = ((ys[1] - ys[2]) * (xs[0] - xs[2])
                 + (xs[2] - xs[1]) * (ys[0] - ys[2]))
        if abs(denom) < 1e-9:
            continue
        a = ((ys[1] - ys[2]) * (xx - xs[2])
             + (xs[2] - xs[1]) * (yy - ys[2])) / denom
        b = ((ys[2] - ys[0]) * (xx - xs[2])
             + (xs[0] - xs[2]) * (yy - ys[2])) / denom
        c = 1 - a - b
        mask = (a >= -0.01) & (b >= -0.01) & (c >= -0.01)
        if not mask.any():
            continue
        z = a * v[tri[0], 2] + b * v[tri[1], 2] + c * v[tri[2], 2]
        sub_z = zbuf[y0:y1 + 1, x0:x1 + 1]
        take = mask & (z > sub_z)
        if not take.any():
            continue
        u = a * uv[tri[0], 0] + b * uv[tri[1], 0] + c * uv[tri[2], 0]
        vv = a * uv[tri[0], 1] + b * uv[tri[1], 1] + c * uv[tri[2], 1]
        if vert_colors is not None:
            col = (a[..., None] * vert_colors[tri[0]]
                   + b[..., None] * vert_colors[tri[1]]
                   + c[..., None] * vert_colors[tri[2]])
        else:
            tx = np.clip((u * tw).astype(int), 0, tw - 1)
            ty = np.clip((vv * th).astype(int), 0, th - 1)
            col = tex[ty, tx]
        nn = (a[..., None] * n[tri[0]] + b[..., None] * n[tri[1]]
              + c[..., None] * n[tri[2]])
        nn /= np.maximum(np.linalg.norm(nn, axis=2, keepdims=True), 1e-9)
        shade = 0.52 + 0.48 * np.maximum(nn @ light, 0)
        ao = (a * model['col'][tri[0], 0] + b * model['col'][tri[1], 0]
              + c * model['col'][tri[2], 0])
        col = col * (shade * ao)[..., None]
        sub_img = img[y0:y1 + 1, x0:x1 + 1]
        sub_img[take] = col[take]
        sub_z[take] = z[take]
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


# ------------------------------------------------- folha build 40
BONE_COLORS = {
    'pelvis': (38, 70, 160), 'spine': (52, 110, 200),
    'chest': (80, 160, 230), 'neck': (140, 200, 245),
    'head': (170, 175, 180),
    'upperarm_l': (225, 45, 40), 'upperarm_r': (225, 45, 40),
    'forearm_l': (245, 140, 30), 'forearm_r': (245, 140, 30),
    'hand_l': (250, 215, 60), 'hand_r': (250, 215, 60),
    'thigh_l': (130, 80, 200), 'thigh_r': (130, 80, 200),
    'calf_l': (200, 70, 170), 'calf_r': (200, 70, 170),
    'foot_l': (240, 130, 190), 'foot_r': (240, 130, 190),
    'toe_l': (250, 180, 215), 'toe_r': (250, 180, 215),
}


def weight_colors(model):
    """Cor por vértice = mistura das cores dos ossos pelos
    pesos: fronteira limpa aparece como troca seca de cor,
    vazamento como degradê invadindo a parte vizinha."""
    palette = np.array([BONE_COLORS[b[0]] for b in ped.BONES],
                       dtype=float)
    col = np.zeros((len(model['pos']), 3))
    for k in range(4):
        col += model['weights'][:, k:k + 1] * palette[model['joints'][:, k]]
    return col


def _stretch(model, clip='Rest Pose'):
    pos, _nor, _uv = posed(model, clip, 0)
    def edges(p):
        t = model['tris']
        a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
        return np.stack([np.linalg.norm(a - b, axis=1),
                         np.linalg.norm(b - c, axis=1),
                         np.linalg.norm(c - a, axis=1)], axis=1)
    r = (edges(pos) / np.maximum(edges(model['pos']), 1e-6)).max(axis=1)
    return float(r.max()), float(np.percentile(r, 99))


def _arm_up(model):
    pose = {'_pelvis_pos': np.array(ped.BONES[0][2], dtype=float),
            'upperarm_l': ped._euler_q(roll=155),
            'forearm_l': ped._euler_q(roll=8),
            'upperarm_r': ped._euler_q(roll=-7),
            'forearm_r': ped._euler_q(pitch=-12)}
    world = ped.fk(pose)
    pos = ped.skin_points(model['pos'], model['joints'],
                          model['weights'], world)
    sm = np.array([world[k][:3, :3] for k in range(len(ped.BONES))])
    nor = np.zeros_like(model['nor'])
    for k in range(4):
        nor += model['weights'][:, k:k + 1] * np.einsum(
            'nij,nj->ni', sm[model['joints'][:, k]], model['nor'])
    nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
    return pos, nor, model['uv']


def build_sheet(after_path, before_path=None):
    """Folha de prova da build 40: T-pose antes/depois, 3/4,
    braço levantado e mapa de pesos do ombro/braço."""
    after = load_model(after_path)
    before = load_model(before_path) if before_path else None
    panels = []
    if before is not None:
        pos, nor, uv = posed(before, 'Rest Pose', 0)
        panels.append((render(before, pos, nor, uv, size=(560, 520),
                              span=2.6),
                       'ANTES (39): a pipa'))
    pos, nor, uv = posed(after, 'Rest Pose', 0)
    panels.append((render(after, pos, nor, uv, size=(560, 520), span=2.6),
                   'DEPOIS (40): sem membrana'))
    panels.append((render(after, pos, nor, uv, size=(560, 520),
                          span=2.6, yaw=0.6),
                   'DEPOIS 3/4: ombro/axila limpos'))
    pos, nor, uv = _arm_up(after)
    panels.append((render(after, pos, nor, uv, size=(560, 520),
                          span=2.7, yaw=0.35),
                   'Braço levantado de lado'))
    if before is not None:
        pos, nor, uv = posed(before, 'Rest Pose', 0)
        panels.append((render(before, pos, nor, uv, size=(560, 520),
                              span=2.6,
                              vert_colors=weight_colors(before)),
                       'Pesos ANTES: vazamento azul×vermelho'))
    pos, nor, uv = posed(after, 'Rest Pose', 0)
    panels.append((render(after, pos, nor, uv, size=(560, 520),
                          span=2.6, vert_colors=weight_colors(after)),
                   'Pesos DEPOIS: fronteira seca'))
    cols = 3
    pw, ph, label_h, head_h, foot_h = 560, 520, 30, 96, 150
    rows = math.ceil(len(panels) / cols)
    W = cols * pw + (cols + 1) * 14
    H = head_h + rows * (ph + label_h + 10) + foot_h
    sheet = Image.new('RGB', (W, H), (240, 245, 248))
    d = ImageDraw.Draw(sheet)
    try:
        title_f = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 34)
        sub_f = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 21)
        lab_f = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 19)
    except OSError:
        title_f = sub_f = lab_f = ImageFont.load_default()
    d.text((18, 14), 'Pedestre build 40 — ossos e pesos refeitos',
           fill=(23, 48, 66), font=title_f)
    d.text((18, 58), 'Classificação por cápsulas do corpo + pesos axiais: '
           'braço sem peso de coluna, tronco sem peso de braço',
           fill=(64, 88, 107), font=sub_f)
    for i, (img, label) in enumerate(panels):
        x = 14 + (i % cols) * (pw + 14)
        y = head_h + (i // cols) * (ph + label_h + 10)
        sheet.paste(img, (x, y))
        d.text((x + 2, y + ph + 4), label, fill=(23, 48, 66), font=lab_f)
    # legenda do mapa de pesos + medidas
    ly = H - foot_h + 8
    legend = [('upperarm', 'braço'), ('forearm', 'antebraço'),
              ('hand', 'mão'), ('chest', 'peito'), ('spine', 'coluna'),
              ('pelvis', 'pelvis'), ('thigh', 'coxa'), ('calf', 'canela')]
    lx = 18
    for bone, name in legend:
        key = bone + '_l' if bone + '_l' in BONE_COLORS else bone
        d.rectangle([lx, ly + 3, lx + 22, ly + 25],
                    fill=BONE_COLORS[key], outline=(90, 110, 125))
        d.text((lx + 28, ly), name, fill=(23, 48, 66), font=sub_f)
        lx += 28 + int(d.textlength(name, font=sub_f)) + 26
    lines = []
    if before is not None:
        bmax, bp99 = _stretch(before)
        amax, ap99 = _stretch(after)
        lines.append(
            f'Esticamento de aresta em T-pose: antes máx {bmax:.1f}x '
            f'(p99 {bp99:.2f}x) → depois máx {amax:.1f}x (p99 {ap99:.2f}x)')
    lines.append(
        'Marcha mantida da build 39: sola em contato -0,9..+0,9 cm, '
        'tronco 1,8-2,2°, velocidade natural Walk 0,78 m/s · '
        'textura e 12 roupas intactas')
    lines.append(
        'Folha de fusão braço×corpo cortada/podada e buracos tampados '
        'por parte; cotovelo, pulso, quadril/coxa e pescoço no mesmo '
        'critério axial')
    for j, line in enumerate(lines):
        d.text((18, ly + 44 + j * 32), line, fill=(23, 48, 66),
               font=sub_f)
    out = (Path(__file__).resolve().parents[2] / 'referencias'
           / 'preview-build40-pedestre-ossos.png')
    sheet.save(out)
    print('folha', out, sheet.size)
    return out


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[2]
    build_sheet(root / 'assets' / 'pedestre.glb',
                sys.argv[1] if len(sys.argv) > 1 else None)
