"""Folha de prova das criaturas (build 58): galinha e dragão
refeitos do começo pelo método das aves (SDF liso fiel ao
base), lado a lado com os GLBs base do Hunyuan na MESMA pose
e escala, close de superfície (sombreamento suave pelas
normais do GLB, como no jogo), poses da asa do dragão
(fechada/aberta/batendo/planando), família completa na mesma
escala e variantes de cor. Rasterizador simples sem GPU que
amostra a textura do GLB por pixel via UV interpolado.

Uso: python3 tools/assets-pipeline/preview_criaturas.py
Saída: /tmp/preview-galinha-dragao.png +
referencias/preview-galinha-dragao.png.b64 (versionado).
"""
import base64
import io
import json
import math
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REF = ROOT / 'referencias'


def parse_glb(name, path=None):
    data = (Path(path) if path else ASSETS / f'{name}.glb').read_bytes()
    json_len = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    bin_start = 20 + json_len + 8

    def accessor(idx):
        acc = gltf['accessors'][idx]
        view = gltf['bufferViews'][acc['bufferView']]
        start = bin_start + view.get('byteOffset', 0) + acc.get('byteOffset', 0)
        comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4,
                 'MAT4': 16}[acc['type']]
        dtype = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: 'u1',
                 5122: '<i2', 5120: 'i1'}[acc['componentType']]
        arr = np.frombuffer(data, dtype=dtype, count=acc['count'] * comps,
                            offset=start).reshape(acc['count'], comps)
        return arr.astype(float), acc

    prim = gltf['meshes'][0]['primitives'][0]
    pos, pos_acc = accessor(prim['attributes']['POSITION'])
    if pos_acc['componentType'] == 5122:  # quantizado em mm
        pos = pos * 0.001
    index, _ = accessor(prim['indices'])
    normals, nor_acc = accessor(prim['attributes']['NORMAL'])
    if nor_acc['componentType'] == 5120:  # int8 normalizado
        normals = normals / 127.0
    uv, _ = accessor(prim['attributes']['TEXCOORD_0'])
    uv = uv / 65535.0
    color, _ = accessor(prim['attributes']['COLOR_0'])
    color = color / 255.0
    joints = weights = None
    if 'JOINTS_0' in prim['attributes']:
        joints, _ = accessor(prim['attributes']['JOINTS_0'])
        weights, _ = accessor(prim['attributes']['WEIGHTS_0'])
        weights = weights / 255.0
    img_view = gltf['bufferViews'][gltf['images'][0]['bufferView']]
    img_start = bin_start + img_view.get('byteOffset', 0)
    atlas = Image.open(io.BytesIO(
        data[img_start:img_start + img_view['byteLength']])).convert('RGB')
    ibm = None
    if gltf.get('skins'):
        ibm_raw, _ = accessor(
            gltf['skins'][0]['inverseBindMatrices'])
        ibm = ibm_raw.reshape(-1, 4, 4).transpose(0, 2, 1)
    return {'gltf': gltf, 'pos': pos, 'normals': normals,
            'tris': index.reshape(-1, 3).astype(int),
            'uv': uv, 'ao': color, 'joints': joints, 'weights': weights,
            'atlas': atlas, 'accessor': accessor, 'ibm': ibm}


def parse_base(name):
    """GLB base do Hunyuan versionado (sem textura/rig)."""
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
    # solda duplicados e fica com a maior casca, como o pipeline
    key = np.round(pos / 1e-5).astype(np.int64)
    _, first, inverse = np.unique(key, axis=0, return_index=True,
                                  return_inverse=True)
    pos = pos[first]
    tris = inverse[tris]
    tris = tris[(tris[:, 0] != tris[:, 1])
                & (tris[:, 1] != tris[:, 2])
                & (tris[:, 2] != tris[:, 0])]
    return pos, tris


def smooth_vertex_normals(pos, tris):
    acc = np.zeros_like(pos)
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    n = np.cross(b - a, c - a)
    for k in range(3):
        np.add.at(acc, tris[:, k], n)
    ln = np.linalg.norm(acc, axis=1, keepdims=True)
    return acc / np.maximum(ln, 1e-12)


def shade_colors(normals, base_rgb):
    """Lambert por vértice com a normal suave: é o sombreamento
    do jogo (o face-shading antigo denunciava faceta que a
    normal suave não mostra)."""
    light = np.array([0.45, 0.8, 0.4])
    light = light / np.linalg.norm(light)
    k = 0.58 + 0.42 * np.maximum(0, normals @ light)
    return np.asarray(base_rgb, dtype=float)[None, :] * k[:, None]


def surface_metrics(pos, tris):
    """Arestas de borda e diedro >60° da malha soldada."""
    key = np.round(pos / 1e-5).astype(np.int64)
    _, first, inverse = np.unique(key, axis=0, return_index=True,
                                  return_inverse=True)
    verts = pos[first]
    faces = inverse[tris]
    faces = faces[(faces[:, 0] != faces[:, 1])
                  & (faces[:, 1] != faces[:, 2])
                  & (faces[:, 2] != faces[:, 0])]
    a, b, c = verts[faces[:, 0]], verts[faces[:, 1]], verts[faces[:, 2]]
    n = np.cross(b - a, c - a)
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    from collections import defaultdict
    edge_faces = defaultdict(list)
    for fi, t in enumerate(faces):
        for u, v in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            edge_faces[tuple(sorted((int(u), int(v))))].append(fi)
    boundary = sum(1 for fs in edge_faces.values() if len(fs) == 1)
    manifold = [fs for fs in edge_faces.values() if len(fs) == 2]
    dih60 = 0
    for f0, f1 in manifold:
        dot = float(np.clip(n[f0] @ n[f1], -1, 1))
        if math.degrees(math.acos(dot)) > 60:
            dih60 += 1
    return boundary, 100.0 * dih60 / max(1, len(manifold))


def vertex_colors(model, variant=0):
    """Cor por vértice amostrada da textura embutida no GLB
    (variante por faixa de paleta ou grade de tiles)."""
    uv = model['uv'].copy()
    extras = model['gltf'].get('extras', {})
    band = extras.get('variantBandRows', 0)
    grid = extras.get('variantGrid')
    if variant and grid:
        uv[:, 0] += (variant % grid[0]) / grid[0]
        uv[:, 1] += (variant // grid[0]) / grid[1]
    elif variant and band:
        uv[uv[:, 1] < band / 16, 0] += variant / 16
    atlas = np.asarray(model['atlas']).astype(float)
    h, w = atlas.shape[:2]
    px = np.clip((uv * [w, h]).astype(int), [0, 0], [w - 1, h - 1])
    return atlas[px[:, 1], px[:, 0]] * model['ao']


def variant_offset(model, variant=0):
    extras = model['gltf'].get('extras', {})
    grid = extras.get('variantGrid')
    if variant and grid:
        return ((variant % grid[0]) / grid[0],
                (variant // grid[0]) / grid[1])
    return (0.0, 0.0)


def _t(x, y, z):
    m = np.eye(4)
    m[:3, 3] = [x, y, z]
    return m


def _rot(axis, deg):
    a = math.radians(deg)
    x, y, z = axis
    c, s, k = math.cos(a), math.sin(a), 1 - math.cos(a)
    m = np.eye(4)
    m[:3, :3] = [
        [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
        [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
        [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]
    return m


def _quat_matrix(q):
    x, y, z, w = q
    m = np.eye(4)
    m[:3, :3] = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w),
         2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
         2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w),
         1 - 2 * (x * x + y * y)]]
    return m


def _quat_axis(axis, deg):
    a = math.radians(deg) / 2
    return (axis[0] * math.sin(a), axis[1] * math.sin(a),
            axis[2] * math.sin(a), math.cos(a))


def _quat_mul(a, b):
    return (a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
            a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
            a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
            a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2])


def pose_positions(model, rotations):
    """rotations: {osso: [(eixo, graus), ...]} — skinning pelos
    pesos do GLB, como no jogo."""
    gltf = model['gltf']
    nodes = gltf['nodes']
    parents = {}
    for i, node in enumerate(nodes):
        for child in node.get('children', []):
            parents[child] = i
    joint_nodes = gltf['skins'][0]['joints']
    name_of = {n: nodes[n].get('name') for n in joint_nodes}

    def world(node_idx, posed):
        chain = []
        cur = node_idx
        while cur is not None:
            chain.append(cur)
            cur = parents.get(cur)
        m = np.eye(4)
        for idx in reversed(chain):
            tr = nodes[idx].get('translation', [0, 0, 0])
            m = m @ _t(*tr)
            if posed and name_of.get(idx) in rotations:
                for rot in rotations[name_of[idx]]:
                    if rot[0] == 'q':
                        m = m @ _quat_matrix(rot[1])
                    else:
                        m = m @ _rot(rot[0], rot[1])
        return m

    skin = []
    for node_idx in joint_nodes:
        skin.append(world(node_idx, True) @ np.linalg.inv(
            world(node_idx, False)))
    pos = model['pos']
    # skinning com os pesos completos (build 55: pesos harmônicos
    # suaves; só o osso dominante rasgaria as juntas na folha)
    hom = np.concatenate([pos, np.ones((len(pos), 1))], axis=1)
    joints = model['joints'].astype(int)
    weights = model['weights']
    weights = weights / np.maximum(weights.sum(axis=1, keepdims=True),
                                   1e-9)
    out = np.zeros_like(pos)
    for k in range(4):
        for j, m in enumerate(skin):
            mask = joints[:, k] == j
            if mask.any():
                out[mask] += weights[mask, k:k + 1] * \
                    (m @ hom[mask].T).T[:, :3]
    return out


def render_cell(img, draw, cell, pos, tris, colors, scale,
                yaw_deg=-34, pitch_deg=20, ground=True,
                uv=None, atlas=None, uv_offset=(0.0, 0.0),
                smooth=False):
    """Desenha um modelo numa célula com escala compartilhada
    (px por metro), chão na base e cor interpolada por pixel
    (UV/textura contínua, não cor chapada por triângulo)."""
    x0, y0, x1, y1 = cell
    cx, ground_y = (x0 + x1) / 2, y1 - 34
    yaw, pitch = math.radians(yaw_deg), math.radians(pitch_deg)
    ry = np.array([[math.cos(yaw), 0, math.sin(yaw)], [0, 1, 0],
                   [-math.sin(yaw), 0, math.cos(yaw)]])
    rx = np.array([[1, 0, 0], [0, math.cos(pitch), -math.sin(pitch)],
                   [0, math.sin(pitch), math.cos(pitch)]])
    center = np.array([(pos[:, 0].min() + pos[:, 0].max()) / 2, 0,
                       (pos[:, 2].min() + pos[:, 2].max()) / 2])
    view = (pos - center) @ ry.T @ rx.T
    sx = cx + view[:, 0] * scale
    sy = ground_y - view[:, 1] * scale
    if ground:
        w = (pos[:, 0].max() - pos[:, 0].min()) * scale * 0.42
        draw.ellipse([cx - w, ground_y - 7, cx + w, ground_y + 9],
                     fill=(196, 208, 216))
        draw.line([x0 + 14, ground_y, x1 - 14, ground_y],
                  fill=(150, 168, 180), width=2)
    a, b, c = pos[tris[:, 0]], pos[tris[:, 1]], pos[tris[:, 2]]
    n = np.cross(b - a, c - a)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    n = n / np.maximum(ln, 1e-12)
    light = np.array([0.45, 0.8, 0.4])
    light = light / np.linalg.norm(light)
    # smooth: a cor por vértice já traz o Lambert da normal
    # suave; sem o fator de face, o triângulo não denuncia
    # faceta que o jogo não mostra.
    shade_k = (np.ones(len(tris)) if smooth
               else 0.62 + 0.38 * np.abs(n @ light))
    crop = np.asarray(img.crop((x0, y0, x1, y1))).astype(float)
    depth_buf = np.full(crop.shape[:2], -1e9)
    tri_sx, tri_sy = sx[tris] - x0, sy[tris] - y0
    tri_depth = view[tris, 2]
    tri_col = colors[tris] * shade_k[:, None, None]
    tri_uv = None
    atlas_arr = None
    if uv is not None and atlas is not None:
        tri_uv = uv[tris] + np.array(uv_offset)
        # variante por faixa de paleta (aves/props antigos)
        band = 0
        atlas_arr = np.asarray(atlas).astype(float)
    for t in range(len(tris)):
        xs, ys = tri_sx[t], tri_sy[t]
        lo_x = max(0, int(np.floor(xs.min())))
        hi_x = min(crop.shape[1] - 1, int(np.ceil(xs.max())))
        lo_y = max(0, int(np.floor(ys.min())))
        hi_y = min(crop.shape[0] - 1, int(np.ceil(ys.max())))
        if hi_x < lo_x or hi_y < lo_y:
            continue
        gx, gy = np.meshgrid(np.arange(lo_x, hi_x + 1) + 0.5,
                             np.arange(lo_y, hi_y + 1) + 0.5)
        (ax, ay), (bx, by), (cx2, cy2) = zip(xs, ys)
        den = (by - cy2) * (ax - cx2) + (cx2 - bx) * (ay - cy2)
        if abs(den) < 1e-9:
            continue
        wa = ((by - cy2) * (gx - cx2)
              + (cx2 - bx) * (gy - cy2)) / den
        wb = ((cy2 - ay) * (gx - cx2)
              + (ax - cx2) * (gy - cy2)) / den
        wc = 1 - wa - wb
        inside = (wa >= 0) & (wb >= 0) & (wc >= 0)
        if not inside.any():
            continue
        depth = (wa * tri_depth[t, 0] + wb * tri_depth[t, 1]
                 + wc * tri_depth[t, 2])
        region = (slice(lo_y, hi_y + 1), slice(lo_x, hi_x + 1))
        closer = inside & (depth > depth_buf[region])
        if not closer.any():
            continue
        cols = (wa[:, :, None] * tri_col[t, 0]
                + wb[:, :, None] * tri_col[t, 1]
                + wc[:, :, None] * tri_col[t, 2])
        if tri_uv is not None:
            # amostra a textura embutida no UV interpolado do
            # pixel (bilinear), multiplicada pelo AO interpolado
            pu = (wa * tri_uv[t, 0, 0] + wb * tri_uv[t, 1, 0]
                  + wc * tri_uv[t, 2, 0])
            pv = (wa * tri_uv[t, 0, 1] + wb * tri_uv[t, 1, 1]
                  + wc * tri_uv[t, 2, 1])
            ah, aw = atlas_arr.shape[:2]
            fx = np.clip(pu * aw - 0.5, 0, aw - 1.001)
            fy = np.clip(pv * ah - 0.5, 0, ah - 1.001)
            ix, iy = fx.astype(int), fy.astype(int)
            tx, ty = (fx - ix)[:, :, None], (fy - iy)[:, :, None]
            tex = (atlas_arr[iy, ix] * (1 - tx) * (1 - ty)
                   + atlas_arr[iy, ix + 1] * tx * (1 - ty)
                   + atlas_arr[iy + 1, ix] * (1 - tx) * ty
                   + atlas_arr[iy + 1, ix + 1] * tx * ty)
            cols = tex * cols / 255.0
        crop[region] = np.where(closer[:, :, None], cols,
                                crop[region])
        depth_buf[region] = np.where(closer, depth,
                                     depth_buf[region])
    img.paste(Image.fromarray(
        np.clip(crop, 0, 255).astype(np.uint8)), (x0, y0))


def font(size):
    for path in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
                 '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main():
    models = {name: parse_glb(name) for name in
              ['pombo', 'corvo', 'gaivota', 'galinha', 'dragao']}
    bases = {name: parse_base(name)
             for name in ['galinha', 'dragao']}
    # escala efetiva das aves no jogo (meshScale x species.scale)
    bird_scale = {'pombo': 0.68 * 0.52, 'corvo': 0.76 * 0.57,
                  'gaivota': 0.82 * 0.64, 'galinha': 0.85}
    # escala do pipeline (base normalizado -> metros do GLB)
    pipe_scale = {'galinha': 0.392, 'dragao': 0.82}
    X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    # poses que devolvem o modelo novo à pose do base (mesma
    # pose na comparação): galinha abre as asinhas, dragão
    # ergue as asas como na geração.
    base_pose = {
        'galinha': {'wingRInner': [(Y, -22), (Z, 50)],
                    'wingROuter': [(Z, 14)],
                    'wingLInner': [(Y, 22), (Z, -50)],
                    'wingLOuter': [(Z, -14)]},
        'dragao': {'wingRInner': [(Z, 56)], 'wingROuter': [(Z, -10)],
                   'wingLInner': [(Z, -56)], 'wingLOuter': [(Z, 10)]},
    }
    folded = {'wingRInner': [(Y, 45), (Z, -50)],
              'wingROuter': [(Y, 70), (Z, 20)],
              'wingLInner': [(Y, -45), (Z, 50)],
              'wingLOuter': [(Y, -70), (Z, -20)]}
    metrics = {}
    for name in ['galinha', 'dragao']:
        b_pos, b_tris = bases[name]
        metrics[name] = (surface_metrics(b_pos, b_tris),
                         surface_metrics(models[name]['pos'],
                                         models[name]['tris']))

    W, H = 1920, 1840
    img = Image.new('RGB', (W, H), (233, 239, 243))
    draw = ImageDraw.Draw(img)
    title_f, label_f, small_f = font(34), font(25), font(20)
    draw.text((36, 22), 'Voo Livre — galinha e dragão refeitos (build 58)',
              fill=(23, 48, 66), font=title_f)
    draw.text((36, 66), 'remesh SDF liso fiel ao base Hunyuan · rig próprio '
              '(galinha 9 ossos, dragão 11) · asa do dragão em tamanho normal',
              fill=(90, 113, 133), font=small_f)
    mg, md = metrics['galinha'], metrics['dragao']
    pombo_dih = surface_metrics(models['pombo']['pos'],
                                models['pombo']['tris'])[1]
    draw.text((36, 94),
              f"superfície (diedro >60°): galinha nova {mg[1][1]:.1f}% · "
              f"dragão novo {md[1][1]:.1f}% · pombo atual {pombo_dih:.1f}% · "
              f"arestas de borda: {mg[1][0]}/{md[1][0]} "
              f"(base Hunyuan 10k tri: {mg[0][1]:.1f}%/{md[0][1]:.1f}%)",
              fill=(90, 113, 133), font=small_f)

    def render_new(cell, name, pos, scale, variant=0, ground=True):
        m = models[name]
        colors = shade_colors(m['normals'],
                              np.array([255.0, 255.0, 255.0]))
        colors = colors * m['ao']
        render_cell(img, draw, cell, pos, m['tris'], colors, scale,
                    ground=ground, uv=m['uv'], atlas=m['atlas'],
                    uv_offset=variant_offset(m, variant), smooth=True)

    def render_base(cell, name, scale, y_shift=0.0, ground=True,
                    x_shift=0.0):
        pos, tris = bases[name]
        pos = pos * pipe_scale[name]
        pos = pos.copy()
        pos[:, 1] -= pos[:, 1].min() + y_shift
        pos[:, 0] -= (pos[:, 0].min() + pos[:, 0].max()) / 2 - x_shift
        colors = shade_colors(smooth_vertex_normals(pos, tris),
                              np.array([208.0, 202.0, 194.0])
                              if name == 'galinha'
                              else np.array([188.0, 212.0, 194.0]))
        render_cell(img, draw, cell, pos, tris, colors, scale,
                    ground=ground, smooth=True)

    # linha 1: base x novo, mesma pose e escala
    draw.text((36, 128), 'Base Hunyuan × modelo novo (mesma pose, mesma escala)',
              fill=(23, 48, 66), font=label_f)
    cells1 = [(36, 160, 500, 520), (500, 160, 964, 520),
              (964, 160, 1442, 520), (1442, 160, 1884, 520)]
    labels1 = ['Galinha — base', 'Galinha — nova',
               'Dragão — base', 'Dragão — novo']
    render_base(cells1[0], 'galinha', 400)
    pos = pose_positions(models['galinha'], base_pose['galinha'])
    pos = pos.copy(); pos[:, 1] -= pos[:, 1].min()
    render_new(cells1[1], 'galinha', pos, 400)
    render_base(cells1[2], 'dragao', 280)
    pos = pose_positions(models['dragao'], base_pose['dragao'])
    pos = pos.copy(); pos[:, 1] -= pos[:, 1].min()
    render_new(cells1[3], 'dragao', pos, 280)
    for cell, label in zip(cells1, labels1):
        draw.text((cell[0] + 12, 526), label,
                  fill=(23, 48, 66), font=label_f)

    # linha 2: close de superfície (cabeça/asa)
    draw.text((36, 562), 'Close de superfície (sombreamento suave, como no jogo)',
              fill=(23, 48, 66), font=label_f)
    cells2 = [(36, 594, 500, 944), (500, 594, 964, 944),
              (964, 594, 1442, 944), (1442, 594, 1884, 944)]
    render_base(cells2[0], 'galinha', 760, y_shift=0.30, ground=False)
    pos = models['galinha']['pos'].copy()
    pos[:, 1] -= 0.30
    render_new(cells2[1], 'galinha', pos, 760, ground=False)
    render_base(cells2[2], 'dragao', 600, y_shift=0.30, ground=False,
                x_shift=0.30)
    pos = models['dragao']['pos'].copy()
    pos[:, 1] -= 0.30
    pos[:, 0] += 0.30
    render_new(cells2[3], 'dragao', pos, 600, ground=False)
    for cell, label in zip(cells2, ['Galinha base — cabeça',
                                    'Galinha nova — cabeça',
                                    'Dragão base — cabeça/asa',
                                    'Dragão novo — cabeça/asa']):
        draw.text((cell[0] + 12, 952), label,
                  fill=(23, 48, 66), font=label_f)

    # linha 3: poses (asa fechada/aberta/batendo/planando)
    draw.text((36, 986), 'Poses das animações (jogo e debug)',
              fill=(23, 48, 66), font=label_f)
    flap_up = {'wingRInner': [(Z, 39)], 'wingROuter': [(Z, 28)],
               'wingLInner': [(Z, -39)], 'wingLOuter': [(Z, -28)],
               'legFR': [(X, 29)], 'legFL': [(X, 29)],
               'legBR': [(X, 29)], 'legBL': [(X, 29)]}
    flap_down = {'wingRInner': [(Z, -21)], 'wingROuter': [(Z, -12)],
                 'wingLInner': [(Z, 21)], 'wingLOuter': [(Z, 12)],
                 'legFR': [(X, 29)], 'legFL': [(X, 29)],
                 'legBR': [(X, 29)], 'legBL': [(X, 29)]}
    glide = {'wingRInner': [(Y, 2), (Z, 8)],
             'wingROuter': [(Y, 3), (Z, 11)],
             'wingLInner': [(Y, -2), (Z, -8)],
             'wingLOuter': [(Y, -3), (Z, -11)],
             'legFR': [(X, 37)], 'legFL': [(X, 37)],
             'legBR': [(X, 37)], 'legBL': [(X, 37)]}
    poses = [
        ('galinha', 'Galinha ciscando',
         {'head': [(X, 55)], 'body': [(X, 13)], 'tail': [(X, 18)],
          'legR': [(X, 50)]}, 0, 250),
        ('galinha', 'Galinha batendo asinhas',
         {'wingRInner': [(Z, 68)], 'wingROuter': [(Z, 42)],
          'wingLInner': [(Z, -68)], 'wingLOuter': [(Z, -42)],
          'head': [(X, -12)], 'legR': [(X, 18)], 'legL': [(X, 18)]},
         0.14, 250),
        ('dragao', 'Dragão asa fechada', folded, 0, 240),
        ('dragao', 'Dragão batendo (sobe)', flap_up, 0.30, 175),
        ('dragao', 'Dragão batendo (desce)', flap_down, 0.30, 175),
        ('dragao', 'Dragão planando', glide, 0.30, 175),
    ]
    cell_w3 = (W - 72) // 6
    for i, (name, label, rotations, lift, scale) in enumerate(poses):
        pos = pose_positions(models[name], rotations)
        pos = pos.copy()
        pos[:, 1] += lift - min(0.0, pos[:, 1].min())
        cell = (36 + i * cell_w3, 1018, 36 + (i + 1) * cell_w3, 1368)
        render_new(cell, name, pos, scale)
        draw.text((cell[0] + 12, 1376), label,
                  fill=(23, 48, 66), font=small_f)

    # linha 4: família na mesma escala + variantes
    draw.text((36, 1410), 'Família (mesma escala) e variantes de cor',
              fill=(23, 48, 66), font=label_f)
    family = [('pombo', 'Pombo', 0), ('corvo', 'Corvo', 0),
              ('gaivota', 'Gaivota', 0), ('galinha', 'Galinha', 0),
              ('galinha', 'Caramelo', 1), ('dragao', 'Dragão', 0),
              ('dragao', 'Azul', 1), ('dragao', 'Coral', 2)]
    cell_w4 = (W - 72) // 8
    for i, (name, label, variant) in enumerate(family):
        m = models[name]
        if name == 'dragao':
            pos = pose_positions(m, folded)
        elif name == 'galinha':
            pos = m['pos'] * bird_scale[name]
        else:
            pos = m['pos'] * bird_scale[name]
        pos = pos.copy()
        pos[:, 1] -= pos[:, 1].min()
        cell = (36 + i * cell_w4, 1442, 36 + (i + 1) * cell_w4, 1762)
        if name in ('galinha', 'dragao'):
            render_new(cell, name, pos, 205 if name == 'dragao' else 260,
                       variant=variant)
        else:
            colors = shade_colors(m['normals'],
                                  np.array([255.0, 255.0, 255.0]))
            colors = colors * m['ao']
            render_cell(img, draw, cell, pos, m['tris'], colors, 300,
                        uv=m['uv'], atlas=m['atlas'], smooth=True)
        draw.text((cell[0] + 10, 1770), label,
                  fill=(23, 48, 66), font=small_f)

    out = Path('/tmp/preview-galinha-dragao.png')
    img.save(out)
    buf = io.BytesIO()
    img.save(buf, 'PNG', optimize=True)
    (REF / 'preview-galinha-dragao.png.b64').write_text(
        base64.b64encode(buf.getvalue()).decode())
    print('preview', out, img.size, 'metrics', metrics)


if __name__ == '__main__':
    main()
