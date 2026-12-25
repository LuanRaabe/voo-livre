#!/usr/bin/env python3
"""Renderizador de conferência do pedestre (build 39): rasteriza
o GLB com textura, normais suaves e skinning dos clips autorais,
pra folha de prova referencias/preview-build39-pedestre.png.
Sem GPU: z-buffer em numpy, amostragem bilinear da textura."""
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
           ground=True):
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
