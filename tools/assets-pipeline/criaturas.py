#!/usr/bin/env python3
"""Criaturas novas (build 54): galinha rechonchuda de asinhas
curtas e dragãozinho quadrúpede de asas bem largas, refeitos pelo
Hunyuan3D-2.1 (Gen Shape, 10.000 tri, sem textura) a partir das
referências 3/4 da build 53 — mesma rota das aves, substituindo
os procedurais da build 52.

Pipeline (o mesmo das aves, organic.py): limpeza da malha crua
(solda de vértices, degenerados, cascas soltas, espinhos),
skin própria por pesos harmônicos a partir de sementes
geométricas (galinha 9 ossos como as aves; dragão 11, quatro
patas), pose de repouso canônica (asinha dobrada no flanco;
asa do dragão aberta na horizontal, como o repouso das aves —
a geração entrega a galinha de asinhas abertas e o dragão de
asas erguidas), decimação por cluster com partição por osso
dominante até ~2.800 tri (LOD ~1.100), pintura por classe
geométrica em atlas-paleta 256² de cores chapadas com 3
variantes, AO assado em COLOR_0, 1 material, GLB fonte única
debug+jogo. Animação por código em src/birds/creatureModel.ts,
como as aves. Entram só no menu de debug pra aprovação visual —
não são jogáveis ainda (espécies/menu intactos).

Originais do Hunyuan versionados em
referencias/{galinha,dragao}-hunyuan.glb.b64 (+ MANIFESTO.json);
é deles que este script regenera, sem depender de cota/login.

Uso: python3 tools/assets-pipeline/criaturas.py
Escreve assets/{galinha,dragao}{,-lod}.glb, as cópias versionadas
referencias/*.glb.gz.b64 e imprime as métricas (assetMetrics.ts
é atualizado pelo build_assets.py, que importa BUILDERS).
"""
import base64
import gzip
import json
import math
import struct
from pathlib import Path

import numpy as np

from glblib import Atlas, GlbWriter
from organic import decimate_to, smooth_normals, top4_weights

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REF = ROOT / 'referencias'
BUDGET = 2850        # mesmo orçamento das aves (~2,8k tri)
LOD_BUDGET = 1200
TARGET = 2800        # alvo da decimação (tolerância de 3% do organic)
LOD_TARGET = 1100
BUILD = 54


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
# variantes: branca / caramelo / cinza-azulada (corpo, asa/rabo, barriga)
GALINHA_VARIANTS = [
    [0xf6f1e7, 0xd99a55, 0x9fb0c0],
    [0xdcc7a4, 0xa96f36, 0x71869c],
    [0xfffaf0, 0xf3d9ae, 0xdbe4ec],
]
GALINHA_FIXED = [('crista', 0xd64550), ('bico', 0xf2a03d),
                 ('anel', 0xf27a1a), ('olho', 0x1c1a17),
                 ('bochecha', 0xf2a7a0)]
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


def _galinha_paint(centers, normals, dominant, norm):
    """Classe de cor por face. `norm` = centroide de volta ao
    espaço normalizado do Hunyuan (regras nos marcos medidos)."""
    x, y, z = norm[:, 0], norm[:, 1], norm[:, 2]
    cls = np.array(['body'] * len(centers), dtype=object)
    cls[np.isin(dominant, [2, 3, 4, 5, 6])] = 'wing'
    cls[(dominant == 0) & (normals[:, 2] > 0.30) & (z > 0.30)
        & (y < 0.28) & (np.abs(x) < 0.45)] = 'belly'
    cls[(dominant == 1) & (normals[:, 2] > 0.45) & (z > 0.45)
        & (y < 0.22) & (np.abs(x) < 0.40)] = 'belly'
    cls[np.isin(dominant, [7, 8])] = 'bico'          # pernas/pés
    cls[(dominant == 1) & (y > 0.74)
        & (np.abs(x) < 0.13)] = 'crista'             # crista
    cls[(dominant == 1) & (z > 0.74) & (y > 0.10) & (y < 0.38)
        & (np.abs(x) < 0.10)] = 'crista'             # barbela
    cls[(dominant == 1) & (z > 0.74) & (y >= 0.38) & (y < 0.62)
        & (np.abs(x) < 0.20)] = 'bico'               # bico
    for side in (1, -1):
        cheek = np.linalg.norm(
            norm - np.array([side * 0.33, 0.32, 0.55]), axis=1)
        cls[(dominant == 1) & (cheek < 0.11)] = 'bochecha'
        eye = np.linalg.norm(
            norm - np.array([side * 0.27, 0.50, 0.58]), axis=1)
        cls[eye < 0.14] = 'anel'
        cls[eye < 0.09] = 'olho'
    return cls


# ------------------------------------------------------------------
# Dragãozinho quadrúpede, asas bem largas (11 ossos)
# Marcos medidos (normalizado): ponta da asa (±0,90, 0,63, 0,60),
# ombro (±0,27, -0,10, 0,54), focinho z~0,99, olhos
# (±0,155, 0,16, 0,83), chifres y~0,36, patas dianteiras z~0,52,
# traseiras z~0,12, rabo z~-0,99, pés y~-0,65.
# ------------------------------------------------------------------
DRAGAO_BONES = ['body', 'head', 'wingRInner', 'wingROuter',
                'wingLInner', 'wingLOuter', 'tail',
                'legFR', 'legFL', 'legBR', 'legBL']
DRAGAO_PARENTS = [-1, 0, 0, 2, 0, 4, 0, 0, 0, 0, 0]
DRAGAO_PIVOTS = [(0, 0.28, 0.24), (0, 0.54, 0.51),
                 (0.22, 0.45, 0.44), (0.62, 0.58, 0.47),
                 (-0.22, 0.45, 0.44), (-0.62, 0.58, 0.47),
                 (0, 0.22, -0.12),
                 (0.16, 0.27, 0.43), (-0.16, 0.27, 0.43),
                 (0.20, 0.30, 0.10), (-0.20, 0.30, 0.10)]
# variantes: verde / azul / coral (corpo, barriga, membrana)
DRAGAO_VARIANTS = [
    [0x4da862, 0x5486cf, 0xdd6353],
    [0xf3e5b8, 0xd8e9f7, 0xf7ddc0],
    [0x35a852, 0x7fb2e5, 0xf0937f],
]
DRAGAO_FIXED = [('chifre', 0xf6ead2), ('anel', 0xf27a1a),
                ('olho', 0x1c1a17), ('lingua', 0xe87a8a)]
DRAGAO_SCALE = 0.82       # envergadura final ~2,05 m


def _dragao_seeds(pos):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    label = -np.ones(len(pos), dtype=int)

    def seed(i, mask):
        label[mask & (label < 0)] = i

    # prioridade: asa > patas > rabo > corpo > cabeça
    seed(3, (x > 0.66) & (y > -0.25) & (z > 0.35) & (z < 0.80))
    seed(5, (x < -0.66) & (y > -0.25) & (z > 0.35) & (z < 0.80))
    seed(2, (x > 0.30) & (x < 0.56) & (y > -0.28) & (y < 0.34)
         & (z > 0.38) & (z < 0.78))
    seed(4, (x < -0.30) & (x > -0.56) & (y > -0.28) & (y < 0.34)
         & (z > 0.38) & (z < 0.78))
    seed(7, (x > 0.08) & (x < 0.34) & (y < -0.44)
         & (z > 0.36) & (z < 0.75))
    seed(8, (x < -0.08) & (x > -0.34) & (y < -0.44)
         & (z > 0.36) & (z < 0.75))
    seed(9, (x > 0.10) & (x < 0.38) & (y < -0.38)
         & (z > -0.04) & (z < 0.32))
    seed(10, (x < -0.10) & (x > -0.38) & (y < -0.38)
         & (z > -0.04) & (z < 0.32))
    seed(6, (z < -0.28) & (y > -0.65) & (y < -0.12)
         & (np.abs(x) < 0.18))
    seed(0, (np.abs(x) < 0.28) & (y > -0.58) & (y < 0.08)
         & (z > -0.05) & (z < 0.70))
    seed(1, (z > 0.70) & (y > -0.14) & (np.abs(x) < 0.32))
    seed(1, (z > 0.60) & (y > 0.04) & (np.abs(x) < 0.30))
    seed(1, (y > 0.28) & (z > 0.42) & (np.abs(x) < 0.34))
    return label


def _dragao_prepose(pos, weights):
    """Asas erguidas da geração -> abertas na horizontal
    (repouso das aves; idle/andar dobram por animação)."""
    pos = pos.copy()
    for side, inner, outer in [(1, 2, 3), (-1, 4, 5)]:
        factor = _smoothstep(weights[:, inner] + weights[:, outer],
                             0.12, 0.85)
        shoulder = (side * 0.27, -0.10, 0.54)
        pos = _rot_about(pos, shoulder, (0, 0, 1),
                         math.radians(-side * 56), factor)
        outer_factor = _smoothstep(weights[:, outer], 0.15, 0.85)
        wrist = (side * 0.78, 0.16, 0.58)
        pos = _rot_about(pos, wrist, (0, 0, 1),
                         math.radians(side * 10), outer_factor)
    return pos


def _dragao_arm_points(side, transform):
    """Polilinha do braço da asa no espaço final (pra separar
    membrana de braço na pintura): ombro -> pulso -> ponta,
    transformada pela mesma pré-pose + escala."""
    shoulder = np.array([side * 0.27, -0.10, 0.54])
    wrist = np.array([side * 0.62, 0.38, 0.58])
    tip = np.array([side * 0.90, 0.63, 0.60])
    pts = np.array([shoulder, wrist, tip])
    pts = _rot_about(pts, shoulder, (0, 0, 1),
                     math.radians(-side * 56), np.ones(3))
    pts[1:] = _rot_about(pts[1:], (side * 0.78, 0.16, 0.58),
                         (0, 0, 1), math.radians(side * 10),
                         np.ones(2))
    return transform(pts)


def _dragao_paint(centers, normals, dominant, norm, arm_points):
    x, y, z = norm[:, 0], norm[:, 1], norm[:, 2]
    cls = np.array(['body'] * len(centers), dtype=object)
    # barriga/garganta claras
    cls[np.isin(dominant, [0, 1]) & (np.abs(x) < 0.24) & (y < 0.04)
        & (z > 0.10)
        & ((normals[:, 2] > 0.28) | (normals[:, 1] < -0.35))] = 'belly'
    # membrana: asa longe do braço; orelhas e ponta de seta
    for side, bones in [(1, [2, 3]), (-1, [4, 5])]:
        arm = arm_points(side)
        dist = np.minimum(_seg_dist(centers, arm[0], arm[1]),
                          _seg_dist(centers, arm[1], arm[2]))
        cls[np.isin(dominant, bones) & (dist > 0.085)] = 'memb'
    cls[(dominant == 1) & (np.abs(x) > 0.23) & (y > 0.10)
        & (y < 0.40) & (z > 0.42) & (z < 0.78)] = 'memb'
    cls[(dominant == 6) & (z < -0.80)] = 'memb'
    # chifres, espinhos do dorso e garras em creme
    cls[(dominant == 1) & (y > 0.28) & (z > 0.44)
        & ((np.abs(x) > 0.07) | (y > 0.34))] = 'chifre'
    spine_y = 0.10 + (z - 0.45) * (-0.48 / 1.15)
    cls[np.isin(dominant, [0, 6]) & (np.abs(x) < 0.09)
        & (y > spine_y - 0.02) & (z < 0.48)] = 'chifre'
    cls[np.isin(dominant, [7, 8]) & (y < -0.56) & (z > 0.58)] = 'chifre'
    cls[np.isin(dominant, [9, 10]) & (y < -0.56)
        & (z > 0.18)] = 'chifre'
    # boca/língua
    cls[(dominant == 1) & (z > 0.88) & (y > -0.12) & (y < 0.02)
        & (np.abs(x) < 0.12)] = 'lingua'
    for side in (1, -1):
        eye = np.linalg.norm(
            norm - np.array([side * 0.155, 0.16, 0.83]), axis=1)
        cls[eye < 0.095] = 'anel'
        cls[eye < 0.058] = 'olho'
    # asa nunca herda cor de chifre/boca por difusão de peso
    wing = np.isin(dominant, [2, 3, 4, 5])
    cls[wing & ~np.isin(cls, ['memb'])] = 'body'
    return cls


SPECIES = {
    'galinha': {
        'bones': GALINHA_BONES, 'parents': GALINHA_PARENTS,
        'pivots': GALINHA_PIVOTS, 'variants': GALINHA_VARIANTS,
        'fixed': GALINHA_FIXED, 'scale': GALINHA_SCALE,
        'xstretch': GALINHA_XSTRETCH, 'seeds': _galinha_seeds,
        'prepose': _galinha_prepose,
        'classes': {'body': ('variant', 0), 'wing': ('variant', 1),
                    'belly': ('variant', 2)},
        'route': 'Hunyuan3D-2.1 Gen Shape (10.000 tri) -> limpeza '
                 '-> skin harmônica de 9 ossos -> decimação '
                 'cluster, atlas-paleta cores chapadas, 3 variantes',
    },
    'dragao': {
        'bones': DRAGAO_BONES, 'parents': DRAGAO_PARENTS,
        'pivots': DRAGAO_PIVOTS, 'variants': DRAGAO_VARIANTS,
        'fixed': DRAGAO_FIXED, 'scale': DRAGAO_SCALE,
        'xstretch': 1.0, 'seeds': _dragao_seeds,
        'prepose': _dragao_prepose,
        'classes': {'body': ('variant', 0), 'belly': ('variant', 1),
                    'memb': ('variant', 2)},
        'route': 'Hunyuan3D-2.1 Gen Shape (10.000 tri) -> limpeza '
                 '-> skin harmônica quadrúpede de 11 ossos -> '
                 'decimação cluster, atlas-paleta cores chapadas, '
                 '3 variantes',
    },
}


def build_creature(name, lod=False):
    cfg = SPECIES[name]
    bones = cfg['bones']
    pos, tris = load_original(name)
    before = len(tris)
    pos, tris = cleanup(pos, tris)
    weights = harmonic_weights(pos, tris, cfg['seeds'](pos),
                               len(bones))
    posed = cfg['prepose'](pos, weights)
    scale = cfg['scale']
    stretch = np.array([scale * cfg['xstretch'], scale, scale])
    y_min = posed[:, 1].min()
    x_center = (posed[:, 0].min() + posed[:, 0].max()) / 2

    def transform(points):
        out = points * stretch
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
    normals = smooth_normals(verts, faces)
    centers = verts[faces].mean(axis=1)
    a, b, c = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    face_normals = np.cross(b - a, c - a)
    face_normals /= np.maximum(
        np.linalg.norm(face_normals, axis=1, keepdims=True), 1e-9)
    dominant = dec_weights[faces[:, 0]].argmax(axis=1)
    norm_centers = inverse(centers)
    if name == 'galinha':
        cls = _galinha_paint(centers, face_normals, dominant,
                             norm_centers)
    else:
        cls = _dragao_paint(
            centers, face_normals, dominant, norm_centers,
            lambda side: _dragao_arm_points(side, transform))

    atlas = Atlas(cfg['variants'])
    for fixed_name, color in cfg['fixed']:
        atlas.color(fixed_name, color)
    class_uv = {}
    for class_name in set(cls):
        kind = cfg['classes'].get(class_name)
        if kind is not None:
            class_uv[class_name] = atlas.uv_variant(kind[1])
        else:
            class_uv[class_name] = atlas.uv_fixed(class_name)

    # AO assado: altura + face virada pra baixo mais escura
    height = max(verts[:, 1].max(), 1e-6)
    ao = np.clip(0.74 + 0.26 * verts[:, 1] / height, 0.70, 1.0)
    ao = ao * (0.88 + 0.12 * np.maximum(0, normals[:, 1]))
    joints, skin_weights = top4_weights(dec_weights)

    # cantos deduplicados por (vértice, classe da face), como as
    # aves: nenhum triângulo interpola UV entre células distantes
    corner_map = {}
    pos_out, nor_out, uv_out, ao_out = [], [], [], []
    joint_out, weight_out, index = [], [], []
    for face_i, face in enumerate(faces):
        for vi in face:
            key = (int(vi), cls[face_i])
            ci = corner_map.get(key)
            if ci is None:
                ci = len(pos_out)
                corner_map[key] = ci
                pos_out.append(tuple(verts[vi]))
                nor_out.append(tuple(normals[vi]))
                uv_out.append(class_uv[cls[face_i]])
                ao_out.append(float(ao[vi]))
                joint_out.append(tuple(int(j) for j in joints[vi]))
                weight_out.append(
                    tuple(float(w) for w in skin_weights[vi]))
            index.append(ci)

    writer = GlbWriter(
        atlas.png(),
        generator=f'voo-livre assets-pipeline (build {BUILD})')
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
    writer.extras = {'build': BUILD, 'tris': tris_out, 'drawCalls': 1,
                     'atlas': '256x256 paleta compartilhada',
                     'ao': 'COLOR_0 assado por vértice',
                     'bones': bones,
                     'variantBandRows': atlas.band,
                     'budget': budget, 'lod': lod,
                     'route': cfg['route']}
    info = {'tris': tris_out, 'verts': len(pos_out), 'drawCalls': 1,
            'variantBandRows': atlas.band, 'budget': budget,
            'before': before}
    return writer, mesh_node, info


BUILDERS = {
    'galinha': lambda lod=False: build_creature('galinha', lod),
    'dragao': lambda lod=False: build_creature('dragao', lod),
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
