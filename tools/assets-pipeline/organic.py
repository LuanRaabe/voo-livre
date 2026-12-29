#!/usr/bin/env python3
"""Aves (builds 30-31): retopologia por decimação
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


def symmetrize_pigeon(verts, colors, weights, bones, tolerance=0.08):
    """Espelha pares do rig e corrige pesos da bochecha direita.

    O Hunyuan deixa diferenças de forma, pintura e skin. Manter o grupo
    dominante evita transferir pesos de asa para a cabeça ou o corpo.
    Na bochecha direita, o grupo asa interna é um erro de origem; o par
    espelhado da cabeça fornece os pesos corretos.
    """
    verts = verts.copy()
    original_verts = verts.copy()
    colors = colors.astype(float, copy=True)
    weights = weights.copy()
    paired = np.zeros(len(verts), dtype=bool)
    dominant = weights.argmax(axis=1)
    bone_index = {name: i for i, name in enumerate(bones)}
    mirror_bone = np.arange(len(bones))
    bone_pairs = [
        ('body', 'body'), ('head', 'head'),
        ('wingRInner', 'wingLInner'), ('wingROuter', 'wingLOuter'),
        ('tail', 'tail'), ('legR', 'legL'),
    ]
    for right, left in bone_pairs:
        if right in bone_index and left in bone_index:
            mirror_bone[bone_index[right]] = bone_index[left]
            mirror_bone[bone_index[left]] = bone_index[right]

    pairs = 0

    def align_pair(right_id, left_id, head_weights=None):
        nonlocal pairs
        midpoint = (verts[right_id] +
                    verts[left_id] * np.array([-1.0, 1.0, 1.0])) * 0.5
        verts[right_id] = midpoint
        verts[left_id] = midpoint * np.array([-1.0, 1.0, 1.0])

        color = (colors[right_id] + colors[left_id]) * 0.5
        colors[right_id] = color
        colors[left_id] = color

        if head_weights is None:
            right_weights = weights[right_id].copy()
            mirrored_weights = weights[left_id, mirror_bone]
            average_weights = (right_weights + mirrored_weights) * 0.5
            weights[right_id] = average_weights
            weights[left_id] = average_weights[mirror_bone]
        else:
            weights[right_id] = head_weights
            weights[left_id] = head_weights[mirror_bone]
        paired[[right_id, left_id]] = True
        pairs += 1

    right_name, left_name = 'wingRInner', 'head'
    if right_name in bone_index and left_name in bone_index:
        right_ids = np.flatnonzero(
            (dominant == bone_index[right_name])
            & (original_verts[:, 0] > 0.02))
        left_ids = np.flatnonzero(
            (dominant == bone_index[left_name])
            & (original_verts[:, 0] < -0.02))
        if len(right_ids) and len(left_ids):
            mirrored_left = (original_verts[left_ids]
                             * np.array([-1.0, 1.0, 1.0]))
            delta = (original_verts[right_ids, None, :]
                     - mirrored_left[None, :, :])
            distance_sq = np.sum(delta * delta, axis=2)
            right_match = distance_sq.argmin(axis=1)
            left_match = distance_sq.argmin(axis=0)
            for right_pos, left_pos in enumerate(right_match):
                if (left_match[left_pos] != right_pos
                        or distance_sq[right_pos, left_pos] > tolerance ** 2):
                    continue
                right_id, left_id = right_ids[right_pos], left_ids[left_pos]
                head_weights = weights[left_id, mirror_bone].copy()
                for wing in ('wingRInner', 'wingROuter',
                             'wingLInner', 'wingLOuter'):
                    if wing in bone_index:
                        head_weights[bone_index[wing]] = 0
                head_weights /= head_weights.sum()
                align_pair(right_id, left_id, head_weights)

    for right_name, left_name in bone_pairs:
        if right_name not in bone_index or left_name not in bone_index:
            continue
        right_ids = np.flatnonzero(
            (~paired) & (dominant == bone_index[right_name])
            & (verts[:, 0] > 0.02))
        left_ids = np.flatnonzero(
            (~paired) & (dominant == bone_index[left_name])
            & (verts[:, 0] < -0.02))
        if not len(right_ids) or not len(left_ids):
            continue

        mirrored_left = verts[left_ids] * np.array([-1.0, 1.0, 1.0])
        delta = verts[right_ids, None, :] - mirrored_left[None, :, :]
        distance_sq = np.sum(delta * delta, axis=2)
        right_match = distance_sq.argmin(axis=1)
        left_match = distance_sq.argmin(axis=0)
        for right_pos, left_pos in enumerate(right_match):
            if (left_match[left_pos] != right_pos
                    or distance_sq[right_pos, left_pos] > tolerance ** 2):
                continue
            right_id, left_id = right_ids[right_pos], left_ids[left_pos]
            align_pair(right_id, left_id)
    return verts, colors, weights, pairs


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


def fix_pigeon_geometry(verts, tris, colors, weights, bones):
    """Build 76: tira a pena solta e inverte o serrilhado da asa.

    O Hunyuan deixou um fragmento desconectado (57 vértices) ao lado
    da cabeça e a borda da frente da asa em zig-zag, com a de trás
    lisa — o contrário de um pássaro. Aqui: componentes pequenos
    saem (pernas/asa têm centenas de vértices, ficam), a borda da
    frente é puxada pra uma curva lisa e arredondada e a de trás
    ganha primárias separadas em leque (pontas pra trás com
    entalhes entre elas, crescendo pra ponta da asa). Frente é +z.
    O deslocamento depende só de |x| e da posição na corda, então
    os dois lados continuam espelhados.
    """
    parent = list(range(len(verts)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for a, b, c in tris:
        for x, y in ((a, b), (b, c)):
            ra, rb = find(int(x)), find(int(y))
            if ra != rb:
                parent[ra] = rb
    sizes = {}
    for i in range(len(verts)):
        sizes[find(i)] = sizes.get(find(i), 0) + 1
    keep = np.array([sizes[find(i)] >= 100 for i in range(len(verts))])
    # só conta o fragmento de verdade (o resto são vértices soltos
    # sem triângulo, que a decimação já ignorava)
    removed = int((~keep)[np.unique(tris)].sum())
    remap = -np.ones(len(verts), dtype=int)
    remap[keep] = np.arange(int(keep.sum()))
    verts, colors, weights = verts[keep], colors[keep], weights[keep]
    tris = remap[tris]
    tris = tris[(tris >= 0).all(axis=1)]

    verts = verts.copy()
    dominant = weights.argmax(axis=1)
    wing = np.isin(dominant, [bones.index(b) for b in
                              ('wingRInner', 'wingROuter',
                               'wingLInner', 'wingLOuter')])
    s = np.abs(verts[:, 0])
    z = verts[:, 2]
    z_lead = 0.352 - 0.55 * np.maximum(0.0, s - 0.78) ** 2
    z_trail = 0.175 + 0.07 * s
    t = np.clip((z - z_trail) / np.maximum(z_lead - z_trail, 1e-6), 0, 1)

    def smoothstep(x):
        x = np.clip(x, 0, 1)
        return x * x * (3 - 2 * x)

    shoulder = smoothstep((s - 0.40) / 0.08)
    # Borda da frente lisa: vértices perto dela assentam na curva.
    front = wing & (t > 0.68)
    blend = smoothstep((t - 0.68) / 0.32) * 0.88 * shoulder
    z[front] += (z_lead[front] - 0.004 - z[front]) * blend[front]
    # Borda de trás em leque: primárias pra trás, entalhe entre elas.
    amp = 0.105 * smoothstep((s - 0.46) / 0.42)
    fan = (0.5 + 0.5 * np.cos(2 * np.pi * (s - 0.46) / 0.115)) ** 1.3
    back = wing & (t < 0.5)
    push = amp * (0.22 + 0.78 * fan) * (1 - t) ** 2
    z[back] -= push[back]
    spread = 0.022 * fan * (1 - t) * smoothstep((s - 0.55) / 0.35)
    verts[back, 0] += np.sign(verts[back, 0]) * spread[back]
    verts[:, 2] = z
    print(f'pombo: {removed} vértices de fragmento solto removidos; '
          'borda da frente lisa, primárias em leque atrás')
    return verts, tris, colors, weights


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
    if name == 'pombo':
        verts, colors, full, pairs = symmetrize_pigeon(
            verts, colors, full, bones)
        print(f'pombo: {pairs} pares de vértices espelhados')
        verts, tris, colors, full = fix_pigeon_geometry(
            verts, tris, colors, full, bones)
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
