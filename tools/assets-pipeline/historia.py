#!/usr/bin/env python3
"""Assets do Modo História (builds 68/70): correio + carta.

Correio: GLB cru do Hunyuan3D (referencias/correio-hunyuan.glb,
10.000 tri, só forma) limpo pelo método das aves/criaturas —
weld, despike, Taubin com vinco, QEM com peso na frente/telhado —
sem remesh SDF (derreteria placa, toldo e caixas de correio, que
são a identidade do prédio). Build 70: textura refeita no
padrão lisinho da barraquinha de feira — cada face é
classificada numa região pela geometria (parede amarela,
telhado terracota, placa com envelope, caixas azuis,
mureta/pombal), a fronteira é suavizada pela vizinhança e a
textura contínua assada no GLB (UV por projeção em caixa, 6
charts de 768, mipmaps, atlas dilatado) pinta cor chapada por
região, com os detalhes gráficos recortados pela região. Na
build 68 os retângulos pintados por posição não casavam com a
geometria e a textura ficou respingada/borrada.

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
    _dilate(img, depth_buf > -1e8, rounds=28)
    buf = BytesIO()
    Image.fromarray(img).save(buf, 'PNG', optimize=True)
    return buf.getvalue(), corner_uv


def _dilate(img, painted, rounds=28):
    """Espalha a cor pintada pro fundo vazio do atlas: sem isso
    o mipmap mistura o fundo (amarelo) nas bordas de cada
    região e a textura ganha franja borrada de longe."""
    filled = painted.copy()
    for _ in range(rounds):
        if filled.all():
            break
        grown = filled.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            src = np.roll(filled, (dy, dx), axis=(0, 1))
            take = src & ~grown
            img[take] = np.roll(img, (dy, dx), axis=(0, 1))[take]
            grown |= src
        filled = grown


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


def _corner_normals(verts, faces, crease_deg=None):
    """Normal por canto de face. Com vinco (crease_deg), faces
    vizinhas com diedro maior que o ângulo não suavizam entre
    si: parede/telhado/placa sombreiam chapados e nítidos,
    como os props construídos (barraca), sem o borrão de luz
    da normal suave em tudo."""
    fn = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]],
                  verts[faces[:, 2]] - verts[faces[:, 0]])
    if crease_deg is None:
        vn = vertex_normals(verts, faces)
        return vn[faces]
    fn_unit = fn / np.maximum(
        np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    cos_min = math.cos(math.radians(crease_deg))
    # faces que tocam cada vértice
    touching = [[] for _ in range(len(verts))]
    for fi, face in enumerate(faces):
        for vi in face:
            touching[int(vi)].append(fi)
    out = np.zeros((len(faces), 3, 3))
    for fi, face in enumerate(faces):
        for k, vi in enumerate(face):
            acc = np.zeros(3)
            for fj in touching[int(vi)]:
                if fn_unit[fi] @ fn_unit[fj] >= cos_min:
                    acc += fn[fj]
            ln = np.linalg.norm(acc)
            out[fi, k] = acc / ln if ln > 1e-12 else fn_unit[fi]
    return out


def write_glb(path, name, verts, faces, corner_uv, texture_png,
              ao, extras, crease_deg=None):
    """GLB estático 1 material, textura contínua com mipmaps,
    posição quantizada em mm (mesmo caminho dos props)."""
    # vértices por canto (UV por face pede split nas bordas de
    # chart e de vinco)
    positions, normals, uvs, colors, index = [], [], [], [], []
    cnormals = _corner_normals(verts, faces, crease_deg)
    seen = {}
    for fi, face in enumerate(faces):
        for k in range(3):
            vi = int(face[k])
            uv = tuple(np.round(corner_uv[fi, k], 4))
            nrm = tuple(np.round(cnormals[fi, k], 3))
            key = (vi, uv, nrm)
            if key not in seen:
                seen[key] = len(positions)
                positions.append(tuple(verts[vi]))
                normals.append(nrm)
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
# Paleta da referência (mesma família da barraquinha de feira:
# cores chapadas e limpas por região, nada de borrão).
AMARELO = (246, 196, 83)
CREME = (252, 240, 214)
TERRACOTA = (232, 116, 52)
TERRACOTA_ESC = (214, 100, 42)
VERDE_AZUL = (18, 130, 145)
VERDE_AZUL_ESC = (12, 96, 110)
VIDRO = (38, 84, 102)
VIDRO_QUENTE = (152, 96, 54)
PEDRA = (216, 205, 188)
MADEIRA = (196, 138, 78)
AZUL_CAIXA = (24, 116, 168)
ESCURO = (24, 52, 60)

# Regiões do correio (build 70): cada face é classificada pela
# geometria de verdade (saliência/recuo/faixa de altura), a
# fronteira é suavizada pela vizinhança e a textura contínua
# assada no GLB pinta cor chapada por região. Os detalhes
# gráficos (envelope da placa, listras do toldo, buraquinhos do
# pombal, venezianas) são pintados por texel RECORTADOS pela
# região — nunca vazam pra parede nem viram respingo, que era o
# defeito da build 68 (retângulos pintados por posição sem
# casar com a geometria derretida do Hunyuan).
R_PAREDE, R_TELHADO, R_PLATIBANDA, R_POMBAL, R_FAIXA, R_PEDRA, \
    R_PLACA, R_TOLDO, R_PORTA, R_VITRINE, R_JANELA, R_CAIXAS, \
    R_MOLDURA = range(13)
COR_REGIAO = {
    R_PAREDE: AMARELO, R_TELHADO: TERRACOTA,
    R_PLATIBANDA: TERRACOTA_ESC, R_POMBAL: MADEIRA,
    R_FAIXA: CREME, R_PEDRA: PEDRA, R_PLACA: VERDE_AZUL,
    R_TOLDO: VERDE_AZUL, R_PORTA: VERDE_AZUL,
    R_VITRINE: VIDRO, R_JANELA: VERDE_AZUL,
    R_CAIXAS: AZUL_CAIXA, R_MOLDURA: CREME,
}


def _mix(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def classify_correio(verts, faces):
    """Região por face no espaço normalizado do base Hunyuan
    (x -0,80..0,80, y -1..0,99, z -0,77..0,79; frente = +z).
    Parede da frente em z≈0,56: placa/toldo são saliências
    (z>0,58), porta/vitrine são recuos (z<0,58)."""
    from meshclean import face_normals
    c = verts[faces].mean(axis=1)
    n = face_normals(verts, faces)
    x, y, z = c[:, 0], c[:, 1], c[:, 2]
    nx, ny, nz = n[:, 0], n[:, 1], n[:, 2]
    r = np.full(len(faces), R_PAREDE, dtype=int)
    # base de pedra + degraus da frente
    r[y < -0.85] = R_PEDRA
    r[(y < -0.78) & (z > 0.55) & (x > -0.1)] = R_PEDRA
    # telhado inclinado de telhas
    r[(y > 0.22) & (y < 0.54)
      & (np.maximum(np.abs(x), np.abs(z)) > 0.46)] = R_TELHADO
    # faixa creme recuada sob o beiral (buraquinhos de pombo)
    r[(y > 0.11) & (y < 0.21)
      & (np.maximum(np.abs(x), np.abs(z)) < 0.60)
      & (ny < 0.35)] = R_FAIXA
    # platibanda + laje do topo; pombal de madeira no canto
    r[y >= 0.54] = R_PLATIBANDA
    r[(y >= 0.70) & (x < -0.12) & (z < 0.24)] = R_POMBAL
    # placa do envelope: saliência frontal direita
    r[(z > 0.585) & (x > -0.02) & (x < 0.72)
      & (y > -0.40) & (y < 0.02)] = R_PLACA
    # toldo listrado: saliência inclinada frontal esquerda
    r[(z > 0.555) & (x > -0.74) & (x < -0.02)
      & (y > -0.50) & (y < -0.12)] = R_TOLDO
    # vitrine: recuo com moldura sob o toldo
    r[(x > -0.66) & (x < -0.02) & (y > -0.86) & (y < -0.44)
      & (z > 0.34) & (z < 0.575) & (nz > -0.25)] = R_VITRINE
    # porta recuada + arco de moldura saliente
    r[(x > 0.10) & (x < 0.54) & (y > -0.94) & (y < -0.26)
      & (z > 0.40) & (z < 0.60) & (nz > -0.2)] = R_PORTA
    r[(nz > 0.35) & (x > 0.04) & (x < 0.60) & (y > -0.96)
      & (y < -0.22) & (z >= 0.575) & (r == R_PAREDE)] = R_MOLDURA
    # janela da frente: veneziana saliente ou vidro recuado
    win = (x > -0.62) & (x < -0.04) & (y > -0.10) & (y < 0.14)
    r[win & ((z > 0.575) | (z < 0.50)) & (nz > -0.2)] = R_JANELA
    # caixas de correio azuis na lateral direita, sem vazar
    # pra fachada da frente
    r[(x > 0.57) & (y > -0.88) & (y < -0.40)
      & (z > -0.06) & (z < 0.57) & (nz < 0.55)] = R_CAIXAS
    return _smooth_regions(verts, faces, r)


def _smooth_regions(verts, faces, regions, passes=3):
    """Maioria por área na vizinhança: fronteira limpa, sem
    triângulo solto de outra cor no meio da região. Regiões
    pequenas (placa, toldo, porta, caixas) são protegidas."""
    import collections
    area = 0.5 * np.linalg.norm(
        np.cross(verts[faces[:, 1]] - verts[faces[:, 0]],
                 verts[faces[:, 2]] - verts[faces[:, 0]]), axis=1)
    edges = collections.defaultdict(list)
    for i, f in enumerate(faces):
        for a, b in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
            edges[tuple(sorted((int(a), int(b))))].append(i)
    adj = [[] for _ in range(len(faces))]
    for fs in edges.values():
        if len(fs) == 2:
            adj[fs[0]].append(fs[1])
            adj[fs[1]].append(fs[0])
    protect = {R_PLACA, R_TOLDO, R_PORTA, R_CAIXAS}
    r = regions
    for _ in range(passes):
        out = r.copy()
        for i in range(len(faces)):
            votes = collections.defaultdict(float)
            votes[r[i]] += area[i] * 2.2
            for j in adj[i]:
                votes[r[j]] += area[j]
            best = max(votes, key=votes.get)
            if best != r[i] and r[i] in protect \
                    and votes[best] < votes[r[i]] * 1.6:
                continue
            out[i] = best
        r = out
    return r


def _rect(u, v, u0, u1, v0, v1):
    return (u > u0) & (u < u1) & (v > v0) & (v < v1)


def _rounded(u, v, u0, u1, v0, v1, rad):
    du = np.maximum(np.maximum(u0 + rad - u, u - (u1 - rad)), 0)
    dv = np.maximum(np.maximum(v0 + rad - v, v - (v1 - rad)), 0)
    return _rect(u, v, u0, u1, v0, v1) & (du * du + dv * dv < rad * rad)


def _window(out, mask, u, v, u0, u1, v0, v1):
    """Janela pintada nítida: moldura creme, venezianas
    verde-azuladas dos lados, vidro no meio."""
    w = u1 - u0
    frame = mask & _rect(u, v, u0, u1, v0, v1)
    out[frame] = CREME
    inner = mask & _rect(u, v, u0 + 0.018, u1 - 0.018,
                         v0 + 0.018, v1 - 0.018)
    out[inner] = VERDE_AZUL
    glass = mask & _rect(u, v, u0 + w * 0.34, u1 - w * 0.34,
                         v0 + 0.03, v1 - 0.03)
    out[glass] = VIDRO
    slats = inner & ~glass & (np.floor((v - v0) / 0.022) % 2 == 0)
    out[slats] = VERDE_AZUL_ESC


def _sign_detail(out, mask, x, y):
    """Miolo creme + envelope da placa. A face da frente da
    placa é recuada (z≈0,56) e cai em parede/porta na
    classificação; só a moldura saliente é região placa —
    por isso o detalhe é pintado nas três regiões, recortado
    pelo retângulo da placa."""
    inner = mask & _rounded(x, y, 0.09, 0.59, -0.305, -0.055,
                            0.055)
    out[inner] = CREME
    env = mask & _rect(x, y, 0.17, 0.51, -0.27, -0.10)
    out[env] = (255, 252, 244)
    edge = env & ((np.abs(x - 0.17) < 0.011)
                  | (np.abs(x - 0.51) < 0.011)
                  | (np.abs(y + 0.27) < 0.011)
                  | (np.abs(y + 0.10) < 0.011))
    flap = env & (np.abs(y - (-0.10 - 0.50
                               * np.abs(x - 0.34))) < 0.012)
    out[edge | flap] = _mix(CREME, VERDE_AZUL, 0.55)


def correio_color(pos, nrm, part):
    """Cor chapada da região + detalhe gráfico recortado por
    ela. pos chega em metros do modelo final; converte de
    volta pro espaço normalizado do base."""
    p = pos / CORREIO_SCALE
    p = p.copy()
    p[..., 1] -= CORREIO_Y0
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    nx, ny, nz = nrm[..., 0], nrm[..., 1], nrm[..., 2]
    out = np.zeros(pos.shape, dtype=np.uint8)
    out[:] = COR_REGIAO[part]
    front = nz > 0.45
    if part == R_TELHADO:
        # fileiras de telha: linha fina e discreta, sem mancha
        rows = np.mod(y - 0.20, 0.085) < 0.010
        out[rows] = TERRACOTA_ESC
    elif part == R_PLATIBANDA:
        out[(ny > 0.6) & (y > 0.58)] = _mix(TERRACOTA, CREME, 0.30)
    elif part == R_FAIXA:
        if front.any():
            for hx in np.arange(-0.50, 0.51, 0.20):
                ring = front & ((x - hx) ** 2 + (y - 0.16) ** 2
                                < 0.0016)
                hole = front & ((x - hx) ** 2 + (y - 0.16) ** 2
                                < 0.0009)
                out[ring] = MADEIRA
                out[hole] = ESCURO
    elif part == R_POMBAL:
        for hx in (-0.52, -0.40, -0.28):
            hole = front & ((x - hx) ** 2 + (y - 0.86) ** 2 < 0.0012)
            out[hole] = ESCURO
        for hz in (-0.18, -0.06):
            hole = (nx < -0.45) & ((z - hz) ** 2
                                   + (y - 0.86) ** 2 < 0.0012)
            out[hole] = ESCURO
        out[ny > 0.6] = _mix(MADEIRA, CREME, 0.25)
    elif part == R_PLACA:
        _sign_detail(out, nz > 0.15, x, y)
    elif part == R_TOLDO:
        stripes = np.floor((x + 0.72) / 0.09) % 2 == 0
        out[stripes] = VERDE_AZUL
        out[~stripes] = (250, 248, 240)
        out[ny < -0.25] = VERDE_AZUL_ESC
    elif part == R_PORTA:
        if front.any():
            for (px0, px1) in ((0.20, 0.28), (0.36, 0.44)):
                for (py0, py1) in ((-0.82, -0.56), (-0.48, -0.36)):
                    panel = front & _rect(x, y, px0, px1, py0, py1)
                    border = panel & (
                        (np.abs(x - px0) < 0.008)
                        | (np.abs(x - px1) < 0.008)
                        | (np.abs(y - py0) < 0.008)
                        | (np.abs(y - py1) < 0.008))
                    out[border] = VERDE_AZUL_ESC
            out[front & (y > -0.36) & (y < -0.27)
                & (x > 0.17) & (x < 0.45)] = VIDRO
            knob = front & ((x - 0.19) ** 2 + (y + 0.58) ** 2
                            < 0.0005)
            out[knob] = (240, 180, 60)
        # a face recuada da placa cai nesta região: envelope
        # por cima dos detalhes da porta
        _sign_detail(out, (nz > 0.15) & (z > 0.48), x, y)
    elif part == R_VITRINE:
        frame = _rect(x, y, -0.62, -0.06, -0.84, -0.46)
        out[frame] = VERDE_AZUL_ESC
        glass = _rect(x, y, -0.58, -0.10, -0.80, -0.50)
        out[glass] = VIDRO
        out[glass & (y < -0.62)] = VIDRO_QUENTE
        for mx in (-0.46, -0.34, -0.22):
            out[glass & (np.abs(x - mx) < 0.011)] = VERDE_AZUL_ESC
        out[glass & (np.abs(y + 0.62) < 0.011)] = VERDE_AZUL_ESC
        sill = (y < -0.80) & (z > 0.50)
        out[sill] = MADEIRA
    elif part == R_CAIXAS:
        out[ny > 0.5] = _mix(AZUL_CAIXA, CREME, 0.25)
        side = nx > 0.15
        out[side & (y > -0.60) & (y < -0.545)] = (245, 245, 240)
        out[side & (y > -0.525) & (y < -0.505)] = ESCURO
        for sz in (0.13, 0.33):
            out[side & (np.abs(z - sz) < 0.010)] = \
                _mix(AZUL_CAIXA, ESCURO, 0.45)
    elif part in (R_PAREDE, R_JANELA):
        # arco creme da porta sobre a parede saliente em volta
        _sign_detail(out, (nz > 0.15) & (z > 0.48), x, y)
        arch = front & (z > 0.53) \
            & _rect(x, y, 0.05, 0.59, -0.95, -0.23) \
            & ~_rect(x, y, 0.13, 0.51, -0.95, -0.29)
        out[arch] = CREME
        # janelas pintadas nítidas sobre a parede chapada
        # (nz baixo: as faces inclinadas do recuo também pintam,
        # senão sobra triângulo amarelo no meio da janela)
        _window(out, nz > -0.20, x, y, -0.58, -0.08, -0.08, 0.12)
        # faces de parede entre as caixas pintam de azul também
        boxpaint = (nx > 0.15) & _rect(z, y, -0.04, 0.55,
                                       -0.86, -0.44)
        out[boxpaint] = AZUL_CAIXA
        out[boxpaint & (y > -0.60) & (y < -0.545)] = \
            (245, 245, 240)
        _window(out, nx > 0.55, z, y, -0.18, 0.18, -0.06, 0.14)
        _window(out, nx > 0.55, z, y, -0.54, -0.28, -0.68, -0.44)
        _window(out, nx < -0.55, z, y, -0.18, 0.18, -0.06, 0.14)
        _window(out, nz < -0.55, x, y, -0.52, -0.14, -0.06, 0.14)
        _window(out, nz < -0.55, x, y, 0.14, 0.52, -0.06, 0.14)
        _window(out, nz < -0.55, x, y, -0.48, -0.16, -0.70, -0.46)
        _window(out, nz < -0.55, x, y, 0.16, 0.48, -0.70, -0.46)
    return out


# Tiles da textura do correio (build 70): um tile por região
# (parede tem 4, um por fachada; pombal 2). Na projeção em
# caixa antiga, partes em alturas diferentes caíam no mesmo
# chart e a de cima pintava por cima dos texels da de baixo —
# era o respingo laranja do telhado sobre toldo/placa/caixas.
# Com tile próprio, cada região só disputa texel consigo mesma
# e a cor chapada + detalhe recortado ficam nítidos.
T_PAREDE_F, T_PAREDE_B, T_PAREDE_L, T_PAREDE_R = 0, 1, 2, 3
T_TELHADO, T_PLATIBANDA, T_POMBAL_F, T_POMBAL_L = 4, 5, 6, 7
T_FAIXA, T_PEDRA, T_PLACA, T_TOLDO = 8, 9, 10, 11
T_PORTA, T_VITRINE, T_JANELA, T_CAIXAS = 12, 13, 14, 15
# projeção de cada tile: (eixo_u, eixo_v, inverte_u)
TILE_PROJ = {
    T_PAREDE_F: (0, 1, False), T_PAREDE_B: (0, 1, True),
    T_PAREDE_L: (2, 1, False), T_PAREDE_R: (2, 1, True),
    T_TELHADO: (0, 2, False), T_PLATIBANDA: (0, 2, False),
    T_POMBAL_F: (0, 1, False), T_POMBAL_L: (2, 1, False),
    T_FAIXA: (0, 1, False), T_PEDRA: (0, 2, False),
    T_PLACA: (0, 1, False), T_TOLDO: (0, 1, False),
    T_PORTA: (0, 1, False), T_VITRINE: (0, 1, False),
    T_JANELA: (0, 1, False), T_CAIXAS: (2, 1, True),
}


def _tile_of(region, normal):
    if region == R_PAREDE:
        if abs(normal[2]) >= abs(normal[0]):
            return T_PAREDE_F if normal[2] >= 0 else T_PAREDE_B
        return T_PAREDE_R if normal[0] >= 0 else T_PAREDE_L
    if region == R_POMBAL:
        return T_POMBAL_L if normal[0] < -0.45 else T_POMBAL_F
    return {R_TELHADO: T_TELHADO, R_PLATIBANDA: T_PLATIBANDA,
            R_FAIXA: T_FAIXA, R_PEDRA: T_PEDRA, R_PLACA: T_PLACA,
            R_TOLDO: T_TOLDO, R_PORTA: T_PORTA,
            R_VITRINE: T_VITRINE, R_JANELA: T_JANELA,
            R_CAIXAS: T_CAIXAS, R_MOLDURA: T_PORTA}[region]


def bake_correio_texture(verts, faces, normals, regions, tile=640):
    """Atlas 4x4 de tiles por região, textura contínua com
    mipmaps. Devolve (png, uvs por canto de face)."""
    from meshclean import face_normals
    lo = verts.min(axis=0)
    span = np.maximum(verts.max(axis=0) - lo, 1e-6)
    W = H = tile * 4
    img = np.zeros((H, W, 3), dtype=np.uint8)
    img[:] = AMARELO
    depth_buf = np.full((H, W), -1e9)
    pad = 8
    corner_uv = np.zeros((len(faces), 3, 2))
    fn = face_normals(verts, faces)
    for fi, face in enumerate(faces):
        t = _tile_of(int(regions[fi]), fn[fi])
        cx, cy = t % 4, t // 4
        au, av, inv_u = TILE_PROJ[t]
        # eixo de profundidade = o que sobra da projeção
        ad = 3 - au - av
        sign = 1.0
        if t in (T_PAREDE_B, T_PAREDE_L, T_POMBAL_L):
            sign = -1.0
        axis_vec = np.zeros(3)
        axis_vec[ad] = sign
        pts = []
        for k in range(3):
            q = (verts[face[k]] - lo) / span
            u = 1 - q[au] if inv_u else q[au]
            v = q[av]
            if av == 2:
                v = 1 - v
            px = cx * tile + pad + u * (tile - 2 * pad)
            py = cy * tile + pad + (1 - v) * (tile - 2 * pad)
            pts.append((px, py))
            corner_uv[fi, k] = (px / W, py / H)
        _raster(img, depth_buf, pts, verts, face, normals,
                correio_color, int(regions[fi]), axis_vec)
    _dilate(img, depth_buf > -1e8, rounds=32)
    buf = BytesIO()
    Image.fromarray(img).save(buf, 'PNG', optimize=True)
    return buf.getvalue(), corner_uv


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
    regions = classify_correio(verts, faces)
    # escala real, base no chão, centro no meio do lote
    verts = verts * CORREIO_SCALE
    verts[:, 1] -= verts[:, 1].min()
    verts[:, 0] -= (verts[:, 0].min() + verts[:, 0].max()) / 2
    verts[:, 2] -= (verts[:, 2].min() + verts[:, 2].max()) / 2
    normals = vertex_normals(verts, faces)
    texture, corner_uv = bake_correio_texture(
        verts, faces, normals, regions, tile=640)
    height = verts[:, 1].max()
    ao = np.clip(0.88 + 0.12 * verts[:, 1] / height, 0.86, 1.0)
    metrics = write_glb(
        ASSETS / 'correio.glb', 'correio', verts, faces, corner_uv,
        texture, ao,
        {'build': 70,
         'origem': 'Hunyuan3D limpo (QEM) + textura por região',
         'antesTri': before, 'alturaM': round(float(height), 2)},
        crease_deg=42)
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
