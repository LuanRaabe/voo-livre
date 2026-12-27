#!/usr/bin/env python3
"""Criaturas novas (build 55): galinha rechonchuda de asinhas
curtas e dragãozinho quadrúpede de asas bem largas, refeitos pelo
Hunyuan3D-2.1 (Gen Shape, 10.000 tri, sem textura) a partir das
referências 3/4 da build 53 — mesma rota das aves, substituindo
os procedurais da build 52.

Pipeline (o mesmo das aves, organic.py): limpeza da malha crua
(solda de vértices, degenerados, cascas soltas, espinhos),
galinha com skin própria por pesos harmônicos (9 ossos como as
aves) e asinha dobrada no flanco na pose de repouso; dragão com
o rig do afk.ai tipo `dragon` (build 55, último rig grátis da
conta, autorizado pelo Luan: 99 ossos, quatro patas, asa com
cinco segmentos + penas de membrana e clips Idle/Walk/Fly Flap/
Fly Glide/Take Off/Land — idle/andar fecham a asa junto ao
corpo, bater/planar abrem no sentido certo, sem espinho).
Decimação por cluster com partição por grupo de osso dominante
até ~2.800 tri (LOD ~1.100) preservando os pesos, UV contínuo
por charts de parte do corpo e textura pintada/assada embutida
no GLB (3 tiles de variante, sampler com mipmaps; nada de
classe chapada por triângulo), AO assado em COLOR_0, 1 material,
GLB fonte única debug+jogo. Galinha anima por código e o dragão
pelos clips, em src/birds/creatureModel.ts. Entram só no menu
de debug pra aprovação visual — não são jogáveis ainda
(espécies/menu intactos).

Originais versionados em referencias/{galinha,dragao}-hunyuan
.glb.b64 e o rig AFK em referencias/afk/dragao-afk.glb.gz.b64
(+ MANIFESTO.json); é deles que este script regenera, sem
depender de cota/login.

Uso: python3 tools/assets-pipeline/criaturas.py
Escreve assets/{galinha,dragao}{,-lod}.glb, as cópias versionadas
referencias/*.glb.gz.b64 e imprime as métricas (assetMetrics.ts
é atualizado pelo build_assets.py, que importa BUILDERS).
"""
import base64
import gzip
import io
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from glblib import GlbWriter
from organic import decimate_to, smooth_normals, top4_weights

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REF = ROOT / 'referencias'
BUDGET = 2850        # mesmo orçamento das aves (~2,8k tri)
LOD_BUDGET = 1200
TARGET = 2760        # alvo da decimação (tolerância de 3% do organic)
LOD_TARGET = 1100
BUILD = 55


# ------------------------------------------------------------------
# Leitura e limpeza da malha crua do Hunyuan
# ------------------------------------------------------------------
def load_original(name):
    """GLB original versionado em referencias/ (base64)."""
    raw = base64.b64decode(
        (REF / f'{name}-hunyuan.glb.b64').read_text())
    json_len = struct.unpack('<I', raw[12:16])[0]
    gltf = json.loads(raw[20:20 + json_len])
    bin_start = 20 + json_len + 8

    def accessor(idx):
        acc = gltf['accessors'][idx]
        view = gltf['bufferViews'][acc['bufferView']]
        comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[acc['type']]
        dtype = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[
            acc['componentType']]
        start = bin_start + view.get('byteOffset', 0) \
            + acc.get('byteOffset', 0)
        return np.frombuffer(raw, dtype=dtype,
                             count=acc['count'] * comps,
                             offset=start).reshape(acc['count'], comps)

    prim = gltf['meshes'][0]['primitives'][0]
    pos = accessor(prim['attributes']['POSITION']).astype(float)
    tris = accessor(prim['indices']).ravel().reshape(-1, 3).astype(int)
    return pos, tris


def _edges(tris):
    edges = set()
    for a, b, c in tris:
        for x, y in ((a, b), (b, c), (c, a)):
            edges.add(tuple(sorted((int(x), int(y)))))
    return np.array(sorted(edges))


def cleanup(pos, tris):
    """Solda vértices duplicados, remove triângulos degenerados,
    fica com a maior casca e apara espinhos (vértice muito longe
    do centroide dos vizinhos volta metade do caminho)."""
    key = np.round(pos / 1e-5).astype(np.int64)
    _, first, inverse = np.unique(key, axis=0, return_index=True,
                                   return_inverse=True)
    pos = pos[first]
    tris = inverse[tris]
    keep = ((tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2])
            & (tris[:, 0] != tris[:, 2]))
    tris = tris[keep]
    # maior componente conexa (cascas soltas fora)
    parent = list(range(len(pos)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b in _edges(tris):
        ra, rb = find(int(a)), find(int(b))
        if ra != rb:
            parent[ra] = rb
    roots = np.array([find(i) for i in range(len(pos))])
    values, counts = np.unique(roots, return_counts=True)
    mask = roots == values[np.argmax(counts)]
    remap = -np.ones(len(pos), dtype=int)
    remap[mask] = np.arange(mask.sum())
    pos = pos[mask]
    tris = remap[tris]
    tris = tris[(tris >= 0).all(axis=1)]
    # espinhos: desvio do centroide dos vizinhos muito acima do
    # típico da malha (mediana ~0,01-0,013 nas duas criaturas)
    edges = _edges(tris)
    acc = np.zeros_like(pos)
    cnt = np.zeros(len(pos))
    np.add.at(acc, edges[:, 0], pos[edges[:, 1]])
    np.add.at(acc, edges[:, 1], pos[edges[:, 0]])
    np.add.at(cnt, edges[:, 0], 1)
    np.add.at(cnt, edges[:, 1], 1)
    centroid = acc / np.maximum(cnt, 1)[:, None]
    dev = np.linalg.norm(pos - centroid, axis=1)
    spike = dev > 0.055
    pos = pos.copy()
    pos[spike] = (pos[spike] + centroid[spike]) / 2
    return pos, tris


# ------------------------------------------------------------------
# Skin: pesos harmônicos a partir de sementes geométricas
# ------------------------------------------------------------------
def harmonic_weights(pos, tris, seed_label, nb):
    """Pesos suaves por difusão harmônica no grafo da malha
    (sementes = 1 no osso, resto resolve Laplace por gradiente
    conjugado pré-condicionado, numpy puro). Potência 1,5
    concentra o peso perto da semente sem criar dobra dura."""
    n = len(pos)
    edges = _edges(tris)
    dist = np.linalg.norm(pos[edges[:, 0]] - pos[edges[:, 1]], axis=1)
    w = 1.0 / np.maximum(dist, 1e-4)
    diag = np.zeros(n)
    np.add.at(diag, edges[:, 0], w)
    np.add.at(diag, edges[:, 1], w)
    fixed = seed_label >= 0
    free = ~fixed
    pos_in_free = -np.ones(n, dtype=int)
    pos_in_free[free] = np.arange(free.sum())
    inner = free[edges[:, 0]] & free[edges[:, 1]]
    ei = pos_in_free[edges[inner, 0]]
    ej = pos_in_free[edges[inner, 1]]
    ew = w[inner]

    def matvec(x):
        y = diag[free][:, None] * x
        np.add.at(y, ei, -ew[:, None] * x[ej])
        np.add.at(y, ej, -ew[:, None] * x[ei])
        return y

    seed_onehot = np.zeros((n, nb))
    seed_onehot[fixed] = np.eye(nb)[seed_label[fixed]]
    rhs = np.zeros((free.sum(), nb))
    m1 = free[edges[:, 0]] & fixed[edges[:, 1]]
    np.add.at(rhs, pos_in_free[edges[m1, 0]],
              w[m1][:, None] * seed_onehot[edges[m1, 1]])
    m2 = fixed[edges[:, 0]] & free[edges[:, 1]]
    np.add.at(rhs, pos_in_free[edges[m2, 1]],
              w[m2][:, None] * seed_onehot[edges[m2, 0]])
    x = np.zeros_like(rhs)
    r = rhs - matvec(x)
    minv = 1.0 / diag[free][:, None]
    z = r * minv
    p = z.copy()
    rz = np.sum(r * z)
    rhs_norm = np.linalg.norm(rhs) + 1e-12
    for _ in range(3000):
        ap = matvec(p)
        alpha = rz / np.sum(p * ap)
        x += alpha * p
        r -= alpha * ap
        if np.linalg.norm(r) / rhs_norm < 1e-8:
            break
        z = r * minv
        rz_new = np.sum(r * z)
        p = z + (rz_new / rz) * p
        rz = rz_new
    weights = np.zeros((n, nb))
    weights[fixed] = seed_onehot[fixed]
    weights[free] = x
    weights = np.clip(weights, 0, None) ** 1.5
    weights[weights < 0.015] = 0
    return weights / np.maximum(weights.sum(axis=1, keepdims=True),
                                 1e-9)


def _smoothstep(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def _rot_about(pos, pivot, axis, angle_rad, factor):
    """Rotaciona em torno de um pivô com ângulo escalado por
    vértice (factor 0..1): dobra suave na raiz da asa."""
    a = np.asarray(axis, float)
    a = a / np.linalg.norm(a)
    theta = angle_rad * factor
    rel = pos - np.asarray(pivot, float)
    cos = np.cos(theta)[:, None]
    sin = np.sin(theta)[:, None]
    cross = np.cross(np.broadcast_to(a, rel.shape), rel)
    dot = (rel @ a)[:, None]
    return np.asarray(pivot, float) + rel * cos + cross * sin \
        + a * dot * (1 - cos)


def _seg_dist(points, a, b):
    a = np.asarray(a, float)
    b = np.asarray(b, float)
    t = np.clip(((points - a) @ (b - a)) / np.sum((b - a) ** 2), 0, 1)
    return np.linalg.norm(points - (a + t[:, None] * (b - a)), axis=1)


def _ell(pos, center, radii):
    return np.sum(((pos - np.array(center)) / np.array(radii)) ** 2,
                  axis=1)


def _rgb(hexcolor):
    return np.array([(hexcolor >> 16) & 255, (hexcolor >> 8) & 255,
                     hexcolor & 255], dtype=float)


def _mix(color, target, amount):
    """Mistura suave de cores por vértice (amount escalar ou vetor)."""
    amount = np.asarray(amount, dtype=float)
    if amount.ndim:
        amount = np.clip(amount, 0, 1)[:, None]
    else:
        amount = float(np.clip(amount, 0, 1))
    return color * (1 - amount) + _rgb(target) * amount


def _mask(distance, inner, outer):
    """1 dentro de `inner`, 0 fora de `outer`, transição suave."""
    return 1 - _smoothstep(distance, inner, outer)


# ------------------------------------------------------------------
# Galinha rechonchuda, asinhas curtas (9 ossos, como as aves)
# Coordenadas das sementes/regras: espaço normalizado do Hunyuan
# (x lateral, y cima, z frente; caixa ~[-1,1]³). Marcos medidos:
# crista y~0,99, olhos (±0,27, 0,50, 0,58), bico z~0,97,
# ponta da asinha (±0,89, -0,28, 0,22), rabo z~-0,95 y~-0,75,
# pés y~-0,98.
# ------------------------------------------------------------------
GALINHA_BONES = ['body', 'head', 'wingRInner', 'wingROuter',
                 'wingLInner', 'wingLOuter', 'tail', 'legR', 'legL']
GALINHA_PARENTS = [-1, 0, 0, 2, 0, 4, 0, 0, 0]
# pivôs no espaço final (metros, pés no chão, +z frente)
GALINHA_PIVOTS = [(0, 0.30, 0.02), (0, 0.48, 0.16),
                  (0.19, 0.39, 0.10), (0.24, 0.26, 0.0),
                  (-0.19, 0.39, 0.10), (-0.24, 0.26, 0.0),
                  (0, 0.15, -0.16), (0.08, 0.09, 0.11),
                  (-0.08, 0.09, 0.11)]
# variantes da textura contínua: branca / caramelo / cinza-azulada.
# Cada tile é pintado com gradientes (corpo, sombra, barriga,
# asa/rabo e ponta), não com uma cor chapada por classe.
GALINHA_VARIANTS = [
    dict(body=0xf7f2e8, shade=0xc9d3dc, belly=0xfffaf0,
         wing=0xd8c3a5, wing_tip=0x9fb0c0),
    dict(body=0xe3c69d, shade=0xb98a58, belly=0xf6e3c2,
         wing=0xc58a4b, wing_tip=0x8a5a2e),
    dict(body=0xb9c8d4, shade=0x7f97aa, belly=0xe8f0f5,
         wing=0x91a9bc, wing_tip=0x5f7d94),
]
GALINHA_SCALE = 0.392     # altura final ~0,78 m
GALINHA_XSTRETCH = 1.12   # ovo mais rechonchudo de frente


def _galinha_seeds(pos):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    label = -np.ones(len(pos), dtype=int)

    def seed(i, mask):
        label[mask & (label < 0)] = i

    # prioridade: ponta da asa > asa > pernas > rabo > corpo > cabeça
    seed(3, (x > 0.70) & (y > -0.42) & (y < 0.02)
         & (z > -0.15) & (z < 0.60))
    seed(5, (x < -0.70) & (y > -0.42) & (y < 0.02)
         & (z > -0.15) & (z < 0.60))
    seed(2, (x > 0.47) & (x < 0.68) & (y > -0.32) & (y < 0.04)
         & (z > -0.05) & (z < 0.55))
    seed(4, (x < -0.47) & (x > -0.68) & (y > -0.32) & (y < 0.04)
         & (z > -0.05) & (z < 0.55))
    seed(7, (x > 0.04) & (x < 0.38) & (y < -0.80)
         & (z > -0.02) & (z < 0.65))
    seed(8, (x < -0.04) & (x > -0.38) & (y < -0.80)
         & (z > -0.02) & (z < 0.65))
    seed(6, (z < -0.60) & (y > -0.98) & (y < -0.42)
         & (np.abs(x) < 0.36))
    seed(0, (np.abs(x) < 0.52) & (y > -0.78) & (y < 0.10)
         & (z > -0.45) & (z < 0.82))
    seed(1, _ell(pos, (0, 0.52, 0.42), (0.32, 0.32, 0.36)) < 0.42)
    seed(1, (y > 0.78) & (np.abs(x) < 0.12))
    seed(1, (z > 0.68) & (y > 0.16) & (np.abs(x) < 0.20))
    return label


def _galinha_prepose(pos, weights):
    """Asinha aberta da geração -> dobrada no flanco (repouso)."""
    pos = pos.copy()
    for side, inner, outer in [(1, 2, 3), (-1, 4, 5)]:
        factor = _smoothstep(weights[:, inner] + weights[:, outer],
                             0.12, 0.85)
        shoulder = (side * 0.44, 0.0, 0.25)
        pos = _rot_about(pos, shoulder, (0, 1, 0),
                         math.radians(side * 22), factor)
        pos = _rot_about(pos, shoulder, (0, 0, 1),
                         math.radians(-side * 50), factor)
        outer_factor = _smoothstep(weights[:, outer], 0.15, 0.85)
        elbow = (side * 0.60, -0.30, 0.10)
        pos = _rot_about(pos, elbow, (0, 0, 1),
                         math.radians(-side * 14), outer_factor)
    return pos


def _galinha_colors(verts, normals, weights, norm, pal):
    """Campo de cor suave por vértice da galinha.

    `norm` é a posição de volta ao espaço normalizado do Hunyuan
    (marcos anatômicos medidos); `verts`/`weights` são a malha
    decimada final. O campo é assado numa textura contínua por
    charts — fronteira de cor é gradiente na textura, nunca a
    aresta de um triângulo pintado.
    """
    x, y, z = norm[:, 0], norm[:, 1], norm[:, 2]
    color = np.tile(_rgb(pal['body']), (len(verts), 1))
    # Penugem: dorso/laterais mais frios, peito claro, fileiras
    # suaves de penas descendo pelo corpo ovo.
    shade = (0.34 * _smoothstep(-normals[:, 2], -0.15, 0.75)
             + 0.22 * _smoothstep(-y, -0.15, 0.85)
             + 0.16 * _smoothstep(np.abs(x), 0.28, 0.58))
    color = _mix(color, pal['shade'], shade)
    feather_rows = 0.5 + 0.5 * np.sin(
        y * 15.0 + np.abs(x) * 4.0 + z * 2.0)
    color *= (0.965 + 0.035 * feather_rows)[:, None]
    belly = (_smoothstep(normals[:, 2], 0.12, 0.72)
             * _mask(np.abs(x), 0.30, 0.52)
             * _smoothstep(-y, -0.42, 0.18)
             * _smoothstep(z, 0.05, 0.48))
    color = _mix(color, pal['belly'], belly * 0.92)
    # Asinhas e rabo acompanham o peso de skin: a cor nasce na
    # raiz e escurece pra ponta, sem salto entre faces vizinhas.
    wing_w = weights[:, [2, 3, 4, 5]].sum(axis=1)
    tail_w = weights[:, 6]
    color = _mix(color, pal['wing'],
                 _smoothstep(wing_w + tail_w * 0.9, 0.18, 0.82))
    tip = np.maximum(weights[:, [3, 5]].sum(axis=1),
                     tail_w * _smoothstep(-z, 0.55, 0.95))
    color = _mix(color, pal['wing_tip'],
                 _smoothstep(tip, 0.25, 0.9) * 0.78)
    # Pernas/pés laranja pelo peso das pernas.
    leg_w = weights[:, [7, 8]].sum(axis=1)
    color = _mix(color, 0xf07d18, _smoothstep(leg_w, 0.2, 0.85))
    # Crista e barbela vermelhas com borda macia.
    crest = (_smoothstep(y, 0.72, 0.83)
             * _mask(np.abs(x), 0.05, 0.12)
             * _smoothstep(weights[:, 1], 0.25, 0.8))
    wattle = (_smoothstep(z, 0.72, 0.83)
              * _mask(np.abs(x), 0.035, 0.085)
              * _mask(np.abs(y - 0.24), 0.07, 0.14))
    color = _mix(color, 0xd92f3c, np.maximum(crest, wattle))
    color = _mix(color, 0xf0564f,
                 np.maximum(crest, wattle)
                 * _smoothstep(y, 0.78, 0.98) * 0.45)
    # Bico laranja-amarelo, mais claro na ponta.
    beak = (_smoothstep(z, 0.62, 0.78)
            * _mask(np.abs(x), 0.11, 0.22)
            * _mask(np.abs(y - 0.50), 0.11, 0.20))
    color = _mix(color, 0xf29a24, beak)
    color = _mix(color, 0xffc44d, beak * _smoothstep(z, 0.86, 0.98))
    # Bochechas e olhos grandes da referência: anel laranja,
    # pupila escura e brilho deslocado pra cima/frente.
    for side in (1, -1):
        cheek = np.linalg.norm(
            norm - np.array([side * 0.34, 0.31, 0.56]), axis=1)
        color = _mix(color, 0xf2a7a0, _mask(cheek, 0.045, 0.13) * 0.55)
        eye = np.linalg.norm(
            norm - np.array([side * 0.27, 0.50, 0.58]), axis=1)
        color = _mix(color, 0xf27a1a, _mask(eye, 0.105, 0.145))
        color = _mix(color, 0x211713, _mask(eye, 0.058, 0.090))
        glint = np.linalg.norm(
            norm - np.array([side * 0.245, 0.555, 0.635]), axis=1)
        color = _mix(color, 0xffffff, _mask(glint, 0.018, 0.045))
    return np.clip(color, 0, 255)


# ------------------------------------------------------------------
# Dragãozinho quadrúpede, asas bem largas (rig AFK, build 55)
# Marcos medidos (normalizado): ponta da asa (±0,90, 0,63, 0,60),
# ombro (±0,27, -0,10, 0,54), focinho z~0,99, olhos
# (±0,155, 0,16, 0,83), chifres y~0,36, patas dianteiras z~0,52,
# traseiras z~0,12, rabo z~-0,99, pés y~-0,65.
#
# A build 54 batia a asa no plano frontal da geração (sentido
# errado, espinho pra cima). O Luan autorizou gastar o último
# rig grátis do afk.ai: tipo `dragon` sobre o GLB original do
# Hunyuan. Veio bom (99 ossos, clips com asa fechando no idle/
# andar e batida natural), então o pipeline só decima/texturiza
# preservando pesos e clips. Os 13 nomes abaixo são os GRUPOS
# dos 99 ossos AFK pra cor/chart/partição da decimação.
# ------------------------------------------------------------------
DRAGAO_GROUPS = ['body', 'head',
                 'wingRInner', 'wingROuter', 'wingRFinger',
                 'wingLInner', 'wingLOuter', 'wingLFinger',
                 'tail', 'legFR', 'legFL', 'legBR', 'legBL']
# variantes da textura contínua: verde / azul / coral.
DRAGAO_VARIANTS = [
    dict(body=0x43b45e, shade=0x1f7a4d, belly=0xf3e5b8,
         membrane=0x63c96f, membrane_tip=0x2a9d7a, arm=0x2e8f4e),
    dict(body=0x5486cf, shade=0x2d5da8, belly=0xd8e9f7,
         membrane=0x8fc3ee, membrane_tip=0x4a86c8, arm=0x3d74c4),
    dict(body=0xdd6353, shade=0xa83a32, belly=0xf7ddc0,
         membrane=0xf7ab90, membrane_tip=0xd95f4e, arm=0xc9503f),
]
DRAGAO_SCALE = 0.82       # envergadura final ~2,05 m
DRAGAO_WING_BONES = [2, 3, 4, 5, 6, 7]


def _dragao_colors(verts, normals, weights, norm, pal,
                   arm_polylines):
    """Campo de cor suave por vértice do dragão (ver galinha)."""
    x, y, z = norm[:, 0], norm[:, 1], norm[:, 2]
    color = np.tile(_rgb(pal['body']), (len(verts), 1))
    # Escamas: dorso mais saturado/escuro, fileiras suaves ao
    # longo do corpo e brilho no topo da cabeça.
    shade = (0.38 * _smoothstep(-normals[:, 1], -0.2, 0.8)
             + 0.20 * _smoothstep(-z, 0.1, 0.9)
             + 0.14 * _smoothstep(np.abs(x), 0.18, 0.34))
    color = _mix(color, pal['shade'], shade)
    scale_rows = 0.5 + 0.5 * np.sin(z * 24.0 + np.abs(x) * 7.0
                                    + y * 3.0)
    color *= (0.955 + 0.045 * scale_rows)[:, None]
    # Barriga/garganta claras com placas suaves.
    belly = (np.maximum(
        _smoothstep(normals[:, 2], 0.10, 0.72)
        * _smoothstep(z, -0.02, 0.38),
        _smoothstep(-normals[:, 1], 0.25, 0.8)
        * _smoothstep(z, -0.25, 0.25))
        * _mask(np.abs(x), 0.16, 0.29)
        * _mask(y, 0.00, 0.10))
    color = _mix(color, pal['belly'], belly * 0.96)
    plate = 0.5 + 0.5 * np.sin(z * 30.0)
    color *= (1 - belly * 0.055 * plate)[:, None]
    # Membrana: peso de asa longe do braço; braço na cor do corpo
    # escurecida; veias radiais suaves a partir dos segmentos.
    wing_w = weights[:, DRAGAO_WING_BONES].sum(axis=1)
    arm_dist = np.full(len(verts), 9.0)
    vein_dist = np.full(len(verts), 9.0)
    for side in (1, -1):
        # polilinha do braço na pose bind do AFK (asa erguida):
        # ombro -> wing_1..5 -> ponta, no espaço final
        arm = arm_polylines[side]
        for a, b in zip(arm, arm[1:]):
            arm_dist = np.minimum(arm_dist, _seg_dist(verts, a, b))
        # veias dos segmentos até a borda de fuga (pra baixo do
        # braço na pose bind, onde a membrana pendura)
        for a in arm[2:5]:
            b = a + np.array([side * 0.04, -0.30, -0.04])
            vein_dist = np.minimum(vein_dist,
                                   _seg_dist(verts, a, b))
    membrane = (_smoothstep(wing_w, 0.14, 0.78)
                * _smoothstep(arm_dist, 0.030, 0.105))
    color = _mix(color, pal['membrane'], membrane)
    finger_w = weights[:, [4, 7]].sum(axis=1)
    color = _mix(color, pal['membrane_tip'],
                 membrane * _smoothstep(
                     np.maximum(finger_w,
                                np.abs(verts[:, 0]) - 0.55),
                     0.18, 0.85) * 0.72)
    color = _mix(color, pal['arm'],
                 _smoothstep(wing_w, 0.18, 0.8)
                 * _mask(arm_dist, 0.022, 0.075))
    color = _mix(color, pal['arm'],
                 membrane * _mask(vein_dist, 0.008, 0.034) * 0.55)
    # Orelhas e ponta de seta do rabo na cor da membrana.
    ear = (_smoothstep(weights[:, 1], 0.25, 0.8)
           * _smoothstep(np.abs(x), 0.22, 0.32)
           * _mask(np.abs(y - 0.24), 0.10, 0.20)
           * _mask(np.abs(z - 0.60), 0.12, 0.22))
    arrow = (weights[:, 8] * _smoothstep(-z, 0.70, 0.92))
    color = _mix(color, pal['membrane'],
                 np.maximum(ear, arrow * 0.9))
    # Chifres, espinhos do dorso e garras em creme.
    horn = (_smoothstep(y, 0.27, 0.35)
            * _smoothstep(z, 0.40, 0.52)
            * _mask(z, 0.68, 0.80)
            * np.maximum(_smoothstep(np.abs(x), 0.08, 0.14),
                         _smoothstep(y, 0.34, 0.42))
            * _smoothstep(weights[:, 1], 0.2, 0.7))
    spine_y = 0.10 + (z - 0.45) * (-0.48 / 1.15)
    spine = (_mask(np.abs(x), 0.035, 0.095)
             * _smoothstep(y - spine_y, -0.035, 0.015)
             * _mask(z, 0.48, 0.62)
             * np.maximum(weights[:, 0], weights[:, 8]))
    leg_w = weights[:, [9, 10, 11, 12]].sum(axis=1)
    claw = (leg_w * _smoothstep(-y, 0.50, 0.60)
            * np.maximum(_smoothstep(z, 0.55, 0.72),
                         _smoothstep(z, 0.16, 0.30)
                         * _smoothstep(-z, -0.35, -0.05)))
    color = _mix(color, 0xf6ead2,
                 np.maximum(np.maximum(horn, spine), claw))
    # Boca/língua e narinas.
    mouth = (_smoothstep(z, 0.84, 0.94)
             * _mask(np.abs(x), 0.07, 0.14)
             * _mask(np.abs(y + 0.05), 0.05, 0.12))
    color = _mix(color, 0xe87a8a, mouth)
    for side in (1, -1):
        nostril = np.linalg.norm(
            norm - np.array([side * 0.055, 0.075, 0.955]), axis=1)
        color = _mix(color, 0x274435, _mask(nostril, 0.012, 0.035))
        eye = np.linalg.norm(
            norm - np.array([side * 0.155, 0.16, 0.83]), axis=1)
        color = _mix(color, 0xf27a1a, _mask(eye, 0.050, 0.075))
        color = _mix(color, 0x211713, _mask(eye, 0.028, 0.045))
        glint = np.linalg.norm(
            norm - np.array([side * 0.14, 0.20, 0.875]), axis=1)
        color = _mix(color, 0xffffff, _mask(glint, 0.012, 0.032))
    return np.clip(color, 0, 255)


SPECIES = {
    'galinha': {
        'bones': GALINHA_BONES, 'parents': GALINHA_PARENTS,
        'pivots': GALINHA_PIVOTS, 'variants': GALINHA_VARIANTS,
        'scale': GALINHA_SCALE, 'xstretch': GALINHA_XSTRETCH,
        'seeds': _galinha_seeds, 'prepose': _galinha_prepose,
        'colors': lambda verts, normals, weights, norm, pal, _tr:
            _galinha_colors(verts, normals, weights, norm, pal),
        'route': 'Hunyuan3D-2.1 Gen Shape (10.000 tri) -> limpeza '
                 '-> skin harmônica de 9 ossos -> decimação '
                 'cluster, UV contínuo por charts + textura '
                 'pintada embutida (3 tiles de variante)',
    },
}

# Charts de UV dentro de cada tile de variante (u0,v0,u1,v1).
# Corpo/cabeça ganham a maior área; asas têm chart próprio pra
# membrana/penas não esticarem; rabo e pernas dividem o resto.
CHART_RECTS = {
    'main': (0.012, 0.012, 0.488, 0.568),
    'head': (0.512, 0.012, 0.988, 0.278),
    'tail': (0.512, 0.298, 0.748, 0.568),
    'legs': (0.768, 0.298, 0.988, 0.568),
    'wingR': (0.012, 0.588, 0.488, 0.988),
    'wingL': (0.512, 0.588, 0.988, 0.988),
}


def _chart_of_bone(bone):
    if bone.startswith('wingR'):
        return 'wingR'
    if bone.startswith('wingL'):
        return 'wingL'
    if bone == 'head':
        return 'head'
    if bone == 'tail':
        return 'tail'
    if bone.startswith('leg'):
        return 'legs'
    return 'main'


def _uv_coords(name, verts):
    """UV local (0..1) de cada vértice em cada chart.

    Projeções por parte, como o pedestre (build 39): cilindro no
    corpo/cabeça, plano na asa (envergadura × corda no dragão;
    perfil no flanco na galinha), perfil no rabo e cilindro
    local nas pernas. O UV varia continuamente dentro do chart —
    a textura é amostrada ao longo do triângulo, não num ponto
    de paleta por face.
    """
    x, y, z = verts[:, 0], verts[:, 1], verts[:, 2]
    clip = lambda v: np.clip(v, 0.0, 1.0)
    if name == 'galinha':
        main = np.column_stack([
            0.5 + np.arctan2(x, z) / (2 * np.pi),
            1 - clip(y / 0.82)])
        head = np.column_stack([
            0.5 + np.arctan2(x, z) / (2 * np.pi),
            1 - clip((y - 0.36) / 0.46)])
        tail = np.column_stack([
            clip((z + 0.38) / 0.26), 1 - clip(y / 0.24)])
        wing = np.column_stack([
            clip((z + 0.08) / 0.34), 1 - clip((y - 0.14) / 0.32)])
        leg_centers = [(0.08, 0.11), (-0.08, 0.11)]
        leg_h = 0.14
    else:
        # barriga no centro do chart (u=0,5), costura no dorso
        main = np.column_stack([
            0.5 + np.arctan2(x, -(y - 0.36)) / (2 * np.pi),
            1 - clip((z + 0.28) / 1.12)])
        # cabeça em azimute/altura: olho e focinho sem esticar
        head = np.column_stack([
            0.5 + np.arctan2(x, z - 0.52) / (2 * np.pi),
            1 - clip((y - 0.28) / 0.62)])
        tail = np.column_stack([
            clip((z + 0.86) / 0.82), 1 - clip(y / 0.38)])
        # asa na pose bind do AFK (erguida): u = envergadura
        # lateral, v = altura (ponta em cima, membrana embaixo)
        wing = np.column_stack([
            clip((np.abs(x) - 0.12) / 0.88),
            clip((0.92 - y) / 1.02)])
        leg_centers = [(0.16, 0.43), (-0.16, 0.43),
                       (0.20, 0.10), (-0.20, 0.10)]
        leg_h = 0.32
    # pernas: cilindro em torno do centro da perna mais próxima
    dists = np.stack([np.hypot(x - cx, z - cz)
                      for cx, cz in leg_centers], axis=1)
    nearest = np.argmin(dists, axis=1)
    centers = np.array(leg_centers)[nearest]
    legs = np.column_stack([
        0.5 + np.arctan2(x - centers[:, 0], z - centers[:, 1])
        / (2 * np.pi),
        1 - clip(y / leg_h)])
    return {'main': main, 'head': head, 'tail': tail,
            'legs': legs, 'wingR': wing, 'wingL': wing.copy()}


def _face_uvs(name, verts, faces, face_weights, bones):
    """Chart e UV (local ao tile) dos 3 cantos de cada face.

    O chart sai do osso dominante médio da face; cantos são
    duplicados por (vértice, chart) no builder, então nenhum
    triângulo interpola UV atravessando charts. Costura do
    cilindro: o u do canto é desenrolado (±1) pra face que cruza
    a emenda não varrer o chart inteiro.
    """
    uv_by_chart = _uv_coords(name, verts)
    dominant = face_weights.argmax(axis=1)
    face_charts = []
    corner_uv = np.zeros((len(faces), 3, 2))
    for fi, face in enumerate(faces):
        chart = _chart_of_bone(bones[dominant[fi]])
        if name == 'dragao':
            # peito/barriga frontais caem no chart do corpo mesmo
            # com peso dominante de pata/cabeça (senão a barriga
            # clara some no chart das pernas)
            center = verts[face].mean(axis=0)
            if (abs(center[0]) < 0.17 and center[1] < 0.44
                    and center[2] > 0.18):
                chart = 'main'
        face_charts.append(chart)
        local = uv_by_chart[chart][face].copy()
        if chart in ('main', 'head', 'legs'):
            local[:, 0] += np.round(local[0, 0] - local[:, 0])
        u0, v0, u1, v1 = CHART_RECTS[chart]
        corner_uv[fi, :, 0] = u0 + local[:, 0] * (u1 - u0)
        corner_uv[fi, :, 1] = v0 + local[:, 1] * (v1 - v0)
    return face_charts, corner_uv


def _bake_texture(name, verts, faces, face_charts,
                  corner_uv, color_fields, tile):
    """Assa o campo de cor suave na textura embutida.

    Cada triângulo é rasterizado no espaço UV com interpolação
    baricêntrica da cor dos vértices (média onde projeções se
    sobrepõem), um tile por variante lado a lado. Depois dilata
    as bordas dos charts (padding) pra mip não puxar cor do
    chart vizinho. Devolve PNG (tile*3 × tile).
    """
    width, height = tile * len(color_fields), tile
    accum = np.zeros((height, width, 3))
    count = np.zeros((height, width))
    best = np.full((height, width), -1e9)
    # Prioridade por face: onde a projeção do chart sobrepõe
    # superfícies (frente/costas do cilindro, cima/baixo da asa),
    # a superfície externa/de cima manda — sem isso o olho diluía
    # na média com a bochecha de trás do chart.
    centers = verts[faces].mean(axis=1)
    a, b, c = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    face_n = np.cross(b - a, c - a)
    face_n /= np.maximum(np.linalg.norm(face_n, axis=1,
                                        keepdims=True), 1e-9)
    priority = np.zeros(len(faces))
    for fi, chart in enumerate(face_charts):
        if chart == 'head':
            center = (np.array([0, 0.58, 0.05])
                      if name == 'galinha'
                      else np.array([0, 0.58, 0.55]))
            priority[fi] = np.linalg.norm(centers[fi] - center)
        elif chart == 'main':
            if name == 'galinha':
                priority[fi] = np.hypot(centers[fi, 0],
                                        centers[fi, 2])
            else:
                priority[fi] = np.hypot(centers[fi, 0],
                                        centers[fi, 1] - 0.36)
        elif chart in ('wingR', 'wingL'):
            priority[fi] = (abs(face_n[fi, 1]) if name == 'dragao'
                            else abs(face_n[fi, 0]))
        else:
            priority[fi] = abs(face_n[fi, 0])
    for variant, colors in enumerate(color_fields):
        px = corner_uv.copy()
        px[:, :, 0] = (variant + px[:, :, 0]) * tile
        px[:, :, 1] = px[:, :, 1] * tile
        for fi, face in enumerate(faces):
            tri = px[fi]
            x_lo = max(variant * tile, int(np.floor(tri[:, 0].min())))
            x_hi = min((variant + 1) * tile - 1,
                       int(np.ceil(tri[:, 0].max())))
            y_lo = max(0, int(np.floor(tri[:, 1].min())))
            y_hi = min(height - 1, int(np.ceil(tri[:, 1].max())))
            if x_hi < x_lo or y_hi < y_lo:
                continue
            gx, gy = np.meshgrid(
                np.arange(x_lo, x_hi + 1) + 0.5,
                np.arange(y_lo, y_hi + 1) + 0.5)
            (ax, ay), (bx, by), (cx, cy) = tri
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-9:
                continue
            wa = ((by - cy) * (gx - cx)
                  + (cx - bx) * (gy - cy)) / den
            wb = ((cy - ay) * (gx - cx)
                  + (ax - cx) * (gy - cy)) / den
            wc = 1 - wa - wb
            inside = (wa >= -0.02) & (wb >= -0.02) & (wc >= -0.02)
            if not inside.any():
                continue
            cols = (wa[:, :, None] * colors[face[0]]
                    + wb[:, :, None] * colors[face[1]]
                    + wc[:, :, None] * colors[face[2]])
            region = (slice(y_lo, y_hi + 1), slice(x_lo, x_hi + 1))
            prio = priority[fi]
            reset = inside & (prio > best[region] + 0.03)
            keep = inside & (prio >= best[region] - 0.03)
            accum[region] = np.where(reset[:, :, None], 0,
                                     accum[region])
            count[region] = np.where(reset, 0, count[region])
            accum[region] += np.where(keep[:, :, None], cols, 0)
            count[region] += keep
            best[region] = np.where(inside,
                                    np.maximum(best[region], prio),
                                    best[region])
    filled = count > 0
    img = np.zeros((height, width, 3))
    img[filled] = accum[filled] / count[filled][:, None]
    # padding: dilata a cor assada pros texels vazios (bordas de
    # chart e fundo do tile), média dos vizinhos já preenchidos.
    for _ in range(tile // 8):
        if filled.all():
            break
        total = np.zeros_like(img)
        near = np.zeros((height, width))
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            shifted_img = np.roll(img, (dy, dx), axis=(0, 1))
            shifted_fill = np.roll(filled, (dy, dx), axis=(0, 1))
            if dy == 1:
                shifted_fill[0, :] = False
            elif dy == -1:
                shifted_fill[-1, :] = False
            if dx == 1:
                shifted_fill[:, 0] = False
            elif dx == -1:
                shifted_fill[:, -1] = False
            total += np.where(shifted_fill[:, :, None],
                              shifted_img, 0)
            near += shifted_fill
        grow = (~filled) & (near > 0)
        img[grow] = total[grow] / near[grow][:, None]
        filled |= grow
    image = Image.fromarray(
        np.clip(img, 0, 255).astype(np.uint8), 'RGB')
    image = image.filter(ImageFilter.GaussianBlur(radius=0.35))
    buf = io.BytesIO()
    image.save(buf, 'PNG', optimize=True)
    return buf.getvalue()


def build_creature(name, lod=False):
    cfg = SPECIES[name]
    bones = cfg['bones']
    pos, tris = load_original(name)
    before = len(tris)
    pos, tris = cleanup(pos, tris)
    weights = harmonic_weights(pos, tris, cfg['seeds'](pos),
                               len(bones))
    if cfg.get('clean_weights'):
        weights = cfg['clean_weights'](pos, weights)
    posed = cfg['prepose'](pos, weights)
    scale = cfg['scale']
    stretch = np.array([scale * cfg['xstretch'], scale, scale])
    y_min = posed[:, 1].min()
    x_center = (posed[:, 0].min() + posed[:, 0].max()) / 2

    def transform(points):
        out = np.asarray(points, dtype=float) * stretch
        out = out.copy()
        out[:, 0] -= x_center * stretch[0]
        out[:, 1] -= y_min * scale
        return out

    def inverse(points):
        out = points.copy()
        out[:, 0] = out[:, 0] / stretch[0] + x_center
        out[:, 1] = out[:, 1] / scale + y_min
        out[:, 2] = out[:, 2] / scale
        return out

    final = transform(posed)
    target = LOD_TARGET if lod else TARGET
    verts, faces, attrs, _inv, _src = decimate_to(
        final, tris, target, {'weights': weights},
        partition=weights.argmax(axis=1))
    dec_weights = attrs['weights']
    dec_weights = np.clip(dec_weights, 0, None)
    dec_weights /= np.maximum(
        dec_weights.sum(axis=1, keepdims=True), 1e-9)
    normals = smooth_normals(verts, faces)
    norm_verts = inverse(verts)
    face_weights = dec_weights[faces].mean(axis=1)
    face_charts, corner_uv = _face_uvs(
        name, verts, faces, face_weights, bones)
    color_fields = [
        cfg['colors'](verts, normals, dec_weights, norm_verts,
                      pal, transform)
        for pal in cfg['variants']]
    tile = 256 if lod else 512
    texture_png = _bake_texture(name, verts, faces, face_charts,
                                corner_uv, color_fields, tile)

    # AO assado: altura + face virada pra baixo mais escura
    height = max(verts[:, 1].max(), 1e-6)
    ao = np.clip(0.74 + 0.26 * verts[:, 1] / height, 0.70, 1.0)
    ao = ao * (0.88 + 0.12 * np.maximum(0, normals[:, 1]))
    joints, skin_weights = top4_weights(dec_weights)

    # cantos deduplicados por (vértice, chart, UV): a costura de
    # chart/cilindro duplica o canto, o resto compartilha.
    corner_map = {}
    pos_out, nor_out, uv_out, ao_out = [], [], [], []
    joint_out, weight_out, index = [], [], []
    for face_i, face in enumerate(faces):
        for corner, vi in enumerate(face):
            local_uv = corner_uv[face_i, corner]
            key = (int(vi), face_charts[face_i],
                   round(float(local_uv[0]), 4),
                   round(float(local_uv[1]), 4))
            ci = corner_map.get(key)
            if ci is None:
                ci = len(pos_out)
                corner_map[key] = ci
                pos_out.append(tuple(verts[vi]))
                nor_out.append(tuple(normals[vi]))
                # UV nasce no tile 0; variante desloca +1/3 em U.
                # Costura cilíndrica desenrolada pode passar de 1:
                # clampa na borda do tile (padding assado) pra não
                # amostrar a cor da variante vizinha.
                uv_out.append((float(np.clip(local_uv[0], 0, 1)) / 3,
                               float(np.clip(local_uv[1], 0, 1))))
                ao_out.append(float(ao[vi]))
                joint_out.append(tuple(int(j) for j in joints[vi]))
                weight_out.append(
                    tuple(float(w) for w in skin_weights[vi]))
            index.append(ci)

    writer = GlbWriter(
        texture_png,
        generator=f'voo-livre assets-pipeline (build {BUILD})',
        min_filter=9987,  # textura contínua: mipmaps ligados
        material_name='textura-pintada',
        texture_name=f'textura-continua-{tile * 3}x{tile}')
    mesh_idx, tris_out = writer.add_mesh(
        name, pos_out, nor_out, uv_out, ao_out, index,
        joints=joint_out, weights=weight_out, quantized=False)
    pivots = cfg['pivots']
    parents = cfg['parents']
    bone_nodes = []
    for i, bone in enumerate(bones):
        if parents[i] < 0:
            local = list(pivots[i])
        else:
            local = [pivots[i][j] - pivots[parents[i]][j]
                     for j in range(3)]
        bone_nodes.append(writer.add_node(bone, translation=local))
    for i in range(len(bones)):
        if parents[i] >= 0:
            writer.nodes[bone_nodes[parents[i]]].setdefault(
                'children', []).append(bone_nodes[i])
    ibm = []
    for pivot in pivots:
        ibm += [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0,
                -pivot[0], -pivot[1], -pivot[2], 1]
    ibm_view = writer.add_view(struct.pack('<%df' % len(ibm), *ibm))
    ibm_acc = writer.add_accessor(ibm_view, 5126, len(bones), 'MAT4')
    writer.skins.append({'name': name + '-skin', 'joints': bone_nodes,
                         'inverseBindMatrices': ibm_acc,
                         'skeleton': bone_nodes[0]})
    mesh_node = writer.add_node(name, mesh=mesh_idx, skin=0,
                                children=[bone_nodes[0]])
    budget = LOD_BUDGET if lod else BUDGET
    writer.extras = {
        'build': BUILD, 'tris': tris_out, 'drawCalls': 1,
        'atlas': f'{tile * 3}x{tile} textura pintada contínua '
                 f'(3 tiles {tile}x{tile} de variante)',
        'uv': 'charts contínuos por parte do corpo '
              '(main/head/tail/legs/wingR/wingL)',
        'ao': 'COLOR_0 assado por vértice',
        'bones': bones, 'variantBandRows': 0,
        'variantGrid': [3, 1], 'budget': budget, 'lod': lod,
        'route': cfg['route']}
    info = {'tris': tris_out, 'verts': len(pos_out), 'drawCalls': 1,
            'variantBandRows': 0, 'variantGrid': [3, 1],
            'budget': budget, 'before': before}
    return writer, mesh_node, info


# ------------------------------------------------------------------
# Dragão pelo rig AFK (build 55): decima e texturiza preservando
# os 99 ossos, os pesos e os clips do afk.ai tipo `dragon`.
# ------------------------------------------------------------------
DRAGAO_CLIPS = ['Idle', 'Walk', 'Fly Flap', 'Fly Glide',
                'Take Off', 'Land']


def _afk_group(joint_name):
    """99 ossos AFK -> 13 grupos (cor/chart/partição).
    No AFK, `_l` é o lado +x (nossa direita) e `_r` o -x."""
    n = joint_name
    side = 'R' if n.endswith('_l') else 'L'
    if n.startswith(('head', 'mouth', 'horn')):
        return DRAGAO_GROUPS.index('head')
    if n.startswith('tail'):
        return DRAGAO_GROUPS.index('tail')
    if n.startswith(('front_leg', 'front_ankle', 'front_foot',
                     'front_toes', 'collar_anchor')):
        return DRAGAO_GROUPS.index('legF' + side)
    if n.startswith(('back_leg', 'back_ankle', 'back_foot',
                     'back_toes', 'hips_anchor')):
        return DRAGAO_GROUPS.index('legB' + side)
    if n.startswith('shoulder') or n.startswith(
            ('wing_1', 'wing_2', 'wing_feather_1', 'wing_feather_2')):
        return DRAGAO_GROUPS.index('wing' + side + 'Inner')
    if n.startswith(('wing_3', 'wing_feather_3')):
        return DRAGAO_GROUPS.index('wing' + side + 'Outer')
    if n.startswith(('wing_4', 'wing_5', 'wing_tip',
                     'wing_feather_4', 'wing_feather_5')):
        return DRAGAO_GROUPS.index('wing' + side + 'Finger')
    return DRAGAO_GROUPS.index('body')


def _load_afk_dragon():
    """GLB rigado versionado em referencias/afk/ (gzip+base64)."""
    raw = gzip.decompress(base64.b64decode(
        (REF / 'afk' / 'dragao-afk.glb.gz.b64').read_text()))
    json_len = struct.unpack('<I', raw[12:16])[0]
    gltf = json.loads(raw[20:20 + json_len])
    bin_start = 20 + json_len + 8

    def accessor(idx):
        acc = gltf['accessors'][idx]
        view = gltf['bufferViews'][acc['bufferView']]
        comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4,
                 'MAT4': 16}[acc['type']]
        dtype = {5126: '<f4', 5125: '<u4', 5123: '<u2',
                 5121: '<u1'}[acc['componentType']]
        start = bin_start + view.get('byteOffset', 0) \
            + acc.get('byteOffset', 0)
        return np.frombuffer(raw, dtype=dtype,
                             count=acc['count'] * comps,
                             offset=start).reshape(acc['count'],
                                                   comps)

    prim = gltf['meshes'][0]['primitives'][0]
    pos = accessor(prim['attributes']['POSITION']).astype(float)
    tris = accessor(prim['indices']).ravel().reshape(-1, 3).astype(int)
    joints = accessor(prim['attributes']['JOINTS_0']).astype(int)
    weights4 = accessor(prim['attributes']['WEIGHTS_0']).astype(float)
    skin = gltf['skins'][0]
    joint_nodes = skin['joints']
    joint_names = [gltf['nodes'][j]['name'] for j in joint_nodes]
    full = np.zeros((len(pos), len(joint_nodes)))
    for c in range(4):
        np.add.at(full, (np.arange(len(pos)), joints[:, c]),
                  weights4[:, c])
    ibm = accessor(skin['inverseBindMatrices']).reshape(
        -1, 4, 4).transpose(0, 2, 1)
    return gltf, accessor, pos, tris, full, joint_nodes, \
        joint_names, ibm


def _quat_matrix(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w),
         2 * (x * z + y * w), 0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
         2 * (y * z - x * w), 0],
        [2 * (x * z - y * w), 2 * (y * z + x * w),
         1 - 2 * (x * x + y * y), 0],
        [0, 0, 0, 1.0]])


def build_dragao_afk(lod=False):
    gltf, accessor, pos, tris, full, joint_nodes, joint_names, \
        ibm = _load_afk_dragon()
    before = len(tris)
    scale = DRAGAO_SCALE
    y_min = pos[:, 1].min()
    x_center = (pos[:, 0].min() + pos[:, 0].max()) / 2

    def transform(points):
        out = np.asarray(points, dtype=float) * scale
        out = out.copy()
        out[:, 0] -= x_center * scale
        out[:, 1] -= y_min * scale
        return out

    def inverse(points):
        out = points.copy()
        out[:, 0] = out[:, 0] / scale + x_center
        out[:, 1] = out[:, 1] / scale + y_min
        out[:, 2] = out[:, 2] / scale
        return out

    group_of = np.array([_afk_group(n) for n in joint_names])
    group_weights = np.zeros((len(pos), len(DRAGAO_GROUPS)))
    for gi in range(len(DRAGAO_GROUPS)):
        cols = group_of == gi
        if cols.any():
            group_weights[:, gi] = full[:, cols].sum(axis=1)

    # polilinha do braço (pose bind) pra cor da membrana
    parent = {}
    for i, node in enumerate(gltf['nodes']):
        for child in node.get('children', []):
            parent[child] = i
    world = {}

    def node_world(i):
        if i in world:
            return world[i]
        node = gltf['nodes'][i]
        m = _quat_matrix(node.get('rotation', [0, 0, 0, 1]))
        m[:3, :3] *= np.array(node.get('scale', [1, 1, 1]))
        m[:3, 3] = node.get('translation', [0, 0, 0])
        if i in parent:
            m = node_world(parent[i]) @ m
        world[i] = m
        return m

    joint_pos = {name: node_world(joint_nodes[i])[:3, 3]
                 for i, name in enumerate(joint_names)}
    arm_polylines = {}
    for side, suffix in [(1, '_l'), (-1, '_r')]:
        pts = [joint_pos[f'shoulder{suffix}']]
        pts += [joint_pos[f'wing_{k}{suffix}'] for k in range(1, 6)]
        pts.append(joint_pos[f'wing_tip{suffix}'])
        arm_polylines[side] = transform(np.array(pts))

    final = transform(pos)
    target = LOD_TARGET if lod else TARGET
    verts, faces, attrs, _inv, _src = decimate_to(
        final, tris, target,
        {'weights': full, 'groups': group_weights},
        partition=group_weights.argmax(axis=1))
    dec_full = np.clip(attrs['weights'], 0, None)
    dec_full /= np.maximum(dec_full.sum(axis=1, keepdims=True), 1e-9)
    dec_groups = np.clip(attrs['groups'], 0, None)
    dec_groups /= np.maximum(dec_groups.sum(axis=1, keepdims=True),
                              1e-9)
    normals = smooth_normals(verts, faces)
    norm_verts = inverse(verts)
    face_groups = dec_groups[faces].mean(axis=1)
    face_charts, corner_uv = _face_uvs(
        'dragao', verts, faces, face_groups, DRAGAO_GROUPS)
    color_fields = [
        _dragao_colors(verts, normals, dec_groups, norm_verts, pal,
                       arm_polylines)
        for pal in DRAGAO_VARIANTS]
    tile = 256 if lod else 512
    texture_png = _bake_texture('dragao', verts, faces, face_charts,
                                corner_uv, color_fields, tile)
    height = max(verts[:, 1].max(), 1e-6)
    ao = np.clip(0.74 + 0.26 * verts[:, 1] / height, 0.70, 1.0)
    ao = ao * (0.88 + 0.12 * np.maximum(0, normals[:, 1]))
    joints, skin_weights = top4_weights(dec_full)

    corner_map = {}
    pos_out, nor_out, uv_out, ao_out = [], [], [], []
    joint_out, weight_out, index = [], [], []
    for face_i, face in enumerate(faces):
        for corner, vi in enumerate(face):
            local_uv = corner_uv[face_i, corner]
            key = (int(vi), face_charts[face_i],
                   round(float(local_uv[0]), 4),
                   round(float(local_uv[1]), 4))
            ci = corner_map.get(key)
            if ci is None:
                ci = len(pos_out)
                corner_map[key] = ci
                pos_out.append(tuple(verts[vi]))
                nor_out.append(tuple(normals[vi]))
                uv_out.append(
                    (float(np.clip(local_uv[0], 0, 1)) / 3,
                     float(np.clip(local_uv[1], 0, 1))))
                ao_out.append(float(ao[vi]))
                joint_out.append(tuple(int(j) for j in joints[vi]))
                weight_out.append(
                    tuple(float(w) for w in skin_weights[vi]))
            index.append(ci)

    writer = GlbWriter(
        texture_png,
        generator=f'voo-livre assets-pipeline (build {BUILD})',
        min_filter=9987,
        material_name='textura-pintada',
        texture_name=f'textura-continua-{tile * 3}x{tile}')
    mesh_idx, tris_out = writer.add_mesh(
        'dragao', pos_out, nor_out, uv_out, ao_out, index,
        joints=joint_out, weights=weight_out, quantized=False)

    # Hierarquia AFK só escalada (traduções locais × escala,
    # rotações intactas — é o rig que fecha a asa no idle); o
    # offset norm->final (pés no chão) vai no nó raiz, acima do
    # esqueleto, pra conjugação da IBM fechar exata.
    node_of_joint = {node: i for i, node in enumerate(joint_nodes)}
    bone_nodes = []
    for i, node_id in enumerate(joint_nodes):
        node = gltf['nodes'][node_id]
        local = np.array(node.get('translation', [0, 0, 0]),
                         dtype=float) * scale
        bone_nodes.append(writer.add_node(
            joint_names[i], translation=list(local),
            rotation=node.get('rotation'),
            scale=node.get('scale')))
    for i, node_id in enumerate(joint_nodes):
        children = [bone_nodes[node_of_joint[c]]
                    for c in gltf['nodes'][node_id].get('children', [])
                    if c in node_of_joint]
        if children:
            writer.nodes[bone_nodes[i]]['children'] = children
    # IBM' = S·IBM·S⁻¹·T(-offset): com o offset no nó raiz,
    # mundo_final·IBM'·v_final = offset + escala·(pose norm)
    # +0,065: os clips AFK afundam a sola até ~7 cm abaixo do
    # bind; grounding medido nos clips de chão (Idle/Walk)
    offset = np.array([-x_center * scale,
                       -y_min * scale + 0.065, 0.0])
    scale_m = np.diag([scale, scale, scale, 1.0])
    unoffset = np.eye(4)
    unoffset[:3, 3] = -offset
    ibm_final = scale_m @ ibm @ np.linalg.inv(scale_m) @ unoffset
    ibm_flat = ibm_final.transpose(0, 2, 1).ravel()
    ibm_view = writer.add_view(
        struct.pack('<%df' % len(ibm_flat), *ibm_flat))
    ibm_acc = writer.add_accessor(ibm_view, 5126, len(joint_nodes),
                                  'MAT4')
    writer.skins.append({'name': 'dragao-skin',
                         'joints': bone_nodes,
                         'inverseBindMatrices': ibm_acc,
                         'skeleton': bone_nodes[0]})
    mesh_node = writer.add_node('dragao', mesh=mesh_idx, skin=0,
                                translation=list(offset),
                                children=[bone_nodes[0]])

    # clips AFK: rotações quantizadas int16, tradução da raiz no
    # espaço final, demais traduções escaladas.
    for clip_name in DRAGAO_CLIPS:
        anim = next(a for a in gltf['animations']
                    if a['name'] == clip_name)
        samplers, channels = [], []
        time_cache = {}
        for channel in anim['channels']:
            sampler = anim['samplers'][channel['sampler']]
            times = accessor(sampler['input']).ravel().astype(float)
            values = accessor(sampler['output']).astype(float)
            path = channel['target']['path']
            node_id = channel['target']['node']
            if node_id not in node_of_joint:
                continue
            t_key = times.tobytes()
            if t_key not in time_cache:
                t_view = writer.add_view(
                    struct.pack('<%df' % len(times), *times))
                time_cache[t_key] = writer.add_accessor(
                    t_view, 5126, len(times), 'SCALAR',
                    minmax=([float(times.min())],
                            [float(times.max())]))
            if path == 'rotation':
                joint_name = joint_names[node_of_joint[node_id]]
                # Correções medidas nos clips AFK: o rabo arrasta
                # ~20 cm abaixo do chão nos clips de chão (+22°
                # local levanta a cadeia) e a asa do Idle/Walk
                # fica meio aberta (ombro Z24 + wing_1 Y18 fecha
                # junto ao corpo, span 1,62 -> 1,20 m no Idle).
                clip_offsets = {}
                if clip_name in ('Idle', 'Walk', 'Take Off', 'Land'):
                    clip_offsets['tail_1'] = ((1, 0, 0), 22)
                if clip_name in ('Idle', 'Walk'):
                    clip_offsets.update({
                        'shoulder_l': ((0, 0, 1), 24),
                        'shoulder_r': ((0, 0, 1), -24),
                        'wing_1_l': ((0, 1, 0), -18),
                        'wing_1_r': ((0, 1, 0), 18)})
                if joint_name in clip_offsets:
                    axis, degrees = clip_offsets[joint_name]
                    half = math.radians(degrees) / 2
                    dq = np.array([axis[0] * math.sin(half),
                                   axis[1] * math.sin(half),
                                   axis[2] * math.sin(half),
                                   math.cos(half)])
                    x, y, z, w = (values[:, i] for i in range(4))
                    values = np.column_stack([
                        w * dq[0] + x * dq[3] + y * dq[2] - z * dq[1],
                        w * dq[1] - x * dq[2] + y * dq[3] + z * dq[0],
                        w * dq[2] + x * dq[1] - y * dq[0] + z * dq[3],
                        w * dq[3] - x * dq[0] - y * dq[1] - z * dq[2]])
                    values /= np.maximum(
                        np.linalg.norm(values, axis=1,
                                       keepdims=True), 1e-9)
                q = np.clip(np.round(values * 32767), -32767, 32767)
                data = q.astype('<i2').tobytes()
                v_view = writer.add_view(data)
                v_acc = writer.add_accessor(
                    v_view, 5122, len(values), 'VEC4',
                    normalized=True)
            else:
                values = values * scale
                data = values.astype('<f4').tobytes()
                v_view = writer.add_view(data)
                v_acc = writer.add_accessor(
                    v_view, 5126, len(values), 'VEC3')
            samplers.append({'input': time_cache[t_key],
                             'output': v_acc,
                             'interpolation': 'LINEAR'})
            channels.append({
                'sampler': len(samplers) - 1,
                'target': {'node': bone_nodes[node_of_joint[node_id]],
                           'path': path}})
        writer.animations.append({'name': clip_name,
                                  'samplers': samplers,
                                  'channels': channels})

    budget = LOD_BUDGET if lod else BUDGET
    writer.extras = {
        'build': BUILD, 'tris': tris_out, 'drawCalls': 1,
        'atlas': f'{tile * 3}x{tile} textura pintada contínua '
                 f'(3 tiles {tile}x{tile} de variante)',
        'uv': 'charts contínuos por parte do corpo '
              '(main/head/tail/legs/wingR/wingL)',
        'ao': 'COLOR_0 assado por vértice',
        'bones': joint_names, 'clips': DRAGAO_CLIPS,
        'variantBandRows': 0, 'variantGrid': [3, 1],
        'budget': budget, 'lod': lod,
        'route': 'Hunyuan3D-2.1 Gen Shape (10.000 tri) -> rig '
                 'afk.ai tipo dragon (99 ossos, clips Idle/Walk/'
                 'Fly Flap/Fly Glide/Take Off/Land) -> decimação '
                 'cluster preservando pesos, UV contínuo por '
                 'charts + textura pintada embutida (3 tiles)'}
    info = {'tris': tris_out, 'verts': len(pos_out), 'drawCalls': 1,
            'variantBandRows': 0, 'variantGrid': [3, 1],
            'budget': budget, 'before': before}
    return writer, mesh_node, info


BUILDERS = {
    'galinha': lambda lod=False: build_creature('galinha', lod),
    'dragao': lambda lod=False: build_dragao_afk(lod),
}


def main():
    ASSETS.mkdir(exist_ok=True)
    metrics = {}
    for name, builder in BUILDERS.items():
        for lod in (False, True):
            asset = name + ('-lod' if lod else '')
            writer, node, info = builder(lod=lod)
            path = ASSETS / f'{asset}.glb'
            info['bytes'] = writer.write(path, [node])
            info['uniqueTris'] = info['tris']
            info['uniquePrimitives'] = 1
            info['beforeTris'] = info.pop('before')
            info['beforeChars'] = 0
            metrics[asset] = info
            # cópia versionada (binário fora do Git, como os outros)
            raw = path.read_bytes()
            encoded = base64.b64encode(
                gzip.compress(raw, mtime=0)).decode()
            (REF / f'{asset}.glb.gz.b64').write_text(encoded)
            print(asset, info)
    print(json.dumps(metrics, indent=1))


if __name__ == '__main__':
    main()
