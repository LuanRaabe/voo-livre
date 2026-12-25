#!/usr/bin/env python3
"""Aves e pedestre (builds 30-31): retopologia por decimação
controlada (cluster de vértices com média de atributos) dos
modelos originais aprovados, em vez de forma nova — a silhueta,
os pesos de skin (builds 20/21), os clips do AFK e a pisada
corrigida (build 25) são os mesmos; só cai a contagem de
triângulos e a pintura vira UV+atlas. Build 31 corrige a pintura
orgânica: ave usa uma célula do atlas por face (sem interpolar
UV entre cores distantes), o pedestre mantém o índice da face
original ao deduplicar triângulos (sem deslocar as classes) e a
decimação separa clusters por osso dominante (sem diluir os
pesos da asa direita — a "asa quebrada" vista pelo Luan).
Entrada: JSON em referencias/*.json.gz.b64, exportado dos dados
embutidos da build 29 (verts/cores/união/pesos das aves;
verts/classes/joints/clips do pedestre AFK).
"""
import base64
import heapq
import json
import math
import struct
from array import array
from pathlib import Path

import numpy as np
from PIL import Image

from glblib import GRID, GlbWriter, shade

# Entradas versionadas em referencias/ (gzip+base64, como os GLBs
# originais): exportadas dos dados embutidos da build 29 antes da
# remoção. /tmp tem prioridade pra iteração local.
import gzip as _gzip
_REF = Path(__file__).resolve().parents[2] / 'referencias'


def load_input(name):
    tmp = Path('/tmp') / name
    if tmp.exists():
        return json.loads(tmp.read_text())
    enc = (_REF / (name + '.gz.b64')).read_bytes()
    return json.loads(_gzip.decompress(base64.b64decode(enc)))


def smooth_normals(verts, tris):
    acc = np.zeros_like(verts)
    a, b, c = verts[tris[:, 0]], verts[tris[:, 1]], verts[tris[:, 2]]
    n = np.cross(b - a, c - a)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    n = n / np.maximum(ln, 1e-12)
    for k in range(3):
        np.add.at(acc, tris[:, k], n)
    ln = np.linalg.norm(acc, axis=1, keepdims=True)
    return acc / np.maximum(ln, 1e-12)


def cluster_decimate(verts, tris, cell, attrs, partition=None):
    """Agrupa vértices em células cúbicas; posição/atributos viram a
    média do cluster. Devolve (verts, tris, attrs, mapa orig->novo).
    Iterar `cell` até a contagem alvo é responsabilidade do chamador.

    Build 31 (asa quebrada): `partition` separa clusters por osso
    dominante. Sem isso, a célula espacial misturava vértices da
    asa direita com corpo/outras superfícies próximas, diluía os
    pesos de skin e a asa animava espetada enquanto a esquerda
    dobrava limpa. Vértices de ossos dominantes diferentes nunca
    viram o mesmo vértice decimado.
    """
    keys = np.floor(verts / cell).astype(np.int64)
    # chave única por célula (+ partição, quando houver)
    offset = keys.min(axis=0)
    dims = keys.max(axis=0) - offset + 1
    code = ((keys[:, 0] - offset[0]) * dims[1] * dims[2]
            + (keys[:, 1] - offset[1]) * dims[2]
            + (keys[:, 2] - offset[2]))
    if partition is not None:
        partition = np.asarray(partition, dtype=np.int64)
        code = code * (int(partition.max()) + 1) + partition
    uniq, inverse = np.unique(code, return_inverse=True)
    n = len(uniq)
    new_verts = np.zeros((n, 3))
    counts = np.bincount(inverse, minlength=n).astype(float)
    for j in range(3):
        new_verts[:, j] = np.bincount(
            inverse, weights=verts[:, j], minlength=n) / counts
    new_attrs = {}
    for name, arr in attrs.items():
        out = np.zeros((n, arr.shape[1]))
        for j in range(arr.shape[1]):
            out[:, j] = np.bincount(
                inverse, weights=arr[:, j], minlength=n) / counts
        new_attrs[name] = out
    new_tris = inverse[tris]
    keep = ((new_tris[:, 0] != new_tris[:, 1])
            & (new_tris[:, 1] != new_tris[:, 2])
            & (new_tris[:, 0] != new_tris[:, 2]))
    kept_source = np.flatnonzero(keep)
    new_tris = new_tris[keep]
    # Remove triângulos duplicados (mesma orientação) guardando o
    # índice da face original de cada sobrevivente. Sem isso, os
    # metadados por face (classe de roupa do pedestre) deslocam
    # depois da primeira duplicata removida.
    seen = set()
    rows = []
    source_rows = []
    for source_idx, t in zip(kept_source, new_tris):
        key = tuple(t)
        if key in seen:
            continue
        seen.add(key)
        rows.append(t)
        source_rows.append(source_idx)
    return (new_verts, np.array(rows, dtype=np.int64), new_attrs,
            inverse, np.array(source_rows, dtype=np.int64))


def decimate_to(verts, tris, target, attrs, lo=0.004, hi=0.3,
                partition=None):
    """Busca binária do tamanho de célula pra ~target triângulos."""
    best = None
    for _ in range(24):
        cell = (lo + hi) / 2
        out = cluster_decimate(verts, tris, cell, attrs, partition)
        count = len(out[1])
        if best is None or abs(count - target) < abs(len(best[1]) - target):
            best = out
        if count > target:
            lo = cell
        else:
            hi = cell
        if abs(count - target) < target * 0.03:
            break
    return best


def top4_weights(full):
    """full: (n, nb) -> joints (n,4) uint8, weights (n,4) normalizado."""
    n, nb = full.shape
    idx = np.argsort(-full, axis=1)[:, :4]
    w = np.take_along_axis(full, idx, axis=1)
    w = np.where(w > 1e-4, w, 0)
    s = w.sum(axis=1, keepdims=True)
    w = np.where(s > 0, w / np.maximum(s, 1e-9), 0)
    empty = s[:, 0] <= 0
    w[empty, 0] = 1
    idx[empty, 0] = 0
    return idx.astype(np.uint8), w


def color_atlas(colors, max_colors=192):
    """Quantiza cores numa paleta do atlas 256² (grade 16×16).
    Devolve (png_bytes, uv_por_item, atribuição, nº de cores).
    Quem chama decide se o item é vértice ou face; nas aves é a
    face, pra nenhum triângulo interpolar UV entre células
    distantes do atlas (build 31)."""
    # histograma em cubos 4 bits/canal + média real por cubo
    q = (colors // 16).astype(np.int64)
    code = q[:, 0] * 256 + q[:, 1] * 16 + q[:, 2]
    uniq, inverse, counts = np.unique(
        code, return_inverse=True, return_counts=True)
    means = np.zeros((len(uniq), 3))
    for j in range(3):
        means[:, j] = np.bincount(
            inverse, weights=colors[:, j].astype(float),
            minlength=len(uniq)) / counts
    if len(uniq) > max_colors:
        # funde os cubos menos frequentes no vizinho mais próximo
        order = np.argsort(-counts)
        keep = order[:max_colors]
        palette = means[keep]
        # cada vértice -> cor de paleta mais próxima
        d = ((colors[:, None, :].astype(float) - palette[None, :, :]) ** 2
             ).sum(axis=2)
        assign = np.argmin(d, axis=1)
    else:
        palette = means
        remap = {old: i for i, old in enumerate(range(len(uniq)))}
        assign = inverse
    img = Image.new('RGB', (256, 256), (52, 58, 64))
    px = img.load()
    for i, c in enumerate(palette):
        col, row = i % GRID, i // GRID
        for y in range(row * 16, (row + 1) * 16):
            for x in range(col * 16, (col + 1) * 16):
                px[x, y] = tuple(int(round(v)) for v in c)
    from io import BytesIO
    buf = BytesIO()
    img.save(buf, 'PNG', optimize=True)
    uv = np.stack([((assign % GRID) + 0.5) / GRID,
                   ((assign // GRID) + 0.5) / GRID], axis=1)
    return buf.getvalue(), uv, assign, len(palette)


def mat_inverse_bind(pivots, parents):
    """inverseBindMatrices (column-major) da hierarquia de pivôs sem
    rotação de repouso: mundo = soma dos pivôs ancestrais."""
    world = []
    for i, p in enumerate(pivots):
        if parents[i] < 0:
            world.append(np.array(p, dtype=float))
        else:
            world.append(world[parents[i]] + np.array(p, dtype=float))
    out = []
    for w in world:
        m = np.eye(4)
        m[:3, 3] = -w
        out.append(m.T.flatten())  # column-major
    return np.array(out), world


BIRD_PARENTS = {'body': -1, 'head': 0, 'wingRInner': 0, 'wingROuter': 2,
                'wingLInner': 0, 'wingLOuter': 4, 'tail': 0,
                'legR': 0, 'legL': 0}


def build_bird(name, target=2800):
    data = load_input(f'bird-{name}.json')
    verts = np.array(data['verts']).reshape(-1, 3)
    colors = np.array(data['colors']).reshape(-1, 3)
    tris = np.array(data['tris']).reshape(-1, 3)
    bones = data['bones']
    nb = len(bones)
    full = np.zeros((len(verts), nb))
    widx = np.array(data['weightIdx']).reshape(-1, 4)
    wval = np.array(data['weights']).reshape(-1, 4)
    for k in range(4):
        np.add.at(full, (np.arange(len(verts)), widx[:, k]), wval[:, k])
    before = len(tris)
    nv, nt, attrs, _inv, _source = decimate_to(
        verts, tris, target,
        {'colors': colors.astype(float), 'weights': full},
        partition=full.argmax(axis=1))
    base_normals = smooth_normals(nv, nt)
    # Pintura por face (build 31): a cor média dos 3 vértices vira
    # uma célula do atlas e os 3 cantos usam o MESMO UV. Na build
    # 30 cada vértice tinha sua célula e o triângulo interpolava
    # UV atravessando o atlas, gerando manchas arco-íris.
    face_colors = np.clip(attrs['colors'][nt].mean(axis=1), 0, 255)
    png, face_uv, face_assign, npal = color_atlas(face_colors)
    joints, weights = top4_weights(attrs['weights'])
    # AO assado: parte baixa do corpo/ventre mais escura
    base_ao = np.clip(0.78 + 0.22 * (nv[:, 1] + 0.9) / 1.8, 0.7, 1.0)
    # Cantos deduplicados por (vértice, célula da face): normais
    # suaves e pesos de skin continuam os do vértice original.
    corner_map = {}
    pos, normals, uv, ao, joint_list, weight_list, index = [], [], [], [], [], [], []
    for t_i, t in enumerate(nt):
        for vi in t:
            key = (int(vi), int(face_assign[t_i]))
            ci = corner_map.get(key)
            if ci is None:
                ci = len(pos)
                corner_map[key] = ci
                pos.append(nv[vi])
                normals.append(base_normals[vi])
                uv.append(face_uv[t_i])
                ao.append(base_ao[vi])
                joint_list.append(joints[vi])
                weight_list.append(weights[vi])
            index.append(ci)
    pos = np.array(pos)
    normals = np.array(normals)
    ao = np.array(ao)
    pivots = [data['pivots'][b] for b in bones]
    parents = [BIRD_PARENTS[b] for b in bones]
    # pivôs locais: outer é relativo ao inner (como no código atual)
    local = []
    for i, b in enumerate(bones):
        if parents[i] >= 0 and 'Outer' in b:
            local.append([pivots[i][j] - pivots[parents[i]][j]
                          for j in range(3)])
        else:
            local.append(list(pivots[i]))
    ibm, _world = mat_inverse_bind(local, parents)
    w = GlbWriter(png)
    mesh_idx, tris_out = w.add_mesh(
        name, [tuple(p) for p in pos], [tuple(p) for p in normals],
        [tuple(p) for p in uv], list(ao), index,
        joints=[tuple(int(j) for j in row) for row in joint_list],
        weights=[tuple(float(x) for x in row) for row in weight_list],
        quantized=False)
    # nós: malha + ossos (hierarquia dos pivôs)
    bone_nodes = []
    for i, b in enumerate(bones):
        bone_nodes.append(w.add_node(b, translation=local[i]))
    for i, b in enumerate(bones):
        if parents[i] >= 0:
            parent_node = w.nodes[bone_nodes[parents[i]]]
            parent_node.setdefault('children', []).append(bone_nodes[i])
    ibm_view = w.add_view(ibm.astype('<f4').tobytes())
    ibm_acc = w.add_accessor(ibm_view, 5126, nb, 'MAT4')
    w.skins.append({'name': name + '-skin', 'joints': bone_nodes,
                    'inverseBindMatrices': ibm_acc,
                    'skeleton': bone_nodes[0]})
    mesh_node = w.add_node(name, mesh=mesh_idx, skin=0,
                           children=[bone_nodes[0]])
    w.extras = {'build': 31, 'tris': tris_out, 'drawCalls': 1,
                'atlas': f'256x256 paleta por face ({npal} cores)',
                'ao': 'COLOR_0 assado por vértice',
                'bones': bones, 'variantBandRows': 0,
                'route': f'decimação cluster {before} -> {tris_out} tri, '
                         'pesos de skin originais mediados, '
                         'pintura por face sem interpolar UV'}
    return w, mesh_node, {'tris': tris_out, 'before': before,
                          'verts': len(pos), 'drawCalls': 1,
                          'variantBandRows': 0}


# ---------------------------------------------------------------- pedestre
PED_VARIANTS = [
    dict(shirt=0x2ea84f, shorts=0x2470c8, skin=0xe0a878, hair=0x3a2618, flipflop=0x1f6fd0),
    dict(shirt=0xd95f4b, shorts=0x3a465e, skin=0xf1c27d, hair=0x111111, flipflop=0xd95f4b),
    dict(shirt=0x5b7fa6, shorts=0xe8e2d4, skin=0x8d5524, hair=0x111111, flipflop=0x5b7fa6),
    dict(shirt=0xe3b34c, shorts=0x3f8f83, skin=0xc68642, hair=0x4a3220, flipflop=0xe3b34c),
    dict(shirt=0x3f8f83, shorts=0x5a4a3a, skin=0xffdbac, hair=0x8a6844, flipflop=0x3f8f83),
    dict(shirt=0xe08a4c, shorts=0x2470c8, skin=0xe0ac69, hair=0x2b2118, flipflop=0xe08a4c),
    dict(shirt=0x8a7bb8, shorts=0x3a465e, skin=0xf1c27d, hair=0xd9d9d9, flipflop=0x8a7bb8),
    dict(shirt=0xc96f8a, shorts=0x707880, skin=0xc68642, hair=0x111111, flipflop=0xc96f8a),
    dict(shirt=0x2ea84f, shorts=0xe3b34c, skin=0x8d5524, hair=0x111111, flipflop=0x2ea84f),
    dict(shirt=0xf2f0e8, shorts=0xd95f4b, skin=0xe0a878, hair=0x4a3220, flipflop=0xd95f4b),
    dict(shirt=0x4aa88f, shorts=0x3a465e, skin=0xffdbac, hair=0x2b2118, flipflop=0x4aa88f),
    dict(shirt=0xdd7a52, shorts=0x3f8f83, skin=0x8d5524, hair=0x111111, flipflop=0xdd7a52),
]
# linhas do atlas por classe repintável (faixa de variantes, 12 colunas)
PED_CLASS_ROWS = {'shirt': 0, 'shirtDark': 1, 'shorts': 2, 'shortsDark': 3,
                  'skin': 4, 'skinDark': 5, 'hair': 6, 'flipflop': 7,
                  'emblem': 8, 'emblemCore': 9}
PED_FIXED = {'dark': 0x2b2118, 'teeth': 0xffffff, 'eye': 0x2b2118}
# Build 38 — marcha humana + textura suave do pedestre.
# Diagnóstico medido (simulação de skinning do GLB build 37):
# o calcanhar da sola era pesado 77–100% no osso calf (auto-skin
# do afk.ai num corpo chibi com o tornozelo no meio do pé), então
# a dorsiflexão da build 25 levantava só a ponta e o calcanhar
# seguia a canela: andado digitígrado ("minotauro"), calcanhar a
# 13–25 cm do chão em contato. Além disso a passada era curta
# (span do pé 0,30 m, velocidade natural ~0,35 m/s) contra
# translação de rua de 1,1–2,1 m/s com cadência limitada a 2,4×:
# o pé patinava ~1 m/s. Correção assada no GLB (debug = jogo):
# re-skin do pé (sola inteira em foot/ball), amplitude de coxa
# maior e joelho contido, tronco ereto, braço centrado e
# grounding por fase na translação da pelvis. O runtime só casa
# a cadência com a velocidade da rua (PED_CLIP_SPEED).
PED_SCALE = 1.73 / 1.987 * 0.95          # igual pedestrianModel.ts
PED_Y_OFFSET = 0.998 * PED_SCALE + 0.105
# fator = extrapola a rotação a partir do repouso; offset = graus
# em X local pós-multiplicados (pitch). Só clips de marcha/idle.
PED_GAIT = {
    'Walk': dict(thigh=1.75, calf=0.72, foot=-10, arm=14),
    'Walk_Female': dict(thigh=1.60, calf=0.80, foot=-8, arm=14,
                        spine=8),
    'Jog': dict(thigh=1.35, calf=0.88, foot=-6, arm=10, spine=-8),
    'Idle_A': dict(foot=-12),
    'Idle_Subtle': dict(foot=-12),
    'Idle_TalkingPhone': dict(foot=-12),
    'Sitting_Idle': dict(foot=-6),
    'Rest Pose': dict(),
}
PED_GROUNDED = {'Walk', 'Walk_Female', 'Jog', 'Idle_A',
                'Idle_Subtle', 'Idle_TalkingPhone', 'Rest Pose'}


def _qmul(a, b):
    x1, y1, z1, w1 = a
    x2, y2, z2, w2 = b
    return np.array([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                     w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                     w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
                     w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])


def _slerp(a, b, t):
    d = float(np.dot(a, b))
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        r = a + t * (b - a)
        return r / np.linalg.norm(r)
    th = math.acos(max(-1.0, min(1.0, d)))
    s = math.sin(th)
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / s


def _quat_mat(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w),
         2 * (x * z + y * w), 0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
         2 * (y * z - x * w), 0],
        [2 * (x * z - y * w), 2 * (y * z + x * w),
         1 - 2 * (x * x + y * y), 0],
        [0, 0, 0, 1]], dtype=float)


def ped_gradient_atlas(rows):
    """Atlas 512² do pedestre (build 38): mesma grade 16×16 e
    faixa de variantes (coluna = roupa, deslocar U troca), mas
    cada célula é pintada com gradiente de verdade — luz no topo,
    sombra embaixo, detalhe por classe (tecido, mechas, emblema
    radial, brilho do olho). O UV é contínuo dentro da célula
    (ped_uv), então a cor interpola suave pela superfície em vez
    de um ponto chapado por triângulo (builds 30–37: 12 UVs
    distintos no arquivo inteiro)."""
    from PIL import ImageDraw
    size, cell = 512, 32
    img = Image.new('RGB', (size, size), (52, 58, 64))
    px = img.load()

    def rgb(c):
        return ((c >> 16) & 255, (c >> 8) & 255, c & 255)

    def paint(col, row, base, kind):
        br, bg, bb = rgb(base)
        for yy in range(cell):
            v = yy / (cell - 1)          # 0 topo, 1 base da célula
            for xx in range(cell):
                u = xx / (cell - 1)
                # luz cilíndrica: centro claro, bordas (laterais
                # do corpo) mais escuras
                k = 1.16 - 0.42 * v - 0.20 * abs(u - 0.5) * 2
                if kind in ('shirt', 'shirtDark'):
                    k *= 1.0 + 0.035 * math.sin(v * 44)   # tecido
                    if v > 0.88:
                        k *= 0.82                          # barra
                elif kind in ('shorts', 'shortsDark'):
                    k *= 1.0 + 0.03 * math.sin(u * 40)
                    if v > 0.9:
                        k *= 0.85
                elif kind == 'hair':
                    k = 1.28 - 0.55 * v - 0.14 * abs(u - 0.5) * 2
                    k *= 1.0 + 0.10 * math.sin((u * 3 + v) * 22)
                elif kind in ('skin', 'skinDark'):
                    k = 1.13 - 0.30 * v - 0.16 * abs(u - 0.5) * 2
                elif kind == 'flipflop':
                    k = 1.12 - 0.38 * v
                    if 0.42 < v < 0.58:
                        k *= 1.18                          # tira
                elif kind in ('emblem', 'emblemCore'):
                    d = math.hypot(u - 0.5, v - 0.5) * 2
                    k = 1.22 - 0.45 * d
                    if kind == 'emblem' and d > 0.82:
                        k *= 0.8                           # anel
                elif kind == 'eye':
                    d = math.hypot(u - 0.38, v - 0.32)
                    k = 0.55 + 2.4 * math.exp(-d * d * 38)  # brilho
                elif kind == 'teeth':
                    k = 1.0 - 0.18 * v
                px[col * cell + xx, row * cell + yy] = tuple(
                    max(0, min(255, round(c * k))) for c in (br, bg, bb))

    kinds = sorted(PED_CLASS_ROWS, key=PED_CLASS_ROWS.get)
    for row, colors in enumerate(rows):
        for col, color in enumerate(colors):
            paint(col, row, color, kinds[row])
    for col, (name, color) in enumerate(PED_FIXED.items()):
        paint(col, len(rows), color, name)
    from io import BytesIO
    buf = BytesIO()
    img.save(buf, 'PNG', optimize=True)
    return buf.getvalue()


def ped_uv(p, cls, y_ranges):
    """UV contínuo dentro da célula da classe (build 38): U pelo
    ângulo ao redor do corpo (frente/costas no centro claro da
    célula, laterais nas bordas escuras), V pela altura dentro da
    faixa da classe. Emblema usa x/y locais (gradiente radial)."""
    if cls in PED_CLASS_ROWS:
        row = PED_CLASS_ROWS[cls]
        col = 0
    else:
        row = len(PED_CLASS_ROWS)
        col = list(PED_FIXED).index(cls)
    if cls in ('emblem', 'emblemCore'):
        u_loc = 0.5 + max(-0.42, min(0.42, p[0] * 1.7))
        t = (p[1] - y_ranges[cls][0]) / max(
            y_ranges[cls][1] - y_ranges[cls][0], 1e-6)
        v_loc = 0.92 - 0.84 * max(0.0, min(1.0, t))
    elif cls == 'eye':
        u_loc = 0.5 + max(-0.4, min(0.4, p[0] * 1.2))
        v_loc = 0.5 - max(-0.4, min(0.4, (p[1] - 0.37) * 2.2))
    else:
        ang = math.atan2(p[0], p[2]) if abs(p[0]) + abs(p[2]) > 1e-6 else 0
        u_loc = 0.5 + 0.42 * math.sin(ang)
        lo, hi = y_ranges.get(cls, (-1.0, 1.0))
        t = (p[1] - lo) / max(hi - lo, 1e-6)
        v_loc = 0.92 - 0.84 * max(0.0, min(1.0, t))
    return ((col + u_loc) / 16, (row + v_loc) / 16)


def _b64arr(b64, code):
    a = array(code)
    a.frombytes(base64.b64decode(b64))
    return np.array(a)


def build_pedestrian(target=2200):
    data = load_input('ped.json')
    verts = _b64arr(data['vertsB64'], 'h').reshape(-1, 3) / 4000.0
    tris = _b64arr(data['indexB64'], 'H').reshape(-1, 3).astype(np.int64)
    classes = np.frombuffer(base64.b64decode(data['classB64']),
                            dtype=np.uint8)
    joints0 = np.frombuffer(base64.b64decode(data['jointsB64']),
                            dtype=np.uint8).reshape(-1, 4)
    weights0 = np.frombuffer(base64.b64decode(data['weightsB64']),
                             dtype=np.uint8).reshape(-1, 4).astype(float)
    weights0 /= np.maximum(weights0.sum(axis=1, keepdims=True), 1)
    bones = data['bones']
    nb = len(bones)
    full = np.zeros((len(verts), nb))
    for k in range(4):
        np.add.at(full, (np.arange(len(verts)), joints0[:, k]),
                  weights0[:, k])
    before = len(tris)
    nv, nt, attrs, inverse, source_rows = decimate_to(
        verts, tris, target, {'weights': full},
        partition=full.argmax(axis=1))
    # Classe da face original de cada triângulo sobrevivente.
    # Build 31: usar o índice fonte exato — a máscara de faces
    # não degeneradas desalinhava depois de remover duplicatas e
    # pintava pele/cabelo/roupa nas faces erradas.
    kept_classes = classes[source_rows]
    # Re-skin do pé (build 38): abaixo do tornozelo a sola inteira
    # pertence a foot/ball (calcanhar incluso), com blend pra calf
    # só no topo do pé. Sem isto o calcanhar seguia a canela e o
    # pedestre andava na ponta do pé feito minotauro.
    bone_idx = {b[0]: i for i, b in enumerate(bones)}
    wfull = attrs['weights']
    for side in 'lr':
        fj = bone_idx['foot_' + side]
        bj = bone_idx['ball_' + side]
        cj = bone_idx['calf_' + side]
        m = ((nv[:, 0] > 0) if side == 'l' else (nv[:, 0] < 0)) \
            & (nv[:, 1] < -0.80)
        for i in np.flatnonzero(m):
            y, z = nv[i, 1], nv[i, 2]
            bw = min(1.0, max(0.0, (z - 0.02) / 0.16)) * 0.85
            cw = min(1.0, max(0.0, (y + 0.90) / 0.10)) * 0.55
            fw = max(0.0, 1.0 - bw - cw)
            wfull[i, :] = 0
            wfull[i, fj] = fw
            wfull[i, bj] = bw
            wfull[i, cj] = cw
            wfull[i] /= wfull[i].sum()
    # deduplica cantos por (vértice, classe) como o runtime antigo
    corner_map = {}
    pos, cls_list, joint_list, weight_list, index = [], [], [], [], []
    joints, weights = top4_weights(attrs['weights'])
    for t_i, t in enumerate(nt):
        for vi in t:
            key = (int(vi), int(kept_classes[t_i]))
            ci = corner_map.get(key)
            if ci is None:
                ci = len(pos)
                corner_map[key] = ci
                pos.append(nv[vi])
                cls_list.append(int(kept_classes[t_i]))
                joint_list.append(joints[vi])
                weight_list.append(weights[vi])
            index.append(ci)
    pos = np.array(pos)
    # normais suaves por posição (cantos da mesma posição compartilham)
    base_normals = smooth_normals(nv, nt)
    normals = np.array([base_normals[vi] for (vi, _c) in
                        sorted(corner_map, key=lambda k: corner_map[k])])
    # atlas com gradiente (build 38): faixa de variantes + fixas
    rows = []
    for cls in sorted(PED_CLASS_ROWS, key=PED_CLASS_ROWS.get):
        colors = []
        for v in PED_VARIANTS:
            green = v['shirt'] == 0x2ea84f
            if cls == 'shirt':
                colors.append(v['shirt'])
            elif cls == 'shirtDark':
                colors.append(shade(v['shirt'], 0.82))
            elif cls == 'shorts':
                colors.append(v['shorts'])
            elif cls == 'shortsDark':
                colors.append(shade(v['shorts'], 0.82))
            elif cls == 'skin':
                colors.append(v['skin'])
            elif cls == 'skinDark':
                colors.append(shade(v['skin'], 0.85))
            elif cls == 'hair':
                colors.append(v['hair'])
            elif cls == 'flipflop':
                colors.append(v['flipflop'])
            elif cls == 'emblem':
                colors.append(0xf7d117 if green else shade(v['shirt'], 1.35))
            elif cls == 'emblemCore':
                colors.append(0x2456a6 if green else 0xf7f3e8)
        rows.append(colors)
    atlas_png = ped_gradient_atlas(rows)
    palette_names = [p['name'] for p in data['palette']]
    cls_names = [palette_names[ci] for ci in cls_list]
    ao = np.clip(0.8 + 0.2 * (pos[:, 1] + 1.0) / 2.0, 0.72, 1.0)

    # olhos e sobrancelhas como geometria skinned no osso head
    head_idx = next(i for i, b in enumerate(bones) if b[0] == 'head')
    # matriz de mundo do head (olhos/sobrancelhas vêm em espaço local
    # do osso; a geometria skinned precisa nascer em espaço do modelo)
    def _qm(q):
        x, y, z, w = q
        return np.array([
            [1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 0],
            [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 0],
            [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y), 0],
            [0, 0, 0, 1]], dtype=float)
    _world = []
    for i, b in enumerate(bones):
        m = _qm(b[5:9]); m[:3, 3] = b[2:5]
        if b[1] >= 0:
            m = _world[b[1]] @ m
        _world.append(m)
    head_world = _world[head_idx]
    extra_pos, extra_nor, extra_cls, extra_ao = [], [], [], []
    extra_j, extra_w, extra_idx = [], [], []

    def add_ellipsoid(center, radii, quat, cls_name):
        # transforma local do pipeline (posição+quaternion no head);
        # aqui gera em espaço do modelo: aplica só a rotação ao redor
        # do centro (o centro já vem em espaço do modelo).
        qx, qy, qz, qw = quat
        R = np.array([
            [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw),
             2 * (qx * qz + qy * qw)],
            [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz),
             2 * (qy * qz - qx * qw)],
            [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw),
             1 - 2 * (qx * qx + qy * qy)]])
        seg, rings = 9, 6
        base = len(extra_pos)
        for j in range(rings + 1):
            phi = j / rings * math.pi
            for i in range(seg):
                th = i / seg * 2 * math.pi
                p = np.array([radii[0] * math.sin(phi) * math.cos(th),
                              radii[1] * math.cos(phi),
                              radii[2] * math.sin(phi) * math.sin(th)])
                wp4 = head_world @ np.append(R @ p + np.array(center), 1)
                wp = wp4[:3]
                n = head_world[:3, :3] @ (R @ (p / np.array(radii)))
                n = n / (np.linalg.norm(n) or 1)
                extra_pos.append(wp)
                extra_nor.append(n)
                extra_cls.append(cls_name)
                extra_ao.append(1.0)
                extra_j.append([head_idx, 0, 0, 0])
                extra_w.append([1.0, 0, 0, 0])
        for j in range(rings):
            for i in range(seg):
                a = base + j * seg + i
                b = base + j * seg + (i + 1) % seg
                c = base + (j + 1) * seg + i
                d = base + (j + 1) * seg + (i + 1) % seg
                extra_idx.extend([a, c, b, b, c, d])

    for e in data['eyes']:
        add_ellipsoid(e[:3], (0.046, 0.064, 0.028), e[3:], 'eye')
    for e in data['brows']:
        add_ellipsoid(e[:3], (0.055, 0.012, 0.014), e[3:], 'hair')
    offset = len(pos)
    pos = np.vstack([pos, np.array(extra_pos)])
    normals = np.vstack([normals, np.array(extra_nor)])
    cls_names = cls_names + extra_cls
    ao = np.concatenate([ao, np.array(extra_ao)])
    # UV contínuo por vértice dentro da célula da classe (build 38)
    y_ranges = {}
    for cls in set(cls_names):
        ys = pos[[i for i, c in enumerate(cls_names) if c == cls], 1]
        y_ranges[cls] = (float(ys.min()), float(ys.max()))
    uv = [ped_uv(pos[i], cls_names[i], y_ranges)
          for i in range(len(pos))]
    # COLOR_0 = AO × tint suave (bochecha rosada, variação do cabelo)
    colors = []
    for i in range(len(pos)):
        r = gch = bch = float(ao[i])
        if cls_names[i] in ('skin', 'skinDark'):
            d = math.hypot(abs(pos[i, 0]) - 0.30, pos[i, 1] - 0.22,
                           pos[i, 2] - 0.30)
            blush = max(0.0, 1.0 - d / 0.22) * 0.35
            r *= 1.0 + blush * 0.55
            gch *= 1.0 - blush * 0.25
            bch *= 1.0 - blush * 0.30
        colors.append((min(1.0, r), min(1.0, gch), min(1.0, bch)))
    joint_list = joint_list + extra_j
    weight_list = weight_list + extra_w
    index = index + [i + offset for i in extra_idx]

    # esqueleto + inverseBindMatrices a partir da tabela de ossos
    parents = [b[1] for b in bones]

    def quat_mat(q):
        x, y, z, w = q
        return np.array([
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
            [0, 0, 0, 1]], dtype=float)
    world_mats = []
    for i, b in enumerate(bones):
        m = quat_mat(b[5:9])
        m[:3, 3] = b[2:5]
        if parents[i] >= 0:
            m = world_mats[parents[i]] @ m
        world_mats.append(m)
    ibm = np.array([np.linalg.inv(m).T.flatten() for m in world_mats])

    w = GlbWriter(atlas_png,
                  generator='voo-livre assets-pipeline (build 38)',
                  min_filter=9987)  # textura contínua: mip ligado
    mesh_idx, tris_out = w.add_mesh(
        'pedestre', [tuple(p) for p in pos],
        [tuple(p) for p in normals], uv, colors, index,
        joints=[tuple(int(j) for j in row) for row in joint_list],
        weights=[tuple(float(x) for x in row) for row in weight_list],
        quantized=False)
    bone_nodes = []
    for i, b in enumerate(bones):
        bone_nodes.append(w.add_node(
            b[0], translation=b[2:5], rotation=b[5:9]))
    for i, b in enumerate(bones):
        if parents[i] >= 0:
            w.nodes[bone_nodes[parents[i]]].setdefault(
                'children', []).append(bone_nodes[i])
    ibm_acc = w.add_accessor(w.add_view(ibm.astype('<f4').tobytes()),
                             5126, nb, 'MAT4')
    w.skins.append({'name': 'pedestre-skin', 'joints': bone_nodes,
                    'inverseBindMatrices': ibm_acc,
                    'skeleton': bone_nodes[0]})
    mesh_node = w.add_node('pedestre', mesh=mesh_idx, skin=0,
                           children=[bone_nodes[0]])

    # clips do AFK corrigidos (build 38) -> animações glTF.
    # Fatores/offsets de PED_GAIT por osso; grounding medido por
    # simulação de skinning da sola e assado na translação da
    # pelvis (eixo local z = cima). Sem correção em runtime.
    times = _b64arr(data['timesB64'], 'H').astype(float) / 1000.0
    quats = _b64arr(data['quatsB64'], 'h').astype(float) / 32767.0
    trans = _b64arr(data['transB64'], 'h').astype(float) / 1000.0
    rest_q = [np.array(b[5:9], dtype=float) for b in bones]
    rest_q = [q / np.linalg.norm(q) for q in rest_q]
    ibm_mats = [np.linalg.inv(m) for m in world_mats]
    sole_idx = np.flatnonzero(pos[:, 1] < -0.90)
    joint_arr = np.array(joint_list)
    weight_arr = np.array(weight_list, dtype=float)
    natural_speed = {}

    def corrected_clip(clip):
        """(duração, {osso: (tempos, quats)}, trans pelvis|None)"""
        gait = PED_GAIT.get(clip['name'], {})
        factor, offset = {}, {}
        for side in 'lr':
            if 'thigh' in gait:
                factor[bone_idx['thigh_' + side]] = gait['thigh']
            if 'calf' in gait:
                factor[bone_idx['calf_' + side]] = gait['calf']
            if 'foot' in gait:
                offset[bone_idx['foot_' + side]] = gait['foot']
            if 'arm' in gait:
                offset[bone_idx['upperarm_' + side]] = gait['arm']
        if 'spine' in gait:
            # spine_01 nem sempre é animado; o offset vai no 02
            offset[bone_idx['spine_02']] = gait['spine']
        rot, dur = {}, 0.0
        for bone, t_start, q_start, count in clip['rot']:
            ts = times[t_start:t_start + count].copy()
            q = quats[q_start * 4:(q_start + count) * 4].reshape(-1, 4)
            q = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True),
                               1e-9)
            if bone in factor:
                q = np.array([_slerp(rest_q[bone], row, factor[bone])
                              for row in q])
            if bone in offset:
                oq = np.array([math.sin(math.radians(offset[bone]) / 2),
                               0, 0,
                               math.cos(math.radians(offset[bone]) / 2)])
                q = np.array([_qmul(row, oq) for row in q])
            q = q / np.linalg.norm(q, axis=1, keepdims=True)
            rot[bone] = (ts, q)
            dur = max(dur, float(ts[-1]))
        tr = None
        if clip.get('trans'):
            bone, t_start, tr_start, count = clip['trans']
            tr = (bone, times[t_start:t_start + count].copy(),
                  trans[tr_start * 3:(tr_start + count) * 3]
                  .reshape(-1, 3).copy())
            dur = max(dur, float(tr[1][-1]))
        return dur, rot, tr

    def sample_rot(rot, bone, t, dur):
        if bone not in rot:
            return rest_q[bone]
        ts, q = rot[bone]
        t = t % dur if dur > 0 else 0
        i = int(np.searchsorted(ts, t)) - 1
        i = max(0, min(i, len(ts) - 2))
        u = (t - ts[i]) / max(ts[i + 1] - ts[i], 1e-9)
        return _slerp(q[i], q[i + 1], min(1.0, max(0.0, u)))

    def sample_trans(tr, t, dur):
        bone, ts, vals = tr
        t = t % dur if dur > 0 else 0
        i = int(np.searchsorted(ts, t)) - 1
        i = max(0, min(i, len(ts) - 2))
        u = min(1.0, max(0.0, (t - ts[i]) / max(ts[i + 1] - ts[i], 1e-9)))
        return vals[i] * (1 - u) + vals[i + 1] * u

    def pose_sole(dur, rot, tr, t):
        """(menor y da sola, z dos pés) em metros de mundo."""
        world = []
        for i, b in enumerate(bones):
            m = _quat_mat(sample_rot(rot, i, t, dur))
            m[:3, 3] = b[2:5]
            if tr and tr[0] == i:
                m[:3, 3] = sample_trans(tr, t, dur)
            if parents[i] >= 0:
                m = world[parents[i]] @ m
            world.append(m)
        sm = np.array([world[j] @ ibm_mats[j] for j in range(nb)])
        ph = np.hstack([pos[sole_idx],
                        np.ones((len(sole_idx), 1))])
        out = np.zeros((len(sole_idx), 3))
        for k in range(4):
            out += weight_arr[sole_idx, k:k + 1] * np.einsum(
                'nij,nj->ni', sm[joint_arr[sole_idx, k]], ph)[:, :3]
        sole_y = float(out[:, 1].min()) * PED_SCALE + PED_Y_OFFSET
        foot_z = {side: float(world[bone_idx['foot_' + side]][2, 3])
                  * PED_SCALE for side in 'lr'}
        # sola por pé (contato p/ velocidade natural)
        sole_side = {}
        for side in 'lr':
            m = (pos[sole_idx, 0] > 0) if side == 'l' \
                else (pos[sole_idx, 0] < 0)
            sole_side[side] = float(out[m, 1].min()) * PED_SCALE \
                + PED_Y_OFFSET
        return sole_y, foot_z, sole_side

    for clip in data['clips']:
        dur, rot, tr = corrected_clip(clip)
        # grounding + velocidade natural medidos no ciclo
        n_samp = 96
        sole = []
        foot_z = {'l': [], 'r': []}
        sole_side = {'l': [], 'r': []}
        for s_i in range(n_samp):
            sy, fz, ss = pose_sole(dur, rot, tr, dur * s_i / n_samp)
            sole.append(sy)
            for side in 'lr':
                foot_z[side].append(fz[side])
                sole_side[side].append(ss[side])
        if clip['name'] in ('Walk', 'Walk_Female', 'Jog'):
            vels = []
            for side in 'lr':
                z = np.array(foot_z[side])
                vel = np.abs(np.diff(np.append(z, z[0]))) / (dur / n_samp)
                contact = np.array(sole_side[side]) < 0.035
                if contact.sum() > 4:
                    vels.append(float(np.median(vel[contact])))
            natural_speed[clip['name']] = round(float(np.mean(vels)), 3)
        shift = np.zeros(n_samp)
        if clip['name'] in PED_GROUNDED:
            raw = np.array([min(0.09, max(-0.07, -sy + 0.004))
                            if sy < 0.06 else np.nan for sy in sole])
            if np.isnan(raw).all():
                raw[:] = 0
            else:  # voo (jog): interpola circular entre contatos
                idx = np.arange(n_samp)
                good = ~np.isnan(raw)
                raw = np.interp(idx, np.concatenate(
                    [idx[good] - n_samp, idx[good], idx[good] + n_samp]),
                    np.tile(raw[good], 3))
            for _ in range(3):  # suaviza circular
                raw = (np.roll(raw, 1) + 2 * raw + np.roll(raw, -1)) / 4
            shift = raw * 0.85  # grounding sem bob exagerado
        samplers, channels = [], []
        for bone, (ts, q) in rot.items():
            t_acc = w.add_accessor(
                w.add_view(ts.astype('<f4').tobytes()),
                5126, len(ts), 'SCALAR',
                minmax=([float(ts[0])], [float(ts[-1])]))
            q_acc = w.add_accessor(
                w.add_view(q.astype('<f4').tobytes()), 5126, len(ts),
                'VEC4')
            samplers.append({'input': t_acc, 'output': q_acc,
                             'interpolation': 'LINEAR'})
            channels.append({'sampler': len(samplers) - 1,
                             'target': {'node': bone_nodes[bone],
                                        'path': 'rotation'}})
        # translação da pelvis reamostrada com o grounding assado
        pelvis = bone_idx['pelvis']
        n_keys = 49
        key_t = np.linspace(0, dur, n_keys)
        key_v = []
        for t in key_t:
            if tr:
                v = sample_trans(tr, t % dur if dur else 0, dur).copy()
            else:
                v = np.array(bones[pelvis][2:5], dtype=float)
            phase = (t / dur) if dur else 0
            x = phase * n_samp
            i0 = int(x) % n_samp
            u = x - int(x)
            v[2] += (shift[i0] * (1 - u)
                     + shift[(i0 + 1) % n_samp] * u) / PED_SCALE
            key_v.append(v)
        key_v = np.array(key_v)
        t_acc = w.add_accessor(
            w.add_view(key_t.astype('<f4').tobytes()),
            5126, n_keys, 'SCALAR',
            minmax=([0.0], [float(dur)]))
        tr_acc = w.add_accessor(
            w.add_view(key_v.astype('<f4').tobytes()), 5126, n_keys,
            'VEC3')
        samplers.append({'input': t_acc, 'output': tr_acc,
                         'interpolation': 'LINEAR'})
        channels.append({'sampler': len(samplers) - 1,
                         'target': {'node': bone_nodes[pelvis],
                                    'path': 'translation'}})
        w.animations.append({'name': clip['name'], 'samplers': samplers,
                             'channels': channels})
    print('pedestre velocidade natural (m/s):', natural_speed)
    w.extras = {'build': 38, 'tris': tris_out, 'drawCalls': 1,
                'atlas': '512x512 gradiente por classe, UV contínuo, '
                         '12 roupas por coluna',
                'ao': 'COLOR_0 AO x tint por vértice',
                'variantBandRows': len(PED_CLASS_ROWS),
                'clips': [c['name'] for c in data['clips']],
                'naturalSpeed': natural_speed,
                'gait': 're-skin do pé (sola em foot/ball), passada '
                        'ampliada, tronco ereto, grounding assado',
                'route': f'decimação cluster {before} -> {tris_out} tri, '
                         'rig AFK 66 juntas, clips corrigidos e '
                         'textura suave (build 38)'}
    return w, mesh_node, {'tris': tris_out, 'before': before,
                          'verts': len(pos), 'drawCalls': 1,
                          'variantBandRows': len(PED_CLASS_ROWS),
                          'clips': [c['name'] for c in data['clips']]}
