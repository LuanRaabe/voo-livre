#!/usr/bin/env python3
"""Assets do Modo História (build 68): correio dos pombos + carta.

Correio: GLB cru do Hunyuan3D (referencias/correio-hunyuan.glb,
10.000 tri, só forma) limpo pelo método das aves/criaturas —
weld, despike, Taubin com vinco, QEM com peso na frente/telhado —
sem remesh SDF (derreteria placa, toldo e caixas de correio, que
são a identidade do prédio). Textura contínua pintada por texel
e assada no GLB (UV por projeção em caixa, 6 charts, mipmaps),
nada de triângulo pintado: a cor de cada texel vem da posição 3D
interpolada (parede amarela, telha terracota, porta/placa verde-
azuladas, toldo listrado, caixas azuis), seguindo a referência
referencias/correio-referencia.png.

Carta: envelope construído limpo da referência
(referencias/carta-referencia.png) no mesmo caminho — corpo
fofinho, aba, lacre vermelho e barbante — com a mesma textura
assada (borda verde-azulada, listras de carta aérea).

Saídas: assets/correio.glb + assets/carta.glb e as métricas em
src/assets/assetMetrics.ts (só as entradas dos dois; o resto do
arquivo segue do build_assets.py).
Uso: python3 tools/assets-pipeline/historia.py
"""
import base64
import gzip
import json
import math
import struct
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from glblib import GlbWriter
from meshclean import clean_and_simplify, quality_report, vertex_normals

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REFS = ROOT / 'referencias'


# ---------- leitura do GLB cru / .b64 de referencias ----------
def load_glb_mesh(path):
    data = Path(path).read_bytes()
    json_len = struct.unpack('<I', data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack('<I', data[off:off + 4])[0]
    blob = data[off + 8:off + 8 + bin_len]

    def accessor(idx):
        acc = gltf['accessors'][idx]
        view = gltf['bufferViews'][acc['bufferView']]
        dtype = {5126: 'f4', 5123: 'u2', 5125: 'u4'}[acc['componentType']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[acc['type']]
        start = view.get('byteOffset', 0) + acc.get('byteOffset', 0)
        return np.frombuffer(blob, dtype=dtype, count=acc['count'] * n,
                             offset=start).reshape(-1, n)

    prim = gltf['meshes'][0]['primitives'][0]
    pos = accessor(prim['attributes']['POSITION']).astype(float)
    idx = accessor(prim['indices']).flatten().reshape(-1, 3)
    return pos, idx.astype(int)


def load_original(name):
    """Original de referencias/ (.glb.gz.b64 ou .glb.b64)."""
    for suffix in ('.glb.gz.b64', '.glb.b64'):
        p = REFS / (name + suffix)
        if p.exists():
            raw = base64.b64decode(p.read_text())
            if suffix.endswith('.gz.b64'):
                raw = gzip.decompress(raw)
            tmp = Path('/tmp') / (name + '.glb')
            tmp.write_bytes(raw)
            return load_glb_mesh(tmp)
    raise FileNotFoundError(name + ' em referencias/')


# ---------- textura assada por projeção em caixa ----------
# 6 charts (frente/trás/esquerda/direita/topo/base) em grade 3x2.
CHARTS = [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1)]


def _chart_of(normal):
    axis = int(np.argmax(np.abs(normal)))
    sign = 0 if normal[axis] >= 0 else 1
    return axis * 2 + sign  # 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z


def _project(chart, p, lo, span):
    """Posição 3D -> (u,v) dentro do chart, pela caixa do modelo."""
    q = (p - lo) / span
    if chart == 0:    # +x: u=z invertido, v=y
        return 1 - q[2], q[1]
    if chart == 1:    # -x
        return q[2], q[1]
    if chart == 2:    # +y (topo): u=x, v=z
        return q[0], q[2]
    if chart == 3:    # -y
        return q[0], 1 - q[2]
    if chart == 4:    # +z (frente)
        return q[0], q[1]
    return 1 - q[0], q[1]  # -z


def bake_texture(verts, faces, normals, color_fn, tile=512, parts=None,
                 background=(246, 196, 83)):
    """Rasteriza as faces no atlas e pinta cada texel pela posição
    3D interpolada. Devolve (png, uvs por canto de face)."""
    lo = verts.min(axis=0)
    span = np.maximum(verts.max(axis=0) - lo, 1e-6)
    W, H = tile * 3, tile * 2
    img = np.zeros((H, W, 3), dtype=np.uint8)
    img[:] = background
    # Profundidade por texel ao longo do eixo do chart: quem está
    # na frente pinta por cima (o lacre não vaza pro verso da
    # carta, a placa não é apagada pela parede de trás).
    depth_buf = np.full((H, W), -1e9)
    pad = 6  # respiro do chart pra mip não vazar cor do vizinho
    corner_uv = np.zeros((len(faces), 3, 2))
    face_normals = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]],
                            verts[faces[:, 2]] - verts[faces[:, 0]])
    for fi, face in enumerate(faces):
        chart = _chart_of(face_normals[fi])
        cx, cy = CHARTS[chart % 6] if chart < 6 else (0, 0)
        # ordem dos charts na grade: +z,-z,+x / -x,+y,-y
        order = {4: (0, 0), 5: (1, 0), 0: (2, 0),
                 1: (0, 1), 2: (1, 1), 3: (2, 1)}
        cx, cy = order[chart]
        pts = []
        for k in range(3):
            u, v = _project(chart, verts[face[k]], lo, span)
            px = cx * tile + pad + u * (tile - 2 * pad)
            py = cy * tile + pad + (1 - v) * (tile - 2 * pad)
            pts.append((px, py))
            corner_uv[fi, k] = (px / W, py / H)
        axis_vec = np.zeros(3)
        axis_vec[chart // 2] = 1 if chart % 2 == 0 else -1
        _raster(img, depth_buf, pts, verts, face, normals,
                color_fn, parts[fi] if parts is not None else 0,
                axis_vec)
    buf = BytesIO()
    Image.fromarray(img).save(buf, 'PNG', optimize=True)
    return buf.getvalue(), corner_uv


def _raster(img, depth_buf, pts, verts, face, normals, color_fn,
            part, axis_vec):
    H, W = img.shape[:2]
    (x0, y0), (x1, y1), (x2, y2) = pts
    minx = max(0, int(math.floor(min(x0, x1, x2))))
    maxx = min(W - 1, int(math.ceil(max(x0, x1, x2))))
    miny = max(0, int(math.floor(min(y0, y1, y2))))
    maxy = min(H - 1, int(math.ceil(max(y0, y1, y2))))
    if maxx < minx or maxy < miny:
        return
    den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if abs(den) < 1e-9:
        return
    xs, ys = np.meshgrid(np.arange(minx, maxx + 1) + 0.5,
                         np.arange(miny, maxy + 1) + 0.5)
    w0 = ((y1 - y2) * (xs - x2) + (x2 - x1) * (ys - y2)) / den
    w1 = ((y2 - y0) * (xs - x2) + (x0 - x2) * (ys - y2)) / den
    w2 = 1 - w0 - w1
    inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
    if not inside.any():
        return
    pos = (w0[..., None] * verts[face[0]] + w1[..., None] * verts[face[1]]
           + w2[..., None] * verts[face[2]])
    nrm = (w0[..., None] * normals[face[0]]
           + w1[..., None] * normals[face[1]]
           + w2[..., None] * normals[face[2]])
    colors = color_fn(pos, nrm, part)
    depth = pos @ axis_vec
    sub = img[miny:maxy + 1, minx:maxx + 1]
    dsub = depth_buf[miny:maxy + 1, minx:maxx + 1]
    paint = inside & (depth >= dsub - 1e-4)
    sub[paint] = colors[paint]
    dsub[paint] = np.maximum(dsub[paint], depth[paint])


def write_glb(path, name, verts, faces, corner_uv, texture_png,
              ao, extras):
    """GLB estático 1 material, textura contínua com mipmaps,
    posição quantizada em mm (mesmo caminho dos props)."""
    # vértices por canto (UV por face pede split nas bordas de chart)
    positions, normals, uvs, colors, index = [], [], [], [], []
    vnormals = vertex_normals(verts, faces)
    seen = {}
    for fi, face in enumerate(faces):
        for k in range(3):
            vi = int(face[k])
            uv = tuple(np.round(corner_uv[fi, k], 4))
            key = (vi, uv)
            if key not in seen:
                seen[key] = len(positions)
                positions.append(tuple(verts[vi]))
                normals.append(tuple(vnormals[vi]))
                uvs.append(uv)
                colors.append(float(ao[vi]))
            index.append(seen[key])
    w = GlbWriter(texture_png, generator='voo-livre historia (build 68)',
                  min_filter=9987, material_name='textura-historia',
                  texture_name=name + '-textura')
    mesh_idx, tris = w.add_mesh(name, positions, normals, uvs, colors,
                                index)
    node = w.add_node(name, mesh=mesh_idx, scale=[0.001] * 3)
    w.extras = {**extras, 'tris': tris, 'drawCalls': 1}
    size = w.write(path, [node])
    return {'tris': tris, 'bytes': size, 'verts': len(positions),
            'drawCalls': 1, 'variantBandRows': 0,
            'uniqueTris': tris, 'uniquePrimitives': 1}


# ---------- correio dos pombos ----------
# Paleta da referência.
AMARELO = (246, 196, 83)
AMARELO_CLARO = (250, 214, 130)
CREME = (252, 240, 214)
TERRACOTA = (232, 116, 52)
TERRACOTA_ESC = (205, 92, 40)
VERDE_AZUL = (18, 130, 145)
VERDE_AZUL_ESC = (12, 96, 110)
VIDRO = (38, 84, 102)
VIDRO_QUENTE = (250, 190, 110)
PEDRA = (216, 205, 188)
MADEIRA = (196, 138, 78)
AZUL_CAIXA = (24, 116, 168)
ESCURO = (24, 52, 60)


def _mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def correio_color(pos, nrm, part):
    """Cor por posição no espaço normalizado do base Hunyuan
    (x -0,81..0,80, y -1..0,99, z -0,78..0,78; frente = +z).
    pos chega em metros do modelo final; converte de volta."""
    p = pos / CORREIO_SCALE
    p = p.copy()
    p[..., 1] -= CORREIO_Y0
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    nz = nrm[..., 2]
    nx = nrm[..., 0]
    ny = nrm[..., 1]
    out = np.zeros(pos.shape, dtype=np.uint8)
    out[:] = AMARELO
    # parede com leve variação vertical (sol de cima)
    grad = np.clip((y + 1) / 2, 0, 1)[..., None]
    out[:] = (np.array(AMARELO) * (0.92 + 0.10 * grad)).astype(np.uint8)
    # base de pedra + degraus
    out[y < -0.86] = PEDRA
    out[(y < -0.78) & (z > 0.55)] = PEDRA
    # telhado de telhas (faixa inclinada) com fileiras
    roof = (y > 0.16) & (y < 0.58) & (np.maximum(np.abs(x), np.abs(z)) > 0.52)
    rows = (np.sin((y - 0.16) * 55) > 0.25)
    out[roof] = TERRACOTA
    out[roof & rows] = TERRACOTA_ESC
    # platibanda + laje do topo
    out[(y >= 0.54) & (y < 0.72)] = TERRACOTA
    out[(y >= 0.66) & (ny > 0.6)] = _mix(TERRACOTA, CREME, 0.35)
    # pombal de madeira no topo, com buraquinhos escuros
    loft = y >= 0.72
    out[loft] = MADEIRA
    for hx in (-0.52, -0.40, -0.28):
        hole = loft & (nz > 0.4) & ((x - hx) ** 2 + (y - 0.86) ** 2 < 0.0035)
        out[hole] = ESCURO
    for hz in (-0.18, -0.06):
        hole = loft & (nx < -0.4) & ((z - hz) ** 2 + (y - 0.86) ** 2 < 0.0035)
        out[hole] = ESCURO
    # faixa creme com buraquinhos de pombo sob o beiral (frente)
    band = (nz > 0.5) & (y > 0.20) & (y < 0.36) & (z > 0.50)
    out[band] = CREME
    for hx in np.arange(-0.55, 0.56, 0.185):
        hole = band & ((x - hx) ** 2 + (y - 0.28) ** 2 < 0.0028)
        out[hole] = VERDE_AZUL_ESC
    front = (nz > 0.45) & (z > 0.52)
    # placa do envelope: borda verde-azulada, miolo creme, aba
    sign = front & (x > 0.02) & (x < 0.66) & (y > -0.20) & (y < 0.14)
    out[sign] = VERDE_AZUL
    inner = sign & (x > 0.10) & (x < 0.58) & (y > -0.12) & (y < 0.06)
    out[inner] = CREME
    flap = inner & (np.abs(y - (-0.03 - 0.55 * np.abs(x - 0.34))) < 0.016)
    out[flap] = _mix(CREME, VERDE_AZUL, 0.45)
    env_edge = inner & (x > 0.16) & (x < 0.52) & (y > -0.10) & (y < 0.045) \
        & ((np.abs(x - 0.16) < 0.012) | (np.abs(x - 0.52) < 0.012)
           | (np.abs(y + 0.10) < 0.012) | (np.abs(y - 0.045) < 0.012))
    out[env_edge] = _mix(CREME, VERDE_AZUL, 0.35)
    # porta verde-azulada com arco creme e maçaneta dourada
    arch = front & (x > 0.10) & (x < 0.52) & (y > -0.92) & (y < -0.18)
    out[arch] = CREME
    door = front & (x > 0.17) & (x < 0.45) & (y > -0.92) & (y < -0.26)
    out[door] = VERDE_AZUL
    out[door & (np.abs(x - 0.31) < 0.012)] = VERDE_AZUL_ESC
    out[door & ((x - 0.20) ** 2 + (y + 0.60) ** 2 < 0.0016)] = (240, 180, 60)
    # vitrine com toldo listrado
    shop = front & (x > -0.64) & (x < -0.04) & (y > -0.80) & (y < -0.40)
    out[shop] = VERDE_AZUL_ESC
    glass = shop & (x > -0.58) & (x < -0.10) & (y > -0.74) & (y < -0.46)
    out[glass] = VIDRO
    out[glass & (np.sin(x * 40) > 0.55)] = VIDRO_QUENTE
    awning = (z > 0.58) & (x > -0.72) & (x < 0.0) & (y > -0.44) & (y < -0.20) \
        & (ny > 0.15)
    stripes = (np.floor((x + 0.72) / 0.075) % 2 == 0)
    out[awning & stripes] = VERDE_AZUL
    out[awning & ~stripes] = (250, 248, 240)
    # janela de cima com venezianas (frente)
    win = front & (x > -0.58) & (x < -0.10) & (y > -0.06) & (y < 0.20)
    out[win] = VERDE_AZUL
    out[win & (x > -0.44) & (x < -0.24)] = VIDRO
    # caixas de correio azuis na lateral direita (+x), perto da frente
    boxes = (nx > 0.55) & (x > 0.66) & (y > -0.84) & (y < -0.44) \
        & (z > -0.05) & (z < 0.72)
    out[boxes] = AZUL_CAIXA
    out[boxes & (y > -0.60) & (y < -0.54)] = (245, 245, 240)
    # janelas laterais e dos fundos: veneziana + vidro
    side = (np.abs(nx) > 0.5) & (np.abs(x) > 0.58)
    swin = side & (y > -0.04) & (y < 0.20) & (z > -0.30) & (z < 0.30)
    out[swin] = VERDE_AZUL
    out[swin & (z > -0.12) & (z < 0.12)] = VIDRO
    swin2 = side & (y > -0.70) & (y < -0.42) & (z > -0.55) & (z < -0.25)
    out[swin2] = VERDE_AZUL
    out[swin2 & (z > -0.47) & (z < -0.33)] = VIDRO
    back = (nz < -0.5) & (z < -0.52)
    bwin = back & (y > -0.05) & (y < 0.20) & (np.abs(x) < 0.55)
    out[bwin] = VERDE_AZUL
    out[bwin & ((np.abs(x) < 0.10) | (np.abs(np.abs(x) - 0.38) < 0.08))] = VIDRO
    bwin2 = back & (y > -0.72) & (y < -0.45) & (np.abs(x) < 0.50)
    out[bwin2] = VERDE_AZUL
    out[bwin2 & (np.abs(np.abs(x) - 0.28) < 0.09)] = VIDRO
    return out


CORREIO_SCALE = 4.83   # altura total ~9,6 m (2 andares + pombal)
CORREIO_Y0 = 0.0       # preenchido no build (base do cru)


def build_correio(target=4200):
    global CORREIO_Y0
    pos, faces = load_original('correio-hunyuan')
    before = len(faces)
    CORREIO_Y0 = -pos[:, 1].min()

    def face_weight(V, F):
        c = V[F].mean(axis=1)
        w = np.ones(len(F))
        w[c[:, 2] > 0.45] *= 2.2          # frente: placa/porta/toldo
        w[c[:, 1] > 0.15] *= 1.6          # telhado e pombal
        w[c[:, 0] > 0.55] *= 1.5          # caixas de correio
        return w

    verts, faces = clean_and_simplify(
        pos, faces, target, face_weight=face_weight,
        despike_iters=6, despike_threshold=0.30, taubin_pairs=2)
    # escala real, base no chão, centro no meio do lote
    verts = verts * CORREIO_SCALE
    verts[:, 1] -= verts[:, 1].min()
    verts[:, 0] -= (verts[:, 0].min() + verts[:, 0].max()) / 2
    verts[:, 2] -= (verts[:, 2].min() + verts[:, 2].max()) / 2
    normals = vertex_normals(verts, faces)
    texture, corner_uv = bake_texture(verts, faces, normals,
                                      correio_color, tile=512)
    height = verts[:, 1].max()
    ao = np.clip(0.84 + 0.16 * verts[:, 1] / height, 0.82, 1.0)
    metrics = write_glb(
        ASSETS / 'correio.glb', 'correio', verts, faces, corner_uv,
        texture, ao,
        {'build': 68, 'origem': 'Hunyuan3D limpo (QEM) + textura assada',
         'antesTri': before, 'alturaM': round(float(height), 2)})
    metrics['beforeTris'] = before
    metrics['beforeChars'] = 0
    metrics['budget'] = 4500
    print('correio', metrics, quality_report(verts, faces))
    print('caixa m', np.round(verts.min(axis=0), 2),
          np.round(verts.max(axis=0), 2))
    return metrics


# ---------- carta / envelope ----------
def _rounded_box(w, h, d, r, seg=3):
    """Caixa fofinha (envelope) centrada na origem, frente +z."""
    verts, faces = [], []

    def add_grid(axis, sign):
        # grade no plano perpendicular a `axis`, empurrada pra fora
        others = [i for i in range(3) if i != axis]
        sizes = [w, h, d]
        base = len(verts)
        n = seg * 2 + 1
        for j in range(n):
            for i in range(n):
                p = [0.0, 0.0, 0.0]
                for k, ax in enumerate(others):
                    t = i / (n - 1) if k == 0 else j / (n - 1)
                    p[ax] = (t - 0.5) * (sizes[ax] - 2 * r)
                p[axis] = sign * (sizes[axis] / 2 - r)
                # empurra o canto arredondado pra fora da esfera
                q = np.array(p)
                core = np.clip(q, [-w / 2 + r, -h / 2 + r, -d / 2 + r],
                               [w / 2 - r, h / 2 - r, d / 2 - r])
                delta = q - core
                ln = np.linalg.norm(delta)
                if ln > 1e-9:
                    q = core + delta / ln * r
                verts.append(tuple(q))
        for j in range(n - 1):
            for i in range(n - 1):
                a = base + j * n + i
                b, c, e = a + 1, a + n, a + n + 1
                tris = [(a, b, e), (a, e, c)] if sign > 0 else \
                    [(a, e, b), (a, c, e)]
                if axis == 1:
                    tris = [(t[0], t[2], t[1]) for t in tris]
                faces.extend(tris)

    for axis in range(3):
        for sign in (1, -1):
            add_grid(axis, sign)
    return np.array(verts), np.array(faces)


def _disc(center, radius, thick, seg=18):
    """Lacre: disco achatado virado pra +z."""
    verts, faces = [], []
    cx, cy, cz = center
    for zz in (cz, cz + thick):
        verts.append((cx, cy, zz))
        for i in range(seg):
            a = i / seg * 2 * math.pi
            rr = radius * (1 + 0.06 * math.sin(a * 5))
            verts.append((cx + rr * math.cos(a), cy + rr * math.sin(a), zz))
    ring = seg + 1
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((ring, ring + 1 + i, ring + 1 + j))      # frente
        faces.append((0, 1 + j, 1 + i))                        # trás
        faces.append((1 + i, ring + 1 + i, ring + 1 + j))      # borda
        faces.append((1 + i, ring + 1 + j, 1 + j))
    return np.array(verts), np.array(faces)


def _torus(center, radius, tube, seg=24, ring_seg=8, tilt=0.5):
    """Barbante: argola inclinada sobre o envelope."""
    verts, faces = [], []
    for i in range(seg):
        a = i / seg * 2 * math.pi
        c = np.array([center[0] + radius * math.cos(a),
                      center[1] + radius * math.sin(a) * math.cos(tilt),
                      center[2] + radius * math.sin(a) * math.sin(tilt)])
        for j in range(ring_seg):
            b = j / ring_seg * 2 * math.pi
            off = np.array([math.cos(a) * math.cos(b),
                            math.sin(a) * math.cos(b), math.sin(b)]) * tube
            verts.append(tuple(c + off))
    for i in range(seg):
        for j in range(ring_seg):
            a = i * ring_seg + j
            b = ((i + 1) % seg) * ring_seg + j
            c = ((i + 1) % seg) * ring_seg + (j + 1) % ring_seg
            e = i * ring_seg + (j + 1) % ring_seg
            faces.extend([(a, b, c), (a, c, e)])
    return np.array(verts), np.array(faces)


def carta_color(pos, nrm, part):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    out = np.zeros(pos.shape, dtype=np.uint8)
    out[:] = (250, 238, 214)                       # papel creme
    front = nrm[..., 2] > 0.4
    # borda verde-azulada + listras de carta aérea nas beiradas
    edge = (np.abs(x) > 0.145) | (np.abs(y) > 0.095)
    stripe = (np.floor((x + y + 0.4) / 0.035) % 2 == 0)
    out[edge & stripe] = (232, 84, 64)
    out[edge & ~stripe] = VERDE_AZUL
    border = front & ((np.abs(np.abs(x) - 0.138) < 0.006)
                      | (np.abs(np.abs(y) - 0.088) < 0.006))
    out[border] = VERDE_AZUL
    # aba do envelope (V da frente) e vincos laterais
    flap_line = front & (np.abs(y - (0.105 - 0.62 * np.abs(x))) < 0.007) \
        & (y > -0.02)
    out[flap_line] = (214, 190, 152)
    crease = front & (np.abs(np.abs(x) * 0.62 + y + 0.105) < 0.006) \
        & (y < 0.0)
    out[crease] = (226, 205, 168)
    if part == 1:      # lacre
        out[:] = (226, 62, 48)
        out[np.hypot(x, y + 0.01) < 0.026] = (240, 84, 64)
    if part == 2:      # barbante
        out[:] = (150, 104, 62)
    return out


def build_carta():
    body_v, body_f = _rounded_box(0.34, 0.24, 0.055, 0.024, seg=4)
    seal_v, seal_f = _disc((0.0, -0.01, 0.024), 0.042, 0.014)
    string_v, string_f = _torus((0.07, 0.03, 0.045), 0.085, 0.006)
    verts = np.vstack([body_v, seal_v, string_v])
    faces, parts = [], []
    offset = 0
    for fv, part in ((body_f, 0), (seal_f, 1), (string_f, 2)):
        faces.append(fv + offset)
        parts.extend([part] * len(fv))
        offset += len(body_v) if part == 0 else len(seal_v)
    faces = np.vstack(faces)
    parts = np.array(parts)
    normals = vertex_normals(verts, faces)
    texture, corner_uv = bake_texture(
        verts, faces, normals, carta_color, tile=256, parts=parts,
        background=(250, 238, 214))
    ao = np.full(len(verts), 0.96)
    metrics = write_glb(
        ASSETS / 'carta.glb', 'carta', verts, faces, corner_uv,
        texture, ao,
        {'build': 68, 'origem': 'construída da referência + textura assada',
         'tamanhoM': [0.34, 0.24, 0.055]})
    metrics['beforeTris'] = 0
    metrics['beforeChars'] = 0
    metrics['budget'] = 1300
    print('carta', metrics)
    return metrics


def update_metrics(entries):
    """Atualiza só as entradas novas em assetMetrics.ts."""
    path = ROOT / 'src' / 'assets' / 'assetMetrics.ts'
    text = path.read_text()
    head, rest = text.split('= {', 1)
    body = rest.rsplit('};', 1)[0]
    data = json.loads('{' + body + '}')
    data.update(entries)
    path.write_text(
        head + '= ' + json.dumps(data, indent=2, ensure_ascii=False)
        + ';\n')
    print('assetMetrics atualizado:', ', '.join(entries))


if __name__ == '__main__':
    update_metrics({'correio': build_correio(), 'carta': build_carta()})
