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
    # atlas: faixa de variantes (12 roupas) + fixas
    from glblib import Atlas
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
    atlas = Atlas(rows)
    for name, color in PED_FIXED.items():
        atlas.color(name, color)
    palette_names = [p['name'] for p in data['palette']]
    uv = []
    for ci in cls_list:
        name = palette_names[ci]
        if name in PED_CLASS_ROWS:
            uv.append(atlas.uv_variant(PED_CLASS_ROWS[name]))
        else:
            uv.append(atlas.uv_fixed(name))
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
    extra_pos, extra_nor, extra_uv, extra_ao = [], [], [], []
    extra_j, extra_w, extra_idx = [], [], []

    def add_ellipsoid(center, radii, quat, uv_cell):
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
                extra_uv.append(uv_cell)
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
        add_ellipsoid(e[:3], (0.046, 0.064, 0.028), e[3:],
                      atlas.uv_fixed('eye'))
    for e in data['brows']:
        add_ellipsoid(e[:3], (0.055, 0.012, 0.014), e[3:],
                      atlas.uv_variant(PED_CLASS_ROWS['hair']))
    offset = len(pos)
    pos = np.vstack([pos, np.array(extra_pos)])
    normals = np.vstack([normals, np.array(extra_nor)])
    uv = uv + extra_uv
    ao = np.concatenate([ao, np.array(extra_ao)])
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

    w = GlbWriter(atlas.png())
    mesh_idx, tris_out = w.add_mesh(
        'pedestre', [tuple(p) for p in pos],
        [tuple(p) for p in normals], uv, list(ao), index,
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

    # clips do AFK -> animações glTF (tempos ms, quats/trans int16)
    times = _b64arr(data['timesB64'], 'H').astype(float) / 1000.0
    quats = _b64arr(data['quatsB64'], 'h').astype(float) / 32767.0
    trans = _b64arr(data['transB64'], 'h').astype(float) / 1000.0
    for clip in data['clips']:
        samplers, channels = [], []
        for bone, t_start, q_start, count in clip['rot']:
            t_acc = w.add_accessor(
                w.add_view(times[t_start:t_start + count]
                           .astype('<f4').tobytes()),
                5126, count, 'SCALAR',
                minmax=([float(times[t_start])],
                        [float(times[t_start + count - 1])]))
            q = quats[q_start * 4:(q_start + count) * 4].reshape(-1, 4)
            q = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-9)
            q_acc = w.add_accessor(
                w.add_view(q.astype('<f4').tobytes()), 5126, count, 'VEC4')
            samplers.append({'input': t_acc, 'output': q_acc,
                             'interpolation': 'LINEAR'})
            channels.append({'sampler': len(samplers) - 1,
                             'target': {'node': bone_nodes[bone],
                                        'path': 'rotation'}})
        if clip.get('trans'):
            bone, t_start, tr_start, count = clip['trans']
            t_acc = w.add_accessor(
                w.add_view(times[t_start:t_start + count]
                           .astype('<f4').tobytes()),
                5126, count, 'SCALAR',
                minmax=([float(times[t_start])],
                        [float(times[t_start + count - 1])]))
            tr = trans[tr_start * 3:(tr_start + count) * 3]
            tr_acc = w.add_accessor(
                w.add_view(tr.astype('<f4').tobytes()), 5126, count, 'VEC3')
            samplers.append({'input': t_acc, 'output': tr_acc,
                             'interpolation': 'LINEAR'})
            channels.append({'sampler': len(samplers) - 1,
                             'target': {'node': bone_nodes[bone],
                                        'path': 'translation'}})
        w.animations.append({'name': clip['name'], 'samplers': samplers,
                             'channels': channels})
    w.extras = {'build': 31, 'tris': tris_out, 'drawCalls': 1,
                'atlas': '256x256 paleta, 12 roupas por coluna',
                'ao': 'COLOR_0 assado por vértice',
                'variantBandRows': atlas.band,
                'clips': [c['name'] for c in data['clips']],
                'route': f'decimação cluster {before} -> {tris_out} tri, '
                         'rig/clips AFK preservados, classes por '
                         'face original sem deslocamento'}
    return w, mesh_node, {'tris': tris_out, 'before': before,
                          'verts': len(pos), 'drawCalls': 1,
                          'variantBandRows': atlas.band,
                          'clips': [c['name'] for c in data['clips']]}
