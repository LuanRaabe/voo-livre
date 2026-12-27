#!/usr/bin/env python3
"""Criaturas jogáveis (build 57): galinha rechonchuda de asinhas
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
por charts de parte do corpo e textura pintada embutida no GLB
(3 tiles de variante, sampler com mipmaps), AO assado em
COLOR_0, 1 material, GLB fonte única debug+jogo. Galinha anima
por código e o dragão pelos clips, em
src/birds/creatureModel.ts; desde a build 56 os dois são
personagens jogáveis (espécies em src/birds/species.ts).

Build 56 (correções do Luan no aparelho): a textura da build 55
saiu sem definição — o campo de cor era suave POR VÉRTICE da
malha decimada, assado em tile 512 com blur. Agora a pintura é
analítica POR TEXEL (posição/normal/pesos interpolados no
raster, cor avaliada em cada texel com bordas duras e detalhe
pintado: penas/escamas em fileiras, placas da barriga, veias
da membrana, olho/crista/barbela/chifres nítidos), tile 1024
(LOD 512), sem blur e sem vazar cor entre charts/tiles. E a
asa do dragão batia na vertical (ponta cruzando por cima do
corpo, x +0,68 -> -0,17): os clips de voo do AFK têm o ângulo
da asa remapeado no pipeline pra batida no plano horizontal
(ponta sobe/desce, membrana deitada), idle/andar intactos.

Build 57 (pedido do Luan: "escalar as asas do dragão e
deixar o dobro do tamanho"): bake na malha antes da
decimação — envergadura 2x ao longo do eixo ombro->ponta
da pose bind e corda 1,45x, com fator suave pelo peso de
asa (corpo/patas/cabeça intactos; escala uniforme no osso
do ombro foi testada e esparramava a asa fechada pelo
chão). Textura repintada por texel já nas proporções
novas (veias/braço proporcionais, UV da asa remapeado),
planeio ~3,5 m de envergadura. Asa dobrada ganha tuck
extra (wing_1 Z±30° no Idle/Walk) pra fechar atrás das
costas sem arrastar no chão, e o arco da batida encurta
(-34°..44° -> 4°..36°) pra ponta 2x mais longe não
varrer o chão decolando.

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
BUILD = 57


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
DRAGAO_SCALE = 0.82       # corpo; asa escalada abaixo (build 57)
DRAGAO_WING_BONES = [2, 3, 4, 5, 6, 7]
# Build 57: asa com o dobro de envergadura (bake na malha).
# Span 2x ao longo do eixo ombro->ponta da pose bind, corda
# 1,45x no perpendicular — área ~2,9x sem dobrar a espessura
# do braço nem transformar a membrana numa vela quadrada.
DRAGAO_WING_SPAN = 2.0
DRAGAO_WING_CHORD = 1.45


def _dragao_colors(verts, normals, weights, norm, pal,
                   arm_polylines):
    """Pintura nítida do dragão, avaliada POR TEXEL (build 56):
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
    wing_w = weights[:, DRAGAO_WING_BONES].sum(axis=1)
    arm_dist = np.full(len(verts), 9.0)
    vein_dist = np.full(len(verts), 9.0)
    vein2_dist = np.full(len(verts), 9.0)
    for side in (1, -1):
        arm = arm_polylines[side]
        for a, b in zip(arm, arm[1:]):
            arm_dist = np.minimum(arm_dist, _seg_dist(verts, a, b))
        # build 57: veias acompanham a asa 2x (comprimento na
        # corda nova, largura proporcional pra não sumir entre
        # texels do chart — a pintura é refeita, não esticada)
        for a in arm[2:5]:
            b = a + np.array([side * 0.07, -0.44, -0.06])
            vein_dist = np.minimum(vein_dist,
                                   _seg_dist(verts, a, b))
            b2 = a + np.array([side * 0.28, -0.44, -0.15])
            vein2_dist = np.minimum(vein2_dist,
                                    _seg_dist(verts, a, b2))
    membrane = (_hard(wing_w, 0.38, 0.10)
                * _hard(arm_dist, 0.084, 0.024))
    color = _mix(color, pal['membrane'], membrane)
    finger_w = weights[:, [4, 7]].sum(axis=1)
    color = _mix(color, pal['membrane_tip'],
                 membrane * _hard(
                     np.maximum(finger_w,
                                (np.abs(verts[:, 0]) - 0.55) / 1.85),
                     0.42, 0.10) * 0.8)
    # Nervuras da membrana entre as veias: sombra suave em
    # leque a partir do ombro (centro na ponta nova da asa).
    fan = 0.5 + 0.5 * np.sin(np.arctan2(
        np.abs(verts[:, 0]) - 0.12, 1.70 - verts[:, 1]) * 22.0)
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
    arrow = weights[:, 8] * _hard(-z, 0.80, 0.04)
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
             * _hard(np.maximum(weights[:, 0], weights[:, 8]),
                     0.35, 0.12))
    leg_w = weights[:, [9, 10, 11, 12]].sum(axis=1)
    claw = (_hard(leg_w, 0.45, 0.12)
            * _hard(-y, 0.54, 0.025)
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
        # asa na pose bind do AFK (erguida, build 57 com o
        # dobro de envergadura): u = envergadura lateral,
        # v = altura (ponta em cima, membrana embaixo)
        wing = np.column_stack([
            clip((np.abs(x) - 0.12) / 1.30),
            clip((1.72 - y) / 1.85)])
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


def _dragao_scale_wings(final, group_weights, arm_polylines):
    """Build 57: asas com o dobro de envergadura, bake na
    malha bind (antes da decimação/pintura).

    Cada vértice de asa anda ao longo do eixo ombro->ponta
    da pose bind (erguida, ~45° pra cima/fora) até dobrar a
    coordenada de envergadura, e 1,45x no perpendicular
    (corda). O fator é suave pelo peso de grupo da asa, então
    a raiz funde no corpo sem rasgar e corpo/patas/cabeça
    ficam intactos. Os ossos/clips AFK não mudam: o skinning
    carrega os vértices mais longe do ombro, e bater/fechar/
    planar seguem os mesmos ângulos com a ponta 2x mais
    longe. A polilinha do braço (pintura da membrana) recebe
    a mesma transformação com fator cheio.
    """
    out = final.copy()
    scaled_arms = {}
    for side, cols in [(1, [2, 3, 4]), (-1, [5, 6, 7])]:
        shoulder = arm_polylines[side][0]
        wing_w = group_weights[:, cols].sum(axis=1)
        # eixo ombro->ponta medido na malha (vértice de asa
        # mais lateral), projetado no plano frontal
        tip = final[(wing_w > 0.9)
                    & (np.sign(final[:, 0]) == side)]
        tip = tip[np.argmax(np.abs(tip[:, 0]))]
        axis = tip - shoulder
        axis[2] = 0
        axis = axis / np.linalg.norm(axis)

        def displace(points, factor):
            rel = points - shoulder
            span_coord = np.maximum(rel @ axis, 0)
            perp = rel - np.outer(rel @ axis, axis)
            return points + factor[:, None] * (
                (DRAGAO_WING_SPAN - 1) * np.outer(span_coord, axis)
                + (DRAGAO_WING_CHORD - 1) * perp)

        factor = _smoothstep(wing_w, 0.15, 0.85)
        out = displace(out, factor)
        arm = arm_polylines[side]
        scaled_arms[side] = displace(
            arm.copy(), np.ones(len(arm)))
    return out, scaled_arms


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
    # build 57: asa 2x na malha bind; a coordenada anatômica
    # (normalizada, pré-escala) viaja como atributo da
    # decimação pra pintura continuar nos marcos medidos
    # (olho/chifre/barriga) sem a asa gigante vazar pras
    # máscaras do corpo.
    norm_attr = inverse(final)
    final, arm_polylines = _dragao_scale_wings(
        final, group_weights, arm_polylines)
    target = LOD_TARGET if lod else TARGET
    verts, faces, attrs, _inv, _src = decimate_to(
        final, tris, target,
        {'weights': full, 'groups': group_weights,
         'norm': norm_attr},
        partition=group_weights.argmax(axis=1))
    dec_full = np.clip(attrs['weights'], 0, None)
    dec_full /= np.maximum(dec_full.sum(axis=1, keepdims=True), 1e-9)
    dec_groups = np.clip(attrs['groups'], 0, None)
    dec_groups /= np.maximum(dec_groups.sum(axis=1, keepdims=True),
                              1e-9)
    normals = smooth_normals(verts, faces)
    norm_verts = attrs['norm']
    face_groups = dec_groups[faces].mean(axis=1)
    face_charts, corner_uv = _face_uvs(
        'dragao', verts, faces, face_groups, DRAGAO_GROUPS)
    tile = 512 if lod else 1024
    texture_png = _bake_texture(
        'dragao', verts, faces, face_charts, corner_uv, normals,
        dec_groups, norm_verts,
        lambda v, n, w, nv, pal: _dragao_colors(
            v, n, w, nv, pal, arm_polylines),
        DRAGAO_VARIANTS, tile)
    # AO pela altura do corpo (~1,05 m até a ponta da asa
    # antiga erguida): a asa 2x da build 57 não escurece o
    # corpo inteiro só por subir mais alto no bind.
    height = min(max(verts[:, 1].max(), 1e-6), 1.05)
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

    # Build 56: asa batendo no plano horizontal. Medido no clip
    # Fly Flap do AFK, a ponta da asa ia de x +0,68 a -0,17
    # cruzando por cima do corpo (batida de borboleta na
    # vertical, membrana em pé) e o Fly Glide planava em V
    # fechado de 63°. Correção: em cada keyframe dos clips de
    # voo, o ângulo da asa (ombro->ponta, no plano frontal) é
    # remapeado pra faixa de batida de ave — ponta sobe/desce
    # com a membrana deitada — girando o ombro em torno do eixo
    # de voo (z mundial). Idle/Walk (asa fechada aprovada) e o
    # resto do corpo ficam intactos; o timing do AFK é o mesmo.
    def _quat_mul(a, b):
        ax, ay, az, aw = a
        bx, by, bz, bw = b
        return np.array([
            aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz])

    def _quat_from_matrix(m):
        t = np.trace(m)
        if t > 0:
            r = math.sqrt(t + 1.0) * 2
            q = np.array([(m[2, 1] - m[1, 2]) / r,
                          (m[0, 2] - m[2, 0]) / r,
                          (m[1, 0] - m[0, 1]) / r, r / 4])
        elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
            r = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
            q = np.array([r / 4, (m[0, 1] + m[1, 0]) / r,
                          (m[0, 2] + m[2, 0]) / r,
                          (m[2, 1] - m[1, 2]) / r])
        elif m[1, 1] > m[2, 2]:
            r = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
            q = np.array([(m[0, 1] + m[1, 0]) / r, r / 4,
                          (m[1, 2] + m[2, 1]) / r,
                          (m[0, 2] - m[2, 0]) / r])
        else:
            r = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
            q = np.array([(m[0, 2] + m[2, 0]) / r,
                          (m[1, 2] + m[2, 1]) / r, r / 4,
                          (m[1, 0] - m[0, 1]) / r])
        return q / np.linalg.norm(q)

    def _slerp(q0, q1, t):
        dot = float(np.dot(q0, q1))
        if dot < 0:
            q1, dot = -q1, -dot
        if dot > 0.9995:
            q = q0 + t * (q1 - q0)
            return q / np.linalg.norm(q)
        th = math.acos(min(1.0, dot))
        return (math.sin((1 - t) * th) * q0
                + math.sin(t * th) * q1) / math.sin(th)

    def _clip_world(anim, time):
        """Matrizes mundiais de todos os nós num instante do clip
        (espaço normalizado do AFK, antes da escala final)."""
        over = {}
        for channel in anim['channels']:
            sampler = anim['samplers'][channel['sampler']]
            times = accessor(sampler['input']).ravel().astype(float)
            values = accessor(sampler['output']).astype(float)
            k = int(np.clip(np.searchsorted(times, time) - 1,
                            0, len(times) - 2))
            span = times[k + 1] - times[k]
            f = 0.0 if span == 0 else (time - times[k]) / span
            f = float(np.clip(f, 0, 1))
            if channel['target']['path'] == 'rotation':
                value = _slerp(values[k], values[k + 1], f)
            else:
                value = values[k] * (1 - f) + values[k + 1] * f
            over.setdefault(channel['target']['node'], {})[
                channel['target']['path']] = value
        cache = {}

        def world(i):
            if i in cache:
                return cache[i]
            node = gltf['nodes'][i]
            o = over.get(i, {})
            m = _quat_matrix(o.get('rotation',
                                   node.get('rotation',
                                            [0, 0, 0, 1])))
            m[:3, :3] *= np.array(o.get('scale',
                                        node.get('scale',
                                                 [1, 1, 1])))
            m[:3, 3] = o.get('translation',
                             node.get('translation', [0, 0, 0]))
            if i in parent:
                m = world(parent[i]) @ m
            cache[i] = m
            return m

        return {i: world(i) for i in range(len(gltf['nodes']))}

    # clip -> (ângulo-alvo mínimo, máximo) da asa em graus:
    # batida ampla no plano horizontal; planeio em V leve.
    # Build 57: com a ponta 2x mais longe, o arco angular
    # da batida encurta (-34°..44° -> 4°..36°): o curso da
    # ponta continua amplo em metros, mas ela não varre
    # 0,6 m abaixo do corpo/chão decolando nem sobe em V
    # fechado — asa grande bate mais raso, como albatroz.
    WING_REMAP = {'Fly Flap': (4.0, 36.0),
                  'Take Off': (4.0, 36.0),
                  'Land': (4.0, 36.0),
                  'Fly Glide': (8.0, 20.0)}
    wing_corrected = {}
    for clip_name, (phi_lo, phi_hi) in WING_REMAP.items():
        anim = next(a for a in gltf['animations']
                    if a['name'] == clip_name)
        for side, suffix in [(1, '_l'), (-1, '_r')]:
            sh_name = f'shoulder{suffix}'
            sh_node = joint_nodes[joint_names.index(sh_name)]
            tip_node = joint_nodes[
                joint_names.index(f'wing_tip{suffix}')]
            channel = next(
                ch for ch in anim['channels']
                if ch['target']['node'] == sh_node
                and ch['target']['path'] == 'rotation')
            sampler = anim['samplers'][channel['sampler']]
            times = accessor(sampler['input']).ravel().astype(float)
            values = accessor(sampler['output']).astype(float)
            corrected = values.copy()
            for ki, time in enumerate(times):
                world = _clip_world(anim, float(time))
                sh = world[sh_node][:3, 3]
                tip = world[tip_node][:3, 3]
                alpha = math.degrees(math.atan2(
                    tip[1] - sh[1], side * (tip[0] - sh[0])))
                # remapeia o ângulo medido do AFK (-20°..110°)
                # pra faixa alvo, preservando fase/easing
                u = np.clip((alpha + 20.0) / 130.0, 0, 1)
                phi = phi_lo + u * (phi_hi - phi_lo)
                delta = math.radians(side * (phi - alpha))
                q_z = np.array([0, 0, math.sin(delta / 2),
                                math.cos(delta / 2)])
                q_parent = _quat_from_matrix(
                    world[parent[sh_node]][:3, :3])
                q_parent_inv = q_parent * np.array([-1, -1, -1, 1])
                q_local = _quat_mul(
                    q_parent_inv,
                    _quat_mul(q_z,
                              _quat_mul(q_parent, values[ki])))
                corrected[ki] = q_local / np.linalg.norm(q_local)
            wing_corrected[(clip_name, sh_name)] = corrected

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
                # build 56: ombro com o ângulo da asa remapeado
                # pra batida no plano horizontal (ver acima)
                if (clip_name, joint_name) in wing_corrected:
                    values = wing_corrected[
                        (clip_name, joint_name)].copy()
                # Correções medidas nos clips AFK: o rabo arrasta
                # ~20 cm abaixo do chão nos clips de chão (+22°
                # local levanta a cadeia) e a asa do Idle/Walk
                # fica meio aberta (ombro Z24 + wing_1 Y18 fecha
                # junto ao corpo). Build 57: a asa 2x dobrada
                # esparramava pelo chão com só isso (span Idle
                # 1,69 m, ponta atrás do rabo arrastando); o
                # tuck extra wing_1 Z±30° levanta a asa dobrada
                # atrás das costas (span Idle ~1,15 m, ponta
                # sem afundar abaixo da sola).
                clip_offsets = {}
                if clip_name in ('Idle', 'Walk', 'Take Off', 'Land'):
                    clip_offsets['tail_1'] = [((1, 0, 0), 22)]
                if clip_name in ('Idle', 'Walk'):
                    clip_offsets.update({
                        'shoulder_l': [((0, 0, 1), 24)],
                        'shoulder_r': [((0, 0, 1), -24)],
                        'wing_1_l': [((0, 1, 0), -18),
                                     ((0, 0, 1), 30)],
                        'wing_1_r': [((0, 1, 0), 18),
                                     ((0, 0, 1), -30)]})
                for axis, degrees in clip_offsets.get(
                        joint_name, []):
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
                 'Fly Flap/Fly Glide/Take Off/Land) -> asa 2x '
                 'bake na malha (envergadura 2x, corda 1,45x, '
                 'build 57) -> decimação cluster preservando '
                 'pesos, UV contínuo por charts + textura '
                 'pintada embutida (3 tiles)'}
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
