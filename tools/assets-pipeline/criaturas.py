#!/usr/bin/env python3
"""Criaturas jogáveis (build 58): galinha rechonchuda de asinhas
curtas e dragãozinho quadrúpede de asas bem largas, REFEITOS do
começo a partir dos GLBs base do Hunyuan3D-2.1
(referencias/{galinha,dragao}-hunyuan.glb.b64), pelo mesmo
método das aves (builds 19/20) — pedido do Luan: "segue o
modelo base a risca, alinha todos os vértices de cada triângulo
para se tornar uma superfície sem pontas".

Pipeline: remesh volumétrico SDF do base (meshclean.sdf_remesh,
res 224, sigma 0,4, iso compensado pra caixa sair igual à do
base) derrete a franja/espinhos do Hunyuan e devolve superfície
lisa e fechada; cluster até ~16k tri + Taubin + QEM com
penalidade de agulha e peso por região (cabeça/crista/chifres/
ponta de asa/rabo preservados) até ~4,3k tri (LOD ~1,65k),
despike/Taubin leves e normais suaves. Skin harmônica própria
(galinha 9 ossos como as aves; dragão de volta ao rig ORIGINAL
de 11 ossos das builds 52-54, quadrúpede — o rig AFK de 99
ossos sai do jogo e fica só em referencias/afk/), pose de
repouso canônica (asinha dobrada no flanco; asa do dragão
aberta na horizontal, tamanho NORMAL — desfaz o dobro da
build 57) e animação por código em src/birds/creatureModel.ts
(batida no plano horizontal, asa fechando junto ao corpo no
chão como as aves). Textura pintada analítica POR TEXEL
embutida no GLB (UV por charts de parte do corpo, 3 tiles de
variante 1024, mipmaps, bordas duras — esquema das aves, nada
de triângulo pintado), AO assado em COLOR_0, 1 material, GLB
fonte única debug+jogo. Jogáveis desde a build 56 (espécies e
parâmetros em src/birds/species.ts).

Originais versionados em referencias/{galinha,dragao}-hunyuan
.glb.b64 (+ MANIFESTO.json); é deles que este script regenera,
sem depender de cota/login. Requer numpy, Pillow e scipy
(EDT do SDF, como na build 19).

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
from meshclean import despike, quality_report, sdf_remesh, simplify, taubin
from organic import decimate_to, smooth_normals, top4_weights

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REF = ROOT / 'referencias'
# Build 58: orçamento maior que o das aves (~2,8k) porque a
# superfície lisa fiel ao base pede alocação de triângulos nas
# partes finas (crista, chifres, membrana, seta do rabo) — a
# 2,8k o QEM derretia a cara do dragão (medido). Continua
# 1 draw call e o LOD dos bots segue leve.
BUDGET = 4500
LOD_BUDGET = 1800
TARGET = 4300        # alvo do QEM pós-SDF
LOD_TARGET = 1650
CLUSTER_TARGET = 16000   # cluster intermediário antes do QEM
BUILD = 58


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
    """Solda vértices duplicados, remove triângulos degenerados
    e fica com a maior casca (preparo pro remesh SDF)."""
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
    # espinhos/franja: quem derrete é o remesh SDF
    # (build 58), sem puxar vértice do base na mão.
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


# Build 56: pintura por texel com borda DURA (transição de
# ~0,01 no espaço normalizado ≈ 2-3 texels do tile 1024) — é o
# que dá a definição das aves (cor chapada com fronteira nítida)
# sem voltar ao triângulo pintado: a fronteira é da pintura,
# não da aresta da malha.
def _hard(x, edge, width=0.012):
    """0 abaixo de edge-width, 1 acima de edge+width."""
    return _smoothstep(x, edge - width, edge + width)


def _rows(phase, width=0.10):
    """Linha fina periódica: 1 na crista da fase (fract ~0)."""
    frac = np.abs(phase - np.round(phase))
    return 1 - _smoothstep(frac, width * 0.4, width)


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
GALINHA_SCALE = 0.392     # altura final ~0,78 m, sem esticar
                          # eixo nenhum (build 58: base à risca)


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
    """Pintura nítida da galinha, avaliada POR TEXEL (build 56).

    `norm` é a posição no espaço normalizado do Hunyuan (marcos
    anatômicos medidos), interpolada no raster do bake — não é
    mais cor por vértice da malha decimada. Bordas duras
    (_hard/_mask estreito), fileiras de penas pintadas, olho com
    anel/pupila/brilho definidos (a calota 3D do olhos.glb entra
    por cima no runtime, como nas aves).
    """
    x, y, z = norm[:, 0], norm[:, 1], norm[:, 2]
    color = np.tile(_rgb(pal['body']), (len(verts), 1))
    # Dorso/laterais mais frios, com fronteira definida.
    shade = np.clip(
        0.55 * _hard(-normals[:, 2], 0.05, 0.22)
        + 0.30 * _hard(-y, 0.25, 0.30)
        + 0.25 * _hard(np.abs(x), 0.42, 0.16), 0, 1)
    color = _mix(color, pal['shade'], shade * 0.85)
    # Fileiras de penas: arcos escalonados descendo o corpo ovo,
    # linha de sombra na borda de cada fileira + separação
    # vertical alternada — detalhe pintado, não gradiente.
    row_phase = y * 6.5 + np.abs(x) * 1.1
    scallop = _rows(row_phase + 0.16 * np.sin(x * 9.0), 0.13)
    feather_sep = _rows(x * 5.0 + np.floor(row_phase) * 0.5, 0.07)
    body_area = 1 - _hard(y, 0.30, 0.10)
    color *= (1 - body_area * (0.13 * scallop
                               + 0.05 * feather_sep))[:, None]
    # Peito/barriga claros com borda nítida.
    belly = (_hard(normals[:, 2], 0.30, 0.16)
             * (1 - _hard(np.abs(x), 0.40, 0.07))
             * _hard(-y, -0.28, 0.10)
             * _hard(z, 0.22, 0.10))
    color = _mix(color, pal['belly'], belly)
    # Asinhas e rabo pelo peso de skin, com barras de pena
    # pintadas (2 faixas escuras atravessando a asinha).
    wing_w = weights[:, [2, 3, 4, 5]].sum(axis=1)
    tail_w = weights[:, 6]
    wing_area = _hard(wing_w + tail_w * 0.9, 0.42, 0.10)
    color = _mix(color, pal['wing'], wing_area)
    tip = np.maximum(weights[:, [3, 5]].sum(axis=1),
                     tail_w * _hard(-z, 0.72, 0.08))
    color = _mix(color, pal['wing_tip'], _hard(tip, 0.45, 0.10))
    bars = _rows(y * 9.0 + z * 2.0, 0.16) * wing_area
    color *= (1 - 0.16 * bars)[:, None]
    # Pernas/pés laranja com anéis de escama pintados.
    leg_w = weights[:, [7, 8]].sum(axis=1)
    leg_area = _hard(leg_w, 0.45, 0.10)
    color = _mix(color, 0xf07d18, leg_area)
    color *= (1 - leg_area * 0.18 * _rows(y * 26.0, 0.22))[:, None]
    # Crista: vermelha viva, lóbulos com sombra na base e
    # contorno escuro fino onde encosta na cabeça.
    crest = (_hard(y, 0.76, 0.025)
             * (1 - _hard(np.abs(x), 0.085, 0.02))
             * _hard(weights[:, 1], 0.35, 0.12))
    wattle = (_hard(z, 0.78, 0.025)
              * (1 - _hard(np.abs(x), 0.060, 0.018))
              * (1 - _hard(np.abs(y - 0.24), 0.105, 0.025)))
    red = np.maximum(crest, wattle)
    color = _mix(color, 0xd92f3c, red)
    color = _mix(color, 0xf0564f,
                 red * _hard(y, 0.88, 0.05) * 0.55)
    color *= (1 - red * 0.20 * _rows(z * 14.0, 0.18))[:, None]
    # Bico laranja-amarelo: base mais escura, ponta clara,
    # linha da boca e narina pintadas.
    beak = (_hard(z, 0.70, 0.03)
            * (1 - _hard(np.abs(x), 0.155, 0.03))
            * (1 - _hard(np.abs(y - 0.50), 0.145, 0.03)))
    color = _mix(color, 0xf29a24, beak)
    color = _mix(color, 0xffc44d, beak * _hard(z, 0.90, 0.03))
    mouth = beak * (1 - _hard(np.abs(y - 0.465), 0.012, 0.008))
    color = _mix(color, 0xb45a12, mouth * 0.8)
    # Bochechas rosadas e olhos grandes: anel laranja definido,
    # pupila escura, brilho — sob a calota 3D do runtime.
    for side in (1, -1):
        cheek = np.linalg.norm(
            norm - np.array([side * 0.34, 0.31, 0.56]), axis=1)
        color = _mix(color, 0xf2a7a0, _mask(cheek, 0.07, 0.115) * 0.65)
        eye = np.linalg.norm(
            norm - np.array([side * 0.27, 0.50, 0.58]), axis=1)
        color = _mix(color, 0xf27a1a, _mask(eye, 0.118, 0.132))
        color = _mix(color, 0x211713, _mask(eye, 0.066, 0.078))
        glint = np.linalg.norm(
            norm - np.array([side * 0.245, 0.555, 0.635]), axis=1)
        color = _mix(color, 0xffffff, _mask(glint, 0.020, 0.030))
        nostril = np.linalg.norm(
            norm - np.array([side * 0.055, 0.565, 0.80]), axis=1)
        color = _mix(color, 0xb45a12, _mask(nostril, 0.012, 0.022))
    return np.clip(color, 0, 255)


# ------------------------------------------------------------------
# Dragãozinho quadrúpede, asas bem largas (11 ossos, rig
# original das builds 52-54, de volta na build 58)
# Marcos medidos (normalizado): ponta da asa (±0,90, 0,63, 0,60),
# ombro (±0,27, -0,10, 0,54), focinho z~0,99, olhos
# (±0,155, 0,16, 0,83), chifres y~0,36, patas dianteiras z~0,52,
# traseiras z~0,12, rabo z~-0,99, pés y~-0,65.
# A pose de repouso abre a asa na horizontal (pré-pose abaixo);
# idle/andar fecham junto ao corpo e bater/planar abrem no
# plano horizontal, por código (creatureModel.ts). O rig AFK
# de 99 ossos (builds 55-57) saiu do jogo a pedido do Luan; o
# original continua em referencias/afk/dragao-afk.glb.gz.b64.
# ------------------------------------------------------------------
DRAGAO_BONES = ['body', 'head', 'wingRInner', 'wingROuter',
                'wingLInner', 'wingLOuter', 'tail',
                'legFR', 'legFL', 'legBR', 'legBL']
DRAGAO_PARENTS = [-1, 0, 0, 2, 0, 4, 0, 0, 0, 0, 0]
# pivôs no espaço final (metros, pés no chão, +z frente, asa
# aberta na horizontal). O pivô externo fica SOBRE o braço da
# asa na pose aberta (build 58: o da build 54 ficava 15 cm
# acima da membrana, na pose erguida da geração, e a batida
# orbitava fora do eixo).
DRAGAO_PIVOTS = [(0, 0.28, 0.24), (0, 0.54, 0.51),
                 (0.22, 0.45, 0.44), (0.68, 0.43, 0.48),
                 (-0.22, 0.45, 0.44), (-0.68, 0.43, 0.48),
                 (0, 0.22, -0.12),
                 (0.16, 0.27, 0.43), (-0.16, 0.27, 0.43),
                 (0.20, 0.30, 0.10), (-0.20, 0.30, 0.10)]
# variantes da textura contínua: verde / azul / coral.
DRAGAO_VARIANTS = [
    dict(body=0x43b45e, shade=0x1f7a4d, belly=0xf3e5b8,
         membrane=0x63c96f, membrane_tip=0x2a9d7a, arm=0x2e8f4e),
    dict(body=0x5486cf, shade=0x2d5da8, belly=0xd8e9f7,
         membrane=0x8fc3ee, membrane_tip=0x4a86c8, arm=0x3d74c4),
    dict(body=0xdd6353, shade=0xa83a32, belly=0xf7ddc0,
         membrane=0xf7ab90, membrane_tip=0xd95f4e, arm=0xc9503f),
]
DRAGAO_SCALE = 0.82       # envergadura final ~1,95 m planando


def _dragao_seeds(pos):
    x, y, z = pos[:, 0], pos[:, 1], pos[:, 2]
    label = -np.ones(len(pos), dtype=int)

    def seed(i, mask):
        label[mask & (label < 0)] = i

    # prioridade: asa > patas > rabo > corpo > cabeça
    # caixas largas (build 58): o braço erguido do base passa
    # por x~0,65/y~0,36; fora da caixa ele recebia peso de
    # cabeça/corpo e ficava pra trás na pré-pose (espinho).
    seed(3, (x > 0.58) & (y > -0.38) & (z > 0.24) & (z < 0.86))
    seed(5, (x < -0.58) & (y > -0.38) & (z > 0.24) & (z < 0.86))
    seed(2, (x > 0.26) & (x < 0.64) & (y > -0.32) & (y < 0.48)
         & (z > 0.30) & (z < 0.86))
    seed(4, (x < -0.26) & (x > -0.64) & (y > -0.32) & (y < 0.48)
         & (z > 0.30) & (z < 0.86))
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
    (repouso das aves; idle/andar fecham por animação)."""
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
    membrana de braço e desenhar as veias na pintura): ombro ->
    pulso -> ponta, pela mesma pré-pose + escala da malha."""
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


def _galinha_face_weights(verts, faces):
    """Peso do QEM por região (build 58): cabeça/crista/bico,
    asinha, rabo e pés guardam triângulos; o corpo ovo, liso,
    cede. Sem isso o QEM derrete a cara a 4,3k tri."""
    c = verts[faces].mean(axis=1)
    x, y, z = c[:, 0], c[:, 1], c[:, 2]
    w = np.ones(len(faces))
    w[np.abs(x) > 0.45] *= 3          # asinhas
    w[z < -0.55] *= 4                 # rabo em leque
    w[y < -0.72] *= 3                 # pernas/pés
    head = (y > 0.25) & (z > 0.20) & (np.abs(x) < 0.45)
    w[head] *= 8
    w[head & (y > 0.72)] *= 2         # crista
    return w


def _dragao_face_weights(verts, faces):
    """Idem pro dragão: cabeça/chifres/focinho, membrana, seta
    do rabo e patas preservados na decimação."""
    c = verts[faces].mean(axis=1)
    x, y, z = c[:, 0], c[:, 1], c[:, 2]
    w = np.ones(len(faces))
    w[np.abs(x) > 0.55] *= 3          # asas/membrana
    w[z < -0.55] *= 8                 # rabo + ponta de seta
    w[y < -0.45] *= 3                 # patas/garras
    head = (z > 0.42) & (y > -0.25) & (np.abs(x) < 0.42)
    w[head] *= 10
    w[head & (y > 0.20)] *= 2         # chifres/orelhas
    return w


def _dragao_colors(verts, normals, weights, norm, pal,
                   arm_polylines):
    """Pintura nítida do dragão, avaliada POR TEXEL:
    escamas em fileiras com borda, barriga de placas com linhas
    definidas, membrana com veias finas a partir dos segmentos,
    chifres com anéis, olho definido sob a calota 3D."""
    x, y, z = norm[:, 0], norm[:, 1], norm[:, 2]
    color = np.tile(_rgb(pal['body']), (len(verts), 1))
    # Dorso saturado/escuro com fronteira definida.
    shade = np.clip(
        0.60 * _hard(-normals[:, 1], -0.05, 0.25)
        + 0.30 * _hard(-z, 0.35, 0.25)
        + 0.22 * _hard(np.abs(x), 0.24, 0.10), 0, 1)
    color = _mix(color, pal['shade'], shade * 0.85)
    # Escamas: fileiras escalonadas ao longo do corpo, linha de
    # sombra na borda de cada escama.
    row_phase = z * 10.0 + y * 1.2
    scale_edge = _rows(row_phase + 0.14 * np.sin(x * 16.0), 0.14)
    scale_sep = _rows(x * 9.0 + np.floor(row_phase) * 0.5, 0.08)
    color *= (1 - 0.14 * scale_edge - 0.05 * scale_sep)[:, None]
    # Barriga/garganta claras: placas com linha horizontal
    # definida entre elas e costura central.
    belly = (np.maximum(
        _hard(normals[:, 2], 0.28, 0.16) * _hard(z, 0.10, 0.10),
        _hard(-normals[:, 1], 0.45, 0.18) * _hard(z, -0.10, 0.12))
        * (1 - _hard(np.abs(x), 0.215, 0.035))
        * (1 - _hard(y, 0.02, 0.04)))
    color = _mix(color, pal['belly'], belly)
    plate_line = _rows(z * 11.0, 0.10) * belly
    seam = (1 - _hard(np.abs(x), 0.012, 0.008)) * belly
    color *= (1 - 0.20 * plate_line - 0.10 * seam)[:, None]
    # Membrana: peso de asa longe do braço; braço na cor do
    # corpo escurecida; veias finas e definidas dos segmentos
    # até a borda de fuga (duas ordens de veia).
    wing_w = weights[:, [2, 3, 4, 5]].sum(axis=1)
    arm_dist = np.full(len(verts), 9.0)
    vein_dist = np.full(len(verts), 9.0)
    vein2_dist = np.full(len(verts), 9.0)
    for side in (1, -1):
        arm = arm_polylines[side]
        for a, b in zip(arm, arm[1:]):
            arm_dist = np.minimum(arm_dist, _seg_dist(verts, a, b))
        # veias do braço até a borda de fuga (asa aberta na
        # horizontal: fuga é -z, descendo um pouco). Começam em
        # pontos ao longo do braço, duas ordens de veia.
        starts = [arm[0] * 0.45 + arm[1] * 0.55,
                  arm[1] * 0.65 + arm[2] * 0.35,
                  arm[1] * 0.30 + arm[2] * 0.70]
        for a in starts:
            b = a + np.array([side * 0.04, -0.10, -0.30])
            vein_dist = np.minimum(vein_dist,
                                   _seg_dist(verts, a, b))
            b2 = a + np.array([side * 0.20, -0.10, -0.26])
            vein2_dist = np.minimum(vein2_dist,
                                    _seg_dist(verts, a, b2))
    membrane = (_hard(wing_w, 0.38, 0.10)
                * _hard(arm_dist, 0.084, 0.024))
    color = _mix(color, pal['membrane'], membrane)
    finger_w = weights[:, [3, 5]].sum(axis=1)
    color = _mix(color, pal['membrane_tip'],
                 membrane * _hard(
                     np.maximum(finger_w,
                                (np.abs(verts[:, 0]) - 0.62) / 0.42),
                     0.42, 0.10) * 0.8)
    # Nervuras da membrana entre as veias: sombra suave em
    # leque a partir do ombro.
    fan = 0.5 + 0.5 * np.sin(np.arctan2(
        np.abs(verts[:, 0]) - 0.22, 0.50 - verts[:, 2]) * 22.0)
    color *= (1 - membrane * 0.07 * fan)[:, None]
    color = _mix(color, pal['arm'],
                 _hard(wing_w, 0.42, 0.10)
                 * (1 - _hard(arm_dist, 0.065, 0.019)))
    color = _mix(color, pal['arm'],
                 membrane * _mask(vein_dist, 0.011, 0.029) * 0.85)
    color = _mix(color, pal['arm'],
                 membrane * _mask(vein2_dist, 0.007, 0.020) * 0.5)
    # Orelhas e ponta de seta do rabo na cor da membrana.
    ear = (_hard(weights[:, 1], 0.45, 0.12)
           * _hard(np.abs(x), 0.26, 0.03)
           * (1 - _hard(np.abs(y - 0.24), 0.14, 0.03))
           * (1 - _hard(np.abs(z - 0.60), 0.16, 0.03)))
    arrow = weights[:, 6] * _hard(-z, 0.80, 0.04)
    color = _mix(color, pal['membrane'],
                 np.maximum(ear, _hard(arrow, 0.4, 0.1)))
    # Chifres (com anéis), espinhos do dorso e garras em creme,
    # bordas definidas.
    horn = (_hard(y, 0.30, 0.02)
            * _hard(z, 0.46, 0.03)
            * (1 - _hard(z, 0.74, 0.03))
            * np.maximum(_hard(np.abs(x), 0.105, 0.02),
                         _hard(y, 0.37, 0.02))
            * _hard(weights[:, 1], 0.35, 0.12))
    spine_y = 0.10 + (z - 0.45) * (-0.48 / 1.15)
    spine = ((1 - _hard(np.abs(x), 0.062, 0.018))
             * _hard(y - spine_y, -0.008, 0.012)
             * (1 - _hard(z, 0.54, 0.04))
             * _hard(np.maximum(weights[:, 0], weights[:, 6]),
                     0.35, 0.12))
    leg_w = weights[:, [7, 8, 9, 10]].sum(axis=1)
    claw = (_hard(leg_w, 0.45, 0.12)
            * _hard(-y, 0.605, 0.02)
            * np.maximum(_hard(z, 0.62, 0.04),
                         _hard(z, 0.22, 0.04)
                         * (1 - _hard(-z, -0.18, 0.04))))
    cream = np.maximum(np.maximum(horn, spine), claw)
    color = _mix(color, 0xf6ead2, cream)
    color *= (1 - horn * 0.16 * _rows(y * 30.0, 0.2))[:, None]
    # Boca/língua, linha da boca e narinas definidas.
    mouth = (_hard(z, 0.88, 0.02)
             * (1 - _hard(np.abs(x), 0.10, 0.02))
             * (1 - _hard(np.abs(y + 0.05), 0.08, 0.02)))
    color = _mix(color, 0xe87a8a, mouth)
    mouth_line = ((1 - _hard(np.abs(y + 0.015), 0.010, 0.007))
                  * _hard(z, 0.72, 0.04)
                  * (1 - _hard(np.abs(x), 0.17, 0.03))
                  * _hard(weights[:, 1], 0.4, 0.12))
    color = _mix(color, 0x1e4d33, mouth_line * 0.75)
    for side in (1, -1):
        nostril = np.linalg.norm(
            norm - np.array([side * 0.055, 0.075, 0.955]), axis=1)
        color = _mix(color, 0x274435, _mask(nostril, 0.013, 0.021))
        eye = np.linalg.norm(
            norm - np.array([side * 0.155, 0.16, 0.83]), axis=1)
        color = _mix(color, 0xf27a1a, _mask(eye, 0.056, 0.065))
        color = _mix(color, 0x211713, _mask(eye, 0.032, 0.040))
        glint = np.linalg.norm(
            norm - np.array([side * 0.14, 0.20, 0.875]), axis=1)
        color = _mix(color, 0xffffff, _mask(glint, 0.013, 0.020))
    return np.clip(color, 0, 255)


SPECIES = {
    'galinha': {
        'bones': GALINHA_BONES, 'parents': GALINHA_PARENTS,
        'pivots': GALINHA_PIVOTS, 'variants': GALINHA_VARIANTS,
        'scale': GALINHA_SCALE,
        'seeds': _galinha_seeds, 'prepose': _galinha_prepose,
        'face_weights': _galinha_face_weights,
        'colors': lambda verts, normals, weights, norm, pal, _tr:
            _galinha_colors(verts, normals, weights, norm, pal),
        'route': 'Hunyuan3D-2.1 Gen Shape (10.000 tri) -> remesh '
                 'volumétrico SDF (superfície lisa sem pontas, '
                 'silhueta do base) -> cluster+QEM -> skin '
                 'harmônica de 9 ossos, UV contínuo por charts '
                 '+ textura pintada embutida (3 tiles)',
    },
    'dragao': {
        'bones': DRAGAO_BONES, 'parents': DRAGAO_PARENTS,
        'pivots': DRAGAO_PIVOTS, 'variants': DRAGAO_VARIANTS,
        'scale': DRAGAO_SCALE,
        'seeds': _dragao_seeds, 'prepose': _dragao_prepose,
        'face_weights': _dragao_face_weights,
        'colors': lambda verts, normals, weights, norm, pal, tr:
            _dragao_colors(
                verts, normals, weights, norm, pal,
                {side: _dragao_arm_points(side, tr)
                 for side in (1, -1)}),
        'route': 'Hunyuan3D-2.1 Gen Shape (10.000 tri) -> remesh '
                 'volumétrico SDF (superfície lisa sem pontas, '
                 'silhueta do base) -> cluster+QEM -> skin '
                 'harmônica quadrúpede de 11 ossos (rig '
                 'original), asa em tamanho normal aberta na '
                 'horizontal, UV contínuo por charts + textura '
                 'pintada embutida (3 tiles)',
    },
}

# Charts de UV dentro de cada tile de variante (u0,v0,u1,v1).
# Build 56: cabeça com área maior (rosto/olho/crista nítidos no
# tile 1024); asas com metade do tile pra membrana/penas;
# rabo e pernas dividem o resto.
CHART_RECTS = {
    'main': (0.008, 0.008, 0.492, 0.492),
    'head': (0.508, 0.008, 0.992, 0.342),
    'tail': (0.508, 0.358, 0.742, 0.492),
    'legs': (0.758, 0.358, 0.992, 0.492),
    'wingR': (0.008, 0.508, 0.492, 0.992),
    'wingL': (0.508, 0.508, 0.992, 0.992),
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
        # asa aberta na horizontal (repouso): u = envergadura
        # lateral, v = corda (borda de ataque em cima no chart)
        wing = np.column_stack([
            clip((np.abs(x) - 0.10) / 0.95),
            1 - clip((z - 0.02) / 0.62)])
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


def _bake_texture(name, verts, faces, face_charts, corner_uv,
                  normals, weights, norm_verts, color_fn,
                  variants, tile):
    """Assa a pintura nítida na textura embutida (build 56).

    Rasteriza UM tile interpolando os campos da superfície
    (posição final, normal, pesos de skin/grupo e posição
    normalizada) por texel — vencedor por prioridade de
    superfície, sem média que dilui o olho — e avalia a função
    de cor analítica em cada texel pra cada variante. Bordas
    duras de verdade: sem blur, e o padding de dilatação não
    atravessa chart nem tile (mip não puxa cor vizinha).
    Devolve PNG (tile*3 × tile).
    """
    fields = np.concatenate(
        [verts, normals, weights, norm_verts], axis=1
    ).astype(np.float32)
    n_fields = fields.shape[1]
    accum = np.zeros((tile, tile, n_fields), dtype=np.float32)
    best = np.full((tile, tile), -1e9, dtype=np.float32)
    filled = np.zeros((tile, tile), dtype=bool)
    centers = verts[faces].mean(axis=1)
    a, b, c = (verts[faces[:, 0]], verts[faces[:, 1]],
               verts[faces[:, 2]])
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
    px = corner_uv * tile
    for fi, face in enumerate(faces):
        tri = px[fi]
        x_lo = max(0, int(np.floor(tri[:, 0].min())))
        x_hi = min(tile - 1, int(np.ceil(tri[:, 0].max())))
        y_lo = max(0, int(np.floor(tri[:, 1].min())))
        y_hi = min(tile - 1, int(np.ceil(tri[:, 1].max())))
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
        region = (slice(y_lo, y_hi + 1), slice(x_lo, x_hi + 1))
        win = inside & (priority[fi] > best[region] + 0.001)
        if not win.any():
            continue
        interp = (wa[:, :, None] * fields[face[0]]
                  + wb[:, :, None] * fields[face[1]]
                  + wc[:, :, None] * fields[face[2]])
        accum[region] = np.where(win[:, :, None], interp,
                                 accum[region])
        best[region] = np.where(win, priority[fi], best[region])
        filled[region] |= win
    # Campos dos texels preenchidos, com normal renormalizada.
    tex = accum[filled].astype(float)
    nb = weights.shape[1]
    t_verts = tex[:, 0:3]
    t_normals = tex[:, 3:6]
    t_normals /= np.maximum(
        np.linalg.norm(t_normals, axis=1, keepdims=True), 1e-9)
    t_weights = np.clip(tex[:, 6:6 + nb], 0, None)
    t_weights /= np.maximum(t_weights.sum(axis=1, keepdims=True),
                            1e-9)
    t_norm = tex[:, 6 + nb:9 + nb]
    width = tile * len(variants)
    img = np.zeros((tile, width, 3))
    tile_filled = np.zeros((tile, width), dtype=bool)
    for variant, pal in enumerate(variants):
        colors = color_fn(t_verts, t_normals, t_weights, t_norm,
                          pal)
        sl = slice(variant * tile, (variant + 1) * tile)
        region = np.zeros((tile, tile, 3))
        region[filled] = colors
        img[:, sl] = region
        tile_filled[:, sl] = filled
    # Padding: dilata a cor pros texels vazios SEM atravessar a
    # borda do tile (sem roll: vizinho fora do tile não existe).
    filled = tile_filled
    for _ in range(tile // 8):
        if filled.all():
            break
        total = np.zeros_like(img)
        near = np.zeros((tile, width))
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            src_y = slice(max(0, -dy), tile - max(0, dy))
            dst_y = slice(max(0, dy), tile - max(0, -dy))
            for variant in range(len(variants)):
                base = variant * tile
                src_x = slice(base + max(0, -dx),
                              base + tile - max(0, dx))
                dst_x = slice(base + max(0, dx),
                              base + tile - max(0, -dx))
                shifted_fill = filled[src_y, src_x]
                total[dst_y, dst_x] += np.where(
                    shifted_fill[:, :, None],
                    img[src_y, src_x], 0)
                near[dst_y, dst_x] += shifted_fill
        grow = (~filled) & (near > 0)
        if not grow.any():
            break
        img[grow] = total[grow] / near[grow][:, None]
        filled |= grow
    image = Image.fromarray(
        np.clip(img, 0, 255).astype(np.uint8), 'RGB')
    # Paleta de 256 cores sem dither: a pintura é chapada com
    # bordas duras, então quantizar corta ~60% do PNG sem
    # borrar definição (dither criaria ruído nas áreas lisas).
    image = image.quantize(colors=256, dither=Image.Dither.NONE)
    buf = io.BytesIO()
    image.save(buf, 'PNG', optimize=True)
    return buf.getvalue()


_SDF_CACHE = {}


def _remeshed(name):
    """Base Hunyuan -> SDF -> cluster ~16k + Taubin (cacheado:
    o LOD reusa a mesma malha limpa, só o QEM muda de alvo)."""
    if name not in _SDF_CACHE:
        pos, tris = load_original(name)
        before = len(tris)
        pos, tris = cleanup(pos, tris)
        verts, faces = sdf_remesh(pos, tris, res=224, sigma=0.4,
                                  iso=-1.4)
        verts, faces, _a, _i, _s = decimate_to(
            verts, faces, CLUSTER_TARGET, {})
        verts = taubin(verts, faces, pairs=4, crease_deg=180.0)
        _SDF_CACHE[name] = (verts, faces, before)
    return _SDF_CACHE[name]


def build_creature(name, lod=False):
    cfg = SPECIES[name]
    bones = cfg['bones']
    dense, dense_faces, before = _remeshed(name)
    target = LOD_TARGET if lod else TARGET
    verts, faces = simplify(
        dense, dense_faces, target,
        face_weight=cfg['face_weights'](dense, dense_faces),
        area_power=1.0, free_optimal=0.35, flip_dot=0.05,
        link_condition=True)
    verts = despike(verts, faces, iterations=8, threshold=0.22)
    verts = taubin(verts, faces, pairs=5, crease_deg=55.0)
    surface = quality_report(verts, faces)
    # skin harmônica na malha já lisa/decimada (pose do base);
    # a pré-pose de repouso vem depois, pelos pesos.
    weights = harmonic_weights(verts, faces, cfg['seeds'](verts),
                               len(bones))
    posed = cfg['prepose'](verts, weights)
    scale = cfg['scale']
    y_min = posed[:, 1].min()
    x_center = (posed[:, 0].min() + posed[:, 0].max()) / 2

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

    verts = transform(posed)
    dec_weights = np.clip(weights, 0, None)
    dec_weights /= np.maximum(
        dec_weights.sum(axis=1, keepdims=True), 1e-9)
    normals = smooth_normals(verts, faces)
    norm_verts = inverse(verts)
    face_weights = dec_weights[faces].mean(axis=1)
    face_charts, corner_uv = _face_uvs(
        name, verts, faces, face_weights, bones)
    tile = 512 if lod else 1024
    texture_png = _bake_texture(
        name, verts, faces, face_charts, corner_uv, normals,
        dec_weights, norm_verts,
        lambda v, n, w, nv, pal: cfg['colors'](
            v, n, w, nv, pal, transform),
        cfg['variants'], tile)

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
        'surface': {
            'boundaryEdges': surface['boundary'],
            'dihedral60Pct': round(surface['dih60_pct'], 2),
            'dihedral90Pct': round(surface['dih90_pct'], 2),
            'needlePct': round(surface['needle_pct'], 2),
        },
        'route': cfg['route']}
    info = {'tris': tris_out, 'verts': len(pos_out), 'drawCalls': 1,
            'variantBandRows': 0, 'variantGrid': [3, 1],
            'budget': budget, 'before': before}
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
